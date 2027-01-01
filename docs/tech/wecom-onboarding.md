# 企微接入与内部联系人

本文维护 Sage 的安装与联系人页面。授权、实例绑定、范围交集与同步事实由 Mud 提供；跨工程设计见[管理端契约](../../../docs/architecture/management-ui-contracts.md)。官方姓名组件使用 Mud 的临时页面配置，页面不把成员标识作为姓名。

## 已绑定身份的 PC 姓名展示

实例列表和联系人页通过请求头 `X-Maia-Wecom-Binding: 1` 读取服务端 `currentUserWecomBound`。当前 Maia 用户重新登录后，以本次认证响应为准。字段缺失时沿用既有表现；联系人和授权可见名单不能用于推测本人身份。

已绑定用户在普通浏览器进入有效且有联系人的实例页，Sage 默认请求固定联系人页的 `getBoundNameComponentConfig`，使用服务端返回的企业、应用及允许展示的引用。官方 `agentConfig` 和 `WWOpenData.checkSession` 依次成功后才挂载姓名组件。浏览器会话核验失败时说明原因并保留联系人和同步状态。普通网页登录须由本人显式发起。退出、分页、切换范围或当前读取失去权限会清理旧配置与元素。

已绑定用户的 PC 组件成功挂载后，页面在当前配置到期前向 Mud 申请新签名。Mud 重新核对当前访问权限、已发布的本地范围及回调失效状态。每份新配置均重新核验官方浏览器会话。若应答晚于上一份配置的到期时间，页面先收起姓名，待新配置核验成功后恢复。权限拒绝或浏览器会话失效会停止自动续签。

已绑定用户在当前联系人页成功展示姓名后，若自动续签应答通过实例、页面与有效期核对，且返回不同的范围版本，立即收起旧列表，丢弃旧游标并重新读取第一页。重读仍返回已失效的范围版本时保留刷新入口，等待最新范围。首签范围不符、显式授权失败或官方浏览器会话失效只收起姓名组件。

## 页面与客户端

入口位于当前个人工作空间的「工作环境」。安装控制器为 `createWecomPage({api,session})`，联系人控制器为 `createContactPage({api,session})`，均通过同一个 [Mud API adapter](../../src/api/mud.ts) 调用生成方法、校验生成 Schema。Mud 制品版本、摘要和升级方式见[认证依赖](authentication.md#结构与依赖)。

| 页面         | 固定路径                                                              |
| ------------ | --------------------------------------------------------------------- |
| 工作环境     | `/workspaces/:workspaceId/wecom`                                      |
| 原安装结果   | `/workspaces/:workspaceId/wecom/install-operations/:operationId`      |
| 企业接入详情 | `/workspaces/:workspaceId/wecom/instances/:instanceId`                |
| 实例联系人   | `/workspaces/:workspaceId/channel-app-instances/:instanceId/contacts` |

安装状态及实例详情请求发送 `X-Maia-Wecom-Display: 1`，读取 Mud 已核实的可选企业名称。工作环境在名称缺失时显示「企业名称暂不可用」。独立的企业详情和联系人页沿用原可访问事实作为回链标题。联系人页以当前路由和联系人页范围版本核对独立的实例详情，再使用该企业名称。

初次同步等待或执行中，Mud 若返回已核实的企业标识，接入页和详情显示已接入及同步进度，联系人的读取仍由 Mud 按当前范围裁决。

工作环境展示企业微信中的「智能待办应用」。完整读取且确认未安装时，空间管理者可选择成员扫码或管理员安装。已安装时共用信息卡突出企业、通讯录同步、授权范围及最近可信时间。当前企业可以直接进入内部联系人，接入详情保留业务接入、会话存档和终端说明。完整读取中唯一未停用安装优先展示，多条未停用、仅有多个停用记录或结果有后续页时显示待核对。唯一停用安装显示停用状态和接入详情。刷新安装状态位于页头，读取失败且已有安装时注明当前显示上次取得的事实。原接入操作及其可执行下一步放在独立区块，持久链接保持可用。[交互原型](../prototypes/wecom-onboarding.html)提供工作环境和实例详情。

工作环境与实例详情共用 [WecomInstallationFacts](../../src/features/wecom/WecomInstallationFacts.vue)。传入生成客户端响应的 `instance`，用 `showCorporation` 在工作环境增加企业名称；实例详情使用页内对象标题。通讯录状态、当前企微身份、授权依据及最近可信时间分别读取实例响应。仅在范围核实时显示成员本人或管理员指定的授权依据。Mint、Tea 共用该实例；会话存档是否开通和本次安装是否配置终端分别显示，活动实例提供通往终端登记页的入口。实例刷新遇到服务错误时显示上一次读到的资料和「重新读取」，拒绝访问或对象不匹配时清除资料。安装方式由用户选择，按钮消失后将键盘焦点移到「本次接入」；准备重新发起时返回方式选择处。

联系人表格以姓名作为行标题，显示范围内的员工与职位。按部门筛选保留树形层级、展开状态和键盘选择；选中节点同时有浅绿底和左边线。员工和部门分页各自保留游标。员工翻页后，焦点优先交给当前员工分页按钮，部门翻页则优先返回树中的选中节点。维护区用原生展开控件承载授权诊断、同步及原请求核对。[工作环境与同步浏览器检查](../../scripts/check-wecom-browser.mjs)和[官方姓名与部门筛选检查](../../scripts/check-name-browser.mjs)覆盖对应操作；[姓名恢复检查](../../scripts/check-name-recovery-browser.mjs)从实际 main 入口验证独立返回页。

联系人页面的 `pageKey` 为 `instance_contacts`，URL 不携 query/hash，分页 cursor 留在页面内存；跳转主要内容只移动焦点，返回历史或 hash 变化也会清理联系人 URL 的附加部分。实际请求限定 instanceId。根、User、manager 资格来自既有 SessionView，不新增浏览器权限状态。当前 Session 契约只有个人空间 manager，不虚构其他角色数据。

## 接入与原操作恢复

管理者选择成员扫码或管理员入口，服务端返回原 operationId、nextAction、rowVersion 及当前 launch。页面按 launch.kind 呈现当前步骤；管理员接入若要求独立身份核验且 launch.kind 为 member，显示「核验管理员身份」，不改称成员安装。

普通成员接入在原操作页生成当前短期 OAuth 链接的本地二维码，供手机企业微信扫描。同页提供「在企业微信内继续授权」链接。二维码与链接共用现有的工作空间权限和有效期判断，到期或失去继续授权资格时一并移除，临时链接只留在内存。

成员扫码页按原 operationId 在查询完成后每 3 秒继续检查，最多自动检查 200 次，覆盖安装操作的 10 分钟有效窗口。刷新可接续同一轮，切换路由或会话以及服务端返回终态后停止。当 Mud 报告 `nextAction=complete` 且无受控待核验原因时，Sage 持久化本轮尝试和待核对标记后用该 rowVersion 完成一次。结果未知时显示「再次检查本次接入」，后续只读原操作。过期后，原页展示过期状态和服务端允许的重新授权动作。最终接入状态由 Mud 的本轮完成结果确定。

原 admin 安装入口由用户在新窗口打开，保留原 Maia 会话；member 管理员核验同时提供下述手机传递入口。回到原窗口后查询原操作，只有服务端 nextAction 为 complete 时允许提交所见 rowVersion。窗口不开启自动重试、循环授权或原始 code 传递。页面不读取返回页 code，也不通过 postMessage 接收凭据。结果未知时保留原操作并先查询，完成请求未知后在取得新查询结果前关闭完成按钮。

管理员首装遇到可核验的关注通知尚未处理完，服务端返回原操作的 `awaiting_verification`、`authorization_invalidation_pending` 和 `nextAction=complete`。刷新和查询仍读取同一 operationId，用户可在原期限内显式提交最新 rowVersion。若再次核对返回 `operation_authorization_invalidated`，原页显示接入受限，完成入口随服务端动作关闭。这里沿用原结果页及原 API，刷新只发起查询，恢复仍取决于独立的已保存结果资格。

create 尚未返回 operationId 时，页面保留原 clientRequestId 和 mode，由用户明确「核对原发起请求」重复同内容的幂等请求，不生成新 key。已取得 operationId 后只查询原 ID，不重放一次性邀请。已读取的原操作只有服务端允许 start_new 后才可由用户明确重新发起；正常列表对已确认不可读的普通恢复引用另按下述边界处理。

已有实例时，从工作环境进入业务。旧普通接入操作已过期且 Mud 仍允许 `start_new`，来源读回同一操作和版本并确认已保存材料不可用或过期时，管理者可在原操作页点「准备重新发起」。实例清单须完整，且只能包含当前 Workspace 唯一已核实的有效实例。准备时只重查清单，管理者明确选择接入方式后再查原操作与来源，确认仍符合条件才创建。原操作或来源发生变化时返回原结果核对。已保存结果可恢复、既有结果待核对、清单不完整或停用、受限、待核对实例均不会开放该入口。

已有实例的重试沿用现有浏览器存储，补充原操作 ID 作为页面关联。首次创建要求先保存当前工作空间和本次发起请求。创建结果未知时，刷新旧路由、正常列表及其他操作的深链接恢复原请求待核对状态，明确点击后复用原 key。新操作一旦取得 ID 就继续在该操作上查询与使用当前授权链接，刷新只读取。Mud 负责权限、实例、Grant 及范围核验。

sessionStorage 的 `sage.wecom.install` 既有安装分支保存 workspaceId、operationId、kind、非秘密布尔 mustQuery，或尚无结果的原幂等输入；恢复字段见下节。它不存 Bearer、code、launch URL、成员资料或权限。恢复引用只用来查询，归属与 sid 仍由服务端校验。存储不可用时，当前内存查询与已知稳定 operationId 查询仍可使用；complete 必须先成功持久化 mustQuery=true 才能发送，保存失败则停止提交，避免遗留的 false 标记掩盖未知结果。短token恢复在dispatch前挡住complete时，不写已发送标记。成功查询/完成只依据服务端 nextAction 更新标记，query_original 仍保持待核对；缺少该字段的旧格式引用保守视为待核对，须先成功读取才能解除。

正常接入列表仅自动恢复本 Workspace 的已知 operationId。只有保存的 mustQuery 明确为 false、没有未知 create 输入，且该自动查询返回 404 时，页面才继续查询当前 Workspace 实例列表。列表成功后移除这一不可读引用，显示当前列表，由管理者显式开始新的操作。403、显式旧操作深链接或主动查询的 404、列表权限拒绝均显示拒绝。列表 503 或网络错误保留原引用并阻止新建。后续成功读取可清除原先的不可读判断。

从旧深链接返回同一Workspace的正常列表时，组件重新进入已有resume/list流程，取消旧请求并核对当前列表权限；不因复用组件而永久保留旧拒绝，也不把旧拒绝当作当前可创建的证明。未知create的原key和complete待核对operationId在资源拒绝及返回列表时继续保留，不通过更换key或清引用绕过核对。旧格式引用无法证明历史上没有unknown，因此旧sid404仍拒绝；这项兼容限制不推断业务已失败或已完成。

认证往返的业务返回路径绑定在既有 OIDC state.data 中。保存、callback读取和主入口导航沿[认证返回白名单](authentication.md#协议及隔离)校验当前稳定入口，必须同源且没有query/hash，ID按生成Schema验证正十进制BIGINT上界。OidcClient 消费协议 state 后删除记录；身份签名、nonce、generation 与会话 epoch/读取成功条件都成立后，controller.callback 才释放可选 returnPath。它只表示导航意图，不授予读取权限；姓名授权返回另用显式同会话恢复选项，见[姓名展示](#姓名组件与页面授权)。

独立详情与联系人回链使用当前 Workspace 和实例 ID，直接访问联系人的稳定链接也能返回原企业。详情读取服务端核验的企业标识，缺失时使用实例编号。联系人页显示的企业标识由所见联系人的范围版本与实例详情共同核对。普通员工名单来自实例当前范围，部门层级使用服务端核实的归属。

## 已保存结果的管理员身份恢复

原管理员安装结果页进入 expired 时，通过 `getWecomInstallRecoverySource` 读取当前来源资格。只有服务端允许 recover 才显示「使用已保存结果重新核验管理员身份」，说明只核验、不会重新安装。发现已存在当前轮时直接呈现该轮；关联只用于查询，不提供权限。新一轮必须显式点击 `recover()`，以 source view 的 sourceOperationId/rowVersion 和新 clientRequestId 调用 `createWecomInstallRecovery`。恢复轮再次过期时仍指向最初 source，使用恢复 view 的 sourceRowVersion 与新的 key；不调用旧 createWecomInstallOperation 或申请安装入口。

恢复结果继续使用原稳定 operation 路由，App 入口清除该页 query/hash。已知 kind=recovery 的 query/complete 分别调用 `getWecomInstallRecovery`、`completeWecomInstallRecovery`；无存储或旧格式 kind 缺失时先恢复 GET，只有 Schema 合法的 404 NOT_FOUND 才回退旧 GET。其他拒绝、503、网络或非法响应均不降级。每次实际 HTTP dispatch 重新进入 session.withAccess，包括旧 GET 回退、source 发现及冲突后的当前轮查询；短 token 到期时结束原链，不拿旧闭包 token 继续请求。

创建响应丢失后保留原 sourceId、rowVersion/key。刷新旧恢复轮路由或返回接入列表时，若仍有 recoveryPending，先只按其原 source/key 查询；查到则显示该请求创建的轮，未查到则保留原意图，普通 query 不 POST。只有当前 pending 的 POST 成功结果或精确 source/key 查询结果可以结清意图并关联已创建 key；普通旧轮 GET 不能把新 key 记给旧轮。用户明确「核对原核验请求」时仍先查原 key，未查到才以同 key、同 body 重试，不自动换 key。不同 key 的 409 会终止该意图并删除冲突 key，再不带 key 查询当前轮，不记成当前轮别名；该轮过期也不会自动重发冲突 key。只有下次显式点击才有新 key。完成未知仍先查原新 operationId，不重发 complete。服务端返回 query_original 时关闭 OAuth/完成/恢复动作；没有自动轮询或清理循环。

恢复 member launch 及旧管理员独立 member 核验态提供「复制管理员身份核验链接」，复制服务端的同一 HTTPS URL，不另建 state 或请求 API。页面说明保留电脑页面及 Maia 登录，把链接交给本次企业管理员在手机企微内打开，无需在手机登录 Maia，完成后回电脑查询。企微内直接打开链接和旧 admin 链接保留。复制失败只在当前页面展示可选择的只读链接与反馈，不引入二维码或 Web provider login。

恢复存储沿用 `sage.wecom.install`：仅增加 kind、sourceId/sourceRowVersion、已确认创建的 clientRequestId，或 recoveryPending 的 sourceId、原 rowVersion/key。launch URL、code/state/token 不进入浏览器存储、日志或报告。查询、失权、根/User/会话变化、操作切换及本轮 expiresAt 到期会清掉手工链接/复制反馈；迟到的 clipboard 结果只有当前操作、当前会话仍允许同一 launch 时才可显示。到期后提示查询原操作，是否能新建一轮仍由服务端判断。源结果超过24小时或不可用时展示「已保存结果已不可核验，请重新取得可信授权」，不显示恢复按钮、不自动安装；旧新授权入口仍需另一次显式操作。

## 联系人、同步与清理

每页读取 20 条并沿服务端 cursor 翻页。「内部联系人」页头提供具名的企业返回入口和联系人刷新。企业接入状态使用已核实且属于当前联系人范围的实例事实。常规列表仅显示头像、姓名、职位。当前已获准的同源 HTTPS 头像可显示，外部 URL 或缺少头像使用占位。默认收起的「维护与同步」区提供授权范围、可信时间和同步操作。当前无法访问或需要恢复姓名时，主区域提供相应提示与可用操作。范围待核对的空结果仍和成功同步后的空列表区分。

当前实例可访问且会话为 manager 时允许补同步。范围待核对时，若页面提示 Provider 响应校验失败且最近一次同步因同一原因失败，manager 仍可显式补同步；联系人资料保持隐藏，授权撤销或实例停用时不提供该入口。同步请求未知保留同 clientRequestId，由用户核对原请求；已经有 syncId 时可查询原同步。正常页面不轮询，不自动新建 job。

联系人读取和同步读取共享已接受事实的代次。每次接收页面或同步事实后，先前基于旧事实发出的查询不能再覆盖范围、同步摘要或安全提示；即使 scopeVersion 相同，旧 syncId/rowVersion 的应答也会被丢弃。只有请求所依赖的事实仍是当前代次时，同步应答才可更新摘要；若其范围与现页不一致，则清空该页和 cursor，让用户重新核对，不把「范围不相等」解释成业务版本前进，也不按 ID 大小判断新旧。加载标记在原请求结束或清理后正常释放。

未知补同步的幂等输入还固定其原事实代次。后来取得新页面事实后，用户仍可用原 key 核对；成功只确认原请求并解除未知标记，不用原请求的旧同步摘要覆盖新页面；本次重核若收到当前权限拒绝，仍按当前请求的代次执行资料清理，不因原输入较旧而忽略拒绝。

正常、空、加载、请求错误、受限/部分覆盖及无权都有明确页面。联系人读取失败时移除旧资料，保留安全恢复提示；已知同步摘要可独立呈现。实例列表刷新失败可以保留上次实例状态并注明来源。资源级403/404清空资料并锁定对应feature；普通安装恢复引用按上文区分自动列表与显式操作，未知输入/待核对引用不会被拒绝处理清空。保留Maia会话；401 沿既有认证门禁，当前请求实际到期时仅恢复并结束旧调用，否则会话失效。退出、会话/根切换、实例切换或卸载时取消请求、清空局部资料；请求还检查当前 Session 引用、epoch、signal 及页面读取代次，迟到旧结果/拒绝不能恢复资料或清除后来会话。既有终端包装保留原 403 会话处理兼容行为。

已接入实例时以实例和原操作入口为主。普通列表完成实例读取并确认当前空间没有实例时，提供首次成员或管理员接入。已核实实例的重试从原过期操作显式准备，沿用[接入与原操作恢复](#接入与原操作恢复)的核对条件。

## 姓名组件与页面授权

公开开关 `wecomNamesEnabled` 默认为 false，开启后在原联系人页提供姓名授权和原操作核对。`createNameContextController({api,session})` 管理单页操作、短期配置与清理，沿 `session.withAccess` 使用原内存 Bearer。HTTP 类型来自生成客户端和 Schema。姓名配置请求使用固定 `pageKey=instance_contacts`、`limit=20` 与联系人当前 cursor。按部门查看时附当前 `departmentId`；请求目录中可见的部门名称时附明确的 `departmentIds`。两者都携带服务端目录版本，组件仅使用与当前页面匹配的配置。请求不携带成员 ID、sid、任意签名 URL 或浏览器关联值。Cookie 仍由 Mud 的 HttpOnly/Secure/Lax 配置管理。姓名方法使用同源凭据。

普通 Web 仅接受官方98171的 `https://login.work.weixin.qq.com/wwlogin/sso/login`；member仅接受91120的 `https://open.weixin.qq.com/connect/oauth2/authorize`，不自行构造授权参数。普通 Web 点击动作同步打开空白新窗口，收到原操作授权入口后才导航。被阻止时给「打开姓名授权」，不会自动再次弹窗；授权窗口已关闭时，显式点击只尝试打开一个新窗口，保留原操作并替换接收通知所核对的popup source。原窗口保留 Bearer；`/wecom/name-context-result?operationId=...` 先删除 query/hash，只发送 `{operationId}` 到同源 opener。原窗口核对 origin、确切 popup source、单一字段和原 operationId 后，以自己 Bearer 查询原操作；仅服务端 nextAction=complete 时提交所见 rowVersion，再获取页面配置。GET、complete、config 分别经过 session.withAccess；任何一步等待期间进入到期提前窗，下一次 dispatch 触发恢复并结束原链。已发送 complete 返回到期401时保留原 operationId/rowVersion 和非秘密恢复引用，不能认定副作用未执行；恢复后先查询原操作，禁止自动再次提交旧版本命令。结果页不处理企微 code、换码或登录，不把通知当作授权证据。无 opener 且无有效原关联时仅显示回到原窗口/重新登录提示。

`sessionStorage` 的 `sage.wecom.name-return` 已知操作分支保存 operationId、instanceId、受控联系人 returnPath 与 expiresAt（最多原五分钟上下文期限）。尚未取得 operationId 的 pending-create 分支只保存原 clientRequestId、environment、真实 Maia userId、workspaceId、instanceId、scopeVersion、returnPath 与首次发送前固定的五分钟 UI 期限；没有 token、原始 sid、code、授权 URL、企业身份或姓名。同窗口返回先回到该联系人路径，再调用既有 OIDC 的 `signIn(true,{sameSessionOnly:true})`，显式 PKCE + prompt=none 恢复原 issuer 会话；OIDC state 消费和 returnPath 白名单保持不变。刷新时只有该引用的受控returnPath与当前页面相同才走此分支，不用旧引用把无关页面拉回。恢复后只查原操作，Mud 若因原 sid/当前权限拒绝，页面要求先 Maia 登录再新建姓名上下文，不自动创建新操作。首次 create 的实际 dispatch 前必须保存 pending-create，保存失败不发送；未知响应、到期401和认证离页保留原 key 与 environment。恢复只核对当前真实用户、Workspace、实例、范围及稳定路径后显示待核对状态，不自动POST；用户显式“核对原姓名发起请求”才以原 key/environment核对，取得 operationId 后替换为已知操作引用。字段是导航关联，不提供授权；Mud 同用户/实例/key 查询不以 sid 新建命名空间，旧 sid 操作仍由服务端拒绝。损坏、过期或不匹配的 pending 引用保留并阻止核对及新建；五分钟只是保守UI期限，不说明旧副作用未发生。“放弃本次姓名核验”仅清本地引用/状态，不请求服务、不撤销上游历史，随后新建仍需用户另一次显式操作。退出、换账号及恢复失败沿原清理；普通离页/切实例不静默丢弃未知 key。

范围/实例/根/用户变化会取消旧姓名请求并清空配置；当前页 loading 先卸载组件，再依据已接受的新页面事实决定能否重签。正常同范围翻页可核对原上下文，配置仍与同页20条/cursor匹配。范围变化清除旧恢复引用；退出及正常组件卸载清理引用，`main` 在pagehide清会话前同步调用 `prepareNameNavigation()`，通过单一无payload姓名生命周期事件标记离页，保留非秘密引用供整页往返（不依赖监听注册顺序）；丢弃 Bearer。401沿既有认证门禁（当前请求实际到期仅恢复、不重发）；403/404/410仅限制姓名功能，保留联系人同步事实。本地范围失效或仍在核验时，按 Mud 的恢复提示刷新当前范围并重新申请配置。缺 loginSuite 显示配置不可用，不循环授权或改实例归属。

`loadWecomSdk()` 只按官方91958顺序动态加载 jweixin-1.2.0.js 与 jwxwork-1.0.0.js，script保留 referrerpolicy=origin，不打包缓存官方脚本。`bindNames(config,binding)` 的 config 直接使用生成 NameComponentConfig，具名 NameBinding 只提供本页 mount/unmount/signal/安全状态回调；sdk 注入仅测试接缝，不从 runtime 或组件 props 接收外部实现。企微分支 wx.config 成功后 agentConfig；普通Web跳过config。agentConfig后才取 WWOpenData，存在checkSession时等待成功，成功后通过Vue v-if挂载、nextTick取本表元素并显式bind。列表更新先完成卸载再初始化，不让全局SDK自动把旧企业上下文用于新元素。

Android 企微 3.0.24 及以上的成员上下文按官方 91958 的 npm 方式初始化。保留 `jwxwork-1.0.0.js` 的官方加载登记，动态加载锁定的 `@wecom/jssdk`，由 `ww.register` 和 `ww.initOpenData` 选择原生应用签名链路。签名回调只返回已经通过服务端核验、当前未过期且 URL 完全相同的短期应用签名。SDK 按 URL 缓存旧签名，当前文档只登记一次，重新核验或更换配置时须刷新页面。其他客户端沿用原初始化。新版 SDK 的注册会额外触发同一初始化失败 Promise，只在当前文档识别并屏蔽已被组件流程处理的同一个失败对象，其他异常按浏览器默认规则处理。应用核验失败时不挂载姓名组件。

`WecomName` 只把服务端可信 userId/reference 交给 ww-open-data（type=userName、corpid）；不把open_userid自行兜底，不读取组件内容或事件载荷。姓名元素由Vue卸载，SDK适配器不直接删除Vue管理的节点，以保留重试时的插入锚点。只有这个官方标签被Vue识别为自定义元素。脚本load、config、agentConfig、checkSession、bound、update和失败阶段只产生有限枚举，所有状态的 realNameVerified 恒为false。update/ready/bound不是姓名正确性证明；未知ID可能显示原ID，界面请本人核对。

部门选项将当前目录中获签的部门 ID 交给同一官方组件，使用 `type=departmentName`。组件不可用时仍可按已核实的部门编号筛选，界面显示名称受限。官方组件若回显编号，目录提示该名称受限。Vue 保留名称内容的组件边界，Sage 只核对元素的企业、类型及签发引用。

企微客户端姓名展示按页面可确认的状态提示。尚未读取原授权结果时提示回到发起页面。已读到完成结果且尚未取得组件配置时提示核对原授权。组件启动失败按脚本、企业配置、应用配置、组件会话或列表绑定阶段提示。企业配置区分企微报告的签名、域名、权限拒绝、无法分类的拒绝和等待超时。阶段和有限原因仅供当前页面展示，沿用现有重新核对和刷新入口，SDK 原始错误和授权材料不进入提示、日志或存储。

监听在挂载前安装以覆盖自动bind，off可用才订阅on；error/过期/取消清理自身监听和定时器并请求v-if移除元素，迟到事件不复活内容。单次脚本加载及每次初始化调用最多10秒，短期配置过期即卸载，URL不匹配不绑定。官方wx.ready/error没有解除监听API，config/agentConfig中断或失败后全局身份不确定，本页不再初始化其他范围，提示刷新后重新核对原操作。没有跨页面保留已初始化企业的缓存；不会用SDK失败触发重新安装或修改联系人同步状态。

## SDK资源策略与验证边界

Vite开发/预览响应的CSP保留原有限制，仅追加下列精确公开资源；不新增unsafe-eval、内联脚本或放宽frame-ancestors。部署层也必须使用兼容CSP，多个头/meta取交集，旧的纯self策略会继续阻止组件。

| 指令        | 允许的URL                                                                    | 依据/用途                                         |
| ----------- | ---------------------------------------------------------------------------- | ------------------------------------------------- |
| script-src  | `https://res.wx.qq.com/open/js/jweixin-1.2.0.js`                             | 官方91958动态SDK                                  |
| script-src  | `https://open.work.weixin.qq.com/wwopen/js/jwxwork-1.0.0.js`                 | 官方91958动态SDK                                  |
| frame-src   | `https://open.work.weixin.qq.com/wwopen/openData/frame/index`                | 匿名公开SDK的隔离展示/消息iframe                  |
| connect-src | `https://open.work.weixin.qq.com/wwopen/openData/agentConfig`                | 官方普通浏览器应用身份初始化                      |
| connect-src | `https://open.work.weixin.qq.com/wwopen/openData/checkSession`               | 官方普通浏览器会话核验                            |
| connect-src | `https://open.work.weixin.qq.com/wwopen/openData/getOpenData`                | 匿名公开SDK中的数据请求路径；未以真实授权请求验证 |
| img-src     | `https://wwcdn.weixin.qq.com/node/wework/images/1x1-00000000.91e42db1c6.png` | 匿名公开SDK中的透明图初始化资源                   |

匿名隔离HTTPS浏览器只加载上述脚本/透明图，确认wx.agentConfig及WWOpenData存在、无请求失败；HTTP探针还观察到frame路径。未保存脚本、未调用授权流程/qyapi、未携现有cookie或企业配置。SDK的aegis遥测地址不在放行集合。授权后新增资源或平台内部通信的实际需求只能在后续真实联调中按证据增量处理，不能据静态探针声明完整SDK网络路径已验证。

[接入原型](../prototypes/wecom-onboarding.html)与[联系人原型](../prototypes/contacts.html)可独立打开，均使用共享 token 和样式。姓名原型以合成数据演示准备、绑定、错误、过期、缺配置与刷新恢复。联系人表格和页头允许长文本折行，窄屏可直接阅读各列。

[TC-SAGE-003](../test-cases/TC-SAGE-003.md)保护原接入/同步页面；[TC-SAGE-004](../test-cases/TC-SAGE-004.md)连接姓名控制器、实际OIDC库/生成客户端及真实Chrome中的合成SDK/API。`pnpm check:name-browser` 和 `pnpm check:name-recovery-browser`（实际main入口及OIDC库/JWS）禁止真实外部业务请求，截图只含明确合成示例，不读取/截图真人姓名。不证明US-006-AC-14/16通过；Android与普通Web真实姓名、原sid恢复和登录Suite配置由T11在授权隔离环境验收。

### 授权部门筛选

工作空间使用左侧导航，窄屏改为顶部链接。进入企业安装详情或内部联系人时，工作环境保持当前栏目标记。

内部联系人页使用 PrimeVue Tree 单选组件呈现获准部门和经证实的父级，桌面位于结果左侧，窄屏位于结果上方。鼠标可点箭头展开、收起，键盘方向键浏览，Enter 或空格选中。焦点移动只改变浏览位置。「全部授权人员」清除部门筛选。选择获准部门后，从第一页按部门 ID 请求 Mud，由 Mud 按当前同步目录返回获准成员。分页缺失的上级只作层级说明。没有经证实的部门时直接保留人员列表。

读取联系人期间清除旧数据。已核实的同一范围重新加载后保留展开、选中位置和仍适用的键盘焦点。授权范围或实例切换时重置展开，旧游标和未完成的响应失效。折叠由 Tree 卸载子节点。再次展开时，官方组件仅在当前绑定有效且部门引用匹配时重新挂载，无需重新发起授权或请求姓名配置。


### 终端及账号的姓名

姓名配置从已核验的安装身份和当前账号引用发放。账号列表每页提交一次账号集合，账号状态提交该账号 ID，终端详情提交账号和终端 ID。较早的绑定结果界面可按原操作请求姓名。同一组件只接收 Mud 返回的许可引用，使用现行页面要求的官方签名。各入口的 Mud 校验见[统一名称契约](../../../docs/architecture/public-data-contracts.md#34-官方姓名组件与页面上下文)。SDK 按实际企微宿主初始化，同一 Android 页面和同一实例、企业、应用共用原生初始化。Android 跨业务页面导航时按新的完整 URL 重签并重新配置，旧组件在到期、权限收缩或换页时卸载。普通浏览器复用官方页面会话，页面提示从企微管理端的应用业务设置进入。会话恢复与安装用户的企微身份分别维护。

已核验安装身份的姓名展示在进入页面后自动准备。普通加载只用中性占位，签名、官方会话或组件确认失败后才提供具体原因和恢复动作。按企微 SDK 事件的节点引用定位失败，单个成员或部门失败时保留其他可用名称，续签等待期间保留仍在有效期内的账号姓名配置。

### 工作台与侧栏的当前执行

工作台与单聊侧栏保留各自的网页授权和原始签名路径。已授权账号的[执行模板](workspace-ui.md#企微账号与当前任务)随当前执行自动出现或撤下。执行结束后恢复企微账号页，账号核验待处理时优先使用本轮绑定流程。认证已失效时撤下原内容，由用户选择重新认证。状态切换不会提交绑定、打开会话或写入消息。

工作台和侧栏按模板各自的组件选择及顺序渲染，共用组件按 ID 关联。单聊两端均展示联系人，侧栏还展示正文位置，未获正文读取许可时显示引导。锚点只在相应步骤可执行时出现。

单聊和跟进按当前宿主渲染组件。[只读信息](../../src/features/tasks/TaskInfo.vue)展示本轮模板名称、任务汇总状态、执行账号的授权姓名或当前客户。任务状态沿用列表口径，缺失或未知时显示占位符。预览使用示例值。这些字段不进入表单或提交参数。

跟进在工作台提供联系人跳转，可附只读信息。本人或经授权的 Celt 点击联系人，使用当前表单下发的签名与客户标识打开会话。侧栏未匹配时展示空白禁用表单，匹配后才获取草稿并启用，填写或提交前再由企微 SDK 核对当前会话。模板中的快捷填入只填入固定文字，不代发消息，也不调用单聊任务交接接口。授权、客户或执行项变化时不沿用旧页面的读写能力。工作台的签名只用于调用宿主能力，是否提交侧栏客户标识由当前入口决定。

[表单控制器](../../src/features/tasks/followup-page.ts)依据按钮 `sources` 只提交映射的运行时输入和勾选。组件标题与固定文本由服务端从当前执行模板提取，纯静态映射提交空对象。自动填写时侧栏复用模板顺序，仅启用动作映射的输入框和完成按钮，保留专用无障碍名称，其他组件不触发企微或业务写入。
