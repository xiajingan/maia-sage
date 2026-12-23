import { canUpgradeReferences } from "../src/features/plugins/action-entries";
import { expect, it } from "vitest";
import {
  combineReadiness,
  stage,
} from "../src/features/plugins/action-readiness";

it("distinguishes starting preparation from completing the action", () => {
  expect(stage.bind_login).toContain("可启动绑定");
  expect(stage.bind).toContain("扫码后");
  expect(
    combineReadiness(
      [
        {
          total: 1,
          ready: 0,
          unknown: 0,
          nextCursor: null,
          reasons: [{ code: "scan_required", count: 1 }],
        },
      ],
      "bind",
    ).waiting[0],
  ).toContain("本轮扫码");
  expect(stage.exit_preview).toContain("可发起退出预览");
  expect(stage.send).toContain("准备");
});

it("groups first blockers across pages without double-counting unknown terminals", () => {
  const counts = combineReadiness([
    {
      total: 2,
      ready: 1,
      unknown: 1,
      nextCursor: "1",
      reasons: [{ code: "offline", count: 1 }],
    },
    {
      total: 2,
      ready: 0,
      unknown: 1,
      nextCursor: null,
      reasons: [
        { code: "offline", count: 1 },
        { code: "sidebar_unavailable", count: 1 },
      ],
    },
  ]);
  expect(counts).toMatchObject({ total: 4, ready: 1, unknown: 2 });
  expect(counts.waiting).toEqual([
    "终端离线（2 台）",
    "缺少已验证的侧栏交接能力（1 台）",
  ]);
});

it("requires explicit confirmation for a live preview", () => {
  expect(
    combineReadiness([
      {
        total: 1,
        ready: 0,
        unknown: 0,
        nextCursor: null,
        reasons: [{ code: "confirmation_required", count: 1 }],
      },
    ]).waiting,
  ).toEqual(["待本人确认退出"]);
});

it("preserves generic and empty results without inventing reasons", () => {
  expect(
    combineReadiness([{ total: 1, ready: 0, unknown: 1, nextCursor: null }])
      .waiting,
  ).toEqual([]);
  expect(combineReadiness([]).total).toBe(0);
});

it("does not present legacy capability counts as permission to exit", () => {
  const legacy = { total: 1, ready: 1, unknown: 0, nextCursor: null };
  expect(combineReadiness([legacy], "exit")).toMatchObject({
    ready: 0,
    unknown: 1,
    waiting: ["缺少当前终端状态，请稍后再核对"],
  });
  expect(combineReadiness([legacy]).ready).toBe(1);
});

// TC-SAGE-005
it("检测到企微主窗口时引导本人先退出再另点绑定", () => {
  const result = combineReadiness(
    [
      {
        total: 1,
        ready: 0,
        unknown: 0,
        nextCursor: null,
        reasons: [{ code: "login_active", count: 1 }],
      },
    ],
    "bind",
  );
  expect(result.waiting).toEqual([
    "请在终端列表先退出企微，退出成功后再点「绑定企微账号」",
  ]);
});

it("仅完整、无草稿且版本匹配的内置定义可以升级发送动作", () => {
  const detail = {
    id:"default", source:"local", canManage:true, accessRevision:"1", publishedVersion:13,
    actions:[["1",10,"send"],["2",12,"bind"],["24",1,"bind_login"],["17",2,"exit_preview"],["3",2,"exit"],
      ["18",1],["19",7],["20",3],["21",2],["22",2],["23",1]].map(([id,version,builtin])=>({
        id,version,definition:{builtin,kind:builtin?"action":"sub_action"}
      })),
  } as Parameters<typeof canUpgradeReferences>[0];
  expect(canUpgradeReferences(detail)).toBe(true);
  expect(canUpgradeReferences({...detail,publishedVersion:14})).toBe(false);
  const v14 = {...detail,publishedVersion:14,actions:detail.actions.map(a=>({...a,
    version:a.id==="1"?11:a.id==="22"?3:a.version}))};
  expect(canUpgradeReferences(v14)).toBe(true);
  expect(canUpgradeReferences({...v14,hasDraft:true})).toBe(false);
  expect(canUpgradeReferences({...v14,publishedVersion:15})).toBe(false);
  const v15 = { ...v14, publishedVersion: 15, actions: v14.actions.map(a => ({
    ...a, version: a.id === "1" ? 12 : a.id === "22" ? 4 : a.version,
  })) };
  expect(canUpgradeReferences(v15)).toBe(true);
  expect(canUpgradeReferences({ ...v15, actions: v15.actions.map(a =>
    a.id === "20" ? { ...a, hasDraft: true } : a) })).toBe(false);
  expect(canUpgradeReferences({ ...v15, actions: v15.actions.map(a =>
    a.id === "20" ? { ...a, version: 4 } : a) })).toBe(false);
  expect(canUpgradeReferences({ ...v15, publishedVersion: 16 })).toBe(false);
  const v16 = { ...v15, publishedVersion: 16, actions: v15.actions.map(a => ({
    ...a, version: a.id === "1" ? 13 : a.id === "20" ? 4 : a.version,
  })) };
  expect(canUpgradeReferences(v16)).toBe(true);
  expect(canUpgradeReferences({ ...v16, actions: v16.actions.map(a =>
    a.id === "21" ? { ...a, hasDraft: true } : a) })).toBe(false);
  expect(canUpgradeReferences({ ...v16, actions: v16.actions.map(a =>
    a.id === "21" ? { ...a, version: 3 } : a) })).toBe(false);
  expect(canUpgradeReferences({ ...v16, actions: v16.actions.map(a =>
    a.id === "20" ? { ...a, version: 3 } : a) })).toBe(false);
  expect(canUpgradeReferences({ ...v16, publishedVersion: 17 })).toBe(false);
  const v17 = { ...v16, publishedVersion: 17, actions: v16.actions.map(a => ({
    ...a, version: a.id === "1" ? 14 : a.id === "21" ? 3 : a.version,
  })) };
  expect(canUpgradeReferences(v17)).toBe(true);
  for (const member of v17.actions) {
    for (const change of [{ version: 99 }, { hasDraft: true }, { userVersion: 99 }])
      expect(canUpgradeReferences({ ...v17, actions: v17.actions.map(a =>
        a.id === member.id ? { ...a, ...change } : a) })).toBe(false);
  }
  expect(canUpgradeReferences({ ...v17, publishedVersion: 18 })).toBe(false);
  expect(canUpgradeReferences({ ...v17, actions: v17.actions.map(a => a.id === "2"
    ? { ...a, definition: { ...a.definition, kind: "sub_action" as const } } : a) })).toBe(false);
  expect(canUpgradeReferences({...detail,hasDraft:true})).toBe(false);
  expect(canUpgradeReferences({...detail,actions:detail.actions.filter(a=>a.id!=="22")})).toBe(false);
});
