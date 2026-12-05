/** Errors services throw; the REST layer maps them to status codes, MCP and chat to messages. */
export class HubError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter?: number
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new HubError(`${what} not found`, 404);
export const forbidden = (why = "You don't have access to this") => new HubError(why, 403);
export const badRequest = (why: string) => new HubError(why, 400);
export const unauthorized = (why = "Sign in first") => new HubError(why, 401);
