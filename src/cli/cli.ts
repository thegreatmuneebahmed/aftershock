import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyzePlan, parsePlanText, toJson, toMarkdown, toText, VERSION } from "../core";
import { SEVERITY_ORDER, SEVERITY_WEIGHT } from "../core/rules";
import type { Severity } from "../core/types";

type Format = "text" | "markdown" | "json";
type FailOn = "none" | Severity;

const HELP = `Aftershock v${VERSION} — Terraform plan blast-radius and risk gate

Usage
  aftershock <plan.json> [options]
  terraform show -json plan.out | aftershock - [options]

Options
  -f, --format <text|markdown|json>  Report format (default: text)
      --fail-on <level>              Exit 1 at or above: critical|high|medium|low|none
                                     (default: critical)
      --max-findings <n>             Cap findings in the markdown table (default: 25)
  -o, --out <file>                   Write the report to a file instead of stdout
  -h, --help                         Show this help
  -v, --version                      Print the version

Exit codes
  0  verdict is below the failure threshold
  1  verdict reached the failure threshold
  2  usage error, unreadable input or invalid plan

Examples
  aftershock plan.json --format markdown --fail-on high
  terraform show -json plan.out | aftershock - --format json > report.json
  aftershock plan.json --out report.md --format markdown
`;

interface Options {
  file: string | null;
  format: Format;
  failOn: FailOn;
  out: string | null;
  maxFindings: number;
}

function fail(message: string): never {
  process.stderr.write(`aftershock: ${message}\n`);
  process.exit(2);
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    file: null,
    format: "text",
    failOn: "critical",
    out: null,
    maxFindings: 25,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "-h" || arg === "--help") {
      process.stdout.write(HELP);
      process.exit(0);
    }
    if (arg === "-v" || arg === "--version") {
      process.stdout.write(`${VERSION}\n`);
      process.exit(0);
    }
    if (arg === "-f" || arg === "--format") {
      const value = argv[++index];
      if (value !== "text" && value !== "markdown" && value !== "json") {
        fail(`invalid --format "${value ?? ""}" (expected text, markdown or json)`);
      }
      options.format = value;
      continue;
    }
    if (arg === "--fail-on") {
      const value = argv[++index];
      const allowed: FailOn[] = ["none", "critical", "high", "medium", "low", "info"];
      if (!value || !allowed.includes(value as FailOn)) {
        fail(`invalid --fail-on "${value ?? ""}"`);
      }
      options.failOn = value as FailOn;
      continue;
    }
    if (arg === "--max-findings") {
      const value = Number(argv[++index]);
      if (!Number.isInteger(value) || value < 1) fail("--max-findings needs a positive integer");
      options.maxFindings = value;
      continue;
    }
    if (arg === "-o" || arg === "--out") {
      const value = argv[++index];
      if (!value) fail("--out needs a file path");
      options.out = value;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") {
      fail(`unknown option "${arg}" (try --help)`);
    }
    if (options.file !== null) fail("only one plan file can be analysed at a time");
    options.file = arg;
  }

  if (options.file === null) {
    if (process.stdin.isTTY) fail("no plan file given (try --help)");
    options.file = "-";
  }

  return options;
}

function readInput(file: string): string {
  if (file === "-") {
    try {
      return readFileSync(0, "utf8");
    } catch {
      fail("could not read from stdin");
    }
  }
  const path = resolve(file);
  if (!existsSync(path)) fail(`file not found: ${file}`);
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    fail(`could not read ${file}: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const text = readInput(options.file ?? "-");

  const parsed = parsePlanText(text);
  if (!parsed.ok) {
    process.stderr.write(`aftershock: ${parsed.error}\n`);
    if (parsed.hint) process.stderr.write(`  hint: ${parsed.hint}\n`);
    process.exit(2);
  }

  const analysis = analyzePlan(parsed.plan);
  const report =
    options.format === "markdown"
      ? toMarkdown(analysis, { maxFindings: options.maxFindings })
      : options.format === "json"
        ? toJson(analysis)
        : toText(analysis);

  if (options.out) {
    writeFileSync(resolve(options.out), report, "utf8");
    process.stderr.write(
      `aftershock: ${analysis.verdict.decision.toUpperCase()} (${analysis.verdict.score}/100) → ${options.out}\n`,
    );
  } else {
    process.stdout.write(report);
  }

  if (options.failOn !== "none") {
    const threshold = SEVERITY_ORDER.indexOf(options.failOn);
    const failing = analysis.findings.some(
      (finding) => SEVERITY_ORDER.indexOf(finding.severity) <= threshold,
    );
    if (failing) process.exit(1);
  }
}

main();

export { SEVERITY_WEIGHT };
