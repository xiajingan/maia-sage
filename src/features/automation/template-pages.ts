import type { Template } from "../../api/automation";

// Components are shared. Only a deliberate sidebar reordering overrides workbench order.
export function pageComponents<T extends { id: string }>(
  components: T[],
  sidebarOrder?: string[],
): T[] {
  if (!sidebarOrder) return components;
  const byId = new Map(components.map((item) => [item.id, item]));
  const sorted: T[] = [];
  for (const id of sidebarOrder) {
    const item = byId.get(id);
    if (!item) return components;
    sorted.push(item);
    byId.delete(id);
  }
  return sorted;
}

export function setSidebarOrder(
  template: Template,
  items: Template["components"],
) {
  if (items.length === template.components.length && items.every((item, i) => item.id === template.components[i]?.id)) {
    delete template.sidebarOrder;
  } else {
    template.sidebarOrder = items.map((item) => item.id);
  }
}

export function moveComponent(
  template: Template,
  sidebar: boolean,
  from: number,
  to: number,
) {
  const items = sidebar
    ? pageComponents(template.components, template.sidebarOrder).slice()
    : pageComponents(template.components, template.workbenchOrder);
  const item = items[from];
  if (!item || !items[to] || from === to) return;
  items.splice(from, 1);
  items.splice(to, 0, item);
  if (sidebar) setSidebarOrder(template, items);
  else if (template.workbenchOrder) template.workbenchOrder = items.map(c => c.id);
}
