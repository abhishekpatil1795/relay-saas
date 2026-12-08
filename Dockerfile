FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/install-ci.mjs scripts/execution-profile.mjs scripts/tool-environment.mjs ./scripts/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run check && npm run build && node scripts/configure-migrations.mjs

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false
WORKDIR /app
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /app/.wrangler/state /app/.sites-runtime && chown -R node:node /app
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:8787/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Local Worker emulation, not an Internet-facing production identity boundary.
CMD ["sh", "-c", "npm run db:migrate:local && node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config dist/server/wrangler.json --local --persist-to .wrangler/state --ip 0.0.0.0 --port 8787 --inspector-port 0"]
