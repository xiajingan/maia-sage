import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { test, expect } from "vitest";
import TemplateFields from "../src/features/automation/TemplateFields.vue";
import AutomaticFollowup from "../src/features/automation/AutomaticFollowup.vue";
import type { Template } from "../src/api/automation";

test("文本只展示，填入和下一页按钮独立，宿主可保留锚点", async () => {
  const items: Template["components"] = [
    { id: "text", label: "正文", type: "text", content: "请查收" },
    {
      id: "body",
      type: "button",
      action: "fill",
      label: "填入",
      source: "text.content",
    },
    { id: "more", type: "button", action: "next", label: "继续" },
  ];
  const html = await renderToString(h(TemplateFields, { items }));
  expect(html).toContain("请查收");
  expect(html.match(/<button/g)).toHaveLength(2);
  const slot = {
    fill: () => h("button", { "data-anchor": "sidebar_draft" }, "填入"),
  };
  for (const preview of [
    h(TemplateFields, { items }, slot),
    h(AutomaticFollowup, { items }, slot),
  ]) {
    const result = await renderToString(preview);
    expect(result).toContain('data-anchor="sidebar_draft"');
    expect(result).toContain("继续");
  }
});
