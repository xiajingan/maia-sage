import { outline } from "./flow-branches";
import type { Mapping, Resource, Flow } from "./action-flow";
type Pin = Pick<
  Extract<Mapping, { kind: "resource" }>,
  "resourceId" | "resourceVersion"
>;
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
  const seen = new Map<string, Pin>();
  for (const { step } of flow ? outline(flow) : [])
    if (step.kind !== "condition")
      for (const mapping of Object.values(step.input_mapping))
        if (mapping.kind === "resource") {
          const { resourceId, resourceVersion } = mapping;
          seen.set(resourceId + "/" + resourceVersion, {
            resourceId,
            resourceVersion,
          });
        }
  return Array.from(seen, ([key, pin]) => {
    const definition = source.find(
      (item) =>
        item.id === pin.resourceId && item.version === pin.resourceVersion,
    )?.definition;
    const options = targets.filter(
      ({ definition: target, version, hasDraft }) =>
        !hasDraft &&
        version &&
        definition?.content.type === target.content.type &&
        (!target.dpi || !definition.dpi || target.dpi === definition.dpi) &&
        (!target.applicationVersion ||
          !definition.applicationVersion ||
          target.applicationVersion === definition.applicationVersion),
    );
    return {
      key,
      pin,
      definition,
      options,
      name: (definition?.name ?? pin.resourceId) + " · v" + pin.resourceVersion,
    };
  });
}
