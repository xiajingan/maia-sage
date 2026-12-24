---
id: TC-SAGE-014
title: 保存和发布固定 Operation 与 Resource 版本的 Action
priority: P1
story: [US-014, US-015]
---

# TC-SAGE-014 保存和发布固定 Operation 与 Resource 版本的 Action

## 来源

US-014 AC-09，US-015 AC-01、AC-03、AC-04、AC-06、AC-07 的工作区定义编辑。

## 步骤与预期

1. 在执行动作新建主动作，核对可用操作、字段和参数说明，选择已发布资源的固定版本。无权限或系统专用动作不可作为子动作调用。
2. 添加步骤，检查输入、前序输出与条件两侧的作用域。未完成的必要映射阻止发布。更换操作时核对不兼容的映射与引用。
3. 保存个人草稿并核对发布确认，重新进入动作时查看固定引用版本。旧草稿冲突、提交未知不能覆盖其他人的更新。

## 测试代码

[操作与参数](../../tests/flow-settings.test.ts)、[动作编辑](../../tests/action-editor.test.ts)、[资产浏览器回归](../../scripts/check-automation-browser.mjs)。真实发布权限与依赖由 Mud 验证。
