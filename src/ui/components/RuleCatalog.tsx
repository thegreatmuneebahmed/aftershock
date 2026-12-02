import { useState } from "react";
import { ruleCatalog } from "../../core/rules";
import type { Category } from "../../core/types";
import { severityMeta } from "../lib/format";

const CATEGORY_LABEL: Record<Category, string> = {
  destructive: "Destructive change",
  data: "Data durability",
  network: "Network exposure",
  identity: "Identity & access",
  availability: "Availability",
  governance: "Governance",
};

const CATEGORIES = Object.keys(CATEGORY_LABEL) as Category[];

export function RuleCatalog() {
  const [active, setActive] = useState<"all" | Category>("all");
  const rules = active === "all" ? ruleCatalog : ruleCatalog.filter((rule) => rule.category === active);

  return (
    <section id="rules" className="border-t border-line py-14">
      <div className="container-page">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="label-mono">04 / Rule catalogue</span>
            <h2 className="mt-2 text-[1.55rem] font-semibold sm:text-[1.85rem]">
              {ruleCatalog.length} rules, each with a reason.
            </h2>
          </div>
          <p className="max-w-sm text-[12px] leading-relaxed text-fog-dim">
            Every finding carries its rule id, the evidence that triggered it and a concrete
            remediation. Rules are pure functions over the plan.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActive("all")}
            aria-pressed={active === "all"}
            className={`rounded-full border px-3 py-1.5 font-mono text-[10.5px] transition-colors ${
              active === "all"
                ? "border-amber/50 bg-amber/10 text-amber-soft"
                : "border-line text-fog-dim hover:text-fog"
            }`}
          >
            all {ruleCatalog.length}
          </button>
          {CATEGORIES.map((category) => {
            const count = ruleCatalog.filter((rule) => rule.category === category).length;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActive(category)}
                aria-pressed={active === category}
                className={`rounded-full border px-3 py-1.5 font-mono text-[10.5px] transition-colors ${
                  active === category
                    ? "border-amber/50 bg-amber/10 text-amber-soft"
                    : "border-line text-fog-dim hover:text-fog"
                }`}
              >
                {CATEGORY_LABEL[category].toLowerCase()} {count}
              </button>
            );
          })}
        </div>

        <ul className="mt-5 grid gap-2.5 md:grid-cols-2">
          {rules.map((rule) => (
            <li key={rule.id} className="panel overflow-hidden">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3 transition-colors hover:bg-white/[0.02]">
                  <span
                    aria-hidden="true"
                    className={`mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full ${severityMeta[rule.severity].dot}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono text-[9.5px] text-fog-dim">{rule.id}</span>
                      <span className="text-[12.5px] font-medium text-chalk">{rule.title}</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[9.5px] text-fog-dim">
                      {CATEGORY_LABEL[rule.category]}
                    </p>
                  </div>
                  <span
                    className={`mt-0.5 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] ${severityMeta[rule.severity].chip}`}
                  >
                    {severityMeta[rule.severity].label}
                  </span>
                </summary>
                <div className="border-t border-line-soft bg-ink/30 px-4 py-3">
                  <p className="text-[11.5px] leading-relaxed text-fog">{rule.description}</p>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-fog">
                    <span className="label-mono mr-2">fix</span>
                    {rule.remediation}
                  </p>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
