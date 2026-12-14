const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const PORT = Number(process.env.PORT || 3000);

// ---------- Database connection ----------
function buildPoolConfig() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return null;
  }

  // Render (and most managed Postgres) requires SSL for external connections.
  // Internal Render connections work without SSL; rejectUnauthorized:false is safe for both.
  const needsSsl =
    process.env.PGSSLMODE === 'require' ||
    process.env.NODE_ENV === 'production' ||
    /render\.com|amazonaws\.com|neon\.tech|supabase\.co|railway\.app/i.test(connectionString);

  return {
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  };
}

const poolConfig = buildPoolConfig();
const pool = poolConfig ? new Pool(poolConfig) : null;

// ---------- Express setup ----------
app.set('view engine', 'ejs');
app.set('views', __dirname + '/views');
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(express.static(__dirname + '/public', { maxAge: '1d' }));

// Session store only when we have a database
if (pool) {
  app.use(session({
    store: new PgSession({
      pool,
      tableName: 'user_sessions',
      createTableIfMissing: true
    }),
    secret: process.env.SESSION_SECRET || 'replace-this-with-a-long-random-secret-before-deploying',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 1000 * 60 * 60 * 24 * 7
    }
  }));
} else {
  // Fallback in-memory session so the process can still start and show a helpful page
  app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-only-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 }
  }));
}

app.use((req, res, next) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.user = req.session.user || null;
  res.locals.formatUGX = value =>
    new Intl.NumberFormat('en-UG', {
      style: 'currency',
      currency: 'UGX',
      maximumFractionDigits: 0
    }).format(Number(value || 0));
  next();
});

app.use((req, res, next) => {
  if (req.method === 'POST') {
    const supplied = String(req.body._csrf || '');
    const expected = String(req.session.csrfToken || '');
    if (
      !supplied ||
      supplied.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
    ) {
      return res.status(403).render('message', {
        title: 'Request expired',
        message: 'Please refresh the page and try again.'
      });
    }
  }
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

const requireAuth = (req, res, next) =>
  req.session.user ? next() : res.redirect('/login');

// ---------- DB init ----------
async function initDb() {
  if (!pool) {
    throw new Error(
      'DATABASE_URL is required. ' +
      'On Render: create a PostgreSQL database and link it (Blueprint does this automatically), ' +
      'or set the DATABASE_URL environment variable to the connection string. ' +
      'See README.md for step-by-step instructions.'
    );
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      email VARCHAR(254) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

// ---------- Routes ----------
app.get('/healthz', async (req, res) => {
  if (!pool) {
    return res.status(503).json({ status: 'database_not_configured' });
  }
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', runtime: 'node', currency: 'UGX' });
  } catch {
    res.status(503).json({ status: 'database_unavailable' });
  }
});

app.get('/', (req, res) => res.render('home'));

app.get('/register', (req, res) => res.render('register', { error: null }));

app.post('/register', authLimiter, async (req, res, next) => {
  try {
    if (!pool) {
      return res.status(503).render('message', {
        title: 'Database not configured',
        message: 'DATABASE_URL is missing. Add a PostgreSQL database on your host and set the connection string.'
      });
    }
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (
      name.length < 2 ||
      name.length > 80 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 10 ||
      password.length > 128
    ) {
      return res.status(400).render('register', {
        error: 'Enter a valid name and email. Passwords must be 10–128 characters.'
      });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email',
      [name, email, hash]
    );
    req.session.user = result.rows[0];
    res.redirect('/dashboard');
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).render('register', {
        error: 'An account with that email already exists.'
      });
    }
    next(err);
  }
});

app.get('/login', (req, res) => res.render('login', { error: null }));

app.post('/login', authLimiter, async (req, res, next) => {
  try {
    if (!pool) {
      return res.status(503).render('message', {
        title: 'Database not configured',
        message: 'DATABASE_URL is missing. Add a PostgreSQL database on your host and set the connection string.'
      });
    }
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const result = await pool.query(
      'SELECT id,name,email,password_hash FROM users WHERE email=$1',
      [email]
    );
    const record = result.rows[0];
    if (!record || !(await bcrypt.compare(password, record.password_hash))) {
      return res.status(401).render('login', {
        error: 'Email or password is incorrect.'
      });
    }
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = {
        id: record.id,
        name: record.name,
        email: record.email
      };
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
      res.redirect('/dashboard');
    });
  } catch (err) {
    next(err);
  }
});

app.get('/dashboard', requireAuth, async (req, res, next) => {
  try {
    if (!pool) {
      return res.status(503).render('message', {
        title: 'Database not configured',
        message: 'DATABASE_URL is missing.'
      });
    }
    const result = await pool.query(
      'SELECT id,name,email,created_at FROM users WHERE id=$1',
      [req.session.user.id]
    );
    if (!result.rows[0]) {
      req.session.destroy(() => res.redirect('/login'));
      return;
    }
    res.render('dashboard', { account: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

app.post('/logout', requireAuth, (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

app.use((req, res) =>
  res.status(404).render('message', {
    title: 'Page not found',
    message: 'The page you requested could not be found.'
  })
);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('message', {
    title: 'Something went wrong',
    message:
      process.env.NODE_ENV === 'production'
        ? 'Please try again later.'
        : err.message
  });
});

// ---------- Start ----------
initDb()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Subway Node.js server listening on ${PORT}`);
    });
  })
  .catch(err => {
    console.error('Startup failed:', err.message);
    console.error('');
    console.error('Quick fix on Render:');
    console.error('  1. Open your service → Environment');
    console.error('  2. Add a PostgreSQL database (or use Blueprint which creates it)');
    console.error('  3. Link DATABASE_URL from the database connection string');
    console.error('  4. Set SESSION_SECRET to a long random value');
    console.error('  5. Redeploy');
    process.exit(1);
  });
