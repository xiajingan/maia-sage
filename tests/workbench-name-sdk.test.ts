import { afterEach, expect, test, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

test("Windows 企微工作台通过应用签名挂载本人姓名", async () => {
  vi.resetModules();
  const pageUrl = "https://localhost/account";
  const config = {
    corpId: "synthetic-corp", agentId: "100", nonceStr: "nonce", timestamp: 1,
    corpSignature: "corp-signature", agentSignature: "app-signature", expiresAt: Date.now() + 60000,
  };
  const attributes: Record<string, string> = { type: "userName", openid: "synthetic-userid", corpid: config.corpId };
  const element = { isConnected: true, getAttribute: (key: string) => attributes[key] } as Element;
  vi.stubGlobal("location", { href: pageUrl });
  const openData = { initJSSDK: vi.fn(), bind: vi.fn() };
  const bridge = vi.fn((method: string, payload: unknown, done: (response: { err_msg: string }) => void) => {
    if (method === "agentConfig") expect(payload).toMatchObject({ signature: config.agentSignature });
    if (method === "wwapp.initWwOpenData") nativeWindow.WWOpenData = openData;
    done({ err_msg: `${method}:ok` });
  });
  const nativeWindow = { WWOpenData: undefined as typeof openData | undefined,
    WeixinSandBox: {}, WeixinJSBridge: { invoke: bridge } };
  vi.stubGlobal("window", nativeWindow);
  vi.stubGlobal("document", {
    createElement: () => ({}),
    head: { append: (script: { onload: () => void }) => script.onload() },
  });
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) wxwork/5.0.16" });
  const { bindNames } = await import("../src/features/contacts/wecom-sdk");
  const abort = new AbortController();
  await expect(bindNames({
    ...config, pageKey: "account_profile", environment: "member", pageUrl,
    type: "userName", userId: "synthetic-userid",
  }, { elements: [element], signal: abort.signal, unmount: vi.fn() })).resolves.toMatchObject({ stage: "bound" });
  expect(bridge.mock.calls.map(([method]) => method)).toEqual(["agentConfig", "wwapp.initWwOpenData"]);
  expect(bridge.mock.calls[0]?.[1]).toMatchObject({ signature: config.agentSignature });
  expect(openData.bind).toHaveBeenCalledWith(element);
  abort.abort();
});

