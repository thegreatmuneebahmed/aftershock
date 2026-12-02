# Security policy

## Reporting a vulnerability

Open a private security advisory at
<https://github.com/thegreatmuneebahmed/aftershock/security/advisories/new>.
Do not open a public issue for a vulnerability. Expect an acknowledgement within 72 hours.

## Threat model

Aftershock analyses **untrusted input**: the plan JSON is often produced by CI or attached to a
pull request by a machine account.

| Asset | Exposure | Control |
|---|---|---|
| User's plan file | Contains resource topology, and may contain secrets that Terraform materialised into the plan | Parsed in-memory only. The web app makes no network request with it; the CLI writes only what you ask it to write. |
| Browser tab | XSS through rendered finding text (addresses, summaries, evidence) | React escapes all interpolated content. No `dangerouslySetInnerHTML`, no `eval`, no dynamic code generation. |
| CI runner | Command injection through crafted addresses | Addresses are rendered as text and never passed to a shell. The CLI accepts file paths as argv, not shell strings. |
| Availability | Huge or deeply nested JSON causing a hang | 25 MB input cap; bounded graph traversal (500k node-visit guard, 5-hop propagation cap); node-count cap in the graph view. |

## What Aftershock never does

- It does not read Terraform state, `.terraform` directories or provider credentials.
- It does not make network requests at analysis time.
- It does not write files unless `--out` is explicitly passed.
- It does not execute any part of the plan.

## Credentials in plan files

Terraform plans can contain sensitive values. Treat a plan file as a secret-bearing artifact:
store it as a CI artifact with restricted access, and never commit it. Aftershock does not
redact plan contents; it only reports structural risk. `after_sensitive` markers are not a
guarantee that a value is absent from the document.

## Supply chain

- Runtime dependencies: **none** in the analysis core.
- Dev dependencies are pinned by `package-lock.json` and installed with `npm ci` in CI.
- GitHub Actions workflows use least-privilege `permissions` blocks.
- CodeQL runs on every push and pull request for JavaScript/TypeScript.
- Dependabot alerts and security updates are enabled on the repository.
- The web bundle contains no third-party scripts; fonts are the only external request.

## Supported versions

Only the latest release on `main` receives security fixes while the project is pre-1.0.
