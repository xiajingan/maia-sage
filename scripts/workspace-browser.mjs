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
    const toggle = nav.getByRole("button", { name: /工作环境/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(link("执行模板")).toHaveCount(0);
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await link("执行资源").click();
    await opened("执行资源");
    await page.goBack();
    await opened("执行动作");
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
    for (const width of [original.width, 360, 320]) {
      await page.setViewportSize({ width, height: original.height });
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
