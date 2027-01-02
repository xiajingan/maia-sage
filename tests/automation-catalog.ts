import type { PhaseCatalog } from "../src/features/automation/phase-rules";
export const phaseCatalog: Required<Omit<PhaseCatalog, "operations">> = {
  phaseConditions: [
    {
      fact: "form.ready",
      name: "表单就绪",
      description: "本轮已授权填写",
      purposes: ["customer_followup"],
    },
    {
      fact: "content.ready",
      name: "正文就绪",
      description: "本轮已授权填入正文",
      purposes: ["single_chat"],
    },
    {
      fact: "contact.opened",
      name: "会话已打开",
      description: "联系人组件已打开会话",
      purposes: ["customer_followup", "single_chat"],
      componentType: "contact",
    },
  ],
  completionReceipts: [
    {
      receipt: "chat.handoff",
      name: "正文交接成功",
      description: "正文成功交接到输入框",
      purpose: "single_chat",
      componentType: "text",
      operationId: "stem.sidebar_draft",
    },
    {
      receipt: "followup.submitted",
      name: "正式提交成功",
      description: "已提交本次跟进",
      purpose: "customer_followup",
      componentType: "button",
      operationId: "mint.followup.submit",
    },
  ],
};
