import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, test } from "vitest";
import RecordTable from "../src/ui/RecordTable.vue";
import RecordRow from "../src/ui/RecordRow.vue";
import RecordList from "../src/ui/RecordList.vue";
import RecordItem from "../src/ui/RecordItem.vue";

test("宽窄屏复用列名，列顺序由表头确定，保留行头和原生按钮", async () => {
  const html = await renderToString(h(RecordTable, {
    columns: { identity: "执行目标", delivery: "发送状态" },
    "aria-label": "执行记录",
  }, () => h(RecordRow, { "data-id": "A" }, {
    delivery: () => "未知",
    identity: () => h("button", "查看执行"),
  })));
  expect(html).toMatch(/<table[^>]*aria-label="执行记录"/);
  expect(html).toMatch(/<th[^>]*scope="col"[^>]*>执行目标<\/th>.*发送状态/);
  expect(html).toMatch(/<tbody>.*<tr[^>]*data-id="A".*<th[^>]*scope="row".*<button>查看执行<\/button>.*<td[^>]*data-key="发送状态".*未知/);
});
test("有序清单保留编号和列表项，选择标记不改变键盘命中", async () => {
  const html = await renderToString(h(RecordList, { ordered: true, compact: true },
    () => h(RecordItem, { selected: true }, () => h("button", "客户甲"))));
  expect(html).toMatch(/<ol.*<li[^>]*data-selected.*<button>客户甲<\/button>/);
  expect(html).not.toContain("tabindex");
});
