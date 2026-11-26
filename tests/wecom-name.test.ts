import { afterEach, expect, test, vi } from "vitest";
import { bindNames, type WecomSdk } from "../src/features/contacts/wecom-sdk";
import type { GetNameComponentConfigResponse } from "maia-mud-client";
export const config: GetNameComponentConfigResponse = {
  operationId: "50",
  instanceId: "20",
  pageKey: "instance_contacts",
  pageUrl: "https://localhost/workspaces/1/channel-app-instances/20/contacts",
  environment: "member",
  scopeVersion: "1",
  expiresAt: Date.now() + 60000,
  corpId: "synthetic-corp",
  agentId: "100",
  nonceStr: "synthetic",
  timestamp: 1900000000,
  corpSignature: "a".repeat(40),
  agentSignature: "b".repeat(40),
  references: [
    { contactId: "30", userId: "synthetic-userid", type: "userName" },
  ],
  nextCursor: null,
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function fixture() {
  const events: Record<string, (event?: unknown) => void> = {};
  let ready = () => {};
  const calls: string[] = [];
  const sdk: WecomSdk = {
    wx: {
      config: () => calls.push("config"),
      ready: (cb) => {
        ready = cb;
      },
      error: () => {},
      agentConfig: (input) => {
        calls.push("agentConfig");
        input.success();
      },
    },
    openData: () => ({
      bind: () => calls.push("bind"),
      on: (event, cb) => {
        events[event] = cb;
      },
      off: vi.fn(),
      checkSession: (input) => {
        calls.push("checkSession");
        input.success();
      },
    }),
  };
  const element = {
    isConnected: true,
    getAttribute: (key: string) =>
      ({
        openid: "synthetic-userid",
        type: "userName",
        corpid: "synthetic-corp",
      })[key],
    remove: vi.fn(),
  } as unknown as Element;
  vi.stubGlobal("location", { href: config.pageUrl });
  return { sdk, calls, events, element, ready: () => ready() };
}
// TC-SAGE-004
test("sdk_ready_is_not_real_name config完成后agentConfig，挂载后bind；update不宣称真名", async () => {
  const f = fixture();
  const abort = new AbortController();
  const statuses: string[] = [];
  const pending = bindNames(config, {
    sdk: f.sdk,
    elements: [f.element],
    signal: abort.signal,
    onStatus: (status) => statuses.push(status.stage),
  });
  await vi.waitFor(() => expect(f.calls).toEqual(["config"]));
  f.ready();
  expect(await pending).toEqual({ stage: "bound", realNameVerified: false });
  expect(f.calls).toEqual(["config", "agentConfig", "checkSession", "bind"]);
  f.events.update?.({ type: "update", detail: { element: f.element, hasData: true } });
  expect(statuses.at(-1)).toBe("update");
  abort.abort();
});

test("新版 Android 企微通过官方 SDK 核验应用签名并挂载姓名组件", async () => {
  vi.resetModules();
  const f = fixture();
  const nativeOpenData = {
    initJSSDK: vi.fn(),
    checkSession: ({ success }: { success: () => void }) => success(),
    bind: vi.fn(),
  };
  const bridge = vi.fn(
    (
      method: string,
      _params: unknown,
      callback: (result: { err_msg: string }) => void,
    ) => {
      if (method === "wwapp.initWwOpenData")
        nativeWindow.WWOpenData = nativeOpenData;
      callback({ err_msg: method + ":ok" });
    },
  );
  const nativeWindow = {
    WWOpenData: undefined as typeof nativeOpenData | undefined,
    WeixinSandBox: {},
    WeixinJSBridge: { invoke: bridge },
  };
  const append = vi.fn((script: { onload: () => void }) => script.onload());
  vi.stubGlobal("window", nativeWindow);
  vi.stubGlobal("document", {
    createElement: () => ({}),
    head: { append },
  });
  vi.stubGlobal("navigator", {
    userAgent: "Android MicroMessenger/8.0.1 wxwork/4.1.0",
    platform: "Linux armv8l",
  });
  const { bindNames } = await import("../src/features/contacts/wecom-sdk");
  const abort = new AbortController();
  await expect(
    bindNames(config, { elements: [f.element], signal: abort.signal }),
  ).resolves.toEqual({ stage: "bound", realNameVerified: false });
  expect(append).toHaveBeenCalledTimes(1);
  expect(append.mock.calls[0]?.[0]).toMatchObject({
    src: "https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js",
    referrerPolicy: "origin",
  });
  expect(bridge.mock.calls.map(([method]) => method)).toEqual([
    "agentConfig",
    "wwapp.initWwOpenData",
  ]);
  expect(bridge.mock.calls[0]?.[1]).toMatchObject({
    corpid: config.corpId,
    agentid: config.agentId,
    signature: config.agentSignature,
  });
  expect(nativeOpenData.initJSSDK).toHaveBeenCalledOnce();
  expect(nativeOpenData.bind).toHaveBeenCalledWith(f.element);
  abort.abort();
  const refreshedConfig = { ...config, agentSignature: "c".repeat(40) };
  const nextBinding = bindNames(refreshedConfig, {
    elements: [f.element],
    signal: new AbortController().signal,
  });
  await expect(nextBinding).resolves.toEqual({
    stage: "bound",
    realNameVerified: false,
  });
  await expect(bindNames({ ...refreshedConfig, instanceId: "999" }, {
    elements: [f.element],
    signal: new AbortController().signal,
  })).resolves.toMatchObject({ stage: "reload_required" });
  expect(bridge).toHaveBeenCalledTimes(2);
  expect(nativeOpenData.bind).toHaveBeenCalledTimes(2);
  const nextPage = { ...config, pageUrl: "https://sage.example.test/workspaces/1/accounts" };
  Object.assign(globalThis.location, { href: nextPage.pageUrl });
  await expect(bindNames(nextPage, {
    elements: [f.element],
    signal: new AbortController().signal,
  })).resolves.toMatchObject({ stage: "bound" });
  expect(bridge.mock.calls.map(([method]) => method)).toEqual([
    "agentConfig", "wwapp.initWwOpenData", "agentConfig",
  ]);
  expect(append).toHaveBeenCalledTimes(1);
});

test("component_expired_or_wrong_corp 过期或不匹配企业不得绑定", async () => {
  const f = fixture(),
    abort = new AbortController();
  expect(
    (
      await bindNames(
        { ...config, expiresAt: 1 },
        { sdk: f.sdk, elements: [f.element], signal: abort.signal },
      )
    ).stage,
  ).toBe("expired");
  expect(
    (
      await bindNames(
        { ...config, corpId: "wrong-corp" },
        { sdk: f.sdk, elements: [f.element], signal: abort.signal },
      )
    ).stage,
  ).toBe("invalid");
  expect(f.calls).toEqual([]);
});

test("部门组件只绑定本企业获签的 departmentName 引用", async () => {
  const f = fixture();
  const node = (openid: string, type: string) => ({
    isConnected: true,
    getAttribute: (key: string) => ({
      openid,
      type,
      corpid: config.corpId,
    })[key],
    remove: vi.fn(),
  }) as unknown as Element;
  const input = {
    ...config,
    environment: "web" as const,
    departmentReferences: [
      { departmentId: "17", type: "departmentName" as const },
    ],
    directoryVersion: "9",
  };
  const abort = new AbortController();
  const options = { signal: abort.signal, sdk: f.sdk };
  for (const element of [
    node("18", "departmentName"),
    node(config.references[0]!.userId, "departmentName"),
    node("17", "userName"),
  ])
    expect((await bindNames(input, { ...options, elements: [element] })).stage)
      .toBe("invalid");
  expect(f.calls).toEqual([]);
  const department = node("17", "departmentName");
  expect((await bindNames(input, {
    ...options, elements: [department, f.element],
  })).stage).toBe("bound");
  expect(f.calls).toEqual(["agentConfig", "checkSession", "bind", "bind"]);
  abort.abort();
});

test("普通 Web 跳过 config，全局 error 清理并解绑事件", async () => {
  const f = fixture(),
    abort = new AbortController(),
    stages: string[] = [];
  const status = await bindNames(
    { ...config, environment: "web" },
    {
      sdk: f.sdk,
      elements: [f.element],
      signal: abort.signal,
      onStatus: (s) => stages.push(s.stage),
    },
  );
  expect(status.realNameVerified).toBe(false);
  expect(f.calls).toEqual(["agentConfig", "checkSession", "bind"]);
  f.events.error?.();
  expect(stages.at(-1)).toBe("error");
  expect(f.element.remove).toHaveBeenCalled();
  f.events.update?.();
  expect(stages.at(-1)).toBe("error");
  abort.abort();
});

// TC-SAGE-004
test("官方节点事件只影响本次绑定的元素，缺数据不会清空其他姓名", async () => {
  const f = fixture();
  const abort = new AbortController();
  const other = { ...f.element, remove: vi.fn() };
  const unrelated = { ...f.element };
  const failed = vi.fn();
  const unmount = vi.fn();
  const onStatus = vi.fn();
  await bindNames({ ...config, environment: "web" }, {
    sdk: f.sdk,
    elements: [f.element, other],
    signal: abort.signal,
    onElementFailure: failed,
    onStatus,
    unmount,
  });
  f.events.error?.({ type: "error", detail: { element: unrelated } });
  f.events.update?.({ type: "update", detail: { el: unrelated, hasData: true } });
  expect(onStatus.mock.lastCall?.[0].stage).toBe("bound");
  expect(failed).not.toHaveBeenCalled();
  expect(unmount).not.toHaveBeenCalled();

  f.events.error?.({ type: "error", detail: { element: f.element } });
  f.events.update?.({ type: "update", detail: { element: f.element, hasData: true } });
  expect(failed).toHaveBeenCalledExactlyOnceWith(f.element, "unavailable");
  expect(onStatus.mock.lastCall?.[0].stage).toBe("bound");
  f.events.update?.({ type: "update", detail: { el: other, hasData: true } });
  expect(onStatus.mock.lastCall?.[0]).toMatchObject({ stage: "update", realNameVerified: false });
  f.events.update?.({ type: "update", detail: { el: other, hasData: false } });
  expect(failed).toHaveBeenLastCalledWith(other, "unavailable");
  expect(unmount).not.toHaveBeenCalled();
  abort.abort();
  expect(unmount).toHaveBeenCalledOnce();
});

test("有事件接口的 SDK 只让未回报的姓名节点超时，取消后不更新", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const abort = new AbortController();
  const other = { ...f.element };
  const removed = { ...f.element, isConnected: true };
  const failed = vi.fn();
  await bindNames({ ...config, environment: "web", expiresAt: Date.now() + 60000 }, {
    sdk: f.sdk,
    elements: [f.element, other, removed],
    signal: abort.signal,
    onElementFailure: failed,
  });
  f.events.update?.({ type: "update", detail: { element: f.element, hasData: true } });
  removed.isConnected = false;
  await vi.advanceTimersByTimeAsync(10000);
  expect(failed).toHaveBeenCalledExactlyOnceWith(other, "timeout");
  abort.abort();
  await vi.advanceTimersByTimeAsync(60000);
  expect(failed).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

test.each(["session-missing", "app-rejected"])(
  "安装身份的普通浏览器应用配置被拒绝时区分会话与应用原因（%s）",
  async (reason) => {
    vi.resetModules();
    const isolated = await import("../src/features/contacts/wecom-sdk");
    const f = fixture();
    const openData = f.sdk.openData()!;
    const mount = vi.fn(async () => [f.element]);
    f.sdk.openData = () => openData;
    f.sdk.wx.agentConfig = ({ fail }) => {
      f.calls.push("agentConfig");
      fail();
    };
    if (reason === "session-missing")
      openData.checkSession = ({ fail }) => {
        f.calls.push("checkSession");
        fail();
      };
    const input = { ...config, environment: "web" as const, source: "installation_binding" as const };
    await expect(isolated.bindNames(input, { sdk: f.sdk, mount, signal: new AbortController().signal }))
      .resolves.toMatchObject(reason === "session-missing"
        ? { stage: "browser_session_unavailable", failedAt: "checkSession" }
        : { stage: "error", failedAt: "agentConfig" });
    expect(f.calls).toEqual(["agentConfig", "checkSession"]);
    expect(mount).not.toHaveBeenCalled();
    f.sdk.wx.agentConfig = ({ success }) => success();
    openData.checkSession = ({ success }) => success();
    const abort = new AbortController();
    await expect(isolated.bindNames(input, { sdk: f.sdk, mount, signal: abort.signal }))
      .resolves.toMatchObject({ stage: "bound" });
    abort.abort();
  },
);

test.each(["missing", "rejected"])(
  "本人绑定模式要求当前浏览器通过企微会话检查（%s）",
  async (scenario) => {
    const f = fixture();
    const openData = f.sdk.openData()!;
    if (scenario === "missing") delete openData.checkSession;
    else openData.checkSession = ({ fail }) => fail();
    f.sdk.openData = () => openData;
    const mount = vi.fn(async () => [f.element]);
    const result = await bindNames(
      { ...config, environment: "web", source: "installation_binding" },
      { sdk: f.sdk, mount, signal: new AbortController().signal },
    );
    expect(result.stage).toBe("browser_session_unavailable");
    expect(mount).not.toHaveBeenCalled();
    expect(f.calls).not.toContain("bind");
  },
);

test("官方元素仅在初始化成功后挂载，URL改变或过期立即失效", async () => {
  vi.useFakeTimers();
  const f = fixture(),
    abort = new AbortController(),
    statuses: string[] = [];
  const mount = vi.fn(async () => {
    f.calls.push("mount");
    return [f.element];
  });
  const result = await bindNames(
    { ...config, environment: "web", expiresAt: Date.now() + 1000 },
    {
      sdk: f.sdk,
      mount,
      signal: abort.signal,
      onStatus: (s) => statuses.push(s.stage),
    },
  );
  expect(result.stage).toBe("bound");
  expect(f.calls).toEqual(["agentConfig", "checkSession", "mount", "bind"]);
  await vi.advanceTimersByTimeAsync(1001);
  expect(statuses.at(-1)).toBe("expired");
  expect(f.element.remove).toHaveBeenCalled();
  abort.abort();
});

// TC-SAGE-004
test("展开部门时只绑定当前授权且已挂载的新部门名称", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const abort = new AbortController();
  const department = (id: string, corpId = config.corpId, connected = true) => ({
    isConnected: connected,
    getAttribute: (key: string) => ({ openid: id, type: "departmentName", corpid: corpId })[key],
  }) as unknown as Element;
  const onDepartmentBindingReady = vi.fn<(bind: (element: Element) => void) => void>();
  const unmount = vi.fn();
  await bindNames({
    ...config,
    environment: "web",
    expiresAt: Date.now() + 1000,
    departmentReferences: [{ departmentId: "16", type: "departmentName" }],
  }, {
    sdk: f.sdk,
    elements: [f.element],
    signal: abort.signal,
    unmount,
    onDepartmentBindingReady,
  });
  const bindDepartmentName = onDepartmentBindingReady.mock.calls[0]![0];
  const visible = department("16");
  bindDepartmentName(visible);
  bindDepartmentName(visible);
  bindDepartmentName(department("17"));
  bindDepartmentName(department("16", "other-synthetic-corp"));
  bindDepartmentName(department("16", config.corpId, false));
  expect(f.calls).toEqual(["agentConfig", "checkSession", "bind", "bind"]);
  await vi.advanceTimersByTimeAsync(1001);
  expect(unmount).toHaveBeenCalledOnce();
  bindDepartmentName(department("16"));
  expect(f.calls).toEqual(["agentConfig", "checkSession", "bind", "bind"]);
});

test("checkSession失败不得挂载，迟到update不能复活已清理元素", async () => {
  const f = fixture(),
    abort = new AbortController();
  const openData = f.sdk.openData()!;
  openData.checkSession = (input) => input.fail();
  f.sdk.openData = () => openData;
  const mount = vi.fn(async () => [f.element]);
  expect(
    (
      await bindNames(
        { ...config, environment: "web" },
        { sdk: f.sdk, mount, signal: abort.signal },
      )
    ).stage,
  ).toBe("error");
  expect(mount).not.toHaveBeenCalled();
  abort.abort();
});

test.each([
  ["config:invalid signature", "signature"],
  ["config:invalid url domain", "domain"],
  ["config:permission denied", "permission"],
  ["config:fail synthetic-provider-detail", "rejected"],
])("企业配置拒绝保留有限分类 %s，且不调用应用配置", async (errMsg, issue) => {
  vi.resetModules();
  const { bindNames } = await import("../src/features/contacts/wecom-sdk");
  const f = fixture();
  f.sdk.wx.error = (reject) => {
    reject({ errMsg });
  };
  const outcome = await bindNames(config, {
    sdk: f.sdk,
    signal: new AbortController().signal,
  });
  expect(outcome).toEqual({
    stage: "reload_required",
    failedAt: "config",
    configIssue: issue,
    realNameVerified: false,
  });
  expect(f.calls).toEqual(["config"]);
});

test("初始化中超时或卸载后晚ready不继续agentConfig，新scope要求刷新", async () => {
  vi.resetModules();
  const isolated = await import("../src/features/contacts/wecom-sdk");
  vi.useFakeTimers();
  const f = fixture(),
    abort = new AbortController(),
    mount = vi.fn(async () => [f.element]);
  const pending = isolated.bindNames(config, {
    sdk: f.sdk,
    mount,
    signal: abort.signal,
  });
  await vi.advanceTimersByTimeAsync(10001);
  expect(await pending).toMatchObject({
    stage: "timeout",
    failedAt: "config",
    configIssue: "timeout",
  });
  f.ready();
  await Promise.resolve();
  expect(f.calls).toEqual(["config"]);
  expect(mount).not.toHaveBeenCalled();
  expect(
    (
      await isolated.bindNames(
        { ...config, corpId: "new-corp" },
        { sdk: f.sdk, mount, signal: abort.signal },
      )
    ).stage,
  ).toBe("reload_required");
  abort.abort();
});

test("卸载中agentConfig成功不挂载元素", async () => {
  vi.resetModules();
  const isolated = await import("../src/features/contacts/wecom-sdk");
  const f = fixture(),
    abort = new AbortController();
  let success!: () => void;
  f.sdk.wx.agentConfig = (input) => {
    success = input.success;
  };
  const mount = vi.fn(async () => [f.element]);
  const pending = isolated.bindNames(
    { ...config, environment: "web" },
    { sdk: f.sdk, mount, signal: abort.signal },
  );
  abort.abort();
  success();
  expect((await pending).stage).toBe("cancelled");
  expect(mount).not.toHaveBeenCalled();
});

test("挂载触发的自动绑定错误也被观察，不能随后宣称bound", async () => {
  const f = fixture(),
    abort = new AbortController();
  const status = await bindNames(
    { ...config, environment: "web" },
    {
      sdk: f.sdk,
      signal: abort.signal,
      mount: async () => {
        f.events.error?.();
        return [f.element];
      },
    },
  );
  expect(status.stage).toBe("error");
  expect(f.calls).not.toContain("bind");
  abort.abort();
});
