import {
  asArray,
  asBoolean,
  asNumber,
  asString,
  classify,
  parseJsonAttribute,
  replacePaths,
  destroys,
} from "./address";
import type {
  Action,
  Category,
  Finding,
  JsonObject,
  ResourceChange,
  Severity,
  TerraformPlan,
} from "./types";

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 40,
  high: 20,
  medium: 8,
  low: 2,
  info: 0,
};

export const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

export interface RuleContext {
  change: ResourceChange;
  action: Action;
  before: JsonObject | null;
  after: JsonObject | null;
  paths: string[];
  plan: TerraformPlan;
}

export interface Hit {
  severity?: Severity;
  summary: string;
  evidence?: string[];
  address?: string;
  action?: Action;
  resourceType?: string;
}

export interface Rule {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  description: string;
  remediation: string;
  /** Structural, not text matching: only rules with real predicates live here. */
  evaluate: (ctx: RuleContext) => Hit[];
}

export interface GlobalRule {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  description: string;
  remediation: string;
  evaluate: (plan: TerraformPlan, ctx: { changes: ResourceChange[] }) => Hit[];
}

const STATE_CHANGING: Action[] = ["create", "update", "replace", "delete"];

function active(ctx: RuleContext): boolean {
  return STATE_CHANGING.includes(ctx.action);
}

const STATEFUL_DATASTORES = new Set([
  "aws_db_instance",
  "aws_rds_cluster",
  "aws_rds_cluster_instance",
  "aws_dynamodb_table",
  "aws_docdb_cluster",
  "aws_elasticache_cluster",
  "aws_elasticache_replication_group",
  "aws_neptune_cluster",
  "aws_redshift_cluster",
  "aws_opensearch_domain",
  "aws_mq_broker",
  "aws_s3_bucket",
  "aws_efs_file_system",
  "aws_ebs_volume",
  "aws_backup_vault",
  "google_sql_database_instance",
  "google_spanner_instance",
  "google_bigtable_instance",
  "google_storage_bucket",
  "google_filestore_instance",
  "azurerm_mssql_server",
  "azurerm_mssql_database",
  "azurerm_mysql_flexible_server",
  "azurerm_postgresql_flexible_server",
  "azurerm_mariadb_server",
  "azurerm_cosmosdb_account",
  "azurerm_redis_cache",
  "azurerm_managed_disk",
  "azurerm_storage_account",
]);

const PERSISTENT_STORAGE = new Set([
  "aws_s3_bucket",
  "aws_ebs_volume",
  "aws_efs_file_system",
  "aws_glacier_vault",
  "aws_fsx_lustre_file_system",
  "aws_backup_vault",
  "google_storage_bucket",
  "google_filestore_instance",
  "azurerm_managed_disk",
  "azurerm_storage_account",
  "azurerm_storage_container",
]);

const DELETE_PROTECTION_TYPES = new Set([
  "aws_db_instance",
  "aws_rds_cluster",
  "aws_dynamodb_table",
  "aws_neptune_cluster",
  "aws_docdb_cluster",
  "aws_redshift_cluster",
  "google_sql_database_instance",
]);

/** Ports where an open CIDR is an immediate compromise path. */
const SENSITIVE_PORTS = new Set([
  22, 23, 445, 1433, 1521, 2375, 2379, 3306, 3389, 5432, 5601, 5984, 6379, 6443, 8500,
  9042, 9200, 9300, 10250, 11211, 15672, 27017, 27018,
]);

const OPEN_CIDRS = new Set(["0.0.0.0/0", "::/0", "*", "internet", "any", "0.0.0.0"]);

function isOpenCidr(value: unknown): boolean {
  const text = String(value ?? "").trim().toLowerCase();
  return OPEN_CIDRS.has(text);
}

function portRange(label: string): { from: number; to: number } | null {
  const trimmed = label.trim();
  if (trimmed === "*" || trimmed === "any" || trimmed === "") return { from: 0, to: 65535 };
  const match = trimmed.match(/^(\d+)(?:-(\d+))?$/);
  if (!match) return null;
  const from = Number(match[1]);
  const to = match[2] === undefined ? from : Number(match[2]);
  return { from, to };
}

interface Exposure {
  cidr: string;
  from: number;
  to: number;
  protocol: string;
  source: string;
}

function exposureCoversPort(exposure: Exposure, port: number): boolean {
  const protocol = exposure.protocol.toLowerCase();
  const allProtocols = protocol === "" || protocol === "-1" || protocol === "all" || protocol === "*";
  const tcp = allProtocols || protocol === "tcp" || protocol === "6" || protocol === "tcp*";
  if (!tcp) return false;
  if (exposure.from <= 0 && exposure.to >= 65535) return true;
  return exposure.from <= port && port <= exposure.to;
}

/** Normalise the many shapes of ingress rules into a comparable list. */
function ingressExposures(type: string, values: JsonObject | null): Exposure[] {
  if (!values) return [];
  const out: Exposure[] = [];

  if (type === "aws_security_group") {
    for (const rule of asArray(values.ingress)) {
      if (!rule || typeof rule !== "object") continue;
      const record = rule as JsonObject;
      const from = asNumber(record.from_port) ?? 0;
      const to = asNumber(record.to_port) ?? 0;
      const protocol = String(record.protocol ?? "-1");
      const cidrs = [...asArray(record.cidr_blocks), ...asArray(record.ipv6_cidr_blocks)];
      for (const cidr of cidrs) {
        if (isOpenCidr(cidr)) {
          out.push({ cidr: String(cidr), from, to, protocol, source: "ingress" });
        }
      }
    }
    return out;
  }

  if (type === "aws_security_group_rule") {
    if (asString(values.type) !== "ingress") return out;
    const from = asNumber(values.from_port) ?? 0;
    const to = asNumber(values.to_port) ?? 0;
    const protocol = String(values.protocol ?? "-1");
    for (const cidr of [...asArray(values.cidr_blocks), ...asArray(values.ipv6_cidr_blocks)]) {
      if (isOpenCidr(cidr)) {
        out.push({ cidr: String(cidr), from, to, protocol, source: "security_group_rule" });
      }
    }
    return out;
  }

  if (type === "aws_vpc_security_group_ingress_rule") {
    const from = asNumber(values.from_port) ?? 0;
    const to = asNumber(values.to_port) ?? 0;
    const protocol = String(values.ip_protocol ?? "-1");
    for (const cidr of [values.cidr_ipv4, values.cidr_ipv6]) {
      if (isOpenCidr(cidr)) {
        out.push({ cidr: String(cidr), from, to, protocol, source: "vpc_ingress_rule" });
      }
    }
    return out;
  }

  if (type === "azurerm_network_security_rule") {
    if (asString(values.direction) !== "Inbound") return out;
    const source = String(values.source_address_prefix ?? "");
    if (!isOpenCidr(source) && !isOpenCidr(values.source_address_prefixes)) return out;
    const ranges = asArray(values.source_address_prefixes).map(String);
    if (!isOpenCidr(source) && !ranges.some(isOpenCidr)) return out;
    const from = portRange(String(values.destination_port_range ?? "*"));
    const list = asArray(values.destination_port_ranges).map((item) =>
      portRange(String(item)),
    );
    const parsed = from ? [from] : list.filter((item): item is { from: number; to: number } => Boolean(item));
    for (const range of parsed) {
      out.push({
        cidr: isOpenCidr(source) ? source : ranges.find(isOpenCidr) ?? "0.0.0.0/0",
        from: range.from,
        to: range.to,
        protocol: String(values.protocol ?? "*"),
        source: "nsg_rule",
      });
    }
    return out;
  }

  if (type === "google_compute_firewall") {
    const direction = String(values.direction ?? "INGRESS").toUpperCase();
    if (direction !== "INGRESS") return out;
    const allowed = asArray(values.allowed);
    for (const rule of allowed) {
      if (!rule || typeof rule !== "object") continue;
      const record = rule as JsonObject;
      const protocol = String(record.protocol ?? "tcp");
      const ports = asArray(record.ports).map(String);
      const ranges = ports.length > 0 ? ports : ["0-65535"];
      for (const range of ranges) {
        const parsed = portRange(range);
        if (parsed) {
          out.push({
            cidr: asArray(values.source_ranges).map(String).find(isOpenCidr) ?? "0.0.0.0/0",
            from: parsed.from,
            to: parsed.to,
            protocol,
            source: "gcp_firewall",
          });
        }
      }
    }
    return out;
  }

  return out;
}

function exposureKey(exposure: Exposure): string {
  return `${exposure.cidr}|${exposure.from}-${exposure.to}|${exposure.protocol}`;
}

function newlyOpened(ctx: RuleContext): Exposure[] {
  if (!ctx.after) return [];
  const after = ingressExposures(ctx.change.type, ctx.after);
  if (ctx.action === "create") return after;
  const beforeKeys = new Set(
    ingressExposures(ctx.change.type, ctx.before).map(exposureKey),
  );
  return after.filter((exposure) => !beforeKeys.has(exposureKey(exposure)));
}

function policyStatements(value: unknown): JsonObject[] {
  const parsed = parseJsonAttribute(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const document = parsed as JsonObject;
  const statements = document.Statement ?? document.statement;
  const list = Array.isArray(statements) ? statements : statements ? [statements] : [];
  return list.filter((item): item is JsonObject => Boolean(item) && typeof item === "object");
}

function statementActions(statement: JsonObject): string[] {
  const action = statement.Action ?? statement.action;
  if (typeof action === "string") return [action];
  return asArray(action).map(String);
}

function statementResources(statement: JsonObject): string[] {
  const resource = statement.Resource ?? statement.resource;
  if (typeof resource === "string") return [resource];
  return asArray(resource).map(String);
}

function isAllow(statement: JsonObject): boolean {
  const effect = String(statement.Effect ?? statement.effect ?? "Allow");
  return effect.toLowerCase() === "allow";
}

function principalIsPublic(statement: JsonObject): boolean {
  const principal = statement.Principal ?? statement.principal;
  if (principal === "*") return true;
  if (principal && typeof principal === "object") {
    const record = principal as JsonObject;
    const aws = record.AWS ?? record.aws;
    if (aws === "*") return true;
    if (asArray(aws).map(String).includes("*")) return true;
  }
  return false;
}

function describeExposure(exposure: Exposure): string {
  const range =
    exposure.from === exposure.to
      ? String(exposure.from)
      : `${exposure.from}-${exposure.to}`;
  return `${exposure.cidr} → ${exposure.protocol}/${range}`;
}

const POLICY_TYPES = new Set([
  "aws_iam_policy",
  "aws_iam_role_policy",
  "aws_iam_user_policy",
  "aws_iam_group_policy",
  "aws_s3_bucket_policy",
  "aws_iam_policy_document",
  "google_project_iam_member",
  "google_project_iam_binding",
  "azurerm_role_definition",
]);

export const rules: Rule[] = [
  {
    id: "DESTROY-001",
    title: "Resource destroyed",
    category: "destructive",
    severity: "high",
    description:
      "The plan deletes a managed resource that is not a recognised stateful data store. Deletion is irreversible for the object and every attribute Terraform owns.",
    remediation:
      "Confirm the deletion is intended. If the resource must retire, consider `terraform state rm` plus a manual drain first, and verify nothing outside Terraform still reads it.",
    evaluate: (ctx) => {
      if (ctx.action !== "delete") return [];
      if (STATEFUL_DATASTORES.has(ctx.change.type)) return [];
      return [
        {
          summary: `${ctx.change.type} will be destroyed`,
          evidence: [
            ctx.change.action_reason ? `reason: ${ctx.change.action_reason}` : "action: delete",
          ],
        },
      ];
    },
  },
  {
    id: "DESTROY-002",
    title: "Resource replaced",
    category: "destructive",
    severity: "high",
    description:
      "Terraform will delete and recreate the object because an attribute that cannot be updated in place changed. Anything bound to the old identity (IPs, ARNs, endpoints, DNS) changes.",
    remediation:
      "Check the replace paths, then confirm downstream consumers tolerate a new identity. `create_before_destroy` only helps when the provider supports it.",
    evaluate: (ctx) => {
      if (ctx.action !== "replace") return [];
      if (STATEFUL_DATASTORES.has(ctx.change.type)) return [];
      const paths = ctx.paths;
      return [
        {
          summary: `${ctx.change.type} will be destroyed and recreated`,
          evidence: [
            paths.length > 0
              ? `forced by: ${paths.slice(0, 4).join(", ")}`
              : "Terraform reported a replacement without a specific attribute path",
          ],
        },
      ];
    },
  },
  {
    id: "DATA-001",
    title: "Stateful data store destroyed",
    category: "data",
    severity: "critical",
    description:
      "The plan destroys or replaces a database, cache, queue broker or search domain. Persistent data inside the object is deleted with it unless a snapshot already exists.",
    remediation:
      "Take and verify a snapshot first, or use a provider mechanism that preserves the data. Prefer an in-place change; if replacement is unavoidable, plan a restore-and-cutover window.",
    evaluate: (ctx) => {
      if (!destroys(ctx.change)) return [];
      if (!STATEFUL_DATASTORES.has(ctx.change.type)) return [];
      const replacement = ctx.action === "replace";
      return [
        {
          severity: "critical",
          summary: replacement
            ? `${ctx.change.type} will be replaced — stored data is destroyed with the old object`
            : `${ctx.change.type} will be deleted — stored data is destroyed`,
          evidence: [
            replacement ? "actions: delete + create" : "actions: delete",
            ...(ctx.paths.length > 0 ? [`forced by: ${ctx.paths.slice(0, 4).join(", ")}`] : []),
          ],
        },
      ];
    },
  },
  {
    id: "DATA-002",
    title: "Persistent storage destroyed",
    category: "data",
    severity: "critical",
    description:
      "The plan destroys or replaces a bucket, volume, file system or vault. Object contents are not managed by Terraform and are not recreated.",
    remediation:
      "Verify backups and lifecycle rules. Empty-and-archive the store before the apply, or add `prevent_destroy` once the data is confirmed disposable.",
    evaluate: (ctx) => {
      if (!destroys(ctx.change)) return [];
      if (!PERSISTENT_STORAGE.has(ctx.change.type)) return [];
      return [
        {
          severity: "critical",
          summary: `${ctx.change.type} will be ${
            ctx.action === "replace" ? "replaced" : "deleted"
          } — stored objects are not recreated`,
          evidence: ["Terraform manages the container, not its contents"],
        },
      ];
    },
  },
  {
    id: "DATA-003",
    title: "Deletion protection disabled",
    category: "data",
    severity: "high",
    description:
      "The plan turns off deletion protection on a stateful resource. This removes the guard rail that blocks an accidental future destroy.",
    remediation:
      "Keep deletion protection enabled in every environment that holds data worth keeping. Remove the flag only inside the same change that retires the resource.",
    evaluate: (ctx) => {
      if (!active(ctx) || ctx.action === "delete") return [];
      if (!DELETE_PROTECTION_TYPES.has(ctx.change.type)) return [];
      const keys = ["deletion_protection", "deletion_protection_enabled"];
      const hits: Hit[] = [];
      for (const key of keys) {
        const before = asBoolean(ctx.before?.[key]);
        const after = asBoolean(ctx.after?.[key]);
        if (after === false && before !== false) {
          hits.push({
            severity: "high",
            summary: `${key} is disabled`,
            evidence: [`before: ${before === null ? "unset" : before}`, "after: false"],
          });
        }
      }
      return hits;
    },
  },
  {
    id: "DATA-004",
    title: "Backup retention reduced",
    category: "data",
    severity: "high",
    description:
      "Automated backups are shortened or disabled, shrinking the recovery window for this database.",
    remediation:
      "Keep a retention window that covers your documented RPO. Disable backups only for genuinely disposable environments.",
    evaluate: (ctx) => {
      if (!active(ctx)) return [];
      const before = asNumber(ctx.before?.backup_retention_period);
      const after = asNumber(ctx.after?.backup_retention_period);
      if (before === null || after === null || after >= before) return [];
      return [
        {
          severity: after === 0 ? "critical" : "high",
          summary:
            after === 0
              ? "automated backups are disabled (retention 0 days)"
              : `backup retention reduced from ${before} to ${after} days`,
          evidence: [`backup_retention_period: ${before} → ${after}`],
        },
      ];
    },
  },
  {
    id: "DATA-005",
    title: "Encryption at rest weakened",
    category: "data",
    severity: "high",
    description:
      "A storage or database resource is planned without encryption, or encryption that was enabled is removed.",
    remediation:
      "Keep encryption at rest enabled and scoped to a customer-managed key where required. Encryption cannot be added to existing objects retroactively.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      const keys = ["storage_encrypted", "encrypted", "enable_encryption"];
      const hits: Hit[] = [];
      for (const key of keys) {
        if (!(key in ctx.after)) continue;
        const after = asBoolean(ctx.after[key]);
        const before = asBoolean(ctx.before?.[key]);
        if (after !== false) continue;
        if (ctx.action === "create" || before === true) {
          hits.push({
            severity: before === true ? "high" : "medium",
            summary:
              before === true
                ? `${key} is turned off — existing data becomes unencrypted`
                : `${key} is false on a newly created resource`,
            evidence: [`${key}: ${before ?? "unset"} → false`],
          });
        }
      }
      return hits;
    },
  },
  {
    id: "NET-001",
    title: "Management port exposed to the internet",
    category: "network",
    severity: "critical",
    description:
      "An ingress rule opens SSH, RDP, a database port or a control plane endpoint to 0.0.0.0/0 or ::/0. This is the most common path from a scanning bot to a compromised host.",
    remediation:
      "Restrict the source to a bastion, VPN or private range. Put administrative access behind SSM Session Manager or an identity-aware proxy.",
    evaluate: (ctx) => {
      if (!active(ctx)) return [];
      const exposures = newlyOpened(ctx);
      const hits: Hit[] = [];
      const reported = new Set<number>();
      for (const exposure of exposures) {
        for (const port of SENSITIVE_PORTS) {
          if (!exposureCoversPort(exposure, port) || reported.has(port)) continue;
          reported.add(port);
          hits.push({
            severity: "critical",
            summary: `port ${port} accepts connections from ${exposure.cidr}`,
            evidence: [describeExposure(exposure)],
          });
          if (hits.length >= 4) return hits;
        }
      }
      return hits;
    },
  },
  {
    id: "NET-002",
    title: "Internet-wide ingress rule added",
    category: "network",
    severity: "high",
    description:
      "A non-administrative port is opened to the whole internet. Even for public services this widens the attack surface beyond what a load balancer would expose.",
    remediation:
      "Terminate public traffic at a load balancer or CDN, keep origins private, and document any port that genuinely must be world-reachable.",
    evaluate: (ctx) => {
      if (!active(ctx)) return [];
      const hits: Hit[] = [];
      for (const exposure of newlyOpened(ctx)) {
        const sensitive = [...SENSITIVE_PORTS].some((port) => exposureCoversPort(exposure, port));
        if (sensitive) continue;
        hits.push({
          severity: "medium",
          summary: `internet-wide ingress opened on ${exposure.cidr}`,
          evidence: [describeExposure(exposure)],
        });
        if (hits.length >= 3) break;
      }
      return hits;
    },
  },
  {
    id: "NET-003",
    title: "Database reachable from the public internet",
    category: "network",
    severity: "critical",
    description:
      "A managed database or search domain is configured with a public endpoint, bypassing the private network boundary.",
    remediation:
      "Place the database in private subnets and disable public accessibility. Reach it through a bastion, VPN or private link.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      const enabled = asBoolean(ctx.after.publicly_accessible);
      const azurePublic = asBoolean(ctx.after.public_network_access_enabled);
      const beforeEnabled = asBoolean(ctx.before?.publicly_accessible);
      const beforeAzure = asBoolean(ctx.before?.public_network_access_enabled);
      const hits: Hit[] = [];
      if (enabled === true && (ctx.action === "create" || beforeEnabled !== true)) {
        hits.push({
          severity: "critical",
          summary: `${ctx.change.type} has publicly_accessible = true`,
          evidence: ["publicly_accessible: true"],
        });
      }
      if (azurePublic === true && (ctx.action === "create" || beforeAzure !== true)) {
        hits.push({
          severity: "critical",
          summary: `${ctx.change.type} enables public network access`,
          evidence: ["public_network_access_enabled: true"],
        });
      }
      return hits;
    },
  },
  {
    id: "NET-004",
    title: "Bucket ACL grants public access",
    category: "network",
    severity: "critical",
    description:
      "A storage ACL is set to a public grant. Everything in the bucket becomes readable (or writable) by anyone with the URL.",
    remediation:
      "Use private ACLs with bucket policies scoped to specific principals, or serve public assets through a CDN with an origin access control.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      const acl = String(ctx.after.acl ?? "").toLowerCase();
      const access = String(ctx.after.container_access_type ?? "").toLowerCase();
      const hits: Hit[] = [];
      if (acl === "public-read" || acl === "public-read-write" || acl === "authenticated-read") {
        hits.push({
          severity: acl === "public-read-write" ? "critical" : "high",
          summary: `bucket ACL is ${acl}`,
          evidence: [`acl: ${acl}`],
        });
      }
      if (access === "blob" || access === "container") {
        hits.push({
          severity: "critical",
          summary: `storage container access is ${access} (anonymous read)`,
          evidence: [`container_access_type: ${access}`],
        });
      }
      return hits;
    },
  },
  {
    id: "NET-005",
    title: "Public access block weakened",
    category: "network",
    severity: "high",
    description:
      "The account or bucket level public access block is disabled, so a later policy or ACL mistake can silently expose the bucket.",
    remediation:
      "Keep all four public access block settings true at the account level, and opt individual buckets out only with a documented exception.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      const keys = [
        "block_public_acls",
        "block_public_policy",
        "ignore_public_acls",
        "restrict_public_buckets",
      ];
      const weakened = keys.filter((key) => {
        if (!(key in ctx.after!)) return false;
        return asBoolean(ctx.after![key]) === false;
      });
      if (weakened.length === 0) return [];
      return [
        {
          severity: "high",
          summary: `public access block disabled for ${weakened.length} setting${
            weakened.length === 1 ? "" : "s"
          }`,
          evidence: weakened.map((key) => `${key}: false`),
        },
      ];
    },
  },
  {
    id: "NET-006",
    title: "Default route to the internet",
    category: "network",
    severity: "medium",
    description:
      "A route table gains a 0.0.0.0/0 or ::/0 route. Every resource associated with that table can now egress to (or be routed from) the internet.",
    remediation:
      "Route only the subnets that need egress through a NAT gateway or firewall, and keep internal tiers on private route tables.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      if (ctx.change.type !== "aws_route" && ctx.change.type !== "azurerm_route") return [];
      const cidr = String(
        ctx.after.destination_cidr_block ?? ctx.after.address_prefix ?? "",
      );
      const ipv6 = String(ctx.after.destination_ipv6_cidr_block ?? "");
      if (!isOpenCidr(cidr) && !isOpenCidr(ipv6)) return [];
      return [
        {
          severity: ctx.after.gateway_id ? "medium" : "low",
          summary: `default route ${isOpenCidr(cidr) ? cidr : ipv6} added to a route table`,
          evidence: [
            `next hop: ${
              ctx.after.gateway_id ??
              ctx.after.nat_gateway_id ??
              ctx.after.transit_gateway_id ??
              "unspecified"
            }`,
          ],
        },
      ];
    },
  },
  {
    id: "NET-007",
    title: "Instance receives a public IP",
    category: "network",
    severity: "low",
    description:
      "A compute instance is created with a public address. Public IPs increase scanning traffic and blur the private/public boundary.",
    remediation:
      "Run instances in private subnets behind a load balancer, and use a NAT gateway for egress.",
    evaluate: (ctx) => {
      if (ctx.action !== "create" || !ctx.after) return [];
      if (ctx.change.type !== "aws_instance" && ctx.change.type !== "google_compute_instance") {
        return [];
      }
      if (asBoolean(ctx.after.associate_public_ip_address) !== true) return [];
      return [
        {
          severity: "low",
          summary: "instance is created with a public IP address",
          evidence: ["associate_public_ip_address: true"],
        },
      ];
    },
  },
  {
    id: "IAM-001",
    title: "Policy grants full administrative access",
    category: "identity",
    severity: "critical",
    description:
      "A policy statement allows every action on every resource. Any principal that assumes this policy can take over the account.",
    remediation:
      "Replace the wildcard with the specific actions the workload calls, scoped to explicit resource ARNs. Use permissions boundaries for delegated admin.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      if (!POLICY_TYPES.has(ctx.change.type)) return [];
      const document = ctx.after.policy ?? ctx.after.json ?? ctx.after.policy_json;
      const hits: Hit[] = [];
      for (const statement of policyStatements(document)) {
        if (!isAllow(statement)) continue;
        const actions = statementActions(statement);
        const resources = statementResources(statement);
        if (actions.includes("*") && resources.includes("*")) {
          hits.push({
            severity: "critical",
            summary: "policy statement allows Action=* on Resource=*",
            evidence: ["Effect: Allow", "Action: *", "Resource: *"],
          });
        }
      }
      return hits;
    },
  },
  {
    id: "IAM-002",
    title: "Policy grants identity or role escalation",
    category: "identity",
    severity: "high",
    description:
      "A policy grants IAM mutation or role assumption on every resource. These actions are privilege-escalation primitives, not ordinary permissions.",
    remediation:
      "Scope IAM actions to named roles and resource ARNs, add a permissions boundary, and require approval for changes to identity policy.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      if (!POLICY_TYPES.has(ctx.change.type)) return [];
      const document = ctx.after.policy ?? ctx.after.json;
      const escalation = /^(iam:\*|iam:PassRole|iam:CreatePolicyVersion|iam:AttachRolePolicy|iam:PutRolePolicy|sts:AssumeRole)$/i;
      const hits: Hit[] = [];
      for (const statement of policyStatements(document)) {
        if (!isAllow(statement)) continue;
        const actions = statementActions(statement);
        const resources = statementResources(statement);
        if (actions.includes("*") && resources.includes("*")) continue;
        const risky = actions.filter((action) => escalation.test(action));
        if (risky.length === 0) continue;
        hits.push({
          severity: "high",
          summary: `policy grants ${risky.slice(0, 3).join(", ")}`,
          evidence: [
            `actions: ${risky.slice(0, 5).join(", ")}`,
            `resources: ${resources.slice(0, 3).join(", ") || "unspecified"}`,
          ],
        });
      }
      return hits;
    },
  },
  {
    id: "IAM-003",
    title: "Long-lived credential created",
    category: "identity",
    severity: "medium",
    description:
      "A static access key or console login is created. Static credentials do not expire and are the most commonly leaked cloud secret.",
    remediation:
      "Prefer workload identity, OIDC federation or instance roles. If a static key is unavoidable, store it in a secret manager and rotate on a schedule.",
    evaluate: (ctx) => {
      if (ctx.action !== "create") return [];
      if (ctx.change.type === "aws_iam_access_key") {
        return [
          {
            severity: "medium",
            summary: "static IAM access key is created",
            evidence: [`user: ${String(ctx.after?.user ?? "unspecified")}`],
          },
        ];
      }
      if (ctx.change.type === "aws_iam_user_login_profile") {
        return [
          {
            severity: "medium",
            summary: "console login profile is created for an IAM user",
            evidence: [`user: ${String(ctx.after?.user ?? "unspecified")}`],
          },
        ];
      }
      return [];
    },
  },
  {
    id: "IAM-004",
    title: "Resource policy allows any principal",
    category: "identity",
    severity: "critical",
    description:
      "A bucket or resource policy uses Principal \"*\" with Allow, making the resource world-accessible regardless of network controls.",
    remediation:
      "Name explicit principals or AWS service principals, and add a Condition such as aws:SourceAccount or aws:SourceArn.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      if (ctx.change.type !== "aws_s3_bucket_policy" && ctx.change.type !== "aws_sqs_queue_policy") {
        return [];
      }
      const hits: Hit[] = [];
      for (const statement of policyStatements(ctx.after.policy)) {
        if (!isAllow(statement) || !principalIsPublic(statement)) continue;
        hits.push({
          severity: "critical",
          summary: "resource policy allows Principal \"*\"",
          evidence: ["Effect: Allow", "Principal: *"],
        });
      }
      return hits;
    },
  },
  {
    id: "AVAIL-001",
    title: "DNS record changed",
    category: "availability",
    severity: "high",
    description:
      "The plan mutates DNS. Record changes propagate outside Terraform's control and are the fastest way to take a service offline.",
    remediation:
      "Deploy new endpoints before switching records, keep TTLs low ahead of a cutover, and change DNS in its own apply.",
    evaluate: (ctx) => {
      if (!active(ctx)) return [];
      const type = ctx.change.type;
      const isDns =
        /^(aws_route53_record|aws_route53_zone|google_dns_record_set|google_dns_managed_zone|azurerm_dns_|cloudflare_record|cloudflare_zone|digitalocean_record|dnsimple_record)/.test(
          type,
        );
      if (!isDns) return [];
      const record = asString(ctx.after?.name) ?? ctx.change.name;
      return [
        {
          severity: ctx.action === "delete" ? "high" : "medium",
          summary: `DNS ${ctx.action} for ${record}`,
          evidence: [
            `type: ${type}`,
            `records: ${
              JSON.stringify(ctx.after?.records ?? ctx.after?.record ?? ctx.after?.address ?? "n/a").slice(
                0,
                120,
              )
            }`,
          ],
        },
      ];
    },
  },
  {
    id: "AVAIL-002",
    title: "Traffic path replaced",
    category: "availability",
    severity: "high",
    description:
      "A load balancer, listener or target group is destroyed or replaced. Existing connections drop and DNS/health checks must converge again.",
    remediation:
      "Build the replacement alongside the old one, shift traffic, then remove the old object in a later apply.",
    evaluate: (ctx) => {
      if (!destroys(ctx.change)) return [];
      const type = ctx.change.type;
      const isTraffic =
        /^(aws_lb|aws_alb|aws_elb|aws_lb_listener|aws_alb_listener|aws_lb_target_group|aws_alb_target_group|google_compute_forwarding_rule|google_compute_target_pool|azurerm_lb|azurerm_application_gateway)/.test(
          type,
        );
      if (!isTraffic) return [];
      return [
        {
          severity: "high",
          summary: `${type} will be ${ctx.action === "replace" ? "replaced" : "deleted"}`,
          evidence: ["ingress path is interrupted until the new object is healthy"],
        },
      ];
    },
  },
  {
    id: "AVAIL-003",
    title: "Capacity reduced",
    category: "availability",
    severity: "medium",
    description:
      "Desired capacity drops sharply or to zero, which can drain an autoscaling group faster than replacement instances become healthy.",
    remediation:
      "Step capacity down gradually, verify health-check grace periods, and keep a floor above peak-minus-headroom.",
    evaluate: (ctx) => {
      if (!active(ctx) || ctx.change.type !== "aws_autoscaling_group") return [];
      const before = asNumber(ctx.before?.desired_capacity);
      const after = asNumber(ctx.after?.desired_capacity);
      if (after === null) return [];
      if (before === null) {
        return after === 0
          ? [{ severity: "high", summary: "desired capacity is 0", evidence: ["desired_capacity: 0"] }]
          : [];
      }
      if (after === 0 && before > 0) {
        return [
          {
            severity: "high",
            summary: "autoscaling group scaled to zero",
            evidence: [`desired_capacity: ${before} → 0`],
          },
        ];
      }
      if (before > 0 && after <= before * 0.5) {
        return [
          {
            severity: "medium",
            summary: `capacity reduced by ${Math.round((1 - after / before) * 100)}%`,
            evidence: [`desired_capacity: ${before} → ${after}`],
          },
        ];
      }
      return [];
    },
  },
  {
    id: "AVAIL-004",
    title: "Alerting removed",
    category: "availability",
    severity: "medium",
    description:
      "A monitor or alarm is deleted. Detection for this service disappears even though the workload keeps running.",
    remediation:
      "Delete an alarm only together with the resource it watches. Confirm replacement coverage exists in the monitoring stack.",
    evaluate: (ctx) => {
      if (!destroys(ctx.change)) return [];
      if (
        !/^(aws_cloudwatch_metric_alarm|aws_cloudwatch_composite_alarm|google_monitoring_alert_policy|azurerm_monitor_metric_alert|azurerm_monitor_activity_log_alert)$/.test(
          ctx.change.type,
        )
      ) {
        return [];
      }
      return [
        {
          severity: "medium",
          summary: `${ctx.change.type} will be deleted`,
          evidence: ["monitoring coverage is removed with this apply"],
        },
      ];
    },
  },
  {
    id: "AVAIL-005",
    title: "Database availability zone redundancy disabled",
    category: "availability",
    severity: "high",
    description:
      "A database moves from Multi-AZ to a single availability zone, removing automatic failover.",
    remediation:
      "Keep Multi-AZ enabled for production data stores; use single-AZ only for environments with an accepted recovery objective.",
    evaluate: (ctx) => {
      if (!active(ctx) || !ctx.after) return [];
      const before = asBoolean(ctx.before?.multi_az);
      const after = asBoolean(ctx.after.multi_az);
      if (before === true && after === false) {
        return [
          {
            severity: "high",
            summary: "multi-AZ is disabled — automatic failover is lost",
            evidence: ["multi_az: true → false"],
          },
        ];
      }
      return [];
    },
  },
  {
    id: "GOV-001",
    title: "Tags removed",
    category: "governance",
    severity: "low",
    description:
      "An update drops tags that were previously present, breaking cost allocation, ownership and policy targeting.",
    remediation:
      "Merge rather than replace tag maps (`merge(var.tags, {...})`) so ownership metadata is never lost by accident.",
    evaluate: (ctx) => {
      if (ctx.action !== "update" || !ctx.after) return [];
      const before = ctx.before?.tags;
      const after = ctx.after.tags;
      if (!before || typeof before !== "object" || Array.isArray(before)) return [];
      const afterRecord =
        after && typeof after === "object" && !Array.isArray(after)
          ? (after as JsonObject)
          : {};
      const removed = Object.keys(before as JsonObject).filter((key) => !(key in afterRecord));
      if (removed.length === 0) return [];
      return [
        {
          severity: "low",
          summary: `${removed.length} tag${removed.length === 1 ? "" : "s"} removed`,
          evidence: [`removed: ${removed.slice(0, 6).join(", ")}`],
        },
      ];
    },
  },
];

export const globalRules: GlobalRule[] = [
  {
    id: "GOV-002",
    title: "Secret-like output is not marked sensitive",
    category: "governance",
    severity: "medium",
    description:
      "An output whose name looks like a credential is exposed in plain text in plan and apply logs.",
    remediation:
      "Mark the output `sensitive = true`, or remove it and pass the value through a secret manager instead.",
    evaluate: (plan) => {
      const hits: Hit[] = [];
      for (const [name, output] of Object.entries(plan.output_changes ?? {})) {
        if (!output || typeof output !== "object") continue;
        if (output.sensitive === true) continue;
        if (
          !/(secret|token|password|passwd|api[_-]?key|access[_-]?key|private[_-]?key|credential|(^|[_-])key$)/i.test(
            name,
          )
        ) {
          continue;
        }
        const after = output.change?.after;
        if (after === null || after === undefined) continue;
        hits.push({
          severity: "medium",
          summary: `output "${name}" exposes a credential-like value`,
          address: `output.${name}`,
          resourceType: "output",
          evidence: ["sensitive: false"],
        });
      }
      return hits;
    },
  },
  {
    id: "GOV-003",
    title: "Large change set",
    category: "governance",
    severity: "medium",
    description:
      "A plan with many simultaneous changes is harder to review and harder to roll back. Risk grows with the number of independent operations.",
    remediation:
      "Split the change into reviewable applies, or stage it: infrastructure first, workload second.",
    evaluate: (_plan, ctx) => {
      const changed = ctx.changes.filter((change) => !isNoopChange(change)).length;
      if (changed <= 25) return [];
      return [
        {
          severity: changed > 100 ? "high" : "medium",
          summary: `${changed} resources change in a single apply`,
          address: "(plan)",
          resourceType: "plan",
          evidence: [`changed resources: ${changed}`],
        },
      ];
    },
  },
  {
    id: "GOV-004",
    title: "Unmanaged drift detected",
    category: "governance",
    severity: "low",
    description:
      "Terraform detected objects that changed outside the configuration. Applying will silently overwrite that out-of-band work.",
    remediation:
      "Inspect each drifted attribute before applying. Import the real configuration, or accept the overwrite deliberately.",
    evaluate: (plan) => {
      const drift = plan.resource_drift ?? [];
      if (drift.length === 0) return [];
      const addresses = drift.slice(0, 5).map((item) => item.address).join(", ");
      return [
        {
          severity: "low",
          summary: `${drift.length} resource${drift.length === 1 ? "" : "s"} drifted since the last apply`,
          address: "(plan)",
          resourceType: "plan",
          evidence: [`drifted: ${addresses}${drift.length > 5 ? ", …" : ""}`],
        },
      ];
    },
  },
  {
    id: "GOV-005",
    title: "Plan is not complete",
    category: "governance",
    severity: "low",
    description:
      "Terraform reports that a single apply will not converge: at least one further plan/apply round is required.",
    remediation:
      "Run a second plan after the apply and inspect why convergence needs another round before treating the change as finished.",
    evaluate: (plan) => {
      if (plan.complete !== false) return [];
      return [
        {
          severity: "low",
          summary: "plan is incomplete — a second apply round is expected",
          address: "(plan)",
          resourceType: "plan",
          evidence: ["complete: false"],
        },
      ];
    },
  },
];

function isNoopChange(change: ResourceChange): boolean {
  const actions = change.change?.actions ?? [];
  return actions.length === 0 || (actions.length === 1 && actions[0] === "no-op");
}

export interface RuleCatalogEntry {
  id: string;
  title: string;
  category: Category;
  severity: Severity;
  description: string;
  remediation: string;
}

export const ruleCatalog: RuleCatalogEntry[] = [...rules, ...globalRules].map((rule) => ({
  id: rule.id,
  title: rule.title,
  category: rule.category,
  severity: rule.severity,
  description: rule.description,
  remediation: rule.remediation,
}));

export function evaluateRules(plan: TerraformPlan, changes: ResourceChange[]): Finding[] {
  const findings: Finding[] = [];

  for (const change of changes) {
    if (change.mode === "data" || change.deposed) continue;
    const action = classify(change);
    if (action === "no-op" || action === "read") continue;
    const ctx: RuleContext = {
      change,
      action,
      before: change.change?.before ?? null,
      after: change.change?.after ?? null,
      paths: replacePaths(change),
      plan,
    };

    for (const rule of rules) {
      const hits = rule.evaluate(ctx);
      for (const hit of hits) {
        const severity = hit.severity ?? rule.severity;
        findings.push({
          ruleId: rule.id,
          title: rule.title,
          severity,
          category: rule.category,
          address: hit.address ?? change.address,
          resourceType: hit.resourceType ?? change.type,
          action: hit.action ?? action,
          summary: hit.summary,
          evidence: hit.evidence ?? [],
          remediation: rule.remediation,
          weight: SEVERITY_WEIGHT[severity],
        });
      }
    }
  }

  for (const rule of globalRules) {
    for (const hit of rule.evaluate(plan, { changes })) {
      const severity = hit.severity ?? rule.severity;
      findings.push({
        ruleId: rule.id,
        title: rule.title,
        severity,
        category: rule.category,
        address: hit.address ?? "(plan)",
        resourceType: hit.resourceType ?? "plan",
        action: hit.action ?? "update",
        summary: hit.summary,
        evidence: hit.evidence ?? [],
        remediation: rule.remediation,
        weight: SEVERITY_WEIGHT[severity],
      });
    }
  }

  const severityRank = new Map(SEVERITY_ORDER.map((severity, index) => [severity, index]));
  return findings.sort((a, b) => {
    const rank = (severityRank.get(a.severity) ?? 9) - (severityRank.get(b.severity) ?? 9);
    if (rank !== 0) return rank;
    return a.address.localeCompare(b.address);
  });
}

