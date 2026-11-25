---
id: TC-SAGE-005
title: 应用双入口、原终端绑定结果与运行状态
priority: P1
story: US-011, US-012
---

# TC-SAGE-005 应用双入口、原终端绑定结果与运行状态

## 来源

[US-011](../../../docs/product/stories/US-011-把终端上已登录的企微账号登记并绑定到这台终端.md) AC-01、AC-12～20 的应用内输码、原轮核对与终端自动刷新。[US-012](../../../docs/product/stories/US-012-查看终端是否能执行任务及异常原因.md) AC-03～05、AC-12～13 的登记、历史检查和配置显示。

## 步骤和预期结果

1. 分别从应用登录页和登录后主页打开「配置 → 账号绑定」，均进入只有一个「绑定码」输入和「提交」按钮的同一表单。提交使用企微当前页面授权。回跳处理中清除地址栏里的临时参数，页面按受控状态显示等待或完成。
2. 打开已登记且在线的终端的账号绑定。当前根 Workspace 只有一个有效企微实例且列表完整时，打开即请求该终端的登录二维码。页面等待截图，收到本轮有效截图后自动显示。存在多个实例或列表还有下一页时，选择实例并发起后才发送请求。等待成员核验时原页继续等待。Mud 确认本轮后，原页自动显示本轮成员和所属企业。另一终端、旧轮绑定应答及页面离开后的应答不能更新当前显示。
   若 Mud 确认终端因应用宿主异常终止本轮，原页清除二维码、停止查询并提示检查应用打开方式。
3. 查看离线终端的历史检查时间、过时检查、待应用的两个配置版本、撤销状态和未上报终端。每项显示对应状态及可用时间。

## 测试代码

- [tests/terminal-binding.test.ts](../../tests/terminal-binding.test.ts) 检查回跳输入、生成客户端页面凭据以及绑定轮次与离页隔离。
- [scripts/check-terminal-browser.mjs](../../scripts/check-terminal-browser.mjs) 通过 `pnpm check:terminal-browser` 在 Chrome 注入合成回答，验证绑定入口、真实表单、等待后自动完成以及执行状态呈现。
- [scripts/check-binding-prototype.mjs](../../scripts/check-binding-prototype.mjs) 通过 `pnpm check:binding-prototype` 检查终端交互原型和两种入口的可访问名称。

## 证据边界

本地检查使用合成响应。真实 Windows、企微授权和 Mud 持久绑定验收见总仓 [TC-020](../../../docs/test-cases/TC-020.md)。
