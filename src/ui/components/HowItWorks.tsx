const STEPS = [
  {
    index: "01",
    title: "Export the plan",
    body: "terraform plan -out=plan.out then terraform show -json plan.out > plan.json. That file is the complete, machine-readable description of what will happen.",
    code: "terraform show -json plan.out > plan.json",
  },
  {
    index: "02",
    title: "Analyse it",
    body: "Drop it here, or run the CLI in CI. Parsing, graph construction and rule evaluation all happen locally in under a second for typical plans.",
    code: "aftershock plan.json --fail-on high",
  },
  {
    index: "03",
    title: "Read the verdict",
    body: "One score, the findings that produced it, and the downstream resources that inherit risk from each change. No noise from resources that are not changing.",
    code: "BLOCK · score 78/100 · critical",
  },
  {
    index: "04",
    title: "Gate the pull request",
    body: "Publish the Markdown as a PR comment and fail the check at a threshold you choose. LLM-free, so the same plan always produces the same verdict.",
    code: "aftershock action.yml",
  },
];

const LIMITS = [
  {
    title: "Provider semantics, not cloud APIs",
    body: "Rules encode documented Terraform and provider behaviour. Aftershock never calls AWS, GCP or Azure, so it cannot see resources that were changed outside this plan.",
  },
  {
    title: "Plan-time knowledge only",
    body: "Values that are unknown until apply stay unknown. When a rule needs one of those values it stays silent rather than guessing, so absence of a finding is not proof of safety.",
  },
  {
    title: "Not a policy engine",
    body: "This is not Rego, Sentinel or OPA. The rule set is opinionated and versioned; thresholds and failure levels are configurable, individual rules are not yet pluggable.",
  },
  {
    title: "No state, no remediation",
    body: "Aftershock reads a plan document and reports. It does not read or write state, does not apply changes, and cannot tell you whether the plan matches your architecture intent.",
  },
];

export function HowItWorks() {
  return (
    <>
      <section id="how" className="border-t border-line py-14">
        <div className="container-page">
          <span className="label-mono">02 / Pipeline</span>
          <h2 className="mt-2 max-w-xl text-[1.55rem] font-semibold sm:text-[1.85rem]">
            Four steps from plan to merge gate.
          </h2>

          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <li key={step.index} className="panel flex flex-col p-5">
                <span className="font-mono text-[10px] text-amber">{step.index}</span>
                <h3 className="mt-2.5 text-[13.5px] font-medium text-chalk">{step.title}</h3>
                <p className="mt-2 flex-1 text-[12px] leading-relaxed text-fog">{step.body}</p>
                <code className="mt-4 block overflow-x-auto rounded border border-line bg-ink/60 px-2.5 py-2 font-mono text-[10px] whitespace-nowrap text-amber-soft/90">
                  {step.code}
                </code>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="limits" className="border-t border-line py-14">
        <div className="container-page">
          <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <span className="label-mono">03 / Boundaries</span>
              <h2 className="mt-2 text-[1.55rem] font-semibold sm:text-[1.85rem]">
                What this deliberately does not do.
              </h2>
              <p className="mt-4 max-w-md text-[13px] leading-relaxed text-fog">
                A risk tool is only trustworthy if its limits are stated. These are the four
                boundaries that shape every rule in the catalogue.
              </p>
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              {LIMITS.map((limit) => (
                <div key={limit.title} className="rounded-lg border border-line bg-panel/50 p-4">
                  <dt className="text-[12.5px] font-medium text-chalk">{limit.title}</dt>
                  <dd className="mt-1.5 text-[11.5px] leading-relaxed text-fog">{limit.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </>
  );
}
