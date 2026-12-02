# Rule reference

Every rule is a pure function of one resource change, or of the plan as a whole for the
`GOV-*` global rules. A rule returns findings with evidence; it never mutates the plan and
never performs I/O.

Severity weights: **critical 40**, **high 20**, **medium 8**, **low 2**, **info 0**.

Rules only evaluate resources that Terraform is actually changing. A `no-op` resource can still
appear in the blast-radius graph as a downstream dependent, but it never produces a finding of
its own.

---

## Destructive change

### DESTROY-001 · Resource destroyed

**Severity:** high

The plan deletes a managed resource that is not a recognised stateful data store. Deletion is
irreversible for the object and every attribute Terraform owns.

**Remediation:** Confirm the deletion is intended. If the resource must retire, drain it first
and verify nothing outside Terraform still reads it.

### DESTROY-002 · Resource replaced

**Severity:** high

Terraform will delete and recreate the object because an attribute that cannot be updated in
place changed. Anything bound to the old identity — IPs, ARNs, endpoints, DNS — changes.

**Remediation:** Check the replace paths (`replace_paths` in the report), confirm downstream
consumers tolerate a new identity, and prefer `create_before_destroy` where the provider
supports it.

---

## Data durability

### DATA-001 · Stateful data store destroyed

**Severity:** critical

A database, cache, broker or search domain is destroyed or replaced. Persistent data inside the
object is deleted with it unless a snapshot already exists.

**Remediation:** Verify a snapshot exists before applying, or choose an in-place change. If
replacement is unavoidable, schedule a restore-and-cutover window.

### DATA-002 · Persistent storage destroyed

**Severity:** critical

A bucket, volume, file system or vault is destroyed or replaced. Terraform manages the container,
not its contents, so nothing is recreated.

**Remediation:** Confirm backups and lifecycle rules, archive the contents, and add
`prevent_destroy` once the data is agreed disposable.

### DATA-003 · Deletion protection disabled

**Severity:** high

Deletion protection is turned off on a stateful resource, removing the guard rail that blocks an
accidental future destroy.

**Remediation:** Keep deletion protection enabled everywhere data matters. Remove it only inside
the change that retires the resource.

### DATA-004 · Backup retention reduced

**Severity:** high (critical when retention reaches 0)

Automated backups are shortened or disabled, shrinking the recovery window.

**Remediation:** Keep retention aligned with your documented RPO. Disable backups only for
genuinely disposable environments.

### DATA-005 · Encryption at rest weakened

**Severity:** high when encryption is removed, medium when a new resource is unencrypted

A storage or database resource is planned without encryption, or encryption that was enabled is
removed. Encryption cannot be applied retroactively to existing objects.

**Remediation:** Keep encryption enabled and scoped to a customer-managed key where required.

---

## Network exposure

### NET-001 · Management port exposed to the internet

**Severity:** critical

An ingress rule opens SSH (22), RDP (3389), a database port, or a control-plane endpoint
(2379, 6443, 10250) to `0.0.0.0/0` or `::/0`. This is the most common path from a scanning bot
to a compromised host.

**Remediation:** Restrict the source to a bastion, VPN or private range. Prefer SSM Session
Manager or an identity-aware proxy for administrative access.

### NET-002 · Internet-wide ingress rule added

**Severity:** medium

A non-administrative port is opened to the whole internet, widening the attack surface beyond
what a load balancer would expose.

**Remediation:** Terminate public traffic at a load balancer or CDN and keep origins private.

### NET-003 · Database reachable from the public internet

**Severity:** critical

A managed database sets `publicly_accessible` or `public_network_access_enabled` to true,
bypassing the private network boundary.

**Remediation:** Place the database in private subnets and reach it through a bastion, VPN or
private link.

### NET-004 · Bucket ACL grants public access

**Severity:** high (`public-read`), critical (public write or public container access)

A storage ACL is set to a public grant. Everything in the bucket becomes readable or writable by
anyone with the URL.

**Remediation:** Use private ACLs with bucket policies scoped to explicit principals, or serve
assets through a CDN with origin access control.

### NET-005 · Public access block weakened

**Severity:** high

The bucket-level public access block is disabled, so a later policy or ACL mistake can silently
expose the bucket.

**Remediation:** Keep all four public access block settings true; opt individual buckets out only
with a documented exception.

### NET-006 · Default route to the internet

**Severity:** medium (`gateway_id` route), low otherwise

A route table gains a `0.0.0.0/0` or `::/0` route, so every associated subnet can egress to the
internet.

**Remediation:** Route only the subnets that need egress through a NAT gateway or firewall.

### NET-007 · Instance receives a public IP

**Severity:** low

A compute instance is created with a public address, increasing scanning traffic and blurring the
private/public boundary.

**Remediation:** Run instances in private subnets behind a load balancer and use a NAT gateway.

---

## Identity & access

### IAM-001 · Policy grants full administrative access

**Severity:** critical

A policy statement allows `Action: "*"` on `Resource: "*"`. Any principal that assumes this
policy can take over the account.

**Remediation:** Replace the wildcard with the specific actions the workload calls, scoped to
explicit resource ARNs. Use permissions boundaries for delegated admin.

### IAM-002 · Policy grants identity or role escalation

**Severity:** high

A policy grants `iam:*`, `iam:PassRole`, `iam:CreatePolicyVersion`, `iam:AttachRolePolicy`,
`iam:PutRolePolicy` or `sts:AssumeRole` on every resource. These are privilege-escalation
primitives, not ordinary permissions.

**Remediation:** Scope IAM actions to named roles and resource ARNs, add a permissions boundary,
and require approval for identity-policy changes.

### IAM-003 · Long-lived credential created

**Severity:** medium

A static access key or console login is created. Static credentials do not expire and are the
most commonly leaked cloud secret.

**Remediation:** Prefer workload identity, OIDC federation or instance roles. If a static key is
unavoidable, store it in a secret manager and rotate it on a schedule.

### IAM-004 · Resource policy allows any principal

**Severity:** critical

A bucket or queue policy uses `Principal: "*"` with `Allow`, making the resource world-accessible
regardless of network controls.

**Remediation:** Name explicit principals or service principals and add a `Condition` such as
`aws:SourceAccount` or `aws:SourceArn`.

---

## Availability

### AVAIL-001 · DNS record changed

**Severity:** medium, high on delete

The plan mutates DNS. Record changes propagate outside Terraform's control and are the fastest
way to take a service offline.

**Remediation:** Deploy new endpoints before switching records, lower TTLs ahead of a cutover,
and change DNS in its own apply.

### AVAIL-002 · Traffic path replaced

**Severity:** high

A load balancer, listener or target group is destroyed or replaced. Existing connections drop and
health checks must converge again.

**Remediation:** Build the replacement alongside the old object, shift traffic, then remove the
old object in a later apply.

### AVAIL-003 · Capacity reduced

**Severity:** high when scaled to zero, medium when halved

Desired capacity on an autoscaling group drops sharply or to zero, which can drain capacity faster
than replacement instances become healthy.

**Remediation:** Step capacity down gradually and keep a floor above peak-minus-headroom.

### AVAIL-004 · Alerting removed

**Severity:** medium

A monitor or alarm is deleted. Detection for this service disappears even though the workload keeps
running.

**Remediation:** Delete an alarm only together with the resource it watches, and confirm replacement
coverage exists.

### AVAIL-005 · Database availability zone redundancy disabled

**Severity:** high

A database moves from Multi-AZ to a single availability zone, removing automatic failover.

**Remediation:** Keep Multi-AZ enabled for production data stores; accept single-AZ only with a
stated recovery objective.

---

## Governance

### GOV-001 · Tags removed

**Severity:** low

An update drops tags that were previously present, breaking cost allocation, ownership and policy
targeting.

**Remediation:** Merge rather than replace tag maps (`merge(var.tags, {...})`).

### GOV-002 · Secret-like output is not marked sensitive

**Severity:** medium

An output whose name looks like a credential (`secret`, `token`, `password`, `api_key`,
`access_key`, `private_key`, `credential`) is exposed in plain text in plan and apply logs.

**Remediation:** Mark the output `sensitive = true`, or pass the value through a secret manager.

### GOV-003 · Large change set

**Severity:** medium, high above 100 changes

A plan with many simultaneous changes is harder to review and harder to roll back. Risk grows with
the number of independent operations.

**Remediation:** Split the change into reviewable applies, or stage it: infrastructure first,
workload second.

### GOV-004 · Unmanaged drift detected

**Severity:** low

Terraform detected objects that changed outside the configuration. Applying silently overwrites
that out-of-band work.

**Remediation:** Inspect each drifted attribute before applying, and import or accept the real
state deliberately.

### GOV-005 · Plan is not complete

**Severity:** low

Terraform reports that a single apply will not converge; at least one further plan/apply round is
required.

**Remediation:** Run a second plan after the apply and inspect why convergence needs another round.
