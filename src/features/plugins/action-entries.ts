export const systemEntries = {
  send: {
    entry: "授权任务",
    purpose: "发送企微消息",
    scope:
      "仅限已授权的单聊任务。提交前须核对目标会话和正文，提交后须核验新增消息。",
  },
  bind: {
    entry: "系统入口",
    purpose: "绑定企微账号",
    scope:
      "仅限本轮绑定授权。绑定码由终端受保护地输入，提交后须核验绑定结果。",
  },
  exit_preview: {
    entry: "系统入口",
    purpose: "退出企微确认",
    scope:
      "只采集本轮身份预览，不会退出企微。操作者确认后，才能执行同一插件版本的「确认后退出企微」。",
  },
  exit: {
    entry: "系统入口",
    purpose: "确认后退出企微",
    scope:
      "仅在操作者确认本轮身份预览后执行。重新定位退出按钮并核对原生确认框，核验登录页后才能判定退出成功。",
  },
} as const;

export const legacyExit = {
  entry: "系统入口",
  purpose: "旧版退出企微",
  scope: "此版本在一次执行中预览和确认退出。保存草稿会保留原有执行方式。",
};
