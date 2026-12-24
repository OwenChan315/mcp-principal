# Security

## Reporting

Please report vulnerabilities privately through this repository's
**Security → Report a vulnerability** form (GitHub security advisories).
Do not open a public issue.

## Scope

`mcp-principal` makes authorization decisions from a role policy. It is not an
authentication library. Things that are out of scope:

- a `resolve` function that accepts a forged credential
- a policy whose rules grant too much
- a tool handler that leaks data after it was legitimately called

Things that are in scope: bypassing a deny rule, a hidden tool remaining
callable, `listTools` and `authorize` disagreeing, or the gate allowing a call
without a principal.
