---
id: TC-SAGE-011
title: 从工作环境进入应用授权与独立资产
priority: P1
story: US-014
---

# TC-SAGE-011 从工作环境进入应用授权与独立资产

## 来源与前提

US-014、[工作环境与执行模板](../../../docs/iterations/2026-12-plugin-action/plan.md#r103-工作环境与执行模板)。当前用户已登录并具备本根空间的资产浏览权限。

## 步骤与预期

1. 展开工作环境，依次核对应用授权、执行模板、执行动作、执行资源。原工作插件目录、签名包登记及终端安装入口均不可见。
2. 在有效的模板详情地址重新登录，返回同一版本对象。旧包地址、非法编号和附加参数不进入登录恢复路径。
3. 打开另一根空间的目录，提示无权查看，不请求该空间数据。直接打开旧目录地址也不恢复管理入口。

## 测试代码

- [工作台](../../tests/app.test.ts)与[登录恢复](../../tests/oidc.test.ts)。
- [Chrome 资产路径](../../scripts/check-automation-browser.mjs)由 `pnpm check:automation-browser` 执行。
