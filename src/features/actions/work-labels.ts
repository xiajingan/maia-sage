import type { Flow, Operation } from "./action-flow";
import { hasRegisteredOptions } from "./registered-options";
const labels: Record<string, string> = {
  by: "识别方式",
  name2: "第二个候选名称",
  name3: "第三个候选名称",
  role2: "第二个控件角色",
  role3: "第三个控件角色",
  region2: "第二个识别区域",
  resource2: "第二张模板图片",
  confidence2: "第二个模板最低置信度",
  crop_left2: "第二个模板起始列（像素）",
  crop_right2: "第二个模板结束列（不含，像素）",
  mode: "读取方式",
  page: "当前页面",
  gesture: "点击方式",
  area: "采集范围",
  crop_left: "模板起始列（像素）",
  crop_right: "模板结束列（不含，像素）",
  blur: "高斯降噪核大小",
  split: "明暗分界",
  background: "模板背景",
  exclude: "排除图",
  exclude_confidence: "排除图最低置信度",
  baseline: "提交前同文条数",
  opened: "已打开",
  application: "应用",
  search_confidence: "搜索按钮最低置信度",
  app_ref: "已登记应用标识",
  command: "窗口指令",
  rule: "核验规则",
  endpoint: "已登记的实体接口",
  region_ref: "已登记区域",
  empty: "区域是否为空",
  expected: "匹配内容",
  present: "实际存在",
  passed: "符合预期",
  selected: "已选定窗口",
  query_image: "应用名称图片",
  result_image: "唯一结果图片",
  theme: "已登记主题",
  draft_region: "附加草稿核验区域",
  template_height: "模板顶部高度（像素）",
  dark_threshold: "深色背景净化阈值",
  event: "授权阶段",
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
  count: "按键次数",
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
  if (operation === "read_page" && key === "ready") return "本轮页面就绪";
  if (operation === "locate_any" && key === "selected") return "已选候选名称";
  if (key === "count" && ["count_matches", "count_messages"].includes(operation)) return "己方同文条数";
  if (key === "count" && operation === "scrm_super_broadcast_query")
    return "群组数量";
  return key === "confidence" ? "匹配分数" : fieldName(key);
}
export function terminalRequirement(id: string) {
  switch (id) {
    case "read_entity":
      return "仅可读取本轮任务已获授权的回执。请选择已登记的实体接口，不能填入地址、密钥或变量。";
    case "window_command":
      return "启动限应用未运行或原窗口已确认关闭，激活限登录窗口在后台、扫码后或复核已有会话。仅二维码过期且原窗口与本轮授权一致时可请求关闭。";
    case "window_check":
      return "仅核对本轮二维码过期授权对应的原窗口是否已关闭。";
    case "use_window":
      return "终端须先核对已登记应用的进程和窗口身份。";
    case "verify_view":
      return "发送时核对本轮目标会话。绑定时核对页面是否受理，最终绑定结果由服务端确认。";
    case "count_matches":
      return "仅统计当前目标会话中与本轮任务正文一致的己方消息。";
    case "capture_region":
      return "仅在退出预览时采集已登记的身份区域，需本人确认后才能退出。";
    case "inspect_region":
      return "仅在获准的发送任务中检查目标会话输入区。终端本地截图，只返回是否为空，不能据此判断对方已收到消息。";
    case "send_webhook":
      return "需在终端配置并预先批准通知代号。不能填写网址或引用变量。";
    case "llm_recognize":
      return "需在终端配置并授权本机识别模型。";
    case "scrm_super_broadcast_query":
      return "需在终端配置并授权群组查询服务，仅查询群组。";
    case "capture_check":
    case "app_screenshot":
    case "screenshot":
      return "截图仅在终端本地处理，返回采集状态和尺寸。";
    default:
      return "";
  }
}
const controls = new Map([
  ["profile_control", "头像菜单"],
  ["settings_control", "设置入口"],
  ["sign_out_control", "退出登录按钮"],
  ["confirm_sign_out_control", "确认退出按钮"],
  // 历史只读定义仍按原枚举展示，不加入目录。
  ["login_window", "登录窗口"],
  ["visible_workbench_app_result", "工作台唯一应用结果"],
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
    app_ref: { "wecom.desktop.v1": "企业微信桌面端" },
    command: { launch: "启动应用", activate: "激活窗口", close: "请求关闭窗口" },
    state: { closed: "原窗口已关闭" },
    rule: { current_target: "当前目标会话（发送）", page_accepted: "页面已受理（绑定）", empty: "检查是否为空" },
    source: { outgoing: "己方消息" },
    expected: { task_text: "本轮任务正文" },
    endpoint: {
      "stem.open_chat.v1": "读取开聊回执（Stem）",
      "stem.sidebar_draft.v1": "读取填入回执（Stem 单聊侧边栏）",
    },
    region_ref: {
      "wecom.settings.profile.v1": "企业微信设置中的身份预览区域",
      "wecom.chat.composer.v1": "企业微信聊天输入区",
    },
    mode: { probe: "读取当前页面", ready: "等待新文档就绪" },
    by: {
      image: "图片模板",
      text_image: "文字图片模板",
      ocr: "文字识别（OCR）",
      control: "可访问控件",
      region: "固定区域",
      host_target: "受信目标",
    },
    background: { auto: "自动", light: "亮背景", dark: "暗背景" },
    gesture: { left: "单击", double: "双击", right: "右键" },
    area: { window: "应用窗口", screen: "主屏" },
    blur: { "1": "关闭", "3": "3 × 3", "5": "5 × 5" },
    key: { select_all: "全选" },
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
  match: "匹配框",
};
export const typeName = (key: string) => types[key] ?? key;
export function matchesEntry(
  contract: Operation["contract"] | undefined,
  flow: Flow,
) {
  // Old catalogs have no entry metadata. A fragment is checked in the
  // context of the caller by Mud when the main action is published.
  if (!contract) return true;
  return flow.kind === "sub_action"
    ? contract.entryPoints.some(entry => entry === "ordinary" || entry === "send")
    : contract.entryPoints.includes(flow.builtin === "bind_login" ? "bind" : flow.builtin ?? "ordinary");
}
export function retryable(operation: Operation | undefined) {
  return (
    operation?.retry === "read_only" && (operation.contract?.retryable ?? true)
  );
}
const retired = new Set([
  "send_text", "prepare_handoff", "launch_app", "activate_window", "close_window",
  "read_window", "prepare_window", "read_conversation", "read_control_state",
  "count_messages", "read_handoff", "capture_identity", "start_task",
]);
export function retiredOperation(id: string) {
  return retired.has(id);
}
export function listedOperation(op: Operation) {
  return !retiredOperation(op.id) && hasRegisteredOptions(op);
}
export function operationGroups(items: Operation[], flow: Flow, search = "") {
  const query = search.trim().toLowerCase();
  const rows = items.filter(
    (op) =>
      op.available && listedOperation(op) &&
      matchesEntry(op.contract, flow) &&
      (flow.kind ||
        [
          "open_qiwei",
          "cv_locate",
          "cv_contain",
          "ocr_verify",
          "click",
          "key_input",
          "paste",
        ].includes(op.id)) &&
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
export function publicOperations(items: Operation[], legacy = false) {
  const result = new Map<string, Operation>();
  for (const original of items) {
    let item = original;
    const endpoint = original.inputs.endpoint;
    if (item.id === "read_entity" && endpoint?.enum) {
      const options = endpoint.enum.filter(value => value === "stem.open_chat.v1" || value === "stem.sidebar_draft.v1");
      if (!options.length) continue;
      item = {...original, inputs:{...original.inputs, endpoint:{...endpoint, enum:options}}};
    }
    if (listedOperation(item))
      result.set(
        [item.scope, item.environment, item.id, item.version].join("/"),
        legacy && item.id === "open_qiwei"
          ? { ...item, firstOnly: true }
          : item,
      );
  }
  return Array.from(result.values());
}
