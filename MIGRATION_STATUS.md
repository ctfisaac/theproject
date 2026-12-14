# Legacy feature migration status

| Area | Status |
|---|---|
| Node.js runtime / native Render deploy | Implemented |
| UGX display formatting | Implemented |
| User registration / sign in / sign out | Implemented |
| PostgreSQL users and sessions | Implemented |
| CSRF, rate limiting, security headers | Implemented |
| Original Laravel page layouts and styling | Not fully ported |
| Admin roles and admin dashboard | Not migrated |
| Investment packages and calculation engine | Not migrated |
| Deposits, payment gateways and callbacks | Not migrated |
| Withdrawals and payout providers | Not migrated |
| Referral/team commissions | Not migrated |
| User uploads and withdrawal proofs | Not migrated |
| Historical database records | Not imported |

A complete migration requires the original business rules, database schema, payment-provider credentials and callback documentation to be reviewed and then ported feature by feature. The legacy SQL export and environment secrets are intentionally not included in this ZIP.
