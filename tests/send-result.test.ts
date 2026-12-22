import { expect, test } from "vitest";
import type { GetFixedTaskResponse } from "maia-mud-client";
import { sendResultHint } from "../src/features/tasks/fixed-task-read";

function checkFailed(stepId: string) {
  return {
    taskId: "501", status: "failed", publishedAction: { id: "1", version: 11 },
    todo: { todoId: "601", status: "failed", reason: null },
    execution: {
      executionId: "701", status: "failed", actionStatus: "failed", startedAt: "2026-12-05T08:01:00.000Z",
      steps: [{
        stepId, path: ["submit:3"], iteration: 0, durationMs: 16, status: "failed",
        reason: "CONDITION_FAILED", conditionMet: false, failFast: true,
      }],
    },
  } satisfies GetFixedTaskResponse;
}

test.each([
  ["draft_present", "输入框仍为空"],
  ["before_ready", "会话、草稿或同文检查未通过"],
  ["draft_matches", "未能确认草稿与任务正文一致"],
  ["baseline_clear", "检测到已发出的同文消息"],
])("提交前明确失败 %s 只说明对应检查，不暴露内容", (stepId, message) => {
  const task = checkFailed(stepId);
  expect(sendResultHint(task)).toContain(message);
  expect(sendResultHint(task)).toContain("本次动作未提交消息");
  expect(sendResultHint({ ...task, publishedAction: { id: "801", version: 11 } })).toBeUndefined();
  expect(sendResultHint({ ...task, manualSendRequired: true })).toBeUndefined();
  const check = task.execution.steps[0]!;
  task.execution.steps.push({ ...check, stepId: "enter" });
  expect(sendResultHint(task)).toBeUndefined();
  task.execution.steps = [{ ...check, path: ["other:3"] }];
  expect(sendResultHint(task)).toBeUndefined();
});

test("只有同一片段已单独核对草稿时，才把原合并条件解释为会话核对", () => {
  const task = checkFailed("before_ready");
  const draft = {
    stepId: "draft_present", path: ["submit:3"], iteration: 0, durationMs: 16, status: "success" as const,
    conditionMet: true, failFast: true,
  };
  const result = () => sendResultHint({
    ...task, execution: { ...task.execution, steps: [draft, ...task.execution.steps] },
  });
  expect(result()).toContain("目标会话");
  draft.path = ["submit:2"];
  expect(result()).not.toContain("目标会话");
});

test("旧版回执为未知，即使有提交前检查失败也不能断言未发送", () => {
  const task = checkFailed("before_ready");
  const hint = sendResultHint({
    ...task, status: "needs_attention", publishedAction: { id: "1", version: 10 },
    todo: { ...task.todo, status: "outcome_unknown", reason: "device_unknown" },
    execution: { ...task.execution, status: "outcome_unknown", actionStatus: "unknown" },
  });
  expect(hint).toContain("请勿重复发送");
  expect(hint).not.toContain("未提交");
  expect(hint).not.toContain("目标会话");
  expect(hint).toContain("会话、草稿或同文检查未通过");
});

test("仅服务端确认本次任务成功时显示发送成功", () => {
  const task = checkFailed("before_ready");
  const done: GetFixedTaskResponse = {
    ...task, status: "succeeded", todo: { ...task.todo, status: "succeeded" },
    execution: { ...task.execution, status: "succeeded", actionStatus: "succeeded", steps: [] },
  };
  expect(sendResultHint(done)).toContain("已确认消息发送成功");
  expect(sendResultHint({ ...done, status: "running" })).toBeUndefined();
});
