import type { TaskExecutionApi } from "../../api/mud";

type Snapshot = Awaited<ReturnType<TaskExecutionApi["getWecomTaskExecution"]>>;
type View = NonNullable<Snapshot["currentForm"] | Snapshot["currentTask"]>;
type Fields = Map<string, string | boolean>;
type Confirm = TaskExecutionApi["confirmComponentInteraction"];

export function currentPage(view:View) {
  return view.focusPages?.find(p=>p.id===view.focusPageId);
}
export function focusedItems(view:View) {
  const controls = new Map(view.components?.map(c=>[c.id,c]));
  return currentPage(view)?.componentIds.flatMap(id=>controls.get(id) ?? []) ?? [];
}
export function trigger(view:View, id:string) {
  return currentPage(view)?.advance.find(row=>row.componentId===id)?.on;
}
export function nextPage<T extends View>(view:T, id:string):T {
  const pages=view.focusPages;
  if(!pages || !trigger(view,id)) return view;
  const next=pages[pages.findIndex(p=>p.id===view.focusPageId)+1];
  return next ? {...view,focusPageId:next.id} : view;
}
export function applyCarried(view:View,fields:Fields) {
  for (const [ref,value] of Object.entries(view.focusValues ?? {})) {
    const [id] = ref.split(".");
    if(id) fields.set(id,value);
  }
}
export async function advance(context:string,confirm:Confirm|undefined,view:View,componentId:string,
  fields:Fields,signal:AbortSignal) {
  const page=currentPage(view);
  const on=trigger(view,componentId);
  if(!page || !on) return;
  if(!confirm || !view.focusToken) throw Error("缺少页面凭据");
  const values:Record<string,string|boolean> = Object.create(null);
  // Collect only current controls mapped by a later operation. Never transfer
  // an entire local form or echo fields received from a previous page.
  if("buttons" in view) {
    const later = new Set(view.focusPages?.slice(view.focusPages.indexOf(page)+1).flatMap(p=>p.componentIds));
    for(const b of view.buttons) if(later.has(b.button)) for(const ref of b.sources) {
      const [id,field]=ref.split(".");
      if(!id || !page.componentIds.includes(id) || !["value","checked"].includes(field ?? "")) continue;
      values[ref]=fields.get(id) ?? (field==="checked"?false:"");
    }
  }
  const response=await confirm({context, executionId:view.executionId, viewRevision:view.viewRevision,
    fromPageId:page.id, componentId, result:on, values},view.focusToken,signal);
  if(!response.accepted) throw Error("页面请求未确认");
}
