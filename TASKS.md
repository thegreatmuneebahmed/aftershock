# Delivery checklist

Status legend: **DONE** · **PARTIAL** · **PENDING** · **BLOCKED**

## Research

| Item | Status | Notes |
|---|---|---|
| Audit the owner's GitHub identity and repositories | DONE | 15 public repositories plus 4 private; original work: `fyp-solar-sensing`, `bootcamp-lab`, coursework archives; ten Hacktoberfest forks excluded from the assessment |
| Verify the Terraform plan JSON contract | DONE | HashiCorp JSON format documentation, `resource_changes`, `configuration.expressions.references`, `replace_paths` |
| Landscape review of competing approaches | DONE | Static scanners (Checkov, tfsec/Trivy, Sonar), graph visualisers (28mm/blast-radius, Overmind), policy engines (OPA/Conftest, Sentinel, Atlantis), SaaS run tasks |
| Identify the underserved gap | DONE | Plan-diff-level risk judgement with a built-in rule set, offline |

## Product

| Item | Status | Notes |
|---|---|---|
| Analysis core (`src/core`) | DONE | Zero runtime dependencies, isomorphic |
| Rule catalogue | DONE | 28 rules, six categories, documented in `RULES.md` |
| Blast-radius graph | DONE | Configuration references, 5-hop decay propagation |
| Verdict scoring | DONE | Published formula and thresholds |
| CLI | DONE | text/markdown/json, stdin, threshold exit codes |
| Web analyzer | DONE | Drag-and-drop, paste, samples, findings, graph, exports |
| GitHub Action | DONE | Composite action, job summary, threshold gate |
| Documentation | DONE | README, ARCHITECTURE, RULES, SECURITY, CONTRIBUTING, ROADMAP |

## Quality

| Item | Status | Notes |
|---|---|---|
| Type check | DONE | `tsc --noEmit`, strict |
| Unit/integration tests | DONE | 25 vitest cases over four fixtures |
| Production build | DONE | Web bundle and CLI bundle |
| CLI behaviour verification | DONE | Exit codes 0/1/2, stdin, markdown output |
| Security scanning | DONE | CodeQL workflow, `npm audit` in CI, least-privilege permissions |
| Accessibility review | PARTIAL | Semantic landmarks, focus styles, keyboard-operable graph nodes; no formal audit run |
| Cross-browser / responsive visual check | PARTIAL | Rendered in the local preview at desktop width; mobile breakpoints not individually inspected |

## Delivery

| Item | Status | Notes |
|---|---|---|
| Git repository with meaningful commits | DONE | See repository history |
| CI pipeline | DONE | `.github/workflows/ci.yml` |
| Push to GitHub | DONE | `thegreatmuneebahmed/aftershock`; CI and CodeQL both green |
| Preview deployment | DONE | https://aftershock-gqoe34-preview.freebuff.site |
| Production deployment | DONE | https://aftershock-gqoe34.freebuff.site |
| Live application verification | DONE | Rendered page, asset content types, no console errors, sample analysis produced the same verdict as the CLI (71/100, 4 findings, 1 downstream) |
| Custom domain | PENDING | No domain authorised for this project |
| npm publication | PENDING | Deliberately not published; needs an npm token and an owner decision |

## Next

See [ROADMAP.md](ROADMAP.md). The highest-value next step is baseline mode plus a config file,
which is what makes the gate adoptable in repositories that already have findings.
