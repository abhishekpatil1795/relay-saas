# Security

Passwords are salted and hashed with scrypt. Session cookies use HttpOnly, SameSite=Lax, and Secure on HTTPS. Session tokens and invitation codes are stored as digests. Sessions expire after seven days and are revoked on sign-out. Rate limits apply to authentication and write endpoints. Authentication does not rely on client identity headers.

Workspace membership checks control every project read and mutation. Owners issue invitations and view request metrics. Editors can change tasks, and viewers have read access. Task mutations use parameterized SQL, strict input schemas, same-origin enforcement, an input size limit, and version checks.

Invitation links are single-use, expire after 24 hours, and require a signed-in account with the selected address. Share the link privately with that person. The current account flow has no email ownership verification, password recovery, MFA, or breach screening. Report security issues privately through the repository's security reporting when available.
