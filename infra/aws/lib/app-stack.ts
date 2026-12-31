import * as fs from 'node:fs';
import * as path from 'node:path';
import { CfnOutput, Duration, RemovalPolicy, Stack, TimeZone, type StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as schedulerTargets from 'aws-cdk-lib/aws-scheduler-targets';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';
import { ENV_NAME, resourceName } from './naming';

const DOMAIN_NAME = 'kavixlearning.dsylvester.ai';
const SITE_URL = `https://${DOMAIN_NAME}`;
const HOSTED_ZONE_ID = 'Z084603532M2PA5E3QFC8';
const HOSTED_ZONE_NAME = 'dsylvester.ai';
const APP_PORT = 3101;
const ORIGIN_VERIFY_HEADER = 'X-Origin-Verify';

// Keys of the single JSON app secret. The app reads the secret at start-up (APP_SECRET_ARN).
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
// Do not add keys above: changing the template makes CloudFormation generate a NEW secret value, wiping every key.
// Keys added by hand to the live secret since: OWNER_SUB, FCM_SERVICE_ACCOUNT_JSON, and for invites (Manage > Users)
// AUTH0_MGMT_CLIENT_ID, AUTH0_MGMT_CLIENT_SECRET, ACCESS_CHECK_SECRET (see docs/user-invites.md).

// Paths routed to the API Lambda instead of S3.
const API_PATH_PATTERNS: readonly string[] = ['/v1/*', '/oauth/*', '/rate*', '/swagger*', '/health', '/ready'];

export interface AppStackProps extends StackProps {
  /** Email subscribed to the alerts topic. Passed at deploy time (`-c alarmEmail=...`), never committed. */
  alarmEmail?: string;
}

export class AppStack extends Stack {

  public constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    // ---- UI build must exist (built by the owner before deploy) ----
    const uiDist: string = path.resolve(__dirname, '../../../ui/dist/kavix-learning-ui/browser');
    if (!fs.existsSync(path.join(uiDist, 'index.html'))) {
      throw new Error(`UI build not found at ${uiDist}. Run "npx ng build" in ui/ before synth/deploy.`);
    }

    // ---- Secrets ----
    const appSecret: secretsmanager.Secret = new secretsmanager.Secret(this, 'AppSecret', {
      secretName: resourceName('app'),
      description: 'kavix-learning runtime secrets. Fill values with put-secret-value.',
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
      description: 'Shared secret CloudFront sends to the API Lambda in X-Origin-Verify.',
      removalPolicy: RemovalPolicy.RETAIN,
      generateSecretString: {
        secretStringTemplate: '{}',
        generateStringKey: 'value',
        excludePunctuation: true,
        passwordLength: 40,
      },
    });
    // Resolved at deploy time through a CloudFormation dynamic reference, so the value is not in the
    // template, but it is visible to anyone who can read the CloudFront or Lambda config. It only gates
    // origin access (requests that skip CloudFront get 403), so this is acceptable.
    const originVerifyValue: string = originVerifySecret.secretValueFromJson('value').unsafeUnwrap();

    // API function logs (the group the ECS task used, kept so log history and filters carry over).
    const logGroup: logs.LogGroup = new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `/kavix-learning/api-${ENV_NAME}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Settings for both Lambda functions (secrets are read from Secrets Manager at start-up).
    const appEnv: Record<string, string> = {
      NODE_ENV: 'production',
      PORT: String(APP_PORT),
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
      EMAIL_TO: '',
      EMAIL_FROM: '',
    };

    // ---- Lambda (same image, run through the Lambda Web Adapter) ----
    // api: answers HTTP through its function URL (CloudFront only, checked by X-Origin-Verify).
    // worker: runs searches and the daily digest; the API invokes it asynchronously and
    // EventBridge Scheduler invokes it at 05:00 America/Chicago.
    const imageCode: lambda.DockerImageCode = lambda.DockerImageCode.fromImageAsset(path.resolve(__dirname, '../../..'), {
      file: 'Dockerfile',
      platform: Platform.LINUX_AMD64,
    });
    const lambdaEnv: Record<string, string> = {
      ...appEnv,
      APP_SECRET_ARN: appSecret.secretArn,
      REPORTS_DIR: '/tmp/reports',
      HOME: '/tmp',
      BUN_RUNTIME_TRANSPILER_CACHE_PATH: '0',
    };

    const workerLogs: logs.LogGroup = new logs.LogGroup(this, 'WorkerLogs', {
      logGroupName: `/kavix-learning/worker-${ENV_NAME}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const workerFn: lambda.DockerImageFunction = new lambda.DockerImageFunction(this, 'WorkerFn', {
      functionName: resourceName('worker'),
      description: 'Kavix Learning worker: topic and subscription runs, daily digest',
      code: imageCode,
      architecture: lambda.Architecture.X86_64,
      memorySize: 1024,
      timeout: Duration.minutes(15),
      logGroup: workerLogs,
      // A retry would repeat a run and send a second digest; failures are logged and alarmed instead.
      retryAttempts: 0,
      maxEventAge: Duration.hours(1),
      environment: { ...lambdaEnv, WORKER_MODE: 'true' },
    });

    const apiFn: lambda.DockerImageFunction = new lambda.DockerImageFunction(this, 'ApiFn', {
      functionName: resourceName('api'),
      description: 'Kavix Learning HTTP API',
      code: imageCode,
      architecture: lambda.Architecture.X86_64,
      memorySize: 1024,
      timeout: Duration.seconds(30),
      logGroup,
      environment: { ...lambdaEnv, WORKER_FUNCTION_NAME: workerFn.functionName, ORIGIN_VERIFY_VALUE: originVerifyValue },
    });
    appSecret.grantRead(apiFn);
    appSecret.grantRead(workerFn);
    workerFn.grantInvoke(apiFn);
    const apiFnUrl: lambda.FunctionUrl = apiFn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE });

    new scheduler.Schedule(this, 'DailyDigestSchedule', {
      scheduleName: resourceName('daily-digest'),
      description: 'Daily digest at 05:00 America/Chicago',
      schedule: scheduler.ScheduleExpression.cron({ minute: '0', hour: '5', timeZone: TimeZone.AMERICA_CHICAGO }),
      target: new schedulerTargets.LambdaInvoke(workerFn, {
        input: scheduler.ScheduleTargetInput.fromObject({ type: 'daily' }),
        retryAttempts: 0,
      }),
      // The only 05:00 trigger: the Lambda functions never set DIGEST_CRON.
      enabled: true,
    });

    new scheduler.Schedule(this, 'WeeklySummarySchedule', {
      scheduleName: resourceName('weekly-summary'),
      description: 'Weekly tuning summary email, Sunday 08:00 America/Chicago',
      schedule: scheduler.ScheduleExpression.cron({ minute: '0', hour: '8', weekDay: 'SUN', timeZone: TimeZone.AMERICA_CHICAGO }),
      target: new schedulerTargets.LambdaInvoke(workerFn, {
        input: scheduler.ScheduleTargetInput.fromObject({ type: 'weekly' }),
        retryAttempts: 0,
      }),
      enabled: true,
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

    const apiOrigin: cloudfront.IOrigin = new origins.FunctionUrlOrigin(apiFnUrl, {
      customHeaders: { [ORIGIN_VERIFY_HEADER]: originVerifyValue },
      readTimeout: Duration.seconds(30),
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
      displayName: 'Kavix Learning alerts',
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

    // 1. API Lambda crashing or timing out.
    addAlarm(new cloudwatch.Alarm(this, 'ApiErrorsAlarm', {
      alarmName: resourceName('api-errors'),
      alarmDescription: 'API Lambda errors (crash or timeout) in the last 5 minutes.',
      metric: apiFn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // 2. API returning 5xx (function URL metric).
    addAlarm(new cloudwatch.Alarm(this, 'Api5xxAlarm', {
      alarmName: resourceName('api-5xx'),
      alarmDescription: 'API returned 5 or more 5xx responses in 5 minutes.',
      metric: apiFn.metric('Url5xxCount', { period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // 2b. Worker crashing or hitting its 15-minute limit (runs and the daily digest).
    addAlarm(new cloudwatch.Alarm(this, 'WorkerErrorsAlarm', {
      alarmName: resourceName('worker-errors'),
      alarmDescription: 'Worker Lambda errors (crash or 15-minute timeout).',
      metric: workerFn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 1,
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
    // Same metric from the worker's log group, so the one alarm covers both functions.
    new logs.MetricFilter(this, 'WorkerErrorLogFilter', {
      logGroup: workerLogs,
      filterName: resourceName('worker-error-logs'),
      filterPattern: logs.FilterPattern.stringValue('$.level', '=', 'error'),
      metricNamespace,
      metricName: 'ErrorLogs',
      metricValue: '1',
      defaultValue: 0,
    });
    addAlarm(new cloudwatch.Alarm(this, 'ErrorLogsAlarm', {
      alarmName: resourceName('error-logs'),
      alarmDescription: `Error logged by the API or worker. See ${logGroup.logGroupName} and ${workerLogs.logGroupName}.`,
      metric: errorFilter.metric({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }));

    // 4. Daily digest did not finish in the last 24 hours (schedule missed, worker failed, ...).
    //    The worker logs only when it runs, so hours with no data count as "not finished" (BREACHING):
    //    the alarm fires when none of the last 24 hours had a "Daily digest finished" line.
    const digestFilter: logs.MetricFilter = new logs.MetricFilter(this, 'WorkerDigestFinishedFilter', {
      logGroup: workerLogs,
      filterName: resourceName('digest-finished'),
      filterPattern: logs.FilterPattern.stringValue('$.message', '=', 'Daily digest finished'),
      metricNamespace,
      metricName: 'DailyDigestFinished',
      metricValue: '1',
      defaultValue: 0,
    });
    addAlarm(new cloudwatch.Alarm(this, 'DigestMissedAlarm', {
      alarmName: resourceName('digest-missed'),
      alarmDescription: 'No "Daily digest finished" log line in the last 24 hours (EventBridge Scheduler, 05:00 America/Chicago).',
      metric: digestFilter.metric({ period: Duration.hours(1), statistic: 'Sum' }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 24,
      datapointsToAlarm: 24,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    }));

    // ---- Outputs ----
    new CfnOutput(this, 'AlertsTopicArn', { value: alertsTopic.topicArn });
    new CfnOutput(this, 'SiteUrl', { value: SITE_URL });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'AppSecretName', { value: appSecret.secretName });
    new CfnOutput(this, 'AppSecretArn', { value: appSecret.secretArn });
    new CfnOutput(this, 'LogGroupName', { value: logGroup.logGroupName });
    new CfnOutput(this, 'ApiFunctionUrl', { value: apiFnUrl.url });
    new CfnOutput(this, 'WorkerFunctionName', { value: workerFn.functionName });
  }
}
