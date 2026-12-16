export const systemEntries = {
  send: {
    entry: "授权任务",
    purpose: "发送企微消息",
    scope:
      "授权后可激活企微、检查登录状态、核对会话标题并定位输入区，不发送消息。",
  },
  bind: {
    entry: "系统入口",
    purpose: "绑定企微账号",
    scope:
      "授权后可检查企微登录状态并搜索工作台应用，定位唯一匹配结果，不提交绑定码。",
  },
  exit: {
    entry: "系统入口",
    purpose: "退出企微",
    scope:
      "仅可从退出入口发起。预览并确认后才可退出企微，须核验登录页才能确认退出结果。",
  },
} as const;
