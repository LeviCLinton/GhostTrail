# GhostTrail (core build)
Included: shared schemas + legal templates (GDPR/CCPA/Kenya DPA), Web Crypto vault, tests, Fastify API (IDOR-safe CRUD, rate limits, redacted logging, purge), Prisma schema, Playwright worker, dashboard shell with Protected-account guardrail, hardened compose/Caddy/CI.
Not yet built: Argon2id login + TOTP/WebAuthn routes, relay-email webhook, inbox/mbox scanner, k-anonymity breach check, re-scan scheduler, pipeline tracker view, transparency drawer, Vite/Tailwind scaffolding, runbook.
Run tests: `npm install && npm test`. Commit `package-lock.json` (CI uses `npm ci`).
Known gap: Dockerfile expects `dist/index.js` per app, but no build/entrypoint scripts exist yet (api/worker run via `tsx` for now).
