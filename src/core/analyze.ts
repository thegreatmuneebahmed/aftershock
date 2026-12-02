import { classify, isNoop } from "./address";
import { buildBlastRadius } from "./graph";
import { SEVERITY_WEIGHT, evaluateRules } from "./rules";
import type {
  PlanAnalysis,
  PlanMeta,
  ResourceChange,
  SeverityCounts,
  TerraformPlan,
  Verdict,
} from "./types";

export const VERSION = "0.1.0";

function countChanges(changes: ResourceChange[]) {
  const counts = { create: 0, update: 0, replace: 0, delete: 0, unchanged: 0 };
  for (const change of changes) {
    if (change.mode === "data" || change.deposed) continue;
    const action = classify(change);
    if (action === "create") counts.create += 1;
    else if (action === "update") counts.update += 1;
    else if (action === "replace") counts.replace += 1;
    else if (action === "delete") counts.delete += 1;
    else counts.unchanged += 1;
  }
  return counts;
}

function emptySeverity(): SeverityCounts {
  return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
}

function buildVerdict(
  findings: PlanAnalysis["findings"],
  severity: SeverityCounts,
  affectedCount: number,
): Verdict {
  const raw = findings.reduce((total, finding) => total + SEVERITY_WEIGHT[finding.severity], 0);
  const impactMultiplier = 1 + Math.min(0.5, affectedCount / 100);
  const score = Math.min(100, Math.round(raw * impactMultiplier));

  const grade: Verdict["grade"] =
    score === 0 ? "low" : score < 25 ? "moderate" : score < 55 ? "elevated" : "critical";

  const decision: Verdict["decision"] =
    severity.critical > 0 || score >= 55
      ? "block"
      : severity.high > 0 || severity.medium > 0 || score >= 10
        ? "review"
        : "pass";

  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

  const headline =
    decision === "block"
      ? `Block: ${plural(severity.critical, "critical finding")}, ${plural(
          severity.high,
          "high finding",
        )}`
      : decision === "review"
        ? `Review: ${plural(severity.high + severity.medium, "material finding")}`
        : "No material risk detected";

  return { score, grade, decision, headline };
}

export function analyzePlan(plan: TerraformPlan): PlanAnalysis {
  const allChanges = Array.isArray(plan.resource_changes)
    ? plan.resource_changes.filter((item): item is ResourceChange => Boolean(item?.address))
    : [];

  const counts = countChanges(allChanges);
  const findings = evaluateRules(plan, allChanges);

  const severity = emptySeverity();
  for (const finding of findings) severity[finding.severity] += 1;

  const blastRadius = buildBlastRadius(plan, allChanges);

  const meta: PlanMeta = {
    terraformVersion: plan.terraform_version ?? null,
    formatVersion: plan.format_version ?? null,
    timestamp: plan.timestamp ?? null,
    applyable: plan.applyable ?? null,
    complete: plan.complete ?? null,
    errored: plan.errored === true,
    resourceCount: allChanges.filter((item) => item.mode !== "data" && !item.deposed).length,
    outputCount: Object.keys(plan.output_changes ?? {}).length,
    driftCount: Array.isArray(plan.resource_drift) ? plan.resource_drift.length : 0,
  };

  const warnings: string[] = [];
  if (plan.errored) {
    warnings.push("Terraform marked this plan as errored. The changes listed may be partial.");
  }
  if (plan.applyable === false) {
    warnings.push(
      "Terraform reports applyable=false: this plan is not intended to be applied as-is.",
    );
  }
  if (!blastRadius.graphAvailable) {
    warnings.push(
      "No configuration dependency graph was found. Blast radius is limited to directly changed resources — re-run `terraform show -json` on a plan file to include `configuration`.",
    );
  }
  if (blastRadius.changedCount === 0) {
    warnings.push("No managed resource changes were found in this plan.");
  }

  return {
    meta,
    verdict: buildVerdict(findings, severity, blastRadius.affectedCount),
    counts,
    severity,
    findings,
    blastRadius,
    warnings,
  };
}

export function isCleanPlan(plan: TerraformPlan): boolean {
  const changes = plan.resource_changes ?? [];
  return changes.every((change) => isNoop(change) || change.mode === "data");
}
