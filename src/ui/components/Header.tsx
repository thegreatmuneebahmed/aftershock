import { useState } from "react";

const REPO_URL = "https://github.com/thegreatmuneebahmed/aftershock";

function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M16 4.5 27.5 10.2v7.6c0 4.8-4.7 7.9-11.5 10.4C9.2 25.7 4.5 22.6 4.5 17.8v-7.6L16 4.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-amber"
      />
      <path
        d="M16 10.6v6.6m0 3.6v.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        className="text-amber"
      />
    </svg>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-line/80 bg-ink/85 backdrop-blur-xl">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <a href="#top" className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[15px] font-semibold tracking-[-0.02em] text-chalk">
            Aftershock
          </span>
          <span className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[9px] text-fog-dim sm:inline">
            v0.1.0
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {[
            ["Analyzer", "#analyze"],
            ["How it works", "#how"],
            ["Rules", "#rules"],
            ["Limits", "#limits"],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="text-[13px] text-fog transition-colors hover:text-chalk"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="hidden items-center gap-2 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-chalk transition-colors hover:border-white/20 sm:inline-flex"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A7.99 7.99 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
            Source
          </a>
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label="Toggle navigation"
            className="rounded-lg border border-line p-2 text-fog md:hidden"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {open ? (
        <nav aria-label="Mobile" className="border-t border-line md:hidden">
          <div className="container-page flex flex-col py-2">
            {[
              ["Analyzer", "#analyze"],
              ["How it works", "#how"],
              ["Rules", "#rules"],
              ["Limits", "#limits"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="py-2.5 text-[13.5px] text-fog"
              >
                {label}
              </a>
            ))}
            <a href={REPO_URL} target="_blank" rel="noreferrer noopener" className="py-2.5 text-[13.5px] text-chalk">
              GitHub source
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
