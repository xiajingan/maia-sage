import { renderToString } from "vue/server-renderer";
import { h } from "vue";
import {
  moveComponent,
  pageComponents,
} from "../src/features/automation/template-pages";
import TemplateCanvas from "../src/features/automation/TemplateCanvas.vue";

import { followupTemplate } from "../src/features/automation/followup";
import { automationRoute } from "../src/features/automation/route";
import { expect, test } from "vitest";
import {
  templateIssue,
  copyIssue,
} from "../src/features/automation/definition";
import type { Template } from "../src/api/automation";
import { components, operations } from "./fixtures/template-catalog";
import { focusCatalog } from "./automation-catalog";

function singleChat(): Template {
  return {
    name: "季度问候",
    environment: "wecom",
    mainAction: { id: "4" },
    components: [
      { id: "who", type: "contact", label: "打开会话" },
      { id: "text", type: "text", source: "task.text", label: "正文" },
      {
        id: "fill",
        type: "button",
        action: "fill",
        source: "task.text",
        label: "填入草稿",
      },
    ],
    focusPages: [
      {
        id: "first",
        componentIds: ["who"],
        advance: [{ componentId: "who", on: "success" }],
      },
      { id: "second", componentIds: ["text", "fill"], advance: [] },
    ],
  };
}
function renderCanvas(modelValue: Template, selection: string) {
  return renderToString(
    h(TemplateCanvas, {
      modelValue,
      selection,
      ...focusCatalog,
      components,
      actions: [],
      operations,
      loading: false,
      failed: false,
      canChoosePurpose: false,
      readOnly: false,
      canOpen: false,
    }),
  );
}

test("当前页按独立顺序显示，组件选择还原所在页，旧阶段规则退出编辑器", async () => {
  const t = followupTemplate("回访");
  const html = await renderCanvas(t, "submit");
  expect(html).toContain('aria-label="焦点页面"');
  expect(html).not.toMatch(/进入条件|预览阶段|显示阶段|林晓|本次跟进已提交/);
  expect(html).toContain("提交并完成");
  expect(html).toContain("操作成功时");
  const contact = await renderCanvas(t, "contact");
  expect(contact).toContain("林晓");
  expect(contact).not.toContain("需要后续跟进");
});
test("绑定页面保留原有切换，不能指定执行阶段", async () => {
  const template: Template = {
    name: "账号绑定",
    environment: "wecom",
    mainAction: { id: "2" },
    components: [
      {
        id: "code",
        type: "input",
        label: "绑定码",
        reloginLabel: "核验码",
        required: true,
      },
      { id: "submit", type: "button", label: "提交", action: "bind" },
    ],
  };
  const html = await renderCanvas(template, "code");
  expect(html).toContain("首次绑定");
  expect(html).toContain("重新核验");
  expect(html).not.toMatch(/预览阶段|显示阶段/);
  template.components[0]!.phases = ["running"];
  expect(templateIssue(template, true)).toContain("不能设置");
});

// TC-SAGE-017
test("单聊正文显示与填入独立，锚点按按钮用途校验", () => {
  const t = singleChat();
  expect(templateIssue(t, true)).toBe("");
  expect(templateIssue(t, false)).toContain("锚点");
  t.components[2]!.source = "text.content";
  expect(templateIssue(t, true)).toBe("");
  delete t.components[1]!.source;
  t.components[1]!.content = "固定";
  expect(templateIssue(t, true)).toContain("来源");
});
test("两端共用完整顺序，不能缺少、重复、增加绑定组件", () => {
  const template: Template = {
    name: "账号绑定",
    environment: "wecom",
    mainAction: { id: "2" },
    components: [
      {
        id: "code",
        type: "input",
        label: "绑定码",
        reloginLabel: "核验码",
        required: true,
      },
      { id: "x", type: "input", label: "附加1" },
      { id: "y", type: "input", label: "附加2" },
      { id: "submit", type: "button", label: "提交", action: "bind" },
    ],
  };
  const check = () => templateIssue(template, true);
  moveComponent(template, 1, 2);
  expect(template.components.map((c) => c.id)).toEqual([
    "code",
    "y",
    "x",
    "submit",
  ]);
  expect(check()).toBe("");
  const sorted = pageComponents(template.components, template.sidebarOrder);
  expect(sorted[1]).toBe(template.components[1]);
  moveComponent(template, 2, 1);
  expect(template.sidebarOrder).toBeUndefined();
  for (const ids of [
    ["code", "submit"],
    ["code", "y", "y", "submit"],
    ["code", "x", "z", "submit"],
  ]) {
    template.sidebarOrder = ids;
    expect(check()).toContain("侧边栏");
  }
  template.sidebarOrder = ["x", "code", "y", "submit"];
  expect(check()).toBe("");
});

// TC-SAGE-017
test("模板编辑器按稳定名称显示锚点标识", async () => {
  const modelValue = singleChat();
  for (const [selection, hook] of [
    ["who", "open_chat"],
    ["fill", "sidebar_draft"],
  ] as const) {
    const html = await renderToString(
      h(TemplateCanvas, {
        modelValue,
        selection,
        ...focusCatalog,
        components: [],
        actions: [],
        operations: [],
        loading: false,
        failed: false,
        canChoosePurpose: false,
        readOnly: true,
        canOpen: false,
      }),
    );
    expect(html).toContain(">" + hook + "</code>");
  }
});

// TC-SAGE-017
test("完整另存前必须改名且不能使用本人的现有同类名称", () => {
  expect(copyIssue("问候", " 问候 ", [])).toContain("不同");
  expect(copyIssue("问候", " 每月问候 ", ["每月问候"])).toContain("已有");
  expect(copyIssue("问候", "节日问候", ["每月问候"])).toBe("");
});

test.each(["component", "api", "operation"])(
  "%s 目录按空间直达，拒绝创建和详情路径",
  (kind) => {
    const path = `/workspaces/1/automation/${kind}s`;
    expect(automationRoute(path)).toEqual({ workspaceId: "1", kind });
    for (const suffix of ["/2", "/new", "/new-windows", "/new-region"])
      expect(automationRoute(path + suffix)).toBeUndefined();
    expect(automationRoute(path.replace("/1/", "/0/"))).toBeUndefined();
  },
);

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
  template.focusPages = [{ id: "p1", componentIds: ["code", "extra", "submit"], advance: [] }];
  expect(templateIssue(template, false)).toBe("");
  template.focusPages[0]!.advance.push({ componentId: "submit", on: "success" });
  expect(templateIssue(template, false)).toContain("P1");
  delete template.focusPages;
  template.components.splice(1, 0, {
    id: "extra-task-info",
    type: "info",
    field: "task_name",
    label: "任务名称",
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

test("信息项必须明确字段，拒绝重复标识和超过 12 项", () => {
  const t = singleChat();
  t.components.push({ id: "summary", type: "info", label: "任务说明" });
  t.focusPages![0]!.componentIds.push("summary");
  const check = () => templateIssue(t, true);
  expect(check()).toContain("信息");
  t.components[3]!.field = "task_status";
  expect(check()).toBe("");
  t.components[3]!.id = "who";
  expect(check()).toContain("重复");
  while (t.components.length < 13) t.components.push(t.components[3]!);
  expect(check()).toContain("12");
});

test("单聊联系人页不能由其他操作跳过开聊", () => {
  const t = singleChat();
  t.components.push({
    id: "skip",
    type: "button",
    label: "跳过",
    action: "next",
  });
  t.focusPages![0]!.componentIds.push("skip");
  t.focusPages![0]!.advance.push({ componentId: "skip", on: "click" });
  expect(templateIssue(t, true)).toContain("会话");
});
