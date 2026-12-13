# 工作插件与环境操作

Sage 从「工作插件」进入已获准的插件目录。业务边界见 [US-014](../../../docs/product/stories/US-014-登记插件版本并查看其支持的操作.md)、[US-015](../../../docs/product/stories/US-015-定义并发布一个单步动作.md) 和 [US-044](../../../docs/product/stories/US-044-为动作定义多个步骤和输出.md)。页面沿用麦芽主题与共享 PageHeader、ResourceRow、StatusText，确认和历史使用 PrimeVue Dialog。

## 页面与接口

| 入口 | 事实及行为 |
| --- | --- |
| `/workspaces/:workspaceId/plugins` | [目录](../../src/features/plugins/WorkDirectory.vue)按游标追加，按插件身份展示当前发布标签和草稿。首次发布前不推测旧版中哪一版是当前发布。 |
| `/workspaces/:workspaceId/plugins/:pluginId` | [插件详情](../../src/features/plugins/WorkPluginDetail.vue)按需加载。获准用户查看动作、资源和发布历史。管理入口依据 Mud 的 canManage。版本详情可查发布时保存的完整定义。 |
| 工作环境 → 企业微信 | [操作分组](../../src/features/plugins/WorkOperations.vue)读取已确认接入对应的操作目录。编辑器按动作环境使用同一接口。通用与企微专属操作分别给出用途、输入输出和限制。目录可用性不代表终端就绪。 |
| 终端 | 已签发版本沿用[安装页面](terminals.md#plugin-安装)，按授权选择设备并查看每台期望与实际版本、失败及重试。 |
| 任务 | [发布表单](../../src/features/tasks/FixedTasksWorkspace.vue)按工作插件展示已发布的企微动作，独立分页读取动作与执行账号。提交固定插件和动作引用及类型化输入。非发送动作无收件人和消息。 |
| 执行记录 | [动作记录](../../src/features/plugins/WorkExecutions.vue)按动作 ID 查询可见任务并显示创建时间、终端与版本。首项额外读取一次已授权任务详情，单独显示动作结果和实际执行时间。未收到结果时不以任务状态代替。打开[任务详情](../../src/features/tasks/FixedTaskWorkspace.vue)查看执行 ID、动作结果与[逐轮明细](../../src/features/tasks/ExecutionSteps.vue)。按任务权限读取，空结果不推测其他用户是否执行过。 |

[API 适配](../../src/api/mud.ts)消费 Mud 生成 SDK、响应 Schema 和错误 Schema。工作空间和会话由现有控制器提供，切换范围会取消请求并丢弃旧响应。生产授权、版本选择、签发和实际执行结果以服务端为准。

## 草稿、发布与恢复

[命令状态](../../src/features/plugins/work-plugin.ts)分开记录本地输入、已保存草稿和当前发布。提交包含命令 ID、基线版本和草稿修订。重复点击被锁定，网络中断或 RESULT_UNKNOWN 在本页保留原请求核对。服务明确以 UNAVAILABLE 拒绝后解除编辑锁。任务提交的版本冲突会释放旧请求并保留当前输入，刷新选项后按动作身份与字段类型回填供核对。浏览器存储不保存输入值。修订冲突保留输入并提示重新读取。确认发布后重新读取当前版本。时间线只读成功发布，上一版按成员过滤。历史还原覆盖所选成员草稿，再次发布才生效。还原当前版本经确认丢弃该草稿及未保存的变更，不触发线上退回。未发布的新成员可删除草稿。

[步骤编辑器](../../src/features/plugins/ActionFlowEditor.vue)在输入、步骤和输出之间展示来源与引用。首步打开企微，按操作元数据编辑常量、输入、前序输出和固定资源。支持插入、复制、移动、删除、多条件分支和只读操作的次数或逐项循环。缺失来源保留原路径并提示。样例演算仅预览单项映射和判断，不调用终端。真实试跑使用已发布动作的任务入口。未开放的模型和发送入口不作为可执行步骤。

[资源编辑器](../../src/features/plugins/WorkResourceEditor.vue)支持 PNG 主图、最多三张变体、替换、移除和窗口区域。浏览器本地解码样图，图片提交应用选区编码，区域提交相对窗口的四项比例。可按数字微调，企微版本及 DPI 可留空。当前执行环境支持 5.0.16.6016 与 96 DPI。引用提示取当前可见的发布和草稿定义，打开或还原动作时，缺失的版本按资源 ID 与版本从成功发布记录补读。自动查询最多 32 页，每次只读取尚缺版本对应的快照。可从「历史资源」继续分页选取具体版本。无权或不存在时保留原引用并提示。

## 兼容入口

「签名包登记与历史版本」进入 `/workspaces/:workspaceId/plugin-versions`，按原授权登记、验签及启用。原固定路径 `/workspaces/:workspaceId/plugins/:pluginId/versions/:version` 和末尾 `/actions`、`/resources` 保留，支持旧版定义和固定发送任务。旧绝对像素区域不自动换算。

## 验证

[插件原型](../prototypes/plugins.html) · [已确认的编辑样稿](../../../docs/iterations/2026-12-plugin-action/prototype/action-editor.html) · [旧版定义原型](../prototypes/plugin-authoring.html) · [TC-SAGE-017](../test-cases/TC-SAGE-017.md)。浏览器检查采用合成响应，真实跨工程联验单独记录。
