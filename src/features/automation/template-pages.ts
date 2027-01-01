import type { Template } from "../../api/automation";

// Host membership never changes the relative order of the page.
export function pageComponents<T extends { id: string }>(components: T[], ids?: string[]): T[] {
  if (!ids) return components;
  const selected = new Set(ids);
  const items = components.filter(item => selected.has(item.id));
  return selected.size === ids.length && items.length === ids.length ? items : components;
}
export function moveComponent(template: Template, from: number, to: number) {
  const items = template.components;
  const item = items[from];
  if (!item || !items[to] || from === to) return;
  items.splice(from, 1);
  items.splice(to, 0, item);
  for (const key of ["workbenchOrder", "sidebarOrder"] as const)
    if (template[key]) template[key] = pageComponents(items, template[key]).map(c => c.id);
}
type Rule = "workbenchOrder" | "sidebarOrder" | "targetOnly" | "requireFilled";
export function membership(template: Template, key: Rule, id: string, include: boolean) {
  const host = key === "workbenchOrder" || key === "sidebarOrder";
  const values = template.components.map(c => c.id)
    .filter(item => item === id ? include : (template[key]?.includes(item) ?? host));
  if (values.length === (host ? template.components.length : 0)) delete template[key];
  else template[key] = values;
}
