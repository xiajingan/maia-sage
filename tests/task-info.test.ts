import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, test, vi } from "vitest";
import TemplateFields from "../src/features/automation/TemplateFields.vue";
import AutomaticFollowup from "../src/features/automation/AutomaticFollowup.vue";
import TaskExecutionPage from "../src/features/tasks/TaskExecutionPage.vue";
import { createTaskExecutionPage } from "../src/features/tasks/task-execution-page";
import type { TaskExecutionApi } from "../src/api/mud";

const info = [
  {
    id: "client",
    type: "info",
    field: "customer",
    version: 1,
    label: "本次对象",
  },
  {
    id: "title",
    type: "info",
    field: "task_name",
    version: 1,
    label: "工作内容",
  },
  {
    id: "status",
    type: "info",
    field: "task_status",
    version: 1,
    label: "进展",
  },
  { id: "owner", type: "info", field: "account", version: 1, label: "负责人" },
] as const;

// TC-SAGE-010
test("预览显示各信息组件的示例值，不生成输入控件", async () => {
  const items = [...info];
  const manual = await renderToString(h(TemplateFields, { items }));
  const automatic = await renderToString(h(AutomaticFollowup, { items }));
  for (const html of [manual, automatic]) {
    expect(html).toMatch(
      /本次对象.*林晓.*工作内容.*任务示例.*进展.*进行中.*负责人.*陈晨/s,
    );
    expect(html).not.toMatch(/<input|<button|<textarea/);
  }
});

type Read = TaskExecutionApi["getWecomTaskExecution"];
const account = {
  state: "bound",
  accountId: "99",
  memberId: "member",
  connection: "online",
} as const;
const followup = {
  taskId: "12",
  executionId: "13",
  viewRevision: 1,
  recipient: "华东客户",
  recipientRef: "secret",
  name: "售后回访",
  taskStatus: "not_started" as const,
  recordRevision: 0,
  csrfToken: "a".repeat(64),
  values: {},
  enabled: true,
  buttons: [{ button: "submit", sources: ["notes.value"], completes: true }],
};

// TC-SAGE-010
test.each(["manual", "automatic"] as const)(
  "运行 %s 跟进只按实际编排展示信息，未授权姓名不回退到示例",
  async (mode) => {
    const components = [
      ...info,
      { id: "target", type: "contact", label: "打开会话", version: 1 },
      { id: "notes", type: "input", label: "核对内容", version: 1 },
      {
        id: "submit",
        type: "button",
        action: "invoke",
        label: "完成填写",
        version: 1,
      },
    ] as const;
    const read = vi.fn<Read>().mockResolvedValue({
      account,
      currentTask: null,
      currentForm: { ...followup, mode, components: [...components] },
    });
    const page = createTaskExecutionPage(
      {
        getWecomTaskExecution: read,
        launchWecomTaskStep: vi.fn(),
        confirmWecomTaskStep: vi.fn(),
      },
      "context",
      account,
      { apply: vi.fn() },
    );
    try {
      await page.refresh();
      const html = await renderToString(
        h(TaskExecutionPage, { page, name: null }),
      );
      expect(html).toMatch(
        /本次对象.*华东客户.*工作内容.*售后回访.*进展.*未开始.*负责人.*未取得姓名展示授权.*核对内容/s,
      );
      expect(html.match(/华东客户/g)).toHaveLength(1);
      expect(html.match(/售后回访/g)).toHaveLength(1);
      expect(html).not.toMatch(/陈晨|林晓|任务示例|secret|打开会话|open_chat/);
      for (const taskStatus of [undefined, "unknown_external_value"]) {
        read.mockResolvedValue({
          account,
          currentTask: null,
          currentForm: { ...followup, mode, components: [...components], taskStatus },
        });
        await page.refresh();
        const absent = await renderToString(h(TaskExecutionPage, { page }));
        expect(absent).toMatch(/进展.*—.*负责人/s);
        expect(absent).not.toContain("unknown_external_value");
      }
      read.mockResolvedValue({
        account,
        currentTask: null,
        currentForm: {
          ...followup,
          mode,
          components: components.slice(4),
        },
      });
      await page.refresh();
      const minimal = await renderToString(
        h(TaskExecutionPage, { page, name: null }),
      );
      expect(minimal).not.toMatch(
        /未取得姓名展示授权|华东客户|售后回访|未开始|执行账号/,
      );
      expect(minimal).toContain("核对内容");
      page.followup.fields.value.set("notes", "A 的私有草稿");
      page.followup.receive({ ...followup, mode, executionId: "99", recipientRef: "B",
        components: components.slice(4), enabled: false, waitingReason: "wrong_host", buttons: [], values: {} });
      const next = await renderToString(h(TaskExecutionPage, { page }));
      expect(next).toContain("打开会话");
      expect(next).toContain("open_chat");
      expect(next).not.toMatch(/A 的私有草稿|核对内容|textarea|input|完成填写|刷新当前任务/);
    } finally {
      page.dispose();
    }
  },
);
