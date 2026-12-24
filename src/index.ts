export type { NamedTool, Principal } from "./types.js";
export {
  evaluateAccess,
  filterTools,
  matchesToolPattern,
  type AccessDecision,
  type AccessPolicy,
  type AccessReason,
} from "./policy.js";
export {
  ForbiddenError,
  PrincipalError,
  UnauthenticatedError,
} from "./errors.js";
export type { AuditEvent, AuditOutcome, AuditSink } from "./audit.js";
export {
  PrincipalGate,
  type PrincipalGateOptions,
} from "./gate.js";
export {
  createPrincipalToolkit,
  type AuthorizationExtra,
  type PrincipalToolkit,
  type PrincipalToolkitOptions,
} from "./mcp.js";
