// Run from Sage after building the adjacent Mud checkout. No network or database.
// Real generated SDK, Fastify routes, account/session service, template and value mapper.
// In-memory provider, account store, execution queue and follow-up repository.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { Check } from "typebox/value";
import {
  createClient,
  startWecomAccountAuthorization,
  completeWecomAccountAuthorization,
  getWecomTaskExecution,
  invokeTemplateOperation,
  listTemplateOperations,
} from "maia-mud-client";
import {
  WecomTaskExecutionViewSchema,
  CatalogSchema,
  InvocationResultSchema,
} from "maia-mud-client/schemas";
import { registerWecomAccountRoutes } from "../../maia-mud/dist/http/wecom-account.js";
import { registerAutomationAssets } from "../../maia-mud/dist/http/automation-assets.js";
import { createWecomAccountService } from "../../maia-mud/dist/application/wecom-account.js";
import { createSecretCipher } from "../../maia-mud/dist/infrastructure/wecom/secrets.js";
import { MudError } from "../../maia-mud/dist/domain/errors.js";
import { safeError } from "../../maia-mud/dist/http/errors.js";
import {
  followupTemplate,
  mapFollowup,
} from "../../maia-mud/dist/mint/template-operations.js";
const Fastify = createRequire(
  new URL("../../maia-mud/package.json", import.meta.url),
)("fastify");
const app = Fastify({ ajv: { customOptions: { removeAdditional: false } } });
app.setErrorHandler((error, req, reply) => {
  const response = safeError(
    error.validation ? new MudError("INVALID_INPUT") : error,
    req.id,
  );
  return reply.code(response.status).send(response.body);
});
const origin = "https://ui.invalid";
const definition = { ...followupTemplate(), mode: "manual", mainAction: null };
definition.components.push(
  { id: "reply", type: "text", version: 1, label: "填入问候", content: "您好，方便通话吗？" },
);
definition.requireFilled = ["submit"];
definition.sidebarOrder = definition.components.map(c => c.id).reverse();
const item = {
  taskId: "901",
  executionId: "902",
  todoId: "903",
  targetLineId: "904",
  viewRevision: 1,
  hookId: "followup",
  name: "客户甲",
  recipientRef: "customer-a",
  enabled: true,
  template: {
    completion: { button:"submit", receipt:"followup.submitted" },
    templateId: "34",
    templateVersion: 1,
    manifestDigest: "b".repeat(64),
    ...Object.fromEntries(
      Object.entries(definition).filter(
        ([k]) => !["environment", "mainAction"].includes(k),
      ),
    ),
  },
};
const target = { tenantId: "1", instanceId: "103" };
const corporation = { namespace: "wecom:provider:corpid", id: "corp-a" };
const userid = { namespace: "wecom:provider:userid", id: "member-a" };
const grant = {
  id: "105",
  channelAppId: "106",
  status: "active",
  mode: "administrator",
  configurationVersion: "1",
  authorizationVersion: "1",
  corporationNamespace: corporation.namespace,
  corporationId: corporation.id,
};
const instance = {
  id: target.instanceId,
  tenantId: "1",
  workspaceId: "1",
  channelAppId: "106",
  grantId: "105",
  evidenceId: "107",
  status: "active",
  scopeVersion: "1",
  authorizationVersion: "1",
};
const one = (row) => ({ list: async () => [row], get: async () => row });
const ignore = async () => {};
const tx = {
  workbenchTargets: async () => [target],
  accountForMember: async () => ({
    accountId: "125",
    ownerUserId: "2",
    terminalId: "104",
    bindingVersion: 2,
    memberId: userid.id,
  }),
  discardExchangeCode: ignore,
  wecom: {
    instances: one(instance),
    grants: one(grant),
    evidence: one({ ...instance, id: "107", authority: "administrator" }),
    lockEnterpriseGate: async () => ({
      revoked: false,
      pendingInvalidations: 0,
      invalidationVersion: "1",
    }),
    hasPendingGrantInvalidation: async () => false,
    aliasesByReferences: async () => [],
    contactsBySources: async () => [
      {
        id: "110",
        rowVersion: "1",
        sourceNamespace: userid.namespace,
        sourceId: userid.id,
      },
    ],
    relationsByContacts: async () => [{ state: "active" }],
    secrets: { insert: ignore },
    exchangeAttempts: { insert: ignore, replace: ignore },
  },
};
const proofs = new Map();
let id = 1000;
const writes = [];
let draft = { recordRevision: 0, notes: "", needsFollowUp: false };
const account = createWecomAccountService({
  channelAppId: "106",
  providerCorpId: "provider",
  configurationVersion: "1",
  ids: { next: async () => String(++id) },
  store: { transaction: async (run) => run(tx) },
  wecomStore: { transaction: async (run) => run(tx.wecom) },
  activeKeyVersion: "1",
  cipher: createSecretCipher(new Map([["1", randomBytes(32)]])),
  proofs: {
    save: async (k, v) => proofs.set(k, v),
    read: async (k) => proofs.get(k),
    consume: async (k) => proofs.delete(k),
  },
  provider: {
    getPageIdentity: async () => ({
      corporation,
      userid,
      purpose: "member",
      configurationVersion: "1",
    }),
    getGrant: async () => ({ ...grant, agentId: "1" }),
  },
  signing: {
    origin,
    getSignatures: async () => ({
      corpId: "corp",
      agentId: "1",
      timestamp: 1,
      nonceStr: "nonce",
      corpSignature: "corp",
      agentSignature: "agent",
      expiresAt: Date.now() + 60000,
    }),
  },
  device: { context: async () => ({ connection: "offline" }) },
  takeIngress: async () => true,
  authorizationUrl: (state) => origin + "/?state=" + state,
  executions: async (_,scope) => ({ displayItem: scope.recipientRef === item.recipientRef ? item :
    { ...item, enabled:false, reason:"wrong_host" } }),
  followups: {
    read: async () => draft,
    invoke: async (scope, body, expiresAt) => {
      assert.equal(scope.accountId, "125");
      assert.equal(scope.ownerUserId, "2");
      assert.equal(
        scope.recipientRef,
        scope.host === "sidebar" ? item.recipientRef : undefined,
      );
      assert(expiresAt > Date.now());
      assert.equal(body.recordRevision, draft.recordRevision);
      const mapping = definition.bindings.find(
        (b) => b.button === body.buttonId,
      );
      const submit = mapping.operation.id === "mint.followup.submit";
      draft = {
        ...mapFollowup(mapping.inputs, body.values, submit, definition.components),
        recordRevision: draft.recordRevision + 1,
      };
      writes.push(scope.host);
      return {
        receipt: submit ? "followup.submitted" : "followup.saved",
        recordRevision: draft.recordRevision,
      };
    },
  },
});
registerWecomAccountRoutes(app, origin, account);
registerAutomationAssets(
  app,
  async (token) => {
    assert.equal(token, "Bearer demo");
    return { tenantId: "1", userId: "2" };
  },
  { assertUse: ignore },
);
const jar = new Map();
const client = createClient({
  baseUrl: origin,
  fetch: async (req) => {
    const u = new URL(req.url);
    const cookie = [...jar]
      .filter(([path]) => u.pathname.startsWith(path.split("|")[0]))
      .map(([, v]) => v)
      .join("; ");
    const r = await app.inject({
      url: u.pathname + u.search,
      method: req.method,
      headers: { ...Object.fromEntries(req.headers), origin, cookie },
      payload: req.method === "POST" ? await req.text() : undefined,
    });
    for (const line of [r.headers["set-cookie"] ?? []].flat()) {
      const [pair, path] = line.split("; ");
      assert.match(line, /Secure; HttpOnly; SameSite=Lax/);
      jar.set(path.slice(5) + "|" + pair.split("=")[0], pair);
    }
    return new globalThis.Response(r.body, {
      status: r.statusCode,
      headers: { "Content-Type": "application/json" },
    });
  },
});
async function login(path) {
  const start = await startWecomAccountAuthorization({
    client,
    body: { returnTo: path },
  });
  assert.equal(start.response.status, 200, "authorize");
  const state = new URL(start.data.authorizationUrl).searchParams.get("state");
  const complete = await completeWecomAccountAuthorization({
    client,
    body: { state, code: "demo" },
  });
  assert.equal(complete.response.status, 200, "complete");
  assert.equal(complete.data.account.connection, "offline");
  const { context } = complete.data;
  const headers = { "X-Maia-Wecom-Page": path };
  return {
    async current(sidebarRecipient) {
      const r = await getWecomTaskExecution({
        client,
        headers,
        body: { context, includeInternal: true, sidebarRecipient },
      });
      assert.equal(r.response.status, 200, "current");
      assert(Check(WecomTaskExecutionViewSchema, r.data));
      return r.data;
    },
    invoke(form, body, csrfToken = form.csrfToken, page = path) {
      return invokeTemplateOperation({
        client,
        headers: { "X-Maia-Wecom-Page": page, "X-Maia-CSRF": csrfToken },
        body: {
          context,
          executionId: form.executionId,
          viewRevision: form.viewRevision,
          recordRevision: form.recordRevision,
          requestId: randomUUID(),
          ...body,
        },
      });
    },
  };
}
try {
  const catalog = await listTemplateOperations({
    client,
    auth: "demo",
    query: { workspaceId: "1" },
  });
  assert(Check(CatalogSchema, catalog.data));
  const desk = await login("/account"),
    side = await login("/account/exec/");
  const legacy = await login("/task-execution");
  assert(!(await legacy.current()).currentForm.enabled);
  assert((await legacy.current(item.recipientRef)).currentForm.enabled);
  const firstView = await desk.current();
  assert(firstView.hostConfig);
  const first = firstView.currentForm;
  assert.deepEqual(first.components.map(c => c.type), ["contact"]);
  assert(!first.enabled);
  assert.equal(first.mode, "manual");
  const values = {
    notes: { value: "本次沟通后续安排" },
    follow: { checked: false },
  };
  const save = { buttonId: "save", values };
  const matched = (await side.current(item.recipientRef)).currentForm;
  assert(matched.buttons.find(b => b.completes).requireFilled);
  const saved = await side.invoke(matched, {...save, sidebarRecipient:item.recipientRef});
  assert(Check(InvocationResultSchema, saved.data));
  const pending = await side.current();
  assert(pending.hostConfig);
  assert(!pending.currentForm.enabled);
  assert.deepEqual(pending.currentForm.values, {});
  const wrong = await side.current("customer-b");
  assert(!wrong.currentForm.enabled);
  assert.deepEqual(wrong.currentForm.values, {});
  assert.deepEqual(wrong.currentForm.buttons, []);
  assert.deepEqual(wrong.currentForm.components.map(c => c.id),definition.components.map(c => c.id));
  assert(!wrong.currentForm.components.some(c => c.content));
  item.template.targetOnly = ["follow"];
  assert(!(await side.current("customer-b")).currentForm.components.some(c => c.id === "follow"));
  delete item.template.targetOnly;
  const next = (await side.current(item.recipientRef)).currentForm;
  assert(next.enabled);
  assert.deepEqual(next.components, definition.components);
  assert.deepEqual(next.values, values);
  const submit = {
    buttonId: "submit",
    sidebarRecipient: item.recipientRef,
    values,
  };
  assert.equal(
    (await side.invoke(next, submit, first.csrfToken)).response.status,
    403,
    "CSRF must be page-bound",
  );
  assert.equal(
    (await side.invoke(next, submit, next.csrfToken, "/account")).response
      .status,
    403,
    "page mismatch",
  );
  assert.equal(
    (await side.invoke(next, save)).response.status,
    403,
    "missing sidebar customer",
  );
  assert.equal(
    (await desk.invoke(first, submit)).response.status,
    403,
    "invalid workbench customer",
  );
  const ok = await side.invoke(next, submit);
  assert(Check(InvocationResultSchema, ok.data));
  assert.equal(ok.data.receipt, "followup.submitted");
  assert.deepEqual(writes, ["sidebar", "sidebar"]);
  const malformed = await desk.invoke((await desk.current()).currentForm, {
    ...save,
    values: { notes: values.notes, follow: { checked: "false" } },
  });
  assert.equal(malformed.response.status, 400, "boolean must be strict");
  assert.equal(writes.length, 2);
  for (const source of ["content", "label"]) {
    for (const binding of definition.bindings)
      binding.inputs = { notes: "reply." + source };
    const fixed = (await side.current(item.recipientRef)).currentForm;
    assert.deepEqual(fixed.values, {});
    assert.deepEqual(fixed.buttons.map(button => button.sources), [[], []]);
    const response = await side.invoke(fixed, { sidebarRecipient:item.recipientRef, buttonId: "submit", values: {} });
    assert.equal(response.data?.receipt, "followup.submitted");
    assert.equal(draft.notes, definition.components.at(-1)[source]);
    assert.equal(draft.needsFollowUp, false);
  }
  console.log(
    "Sage SDK 对接 Mud Fastify 和 Mint 字段映射通过。合成会话覆盖双端 Cookie、CSRF、宿主、客户和严格布尔值。",
  );
} finally {
  await app.close();
}
