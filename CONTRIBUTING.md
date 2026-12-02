# Contributing

## Setup

```bash
git clone https://github.com/thegreatmuneebahmed/aftershock.git
cd aftershock
npm ci
npm run dev        # UI on http://127.0.0.1:4173
npm test
npm run typecheck
```

Node 20 or newer. The repository is TypeScript-first and strict; there is no JavaScript source.

## The rule contract

A rule is a pure function. It receives one resource change and returns zero or more hits.

```ts
evaluate: (ctx: RuleContext): Hit[]
```

Rules must:

- **Never perform I/O, use randomness, or read the clock.** The verdict must be reproducible.
- **Treat unknown values as unknown.** `after_unknown` means "not known until apply", not `false`.
- **Return evidence.** A finding without evidence is an assertion the reviewer cannot check.
- **Avoid duplication.** If a specific rule already covers a case, the generic rule should skip it
  (see how `DESTROY-001`/`002` skip stateful types covered by `DATA-001`/`002`).
- **Stay conservative.** A false positive erodes trust in the whole gate.

To add a rule:

1. Give it a stable id in the existing `CATEGORY-NNN` scheme.
2. Implement `evaluate` in `src/core/rules.ts` and add it to `rules` or `globalRules`.
3. Document it in `RULES.md` — the docs test fails if an id is missing.
4. Add a fixture or extend one in `fixtures/`, then assert the exact finding in
   `tests/analyze.test.ts`. Include a negative case: the same resource *without* the risky
   attribute must not fire.
5. Run `npm test` and `npm run typecheck`.

## Pull requests

- One concern per pull request, with a message that explains the risk being modelled.
- New behaviour needs a test. Bug fixes need a test that fails before the fix.
- Do not weaken an existing assertion to make a change pass.
- Keep the core free of runtime dependencies. A dependency needs a justification in the PR body.

## Style

- TypeScript strict mode, no `any`. Narrow with the guards in `src/core/address.ts`.
- Pure functions in `src/core`, side effects at the edges (`src/cli`, `src/ui`).
- Tailwind utilities over bespoke CSS; design tokens live in `src/ui/styles.css`.
- British or American spelling is acceptable per file; match the surrounding file.

## Security

See [SECURITY.md](SECURITY.md). Never commit a plan file, state file, `.env`, or credentials.
