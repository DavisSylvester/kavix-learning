/** The signed-in user has not connected a YouTube account yet. Routes answer 409. */
export class NotConnectedError extends Error {

  public constructor() {
    super('YouTube is not connected');
    this.name = 'NotConnectedError';
  }
}
