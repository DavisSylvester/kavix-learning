import * as fs from 'node:fs';
import * as path from 'node:path';
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { ENV_NAME, resourceName } from './naming';

const DOMAIN_NAME = 'digest.dsylvester.ai';
const SITE_URL = `https://${DOMAIN_NAME}`;
const HOSTED_ZONE_ID = 'Z084603532M2PA5E3QFC8';
const HOSTED_ZONE_NAME = 'dsylvester.ai';
const CONTAINER_PORT = 3101;
const ORIGIN_VERIFY_HEADER = 'X-Origin-Verify';

// Keys of the single JSON app secret; each becomes its own container env var.
const APP_SECRET_KEYS = [
  'MONGO_URI',
  'YOUTUBE_API_KEY',
  'ANTHROPIC_API_KEY',
  'RATING_LINK_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'RESEND_API_KEY',
] as const;

// Paths routed to the API (ALB) instead of S3.
const API_PATH_PATTERNS: readonly string[] = ['/v1/*', '/oauth/*', '/rate*', '/swagger*', '/health', '/ready'];

export interface AppStackProps extends StackProps {
  desiredCount: number;
  /** Email subscribed to the alerts topic. Passed at deploy time (`-c alarmEmail=...`), never committed. */
  alarmEmail?: string;
}

export class AppStack extends Stack {

  public constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    // ---- UI build must exist (built by the owner before deploy) ----
    const uiDist: string = path.resolve(__dirname, '../../../ui/dist/youtube-daily-digest-ui/browser');
    if (!fs.existsSync(path.join(uiDist, 'index.html'))) {
      throw new Error(`UI build not found at ${uiDist}. Run "npx ng build" in ui/ before synth/deploy.`);
    }

    // ---- Secrets ----
    const appSecret: secretsmanager.Secret = new secretsmanager.Secret(this, 'AppSecret', {
      secretName: resourceName('app'),
      description: 'youtube-daily-digest runtime secrets. Fill values with put-secret-value.',
      removalPolicy: RemovalPolicy.RETAIN,
      generateSecretString: {
        secretStringTemplate: JSON.stringify(Object.fromEntries(APP_SECRET_KEYS.map((k: string) => [k, '']))),
        generateStringKey: 'RATING_LINK_SECRET',
        excludePunctuation: true,
        passwordLength: 48,
      },
    });

    const originVerifySecret: secretsmanager.Secret = new secretsmanager.Secret(this, 'OriginVerifySecret', {
      secretName: resourceName('origin-verify'),
      description: 'Shared secret CloudFront sends to the ALB in X-Origin-Verify.',
      removalPolicy: RemovalPolicy.RETAIN,
      generateSecretString: {
        secretStringTemplate: '{}',
        generateStringKey: 'value',
        excludePunctuation: true,
        passwordLength: 40,
      },
    });
    // Resolved at deploy time through a CloudFormation dynamic reference, so the value is not in the
    // template, but it is visible to anyone who can read the CloudFront/ALB config. It only gates
    // origin access (defence in depth on top of the prefix list), so this is acceptable.
    const originVerifyValue: string = originVerifySecret.secretValueFromJson('value').unsafeUnwrap();

    // ---- Network (public subnets only, no NAT) ----
    const vpc: ec2.Vpc = new ec2.Vpc(this, 'Vpc', {
      vpcName: resourceName('vpc'),
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 }],
    });

    const albSg: ec2.SecurityGroup = new ec2.SecurityGroup(this, 'AlbSg', {
      vpc,
      securityGroupName: resourceName('alb-sg'),
      description: 'ALB: HTTP from CloudFront origin-facing prefix list only',
      allowAllOutbound: true,
    });
    const cloudFrontPrefixList: ec2.IPrefixList = ec2.PrefixList.fromLookup(this, 'CloudFrontPrefixList', {
      prefixListName: 'com.amazonaws.global.cloudfront.origin-facing',
    });
    albSg.addIngressRule(ec2.Peer.prefixList(cloudFrontPrefixList.prefixListId), ec2.Port.tcp(80), 'CloudFront origin-facing');

    const serviceSg: ec2.SecurityGroup = new ec2.SecurityGroup(this, 'ServiceSg', {
      vpc,
      securityGroupName: resourceName('api-sg'),
      description: 'API tasks: container port from the ALB only',
      allowAllOutbound: true,
    });
    serviceSg.addIngressRule(albSg, ec2.Port.tcp(CONTAINER_PORT), 'ALB to API');

    // ---- ECS ----
    const cluster: ecs.Cluster = new ecs.Cluster(this, 'Cluster', {
      clusterName: resourceName('cluster'),
      vpc,
    });

    const logGroup: logs.LogGroup = new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `/youtube-digest/api-${ENV_NAME}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const ecsTasks: iam.ServicePrincipal = new iam.ServicePrincipal('ecs-tasks.amazonaws.com');
    const taskRole: iam.Role = new iam.Role(this, 'TaskRole', {
      roleName: resourceName('api-task'),
      assumedBy: ecsTasks,
    });
    const executionRole: iam.Role = new iam.Role(this, 'ExecRole', {
      roleName: resourceName('api-exec'),
      assumedBy: ecsTasks,
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AmazonECSTaskExecutionRolePolicy')],
    });

    const taskDef: ecs.FargateTaskDefinition = new ecs.FargateTaskDefinition(this, 'TaskDef', {
      family: resourceName('api'),
      cpu: 256,
      memoryLimitMiB: 512,
      runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
      taskRole,
      executionRole,
    });

    const secretEnv: Record<string, ecs.Secret> = Object.fromEntries(
      APP_SECRET_KEYS.map((k: string): [string, ecs.Secret] => [k, ecs.Secret.fromSecretsManager(appSecret, k)]),
    );

    taskDef.addContainer('api', {
      containerName: 'api',
      image: ecs.ContainerImage.fromAsset(path.resolve(__dirname, '../../..'), {
        file: 'Dockerfile',
        platform: Platform.LINUX_AMD64,
      }),
      logging: ecs.LogDrivers.awsLogs({ logGroup, streamPrefix: 'api' }),
      portMappings: [{ containerPort: CONTAINER_PORT }],
      environment: {
        NODE_ENV: 'production',
        PORT: String(CONTAINER_PORT),
        LOG_LEVEL: 'info',
        MONGO_DB: 'youtube_digest',
        AUTH0_DOMAIN: 'auth-mgmt-it.us.auth0.com',
        AUTH0_AUDIENCE: 'https://api.youtube-digest.local',
        CORS_ORIGINS: SITE_URL,
        APP_BASE_URL: SITE_URL,
        WEB_BASE_URL: SITE_URL,
        GOOGLE_REDIRECT_URI: `${SITE_URL}/oauth/google/callback`,
        RANKER_FALLBACK: 'claude',
        CLAUDE_MODEL: 'claude-opus-5-5',
        // Unreachable from AWS on purpose: the app falls back to Claude after its 3s check.
        LOCAL_AI_BASE_URL: 'http://127.0.0.1:11434',
        DIGEST_CRON: '0 5 * * *',
        DIGEST_TZ: 'America/Chicago',
        EMAIL_TO: '',
        EMAIL_FROM: '',
      },
      secrets: secretEnv,
      healthCheck: {
        command: ['CMD-SHELL', `bun -e "fetch('http://127.0.0.1:${CONTAINER_PORT}/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`],
        interval: Duration.seconds(30),
        timeout: Duration.seconds(5),
        retries: 3,
        startPeriod: Duration.seconds(30),
      },
    });

    const service: ecs.FargateService = new ecs.FargateService(this, 'Service', {
      serviceName: resourceName('api'),
      cluster,
      taskDefinition: taskDef,
      desiredCount: props.desiredCount,
      assignPublicIp: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroups: [serviceSg],
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      circuitBreaker: { enable: true, rollback: true },
      enableExecuteCommand: true,
      healthCheckGracePeriod: Duration.seconds(60),
    });

    // ---- ALB (HTTP from CloudFront only; prefix list + secret header) ----
    const alb: elbv2.ApplicationLoadBalancer = new elbv2.ApplicationLoadBalancer(this, 'Alb', {
      loadBalancerName: resourceName('alb'),
      vpc,
      internetFacing: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup: albSg,
    });

    const targetGroup: elbv2.ApplicationTargetGroup = new elbv2.ApplicationTargetGroup(this, 'TargetGroup', {
      targetGroupName: resourceName('api-tg'),
      vpc,
      port: CONTAINER_PORT,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targetType: elbv2.TargetType.IP,
      targets: [service],
      deregistrationDelay: Duration.seconds(30),
      healthCheck: {
        path: '/ready',
        healthyHttpCodes: '200',
        interval: Duration.seconds(30),
        timeout: Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
    });

    const listener: elbv2.ApplicationListener = alb.addListener('Http', {
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      open: false,
      defaultAction: elbv2.ListenerAction.fixedResponse(403, { contentType: 'text/plain', messageBody: 'Forbidden' }),
    });
    listener.addAction('VerifiedOrigin', {
      priority: 1,
      conditions: [elbv2.ListenerCondition.httpHeader(ORIGIN_VERIFY_HEADER, [originVerifyValue])],
      action: elbv2.ListenerAction.forward([targetGroup]),
    });

    // ---- Web bucket ----
    const webBucket: s3.Bucket = new s3.Bucket(this, 'WebBucket', {
      bucketName: resourceName('web'),
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ---- DNS + certificate ----
    const zone: route53.IHostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', {
      hostedZoneId: HOSTED_ZONE_ID,
      zoneName: HOSTED_ZONE_NAME,
    });
    const certificate: acm.Certificate = new acm.Certificate(this, 'Certificate', {
      domainName: DOMAIN_NAME,
      validation: acm.CertificateValidation.fromDns(zone),
    });

    // ---- CloudFront ----
    // SPA fallback only for the S3 behavior: extension-less paths -> /index.html.
    const spaRewrite: cloudfront.Function = new cloudfront.Function(this, 'SpaRewrite', {
      functionName: resourceName('spa-rewrite'),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        [
          'function handler(event) {',
          '  var request = event.request;',
          '  var uri = request.uri;',
          "  var last = uri.substring(uri.lastIndexOf('/') + 1);",
          "  if (last.indexOf('.') === -1) { request.uri = '/index.html'; }",
          '  return request;',
          '}',
        ].join('\n'),
      ),
    });

    const apiOrigin: origins.LoadBalancerV2Origin = new origins.LoadBalancerV2Origin(alb, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
      customHeaders: { [ORIGIN_VERIFY_HEADER]: originVerifyValue },
    });
    const apiBehavior: cloudfront.BehaviorOptions = {
      origin: apiOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    };
    const additionalBehaviors: Record<string, cloudfront.BehaviorOptions> = Object.fromEntries(
      API_PATH_PATTERNS.map((p: string): [string, cloudfront.BehaviorOptions] => [p, apiBehavior]),
    );

    const distribution: cloudfront.Distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: resourceName('web'),
      domainNames: [DOMAIN_NAME],
      certificate,
      defaultRootObject: 'index.html',
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        compress: true,
        functionAssociations: [{ function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors,
    });

    new s3deploy.BucketDeployment(this, 'WebDeployment', {
      sources: [s3deploy.Source.asset(uiDist)],
      destinationBucket: webBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new route53.ARecord(this, 'AliasA', {
      zone,
      recordName: DOMAIN_NAME,
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
    });
    new route53.AaaaRecord(this, 'AliasAAAA', {
      zone,
      recordName: DOMAIN_NAME,
      target: route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution)),
    });

    // ---- Alarms -> SNS (email) ----
    const alertsTopic: sns.Topic = new sns.Topic(this, 'AlertsTopic', {
      topicName: resourceName('alerts'),
      displayName: 'YouTube Digest alerts',
    });
    if (props.alarmEmail) {
      // The owner must click "Confirm subscription" in the email AWS sends.
      alertsTopic.addSubscription(new subscriptions.EmailSubscription(props.alarmEmail));
    }
    const alarmAction: cwActions.SnsAction = new cwActions.SnsAction(alertsTopic);
    const addAlarm: (alarm: cloudwatch.Alarm) => void = (alarm: cloudwatch.Alarm): void => {
      alarm.addAlarmAction(alarmAction);
      alarm.addOkAction(alarmAction);
    };

    // 1. No healthy API task behind the ALB (task crashed, failed deploy, DB down -> /ready fails).
    addAlarm(new cloudwatch.Alarm(this, 'NoHealthyTargetsAlarm', {
      alarmName: resourceName('no-healthy-targets'),
      alarmDescription: 'No healthy API task behind the ALB for 5 minutes (/ready failing or task stopped).',
      metric: targetGroup.metrics.healthyHostCount({ period: Duration.minutes(1), statistic: 'Minimum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 5,
      datapointsToAlarm: 5,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    }));

    // 2. API returning 5xx.
    addAlarm(new cloudwatch.Alarm(this, 'Api5xxAlarm', {
      alarmName: resourceName('api-5xx'),
      alarmDescription: 'API returned 5 or more 5xx responses in 5 minutes.',
      metric: targetGroup.metrics.httpCodeTarget(elbv2.HttpCodeTarget.TARGET_5XX_COUNT, { period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // 3. Any error-level log line (run failed, delivery failed, scheduled digest crashed, ...).
    const metricNamespace: string = 'YoutubeDigest';
    const errorFilter: logs.MetricFilter = new logs.MetricFilter(this, 'ErrorLogFilter', {
      logGroup,
      filterName: resourceName('error-logs'),
      filterPattern: logs.FilterPattern.stringValue('$.level', '=', 'error'),
      metricNamespace,
      metricName: 'ErrorLogs',
      metricValue: '1',
      defaultValue: 0,
    });
    addAlarm(new cloudwatch.Alarm(this, 'ErrorLogsAlarm', {
      alarmName: resourceName('error-logs'),
      alarmDescription: `Error logged by the API. See log group ${logGroup.logGroupName}.`,
      metric: errorFilter.metric({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // 4. Daily digest did not finish in the last 24 hours (cron missed, task restarting at 05:00, ...).
    //    defaultValue 0 keeps hourly datapoints flowing (request logs every 30s), so 24 zero-hours in a
    //    row means no "Daily digest finished" line. If the task logs nothing at all, alarm 1 fires instead.
    const digestFilter: logs.MetricFilter = new logs.MetricFilter(this, 'DigestFinishedFilter', {
      logGroup,
      filterName: resourceName('digest-finished'),
      filterPattern: logs.FilterPattern.stringValue('$.message', '=', 'Daily digest finished'),
      metricNamespace,
      metricName: 'DailyDigestFinished',
      metricValue: '1',
      defaultValue: 0,
    });
    addAlarm(new cloudwatch.Alarm(this, 'DigestMissedAlarm', {
      alarmName: resourceName('digest-missed'),
      alarmDescription: 'No "Daily digest finished" log line in the last 24 hours (cron is 05:00 America/Chicago).',
      metric: digestFilter.metric({ period: Duration.hours(1), statistic: 'Sum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 24,
      datapointsToAlarm: 24,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // ---- Outputs ----
    new CfnOutput(this, 'AlertsTopicArn', { value: alertsTopic.topicArn });
    new CfnOutput(this, 'SiteUrl', { value: SITE_URL });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'AlbDnsName', { value: alb.loadBalancerDnsName });
    new CfnOutput(this, 'AppSecretName', { value: appSecret.secretName });
    new CfnOutput(this, 'AppSecretArn', { value: appSecret.secretArn });
    new CfnOutput(this, 'ClusterName', { value: cluster.clusterName });
    new CfnOutput(this, 'ServiceName', { value: service.serviceName });
    new CfnOutput(this, 'LogGroupName', { value: logGroup.logGroupName });
  }
}
