---
id: TC-SAGE-006
title: 终端、任务入口与账号状态隔离
priority: P1
story: US-012, US-098, US-099
---

# TC-SAGE-006 终端、任务入口与账号状态隔离

## 任务入口

打开终端详情，确认不显示旧任务队列、配置同步和受影响任务操作。通过「任务」进入当前根的 `/tasks` 列表，选择模板创建任务。终端页不向 Mint 查询旧任务。见[终端检查](../../scripts/check-terminal-browser.mjs)、[登录返回地址](../../tests/oidc.test.ts)和 [TC-SAGE-016](TC-SAGE-016.md)。

## 账号状态与终端状态的隔离

从账号深链接读取同根且获准使用的企微账号，页头提供返回终端和刷新。375 CSS 像素宽、字号放大到 200% 时，账号编号、长设备名和登录状态可见，恢复说明单独显示，页面可纵向滚动。页面没有终端配置或完整终端详情入口。读取后撤除访问权限，再刷新时清除旧摘要。篡改浏览器地址中的根 Workspace ID 时在发起读取之前拒绝。见 [Chrome 账号回归](../../scripts/check-terminal-browser.mjs) 的 TC-SAGE-006。
