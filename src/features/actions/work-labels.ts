import type { Flow, Operation } from "./action-flow";
const labels: Record<string, string> = {
  target: "点击目标",
  template: "图片模板",
  frame: "截图",
  score: "匹配分数",
  window: "授权窗口",
  property: "控件属性",
  focused: "焦点在此控件",
  filled: "已填入",
  model: "模型",
  gesture: "点击方式",
  opened: "已打开",
  app_ref: "已登记应用",
  rule: "文字匹配规则",
  endpoint: "已登记接口",
  region_ref: "已登记区域",
  empty: "区域是否为空",
  expected: "匹配内容",
  present: "实际存在",
  passed: "符合预期",
  selected: "已选定窗口",
  performed: "已执行",
  anchor: "业务锚点",
  prepared: "交接已准备",
  started: "已获开始许可",
  control: "目标控件",
  scope: "窗口范围",
  role: "控件角色",
  name: "控件名称",
  document_inset: "网页左上角内移距离（像素）",
  name_match: "名称匹配方式",
  exact: "完全匹配",
  source: "数据来源",
  captured: "是否已采集",
  written: "是否已写入",
  expected_state: "期望登录状态",
  logged_in: "是否已登录",
  state: "状态",
  known: "登录状态是否明确",
  resource: "图片模板",
  region: "识别区域",
  confidence: "最低置信度",
  match: "匹配位置",
  key: "按键",
  count: "匹配数",
  interval_ms: "按键间隔（毫秒）",
  keys: "组合键",
  text: "文本",
  text_length: "文本长度",
  multiline: "是否包含换行",
  expect: "期望文字",
  expected_present: "期望存在",
  successed: "是否成功",
  success: "是否成功",
  condition_met: "是否满足条件",
  duration_ms: "耗时（毫秒）",
  status: "执行状态",
  found: "是否找到",
  verified: "是否通过",
  attempts: "尝试次数",
  threshold: "最低置信度",
  clicked: "是否已点击",
  notification: "通知代号",
  sent: "是否已通知",
  groups: "群组列表",
  width: "宽度（像素）",
  height: "高度（像素）",
  x: "横坐标（像素）",
  y: "纵坐标（像素）",
  button: "鼠标按键",
  wait_seconds: "等待时间（秒）",
};
export const fieldName = (key: string) => labels[key] ?? key;
export function outputLabel(key: string, operation: string) {
  if (key === "count" && operation === "key_input") return "按键次数";
  return key === "confidence" ? "匹配分数" : fieldName(key);
}
export function terminalRequirement(id: string) {
  switch (id) {
    case "read_entity":
      return "仅可读取本轮任务已获授权的回执。请选择已登记的实体接口，不能填入地址、密钥或变量。";
    case "send_webhook":
      return "需在终端配置并预先批准通知代号。不能填写网址或引用变量。";
    case "llm_recognize":
      return "需在终端配置并授权本机识别模型。";
    case "screenshot":
      return "截图仅在终端本地处理，返回临时图像引用和尺寸。";
    default:
      return "";
  }
}
const controls = new Map([
  ["profile_control", "头像菜单"],
  ["settings_control", "设置入口"],
  ["sign_out_control", "退出登录按钮"],
  ["confirm_sign_out_control", "确认退出按钮"],
  ["editor", "编辑器输入框"],
  ["workbench_tab", "工作台标签"],
  ["code", "绑定码"],
  ["relogin", "重新登录验证"],
  ["reauth", "重新认证"],
  ["home", "返回首页"],
  ["task", "查看当前任务"],
  ["chat", "打开会话"],
  ["sidebar_chat", "侧栏打开会话"],
  ["sidebar_app", "侧栏应用"],
  ["fill", "填入聊天输入框"],
  ["composer", "聊天输入区"],
]);
const windowScopes = new Map([
  ["main", "主窗口"],
  ["workbench", "工作台"],
  ["sidebar", "侧边栏"],
  ["menu", "菜单"],
  ["settings", "设置窗口"],
  ["dialog", "对话框"],
]);
const loginStates = new Map([
  ["any", "仅读取"],
  ["signed_in", "要求已登录"],
  ["signed_out", "要求未登录"],
]);
export function optionLabel(key: string, value: unknown) {
  const raw = String(value);
  const choices: Record<string, Record<string, string>> = {
    app_ref: { "wecom.desktop.v1": "企业微信桌面端", editor: "Windows 编辑器" },
    property: { focused: "是否获得焦点" },
    model: { local: "已授权本机模型" },
    rule: { exact: "完全匹配", contains: "包含" },
    endpoint: {
      "stem.open_chat.v1": "读取开聊回执（Stem）",
      "stem.sidebar_draft.v1": "读取填入回执（Stem 单聊侧边栏）",
    },
    region_ref: {
      "wecom.settings.profile.v1": "企业微信设置中的身份预览区域",
      "wecom.chat.composer.v1": "企业微信聊天输入区",
    },
    gesture: { left: "左键单击", double: "双击", right: "右键" },
    key: {
      select_all: "全选",
      left: "左移",
      right: "右移",
      backspace: "退格",
      delete: "删除",
      home: "行首",
      end: "行尾",
    },
  };
  if (choices[key]?.[raw]) return choices[key][raw];
  if (key === "event")
    return (
      new Map([
        ["absent", "应用未运行"],
        ["background", "登录窗口在后台"],
        ["scan", "扫码后"],
        ["existing", "复核已有会话"],
        ["expired", "服务端确认二维码过期"],
      ]).get(raw) ?? raw
    );
  if (key === "anchor" && raw === "open_chat")
    return "打开任务会话（工作台或单聊侧边栏）";
  if (key === "anchor" && raw === "sidebar_draft")
    return "填入聊天输入框（单聊侧边栏）";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (key === "scope") return windowScopes.get(raw) ?? raw;
  if (key === "name_match" && raw === "exact") return "完全匹配";
  if (key === "name_match" && raw === "prefix") return "前缀匹配";
  if (key === "key" && raw === "enter") return "回车（Enter）";
  if (key === "source" && raw === "binding_code") return "本轮绑定码";
  if (key === "source" && raw === "message") return "待发正文";
  if (key === "expected_state") return loginStates.get(raw) ?? raw;
  return key === "control" ? (controls.get(raw) ?? raw) : raw;
}
const types: Record<string, string> = {
  array: "数组",
  object: "对象",
  number: "数字",
  integer: "整数",
  string: "文本",
  boolean: "布尔",
  image: "图片",
  region: "区域",
  match: "点击目标",
  frame: "临时截图",
  control: "控件引用",
  window: "窗口引用",
};
export const typeName = (key: string) => types[key] ?? key;
export function matchesEntry(
  contract: Operation["contract"] | undefined,
  flow: Flow,
) {
  if (!contract) return true;
  return flow.kind === "sub_action"
    ? contract.entryPoints.length > 0
    : contract.entryPoints.includes(
        flow.builtin === "bind_login" ? "bind" : (flow.builtin ?? "ordinary"),
      );
}
export function retryable(operation: Operation | undefined) {
  return (
    operation?.retry === "read_only" && (operation.contract?.retryable ?? true)
  );
}
export function listedOperation(op: Operation) {
  return op.version === 2 && op.contract?.revision === 2;
}
export function operationGroups(items: Operation[], flow: Flow, search = "") {
  const query = search.trim().toLowerCase();
  const rows = items.filter(
    (op) =>
      op.available &&
      listedOperation(op) &&
      matchesEntry(op.contract, flow) &&
      (op.scope === "common" || op.environment === flow.environment) &&
      [op.name, op.description, op.id].join(" ").toLowerCase().includes(query),
  );
  return [
    { label: "通用操作", items: rows.filter((op) => op.scope === "common") },
    {
      label: flow.environment === "windows" ? "Windows 桌面" : "环境专属操作",
      items: rows.filter((op) => op.scope === "environment"),
    },
  ].filter((g) => g.items.length);
}
export function publicOperations(items: Operation[]) {
  const result = new Map<string, Operation>();
  for (const item of items)
    if (listedOperation(item))
      result.set(
        [item.scope, item.environment, item.id, item.version].join("/"),
        item,
      );
  return Array.from(result.values());
}
