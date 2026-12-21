# API container (Bun + Elysia). Built for linux/amd64 and run on ECS Fargate.
FROM oven/bun:1.5 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.5-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
# Digest HTML copies are written here; the bun user must own it.
RUN mkdir -p /app/reports && chown bun:bun /app/reports
USER bun
EXPOSE 3101
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3101/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "src/api/server.mts"]
