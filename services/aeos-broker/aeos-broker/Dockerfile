FROM node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS builder

WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci

COPY src ./src
COPY proto ./proto
COPY tsconfig.json ./
RUN npm run build

RUN npm prune --omit=dev

FROM node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS runner
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
ENV NODE_ENV=production

# Create non-root user
RUN addgroup --system --gid 10001 nodejs
RUN adduser --system --uid 10001 nodejs

COPY --from=builder /workspace/package.json ./
COPY --from=builder /workspace/node_modules ./node_modules

# Copy built application
COPY --from=builder --chown=root:root /workspace/dist ./dist

# Copy proto definitions needed for OTLP trace parsing
COPY --from=builder --chown=root:root /workspace/proto ./proto

USER 10001:10001

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT||8080,path:'/health'},r=>process.exit(r.statusCode<400?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "dist/index.js"]