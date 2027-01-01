import { renderToString } from "vue/server-renderer";
import { h } from "vue";
import { moveComponent, pageComponents } from "../src/features/automation/template-pages";
import TemplateCanvas from "../src/features/automation/TemplateCanvas.vue";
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
    mainAction: { id: "4" },
    components: [{ id: "body", type: "text", label: "填入正文" }],
  };
  expect(templateIssue(template, true)).toContain("联系人");
  template.components.push({
    id: "who",
    type: "contact",
    label: "打开会话",
  });
  expect(templateIssue(template, false)).toContain("锚点");
  expect(templateIssue(template, true)).toBe("");
  template.mainAction = null;
  expect(templateIssue(template, false)).toContain("主动作");
  template.mainAction = { id: "6" };
  expect(templateIssue(template, false)).toContain("锚点");
  template.components.reverse();
  expect(templateIssue(template, true)).toBe("");
  template.components[1]!.label = " ";
  expect(templateIssue(template, true)).toContain("按钮");
});

test("两端共用完整顺序，不能缺少、重复、增加绑定组件", () => {
  const template: Template = {
    name: "账号绑定", environment: "wecom", mainAction: { id: "2" },
    components: [
      { id: "code", type: "input", label: "绑定码", reloginLabel:"核验码", required:true },
      { id: "x", type: "input", label: "附加1"},
      { id: "y", type: "input", label: "附加2"},
      { id: "submit", type: "button", label: "提交", action:"bind" },
    ],
  };
  const check = () => templateIssue(template, true);
  moveComponent(template, 1, 2);
  expect(template.components.map(c => c.id)).toEqual(["code","y","x","submit"]);
  expect(check()).toBe("");
  const sorted = pageComponents(template.components, template.sidebarOrder);
  expect(sorted[1]).toBe(template.components[1]);
  moveComponent(template, 2, 1);
  expect(template.sidebarOrder).toBeUndefined();
  for (const ids of [["code", "submit"], ["code","y","y","submit"], ["code","x","z","submit"]]) {
    template.sidebarOrder = ids;
    expect(check()).toContain("侧边栏");
  }
  template.sidebarOrder = ["x","code","y","submit"];
  expect(check()).toBe("");
});

// TC-SAGE-017
test("模板编辑器按稳定名称显示锚点标识", async () => {
  const modelValue: Template = {
    name: "单聊问候", environment: "wecom", mainAction: { id: "4" },
    components: [
      { id: "who", type: "contact", label: "打开" },
      { id: "body", type: "text", label: "填入" },
    ],
  };
  for (const [selection, hook] of [["who", "open_chat"], ["body", "sidebar_draft"]] as const) {
    const html = await renderToString(h(TemplateCanvas, {
      modelValue, selection, components: [], actions: [], operations: [], loading: false,
      failed: false, canChoosePurpose: false, readOnly: true, canOpen: false,
    }));
    expect(html).toContain(">" + hook + "</code>");
  }
});

// TC-SAGE-017
test("完整另存前必须改名且不能使用本人的现有同类名称", () => {
  expect(copyIssue("问候", " 问候 ", [])).toContain("不同");
  expect(copyIssue("问候", " 每月问候 ", ["每月问候"])).toContain("已有");
  expect(copyIssue("问候", "节日问候", ["每月问候"])).toBe("");
});

test.each(["component", "api", "operation"])("%s 目录按空间直达，拒绝创建和详情路径", (kind) => {
  const path = `/workspaces/1/automation/${kind}s`;
  expect(automationRoute(path)).toEqual({ workspaceId: "1", kind });
  for (const suffix of ["/2", "/new", "/new-windows", "/new-region"])
    expect(automationRoute(path + suffix)).toBeUndefined();
  expect(automationRoute(path.replace("/1/", "/0/"))).toBeUndefined();
});

test("绑定模板保留首尾锚点和两种标题，只能附加本地选填组件", () => {
  const template: Template = {
    name: "绑定企微账号",
    environment: "wecom",
    mainAction: { id: "2" },
    components: [
      {
        id: "code",
        type: "input",
        label: "绑定码",
        reloginLabel: "重新核验绑定码",
        required: true,
      },
      { id: "extra", type: "checkbox", label: "已核对" },
      {
        id: "submit",
        type: "button",
        label: "提交",
        action: "bind",
      },
    ],
  };
  expect(templateIssue(template, false)).toBe("");
  template.components.splice(1, 0, {
    id: "extra-task-info", type: "info", field: "task_name", label: "任务名称",
  });
  expect(templateIssue(template, false)).toContain("绑定");
  template.components.splice(1, 1);
  template.components[1]!.required = true;
  expect(templateIssue(template, false)).toContain("选填");
  delete template.components[1]!.required;
  template.components.reverse();
  expect(templateIssue(template, false)).toContain("首位");
  template.components.reverse();
  template.components[0]!.reloginLabel = " ";
  expect(templateIssue(template, false)).toContain("重新核验");
});

test("信息项必须明确字段，工作台与侧栏按共同顺序筛选，其他组件不可使用字段", () => {
  const template: Template = {
    name: "问候",
    environment: "wecom",
    mainAction: { id:"4" },
    workbenchOrder: ["summary", "contact"],
    sidebarOrder: ["contact", "text", "summary"],
    components: [
      { id: "contact", type: "contact", label: "打开" },
      { id: "text", type: "text", label: "填入" },
      { id: "summary", type: "info", label: "任务说明" },
    ],
  };
  const check = () => templateIssue(template, true);
  expect(check()).toContain("信息");
  template.components[2]!.field = "task_status";
  expect(check()).toBe("");
  expect(pageComponents(template.components, template.workbenchOrder)[1]?.label).toBe("任务说明");
  expect(pageComponents(template.components, template.sidebarOrder).at(-1)?.field).toBe("task_status");
  template.components[0]!.field = "customer";
  expect(check()).toContain("信息");
});

test("普通模板允许多个独立本地按钮，拒绝绑定操作、重复标识和超过 12 项", () => {
  const template: Template = {
    name: "问候",
    environment: "wecom",
    mainAction: { id: "4" },
    components: [
      { id: "contact", type: "contact", label: "打开" },
      { id: "text", type: "text", label: "填入" },
      {
        id: "button",
        type: "button",
        label: "检查",
        action: "validate",
      },
      {
        id: "button2",
        type: "button",
        label: "重置",
        action: "reset",
      },
    ],
  };
  expect(templateIssue(template, true)).toBe("");
  template.components[3]!.action = "bind";
  expect(templateIssue(template, true)).toContain("本地按钮");
  template.components[3]!.id = "button";
  expect(templateIssue(template, true)).toContain("重复");
  while (template.components.length < 13)
    template.components.push(template.components[3]!);
  expect(templateIssue(template, true)).toContain("12");
});
