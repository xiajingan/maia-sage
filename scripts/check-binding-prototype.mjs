// US-011 设计评审。浏览器打开静态合成原型，检查发起页与企微应用内表单。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";

const appControls = {
  focus_account_binding_code: "绑定码",
  enter_account_binding_code: "绑定码",
  submit_account_binding_code: "提交",
};
if (process.env.CELT_BINDING_CONFIG) {
  const config = JSON.parse(
    await readFile(process.env.CELT_BINDING_CONFIG, "utf8"),
  );
  assert.equal(config.name, "wecom.bind_workbench_account");
  for (const [id, label] of Object.entries(appControls)) {
    assert.deepEqual(
      config.steps.filter((step) => step.id === id).map((step) => step.label),
      [label],
      id,
    );
  }
}

const browser = await chromium.launch({
  channel: "chrome",
  executablePath: process.env.SAGE_CHROME,
});
try {
  const page = await browser.newPage();
  const errors = [];
  const externalRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (/^https?:/.test(request.url())) externalRequests.push(request.url());
  });
  const url = new URL("../docs/prototypes/terminals.html", import.meta.url)
    .href;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const status = page
    .getByRole("region", { name: "前台电脑 · 企微账号绑定" })
    .getByRole("status");
  const code = page.getByRole("textbox", {
    name: appControls.enter_account_binding_code,
    exact: true,
  });
  const submit = button(appControls.submit_account_binding_code);
  const source = page.getByRole("combobox", { name: "演示数据来源" });

  await page.goto(url);
  await button("绑定企微账号").click();
  await expect(page.getByText("请在手机企业微信中选择「青禾科技」后扫码。")).toBeVisible();
  await button("打开账号页（其他企业）").click();
  await expect(page.getByText("当前企微企业「明川科技」")).toBeVisible();
  await button("模拟 Celt 填码").click();
  await submit.click();
  await expect(status).toHaveText("本轮需绑定「青禾科技」，请使用该企业的企微账号重新扫码。");
  await expect(page.getByText("本轮需绑定「青禾科技」，请在 Sage 重新发起绑定")).toBeVisible();
  await expect(page.getByRole("img", { name: /示例登录二维码/ })).toBeHidden();

  async function openForm() {
    await button("打开账号页（未绑定）").click();
    await expect(page.getByRole("heading", { name: "账号绑定", exact: true })).toBeVisible();
    await expect(code).toHaveCount(1);
    await expect(code).toHaveAccessibleName(appControls.focus_account_binding_code);
    await expect(submit).toHaveCount(1);
    await expect(submit).toHaveAccessibleName(appControls.submit_account_binding_code);
    await expect(code).toBeFocused();
  }

  {
    await page.goto(url);
    await button("绑定企微账号").click();
    await expect(status).toHaveText("等待扫码及服务端确认绑定。");
    await button("打开账号页（已绑定）").click();
    await expect(page.getByText("已绑定企微账号", { exact: true })).toBeVisible();
    await expect(code).toBeHidden();
    await button("重新登录验证").click();
    await expect(code).toBeFocused();
    await button("模拟 Celt 填码").click();
    await button("重新认证").click();
    await expect(code).toHaveValue("");
    await button("模拟 Celt 填码").click();
    await submit.click();
    await expect(page.getByText("企微重新登录已核验。", { exact: true })).toBeVisible();
    await expect(code).toBeHidden();
    await openForm();
    await button("模拟 Celt 填码").click();
    const oldCode = await code.inputValue();

    await button("重新扫码").click();
    await openForm();
    await code.fill(oldCode);
    await submit.click();
    await expect(
      page.getByText("本轮无法绑定，请核对有效绑定码。"),
    ).toBeVisible();
    await button("送达演示结果").click();
    await expect(status).toHaveText("等待扫码及服务端确认绑定。");

    await button("模拟 Celt 填码").click();
    assert.notEqual(await code.inputValue(), oldCode);
    await submit.click();
    await expect(page.getByText("已提交，等待服务端核验。")).toBeVisible();
    await expect(status).toHaveText("等待扫码及服务端确认绑定。");
    for (const scenario of ["contact", "other", "previous"]) {
      await source.selectOption(scenario);
      await button("送达演示结果").click();
      await expect(status).toHaveText("等待扫码及服务端确认绑定。");
    }
    await source.selectOption("current");
    await button("送达演示结果").click();
    await expect(status).toHaveText("已绑定：孙八 · 青禾科技");
    await expect(
      page.getByRole("img", { name: /示例登录二维码/ }),
    ).toBeHidden();
    await expect(code).toBeHidden();
    await expect(page.getByText("已绑定企微账号", { exact: true })).toBeVisible();
    // TC-SAGE-006 — the confirmed binding opens its account state view.
    await button("查看账号状态").click();
    await expect(page.getByRole("heading", { name: "企微账号状态" })).toBeFocused();
    await expect(page.getByRole("region", { name: "下一步" })).toContainText(
      "可刷新状态。如需重新绑定，请在「终端」解除绑定后发起绑定。",
    );
    await button("返回终端").click();
    await expect(page.getByRole("heading", { name: "终端", exact: true })).toBeVisible();
    assert.equal(page.url(), url);
  }
  await page.goto(url);
  await page.getByRole("combobox", { name: "预览状态" }).selectOption("binding-signed-in");
  await button("绑定企微账号").click();
  await expect(button("返回终端")).toBeFocused();
  await expect(page.getByRole("img", { name: /示例登录二维码/ })).toBeHidden();
  await button("返回终端").click();
  await expect(button("绑定企微账号")).toBeFocused();
  await button("绑定企微账号").click();
  await button("重新发起绑定").click();
  await expect(page.getByRole("img", { name: /示例登录二维码/ })).toBeVisible();
  await openForm();
  await button("模拟 Celt 填码").click();
  await submit.click();
  await button("送达演示结果").click();
  const more = page.locator("#terminal-more-101");
  await more.click();
  await button("解绑企微账号").click();
  const unbind = page.getByRole("dialog", { name: "解绑企微账号" });
  await expect(unbind).toContainText("Celt 将继续接入");
  await unbind.getByRole("button", { name: "确认解绑" }).click();
  await expect(button("绑定企微账号")).toBeVisible();

  await page.getByRole("combobox", { name: "预览状态" }).selectOption("binding-relogin");
  await button("重新登录企微").click();
  const relogin = page.getByRole("region", { name: "前台电脑 · 重新登录企微" });
  await expect(relogin).toContainText("原绑定企业 · 青禾科技 · 孙八");
  await button("打开账号页（已绑定）").click();
  await button("重新登录验证").click();
  await button("模拟 Celt 填码").click();
  await submit.click();
  await button("送达演示结果").click();
  await expect(relogin.getByRole("status")).toHaveText("已重新登录原绑定企微账号");
  await expect(page.locator('[data-terminal-id="101"]').getByText("已绑定", { exact: true })).toBeVisible();

  await page.getByRole("combobox", { name: "预览状态" }).selectOption("binding-reverify");
  await button("再次核验").click();
  const verify = page.getByRole("region", { name: "前台电脑 · 再次核验企微登录" });
  await expect(verify.getByRole("status")).toHaveText("正在核验当前登录的企微账号。");
  await expect(verify.getByRole("img")).toHaveCount(0);
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  console.log(
    "企微账号页、待扫码状态提示、独立解绑和本轮结果同步均通过。",
  );
} finally {
  await browser.close();
}
