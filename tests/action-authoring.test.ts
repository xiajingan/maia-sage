import { expect, test } from "vitest";
import type { PluginOperation } from "../src/api/mud";
import type { ResourceVersion } from "../src/api/plugin-authoring";
import {
  initialField,
  operationFields,
  toActionDraft,
} from "../src/features/plugins/action-authoring";

const operation: PluginOperation = {
  id: "verify-draft",
  version: 1,
  name: "核对草稿",
  description: "核对指定输入。",
  application: "wecom",
  implementation: "wecom.verify-draft",
  inputSchema: {
    type: "object",
    required: ["recipient", "region"],
    properties: {
      recipient: { type: "string", title: "联系人" },
      region: {
        type: "object",
        title: "搜索区域",
        properties: {
          bounds: {
            type: "array",
            minItems: 4,
            maxItems: 4,
            items: { type: "integer" },
          },
        },
        required: ["bounds"],
        additionalProperties: false,
      },
      threshold: { type: "integer", minimum: 1, maximum: 10 },
    },
  },
  outputSchema: {},
};
const region: ResourceVersion = {
  id: "90",
  version: 1,
  editRevision: 3,
  state: "published",
  name: "搜索框区域",
  canManage: true,
  digest: "9".repeat(64),
  content: { type: "region", bounds: [0, 0, 10, 10] },
};

// TC-SAGE-014
test("动作将合法常量、用户输入与固定发布 Resource 编入已声明的字段", () => {
  const fields = operationFields(operation);
  const values = Object.fromEntries(
    fields.map((field) => [field.id, initialField(field)]),
  );
  Object.assign(values.recipient!, {
    kind: "input",
    input: "contactName",
    required: true,
  });
  Object.assign(values.region!, { kind: "resource", resource: "90:1" });
  Object.assign(values.threshold!, { kind: "value", value: "3" });
  const { definition, issues } = toActionDraft(
    "校验会话",
    operation,
    fields,
    values,
    [region],
  );
  expect(issues).toEqual([]);
  expect(definition).toEqual({
    name: "校验会话",
    operationId: "verify-draft",
    operationVersion: 1,
    inputs: { contactName: { type: "string", required: true, label: "联系人" } },
    bindings: {
      recipient: { kind: "input", input: "contactName" },
      region: { kind: "resource", resourceId: "90", resourceVersion: 1 },
      threshold: { kind: "value", value: 3 },
    },
  });
  values.threshold!.value = "99";
  expect(
    toActionDraft("校验会话", operation, fields, values, [region]).issues,
  ).toEqual([{ field: "bindings.threshold", code: "invalid_value" }]);
  expect(
    toActionDraft("校验会话", operation, fields, values, [
      { ...region, state: "draft" },
    ]).issues,
  ).toContainEqual({ field: "bindings.region", code: "invalid_resource" });
});
