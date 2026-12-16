# 工作插件与环境操作

Sage 从「工作插件」进入已获准的插件目录。业务边界见 [US-014](../../../docs/product/stories/US-014-登记插件版本并查看其支持的操作.md)、[US-015](../../../docs/product/stories/US-015-定义并发布一个单步动作.md) 和 [US-044](../../../docs/product/stories/US-044-为动作定义多个步骤和输出.md)。页面沿用麦芽主题与共享 PageHeader、ListToolbar、CursorPagination、StatusText，确认和历史使用 PrimeVue Dialog。

## 页面与接口

| 入口 | 事实及行为 |
| --- | --- |
| `/workspaces/:workspaceId/plugins` | [目录](../../src/features/plugins/WorkDirectory.vue)按游标追加，按插件身份展示当前发布标签、草稿和成员数。管理员可创建空插件，首次发布前不提供安装入口。 |
| `/workspaces/:workspaceId/plugins/:pluginId` | [插件详情](../../src/features/plugins/WorkPluginDetail.vue)按需加载。获准用户查看动作、资源和发布历史。管理入口依据 Mud 的 canManage。版本详情可查发布时保存的完整定义。 |
| `/workspaces/:workspaceId/plugin-actions` 和 `/workspaces/:workspaceId/plugin-resources` | [成员列表](../../src/features/plugins/WorkMembers.vue)展示有权查看的跨插件成员。按名称、主动作或子动作、发布状态、插件、入口和环境或资源类型查询。追加插件 ID 可筛选，追加插件 ID 和成员 ID 则打开编辑页。新建使用 new、new-image 或 new-region。列表条件、游标和焦点只在本次会话保存。未保存时页内、侧栏及浏览器后退均可继续、保存后离开或放弃。 |
| `/workspaces/:workspaceId/plugin-operations` 和工作环境 → 企业微信 | [操作分组](../../src/features/plugins/WorkOperations.vue)共用一张分区表，按名称、标识、分组、用途和输入输出字段搜索。工作环境的链接追加实例路径缩小范围，重新聚焦刷新操作候选。编辑器按动作环境使用同一接口。通用与企微专属操作分别给出用途、输入输出和限制。打开[操作详情卡片](../../src/features/plugins/WorkOperationDetail.vue)可核对输入类型、必填项、范围、枚举、返回字段路径、核验依据和重试限制。目录可用性不代表终端就绪。 |
| 终端 | 已签发版本沿用[安装页面](terminals.md#plugin-安装)，按授权选择设备并查看每台期望与实际版本、失败及重试。 |
| 任务 | [发布表单](../../src/features/tasks/FixedTasksWorkspace.vue)按工作插件展示已发布的企微动作，独立分页读取动作与执行账号。提交固定插件和动作引用及类型化输入。非发送动作无收件人和消息。 |
| 执行记录 | [动作记录](../../src/features/plugins/WorkExecutions.vue)按动作 ID 查询可见任务并显示创建时间、终端与版本。动作行按 Mud 摘要展示最近实际执行，单独读取最近任务详情。绑定与退出沿用系统结果，不查询普通任务。未收到结果时不以任务状态代替。打开[任务详情](../../src/features/tasks/FixedTaskWorkspace.vue)查看执行 ID、动作结果与[步骤路径、实际尝试次数、命中分支和旧包轮次](../../src/features/tasks/ExecutionSteps.vue)。按任务权限读取，空结果不推测其他用户是否执行过。 |

[API 适配](../../src/api/mud.ts)消费 Mud 生成 SDK、响应 Schema 和错误 Schema。工作空间和会话由现有控制器提供，切换范围会取消请求并丢弃旧响应。生产授权、版本选择、签发和实际执行结果以服务端为准。

## 编辑交互

遵守[页面导航、标题与焦点](workspace-ui.md#页面导航标题与焦点)。工作插件、插件动作、插件资源和可用操作共享紧凑列表结构。新建插件在短表单中填写标识并创建，空插件显示从未发布。

新建、已有和 default 预置动作共用编辑器。独立返回行下方的对象头部允许直接改名，集中展示所属插件、工作环境、草稿与发布、最近执行及版本入口。动作输入只声明参数。动作输出选择类型兼容的来源。先点击添加，再在[参数对话框](../../src/features/plugins/ParameterDialog.vue)中填写，取消不产生空字段。

[动作编辑器](../../src/features/plugins/ActionFlowEditor.vue)与[映射模型](../../src/features/plugins/action-flow.ts)只使用操作声明、资源、动作参数和前序输出。定位匹配框可作为点击输入。失败后允许继续的定位，需在判断成功的路径使用匹配框。按钮所在的 H5 页面、原生窗口、宿主 SDK 和业务请求由具体动作及运行环境处理。

[插件编辑入口](../../src/features/plugins/PluginActionEditor.vue)提供入口说明，按需接入[旧包读取规则](../../src/features/plugins/legacy-action.ts)和[原有核验参数](../../src/features/plugins/LegacyStepMappings.vue)。新增步骤始终使用授权目录，不向目录加入旧包私有步骤。已有任务保持原有读取方式。

[添加步骤](../../src/features/plugins/StepPicker.vue)默认追加，也能选择插入点。操作按通用和当前环境分区，引用子动作固定版本，[条件](../../src/features/plugins/FlowCondition.vue)按 AND 或 OR 分组并设置成立与不成立路径。两侧可分别添加操作、引用片段并映射汇合输出，或直接继续、成功结束、失败结束。新步骤只取授权目录。更换前说明旧参数的清理范围，保留步骤标识与说明。检查器只呈现当前节点，引用可跳往声明处。改变顺序或删除导致引用失效时列出受影响字段。

[仅作为子动作与引用样稿](../prototypes/action-editor.html)对应 US-044。新定义提交 kind，action 允许入口调用，sub_action 仅允许同插件、同环境的动作引用。默认选项取已发布快照，已引用旧版本按[发布历史](../../src/features/plugins/pinned-resources.ts)精确补读，不自动替换。更换引用时列出新旧版本的输入输出增减、类型及必需性变化。前端排除已知循环，发布时由 Mud 验证完整依赖。涉及片段的移动需先处理引用。

输入、输出和汇合输出声明字段标识、说明及必需性。输入可设默认值，输出随来源继承类型。支持四种标量和一层数组、对象。[结构声明](../../src/features/plugins/FieldShape.vue)指定数组元素类型或对象子字段。编辑器和任务表单复用[结构化值控件](../../src/ui/StructuredValue.vue)，按类型录入，保留空集合、0 和 false。任务刷新选项仅回填声明兼容的输入。

## 草稿、发布与恢复

[命令状态](../../src/features/plugins/work-plugin.ts)分开记录本地输入、已保存草稿和当前发布。提交包含命令 ID、基线版本和草稿修订。重复点击被锁定，网络中断或 RESULT_UNKNOWN 在本页保留原请求核对。服务明确以 UNAVAILABLE 拒绝后解除编辑锁。任务提交的版本冲突会释放旧请求并保留当前输入，刷新选项后按动作身份与字段类型回填供核对。浏览器存储不保存输入值。修订冲突保留输入并提示重新读取。确认发布后重新读取当前版本。时间线只读成功发布，上一版按成员过滤。历史还原覆盖所选成员草稿，再次发布才生效。还原当前版本经确认丢弃该草稿及未保存的变更，不触发线上退回。未发布的新成员可删除草稿。

[步骤编辑器](../../src/features/plugins/ActionFlowEditor.vue)在输入、步骤和输出之间展示来源与引用。选中主线或分支中的操作步骤后，参数检查器在输入映射之前显示「当前操作」、目录名称、技术 ID 和用途。下拉和「更换操作」对话框采用相同的[目录分组](../../src/features/plugins/work-labels.ts)，按通用和当前环境筛选，后者还可切换步骤类型。只读检查器不可修改。无输入操作明确显示无需填写参数，Windows 会话与企微登录状态分别说明。企微控件与期望登录状态的枚举显示中文，保存原值。

[更换操作](../../src/features/plugins/action-flow.ts)按新操作的输入和输出声明立即重算字段及可用来源。步骤标识、名称、说明、分组、等待和失败策略保持不变。仅保留同名、类型兼容且满足范围、枚举、引用作用域和固定资源版本检查的映射。目标允许重试时沿用重试配置。若需移除映射、清除重试或导致下游引用失效，先在草稿副本上检查并列出影响，由作者确认或取消。确认后失效来源保留原路径并提示。样例演算仅预览单项映射和判断，不调用终端。真实试跑使用已发布动作的任务入口。未开放的模型和发送入口不作为可执行步骤。

[参数映射](../../src/features/plugins/FlowMappings.vue)按动作输入、前序步骤输出和资源分组。新定义使用 $input.x、$find.successed 和 $find.output.match。[分支作用域](../../src/features/plugins/flow-branches.ts)限制本侧引用并在复制时重建内部标识。旧定义保留原路径和循环语义。显式[升级](../../src/features/plugins/flow-upgrade.ts)前须处理循环、跳过和旧状态引用。可选输入需先补默认值，从步骤跳到动作输入进行设置。读取 `$params.x` 与 `$input.x` 指向同一输入，保存保留原路径。「复用前序步骤的输入」复制兼容且仍有效的常量、资源或引用，不创建新路径。循环序号从 0 开始，逐项循环可选接收参数，也可直接映射当前项。循环变量不能跨步骤使用。点击只能在最近匹配后的 3 秒内使用结果。从定位后到点击前，包括中间步骤的等待上限合计达到 3000 毫秒时编辑器提示重新定位或缩短等待。条件与动作输出不引用循环变量。

[步骤设置](../../src/features/plugins/StepSettings.vue)提供名称、分组、说明。三类步骤均默认失败即结束，执行前、执行后可独立配置固定或随机等待，每段为 0 至 10000 毫秒。新版仅获准只读操作可配置 0 至 10 次重试，正数可设 100 至 5000 毫秒间隔。最终失败后才应用失败即结束策略。切换模式时移除互斥字段。未配置时沿用旧定义。

发送、绑定与退出三个业务入口使用 default 的四个主动作，沿用系统调用权限。列表与编辑器仅显示实际声明的输入输出。三项入口共用普通步骤选择与映射，允许调整任意步骤，包括删除、替换、排序、引用子动作、添加判断和修改失败策略。新版的打开企微操作没有首位限制。系统调用时必填输入需有默认值。

[动作详情](../../src/features/plugins/WorkPluginDetail.vue)根据管理视图的内置入口、初始模板标记和草稿状态判断是否可直接保存首份草稿。[四个主动作](../../src/features/plugins/action-entries.ts)的新版示例需要 Celt 0.3.29 或以上。发送与绑定分别核验新增消息和绑定结果。任务 H5 仍按 actionVersion 2 打开会话、在侧边栏填入正文。发布只更新定义。

「退出企微确认」使用 exit_preview，未发布且无草稿时可直接保存，不补查旧版模板。「确认后退出企微」沿用 exit 并保留 exitPhase 为 confirmed。前者只采集身份预览，后者须经本轮确认后重新定位，核验登录页。两次执行固定同一插件版本。历史 exit 没有 exitPhase，编辑或升级格式时也不会自动补写。

管理员编辑 default 的旧退出主动作（ID 3，kind 为 action）时，可选「改为确认后退出」。确认只在本地设置 exitPhase 为 confirmed，保留名称、步骤和映射。取消不会改变编辑内容。请检查并移除重复的预览步骤，确认第二项会重新定位，再保存草稿和发布。实际使用的插件版本须同时包含两个动作。

控件属性定位可选控件角色、名称、名称匹配方式、窗口范围和区域。更换为文字定位时保留兼容的窗口范围和固定区域，移除字段前需确认。普通点击限当前授权工作环境内可复核的控件，敏感提交另行授权。回车提交仅供发送、绑定及其引用的片段，次数留空或填常量 1。最终权限与运行时复核由服务端与终端负责。

旧草稿与已发布版本按原内容展示。旧版系统动作必须显式升级，转换引用并沿用已有字段标签补充说明。已停用的[旧步骤](../../src/features/plugins/LegacyStepMappings.vue)只读展示原核验配置及关联资源，须逐项替换或删除后才能保存。打开页面、执行升级、切换步骤均不提交写入。

[初始资源详情](../../src/features/plugins/BuiltinResourceView.vue)展示文件、内容及使用位置。原件只读，固定版本可与自建资源一样从参数映射中选取。移动动作时按依赖复制或选择目标插件的兼容版本。

[归属变更](../../src/features/plugins/work-move.ts)记录两边发布基线。已发布成员只在确认发布后切换归属，原资源保留。按使用的固定版本去重，逐项复制或显式选择同类型且适配条件相容的目标资源。未发布成员保存即切换，待发布副本仅本草稿可选。移动时间线按成员版本排序，分页回查原插件。已提交任务和安装不受编辑影响。

[资源编辑器](../../src/features/plugins/WorkResourceEditor.vue)支持 PNG 主图、最多三张变体、替换、移除和窗口区域。浏览器本地解码样图，图片提交应用选区编码，区域提交相对窗口的四项比例。可按数字微调，企微版本及 DPI 可留空。当前执行环境支持 5.0.16.6016 与 96 DPI。引用提示取当前可见的发布和草稿定义，打开或还原动作时，缺失的版本按资源 ID 与版本从成功发布记录补读。随动作一起发布的资源副本按快照资源清单匹配，跳过无关版本。资源时间线和历史资源选择按资源 ID 和成员版本去重。副本首次发布取最早出现的快照，分页边界需加载更早版本再确定。自动查询最多 32 页，每次只读取尚缺版本对应的快照。可从「历史资源」继续分页选取具体版本。无权或不存在时保留原引用并提示。

## 兼容入口

「签名包登记与历史版本」进入 `/workspaces/:workspaceId/plugin-versions`，按原授权登记、验签及启用。原固定路径 `/workspaces/:workspaceId/plugins/:pluginId/versions/:version` 和末尾 `/actions`、`/resources` 保留，支持旧版定义和固定发送任务。旧绝对像素区域不自动换算。

## 验证

[插件原型](../prototypes/plugins.html) · [目录和移动样稿](../../../docs/iterations/2026-12-plugin-action/prototype/plugin-workspace.html) · [已确认的编辑样稿](../../../docs/iterations/2026-12-plugin-action/prototype/action-editor.html) · [旧版定义原型](../prototypes/plugin-authoring.html) · [TC-SAGE-017](../test-cases/TC-SAGE-017.md)。浏览器检查采用合成响应，真实跨工程联验单独记录。
