import databaseReplace from "../../fixtures/database-replace.json";
import iamWidening from "../../fixtures/iam-widening.json";
import networkExposure from "../../fixtures/network-exposure.json";
import safeScaling from "../../fixtures/safe-scaling.json";
import type { TerraformPlan } from "../core/types";

export interface Sample {
  id: string;
  name: string;
  note: string;
  plan: TerraformPlan;
}

export const samples: Sample[] = [
  {
    id: "network",
    name: "Internet exposure",
    note: "SSH opened to 0.0.0.0/0 plus a public bucket ACL",
    plan: networkExposure as unknown as TerraformPlan,
  },
  {
    id: "database",
    name: "Database replacement",
    note: "Engine upgrade forces a destructive replace",
    plan: databaseReplace as unknown as TerraformPlan,
  },
  {
    id: "iam",
    name: "IAM widening",
    note: "Wildcard admin policy and a static access key",
    plan: iamWidening as unknown as TerraformPlan,
  },
  {
    id: "safe",
    name: "Routine scaling",
    note: "An instance resize and a new log group",
    plan: safeScaling as unknown as TerraformPlan,
  },
];
