// TC-SAGE-017
import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { join } from "node:path";
import { common, environment } from "./check-work-plugins-browser.mjs";

const windowScope = {
  type: "string",
  required: false,
  enum: [
    "main",
    "workbench",
    "sidebar",
    "menu",
    "settings",
    "dialog",
    "search_popup",
  ],
};
const modifiedAt = "2026-12-13T11:00:00Z";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const member = (id, definition) => ({
  id,
  version: 2,
  modifiedAt,
  definition,
  editRevision: 0,
  hasDraft: false,
});
const builtin = (id, name, key) => ({
  ...member(id, {
    name,
    builtin: key,
    kind: "action",
    environment: "wecom",
    description: "核对企微登录状态后处理窗口",
    inputs: {},
    outputs: {},
    steps: [
      {
        id: "login",
        type: "wecom_login_state",
        kind: "operation",
        input_mapping: {
          expected_state: { kind: "literal", value: "signed_in" },
        },
      },
      {
        id: "window",
        type: "open_qiwei",
        kind: "operation",
        input_mapping: {},
      },
      key.startsWith("exit")
        ? {
            id: "profile",
            type: "wecom_locate",
            kind: "operation",
            input_mapping: {
              control: { kind: "literal", value: "profile_control" },
            },
          }
        : {
            id: key === "bind" ? "navigation" : "composer",
            type: "cv_locate",
            kind: "operation",
            input_mapping: {
              resource: {
                kind: "resource",
                resourceId: "91",
                resourceVersion: 2,
              },
              region: {
                kind: "resource",
                resourceId: "92",
                resourceVersion: 2,
              },
              confidence: { kind: "literal", value: 0.9 },
            },
          },
    ],
  }),
  ...(key === "exit_preview"
    ? { version: null }
    : {
        baseline: {
          pluginVersion: 5,
          template: true,
          manifestDigest: "a".repeat(64),
          branches: [1, 2].map((version) => ({
            version,
            file: "wecom/" + key + "-" + version + ".json",
            digest: "b".repeat(64),
          })),
        },
      }),
});
const image = member("91", {
  name: "工作台图标",
  dpi: 96,
  content: { type: "image", png },
});
const region = member("92", {
  name: "导航区域",
  content: { type: "region", x_ratio: 0, y_ratio: 0, w_ratio: 0.2, h_ratio: 1 },
});
const regular = member("101", {
  name: "检查工作台",
  environment: "wecom",
  inputs: {
    threshold: {
      label: "最低置信度",
      type: "number",
      required: true,
      default: 0.9,
    },
  },
  outputs: { found: { type: "boolean", source: "$prev.find.output.found" } },
  steps: [
    {
      type: "cv_locate",
      id: "find",
      kind: "operation",
      input_mapping: {
        resource: { kind: "resource", resourceId: "91", resourceVersion: 2 },
        region: { kind: "resource", resourceId: "92", resourceVersion: 2 },
        confidence: { kind: "ref", value: "$input.threshold" },
      },
    },
  ],
});
const catalog = (id, actions, resources, version) => ({
  id,
  actions,
  resources,
  publishedVersion: version,
  accessRevision: id === "default" ? "7" : "8",
  canManage: true,
  actionCount: actions.length,
  resourceCount: resources.length,
  versionLabel: version ? id + "-2026-12-13-19:00:00" : null,
  hasDraft: false,
});
export async function checkCatalog(page, origin) {
  const plugins = [
    catalog(
      "default",
      [
        builtin("1", "发送企微消息", "send"),
        builtin("2", "绑定企微账号", "bind"),
        builtin("3", "确认后退出企微", "exit"),
        builtin("17", "退出企微确认", "exit_preview"),
        regular,
      ],
      [
        image,
        region,
        {
          ...member("4", { ...image.definition, name: "工作台入口" }),
          builtinSource: {
            file: "workbench_nav.png",
            uses: [{ actionId: "2", stepIds: ["open_workbench"] }],
          },
        },
      ],
      8,
    ),
    catalog("service", [], [{ ...image, id: "96" }], 3),
  ];
  const calls = [];
  let allowed = true,
    connected = true;
  const summary = (plugin) => ({
    id: plugin.id,
    actionCount: plugin.actions.length,
    resourceCount: plugin.resources.length,
    hasDraft: plugin.hasDraft,
    versionLabel: plugin.versionLabel,
    publishedVersion: plugin.publishedVersion,
    canManage: allowed,
  });
  await page.route(/\/api\/mud\/v1\/work-plugins/, async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      q = url.searchParams;
    const path = url.pathname.split("/work-plugins")[1];
    const send = (json) => route.fulfill({ json });
    if (request.method() === "GET") {
      if (!path) return send({ items: plugins.map(summary), nextCursor: null });
      if (path === "/operations")
        return send({
          items: connected
            ? [
                {
                  ...common,
                  category: "图像识别",
                  description:
                    "在指定区域查找图片模板，返回可供点击的匹配位置。",
                  inputDescriptions: {
                    confidence:
                      "接受匹配所需的最低分数。数值越大，要求越严格。",
                  },
                  outputDescriptions: {
                    match: "匹配框的位置与尺寸，可传给点击操作。",
                  },
                },
                environment,
                {
                  ...environment,
                  id: "start_task",
                  name: "申请任务开始许可",
                  risk: "authorization",
                  evidence: "verified_control",
                  contract: {
                    ...environment.contract,
                    effects: ["向服务端申请一次任务开始许可"],
                    entryPoints: ["send"],
                    minimumClient: "0.3.31",
                  },
                  outputs: { started: "boolean" },
                },
                {
                  ...environment,
                  id: "read_entity",
                  name: "读取登记实体",
                  risk: "read",
                  retry: "read_only",
                  evidence: "verified_control",
                  contract: {
                    ...common.contract,
                    effects: ["读取当前交接，不申请新许可"],
                    entryPoints: ["send"],
                    minimumClient: "0.3.69",
                  },
                  inputs: {
                    endpoint: {
                      type: "string",
                      required: true,
                      enum: ["mint.open_chat.v1", "mint.sidebar_draft.v1"],
                    },
                  },
                  outputs: { opened: "boolean" },
                },
                {
                  ...environment,
                  id: "wecom_login_state",
                  name: "检查企微登录状态",
                  retry: "read_only",
                  contract: common.contract,
                  inputs: {
                    expected_state: {
                      type: "string",
                      required: false,
                      enum: ["any", "signed_in", "signed_out"],
                    },
                  },
                  outputs: {
                    state: "string",
                    known: "boolean",
                    logged_in: "boolean",
                  },
                },
                {
                  ...environment,
                  id: "wecom_locate",
                  name: "定位企微控件",
                  retry: "read_only",
                  contract: common.contract,
                  inputs: {
                    control: {
                      type: "string",
                      required: true,
                      enum: [
                        "profile_control",
                        "settings_control",
                        "login_window",
                      ],
                    },
                  },
                  outputs: { found: "boolean", match: "match" },
                },
                {
                  ...common,
                  id: "uia_locate",
                  name: "按控件属性定位",
                  inputs: {
                    role: { type: "string", required: true },
                    name: { type: "string", required: true },
                    name_match: {
                      type: "string",
                      required: false,
                      enum: ["exact", "prefix"],
                    },
                    scope: windowScope,
                    region: { type: "region", required: false },
                  },
                  outputs: { found: "boolean", match: "match" },
                },
                {
                  ...common,
                  id: "ocr_locate",
                  name: "文字定位",
                  inputs: {
                    text: { type: "string", required: true },
                    scope: windowScope,
                    region: common.inputs.region,
                  },
                  outputs: { found: "boolean", match: "match" },
                },
                ...["cv_text_locate", "cv_text_contain"].map((id, i) => ({
                  ...common,
                  id,
                  name: i ? "文字图像验证" : "文字图像定位",
                  inputs: {
                    ...common.inputs,
                    threshold: {
                      type: "integer",
                      required: false,
                      minimum: 0,
                      maximum: 255,
                    },
                  },
                })),
                {
                  ...common,
                  id: "paste",
                  name: "粘贴",
                  evidence: "focused_control",
                  risk: "input",
                  retry: "never",
                  contract: {
                    ...common.contract,
                    retryable: false,
                    effects: ["向当前已核实的输入控件粘贴文本"],
                  },
                  inputs: { text: { type: "string", required: true } },
                  outputs: { text_length: "integer", multiline: "boolean" },
                },
                {
                  ...environment,
                  id: "complex_key_input",
                  name: "输入组合键",
                  inputs: {
                    keys: { type: "string", required: true, enum: ["ctrl+a"] },
                  },
                },
                {
                  ...environment,
                  id: "key_input",
                  name: "输入按键",
                  inputs: {
                    key: {
                      type: "string",
                      required: true,
                      enum: ["left", "enter"],
                    },
                    count: {
                      type: "integer",
                      required: false,
                      minimum: 1,
                      maximum: 10,
                    },
                    interval_ms: {
                      type: "integer",
                      required: false,
                      minimum: 100,
                      maximum: 1000,
                    },
                  },
                },
                {
                  ...environment,
                  id: "check_session_active",
                  name: "检查会话",
                  retry: "read_only",
                  contract: common.contract,
                },
                { ...environment, id: "get_session_info", name: "读取会话" },
              ]
            : [common],
        });
      if (path === "/members") {
        const actions = q.get("kind") === "action";
        const items = plugins.flatMap((plugin) => {
          if (q.get("pluginId") && plugin.id !== q.get("pluginId")) return [];
          return plugin[actions ? "actions" : "resources"]
            .filter((row) =>
              row.definition.name.includes(q.get("search") ?? ""),
            )
            .map(({ definition, ...meta }) => {
              const info = {
                ...meta,
                pluginId: plugin.id,
                name: definition.name,
                versionLabel: plugin.versionLabel,
                publishedVersion: plugin.publishedVersion,
                canManage: allowed && !meta.builtinSource,
              };
              if (actions)
                return {
                  ...info,
                  builtin: definition.builtin,
                  environment: "wecom",
                  inputs: definition.inputs,
                  outputs: definition.outputs,
                  latestExecution:
                    meta.id === "101"
                      ? { status: "partial", version: 1, startedAt: modifiedAt }
                      : { status: meta.id === "2" ? "submitted" : "none" },
                };
              const { type, ...box } = definition.content;
              return {
                ...info,
                resourceType: type,
                ...(type === "region"
                  ? { region: box }
                  : { thumbnail: png, variantCount: 1 }),
                references: meta.builtinSource
                  ? [{ id: "2", name: "绑定企微账号" }]
                  : plugin.id === "default"
                    ? [{ id: "101", name: "检查工作台" }]
                    : [],
              };
            });
        });
        return send({ items, nextCursor: null });
      }
      if (path === "/drafts/history") {
        const copied = {
          id: "103",
          version: 1,
          versionLabel: "drafts-首次复制",
          modifiedAt,
          publishedAt: modifiedAt,
          memberVersion: 1,
          kind: "action",
          name: "检查私有副本",
          resources: [{ id: "111", version: 1 }],
        };
        return send(
          q.has("cursor")
            ? { items: [copied], nextCursor: null }
            : {
                items: [
                  {
                    ...copied,
                    id: "111",
                    kind: "resource",
                    memberVersion: 2,
                    name: "新版图标",
                    version: 3,
                    versionLabel: "drafts-更新",
                    resources: [{ id: "111", version: 2 }],
                  },
                  { ...copied, version: 2, versionLabel: "drafts-重复快照" },
                ],
                nextCursor: "2",
              },
        );
      }
      if (path === "/drafts/versions/1")
        return send(
          catalog("drafts", [], [{ ...image, id: "111", version: 1 }], 1),
        );
      const plugin = plugins.find((p) => p.id === path.split("/")[1]);
      assert.ok(plugin, path);
      return send({ ...plugin, canManage: allowed });
    }
    const body = request.postDataJSON();
    calls.push(body);
    if (!path) {
      plugins.push(catalog(body.pluginId, [], [], null));
      return send(plugins.at(-1));
    }
    const source = plugins.find((item) => path.startsWith("/" + item.id + "/")),
      action = source.actions.find((a) => a.id === body.id);
    if (path.endsWith("/actions/save")) {
      Object.assign(action, {
        definition: body.definition,
        hasDraft: true,
        editRevision: action.editRevision + 1,
        move: body.move,
      });
      return send(action);
    }
    if (path === "/drafts/restore") {
      source.resources[0] = {
        ...source.resources[0],
        definition: image.definition,
        hasDraft: true,
        editRevision: 1,
      };
      return send(source);
    }
    if (path === "/drafts/publish") {
      assert.equal(body.id, "103");
      action.hasDraft = false;
      action.version = 1;
      source.publishedVersion = 1;
      source.versionLabel = "drafts-2026-12-13-19:30:00";
      for (const row of source.resources) {
        delete row.pendingFor;
        row.hasDraft = false;
      }
      return send({
        id: body.id,
        version: 1,
        memberVersion: 1,
        kind: "action",
        name: action.definition.name,
        versionLabel: source.versionLabel,
        modifiedAt,
        publishedAt: modifiedAt,
      });
    }
    assert.equal(path, "/default/publish");
    assert.equal(body.accessRevision, "7");
    assert.equal(body.targetAccessRevision, "8");
    const destination = plugins.at(-1);
    source.actions = source.actions.filter((a) => a.id !== body.id);
    destination.actions.push({
      ...action,
      move: undefined,
      hasDraft: false,
      version: 3,
      editRevision: 0,
    });
    destination.resources = [image, region];
    destination.publishedVersion = 1;
    destination.versionLabel = "ops-2026-12-13-19:30:00";
    return send({
      id: body.id,
      version: 9,
      memberVersion: 3,
      kind: "action",
      name: action.definition.name,
      versionLabel: "default-2026-12-13-19:30:00",
      modifiedAt,
      publishedAt: modifiedAt,
      targetPluginId: "ops",
      targetVersion: 1,
    });
  });
  const main = page.locator("main");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const field = (name) => page.getByLabel(name, { exact: true });
  const capture = async (name) => {
    if (process.env.SAGE_EVIDENCE)
      await page.screenshot({
        animations: "disabled",
        path: join(process.env.SAGE_EVIDENCE, name + ".png"),
      });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + "/workspaces/1/plugins");
  await button("新建插件").waitFor();
  await capture("plugins");
  await button("新建插件").click();
  await expect(field("插件标识")).toBeFocused();
  await capture("create");
  await page.setViewportSize({ width: 360, height: 800 });
  await capture("create360");
  await page.setViewportSize({ width: 1440, height: 900 });
  await field("插件标识").fill("default");
  await button("创建插件").click();
  await expect(page.getByRole("alert")).toContainText("不能使用 default");
  await field("插件标识").fill("ops");
  await button("创建插件").click();
  await expect(main.getByRole("row").filter({ hasText: "ops" })).toContainText(
    "从未发布",
  );
  await expect(main.getByRole("link", { name: "终端安装" })).toHaveCount(0);
  await link("ops 的插件动作").click();
  await expect(field("筛选所属插件")).toHaveValue("ops");
  await field("筛选所属插件").selectOption({ label: "全部插件" });
  await expect(main.getByText("绑定码已提交，待核验")).toBeVisible();
  await expect(main.locator(".compact-header h1")).toHaveText("插件动作");
  for (const name of [
    "发送企微消息",
    "绑定企微账号",
    "退出企微确认",
    "确认后退出企微",
  ])
    await expect(link("编辑 " + name)).toBeVisible();
  await capture("actions");
  await page.setViewportSize({ width: 360, height: 800 });
  await capture("actions360");
  await page.setViewportSize({ width: 1440, height: 900 });
  await link("编辑 发送企微消息").click();
  await expect(main.getByRole("combobox", { name: "所属插件" })).toHaveCount(0);
  await expect(main.getByRole("navigation", { name: "页面导航" })).toHaveCount(
    1,
  );
  await expect(main.locator(".work-summary nav")).toHaveCount(0);
  await expect(main.locator(".flow-grid").getByLabel("动作名称")).toHaveCount(
    0,
  );
  await expect(main).toContainText("新版参考整包需 Celt 0.3.69 或以上，其他版本以签名清单为准");
  await expect(main.getByLabel("发送步骤升级提示")).toHaveCount(0);
  await expect(main).toContainText("截图检查输入区是否为空");
  await expect(field("仅作为子动作")).toHaveCount(0);
  await expect(button("保存草稿")).toBeEnabled();
  await capture("builtin-head");
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  await expect(button("保存草稿")).toBeDisabled();
  await expect(main).toContainText("截图检查输入区是否为空");
  await button("发布动作").click();
  await expect(page.getByRole("dialog")).toContainText("工作插件和终端执行版本保持不变");
  await button("取消").click();
  await main.getByRole("button",{name:/Action 输入/}).click();
  await button("添加输入").click();
  await field("字段标识").fill("score");
  await field("字段说明").fill("图像最低置信度");
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "类型", exact: true })
    .selectOption("number");
  await field("默认值").fill("0.85");
  await button("确认添加").click();
  const node = (name) => main.locator(".flow-node").filter({ hasText: name });
  const operation = field("当前操作");
  await node("检查企微登录状态").click();
  await expect(operation).toHaveValue("wecom_login_state");
  await expect(main.getByLabel("常量值")).toHaveValue("signed_in");
  await expect(
    main.getByText("要求已登录", { exact: true }).first(),
  ).toBeVisible();
  await node("图像定位").click();
  await capture("mapping-edit");
  await main.getByLabel("最低置信度来源").selectOption("$input.score");
  await operation.selectOption("cv_text_locate");
  await expect(operation).toHaveValue("cv_text_locate");
  await expect(main.getByLabel("图片模板来源")).toHaveValue("91/2");
  await expect(main.getByLabel("最低置信度来源")).toHaveValue("$input.score");
  await expect(main.getByLabel("二值化阈值来源")).toBeVisible();
  await operation.selectOption("open_qiwei");
  const replace = page.getByRole("dialog", { name: "确认更换操作" });
  await expect(replace).toContainText("将移除输入映射");
  await replace.getByRole("button", { name: "取消" }).click();
  await expect(operation).toHaveValue("cv_text_locate");
  await expect(main.getByLabel("最低置信度来源")).toHaveValue("$input.score");
  await operation.selectOption("cv_locate");
  await expect(main.getByLabel("二值化阈值来源")).toHaveCount(0);
  await field("可选步骤").check();
  await button("添加步骤").click();
  await expect(button("引用子动作")).toBeEnabled();
  await expect(button("判断")).toBeEnabled();
  await expect(button("打开企微")).toBeEnabled();
  await button("检查会话").click();
  await field("可选步骤").check();
  await field("失败重试").check();
  await field("重试次数").fill("2");
  await button("修改步骤名称").click();
  await field("步骤名称").fill("复核当前会话");
  await button("上移").click();
  await main
    .getByRole("combobox", { name: "执行前等待", exact: true })
    .selectOption("fixed");
  await field("执行前等待时长（毫秒）").fill("200");
  await main
    .getByRole("combobox", { name: "执行后等待", exact: true })
    .selectOption("random");
  await field("执行后等待下限（毫秒）").fill("100");
  await field("执行后等待上限（毫秒）").fill("350");
  await capture("builtin");
  await page.setViewportSize({ width: 360, height: 800 });
  await node("复核当前会话").evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await capture("builtin360");
  await page.setViewportSize({ width: 1440, height: 900 });
  await button("添加步骤").click();
  await expect(button("选择待办入口")).toHaveCount(0);
  await expect(button("申请任务开始许可")).toHaveCount(0);
  await button("读取登记实体").click();
  await main.getByText("适用入口与操作影响").click();
  await expect(main.getByText("读取当前交接，不申请新许可")).toBeVisible();
  const endpoint = main.getByLabel("已登记的实体接口");
  await expect(endpoint).toHaveValue("");
  await expect(main.getByText(/不能填入地址、密钥或变量/)).toBeVisible();
  await endpoint.selectOption({ label: "读取填入回执（Mint 单聊侧边栏）" });
  await node("Action 输出").click();
  await button("添加输出").click();
  await field("字段标识").fill("found");
  await field("字段说明").fill("定位成功");
  await page
    .getByRole("dialog")
    .getByLabel("返回来源")
    .selectOption("$composer.successed");
  await button("确认添加").click();
  await button("返回插件动作").click();
  await button("保存后离开").click();
  await expect(link("编辑 发送企微消息")).toBeFocused();
  const action = calls.at(-1).definition;
  assert.equal(action.kind, "action");
  assert.equal(action.builtin, "send");
  assert.ok(!action.steps.some((s) => s.type === "prepare_handoff"));
  assert.ok(!action.steps.some((s) => s.type === "start_task"));
  assert.deepEqual(
    action.steps.find((s) => s.type === "read_entity").input_mapping,
    {endpoint: { kind: "literal", value: "mint.sidebar_draft.v1" }},
  );
  assert.equal(action.inputs.score.default, 0.85);
  assert.equal(action.outputs.found.source, "$composer.successed");
  assert.equal(action.steps[3].input_mapping.confidence.value, "$input.score");
  const submitted = action.steps[2];
  assert.equal(submitted.id, "check_session_active");
  assert.equal(submitted.name, "复核当前会话");
  assert.equal(submitted.retry_count, 2);
  assert.equal(submitted.fail_fast, false);
  assert.equal(submitted.pre_wait_ms, 200);
  assert.equal(submitted.post_wait_min_ms, 100);
  assert.equal(submitted.post_wait_max_ms, 350);
  for (const [name, id] of [
    ["绑定企微账号", "bind"],
    ["退出企微确认", "exit_preview"],
    ["确认后退出企微", "exit"],
  ]) {
    await link("编辑 " + name).click();
    await expect(main).toContainText(
      id === "bind"
        ? "账号绑定结果由服务端单独确认"
        : id === "exit_preview"
          ? "不会退出企微"
          : "重新定位",
    );
    await expect(button("保存草稿")).toBeEnabled();
    await expect(button("改为确认后退出")).toHaveCount(0);
    await node("检查企微登录状态").click();
    await button("删除步骤").click();
    await node("打开企微").click();
    await button("下移").click();
    await button("更换操作").click();
    await button("输入按键").click();
    await button("确认更换").click();
    await main.getByLabel("按键来源").selectOption("literal");
    if (id === "bind") {
      await main.getByLabel("常量值").selectOption({ label: "回车（Enter）" });
    } else {
      await expect(
        main.getByRole("option", { name: "回车（Enter）" }),
      ).toHaveCount(0);
    }
    await button("保存草稿").click();
    await expect(button("发布动作")).toBeEnabled();
    assert.equal(calls.at(-1).definition.builtin, id);
    assert.equal(calls.at(-1).definition.exitPhase, undefined);
    assert.equal(calls.at(-1).definition.steps[1].type, "key_input");
    assert.equal(
      calls.at(-1).definition.steps[1].input_mapping.key.value,
      id === "bind" ? "enter" : "left",
    );
    await button("返回插件动作").click();
  }
  const old = plugins[0].actions[2];
  old.version = 3;
  old.hasDraft = false;
  old.baseline.template = false;
  delete old.definition.exitPhase;
  const before = globalThis.structuredClone(old.definition);
  const saves = calls.length;
  await link("编辑 确认后退出企微").click();
  const convert = button("改为确认后退出");
  await expect(convert).toHaveCount(0);
  await expect(main).toContainText("检查企微登录状态");
  await expect(button("保存草稿")).toBeDisabled();
  assert.equal(calls.length, saves);
  await button("返回插件动作").click();
  old.definition = before;
  delete old.definition.kind;
  old.definition.steps = ["open_qiwei", "open_profile"].map((type) => ({
    id: type,
    type,
    kind: "operation",
    input_mapping: { wait_seconds: { kind: "literal", value: 5 } },
  }));
  const prior = calls.length;
  await link("编辑 确认后退出企微").click();
  await expect(main).toContainText("检查企微登录状态");
  await expect(convert).toHaveCount(0);
  await main.locator(".flow-node").nth(1).click();
  await expect(main.getByText("旧版步骤已停用", { exact: true })).toBeVisible();
  await button("升级当前草稿为新版动作").click();
  await button("保存草稿").click();
  await expect(main).toContainText("请先修正标记");
  assert.equal(calls.length, prior);
  await capture("builtin-migration");
  await operation.selectOption("open_qiwei");
  await expect(replace).toContainText("等待时间");
  await button("确认更换").click();
  await node("打开头像菜单").click();
  await button("删除步骤").click();
  await button("保存草稿").click();
  await expect(button("发布动作")).toBeEnabled();
  assert.equal(calls.length, prior + 1);
  assert.equal(calls.at(-1).definition.exitPhase, undefined);
  assert.deepEqual(calls.at(-1).definition.steps, [
    {
      id: "open_qiwei",
      type: "open_qiwei",
      kind: "operation",
      input_mapping: {},
    },
  ]);
  await button("返回插件动作").click();
  await field("搜索动作名称").fill("检查");
  await link("编辑 检查工作台").click();
  await main
    .getByRole("combobox", { name: "所属插件" })
    .selectOption("service");
  const picker = main.getByRole("combobox", { name: /工作台图标/ });
  await picker.selectOption("96/2");
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.equal(calls.at(-1).move.resources[0].targetId, "96");
  await link("插件动作").click();
  await expect(field("搜索动作名称")).toHaveValue("检查");
  await expect(link("编辑 检查工作台")).toBeFocused();
  await expect(main).toContainText("拟移至 service");
  await link("编辑 检查工作台").click();
  await expect(picker).toHaveValue("96/2");
  await main.getByRole("combobox", { name: "所属插件" }).selectOption("ops");
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.deepEqual(calls.at(-1).move, {
    pluginId: "ops",
    baseVersion: null,
    resources: [
      { resourceId: "91", resourceVersion: 2 },
      { resourceId: "92", resourceVersion: 2 },
    ],
  });
  await link("插件资源").click();
  await button("预览 工作台图标").first().waitFor();
  await capture("resources");
  await link("查看 工作台入口").click();
  const builtinInfo = main.getByRole("region", { name: "内置资源详情" });
  await expect(builtinInfo).toContainText("workbench_nav.png");
  await expect(builtinInfo).toContainText("打开工作台");
  await expect(
    builtinInfo.getByRole("link", { name: "绑定企微账号" }),
  ).toBeVisible();
  await expect(button("保存草稿")).toHaveCount(0);
  await link("插件资源").click();
  await button("预览 工作台图标").first().click();
  await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await link("编辑 导航区域").click();
  await main.getByRole("combobox", { name: "所属插件" }).selectOption("ops");
  await expect(main.getByText(/源插件仍有动作引用/)).toBeVisible();
  await expect(button("保存草稿")).toBeDisabled();
  await link("插件动作").click();
  await button("放弃离开").click();
  await link("编辑 检查工作台").click();
  await button("发布").click();
  await expect(page.getByRole("dialog")).toContainText("各新增一个发布版本");
  await page.setViewportSize({ width: 360, height: 800 });
  await page
    .getByRole("dialog")
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await capture("move");
  await button("确认发布").click();
  await expect(page).toHaveURL(/plugin-actions\/ops\/101$/);
  await expect(main.getByRole("combobox", { name: "所属插件" })).toHaveValue(
    "ops",
  );
  // Reopen an unpublished draft that was moved with a private copy of its exact resource.
  const draft = globalThis.structuredClone(regular);
  Object.assign(draft, {
    id: "103",
    version: null,
    hasDraft: true,
    editRevision: 1,
  });
  const copies = [image, region].map((row, i) => {
    const id = String(111 + i);
    const mapping =
      draft.definition.steps[0].input_mapping[i ? "region" : "resource"];
    Object.assign(mapping, { resourceId: id, resourceVersion: 1 });
    return {
      ...row,
      id,
      version: 1,
      hasDraft: true,
      pendingFor: "103",
      copiedFrom: { id: row.id, version: row.version },
    };
  });
  plugins.push(catalog("drafts", [draft], copies, null));
  await page.goto(origin + "/workspaces/1/plugin-actions/drafts/103");
  await field("动作名称").fill("检查私有副本");
  await button("保存草稿").click();
  await expect(button("发布")).toBeEnabled();
  assert.equal(
    calls.at(-1).definition.steps[0].input_mapping.resource.resourceId,
    "111",
  );
  await button("发布").click();
  await button("确认发布").click();
  await expect(main).toContainText("已发布 drafts-");
  plugins.at(-1).publishedVersion = 3;
  copies[0] = {
    ...copies[0],
    version: 2,
    definition: { ...image.definition, name: "新版图标" },
  };
  await page.goto(origin + "/workspaces/1/plugin-resources/drafts/111");
  await button("版本时间线").click();
  await button("加载更早版本").click();
  await expect(button("还原上一版")).toBeEnabled();
  await expect(page.getByText("drafts-重复快照")).toHaveCount(0);
  await button("查看内容").last().click();
  await expect(
    page.getByRole("heading", { name: "工作台图标 · v1" }),
  ).toBeVisible();
  await button("还原上一版").click();
  await button("确认还原").click();
  await expect(
    main.getByRole("status").filter({ hasText: "历史版本已还原" }),
  ).toBeVisible();
  assert.equal(calls.at(-1).memberVersion, 1);
  assert.equal(calls.at(-1).id, "111");
  assert.equal(calls.at(-1).kind, "resource");
  await link("插件动作").click();
  await link("新建动作").click();
  await field("动作名称").fill("保留未保存输入");
  await button("添加步骤").click();
  await expect(button("读取登记实体")).toHaveCount(0);
  await expect(button("申请任务开始许可")).toHaveCount(0);
  await expect(button("打开企微")).toHaveCount(1);
  connected = false;
  await page.evaluate(() =>
    globalThis.dispatchEvent(new globalThis.Event("focus")),
  );
  await expect(button("打开企微")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(field("动作名称")).toHaveValue("保留未保存输入");
  connected = true;
  await button("刷新可用操作").click();
  await button("添加步骤").click();
  await expect(button("打开企微")).toHaveCount(1);
  for (const label of ["检查会话", "读取会话", "文字图像验证"])
    await expect(button(label)).toBeVisible();
  await button("文字图像定位").click();
  await main.getByLabel("二值化阈值来源").selectOption("literal");
  await main.getByLabel("常量值").fill("235");
  await operation.selectOption("wecom_locate");
  await button("确认更换").click();
  await main.getByLabel("目标控件来源").selectOption("literal");
  await expect(main.getByLabel("常量值")).toHaveValue("profile_control");
  await expect(main.getByLabel("常量值").locator("option:checked")).toHaveText(
    "头像菜单",
  );
  await expect(main.getByText("$cv_text_locate.output.match")).toHaveCount(1);
  await expect(main.getByLabel("二值化阈值来源")).toHaveCount(0);
  await operation.selectOption("uia_locate");
  await button("确认更换").click();
  await main.getByLabel("控件角色来源").selectOption("literal");
  await main.getByLabel("常量值").fill("Button");
  await main.getByLabel("控件名称来源").selectOption("literal");
  await main.getByLabel("常量值").nth(1).fill("打开任务会话");
  await main.getByLabel("名称匹配方式来源").selectOption("literal");
  await main.getByLabel("常量值").nth(2).selectOption({ label: "前缀匹配" });
  await main.getByLabel("窗口范围来源").selectOption("literal");
  await main.getByLabel("常量值").nth(3).selectOption({ label: "工作台" });
  await main.getByLabel("识别区域来源").selectOption("92/2");
  await operation.selectOption("ocr_locate");
  await expect(replace).toContainText("控件名称");
  await button("确认更换").click();
  await expect(main.getByLabel("常量值")).toHaveValue("workbench");
  await expect(main.getByLabel("识别区域来源")).toHaveValue("92/2");
  await expect(main.getByLabel("控件角色来源")).toHaveCount(0);
  await button("关闭配置").click();
  await button("添加步骤").click();
  await button("输入组合键").click();
  await main.getByLabel("组合键来源").selectOption("literal");
  await expect(main.getByLabel("常量值")).toHaveValue("ctrl+a");
  await button("关闭配置").click();
  await button("添加步骤").click();
  await button("输入按键").click();
  await main.getByLabel("按键次数来源").selectOption("literal");
  await main.getByLabel("按键间隔（毫秒）来源").selectOption("literal");
  await expect(main.getByLabel("常量值").first()).toHaveValue("1");
  await expect(main.getByLabel("常量值").last()).toHaveValue("100");
  await button("关闭配置").click();
  await button("添加步骤").click();
  await button("粘贴").click();
  await main.getByLabel("文本来源").selectOption("literal");
  const lines = "第一行\n 第二行 ";
  await main.getByLabel("常量值").fill(lines);
  await expect(main.getByLabel("常量值")).toHaveValue(lines);
  await button("关闭配置").click();
  await link("可用操作").click();
  await button("放弃离开").click();
  await page.reload();
  await field("搜索操作名称").waitFor();
  await expect(main.locator(":focus-visible")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus-visible").first()).toBeVisible();
  await expect(main.getByText("打开企微 · v1")).toBeVisible();
  await field("搜索操作名称").fill("匹配分数");
  const inspect = button("查看图像定位详情");
  await inspect.click();
  await capture("operation-detail");
  const detail = page.getByRole("dialog", { name: /图像定位/ });
  await expect(detail).toContainText("已选择可信窗口");
  await expect(detail).toContainText("无法核实窗口");
  await expect(detail).toContainText("要求越严格");
  await expect(detail).toContainText("匹配框的位置与尺寸");
  await expect(detail).toContainText("$step_id.output.match");
  await expect(detail).toContainText("$step_id.successed");
  assert.equal(page.viewportSize().width, 360);
  assert(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await expect(detail).not.toContainText("$prev.");
  await page.keyboard.press("Escape");
  await expect(inspect).toBeFocused();
  await expect(field("搜索操作名称")).toHaveValue("匹配分数");
  await field("搜索操作名称").fill("打开企微");
  await button("查看打开企微详情").click();
  await expect(page.getByRole("dialog")).toContainText("无需填写参数");
  connected = false;
  await page.evaluate(() =>
    globalThis.dispatchEvent(new globalThis.Event("focus")),
  );
  await expect(main).toContainText("没有匹配项");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(field("搜索操作名称")).toHaveValue("打开企微");
  await button("刷新操作").click();
  await expect(field("搜索操作名称")).toHaveValue("打开企微");
  await field("搜索操作名称").fill("");
  await expect(main.getByText("企微专属")).toHaveCount(0);
  await expect(main.getByText("通用", { exact: true })).toBeVisible();
  allowed = false;
  await link("插件动作").click();
  await expect(link("查看 检查工作台")).toBeVisible();
  await expect(link("新建动作")).toHaveCount(0);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.setViewportSize({ width: 1280, height: 900 });
  await link("查看 确认后退出企微").click();
  await expect(main).toContainText("检查企微登录状态");
  await expect(convert).toHaveCount(0);
  const first = catalog(
    "default",
    [...plugins[0].actions, builtin("24","准备企微登录","bind_login")]
      .filter((a) => a.definition.builtin)
      .map((a) => ({ ...a, version: null, editRevision: 0, hasDraft: false })),
    [image, region],
    null,
  );
  Object.assign(first, { source: "local", ownerWorkspaceId: "1" });
  const publications = [];
  let checksRequested = 0;
  await page.route(
    /\/api\/mud\/v1\/work-plugins\/default(?:\?|\/|$)/,
    async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.split("/default")[1];
      const send = (json) => route.fulfill({ json });
      if (path === "/sync") return send({ items: [], nextCursor: null });
      if (path === "/readiness") {
        checksRequested++;
        const q = new URL(req.url()).searchParams;
        assert.equal(q.get("includeBuiltins"), "1");
        const builtins = first.actions.map(({ id, definition, version }) => {
          const code = {"1":"sidebar_unavailable","2":"scan_required","24":"offline","17":"login_required","3":"confirmation_required"}[id];
          return {actionId:id, actionVersion:version, kind:definition.builtin, total:2,
            ready:id==="3" || id==="2"?0:1, unknown:id==="24"?1:0,
            reasons:[{code,count:id==="2"?2:1},...(id==="3"?[{code:"preview_required",count:1}]:[])]};
        });
        const {ready,unknown,reasons}=builtins.find(row=>row.actionId===q.get("actionId"));
        return send({total:2,ready,unknown,reasons,nextCursor:null,builtins,
          snapshot:{checkedAt:"2026-12-20T20:00:10Z",validUntil:"2026-12-20T20:00:12Z",
            observedAt:"2026-12-20T20:00:05Z",mainWindow:1,loginWindow:0,
            unconfirmed:1,missing:0,conflict:1,verified:1}});
      }
      if (path === "/publish") {
        const body = req.postDataJSON();
        publications.push(body);
        Object.assign(first, {
          publishedVersion: 1,
          versionLabel: "default-v1",
        });
        for (const action of first.actions) action.version = 1;
        return send({
          version: 1,
          versionLabel: first.versionLabel,
          modifiedAt,
          publishedAt: modifiedAt,
          kind: "action",
          id: body.id,
          memberVersion: 1,
          name: first.actions[0].definition.name,
        });
      }
      return send(first);
    },
  );
  await page.goto(origin + "/workspaces/1/plugins/default");
  const review = button("核对并发布整包");
  await expect(review).toBeDisabled();
  await expect(main).toContainText("请先接入企业微信");
  connected = true;
  await button("重新核对").click();
  await expect(review).toBeEnabled();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    main.getByRole("table", { name: "内置动作及依赖" }).getByRole("link"),
  ).toHaveCount(5);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    360,
  );
  await review.click();
  await expect(page.getByRole("dialog")).toContainText("发送企微消息");
  await button("取消").click();
  assert.equal(publications.length, 0);
  await review.click();
  await button("确认发布").click();
  await expect(main).toContainText("已发布 default-v1");
  await expect(review).toHaveCount(0);
  assert.equal(publications.length, 1);
  assert.equal(publications[0].baseVersion, null);
  assert.deepEqual(publications[0].entryRevisions.map((e) => e.id).sort(), [
    "1",
    "17",
    "2",
    "24",
    "3",
  ]);
  const checks = button("核对已发布版本");
  await expect(checks).toHaveCount(1);
  await checks.click();
  await expect(main.locator(".action-readiness")).toHaveCount(5);
  assert.equal(checksRequested, 1);
  await expect(main).toContainText("检测到企微主窗口 1 台");
  await expect(main).toContainText("读数冲突 1 台");
  await expect(main).toContainText("已核验绑定账号 1 台");
  for (const text of [
    "需完成本轮扫码，随后自动继续绑定（2 台）", "可启动绑定 1/2", "需本人完成登录", "终端离线（1 台）",
    "可进入发送准备 1/2", "缺少已验证的侧栏交接能力（1 台）",
    "可发起退出预览 1/2", "需先登录企微（1 台）",
    "待本人确认退出（1 台）", "需先发起退出预览（1 台）",
  ]) await expect(main).toContainText(text);
  await expect(main).not.toContainText("终端就绪");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 360));
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(main).toContainText("核对结果已过期，请重新核对。");
  await expect(main.locator(".action-readiness")).toHaveCount(0);
  const versions = { 1: 13, 2: 12, 3: 2, 17: 2, 18: 1, 19: 7, 20: 4, 21: 2, 22: 4, 23: 1, 24: 1 };
  first.publishedVersion = 16;
  first.versionLabel = "default-v16";
  for (const id of ["18", "19", "20", "21", "22", "23"])
    first.actions.push(member(id, { ...regular.definition, kind: "sub_action", name: "片段" + id }));
  first.actionCount = first.actions.length;
  for (const action of first.actions) action.version = versions[action.id];
  await page.reload();
  const upgrade = main.getByLabel("升级内置动作");
  await expect(upgrade).toContainText("填入草稿");
  await expect(upgrade).toContainText("0.3.68");
  first.publishedVersion = 17;
  first.versionLabel = "default-v17";
  first.actions.find(a => a.id === "1").version = 14;
  first.actions.find(a => a.id === "21").version = 3;
  await page.reload();
  await expect(upgrade).toContainText("default v18");
  await expect(upgrade).toContainText("按回车后截图检查输入区是否为空");
  await expect(upgrade).toContainText("0.3.69");
  await button("升级内置动作").click();
  await expect(button("确认升级并发布整包")).toBeVisible();
  await button("取消").click();
  assert.equal(publications.length, 1);
  first.actions.find(a => a.id === "21").hasDraft = true;
  await page.reload();
  await expect(checks).toBeVisible();
  await expect(upgrade).toHaveCount(0);
  await page.unroute(/\/api\/mud\/v1\/work-plugins\/default(?:\?|\/|$)/);
  await page.unroute(/\/api\/mud\/v1\/work-plugins/);
}
