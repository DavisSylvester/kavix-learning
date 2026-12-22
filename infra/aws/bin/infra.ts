import { App, Tags } from 'aws-cdk-lib';
import { AppStack } from '../lib/app-stack';
import { APPLICATION_TAG, AWS_ACCOUNT, AWS_PROFILE, AWS_REGION, ENV_NAME, resourceName } from '../lib/naming';

const app: App = new App();

// Account guard: the CLI resolves CDK_DEFAULT_ACCOUNT from the active profile.
// Fail loudly (locally and in CI) if it is not the expected account.
const resolvedAccount: string | undefined = process.env.CDK_DEFAULT_ACCOUNT;
if (resolvedAccount !== AWS_ACCOUNT) {
  throw new Error(
    `Wrong AWS account: resolved "${resolvedAccount ?? 'none'}", expected "${AWS_ACCOUNT}". ` +
      `Use --profile ${AWS_PROFILE} (pinned in cdk.json) and make sure the session is logged in.`,
  );
}

const desiredCount: number = Number(app.node.tryGetContext('desiredCount') ?? 1);

const stack: AppStack = new AppStack(app, resourceName('app'), {
  stackName: resourceName('app'),
  env: { account: AWS_ACCOUNT, region: AWS_REGION },
  desiredCount,
  alarmEmail: (app.node.tryGetContext('alarmEmail') as string | undefined) ?? process.env.ALARM_EMAIL,
});

Tags.of(stack).add('application', APPLICATION_TAG);
Tags.of(stack).add('environment', ENV_NAME);
