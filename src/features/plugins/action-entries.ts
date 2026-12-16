export const systemEntries = {
  send: {
    entry: "授权任务",
    purpose: "发送企微消息",
    effect: "发送消息",
    remaining: "请配置目标会话、草稿核对和发送结果验证。",
  },
  bind: {
    entry: "系统入口",
    purpose: "绑定企微账号",
    effect: "绑定账号",
    remaining: "请配置绑定页面、提交和账号核验步骤。",
  },
  exit: {
    entry: "系统入口",
    purpose: "退出企微",
    effect: "退出企微",
    remaining: "请配置退出操作和登录页验证。",
  },
} as const;
