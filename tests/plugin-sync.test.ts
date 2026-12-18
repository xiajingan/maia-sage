import { expect, test } from "vitest";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import ExecutionSteps from "../src/features/tasks/ExecutionSteps.vue";

const operation = {
  stepId: "find",
  iteration: 0,
  durationMs: 50,
  status: "success" as const,
};
test("逐次明细仅展示已收事实，无法确定时不伪造次数和时长", async () => {
  const html = await renderToString(
    h(ExecutionSteps, {
      steps: [
        {
          ...operation,
          attemptCount: 2,
          attemptDetails: [
            {
              attemptNo: 1,
              startOffsetMs: 5,
              endOffsetMs: 15,
              outcome: "failed",
              reason: "NOT_FOUND",
            },
            {
              attemptNo: 2,
              startOffsetMs: 17,
              endOffsetMs: null,
              outcome: "unknown",
            },
          ],
        },
        { ...operation, attemptCount: null },
        { ...operation, attemptCount: 0 },
        { ...operation, attemptCount: 3 },
      ],
    }),
  );
  for (const label of [
    "尝试 2 次",
    "10 毫秒",
    "NOT_FOUND",
    "耗时未知",
    "次数未知",
    "尝试 0 次",
    "尚未收到逐次明细",
  ])
    expect(html).toContain(label);
});
test("过期后只显示总次数，即使收到残留的明细也不得展示", async () => {
  const html = await renderToString(
    h(ExecutionSteps, {
      steps: [
        {
          ...operation,
          attemptCount: 3,
          detailsExpired: true,
          attemptDetails: [
            {
              attemptNo: 1,
              startOffsetMs: 0,
              endOffsetMs: 1,
              outcome: "failed",
              reason: "SHOULD_HIDE",
            },
          ],
        },
      ],
    }),
  );
  expect(html).toContain("尝试 3 次");
  expect(html).toContain("逐次明细已到期");
  expect(html).not.toContain("SHOULD_HIDE");
});

import PluginSyncTable from "../src/features/plugins/PluginSyncTable.vue";
import { readGrants } from "../src/features/plugins/plugin-sharing";
test("安装历史、实际加载与就绪状态独立展示", async () => {
  const row = {
    terminalId: "41",
    epoch: "7",
    revision: "2",
    desiredVersion: 3,
    installationId: "9",
    operation: "install" as const,
    state: "installed",
  };
  const html = await renderToString(
    h(PluginSyncTable, {
      items: [
        row,
        { ...row, terminalId: "42", actualVersion: 2, ready: false },
        {
          ...row,
          terminalId: "43",
          operation: "remove",
          desiredVersion: null,
          state: "removing",
        },
      ],
      busy: false,
    }),
  );
  for (const label of ["安装成功", "待核对", "v3", "v2", "未就绪", "移除中"])
    expect(html).toContain(label);
  expect(html).not.toContain("选择终端");
  expect(html).not.toContain("已就绪");
});
test("授权按工作空间与用户区分，不允许重复主体或错误编号", () => {
  expect(readGrants([])).toEqual([]);
  expect(
    readGrants([
      { kind: "user", id: "42" },
      { kind: "tree", id: "42" },
    ]),
  ).toEqual([
    { userId: "42", includeDescendants: false },
    { workspaceId: "42", includeDescendants: true },
  ]);
  expect(
    readGrants([
      { kind: "tree", id: "42" },
      { kind: "workspace", id: "42" },
    ]),
  ).toBeUndefined();
  for (const id of ["", "0", "01", "-1", "1e5", "9223372036854775808"])
    expect(readGrants([{ kind: "user", id }])).toBeUndefined();
});
