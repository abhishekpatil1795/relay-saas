# Security

Passwords are salted and hashed with scrypt. Session cookies use HttpOnly, SameSite=Lax, and Secure on HTTPS. Session tokens and invitation codes are stored as digests. Sessions expire after seven days and are revoked on sign-out. Rate limits apply to authentication and write endpoints. Authentication does not rely on client identity headers.

Workspace membership checks control every project read and mutation. Owners issue invitations and view request metrics. Editors can change tasks, and viewers have read access. Task mutations use parameterized SQL, strict input schemas, same-origin enforcement, an input size limit, and version checks.

The current account flow has no email verification, password recovery, or MFA. Workspace invitations transfer access to whoever redeems the code first, so share a code privately. Report security issues privately through the repository's security reporting when available.
