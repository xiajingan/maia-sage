---
id: TC-SAGE-015
title: 保存和发布适配企微的区域与 PNG 模板
priority: P1
story: US-014
---

# TC-SAGE-015 保存和发布适配企微的区域与 PNG 模板

## 来源

US-014 AC-09～11、AC-13 中 Resource 的版本化、适配条件和授权读取。

## 前置条件

- 工作空间使用已启用的 Plugin。维护者对新 Resource 有 Own。
- Chrome 测试使用合成的区域定义、PNG 和已获准访问的 Action 引用。

## 步骤

1. 从 Plugin 版本进入 Resource 管理，新建识别区域，保存四个坐标、企微版本及 DPI 后发布。
2. 派生时模拟结果未知，核对源版本后显式重试原派生。修改新草稿，核对 v1 未变。打开 v1 的 Action 引用。
3. 新建 PNG 模板，选择图片并保存，重新读取授权预览。发布后返回 Plugin 版本。
4. 模拟查看权限撤销后重新查询目录。

## 预期结果

- 重新打开已发布版本时展示其固定坐标和适配条件。派生重试沿用源版本，修改保存到新的草稿，引用按资源 ID 和版本匹配。
- PNG 预览通过独立授权查询，目录只显示尺寸及元数据。返回 Plugin 版本时焦点还原到 Resource 管理入口。
- 无权读取目录时清除旧内容与新建入口，并提供权限提示。

## 测试代码

- `scripts/check-plugin-authoring-browser.mjs` — TC-SAGE-015，由 `pnpm check:plugins-browser` 执行。
