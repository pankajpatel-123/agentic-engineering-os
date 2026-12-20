FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base

FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY app ./app
COPY lib ./lib
COPY auth.ts middleware.ts ./
COPY next.config.js testing.d.ts tsconfig.json postcss.config.js tailwind.config.js ./
ARG NEXT_PUBLIC_AEOS_DASHBOARD_URL
RUN echo "Building with NEXT_PUBLIC_AEOS_DASHBOARD_URL=${NEXT_PUBLIC_AEOS_DASHBOARD_URL}" && \
    NEXT_PUBLIC_AEOS_DASHBOARD_URL=${NEXT_PUBLIC_AEOS_DASHBOARD_URL} npm run build

FROM base AS runner
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 10001 nodejs
RUN adduser --system --uid 10001 nextjs

COPY --from=builder --chown=root:root /app/.next/standalone ./
COPY --from=builder --chown=root:root /app/.next/static ./.next/static

USER 10001:10001

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT||3000,path:'/'},r=>process.exit(r.statusCode<400?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server.js"]
