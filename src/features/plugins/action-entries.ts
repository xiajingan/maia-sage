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

import type { Flow } from "./action-flow";
export const foregroundTypes = ["cv_locate", "cv_contain", "ocr_verify"];
export function sessionGuard(flow: Flow) {
  return flow.builtin ? "verify_" + flow.builtin + "_session" : undefined;
}
export function foregroundIndex(flow: Flow) {
  return flow.steps[0]?.id === sessionGuard(flow) && flow.builtin ? 2 : 1;
}
export function isGuard(flow: Flow, id: string) {
  return (
    id === sessionGuard(flow) ||
    (flow.builtin === "send" && id === "verify_foreground")
  );
}
