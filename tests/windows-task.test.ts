import { expect, test } from "vitest";
import { flowCommand } from "../src/features/tasks/action-flow-task";

test("纯 Windows 动作仅向已选终端派发，不携带企微执行账号", () => {
  const action = { pluginId: "office", pluginVersion: 1, id: "71", version: 2 };
  const flow = {
    ...action,
    name: "检查会话",
    inputs: {},
    environment: "windows" as const,
  };
  expect(flowCommand(flow, "77", "req", {})).toEqual({
    type: "action_flow",
    action,
    terminalId: "77",
    requestId: "req",
    inputs: {},
  });
});

test("企微只读查询按签发的执行范围选择终端", () => {
  const flow = {
    pluginId: "ops",
    pluginVersion: 3,
    version: 2,
    id: "24",
    name: "检查登录",
    inputs: {},
    environment: "wecom" as const,
    executionScope: "session" as const,
  };
  const request = flowCommand(flow, "77", "req", {});
  expect(request).toHaveProperty("terminalId", "77");
  expect(request).not.toHaveProperty("accountId");
});
