import type { Action, JsonObject, ResourceChange } from "./types";

/** Strip `[0]`, `["key"]` instance keys from a Terraform address. */
export function normalizeAddress(address: string): string {
  return address.replace(/\[[^\]]*\]/g, "");
}

/** Module portion of an address, e.g. `module.net.module.sub`. */
export function moduleOf(address: string): string {
  const normalized = normalizeAddress(address);
  const match = normalized.match(/^(?:module\.[^.]+\.)+/);
  return match ? match[0].slice(0, -1) : "root";
}

/** The `resource_type.name` tail of an address. */
export function resourceName(address: string): string {
  const normalized = normalizeAddress(address);
  const withoutModule = normalized.replace(/^(?:module\.[^.]+\.)+/, "");
  return withoutModule;
}

export function actionsOf(change: ResourceChange): string[] {
  return Array.isArray(change.change?.actions) ? change.change.actions : [];
}

export function classify(change: ResourceChange): Action {
  const actions = actionsOf(change);
  const hasCreate = actions.includes("create");
  const hasDelete = actions.includes("delete");
  if (hasCreate && hasDelete) return "replace";
  if (hasDelete) return "delete";
  if (hasCreate) return "create";
  if (actions.includes("update")) return "update";
  if (actions.includes("read")) return "read";
  return "no-op";
}

export function isNoop(change: ResourceChange): boolean {
  const actions = actionsOf(change);
  return actions.length === 0 || (actions.length === 1 && actions[0] === "no-op");
}

/** True when Terraform will destroy the existing object during this change. */
export function destroys(change: ResourceChange): boolean {
  const actions = actionsOf(change);
  return actions.includes("delete");
}

/** True when the object will exist after the apply (create/replace/update/no-op). */
export function existsAfter(change: ResourceChange): boolean {
  const actions = actionsOf(change);
  if (actions.length === 0) return true;
  if (actions.includes("delete") && !actions.includes("create")) return false;
  return true;
}

/** `replace_paths` flattened to dotted paths, e.g. `engine_version`, `ingress.0.cidr_blocks`. */
export function replacePaths(change: ResourceChange): string[] {
  const paths = change.change?.replace_paths;
  if (!Array.isArray(paths)) return [];
  return paths.map((path) => (Array.isArray(path) ? path.join(".") : String(path)));
}

export function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Safe dotted read: `read(after, "ingress.0.from_port")`. */
export function read(source: unknown, path: string): unknown {
  let cursor: unknown = source;
  for (const key of path.split(".")) {
    if (Array.isArray(cursor)) {
      const index = Number(key);
      if (!Number.isInteger(index)) return undefined;
      cursor = cursor[index];
      continue;
    }
    if (!isRecord(cursor)) return undefined;
    cursor = cursor[key];
  }
  return cursor;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** Parse a JSON string attribute (IAM policies are often `jsonencode(...)` output). */
export function parseJsonAttribute(value: unknown): unknown {
  if (isRecord(value)) return value;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

/** Does a value look like it was written by `jsonencode`? */
export function isJsonDocument(value: unknown): boolean {
  const parsed = parseJsonAttribute(value);
  return isRecord(parsed);
}

export function uniq<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function addressLabel(address: string): string {
  return address;
}
