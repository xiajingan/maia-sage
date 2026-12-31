import { effectScope, shallowReactive } from "vue";
import { expect, test } from "vitest";
import { ApiFailure, type SessionState } from "../src/auth/session";
import { useWorkspaceRead } from "../src/auth/workspace-read";

// TC-SAGE-011, TC-SAGE-016
test("返回时保留上次列表，离开后旧请求不能阻止下次核对或覆盖新结果", async () => {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "办公空间" },
      user: { id: "2", loginName: "operator" },
      membership: { role: "manager" },
      accessContextVersion: "1",
    },
  });
  const scope = effectScope();
  const list = scope.run(() =>
    useWorkspaceRead<string>(
      {
        state,
        withAccess: async (_, load) => load("access"),
      },
      "1",
    ),
  )!;
  try {
    await list.read(async () => "第一版");
    let finish!: (value: string) => void;
    const delayed = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const old = list.read(() => delayed, true);
    expect(list.busy.value).toBe(true);
    list.cancel();
    expect(list.result.value).toBe("第一版");
    expect(list.busy.value).toBe(false);
    await list.read(async () => "新版", true);
    finish("过期数据");
    await old;
    expect(list.result.value).toBe("新版");
    await list.read(async () => {
      throw new ApiFailure(503);
    }, true);
    expect(list.result.value).toBe("新版");
    await list.read(async () => {
      throw new ApiFailure(403);
    }, true);
    expect(list.result.value).toBeUndefined();
    expect(list.failure.value).toBe("denied");
  } finally {
    scope.stop();
  }
});
