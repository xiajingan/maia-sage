import type * as Client from "maia-mud-client";
import { ApiFailure } from "../auth/session";
export interface AutomationCatalogApi {
  users(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
    cursor?: string,
  ): Promise<Client.ListMembersResponse>;
  operations(
    token: string,
    workspaceId: string,
    signal: AbortSignal,
    instanceId?: string,
  ): Promise<Client.ListWorkOperationsResponse>;
}
export class AutomationFailure extends ApiFailure {
  constructor(status: number, error: Client.SaveAutomationDraftError) {
    super(status, error.requestId, error.recovery, error.code);
    this.issues = error.issues ?? [];
    this.fields =
      error.issues?.map((issue) =>
        [issue.stepId, issue.field].filter(Boolean).join(" · "),
      ) ?? [];
  }
  readonly issues: NonNullable<Client.SaveAutomationDraftError["issues"]>;
  readonly fields: string[];
}
