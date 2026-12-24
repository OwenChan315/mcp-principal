# Contributing

Issues and pull requests are welcome.

## Development

```bash
npm install
npm test
npm run build
npm run demo
```

- Node.js 20 or later, ESM only.
- Tests use `node:test` through `tsx`; run them with `npm test`.
- Keep the core (`src/policy.ts`, `src/gate.ts`, `src/audit.ts`, `src/errors.ts`) free of runtime dependencies.
- A behaviour change needs a test that would fail before it.

## Reporting a vulnerability

Please use GitHub's private security advisory instead of a public issue. See [SECURITY.md](SECURITY.md).
