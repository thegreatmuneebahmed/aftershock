import { classify, isNoop, normalizeAddress, moduleOf } from "./address";
import type {
  BlastRadius,
  ConfigurationModule,
  GraphEdge,
  GraphNode,
  ResourceChange,
  TerraformPlan,
} from "./types";

interface ConfigEntry {
  address: string;
  type: string;
}

interface ConfigGraph {
  entries: Map<string, ConfigEntry>;
  edges: GraphEdge[];
}

/** Walk the configuration tree, resolving module-local addresses to absolute ones. */
function walkModule(
  module: ConfigurationModule | undefined,
  prefix: string,
  entries: Map<string, ConfigEntry>,
  edges: GraphEdge[],
): void {
  if (!module) return;

  for (const resource of module.resources ?? []) {
    if (!resource || typeof resource.address !== "string") continue;
    const absolute =
      prefix && !resource.address.startsWith(`${prefix}.`)
        ? `${prefix}.${resource.address}`
        : resource.address;
    const id = normalizeAddress(absolute);
    entries.set(id, { address: id, type: resource.type });

    const references: string[] = [];
    if (resource.expressions && typeof resource.expressions === "object") {
      collectReferences(resource.expressions, references);
    }
    collectReferences(resource.count_expression, references);
    collectReferences(resource.for_each_expression, references);
    if (Array.isArray(resource.depends_on)) {
      for (const dep of resource.depends_on) if (typeof dep === "string") references.push(dep);
    }

    for (const reference of references) {
      const target = resolveReference(reference, entries);
      if (target && target !== id) {
        edges.push({ from: id, to: target });
      }
    }
  }

  for (const [name, call] of Object.entries(module.module_calls ?? {})) {
    if (!call || typeof call !== "object") continue;
    const childPrefix = prefix ? `${prefix}.module.${name}` : `module.${name}`;
    const childEdges: GraphEdge[] = [];
    walkModule(call.module, childPrefix, entries, childEdges);
    edges.push(...childEdges);
  }
}

/** Collect every `references` array nested anywhere in an expression tree. */
function collectReferences(value: unknown, out: string[]): void {
  const stack: unknown[] = [value];
  let guard = 0;
  while (stack.length > 0 && guard < 500_000) {
    guard += 1;
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (const item of node) stack.push(item);
      continue;
    }
    if (!node || typeof node !== "object") continue;
    for (const [key, child] of Object.entries(node)) {
      if (key === "references" && Array.isArray(child)) {
        for (const item of child) if (typeof item === "string") out.push(item);
      } else {
        stack.push(child);
      }
    }
  }
}

/**
 * Resolve `aws_subnet.public[0].id` or `module.net.aws_vpc.main.cidr_block`
 * against known resource addresses by trimming trailing attribute segments.
 */
function resolveReference(reference: string, known: Map<string, ConfigEntry>): string | null {
  const normalized = normalizeAddress(reference);
  if (normalized.startsWith("var.") || normalized.startsWith("local.")) return null;
  if (normalized.startsWith("each.") || normalized.startsWith("count.")) return null;
  if (normalized.startsWith("path.") || normalized.startsWith("terraform.")) return null;
  if (normalized.startsWith("self.")) return null;

  const parts = normalized.split(".");
  for (let end = parts.length; end >= 2; end -= 1) {
    const candidate = parts.slice(0, end).join(".");
    if (known.has(candidate)) return candidate;
  }
  return null;
}

function buildConfigGraph(plan: TerraformPlan): ConfigGraph {
  const entries = new Map<string, ConfigEntry>();
  const edges: GraphEdge[] = [];
  walkModule(plan.configuration?.root_module, "", entries, edges);

  const seen = new Set<string>();
  const unique: GraphEdge[] = [];
  for (const edge of edges) {
    const key = `${edge.from}->${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(edge);
  }
  return { entries, edges: unique };
}

const DECAY = 0.65;
const MAX_DEPTH = 5;

export function buildBlastRadius(
  plan: TerraformPlan,
  changes: ResourceChange[],
): BlastRadius {
  const nodes = new Map<string, GraphNode>();
  const config = buildConfigGraph(plan);

  for (const change of changes) {
    const id = normalizeAddress(change.address);
    const action = classify(change);
    const changed =
      change.mode !== "data" && !change.deposed && !isNoop(change) && action !== "read";
    const existing = nodes.get(id);
    if (existing) {
      if (changed && !existing.changed) {
        existing.changed = true;
        existing.action = action;
      }
      continue;
    }
    nodes.set(id, {
      id,
      label: id,
      type: change.type,
      module: change.module_address ?? moduleOf(change.address),
      action,
      changed: changed && Boolean(id),
      depth: 0,
      impact: 0,
      dependents: 0,
      reach: 0,
    });
  }

  // Keep only edges whose endpoints are both part of this plan.
  const edges = config.edges.filter((edge) => nodes.has(edge.from) && nodes.has(edge.to));

  const dependentsOf = new Map<string, string[]>();
  for (const edge of edges) {
    const list = dependentsOf.get(edge.to);
    if (list) {
      if (!list.includes(edge.from)) list.push(edge.from);
    } else {
      dependentsOf.set(edge.to, [edge.from]);
    }
  }
  for (const [id, node] of nodes) {
    node.dependents = dependentsOf.get(id)?.length ?? 0;
  }

  const seeds = [...nodes.values()].filter((node) => node.changed).map((node) => node.id);
  for (const seed of seeds) {
    const node = nodes.get(seed);
    if (node) node.impact = 1;
  }

  // Breadth-first propagation from changed resources to their dependents.
  let frontier = [...seeds];
  for (let depth = 1; depth <= MAX_DEPTH && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const id of frontier) {
      const source = nodes.get(id);
      if (!source) continue;
      for (const dependent of dependentsOf.get(id) ?? []) {
        const node = nodes.get(dependent);
        if (!node) continue;
        const propagated = source.impact * DECAY;
        if (propagated > node.impact) {
          node.impact = propagated;
          node.depth = depth;
          next.push(dependent);
        }
      }
    }
    frontier = next;
  }

  const reachMemo = new Map<string, number>();
  const reach = (id: string, seen: Set<string>): number => {
    const memo = reachMemo.get(id);
    if (memo !== undefined) return memo;
    let total = 0;
    for (const dependent of dependentsOf.get(id) ?? []) {
      if (seen.has(dependent)) continue;
      seen.add(dependent);
      total += 1 + reach(dependent, seen);
    }
    reachMemo.set(id, total);
    return total;
  };
  for (const node of nodes.values()) {
    node.reach = reach(node.id, new Set([node.id]));
  }

  const ordered = [...nodes.values()].sort((a, b) => {
    if (a.changed !== b.changed) return a.changed ? -1 : 1;
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.id.localeCompare(b.id);
  });

  const affected = ordered.filter((node) => !node.changed && node.impact > 0);
  return {
    nodes: ordered,
    edges,
    seeds,
    changedCount: seeds.length,
    affectedCount: affected.length,
    maxDepth: ordered.reduce((max, node) => Math.max(max, node.depth), 0),
    graphAvailable: config.entries.size > 0 && edges.length > 0,
  };
}
