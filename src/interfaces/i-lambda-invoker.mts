/** The one Lambda call the dispatcher needs: an asynchronous (`Event`) invoke. */
export interface ILambdaInvoker {
  invokeAsync(functionName: string, payload: string): Promise<number>;
}
