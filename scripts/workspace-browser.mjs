import assert from "node:assert/strict";
import { expect } from "@playwright/test";

// TC-SAGE-011. Start outside automation so a deferred chunk would be observable.
export async function checkWorkspaceNavigation(page, origin) {
  await page.goto(origin + "/");
  const nav = page.getByRole("navigation", { name: "工作空间" });
  const link = (name) => nav.getByRole("link", { name, exact: true });
  await expect(link("空间概览")).toHaveAttribute("aria-current", "page");
  const boot = await page.evaluate(() => globalThis.performance.timeOrigin);
  const extraLoads = [];
  let lists = 0;
  const record = (request) => {
    const path = new URL(request.url()).pathname;
    if (
      ["document", "script"].includes(request.resourceType()) ||
      /\.js$|\/session$/.test(path)
    )
      extraLoads.push(path);
    if (path.endsWith("/automation-assets")) lists++;
  };
  page.on("request", record);
  try {
    const opened = async (name) => {
      await expect(link(name)).toHaveAttribute("aria-current", "page");
      await expect(
        page.getByRole("region", { name, exact: true }),
      ).toBeVisible();
    };
    await link("执行动作").click();
    await opened("执行动作");
    assert.deepEqual(extraLoads, []);
    await expect(link("执行编排")).toHaveAttribute("aria-current", "location");
    await expect(link("工作环境")).not.toHaveAttribute("aria-current");
    const toggle = nav.getByRole("button", { name: /执行编排/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(link("执行模板")).toHaveCount(0);
    await expect(link("可用组件")).toBeVisible();
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await link("可用组件").click();
    await opened("可用组件");
    await expect(link("工作环境")).toHaveAttribute("aria-current", "location");
    await expect(link("执行编排")).not.toHaveAttribute("aria-current");
    const catalog = page.getByRole("table", { name: "可用组件列表" });
    await expect(catalog).toContainText("信息展示");
    await expect(catalog).toContainText("固定文案");
    await page.getByRole("searchbox", { name: "搜索可用组件" }).fill("复选框");
    await expect(catalog.getByRole("rowheader")).toHaveCount(1);
    await link("可用接口").click();
    await opened("可用接口");
    await expect(page).toHaveURL(origin + "/workspaces/1/automation/apis");
    const apis = page.getByRole("table", { name: "可用接口列表" });
    await expect(apis).toContainText("提交跟进记录");
    await expect(apis).toContainText("账号绑定专用");
    await expect(apis.getByRole("button")).toHaveCount(0);
    assert.equal(lists, 1);
    const size = page.viewportSize();
    await page.setViewportSize({ width: 320, height: size.height });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize(size);
    await page.route("**/execution-templates/authoring-catalog?*", route =>
      route.fulfill({ status: 403, json: { code: "FORBIDDEN" } }), { times: 1 });
    await page.getByRole("button", { name: "刷新", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("无权查看");
    await expect(apis).toHaveCount(0);
    await nav.getByRole("button", { name: "收起工作环境" }).click();
    await expect(link("可用接口")).toHaveCount(0);
    await link("执行资源").click();
    await opened("执行资源");
    await page.goBack();
    await opened("可用接口");
    await page.goBack();
    await opened("可用组件");
    await page.goBack();
    await opened("执行动作");
    await page.goForward();
    await opened("可用组件");
    await page.goForward();
    await opened("可用接口");
    await page.goForward();
    await opened("执行资源");
    await link("执行模板").click();
    await opened("执行模板");
    assert.equal(lists, 5);
    assert.deepEqual(extraLoads, []);
    assert.equal(
      await page.evaluate(() => globalThis.performance.timeOrigin),
      boot,
    );
  } finally {
    page.off("request", record);
  }
}

// TC-SAGE-016. A long component list should scroll inside the bezel.
export async function checkPhone(page, layout) {
  const original = page.viewportSize();
  try {
    for (const width of [original.width, 1089, 1088, 360, 320]) {
      await page.setViewportSize({ width, height: original.height });
      const config = page.getByRole("region", { name: "模板配置" });
      await expect(config.getByLabel("主动作", { exact: true })).toBeVisible();
      const panel = await config.boundingBox();
      const stage = await layout.boundingBox();
      assert(panel && stage);
      if (width > 1088) {
        const fields = await page.locator(".properties-panel").boundingBox();
        assert(fields && panel.x >= stage.x + stage.width);
        assert(panel.x === fields.x && panel.y + panel.height <= fields.y);
        assert(Math.abs(stage.y - panel.y) < 1);
      } else {
        assert(panel.y + panel.height <= stage.y);
      }
      const phone = layout.locator(".phone");
      const bounds = await phone.boundingBox();
      assert(
        bounds && Math.abs(bounds.height - (bounds.width * 844) / 390) < 1,
        "手机预览框应保持 390 × 844 比例 " + JSON.stringify(bounds),
      );
      assert(bounds.x >= 0 && bounds.x + bounds.width <= width);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert(
        await phone
          .locator(".screen")
          .evaluate((node) => node.scrollWidth <= node.clientWidth),
      );
    }
  } finally {
    await page.setViewportSize(original);
  }
}

// TC-SAGE-011, TC-SAGE-016. Hold the list API after leaving a child page.
// The previous rows must remain usable until the replacement or a denial arrives.
export async function checkListReturns(page, origin, template, task) {
  const boot = await page.evaluate(() => globalThis.performance.timeOrigin);
  const loads = [];
  const track = (request) => {
    if (
      ["document", "script"].includes(request.resourceType()) ||
      request.url().endsWith("/session")
    )
      loads.push(request.url());
  };
  const link = (name) => page.getByRole("link", { name, exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const nav = page.getByRole("navigation", { name: "工作空间" });
  const cases = [
    ["back", () => page.goBack()],
    [
      "button",
      (name) => button("返回" + (name === "任务" ? "任务列表" : name)).click(),
    ],
    ["sidebar", (name) => nav.getByRole("link", { name, exact: true }).click()],
  ];
  const assetsPath = "**/api/mud/v1/automation-assets?*";
  const tasksPath = "**/api/mint/v1/execution-tasks*";
  const rows = Array.from({ length: 20 }, (_, i) => ({
    ...template,
    id: String(700 + i),
    name: "临时模板 " + i,
    preset: undefined,
    canManage: true,
    system: false,
    hasDraft: true,
    publishedDefinition: template.definition,
    definition: { ...template.definition, name: "临时模板 " + i },
  }));
  let hold;
  const routeList = async (route) => {
    const assets = route.request().url().includes("/automation-assets");
    const pending = hold;
    if (pending) {
      pending.started = true;
      const status = await pending.release.promise;
      if (status === 403)
        return route.fulfill({ status, json: { code: "FORBIDDEN" } });
    }
    return route.fulfill({
      json: { items: assets ? [template, ...rows] : [task] },
    });
  };
  const pause = () => {
    hold = { release: Promise.withResolvers() };
  };
  const resume = (status) => {
    hold?.release.resolve(status);
    hold = undefined;
  };
  const check = async (name, target, leave, last) => {
    pause();
    await leave(name);
    if (name === "执行模板") {
      await expect(page.getByRole("dialog")).toContainText(
        /已保存的草稿不受影响/,
      );
      await button("放弃并离开").click();
    }
    await expect(page).toHaveURL(
      origin +
        "/workspaces/1/" +
        (name === "任务" ? "tasks" : "automation/templates"),
    );
    await expect.poll(() => !!hold?.started, { timeout: 3000 }).toBe(true);
    const row = name === "任务" ? link(task.templateName) : target;
    await expect(target).toBeFocused({ timeout: 1500 });
    await expect(row).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("正在读取" + name);
    assert.deepEqual(loads, []);
    assert.equal(
      await page.evaluate(() => globalThis.performance.timeOrigin),
      boot,
    );
    resume(last ? 403 : 200);
    if (last) {
      await expect(page.getByRole("alert")).toContainText(/无权查看|无法查看/);
      await expect(row).toHaveCount(0);
    } else
      await expect(button(name === "任务" ? "刷新进度" : "刷新")).toBeEnabled();
  };
  page.on("request", track);
  await page.route(assetsPath, routeList);
  await page.route(tasksPath, routeList);
  try {
    await button("刷新").click();
    const filter = page.getByRole("searchbox", { name: "搜索执行模板" });
    await filter.fill("临时模板");
    const source = link("临时模板 17");
    for (const [kind, leave] of cases) {
      await expect(page.getByRole("row").filter({ has: source })).toContainText("我的草稿");
      await source.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const scroll = await page.evaluate(() => globalThis.scrollY);
      assert(scroll > 0);
      await source.click();
      await expect(button("修改模板名称")).toContainText("临时模板 17");
      await button("修改模板名称").click();
      const input = page.getByLabel("模板名称", { exact: true });
      await input.fill("本次未保存的名字");
      await input.press("Enter");
      await expect(button("修改模板名称")).toContainText("本次未保存的名字");
      await check("执行模板", source, leave, kind === "sidebar");
      if (kind !== "sidebar") {
        await expect(filter).toHaveValue("临时模板");
        await expect
          .poll(() => page.evaluate(() => globalThis.scrollY))
          .toBe(scroll);
      }
    }
    await link("任务").click();
    for (const [kind, leave] of cases) {
      await expect(link(task.templateName)).toBeVisible();
      await button("创建任务").click();
      await expect(button("返回任务列表")).toBeVisible();
      await page.getByLabel("执行模板").selectOption(template.id);
      await page.getByLabel("消息正文").fill("未发送的内容");
      await check("任务", button("创建任务"), leave, kind === "sidebar");
    }
  } finally {
    resume(200);
    await page.unroute(assetsPath, routeList);
    await page.unroute(tasksPath, routeList);
    page.off("request", track);
  }
  await link("执行模板").click();
  await expect(button("新建模板")).toBeVisible();
}
