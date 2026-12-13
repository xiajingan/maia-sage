import { effectScope, shallowReactive } from "vue";
import { expect, test, vi } from "vitest";
import { ApiFailure, type SessionState } from "../src/auth/session";
import { usePluginDefinitions } from "../src/features/plugins/plugin-definitions";

const scopeKey = { workspaceId: "1", pluginId: "wecom-enterprise", version: 2 };
const draft = {
  id: "43",
  version: 1,
  editRevision: 1,
  state: "draft" as const,
  canManage: true,
  name: "企微动作",
};
const form = { name: "企微动作改" };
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
  const api = {
    list: vi.fn().mockResolvedValue({ items: [draft], nextCursor: null }),
    create: vi.fn(),
    fork: vi.fn(),
    update: vi.fn(),
    publish: vi.fn(),
  };
  const scope = effectScope();
  const page = scope.run(() =>
    usePluginDefinitions<typeof form, typeof draft>(
      {
        state,
        withAccess: async <T>(
          _signal: AbortSignal,
          load: (token: string) => Promise<T>,
        ) => load("token"),
      },
      api,
      scopeKey,
      true,
    ),
  )!;
  return { api, page, scope, state };
}

// TC-SAGE-014
test("保存响应丢失后只读取原版本，并采用服务端确认的修订", async () => {
  const { page, api, scope } = setup();
  await page.refresh();
  page.open(page.items.value[0]!);
  api.update.mockRejectedValueOnce(new ApiFailure(503));
  api.list.mockResolvedValueOnce({
    items: [{ ...draft, ...form, editRevision: 2 }],
    nextCursor: null,
  });
  await page.save(form);
  expect(api.update).toHaveBeenCalledTimes(1);
  expect(api.update.mock.calls[0]?.slice(0, 6)).toEqual([
    "token",
    scopeKey,
    "43",
    1,
    1,
    form,
  ]);
  expect(page.editing.value?.name).toBe(form.name);
  expect(page.editing.value?.editRevision).toBe(2);
  scope.stop();
});
