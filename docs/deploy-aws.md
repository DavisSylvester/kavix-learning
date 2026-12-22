# Deploying to AWS

CDK app in `infra/aws/` (one stack, `youtube-digest-app-prod`). Account `318205107378`, region `us-east-1`,
profile `dsylvesteriii` (pinned in `cdk.json`; `bin/infra.ts` throws if the resolved account differs).

Prefix `youtube-digest` (confirmed 2026-12-21) lives in `infra/aws/lib/naming.ts`. Changing it replaces every
deployed resource. Tags on all taggable resources: `application=youtube-daily-digest`, `environment=prod`.

## Architecture

```
Browser -> CloudFront (digest.dsylvester.ai, ACM cert, Route 53 A/AAAA)
             |- default  -> S3 youtube-digest-web-prod (OAC; CloudFront Function maps extension-less paths to /index.html)
             |- /v1/* /oauth/* /rate* /swagger* /health /ready -> ALB (no cache, all viewer headers except Host)
ALB youtube-digest-alb-prod (HTTP 80) -> ECS Fargate youtube-digest-api-prod (0.25 vCPU / 512 MiB, public subnets, no NAT)
Secrets Manager: youtube-digest-app-prod, youtube-digest-origin-verify-prod
MongoDB Atlas (external, public internet)
```

Origin lock-down: the ALB security group allows port 80 only from the CloudFront origin-facing managed prefix list,
and the listener answers 403 unless the `X-Origin-Verify` header matches the generated secret. CloudFront to ALB is
plain HTTP (the AWS-internal hop); the viewer side is HTTPS only. The header value is resolved by a CloudFormation
dynamic reference (not in the template, but readable in the CloudFront/ALB config by admins).

Resources: VPC `youtube-digest-vpc-prod`, cluster `youtube-digest-cluster-prod`, service/task family
`youtube-digest-api-prod`, roles `youtube-digest-api-task-prod` / `youtube-digest-api-exec-prod`, log group
`/youtube-digest/api-prod` (30 days), target group `youtube-digest-api-tg-prod`, security groups
`youtube-digest-alb-sg-prod` / `youtube-digest-api-sg-prod`, CloudFront function `youtube-digest-spa-rewrite-prod`.

Survives `cdk destroy` (RETAIN): both secrets. Everything else is destroyed (web bucket is emptied and deleted).

## Secrets

CDK creates `youtube-digest-app-prod` with empty values (only `RATING_LINK_SECRET` is generated). Fill the rest
(keys: MONGO_URI, YOUTUBE_API_KEY, ANTHROPIC_API_KEY, RATING_LINK_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, RESEND_API_KEY). First read the current value so the generated
`RATING_LINK_SECRET` is kept, then write the full JSON:

```bash
aws secretsmanager get-secret-value --secret-id youtube-digest-app-prod --profile dsylvesteriii --query SecretString --output text
# edit into secrets.json (NEVER commit this file; delete it afterwards)
aws secretsmanager put-secret-value --secret-id youtube-digest-app-prod --secret-string file://secrets.json --profile dsylvesteriii
```

`MONGO_URI` points at the existing Atlas cluster; the database name comes from `MONGO_DB=youtube_digest`. Allow
the Atlas IP access list to reach it from the task (tasks have changing public IPs and no NAT, so Atlas needs `0.0.0.0/0`
or a later move to a NAT/peering setup).

## Deploy

1. Build the UI: `cd ui && npx ng build` (output `ui/dist/youtube-daily-digest-ui/browser`; synth fails if missing).
2. Confirm the account: `aws sts get-caller-identity --profile dsylvesteriii` (expect 318205107378).
3. First deploy with the service stopped (secrets are empty, so /ready would fail and trigger rollback):

```bash
cd infra/aws && npm install
npx cdk deploy --profile dsylvesteriii -c desiredCount=0
```

4. Fill the secrets (above), then start the service: `npx cdk deploy --profile dsylvesteriii` (desiredCount defaults to 1).
5. Later UI-only or code releases: rebuild the UI, run the same deploy (the image and the S3 deployment are re-published; CloudFront is invalidated).

## Google OAuth

In Google Cloud Console, add this Authorized redirect URI to the OAuth client:
`https://digest.dsylvester.ai/oauth/google/callback`
Also add `https://digest.dsylvester.ai` as an Auth0 allowed callback/logout/web origin for the SPA application.
