# Security review

Scope covers Relay’s browser sessions, the workspace API, team roles, activity streams, runtime configuration and dependency manifests. The sensitive assets are workspace content, account details, and session, invite and API credentials. Browser input, workspace member content and external service responses cross separate trust boundaries.

| Finding or control | Assessment |
| --- | --- |
| Session lifetime on activity streams | Hardened. The stream rechecks session validity and workspace membership before each read. Local integration coverage checks that signing out closes an existing stream. Closure occurs on the next poll or notification. |
| Cookie sessions and browser write requests | Local tests cover secure cookie attributes, rotation, logout, sign-in throttling and same-origin enforcement. |
| Tenant access and roles | Local tests exercise tenant boundaries, member revocation, scoped exports and API token restrictions. |
| Password recovery | Single-use links and session revocation are tested with a fake mail transport. Production mail delivery depends on provider configuration. |
| Credentials and deployment | No credential rotation, cloud IAM assessment, production penetration test or full-history secret scan was performed. |
| File uploads and payments | Outside scope because Relay does not offer these features. |

Verification on the release candidate passed 16 Node tests, two frontend unit tests, three Chromium tests and the production build. The npm advisory check reported zero known vulnerabilities in the locked dependencies at the time of review.

No blocking finding remains in the tested scope. Review production credential rotation, backups and provider access separately.

[OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
