import type { SetWorkPluginAccessData } from "maia-mud-client";
export type Target = { kind: "tree" | "workspace" | "user"; id: string };
type Grants = SetWorkPluginAccessData["body"]["grants"];
export function readGrants(targets: Target[]): Grants | undefined {
  const result: Grants = [];
  const seen = new Set<string>();
  for (const { kind, id } of targets) {
    if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n)
      return;
    const key = (kind === "user" ? "u" : "w") + id;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(
      kind === "user"
        ? { userId: id, includeDescendants: false }
        : { workspaceId: id, includeDescendants: kind === "tree" },
    );
  }
  return result;
}
export function targetsFor(grants: Grants): Target[] {
  return grants.map((item) =>
    "userId" in item
      ? { kind: "user", id: item.userId }
      : {
          kind: item.includeDescendants ? "tree" : "workspace",
          id: item.workspaceId,
        },
  );
}
