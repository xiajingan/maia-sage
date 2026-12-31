# 登录、会话与个人工作空间

本文维护 Sage 的认证与个人空间。终端及企微功能沿用同一会话，见[终端接入](terminals.md)和[企微接入](wecom-onboarding.md)。密码登录、注册与个人空间创建归 Mud。空间名使用查询返回值，成员角色来自 owner 契约。

## 结构与依赖

- `src/auth/session.ts` 的 `createSessionController({oidc,api,now?})` 提供 signIn、callback、load、retryRenewal、logout、retryLogout、dispose 和带 epoch、signal 检查的 withAccess。业务组件只提交操作意图和展示状态。
- `src/auth/oidc.ts` 使用 oidc-client-ts 的无 UserStore `OidcClient` 完成授权码 + S256 PKCE。响应只返回 controller 的内存，不使用会保存令牌的 UserManager；API仅接受 access token。
- `src/api/mud.ts` 消费 Mud 的生成方法，并用对应的运行时 Schema 校验 API 响应。恢复来源、恢复操作和旧安装使用各自的 Schema。
- [依赖清单](../../package.json)指定 Mud 生成客户端的本地制品。[客户端校验](../../scripts/check-client.mjs)通过 `pnpm check:client` 核对制品摘要、锁文件和运行时契约导出。

## 协议及隔离

公开运行配置允许 issuer/clientId/redirectUri/apiBaseUrl/version 及可选布尔值 wecomNamesEnabled（省略为 false）；client固定sage，所有URL须为页面同源HTTPS精确入口。缺失或非法配置拒绝业务就绪。每进程从 `SAGE_PUBLIC_CONFIG` 指定文件读取并校验，`/runtime-config.json` 返回 no-store；构建产物不包含部署配置，16443可复用同一dist并使用独立公开文件。私钥/证书路径通过进程参数读取，不进入public或构建。

登录入口显式使用 `prompt=login`。普通启动、刷新、重新打开及姓名页面往返只尝试一次顶层 `prompt=none` 恢复，回调不重复授权。oidc-client-ts 生成授权码请求、随机 state、nonce 与 S256 PKCE，使用 openid 作用域和必需的 sid 声明。回调捕获 URL 后立即用 replaceState 去掉 code 和查询串。jose 验证 RS256 签名、issuer、audience、exp、sub、sid 及本次 nonce。Mud 的 session.user.id 必须与已验证的 sub 一致。没有 refresh token、认证 iframe 或本地令牌缓存。

## 已打开页面的静默续期

access token、ID token、sid 和真实到期时间只保存在控制器内存。令牌有效期 300 秒，Mud 的登录会话以登录时刻起 24 小时为绝对上限。无业务请求时不定时授权。剩余时间不超过 5 秒时，业务请求和页面轮询共用一次静默续期。可选的姓名后台预热直接停止。

静默续期使用 SDK 创建授权请求，立即移除临时存储中的本次 state，保留内存里的 PKCE verifier。仅接受同源 Mud issuer 的 `/auth`、`/token`、`/jwks`。通过同源 fetch 发起 `prompt=none`，只读取重定向后的 URL，不加载新的文档或执行其中的脚本。检查回调地址、唯一 state、code 和可选 iss。一次换码禁止跟随重定向，不附带 Cookie，不重放换码请求。授权、换码与签名校验共用 10 秒期限。

新凭据需与当前签名主体和 sid 一致，再调用禁止重定向的 Mud 会话接口，核对用户、根空间、角色和 accessContextVersion。核验通过只替换内存凭据，保留 Vue 会话引用、当前路由、表单、焦点和列表位置。每次发送前重新检查 epoch、signal 和到期时间。仍有效且尚未发送的当次操作只执行一次。已发送请求在真实到期后返回 401 只触发续期，不重放原请求。安装、姓名等未知结果沿原操作核对。

原登录失效、切换身份或提前返回 401 时，清除业务资料并在原路由显示「重新登录」。整体失权显示无权提示，资源级 403、404 只交由对应页面处理。暂时断网或服务不可用保留编辑内容，点击「重试验证」只核验身份，用户需重新发起操作。任务发布只在实际提交前写入待核对标记。资产保存未发送时允许继续编辑。

## 会话隔离与返回路径

短期state/verifier/nonce只在当前标签页 `sage.oidc.` 前缀sessionStorage，600秒过期，回调成功/失败删除原操作；清理不碰其他前缀。离页立即丢弃内存会话与退出操作，但保留短期PKCE，以支持导航到认证页后返回。再次主动登录先清旧协议状态。OidcClient没有UserStore或令牌缓存，代次过期的底层完成结果不能恢复身份，也不能清除新授权的协议状态。

认证返回路径允许首页、终端、账号和就绪页、企微接入与成员目录、执行任务及创建和详情页、自动化资产和可用组件、接口、操作目录。所有路径须同源且无 query 或 hash，ID 经生成 Schema 校验。路径在首次异步等待前捕获，随本次顶层 OIDC state.data 保存并消费。企微接入时序见[企微接入恢复](wecom-onboarding.md#接入与原操作恢复)。callback 在当前 epoch 且工作空间读取成功后返回可选导航路径，主入口再次校验后导航。

每次登录、顶层回调、退出和失权推进 epoch。顶层恢复期间 phase 为 authenticating，暂停业务和姓名请求链。pagehide 先准备姓名导航再销毁控制器。切换账号、退出或失权会取消静默续期，迟到响应不能写回新会话。

origin级localStorage只额外保存固定布尔意图 `sage.auth.recovery-blocked=true`，不含账号、sid、令牌或路径，不是认证/权限事实。主动退出在撤销发送前置位，整体失权/失败恢复同样置位，避免注销未知后刷新/新标签页复活；资源级拒绝不置位。显式密码登录清除意图；正常到期不置位。storage不可用时停止自动恢复，但不阻止显式登录或实际撤销。迟到失败必须先通过epoch校验，不得重新污染新登录已清除的标记；跨标签标记不会自动删除其他页面的内存会话。

查询、回调、登录失败、退出结果均比较epoch后再写页面。已持有凭据的正常、加载、降级及读取错误状态通过canLogout明确保留退出操作；只有清除本机凭据后隐藏退出。会话/成员读取的未到期401清空资料并引导登录，403/404清空资料并显示无权；企微资源级拒绝的隔离行为见[企微接入](wecom-onboarding.md#联系人同步与清理)；503/网络/非法响应显示安全错误和可重试；session/member读取沿已有API传输期限在10秒后取消，超时归读取错误而非401；仅成员失败保留已验证空间资料并显式降级，缺数据不显示零成员。关联编号只显示owner错误Schema中的requestId，不呈现异常全文或内部code。

退出也清理非秘密姓名恢复引用；退出立即清access和私有资料，原ID token仅保留在当前内存退出操作，与随机requestId固定。未知结果显示“本机已退出，会话撤销待核实”，600秒内只重试原输入。退出请求10秒超时并传递AbortSignal，中断网络后进入待核实；controller本身以有界race覆盖不响应abort的传输。中断不能证明服务端未执行，因此保留原hint/requestId，不新建撤销操作。pending页可重新登录，主动登录/回调/离页会中断原请求，旧结果通过epoch丢弃。新登录、回调或离页丢弃原操作；晚到结果不能影响新会话。端点cookie行为由Mud负责。

## 视觉及可访问性

登录状态与空间概览沿用[工作台界面](workspace-ui.md)的中文无衬线字体、页头、状态文字和共享样式 token。登录后，导航上方显示当前空间名称，并标明当前导航位置。企微工作台应用主页 `/account` 使用独立的[企微成员授权路径](terminals.md#企微账号绑定)。

空间概览以一个页头和一张成员表呈现，刷新或重新读取成员操作位于页头。空列表和成员读取错误分别给出对应说明，后者保留已核实的工作空间资料。窄屏允许账号和长空间名换行。页面使用语义标题、表头、状态区与可见键盘焦点。

[空间概览原型](../prototypes/personal-workspace.html)可直接打开，支持切换连接、退出核对、无权和成员读取等状态。原型使用示例账号。`pnpm prototype` 将共享 token 和布局 CSS 嵌入文件，`pnpm check:prototype` 检查生成结果。

## 验证边界

TC-SAGE-001 包含控制器竞态、真实库与 JWS、配置和接口契约测试。`pnpm check:name-recovery-browser` 使用隔离的本地 HTTPS 服务、Chrome、合成 issuer 和真实 302，核对断网重试、任务表单和登录失效后的原地提示。`pnpm check:browser` 连接指定的本地 Mud，注册独立新账号验证登录、顶层启动恢复、退出撤销和同根重登。短 expires_in、空列表、加载、503、403 和退出未知为浏览器故障注入，不能作为真实 300 秒旧令牌拒绝或 24 小时时限验收。脚本不保存 trace、HAR、令牌或密码。

本地HTTPS代理保留原Host并发送X-Forwarded-Proto:https和X-Forwarded-Host。认证文档的Referrer-Policy必须允许同源表单提交可信Origin，否则Chrome导航POST可能产生Origin:null而被Mud拒绝；不放宽Origin校验。共享Test/生产发布、真实终端隔离及完整US-001验收不属于本片完成声明。

姓名授权的同窗口恢复、无 code 结果处理与普通浏览器弹窗边界见[姓名展示](wecom-onboarding.md#姓名组件与页面授权)。这条能力不把企微身份转换为 Maia 凭据。
