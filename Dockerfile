# API container (Bun + Elysia), linux/amd64. Runs on AWS Lambda through the Lambda Web Adapter
# (an extension that turns Lambda events into HTTP requests to the app); the same image still runs
# with plain `docker run` / docker compose, where the adapter is inert.
FROM oven/bun:1.5 AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
RUN bun install --frozen-lockfile --production
COPY src ./src
# One bundled file instead of thousands of node_modules files: Lambda cold starts read far less.
RUN bun build src/api/server.mts --target=bun --outfile dist/server.js

FROM oven/bun:1.5-slim AS runner
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
ENV NODE_ENV=production
# Lambda Web Adapter: app port, readiness check, and where non-HTTP events (worker jobs) are posted.
ENV AWS_LWA_PORT=3101 \
    AWS_LWA_READINESS_CHECK_PATH=/health \
    AWS_LWA_PASS_THROUGH_PATH=/events
COPY --from=build /app/dist/server.js ./server.js
# Digest HTML copies are written here; the bun user must own it.
RUN mkdir -p /app/reports && chown bun:bun /app/reports
USER bun
EXPOSE 3101
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3101/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "server.js"]
