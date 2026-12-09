# Sage 工作台界面

[US-098](../../../docs/product/stories/US-098-在统一的工作台中辨认状态并处理需要关注的事项.md) 统一现有工作台页面及独立入口的导航、状态和操作。产品规则见[工作台交互约束](../../../docs/product/constraints/acceptance.md#sage-工作台的导航状态与操作)。

## 共享层

Sage 以 PrimeVue Aura 和 `src/styles/tokens.css` 的语义变量实现麦芽主题。桌面顶栏高 3.75rem，侧栏宽 12.5rem，正文随视口缩放。主要控件最小高度为 2.75rem，键盘焦点环与悬停、选中状态分别显示。业务页面提供资源事实、过滤范围、获准操作和查询动作。[US-099 麦芽迁移](../../../docs/product/stories/US-099-在不同入口用一致的麦芽界面看清工作范围与结果.md)

已登录时侧栏展示当前工作空间及同级导航，当前页带可读 `aria-current`。企业实例与通讯录、终端与账号或任务视图提供相应上级入口。企微内嵌首页继续使用原生「配置」折叠入口，独立绑定表单保留原生控件、标志和提交规则。身份、授权、资源读取、审核与保存以现有服务契约为准。

已登录工作台使用暖白顶栏、浅色导航和叶绿主操作。导航以嵌套列表呈现上级入口与当前子页，用细侧线标识当前位置。平级列表页保留供读屏定位的一级标题，主要操作与查询工具紧邻。桌面侧栏贴近视口左边，随实际顶栏高度填满剩余视口，正文区域独立限宽。窄屏导航紧贴顶栏排列，随可用宽度换行，正文与导航之间保留分隔线。

从账号、任务或企业实例列表进入详情时，当前浏览器历史条目关联该页搜索条件、游标、对象 ID 和列表中的任务名。页面返回按钮和浏览器后退都恢复同一个列表条目，重新向 Mud 读取该页。仍可访问对象时焦点回到原行的详情操作；对象消失时转到可用分页操作或列表区。用户在读取期间已移动的焦点保持原位。游标和对象 ID 只存于当前 SPA 会话内存，历史记录保存随机关联键。会话切换清除这些关联；直接打开详情时，返回入口打开列表首页。

### 共享组件与调用位置

组件从 `src/ui/<组件名>.vue` 导入。基础按钮采用 PrimeVue 的动作层级和禁用态。行菜单项由当前页面根据允许操作生成。

| 组件 | 公开接口与职责 | 消费者与核验 |
|---|---|---|
| BrandMark、StandaloneHeader | BrandMark 渲染双叶芽标和 Maia 字标；StandaloneHeader 提供品牌顶栏和跳至正文链接。 | App、企微账号页、绑定页和姓名授权独立返回页。 |
| PageHeader、ResourceHeading | PageHeader 接收 title、description、focusTitle、titleId、compact 及 breadcrumb、actions 插槽；ResourceHeading 接收对象 title 和展示状态的默认插槽。 | 任务、账号和企微实例详情的页面标题与对象状态。 |
| StatusText、ResourceMenu | StatusText 接收 label、tone。ResourceMenu 接收 items 和可选 describedby，各菜单项包含 label、可选 disabled、danger，以及 select(trigger)。 | 终端行、账号行与详情。打开 Dialog 后用原触发点恢复焦点。 |
| ResourceRow | identity、status、metadata、actions 具名插槽；selected 表示当前行已选或展开。消费者在容器启用 inline-size 查询以适应窄屏。 | [终端列表](../../src/features/terminals/TerminalWorkspace.vue)和[账号列表](../../src/features/accounts/AccountWorkspace.vue)保留各自的对象标识、按权限显示的操作和姓名控件。 |
| ListToolbar | searchLabel 与 v-model 提供原生搜索框，maxLength 控制输入上限，count 独立播报结果。默认插槽提供业务筛选与优先事项按钮，actions 容纳刷新或发布。 | 任务、账号、终端、员工列表和有多个实例或游标的工作环境。 |
| CursorPagination | hasFirst、hasNext 控制可用方向，busy 决定禁用态，firstLabel、nextLabel 可选；first 和 next 事件由页面处理。 | [账号列表](../../src/features/accounts/AccountWorkspace.vue)、[任务列表](../../src/features/tasks/FixedTasksWorkspace.vue)、终端及联系人各自管理游标。[分页状态回归](../../tests/cursor-pagination.test.ts) |

## 构建与验收

Test 网关仅在 Sage HTML 响应生成一次随机样式 nonce，将同值写入 HTML meta 和该响应的 `style-src`。Sage 将 nonce 交给 PrimeVue 的样式注入配置。脚本、表单、嵌入页面、网络和资源路径继续按原 CSP 限定。静态资源文件及其摘要按原方式验证，历史制品可继续使用原 CSP。[PrimeVue CSP 配置](https://v4.primevue.org/configuration#csp)

可复验基线包含 Chrome 桌面 1440 × 900、窄屏及放大字体。验收从已登录与独立入口进入每个真实页面，并检查键盘操作、焦点、滚动范围、状态不依赖颜色及企微绑定控件。功能数据以正常入口、测试替身及用户 Test 走查的各自证据为准。

终端列表读取 Mud 的当前绑定投影。已绑定行显示企微标识并保留详情入口，成功绑定立即补查，进行中的旧读取不能覆盖结果。详情仅在当前用户可查看该账号时查询官方姓名引用。账号页读取本空间获授权的 Account，首次空态进入终端。每个账号列表项将姓名、状态、关联终端及操作放在同一资源行组件中。窄屏下四个区域重排，长名称可换行，状态入口随对象显示。普通浏览器读取受权账号的姓名配置时并行预取官方 SDK 资源，签名返回后才执行 SDK 和核验企微会话。原生企微继续沿用当前 SDK 初始化链路。交互示例见[账号原型](../prototypes/accounts.html)。

使用浏览器 Performance 的 `maia.wecom.names.<page>.*` 排查工作账号姓名。账号列表时间从业务读取开始，详情从姓名配置请求开始。后续阶段记录签名、SDK 排队及初始化、企微会话、节点挂载和首个节点的官方有数据事件。每个页面类型仅保留最近一次访问或主动重试的测量，失败记录为 `failed`。自动续签不会覆盖首屏样本。只保留固定名称和单调时钟区间，无数据上传。

登录成功且恢复页面后，Sage 可后台读取账号首页。存在已绑定的企微账号时，用 `X-Maia-Name-Preparation: 1` 向姓名配置接口请求提前签名。成功响应为空，浏览器随后预取公开 SDK。实际进入账号页仍读取当前列表并发起正常配置请求，Mud 重新核对当前 Maia 权限、绑定及已发布的本地范围后使用适用的预签。登录回跳直接落到账号页时沿用实际页面的读取。后台拒绝或超时不改变前台登录状态，退出时取消后台请求。

个人终端所有者可从工作台行菜单打开「重命名」。保存确认后更新原终端行，再核对当前列表，丢弃更早开始的读取。标题、绑定与任务入口使用已指定的显示名称，详情保留 Windows 设备名。服务端接受名称前重新检查终端接入状态与所属关系。

## 列表查询范围

任务使用 Mud 的 `listFixedTasks` 和 `includeCounts=true`。名称按字面包含匹配，账号按完整 ID 匹配，`status` 为五种任务状态之一。任务与通讯录共用 `ListSearch`。任务工具区可用独立的执行账号 ID 与任务关键词、状态叠加。进入详情后返回时恢复两个搜索条件。企微展示姓名由官方组件呈现。总数应用本次所有条件，需要处理数独立于选中的状态。两项计数缺失时展示读取失败。输入变化从首页查询，清除旧行、游标与计数。结果详情显示列表中的任务名。直接打开的详情按授权响应显示任务编号。执行结果未知时只核对原任务。

账号按当前页的终端名或完整账号 ID 查找，可筛出未绑定账号；终端按本页名称、需处理筛选。联系人先按授权部门读取页面，再按本页可见职位查找。各页面的企微姓名由宿主控件绘制，不读取控件文字参与检索。工作环境单实例直接呈现安装状态，多实例或分页时显示可见实例集合，可按本页企业名称或实例标签及待核对、受限状态筛选。企业实例详情及下级联系人沿原父路径返回，恢复本页筛选与来源操作。任务表格保留名称、执行账号、状态、发布时间四列，类型与名称有区别时列在名称下；窄屏时排队原因和截止时间各自换行。总数仅由任务查询提供。可直接打开[任务原型](../prototypes/fixed-tasks.html)与[账号原型](../prototypes/accounts.html)，对照搜索框、优先入口和返回焦点。
*** Update File: D:/git/maia/maia-sage/企微任务执行页

工作台已绑定成员通过「打开任务执行页」进入 `/task-execution`，单聊侧边栏可直达同一地址。该页使用企微网页授权，OAuth 参数在挂载前清除，页面凭据仅保存在内存。账号页原有绑定、核验和旧版开聊入口继续使用原契约。

页面共用 StandaloneHeader、PageHeader 和 StatusText。进入、恢复前台或「刷新当前任务」触发即时查询；前台单次读取结束四秒后再次读取。授权失效、切换账号、切换执行及后台恢复时撤下旧操作。读取失败显示「暂时无法核实当前任务」，成功空读数显示「暂无正在执行的任务」。[页面](../../src/features/tasks/TaskExecutionPage.vue) · [控制器](../../src/features/tasks/task-execution-page.ts) · [交互样例](../prototypes/task-execution.html)

仅 `wecom.send_message` v2 固定单聊按 Mud 返回的步骤显示操作。工作台按钮可访问名为「打开任务会话：{客户}（执行 {executionId}）」，侧边栏为「填入聊天输入框（执行 {executionId}）」。点击时携本次执行重新领取单次许可，签名后复查宿主入口、固定外部联系人，再执行 SDK 调用并确认交接。Celt 负责核对原生草稿、一次 Enter 和外发证据。

Sage 公共运行配置的可选数组 `wecomWindowsDraftVersions` 保存已在目标 Windows 企微验证为仅写草稿的四段完整版本，缺省为空。每个版本须先核实相同侧边栏、SDK 和固定单聊在 Enter 前无外发、Enter 后恰有一次。页面同时核对当前版本、签名 SDK 返回的 `single_chat_tools` 和 `getCurExternalContact` 的客户标识。候选 `sendChatMessage` 的成功回调只确认交接；宿主行为不明确时由 Celt 核对本次结果。[宿主适配](../../src/features/tasks/task-host.ts) · [SDK 文档](https://developer.work.weixin.qq.com/document/path/100735)
