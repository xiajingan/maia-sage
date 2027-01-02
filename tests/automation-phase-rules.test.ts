import { expect, test } from "vitest";
import type { Template } from "../src/api/automation";
import {
  applyDefaultRules,
  effectiveRules,
  phaseChoices,
  phaseRuleIssue,
  phaseSummary,
  sampleInputs,
  simulatePhase,
  type PhaseRules,
} from "../src/features/automation/phase-rules";
import { templateIssue } from "../src/features/automation/definition";
import { followupTemplate } from "../src/features/automation/followup";
import { operations } from "./fixtures/template-catalog";
import { phaseCatalog } from "./automation-catalog";

const catalog = { ...phaseCatalog, operations };
function singleChat(): Template {
  return {
    name: "回访",
    environment: "wecom",
    mainAction: { id: "4" },
    components: [
      { type: "contact", id: "target", label: "联系客户" },
      { type: "text", id: "body", label: "填入问候" },
    ],
  };
}
const submitted = {
  componentId: "submit",
  receipt: "followup.submitted",
} as const;
const ready = { fact: "form.ready" } as const;
const opened = { fact: "contact.opened", componentId: "contact" } as const;

test("旧单聊模板只在保存时具体化默认规则，引用当前实例", () => {
  const template = singleChat();
  const choices = phaseChoices(template, catalog);
  const rules = effectiveRules(template, choices);
  expect(template.phaseRules).toBeUndefined();
  expect(rules).toEqual({
    running: { match: "all", conditions: [{ fact: "content.ready" }] },
    completed: { componentId: "body", receipt: "chat.handoff" },
  });
  expect(phaseSummary("completed", rules, choices)).toContain("填入问候");
  expect(simulatePhase(template, rules, { facts: [ready, opened] }).phase).toBe(
    "preparing",
  );
  applyDefaultRules(template, catalog);
  expect(template.phaseRules).toEqual(rules);
  rules.running.conditions = [
    { fact: "contact.opened", componentId: "target" },
  ];
  expect(phaseRuleIssue(rules, choices)).toBe("");
  template.components[0]!.id = "other";
  expect(phaseRuleIssue(rules, phaseChoices(template, catalog))).toContain(
    "失效",
  );
  template.mainAction = { id: "2" };
  expect(templateIssue(template, true)).toContain("绑定页面不能配置执行阶段");
});

test("跟进只接受本模板当前可完成的接口回执，目录撤销或解绑后不再可用", () => {
  const template = followupTemplate("回访");
  const choices = phaseChoices(template, catalog);
  const rules = effectiveRules(template, choices);
  expect(rules.running).toEqual({ match: "all", conditions: [ready] });
  expect(rules.completed).toEqual(submitted);
  expect(
    choices.receipts.find((c) => c.value.componentId === "save")?.reason,
  ).toContain("不能完成");
  for (const completed of [
    { componentId: "submit", receipt: "chat.handoff" },
    { ...submitted, componentId: "save" },
    { ...submitted, componentId: "missing" },
  ] as const)
    expect(phaseRuleIssue({ ...rules, completed }, choices)).toContain("回执");
  for (const other of [
    { ...catalog, completionReceipts: [] },
    {
      ...catalog,
      operations: operations.map((op) => ({
        ...op,
        eligibleForCompletion: false,
      })),
    },
    { ...catalog, operations: [] },
  ]) {
    expect(phaseRuleIssue(rules, phaseChoices(template, other))).toContain(
      "回执",
    );
    applyDefaultRules(template, other);
    expect(template.phaseRules).toBeUndefined();
  }
  template.bindings = [];
  expect(phaseRuleIssue(rules, phaseChoices(template, catalog))).toContain(
    "回执",
  );
});

test("拒绝空条件、重复条件、跨用途事实、错配和缺失的实例标识", () => {
  const template = followupTemplate("回访");
  const choices = phaseChoices(template, catalog);
  const invalid: PhaseRules["running"]["conditions"][] = [
    [],
    [ready, ready],
    [{ fact: "content.ready" }],
    [{ fact: "contact.opened" }],
    [{ ...opened, componentId: "submit" }],
    [{ ...ready, componentId: "contact" }],
  ];
  for (const conditions of invalid)
    expect(
      phaseRuleIssue(
        { running: { match: "all", conditions }, completed: submitted },
        choices,
      ),
    ).not.toBe("");
});

test("模拟使用系统授权与本轮组件事实，全部和任一都不能用交互代替授权", () => {
  const template = followupTemplate("回访");
  const rules: PhaseRules = {
    running: { match: "all", conditions: [ready, opened] },
    completed: submitted,
  };
  const run = (facts: PhaseRules["running"]["conditions"]) =>
    simulatePhase(template, rules, { facts });
  expect(run([ready])).toEqual({ phase: "preparing", missing: [opened] });
  expect(run([opened])).toEqual({ phase: "preparing", missing: [ready] });
  expect(run([ready, { ...opened, componentId: "someone_else" }]).phase).toBe(
    "preparing",
  );
  expect(run([ready, opened]).phase).toBe("running");
  rules.running.match = "any";
  expect(run([ready]).phase).toBe("running");
  expect(run([opened])).toEqual({ phase: "preparing", missing: [ready] });
  expect(run([]).missing).toEqual([ready]);
  rules.running.conditions = [opened];
  expect(run([opened]).phase).toBe("preparing");
  expect(run([ready]).phase).toBe("preparing");
  const wrong = { ...submitted, componentId: "save" };
  expect(
    simulatePhase(template, rules, { facts: [ready, opened], receipt: wrong })
      .phase,
  ).toBe("running");
  for (const phase of ["preparing", "running", "completed"] as const)
    expect(
      simulatePhase(template, rules, sampleInputs(template, rules, phase))
        .phase,
    ).toBe(phase);
});
