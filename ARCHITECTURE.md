# Architecture

## Constraints that shaped the design

1. **The input is untrusted.** A plan file is JSON produced by a tool, often attached to a pull
   request by a machine account. It can be large, malformed, or adversarial.
2. **The analysis must be reproducible.** A merge gate that changes its mind between runs is
   worse than no gate. No model, no network calls, no clock or randomness in the verdict.
3. **It must run where the plan is.** In a browser tab for a quick look, in a CI runner for
   enforcement. One implementation, two hosts.
4. **It must not need cloud credentials.** Reading state or calling provider APIs turns a
   review tool into a privileged service. Aftershock reads a file and stops.

## Module map

```
src/core/
  types.ts      Terraform plan JSON types (tolerant of unknown properties)
  address.ts    address normalisation, change classification, safe value access
  graph.ts      configuration graph + impact propagation
  rules.ts      28 rules, severity weights, rule catalogue
  analyze.ts    orchestration: counts, findings, graph, verdict
  markdown.ts   text / markdown / JSON renderers
  parse.ts      input validation with actionable errors
  index.ts      public API

src/cli/cli.ts  argv parsing, stdin/stdout, exit codes (bundled by esbuild)
src/ui/         React 19 + Vite 6 + Tailwind 4 presentation layer
tests/          vitest: rules, scoring, graph propagation, parsing, docs consistency
fixtures/       four real-shaped plan documents used by tests and the demo
```

`src/core` has **zero runtime dependencies** and never imports from `src/ui` or `src/cli`.
The CLI is bundled into a single ESM file; the UI imports the same source modules through Vite.

## Data flow

```
text ──▶ parsePlanText ──▶ validatePlan ──▶ TerraformPlan
                                               │
                          ┌────────────────────┴────────────────────┐
                          ▼                                         ▼
                  classify changes                         buildBlastRadius
                          │                                         │
                          ▼                                         │
                    evaluateRules                                   │
                          │                                         │
                          └──────────────┬──────────────────────────┘
                                         ▼
                                    buildVerdict
                                         ▼
                                     PlanAnalysis
```

`PlanAnalysis` is the single contract between the engine and every renderer. The web UI, the
CLI text report, the Markdown PR comment and the JSON output all consume the same object, so a
finding cannot appear in one surface and be missing from another.

## Change classification

Terraform expresses intent as an `actions` array, not an enum:

| `actions` | Classification | Meaning |
|---|---|---|
| `["create"]` | `create` | New object |
| `["update"]` | `update` | In-place mutation |
| `["delete","create"]` or `["create","delete"]` | `replace` | Destroy then create, or the reverse order |
| `["delete"]` | `delete` | Removed |
| `["read"]` | `read` | Data-source refresh only |
| `["no-op"]` / `[]` | `no-op` | Present but unchanged |

`replace` is the case that matters most and the case a human diff hides: Terraform prints it as
one resource with a `-/+`, while the actual consequence is a deletion. Aftershock treats any
action set containing both `delete` and `create` as destructive, regardless of order.

## Blast-radius graph

The `configuration` block of a plan contains each resource's `expressions`, and expressions
carry `references` arrays such as `["aws_subnet.public.id"]` or
`["module.network.aws_vpc.main.id"]`. That is a real dependency list, not a heuristic.

Edge construction:

1. Walk `root_module` and every `module_calls` entry, prefixing module-local addresses with the
   absolute module path.
2. Collect every `references` array anywhere in the expression tree, plus `depends_on`.
3. Resolve each reference by trimming trailing attribute segments until a known resource address
   matches. Variables, locals, `count`/`each`/`path`/`self` references are discarded.
4. Add an edge `consumer → producer`, then keep only edges whose endpoints appear in
   `resource_changes`.

Edge direction is the inverse of the review question: if `aws_route53_record.db` references
`aws_db_instance.main`, then changing the database affects the DNS record. Propagation therefore
walks the graph *backwards* from changed resources.

Impact uses geometric decay (`0.65^depth`) rather than a boolean "affected" flag, so an
operator can rank a 40-resource blast radius instead of treating every dependent as equally
urgent. Depth is capped at five hops; beyond that the signal is "everything is affected" and
more precision is false precision.

Instance keys (`[0]`, `["blue"]`) are stripped so a resource with `count` renders as one node.
`changedCount` counts changed nodes, not instances; `meta.resourceCount` retains the instance
count. The UI reports both.

## Rule contract

```ts
interface Rule {
  id: string;            // stable, documented, asserted against RULES.md in tests
  severity: Severity;    // default; a rule may escalate per hit
  category: Category;
  evaluate: (ctx) => Hit[];  // pure, total, no I/O
}
```

Rules return `Hit[]` rather than a boolean, which lets one rule report several distinct
exposures (three ports opened on one security group) while keeping the rule itself small.
`evaluateRules` is responsible for attaching metadata, ordering and weights — rules cannot
influence the score directly.

Deliberate choices:

- **Escalation over duplication.** A stateful destroy is reported once, as `DATA-001`. Generic
  `DESTROY-001`/`DESTROY-002` explicitly skip stateful types so a single accident does not
  produce three findings that dilute the signal.
- **Novelty detection.** For security groups the engine computes the *newly opened* exposures by
  diffing `before.ingress` against `after.ingress`, so an existing `0.0.0.0/0:443` does not
  fail every subsequent plan.
- **Silence over guessing.** `after_unknown` values are never treated as `false` or empty. If a
  rule needs a value that is unknown at plan time, it does not fire.

## Verdict model

```
raw    = Σ weight(severity)
score  = min(100, round(raw × (1 + min(0.5, downstream / 100))))
```

The multiplier is capped at 1.5 so blast radius can amplify a verdict but never manufacture one;
a plan with no findings scores 0 regardless of how many resources it touches. Thresholds are
documented in the README so a reviewer can audit a verdict by hand.

## Validation strategy

`parsePlanText` rejects, with a specific message and hint:

- empty or non-JSON input
- a top-level non-object
- a **state file** (`values` present, `resource_changes` absent) — the most common user mistake
- missing `resource_changes`
- a `format_version` major above 1

Input above 25 MB is rejected before parsing. The UI adds an advisory warning, never a silent
failure, when the `configuration` block is absent and the graph is therefore unavailable.

## Rendering and host differences

The engine is isomorphic. Only three things differ by host:

| Concern | Browser | CLI |
|---|---|---|
| File input | `File.text()` / paste | `readFileSync`, stdin |
| Output | React components, clipboard, Blob download | stdout / `--out`, exit code |
| Failure signal | inline error panel | stderr + exit 2 |

The CLI never prints colour codes or ANSI escapes, so CI logs and `--out` files are identical to
what a terminal shows.

## Testing

25 vitest cases over four fixtures:

- `safe-scaling.json` — must pass with zero findings (guards against false positives)
- `database-replace.json` — destructive replacement, blast-radius propagation, no double-reporting
- `network-exposure.json` — SSRF-adjacent exposure rules, novelty diffing, dependent tracing
- `iam-widening.json` — wildcard and escalation policy parsing, credential outputs

A docs test asserts that every rule id in the catalogue appears in `RULES.md`, that the README
states the correct rule count, and that `package.json` version matches the exported `VERSION`.
That makes documentation drift a test failure rather than a review comment.

## Deployment

The UI is a static bundle. `dist/` is deployed to Cloudflare Workers static assets behind a
minimal `env.ASSETS.fetch(request)` worker; the analysis runs client-side, so there is no
server-side data plane, database or secret to operate. The CLI ships as a single bundled file;
the GitHub Action installs the repository and builds it in the runner.
