# Design

## The gap this fills

An MCP server exposes tools. A host (an AI client) asks for `tools/list` and then calls `tools/call`. When the server runs over HTTP and serves several people, the protocol itself says nothing about who may see or call which tool:

- `tools/list` is the same for everyone unless the server filters it.
- Nothing stops a client from calling a tool name it never listed.

Two layers can answer "who is this": the transport (OAuth `authInfo`, a session, a gateway header) and the agent (prompt-level rules). The transport can prove identity but knows nothing about tools. The prompt knows the rules but cannot enforce them. `mcp-principal` sits between them and applies a role policy to tool names on both paths.

## Invariants

1. **One evaluation.** `listTools` and `authorize` both call `evaluateAccess(policy, principal, toolName)`. There is no second copy of the rule.
2. **Deny by default.** No matching allow rule means no access. Visibility and callability have the same answer.
3. **Deny wins.** An explicit deny for any of the principal's roles overrides any allow.
4. **Fail closed.** `resolve` returning null throws `UnauthenticatedError`; there is no implicit anonymous principal.
5. **Identity does not come from tool arguments.** `handle` receives the `Principal` from the resolver, never a name found in `args`.
6. **Audit cannot break a request.** A throwing sink is reported through `onAuditError`; the decision stands.
7. **Authorization precedes business code.** In `createPrincipalToolkit`, `handle` is called only after the gate's `call` has allowed the name.

Tests in `test/policy.test.ts`, `test/gate.test.ts` and `test/mcp.test.ts` check these one by one. `test/sdk.test.ts` performs a real `Client` → `Server` round trip over `InMemoryTransport` to confirm the adapter signature matches `@modelcontextprotocol/sdk` 1.32.

## What is trusted

| Component | Trust |
|---|---|
| `resolve(context)` | **Fully trusted.** It must verify the token or session. Returning a forged principal is out of scope. |
| Transport `authInfo` | Filled by the SDK after token verification. Passing it through unverified gives the same result as any other unverified input. |
| `policy` | Static configuration written by the operator. |
| `tools` | The server's own declarations; `createPrincipalToolkit` checks that `tools/call` names one of them. |

Threats that are **not** covered: a compromised host, a malicious tool handler, prompt injection that gets a caller to use a tool they *are* allowed to call, or data-level leakage inside an allowed tool ("may read any report" vs "may read their own").

## Why tool-name patterns

- They map to the only thing the protocol routes on: the tool name.
- A wildcard pattern (`expense.*`) keeps policies short without building a DSL.
- Argument-level checks need knowledge of each tool's input shape; that is a per-tool hook, not a global policy. v0.2 will take an optional per-tool condition (`(args, principal) => boolean`). It is deliberately absent now so the first release stays predictable.

## Deny semantics

`deny` is checked against all of the principal's roles before `allow`. This is the usual IAM convention (an explicit deny cannot be overridden by another role). The consequence to remember: giving someone a second role can only remove access through a deny, not restore it. A policy that makes every employee also a manager should avoid putting `employee: ["expense.delete"]` in `deny` unless that denial is meant for managers too.

## Audit

One event per authorization attempt:

```json
{
  "at": "2026-01-02T03:04:05.000Z",
  "outcome": "deny",
  "tool": "expense.approve",
  "principalId": "alice",
  "roles": ["employee"],
  "tenant": "acme",
  "reason": "no-matching-allow-rule"
}
```

`outcome` is `allow`, `deny` or `unauthenticated`. `listTools` is not audited: it carries no call intent, and auditing every listing would flood a log. Denials include the matching `role` and `pattern` when a rule matched.

## Compatibility

- Node.js ≥ 20; ESM only (`"type": "module"`).
- Core (`PrincipalGate`, policy, audit, errors) has no runtime dependencies.
- `createPrincipalToolkit` accepts the SDK's `RequestHandlerExtra` structurally; it imports only types, erased at build time. `@modelcontextprotocol/sdk` is an optional peer dependency.
