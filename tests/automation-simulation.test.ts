import { expect, test } from "vitest";
import { followupTemplate } from "../src/features/automation/followup";
import { useSimulation } from "../src/features/automation/use-simulation";
test("成功才前进的操作保留输入，未知仅可核对，提交切到 B 首屏时清空表单", () => {
  const template = followupTemplate("回访");
  const s = useSimulation(template);
  s.outcome.value = "failed";
  s.invoke("contact");
  expect(s.position.value).toBe(0);
  s.outcome.value = "success";
  s.retry();
  expect(s.position.value).toBe(1);
  s.values.value.set("notes", "已联系");
  s.invoke("save");
  expect(s.position.value).toBe(1);
  expect(s.output.value).toContain("已联系");
  s.outcome.value = "unknown";
  s.invoke("submit");
  s.outcome.value = "success";
  s.retry();
  expect(s.position.value).toBe(1);
  expect(s.values.value.get("notes")).toBe("已联系");
  s.check();
  expect(s.position.value).toBe(0);
  expect(s.completed.value).toBe(1);
  expect(s.values.value.size).toBe(0);
});
test("点击时前进的操作失败后可重试，重试不再跳页，导航不发业务请求", () => {
  const template = followupTemplate("回访");
  template.focusPages![0]!.advance[0]!.on = "click";
  template.components.push({
    id: "more",
    type: "button",
    action: "next",
    label: "下一页",
  });
  template.focusPages![1]!.componentIds.push("more");
  template.focusPages![1]!.advance.push({ componentId: "more", on: "click" });
  const s = useSimulation(template);
  s.outcome.value = "failed";
  s.invoke("contact");
  expect(s.position.value).toBe(1);
  s.outcome.value = "success";
  s.retry();
  expect(s.position.value).toBe(1);
  s.outcome.value = "failed";
  s.invoke("more");
  expect(s.position.value).toBe(2);
  expect(s.pending.value).toBeUndefined();
  expect(s.completed.value).toBe(0);
});
