import {TaskSdkFailure} from "../src/features/tasks/task-sdk-failure";
import {expect,it,vi} from "vitest";
import {followupPage} from "../src/features/tasks/followup-page";
import {focusedItems} from "../src/features/tasks/page-focus";

type Form=Parameters<ReturnType<typeof followupPage>["receive"]>[0];
const view:Form={
  taskId:"11",executionId:"12",mode:"manual",recipientRef:"a",recipient:"甲",name:"跟进",
  viewRevision:3,recordRevision:0,enabled:true,csrfToken:"a".repeat(64),values:{},
  focusPageId:"p1",focusToken:"b".repeat(64),
  components:[
    {type:"contact",id:"contact",label:"开聊",version:1},
    {type:"input",id:"notes",label:"记录",version:1},
    {type:"input",id:"private",label:"本地",version:1},
    {type:"button",action:"next",id:"more",label:"继续",version:1},
    {type:"button",action:"invoke",id:"submit",label:"提交",version:1},
    {type:"info",id:"end",field:"task_name",label:"已提交",version:1},
  ],
  focusPages:[
    {id:"p1",componentIds:["contact"],advance:[{componentId:"contact",on:"success"}]},
    {id:"p2",componentIds:["notes","private","more"],advance:[{componentId:"more",on:"click"}]},
    {id:"p3",componentIds:["submit"],advance:[{componentId:"submit",on:"success"}]},
    {id:"p4",componentIds:["end"],advance:[]},
  ],
  buttons:[{button:"submit",completes:true,sources:["notes.value"]}],
};
const grant={corpId:"corp",agentId:"agent",nonceStr:"nonce",timestamp:1,
  corpSignature:"signature",agentSignature:"signature",expiresAt:Date.now()+60000};
it.each([true,false])("同一执行从两端开聊，按引用交接，恢复和提交 sidebar=%s",async sidebar=>{
  const confirm=vi.fn(async()=>({accepted:true as const}));
  const invoke=vi.fn(async()=>({receipt:"followup.submitted" as const,recordRevision:1}));
  const p=followupPage("session",invoke,{sidebar,apply:async(_a,_b,_c,_d,send)=>send()},vi.fn(),vi.fn(),confirm);
  p.receive(view,grant);
  await p.activate("contact");
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({componentId:"contact",fromPageId:"p1",result:"success"}),view.focusToken,expect.anything());
  p.receive({...view,focusPageId:"p2"});
  p.fields.value.set("notes","甲的跟进");
  p.fields.value.set("private","仅本地");
  await p.activate("more");
  expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({values:{"notes.value":"甲的跟进"},result:"click"}),view.focusToken,expect.anything());
  p.clear();
  p.receive({...view,focusPageId:"p3",focusValues:{"notes.value":"甲的跟进"}});
  expect(focusedItems(p.form.value!).map(c=>c.id)).toEqual(["submit"]);
  await p.activate("submit");
  expect(invoke).toHaveBeenCalledWith(expect.objectContaining({values:{notes:{value:"甲的跟进"}}}),view.csrfToken,expect.anything());
  expect(focusedItems(p.form.value!).map(c=>c.id)).toEqual(["end"]);
  p.receive({...view,executionId:"13",recipient:"乙"});
  expect(p.fields.value.size).toBe(0);
  expect(focusedItems(p.form.value!).map(c=>c.id)).toEqual(["contact"]);
});

it.each(["click","success"] as const)("开聊拒绝与手动重试使用原页事件 %s",async on=>{
  const confirm=vi.fn(async()=>({accepted:true as const}));
  let count=0;
  const p=followupPage("session",undefined,{sidebar:false,apply:async(_a,_b,_c,_d,send)=>{
    send();
    if(++count===1) throw new TaskSdkFailure("未打开",true);
  }},vi.fn(),vi.fn(),confirm);
  const start=structuredClone(view);
  start.focusPages![0]!.advance[0]!.on=on;
  p.receive(start,grant);
  await p.activate("contact");
  if(on==="click"){
    expect(confirm).toHaveBeenCalledTimes(1);
    p.receive({...start,focusPageId:"p2"});
    await p.retry.value!.run();
    p.receive(start,grant);
    expect(p.form.value?.focusPageId).toBe("p2");
  } else {
    expect(confirm).not.toHaveBeenCalled();
    expect(p.form.value?.focusPageId).toBe("p1");
    await p.activate("contact");
  }
  expect(count).toBe(2);
  expect(confirm).toHaveBeenCalledTimes(1);
});
it("另一入口前进时丢弃未同步内容并恢复后页引用",()=>{
  const p=followupPage("session",undefined,{sidebar:true,apply:vi.fn()},vi.fn(),vi.fn(),vi.fn());
  p.receive({...view,focusPageId:"p2"});
  p.fields.value.set("private","仅本地");
  p.edit();
  p.receive({...view,focusPageId:"p3",recordRevision:1,focusValues:{"notes.value":"已冻结"}});
  expect([...p.fields.value]).toEqual([["notes","已冻结"]]);
  expect(p.conflict.value).toBe(false);
});
