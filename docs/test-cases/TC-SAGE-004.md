---
id: TC-SAGE-004
title: 官方姓名组件、页面授权与原 Maia 会话恢复
priority: P1
story: US-006
---

# TC-SAGE-004 官方姓名组件、页面授权与原 Maia 会话恢复

## 来源

[US-006](../../../docs/product/stories/US-006-从企业微信同步内部联系人.md) AC-14～17：官方组件展示、组件失败独立于同步、普通浏览器页面授权保留 Maia 身份/权限、错误企业不改实例归属。AC-14/16 的真人姓名正确性需真实参与者确认，本用例合成验证不代替该验收。

已绑定用户的 PC 页合成验证还覆盖连续两次自动续签、新签名请求晚于旧签名期限、权限拒绝、浏览器会话失效与换页取消。通过同一文档的两名合成成员、重新执行的 SDK 步骤和过期时移除的节点判断结果。自动续签确认当前实例的范围变化时，旧行立即收起，丢弃旧游标并只重新读取第一页。返回仍属旧范围的数据时不恢复旧行。姓名接口普通拒绝、首次签名或显式授权的范围不符不会清空名单。

## 前置条件

- 已有 Maia 个人空间及当前实例访问权限，联系人列表有可信同步记录。
- 公开姓名开关开启；测试夹具所有企业/成员/授权响应均为合成数据。
- 验证同窗口恢复时保留非秘密原操作关联，实际issuer和sid核对分别由OIDC/Mud负责。

## 步骤与预期结果

1. 普通浏览器点击姓名授权，完成合成窗口返回：原窗口保留自己的会话，仅正确来源/同源/原操作通知可触发查询与完成。结果页清除query/hash，消息只有operationId。HTTPS合成create响应设置HttpOnly/Secure/Lax的__Host Cookie，后续query/complete/config由浏览器自动携带，测试不从JS读取其值。
2. 阻止弹窗、返回错误企业或缺登录授权配置：分别显示显式打开入口、核对企业/新上下文入口或配置提示；不循环授权、不切换实例、不改变同步成功。关闭过授权窗口后，显式打开会复用原操作并跟踪新窗口；旧窗口通知被拒绝，新窗口仍须通过origin和原operationId核对。
3. 企微整页返回：仅受控联系人路径和原操作可恢复，OIDC显式prompt=none和S256 PKCE。无原issuer会话或原操作被sid/权限拒绝时，要求先Maia登录再新建上下文，不能用企微code登录Maia。
4. 加载官方组件：企微先config再agentConfig；Web跳过config。checkSession成功后才创建官方元素，并在挂载后bind。ready/update/bound只表示阶段，不能宣称真人显示成功。
5. 既有顶层页面往返暂停姓名查询链，至 pagehide 前保留原操作引用。短令牌进入 5 秒提前窗时，后续 complete 或 config 先静默续期，断网时不发送并保留原操作和 rowVersion。已发送的 complete 或恢复原操作的 GET 返回到期 401 后不得重放，不提前消费唯一已知引用。退出、换账号和失权时清理引用。超时、错误、过期、URL 或范围变化、切换实例时卸载组件，隔离监听和旧请求。迟到的 ready、error、update 不能复活旧组件。全局初始化中断后必须刷新再核对，不继续初始化新范围。
6. 姓名 create 网络故障或 503 后核对原 key。发送前续期失败，或已发送后返回到期 401，均保留原 key 和 environment。离页再进入与手动重试验证都不自动 POST，用户明确核对才发送。首次 POST 前存储失败不得发送。pending 绑定实际 userId 和稳定选择，五分钟期限不滚动。损坏、到期或身份不匹配时阻止发送，显式放弃只清本地。退出或换账号清理，原始 sid 和令牌不得持久化。
7. 重试原姓名授权：先重查当前上下文/范围再取同页20条配置，Vue元素可重新挂载；容量受限显示安全恢复指导，原Maia会话与联系人同步摘要保留。
7. 在桌面/移动布局以及独立浏览器中查看：无整页横向溢出、未知/空/受限有下一步；第二浏览器不能凭operationId取得原Bearer或原窗口source。

PC 合成绑定场景：真实 Vue 页面和客户端从联系人响应读取当前用户的安装绑定，成功时由隔离的模拟 SDK 依次完成 agentConfig、checkSession 和两名合成联系人的姓名渲染；缺少会话检查、会话过期或企业不匹配时挂载数为零。默认签名被拒绝时保留显式恢复；同一标签页的原授权操作按原会话核对。自动路径不创建扫码操作。

部门姓名测试核对签名请求携带当前部门、目录版本和成员分页游标。旧目录的结果不挂载。只有当前企业获签的 `departmentName` 和 `userName` 引用可分别绑定到相应类型的官方元素。合成 Chromium 用例用方向键浏览并展开或折叠 PrimeVue 单选树，重新展开时验证官方组件沿用当前核验结果，随后用空格选中部门，再按姓名确认首页及下一页成员。

## 测试代码

合成企微客户端覆盖原结果缺失、已完成授权却没有可用配置，以及脚本、企业配置、应用配置、组件会话和列表绑定失败。企业配置区分签名、可信域名、权限、未分类的拒绝和超时，失败后不得继续应用配置。每个场景应显示对应安全提示，失败时页面无姓名组件节点，SDK 原始错误未显示。普通浏览器读取成员操作结果时沿用普通浏览器提示。

新版 Android 分支以正式 npm SDK 和模拟原生桥接执行。现有姓名上下文回跳后，成功场景只向原生桥接提交限于当前页面的应用签名，完成组件初始化与挂载。应用拒绝场景无姓名组件节点，页面显示应用配置失败且无未处理的 SDK 错误。模拟桥接不代替 Android 实机验收。

- `tests/name-context.test.ts`：popup_source_and_origin、原关联、失权/迟到响应、分页/预算与同窗口恢复拒绝。
- `tests/wecom-name.test.ts`：sdk_ready_is_not_real_name、component_expired_or_wrong_corp、Web/企微时序与卸载/超时/事件隔离。
- `tests/oidc.test.ts`：same_window_prompt_none 及原state、nonce、returnPath、晚回调隔离。
- `tests/session.test.ts`：显式恢复选项传递与失败后无可用会话。
- `scripts/check-name-recovery-browser.mjs`：实际main入口、OIDC库/PKCE/JWS、同窗口返回与reload、合成Mud的sid拒绝及issuer login_required；只查原操作且不持久Bearer。
- `scripts/check-name-browser.mjs`、`tests/fixtures/name-browser.ts`：真实Chrome/实际Vue与生成客户端，合成API/SDK、CSP、主路径与上述交互状态；截图仅合成数据。

## 执行

`pnpm exec vitest run tests/name-context.test.ts tests/wecom-name.test.ts tests/oidc.test.ts tests/session.test.ts`，`pnpm check:name-browser`、`pnpm check:name-recovery-browser`。前置静态/类型/生成客户端/构建/原型检查沿本工程package.json。

## 跨工程验证回指

本用例的跨工程组合验证见[TC-014](../../../docs/test-cases/TC-014.md)、[TC-017](../../../docs/test-cases/TC-017.md)、[TC-018](../../../docs/test-cases/TC-018.md)。具体执行结果及真实平台证据由总仓对应用例与迭代报告维护；此处回指不表示真实平台验收已通过。

在已核验安装身份的通讯录页暂停姓名配置响应。联系人行出现后，姓名仅为中性占位，页面没有授权或资格核验提示。释放响应后显示经合成企微组件渲染的姓名。对其中一个成员发送带官方节点引用的失败事件，只替换该成员的姓名。另一成员仍显示，无页面授权创建请求。
