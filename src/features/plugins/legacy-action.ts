import {
  canonicalPath,
  type Flow,
  type MapStep,
  type StepCompatibility,
} from "./action-flow";
// Only the reader for existing packages knows private stage identifiers.
// New steps always come from the workspace operation catalog.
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
export function timeoutValue(flow: Flow, step: MapStep) {
  const binding = step.input_mapping.wait_seconds;
  if (binding?.kind === "literal") return binding.value;
  if (binding?.kind !== "ref") return;
  const path = canonicalPath(binding.value);
  if (path.startsWith("$input.")) return flow.inputs[path.slice(7)]?.default;
}

export const legacySteps: StepCompatibility = {
  match(step, operation) {
    return (
      step.kind === "operation" &&
      Object.hasOwn(protectedTitles, step.type) &&
      (!operation ||
        (!!step.input_mapping.wait_seconds && !operation.inputs.wait_seconds))
    );
  },
  name(type) {
    return protectedTitles[type] ?? type;
  },
  summary(s, flow, describe) {
    return (
      "核验超时 " +
      (timeoutValue(flow, s) ?? "—") +
      " 秒" +
      (s.input_mapping.wait_seconds?.kind === "ref"
        ? " · " + describe(s.input_mapping.wait_seconds.value)
        : "")
    );
  },
  issue(flow, s) {
    const wait = timeoutValue(flow, s);
    if (
      typeof wait !== "number" ||
      !Number.isInteger(wait) ||
      wait < 1 ||
      wait > 20
    )
      return { field: "wait_seconds", message: "请输入 1 到 20 的整数" };
  },
};
