import type { Operation } from "./action-flow";
const labels: Record<string, string> = {
  resource: "图片模板",
  region: "识别区域",
  confidence: "最低置信度",
  match: "匹配位置",
  key: "按键",
  text: "文本",
  expect: "期望文字",
  success: "是否成功",
  condition_met: "是否满足条件",
  duration_ms: "耗时（毫秒）",
  status: "执行状态",
  found: "是否找到",
  verified: "是否通过",
  attempts: "尝试次数",
  threshold: "最低置信度",
  clicked: "是否已点击",
  wait_seconds: "等待时间（秒）",
};
export const fieldName = (key: string) => labels[key] ?? key;
const types: Record<string, string> = {
  number: "数字",
  integer: "整数",
  string: "文本",
  boolean: "布尔",
  image: "图片",
  region: "区域",
  match: "匹配框",
};
export const typeName = (key: string) => types[key] ?? key;
export function publicOperations(items: Operation[]) {
  const result = new Map<string, Operation>();
  for (const item of items)
    if (item.id !== "send_text")
      result.set(
        [item.scope, item.environment, item.id, item.version].join("/"),
        item,
      );
  return Array.from(result.values());
}
export const protectedTitles: Record<string, string> = {
  open_qiwei: "打开企业微信",
  execution_open: "定位目标会话",
  execution_fill: "填入并核对草稿",
  focus_chat_input: "聚焦输入框",
  press_enter: "单次提交",
  verify_sent_message: "验证发送结果",
  open_workbench: "打开工作台",
  open_app_search: "打开应用搜索",
  focus_app_search: "聚焦搜索框",
  enter_app_name: "输入应用名称",
  open_matching_app: "打开匹配的应用",
  focus_account_binding_code: "定位绑定区域",
  enter_account_binding_code: "填入一次性绑定码",
  submit_account_binding_code: "提交并等待核验",
  open_profile: "打开头像菜单",
  open_settings: "进入设置",
  sign_out: "退出登录",
  confirm_sign_out: "确认退出",
  verify_login: "检查登录页",
};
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
