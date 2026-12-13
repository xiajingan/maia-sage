# Plugin 版本目录

[US-014](../../../docs/product/stories/US-014-登记插件版本并查看其支持的操作.md) 的管理入口位于 Sage 工作空间侧栏「Plugin」。面包屑和浏览器返回带回原目录行。签名清单目前以标识和整数版本定位，例如 `wecom-group-management · v2`。

## 查询与命令

| 入口 | 行为及责任 |
| --- | --- |
| `/workspaces/:workspaceId/plugins` | [目录页](../../src/features/plugins/PluginWorkspace.vue)以生成客户端 `listPlugins` 读当前根目录，显示来源和可用状态。 |
| `/workspaces/:workspaceId/plugins/:pluginId/versions/:version` | 从同一授权目录解析固定版本，显示最低 Celt 版本、清单摘要、Operation 输入输出以及 Action、Resource 版本清单。 |
| 登记、启用 | 当前根的管理者可上传官方签发的 JSON 插件包，登记结果打开精确版本。未启用且具备 `canManage` 的版本提供启用。Sage 保留插件包的原 JSON 键供服务端校验。Mud 重新鉴权并负责验签、内容校验、冲突检查及状态。结果未知时先重读目录。 |
| 工作环境 → 企业微信 → 可用 Operation | [工作环境](../../src/features/wecom/WecomWorkspace.vue)在单个已确认接入下显示；多接入从企业实例详情进入。生成客户端 `listWecomPluginOperations` 绑定根及实例，展开只查看定义、适用应用及来源链接。Celt 版本支持和终端实际执行能力由对应版本详情和终端事实提供。 |

[API adapter](../../src/api/mud.ts)使用 Mud 浏览器制品和提供方的运行时 Schema。在当前会话之外禁止发出目录请求。会话、工作空间或企微实例变化取消查询，清空数据并拒绝迟到回调。企微目录失败时，安装信息仍可查看。成功的操作状态来自 Mud 响应。

## 验证

- [Plugin 麦芽交互原型](../prototypes/plugins.html)
- [TC-SAGE-011](../test-cases/TC-SAGE-011.md) 和 [TC-SAGE-012](../test-cases/TC-SAGE-012.md)
- `pnpm check:plugins-browser` 使用本地 Chrome、生成客户端和合成响应。Mud 的验签及过滤分别在 Mud 路由入口验证。
