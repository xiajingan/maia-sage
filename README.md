# maia-sage

Vue 3 管理 SPA。US-001 通过 Mud 的 OIDC 授权码与 PKCE 登录，读取服务端的个人工作空间与本人管理者信息。注册和密码交互在 Mud 认证页完成。US-009 在登录后的终端页生成一次性激活码，并展示本根终端的登记、连接、版本及本机能力。

US-038 / US-006 提供当前个人空间的企微接入、稳定原操作结果与实例联系人页面；官方姓名组件和真实平台验收另行承接。

工作插件支持多步 Action、资源模板与区域、草稿发布和历史还原，可从任务发布已授权的企微动作并查看逐轮执行记录。原签名包登记与固定任务入口保留。

## 运行与检查

采用总仓精确基线 Node 24.21.0 / pnpm 12.5.1。依赖与制品摘要锁定；安装 `pnpm install --frozen-lockfile`。

本地已备工具链时：

```sh
export PATH=/tmp/maia-us001-runtime/bin:$PATH
export SAGE_PUBLIC_CONFIG=/Users/ws/space/git/maia/deploy/local/.runtime/demo-auth/public-config.json
export SAGE_TLS_CERT=/Users/ws/space/git/maia/deploy/local/.runtime/tls/localhost.crt
export SAGE_TLS_KEY=/Users/ws/space/git/maia/deploy/local/.runtime/tls/localhost.key
export SAGE_PORT=15443
export SAGE_MUD_TARGET=http://127.0.0.1:11500
pnpm dev
```

访问 `https://localhost:15443`。证书不放public；本地浏览器进程可忽略当前自签证书，不改OS信任。没有有效公开配置时显示拒绝就绪页面。

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm check:client
pnpm check:prototype
pnpm build
pnpm preview
pnpm check:browser
pnpm check:terminal-browser
pnpm check:task-execution
pnpm check:wecom-browser
pnpm check:plugins-browser
```

`preview`使用同样的进程配置接口，复用已构建 dist。独立 E2E 可设置 SAGE_PORT=16443、独立 SAGE_PUBLIC_CONFIG 和 SAGE_MUD_TARGET=http://127.0.0.1:11600。公开文件提供 issuer、clientId、redirectUri、apiBaseUrl、version 以及按需启用的企微姓名和草稿配置；URL 必须与进程公开 HTTPS 同源。[草稿版本配置](docs/tech/workspace-ui.md#企微账号与当前任务)

读取服务失败时仍可退出。退出核实请求10秒超时后提示待核实，保留原操作供重试；核实中也可重新登录。

浏览器检查使用本机Chrome与临时独立上下文，默认输出安全截图到 `/tmp/maia-sage-ui`。可用 `SAGE_CHROME`、`SAGE_BROWSER_ORIGIN`、`SAGE_SCREENSHOTS` 指定测试路径和地址。脚本会在实际本地Mud注册新账号，不重置DB。真实主路径与route故障注入分开记录，不保存token/密码/trace/HAR。

`pnpm check:terminal-browser` 使用临时本地端口、真实 Chrome 及显式注入的 API 响应验证终端交互及 Plugin 安装。真实 Celt、Mud 和 Stem 链路由总仓测试。

`pnpm check:wecom-browser` 通过真实 Chrome、Vue 与生成客户端验证明确合成的接入/联系人响应、未知恢复、权限清理及原型。它不访问真实企微，也不代表安装或姓名验收通过。

## 阅读入口

- [本工程架构](ARCHITECTURE.md)、[总仓规则](../PROJECT_RULES.md)、[工程规则](PROJECT_RULES.md)
- [认证与会话技术方案](docs/tech/authentication.md)、[终端接入](docs/tech/terminals.md)、[企微接入与联系人](docs/tech/wecom-onboarding.md)
- [终端安装 Plugin](docs/tech/terminals.md#plugin-安装) · [安装麦芽原型](docs/prototypes/plugin-installation.html)
- [动作与资源的草稿、发布与恢复](docs/tech/plugin-catalog.md#草稿发布与恢复) · [动作编辑参考](../docs/iterations/2026-12-plugin-action/prototype/action-editor.html) · [旧版编辑原型](docs/prototypes/plugin-authoring.html)
- [工作插件与企微 Operation](docs/tech/plugin-catalog.md) · [麦芽交互原型](docs/prototypes/plugins.html)
- [用例索引](docs/test-cases/index.md)
- [个人工作空间原型](docs/prototypes/personal-workspace.html)、[终端原型](docs/prototypes/terminals.html)、[企微接入原型](docs/prototypes/wecom-onboarding.html)、[联系人原型](docs/prototypes/contacts.html)可直接打开。`pnpm prototype` 从同一套 token 与布局生成，`pnpm check:prototype` 检查同步。
