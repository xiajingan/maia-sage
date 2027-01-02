import { navigationWarning } from "../src/features/automation/focus-pages";
import { expect, test } from "vitest";
import type { Template } from "../src/api/automation";
import {
  newDefinition,
  templateIssue,
} from "../src/features/automation/definition";
import { followupTemplate } from "../src/features/automation/followup";
import { components, operations } from "./fixtures/template-catalog";

test("默认模板从一个独立空页开始，跟进预置才提供完整表单", () => {
  expect(newDefinition("template", false)).toMatchObject({
    components: [],
    focusPages: [{ id: "p1", componentIds: [], advance: [] }],
  });
  const example = followupTemplate("回访");
  expect(example.focusPages).toEqual([
    {
      id: "p1",
      componentIds: ["contact"],
      advance: [{ componentId: "contact", on: "success" }],
    },
    {
      id: "p2",
      componentIds: ["notes", "follow", "save", "submit"],
      advance: [{ componentId: "submit", on: "success" }],
    },
    { id: "p3", componentIds: ["done"], advance: [] },
  ]);
  expect(example.workbenchOrder).toBeUndefined();
});

function example(): Template {
  return { ...followupTemplate("回访"), mainAction: { id: "35" } };
}
const issue = (template: Template) =>
  templateIssue(template, true, operations, components);
test("页面必须可达且唯一归属，非末页多触发可用，末页禁止前进", () => {
  const t = example();
  const [p1, p2, p3] = t.focusPages!;
  p2!.advance.push({ componentId: "save", on: "click" });
  expect(issue(t)).toContain("完成");
  p2!.advance.pop();
  t.components.push({
    id: "more",
    type: "button",
    action: "next",
    label: "继续",
  });
  p1!.componentIds.push("more");
  p1!.advance.push({ componentId: "more", on: "click" });
  expect(issue(t)).toBe("");
  p2!.componentIds.push("contact");
  expect(issue(t)).toContain("重复");
  p2!.componentIds.pop();
  p1!.advance = [];
  expect(issue(t)).toContain("P1");
  p1!.advance = [
    { componentId: "contact", on: "success" },
    { componentId: "more", on: "click" },
  ];
  p3!.advance = [{ componentId: "done", on: "click" }];
  expect(issue(t)).toContain("末页");
  p3!.advance = [];
  p2!.advance.push({ componentId: "contact", on: "click" });
  expect(issue(t)).toContain("本页");
  p2!.advance.pop();
  p2!.advance.push({ componentId: "notes", on: "success" });
  expect(issue(t)).toContain("前进");
});
test("前页可作来源，后页不可用，纯导航仅支持点击，人工可达不代表主动作可达", () => {
  const t = example();
  const [p1, p2, p3] = t.focusPages!;
  t.components.push(
    { id: "other", type: "text", label: "提醒", content: "请查收" },
    {
      id: "put",
      type: "button",
      action: "fill",
      source: "other.content",
      label: "填入",
    },
  );
  p1!.componentIds.push("other");
  p2!.componentIds.push("put");
  expect(issue(t)).toBe("");
  p1!.componentIds.pop();
  p3!.componentIds.push("other");
  expect(issue(t)).toContain("来源");
  p3!.componentIds.pop();
  p1!.componentIds.push("other");
  t.components.push({
    id: "more",
    type: "button",
    action: "next",
    label: "继续",
  });
  t.focusPages!.splice(1, 0, {
    id: "bridge",
    componentIds: ["more"],
    advance: [{ componentId: "more", on: "success" }],
  });
  expect(issue(t)).toContain("点击");
  t.focusPages![1]!.advance[0]!.on = "click";
  expect(issue(t)).toBe("");
  expect(navigationWarning(t)).toContain("主动作");
});

import {
  prepareLayout,
  removeFromLayout,
} from "../src/features/automation/edit-layout";
test("旧单聊迁移只拆分文本与按钮，复杂阶段拒绝猜测，重复整理不改变 ID", () => {
  const t: Template = {
    name: "旧单聊",
    mainAction: { id: "4" },
    environment: "wecom",
    components: [
      { id: "who", type: "contact", label: "开聊" },
      { id: "body", type: "text", label: "填入草稿" },
    ],
    workbenchOrder: ["who"],
  };
  const complex = structuredClone(t);
  complex.components.push({
    id: "info",
    type: "info",
    field: "customer",
    label: "客户",
    phases: ["running", "completed"],
  });
  expect(prepareLayout(complex)).toBe(false);
  expect(complex.focusPages).toBeUndefined();
  expect(prepareLayout(t)).toBe(true);
  expect(t.components.find((c) => c.id === "body")).toMatchObject({
    type: "button",
    source: "task.text",
    action: "fill",
    label: "填入草稿",
  });
  expect(t.focusPages?.map((p) => p.componentIds)).toEqual([
    ["who"],
    ["message", "body"],
  ]);
  const after = structuredClone(t);
  expect(prepareLayout(t)).toBe(true);
  expect(t).toEqual(after);
  expect(issue(t)).toBe("");
});
test("删除来源时显示缺失，不能被后来添加的同名组件接管", () => {
  const t = example();
  removeFromLayout(t, ["notes"]);
  expect(t.bindings?.map((b) => b.inputs.notes)).toEqual(["", ""]);
  expect(t.focusPages?.[1]?.componentIds).not.toContain("notes");
  expect(issue(t)).toContain("输入框");
});

test("跨页引用的跟进内容需在前页设为必填，且不能用清空代替前进", () => {
  const t = example();
  const [p1, p2] = t.focusPages!;
  p1!.componentIds.push("notes");
  p2!.componentIds.shift();
  expect(issue(t)).toBe("");
  const notes = t.components.find((c) => c.id === "notes")!;
  notes.required = false;
  expect(issue(t)).toContain("必填");
  notes.required = true;
  t.components.push({
    id: "clear",
    type: "button",
    action: "reset",
    label: "清空",
  });
  p1!.componentIds.push("clear");
  p1!.advance.push({ componentId: "clear", on: "click" });
  expect(issue(t)).toContain("清空");
});
