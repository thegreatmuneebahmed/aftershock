import { useMemo, useState } from "react";
import { toJson, toMarkdown } from "../../core";
import { SEVERITY_ORDER } from "../../core/rules";
import type { PlanAnalysis, Severity } from "../../core/types";
import { copyText, decisionMeta, download, plural, severityMeta } from "../lib/format";
import { BlastGraph } from "./BlastGraph";

function ScoreRing({ score, color }: { score: number; color: string }) {
  const radius = 33;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - score / 100);
  return (
    <div className="relative h-[86px] w-[86px] shrink-0">
      <svg width="86" height="86" viewBox="0 0 86 86" aria-hidden="true">
        <circle cx="43" cy="43" r={radius} fill="none" stroke="#1a2130" strokeWidth="5" />
        <circle
          cx="43"
          cy="43"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 43 43)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[19px] leading-none text-chalk">{score}</span>
        <span className="mt-0.5 font-mono text-[8.5px] tracking-[0.1em] text-fog-dim">/100</span>
      </div>
    </div>
  );
}

interface ReportProps {
  analysis: PlanAnalysis;
  sourceName: string;
  onReset: () => void;
}

export function Report({ analysis, sourceName, onReset }: ReportProps) {
  const [filter, setFilter] = useState<"all" | Severity>("all");
  const [copied, setCopied] = useState<"none" | "ok" | "failed">("none");

  const decision = decisionMeta[analysis.verdict.decision];
  const presentSeverities = SEVERITY_ORDER.filter((severity) => analysis.severity[severity] > 0);

  const findings = useMemo(() => {
    if (filter === "all") return analysis.findings;
    return analysis.findings.filter((finding) => finding.severity === filter);
  }, [analysis.findings, filter]);

  const stats = [
    { label: "changed resources", value: analysis.blastRadius.changedCount },
    { label: "downstream affected", value: analysis.blastRadius.affectedCount },
    { label: "max blast depth", value: analysis.blastRadius.maxDepth },
    { label: "findings", value: analysis.findings.length },
  ];

  async function handleCopy() {
    const ok = await copyText(toMarkdown(analysis));
    setCopied(ok ? "ok" : "failed");
    setTimeout(() => setCopied("none"), 2200);
  }

  return (
    <section id="report" className="pb-10" aria-live="polite">
      <div className="container-page">
        <div className="panel overflow-hidden">
          <div
            className={`flex flex-col gap-5 bg-gradient-to-br ${decision.surface} to-transparent px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.1em] ${decision.chip}`}
                >
                  {decision.label}
                </span>
                <span className="font-mono text-[10.5px] text-fog-dim">
                  {analysis.verdict.grade} risk
                </span>
              </div>
              <h2 className="mt-2.5 text-[1.25rem] leading-snug font-semibold text-chalk sm:text-[1.4rem]">
                {analysis.verdict.headline}
              </h2>
              <p className="mt-1.5 text-[12.5px] text-fog">
                {analysis.meta.resourceCount} managed resources in plan ·{" "}
                {sourceName} · Terraform {analysis.meta.terraformVersion ?? "unknown"}
              </p>
            </div>

            <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-1.5">
              <ScoreRing score={analysis.verdict.score} color={decision.ring} />
              <span className="font-mono text-[9.5px] tracking-[0.1em] text-fog-dim uppercase">
                risk score
              </span>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="bg-panel px-5 py-3.5">
                <dt className="font-mono text-[9.5px] tracking-[0.08em] text-fog-dim uppercase">
                  {stat.label}
                </dt>
                <dd className="mt-1 font-mono text-[20px] leading-none text-chalk">{stat.value}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-5 py-2.5 font-mono text-[10px] text-fog-dim sm:px-6">
            <span>create {analysis.counts.create}</span>
            <span>update {analysis.counts.update}</span>
            <span className="text-crit">replace {analysis.counts.replace}</span>
            <span className="text-crit">delete {analysis.counts.delete}</span>
            <span>no-op {analysis.counts.unchanged}</span>
            <span className="ml-auto">format {analysis.meta.formatVersion ?? "?"}</span>
          </div>
        </div>

        {analysis.warnings.length > 0 ? (
          <ul className="mt-3 space-y-1.5">
            {analysis.warnings.map((warning) => (
              <li
                key={warning}
                className="flex gap-2 rounded-md border border-line bg-panel/60 px-3 py-2 text-[11.5px] leading-relaxed text-fog"
              >
                <span aria-hidden="true" className="font-mono text-amber">
                  !
                </span>
                {warning}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h3 className="text-[13.5px] font-medium text-chalk">
                  {plural(analysis.findings.length, "finding")}
                </h3>
                <p className="mt-0.5 text-[11.5px] text-fog-dim">
                  Deterministic rules, ordered by severity
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  aria-pressed={filter === "all"}
                  className={`rounded border px-2 py-1 font-mono text-[10px] transition-colors ${
                    filter === "all"
                      ? "border-white/25 bg-white/[0.06] text-chalk"
                      : "border-line text-fog-dim hover:text-fog"
                  }`}
                >
                  all {analysis.findings.length}
                </button>
                {presentSeverities.map((severity) => (
                  <button
                    key={severity}
                    type="button"
                    onClick={() => setFilter(severity)}
                    aria-pressed={filter === severity}
                    className={`rounded border px-2 py-1 font-mono text-[10px] transition-colors ${
                      filter === severity
                        ? severityMeta[severity].chip
                        : "border-line text-fog-dim hover:text-fog"
                    }`}
                  >
                    {severityMeta[severity].label} {analysis.severity[severity]}
                  </button>
                ))}
              </div>
            </div>

            {findings.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-[13px] text-teal">No findings in this view.</p>
                <p className="mx-auto mt-1.5 max-w-sm text-[12px] leading-relaxed text-fog-dim">
                  {analysis.findings.length === 0
                    ? "This plan changes only resources with no rule-matching risk. Review the diff anyway — rules cover known failure modes, not intent."
                    : "Switch back to all findings to see the rest of the report."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {findings.map((finding) => (
                  <li key={`${finding.ruleId}-${finding.address}-${finding.summary}`}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-start gap-3 px-5 py-3 transition-colors hover:bg-white/[0.02]">
                        <span
                          aria-hidden="true"
                          className={`mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full ${severityMeta[finding.severity].dot}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] text-fog-dim">
                              {finding.ruleId}
                            </span>
                            <span className="text-[12.5px] font-medium text-chalk">
                              {finding.title}
                            </span>
                          </div>
                          <p className="mt-1 text-[11.5px] leading-relaxed text-fog">
                            {finding.summary}
                          </p>
                          <code className="mt-1 block truncate font-mono text-[10.5px] text-fog-dim">
                            {finding.address}
                          </code>
                        </div>
                        <span className="mt-0.5 shrink-0 font-mono text-[9px] tracking-[0.06em] text-fog-dim uppercase group-open:text-amber">
                          details
                        </span>
                      </summary>
                      <div className="border-t border-line-soft bg-ink/30 px-5 py-4 pl-[2.6rem]">
                        {finding.evidence.length > 0 ? (
                          <ul className="space-y-1">
                            {finding.evidence.map((item) => (
                              <li
                                key={item}
                                className="font-mono text-[10.5px] leading-relaxed text-fog"
                              >
                                · {item}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <p className="mt-3 text-[11.5px] leading-relaxed text-fog">
                          <span className="label-mono mr-2">remediate</span>
                          {finding.remediation}
                        </p>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <BlastGraph blast={analysis.blastRadius} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg bg-amber px-3.5 py-2 text-[12px] font-semibold text-[#20160a] transition-colors hover:bg-amber-soft"
          >
            {copied === "ok" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy PR comment"}
          </button>
          <button
            type="button"
            onClick={() => download("aftershock-report.md", toMarkdown(analysis), "text/markdown")}
            className="rounded-lg border border-line bg-panel px-3.5 py-2 text-[12px] text-chalk transition-colors hover:border-white/20"
          >
            Download Markdown
          </button>
          <button
            type="button"
            onClick={() => download("aftershock-report.json", toJson(analysis), "application/json")}
            className="rounded-lg border border-line bg-panel px-3.5 py-2 text-[12px] text-chalk transition-colors hover:border-white/20"
          >
            Download JSON
          </button>
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg px-3 py-2 text-[12px] text-fog transition-colors hover:text-chalk"
          >
            New analysis
          </button>
        </div>
      </div>
    </section>
  );
}
