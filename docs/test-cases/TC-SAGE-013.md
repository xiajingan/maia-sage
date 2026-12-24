---
id: TC-SAGE-013
title: 查看终端归属并调整使用范围
priority: P1
story: US-077
---

# TC-SAGE-013 查看终端归属并调整使用范围

## 来源与前提

US-077 与 [自动签名交付](../../../docs/architecture/automation-assets.md)。管理员有权查看和调整测试终端的使用范围。

## 步骤与预期

打开终端列表，检查不再提供旧包管理或安装入口。打开终端详情，将使用范围从工作空间及下级改为指定用户。保存时携带服务端读取的原修订和所选用户，成功后读取新修订。该操作不授予执行资产权限。

## 测试代码

[终端范围浏览器用例](../../scripts/check-terminal-plugin-installation.mjs)随 `pnpm check:terminal-browser` 运行。
