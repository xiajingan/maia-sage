import type { FocusCatalog } from "../src/features/automation/focus-pages";
export const focusCatalog: Required<FocusCatalog> = {
  focusEvents: [
    { on: "click", name: "点击时", description: "校验通过即前进" },
    { on: "success", name: "操作成功时", description: "等待操作成功" },
  ],
  componentActions: [
    {
      componentType: "contact",
      action: "open",
      name: "打开会话",
      description: "打开当前目标",
      events: ["click", "success"],
    },
    {
      componentType: "button",
      action: "next",
      name: "下一页",
      description: "仅前进",
      events: ["click"],
    },
    {
      componentType: "button",
      action: "fill",
      name: "填入聊天框",
      description: "填入当前会话，不发送",
      events: ["click", "success"],
    },
    {
      componentType: "button",
      action: "invoke",
      name: "调用接口",
      description: "执行映射操作",
      events: ["click", "success"],
    },
    {
      componentType: "button",
      action: "validate",
      name: "检查必填项",
      description: "检查本页",
      events: ["click", "success"],
    },
    {
      componentType: "button",
      action: "reset",
      name: "清空本页字段",
      description: "清空本页",
      events: ["click", "success"],
    },
  ],
};
