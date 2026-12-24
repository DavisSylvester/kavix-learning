# Upgrade path: containers behind an internal load balancer

Kavix Learning runs on AWS Lambda since 2026-12-23 (see [deploy-aws.md](deploy-aws.md)). This page is the
documented way back to containers, for the day Lambda stops fitting. Examples: a run that needs more than
15 minutes, steady traffic where an always-on task is cheaper, or long-lived connections.

It is the ECS Fargate setup used before the move, with one change: the load balancer is **internal**
(no public IPs) and CloudFront reaches it through a **CloudFront VPC origin**.

## When to take it

- A worker job regularly gets close to Lambda's 15-minute limit, and splitting it (one invoke per topic) is
  not enough.
- Traffic is steady enough that Lambda costs more than one small Fargate task (roughly 30+ requests a
  minute, around the clock).
- More container apps arrive in this account, so one shared load balancer can serve all of them (route by
  host name, one target group per app).

## What it costs (us-east-1 list prices, 2026-12)

| Item | Public ALB (before 2026-12-23) | Internal ALB + VPC origin |
|---|---|---|
| Load balancer (fixed + light LCU) | ~$17-18 | ~$17-18 |
| Load balancer public IPv4 (2 AZs × $0.005/h) | ~$7.30 | **$0** |
| Fargate 0.25 vCPU / 0.5 GB, 24/7 | ~$9 | ~$9 |
| Task public IPv4 for outbound calls | ~$3.65 | ~$3.65 |
| Secrets, logs, alarms, S3, CloudFront | ~$2-3 | ~$2-3 |
| **Total** | **~$40** | **~$33** |

The task keeps one public IP: it is the cheapest way out to the YouTube API, Claude, MongoDB Atlas, ECR and
Secrets Manager. A NAT gateway (~$32+/month) or interface VPC endpoints (~$7/month each) cost more.
Graviton (ARM64) Fargate cuts the task line by ~20%, and Fargate Spot by ~70% (with interruption risk).

## How

1. **Restore the ECS stack code** from git: `git show b86af93:infra/aws/lib/app-stack.ts` is the last
   version with ECS, ALB and VPC (main before the Lambda move). Keep the Lambda changes
   (dispatcher, worker) in the app. With `WORKER_FUNCTION_NAME` empty the API uses the in-process
   dispatcher, and with `DIGEST_CRON` set it schedules the digest itself, so the same image works on ECS.
2. **Make the load balancer internal:**
   - `internetFacing: false` on the `ApplicationLoadBalancer`.
   - Put it in **private** subnets, or in public subnets with no public IPs. With `natGateways: 0`, private
     isolated subnets are fine for the ALB, because it only receives traffic.
   - The tasks stay in public subnets with `assignPublicIp: true`, so they can reach the internet.
3. **Point CloudFront at it through a VPC origin:**
   - `origins.VpcOrigin.withApplicationLoadBalancer(alb, { protocolPolicy: HTTP_ONLY })` (aws-cdk-lib
     `aws-cloudfront-origins`).
   - CloudFront creates a managed ENI in the VPC. Allow inbound port 80 on the ALB security group from the
     CloudFront VPC origin's security group (CDK can add the rule, or use the
     `CloudFront-VPCOrigins-Service-SG` group CloudFront creates).
   - The ALB is no longer reachable from the internet, so the `X-Origin-Verify` header and its secret, and
     the CloudFront prefix-list rule, are no longer needed. Keep the header for one deploy during the
     switch, then remove it.
4. **Stop the Lambda path:** remove the API function from the CloudFront behaviors. Disable the
   EventBridge Scheduler (the ECS task's croner takes over the 05:00 digest), then remove the functions.
   Never run both schedules: two schedules send two digests.
5. **Alarms:** bring back `no-healthy-targets` (ALB target group) and `api-5xx` (target 5xx). Point the
   `error-logs` and `digest-missed` metric filters back at the task's log group.
6. **Verify:**
   - `/health` and `/ready` return 200 through CloudFront.
   - Cloud Playwright suite passes: `E2E_BASE_URL=https://kavixlearning.dsylvester.ai npx playwright test`.
   - A topic search returns results.
   - The ALB has no public IPs: `aws ec2 describe-network-interfaces --filters Name=description,Values="ELB app/kavix-learning-alb-prod*"` shows no `Association.PublicIp`.

## Sharing one load balancer across apps

Once more than one container app lives in account 318205107378:

- Move the ALB into its own stack with its own prefix and tag (for example `platform`), as the AWS naming
  rules require.
- Each app stack adds a target group plus a listener rule matching its host header (or a path) on the
  shared listener. The default is 100 rules per listener.
- Trade-offs:
  - A bad listener change affects every app.
  - The shared stack cannot be deleted while apps use it.
  - Costs are split by convention, not by AWS.
