import { effectScope, shallowReactive } from "vue";
import { expect, test, vi } from "vitest";
import { ApiFailure, type SessionState } from "../src/auth/session";
import { useWecomOperations } from "../src/features/plugins/wecom-operations";

// TC-SAGE-012
test("离开企微实例取消查询，迟到结果和失权不会展示为可用定义", async () => {
  const state = shallowReactive<SessionState>({
    phase: "ready",
    canLogout: true,
    session: {
      rootWorkspace: { id: "1", name: "华东公司" },
      user: { id: "2", loginName: "operator" },
      membership: { role: "member" },
      accessContextVersion: "1",
    },
  });
  const controller = {
    state,
    withAccess: async <T>(
      _signal: AbortSignal,
      load: (token: string) => Promise<T>,
    ) => load("session-token"),
  };
  const firstScope = effectScope();
  const secondScope = effectScope();
  let complete!: (result: { items: [] }) => void;
  const list = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockRejectedValueOnce(new ApiFailure(403));
  const first = firstScope.run(() =>
    useWecomOperations(controller, list, "1", "20"),
  )!;
  const pending = first.refresh();
  firstScope.stop();
  expect((list.mock.calls[0]?.[2] as AbortSignal).aborted).toBe(true);
  const second = secondScope.run(() =>
    useWecomOperations(controller, list, "1", "21"),
  )!;
  await second.refresh();
  complete({ items: [] });
  await pending;
  expect(first.result.value).toBeUndefined();
  expect(second.result.value).toBeUndefined();
  expect(second.failure.value).toBe("denied");
  expect(list.mock.calls.map((call) => [call[1],call[3]])).toEqual([
    ["1", "20"],
    ["1", "21"],
  ]);
  secondScope.stop();
});
