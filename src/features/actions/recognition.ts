import type { MapStep, Operation } from "./action-flow";

type Mode = {
  required: string[];
  optional?: string[];
  defaults?: Record<string, string | number | boolean>;
};
const image: Mode = {
  required: ["resource", "region", "confidence"],
  optional: [
    "template_height",
    "crop_left",
    "crop_right",
    "exclude",
    "exclude_confidence",
  ],
  defaults: { exclude_confidence: 0.9 },
};
const modes = new Map<string, Mode>([
  ["image", image],
  [
    "text_image",
    {
      required: image.required,
      optional: [
        ...image.optional!,
        "threshold",
        "dark_threshold",
        "background",
        "blur",
        "split",
      ],
      defaults: {
        ...image.defaults,
        threshold: 235,
        dark_threshold: 110,
        background: "auto",
        blur: 3,
        split: 127,
      },
    },
  ],
  [
    "control",
    {
      required: ["role", "name"],
      optional: ["region", "name_match", "scope", "document_inset"],
      defaults: { scope: "main", name_match: "exact" },
    },
  ],
  [
    "region",
    { required: ["region"], optional: ["scope"], defaults: { scope: "main" } },
  ],
  [
    "host_target",
    { required: ["control"], optional: ["query_image", "result_image"] },
  ],
]);

function fields(type: string, mode: string): Mode | undefined {
  if (type === "find_optional" && mode === "image") return { required: image.required };
  if (type === "locate_any") {
    if (mode === "control") return {
      required: ["scope", "name", "role", "name2", "role2"],
      optional: ["name3", "role3"],
    };
    if (mode === "image") return {
      required: ["name", "name2", ...image.required, "resource2", "region2", "confidence2"],
      optional: ["crop_left", "crop_right", "crop_left2", "crop_right2", "exclude"],
    };
    return;
  }
  if (type !== "locate" && type !== "observe") return;
  if (mode === "ocr")
    return type === "observe"
      ? { required: ["region", "expect"] }
      : {
          required: ["region", "text"],
          optional: ["exact", "scope"],
          defaults: { scope: "main", exact: true },
        };
  return modes.get(mode);
}
function allowed(mode: Mode, key: string) {
  return (
    key === "by" || mode.required.includes(key) || mode.optional?.includes(key)
  );
}
export function setRecognitionMode(step: MapStep, value: string) {
  step.input_mapping.by = { kind: "literal", value };
  const mode = step.kind !== "action_ref" && fields(step.type, value);
  if (!mode) return;
  for (const key of Object.keys(step.input_mapping))
    if (!allowed(mode, key)) delete step.input_mapping[key];
}
export function recognitionTarget(op: Operation, value: string) {
  if (!op.inputs.by) return op;
  const mode: Mode = fields(op.id, value) ?? { required: [] };
  const inputs: Operation["inputs"] = {};
  for (const [key, field] of Object.entries(op.inputs)) {
    if (allowed(mode, key))
      inputs[key] = {
        ...field,
        required: key === "by" || mode.required.includes(key),
      };
  }
  return {
    ...op,
    inputs,
    contract: op.contract && {
      ...op.contract,
      defaults: { ...mode.defaults, ...op.contract.defaults },
    },
  };
}
export function recognitionIssue(step: MapStep) {
  const {
    by,
    blur,
    crop_left: left,
    crop_right: right,
    exclude,
    exclude_confidence,
  } = step.input_mapping;
  if (
    step.kind === "action_ref" ||
    by?.kind !== "literal" ||
    !fields(step.type, String(by.value))
  )
    return { field: "by", message: "请选择固定识别方式。" };
  if (
    !!left !== !!right ||
    (left?.kind === "literal" &&
      right?.kind === "literal" &&
      Number(left.value) >= Number(right.value))
  )
    return {
      field: "crop_left",
      message: "裁剪起止列需成对设置，起始列须小于结束列。",
    };
  if (step.type === "locate_any") {
    const names = new Set<string>();
    for (const key of ["name", "name2", "name3"]) {
      const name = step.input_mapping[key];
      if (!name) continue;
      if (name.kind !== "literal" || typeof name.value !== "string" || !name.value.trim())
        return { field: key, message: "请输入固定的候选名称。" };
      if (names.has(name.value)) return { field: key, message: "每个候选需要不同的名称。" };
      names.add(name.value);
    }
    const { crop_left2, crop_right2, name3, role3 } = step.input_mapping;
    if (!!name3 !== !!role3)
      return { field: name3 ? "role3" : "name3", message: "请同时设置第三个控件的角色和名称。" };
    if (!!crop_left2 !== !!crop_right2 || (crop_left2?.kind === "literal" &&
      crop_right2?.kind === "literal" && Number(crop_left2.value) >= Number(crop_right2.value)))
      return { field: "crop_left2", message: "第二个模板的起止列需成对设置，起始列须小于结束列。" };
  }
  if (blur?.kind === "literal" && ![1, 3, 5].includes(Number(blur.value)))
    return { field: "blur", message: "降噪仅允许 1、3、5。" };
  if (exclude_confidence && !exclude)
    return { field: "exclude", message: "请先选择排除图。" };
}
