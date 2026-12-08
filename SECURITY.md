# Security model

- Authentication is delegated to the managed hosting gateway. The default Worker trusts that gateway's identity headers and must not be exposed independently. The standalone Cloudflare workflow enables mandatory signature-verified Access JWTs and strips caller-supplied identity headers.
- All workspace reads and writes check the authenticated stable user ID against membership. Owners manage invitations/removals and monitoring; editors mutate tasks; viewers read only.
- Mutations require same-origin Origin and JSON. No permissive CORS policy is installed. Strict schemas reject unexpected fields, bound SQL prevents value injection, and React escapes text rendering.
- Concurrent edits require a matching integer version. Mutations and audit records use atomic batches.
- Invitation codes contain two random UUIDs, expire after 24 hours, are single use, and are stored only as SHA-256 digests. Share codes privately; there is no automatic invitation email.
- A durable per-user minute bucket limits writes. Body reads stop after 16 KB. Invalid and unauthorized requests never expose stack traces.
- Runtime data, tokens, private environment files, and dependencies are ignored by Git and Docker build context. The local gateway's test identity is intentionally confined to loopback.

Report a vulnerability privately to the repository owner using GitHub's private reporting mechanism if enabled. Do not post tokens, personal data, or exploitable private deployment details in public issues. No security audit, penetration test, or regulatory certification is claimed.
