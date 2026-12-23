---
id: TC-SAGE-014
title: 保存和发布固定 Operation 与 Resource 版本的 Action
priority: P1
story: [US-014, US-015]
---

# TC-SAGE-014 保存和发布固定 Operation 与 Resource 版本的 Action

## 来源

US-014 AC-09，US-015 AC-01、AC-03、AC-04、AC-06、AC-07 的工作区定义编辑。

## 前置条件

- 已启用的内置 Plugin 有 Operation，申明联系人、识别区域和整数阈值。
- 目录有可使用的已发布识别区域及同一资源的未发布草稿。Chrome 的 Mud 响应为合成数据。

## 步骤

1. 从 Plugin 版本进入 Action 管理，新建草稿并选择 Operation。为区域选择固定版本，为阈值填写越界常量。
2. 更正阈值后保存，尝试发布缺少联系人映射的草稿。
3. 将联系人映射为必填输入，模拟写入成功但响应丢失并重查原版本。重新打开原版本，模拟发布结果未知并显式重试原发布，再派生新草稿。
4. 在新草稿中修改常量，分别模拟已知冲突和结果未知。核对最新版本并显式重试原保存。再模拟新建草稿结果未知。切换到仅可查看的用户查看原已发布版本。

## 预期结果

- 常量越界时定位阈值；只可选择已发布且适配字段的 Resource。发布缺少映射时标出该字段并保留草稿。
- 重新打开能核对服务端确认的输入映射和固定资源版本。已知冲突后可以继续编辑。保存或发布结果未知时先重查实际修订，仍未确认时可以显式重试同一版本、修订和原命令。新建结果未知时回目录人工核对。
- 派生草稿修改独立版本，已发布版本保留原常量和资源。仅可查看的用户无保存、发布或派生操作。

## 测试代码

- `scripts/check-plugin-authoring-browser.mjs` — TC-SAGE-014，由 `pnpm check:plugins-browser` 执行。
- `tests/action-authoring.test.ts` — TC-SAGE-014，Schema 值、映射与固定引用。
- `tests/plugin-definitions.test.ts` — TC-SAGE-014，由读取原版本恢复未知写入。

在同一 Action 的派生草稿中选择同 Plugin 已启用的新版本。核对禁用版本不可选、共同字段保留、重新发布产生 v2，并重新打开 v1 核对原 Operation 未变化。

## 回归检查

在 Chrome 保存普通动作，确认发布动作后检查待打包提示。另行确认工作插件发版。展开结构化 Payload，未设置值时也能查看字段类型与必填性。
