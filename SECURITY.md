# Security

The [security review](docs/SECURITY-REVIEW.md) records the scope, checks, and remaining operational boundaries.

Passwords are salted and hashed with scrypt. Session cookies use HttpOnly, SameSite=Lax, and Secure on HTTPS. Session tokens and invitation codes are stored as digests. Sessions expire after seven days and are revoked on sign-out. Rate limits apply to authentication and write endpoints. Authentication does not rely on client identity headers.

Workspace membership checks control every project read and mutation. Owners issue invitations and view request metrics. Editors can change tasks, and viewers have read access. Task mutations use parameterized SQL, strict input schemas, same-origin enforcement, an input size limit, and version checks.

Invitation links are single-use, expire after 24 hours, and require a signed-in account with the selected address. Share the link privately with that person. Deployments with a mail transport require email ownership verification and support password recovery. Local email identifiers are unverified. Password resets revoke sessions and workspace API tokens. Password breach screening is opt-in. MFA is outside the current release. Report security issues privately through the repository's security reporting when available.
