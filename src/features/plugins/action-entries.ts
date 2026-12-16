export const protectedFlows = {
  send: {
    input: "已授权收件人、消息正文",
    output: "发送结果",
    entry: "授权任务",
    hint: "会话、原草稿与内容必须一致。只允许提交一次，结果待核实时不得重发。",
  },
  bind: {
    input: "绑定会话（系统提供）",
    output: "绑定结果",
    entry: "系统入口",
    hint: "首绑或再次核验时由系统注入凭据。账号核验结果由服务端确认。",
  },
  exit: {
    input: "当前会话（系统提供）",
    output: "退出结果",
    entry: "系统入口",
    hint: "仅限获准的退出流程。一次性许可和退出后的登录页证据均须核对。",
  },
} as const;
