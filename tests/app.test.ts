import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, test } from "vitest";
import { createMudApi } from "../src/api/mud";
import App from "../src/App.vue";
import { ApiFailure, createSessionController } from "../src/auth/session";
// TC-SAGE-001
test("已认证的读取错误页显示退出操作", async () => {
  const controller = createSessionController({
    oidc: {
      signIn: async () => {},
      callback: async () => ({
        expiresAt: Date.now() + 300_000,
        accessToken: "test-access",
        idToken: "test-id",
        subject: "2",
      }),
      clear: () => {},
    },
    api: {
      ...createMudApi("https://localhost"),
      session: async () => {
        throw new ApiFailure(503);
      },
      members: async () => ({ items: [], nextCursor: null }),
      logout: async () => {},
    },
  });
  await controller.callback("callback");
  const html = await renderToString(createSSRApp(App, { controller }));
  expect(html).toContain("暂时无法进入工作空间");
  expect(html).toContain("退出登录");
});
// TC-SAGE-001
test("退出待响应页允许重新登录并使旧退出结果失效", async () => {
  let resolve!: () => void;
  const controller = createSessionController({
    oidc: {
      signIn: async () => {},
      callback: async () => ({
        expiresAt: Date.now() + 300_000,
        accessToken: "test-access",
        idToken: "test-id",
        subject: "2",
      }),
      clear: () => {},
    },
    api: {
      ...createMudApi("https://localhost"),
      session: async () => {
        throw new ApiFailure(503);
      },
      members: async () => ({ items: [], nextCursor: null }),
      logout: () =>
        new Promise((r) => {
          resolve = r;
        }),
    },
  });
  await controller.callback("callback");
  const leaving = controller.logout();
  const html = await renderToString(createSSRApp(App, { controller }));
  expect(html).toContain("正在核实原会话已撤销");
  expect(html).toContain("重新登录");
  await controller.signIn();
  resolve();
  await leaving;
  expect(controller.state.phase).toBe("authenticating");
});

// TC-SAGE-011
test("执行编排与工作环境分组，系统目录和个人资产独立导航", async () => {
  const api = createMudApi("https://localhost");
  const controller = createSessionController({
    oidc: {
      signIn: async () => {},
      clear: () => {},
      callback: async () => ({
        expiresAt: Date.now() + 300000,
        accessToken: "test",
        idToken: "id",
        subject: "2",
      }),
    },
    api: {
      ...api,
      session: async () => ({
        rootWorkspace: { id: "1", name: "个人空间" },
        user: { id: "2", loginName: "operator" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      }),
      members: async () => ({ items: [], nextCursor: null }),
    },
  });
  await controller.callback("callback");
  const html = await renderToString(createSSRApp(App, { controller, api }));
  expect(html).toMatch(/执行编排.*执行模板.*执行动作.*执行资源.*工作环境.*应用授权.*可用组件.*可用接口.*可用操作/s);
  expect(html).toContain('aria-controls="authoring-options"');
  expect(html).toContain('id="authoring-options"');
  expect(html).toContain('href="/workspaces/1/automation/components"');
  expect(html).toContain('href="/workspaces/1/automation/apis"');
  expect(html).toContain('aria-controls="environment-options"');
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('id="environment-options"');
  expect(html).toContain('href="/workspaces/1/automation/actions"');
  expect(html).not.toMatch(/工作插件|\/plugins|\/plugin-/);
});
