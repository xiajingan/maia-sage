import type * as Client from "maia-mud-client";
import { ApiFailure } from "../auth/session";
type Command<Data extends { body: unknown }, Result> = (
  token: string,
  pluginId: string,
  body: Data["body"],
  signal: AbortSignal,
) => Promise<Result>;
export interface WorkApi {
  setAccess: Command<
    Client.SetWorkPluginAccessData,
    Client.SetWorkPluginAccessResponse
  >;
  reconcileSync: Command<
    Client.ReconcilePluginSyncData,
    Client.ReconcilePluginSyncResponse
  >;
  readiness(
    token: string,
    pluginId: string,
    query: Client.GetWorkPluginReadinessData["query"],
    signal: AbortSignal,
  ): Promise<Client.GetWorkPluginReadinessResponse>;
  sync(
    token: string,
    pluginId: string,
    query: Client.ListPluginSyncData["query"],
    signal: AbortSignal,
  ): Promise<Client.ListPluginSyncResponse>;
  users(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
    cursor?: string,
  ): Promise<Client.ListMembersResponse>;
  create(
    token: string,
    body: Client.CreateWorkPluginData["body"],
    signal: AbortSignal,
  ): Promise<Client.CreateWorkPluginResponse>;
  members(
    token: string,
    query: Client.ListWorkMembersData["query"],
    signal: AbortSignal,
  ): Promise<Client.ListWorkMembersResponse>;
  list(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
    cursor?: string,
  ): Promise<Client.ListWorkPluginsResponse>;
  operations(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
    instanceId?: string,
  ): Promise<Client.ListWorkOperationsResponse>;
  detail(
    token: string,
    workspaceId: string,
    pluginId: string,
    signal: AbortSignal,
    version?: number,
  ): Promise<Client.GetWorkPluginResponse>;
  history(
    token: string,
    workspaceId: string,
    pluginId: string,
    signal: AbortSignal,
    cursor?: string,
  ): Promise<Client.ListWorkHistoryResponse>;
  saveAction: Command<Client.SaveWorkActionData, Client.SaveWorkActionResponse>;
  saveResource: Command<
    Client.SaveWorkResourceData,
    Client.SaveWorkResourceResponse
  >;
  publishAction?: Command<Client.PublishWorkActionData, Client.PublishWorkActionResponse>;
  publish: Command<
    Client.PublishWorkMemberData,
    Client.PublishWorkMemberResponse
  >;
  discard: Command<
    Client.DiscardWorkDraftData,
    Client.DiscardWorkDraftResponse
  >;
  restore: Command<
    Client.RestoreWorkMemberData,
    Client.RestoreWorkMemberResponse
  >;
}
export class WorkFailure extends ApiFailure {
  constructor(status: number, error: Client.SaveWorkActionError) {
    super(status, error.requestId, error.recovery, error.code);
    this.issues = error.issues ?? [];
    this.fields =
      error.issues?.map((issue) =>
        [issue.stepId, issue.field].filter(Boolean).join(" · "),
      ) ?? [];
  }
  readonly issues: NonNullable<Client.SaveWorkActionError["issues"]>;
  readonly fields: string[];
}
