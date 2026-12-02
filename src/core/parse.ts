import type { TerraformPlan } from "./types";

export type ParseResult =
  | { ok: true; plan: TerraformPlan }
  | { ok: false; error: string; hint?: string };

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Validate that the document really is `terraform show -json <planfile>` output.
 * We reject state files explicitly: they look similar but describe no proposed change.
 */
export function parsePlanText(text: string): ParseResult {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "The input is empty." };
  }
  if (trimmed.length > MAX_BYTES) {
    return {
      ok: false,
      error: "The input is larger than 25 MB.",
      hint: "Analyse a single workspace or filter the plan before uploading it.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown parse error";
    return {
      ok: false,
      error: `Not valid JSON: ${message}`,
      hint: "Generate the file with `terraform show -json plan.out > plan.json`.",
    };
  }

  return validatePlan(parsed);
}

export function validatePlan(value: unknown): ParseResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Expected a JSON object at the top level." };
  }
  const plan = value as TerraformPlan & { values?: unknown };

  if (!("resource_changes" in plan) && "values" in plan) {
    return {
      ok: false,
      error: "This is a Terraform state file, not a plan.",
      hint: "Aftershock needs the plan. Run `terraform plan -out=plan.out` then `terraform show -json plan.out`.",
    };
  }

  if (!Array.isArray(plan.resource_changes)) {
    return {
      ok: false,
      error: "Missing `resource_changes`.",
      hint: "Only `terraform show -json <planfile>` output is supported. A bare `terraform plan` text log cannot be analysed.",
    };
  }

  const formatVersion = plan.format_version;
  if (typeof formatVersion === "string") {
    const major = Number(formatVersion.split(".")[0]);
    if (Number.isFinite(major) && major > 1) {
      return {
        ok: false,
        error: `Unsupported plan format_version ${formatVersion}.`,
        hint: "Aftershock implements format 1.x. Upgrade Aftershock or downgrade the Terraform that produced the plan.",
      };
    }
  }

  return { ok: true, plan };
}
