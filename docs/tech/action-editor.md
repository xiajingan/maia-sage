# 执行动作、资源与操作目录

从[工作环境](workspace-ui.md#工作环境与任务创建)分别管理执行动作、执行资源。绑定、登录、退出预览和退出动作支持本人调试，保留系统用途，不可共享、另存或由普通动作调用。系统发送预设可在获权后改名另存。操作目录按当前工作空间和企业实例读取 `/api/mud/v1/automation-assets/operations`。

[核验对话框](../../src/features/terminals/TerminalBindingDialog.vue)列出准备企微登录、扫码后完成绑定和打开工作台应用的入口。执行动作列表搜索“核验”可找到再次核验共用的绑定动作及其打开工作台子动作。在子动作中选择“定位搜索结果点击步骤”可以直接检查 `click_result`。查看或编辑动作不触发核验。

## 操作契约与工作环境锚点

Sage 消费 Mud 的 `ListWorkOperationsResponse`，实际可选项由授权目录给出。已退出目录的历史操作只显示原映射供核对。操作详情及步骤表单共用[操作约束卡片](../../src/features/actions/OperationContract.vue)，展示适用入口、最低 Celt 版本、前置条件、影响、成功后状态和失败情况。默认值只在未映射时生效。可选输出优先按契约过滤，需要匹配位置的下游步骤只能在有命中证据的路径引用。重试要求操作声明为只读且契约允许。

粘贴、按键和组合键的 `focused_control` 证据核对当前输入控件，历史 `search_focus` 仍显示搜索框焦点。粘贴常量、片段的文本入参、动作默认值及任务初始赋值支持多行，保留空格与换行。提交 Enter 限有权的绑定或发送入口且只允许一次。实际目标与授权由终端复核。

[操作选择器](../../src/features/actions/work-labels.ts)按环境、可用性和主动作入口筛选。片段不预设调用者，展开后的授权由 Mud 与 Celt 再核对。切换步骤时保留合法映射，已有草稿的不可用项仍显示以供修订。

Stem 在派发时准备会话和正文入口，按任务阶段开放。发送动作及其片段用 `read_entity` 选择已登记的 `stem.open_chat.v1` 或 `stem.sidebar_draft.v1`，分别读取本轮开聊、填入回执。终端持有凭据，Sage 只提交接口标识常量，不接收请求地址、密钥或变量。开聊回执与目标会话组合判断 `chat_ready` 成立后，由宿主处理开始许可。获准后在目标单聊侧栏填入正文。核对本轮填入回执和输入焦点后，按一次回车。H5 调用及失败边界见[企微账号与当前任务](workspace-ui.md#企微账号与当前任务)。

[画布选项](../../src/features/actions/registered-options.ts)依据 Celt 登记、Mud 授权下发的枚举提供选择。固定字段使用常量，新增步骤时唯一选项自动填入，多个选项需本人选择。窗口指令 `window_command` 的启动仅限 `absent` 或 `expired`，激活仅限 `background`、`scan` 或 `existing`，关闭仅限 `expired`。过期后先请求关闭，再用 `window_check` 确认原窗口已关闭，才可重新启动。`use_window` 选择已登记应用。`verify_view` 按入口核验发送目标或绑定页面受理状态，仅前者可选主题和草稿区域。`count_matches` 统计己方同文消息，`capture_region` 仅在退出预览时采集已登记身份区域。提交后的 `inspect_region` 固定使用 `region_ref=wecom.chat.composer.v1` 与 `rule=empty`，终端通过本地截图返回 `empty` 布尔值。新版参考动作最多读取三轮，不重复按回车，不依赖同文计数或正文识别。输入区清空无法证明消息送达。实际授权和窗口身份由终端核对。

旧版窗口、会话、页面受理、消息统计、身份采集、`prepare_handoff`、`read_handoff` 和 `start_task` 步骤均不可新增或复制。历史定义保留原节点和映射供只读核对，编辑时需核对下游引用并更换或移除旧操作后再保存。见 [TC-SAGE-017](../test-cases/TC-SAGE-017.md)。

## 编辑交互

[资产详情](../../src/features/automation/AssetEditor.vue)提供名称、工作环境、草稿、正式版本和共享。管理者在[步骤画布](../../src/features/actions/FlowPath.vue)上从输入到输出逐项检查。每条主线和分支连线的加号指定插入位置，选择器显示本组位置，选定操作后打开新节点的配置。分支允许操作和已发布的同环境子动作。原分支为继续、跳过或结束时，选择器先提示原去向和汇合影响，取消不写草稿。只读视图和已达 64 步的动作隐藏插入控件。

[动作编辑器](../../src/features/actions/ActionFlowEditor.vue)和[参数映射](../../src/features/actions/action-flow.ts)依据输入、操作目录、资源及前序结果配置步骤。条件两侧分别访问本侧和主线的前序结果，汇合时按声明暴露输出。操作的等待、失败策略和允许的重试由[步骤设置](../../src/features/actions/StepSettings.vue)展示。资源按 ID 和版本固定，区域使用[百分比换算](../../src/features/actions/region-percent.ts)。见[动作原型](../prototypes/action-editor.html)。

## 草稿、发布与恢复

[编辑器](../../src/features/automation/AssetEditor.vue)只对带 `preset` 的系统动作和模板开放原地编辑。名称、用途和环境固定。变更停止 650 毫秒后按修订号串行保存个人草稿。保存期间可继续编辑，后续修改在上一笔成功后提交。打开关联动作或站内跳转前先保存，返回时重新读取草稿。普通资产仍使用手动保存，离开未保存修改时须确认。

预置的 `version` 用于引用，个人版显示 `preset.userVersion`。恢复默认时，无个人版仅删除草稿，已有个人版则保存默认草稿。发布前列出 Mud 给出的本人预置流程影响范围，一次确认连同 `impactDigest` 提交。本人后续操作使用新版本，已提交任务及普通资产的固定引用不变。修订冲突保留本地输入，结果未知时停用提交并提示先回列表核对，不能自动重发。正式资产另存为新名称前展示依赖范围，签名交付由平台处理。

## 验证

见 [TC-SAGE-012](../test-cases/TC-SAGE-012.md)、[TC-SAGE-014](../test-cases/TC-SAGE-014.md)、[TC-SAGE-015](../test-cases/TC-SAGE-015.md) 和 [TC-SAGE-017](../test-cases/TC-SAGE-017.md)。
