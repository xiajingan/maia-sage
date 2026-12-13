import { effectScope, shallowReactive } from "vue";
import { expect, test, vi } from "vitest";
import { ApiFailure, type SessionState } from "../src/auth/session";
import { usePluginInstallations } from "../src/features/terminals/plugin-installations";

const plugin = {
  id: "wecom-enterprise",
  version: 2,
  digest: "2".repeat(64),
  minCeltVersion: "2.3.0",
  state: "enabled",
  source: "signed",
  canManage: true,
  operations: [],
  actions: [],
  resources: [],
} as const;
const terminal = (id: string, own = true) => ({
  terminalId: id,
  displayName: "门店 " + id,
  hostname: "STORE-" + id,
  connection: "online" as const,
  lastSeenAt: null,
  celtVersion: "2.3.0",
  windowsVersion: "Windows 11",
  capabilities: [],
  minimumCeltVersion: null,
  eligible: true,
  access: {
    state: "registered" as const,
    version: 1,
    allowedActions: own ? ["revoke" as const] : [],
  },
});
const item = (terminalId: string, installationId: string, state: string) => ({
  terminalId,
  installationId,
  state,
  pluginId: plugin.id,
  pluginVersion: plugin.version,
  manifestDigest: plugin.digest,
  minCeltVersion: plugin.minCeltVersion,
});
function setup() {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "华东公司" },
      user: { id: "2", loginName: "operator" },
      membership: { role: "manager" },
      accessContextVersion: "1",
    },
  });
  const listPlugins = vi.fn().mockResolvedValue({
    items: [plugin, { ...plugin, version: 3, state: "registered" }],
  });
  const listPluginInstallations = vi
    .fn()
    .mockResolvedValue({ items: [], nextCursor: null });
  const installPluginVersion = vi.fn();
  const current = vi.fn(() => true);
  const scope = effectScope();
  const panel = scope.run(() =>
    usePluginInstallations(
      {
        state,
        withAccess: async <T>(
          _signal: AbortSignal,
          load: (token: string) => Promise<T>,
        ) => load("token"),
      },
      { listPlugins, listPluginInstallations, installPluginVersion },
      "1",
      current,
    ),
  )!;
  async function open() {
    await panel.open();
    expect(panel.versions.value.map(({ version }) => version)).toEqual([2]);
    await panel.choose(panel.versions.value[0]);
  }
  return {
    state,
    panel,
    open,
    listPluginInstallations,
    installPluginVersion,
    current,
    scope,
  };
}

// TC-SAGE-013
test("同一批只提交明确选择的 Own 终端，允许跨页保留但拒绝第 33 台", async () => {
  const { open, panel, installPluginVersion, scope } = setup();
  await open();
  panel.toggle(terminal("99", false));
  for (let id = 1; id <= 33; id++) panel.toggle(terminal(String(id)));
  panel.remove("2");
  const expected = [
    "1",
    ...Array.from({ length: 30 }, (_, n) => String(n + 3)),
  ];
  expect(panel.targets.value.map((t) => t.terminalId)).toEqual(expected);
  installPluginVersion.mockResolvedValue({
    items: expected.map((id) => item(id, String(100 + Number(id)), "pending")),
  });
  await panel.submit();
  expect(installPluginVersion).toHaveBeenCalledWith(
    "token",
    "1",
    plugin.id,
    plugin.version,
    { terminalIds: expected },
    expect.any(AbortSignal),
  );
  expect(panel.installations.value.size).toBe(31);
  expect(panel.targets.value).toEqual([]);
  scope.stop();
});

// TC-SAGE-013
test("失败项仅显式重试且使用原失败 ID，结果未知时刷新不会提交另一笔", async () => {
  const { open, panel, listPluginInstallations, installPluginVersion, scope } =
    setup();
  listPluginInstallations.mockResolvedValue({
    items: [item("42", "341", "failed")],
    nextCursor: null,
  });
  await open();
  panel.observe([terminal("42")]);
  await panel.refresh();
  expect(installPluginVersion).not.toHaveBeenCalled();
  installPluginVersion.mockRejectedValueOnce(
    new ApiFailure(503, undefined, undefined, "RESULT_UNKNOWN"),
  );
  await panel.retry("42");
  expect(installPluginVersion).toHaveBeenCalledWith(
    "token",
    "1",
    plugin.id,
    plugin.version,
    { terminalIds: ["42"], retryInstallationIds: ["341"] },
    expect.any(AbortSignal),
  );
  expect(panel.unknown.value).toBeTruthy();
  await panel.refresh();
  await panel.retry("42");
  expect(installPluginVersion).toHaveBeenCalledTimes(1);
  listPluginInstallations.mockResolvedValue({
    items: [item("42", "342", "pending")],
    nextCursor: null,
  });
  await panel.refresh();
  expect(panel.unknown.value).toBeUndefined();
  expect(panel.installations.value.get("42")?.installationId).toBe("342");
  scope.stop();
});

// TC-SAGE-013
test("切换工作空间取消安装读取，并清除上一根的终端和逐台状态", async () => {
  const { open, panel, scope, state, listPluginInstallations } = setup();
  await open();
  panel.observe([terminal("42")]);
  panel.toggle(terminal("42"));
  let complete!: (value: unknown) => void;
  listPluginInstallations.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const pending = panel.refresh();
  const signal: AbortSignal = listPluginInstallations.mock.calls.at(-1)?.[5];
  state.session = {
    ...state.session!,
    rootWorkspace: { id: "3", name: "华南公司" },
  };
  expect(signal.aborted).toBe(true);
  complete({ items: [item("42", "341", "installed")], nextCursor: null });
  await pending;
  expect(panel.openPanel.value).toBe(false);
  expect(panel.targets.value).toEqual([]);
  expect(panel.installations.value.size).toBe(0);
  expect(panel.terminals.value.size).toBe(0);
  scope.stop();
});
