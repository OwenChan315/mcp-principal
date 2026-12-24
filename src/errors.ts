/** Base class for authorization failures raised by the gate. */
export class PrincipalError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PrincipalError";
    this.code = code;
  }
}

/** No authenticated principal could be resolved from the request context. */
export class UnauthenticatedError extends PrincipalError {
  constructor(message = "No authenticated principal for this request.") {
    super("UNAUTHENTICATED", message);
    this.name = "UnauthenticatedError";
  }
}

/** The principal is authenticated but the policy does not allow this tool. */
export class ForbiddenError extends PrincipalError {
  readonly tool: string;
  readonly principalId: string;

  constructor(principalId: string, tool: string, detail?: string) {
    super(
      "FORBIDDEN",
      `Principal "${principalId}" is not allowed to call tool "${tool}"` +
        (detail ? ` (${detail}).` : "."),
    );
    this.name = "ForbiddenError";
    this.tool = tool;
    this.principalId = principalId;
  }
}
