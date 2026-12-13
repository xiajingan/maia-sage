import { Check } from "typebox/value";
import type { TSchema } from "typebox";
import type {
  ActionDraft,
  PluginDefinitionIssue,
  ResourceVersion,
} from "../../api/plugin-authoring";
import type { PluginOperation } from "../../api/mud";

type InputKind = ActionDraft["inputs"][string]["type"];
export type OperationField = {
  id: string;
  type: InputKind | "array" | "object";
  title: string;
  description?: string;
  required: boolean;
  schema: Record<string, unknown>;
};
export type FieldDraft = {
  kind: "none" | ActionDraft["bindings"][string]["kind"];
  value: string;
  input: string;
  inputLabel: string;
  inputType?: InputKind;
  required: boolean;
  resource: string;
};

const acceptedTypes = new Set([
  "string",
  "integer",
  "number",
  "boolean",
  "array",
  "object",
]);
const fieldName = /^[A-Za-z_][A-Za-z0-9_-]{0,127}$/;
const reservedFields = new Set(["__proto__", "prototype", "constructor"]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const resourceKey = (item: { id: string; version: number }) =>
  `${item.id}:${item.version}`;

const sendFieldTitles: Record<string, string> = {
  recipientName: "联系人名称",
  text: "消息文本",
  allowPreviewOcr: "允许用 OCR 核验预览",
  ocrRegion: "OCR 识别区域",
};

export function supportsBinding(
  operation: PluginOperation | undefined,
  field: OperationField,
  kind: ActionDraft["bindings"][string]["kind"],
) {
  if (operation?.implementation === "wecom.send_message") {
    if (field.id === "allowPreviewOcr") return kind === "value";
    if (field.id === "ocrRegion") return kind === "resource";
  }
  if (kind === "input") return field.type !== "object" && field.type !== "array";
  if (kind === "resource") return field.type === "object";
  return true;
}

export function operationFields(operation?: PluginOperation): OperationField[] {
  const schema = operation?.inputSchema;
  if (!isRecord(schema?.properties)) return [];
  return Object.entries(schema.properties).flatMap(([id, field]) => {
    if (
      !isRecord(field) ||
      typeof field.type !== "string" ||
      !acceptedTypes.has(field.type)
    )
      return [];
    return [
      {
        id,
        type: field.type as OperationField["type"],
        title: typeof field.title === "string" ? field.title
          : operation?.implementation === "wecom.send_message" && Object.hasOwn(sendFieldTitles, id)
            ? sendFieldTitles[id]!
            : id,
        description:
          typeof field.description === "string" ? field.description : undefined,
        required:
          Array.isArray(schema?.required) && schema.required.includes(id),
        schema: field,
      },
    ];
  });
}
export function initialField(
  field: OperationField,
  action?: ActionDraft | null,
): FieldDraft {
  const binding = action?.bindings[field.id];
  return {
    kind: binding?.kind ?? "none",
    value:
      binding?.kind === "value"
        ? typeof binding.value === "string"
          ? binding.value
          : (JSON.stringify(binding.value, null, 2) ?? "")
        : "",
    input: binding?.kind === "input" ? binding.input : field.id,
    inputLabel: binding?.kind === "input" ? (action?.inputs[binding.input]?.label ?? "")
      : field.title !== field.id ? field.title : "",
    inputType: binding?.kind === "input" ? action?.inputs[binding.input]?.type :
      field.type !== "object" && field.type !== "array" ? field.type : undefined,
    required:
      binding?.kind === "input"
        ? (action?.inputs[binding.input]?.required ?? field.required)
        : field.required,
    resource:
      binding?.kind === "resource"
        ? resourceKey({
            id: binding.resourceId,
            version: binding.resourceVersion,
          })
        : "",
  };
}
export function compatibleResource(
  field: OperationField,
  resource: ResourceVersion,
) {
  if (resource.state !== "published" || field.type !== "object") return false;
  const content =
    resource.content.type === "region"
      ? { bounds: resource.content.bounds }
      : resource.content;
  return validates(field, content);
}
function validates(field: OperationField, value: unknown) {
  try {
    return Check(field.schema as TSchema, value);
  } catch {
    return false;
  }
}
export function toActionDraft(
  name: string,
  operation: PluginOperation,
  fields: OperationField[],
  edits: Record<string, FieldDraft>,
  resources: ResourceVersion[],
  prior?: ActionDraft | null,
) {
  const definition: ActionDraft = {
    name: name.trim(),
    operationId: operation.id,
    operationVersion: operation.version,
    inputs: {},
    bindings: {},
  };
  const issues: PluginDefinitionIssue[] = [];
  for (const field of fields) {
    const edit = edits[field.id];
    if (!edit || edit.kind === "none") continue; // An incomplete draft may be saved.
    const issue = (code: PluginDefinitionIssue["code"]) =>
      issues.push({ field: "bindings." + field.id, code });
    if (!supportsBinding(operation, field, edit.kind)) {
      issue("invalid_input");
      continue;
    }
    if (edit.kind === "input") {
      const input = edit.input.trim();
      if (
        field.type === "array" ||
        field.type === "object" ||
        !fieldName.test(input) ||
        reservedFields.has(input)
      ) {
        issue("invalid_input");
        continue;
      }
      const inputType = field.type === "number" && edit.inputType === "integer" ? "integer" : field.type;
      const label = edit.inputLabel.trim();
      if (Array.from(label).length > 128) {
        issue("invalid_input");
        continue;
      }
      const previous = definition.inputs[input];
      if (
        previous &&
        (previous.type !== inputType || previous.required !== edit.required || (previous.label ?? "") !== label)
      ) {
        issue("invalid_input");
        continue;
      }
      definition.inputs[input] = { type: inputType, required: edit.required, ...(label && { label }) };
      definition.bindings[field.id] = { kind: "input", input };
    } else if (edit.kind === "resource") {
      const selected = resources.find(
        (item) => resourceKey(item) === edit.resource,
      );
      const original = prior?.bindings[field.id];
      if (selected && compatibleResource(field, selected)) {
        definition.bindings[field.id] = {
          kind: "resource",
          resourceId: selected.id,
          resourceVersion: selected.version,
        };
      } else if (
        original?.kind === "resource" &&
        edit.resource ===
          resourceKey({
            id: original.resourceId,
            version: original.resourceVersion,
          })
      ) {
        definition.bindings[field.id] = original;
      } else {
        issue("invalid_resource");
      }
    } else {
      let value: unknown;
      try {
        value = field.type === "string" ? edit.value : JSON.parse(edit.value);
      } catch {
        issue("invalid_value");
        continue;
      }
      if (validates(field, value))
        definition.bindings[field.id] = { kind: "value", value };
      else issue("invalid_value");
    }
  }
  return { definition, issues };
}

const issueLabels: Record<string, string> = {
  required: "此字段必填。",
  unknown_field: "当前 Operation 不支持该字段。",
  invalid_input: "输入映射与该字段的声明不符。",
  invalid_value: "值的类型或范围不符合要求。",
  invalid_resource: "请选择可访问且兼容的已发布 Resource 版本。",
};
export function issueLabel(code: string) {
  return Object.hasOwn(issueLabels, code)
    ? issueLabels[code]
    : "请核对该字段。";
}
