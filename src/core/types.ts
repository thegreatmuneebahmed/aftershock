/**
 * Types for the subset of `terraform show -json <planfile>` we consume.
 *
 * Reference: https://developer.hashicorp.com/terraform/internals/json-format
 * Unknown properties are tolerated everywhere, as the documented format
 * promises minor versions stay backward compatible.
 */

export type Action = "create" | "update" | "replace" | "delete" | "read" | "no-op";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type Category =
  | "destructive"
  | "data"
  | "network"
  | "identity"
  | "availability"
  | "governance";

export type JsonObject = Record<string, unknown>;

export interface PlanChange {
  actions?: string[];
  before?: JsonObject | null;
  after?: JsonObject | null;
  after_unknown?: JsonObject | null;
  before_sensitive?: unknown;
  after_sensitive?: unknown;
  replace_paths?: (string | number)[][] | null;
  importing?: unknown;
  generated_config?: unknown;
}

export interface ResourceChange {
  address: string;
  previous_address?: string;
  module_address?: string;
  mode?: "managed" | "data";
  type: string;
  name: string;
  index?: number | string;
  provider_name?: string;
  deposed?: string;
  action_reason?: string;
  change: PlanChange;
}

export interface ConfigurationExpression {
  references?: string[];
  constant_value?: unknown;
  nested_blocks?: unknown;
}

export interface ConfigurationResource {
  address: string;
  mode?: "managed" | "data";
  type: string;
  name: string;
  provider_config_key?: string;
  expressions?: Record<string, unknown>;
  count_expression?: ConfigurationExpression;
  for_each_expression?: ConfigurationExpression;
  depends_on?: string[];
}

export interface ConfigurationModule {
  outputs?: Record<string, { expression?: ConfigurationExpression; sensitive?: boolean }>;
  resources?: ConfigurationResource[];
  module_calls?: Record<string, ConfigurationModuleCall>;
}

export interface ConfigurationModuleCall {
  source?: string;
  version_constraint?: string;
  expressions?: Record<string, unknown>;
  module?: ConfigurationModule;
  count_expression?: ConfigurationExpression;
  for_each_expression?: ConfigurationExpression;
  depends_on?: string[];
}

export interface TerraformPlan {
  format_version?: string;
  terraform_version?: string;
  timestamp?: string;
  applyable?: boolean;
  complete?: boolean;
  errored?: boolean;
  resource_changes?: ResourceChange[];
  resource_drift?: ResourceChange[];
  output_changes?: Record<string, { change: PlanChange; sensitive?: boolean }>;
  planned_values?: JsonObject & { root_module?: JsonObject };
  prior_state?: { values?: JsonObject & { root_module?: JsonObject } };
  configuration?: {
    provider_config?: Record<string, unknown>;
    root_module?: ConfigurationModule;
  };
  variables?: Record<string, { value: unknown }>;
}

export interface PlanMeta {
  terraformVersion: string | null;
  formatVersion: string | null;
  timestamp: string | null;
  applyable: boolean | null;
  complete: boolean | null;
  errored: boolean;
  resourceCount: number;
  outputCount: number;
  driftCount: number;
}

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  category: Category;
  address: string;
  resourceType: string;
  action: Action;
  summary: string;
  evidence: string[];
  remediation: string;
  weight: number;
}

export interface GraphNode {
  /** Index-stripped resource address, used as the node identity. */
  id: string;
  /** Full address as printed by Terraform (keeps `[0]` / `["key"]`). */
  label: string;
  type: string;
  module: string;
  action: Action;
  changed: boolean;
  /** 0 for a changed resource, N for its Nth-order dependents. */
  depth: number;
  /** Propagated 0..1 influence from the nearest changed ancestor. */
  impact: number;
  /** Number of direct dependents in the configuration graph. */
  dependents: number;
  /** Transitive dependent count. */
  reach: number;
}

export interface GraphEdge {
  /** Consumer of the dependency. */
  from: string;
  /** Producer of the dependency. */
  to: string;
}

export interface BlastRadius {
  nodes: GraphNode[];
  edges: GraphEdge[];
  seeds: string[];
  changedCount: number;
  affectedCount: number;
  maxDepth: number;
  /** The configuration block was absent or empty, so only seeds are known. */
  graphAvailable: boolean;
}

export interface Verdict {
  score: number;
  grade: "low" | "moderate" | "elevated" | "critical";
  decision: "pass" | "review" | "block";
  headline: string;
}

export interface SeverityCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export interface PlanAnalysis {
  meta: PlanMeta;
  verdict: Verdict;
  counts: {
    create: number;
    update: number;
    replace: number;
    delete: number;
    unchanged: number;
  };
  severity: SeverityCounts;
  findings: Finding[];
  blastRadius: BlastRadius;
  warnings: string[];
}
