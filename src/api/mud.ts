import type {AutomationApi} from "./automation";
import {createExecutionApi,type ExecutionApi} from "./execution-tasks";
import {listAutomationAssets,saveAutomationDraft,publishAutomationAsset,shareAutomationAsset,previewAutomationFork,forkAutomationAsset} from "maia-mud-client";
import {AutomationAssetSchema,AutomationListSchema,AutomationForkPreviewSchema} from "maia-mud-client/schemas";
import { trackWorkbenchContext, workbenchViewId } from "./workbench-view";
import { recordLoginTime } from "./terminal-observation";
import {
  createClient,
  getWecomInstallRecoverySource,
  createWecomInstallRecovery,
  getWecomInstallRecovery,
  completeWecomInstallRecovery,
  type GetWecomInstallRecoverySourceResponse,
  type CreateWecomInstallRecoveryData,
  type CreateWecomInstallRecoveryResponse,
  type GetWecomInstallRecoveryResponse,
  type CompleteWecomInstallRecoveryData,
  type CompleteWecomInstallRecoveryResponse,
  createNameContext,
  getNameContext,
  completeNameContext,
  getNameComponentConfig,
  getBoundNameComponentConfig,
  getTerminalBindingNameConfig,
  getWorkAccountNameConfig,
  type GetWorkAccountNameConfigData,
  type GetWorkAccountNameConfigResponses,
  listAccounts,
  type ListAccountsResponse,
  getAccountReadiness,
  type GetAccountReadinessResponse,
  type GetTerminalBindingNameConfigResponse,
  type CreateNameContextData,
  type CreateNameContextResponse,
  type GetNameContextData,
  type GetNameContextResponse,
  type CompleteNameContextData,
  type CompleteNameContextResponse,
  type GetBoundNameComponentConfigData,
  type GetBoundNameComponentConfigResponse,
  type GetNameComponentConfigData,
  type GetNameComponentConfigResponse,
  createWecomInstallOperation,
  getWecomInstallOperation,
  completeWecomInstallOperation,
  listChannelAppInstances,
  getChannelAppInstance,
  listContacts,
  listContactDepartments,
  type ListContactDepartmentsResponse,
  requestContactSync,
  getContactSync,
  type CreateWecomInstallOperationData,
  type CreateWecomInstallOperationResponse,
  type GetWecomInstallOperationResponse,
  type CompleteWecomInstallOperationData,
  type CompleteWecomInstallOperationResponse,
  type ListChannelAppInstancesResponse,
  type GetChannelAppInstanceResponse,
  type ListContactsResponse,
  type RequestContactSyncData,
  type RequestContactSyncResponse,
  type GetContactSyncResponse,
  getSession,
  listMembers,
  downloadTerminalInstaller,
  listTerminals,
  getTerminal,
  changeTerminalAccess,
  getTerminalSharing, setTerminalSharing, type GetTerminalSharingResponse, type SetTerminalSharingData,
  renameTerminal,
  type RenameTerminalResponse,
  type GetTerminalResponse,
  type ChangeTerminalAccessData,
  type ChangeTerminalAccessResponse,
  issueTerminalBindingOperation,
  checkTerminalBindingExit,
  unbindTerminalAccount,
  getTerminalBindingOperation,
  cancelTerminalBindingOperation,
  startTerminalBindingPage,
  completeTerminalBindingPage,
  startWecomAccountAuthorization,
  completeWecomAccountAuthorization,
  getWecomAccountStatus,
  confirmComponentInteraction,
  type ConfirmComponentInteractionData,
  type ConfirmComponentInteractionResponse,
  invokeTemplateOperation,
  listTemplateOperations,
  type InvokeTemplateOperationData,
  type InvokeTemplateOperationResponse,
  getWecomTaskExecution,
  getWecomAccountProfile,
  type GetWecomAccountProfileData,
  type GetWecomAccountProfileResponse,
  launchWecomTaskStep,
  confirmWecomTaskStep,
  type StartWecomAccountAuthorizationData,
  type GetWecomTaskExecutionData,
  type GetWecomTaskExecutionResponse,
  type LaunchWecomTaskStepData,
  type LaunchWecomTaskStepResponse,
  type ConfirmWecomTaskStepData,
  type ConfirmWecomTaskStepResponse,
  bindWecomAccount,
  type StartWecomAccountAuthorizationResponse,
  type CompleteWecomAccountAuthorizationData,
  type CompleteWecomAccountAuthorizationResponse,
  type GetWecomAccountStatusResponse,
  type BindWecomAccountResponse,
  type IssueTerminalBindingOperationResponse,
  type IssueTerminalBindingOperationData,
  type CheckTerminalBindingExitResponse,
  type UnbindTerminalAccountData,
  type CompleteTerminalBindingPageData,
  type CompleteTerminalBindingPageResponse,
  type StartTerminalBindingPageResponse,
  type ListTerminalsResponse,
  logout,
  type GetSessionResponse,
  type ListMembersResponse,
} from "maia-mud-client";
import {
  TerminalSharingSchema, WorkErrorSchema, WorkOperationsSchema,
  NameContextViewSchema,
  NameComponentConfigSchema,
  BoundNameComponentConfigSchema,
  TerminalBindingNameConfigSchema,
  WorkAccountNameConfigSchema,
  AccountPageSchema,
  AccountReadinessViewSchema,
  InstallViewSchema,
  InstallRecoveryViewSchema,
  InstallRecoverySourceViewSchema,
  ChannelInstancesViewSchema,
  ChannelInstanceViewSchema,
  ContactPageSchema,
  ContactDepartmentPageSchema,
  SyncViewSchema,
  SessionViewSchema,
  MembersViewSchema,
  LogoutViewSchema,
  ErrorViewSchema,
  TerminalErrorViewSchema,
  TerminalPageSchema,
  TerminalViewSchema,
  TerminalAccessViewSchema,
  TerminalRenameViewSchema,
  BindingOperationViewSchema,
  BindingExitCheckViewSchema,
  BindingPageStartViewSchema,
  BindingPageCompleteViewSchema,
  WecomAccountAuthorizeViewSchema,
  WecomAccountCompleteViewSchema,
  WecomAccountStatusViewSchema,
  CatalogSchema,
  ComponentInteractionResultSchema,
  InvocationResultSchema,
  WecomTaskExecutionViewSchema,
  WecomAccountProfileViewSchema,
  WecomTaskStepViewSchema,
  WecomTaskStepConfirmViewSchema,
  WecomAccountBindViewSchema,
} from "maia-mud-client/schemas";
import { Check } from "typebox/value";
import {AutomationFailure,type AutomationCatalogApi} from "./automation-catalog"
import { Type, type Static, type TSchema } from "typebox";
import {
  ApiFailure,
  LOGOUT_TIMEOUT_MS,
  TerminalInstallerExpired,
  type Api,
  type TerminalInstallerProgress,
} from "../auth/session";
// Carries only the validated transport distinction needed for legacy route discovery.
export class MudNotFound extends ApiFailure {}
const REQUEST_TIMEOUT_MS = 10_000;
// Stem can spend 12s on customer scope. Allow the 14s service call plus
// session and form reads without extending unrelated account operations.
const CURRENT_EXECUTION_TIMEOUT_MS = 18_000;
const INSTALLER_STALL_MS = 20_000;
const MAX_INSTALLER_BYTES = 129 * 1024 * 1024;
const bindingPreparationHeaders = { "x-maia-wecom-login": "1" } as const;
const terminalReadHeaders = {
  ...bindingPreparationHeaders,
  "x-maia-terminal-details": "1",
  "x-maia-terminal-access": "1",
  "x-maia-terminal-display-name": "1",
  "x-maia-terminal-binding": "1",
  "x-maia-terminal-relogin": "1",
  "x-maia-terminal-verify-login": "1",
} as const;

function wecomPageHeader(correlate = false) {
  const page = globalThis.location?.pathname;
  return page === "/account" || page === "/account/exec/" || page === "/task-execution"
    ? { headers: { "X-Maia-Wecom-Page": page, ...(correlate && { "X-Maia-Workbench-View": workbenchViewId() }) } } : {};
}

// The TEST host opts in on the preceding response. Sample only mounted,
// visible controls before the next poll. No extra requests or persistent state.
let observeUntil = 0;
function renderedH5() {
  if (globalThis.document.hidden) return "hidden";
  const visible = (selector: string) => {
    const node = globalThis.document.querySelector<HTMLElement>(selector);
    return node && node.getClientRects().length && globalThis.getComputedStyle(node).visibility === "visible" ? node : undefined;
  };
  const stage = visible("[data-verification-stage]")?.dataset.verificationStage;
  if (stage && ["queued","login_completed","ready_for_member"].includes(stage)) {
    const field = visible("#binding-code");
    if (field) return (field.hasAttribute("disabled") ? "entry." : "form.") + stage;
  }
  if (visible("#mobile-terminal-title")) return "account";
  const form = visible("[data-followup-mode]");
  if (form) {
    const editable = visible("[data-followup-mode] textarea:enabled, [data-followup-mode] input[type=text]:enabled");
    return editable ? "followup.editable" : "followup.waiting";
  }
  if (visible(".mobile-task-head")) return "task";
  return "other";
}

function requestSignal(signal: AbortSignal, timeoutMs = REQUEST_TIMEOUT_MS) {
  return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
}

function createInstallerDeadline(signal: AbortSignal) {
  const deadline = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    signal: AbortSignal.any([signal, deadline.signal]),
    reset(expiresAt = Infinity) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        deadline.abort(Date.now() >= expiresAt ? new TerminalInstallerExpired() : new ApiFailure(0));
      }, Math.max(0, Math.min(INSTALLER_STALL_MS, expiresAt - Date.now())));
    },
    close() {
      clearTimeout(timer);
      deadline.abort();
    },
  };
}

async function readInstaller(
  response: Response,
  deadline: ReturnType<typeof createInstallerDeadline>,
  onProgress?: TerminalInstallerProgress,
) {
  const header = response.headers.get("Content-Length");
  const length = header && /^\d+$/.test(header) ? Number(header) : NaN;
  const expiresAt = response.headers.get("Maia-Enrollment-Expires");
  const expiry = expiresAt ? Date.parse(expiresAt) : NaN;
  if (response.status !== 200 || response.headers.has("Content-Range") ||
      response.headers.get("Content-Type")?.toLowerCase() !== "application/zip" || !response.body ||
      !Number.isFinite(length) || length < 22 || length > MAX_INSTALLER_BYTES ||
      !expiresAt || !Number.isFinite(expiry)) throw new ApiFailure(0);
  if (expiry <= Date.now()) throw new TerminalInstallerExpired();

  deadline.reset(expiry);
  let downloaded = 0;
  let percent = 0;
  onProgress?.(percent);
  const monitor = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      if (expiry <= Date.now()) throw new TerminalInstallerExpired();
      if (!chunk.byteLength) return;
      downloaded += chunk.byteLength;
      if (downloaded > length) throw new ApiFailure(0);
      deadline.reset(expiry);
      const progress = Math.floor(downloaded * 100 / length);
      if (percent !== progress) {
        percent = progress;
        onProgress?.(progress);
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (expiry <= Date.now()) throw new TerminalInstallerExpired();
      if (downloaded !== length) throw new ApiFailure(0);
    },
  });
  const stream = response.body.pipeThrough(monitor, { signal: deadline.signal });
  const archive = await new Response(stream, { headers: { "Content-Type": "application/zip" } }).blob();
  deadline.signal.throwIfAborted();
  return { archive, expiresAt };
}

export interface WecomApi {
  getWecomInstallRecoverySource(
    token: string,
    id: string,
    clientRequestId: string | undefined,
    signal: AbortSignal,
  ): Promise<GetWecomInstallRecoverySourceResponse>;
  createWecomInstallRecovery(
    token: string,
    id: string,
    input: CreateWecomInstallRecoveryData["body"],
    signal: AbortSignal,
  ): Promise<CreateWecomInstallRecoveryResponse>;
  getWecomInstallRecovery(
    token: string,
    id: string,
    signal: AbortSignal,
  ): Promise<GetWecomInstallRecoveryResponse>;
  completeWecomInstallRecovery(
    token: string,
    id: string,
    input: CompleteWecomInstallRecoveryData["body"],
    signal: AbortSignal,
  ): Promise<CompleteWecomInstallRecoveryResponse>;
  createWecomInstallOperation(
    token: string,
    workspaceId: string,
    input: CreateWecomInstallOperationData["body"],
    signal: AbortSignal,
  ): Promise<CreateWecomInstallOperationResponse>;
  getWecomInstallOperation(
    token: string,
    id: string,
    signal: AbortSignal,
  ): Promise<GetWecomInstallOperationResponse>;
  completeWecomInstallOperation(
    token: string,
    id: string,
    input: CompleteWecomInstallOperationData["body"],
    signal: AbortSignal,
  ): Promise<CompleteWecomInstallOperationResponse>;
  listChannelAppInstances(
    token: string,
    workspaceId: string,
    cursor: string | undefined,
    signal: AbortSignal,
  ): Promise<ListChannelAppInstancesResponse>;
  getChannelAppInstance(
    token: string,
    workspaceId: string,
    instanceId: string,
    signal: AbortSignal,
  ): Promise<GetChannelAppInstanceResponse>;
  listContacts(
    token: string,
    id: string,
    cursor: string | undefined,
    signal: AbortSignal,
    departmentId?: string,
  ): Promise<ListContactsResponse>;
  listContactDepartments?(
    token: string, instanceId: string, cursor: string | undefined, signal: AbortSignal,
  ): Promise<ListContactDepartmentsResponse>;
  requestContactSync(
    token: string,
    id: string,
    input: RequestContactSyncData["body"],
    signal: AbortSignal,
  ): Promise<RequestContactSyncResponse>;
  getContactSync(
    token: string,
    id: string,
    syncId: string,
    signal: AbortSignal,
  ): Promise<GetContactSyncResponse>;
}
export interface NameApi {
  getTerminalBindingNameConfig(
    token: string, terminalId: string, operationId: string, signal: AbortSignal,
  ): Promise<GetTerminalBindingNameConfigResponse>;
  getBoundNameComponentConfig(
    token: string,
    input: Pick<GetBoundNameComponentConfigData, "path" | "body">,
    signal: AbortSignal,
  ): Promise<GetBoundNameComponentConfigResponse>;
  createNameContext(
    token: string,
    input: Pick<CreateNameContextData, "path" | "body">,
    signal: AbortSignal,
  ): Promise<CreateNameContextResponse>;
  getNameContext(
    token: string,
    input: Pick<GetNameContextData, "path">,
    signal: AbortSignal,
  ): Promise<GetNameContextResponse>;
  completeNameContext(
    token: string,
    input: Pick<CompleteNameContextData, "path" | "body">,
    signal: AbortSignal,
  ): Promise<CompleteNameContextResponse>;
  getNameComponentConfig(
    token: string,
    input: Pick<GetNameComponentConfigData, "path" | "body">,
    signal: AbortSignal,
  ): Promise<GetNameComponentConfigResponse>;
}
export type TerminalRelogin = NonNullable<IssueTerminalBindingOperationData["body"]["relogin"]>;

export interface TerminalBindingApi {
  unbindTerminalBinding?(
    token: string,
    terminalId: string,
    body: UnbindTerminalAccountData["body"],
    signal: AbortSignal,
  ): Promise<true>;
  checkTerminalBindingExit?(
    token: string,
    terminalId: string,
    instanceId: string,
    signal: AbortSignal,
    operationId?: string,
  ): Promise<CheckTerminalBindingExitResponse>;
  issueTerminalBindingOperation(
    token: string,
    terminalId: string,
    instanceId: string,
    signal: AbortSignal,
    exitConfirmation?: string,
    relogin?: TerminalRelogin,
  ): Promise<IssueTerminalBindingOperationResponse>;
  getTerminalBindingOperation(
    token: string,
    terminalId: string,
    operationId: string,
    signal: AbortSignal,
  ): Promise<IssueTerminalBindingOperationResponse>;
  cancelTerminalBindingOperation(
    token: string,
    terminalId: string,
    operationId: string,
    signal: AbortSignal,
  ): Promise<IssueTerminalBindingOperationResponse>;
  startTerminalBindingPage(
    bindingCode: string,
    signal: AbortSignal,
  ): Promise<StartTerminalBindingPageResponse>;
  completeTerminalBindingPage(
    body: CompleteTerminalBindingPageData["body"],
    signal: AbortSignal,
  ): Promise<CompleteTerminalBindingPageResponse>;
}
export interface WecomAccountApi {
  getWecomAccountProfile(body: GetWecomAccountProfileData["body"], signal: AbortSignal): Promise<GetWecomAccountProfileResponse>;
  startWecomAccountAuthorization(signal: AbortSignal, body?: StartWecomAccountAuthorizationData["body"]): Promise<StartWecomAccountAuthorizationResponse>;
  completeWecomAccountAuthorization(
    body: CompleteWecomAccountAuthorizationData["body"],
    signal: AbortSignal,
  ): Promise<CompleteWecomAccountAuthorizationResponse>;
  getWecomAccountStatus(
    context: string,
    signal: AbortSignal,
    openTrialChat?: true,
    handoff?: { taskId: string; receipt?: string },
  ): Promise<GetWecomAccountStatusResponse>;
  bindWecomAccount(context: string, bindingCode: string, signal: AbortSignal): Promise<BindWecomAccountResponse>;
}
export interface AccountResourceApi {
  listAccounts(token: string, cursor: string | undefined, signal: AbortSignal):
    Promise<ListAccountsResponse>;
  prepareWorkAccountNames(token: string, accountIds: string[], signal: AbortSignal):
    Promise<boolean>;
  getWorkAccountNameConfig(
    token: string, body: GetWorkAccountNameConfigData["body"], signal: AbortSignal,
  ): Promise<GetWorkAccountNameConfigResponses[200]>;
}
export interface TaskExecutionApi extends Pick<WecomAccountApi, "startWecomAccountAuthorization" | "completeWecomAccountAuthorization" | "getWecomAccountProfile"> {
  confirmComponentInteraction(body:ConfirmComponentInteractionData["body"],csrfToken:string,signal:AbortSignal):Promise<ConfirmComponentInteractionResponse>;
  invokeTemplateOperation(body:InvokeTemplateOperationData["body"],csrfToken:string,signal:AbortSignal):Promise<InvokeTemplateOperationResponse>;
  getWecomTaskExecution(body: GetWecomTaskExecutionData["body"], signal: AbortSignal): Promise<GetWecomTaskExecutionResponse>;
  launchWecomTaskStep(body: LaunchWecomTaskStepData["body"], signal: AbortSignal): Promise<LaunchWecomTaskStepResponse>;
  confirmWecomTaskStep(body: ConfirmWecomTaskStepData["body"], signal: AbortSignal): Promise<ConfirmWecomTaskStepResponse>;
}
export interface AccountReadinessApi {
  getAccountReadiness(
    token: string, accountId: string, signal: AbortSignal,
  ): Promise<GetAccountReadinessResponse>;
}
export interface TerminalAccessApi {
  getTerminalSharing(token:string,terminalId:string,signal:AbortSignal):Promise<GetTerminalSharingResponse>;
  setTerminalSharing(token:string,terminalId:string,body:SetTerminalSharingData["body"],signal:AbortSignal):Promise<GetTerminalSharingResponse>;
  renameTerminal(
    token: string,
    terminalId: string,
    displayName: string,
    signal: AbortSignal,
  ): Promise<RenameTerminalResponse>;
  getTerminal(
    token: string,
    terminalId: string,
    signal: AbortSignal,
  ): Promise<GetTerminalResponse>;
  changeTerminalAccess(
    token: string,
    terminalId: string,
    body: ChangeTerminalAccessData["body"],
    signal: AbortSignal,
  ): Promise<ChangeTerminalAccessResponse>;
}

const wecomExitOperationSchema = Type.Object({
  operationId: Type.String({ minLength: 1 }),
  terminalId: Type.String({ minLength: 1 }),
  mode: Type.Union([Type.Literal("exit"), Type.Literal("unbind_and_exit"), Type.Literal("relogin_cleanup")]),
  phase: Type.Union([
    Type.Literal("preparing"), Type.Literal("awaiting_confirmation"),
    Type.Literal("executing"), Type.Literal("completed"), Type.Literal("failed"),
    Type.Literal("unknown"), Type.Literal("cancelled"),
  ]),
  unbound: Type.Boolean(),
  expiresAt: Type.String(),
  evidence: Type.Optional(Type.Object({
    digest: Type.String({ pattern: "^[a-f0-9]{64}(?![\\s\\S])" }),
    imageDataUrl: Type.String({ maxLength: 140_000, pattern: "^data:image/png;base64,[A-Za-z0-9+/]+={0,2}(?![\\s\\S])" }),
  })),
  reason: Type.Optional(Type.String()),
});

export type WecomExitOperation = Static<typeof wecomExitOperationSchema>;
export type WecomExitIntent = { mode: "exit" } | {
  mode: "unbind_and_exit";
  accountId: string;
  bindingVersion: number;
} | { mode: "relogin_cleanup"; reloginOperationId: string };
export interface WecomExitApi {
  createWecomExit(token: string, terminalId: string, input: WecomExitIntent & { requestId: string }, signal: AbortSignal): Promise<WecomExitOperation>;
  getWecomExit(token: string, terminalId: string, operationId: string, signal: AbortSignal): Promise<WecomExitOperation>;
  confirmWecomExit(token: string, terminalId: string, operationId: string, evidenceDigest: string, signal: AbortSignal): Promise<WecomExitOperation>;
  cancelWecomExit(token: string, terminalId: string, operationId: string, signal: AbortSignal): Promise<WecomExitOperation>;
}

type MudErrorSchema =
  | typeof ErrorViewSchema
  | typeof TerminalErrorViewSchema;

export function createMudApi(
  baseUrl: string,
): Api & WecomApi & NameApi & TerminalBindingApi & AccountReadinessApi & AccountResourceApi & TerminalAccessApi & WecomAccountApi & TaskExecutionApi & WecomExitApi & {work:AutomationCatalogApi;assets:AutomationApi; execution:ExecutionApi} {
  const client = createClient({ baseUrl });
  function requireOk(
    result: { data?: unknown; error?: unknown; response?: Response },
    errorSchema: MudErrorSchema = ErrorViewSchema,
  ) {
    if (!result.response?.ok) {
      const error = result.error;
      const validated = Check(errorSchema, error) ? error : undefined;
      const Failure =
        result.response?.status === 404 &&
        Check(ErrorViewSchema, error) &&
        error.code === "NOT_FOUND"
          ? MudNotFound
          : ApiFailure;
      throw new Failure(
        result.response?.status ?? 0,
        validated?.requestId,
        Check(ErrorViewSchema, error) ? error.recovery : undefined,
        validated?.code,
      );
    }
    return result.response;
  }
  function read<T>(
    result: { data?: unknown; error?: unknown; response?: Response },
    schema: TSchema,
    errorSchema?: MudErrorSchema,
  ): T {
    requireOk(result, errorSchema);
    if (!Check(schema, result.data)) throw new ApiFailure(0);
    return result.data as T;
  }
  async function wecomExitRequest(token: string, terminalId: string, signal: AbortSignal,
    operationId?: string, action?: "confirm" | "cancel", body?: object,
  ) {
    const base = `/api/mud/v1/terminals/${encodeURIComponent(terminalId)}/wecom-exit-operations`;
    const path = operationId ? `${base}/${encodeURIComponent(operationId)}` : base;
    const request = new Request(new URL(action ? `${path}/${action}` : path, baseUrl), {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
      signal: requestSignal(signal),
    });
    const response = await globalThis.fetch(request);
    const payload: unknown = await response.json().catch(() => undefined);
    return read<WecomExitOperation>({ response, data: payload, error: payload }, wecomExitOperationSchema);
  }
  function workOptions(token:string,signal:AbortSignal) {
    return {client,auth:token,cache:"no-store" as const,credentials:"same-origin" as const,signal:requestSignal(signal)}
  }
  async function workRead<T>(request:Promise<{data?:unknown;error?:unknown;response?:Response}>,schema:TSchema):Promise<T>{
    const result=await request
    if(!result.response?.ok&&Check(WorkErrorSchema,result.error))throw new AutomationFailure(result.response?.status??0,result.error)
    return read<T>(result,schema)
  }
  const work:AutomationCatalogApi={
    users(token,workspaceId,signal,cursor){return workRead(listMembers({...workOptions(token,signal),path:{workspaceId},query:{limit:20,cursor}}),MembersViewSchema)},
    operations(token,workspaceId,signal){
      return workRead(client.get({...workOptions(token,signal),url:"/api/mud/v1/automation-assets/operations",security:[{type:"http",scheme:"bearer"}],query:{workspaceId}}),WorkOperationsSchema)
    },
  }
  const assets:AutomationApi={
    operations(token,workspaceId,signal){return workRead(listTemplateOperations({...workOptions(token,signal),query:{workspaceId}}),CatalogSchema)},
    list(token,workspaceId,signal){return workRead(listAutomationAssets({...workOptions(token,signal),query:{workspaceId}}),AutomationListSchema)},
    save(token,body,signal){return workRead(saveAutomationDraft({...workOptions(token,signal),body}),AutomationAssetSchema)},
    publish(token,body,signal){return workRead(publishAutomationAsset({...workOptions(token,signal),body}),AutomationAssetSchema)},
    share(token,body,signal){return workRead(shareAutomationAsset({...workOptions(token,signal),body}),AutomationAssetSchema)},
    preview(token,body,signal){return workRead(previewAutomationFork({...workOptions(token,signal),body}),AutomationForkPreviewSchema)},
    fork(token,body,signal){return workRead(forkAutomationAsset({...workOptions(token,signal),body}),AutomationAssetSchema)},
  };
  return {
    assets,
    execution:createExecutionApi(baseUrl),
    work,
    createWecomExit(token, terminalId, input, signal) {
      return wecomExitRequest(token, terminalId, signal, undefined, undefined, input);
    },
    getWecomExit(token, terminalId, operationId, signal) {
      return wecomExitRequest(token, terminalId, signal, operationId);
    },
    confirmWecomExit(token, terminalId, operationId, evidenceDigest, signal) {
      return wecomExitRequest(token, terminalId, signal, operationId, "confirm", { evidenceDigest });
    },
    cancelWecomExit(token, terminalId, operationId, signal) {
      return wecomExitRequest(token, terminalId, signal, operationId, "cancel", {});
    },
    async getWecomInstallRecoverySource(token, id, clientRequestId, signal) {
      return read<GetWecomInstallRecoverySourceResponse>(
        await getWecomInstallRecoverySource({
          client,
          auth: token,
          path: { id },
          query: { clientRequestId },
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallRecoverySourceViewSchema,
      );
    },
    async createWecomInstallRecovery(token, id, body, signal) {
      return read<CreateWecomInstallRecoveryResponse>(
        await createWecomInstallRecovery({
          client,
          auth: token,
          path: { id },
          body,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallRecoveryViewSchema,
      );
    },
    async getWecomInstallRecovery(token, id, signal) {
      return read<GetWecomInstallRecoveryResponse>(
        await getWecomInstallRecovery({
          client,
          auth: token,
          path: { id },
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallRecoveryViewSchema,
      );
    },
    async completeWecomInstallRecovery(token, id, body, signal) {
      return read<CompleteWecomInstallRecoveryResponse>(
        await completeWecomInstallRecovery({
          client,
          auth: token,
          path: { id },
          body,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallRecoveryViewSchema,
      );
    },
    async createNameContext(token, input, signal) {
      return read<CreateNameContextResponse>(
        await createNameContext({
          client,
          auth: token,
          ...input,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        NameContextViewSchema,
      );
    },
    async getNameContext(token, input, signal) {
      return read<GetNameContextResponse>(
        await getNameContext({
          client,
          auth: token,
          ...input,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        NameContextViewSchema,
      );
    },
    async completeNameContext(token, input, signal) {
      return read<CompleteNameContextResponse>(
        await completeNameContext({
          client,
          auth: token,
          ...input,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        NameContextViewSchema,
      );
    },
    async getBoundNameComponentConfig(token, input, signal) {
      return read<GetBoundNameComponentConfigResponse>(
        await getBoundNameComponentConfig({
          client,
          auth: token,
          ...input,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        BoundNameComponentConfigSchema,
      );
    },
    async getTerminalBindingNameConfig(token, terminalId, operationId, signal) {
      return read<GetTerminalBindingNameConfigResponse>(
        await getTerminalBindingNameConfig({
          client, auth: token, path: {id: terminalId, operationId},
          cache: "no-store", credentials: "same-origin", signal: requestSignal(signal),
        }),
        TerminalBindingNameConfigSchema,
      );
    },
    async listAccounts(token, cursor, signal) {
      return read<ListAccountsResponse>(
        await listAccounts({
          client, auth: token, query: cursor ? { cursor } : undefined,
          cache: "no-store", signal: requestSignal(signal),
        }),
        AccountPageSchema,
      );
    },
    async prepareWorkAccountNames(token, accountIds, signal) {
      const result = await getWorkAccountNameConfig({
        client, auth: token, body: { pageKey: "accounts", accountIds }, cache: "no-store",
        credentials: "same-origin", signal: requestSignal(signal),
        headers: { "x-maia-name-preparation": "1" },
      });
      return result.response?.status === 204;
    },
    async getWorkAccountNameConfig(token, body, signal) {
      const pathSuffix = globalThis.location?.pathname.match(/^\/workspaces\/\d+\/tasks(\/(?:create(?:\/\d+)?|\d+))$/)?.[1];
      if (body.pageKey === "tasks" && pathSuffix) body = { ...body, ...{ pathSuffix } };
      return read<GetWorkAccountNameConfigResponses[200]>(
        await getWorkAccountNameConfig({
          client, auth: token, body, cache: "no-store",
          credentials: "same-origin", signal: requestSignal(signal),
        }),
        WorkAccountNameConfigSchema,
      );
    },
    async getAccountReadiness(token, accountId, signal) {
      return read<GetAccountReadinessResponse>(
        await getAccountReadiness({
          client, auth: token, path: { accountId }, cache: "no-store",
          signal: requestSignal(signal),
        }),
        AccountReadinessViewSchema,
      );
    },
    async getNameComponentConfig(token, input, signal) {
      return read<GetNameComponentConfigResponse>(
        await getNameComponentConfig({
          client,
          auth: token,
          ...input,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        NameComponentConfigSchema,
      );
    },
    async createWecomInstallOperation(token, workspaceId, body, signal) {
      return read<CreateWecomInstallOperationResponse>(
        await createWecomInstallOperation({
          client,
          auth: token,
          path: { workspaceId },
          body,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallViewSchema,
      );
    },
    async getWecomInstallOperation(token, id, signal) {
      return read<GetWecomInstallOperationResponse>(
        await getWecomInstallOperation({
          client,
          auth: token,
          path: { id },
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallViewSchema,
      );
    },
    async completeWecomInstallOperation(token, id, body, signal) {
      return read<CompleteWecomInstallOperationResponse>(
        await completeWecomInstallOperation({
          client,
          auth: token,
          path: { id },
          body,
          cache: "no-store",
          credentials: "same-origin",
          signal: requestSignal(signal),
        }),
        InstallViewSchema,
      );
    },
    async listChannelAppInstances(token, workspaceId, cursor, signal) {
      return read<ListChannelAppInstancesResponse>(
        await listChannelAppInstances({
          client,
          headers: { "X-Maia-Wecom-Binding": "1", "x-maia-wecom-display": "1" },
          auth: token,
          path: { workspaceId },
          query: { cursor },
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        ChannelInstancesViewSchema,
      );
    },
    async getChannelAppInstance(token, workspaceId, instanceId, signal) {
      return read<GetChannelAppInstanceResponse>(
        await getChannelAppInstance({
          client,
          headers: { "X-Maia-Wecom-Binding": "1", "x-maia-wecom-display": "1" },
          auth: token,
          path: { workspaceId, instanceId },
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        ChannelInstanceViewSchema,
      );
    },
    async listContacts(token, id, cursor, signal, departmentId) {
      return read<ListContactsResponse>(
        await listContacts({
          client,
          headers: { "X-Maia-Wecom-Binding": "1" },
          auth: token,
          path: { id },
          query: { cursor, limit: 20, departmentId },
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        ContactPageSchema,
      );
    },
    async listContactDepartments(token, id, cursor, signal) {
      return read<ListContactDepartmentsResponse>(
        await listContactDepartments({
          client, auth: token, path: { id }, query: { cursor, limit: 50 },
          cache: "no-store", signal: requestSignal(signal),
        }),
        ContactDepartmentPageSchema,
      );
    },
    async requestContactSync(token, id, body, signal) {
      return read<RequestContactSyncResponse>(
        await requestContactSync({
          client,
          auth: token,
          path: { id },
          body,
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        SyncViewSchema,
      );
    },
    async getContactSync(token, id, syncId, signal) {
      return read<GetContactSyncResponse>(
        await getContactSync({
          client,
          auth: token,
          path: { id, syncId },
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        SyncViewSchema,
      );
    },
    async session(token) {
      return read<GetSessionResponse>(
        await getSession({
          client,
          auth: token,
          redirect: "error",
          mode: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
        SessionViewSchema,
      );
    },
    async members(token, workspaceId) {
      return read<ListMembersResponse>(
        await listMembers({
          client,
          auth: token,
          path: { workspaceId },
          query: { limit: 20 },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
        MembersViewSchema,
      );
    },
    async downloadTerminalInstaller(token, signal, onProgress) {
      const deadline = createInstallerDeadline(signal);
      deadline.reset();
      try {
        const result = await downloadTerminalInstaller({
          client,
          auth: token,
          body: {},
          cache: "no-store",
          parseAs: "stream",
          signal: deadline.signal,
        });
        deadline.signal.throwIfAborted();
        return await readInstaller(requireOk(result, TerminalErrorViewSchema), deadline, onProgress);
      } catch (error) {
        deadline.signal.throwIfAborted();
        throw error;
      } finally {
        deadline.close();
      }
    },
    async listTerminals(token, cursor, signal) {
      const started = Date.now();
      const response = await listTerminals({
        client,
        auth: token,
        query: { limit: 20, cursor },
        headers: terminalReadHeaders,
        cache: "no-store",
        signal: requestSignal(signal),
      });
      const page = read<ListTerminalsResponse>(response, TerminalPageSchema, TerminalErrorViewSchema);
      for (const row of page.items) recordLoginTime(row, response.response?.headers.get("date") ?? null, started);
      return page;
    },
    getTerminalSharing(token, terminalId, signal) {
      return workRead(getTerminalSharing({...workOptions(token,signal),path:{terminalId}}), TerminalSharingSchema);
    },
    setTerminalSharing(token, terminalId, body, signal) {
      return workRead(setTerminalSharing({...workOptions(token,signal),path:{terminalId},body}), TerminalSharingSchema);
    },
    async getTerminal(token, terminalId, signal) {
      const started = Date.now();
      const response = await getTerminal({
        client,
        auth: token,
        path: { terminalId },
        headers: terminalReadHeaders,
        cache: "no-store",
        signal: requestSignal(signal),
      });
      const detail = read<GetTerminalResponse>(response, TerminalViewSchema, TerminalErrorViewSchema);
      recordLoginTime(detail, response.response?.headers.get("date") ?? null, started);
      if (detail.terminalId !== terminalId) throw new ApiFailure(0);
      return detail;
    },
    async renameTerminal(token, terminalId, displayName, signal) {
      return read<RenameTerminalResponse>(
        await renameTerminal({
          client, auth: token, path: { terminalId }, body: { displayName },
          cache: "no-store", signal: requestSignal(signal),
        }),
        TerminalRenameViewSchema,
        TerminalErrorViewSchema,
      );
    },
    async changeTerminalAccess(token, terminalId, body, signal) {
      return read<ChangeTerminalAccessResponse>(
        await changeTerminalAccess({
          client,
          auth: token,
          path: { terminalId },
          body,
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        TerminalAccessViewSchema,
        TerminalErrorViewSchema,
      );
    },
    async unbindTerminalBinding(token, terminalId, body, signal) {
      const response = requireOk(await unbindTerminalAccount({
        client, auth: token, path: { terminalId }, body,
        cache: "no-store", signal: requestSignal(signal),
      }), TerminalErrorViewSchema);
      if (response.status !== 204) throw new ApiFailure(0);
      return true;
    },
    async checkTerminalBindingExit(token, terminalId, instanceId, signal, operationId) {
      return read<CheckTerminalBindingExitResponse>(await checkTerminalBindingExit({
        client, auth: token, path: { terminalId }, body: { instanceId, ...(operationId ? { operationId } : {}) },
        cache: "no-store", signal: requestSignal(signal),
      }), BindingExitCheckViewSchema);
    },
    async issueTerminalBindingOperation(token, terminalId, instanceId, signal, exitConfirmation, relogin) {
      const body = { instanceId, ...(exitConfirmation && { exitConfirmation }), ...(relogin && { relogin }) };
      return read<IssueTerminalBindingOperationResponse>(
        await issueTerminalBindingOperation({
          client,
          auth: token,
          headers: bindingPreparationHeaders,
          path: { terminalId },
          body,
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        BindingOperationViewSchema,
      );
    },
    async getTerminalBindingOperation(token, terminalId, operationId, signal) {
      return read<IssueTerminalBindingOperationResponse>(
        await getTerminalBindingOperation({
          client,
          auth: token,
          headers: bindingPreparationHeaders,
          path: { terminalId, operationId },
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        BindingOperationViewSchema,
      );
    },
    async cancelTerminalBindingOperation(
      token,
      terminalId,
      operationId,
      signal,
    ) {
      return read<IssueTerminalBindingOperationResponse>(
        await cancelTerminalBindingOperation({
          client,
          auth: token,
          headers: bindingPreparationHeaders,
          path: { terminalId, operationId },
          body: {},
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        BindingOperationViewSchema,
      );
    },
    async startTerminalBindingPage(bindingCode, signal) {
      return read<StartTerminalBindingPageResponse>(
        await startTerminalBindingPage({
          client,
          body: { bindingCode },
          credentials: "include",
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        BindingPageStartViewSchema,
      );
    },
    async completeTerminalBindingPage(body, signal) {
      return read<CompleteTerminalBindingPageResponse>(
        await completeTerminalBindingPage({
          client,
          body,
          credentials: "include",
          cache: "no-store",
          signal: requestSignal(signal),
        }),
        BindingPageCompleteViewSchema,
      );
    },
    async confirmComponentInteraction(body,csrfToken,signal){
      return read<ConfirmComponentInteractionResponse>(await confirmComponentInteraction({
        client,body,headers:{...wecomPageHeader().headers,"X-Maia-CSRF":csrfToken},credentials:"include",cache:"no-store",signal:requestSignal(signal),
      }),ComponentInteractionResultSchema);
    },
    async invokeTemplateOperation(body,csrfToken,signal){
      return read<InvokeTemplateOperationResponse>(await invokeTemplateOperation({
        client,body,headers:{...wecomPageHeader().headers,"X-Maia-CSRF":csrfToken},credentials:"include",cache:"no-store",signal:requestSignal(signal),
      }),InvocationResultSchema);
    },
    async getWecomTaskExecution(body, signal) {
      const result = await getWecomTaskExecution({
        client, body, headers: {
          ...wecomPageHeader(true).headers,
          ...(Date.now() < observeUntil ? { "X-Maia-H5-Rendered": renderedH5() } : {}),
        }, credentials: "include", cache: "no-store", signal: requestSignal(signal, CURRENT_EXECUTION_TIMEOUT_MS),
      });
      observeUntil = result.response?.headers.get("X-Maia-H5-Observe") === "1" ? Date.now() + 30000 : 0;
      const value = read<GetWecomTaskExecutionResponse>(result, WecomTaskExecutionViewSchema);
      trackWorkbenchContext(value.currentBinding ?? value.currentTask, result.response);
      return value;
    },
    async getWecomAccountProfile(body, signal) {
      const result = await getWecomAccountProfile({
        client, body, ...wecomPageHeader(true), credentials: "include", cache: "no-store", signal: requestSignal(signal),
      });
      const value = read<GetWecomAccountProfileResponse>(result, WecomAccountProfileViewSchema);
      trackWorkbenchContext(value, result.response);
      return value;
    },
    async launchWecomTaskStep(body, signal) {
      return read<LaunchWecomTaskStepResponse>(await launchWecomTaskStep({
        client, body, ...wecomPageHeader(), credentials: "include", cache: "no-store", signal: requestSignal(signal),
      }), WecomTaskStepViewSchema);
    },
    async confirmWecomTaskStep(body, signal) {
      return read<ConfirmWecomTaskStepResponse>(await confirmWecomTaskStep({
        client, body, credentials: "include", cache: "no-store", signal: requestSignal(signal),
      }), WecomTaskStepConfirmViewSchema);
    },
    async startWecomAccountAuthorization(signal, body = {}) {
      return read<StartWecomAccountAuthorizationResponse>(await startWecomAccountAuthorization({
        client, body, credentials: "include", cache: "no-store", signal: requestSignal(signal),
      }), WecomAccountAuthorizeViewSchema);
    },
    async completeWecomAccountAuthorization(body, signal) {
      const result = await completeWecomAccountAuthorization({
        client, body, ...wecomPageHeader(true), credentials: "include", cache: "no-store", signal: requestSignal(signal),
      });
      const value = read<CompleteWecomAccountAuthorizationResponse>(result, WecomAccountCompleteViewSchema);
      trackWorkbenchContext(value.account, result.response);
      return value;
    },
    async getWecomAccountStatus(context, signal, openTrialChat, handoff) {
      return read<GetWecomAccountStatusResponse>(await getWecomAccountStatus({
        client, body: { context, ...(openTrialChat && { openTrialChat }),
          ...(handoff && { taskId: handoff.taskId,
            ...(handoff.receipt && { handoffReceipt: handoff.receipt }) }) },
        credentials: "include", cache: "no-store", signal: requestSignal(signal),
      }), WecomAccountStatusViewSchema);
    },
    async bindWecomAccount(context, bindingCode, signal) {
      return read<BindWecomAccountResponse>(await bindWecomAccount({
        client, body: { context, bindingCode }, ...wecomPageHeader(), credentials: "include", cache: "no-store", signal: requestSignal(signal),
      }), WecomAccountBindViewSchema);
    },
    async logout(input, signal) {
      read(
        await logout({
          client,
          credentials: "same-origin",
          body: input,
          signal: signal ?? AbortSignal.timeout(LOGOUT_TIMEOUT_MS),
        }),
        LogoutViewSchema,
      );
    },
  };
}
