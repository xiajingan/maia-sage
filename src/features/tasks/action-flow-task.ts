import type {
  GetFixedTaskOptionsResponse,
  PublishFixedTaskData,
} from "maia-mud-client";
export type FlowOption = NonNullable<
  GetFixedTaskOptionsResponse["flows"]
>[number];
type FlowRequest = Extract<
  PublishFixedTaskData["body"],
  { type: "action_flow" }
>;
export function flowDefaults(flow: FlowOption) {
  const result: FlowRequest["inputs"] = {};
  for (const [field, input] of Object.entries(flow.inputs))
    if (input.default !== undefined)
      result[field] = Array.isArray(input.default)
        ? [...input.default]
        : typeof input.default === "object"
          ? { ...input.default }
          : input.default;
  return result;
}
export function flowCommand(
  {
    id,
    version,
    pluginId,
    pluginVersion,
    environment,
    executionScope,
  }: FlowOption,
  targetId: string,
  requestId: string,
  inputs: FlowRequest["inputs"],
): FlowRequest {
  return {
    type: "action_flow",
    ...(executionScope || environment === "windows"
      ? { terminalId: targetId }
      : { accountId: targetId }),
    requestId,
    action: { id, version, pluginId, pluginVersion },
    inputs,
  };
}
