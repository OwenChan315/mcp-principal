# mcp-principal

[![CI](https://github.com/OwenChan315/mcp-principal/actions/workflows/ci.yml/badge.svg)](https://github.com/OwenChan315/mcp-principal/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Who is calling, and which tools may they use?** Role-based tool authorization for MCP servers.

An MCP (Model Context Protocol) server that serves several people usually shows every caller the same `tools/list` and accepts every `tools/call`. `mcp-principal` adds the step between "authenticated" and "authorized":

1. Resolve the caller from the transport context into a `Principal` (`id`, `roles`, optional `tenant`).
2. Filter `tools/list` with a role policy.
3. Enforce the same decision on `tools/call`, so calling a hidden tool directly still fails.
4. Emit an audit event for every allow, deny, and unauthenticated attempt.

Zero runtime dependencies. Works with the official `@modelcontextprotocol/sdk` low-level `Server`, and with any server that can wire two request handlers.

## Why not put the rule in the prompt?

A line in the system prompt ("only administrators may call `admin.users`") is not access control. The model can be talked out of it, and nothing stops a client from calling `tools/call` directly for a tool it never saw in `tools/list`.

The gate decides on the server, before the business handler runs. The tool list and the tool call go through the same function, so the two cannot drift apart.

## Install

```bash
npm install github:OwenChan315/mcp-principal
```

No npm account is needed — that installs straight from GitHub. A prebuilt tarball is attached to the [v0.1.0 release](https://github.com/OwenChan315/mcp-principal/releases/tag/v0.1.0):

```bash
npm install https://github.com/OwenChan315/mcp-principal/releases/download/v0.1.0/mcp-principal-0.1.0.tgz
```

Requires Node.js 20 or later. `@modelcontextprotocol/sdk` is an optional peer dependency: the core has no runtime dependencies; you only need the SDK to use `createPrincipalToolkit` with a real MCP server.

## Quick start

```ts
import { PrincipalGate, createPrincipalToolkit } from "mcp-principal";

type Ctx = { authInfo?: { token: string } };

const gate = new PrincipalGate<Ctx>({
  policy: {
    allow: {
      "*": ["catalog.read"],                       // any authenticated principal
      employee: ["expense.read", "expense.submit"],
      manager: ["expense.*", "report.team"],
      it_admin: ["*"],
    },
    deny: {
      manager: ["expense.delete"],                 // explicit deny wins over allow
    },
  },
  // Must verify the credential. Return null when the caller is not signed in.
  resolve: async (ctx) => {
    const user = await verifyToken(ctx.authInfo?.token);
    return user ? { id: user.id, roles: user.roles } : null;
  },
  audit: { record: (event) => auditLog.write(event) },
});
```

Wire it to an MCP server:

```ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { createPrincipalToolkit } from "mcp-principal";

const server = new Server(
  { name: "expense", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

const toolkit = createPrincipalToolkit({
  gate,
  tools,                                  // every tool this server exposes
  context: (extra) => ({ authInfo: extra.authInfo }),
  handle: async ({ name, args, principal }) => runBusinessTool(name, args, principal),
});

server.setRequestHandler(ListToolsRequestSchema, (_request, extra) =>
  toolkit.listTools(extra),
);
server.setRequestHandler(CallToolRequestSchema, (request, extra) =>
  toolkit.callTool(request, extra),
);
```

`extra.authInfo` is filled by the SDK's authenticated HTTP transport (OAuth). For stdio there is one client per process, so the principal is whatever that process was started as.

## Policy semantics

| Rule | Behaviour |
|---|---|
| Default | Deny. A tool is allowed only when a pattern in `allow` matches it for one of the principal's roles. |
| `"*"` as a role key | Applies to every authenticated principal. |
| `*` in a pattern | Matches any characters. `expense.*` matches `expense.read` and `expense.delete`; `*` matches everything. Everything else in a pattern is literal. |
| `deny` vs `allow` | An explicit `deny` match in any of the principal's roles wins over any `allow` match. |
| Unauthenticated | `resolve` returning `null` throws `UnauthenticatedError` from both `listTools` and `call`. |
| Unknown role | No rules match; the caller sees only what `"*"` grants. |

Example policy and the tools each caller sees:

```ts
const policy = {
  allow: {
    "*": ["catalog.read"],
    employee: ["expense.read", "expense.prepare", "expense.submit"],
    manager: ["expense.*", "report.team"],
    it_admin: ["*"],
  },
  deny: { manager: ["expense.delete"] },
};
```

`npm run demo` prints this, including denied calls and the audit trail:

```text
== tools/list, per principal ==
alice  employee   -> catalog.read, expense.read, expense.prepare, expense.submit
bob    manager    -> catalog.read, expense.read, expense.prepare, expense.submit, expense.approve, report.team
carol  it_admin   -> catalog.read, expense.read, expense.prepare, expense.submit, expense.approve, expense.delete, report.team, admin.users
dave   contractor -> catalog.read

== tools/call ==
ALLOW  alice  expense.submit
DENY   alice  expense.approve  (FORBIDDEN)
ALLOW  bob    expense.approve
DENY   bob    expense.delete  (FORBIDDEN)
ALLOW  carol  admin.users
DENY   dave   expense.read  (FORBIDDEN)
```

## API

| Export | What it does |
|---|---|
| `new PrincipalGate({ policy, resolve, audit?, now?, onAuditError? })` | The gate. `listTools(context, tools)` filters `tools/list`. `authorize(context, tool)` decides one call and audits it. `call(context, tool, run)` authorizes, then runs `run(principal)`. |
| `createPrincipalToolkit({ gate, tools, context, handle })` | MCP-shaped handlers: `listTools(extra)` returns `{ tools }`; `callTool(request, extra)` returns `CallToolResult` or throws. |
| `evaluateAccess(policy, principal, toolName)` | Pure decision: `{ allowed, reason, role?, pattern? }`. |
| `filterTools(policy, principal, tools)` | Pure helper used by `listTools`. |
| `matchesToolPattern(pattern, toolName)` | Wildcard match used by the policy. |
| `UnauthenticatedError` / `ForbiddenError` | Thrown by the gate; both carry a `code` (`UNAUTHENTICATED` / `FORBIDDEN`). |

Audit event fields: `at`, `outcome` (`allow` / `deny` / `unauthenticated`), `tool`, `principalId`, `roles`, optional `tenant`, `reason`, `role`, `pattern`.

`listTools` does not emit audit events; only authorization attempts do.

## Design notes

- **One decision function.** `listTools` and `authorize` both call `evaluateAccess`. A tool hidden from the list is rejected on call by the same rule.
- **Authorize before business code.** `handle` receives a verified `Principal`; identity is never read from tool arguments.
- **Fail closed.** A missing principal throws. A missing allow rule denies.
- **Audit is best effort.** If the sink throws, the request still succeeds and `onAuditError` is called. Audit failure should be visible, not fatal.
- **Deny by default.** A tool is invisible until a rule names it.

## What this does not do

- It does not authenticate anyone. `resolve` must verify the token or session; the gate trusts its return value. Passing `extra.authInfo` through without verification defeats the point.
- It checks the tool name, not the arguments. "May call `expense.read`" does not yet mean "may read only their own reports". Argument-level rules are on the roadmap.
- It does not persist audits or protect a compromised host.
- It is not an OAuth server. Pair it with your existing token verification and pass the result in.

## Roadmap

- Argument-level conditions (`expense.read` where `args.id` belongs to the caller's team)
- Two-phase write approval: `prepare_*` → confirmation token → `submit_*`
- Attribute conditions (tenant, department) beyond role names
- Audit exporters (JSON lines, OpenTelemetry)
- A runnable Streamable HTTP example with per-request `authInfo`

## Development

```bash
npm install
npm test        # 20 tests, including a round trip through a real MCP client
npm run build   # tsc -> dist/
npm run demo
```

The SDK round-trip test uses `InMemoryTransport` and the official `Client`, so the adapter is checked against a real client rather than a mock.

## License

MIT © 2026 Owen Chan. See [LICENSE](LICENSE).
