import { VERSION } from "./analyze";
import { SEVERITY_ORDER } from "./rules";
import type { PlanAnalysis, Severity } from "./types";

const DECISION_LABEL: Record<PlanAnalysis["verdict"]["decision"], string> = {
  pass: "PASS",
  review: "REVIEW",
  block: "BLOCK",
};

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function clip(text: string, max = 160): string {
  const single = text.replace(/\s+/g, " ").trim();
  return single.length <= max ? single : `${single.slice(0, max - 1)}…`;
}

/** Markdown suitable for a pull-request comment. */
export function toMarkdown(analysis: PlanAnalysis, options: { maxFindings?: number } = {}): string {
  const maxFindings = options.maxFindings ?? 25;
  const { verdict, severity, counts, blastRadius, meta, findings } = analysis;
  const lines: string[] = [];

  lines.push("## Aftershock — infrastructure change risk");
  lines.push("");
  lines.push(
    `**${DECISION_LABEL[verdict.decision]}** · score **${verdict.score}/100** · ${verdict.grade}`,
  );
  lines.push("");
  lines.push(
    `> ${plural(verdict.decision === "pass" ? 0 : findings.length, "finding")} across ${
      blastRadius.changedCount
    } changed ${blastRadius.changedCount === 1 ? "resource" : "resources"}; ${
      blastRadius.affectedCount
    } downstream ${blastRadius.affectedCount === 1 ? "resource" : "resources"} in blast radius.`,
  );
  lines.push("");
  lines.push("| | create | update | replace | delete | no-op |");
  lines.push("|---|---|---|---|---|---|");
  lines.push(
    `| resources | ${counts.create} | ${counts.update} | ${counts.replace} | ${counts.delete} | ${counts.unchanged} |`,
  );
  lines.push("");
  lines.push(
    `| critical | high | medium | low | info |\n|---:|---:|---:|---:|---:|\n| ${severity.critical} | ${severity.high} | ${severity.medium} | ${severity.low} | ${severity.info} |`,
  );

  if (findings.length > 0) {
    lines.push("");
    lines.push("### Findings");
    lines.push("");
    lines.push("| severity | rule | resource | finding |");
    lines.push("|---|---|---|---|");
    for (const finding of findings.slice(0, maxFindings)) {
      lines.push(
        `| ${finding.severity} | \`${finding.ruleId}\` | \`${finding.address}\` | ${clip(
          finding.summary,
        )} |`,
      );
    }
    if (findings.length > maxFindings) {
      lines.push(
        `| … | | | ${findings.length - maxFindings} more findings in the full report |`,
      );
    }
  }

  const dependents = blastRadius.nodes.filter((node) => !node.changed && node.impact > 0);
  if (dependents.length > 0) {
    lines.push("");
    lines.push("<details><summary>Blast radius</summary>");
    lines.push("");
    lines.push(
      `Depth 1 dependents: ${dependents
        .filter((node) => node.depth === 1)
        .slice(0, 12)
        .map((node) => `\`${node.id}\``)
        .join(", ") || "none"}`,
    );
    lines.push("");
    lines.push(`Transitive dependents: ${dependents.length} · max depth ${blastRadius.maxDepth}`);
    lines.push("");
    lines.push("</details>");
  }

  if (analysis.warnings.length > 0) {
    lines.push("");
    lines.push("### Notes");
    for (const warning of analysis.warnings) lines.push(`- ${warning}`);
  }

  lines.push("");
  lines.push(
    `<sub>Aftershock v${VERSION} · deterministic rules over the plan only · Terraform ${
      meta.terraformVersion ?? "unknown"
    } · no state, credentials or network access</sub>`,
  );
  lines.push("");

  return lines.join("\n");
}

/** Plain text report for terminals and CI logs. */
export function toText(analysis: PlanAnalysis): string {
  const lines: string[] = [];
  const { verdict, severity, counts, blastRadius, meta } = analysis;

  lines.push(`Aftershock v${VERSION} — plan risk report`);
  lines.push("=".repeat(46));
  lines.push(
    `Verdict   ${DECISION_LABEL[verdict.decision]}  (score ${verdict.score}/100, ${verdict.grade})`,
  );
  lines.push(`Terraform ${meta.terraformVersion ?? "unknown"} · format ${meta.formatVersion ?? "?"}`);
  lines.push(
    `Changes   ${counts.create} create · ${counts.update} update · ${counts.replace} replace · ${counts.delete} delete`,
  );
  lines.push(
    `Blast     ${blastRadius.changedCount} changed · ${blastRadius.affectedCount} downstream · max depth ${blastRadius.maxDepth}`,
  );
  lines.push(
    `Findings  ${severity.critical} critical · ${severity.high} high · ${severity.medium} medium · ${severity.low} low`,
  );
  lines.push("");

  if (analysis.findings.length === 0) {
    lines.push("No findings.");
  } else {
    for (const severityKey of SEVERITY_ORDER as Severity[]) {
      const group = analysis.findings.filter((finding) => finding.severity === severityKey);
      if (group.length === 0) continue;
      lines.push(`${severityKey.toUpperCase()} (${group.length})`);
      for (const finding of group) {
        lines.push(`  ${finding.ruleId}  ${finding.address}`);
        lines.push(`    ${finding.summary}`);
        for (const evidence of finding.evidence.slice(0, 2)) {
          lines.push(`    · ${evidence}`);
        }
      }
      lines.push("");
    }
  }

  for (const warning of analysis.warnings) lines.push(`! ${warning}`);
  return `${lines.join("\n").trimEnd()}\n`;
}

/** Machine-readable payload for downstream automation. */
export function toJson(analysis: PlanAnalysis): string {
  return JSON.stringify(analysis, null, 2);
}
