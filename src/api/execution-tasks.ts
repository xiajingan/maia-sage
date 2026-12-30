import { Type, type Static, type TSchema } from "typebox";
import { Check } from "typebox/value";
import type { SearchWecomRecipientsData } from "maia-mud-client";
import {
  InstallViewSchema,
  WecomRecipientPageSchema,
} from "maia-mud-client/schemas";
import { ApiFailure } from "../auth/session";

const id = InstallViewSchema.properties.operationId;
const followupMode = Type.Optional(Type.Union([Type.Literal("manual"), Type.Literal("automatic")]));
const summary = Type.Object({
  taskId: id,
  templateName: Type.String(),
  templateId: id,
  accountId: id,
  accountLabel: Type.Optional(Type.String()),
  terminalOffline: Type.Optional(Type.Boolean()),
  targetCount: Type.Integer({ minimum: 1, maximum: 32 }),
  failedCount: Type.Optional(Type.Integer({ minimum: 0, maximum: 32 })),
  reviewCount: Type.Optional(Type.Integer({ minimum: 0, maximum: 32 })),
  completedCount: Type.Integer({ minimum: 0, maximum: 32 }),
  followupMode,
  purpose: Type.Optional(Type.Literal("customer_followup")),
  expiresAt: Type.Optional(Type.Integer()),
  stoppedAt: Type.Optional(Type.Integer()),
  pendingConfirmation: Type.Optional(Type.Boolean()),
  stopReason: Type.Optional(
    Type.Union([Type.Literal("cancelled"), Type.Literal("expired")]),
  ),
  status: Type.Union([
    Type.Literal("partial_success"),
    Type.Literal("failed"),
    Type.Literal("cancelled"),
    Type.Literal("not_started"),
    Type.Literal("running"),
    Type.Literal("needs_attention"),
    Type.Literal("completed"),
  ]),
  createdAt: Type.String(),
});
const page = Type.Object({
  items: Type.Array(summary),
  nextCursor: Type.Optional(Type.String()),
});
const detail = Type.Object({
  ...summary.properties,
  items: Type.Array(
    Type.Object({
      targetId: id,
      name: Type.String(),
      reason: Type.Optional(Type.Union([
        Type.Literal("preparation_failed"),
        Type.Literal("before_steps"),
        Type.Literal("before_submit"),
        Type.Literal("rejected"),
        Type.Literal("unconfirmed"),
      ])),
      status: Type.Union([
        Type.Literal("running"),
        Type.Literal("review"),
        Type.Literal("not_started"),
        Type.Literal("completed"),
        Type.Literal("failed"),
        Type.Literal("cancelled"),
        Type.Literal("expired"),
      ]),
      followup: Type.Optional(
        Type.Object({
          notes: Type.String(),
          needsFollowUp: Type.Boolean(),
          submittedAt: Type.Integer(),
        }),
      ),
      sendStatus: Type.Optional(
        Type.Union([
          Type.Literal("unknown"),
          Type.Literal("sent"),
          Type.Literal("not_sent"),
        ]),
      ),
    }),
    { maxItems: 32 },
  ),
});
const cancellation = Type.Object(
  {
    draftCount: Type.Integer({ minimum: 0, maximum: 32 }),
    revision: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
const cancelled = Type.Object({
  status: Type.Union([
    Type.Literal("cancelled"),
    Type.Literal("expired"),
    Type.Literal("completed"),
  ]),
});
const created = Type.Object({ taskId: id });
const requestId = Type.String({ minLength: 1, maxLength: 100 });
const submit = Type.Object(
  {
    requestId,
    accountId: id,
    templateId: id,
    targetIds: Type.Array(id, { minItems: 1, maxItems: 32, uniqueItems: true }),
    text: Type.Optional(
      Type.String({ minLength: 1, maxLength: 1000, pattern: "\\S" }),
    ),
    expiresAt: Type.Optional(Type.Integer({ minimum: 1 })),
  },
  { additionalProperties: false },
);
const options = Type.Object({
  accounts: Type.Array(Type.Object({ accountId: id, label: Type.String(), hasTerminal: Type.Optional(Type.Boolean()) })),
  nextCursor: Type.Optional(Type.String()),
});
export type TaskSubmission = Static<typeof submit>;
export type ExecutionApi = ReturnType<typeof createExecutionApi>;
export function createExecutionApi(baseUrl: string) {
  async function request<T extends TSchema>(
    path: string,
    token: string,
    signal: AbortSignal,
    schema: T,
    body?:
      | TaskSubmission
      | Static<typeof cancellation>
      | SearchWecomRecipientsData["body"],
  ) {
    const response = await globalThis.fetch(
      new Request(new URL("/api/mint/v1/" + path, baseUrl), {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/json",
          ...(body && { "Content-Type": "application/json" }),
        },
        cache: "no-store",
        credentials: "same-origin",
        body: body && JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      }),
    );
    if (!response.ok) throw new ApiFailure(response.status);
    const value: unknown = await response.json();
    if (!Check(schema, value)) throw new ApiFailure(0);
    return value as Static<T>;
  }
  return {
    options(token: string, signal: AbortSignal, cursor?: string) {
      return request(
        "execution-tasks/options" +
          (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        token,
        signal,
        options,
      );
    },
    recipients(
      token: string,
      body: SearchWecomRecipientsData["body"],
      signal: AbortSignal,
    ) {
      return request(
        "execution-tasks/recipients",
        token,
        signal,
        WecomRecipientPageSchema,
        body,
      );
    },
    list(token: string, signal: AbortSignal, cursor?: string) {
      return request(
        "execution-tasks" +
          (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        token,
        signal,
        page,
      );
    },
    async detail(token: string, taskId: string, signal: AbortSignal) {
      const task = await request(
        "execution-tasks/" + encodeURIComponent(taskId),
        token,
        signal,
        detail,
      );
      if (
        task.taskId !== taskId ||
        task.items.length !== task.targetCount ||
        task.completedCount + (task.failedCount ?? 0) + (task.reviewCount ?? 0) > task.targetCount
      )
        throw new ApiFailure(0);
      return task;
    },
    previewCancellation(token: string, taskId: string, signal: AbortSignal) {
      return request(
        "execution-tasks/" + encodeURIComponent(taskId) + "/cancellation",
        token,
        signal,
        cancellation,
      );
    },
    async cancel(
      token: string,
      taskId: string,
      preview: Static<typeof cancellation>,
      signal: AbortSignal,
    ) {
      if (!Check(cancellation, preview)) throw new ApiFailure(400);
      return request(
        "execution-tasks/" + encodeURIComponent(taskId) + "/cancel",
        token,
        signal,
        cancelled,
        preview,
      );
    },
    async publish(token: string, body: TaskSubmission, signal: AbortSignal) {
      if (
        !Check(submit, body) ||
        (body.text !== undefined && body.expiresAt !== undefined)
      )
        throw new ApiFailure(400);
      return request("execution-tasks", token, signal, created, body);
    },
  };
}
