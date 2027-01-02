import { components, operations } from "../tests/fixtures/template-catalog.ts";
import { focusCatalog } from "../tests/automation-catalog.ts";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { checkWorkspaceNavigation, checkPhone, checkListReturns } from "./workspace-browser.mjs";
const outDir = await mkdtemp(join(tmpdir(), "sage-automation-browser-"));
const server = createServer(async (request, response) => {
  const path = request.url;
  if (/^\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*\.(js|css)$/.test(path)) {
    response.setHeader(
      "Content-Type",
      path.endsWith(".js") ? "text/javascript" : "text/css",
    );
    response.end(await readFile(join(outDir, path.slice(1))));
    return;
  }
  response.setHeader("Content-Type", "text/html");
  response.end(
    '<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="app"></div><script type="module" src="/fixture.js"></script></html>',
  );
});

let browser;
try {
  await build({
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: false,
      lib: {
        entry: "tests/fixtures/terminal-browser.ts",
        formats: ["es"],
        fileName: "fixture",
        cssFileName: "fixture",
      },
    },
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    executablePath:
      process.env.SAGE_CHROME ??
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const capture = async (name) => {
    if (process.env.SAGE_SCREENSHOTS)
      await page.screenshot({
        path: join(process.env.SAGE_SCREENSHOTS, name + ".png"),
        fullPage: !name.startsWith("op-") && !["focus-drawer","focus-simulation","simulation-narrow","next-target","preview"].includes(name),
        animations: "disabled",
      });
  };
  const errors = [];
  page.on("pageerror", (exception) => errors.push(exception.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !message.text().startsWith("Failed to load resource:")
    )
      errors.push(message.text());
  });
  // TC-SAGE-011 TC-SAGE-016 TC-SAGE-017
  const base = {
    published: true,
    editRevision: 1,
    hasDraft: false,
    canManage: true,
    system: false,
    ownerUserId: "2",
    sharedUserIds: [],
    delivery: "ready",
    modifiedAt: "2026-12-23T02:00:00.000Z",
  };
  const send = {
    ...base,
    delivery: "none",
    id: "12",
    kind: "action",
    name: "企微单聊",
    definition: {
      name: "企微单聊",
      kind: "action",
      builtin: "send",
      environment: "wecom",
      steps: [],
      inputs: {},
      outputs: {},
    },
  };
  const protectedAction = {
    ...send,
    id: "13",
    system: true,
    ownerUserId: null,
    canManage: false,
    name: "系统绑定",
    definition: { ...send.definition, name: "系统绑定", builtin: "bind" },
  };
  const preset = {
    ...protectedAction,
    id: "19", name: "打开工作台应用",
    preset: {
      customized: false, restoring: false, impactDigest: "b".repeat(64),
      impacts: [
        {id:"2", kind:"action", name:"扫码后完成绑定"},
        {id:"26", kind:"action", name:"发送企微消息"},
        {id:"25", kind:"template", name:"客户单聊文本"}
      ]
    },
    definition: {
      ...send.definition, builtin: undefined, name: "打开工作台应用", kind:"sub_action",
      steps:[{kind:"operation",id:"click_result",name:"打开匹配的应用",type:"activate_window",input_mapping:{app_ref:{kind:"literal",value:"wecom.desktop.v1"}}}],
    }
  };
  const presetTemplate = {
    ...preset, id:"25", name:"客户单聊文本", kind:"template", delivery:"ready",
    preset:{ ...preset.preset, impacts:[] },
    definition:{name:"客户单聊文本",environment:"wecom",mainAction:{id:"14"},components:[
      {id:"target",type:"contact",label:"打开会话"},
      {id:"body",type:"text",label:"填入草稿"},
    ]}
  };
  const verify = {
    ...preset, id:"2", name:"扫码后完成绑定",
    preset:{ ...preset.preset, impacts:[] },
    definition:{...send.definition, builtin:"bind", name:"扫码后完成绑定",
      steps: [
        { id:"workbench", name:"打开工作台", kind:"action_ref", action_ref:{action_id:"19"}, input_mapping:{} },
        { id:"code", name:"定位本轮绑定码", kind:"operation", type:"uia_locate", input_mapping:{control:{kind:"literal",value:"code"}} },
      ],
    },
  };
  const bindingTemplate = {
    ...presetTemplate, id: "33", name: "绑定企微账号", preset: {...presetTemplate.preset},
    definition: {name:"绑定企微账号", environment:"wecom",mainAction:{id:"2"},components:[
      {id:"code",type:"input",label:"绑定码",reloginLabel:"重新核验绑定码",required:true,placeholder:"请输入本轮绑定码"},
      {id:"submit",type:"button",label:"提交",action:"bind",source:"code.value"},
    ],focusPages:[{id:"p1",componentIds:["code","submit"],advance:[]}]},
  };
  const defaults = new Map([preset, presetTemplate, verify, bindingTemplate].map(item => [item.id, item.definition]));
  const autoAction = {
    ...send, id: "35", name: "自动填写跟进",
    definition: { ...send.definition, builtin: undefined, name: "自动填写跟进",
      inputs: { notes: { type: "string", required: true } } },
  };
  const greeting = { ...send, id:"14", name:"发送节日问候", definition:{...send.definition,name:"发送节日问候"} };
  const missingNotes = {...autoAction,id:"56",definition:{...autoAction.definition,name:"缺少必填内容",
    inputs:{notes:{type:"string",required:false}}}};
  const missingOther = {...autoAction,id:"57",definition:{...autoAction.definition,name:"还需其他必填字段",
    inputs:{...autoAction.definition.inputs,extra:{type:"string",required:true}}}};
  const assets = [autoAction, missingNotes, missingOther, send, greeting, protectedAction, preset, presetTemplate, verify, bindingTemplate];
  assets.push({...base,id:"46",kind:"resource",name:"登录标记",delivery:"none",definition:{name:"登录标记",content:{type:"image",png:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhakAAAAASUVORK5CYII="}}});
  let stalePublish = false;
  let slowSave;
  const writes = [];
  const directory = process.env.SAGE_OPERATION_REGISTRY
    ? JSON.parse(await readFile(process.env.SAGE_OPERATION_REGISTRY, "utf8"))
    : null;
  // Match the HTTP authoring projection. Runtime registry entries carry internal versions.
  if (directory) for (const entry of directory.items) delete entry.version;
  const operation = {
    id: "activate_window",
    scope: "common",
    name: "激活窗口",
    available: true,
    risk: "focus",
    evidence: "foreground",
    retry: "never",
    inputs: { app_ref: {type: "string", required: true, enum: ["wecom.desktop.v1"]} },
    outputs: { performed: "boolean" },
    inputDescriptions: {app_ref: "终端登记的应用。"},
    outputDescriptions: {performed: "已切换到前台。"},
    environments:["wecom"],
    contract: {
      revision: 2, scenario:"定位并操作已授权的应用", example:"激活授权窗口", counterexample:"无法启动应用", lifetime:"当前执行",
      entryPoints: ["ordinary", "send", "bind", "exit_preview", "exit"],
      preconditions: ["已选择可信窗口"],
      effects: ["切换窗口"],
      postconditions: ["企微已在前台"],
      failures: ["无法核实窗口"],
      optionalOutputs: [],
      defaults: {},
      minimumClient: "0.3.75",
      retryable: false,
    },
  };

  const catalog = process.env.SAGE_TEMPLATE_CATALOG
    ? JSON.parse(await readFile(process.env.SAGE_TEMPLATE_CATALOG, "utf8"))
    : { components, operations, ...focusCatalog };
  let cancelled=false, draftCount=0;
  let shared = false;
  const submitted = [];
  const digest = "a".repeat(64);
  const task = {
    taskId: "41",
    templateId: "21",
    templateName: "节日问候",
    accountId: "125",
    accountLabel: "前台电脑",
    terminalOffline: true,
    targetCount: 2,
    completedCount: 1,
    status: "running",
    createdAt: "2026-12-23T02:00:00.000Z",
  };
  page.setDefaultTimeout(4000);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const data = request.postDataJSON();
    const reply = (json) => route.fulfill({ json });
    assert.equal(request.headers().authorization, "Bearer browser-fixture");
    if (path.endsWith("/session"))
      return reply({
        rootWorkspace: { id: "1", name: "个人工作空间" },
        user: { id: "2", loginName: "operator" },
        membership: { role: "manager" },
        accessContextVersion: "1",
      });
    if (path.endsWith("/members"))
      return reply({
        items: [
          { userId: "2", loginName: "operator", role: "manager" },
          { userId: "3", loginName: "xiaoli", role: "member" },
        ],
        nextCursor: null,
      });
    if (path.endsWith("/automation-assets/operations"))
      return reply(directory ?? {
        items: [
          operation,
          {
            ...operation, id:"uia_locate", name:"控件定位", retry:"read_only", risk:"read", evidence:"verified_control",
            inputs:{control:{type:"string",required:true,enum:["code","chat","relogin","home","reauth","followup_notes","followup_submit"]}},
            outputs:{found:"boolean"},
          },
          {
            ...operation,
            id: "cv_locate",
            name: "图像定位",
            scope: "common",
            environment: undefined,
            retry: "read_only",
            risk: "read",
            evidence: "template",
            outputs: { found: "boolean" },
          },
        ],
      });
    if (path.endsWith("/execution-templates/authoring-catalog")){
      assert.equal(url.searchParams.get("workspaceId"),"1");
      return reply(catalog);
    }
    if (path.endsWith("/automation-assets")) {
      if (url.searchParams.get("workspaceId") !== "1")
        errors.push("cross-workspace");
      return reply({
        items: shared
          ? assets
              .filter((item) => item.kind === "template" || item.id !== "12")
              .map((item) =>
                item.id === "21"
                  ? {
                      ...item,
                      canManage: false,
                      ownerUserId: "3",
                      sharedUserIds: [],
                    }
                  : item,
              )
          : assets,
      });
    }
    if (path.endsWith("/automation-assets/draft")) {
      assert.doesNotMatch(JSON.stringify(data.definition), /"(version|resourceVersion)":/);
      if (data.id === "71") {
        const existing = assets.find(item => item.id === data.id);
        existing.definition = data.definition;
        existing.hasDraft = true;
        existing.editRevision++;
        return reply(existing);
      }
      if (defaults.has(data.id)) {
        const record = assets.find(item => item.id === data.id);
        assert.equal(data.editRevision, record.editRevision);
        writes.push(data.id);
        if (slowSave) await slowSave;
        record.editRevision++;
        record.publishedDefinition ??= record.definition;
        record.hasDraft = !data.restoreDefault || record.preset.customized;
        record.preset.restoring = !!data.restoreDefault && record.hasDraft;
        record.definition = data.restoreDefault ? defaults.get(data.id) : data.definition;
        return reply(record);
      }
      const record = {
        ...base,
        id:
          data.id ??
          { template: data.definition.purpose==="customer_followup"?"71":"21", resource: "44", action: "45" }[data.kind],
        published: false,
        delivery: "none",
        kind: data.kind,
        name: data.definition.name,
        hasDraft: true,
        definition: data.definition,
      };
      assets.push(record);
      return reply(record);
    }
    if (path.endsWith("/automation-assets/publish")) {
      const record = assets.find((item) => item.id === data.id);
      if (record.preset) {
        assert.equal(data.impactDigest, record.preset.impactDigest);
        assert.equal(data.editRevision, record.editRevision);
        if (stalePublish) return route.fulfill({status:409, json:{code:"CONFLICT"}});
        record.editRevision++;
        record.publishedDefinition = record.definition;
        record.hasDraft = false;
        record.preset.customized = !record.preset.restoring;
        record.preset.restoring = false;
        return reply(record);
      }
      Object.assign(record, {
        editRevision: record.editRevision + 1,
        published: true,
        delivery:
          record.kind === "template" && record.definition.purpose!=="customer_followup"
            ? record.hasDraft
              ? "failed"
              : "ready"
            : "none",
        hasDraft: false,
        publishedDefinition: record.definition,
      });
      return reply(record);
    }
    if (path.endsWith("/share")) {
      const record = assets.find((item) => item.id === data.id);
      record.sharedUserIds = data.sharedUserIds;
      record.editRevision++;
      return reply(record);
    }
    if (path.endsWith("/fork-preview") || path.endsWith("/fork")) assert(!("version" in data));
    if (data?.id === "35" && path.endsWith("/fork-preview"))
      return reply({digest,items:[{id:"35",name:autoAction.name,kind:"action",newName:data.name}]});
    if (data?.id === "35" && path.endsWith("/fork")) {
      const item={...autoAction,id:"581",name:data.name,definition:{...autoAction.definition,name:data.name},hasDraft:true,published:false,delivery:"none"};
      assets.push(item);
      return reply(item);
    }
    if (path.endsWith("/fork-preview"))
      return reply({
        digest,
        items: [
          {
            id: "21",
            name: "节日问候",
            kind: "template",
            newName: data.name,
          },
          {
            id: "12",
            name: "企微单聊",
            kind: "action",
            newName: "企微单聊副本",
          },
        ],
      });
    if (path.endsWith("/fork")) {
      assert.equal(data.digest, digest);
      const original = assets.find((item) => item.id === "21");
      const action = {
        ...send,
        id: "32",
        name: "企微单聊副本",
        definition: { ...send.definition, name: "企微单聊副本" },
      };
      const copy = {
        ...base,
        id: "34",
        kind: "template",
        name: data.name,
        published: false,
        delivery: "none",
        hasDraft: true,
        definition: {
          ...original.definition,
          name: data.name,
          mainAction: { id: "32" },
        },
      };
      assets.push(action, copy);
      return reply(copy);
    }
    if (path.endsWith("/execution-tasks/options"))
      return reply({
        accounts: [
          { accountId: "125", label: "前台电脑", hasTerminal: true },
          { accountId: "138", label: "未绑定终端", hasTerminal: false },
        ],
      });
    if (path.endsWith("/execution-tasks/recipients"))
      return reply({
        items: [
          { targetId: "126", label: "目标甲" },
          { targetId: "127", label: "目标乙" },
        ],
      });
    if (path.endsWith("/execution-tasks") && request.method() === "POST") {
      submitted.push(data);
      if(data.templateId==="84")return reply({taskId:"85"});
      if(data.templateId==="71")return reply({taskId:"72"});
      return reply({ taskId: "41" });
    }
    if (path.endsWith("/execution-tasks"))
      return reply({ items: submitted.length ? [task] : [] });
    if (path.endsWith("/execution-tasks/72/cancellation"))return reply({draftCount,revision:1+draftCount});
    if (path.endsWith("/execution-tasks/72/cancel")){
      assert.deepEqual(data,{draftCount,revision:1+draftCount});
      if(!draftCount++){return route.fulfill({status:409,json:{}});}
      cancelled=true;
      return reply({status:"cancelled"});
    }
    if(path.endsWith("/execution-tasks/85/cancellation")) return reply({draftCount:0,revision:1});
    if(path.endsWith("/execution-tasks/85"))return reply({
      ...task,taskId:"85",templateId:"84",templateName:"自动跟进",purpose:"customer_followup",followupMode:"automatic",status:"partial_success",failedCount:1,reviewCount:0,
      items:[{targetId:"126",name:"目标甲",status:"completed",followup:{notes:"【自动测试】示例跟进",needsFollowUp:false,submittedAt:Date.now()}},
        {targetId:"127",name:"目标乙",status:"failed",reason:"before_steps"}]
    });
    if(path.endsWith("/execution-tasks/72"))return reply({
      ...task,taskId:"72",templateId:"71",templateName:"我的跟进",purpose:"customer_followup",
      ...(cancelled&&{stopReason:"cancelled",status:"partial_success",stoppedAt:Date.now()}),
      items:[{targetId:"126",name:"目标甲",status:"completed",followup:{notes:"下周三再联系",needsFollowUp:true,submittedAt:Date.now()}},
        {targetId:"127",name:"目标乙",status:cancelled?"cancelled":"not_started"}]
    });
    if (path.endsWith("/execution-tasks/41"))
      return reply({
        ...task,
        items: [
          {
            targetId: "126",
            name: "目标甲",
            status: "completed",
            sendStatus: "unknown",
          },
          {
            targetId: "127",
            name: "目标乙",
            status: "not_started",
            sendStatus: "unknown",
          },
        ],
      });
    errors.push("unexpected " + path);
    return route.abort();
  });
  const initial = origin + "/workspaces/1/automation/templates";
  await checkWorkspaceNavigation(page, origin);
  await checkListReturns(page, origin, presetTemplate, task);

  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("link", { name, exact: true });
  const renameTemplate = async name => {
    await button("修改模板名称").click();
    const title = page.getByLabel("模板名称", { exact: true });
    await title.fill(name);
    await title.press("Enter");
    await expect(button("修改模板名称")).toContainText(name);
  };
  await expect(link("工作插件")).toHaveCount(0);
  await button("新建模板").click();

  await expect(page.getByRole("textbox", {name:"模板名称"})).toHaveCount(0);
  await button("修改模板名称").click();
  await page.getByLabel("模板名称", { exact:true }).fill("放弃修改");
  await page.keyboard.press("Escape");
  await expect(button("修改模板名称")).toContainText("未命名模板");
  await renameTemplate("节日问候");
  await expect(page.getByLabel("主动作")).not.toContainText("系统绑定");
  await expect(page.getByLabel("主动作").locator("option").filter({hasText:"发送节日问候"})).toBeEnabled();
  await page.getByLabel("主动作").selectOption({ label: "企微单聊" });
  await button("联系人 · 添加").click();
  const layout = page.getByRole("region", { name: "H5 页面布局" });
  const tabs=layout.getByRole("group",{name:"焦点页面"});
  const tab=name=>tabs.getByRole("button",{name,exact:true});
  const advance=page.getByLabel("前进条件");
  await expect(layout.locator(".sample")).toHaveCount(1);
  await button("新增页面").click();
  await expect(layout.locator(".sample")).toHaveCount(0);
  await tab("P1").click();
  await advance.selectOption("click");
  await tab("P2").click();
  await button("文本展示 · 添加").click();
  await expect(layout.locator(".sample")).toHaveCount(1);
  await expect(layout).not.toContainText("填入");
  await button("按钮 · 添加").click();
  await page.getByLabel("按钮操作").selectOption("fill");
  await expect(page.getByLabel("填入来源")).toHaveValue("task.text");
  await page.getByLabel("按钮名称").fill("填入祝福");
  await expect(tab("P2")).toHaveAttribute("aria-pressed","true");
  await expect(layout).not.toContainText(/进入条件|预览阶段|工作台|侧边栏|林晓/);
  await expect(layout).toContainText("祝你今天工作顺利");
  await expect(layout).toContainText("填入祝福");
  await capture("template");
  await checkPhone(page, layout);
  await button("上移").click();
  await expect(layout.locator(".sample").first()).toContainText("填入祝福");
  const order = page.getByLabel("组件顺序").getByRole("button");
  await expect(order.first()).toContainText("填入祝福");
  await tab("P1").click();
  await expect(layout.locator(".sample")).toHaveCount(1);
  await expect(layout).toContainText("林晓");
  await tab("P2").click();
  await button("输入框 · 添加").click();
  await page.getByLabel("组件标题").fill("本页备注");
  await expect(tab("P2")).toHaveAttribute("aria-pressed","true");
  await page.getByLabel("必填", { exact: true }).check();
  await button("复选框 · 添加").click();
  await page.getByLabel("必填", { exact: true }).check();
  await button("按钮 · 添加").click();
  await button("按钮 · 添加").click();
  await page.getByLabel("按钮操作").selectOption("reset");
  await page.getByLabel("按钮名称").fill("清空填写");
  await capture("template-fields");
  await checkPhone(page, layout);
  await button("预览").click();
  await page.getByRole("dialog").waitFor();
  await expect(page.getByRole("dialog").getByText("模拟预览", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog").getByRole("button").first()).toBeFocused();

  await button("Celt").click();
  await capture("preview");
  const previewDialog = page.getByRole("dialog");
  const outcome=previewDialog.getByLabel("模拟操作结果");
  await expect(previewDialog).toContainText("模拟目标 A · P1");
  await outcome.selectOption("failed");
  await previewDialog.getByRole("button",{name:/打开会话/}).click();
  await expect(previewDialog).toContainText("模拟目标 A · P2");
  await expect(previewDialog).toContainText("操作失败");
  await outcome.selectOption("success");
  await button("重试原操作").click();
  await expect(previewDialog).toContainText("模拟目标 A · P2");
  await expect(previewDialog.getByRole("button",{name:/打开会话/})).toHaveCount(0);
  await previewDialog.getByRole("button",{name:"检查填写"}).click();
  await expect(previewDialog).toContainText("请补全标记的必填项");
  await previewDialog.getByPlaceholder("请输入备注").fill("仅本次使用");
  await previewDialog.locator(".phone").getByRole("checkbox").check();
  await previewDialog.getByRole("button",{name:"检查填写"}).click();
  await expect(previewDialog).toContainText("本页填写已通过检查");
  await previewDialog.getByRole("button",{name:"清空填写"}).click();
  await expect(previewDialog.getByPlaceholder("请输入备注")).toHaveValue("");
  await expect(previewDialog.locator(".phone").getByRole("checkbox")).not.toBeChecked();
  await previewDialog.getByPlaceholder("请输入备注").fill("再次填写");
  await previewDialog.locator(".phone").getByRole("checkbox").check();
  await previewDialog.getByRole("button",{name:"填入祝福"}).click();
  await button("无发送回报").click();
  await expect(page.getByRole("dialog")).toContainText("模拟目标 B");
  await page.keyboard.press("Escape");
  await button("保存草稿").click();
  await expect(page).toHaveURL(initial + "/21");
  const singleLayout=assets.find(item => item.id === "21").definition;
  assert.equal(singleLayout.phaseRules,undefined);
  assert.deepEqual(singleLayout.focusPages[0].advance,[{componentId:"contact",on:"click"}]);
  assert.deepEqual(singleLayout.focusPages[1].componentIds,["button","text","input","checkbox","button2","button3"]);
  await button("发布模板").click();

  await button("确认发布").click();
  await expect(button("创建任务")).toBeDisabled();
  await button("重试签名").click();
  await button("确认重试").click();
  await expect(button("创建任务")).toBeEnabled();
  await expect(page.locator("main")).not.toContainText(/版本|修订| · v\d/);
  await button("共享模板").click();

  await page.getByLabel("xiaoli · 3").check();
  await button("保存共享范围").click();
  await expect(page.getByText("共享范围已更新。")).toBeVisible();
  assert.deepEqual(assets.find((a) => a.id === "21").sharedUserIds, ["3"]);
  shared = true;
  await page.reload();
  await expect(button("修改模板名称")).toHaveCount(0);
  await expect(button("保存草稿")).toHaveCount(0);
  await expect(advance).toBeDisabled();
  await tab("P2").click();
  await expect(button("新增页面")).toHaveCount(0);
  await expect(page.getByLabel("按钮操作")).toBeDisabled();
  await button("创建任务").click();

  await expect(page).toHaveURL(origin + "/workspaces/1/tasks/create/21");
  await page.reload();
  await expect(page.getByLabel("执行模板")).toHaveValue("21");
  await expect(page.locator("main")).not.toContainText(
    /模板任务|历史记录|Windows|桌面动作|执行方式/,
  );
  await expect(page.locator("main")).not.toContainText("绑定企微账号");
  await expect(page.getByLabel("关联执行动作")).toContainText("已随模板关联（详情不可见）");
  await page.getByRole("radio", {name:/已绑定终端/}).check();
  await button("搜索客户").click();

  await page.getByLabel("目标甲").check();
  await page.getByLabel("目标乙").check();
  await page.getByLabel("消息正文").fill("节日\n快乐");
  const checkTaskWidth = async (name) => {
    const previous = page.viewportSize();
    await page.setViewportSize({width:320, height:812});
    await capture(name);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize(previous);
  };
  await capture("tasks");
  await checkTaskWidth("tasks-narrow");
  await button("预览并核对").click();
  await expect(page.getByRole("dialog")).toContainText("共 2 位目标");
  await expect(page.getByRole("dialog").getByPlaceholder("请输入备注")).toBeDisabled();
  await expect(page.getByRole("dialog")).not.toContainText(/125|126|127|138/);
  await expect(page.getByRole("dialog").getByText("确认创建任务")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button("预览并核对")).toBeFocused();
  await button("预览并核对").click();
  await capture("task-preview");

  await expect(page.getByRole("dialog")).not.toContainText(/版本| · v\d/);
  await button("确认创建").click();
  const taskRows = page.getByRole("table", { name: "逐位客户结果" });
  await expect(taskRows.getByRole("rowheader").first()).toBeVisible();
  await expect(taskRows.locator("td").first()).toHaveAttribute("data-key", "交接状态");
  await expect(page).toHaveURL(origin + "/workspaces/1/tasks/41");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const taskMain = page.getByRole("main");
  await expect(taskMain).toContainText("企微账号 1");
  await expect(taskMain).not.toContainText("前台电脑");
  await expect(taskMain).toContainText("终端离线");
  await expect(taskMain).not.toContainText(/125|126|127|排队中/);
  await expect(taskRows).toContainText("未开始");
  await capture("task-results");
  await checkTaskWidth("task-results-narrow");
  await page.reload();
  await expect(taskRows).toContainText("目标甲");
  await button("返回任务列表").click();
  const records = page.getByRole("table", {name:"任务清单"});
  await expect(records).toContainText("企微账号 1");
  await expect(records).not.toContainText("前台电脑");
  await expect(records).not.toContainText(/125|126|127|41/);
  const title = records.getByRole("link", {name:"节日问候"});
  await title.click();
  await expect(taskRows).toContainText("目标乙");
  await page.goBack();
  await expect(title).toBeFocused();
  await capture("task-list");
  assert.deepEqual(submitted, [
    {
      requestId: submitted[0].requestId,
      accountId: "125",
      targetIds: ["126", "127"],
      templateId: "21",
      text: "节日\n快乐",
    },
  ]);
  shared = false;
  await page.goto(initial + "/25");
  await expect(button("修改模板名称")).toHaveCount(0);
  await expect(button("共享模板")).toHaveCount(0);
  await tab("P2").click();
  await expect(layout.locator(".sample")).toHaveCount(2);
  await tab("P1").click();
  await expect(advance).toHaveValue("success");
  assert.equal(writes.length, 0);
  assert.equal(presetTemplate.definition.phaseRules, undefined);
  const label = page.getByLabel("按钮名称");
  let release;
  slowSave = new Promise(resolve => { release = resolve; });
  await label.fill("打开新会话");
  await expect.poll(() => writes.length).toBe(1);
  await label.fill("进入新会话");
  release();
  slowSave = undefined;
  await expect.poll(() => writes.length).toBe(2);
  await expect(label).toHaveValue("进入新会话");
  assert.equal(presetTemplate.definition.phaseRules, undefined);
  assert.deepEqual(presetTemplate.definition.focusPages[1].componentIds,["message","body"]);
  await expect(button("发布个人配置")).toBeEnabled();
  await button("恢复默认").click();
  await button("删除草稿").click();
  await expect(label).toHaveValue("打开会话");
  await expect(button("发布个人配置")).toBeDisabled();
  await button("创建任务").click();
  await page.getByRole("radio",{name:/未绑定终端/}).check();
  await expect(page.getByRole("main")).toContainText("执行账号本人在企微逐位处理");
  await expect(page.getByText(/此模板需要重新编排/)).toHaveCount(0);
  await link("执行动作").click();
  await page.getByRole("searchbox", { name: "搜索执行动作" }).fill("核验");
  await link(verify.name).click();
  await expect(button("另存为我的动作")).toHaveCount(0);
  await expect(button("共享动作")).toHaveCount(0);
  await expect(button("修改动作名称")).toHaveCount(0);
  await expect(page.getByRole("textbox",{name:"动作名称"})).toHaveCount(0);
  await expect(page.locator(".asset-heading")).toContainText("绑定模板 · 绑定企微账号");
  await page.locator("[data-node=code]").click();
  const controls = page.locator('[data-field="control"] select');
  await expect(controls.locator("optgroup")).toHaveCount(1);
  await expect(controls.locator("optgroup")).toHaveAttribute("label","模板控件");
  await expect(controls.locator("option:not([value=''])")).toHaveText(["工作台 · 输入框 · 绑定码"]);
  await expect(controls).toHaveValue("code");
  await page.keyboard.press("Escape");
  await page.locator("[data-node=workbench]").click();
  await button("修改步骤名称").click();
  await page.getByLabel("步骤名称", { exact:true }).fill("调试核验入口");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /打开子动作$/ }).click();
  await button("定位搜索结果点击步骤").click();
  await expect(page.getByRole("combobox", { name: "工作环境" })).toHaveCount(0);
  await expect(page.locator(".asset-heading")).toContainText("工作环境 · 企业微信");
  await expect(page.locator(".asset-heading")).toContainText("引用模板 · 绑定企微账号");
  await button("修改步骤名称").click();
  await page.getByLabel("步骤名称", { exact:true }).fill("进入应用");
  await page.keyboard.press("Enter");
  await button("返回上级动作").click();
  await expect(page.locator("[data-node=workbench] strong")).toHaveText("调试核验入口");
  await button("返回执行动作").click();
  await link(preset.name).click();
  await expect(page.locator("[data-node=click_result] strong")).toHaveText("进入应用");
  await button("发布个人配置").click();
  for (const item of preset.preset.impacts) await expect(page.getByRole("dialog")).toContainText(item.name);
  await button("确认发布").click();
  await expect(page.locator(".asset-heading")).toContainText("个人配置");
  await button("恢复默认").click();
  await button("保存默认草稿").click();
  await expect(page.locator(".asset-heading")).toContainText("个人配置");
  await expect(page.locator("[data-node=click_result] strong")).toHaveText("打开匹配的应用");
  await button("发布个人配置").click();
  await button("确认发布").click();
  await expect(page.locator(".asset-heading")).toContainText("系统默认");
  await page.goto(initial + "/25");
  await label.fill("换一个名称");
  await button("发布个人配置").click();
  stalePublish = true;
  await button("确认发布").click();
  await expect(page.getByText(/影响范围已变化/)).toBeVisible();
  await expect(button("发布个人配置")).toBeDisabled();
  await expect(label).toHaveValue("换一个名称");
  stalePublish = false;
  await page.goto(initial + "/33");
  await expect(page.getByLabel("主动作")).toBeDisabled();
  await expect(button("创建任务")).toHaveCount(0);
  await expect(button("另存为我的模板")).toHaveCount(0);
  await expect(button("移除组件")).toHaveCount(0);
  await expect(button("联系人 · 添加")).toBeDisabled();
  await layout.locator(".sample").last().click();
  await expect(page.getByLabel("按钮操作")).toHaveValue("mud.account.bind");
  await expect(tab("P1")).toBeVisible();
  await expect(layout).not.toContainText(/全部组件|工作台|侧边栏|进入条件/);
  await expect(page.getByLabel("绑定码来源",{exact:true})).toHaveValue("code.value");
  await layout.locator(".sample").first().click();
  await page.getByLabel("重新核验时的标题").fill("本轮重新登录绑定码");
  await page.getByLabel("输入提示").fill("请输入有效绑定码");
  await button("重新核验").click();
  await expect(layout).toContainText("本轮重新登录绑定码");
  await button("复选框 · 添加").click();
  await expect(page.getByLabel("必填", {exact:true})).toBeDisabled();
  await button("上移").click();
  await button("新增页面").click();
  await button("文本展示 · 添加").click();
  await page.getByLabel("固定文本").fill("核验提交成功");
  await button("新增页面").click();
  await button("页面前移").click();
  await expect(tab("P2")).toHaveAttribute("aria-pressed","true");
  page.once("dialog", d => d.accept());
  await button("删除本页").click();
  await expect(layout).toContainText("核验提交成功");
  await tab("P1").click();
  await layout.locator(".sample").last().click();
  await advance.selectOption("success");
  await capture("template-binding");
  await checkPhone(page, layout);
  await button("预览").click();
  await expect(previewDialog).toContainText("绑定码");

  await expect(previewDialog).not.toContainText(/全部组件|工作台|侧边栏/);
  await previewDialog.getByRole("button", {name:"重新核验"}).click();
  await expect(previewDialog).toContainText("本轮重新登录绑定码");
  await expect(previewDialog.locator(".mobile-binding .mobile-between, .mobile-binding .mobile-label")).toHaveCount(0);
  await expect(previewDialog.locator(".mobile-binding button")).toHaveCount(1);
  await previewDialog.getByPlaceholder("请输入有效绑定码").fill("模拟");
  await capture("preview-binding");
  await previewDialog.getByRole("button", {name:"提交",exact:true}).click();
  await expect(previewDialog).toContainText("核验提交成功");
  await page.keyboard.press("Escape");
  await button("发布个人配置").click();
  await button("确认发布").click();
  await expect(page.locator(".asset-heading")).toContainText("个人配置");
  assert.deepEqual(bindingTemplate.definition.focusPages[0].componentIds, ["code","checkbox","submit"]);
  shared = true;
  await page.goto(initial + "/21");
  await button("另存为我的模板").click();

  await page.getByLabel("新名称").fill(" 节日问候 ");
  await expect(button("预览复制范围")).toBeDisabled();
  await page.getByLabel("新名称").fill("我的问候");
  await button("预览复制范围").click();
  await expect(page.getByRole("dialog")).toContainText("企微单聊副本");
  await button("确认完整复制").click();
  await expect(page).toHaveURL(initial + "/34");
  await expect(button("修改模板名称")).toContainText("我的问候");
  await expect(
    page.getByLabel("主动作").locator("option:checked"),
  ).toContainText("企微单聊副本");
  await page.setViewportSize({ width: 375, height: 812 });
  await tab("P2").click();
  await layout.locator(".sample").filter({hasText:"填入祝福"}).click();
  await expect(page.getByLabel("填入来源")).toHaveValue("task.text");
  await capture("focus-drawer");

  await button("完成").click();
  await capture("narrow");
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await renameTemplate("未保存");
  await link("执行资源").click();
  await button("放弃并离开").click();
  await button("放大查看登录标记").click();
  const imageDialog=page.getByRole("dialog",{name:"登录标记"});
  await expect(imageDialog.getByRole("img")).toHaveJSProperty("naturalWidth",1);
  await expect(imageDialog.getByRole("heading", {name:"登录标记"})).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(imageDialog.getByRole("button",{name:"关闭"})).toBeFocused();
  await imageDialog.getByRole("button",{name:"关闭"}).click();
  await expect(button("放大查看登录标记")).toBeFocused();
  await button("新建区域").click();
  await page.getByLabel("资源名称").fill("单聊输入区");
  await button("保存草稿").click();
  await expect(page).toHaveURL(
    origin + "/workspaces/1/automation/resources/44",
  );
  await button("发布资源").click();
  await button("确认发布").click();
  await expect(page.getByText("已发布。")).toBeVisible();
  await link("执行资源").click();
  const thumbnail=button("放大查看单聊输入区");
  await thumbnail.click();
  await expect(page.getByRole("dialog",{name:"单聊输入区"})).toBeVisible();
  await capture("thumbnail");
  await page.keyboard.press("Escape");
  await expect(thumbnail).toBeFocused();
  await link("执行动作").click();
  await link("系统绑定").click();
  await expect(button("修改动作名称")).toHaveCount(0);
  await expect(page.getByRole("textbox",{name:"动作名称"})).toHaveCount(0);
  await expect(button("另存为我的动作")).toHaveCount(0);
  await expect(button("添加步骤")).toHaveCount(0);
  await expect(page.getByText(/系统专用/)).toBeVisible();
  await button("返回执行动作").click();
  await button("新建动作").click();
  await button("Windows 通用").click();
  await expect(page.locator(".asset-heading")).toContainText("工作环境 · Windows 通用");
  await page.reload();
  await expect(page.locator(".asset-heading")).toContainText("工作环境 · Windows 通用");
  await button("返回执行动作").click();
  await button("新建动作").click();
  await button("企业微信").click();
  await expect(page.locator(".asset-heading")).toContainText("工作环境 · 企业微信");
  await button("修改动作名称").click();
  const titleInput = page.getByLabel("动作名称", {exact:true});
  await titleInput.fill("放弃编辑");
  await titleInput.dispatchEvent("keydown",{key:"Enter",isComposing:true});
  await expect(titleInput).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button("修改动作名称")).toBeFocused();
  await expect(button("修改动作名称")).toContainText("未命名动作");
  await button("修改动作名称").click();
  await page.getByLabel("动作名称",{exact:true}).fill("我的动作");
  await page.keyboard.press("Enter");
  await button("保存草稿").click();
  await expect(page).toHaveURL(origin + "/workspaces/1/automation/actions/45");
  await expect(button("修改动作名称")).toContainText("我的动作");
  await expect(page.locator("body")).not.toContainText("插件");
  await page.setViewportSize({ width: 1440, height: 960 });
  await button("在第 1 步插入").click();
  await capture("picker");
  await button("引用子动作").click();
  await expect(page.getByRole("list",{name:"子动作"})).toBeVisible();
  await capture("picker-action");
  await button("操作").click();
  await button("激活窗口").click();
  await capture("drawer");
  await button("更换操作").click();
  await page.getByLabel("搜索步骤操作").fill("图像定位");
  await button("图像定位").click();
  await expect(button("确认更换")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", {name: "取消",exact:true}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button("在第 2 步插入").click();
  await button("激活窗口").click();
  await button("在第 2 步插入").click();
  await expect(page.getByLabel("插入位置")).toHaveValue("1");
  await button("判断").click();
  await button("添加条件判断").click();
  const branch = page.getByRole("group", { name: "第 2 步 · 是分支" });
  const no = page.getByRole("group", { name: "第 2 步 · 否分支" });
  await expect(
    page
      .getByRole("region", { name: "步骤流程" })
      .getByRole("button", { name: /^在第 .*步插入$|^在判断 2 之后 · 在上层添加$/ }),
  ).toHaveCount(4);
  await button("第 2 步 · 否分支 · 在本分支末尾插入").click();
  await expect(page.getByRole("dialog")).toContainText("失败结束");
  await page.keyboard.press("Escape");
  await expect(no).toContainText("失败结束");
  await button("第 2 步 · 是分支 · 在本分支末尾插入").click();
  await button("激活窗口").click();
  await button("第 2 步 · 是分支 · 在本分支末尾插入").click();
  await button("激活窗口").click();
  await button("第 2 步 · 是分支 · 在 第 2.2 步 之前插入").click();
  await expect(page.getByLabel("插入位置")).toHaveValue("1");
  await button("图像定位").click();
  await expect(branch.locator("[data-node] strong")).toHaveText([
    "激活窗口",
    "图像定位",
    "激活窗口",
  ]);
  await expect(no).toContainText("失败结束");
  await button("第 2 步 · 是分支 · 在本分支末尾插入").click();
  await button("判断").click();
  await button("添加条件判断").click();
  const nested = page.getByRole("group",{name:"第 2.4 步 · 是分支",exact:true});
  await expect(nested).toBeVisible();
  await button("第 2.4 步 · 是分支 · 在本分支末尾插入").click();
  await button("回到主流程").click();
  await expect(nested).toContainText("回到第 1 步");
  await expect(nested).toContainText("最多 1 次");
  await page.getByLabel("最多回跳次数").fill("3");
  await expect(nested).toContainText("最多 3 次");
  await expect(branch).toContainText("无法在此追加步骤");
  await expect(button("添加步骤")).toBeDisabled();
  await button("第 2 步 · 否分支 · 在本分支末尾插入").click();
  await button("继续").click();
  await expect(button("添加步骤")).toBeEnabled();
  await button("在判断 2 之后 · 在上层添加").click();
  await expect(page.getByLabel("插入位置")).toHaveValue("2");
  await page.keyboard.press("Escape");
  await expect(page.locator(".stop_failure").first()).toHaveCSS("border-top-style", "dashed");
  assert.ok(await page.locator(".flow-edge").evaluateAll((edges) =>
    edges.length > 0 && edges.every((edge) => globalThis.getComputedStyle(edge, "::after").content !== "none")));
  await capture("action");
  await button("关闭配置").click();
  const paperMatchesWorkspace = await page.locator(".flow-viewport").evaluate((el) => {
    const swatch = el.ownerDocument.createElement("span");
    swatch.style.backgroundColor = "var(--color-surface)";
    el.append(swatch);
    const same = globalThis.getComputedStyle(swatch).backgroundColor === globalThis.getComputedStyle(el).backgroundColor;
    swatch.remove();
    return same;
  });
  assert.ok(paperMatchesWorkspace, "画布沿用工作空间底色");
  await capture("flow-wide");
  await page.setViewportSize({ width: 320, height: 800 });
  const viewport = page.getByRole("region", { name: "流程画布" });
  const layoutCheck = await viewport.evaluate((el) => ({
    widths: [...new Set(Array.from(el.querySelectorAll("[data-node]"), n => n.getBoundingClientRect().width))],
    parallel: [...el.querySelectorAll(".flow-fork")].every(f => {
      const [a, b] = [...f.children].map(n => n.getBoundingClientRect());
      return a.top === b.top && a.right <= b.left;
    }),
    scrollable: el.scrollWidth > el.clientWidth,
    contained: document.documentElement.scrollWidth <= globalThis.innerWidth,
  }));
  assert.equal(layoutCheck.widths.length, 1);
  assert.ok(layoutCheck.parallel && layoutCheck.scrollable && layoutCheck.contained);
  const offset = () => viewport.evaluate(el => el.scrollLeft);
  await capture("flow-narrow");
  await button("向左查看画布").click();
  await expect.poll(offset).toBe(0);
  await button("向右查看画布").click();
  await expect.poll(offset).toBeGreaterThan(0);
  await button("回到主线").click();
  await expect.poll(() => viewport.evaluate(el =>
    Math.abs(el.scrollLeft - (el.scrollWidth - el.clientWidth) / 2),
  )).toBeLessThan(1);
  await page.setViewportSize({ width: 1280, height: 900 });
  // Both paths terminate. Edit one return without changing the other.
  verify.definition = {
    ...verify.definition,
    inputs: { flag: { type: "boolean", required: false, default: false } },
    outputs: { ok: { type: "boolean", description: "结果" } },
    steps: [{
      id: "gate", kind: "condition",
      condition: {
        logic: "and", clauses: [{ source: "$input.flag", operator: "is_true" }],
        on_true: { action: "stop_success", output_mapping: { ok: { kind: "literal", value: true } } },
        on_false: { action: "stop_success" },
      },
    }],
  };
  await page.goto(origin + "/workspaces/1/automation/actions/2");
  await expect(viewport.locator("[data-node=inputs]")).toContainText("输入定义");
  await expect(viewport.locator("[data-node=outputs]")).toContainText("输出定义");
  await expect(viewport.locator(".stop_success")).toHaveCount(2);
  await viewport.locator(".stop_success").last().click();
  const yesValue = page.getByRole("combobox", { name: "第 1 步 · 是 · ok 常量", exact: true });
  const noMapping = page.getByRole("combobox", { name: /^第 1 步 · 否 · ok ·/ });
  await expect(noMapping).toBeFocused();
  await expect(yesValue).toHaveValue("true");
  await noMapping.selectOption("literal");
  await expect(page.getByRole("combobox", { name: "第 1 步 · 否 · ok 常量", exact: true })).toHaveValue("false");
  await expect(yesValue).toHaveValue("true");
  await expect.poll(() => verify.definition.steps[0].condition.on_false.output_mapping?.ok?.value).toBe(false);
  await page.reload();
  await viewport.locator("[data-node=outputs]").click();
  await expect(yesValue).toHaveValue("true");
  await expect(noMapping).toHaveValue("literal");
  // TC-SAGE-012
  await link("可用操作").click();
  await expect(page).toHaveURL(origin + "/workspaces/1/automation/operations");
  await page.reload();
  await expect(
    page.getByRole("searchbox", { name: "搜索操作名称" }),
  ).toBeVisible();
  if (directory) {
    await expect(page.locator(".operation-band")).toHaveCount(2);
    await expect(page.locator(".operation-band").first()).toContainText(directory.items.filter(op=>op.scope==="common").length+" 项");
    await expect(page.locator(".operation-band").last()).toContainText("2 项");
  }
  await button("查看控件定位详情").click();
  const controlDetail = page.getByRole("dialog",{name:"控件定位"});
  await expect(controlDetail).toContainText("按页面、组件类型和用途定位");
  await expect(controlDetail).not.toContainText("重新登录验证");
  await page.keyboard.press("Escape");
  const detailName = directory ? "读取业务状态" : "激活窗口";
  await button("查看" + detailName + "详情").click();
  const opDetail = page.getByRole("dialog", { name: detailName });
  await expect(opDetail).toContainText("执行上下文");
  await expect(opDetail).toContainText("执行场景");
  await expect(opDetail).toContainText(directory ? "endpoint" : "app_ref");
  await expect(opDetail).toContainText(directory ? "confirmed" : "performed");
  await expect(opDetail).not.toContainText(/反例|结果有效期|成功后|失败情况/);
  await capture("op-detail");
  await page.setViewportSize({width:360,height:800});
  assert(await opDetail.evaluate(element => element.scrollWidth<=element.clientWidth));
  await capture("op-mobile");
  await page.setViewportSize({width:1280,height:900});
  await page.keyboard.press("Escape");
  await link("执行模板").click();
  await link("我的问候").click();
  await renameTemplate("未保存");
  await page.goBack();
  await button("放弃并离开").click();
  await expect(page).toHaveURL(initial);
  await button("新建模板").click();
  await button("客户跟进记录").click();
  await renameTemplate("我的跟进");
  const buildForm=async()=>{
    await expect(layout.locator(".sample")).toHaveCount(0);
    await button("联系人 · 添加").click();
    await button("新增页面").click();
    await button("新增页面").click();
    await button("信息展示 · 添加").click();
    await page.getByLabel("展示字段").selectOption("execution_phase");
    await page.getByLabel("组件标题",{exact:true}).fill("本项已提交");
    await tab("P1").click();
    await advance.selectOption("success");
    await tab("P2").click();
    await button("输入框 · 添加").click();
    await page.getByLabel("组件标题").fill("跟进内容");
    await page.getByLabel("必填",{exact:true}).check();
    await button("复选框 · 添加").click();
    await page.getByLabel("组件标题").fill("需要后续跟进");
    await button("按钮 · 添加").click();
    await page.getByLabel("按钮操作").selectOption("mint.followup.save");
    await page.getByLabel("按钮名称").fill("保存草稿");
    await page.getByLabel("跟进内容来源",{exact:true}).selectOption("input.value");
    await page.getByLabel("需要后续跟进来源",{exact:true}).selectOption("checkbox.checked");
    await button("按钮 · 添加").click();
    await page.getByLabel("按钮操作").selectOption("mint.followup.submit");
    await page.getByLabel("按钮名称").fill("提交并完成");
    await page.getByLabel("启用条件").selectOption("filled");
    await advance.selectOption("success");
    await expect(layout.locator(".sample")).toHaveCount(4);
    await expect(layout).not.toContainText("打开会话");
  };
  await buildForm();
  await capture("focus-editor");
  await button("新增页面").click();
  await tab("P4").click();
  await button("信息展示 · 添加").click();
  await button("页面前移").click();
  await expect(tab("P3")).toHaveAttribute("aria-pressed","true");
  await expect(layout).toContainText("任务名称");
  await button("页面后移").click();
  page.once("dialog",d=>d.accept());
  await button("删除本页").click();
  await expect(tab("P4")).toHaveCount(0);
  await expect(layout).toContainText("本项已提交");
  await tab("P2").click();
  await layout.locator(".sample").filter({hasText:"提交并完成"}).click();
  await expect(page.getByLabel("主动作",{exact:true})).toBeEnabled();
  await expect(page.getByText("完成条件",{exact:true})).toHaveCount(0);
  await expect(page.getByText("允许自动填写",{exact:true})).toHaveCount(0);
  await expect(page.getByLabel("跟进内容来源",{exact:true})).toHaveValue("input.value");
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("");
  await expect(button("预览")).toBeDisabled();
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("input.value");
  await expect(page.getByLabel("按钮操作").locator("option[value='mud.account.bind']")).toHaveJSProperty("disabled",true);
  await button("文本展示 · 添加").click();
  await expect(button("预览")).toBeDisabled();
  await page.getByLabel("固定文本").fill("模板中的固定内容");
  await button("文本展示 · 添加").click();
  await page.getByLabel("固定文本").fill("另一条文本");
  await button("移除组件").click();
  await button("按钮 · 添加").click();
  await page.getByLabel("按钮操作").selectOption("fill");
  await page.getByLabel("填入来源").selectOption("text.content");
  await layout.locator(".sample").filter({hasText:"提交并完成"}).click();
  await expect(page.getByLabel("跟进内容来源",{exact:true}).locator("option[value='text.label']")).toContainText("组件名称");
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("text.content");
  await expect(button("预览")).toBeDisabled();
  await layout.locator(".sample").filter({hasText:"保存草稿"}).click();
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("text.content");
  await expect(button("预览")).toBeDisabled();
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("input.value");
  await layout.locator(".sample").filter({hasText:"提交并完成"}).click();
  await page.getByLabel("跟进内容来源",{exact:true}).selectOption("input.value");
  await page.getByLabel("主动作",{exact:true}).selectOption({label:"自动填写跟进"});
  await expect(page.getByLabel("启用条件")).toHaveValue("filled");
  await expect(advance).toHaveValue("success");
  await expect(page.getByLabel("显示阶段")).toHaveCount(0);
  await capture("manual-template");
  await layout.locator(".sample").filter({hasText:"跟进内容"}).click();
  await page.getByLabel("所在页面").selectOption("p3");
  await expect(button("预览")).toBeDisabled();
  await page.getByLabel("所在页面").selectOption("p1");
  await expect(button("预览")).toBeEnabled();
  await expect(page.getByText(/仅可人工执行/)).toBeVisible();
  await tab("P2").click();
  await layout.locator(".sample").filter({hasText:"提交并完成"}).click();
  await button("定位跟进内容来源组件").click();
  await expect(tab("P1")).toHaveAttribute("aria-pressed","true");
  await expect(layout.getByRole("button",{name:/跟进内容/})).toBeFocused();
  await page.getByLabel("所在页面").selectOption("p2");
  for(let i=0;i<5;i++) await button("上移").click();
  await expect(page.getByText(/仅可人工执行/)).toHaveCount(0);
  await button("按钮 · 添加").click();
  await page.getByLabel("按钮操作").selectOption("mint.followup.save");
  await expect(page.getByLabel("跟进内容来源",{exact:true})).toHaveValue("input.value");
  page.once("dialog", dialog => dialog.accept());
  await button("移除组件").click();
  await layout.locator(".sample").filter({hasText:"提交并完成"}).click();
  await checkPhone(page,layout);
  await button("定位跟进内容来源组件").click();
  await expect(layout.getByRole("button",{name:/跟进内容/})).toBeFocused();
  await button("预览").click();
  await expect(previewDialog.getByRole("textbox")).toHaveCount(0);
  await expect(previewDialog).toContainText("模拟目标 A · P1");
  await outcome.selectOption("failed");
  await previewDialog.getByRole("button",{name:/林晓/}).click();
  await expect(previewDialog).toContainText("操作失败");
  await expect(previewDialog).toContainText("模拟目标 A · P1");
  await outcome.selectOption("success");
  await button("重试原操作").click();
  await expect(previewDialog).toContainText("模拟目标 A · P2");
  await capture("focus-simulation");
  await previewDialog.getByRole("button",{name:"填入聊天框"}).click();
  await expect(previewDialog).toContainText("请补全标记的必填项");
  await previewDialog.getByRole("button",{name:"保存草稿"}).click();
  await expect(previewDialog).toContainText("空白草稿");
  await expect(previewDialog.getByRole("button",{name:"提交并完成"})).toBeDisabled();
  await previewDialog.getByRole("textbox").fill("演示用跟进");
  await previewDialog.getByRole("button",{name:"填入聊天框"}).click();
  await expect(previewDialog).toContainText("已模拟填入，未发送。模板中的固定内容");
  await previewDialog.getByRole("button",{name:"保存草稿"}).click();
  await expect(previewDialog).toContainText("followup.saved");
  await outcome.selectOption("unknown");
  await previewDialog.getByRole("button",{name:"提交并完成"}).click();
  await expect(previewDialog).toContainText("结果未知");
  await expect(previewDialog.getByRole("textbox")).toHaveValue("演示用跟进");
  await expect(button("重试原操作")).toHaveCount(0);
  await outcome.selectOption("success");
  await button("核对原请求").click();
  await expect(previewDialog).toContainText("周宁");
  await expect(previewDialog.getByRole("textbox")).toHaveCount(0);
  await expect(previewDialog).not.toContainText("演示用跟进");
  await expect(previewDialog).toContainText("已提交 1 / 2");
  await expect(previewDialog).toContainText("模拟目标 B · P1");
  await capture("next-target");
  await page.setViewportSize({ width:320, height:812 });
  await capture("simulation-narrow");
  assert.ok(await previewDialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await page.setViewportSize({width:1440,height:960});
  await previewDialog.getByRole("button",{name:/周宁/}).click();
  await expect(previewDialog.getByRole("textbox")).toBeEnabled();
  await expect(previewDialog.getByRole("textbox")).toHaveValue("");
  await previewDialog.getByRole("textbox").fill("第二位的示例");
  await previewDialog.getByRole("button",{name:"提交并完成"}).click();
  await expect(previewDialog.getByRole("textbox")).toHaveCount(0);
  await expect(previewDialog).toContainText("已提交 2 / 2");
  await expect(previewDialog).toContainText("暂无执行项");
  await expect(previewDialog.locator(".phone")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await page.locator("header").getByRole("button",{name:"保存草稿",exact:true}).click();
  await expect(page).toHaveURL(initial+"/71");
  const followupLayout=assets.find(item => item.id === "71").definition;
  assert.equal(followupLayout.phaseRules,undefined);
  assert.deepEqual(followupLayout.focusPages.map(p=>p.advance),[
    [{componentId:"contact",on:"success"}],[{componentId:"button2",on:"success"}],[],
  ]);
  await button("发布模板").click();
  await button("确认发布").click();
  await button("创建任务").click();
  await page.getByRole("radio", {name:/已绑定终端/}).check();
  await button("搜索客户").click();
  await page.getByLabel("目标甲").check();
  await page.getByLabel("目标乙").check();
  await expect(page.getByLabel("消息正文")).toHaveCount(0);
  await button("预览并核对").click();
  await button("确认创建").click();
  await expect(taskRows).toContainText("下周三再联系");
  assert.equal(submitted.at(-1).text,undefined);
  await button("取消任务").click();
  await button("确认取消任务").click();
  await expect(page.getByRole("group",{name:"核对取消影响"})).toContainText("删除 1 份");
  await button("确认取消任务").click();
  await expect(taskRows).toContainText("已取消");
  await expect(taskRows).toContainText("下周三再联系");
  assert.ok(!("followupMode" in submitted.at(-1)));
  await page.goto(initial + "/new");
  await button("客户跟进记录").click();
  await expect(layout).not.toContainText(/执行账号 · 陈晨|当前客户 · 林晓|准备执行/);
  await renameTemplate("演示跟进");
  await buildForm();
  await button("信息展示 · 添加").click();
  await page.getByLabel("展示字段").selectOption("task_status");
  await page.getByLabel("组件标题",{exact:true}).fill("跟进状态");
  await expect(layout.locator(".sample").filter({hasText:"跟进状态"})).toContainText("进行中");
  await page.getByLabel("所在页面").selectOption("p1");
  await expect(tab("P1")).toHaveAttribute("aria-pressed","true");
  await tab("P2").click();
  await expect(layout.getByText("跟进状态",{exact:true})).toHaveCount(0);
  await tab("P1").click();
  await expect(page.getByRole("button",{name:/新建动作/})).toBeVisible();
  const main = page.getByLabel("主动作",{exact:true});
  await expect(main).not.toContainText(/企微单聊|系统绑定|缺少必填内容|还需其他必填字段/);
  await expect(button("预览")).toBeDisabled();
  await main.selectOption({label:"自动填写跟进"});
  await main.selectOption({index:0});
  await expect(button("预览")).toBeDisabled();
  await main.selectOption({label:"自动填写跟进"});
  await layout.locator(".sample").filter({hasText:"跟进状态"}).click();
  await expect(page.getByLabel("组件标题",{exact:true})).toBeEditable();
  await button("预览").click();
  await previewDialog.getByRole("button",{name:"Celt"}).click();
  await previewDialog.getByRole("button",{name:/打开会话/}).click();
  await expect(previewDialog.getByLabel("自动跟进内容")).toHaveValue("【自动测试】示例跟进");
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:/新建动作/}).click();
  await page.getByLabel("新名称").fill("客户跟进动作副本");
  await button("预览复制范围").click();
  await button("创建并关联").click();
  await expect(main.locator("option:checked")).toContainText("客户跟进动作副本");
  await expect(page.getByLabel("组件标题",{exact:true})).toBeEditable();
  await main.selectOption({index:0});
  const manual = assets.find(item=>item.id==="71");
  const automatic = {...manual.definition,name:"自动跟进",mainAction:{id:"35"}};
  assets.push({...manual,id:"84",delivery:"failed",name:"自动跟进",definition:automatic,publishedDefinition:automatic});
  const manualOnly=globalThis.structuredClone(automatic);
  manualOnly.focusPages.splice(1,0,{id:"bridge",componentIds:["more"],advance:[{componentId:"more",on:"click"}]});
  manualOnly.components.push({id:"more",type:"button",action:"next",label:"继续"});
  assets.push({...manual,id:"86",definition:manualOnly,publishedDefinition:manualOnly});
  await page.goto(initial+"/86");
  await expect(page.getByText(/仅可人工执行/)).toBeVisible();
  await tab("P2").click();
  await expect(advance).toHaveValue("click");
  await expect(advance.locator('option[value="success"]')).toHaveCount(0);
  await button("预览").click();
  await expect(button("Celt")).toBeDisabled();
  await previewDialog.getByRole("button",{name:/打开会话/}).click();
  await expect(previewDialog).toContainText("模拟目标 A · P2");
  await previewDialog.getByRole("button",{name:"继续"}).click();
  await expect(previewDialog).toContainText("模拟目标 A · P3");
  await expect(previewDialog).toContainText("已提交 0 / 2");
  await page.keyboard.press("Escape");
  await button("创建任务").click();
  await page.getByRole("radio", {name:/已绑定终端/}).check();
  await expect(page.getByRole("alert")).toContainText("主动作缺少导航步骤");
  await expect(button("预览并核对")).toBeDisabled();
  await page.getByRole("radio", {name:/未绑定终端/}).check();
  await expect(page.getByText(/主动作缺少导航步骤/)).toHaveCount(0);
  await page.goto(initial+"/84");
  await button("创建任务").click();
  await expect(page.getByRole("radio",{name:/本人填写|自动填写/})).toHaveCount(0);
  await expect(page.getByLabel("关联执行动作")).toContainText("自动填写跟进");
  await page.getByRole("radio",{name:/未绑定终端/}).check();
  await expect(page.getByRole("main")).toContainText("执行账号本人在企微逐位填写");
  await expect(page.getByRole("main")).not.toContainText("自动填写示例内容");
  await page.getByRole("radio", {name:/已绑定终端/}).check();
  await expect(page.getByText("上次交付失败，创建任务时将重新核对主动作。")).toBeVisible();
  await button("搜索客户").click();
  await page.getByLabel("目标甲").check();
  await page.getByLabel("目标乙").check();
  await button("预览并核对").click();
  await expect(page.getByRole("dialog")).toContainText("自动填写示例内容并提交，不读取聊天记录");
  await button("确认创建").click();
  await expect(taskRows).toContainText("【自动测试】");
  await expect(taskRows).toContainText("首个步骤执行前中断");
  await button("失败队列 · 1").click();
  await expect(taskRows).not.toContainText("目标甲");
  await expect(taskRows).toContainText("目标乙");
  await button("全部目标 · 2").click();
  await expect(taskRows).toContainText("目标甲");
  assert.deepEqual(submitted.at(-1),{requestId:submitted.at(-1).requestId,accountId:"125",targetIds:["126","127"],templateId:"84"});
  await page.goto(initial + "/71");
  await tab("P2").click();
  await button("文本展示 · 添加").click();
  await page.getByLabel("固定文本").fill("即将清空的文字");
  await page.getByLabel("固定文本").fill("");
  await button("文本展示 · 添加").click();
  await expect(layout.getByText("请配置固定文本",{exact:true})).toHaveCount(2);
  await page.locator("header").getByRole("button",{name:"保存草稿",exact:true}).click();
  await expect(page.getByRole("status").filter({hasText:"已保存个人草稿"})).toBeVisible();
  const texts = manual.definition.components.filter(c=>c.type==="text");
  assert.equal(texts.length,3);
  assert.equal(texts[0].content,"模板中的固定内容");
  assert(!("content" in texts[1]) && !("content" in texts[2]));
  await page.reload();
  await tab("P2").click();
  await expect(layout.getByText("请配置固定文本",{exact:true})).toHaveCount(2);
  await expect(button("预览")).toBeDisabled();
  await expect(button("发布模板")).toBeDisabled();
  for (const content of ["可编辑文案一","可编辑文案二"]) {
    await layout.getByText("请配置固定文本",{exact:true}).first().click();
    await page.getByLabel("固定文本").fill(content);
    await expect(layout).toContainText(content);
  }
  await expect(button("预览")).toBeEnabled();
  await page.goto(origin + "/workspaces/9/automation/templates");
  await expect(page.getByRole("alert")).toContainText("无权");
  await page.goto(origin + "/workspaces/1/plugins");
  await expect(link("工作插件")).toHaveCount(0);
  assert.deepEqual(errors, []);
  console.log(
    "TC-SAGE-011、016、017 工作环境、模板编排、共享、完整另存、双目标确认、窄屏与跨空间隔离通过",
  );
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(outDir, { recursive: true, force: true });
}
