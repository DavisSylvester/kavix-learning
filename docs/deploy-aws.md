# Deploying to AWS

The CDK app is in `infra/aws/`, one stack: `kavix-learning-app-prod`.
- Account `318205107378`, region `us-east-1`, profile `dsylvesteriii` (pinned in `cdk.json`).
- `bin/infra.ts` throws if the resolved account is different.

The prefix is `kavix-learning` (it was `youtube-digest` until the 2026-12-22 rename) and lives in
`infra/aws/lib/naming.ts`. Changing it replaces every deployed resource.

Every taggable resource is tagged `application=kavix-learning` and `environment=prod`.

Since 2026-12-23 the API runs on **AWS Lambda**. Before that it ran on ECS Fargate behind a public load
balancer, at about $40 a month. The way back to containers, with an internal load balancer, is written up
in [aws-upgrade-path-internal-alb.md](aws-upgrade-path-internal-alb.md).

## Architecture

```
Browser -> CloudFront (kavixlearning.dsylvester.ai, ACM cert, Route 53 A/AAAA)
             |- default  -> S3 kavix-learning-web-prod (OAC; CloudFront Function maps extension-less paths to /index.html)
             |- /v1/* /oauth/* /rate* /swagger* /health /ready
                         -> Lambda function URL of kavix-learning-api-prod (no cache, all viewer headers except Host,
                            plus X-Origin-Verify)
kavix-learning-api-prod     (Lambda, 1024 MB, 30 s)  -- async invoke -->  kavix-learning-worker-prod (Lambda, 1024 MB, 15 min)
EventBridge Scheduler kavix-learning-daily-digest-prod  (cron 0 5 * * ? *, America/Chicago)  -->  worker {"type":"daily"}
Secrets Manager: kavix-learning-app-prod (read by the app at cold start), kavix-learning-origin-verify-prod
MongoDB Atlas (external, public internet)
```

**One image, two functions.** Both Lambda functions run the same container image: Bun, plus the app
bundled into one file by `bun build`.
- The **Lambda Web Adapter** extension (`public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1`) turns
  function-URL requests into HTTP calls to the app on port 3101.
- Non-HTTP events (async invokes, the scheduler) are posted to `/events`. That route exists only when
  `WORKER_MODE=true` (the worker function).
- Outside Lambda the adapter does nothing, so `docker run` works as before.

**Why there are two functions.** The API function freezes as soon as it has answered. So a search (`POST
/v1/topics/:id/search`) or a subscription run:
1. records the run;
2. invokes the worker asynchronously (`IJobDispatcher`: `LambdaJobDispatcher` when `WORKER_FUNCTION_NAME`
   is set);
3. answers `202`.

The worker runs the job and finishes the run record.
- The worker has `retryAttempts: 0`. A retry would repeat a run and send a second digest; failures are
  alarmed instead.
- Locally, `WORKER_FUNCTION_NAME` is empty, so the `InProcessJobDispatcher` runs the job in the same
  process.
- Locally, `DIGEST_CRON` still schedules the digest in-process. The Lambda functions never set it, so the
  only 05:00 trigger in AWS is EventBridge Scheduler.

**Origin lock-down.** The function URL is public (auth type `NONE`). The app answers 403 to every request
except `/health` unless `X-Origin-Verify` matches `ORIGIN_VERIFY_VALUE`. CloudFront sends that header
from the `kavix-learning-origin-verify-prod` secret.
- The value is resolved by a CloudFormation dynamic reference: it is not in the template, but admins can
  read it in the CloudFront and Lambda config.
- Why not CloudFront OAC (IAM auth) for the function URL: with OAC, every POST/PUT would need an
  `x-amz-content-sha256` body hash from the client, which the SPA and the mobile app don't send.

**Secrets.** The app reads `kavix-learning-app-prod` at cold start (`APP_SECRET_ARN`,
`src/config/aws-secret.mts`), so secret values are not stored in the function configuration.

**Resources:**
- Functions `kavix-learning-api-prod` and `kavix-learning-worker-prod`.
- Schedule `kavix-learning-daily-digest-prod`.
- Log groups `/kavix-learning/api-prod` and `/kavix-learning/worker-prod` (30 days).
- CloudFront function `kavix-learning-spa-rewrite-prod`.
- Alarms on SNS `kavix-learning-alerts-prod`: `api-errors`, `api-5xx`, `worker-errors`, `error-logs` (both
  log groups) and `digest-missed` (no "Daily digest finished" line in the worker log for 24 hours).

**Kept on `cdk destroy` (RETAIN):** both secrets. Everything else is destroyed; the web bucket is emptied
and deleted.

**Cold start:** about 3 s, measured 2026-12-23 on the first request after a deploy. Warm requests take
about 0.2 s.
- Bundling with `bun build` and replacing `googleapis` with `@googleapis/youtube` brought the cold start
  down from 38 s.
- At 38 s, init went past Lambda's 10 s init limit and ran a second time.

## Secrets

CDK creates `kavix-learning-app-prod` with empty values; only `RATING_LINK_SECRET` is generated. The keys:
- `MONGO_URI`, `YOUTUBE_API_KEY`, `ANTHROPIC_API_KEY`, `RATING_LINK_SECRET`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `RESEND_API_KEY`

To fill the rest, read the current value first, so the generated `RATING_LINK_SECRET` is kept, then write
the full JSON:

```bash
aws secretsmanager get-secret-value --secret-id kavix-learning-app-prod --profile dsylvesteriii --query SecretString --output text
# edit into secrets.json (NEVER commit this file; delete it afterwards)
aws secretsmanager put-secret-value --secret-id kavix-learning-app-prod --secret-string file://secrets.json --profile dsylvesteriii
```

A running function keeps the values it read at cold start. After changing the secret, force new cold
starts by redeploying or changing any function setting.

`MONGO_URI` points at the existing Atlas cluster; the database name comes from `MONGO_DB=youtube_digest`.
Lambda functions (outside a VPC) have changing public IPs, so the Atlas IP access list has to allow
`0.0.0.0/0`.

## Deploy

1. Build the UI: `cd ui && npx ng build`. The output goes to `ui/dist/kavix-learning-ui/browser`; synth
   fails if it is missing.
2. Confirm the account: `aws sts get-caller-identity --profile dsylvesteriii` (expect 318205107378).
3. Deploy:
   ```bash
   cd infra/aws && npm install
   npx cdk deploy --profile dsylvesteriii -c alarmEmail=dsylvesteriii@gmail.com --require-approval never
   ```
   Always pass `alarmEmail`, or the email subscription is dropped. Docker must be running, because the
   image is built locally.
4. On a brand-new stack the secret is empty, so `/ready` returns 503 until it is filled. Fill it (above),
   then redeploy or update a function setting so the functions read it again.

## Checks after a deploy

- `/health` and `/ready` return 200 through `https://kavixlearning.dsylvester.ai`.
- The cloud Playwright suite passes:
  ```bash
  cd e2e && E2E_BASE_URL=https://kavixlearning.dsylvester.ai npx playwright test
  ```
- `aws scheduler get-schedule --name kavix-learning-daily-digest-prod --profile dsylvesteriii` shows
  `State: ENABLED`.

## Google OAuth and Auth0

- Google Cloud Console: the OAuth client's authorized redirect URI is
  `https://kavixlearning.dsylvester.ai/oauth/google/callback`.
- Auth0: the SPA application allows `https://kavixlearning.dsylvester.ai` as a callback, logout URL and web
  origin.
