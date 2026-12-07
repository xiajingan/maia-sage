type WorkAccountNamePage = "accounts" | "account_readiness" | "terminal_binding" | "fixed_tasks";

type Phase = "account-list" | "name-config" | "sdk-queue" | "sdk-load" |
  "corp-config" | "agent-config" | "browser-session" | "vue-mount" | "name-render";

const latestTrace = new Map<WorkAccountNamePage, object>();

export function readNameTime(): number | undefined {
  try {
    return globalThis.performance.now();
  } catch {
    return undefined;
  }
}

export function startNameTiming(page: WorkAccountNamePage, accountReadStartedAt?: number) {
  const startedAt = readNameTime();
  if (startedAt === undefined) return;
  const prefix = `maia.wecom.names.${page}.`;
  const trace = {};
  latestTrace.set(page, trace);
  const phases = new Map<string, { start: number; end: number }>();
  if (accountReadStartedAt !== undefined)
    phases.set("account-list", { start: accountReadStartedAt, end: startedAt });
  const totalStartedAt = accountReadStartedAt ?? startedAt;
  let phase: Phase = "name-config";
  let phaseStartedAt = startedAt;
  let finished = false;

  function advance(next: Phase) {
    if (finished) return;
    const end = readNameTime();
    if (end === undefined) return;
    phases.set(phase, { start: phaseStartedAt, end });
    phase = next;
    phaseStartedAt = end;
  }

  function finish(outcome: "first-name" | "failed") {
    if (finished) return;
    finished = true;
    if (latestTrace.get(page) !== trace) return;
    const end = readNameTime();
    if (end === undefined) return;
    phases.set(phase, { start: phaseStartedAt, end });
    phases.set(outcome, { start: totalStartedAt, end });
    try {
      // Keep only the latest trace for this surface. No names, IDs or URLs.
      for (const entry of performance.getEntriesByType("measure"))
        if (entry.name.startsWith(prefix)) performance.clearMeasures(entry.name);
      for (const [name, interval] of phases)
        performance.measure(prefix + name, interval);
    } catch {
      // Diagnostics must not interfere with rendering on older clients.
    }
  }

  return { advance, finish };
}
