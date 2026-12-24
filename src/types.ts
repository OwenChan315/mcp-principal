/**
 * An authenticated caller, resolved by the host from transport context
 * (an OAuth access token, a session cookie, an API key, ...).
 *
 * `id` must be stable and unique within `tenant` when tenants are in use.
 * `roles` are free-form names interpreted by the access policy.
 */
export interface Principal {
  readonly id: string;
  readonly roles: readonly string[];
  readonly tenant?: string;
}

/** The minimum a tool must provide to be evaluated against a policy. */
export interface NamedTool {
  readonly name: string;
}
