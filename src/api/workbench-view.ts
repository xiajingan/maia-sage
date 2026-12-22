// Read-only, per-document correlation. Nothing is persisted or used to grant access.
let documentId: string | undefined;
export function workbenchViewId() {
  return documentId ??= globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 16);
}

const contextByResult = new WeakMap<object, string>();
export function trackWorkbenchContext(result: object | null | undefined, response?: Response) {
  const value = response?.headers.get("X-Maia-Workbench-Context");
  if (result && value && /^(entry|form|task)\.[0-9]{13}\.[0-9a-f]{64}$/.test(value))
    contextByResult.set(result, value);
}

export function workbenchContext(result?: object) {
  return result && contextByResult.get(result);
}
