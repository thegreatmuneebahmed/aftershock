import type { Action, PlanAnalysis, Severity } from "../../core/types";

export const severityMeta: Record<
  Severity,
  { label: string; dot: string; chip: string; rank: number }
> = {
  critical: {
    label: "critical",
    dot: "bg-crit",
    chip: "border-crit/35 bg-crit/10 text-crit",
    rank: 0,
  },
  high: {
    label: "high",
    dot: "bg-high",
    chip: "border-high/35 bg-high/10 text-high",
    rank: 1,
  },
  medium: {
    label: "medium",
    dot: "bg-med",
    chip: "border-med/35 bg-med/10 text-med",
    rank: 2,
  },
  low: {
    label: "low",
    dot: "bg-low",
    chip: "border-low/35 bg-low/10 text-low",
    rank: 3,
  },
  info: {
    label: "info",
    dot: "bg-info",
    chip: "border-info/35 bg-info/10 text-info",
    rank: 4,
  },
};

export const decisionMeta: Record<
  PlanAnalysis["verdict"]["decision"],
  { label: string; chip: string; ring: string; surface: string }
> = {
  pass: {
    label: "PASS",
    chip: "border-teal/40 bg-teal/10 text-teal",
    ring: "#34d3c0",
    surface: "from-teal/[0.07]",
  },
  review: {
    label: "REVIEW",
    chip: "border-amber/40 bg-amber/10 text-amber-soft",
    ring: "#f5a524",
    surface: "from-amber/[0.08]",
  },
  block: {
    label: "BLOCK",
    chip: "border-crit/40 bg-crit/10 text-crit",
    ring: "#ff5d5d",
    surface: "from-crit/[0.09]",
  },
};

export const actionMeta: Record<Action, { label: string; className: string }> = {
  create: { label: "create", className: "text-teal" },
  update: { label: "update", className: "text-med" },
  replace: { label: "replace", className: "text-crit" },
  delete: { label: "delete", className: "text-crit" },
  read: { label: "read", className: "text-fog-dim" },
  "no-op": { label: "no-op", className: "text-fog-dim" },
};

export function download(filename: string, content: string, type = "text/plain"): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
