/** What happened to one authorization attempt. */
export type AuditOutcome = "allow" | "deny" | "unauthenticated";

/** One auditable authorization decision. */
export interface AuditEvent {
  /** ISO-8601 timestamp. */
  readonly at: string;
  readonly outcome: AuditOutcome;
  readonly tool?: string;
  readonly principalId?: string;
  readonly tenant?: string;
  readonly roles?: readonly string[];
  readonly reason?: string;
  readonly role?: string;
  readonly pattern?: string;
}

/** Destination for audit events. Throw only if a failed write must be visible. */
export interface AuditSink {
  record(event: AuditEvent): void | Promise<void>;
}
