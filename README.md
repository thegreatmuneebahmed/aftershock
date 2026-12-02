# Aftershock

**Terraform plan blast radius and risk gate.** Offline, deterministic, no state access.

[![CI](https://github.com/thegreatmuneebahmed/aftershock/actions/workflows/ci.yml/badge.svg)](https://github.com/thegreatmuneebahmed/aftershock/actions/workflows/ci.yml)
[![CodeQL](https://github.com/thegreatmuneebahmed/aftershock/actions/workflows/codeql.yml/badge.svg)](https://github.com/thegreatmuneebahmed/aftershock/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-f5a524.svg)](LICENSE)

**Live analyzer:** <https://aftershock-gqoe34.freebuff.site> ·
**Preview:** <https://aftershock-gqoe34-preview.freebuff.site>

Aftershock reads the JSON you already produce with `terraform show -json` and answers the
question a plan diff does not: **what does this change actually put at risk?**

It reports a verdict, the findings behind it, and the downstream resources that inherit risk
through the configuration's real dependency graph.

```
$ aftershock plan.json
Aftershock v0.1.0 — plan risk report
==============================================
Verdict   BLOCK  (score 78/100, critical)
Terraform 1.9.8 · format 1.0
Changes   0 create · 0 update · 1 replace · 0 delete
Blast     1 changed · 2 downstream · max depth 1
Findings  2 critical · 0 high · 0 medium · 0 low

CRITICAL (2)
  DATA-001  aws_db_instance.main
    aws_db_instance will be replaced — stored data is destroyed with the old object
    · forced by: engine_version
  NET-003  aws_db_instance.main
    aws_db_instance has publicly_accessible = true
    · publicly_accessible: true
```

## Why this exists

Three families of tool already exist, and each stops short of the question above:

| Family | Examples | What it answers | What it misses |
|---|---|---|---|
| Static IaC scanners | Checkov, tfsec/Trivy, Sonar IaC | Is this configuration well-formed? | Nothing about *this* change; findings on unchanged resources create noise |
| Graph visualisers | 28mm/blast-radius, Overmind | What is connected to what? | No verdict, no severity, no merge gate |
| Policy engines / SaaS run tasks | OPA + Conftest, Sentinel, Atlantis, HCP Terraform | Pass/fail against rules you write in Rego/HCL | Rules must be authored per organisation; the engine ships no opinion about data loss, exposure or identity. SaaS requires uploading state and plans |

Aftershock occupies the gap: **plan-diff-level risk judgement with a built-in rule set, running
entirely on the plan file.** It is deterministic, so the same plan always produces the same
verdict, and it never needs cloud credentials or your Terraform state.

## Quickstart

```bash
git clone https://github.com/thegreatmuneebahmed/aftershock.git
cd aftershock
npm install

# Analyse a plan
terraform -chdir=infra plan -out=plan.out
terraform -chdir=infra show -json plan.out > plan.json
node dist/cli/aftershock.mjs plan.json
```

Or open the web app (`npm run dev`) and drop `plan.json` into the analyzer. Parsing and
analysis happen in the browser tab; nothing is uploaded.

### Publish npm-style CLI output

```bash
node dist/cli/aftershock.mjs plan.json --format markdown --fail-on high
terraform show -json plan.out | node dist/cli/aftershock.mjs - --format json
```

| Option | Default | Meaning |
|---|---|---|
| `--format text\|markdown\|json` | `text` | Report format |
| `--fail-on critical\|high\|medium\|low\|none` | `critical` | Exit 1 when a finding at or above this severity exists |
| `--out <file>` | stdout | Write the report to a file |
| `--max-findings <n>` | `25` | Cap the markdown findings table |

Exit codes: `0` below threshold, `1` threshold reached, `2` bad input or usage.

### GitHub Actions

```yaml
name: plan-risk
on: pull_request

jobs:
  aftershock:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: hashicorp/setup-terraform@v3
      - run: |
          terraform -chdir=infra init -input=false
          terraform -chdir=infra plan -input=false -out=plan.out
          terraform -chdir=infra show -json plan.out > plan.json

      - uses: thegreatmuneebahmed/aftershock@main
        with:
          plan: plan.json
          fail-on: high
```

The action writes the Markdown report to the job summary and fails the check at the threshold
you choose. It needs no cloud credentials: the plan is produced by your own Terraform step.

## What it checks

28 rules across six categories. Each rule returns evidence and a remediation, never a bare
"failed".

| Category | Rules | Examples |
|---|---|---|
| Destructive change | `DESTROY-001`–`002` | A resource is deleted, or replaced because an immutable attribute changed |
| Data durability | `DATA-001`–`005` | A datastore is destroyed, deletion protection or backups are disabled, encryption is removed |
| Network exposure | `NET-001`–`007` | SSH/RDP/database ports opened to `0.0.0.0/0`, public bucket ACLs, public databases, default routes |
| Identity & access | `IAM-001`–`004` | `Action:*` on `Resource:*`, escalation primitives (`iam:PassRole`, `iam:*`), static access keys, public principals |
| Availability | `AVAIL-001`–`005` | DNS mutation, load balancer replacement, capacity collapse, alarms deleted, Multi-AZ lost |
| Governance | `GOV-001`–`005` | Tags removed, credential-like outputs not marked sensitive, oversized change sets, unmanaged drift |

The full reference, including every description and remediation, is in [RULES.md](RULES.md).

## How the blast radius is computed

`terraform show -json` includes a `configuration` block where every resource lists its
`references`. Aftershock:

1. Walks the module tree, resolving module-local addresses to absolute ones.
2. Resolves each reference by trimming trailing attribute segments
   (`aws_subnet.public[0].id` → `aws_subnet.public`).
3. Keeps edges whose two endpoints exist in the plan, producing a real dependency graph.
4. Seeds the graph with every changed resource and propagates impact outward with a decay of
   `0.65` per hop, to a maximum of five hops.

`depth` is the number of hops from the nearest change, `impact` is the propagated influence,
`reach` is the transitive dependent count. Verification lives in
[tests/analyze.test.ts](tests/analyze.test.ts) against four plan fixtures.

## How the score works

```
raw    = Σ severity weight          (critical 40, high 20, medium 8, low 2, info 0)
score  = min(100, round(raw × (1 + min(0.5, downstream / 100))))
```

- **Grade:** `0` low · `<25` moderate · `<55` elevated · `≥55` critical
- **Decision:** any critical finding, or `score ≥ 55` → **BLOCK**; any high/medium finding or
  `score ≥ 10` → **REVIEW**; otherwise **PASS**

The formula is deliberately simple and published here so a reviewer can reproduce a verdict
with a calculator.

## What it does not do

- **No cloud APIs.** Rules encode documented Terraform and provider semantics. Resources changed
  outside the plan are invisible to Aftershock.
- **No state.** It never reads, writes or locks state, and it does not remediate drift.
- **No guessing.** Values unknown until apply stay unknown; rules that need them stay silent.
  Absence of a finding is not proof of safety.
- **Not a policy engine.** The rule set is opinionated and versioned. Thresholds are
  configurable; individual rules are not pluggable yet (see [ROADMAP.md](ROADMAP.md)).

## Architecture

```
plan.json ──▶ parse & validate ──▶ change classification
                                        │
                    ┌───────────────────┼────────────────────┐
                    ▼                   ▼                    ▼
              rule evaluation     blast-radius graph     scoring & verdict
             (28 pure rules)     (references + BFS)     (weight + impact)
                    └───────────────────┼────────────────────┘
                                        ▼
                          text / markdown / JSON report
```

The analysis core is framework-free TypeScript with no runtime dependencies, shared by the web
app and the CLI. See [ARCHITECTURE.md](ARCHITECTURE.md) for module boundaries, data flow and
the reasoning behind each decision.

## Development

```bash
npm run typecheck    # strict TypeScript, no emit
npm test             # 25 vitest cases over 4 plan fixtures
npm run build        # typecheck + web bundle + CLI bundle
npm run dev          # analyzer UI on http://127.0.0.1:4173
```

Node 20+ is required. The UI is React 19 + Vite 6 + Tailwind CSS 4.

## Status

`v0.1.0` — the analyzer, CLI, GitHub Action, web interface, 28-rule catalogue and CI pipeline
are implemented and tested. See [TASKS.md](TASKS.md) for the delivered checklist and
[ROADMAP.md](ROADMAP.md) for what comes next.

## License

MIT © Syed Muneeb Ahmed
