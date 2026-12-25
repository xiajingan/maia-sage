import { automationRoute } from "../src/features/automation/route";
import { expect, test } from "vitest";
import {
  templateIssue,
  copyIssue,
} from "../src/features/automation/definition";
import type { Template } from "../src/api/automation";

// TC-SAGE-017
test("模板检查区分缺组件、锚点不匹配和可发布，重排不改变阶段", () => {
  const template: Template = {
    name: "单聊问候",
    environment: "wecom",
    mainAction: { id: "4", version: 2 },
    components: [{ id: "body", type: "text", label: "填入正文", version: 1 }],
  };
  expect(templateIssue(template, true)).toContain("联系人");
  template.components.push({
    id: "who",
    type: "contact",
    label: "打开会话",
    version: 1,
  });
  expect(templateIssue(template, false)).toContain("锚点");
  expect(templateIssue(template, true)).toBe("");
  template.components.reverse();
  expect(templateIssue(template, true)).toBe("");
  template.components[1]!.label = " ";
  expect(templateIssue(template, true)).toContain("按钮");
});

// TC-SAGE-017
test("完整另存前必须改名且不能使用本人的现有同类名称", () => {
  expect(copyIssue("问候", " 问候 ", [])).toContain("不同");
  expect(copyIssue("问候", " 每月问候 ", ["每月问候"])).toContain("已有");
  expect(copyIssue("问候", "节日问候", ["每月问候"])).toBe("");
});

test("可用操作按空间直达，不依赖应用实例", () => {
  expect(automationRoute("/workspaces/1/automation/operations")).toEqual({
    workspaceId: "1",
    kind: "operation",
  });
  expect(
    automationRoute("/workspaces/1/automation/operations/2"),
  ).toBeUndefined();
});
