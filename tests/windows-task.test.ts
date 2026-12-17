import { expect, test } from "vitest";
import { flowCommand } from "../src/features/tasks/action-flow-task";

test("纯 Windows 动作仅向已选终端派发，不携带企微执行账号", () => {
  const action = { pluginId: "office", pluginVersion: 1, id: "71", version: 2 };
  const flow = { ...action, name: "检查会话", inputs: {}, environment: "windows" as const };
  expect(flowCommand(flow, "77", "req", {})).toEqual({
    type: "action_flow", action, terminalId: "77", requestId: "req", inputs: {},
  });
});
