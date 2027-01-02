import { expect, it, vi } from "vitest";
import { followupPage } from "../src/features/tasks/followup-page";

it.each(["poll", "customer", "revision", "permission", "manual", "automatic"] as const)(
  "only the same authorized contact may finish opening after %s",
  async (change) => {
    const opened = vi.fn();
    const page = followupPage("context", undefined, {
      async apply(target, signal, _id, _text, dispatch) {
        await Promise.resolve();
        signal.throwIfAborted();
        dispatch();
        opened(target.recipientRef);
      },
    }, vi.fn(), vi.fn());
    const view: Parameters<typeof page.receive>[0] = {
      mode: change === "automatic" ? "automatic" : "manual", taskId: "901", executionId: "902", viewRevision: 1,
      recordRevision: 0, recipient: "甲", recipientRef: "customer-a",
      name: "跟进", values: {}, enabled: false, waitingReason: "wrong_host",
      components: [{id: "target", type: "contact", version: 1, label: "打开会话"}],
      buttons: [], csrfToken: "a".repeat(64),
    };
    const grant = {corpId:"corp",agentId:"agent",nonceStr:"nonce",timestamp:1,
      corpSignature:"corp-signature",agentSignature:"agent-signature",expiresAt:Date.now()+60000};
    page.receive(view, grant);
    const result = page.useChat("target");
    const running = change === "manual" || change === "automatic";
    page.receive({...view, ...(change === "revision" && {viewRevision: 2}),
      ...(running && {enabled: true, waitingReason: undefined}),
      ...(change === "customer" && {recipientRef: "customer-b"})},
      change === "permission" ? undefined : grant);
    await result;
    // A queued click cannot re-open the chat once this item is editable.
    if (running) await page.useChat("target");
    expect(opened).toHaveBeenCalledTimes(change === "poll" ? 1 : 0);
    expect(page.busy.value).toBe(false);
  },
);
