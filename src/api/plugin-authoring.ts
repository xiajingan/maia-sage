import type {
  CreatePluginActionDraftData,
  CreatePluginResourceDraftData,
  ListPluginActionVersionsResponse,
  ListPluginResourceVersionsResponse,
  ListPluginActionVersionsError,
  GetPluginResourcePreviewResponse,
} from "maia-mud-client";
import { ApiFailure } from "../auth/session";

export type PluginDefinitionScope = {
  workspaceId: string;
  pluginId: string;
  version: number;
};
export type PluginDefinitionVersion = {
  id: string;
  version: number;
  editRevision: number;
  name: string;
  state: "draft" | "published";
  canManage: boolean;
};
export type PluginDefinitionPage<View> = {
  items: View[];
  nextCursor: string | null;
};
export interface PluginDefinitionApi<
  Definition,
  View extends PluginDefinitionVersion,
> {
  list(
    token: string,
    scope: PluginDefinitionScope,
    cursor: string | undefined,
    signal: AbortSignal,
  ): Promise<PluginDefinitionPage<View>>;
  create(
    token: string,
    scope: PluginDefinitionScope,
    definition: Definition,
    signal: AbortSignal,
  ): Promise<View>;
  update(
    token: string,
    scope: PluginDefinitionScope,
    id: string,
    version: number,
    editRevision: number,
    definition: Definition,
    signal: AbortSignal,
  ): Promise<View>;
  fork(
    token: string,
    scope: PluginDefinitionScope,
    id: string,
    version: number,
    signal: AbortSignal,
  ): Promise<View>;
  publish(
    token: string,
    scope: PluginDefinitionScope,
    id: string,
    version: number,
    editRevision: number,
    signal: AbortSignal,
  ): Promise<View>;
}
export type ActionDraft = CreatePluginActionDraftData["body"]["definition"];
export type ActionVersion = ListPluginActionVersionsResponse["items"][number];
export type ResourceDraft = CreatePluginResourceDraftData["body"]["definition"];
export type ResourceVersion =
  ListPluginResourceVersionsResponse["items"][number];
export type PluginDefinitionIssue = NonNullable<
  ListPluginActionVersionsError["issues"]
>[number];
export interface PluginAuthoringApi {
  actions: PluginDefinitionApi<ActionDraft, ActionVersion>;
  resources: PluginDefinitionApi<ResourceDraft, ResourceVersion>;
  previewResource(
    token: string,
    scope: PluginDefinitionScope,
    id: string,
    version: number,
    signal: AbortSignal,
  ): Promise<GetPluginResourcePreviewResponse>;
}
export class PluginDefinitionFailure extends ApiFailure {
  constructor(
    status: number,
    requestId: string,
    recovery: string,
    code: string,
    readonly issues: PluginDefinitionIssue[],
  ) {
    super(status, requestId, recovery, code);
  }
}
