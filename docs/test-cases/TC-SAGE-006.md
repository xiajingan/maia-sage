---
id: TC-SAGE-006
title: 查看终端范围内的受影响任务及原执行结果
priority: P1
story: US-012, US-098
---

# TC-SAGE-006 查看终端范围内的受影响任务及原执行结果

## 来源

[US-012](../../../docs/product/stories/US-012-查看终端是否能执行任务及异常原因.md) AC-08、AC-10、AC-14 的受影响任务范围、独立详情及恢复后的未知结果。

[US-098](../../../docs/product/stories/US-098-在统一的工作台中辨认状态并处理需要关注的事项.md) AC-06、AC-07 的账号和任务详情状态、下一步及窄屏阅读。

## 步骤和预期结果

1. 分别从无可见任务、已失去范围访问权及有两条可见记录的终端打开「受影响任务」。第一种显示空状态，第二种显示拒绝，第三种只显示可见的两条记录及对应计数。该终端可翻页并返回任务列表首页。
2. 从列表打开待办结果未知的任务，查看任务、待办和执行记录各自的状态。终端恢复在线后再次打开原任务，待办与执行仍显示「结果未知」，页面仅提供查看和刷新。
3. 详情中失去访问权后刷新，原任务内容消失。直接打开有权任务的地址可读取相同详情，使用其他根空间地址时显示拒绝。

## 测试代码

- [scripts/check-affected-tasks.mjs](../../scripts/check-affected-tasks.mjs) 由 `pnpm check:terminal-browser` 执行，使用 Chrome、真实 Vue 页面及 Mud 生成客户端。
- [scripts/check-binding-prototype.mjs](../../scripts/check-binding-prototype.mjs) 可在合成绑定确认后打开账号状态原型，核对下一步并返回终端。
- [tests/fixed-tasks.test.ts](../../tests/fixed-tasks.test.ts) 检查任务查询的会话隔离、生成客户端和响应字段校验。

## 证据边界

本地检查使用合成响应，验证页面呈现、范围参数、分页及路由行为。真实授权过滤、执行租约和终端重连后的副作用次数按[本轮验收路径](../../../docs/iterations/2026-11-terminal-readiness/design.md#4-验收路径)验证。

## 账号状态与终端状态的隔离

从账号深链接读取同根且获准使用的企微账号，页头提供返回终端和刷新。375 CSS 像素宽、字号放大到 200% 时，账号编号、长设备名和登录状态可见，恢复说明单独显示，页面可纵向滚动。页面没有终端配置或完整终端详情入口。读取后撤除访问权限，再刷新时清除旧摘要。篡改浏览器地址中的根 Workspace ID 时在发起读取之前拒绝。见 [Chrome 账号回归](../../scripts/check-terminal-browser.mjs) 的 TC-SAGE-006。
