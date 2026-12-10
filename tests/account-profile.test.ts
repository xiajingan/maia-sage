import { afterEach, expect, test, vi } from "vitest";
import type { WecomAccountApi } from "../src/api/mud";
import { useAccountProfile } from "../src/features/terminals/account-profile";

afterEach(() => vi.useRealTimers());

test("工作台在姓名许可到期前重新申请，普通轮询保留当前授权", async () => {
  vi.useFakeTimers();
  const initial = Date.now();
  const getWecomAccountProfile = vi.fn(async ({ includeName }: { includeName?: true }) => ({
    bindingState: "bound" as const, corporationName: null, terminal: null,
    name: includeName ? {
      userId: "synthetic-member", type: "userName" as const, corpId: "synthetic-corp",
      agentId: "1", nonceStr: "nonce", timestamp: 1, corpSignature: "corp",
      agentSignature: "agent", expiresAt: Date.now() + 60_000,
    } : null,
  }));
  const { profile, refresh } = useAccountProfile({ getWecomAccountProfile }, vi.fn());

  await refresh("context");
  const original = profile.value?.name;
  vi.setSystemTime(initial + 4_000);
  await refresh("context", false);
  expect(profile.value?.name).toBe(original);
  expect(getWecomAccountProfile.mock.calls[1]?.[0].includeName).toBeUndefined();

  vi.setSystemTime(initial + 52_000);
  await refresh("context", false);
  expect(getWecomAccountProfile.mock.calls[2]?.[0].includeName).toBe(true);
  expect(profile.value?.name?.expiresAt).toBe(initial + 112_000);
});

test("首次没有姓名许可时按间隔重试", async () => {
  vi.useFakeTimers();
  const initial = Date.now();
  const getWecomAccountProfile = vi.fn<WecomAccountApi["getWecomAccountProfile"]>(async () => ({
    bindingState: "bound" as const, corporationName: null, terminal: null, name: null,
  }));
  const { refresh } = useAccountProfile({ getWecomAccountProfile }, vi.fn());

  await refresh("context");
  vi.setSystemTime(initial + 4_000);
  await refresh("context", false);
  expect(getWecomAccountProfile.mock.calls[1]?.[0].includeName).toBeUndefined();

  vi.setSystemTime(initial + 32_000);
  await refresh("context", false);
  expect(getWecomAccountProfile.mock.calls[2]?.[0].includeName).toBe(true);
});
