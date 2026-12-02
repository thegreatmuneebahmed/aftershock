export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden pt-14 pb-8 sm:pt-20">
      <div aria-hidden="true" className="grid-bg pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-amber/[0.07] blur-[110px]"
      />

      <div className="container-page relative">
        <div className="flex flex-wrap items-center gap-2">
          {["Offline by design", "No state access", "PR-ready report"].map((chip) => (
            <span
              key={chip}
              className="rounded-full border border-line bg-panel/70 px-2.5 py-1 font-mono text-[10px] tracking-[0.06em] text-fog"
            >
              {chip}
            </span>
          ))}
        </div>

        <h1 className="mt-6 max-w-3xl text-[2.15rem] leading-[1.05] font-semibold sm:text-[3rem] md:text-[3.4rem]">
          Know the blast radius
          <br />
          <span className="text-amber">before you apply.</span>
        </h1>

        <p className="mt-5 max-w-2xl text-[14.5px] leading-relaxed text-fog sm:text-[15px]">
          Aftershock reads a <code className="font-mono text-[13px] text-chalk">terraform show -json</code>{" "}
          plan and answers the question review comments never answer precisely: what gets destroyed,
          what becomes reachable, and which downstream resources break when this lands. Twenty-eight
          deterministic rules over the real dependency graph — no model, no state file, no cloud
          credentials.
        </p>

        <dl className="mt-8 grid max-w-2xl grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {[
            ["28", "risk rules"],
            ["6", "categories"],
            ["0", "network calls"],
            ["1", "JSON input"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="font-mono text-[20px] text-chalk">{value}</dt>
              <dd className="mt-0.5 text-[11.5px] text-fog-dim">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
