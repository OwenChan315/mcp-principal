import type { NamedTool, Principal } from "./types.js";

/**
 * Role-based access policy for tool names.
 *
 * - Lookup is deny by default: a tool is allowed only if a pattern in `allow`
 *   matches it for one of the principal's roles.
 * - An explicit `deny` match wins over any `allow` match.
 * - The role key `"*"` applies to every authenticated principal.
 * - Patterns are tool names with `*` wildcards: `expense.*`, `report.*.read`, `*`.
 */
export interface AccessPolicy {
  readonly allow: Readonly<Record<string, readonly string[]>>;
  readonly deny?: Readonly<Record<string, readonly string[]>>;
}

export type AccessReason =
  | "allowed"
  | "denied-by-deny-rule"
  | "no-matching-allow-rule";

/** The outcome of evaluating one principal against one tool name. */
export interface AccessDecision {
  readonly allowed: boolean;
  readonly reason: AccessReason;
  /** Role whose rule matched, when a rule matched. */
  readonly role?: string;
  /** Pattern that matched, when a rule matched. */
  readonly pattern?: string;
}

const EVERYONE = "*";

function escapeRegExp(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Match a tool name against a policy pattern. `*` matches any characters;
 * everything else is literal (so `.` separates nothing special).
 */
export function matchesToolPattern(pattern: string, toolName: string): boolean {
  if (pattern === "*") return true;
  if (!pattern.includes("*")) return pattern === toolName;
  const source = pattern.split("*").map(escapeRegExp).join(".*");
  return new RegExp(`^${source}$`).test(toolName);
}

function findMatch(
  section: Readonly<Record<string, readonly string[]>> | undefined,
  roles: readonly string[],
  toolName: string,
): { role: string; pattern: string } | undefined {
  if (!section) return undefined;
  for (const role of roles) {
    for (const pattern of section[role] ?? []) {
      if (matchesToolPattern(pattern, toolName)) return { role, pattern };
    }
  }
  return undefined;
}

/**
 * Decide whether `principal` may call `toolName` under `policy`.
 * Explicit deny in any of the principal's roles overrides any allow.
 */
export function evaluateAccess(
  policy: AccessPolicy,
  principal: Principal,
  toolName: string,
): AccessDecision {
  const roles = [...new Set([...principal.roles, EVERYONE])];

  const denied = findMatch(policy.deny, roles, toolName);
  if (denied) {
    return { allowed: false, reason: "denied-by-deny-rule", ...denied };
  }

  const allowed = findMatch(policy.allow, roles, toolName);
  if (allowed) {
    return { allowed: true, reason: "allowed", ...allowed };
  }

  return { allowed: false, reason: "no-matching-allow-rule" };
}

/** Return the tools the principal may call, preserving the input order. */
export function filterTools<T extends NamedTool>(
  policy: AccessPolicy,
  principal: Principal,
  tools: readonly T[],
): T[] {
  return tools.filter(
    (tool) => evaluateAccess(policy, principal, tool.name).allowed,
  );
}
