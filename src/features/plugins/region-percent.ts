// Keep the signed ratios untouched. Round only the value shown in the editor.
export function percent(value: number) {
  return Number.isFinite(value) ? Number((value * 100).toFixed(6)) : "";
}

type Region = {
  x_ratio: number;
  y_ratio: number;
  w_ratio: number;
  h_ratio: number;
};

export function regionPixels(region: Region, width: number, height: number) {
  const x = Math.round(region.x_ratio * width);
  const y = Math.round(region.y_ratio * height);
  return {
    x,
    y,
    width: Math.min(Math.round(region.w_ratio * width), width - x),
    height: Math.min(Math.round(region.h_ratio * height), height - y),
  };
}

export function regionSummary(region: Region) {
  return [
    `X ${percent(region.x_ratio)}%`,
    `Y ${percent(region.y_ratio)}%`,
    `宽 ${percent(region.w_ratio)}%`,
    `高 ${percent(region.h_ratio)}%`,
  ].join(" · ");
}
