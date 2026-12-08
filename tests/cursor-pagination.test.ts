import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import PrimeVue from "primevue/config";
import { expect, test } from "vitest";
import CursorPagination from "../src/ui/CursorPagination.vue";

// TC-SAGE-009
test("分页仅提供当前可用方向，读取期间禁用两个操作", async () => {
  const render = (hasFirst: boolean, hasNext: boolean, busy = false) =>
    renderToString(createSSRApp(CursorPagination, { hasFirst, hasNext, busy }).use(PrimeVue));
  expect(await render(false, false)).not.toMatch(/<button\b/i);
  const first = await render(false, true);
  expect(first).toContain("下一页");
  expect(first).not.toContain("返回第一页");
  const last = await render(true, false);
  expect(last).toContain("返回第一页");
  expect(last).not.toContain("下一页");
  const busy = await render(true, true, true);
  expect(busy.match(/<button\b[^>]*\sdisabled(?=[\s>])/gi)).toHaveLength(2);
});
