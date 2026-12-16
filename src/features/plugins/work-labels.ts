import type { Operation } from "./action-flow";
const labels: Record<string, string> = {
  resource: "图片模板",
  region: "识别区域",
  confidence: "最低置信度",
  match: "匹配位置",
  key: "按键",
  count: "按键次数",
  interval_ms: "按键间隔（毫秒）",
  keys: "组合键",
  text: "文本",
  expect: "期望文字",
  expected_present: "期望存在",
  successed: "是否成功",
  success: "是否成功",
  condition_met: "是否满足条件",
  duration_ms: "耗时（毫秒）",
  status: "执行状态",
  found: "是否找到",
  verified: "是否通过",
  attempts: "尝试次数",
  threshold: "最低置信度",
  clicked: "是否已点击",
  wait_seconds: "等待时间（秒）",
};
export const fieldName = (key: string) => labels[key] ?? key;
const types: Record<string, string> = {
  array: "数组",
  object: "对象",
  number: "数字",
  integer: "整数",
  string: "文本",
  boolean: "布尔",
  image: "图片",
  region: "区域",
  match: "匹配框",
};
export const typeName = (key: string) => types[key] ?? key;
export function publicOperations(items: Operation[], legacy = false) {
  const result = new Map<string, Operation>();
  for (const item of items)
    if (item.id !== "send_text")
      result.set(
        [item.scope, item.environment, item.id, item.version].join("/"),
        legacy && item.id === "open_qiwei"
          ? { ...item, firstOnly: true }
          : item,
      );
  return Array.from(result.values());
}
