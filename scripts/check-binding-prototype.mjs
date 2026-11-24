// US-011 设计评审。浏览器打开静态合成原型，检查发起页与企微应用内表单。
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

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
  const code = page.getByRole("textbox", { name: "本轮绑定码" });
  const source = page.getByRole("combobox", { name: "演示数据来源" });

  async function openForm(entry) {
    await button(entry).click();
    await page.getByText("配置", { exact: true }).click();
    await button("账号绑定").click();
    await expect(code).toBeFocused();
  }

  for (const entry of ["打开应用登录页", "打开应用主页（林青已登录）"]) {
    await page.goto(url);
    await button("绑定企微账号").click();
    await expect(status).toHaveText("等待扫码及服务端确认绑定。");
    await openForm(entry);
    await button("模拟 Celt 填码").click();
    const oldCode = await code.inputValue();

    await button("重新扫码").click();
    await openForm(entry);
    await code.fill(oldCode);
    await button("提交绑定码").click();
    await expect(
      page.getByText("本轮无法绑定，请核对有效绑定码。"),
    ).toBeVisible();
    await button("送达演示结果").click();
    await expect(status).toHaveText("等待扫码及服务端确认绑定。");

    await button("模拟 Celt 填码").click();
    assert.notEqual(await code.inputValue(), oldCode);
    await button("提交绑定码").click();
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
    await button("提交绑定码").click();
    await expect(page.getByText("该码的原操作已绑定。")).toBeVisible();
    assert.equal(page.url(), url);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  console.log(
    "两个配置入口均通过。旧码、同名成员、其他终端、旧轮次及仅提交均未显示成功，本轮确认自动更新原页。",
  );
} finally {
  await browser.close();
}
