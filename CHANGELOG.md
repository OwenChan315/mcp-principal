# Changelog

## 0.1.0 — 2026-12-24

First release.

- `PrincipalGate`: `listTools`, `authorize`, `call` over a role-based `AccessPolicy`
- `evaluateAccess` / `filterTools` / `matchesToolPattern` pure helpers
- `createPrincipalToolkit`: `tools/list` and `tools/call` handlers for the official MCP SDK
- `UnauthenticatedError` / `ForbiddenError`, audit events (`allow` / `deny` / `unauthenticated`)
- `0` runtime dependencies; SDK as optional peer
- 20 tests, including an MCP client round trip over `InMemoryTransport`
- `npm run demo`: four principals against one policy
