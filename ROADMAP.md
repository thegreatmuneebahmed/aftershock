# Roadmap

## v0.1.0 — shipped

- [x] Plan parser with validation for state files, malformed JSON and unsupported formats
- [x] 28 deterministic rules across six categories
- [x] Configuration dependency graph and impact propagation
- [x] Verdict scoring with published formula
- [x] CLI with `--format`, `--fail-on`, `--out`, stdin support and exit codes
- [x] Web analyzer (drag-and-drop, paste, four sample plans, interactive graph)
- [x] Markdown / text / JSON report renderers
- [x] GitHub Action (composite) writing to the job summary
- [x] CI, CodeQL, tests, docs-consistency checks

## v0.2 — configurability

- [ ] `.aftershock.json` config: rule overrides, per-environment severity, ignore with expiry
- [ ] `--baseline` mode: only fail on findings introduced by this plan
- [ ] SARIF output for GitHub code scanning
- [ ] `--explain <rule-id>` in the CLI

Rationale: teams adopt a gate when they can silence a known, accepted risk without disabling the
rule. Baseline mode is what makes adoption possible in repositories with existing findings.

## v0.3 — pull-request integration

- [ ] Optional PR comment posting from the action (idempotent, updatable comment)
- [ ] Diff of verdicts between base and head branches
- [ ] Structured `--format github` annotations pointing at the changed resource

## v1.0 — extensibility

- [ ] Pluggable rule packs loaded from a local directory
- [ ] An OpenTofu / Terragrunt invocation wrapper that produces the plan and analyses it
- [ ] Rule coverage matrix for provider-specific semantics (Azure, GCP parity review)

## Explicitly out of scope

- Reading or writing Terraform state.
- Calling cloud provider APIs.
- Applying, planning, or remediating infrastructure.
- LLM-authored verdicts. Determinism is the product; a model that can change its mind is not a
  merge gate.
