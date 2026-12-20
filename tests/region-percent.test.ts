import { expect, test } from "vitest";
import { regionPixels } from "../src/features/plugins/region-percent";

test("custom preview restores PC2 width and rounds half pixels inside the window", () => {
  const area = { x_ratio: 700/1126, y_ratio: 271/1032, w_ratio: 120/1126, h_ratio: 54/1032 };
  expect(regionPixels(area, 1126, 1032)).toEqual({ x: 700, y: 271, width: 120, height: 54 });
  const edge = { x_ratio: .25, y_ratio: .25, w_ratio: .75, h_ratio: .75 };
  expect(regionPixels(edge, 10, 10)).toEqual({ x: 3, y: 3, width: 7, height: 7 });
  expect(regionPixels(edge, 1486, 1032)).toEqual({ x: 372, y: 258, width: 1114, height: 774 });
});
