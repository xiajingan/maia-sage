import type { GetTerminalResponse } from "maia-mud-client";

type Terminal = GetTerminalResponse;

export type TerminalStatus = { label: string; tone?: "success" | "warning" };

const connectionStatus: Record<Terminal["connection"], TerminalStatus> = {
  online: { label: "在线", tone: "success" },
  offline: { label: "离线", tone: "warning" },
  unknown: { label: "待确认" },
};

const accessStatus: Record<ReturnType<typeof terminalAccessState>, TerminalStatus> = {
  registered: { label: "已激活", tone: "success" },
  paused: { label: "已暂停", tone: "warning" },
  revoked: { label: "已解除接入", tone: "warning" },
};

const failureLabel = {
  wecom_unavailable: "企业微信未打开",
  desktop_unavailable: "Windows 桌面会话不可用",
  check_unavailable: "运行检查未通过",
};

const recovery = {
  wecom_unavailable: "可刷新状态。需要绑定时，请从终端列表发起，Celt 会打开企业微信。",
  desktop_unavailable: "请核对终端上的 Windows 桌面会话。",
  check_unavailable: "请在终端核对 Celt 的运行状态。",
};

export function terminalAccessState(terminal: Terminal) {
  return terminal.access?.state ?? terminal.readiness?.registration ?? "registered";
}

export function terminalRuntimeStatus(terminal: Terminal, current: boolean): TerminalStatus {
  const runtime = terminal.readiness?.runtime;
  if (!runtime || runtime.state === "unreported") return { label: "运行检查未上报" };
  if (!current || terminal.connection !== "online" || terminalAccessState(terminal) !== "registered")
    return { label: "运行情况待确认" };
  if (runtime.state === "passed") return { label: "运行检查通过", tone: "success" };
  if (runtime.state === "failed") return {
    label: runtime.reason ? failureLabel[runtime.reason] : "运行检查未通过",
    tone: "warning",
  };
  return { label: "运行情况待确认" };
}

function wecomObservation(terminal: Terminal, current: boolean) {
  if (current && terminal.connection === "online" && terminalAccessState(terminal) === "registered")
    return terminal.wecomLogin?.state;
}

export function terminalWecomLoginStatus(terminal: Terminal, current: boolean): TerminalStatus {
  switch (wecomObservation(terminal, current)) {
    case "signed_in": return { label: "检测到企微主窗口" };
    case "signed_out": return { label: "检测到企微登录窗口" };
    default: return { label: "企微窗口待确认" };
  }
}

export function terminalVerificationStatus(terminal: Terminal, current: boolean): TerminalStatus | undefined {
  if (wecomObservation(terminal, current) !== "signed_in" || terminal.binding?.state !== "bound") return;
  if (terminal.binding.loginVerification === "unverified") return { label: "绑定账号待核验", tone: "warning" };
  if (terminal.binding.loginVerification === "verified") return { label: "当前登录账号已核验", tone: "success" };
}

export function terminalListStatus(terminal: Terminal, current: boolean) {
  const access = terminalAccessState(terminal);
  const runtime = terminal.readiness?.runtime;
  let guidance: string | undefined;
  if (access === "revoked") {
    guidance = "如需重新接入，请从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe。";
  } else if (access === "paused") {
    guidance = "当前不能执行任务，恢复接入后可重新检查。";
  } else if (terminal.connection === "offline") {
    guidance = "请在终端启动 Celt 并检查网络连接。";
  } else if (terminal.connection === "unknown") {
    guidance = "请核对终端上的 Celt 是否已启动。";
  } else if (current && runtime?.reason && runtime.state !== "passed") {
    guidance = recovery[runtime.reason];
  } else if (wecomObservation(terminal, current) === "signed_in" &&
    terminal.binding?.state === "bound" && terminal.binding.loginVerification === "unverified") {
    guidance = "发送前需再次核验当前登录账号，无需解除绑定。";
  } else if (current && !terminal.eligible) {
    guidance = "当前不能执行任务，可查看终端详情。";
  }

  return {
    access: accessStatus[access],
    showAccess: access !== "registered",
    connection: connectionStatus[terminal.connection],
    runtime: terminalRuntimeStatus(terminal, current),
    wecomLogin: terminalWecomLoginStatus(terminal, current),
    verification: terminalVerificationStatus(terminal, current),
    guidance,
  };
}
