import { InvokeCommand, type LambdaClient } from '@aws-sdk/client-lambda';
import type { ILambdaInvoker } from '../interfaces/index.mjs';

/** ILambdaInvoker over the AWS SDK. */
export class AwsLambdaInvoker implements ILambdaInvoker {

  public constructor(private readonly client: LambdaClient) {}

  public async invokeAsync(functionName: string, payload: string): Promise<number> {
    const res = await this.client.send(new InvokeCommand({
      FunctionName: functionName,
      InvocationType: 'Event',
      Payload: new TextEncoder().encode(payload),
    }));
    return res.StatusCode ?? 0;
  }
}
