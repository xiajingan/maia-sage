import { outline } from "./flow-branches";
import type { Flow } from "./action-flow";

export function fragmentRefs(flow: Flow) {
  return outline(flow).flatMap(({ step }) =>
    step.kind === "action_ref" ? [step.action_ref] : [],
  );
}
