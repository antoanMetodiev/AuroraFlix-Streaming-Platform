# The site as a Node.js server on the Oracle VM (the Cloudflare Worker stays
# deployed as the fallback). Built on the VM by /opt/auroraflix/deploy.sh from
# `git archive HEAD`; context = the repo root.
#
# NEXT_PRIVATE_STANDALONE is what OpenNext itself sets, so next.config.ts is
# the same for both targets. NEXT_PUBLIC_AURORA_RUNTIME=node turns on the
# Node-only bits at build time (Sentry's Node SDK in instrumentation.ts).
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Public build-time values, the same as wrangler.jsonc "vars" and the Workers
# Builds variables.
ARG NEXT_PUBLIC_POSTHOG_KEY=phc_zXa7ryQGF6fzgTuuJXTmSh4P466h8PSUXu3mUQvVko8o
ENV NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_Y2xlcmsuYXVyb3JhZmxpeC5jbG91ZCQ \
    NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in \
    NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up \
    NEXT_PUBLIC_SITE_URL=https://auroraflix.cloud \
    NEXT_PUBLIC_POSTHOG_KEY=$NEXT_PUBLIC_POSTHOG_KEY \
    NEXT_PUBLIC_AURORA_RUNTIME=node \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PRIVATE_STANDALONE=true
RUN npx next build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 AURORA_MEMORY_CACHE=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/lib/rate-limit.ts ./lib/rate-limit.ts
COPY --from=build /app/lib/html-cache.ts ./lib/html-cache.ts
COPY --from=build /app/deploy/oracle/front.mjs /app/deploy/oracle/start.sh ./deploy/oracle/
# A Windows checkout may hand the script over with CRLF; sh needs LF.
RUN sed -i 's/\r$//' deploy/oracle/start.sh
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "deploy/oracle/start.sh"]
