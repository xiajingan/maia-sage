// Keep the signed ratios untouched. Round only the value shown in the editor.
export function percent(value: number) {
  return Number.isFinite(value) ? Number((value * 100).toFixed(6)) : "";
}

export function regionSummary(region: {
  x_ratio: number;
  y_ratio: number;
  w_ratio: number;
  h_ratio: number;
}) {
  return [
    `X ${percent(region.x_ratio)}%`,
    `Y ${percent(region.y_ratio)}%`,
    `宽 ${percent(region.w_ratio)}%`,
    `高 ${percent(region.h_ratio)}%`,
  ].join(" · ");
}
