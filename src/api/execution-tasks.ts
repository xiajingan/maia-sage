import { Type, type Static, type TSchema } from "typebox";
import { Check } from "typebox/value";
import type { PublishFixedTaskData } from "maia-mud-client";
import { InstallViewSchema } from "maia-mud-client/schemas";
import { ApiFailure } from "../auth/session";

const id = InstallViewSchema.properties.operationId;
const version = Type.Integer({ minimum: 1 });
const summary = Type.Object({
  type: Type.Literal("execution_template"),
  taskId: id,
  templateName: Type.String(),
  templateId: id,
  templateVersion: version,
  accountId: id,
  targetCount: Type.Integer({ minimum: 1, maximum: 32 }),
  completedCount: Type.Integer({ minimum: 0, maximum: 32 }),
  status: Type.Union([
    Type.Literal("queued"),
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
      status: Type.Union([
        Type.Literal("queued"),
        Type.Literal("completed"),
        Type.Literal("failed"),
      ]),
      sendStatus: Type.Union([
        Type.Literal("unknown"),
        Type.Literal("sent"),
        Type.Literal("not_sent"),
      ]),
    }),
    { maxItems: 32 },
  ),
});
const created = Type.Object({ taskId: id });
const requestId = Type.String({ minLength: 1, maxLength: 100 });
const submit = Type.Object(
  {
    type: Type.Literal("execution_template"),
    requestId,
    accountId: id,
    templateId: id,
    templateVersion: version,
    targetIds: Type.Array(id, { minItems: 1, maxItems: 32, uniqueItems: true }),
    text: Type.String({ minLength: 1, maxLength: 1000, pattern: "\\S" }),
  },
  { additionalProperties: false },
);
type Inputs = Extract<
  PublishFixedTaskData["body"],
  { type: "action_flow" }
>["inputs"];
export type TaskSubmission =
  | Static<typeof submit>
  | {
      type: "desktop_action";
      requestId: string;
      terminalId: string;
      actionId: string;
      actionVersion: number;
      inputs: Inputs;
    };
export type ExecutionApi = ReturnType<typeof createExecutionApi>;
export function createExecutionApi(baseUrl: string) {
  async function request<T extends TSchema>(
    path: string,
    token: string,
    signal: AbortSignal,
    schema: T,
    body?: TaskSubmission,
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
        task.completedCount > task.targetCount
      )
        throw new ApiFailure(0);
      return task;
    },
    async publish(token: string, body: TaskSubmission, signal: AbortSignal) {
      if (body.type === "execution_template" && !Check(submit, body))
        throw new ApiFailure(400);
      return request("fixed-tasks/publish", token, signal, created, body);
    },
  };
}
