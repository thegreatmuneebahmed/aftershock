const REPO_URL = "https://github.com/thegreatmuneebahmed/aftershock";

export function Footer() {
  return (
    <footer className="border-t border-line py-9">
      <div className="container-page flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[12.5px] text-chalk">
            Aftershock <span className="font-mono text-[10px] text-fog-dim">v0.1.0</span>
          </p>
          <p className="mt-1 max-w-md text-[11.5px] leading-relaxed text-fog-dim">
            MIT licensed. Analysis runs entirely in your browser or your CI runner — the plan is
            never sent to a server.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-[11.5px] text-fog">
          <a href={REPO_URL} target="_blank" rel="noreferrer noopener" className="hover:text-chalk">
            GitHub
          </a>
          <a
            href={`${REPO_URL}/blob/main/RULES.md`}
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-chalk"
          >
            Rule reference
          </a>
          <a
            href={`${REPO_URL}/blob/main/ARCHITECTURE.md`}
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-chalk"
          >
            Architecture
          </a>
          <a
            href="https://github.com/thegreatmuneebahmed"
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-chalk"
          >
            Author
          </a>
        </nav>
      </div>
    </footer>
  );
}
