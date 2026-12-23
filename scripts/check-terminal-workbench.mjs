import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { openTerminalMenu, terminalMore } from "./terminal-browser-controls.mjs";

// TC-SAGE-008
export async function checkTerminalWorkbench({ page, sample, readiness, setTerminals }) {
  async function capture(name) {
    if (!process.env.SAGE_SCREENSHOTS) return;
    await mkdir(process.env.SAGE_SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: join(process.env.SAGE_SCREENSHOTS, name), animations: "disabled" });
  }
  const row = (id) => page.locator(`[data-terminal-id="${id}"]`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const refresh = () => button("刷新终端").click();
  const order = () => page.locator("[data-terminal-id]").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-terminal-id")),
  );
  const first = {
    ...sample, hostname: "前台电脑", readiness,
    resolution: { width: 1920, height: 1080, observedAt: readiness.runtime.observedAt },
  };
  const second = { ...sample, terminalId: "102", hostname: "财务电脑", readiness };
  const third = { ...sample, terminalId: "103", hostname: "会议室电脑", readiness };

  await page.setViewportSize({ width: 1440, height: 900 });
  setTerminals([first, second, third]);
  await refresh();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("终端");
  await expect(page.getByRole("complementary")).toContainText("个人工作空间");
  await expect(page.getByRole("group", { name: "终端搜索与筛选" }).getByRole("button", { name: "添加终端" })).toBeInViewport();
  await expect(page.getByRole("heading", { name: "已接入终端" })).toHaveCount(0);
  await expect(page.locator(".topbar")).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await expect(button("添加终端")).toHaveCSS("background-color", "rgb(64, 106, 55)");
  await expect(page.locator(".brand")).toHaveText("Maia");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "29.6px");
  for (const terminal of [first, second]) {
    await expect(row(terminal.terminalId).getByRole("heading", { name: terminal.hostname })).toBeInViewport();
    await expect(row(terminal.terminalId).getByText("在线", { exact: true })).toBeInViewport();
    await expect(row(terminal.terminalId).getByText("运行检查通过", { exact: true })).toBeInViewport();
    assert((await row(terminal.terminalId).boundingBox()).height >= 68);
  }
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const frame = await page.evaluate(() => {
      const topbar = document.querySelector(".topbar");
      const sidebar = document.querySelector(".workspace-sidebar");
      const header = topbar.getBoundingClientRect();
      const rail = sidebar.getBoundingClientRect();
      return {
        topbarLeft: header.left,
        railLeft: rail.left,
        railTop: rail.top,
        topbarBottom: header.bottom,
        railBottom: rail.bottom,
        sharedSurface: globalThis.getComputedStyle(topbar).backgroundColor ===
          globalThis.getComputedStyle(sidebar).backgroundColor,
        contrastsWithPage: globalThis.getComputedStyle(sidebar).backgroundColor !==
          globalThis.getComputedStyle(document.body).backgroundColor,
      };
    });
    assert.equal(frame.topbarLeft, 0);
    assert.equal(frame.railLeft, 0);
    assert.equal(frame.railTop, frame.topbarBottom);
    assert.equal(frame.railBottom, 900);
    assert(!frame.sharedSurface && frame.contrastsWithPage);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(row("101")).not.toContainText(/可执行|已就绪|终端 ID|1920 × 1080|Celt 版本/);
  const detail = row("101").getByRole("button", { name: "详情" });
  const queuePath = "**/api/mint/v1/terminals/*/task-queue";
  let queue = { current: { taskId: "501", executionId: "701", stage: "preparing" }, waitingCount: 2 };
  await page.route(queuePath, route => {
    assert.equal(route.request().headers().authorization, "Bearer browser-fixture");
    return queue ? route.fulfill({ json: queue }) : route.fulfill({ status: 503 });
  });
  await detail.click();
  const queueFacts = row("101").getByRole("region", { name: "任务队列" });
  await expect(queueFacts).toContainText("任务 501");
  await expect(queueFacts.getByText("2", { exact: true })).toBeVisible();
  queue = { current: { taskId: "502", executionId: "702", stage: "running" }, waitingCount: 1 };
  await refresh();
  await expect(queueFacts).toContainText("任务 502");
  await expect(queueFacts.getByText("1", { exact: true })).toBeVisible();
  queue = { current: null, waitingCount: 0 };
  await refresh();
  await expect(queueFacts).toContainText("暂无可见执行");
  await expect(queueFacts.getByText("0", { exact: true })).toBeVisible();
  queue = undefined;
  await refresh();
  await expect(queueFacts).toContainText("暂时无法核实");
  await expect(queueFacts.getByText("0", { exact: true })).toHaveCount(0);
  queue = { current: null, waitingCount: 0 };
  await expect(detail).toHaveAttribute("aria-expanded", "true");
  const selected = row("101").locator(".resource-row");
  await expect(selected).toHaveCSS("background-color", "rgb(237, 244, 230)");
  await expect(selected).toHaveCSS("border-inline-start-color", "rgb(64, 106, 55)");
  const runtime = row("101").getByText("运行检查通过", { exact: true });
  await expect(runtime).toHaveCount(2);
  for (const field of await runtime.all()) {
    await expect(field).toHaveCSS("color", "rgb(22, 99, 93)");
  }
  await expect(row("101").getByText("1920 × 1080")).toBeVisible();
  await expect(row("101").getByText("Celt 版本", { exact: true })).toBeVisible();
  await capture("terminal-desktop-detail.png");
  await expect(row("101").getByText("101", { exact: true })).toBeVisible();
  await detail.click();

  // A personal terminal can be renamed without changing its reported device name.
  const owned = { ...first, access: { state: "registered", version: 1, allowedActions: ["pause", "revoke"] } };
  let saves = 0;
  const renamePath = "**/api/mud/v1/terminals/101/display-name";
  await page.route(renamePath, (request) => {
    saves++;
    assert.equal(request.request().method(), "PUT");
    assert.deepEqual(request.request().postDataJSON(), { displayName: "前台值班电脑" });
    setTerminals([{ ...owned, displayName: "前台值班电脑" }, second, third]);
    return request.fulfill({ json: { terminalId: "101", displayName: "前台值班电脑" } });
  });
  setTerminals([owned, second, third]);
  await refresh();
  const ownerMenu = await openTerminalMenu(page, row("101"), true);
  await ownerMenu.getByRole("menuitem", { name: "重命名", exact: true }).click();
  const renameDialog = page.getByRole("dialog", { name: "重命名终端" });
  const field = renameDialog.getByRole("textbox", { name: "终端名称" });
  await expect(field).toBeFocused();
  await field.fill(" ");
  await expect(renameDialog.getByRole("button", { name: "保存名称" })).toBeDisabled();
  await field.fill("  前台值班电脑  ");
  await renameDialog.getByRole("button", { name: "保存名称" }).click();
  await expect(renameDialog).toHaveCount(0);
  await expect(terminalMore(row("101"))).toBeFocused();
  await expect(row("101").getByRole("heading", { name: "前台值班电脑" })).toBeVisible();
  await expect(button("刷新终端")).toBeEnabled();
  await refresh();
  await expect(row("101").getByRole("heading", { name: "前台值班电脑" })).toBeVisible();
  await detail.click();
  await expect(row("101").getByText("Windows 设备名", { exact: true })).toBeVisible();
  await expect(row("101").getByText("前台电脑", { exact: true })).toBeVisible();
  await detail.click();
  const unownedMenu = await openTerminalMenu(page, row("102"));
  await expect(unownedMenu.getByRole("menuitem", { name: "重命名", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  assert.equal(saves, 1);
  await page.unroute(renamePath);

  const blocked = { ...first, readiness: { ...readiness, runtime: {
    ...readiness.runtime, state: "failed", reason: "wecom_unavailable",
  } }, eligible: false };
  const currentRow = row("102").getByRole("button", { name: "详情" });
  await currentRow.click();
  setTerminals([blocked, second, third]);
  await refresh();
  await expect(row("101").getByText("在线", { exact: true })).toBeVisible();
  await expect(row("101").getByText("企业微信未打开", { exact: true })).toBeVisible();
  await expect(row("101").getByText("可刷新状态。需要绑定时，请从终端列表发起，Celt 会打开企业微信。", { exact: true })).toBeVisible();
  await expect(currentRow).toHaveAttribute("aria-expanded", "true");
  assert.deepEqual(await order(), ["101", "102", "103"]);
  await button("需处理").click();
  await expect(button("需处理")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText("当前页 1 台需处理");
  assert.deepEqual(await order(), ["101"]);
  await button("清除筛选").click();
  await expect(button("需处理")).toBeFocused();
  assert.deepEqual(await order(), ["101", "102", "103"]);
  await expect(currentRow).toHaveAttribute("aria-expanded", "true");

  const longName = "WindowsTerminal".repeat(4);
  const longReason = "revokeReason".repeat(20);
  setTerminals([blocked, {
    ...second, hostname: longName, access: {
      state: "revoked", version: 2, allowedActions: [],
      revocation: { reason: longReason, operatorUserId: "2", changedAt: sample.lastSeenAt },
    },
  }]);
  await page.setViewportSize({ width: 375, height: 812 });
  await refresh();
  const narrowNav = page.getByRole("navigation", { name: "工作空间" });
  assert(await narrowNav.getByRole("link").evaluateAll((links) => links.every((link) =>
    link.getBoundingClientRect().height >= 44,
  )));
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "26px");
  await expect(narrowNav.getByRole("link", { name: "终端", exact: true }))
    .toHaveAttribute("aria-current", "page");
  await expect(row("102").getByRole("heading", { name: longName })).toBeVisible();
  await expect(row("102").getByText(longReason, { exact: true })).toBeVisible();
  await expect(row("102").getByText("已解除接入", { exact: true }).first()).toBeVisible();
  await expect(row("102").getByRole("button", { name: "绑定企微账号" })).toHaveCount(0);
  assert((await terminalMore(row("102")).boundingBox()).height >= 44);
  await row("102").getByRole("heading", { name: longName }).scrollIntoViewIfNeeded();
  await capture("terminal-mobile-long.png");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(row("102").getByRole("heading", { name: longName })).toBeVisible();
  await expect(row("102").getByText(longReason, { exact: true })).toBeVisible();
  const menu = await openTerminalMenu(page, row("102"), true);
  await expect(menu).toBeFocused();
  assert(await menu.evaluate((element) => {
    const nonce = document.querySelector('meta[property="csp-nonce"]')?.nonce;
    const themeStyles = [...document.querySelectorAll("style[data-primevue-style-id]")];
    return Boolean(nonce) && themeStyles.length > 0 &&
      themeStyles.every((style) => style.nonce === nonce) &&
      globalThis.getComputedStyle(element.parentElement).backgroundColor !== "rgba(0, 0, 0, 0)";
  }));
  await expect(menu.getByRole("menuitem", { name: "查看受影响任务" })).toBeVisible();
  const overflow = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    elements: [...document.querySelectorAll("body *")].filter((element) =>
      element.getBoundingClientRect().right > innerWidth,
    ).slice(0, 5).map((element) => [element.className, element.getBoundingClientRect().toJSON()]),
  }));
  assert(overflow.document <= overflow.viewport, JSON.stringify(overflow));
  await capture("terminal-menu-200.png");
  await page.unroute(queuePath);
  await page.keyboard.press("Escape");
  await expect(terminalMore(row("102"))).toBeFocused();
  assert(await terminalMore(row("102")).evaluate((node) => globalThis.getComputedStyle(node).outlineStyle !== "none"));
  await page.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });
}
