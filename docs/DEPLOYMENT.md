# Deployment

## Managed production deployment

The initial release uses Sites on Cloudflare Workers with D1. `.openai/hosting.json` declares the project identity and `DB` binding. Publication synchronizes source, packages the matching build, applies pending schema migrations, and uploads the Worker. The native deployment result is the authority for publication success.

Site URL: https://relay-workspace-dec08.resplendenthoney5.chatgpt.site

The Site remains private to its owner. Application invitations do not broaden the Site audience. Grant Site access separately when bringing teammates in. Hosted sign-in and sign-out belong to the platform; no local mock credentials are shipped as hosted authentication.

## GitHub Actions

`ci.yml` runs on main pushes and pull requests: locked dependency install, TypeScript, behavioral tests, production build, local migrations, readiness and unauthorized-access smoke checks, and an uploaded Worker artifact. After verification it builds a Docker image; main pushes deliver immutable commit-tagged and `latest` images to `ghcr.io/abhishekpatil1795/relay-saas`. It uses GitHub's scoped job token, with package write permissions only on that job.

## Optional deployment to your own Cloudflare account

This path is independent of the managed Site. It is disabled until configured, so a new clone cannot accidentally deploy into an unspecified account.

1. Create a D1 database named `relay` and note its database UUID.
2. Configure a Cloudflare Access application for the intended Worker/custom domain. Require approved identities and obtain the application audience tag. Confirm the Access policy before inviting users.
3. Create a scoped Cloudflare API token with Worker deployment and D1 migration permissions for that account.
4. In the GitHub `production` environment, configure secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
5. Configure repository/environment variables `CLOUDFLARE_DATABASE_ID`, `ACCESS_ISSUER` (e.g. `https://your-team.cloudflareaccess.com`), and `ACCESS_AUDIENCE`.
6. Set repository variable `CLOUDFLARE_DEPLOY_ENABLED=true`. Add an environment approval gate if your release policy needs it.
7. Run “Deploy to your Cloudflare account”, or let it run after successful main-branch CI.

The deploy workflow checks out the verified commit, runs checks and build again, applies migrations, and deploys. `prepare-cloudflare.mjs` enables mandatory JWT validation. An unauthenticated request receives 401 even when it reaches the Worker directly. Never remove that validation to work around an Access configuration failure.

## Database migrations

Edit `db/schema.ts`, then run `npm run db:generate`. Review generated SQL and commit both migration SQL and metadata. Use additive changes first. Local builds need `node scripts/configure-migrations.mjs` before `npm run db:migrate:local`; Wrangler tracks already-applied migrations. Managed publication applies the Drizzle migration history through the hosting integration.

## Local containers

`docker compose up --build -d` creates the compiled Worker container and a loopback-bound Nginx gateway with an explicit local test identity. The database volume survives restarts. This is for development and demonstration. Use the authenticated cloud deployment for production; do not bind the test gateway to a public interface.
