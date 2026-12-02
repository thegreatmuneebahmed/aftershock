import { useMemo, useState } from "react";
import type { BlastRadius, GraphNode } from "../../core/types";
import { actionMeta } from "../lib/format";

const MAX_NODES = 64;
const COL_WIDTH = 236;
const ROW_HEIGHT = 30;
const PAD = 26;

const ACTION_FILL: Record<GraphNode["action"], string> = {
  create: "#34d3c0",
  update: "#f5c542",
  replace: "#ff5d5d",
  delete: "#ff5d5d",
  read: "#46505f",
  "no-op": "#46505f",
};

function truncate(text: string, max = 29): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

interface BlastGraphProps {
  blast: BlastRadius;
}

export function BlastGraph({ blast }: BlastGraphProps) {
  const [selected, setSelected] = useState<string | null>(null);

  const visible = useMemo(() => {
    const ranked = blast.nodes
      .filter((node) => node.changed || node.impact > 0)
      .sort((a, b) => {
        if (a.changed !== b.changed) return a.changed ? -1 : 1;
        if (a.depth !== b.depth) return a.depth - b.depth;
        if (a.impact !== b.impact) return b.impact - a.impact;
        return a.id.localeCompare(b.id);
      });
    return { nodes: ranked.slice(0, MAX_NODES), total: ranked.length };
  }, [blast.nodes]);

  const layout = useMemo(() => {
    const columns = new Map<number, GraphNode[]>();
    for (const node of visible.nodes) {
      const column = columns.get(node.depth) ?? [];
      column.push(node);
      columns.set(node.depth, column);
    }
    const depths = [...columns.keys()].sort((a, b) => a - b);
    const tallest = Math.max(1, ...depths.map((depth) => columns.get(depth)?.length ?? 0));
    const height = Math.max(170, PAD * 2 + tallest * ROW_HEIGHT);
    const width = Math.max(520, PAD * 2 + depths.length * COL_WIDTH);
    const positions = new Map<string, { x: number; y: number }>();
    depths.forEach((depth, columnIndex) => {
      const nodes = columns.get(depth) ?? [];
      const startY = (height - nodes.length * ROW_HEIGHT) / 2 + ROW_HEIGHT / 2;
      nodes.forEach((node, rowIndex) => {
        positions.set(node.id, {
          x: PAD + 10 + columnIndex * COL_WIDTH,
          y: startY + rowIndex * ROW_HEIGHT,
        });
      });
    });
    return { columns, depths, height, width, positions };
  }, [visible.nodes]);

  const edges = useMemo(
    () =>
      blast.edges.filter(
        (edge) => layout.positions.has(edge.from) && layout.positions.has(edge.to),
      ),
    [blast.edges, layout.positions],
  );

  const selectedNode = visible.nodes.find((node) => node.id === selected) ?? null;
  const dependents = visible.nodes.filter((node) => !node.changed && node.impact > 0);

  return (
    <div className="panel flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h3 className="text-[13.5px] font-medium text-chalk">Blast radius</h3>
          <p className="mt-0.5 text-[11.5px] text-fog-dim">
            Built from configuration references, not guesswork
          </p>
        </div>
        <span className="rounded border border-line px-2 py-0.5 font-mono text-[10px] text-fog">
          depth {blast.maxDepth}
        </span>
      </div>

      {visible.nodes.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6 py-12 text-center">
          <p className="max-w-xs text-[12.5px] leading-relaxed text-fog-dim">
            No dependency graph available. Export the plan with{" "}
            <code className="font-mono text-[11px] text-fog">terraform show -json</code> so the
            configuration block is included.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-x-auto px-2 pt-2 pb-1">
          <svg
            role="img"
            aria-label={`Dependency graph: ${blast.changedCount} changed resources and ${dependents.length} downstream dependents`}
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="max-w-none"
          >
            {layout.depths.map((depth, index) => (
              <text
                key={depth}
                x={PAD + 10 + index * COL_WIDTH}
                y={18}
                fill="#4f586a"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                letterSpacing="0.1em"
              >
                {depth === 0 ? "CHANGED" : `+${depth} HOP${depth === 1 ? "" : "S"}`}
              </text>
            ))}

            {edges.map((edge) => {
              const from = layout.positions.get(edge.from);
              const to = layout.positions.get(edge.to);
              if (!from || !to) return null;
              const active = selected === edge.from || selected === edge.to;
              return (
                <line
                  key={`${edge.from}->${edge.to}`}
                  x1={from.x - 5}
                  y1={from.y}
                  x2={to.x - 7}
                  y2={to.y}
                  stroke={active ? "#f5a524" : "#253041"}
                  strokeWidth={active ? 1.4 : 1}
                  opacity={active ? 0.9 : 0.75}
                />
              );
            })}

            {visible.nodes.map((node) => {
              const position = layout.positions.get(node.id);
              if (!position) return null;
              const isSelected = selected === node.id;
              return (
                <g
                  key={node.id}
                  transform={`translate(${position.x}, ${position.y})`}
                  onClick={() => setSelected(isSelected ? null : node.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelected(isSelected ? null : node.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.id}, ${node.action}${node.changed ? "" : `, dependent at depth ${node.depth}`}`}
                  className="cursor-pointer outline-offset-2"
                >
                  <rect x={-14} y={-13} width={COL_WIDTH - 12} height={26} fill="transparent" />
                  <circle
                    r={node.changed ? 5 : 3.6}
                    cx={-6}
                    cy={0}
                    fill={ACTION_FILL[node.action]}
                    stroke={isSelected ? "#ffc76b" : "none"}
                    strokeWidth={1.6}
                  />
                  <text
                    x={2}
                    y={3.4}
                    fill={node.changed ? "#e8edf6" : "#7c8698"}
                    fontSize="9.5"
                    fontFamily="JetBrains Mono, monospace"
                    opacity={node.changed ? 1 : Math.max(0.45, node.impact)}
                  >
                    {truncate(node.id)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[9.5px] text-fog-dim">
          {(
            [
              ["create", "#34d3c0"],
              ["update", "#f5c542"],
              ["replace / delete", "#ff5d5d"],
            ] as const
          ).map(([label, color]) => (
            <span key={label} className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>
        {visible.total > visible.nodes.length ? (
          <span className="font-mono text-[9.5px] text-fog-dim">
            showing {visible.nodes.length} of {visible.total}
          </span>
        ) : null}
      </div>

      {selectedNode ? (
        <div className="border-t border-line bg-ink/40 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <code className="font-mono text-[11.5px] break-all text-chalk">{selectedNode.id}</code>
            <span className={`font-mono text-[10px] ${actionMeta[selectedNode.action].className}`}>
              {selectedNode.changed ? actionMeta[selectedNode.action].label : "unchanged"}
            </span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-4">
            <div>
              <dt className="text-fog-dim">type</dt>
              <dd className="mt-0.5 font-mono text-[10.5px] text-fog">{selectedNode.type}</dd>
            </div>
            <div>
              <dt className="text-fog-dim">depth</dt>
              <dd className="mt-0.5 font-mono text-[10.5px] text-fog">{selectedNode.depth}</dd>
            </div>
            <div>
              <dt className="text-fog-dim">direct dependents</dt>
              <dd className="mt-0.5 font-mono text-[10.5px] text-fog">{selectedNode.dependents}</dd>
            </div>
            <div>
              <dt className="text-fog-dim">reach</dt>
              <dd className="mt-0.5 font-mono text-[10.5px] text-fog">{selectedNode.reach}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="border-t border-line px-5 py-3 text-[10.5px] text-fog-dim">
          Select a node to inspect its depth, dependents and reach.
        </p>
      )}
    </div>
  );
}
