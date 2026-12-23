// TC-SAGE-006 TC-SAGE-007 — Chrome 与生成客户端，业务回答由受控的浏览器路由提供。
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { chooseTerminalAction, terminalMore } from "./terminal-browser-controls.mjs";

export async function checkAffectedTasks({
  page,
  origin,
  card,
  recoverTerminal,
}) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const affected = page.getByRole("dialog", { name: "受影响任务" });
  const loadAffected = (terminalId) =>
    chooseTerminalAction(page, card(terminalId), "查看受影响任务");
  const queries = [];
  const detailReads = [];
  let denyTask = false;
  let unavailable = false;
  const unknownTask = {
    taskId: "501",
    status: "needs_attention",
    todo: { todoId: "601", status: "outcome_unknown", reason: "terminal_revoked" },
    execution: {
      executionId: "701",
      status: "outcome_unknown",
      startedAt: "2026-11-05T07:59:00.000Z",
    },
  };
  await page.route("**/api/mint/v1/fixed-tasks/**", (route) => {
    const request = route.request();
    assert.equal(request.headers().authorization, "Bearer browser-fixture");
    const resource = new URL(request.url()).pathname.split("/").at(-1);
    if (resource === "affected") {
      assert.equal(request.method(), "POST");
      const query = request.postDataJSON();
      queries.push(query);
      const { terminalId } = query.scope;
      if (terminalId === "103")
        return route.fulfill({ status: 404, json: { code: "NOT_FOUND" } });
      if (terminalId === "101")
        return route.fulfill({
          json: { items: [], total: 0, nextTodoId: null },
        });
      assert.equal(terminalId, "102");
      if (unavailable)
        return route.fulfill({ status: 503, json: { code: "UNAVAILABLE" } });
      const second = query.afterTodoId === "601";
      return route.fulfill({
        json: {
          items: [
            second
              ? { taskId: "502", todoId: "602", reason: "eligibility_lost" }
              : { taskId: "501", todoId: "601", reason: "terminal_revoked" },
          ],
          total: 2,
          nextTodoId: second ? null : "601",
        },
      });
    }
    assert.equal(request.method(), "GET");
    detailReads.push(resource);
    if (resource === "503")
      return route.fulfill({ json: {
        taskId: "503",
        status: "queued",
        todo: { todoId: "603", status: "queued", reason: "terminal_paused" },
        execution: null,
      } });
    if (denyTask || resource !== "501")
      return route.fulfill({ status: 404, json: { code: "NOT_FOUND" } });
    return route.fulfill({ json: unknownTask });
  });

  await expect(card("102").getByText("离线", { exact: true })).toBeVisible();
  assert.deepEqual(queries, []);
  await loadAffected("101");
  await expect(affected).toContainText("没有可查看的受影响任务");
  await expect(affected.getByRole("link")).toHaveCount(0);
  await expect(affected).not.toContainText("0 条");
  await page.keyboard.press("Escape");
  await expect(affected).toHaveCount(0);
  await expect(terminalMore(card("101"))).toBeFocused();

  await loadAffected("103");
  await expect(affected.getByRole("alert")).toHaveText(
    "当前无法查看此范围的受影响任务。",
  );
  await expect(affected.getByRole("link")).toHaveCount(0);
  await button("关闭").click();

  await loadAffected("102");
  await expect(affected).toContainText("当前范围可查看 2 条记录");
  await expect(affected.getByRole("link", { name: "任务 501" })).toBeVisible();
  await button("下一页任务").click();
  await expect(affected.getByRole("link", { name: "任务 502" })).toBeVisible();
  await expect(affected.getByRole("link", { name: "任务 501" })).toHaveCount(0);
  await button("任务列表首页").click();
  await expect(affected.getByRole("link", { name: "任务 501" })).toBeVisible();
  unavailable = true;
  await button("刷新任务列表").click();
  await expect(affected.getByRole("alert")).toContainText(
    "暂时无法读取受影响任务",
  );
  await expect(affected.getByRole("link")).toHaveCount(0);
  unavailable = false;
  await button("重试读取").click();
  await expect(affected.getByRole("link", { name: "任务 501" })).toBeVisible();
  assert.deepEqual(
    queries,
    ["101", "103", "102", "102", "102", "102", "102"].map(
      (terminalId, index) => ({
        scope: { type: "terminal", terminalId },
        limit: 20,
        ...(index === 3 ? { afterTodoId: "601" } : {}),
      }),
    ),
  );
  await affected.getByRole("link", { name: "任务 501" }).click();
  await expect(page).toHaveURL(`${origin}/workspaces/1/fixed-tasks/501`);
  await expect(page.getByRole("heading", { name: "任务 501", exact: true })).toBeFocused();
  await expect(page.getByText("结果未知", { exact: true })).toHaveCount(2);
  await expect(page.getByText("终端已解除接入", { exact: true })).toBeVisible();
  await expect(
    page.locator(`time[datetime="${unknownTask.execution.startedAt}"]`),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /重发|重新执行/ })).toHaveCount(
    0,
  );

  const recoveredAt = "2026-11-05T08:01:00.000Z";
  recoverTerminal(recoveredAt);
  await button("返回任务列表").click();
  await expect(page).toHaveURL(`${origin}/workspaces/1/fixed-tasks`);
  await page.getByRole("link", { name: "终端", exact: true }).click();
  await expect(card("102").getByText("在线", { exact: true })).toBeVisible();
  await card("102").getByRole("button", { name: "详情" }).click();
  await expect(card("102").locator(`time[datetime="${recoveredAt}"]`)).toBeVisible();
  await expect(card("102")).not.toContainText("运行情况待确认");
  await loadAffected("102");
  await affected.getByRole("link", { name: "任务 501" }).click();
  await expect(page.getByText("结果未知", { exact: true })).toHaveCount(2);
  assert.deepEqual(detailReads, ["501", "501"]);

  denyTask = true;
  await button("刷新任务详情").click();
  await expect(page.getByRole("alert")).toHaveText("当前无法查看此任务。");
  await expect(page.getByText("结果未知", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "任务 501", exact: true }),
  ).toHaveCount(0);

  denyTask = false;
  await page.goto(`${origin}/workspaces/1/fixed-tasks/501`);
  await expect(page.getByText("结果未知", { exact: true })).toHaveCount(2);
  await page.goto(`${origin}/workspaces/99/fixed-tasks/501`);
  await expect(page.getByRole("alert")).toHaveText("当前无法查看此任务。");
  await expect(page.getByText("结果未知", { exact: true })).toHaveCount(0);
  assert.deepEqual(detailReads, ["501", "501", "501", "501"]);
  await page.goto(`${origin}/workspaces/1/fixed-tasks/503`);
  await expect(page.getByText("等待终端：终端已暂停", { exact: true })).toBeVisible();
  assert.equal(detailReads.at(-1), "503");
}
