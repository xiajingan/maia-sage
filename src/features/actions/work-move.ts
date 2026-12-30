import { outline } from "./flow-branches";
import type { Resource, Flow } from "./action-flow";
export function adaptation(item: Resource["definition"]) {
  return [
    item.applicationVersion ?? "不限企微版本",
    item.dpi ? item.dpi + " DPI" : "不限 DPI",
  ].join(" · ");
}
export function moveDependencies(
  flow: Flow | undefined,
  source: Resource[],
  targets: Resource[],
) {
  const seen = new Set<string>();
  for (const { step } of flow ? outline(flow) : [])
    if (step.kind !== "condition")
      for (const mapping of Object.values(step.input_mapping))
        if (mapping.kind === "resource") seen.add(mapping.resourceId);
  return Array.from(seen, (resourceId) => {
    const definition = source.find((item) => item.id === resourceId)?.definition;
    const options = targets.filter(
      ({ definition: target, published, hasDraft }) =>
        !hasDraft &&
        published &&
        definition?.content.type === target.content.type &&
        (!target.dpi || !definition.dpi || target.dpi === definition.dpi) &&
        (!target.applicationVersion ||
          !definition.applicationVersion ||
          target.applicationVersion === definition.applicationVersion),
    );
    return {
      resourceId,
      definition,
      options,
      name: definition?.name ?? resourceId,
    };
  });
}
