import type * as Client from "maia-mud-client";
export type Asset = Client.ListAutomationAssetsResponse["items"][number];
export type Definition = Asset["definition"];
export type Template = Extract<Definition, { components: unknown }>;
export type ForkPreview = Client.PreviewAutomationForkResponse;
type Command<T extends { body: unknown }, R = Asset> = (
  token: string,
  body: T["body"],
  signal: AbortSignal,
) => Promise<R>;
export interface AutomationApi {
  list(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
  ): Promise<Client.ListAutomationAssetsResponse>;
  save: Command<Client.SaveAutomationDraftData>;
  publish: Command<Client.PublishAutomationAssetData>;
  share: Command<Client.ShareAutomationAssetData>;
  preview: Command<Client.PreviewAutomationForkData, ForkPreview>;
  fork: Command<Client.ForkAutomationAssetData>;
}
