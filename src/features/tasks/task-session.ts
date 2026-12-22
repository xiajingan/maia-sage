import type { TaskExecutionApi } from "../../api/mud";
import { ApiFailure } from "../../auth/session";

type Session = Awaited<ReturnType<TaskExecutionApi["completeWecomAccountAuthorization"]>>;
const key = "maia.wecom.task-document";
const lifetime = 24 * 60 * 60 * 1000;

export function forgetTaskDocument() {
  try { globalThis.sessionStorage.removeItem(key); } catch { /* Storage can be disabled in the host. */ }
}

async function fingerprint(account: Session["account"]) {
  if (account.state !== "bound") return "";
  const bytes = new TextEncoder().encode(JSON.stringify([account.accountId, account.memberId]));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
}

// Only a direct task document can resume on reload. Mud also requires the
// document's HttpOnly cookie and checks the live binding before returning data.
export async function rememberTaskDocument(path: string, session: Session, signal: AbortSignal) {
  forgetTaskDocument();
  try {
    const owner = await fingerprint(session.account);
    if (!signal.aborted && owner && /^[a-f0-9]{64}$/.test(session.context))
      globalThis.sessionStorage.setItem(key, JSON.stringify({
        path, owner, context: session.context, expires: Date.now() + lifetime,
      }));
  } catch { /* Use normal authorization on the next reload. */ }
}

export async function resumeTaskDocument(api: TaskExecutionApi, path: string, signal: AbortSignal) {
  let saved;
  try {
    const nav = globalThis.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type !== "reload") return;
    saved = JSON.parse(globalThis.sessionStorage.getItem(key) ?? "null");
  } catch { return; }
  if (!saved || saved.path !== path || !Number.isSafeInteger(saved.expires) ||
      saved.expires <= Date.now() || saved.expires > Date.now() + lifetime ||
      typeof saved.context !== "string" || !/^[a-f0-9]{64}$/.test(saved.context) ||
      typeof saved.owner !== "string" || !/^[a-f0-9]{64}$/.test(saved.owner)) return;
  try {
    const view = await api.getWecomTaskExecution({ context: saved.context, includeInternal: true, includeHostConfig: true }, signal);
    if (!signal.aborted && (await fingerprint(view.account)) === saved.owner)
      return { session: { context: saved.context as string, account: view.account }, view };
  } catch (error) {
    if (!(error instanceof ApiFailure && [400, 401, 403, 404, 410].includes(error.status))) throw error;
  }
}
