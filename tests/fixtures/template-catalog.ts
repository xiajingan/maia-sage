import type { Operation, TemplateComponent } from "../../src/api/automation";
const label = {
  key: "label",
  name: "组件名称",
  type: "string",
  description: "模板保存的名称",
} as const;
export const components: TemplateComponent[] = [
  {
    type: "info",
    name: "信息展示",
    description: "展示当前任务、执行账号或客户的信息。",
    environment: "wecom",
    outputs: [],
  },
  {
    type: "contact",
    name: "联系人",
    description: "在工作台打开客户会话。",
    environment: "wecom",
    outputs: [label],
  },
  {
    type: "text",
    name: "文本展示",
    description: "展示任务正文或固定文案。",
    environment: "wecom",
    outputs: [
      label,
      {
        key: "content",
        name: "固定文案",
        type: "string",
        description: "模板保存的文字",
      },
    ],
  },
  {
    type: "input",
    name: "输入框",
    description: "收集文字",
    environment: "wecom",
    outputs: [
      label,
      { key: "value", name: "输入值", type: "string", description: "当前输入" },
    ],
  },
  {
    type: "checkbox",
    name: "复选框",
    description: "确认选择",
    environment: "wecom",
    outputs: [
      label,
      {
        key: "checked",
        name: "选中状态",
        type: "boolean",
        description: "已选中",
      },
    ],
  },
  {
    type: "button",
    name: "按钮",
    description: "执行本地操作或调用一个已登记接口。",
    environment: "wecom",
    outputs: [label],
  },
];
export const operations: Operation[] = ["save", "submit"].map(
  (op): Operation => ({
    id: op === "save" ? "mint.followup.save" : "mint.followup.submit",
    name: op === "save" ? "保存跟进记录" : "提交跟进记录",
    effect: op === "save" ? "保留草稿" : "完成当前执行",
    modes: op === "save" ? ["manual"] : ["manual", "automatic"],
    purpose: "customer_followup",
    inputs: [
      {
        key: "notes",
        type: "string",
        name: "跟进内容",
        required: true,
        description: "提交时须非空。",
      },
      {
        key: "needsFollowUp",
        type: "boolean",
        name: "需要后续跟进",
        required: false,
        description: "纯人工模板可省略。",
      },
    ],
    receipt: op === "save" ? "followup.saved" : "followup.submitted",
    eligibleForCompletion: op === "submit",
  }),
);
operations.push({
  id: "mud.account.bind",
  name: "提交绑定码",
  effect: "核对本轮绑定码。",
  receipt: "account.bound",
  eligibleForCompletion: false,
  purpose: "account_binding",
  modes: ["manual", "automatic"],
  inputs: [
    {
      key: "code",
      type: "string",
      name: "绑定码",
      required: true,
      description: "绑定码输入框的值",
    },
  ],
});
