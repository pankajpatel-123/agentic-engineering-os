ARG BUILDPLATFORM
FROM node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS base

FROM --platform=$BUILDPLATFORM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY aeos-dashboard/package.json aeos-dashboard/package-lock.json* ./
RUN npm ci

FROM deps AS builder
COPY aeos-dashboard/ .

ENV NEXT_TELEMETRY_DISABLED=1
# Bake a sentinel basepath into the build so the entrypoint can substitute the
# operator-supplied value at container start without rebuilding the image.
ENV AEOS_DASHBOARD_BASE_PATH=/__aeos_base_path__
ENV NEXT_PUBLIC_BASE_PATH=/__aeos_base_path__

RUN npm run build


FROM base AS runner
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# perl is used by entrypoint.sh to substitute the basepath sentinel at startup.
RUN apk add --no-cache perl

RUN addgroup --system --gid 10001 nodejs && \
    adduser --system --uid 10001 nextjs && \
    mkdir .next && \
    chown nextjs:nodejs .next

COPY --from=builder /app/public ./public

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY entrypoint.sh /app/entrypoint.sh
RUN sed -i 's/\r$//' entrypoint.sh && chmod 755 entrypoint.sh

USER 10001:10001

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT||3000,path:(process.env.AEOS_DASHBOARD_BASE_PATH || '').replace(/\/$/, '') + '/healthz'},r=>process.exit(r.statusCode<400?0:1)).on('error',()=>process.exit(1))"
CMD ["./entrypoint.sh"]
