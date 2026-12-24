import type { AuditEvent, AuditSink } from "./audit.js";
import { ForbiddenError, UnauthenticatedError } from "./errors.js";
import {
  evaluateAccess,
  type AccessDecision,
  type AccessPolicy,
} from "./policy.js";
import type { NamedTool, Principal } from "./types.js";

/** Configuration for a {@link PrincipalGate}. */
export interface PrincipalGateOptions<C> {
  /** Role policy evaluated for every tool name. */
  readonly policy: AccessPolicy;
  /**
   * Turn adapter context into an authenticated principal.
   * Return null / undefined when the caller could not be authenticated.
   * A resolver must verify credentials; the gate only trusts its return value.
   */
  readonly resolve: (
    context: C,
  ) => Principal | null | undefined | Promise<Principal | null | undefined>;
  /** Optional audit destination. */
  readonly audit?: AuditSink;
  /** Clock used for audit timestamps. Defaults to the system clock. */
  readonly now?: () => Date;
  /** Called when the audit sink throws. Audit failures never fail a request. */
  readonly onAuditError?: (error: unknown, event: AuditEvent) => void;
}

/**
 * Authorization for MCP servers: one policy, two call sites.
 *
 * `listTools` filters `tools/list` to what the caller may see.
 * `call` (or `authorize`) enforces the same decision on `tools/call`,
 * so a caller that skips the listing cannot call a hidden tool.
 */
export class PrincipalGate<C = unknown> {
  private readonly policy: AccessPolicy;
  private readonly resolve: PrincipalGateOptions<C>["resolve"];
  private readonly audit: AuditSink | undefined;
  private readonly now: () => Date;
  private readonly onAuditError: PrincipalGateOptions<C>["onAuditError"];

  constructor(options: PrincipalGateOptions<C>) {
    this.policy = options.policy;
    this.resolve = options.resolve;
    this.audit = options.audit;
    this.now = options.now ?? (() => new Date());
    this.onAuditError = options.onAuditError;
  }

  private async emit(event: AuditEvent): Promise<void> {
    if (!this.audit) return;
    try {
      await this.audit.record(event);
    } catch (error) {
      this.onAuditError?.(error, event);
    }
  }

  private async authenticate(context: C): Promise<Principal> {
    const principal = await this.resolve(context);
    if (!principal) {
      await this.emit({
        at: this.now().toISOString(),
        outcome: "unauthenticated",
      });
      throw new UnauthenticatedError();
    }
    return principal;
  }

  /** Tools the caller may see in `tools/list`. Throws when unauthenticated. */
  async listTools<T extends NamedTool>(
    context: C,
    tools: readonly T[],
  ): Promise<T[]> {
    const principal = await this.authenticate(context);
    return tools.filter(
      (tool) => evaluateAccess(this.policy, principal, tool.name).allowed,
    );
  }

  /**
   * Decide one `tools/call`. Emits an audit event, then throws
   * {@link ForbiddenError} when the policy denies the tool.
   */
  async authorize(
    context: C,
    toolName: string,
  ): Promise<{ principal: Principal; decision: AccessDecision }> {
    const principal = await this.authenticate(context);
    const decision = evaluateAccess(this.policy, principal, toolName);
    const base = {
      at: this.now().toISOString(),
      tool: toolName,
      principalId: principal.id,
      roles: principal.roles,
      ...(principal.tenant !== undefined ? { tenant: principal.tenant } : {}),
    };

    if (!decision.allowed) {
      await this.emit({
        ...base,
        outcome: "deny",
        reason: decision.reason,
        role: decision.role,
        pattern: decision.pattern,
      });
      throw new ForbiddenError(principal.id, toolName, decision.reason);
    }

    await this.emit({
      ...base,
      outcome: "allow",
      reason: decision.reason,
      role: decision.role,
      pattern: decision.pattern,
    });
    return { principal, decision };
  }

  /** Authorize, then run `run` with the verified principal. */
  async call<R>(
    context: C,
    toolName: string,
    run: (principal: Principal) => R | Promise<R>,
  ): Promise<R> {
    const { principal } = await this.authorize(context, toolName);
    return await run(principal);
  }
}
