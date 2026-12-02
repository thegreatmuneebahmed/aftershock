import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERSION, ruleCatalog } from "../src/core";

function read(name: string): string {
  return readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
}

describe("documentation consistency", () => {
  it("documents every rule in RULES.md", () => {
    const doc = read("RULES.md");
    const missing = ruleCatalog
      .filter((rule) => !doc.includes(rule.id))
      .map((rule) => rule.id);
    expect(missing).toEqual([]);
  });

  it("does not document rules that no longer exist", () => {
    const doc = read("RULES.md");
    const known = new Set(ruleCatalog.map((rule) => rule.id));
    const documented = doc.match(/\b(?:DESTROY|DATA|NET|IAM|AVAIL|GOV)-\d{3}\b/g) ?? [];
    const stale = [...new Set(documented)].filter((id) => !known.has(id));
    expect(stale).toEqual([]);
  });

  it("keeps the README rule count honest", () => {
    expect(read("README.md")).toContain(`${ruleCatalog.length} rules`);
  });

  it("keeps the package version in sync with the exported version", () => {
    const pkg = JSON.parse(read("package.json")) as { version: string };
    expect(pkg.version).toBe(VERSION);
  });
});
