import { useRef, useState } from "react";
import { samples } from "../samples";

interface AnalyzerProps {
  onAnalyze: (text: string, name: string) => void;
  onError: (error: { message: string; hint?: string }) => void;
  error: { message: string; hint?: string } | null;
  sourceName: string | null;
}

const MAX_BYTES = 25 * 1024 * 1024;

export function Analyzer({ onAnalyze, onError, error, sourceName }: AnalyzerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteValue, setPasteValue] = useState("");

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      onError({
        message: `${file.name} is larger than 25 MB.`,
        hint: "Analyse a single workspace or trim the plan before uploading.",
      });
      return;
    }
    try {
      const text = await file.text();
      onAnalyze(text, file.name);
    } catch {
      onError({ message: `Could not read ${file.name}.` });
    }
  }

  return (
    <section id="analyze" className="relative pt-4 pb-10">
      <div className="container-page">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <span className="label-mono">01 / Analyze</span>
            <h2 className="mt-2 text-[1.5rem] font-semibold sm:text-[1.75rem]">
              Drop a plan. Get a verdict.
            </h2>
          </div>
          {sourceName ? (
            <span className="hidden font-mono text-[10.5px] text-fog-dim sm:block">
              source: {sourceName}
            </span>
          ) : null}
        </div>

        <div
          className={`panel mt-5 p-1 transition-colors ${
            dragging ? "border-amber/60 glow-amber" : ""
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void handleFile(event.dataTransfer.files?.[0]);
          }}
        >
          <div className="rounded-[0.8rem] border border-dashed border-line-soft bg-ink/40 px-5 py-7 sm:px-8 sm:py-9">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-panel">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none">
                    <path
                      d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-amber"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-[14px] font-medium text-chalk">
                    Drop <span className="font-mono text-[12.5px] text-amber-soft">plan.json</span>{" "}
                    here
                  </p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-fog">
                    Output of{" "}
                    <code className="font-mono text-[11.5px] text-fog">
                      terraform show -json plan.out
                    </code>
                    . Parsed in this tab — nothing is uploaded.
                  </p>
                </div>
              </div>

              <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber px-4 py-2 text-[12.5px] font-semibold text-[#20160a] transition-colors hover:bg-amber-soft sm:flex-none"
                >
                  Choose file
                </button>
                <button
                  type="button"
                  onClick={() => setPasteOpen((value) => !value)}
                  aria-expanded={pasteOpen}
                  className="inline-flex flex-1 items-center justify-center rounded-lg border border-line bg-panel px-4 py-2 text-[12.5px] text-chalk transition-colors hover:border-white/20 sm:flex-none"
                >
                  Paste JSON
                </button>
              </div>
            </div>

            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              aria-label="Choose a Terraform plan JSON file"
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />

            {pasteOpen ? (
              <div className="mt-5 rounded-lg border border-line bg-ink/70 p-3">
                <label htmlFor="plan-json" className="label-mono">
                  plan JSON
                </label>
                <textarea
                  id="plan-json"
                  value={pasteValue}
                  onChange={(event) => setPasteValue(event.target.value)}
                  rows={7}
                  spellCheck={false}
                  placeholder='{"format_version":"1.0","resource_changes":[…]}'
                  className="mt-2 w-full resize-y rounded-md border border-line bg-panel-2 p-3 font-mono text-[11.5px] leading-relaxed text-chalk outline-none focus:border-amber/60"
                />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="font-mono text-[10px] text-fog-dim">
                    {pasteValue.length.toLocaleString()} chars
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPasteValue("");
                        setPasteOpen(false);
                      }}
                      className="rounded-md px-3 py-1.5 text-[12px] text-fog transition-colors hover:text-chalk"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={pasteValue.trim().length === 0}
                      onClick={() => onAnalyze(pasteValue, "pasted plan")}
                      className="rounded-md bg-amber px-3.5 py-1.5 text-[12px] font-semibold text-[#20160a] transition-colors hover:bg-amber-soft disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Analyze
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="label-mono mr-1">Sample plans</span>
          {samples.map((sample) => (
            <button
              key={sample.id}
              type="button"
              title={sample.note}
              onClick={() => onAnalyze(JSON.stringify(sample.plan), `${sample.id}.json`)}
              className="rounded-full border border-line bg-panel px-3 py-1.5 text-[11.5px] text-fog transition-colors hover:border-amber/40 hover:text-chalk"
            >
              {sample.name}
            </button>
          ))}
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-crit/40 bg-crit/[0.07] px-4 py-3.5"
          >
            <p className="text-[13px] font-medium text-crit">{error.message}</p>
            {error.hint ? <p className="mt-1 text-[12.5px] text-fog">{error.hint}</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
