import { describe, expect, it } from "vitest";
import {
  analyzePlan,
  parsePlanText,
  toJson,
  toMarkdown,
  toText,
  type PlanAnalysis,
  type TerraformPlan,
} from "../src/core";
import databaseReplace from "../fixtures/database-replace.json";
import iamWidening from "../fixtures/iam-widening.json";
import networkExposure from "../fixtures/network-exposure.json";
import safeScaling from "../fixtures/safe-scaling.json";

const asPlan = (value: unknown) => value as unknown as TerraformPlan;

const analyze = (value: unknown): PlanAnalysis => analyzePlan(asPlan(value));

const ruleIds = (analysis: PlanAnalysis) => analysis.findings.map((finding) => finding.ruleId);

describe("plan validation", () => {
  it("accepts a real plan fixture", () => {
    const result = parsePlanText(JSON.stringify(safeScaling));
    expect(result.ok).toBe(true);
  });

  it("rejects malformed JSON with an actionable hint", () => {
    const result = parsePlanText("{ not json");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Not valid JSON");
      expect(result.hint).toContain("terraform show -json");
    }
  });

  it("rejects a state file and explains why", () => {
    const result = parsePlanText(
      JSON.stringify({ format_version: "1.0", values: { root_module: {} } }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("state file");
  });

  it("rejects an unsupported format major version", () => {
    const result = parsePlanText(
      JSON.stringify({ format_version: "2.0", resource_changes: [] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("Unsupported plan format_version");
  });

  it("rejects empty input", () => {
    expect(parsePlanText("   ").ok).toBe(false);
  });
});

describe("low-risk plan", () => {
  it("passes with no findings", () => {
    const analysis = analyze(safeScaling);
    expect(analysis.findings).toEqual([]);
    expect(analysis.verdict.decision).toBe("pass");
    expect(analysis.verdict.score).toBe(0);
    expect(analysis.verdict.grade).toBe("low");
  });

  it("counts the change set accurately", () => {
    const analysis = analyze(safeScaling);
    expect(analysis.counts.update).toBe(1);
    expect(analysis.counts.create).toBe(1);
    expect(analysis.counts.unchanged).toBe(1);
    expect(analysis.counts.replace).toBe(0);
    expect(analysis.counts.delete).toBe(0);
    expect(analysis.blastRadius.changedCount).toBe(2);
  });
});

describe("destructive database change", () => {
  it("blocks the plan and names the data-loss risk", () => {
    const analysis = analyze(databaseReplace);
    expect(analysis.verdict.decision).toBe("block");
    expect(analysis.verdict.grade).toBe("critical");
    expect(ruleIds(analysis)).toContain("DATA-001");

    const dataLoss = analysis.findings.find((finding) => finding.ruleId === "DATA-001");
    expect(dataLoss?.severity).toBe("critical");
    expect(dataLoss?.address).toBe("aws_db_instance.main");
    expect(dataLoss?.evidence.join(" ")).toContain("engine_version");
  });

  it("flags the public database endpoint", () => {
    const analysis = analyze(databaseReplace);
    const exposure = analysis.findings.find((finding) => finding.ruleId === "NET-003");
    expect(exposure?.severity).toBe("critical");
  });

  it("propagates the blast radius through configuration references", () => {
    const analysis = analyze(databaseReplace);
    const dependentIds = analysis.blastRadius.nodes
      .filter((node) => !node.changed && node.impact > 0)
      .map((node) => node.id);

    expect(analysis.blastRadius.seeds).toEqual(["aws_db_instance.main"]);
    expect(dependentIds).toContain("aws_route53_record.db");
    expect(dependentIds).toContain("aws_cloudwatch_metric_alarm.db");
    expect(analysis.blastRadius.affectedCount).toBe(2);
    expect(analysis.blastRadius.maxDepth).toBe(1);
  });

  it("does not double-report a stateful destroy as a generic destroy", () => {
    const analysis = analyze(databaseReplace);
    expect(ruleIds(analysis)).not.toContain("DESTROY-002");
    expect(ruleIds(analysis)).not.toContain("DESTROY-001");
  });
});

describe("network exposure", () => {
  it("flags SSH open to the internet as critical", () => {
    const analysis = analyze(networkExposure);
    const ssh = analysis.findings.find(
      (finding) => finding.ruleId === "NET-001" && finding.summary.includes("22"),
    );
    expect(ssh?.severity).toBe("critical");
    expect(ssh?.evidence.join(" ")).toContain("0.0.0.0/0");
  });

  it("separates world-open non-admin ports from admin ports", () => {
    const analysis = analyze(networkExposure);
    const https = analysis.findings.find(
      (finding) => finding.ruleId === "NET-002" && finding.evidence.join(" ").includes("443"),
    );
    expect(https).toBeDefined();
    expect(https?.severity).toBe("medium");
  });

  it("flags a public bucket ACL", () => {
    const analysis = analyze(networkExposure);
    const acl = analysis.findings.find((finding) => finding.ruleId === "NET-004");
    expect(acl?.severity).toBe("high");
    expect(acl?.evidence.join(" ")).toContain("public-read");
  });

  it("traces dependents of a changed security group", () => {
    const analysis = analyze(networkExposure);
    const dns = analysis.blastRadius.nodes.find(
      (node) => node.id === "aws_route53_record.api",
    );
    expect(dns).toBeDefined();
    expect(dns?.impact).toBeGreaterThan(0);
    expect(dns?.changed).toBe(false);
  });
});

describe("identity widening", () => {
  it("detects wildcard admin policy", () => {
    const analysis = analyze(iamWidening);
    const admin = analysis.findings.find((finding) => finding.ruleId === "IAM-001");
    expect(admin?.severity).toBe("critical");
    expect(admin?.address).toBe("aws_iam_policy.admin");
  });

  it("detects narrower escalation primitives", () => {
    const analysis = analyze(iamWidening);
    const escalation = analysis.findings.find((finding) => finding.ruleId === "IAM-002");
    expect(escalation?.severity).toBe("high");
    expect(escalation?.address).toBe("aws_iam_policy.operator");
  });

  it("detects long-lived static credentials", () => {
    const analysis = analyze(iamWidening);
    expect(ruleIds(analysis)).toContain("IAM-003");
  });

  it("flags a credential-like output that is not marked sensitive", () => {
    const analysis = analyze(iamWidening);
    const output = analysis.findings.find((finding) => finding.ruleId === "GOV-002");
    expect(output?.address).toBe("output.deploy_key");
  });
});

describe("scoring", () => {
  it("never exceeds 100", () => {
    for (const fixture of [safeScaling, databaseReplace, networkExposure, iamWidening]) {
      const analysis = analyze(fixture);
      expect(analysis.verdict.score).toBeGreaterThanOrEqual(0);
      expect(analysis.verdict.score).toBeLessThanOrEqual(100);
    }
  });

  it("keeps findings free of duplicate rule/address/summary triples", () => {
    for (const fixture of [databaseReplace, networkExposure, iamWidening]) {
      const analysis = analyze(fixture);
      const keys = analysis.findings.map(
        (finding) => `${finding.ruleId}|${finding.address}|${finding.summary}`,
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("orders findings by severity", () => {
    const analysis = analyze(networkExposure);
    const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;
    const ranks = analysis.findings.map((finding) => rank[finding.severity]);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });
});

describe("report rendering", () => {
  it("renders a PR-comment markdown report", () => {
    const markdown = toMarkdown(analyze(databaseReplace));
    expect(markdown).toContain("## Aftershock");
    expect(markdown).toContain("BLOCK");
    expect(markdown).toContain("DATA-001");
    expect(markdown).toContain("Blast radius");
    expect(markdown).toContain("no state, credentials or network access");
  });

  it("renders a terminal report", () => {
    const text = toText(analyze(safeScaling));
    expect(text).toContain("Verdict   PASS");
    expect(text).toContain("No findings.");
  });

  it("serialises the full analysis as JSON", () => {
    const parsed = JSON.parse(toJson(analyze(networkExposure))) as PlanAnalysis;
    expect(parsed.verdict.decision).toBe("block");
    expect(parsed.blastRadius.nodes.length).toBeGreaterThan(0);
    expect(parsed.meta.terraformVersion).toBe("1.9.8");
  });
});
