import assert from "node:assert/strict";
import { expect } from "@playwright/test";
export const common = {
  id: "cv_locate",
  version: 1,
  scope: "common",
  name: "图像定位",
  available: true,
  risk: "read",
  evidence: "template",
  retry: "read_only",
  contract: {
    revision: 1,
    entryPoints: ["ordinary", "send", "bind", "exit_preview", "exit"],
    preconditions: ["已选择可信窗口"], effects: ["读取窗口画面"],
    postconditions: ["返回匹配结果"], failures: ["无法核实窗口"],
    optionalOutputs: [], defaults: {}, minimumClient: "0.3.24", retryable: true,
  },
  inputs: {
    resource: { type: "image", required: true },
    region: { type: "region", required: true },
    confidence: { type: "number", required: true, minimum: 0.8, maximum: 1 },
  },
  outputs: {
    found: "boolean",
    match: "match",
    confidence: "number",
    verified: "boolean",
  },
};
export const environment = {
  id: "open_qiwei",
  version: 1,
  scope: "environment",
  environment: "wecom",
  name: "打开企微",
  available: true,
  risk: "focus",
  evidence: "foreground",
  retry: "never",
  contract: { ...common.contract, effects: ["将企微切换至前台"], retryable: false },
  inputs: {},
  outputs: {},
};
const click = {
  ...environment,
  id: "click",
  name: "点击",
  scope: "common",
  inputs: { match: { type: "match", required: true } },
};
const plugin = {
  id: "default",
  actionCount: 0,
  resourceCount: 2,
  publishedVersion: 7,
  versionLabel: "default-2026-12-13-19:00:00",
  hasDraft: false,
  canManage: true,
};
const modifiedAt = "2026-12-13T11:00:00Z";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const resource = {
  id: "91",
  version: 1,
  editRevision: 0,
  hasDraft: false,
  modifiedAt,
};
const detail = {
  ...plugin,
  actions: [],
  resources: [
    {
      ...resource,
      version: 2,
      definition: { name: "工作台", content: { type: "image", png } },
    },
    {
      ...resource,
      id: "92",
      definition: {
        name: "导航区",
        content: {
          type: "region",
          x_ratio: 0,
          y_ratio: 0,
          w_ratio: 0.3,
          h_ratio: 1,
        },
      },
    },
  ],
};
export async function checkWork(page, origin) {
  const child = {
    ...resource,
    id: "601",
    version: 3,
    definition: {
      kind: "sub_action",
      name: "检查入口",
      environment: "wecom",
      inputs: {
        threshold: {
          type: "number",
          required: true,
          description: "本次定位最低匹配分数",
        },
      },
      outputs: {
        score: {
          type: "number",
          description: "入口匹配分数",
          source: "$find.output.confidence",
        },
      },
      steps: [
        {
          id: "find",
          kind: "operation",
          type: "cv_locate",
          input_mapping: {
            resource: {
              kind: "resource",
              resourceId: "91",
              resourceVersion: 2,
            },
            region: { kind: "resource", resourceId: "92", resourceVersion: 1 },
            confidence: { kind: "ref", value: "$input.threshold" },
          },
        },
      ],
    },
  };
  const bodies = [];
  const history = [];
  const nested = globalThis.structuredClone(child);
  nested.id="602";
  nested.definition.name="核对窗口";
  child.definition.steps.push({id:"window",kind:"action_ref",action_ref:{action_id:"602",version:3},input_mapping:{threshold:{kind:"ref",value:"$input.threshold"}}});
  let current, failSave;

  await page.route(/\/api\/mud\/v1\/work-plugins/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace("/api/mud/v1/work-plugins", "");
    assert.equal(req.headers().authorization, "Bearer browser-fixture");
    if (req.method() === "GET") {
      assert.equal(url.searchParams.get("workspaceId"), "1");
      if (!path)
        return route.fulfill({ json: { items: [plugin], nextCursor: null } });
      if (path === "/members") {
        const kind = url.searchParams.get("kind");
        const rows = (
          kind === "action" ? detail.actions : detail.resources
        ).map(({ definition, ...member }) => ({
          ...member,
          name: definition.name,
          pluginId: "default",
          canManage: true,
          versionLabel: detail.versionLabel,
          publishedVersion: detail.publishedVersion,
          ...(kind === "action"
            ? {
                inputs: definition.inputs,
                outputs: definition.outputs,
                environment: "wecom",
                latestExecution: { status: "none" },
              }
            : { resourceType: definition.content.type }),
        }));
        return route.fulfill({ json: { items: rows, nextCursor: null } });
      }
      if (path === "/operations") {
        return route.fulfill({ json: { items: [common, environment, click] } });
      }
      if (path === "/default/history")
        return route.fulfill({
          json: {
            items: [
              ...history,
              {
                version: 6,
                versionLabel: "default-2026-12-12-19:00:00",
                modifiedAt,
                publishedAt: modifiedAt,
                id: "91",
                memberVersion: 1,
                kind: "resource",
                name: "工作台原图",
              },
            ],
            nextCursor: null,
          },
        });
      if (path === "/default/versions/6")
        return route.fulfill({
          json: {
            ...detail,
            publishedVersion: 6,
            resources: [
              {
                ...resource,
                definition: {
                  name: "工作台原图",
                  content: { type: "image", png },
                },
              },
            ],
          },
        });
      if (path === "/default" || path.startsWith("/default/versions/"))
        return route.fulfill({
          json: { ...detail, actions: [...detail.actions, child, nested] },
        });
    }
    const body = req.postDataJSON();
    bodies.push(body);
    if (path.endsWith("/actions/save")) {
      if (failSave==="conflict") return route.fulfill({status:409,json:{code:"CONFLICT",message:"conflict",requestId:"fixture",recovery:"refresh"}});
      if (failSave==="lost") return route.abort();
      const next = {
        id: "101",
        version: current?.version ?? null,
        editRevision: body.editRevision + 1,
        hasDraft: true,
        modifiedAt,
        definition: body.definition,
      };
      detail.actions = [next];
      return route.fulfill({ json: next });
    }
    if (path.endsWith("/resources/save")) {
      const next = {
        ...resource,
        id: "93",
        version: null,
        hasDraft: true,
        editRevision: 1,
        definition: body.definition,
      };
      detail.resources.push(next);
      return route.fulfill({ json: next });
    }
    if (path.endsWith("/actions/publish")) {
      const action=detail.actions[0];
      const pending={...action,userVersion:(action.userVersion??action.version??0)+1,hasDraft:false,editRevision:0};
      detail.actions=[pending];
      return route.fulfill({json:pending});
    }
    if (path.endsWith("/publish")) {
      assert.equal(body.userVersion,detail.actions[0].userVersion);
      const version = ++detail.publishedVersion;
      current = {
        ...detail.actions[0],
        userVersion: undefined,
        version: history.length + 1,
        hasDraft: false,
        editRevision: 0,
      };
      detail.actions = [current];
      detail.versionLabel = "default-2026-12-13-19:00:0" + current.version;
      history.unshift({
        id: current.id,
        name: current.definition.name,
        kind: "action",
        version,
        versionLabel: detail.versionLabel,
        memberVersion: current.version,
        modifiedAt,
        publishedAt: modifiedAt,
      });
      return route.fulfill({ json: history[0] });
    }
    if (path.endsWith("/restore")) {
      detail.actions = [
        {
          ...current,
          hasDraft: true,
          editRevision: 1,
          restoredFrom: body.memberVersion,
        },
      ];
      return route.fulfill({ json: detail });
    }
    if (path.endsWith("/discard")) {
      detail.actions = [current];
      return route.fulfill({ json: detail });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  const directory = origin + "/workspaces/1/plugins";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const field = (name) =>
    page
      .getByLabel(name, { exact: true })
      .or(page.getByRole("combobox", { name, exact: true }));
  const node = (pattern) =>
    page
      .getByRole("region", { name: "步骤流程" })
      .getByRole("button", { name: pattern });
  const main = page.locator("main");
  page.setDefaultTimeout(2500);
  const capture = async (name) => {
    if (process.env.SAGE_EVIDENCE)
      await page.screenshot({
        animations: "disabled",
        path: process.env.SAGE_EVIDENCE + "/" + name + ".png",
      });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(directory);
  await expect(main.getByRole("heading", { name: "default" })).toHaveCount(1);
  const link = (name) => page.getByRole("link", { name, exact: true });
  await link("可用操作").click();
  await expect(main.getByRole("table")).toHaveCount(1);
  const search = field("搜索操作名称");
  await search.fill("企微");
  await expect(main.getByText("通用", { exact: true })).toHaveCount(0);
  await search.fill("无匹配");
  await expect(main.getByText(/没有匹配项/)).toHaveCount(1);
  await search.clear();
  await capture("operations");
  await expect(main.getByText("通用", { exact: true })).toBeVisible();
  await link("插件动作").focus();
  await page.keyboard.press("Enter");
  await link("新建动作").click();
  await field("动作名称").fill("检查工作台");
  const subAction = page.getByRole("switch", { name: "仅作为子动作" });
  await subAction.check();
  await expect(main).toContainText("不可独立调度");
  await subAction.uncheck();

  for (const go of [
    () => link("工作插件").click(),
    () => button("返回插件动作").click(),
    () => page.goBack(),
  ]) {
    await go();
    await button("继续编辑").click();
    await expect(field("动作名称")).toHaveValue("检查工作台");
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const drawer=page.getByRole("complementary",{name:"节点配置"});
  await expect(drawer).toHaveCount(0);
  await node(/Action 输入/).press("Enter");
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(node(/Action 输入/)).toBeFocused();
  await capture("new");
  await button("在第 1 步插入").click();
  await capture("picker");
  await button("打开企微").click();
  await button("在第 1 步插入").click();
  await button("打开企微").click();
  await button("修改步骤名称").click();
  await field("步骤名称").fill("预检");
  await field("步骤名称").press("Enter");
  await expect(node(/^01 预检/)).toBeVisible();
  await expect(node(/^02 打开企微/)).toBeVisible();
  await button("删除步骤").click();
  await node(/Action 输入/).click();
  await button("添加输入").click();
  await field("字段标识").fill("threshold");
  await field("字段说明").fill("本次最低匹配分数");
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "类型", exact: true })
    .selectOption("number");
  await page.getByRole("dialog").getByLabel("必填").uncheck();
  await capture("parameter");
  await button("确认添加").click();
  await button("添加输入").click();
  const parameterDialog = page.getByRole("dialog");
  await parameterDialog.getByLabel("字段标识").fill("customer");
  await parameterDialog.getByLabel("字段说明").fill("客户属性");
  await parameterDialog
    .getByRole("combobox", { name: "类型", exact: true })
    .selectOption("object");
  await parameterDialog.getByLabel("子字段标识").fill("active");
  await button("添加子字段").click();
  await parameterDialog.getByLabel("子字段说明").fill("已启用");
  await parameterDialog.getByLabel("子字段类型").selectOption("boolean");
  await button("设置默认值").click();
  await parameterDialog.getByLabel("已启用 · active").selectOption("false");
  await capture("object");
  await button("确认添加").click();
  await button("添加步骤").click();
  await expect(button("循环")).toHaveCount(0);
  await button("图像定位").click();

  await button("历史资源").click();
  await button("选择此版本").click();
  await expect(
    main.getByRole("status").filter({ hasText: "工作台原图" }),
  ).toBeVisible();
  await field("图片模板来源").selectOption("91/1");
  await field("识别区域来源").selectOption("92/1");
  const confidence = field("最低置信度来源");
  await expect(
    confidence.locator('option[value="$input.threshold"]'),
  ).toHaveJSProperty("disabled", true);
  await button("前往动作输入设置默认值 ↗").click();
  await field("默认值").fill("0.9");
  await node(/^02 图像定位/).click();
  await expect(
    confidence.locator('optgroup[label="动作输入"] option'),
  ).toHaveCount(1);
  await expect(confidence.locator('option[value="$loop.index"]')).toHaveCount(
    0,
  );
  await confidence.selectOption("literal");
  await field("常量值").fill("0.1");
  await expect(
    main.getByRole("alert").filter({ hasText: "常量类型和范围" }),
  ).toBeVisible();
  await button("保存草稿").click();
  assert.equal(bodies.length, 0);
  await expect(confidence).toBeFocused();
  await confidence.selectOption("$input.threshold");
  await expect(drawer.getByRole("heading",{name:"基础信息"})).toBeVisible();
  await expect(drawer.getByRole("heading",{name:"参数映射"})).toBeVisible();
  await expect(drawer.getByRole("heading",{name:"输出说明"})).toBeVisible();
  await button("修改步骤名称").click();
  await field("步骤名称").fill("取消此项");
  await field("步骤名称").press("Escape");
  await expect(button("修改步骤名称")).toHaveText("图像定位");
  await button("修改步骤名称").click();
  await field("步骤名称").fill("暂用名称");
  await field("步骤名称").press("Enter");
  await expect(button("修改步骤名称")).toHaveText("暂用名称");
  await button("修改步骤名称").click();
  await field("步骤名称").clear();
  await field("步骤分组").fill("工作台");
  await field("步骤说明").fill("定位工作台区域");
  await field("执行前等待").selectOption("fixed");
  await field("执行前等待时长（毫秒）").fill("300");
  await field("执行后等待").selectOption("random");
  await field("执行后等待下限（毫秒）").fill("100");
  await expect(main.getByText(/下限不能大于上限/)).toBeVisible();
  await field("执行后等待上限（毫秒）").fill("250");
  await field("失败重试").check();
  await field("重试次数").fill("2");
  await field("重试间隔（毫秒）").fill("800");
  await field("可选步骤").check();
  await expect(main).toContainText("最多执行 3 次");
  await button("复制步骤").click();
  await confidence.selectOption("literal");
  await confidence.selectOption("copy:cv_locate:confidence");
  await expect(confidence).toHaveValue("$input.threshold");
  await field("图片模板来源").selectOption("copy:cv_locate:resource");
  await expect(field("图片模板来源")).toHaveValue("91/1");
  await button("删除步骤").click();
  await button("添加步骤").click();
  await button("判断").click();
  await button("添加条件判断").click();
  await field("判断来源").selectOption("$cv_locate.successed");
  await expect(main.getByRole("group",{name:"第 3 步 · 否分支"})).toContainText("结束失败");
  await expect(main.getByRole("group",{name:"第 3 步 · 是分支"})).toContainText("继续");

  await button("添加步骤").click();
  await button("点击").click();
  await field("点击位置来源").selectOption("$cv_locate.output.match");
  await button("添加步骤").click();
  await button("判断").click();
  await button("添加条件判断").click();
  await field("判断来源").selectOption("$click.successed");
  await field("成立后").selectOption("run");
  await expect(main.getByRole("group",{name:"第 5 步 · 是分支"})).toContainText("暂无分支步骤");
  await button("第 5 步 · 在是分支末尾插入").click();
  await button("打开企微").click();
  await field("当前操作").selectOption("click");
  await expect(field("当前操作")).toHaveValue("click");
  // The first click consumed its target. A nested second click needs a fresh location.
  await expect(field("点击位置来源").locator('option[value="$cv_locate.output.match"]')).toHaveCount(0);
  await field("当前操作").selectOption("cv_locate");
  await field("图片模板来源").selectOption("91/1");
  await field("当前操作").selectOption("open_qiwei");
  await expect(page.getByRole("dialog")).toContainText("成立 1");
  await button("确认更换").click();
  await expect(field("当前操作")).toHaveValue("open_qiwei");
  await expect(field("点击位置来源")).toHaveCount(0);
  await button("删除步骤").click();
  await button("继续删除").click();
  await button("添加成立分支步骤").click();
  await button("引用子动作").click();
  await page.getByRole("button", { name: /检查入口 · v3/ }).click();
  await field("最低置信度来源").selectOption("$input.threshold");
  await expect(field("失败重试")).toHaveCount(0);
  await field("执行前等待").selectOption("fixed");
  await field("执行前等待时长（毫秒）").fill("200");
  await field("可选步骤").check();
  await link("返回条件与汇合输出 ↗").click();
  await button("添加汇合输出").click();
  const merge = page.getByRole("dialog");
  await merge.getByLabel("字段标识").fill("ready");
  await merge.getByLabel("字段说明").fill("检查结果");
  await merge.getByLabel("类型").selectOption("boolean");
  await button("确认添加").click();
  await page
    .getByRole("combobox", { name: /^成立 · ready/ })
    .selectOption("$call.successed");
  await field("不成立后").selectOption("continue");
  await page
    .getByRole("combobox", { name: /^不成立 · ready/ })
    .selectOption("literal");
  await field("执行后等待").selectOption("fixed");
  await field("执行后等待时长（毫秒）").fill("100");
  await button("添加汇合输出").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await capture("merge");
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await button("添加汇合输出").evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await expect(page.getByRole("dialog",{name:"节点配置"})).toBeVisible();
  await capture("merge360");
  await button("关闭配置").click();
  await capture("canvas360");
  await page.setViewportSize({ width: 1440, height: 900 });
  await node(/Action 输出/).click();
  await button("添加输出").click();
  await field("字段标识").fill("clicked");
  await field("字段说明").fill("是否完成点击");
  await field("返回来源").selectOption("$click.successed");
  await button("确认添加").click();
  await node(/^04 点击/).click();
  await button("删除步骤").click();
  const affected = page.getByRole("dialog", { name: "确认删除步骤" });
  await expect(affected).toContainText("动作输出 · 是否已点击");
  await affected.getByRole("button", { name: "取消" }).click();
  await node(/Action 输出/).click();
  await expect(field("返回来源")).toHaveValue("$click.successed");
  await button("样例演算").click();
  const sample = page.getByRole("dialog", { name: "样例演算" });
  await sample
    .getByRole("combobox", { name: "$cv_locate.successed" })
    .selectOption({ label: "否" });
  await expect(sample).toContainText("结束 · 失败");
  await page.keyboard.press("Escape");
  assert.equal(bodies.length, 0);
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  assert.equal(bodies.length, 1);
  const saved = bodies[0].definition;
  assert.equal(saved.inputs.threshold.default, 0.9);
  assert.deepEqual(saved.inputs.customer.default, { active: false });
  assert.equal(saved.inputs.customer.fields.active.type, "boolean");
  assert.equal(saved.inputs.threshold.required, false);
  assert.equal(saved.steps[1].name, undefined);
  assert.equal(saved.steps[1].fail_fast, false);
  assert.equal(saved.steps[4].post_wait_ms, 100);
  const gate = saved.steps[4].condition;
  assert.deepEqual(gate.on_true.steps[0].action_ref, {
    action_id: "601",
    version: 3,
  });
  assert.equal(gate.on_true.steps[0].pre_wait_ms, 200);
  assert.equal(gate.on_true.steps[0].fail_fast, false);
  assert.equal(gate.on_true.output_mapping.ready.value, "$call.successed");
  assert.equal(gate.on_false.output_mapping.ready.value, false);
  assert.equal(saved.steps[1].group, "工作台");
  assert.equal(saved.steps[1].description, "定位工作台区域");
  assert.equal(saved.steps[1].pre_wait_ms, 300);
  assert.equal(saved.steps[1].post_wait_min_ms, 100);
  assert.equal(saved.steps[1].post_wait_max_ms, 250);
  assert.equal(saved.steps[1].retry_count, 2);
  assert.equal(saved.steps[1].retry_interval_ms, 800);
  assert.equal(
    saved.steps[1].input_mapping.confidence.value,
    "$input.threshold",
  );
  assert.equal(saved.steps[1].kind, "operation");
  assert.equal(saved.kind, "action");
  assert.equal(saved.inputs.threshold.description, "本次最低匹配分数");
  assert.equal(saved.outputs.clicked.description, "是否完成点击");
  assert.equal(
    saved.steps[2].condition.clauses[0].source,
    "$cv_locate.successed",
  );
  assert.equal(saved.outputs.clicked.source, "$click.successed");
  await node(/Action 输入/).click();
  await field("默认值").fill("0.91");
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  assert.equal(bodies[1].editRevision, 1);
  assert.equal(bodies[1].baseVersion, 7);
  const publish = async () => {
    await button("发布动作").click();
    const before=detail.publishedVersion;
    await button("确认发布动作").click();
    await expect(button("发布工作插件")).toBeEnabled();
    assert.equal(detail.publishedVersion,before);
    await button("发布工作插件").click();
    await button("确认发布").click();
    await expect(
      main.getByRole("status").filter({ hasText: "已发布 default-" }),
    ).toBeVisible();
  };
  await publish();
  await page.reload();
  await expect(field("动作名称")).toHaveValue("检查工作台");
  await expect(page.locator("main :focus-visible")).toHaveCount(0);
  await node(/^02 工作台 \/ 图像定位/).click();
  await expect(field("图片模板来源")).toHaveValue("91/1");
  await expect(confidence).toHaveValue("$input.threshold");
  await expect(field("步骤分组")).toHaveValue("工作台");
  await expect(field("执行前等待时长（毫秒）")).toHaveValue("300");
  await expect(field("执行后等待下限（毫秒）")).toHaveValue("100");
  await expect(field("重试次数")).toHaveValue("2");
  await expect(field("可选步骤")).toBeChecked();
  await node(/检查入口 · v3/).click();
  await expect(field("最低置信度来源")).toHaveValue("$input.threshold");
  await expect(field("执行前等待时长（毫秒）")).toHaveValue("200");
  await capture("fragment");
  const parentSaveCount=bodies.length;
  await button("打开子动作").click();
  await expect(field("动作名称")).toHaveValue("检查入口");
  await node(/核对窗口 · v3/).click();
  await button("打开子动作").click();
  await expect(field("动作名称")).toHaveValue("核对窗口");
  await button("返回上级动作").click();
  await expect(field("动作名称")).toHaveValue("检查入口");
  assert.equal(bodies.length,parentSaveCount);
  await button("返回上级动作").click();
  await expect(field("动作名称")).toHaveValue("检查工作台");
  await node(/检查入口 · v3/).click();
  await field("步骤说明").fill("核对入口");
  failSave="conflict";
  await button("保存并打开子动作").click();
  await expect(main).toContainText("版本或修订已变化");
  await expect(field("步骤说明")).toHaveValue("核对入口");
  failSave="lost";
  await button("保存并打开子动作").click();
  await expect(button("核对原请求")).toBeVisible();
  await expect(page).toHaveURL(/plugin-actions\/default\/101$/);
  failSave=undefined;
  await button("核对原请求").click();
  await expect(button("打开子动作")).toBeEnabled();
  assert.equal(bodies.at(-1).commandId,bodies.at(-2).commandId);
  await field("步骤说明").fill("核对入口和目标");
  await button("保存并打开子动作").click();
  await expect(field("动作名称")).toHaveValue("检查入口");
  assert.equal(bodies.at(-1).editRevision,1);
  await page.goBack();
  await expect(field("动作名称")).toHaveValue("检查工作台");
  await node(/检查入口 · v3/).click();
  await expect(field("步骤说明")).toHaveValue("核对入口和目标");
  await node(/^02 工作台 \/ 图像定位/).click();
  await page.evaluate(() => globalThis.scrollTo(0, 0));
  await capture("flow");
  await page.setViewportSize({ width: 360, height: 800 });
  await node(/^02 工作台 \/ 图像定位/).evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await capture("flow360");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(field("图片模板来源").locator("option:checked")).toHaveText(
    "工作台原图 · v1",
  );
  await node(/Action 输入/).click();
  await field("动作名称").fill("检查工作台新版");
  await field("默认值").fill("0.92");
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  assert.equal(
    bodies.at(-1).definition.steps[1].input_mapping.resource.resourceVersion,
    1,
  );
  await publish();
  await button("版本时间线").click();
  await button("还原上一版").click();
  await button("确认还原").click();
  await expect(
    main.getByRole("status").filter({ hasText: "历史版本已还原" }),
  ).toBeVisible();
  assert.equal(bodies.at(-1).memberVersion, 1);
  await node(/Action 输入/).click();
  await field("默认值").fill("0.93");
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  assert.equal(
    bodies.at(-1).definition.steps[1].input_mapping.resource.resourceVersion,
    1,
  );
  await button("版本时间线").click();
  await button("还原当前版本").click();
  await page
    .getByRole("dialog", { name: "丢弃草稿？" })
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await button("还原当前版本").click();
  await button("确认丢弃").click();
  await expect(
    main.getByRole("status").filter({ hasText: "已丢弃" }),
  ).toBeVisible();
  detail.canManage=false;
  await page.reload();
  await node(/^02 工作台 \/ 图像定位/).click();
  await expect(confidence).toBeDisabled();
  await expect(button("添加步骤")).toHaveCount(0);
  await expect(button("修改步骤名称")).toHaveCount(0);
  await expect(drawer).toContainText("输出说明");
  await drawer.getByRole("link",{name:/查看来源 · 动作输入/}).click();
  await expect(field("默认值")).toBeDisabled();
  detail.canManage=true;
  await page.reload();
  await page.setViewportSize({ width: 360, height: 760 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "125%"));
  await node(/^02 工作台 \/ 图像定位/).click();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await button("返回插件动作").click();
  await link("插件资源").click();
  await link("新建识别区域").click();
  const presets = page.getByLabel("企微预制区域");
  await expect(presets).toBeVisible();
  await expect(presets.locator('option[value="outgoing_v1"]')).toHaveCount(0);
  await presets.selectOption("outgoing_v2");
  await expect(page.getByText(/Celt 0.3.41 起/)).toBeVisible();
  await expect(page.getByRole("img",{name:/己方消息在企微主窗/}).locator("rect").last()).toHaveAttribute("height","758");
  await presets.selectOption("navigation_v1");
  await expect(field("资源名称")).toHaveValue("左侧导航");
  await expect(page.getByText("X 0.35524% · Y 2.713178% · 宽 13.765542% · 高 96.899225%")).toBeVisible();
  await expect(field("X（%）")).toHaveCount(0);
  await expect(page.getByRole("img", {name: "左侧导航在企微主窗中的位置"})).toBeVisible();
  for (const [id, left, top, width, height, host] of [
    ["apps_v1",176,136,932,824,1126],
    ["sidebar_tabs_v1",1126,64,356,128,1486],
    ["group_members_v1",926,80,196,948,1126],
    ["group_management_v1",766,80,356,948,1126],
    ["sidebar_content_v1",1126,193,356,835,1486],
  ]) {
    await presets.selectOption(id);
    const preview = page.getByRole("img",{name:/在企微主窗中的位置/});
    await expect(preview).toHaveAttribute("viewBox", `0 0 ${host} 1032`);
    await expect(preview.locator("rect").last()).toHaveAttribute("x", String(left));
    await expect(preview.locator("rect").last()).toHaveAttribute("y", String(top));
    await expect(preview.locator("rect").last()).toHaveAttribute("width", String(width));
    await expect(preview.locator("rect").last()).toHaveAttribute("height", String(height));
    await expect(page.getByText(/Celt 0.3.40 起/)).toBeVisible();
  }
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition.content, {
    type:"region", wecomPreset:"sidebar_content_v1",
    x_ratio:0, y_ratio:193/1032, w_ratio:356/360, h_ratio:835/1032,
  });
  await field("资源名称").fill("窗口位置");
  await presets.selectOption("conversations_v1");
  await expect(field("资源名称")).toHaveValue("窗口位置");
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition, {
    name: "窗口位置", dpi: 96, applicationVersion: "5.0.16.6016",
    content: { type: "region", wecomPreset: "conversations_v1", x_ratio: 160/1126,
      y_ratio: 64/1032, w_ratio: 239/1126, h_ratio: 964/1032 },
  });
  await button("复制为自定义区域").click();
  await expect(presets).toHaveValue("");
  await expect(field("X（%）")).toHaveValue("14.209591");
  const areaPreview = page.getByRole("img", { name: "自定义区域预览" });
  await field("X（%）").fill("12.5");
  await expect(areaPreview).toBeVisible();
  await expect(page.getByText("1126 × 1032 窗口示例 · 左 141，上 64，宽 239，高 964 像素")).toBeVisible();
  await expect(areaPreview.locator("rect").last()).toHaveAttribute("x", "12.5");
  await page.setViewportSize({ width: 360, height: 760 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.setViewportSize({ width: 1280, height: 900 });
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition.content, {
    type: "region", x_ratio: 0.125, y_ratio: 64/1032,
    w_ratio: 239/1126, h_ratio: 964/1032,
  });
  const savedCount = bodies.length;
  await field("宽度（%）").fill("87.51");
  await expect(page.getByText(/X 与宽度之和/)).toBeVisible();
  await button("保存草稿").click();
  assert.equal(bodies.length, savedCount);
  await field("宽度（%）").fill("87.5");
  await field("Y（%）").fill("5");
  await field("高度（%）").fill("95.1");
  await expect(page.getByText(/Y 与高度之和/)).toBeVisible();
  await field("高度（%）").fill("0");
  await expect(page.getByText(/宽度和高度必须大于/)).toBeVisible();
  await field("高度（%）").fill("95");
  await field("Y（%）").fill("");
  await expect(page.getByText(/请填写完整/)).toBeVisible();
  await field("Y（%）").fill("5");
  await expect(areaPreview).toBeVisible();
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition.content, {
    type: "region", x_ratio: 0.125, y_ratio: 0.05, w_ratio: 0.875, h_ratio: 0.95,
  });
  await field("X（%）").fill("0.71");
  await field("宽度（%）").fill("99.29");
  await expect(areaPreview).toBeVisible();
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition.content, {
    type: "region", x_ratio: 0.0071, y_ratio: 0.05, w_ratio: 0.9929, h_ratio: 0.95,
  });
  const image = {
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 200;
        canvas.height = 100;
        return canvas.toDataURL("image/png").split(",")[1];
      }),
      "base64",
    ),
  };
  await page.locator('input[type="file"]').setInputFiles(image);
  await expect(page.getByAltText("窗口样图")).toBeVisible();
  const sampleWindow = page.getByAltText("窗口样图");
  await sampleWindow.scrollIntoViewIfNeeded();
  const box = await sampleWindow.boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 80, box.y + 80);
  await page.mouse.up();
  await expect(field("宽度（%）")).toHaveValue("30");
  await field("宽度（%）").fill("50");
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(bodies.at(-1).definition.content, {
    type: "region",
    x_ratio: 0.1,
    y_ratio: 0.2,
    w_ratio: 0.5,
    h_ratio: 0.6,
  });
  await button("返回插件资源").click();
  await link("新建图片模板").click();
  await field("资源名称").fill("模板");
  await page.locator('input[type="file"]').setInputFiles(image);
  await button("应用选区").click();
  await expect(page.getByAltText("主图")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(image);
  await button("应用选区").click();
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.equal(bodies.at(-1).definition.content.variants.length, 1);
  let sent, rejected;
  const fixed = {
    id: "101",
    version: 2,
    pluginId: "default",
    pluginVersion: 9,
  };
  await page.route(/\/api\/mint\/v1\/fixed-tasks/, (route) => {
    const req = route.request(),
      url = new URL(req.url());
    const path = url.pathname.split("/").at(-1);
    if (path === "options") {
      assert.equal(url.searchParams.get("actionFlows"), "true");
      return route.fulfill({
        json: {
          types: [],
          accounts: [],
          flows: [
            {
              ...fixed,
              name: "检查工作台",
              environment: "wecom",
              inputs: {
                threshold: {
                  type: "number",
                  required: true,
                  default: 0.92,
                  label: "置信度",
                },
                tags: {
                  type: "array",
                  items: { type: "string" },
                  required: true,
                  description: "客户标签",
                  default: ["VIP"],
                },
                customer: {
                  type: "object",
                  required: true,
                  fields: {
                    active: {
                      type: "boolean",
                      required: true,
                      description: "已启用",
                    },
                  },
                  default: { active: false },
                  description: "客户属性",
                },
              },
            },
          ],
          flowAccounts: [{ accountId: "333", label: "工作账号" }],
        },
      });
    }
    if (path === "publish") {
      if (!rejected) {
        rejected = req.postDataJSON();
        fixed.pluginVersion = 10;
        return route.fulfill({
          status: 409,
          json: {
            code: "CONFLICT",
            requestId: "obsolete",
            message: "旧版本",
            recovery: "refresh",
          },
        });
      }
      sent = req.postDataJSON();
      return route.fulfill({ json: { taskId: "222", todoId: "444" } });
    }
    if (path === "222")
      return route.fulfill({
        json: {
          taskId: "222",
          status: "failed",
          publishedAction: { id: "101", version: 2 },
          todo: { todoId: "444", status: "failed", reason: null },
          execution: {
            executionId: "498",
            status: "failed",
            startedAt: modifiedAt,
            actionStatus: "partial",
            steps: [
              {
                stepId: "cv_locate",
                iteration: 1,
                durationMs: 10,
                status: "success",
              },
              {
                stepId: "cv_locate",
                iteration: 2,
                durationMs: 80,
                status: "failed",
                reason: "FOCUS_LOST",
              },
            ],
          },
        },
      });
    return route.fulfill({
      json: {
        totalCount: sent ? 1 : 0,
        needsAttentionCount: 0,
        items: sent
          ? [
              {
                taskId: "222",
                name: "检查工作台",
                type: "action_flow",
                publishedAction: fixed,
                accountId: "333",
                terminalId: "402",
                status: "failed",
                createdAt: modifiedAt,
                expiresAt: "2026-12-13T11:10:00Z",
              },
            ]
          : [],
      },
    });
  });
  await page.goto(origin + "/workspaces/1/fixed-tasks");
  await button("发布任务").click();
  await page.getByRole("combobox", { name: "任务类型" }).selectOption({ label: "default · 检查工作台 · v2" });
  await expect(page.getByRole("radio")).toBeChecked();
  await expect(page.getByText("收件人")).toHaveCount(0);
  await expect(field("置信度")).toHaveValue("0.92");
  await field("置信度").fill("0.95");
  await field("第 1 项").fill("普通");
  await field("已启用 · active").selectOption("true");
  await capture("structured-task");
  await button("立即执行").click();
  await expect(page.getByRole("combobox", { name: "任务类型" })).toBeEnabled();
  await expect(field("置信度")).toHaveValue("0.95");
  assert.equal(
    await page.evaluate(() =>
      Object.keys(sessionStorage).some((k) =>
        k.startsWith("sage.fixed-tasks.pending."),
      ),
    ),
    false,
  );
  await button("刷新发布选项").click();
  await expect(page.getByText(/企业微信 · default v10/)).toBeVisible();
  await expect(field("置信度")).toHaveValue("0.95");
  await button("立即执行").click();
  await expect(page.getByText("任务已发布。", { exact: true })).toBeVisible();
  assert.notEqual(rejected.requestId, sent.requestId);
  assert.deepEqual(sent, {
    requestId: sent.requestId,
    accountId: "333",
    action: fixed,
    type: "action_flow",
    inputs: { threshold: 0.95, tags: ["普通"], customer: { active: true } },
  });
  await page.getByRole("link", { name: "查看已发布任务" }).click();
  await expect(main).toContainText("第 2 轮");
  await expect(main).toContainText("部分完成");
  await page.goto(origin + "/workspaces/1/plugin-actions");
  await page
    .getByRole("table", { name: "动作列表" })
    .getByRole("button", { name: "执行记录" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("终端 402");
  await expect(page.getByRole("dialog")).toContainText("最近任务");
  await expect(page.getByRole("dialog")).toContainText("创建于");
  await expect(page.getByRole("dialog")).toContainText("动作结果 · 部分完成");
  await expect(page.getByRole("dialog")).toContainText("执行于");
  await page.unroute(/\/api\/mud\/v1\/work-plugins/);
  page.setDefaultTimeout(30000);
}
