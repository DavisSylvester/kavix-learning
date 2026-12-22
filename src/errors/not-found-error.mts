/** The requested record does not exist. Routers turn this into a 404. */
export class NotFoundError extends Error {

  public constructor(public readonly entity: string, public readonly id: string) {
    super(`${entity} not found: ${id}`);
    this.name = 'NotFoundError';
  }
}
