# 工作插件与环境操作

Sage 从「工作插件」进入已获准的插件目录。业务边界见 [US-014](../../../docs/product/stories/US-014-登记插件版本并查看其支持的操作.md)、[US-015](../../../docs/product/stories/US-015-定义并发布一个单步动作.md) 和 [US-044](../../../docs/product/stories/US-044-为动作定义多个步骤和输出.md)。页面沿用麦芽主题与共享 PageHeader、ListToolbar、CursorPagination、StatusText，确认和历史使用 PrimeVue Dialog。

## 页面与接口

| 入口 | 事实及行为 |
| --- | --- |
| `/workspaces/:workspaceId/plugins` | [目录](../../src/features/plugins/WorkDirectory.vue)按游标追加，按插件身份展示当前发布标签、草稿和成员数。管理员可创建空插件，首次发布前不提供安装入口。 |
| `/workspaces/:workspaceId/plugins/:pluginId` | [插件详情](../../src/features/plugins/WorkPluginDetail.vue)按需加载。获准用户查看动作、资源和发布历史。管理入口依据 Mud 的 canManage。版本详情可查发布时保存的完整定义。 |
| `/workspaces/:workspaceId/plugin-actions` 和 `/workspaces/:workspaceId/plugin-resources` | [成员列表](../../src/features/plugins/WorkMembers.vue)展示有权查看的跨插件成员。按名称、发布状态、插件、入口和环境或资源类型查询。追加插件 ID 可筛选，追加插件 ID 和成员 ID 则打开编辑页。新建使用 new、new-image 或 new-region。列表条件、游标和焦点只在本次会话保存。未保存时页内、侧栏及浏览器后退均可继续、保存后离开或放弃。 |
| `/workspaces/:workspaceId/plugin-operations` 和工作环境 → 企业微信 | [操作分组](../../src/features/plugins/WorkOperations.vue)共用一张分区表，按名称、标识、分组、用途和输入输出字段搜索。工作环境的链接追加实例路径缩小范围，重新聚焦刷新操作候选。编辑器按动作环境使用同一接口。通用与企微专属操作分别给出用途、输入输出和限制。打开[操作详情卡片](../../src/features/plugins/WorkOperationDetail.vue)可核对输入类型、必填项、范围、枚举、返回字段路径、核验依据和重试限制。目录可用性不代表终端就绪。 |
| 终端 | 已签发版本沿用[安装页面](terminals.md#plugin-安装)，按授权选择设备并查看每台期望与实际版本、失败及重试。 |
| 任务 | [发布表单](../../src/features/tasks/FixedTasksWorkspace.vue)按工作插件展示已发布的企微动作，独立分页读取动作与执行账号。提交固定插件和动作引用及类型化输入。非发送动作无收件人和消息。 |
| 执行记录 | [动作记录](../../src/features/plugins/WorkExecutions.vue)按动作 ID 查询可见任务并显示创建时间、终端与版本。动作行按 Mud 摘要展示最近实际执行，单独读取最近任务详情。绑定与退出沿用系统结果，不查询普通任务。未收到结果时不以任务状态代替。打开[任务详情](../../src/features/tasks/FixedTaskWorkspace.vue)查看执行 ID、动作结果与[逐轮明细](../../src/features/tasks/ExecutionSteps.vue)。按任务权限读取，空结果不推测其他用户是否执行过。 |

[API 适配](../../src/api/mud.ts)消费 Mud 生成 SDK、响应 Schema 和错误 Schema。工作空间和会话由现有控制器提供，切换范围会取消请求并丢弃旧响应。生产授权、版本选择、签发和实际执行结果以服务端为准。

## 草稿、发布与恢复

[命令状态](../../src/features/plugins/work-plugin.ts)分开记录本地输入、已保存草稿和当前发布。提交包含命令 ID、基线版本和草稿修订。重复点击被锁定，网络中断或 RESULT_UNKNOWN 在本页保留原请求核对。服务明确以 UNAVAILABLE 拒绝后解除编辑锁。任务提交的版本冲突会释放旧请求并保留当前输入，刷新选项后按动作身份与字段类型回填供核对。浏览器存储不保存输入值。修订冲突保留输入并提示重新读取。确认发布后重新读取当前版本。时间线只读成功发布，上一版按成员过滤。历史还原覆盖所选成员草稿，再次发布才生效。还原当前版本经确认丢弃该草稿及未保存的变更，不触发线上退回。未发布的新成员可删除草稿。

[步骤编辑器](../../src/features/plugins/ActionFlowEditor.vue)在输入、步骤和输出之间展示来源与引用。可直接选一个通用操作，也可显式插入打开企微。按操作元数据编辑常量、输入、前序输出和固定资源。支持插入、复制、移动、删除、多条件分支和只读操作的次数或逐项循环。缺失来源保留原路径并提示。样例演算仅预览单项映射和判断，不调用终端。真实试跑使用已发布动作的任务入口。未开放的模型和发送入口不作为可执行步骤。

[参数映射](../../src/features/plugins/FlowMappings.vue)按动作输入、前序步骤输出、当前循环和资源分组。可选输入需先补默认值，可在参数下直接设置。读取 `$params.x` 与 `$input.x` 指向同一输入，保存保留原路径。「复用前序步骤的输入」复制兼容且仍有效的常量、资源或引用，不创建新路径。循环序号从 0 开始，逐项循环可选接收参数，也可直接映射当前项。循环变量不能跨步骤使用。点击只能在最近匹配后的 3 秒内使用结果。从定位后到点击前，包括中间步骤的等待上限合计达到 3000 毫秒时编辑器提示重新定位或缩短等待。条件与动作输出不引用循环变量。

[步骤设置](../../src/features/plugins/StepSettings.vue)提供名称、分组、说明。操作和循环的执行前、执行后可独立配置固定或随机等待，每段为 0 至 10000 毫秒。仅普通只读操作允许配置 1 至 3 次重试及 100 至 5000 毫秒间隔。切换模式时移除互斥字段。未配置时沿用旧定义。

内置发送、绑定与退出固定归属 default。v5 运行分支与新编辑模板分开显示。可直接编辑动作名称、步骤信息、前后等待与各环节核验超时（1 至 20 秒）。使用「提取为动作参数」可将固定超时变成同一动作多步共用的参数。在动作输入修改名称或秒数并反查引用，解除全部引用后才可删除。单次核验达到条件即可继续，多环节分别计时。步骤顺序和业务输入输出只读。提交前再次核验可选，关闭后仍保留必需校验。

[内置资源详情](../../src/features/plugins/BuiltinResourceView.vue)按 Mud 的 `builtinSource` 展示文件、内容及关联动作和步骤。在内置步骤中可打开资源，只读资源不能用于普通映射、迁移或历史替换。

[归属变更](../../src/features/plugins/work-move.ts)记录两边发布基线。已发布成员只在确认发布后切换归属，原资源保留。按使用的固定版本去重，逐项复制或显式选择同类型且适配条件相容的目标资源。未发布成员保存即切换，待发布副本仅本草稿可选。移动时间线按成员版本排序，分页回查原插件。已提交任务和安装不受编辑影响。

[资源编辑器](../../src/features/plugins/WorkResourceEditor.vue)支持 PNG 主图、最多三张变体、替换、移除和窗口区域。浏览器本地解码样图，图片提交应用选区编码，区域提交相对窗口的四项比例。可按数字微调，企微版本及 DPI 可留空。当前执行环境支持 5.0.16.6016 与 96 DPI。引用提示取当前可见的发布和草稿定义，打开或还原动作时，缺失的版本按资源 ID 与版本从成功发布记录补读。随动作一起发布的资源副本按快照资源清单匹配，跳过无关版本。资源时间线和历史资源选择按资源 ID 和成员版本去重。副本首次发布取最早出现的快照，分页边界需加载更早版本再确定。自动查询最多 32 页，每次只读取尚缺版本对应的快照。可从「历史资源」继续分页选取具体版本。无权或不存在时保留原引用并提示。

## 兼容入口

「签名包登记与历史版本」进入 `/workspaces/:workspaceId/plugin-versions`，按原授权登记、验签及启用。原固定路径 `/workspaces/:workspaceId/plugins/:pluginId/versions/:version` 和末尾 `/actions`、`/resources` 保留，支持旧版定义和固定发送任务。旧绝对像素区域不自动换算。

## 验证

[插件原型](../prototypes/plugins.html) · [目录和移动样稿](../../../docs/iterations/2026-12-plugin-action/prototype/plugin-workspace.html) · [已确认的编辑样稿](../../../docs/iterations/2026-12-plugin-action/prototype/action-editor.html) · [旧版定义原型](../prototypes/plugin-authoring.html) · [TC-SAGE-017](../test-cases/TC-SAGE-017.md)。浏览器检查采用合成响应，真实跨工程联验单独记录。
