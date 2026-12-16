import { readFileSync as readFile, writeFileSync } from "node:fs";
import QRCode from "qrcode";
const readFileSync = (path, encoding) => readFile(path, encoding).replaceAll("\r\n", "\n");
const root = new URL("../", import.meta.url);
const tokens = readFileSync(new URL("src/styles/tokens.css", root), "utf8");
const css = readFileSync(new URL("src/styles/workspace.css", root), "utf8");
const brand = '<span class="brand" lang="en"><i class="brand-mark" aria-hidden="true"></i>Maia</span>';
const sidebar = (active) => '<aside class="workspace-sidebar"><div class="workspace-context">林青的个人空间</div><nav class="workspace-nav" aria-label="工作空间">' +
  [["personal-workspace.html", "空间概览"], ["terminals.html", "终端"], ["accounts.html", "账号"], ["wecom-onboarding.html", "工作环境"], ["fixed-tasks.html", "任务"], ["plugins.html", "工作插件"]]
    .map(([href, label], index) => '<a href="' + href + '"' + (index === active ? ' aria-current="page"' : '') + '>' + label + '</a>')
    .join("") + '</nav></aside>';
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maia 个人工作空间 · 交互原型</title><style>/* Generated from src/styles: pnpm prototype */\n${tokens}\n${css}</style></head><body>
<a class="skip" href="#main">跳到主要内容</a><header class="topbar"><div class="topbar-inner">${brand}<button id="logout">退出登录</button></div></header>
<main id="main" tabindex="-1"><label>预览状态 <select id="state"><option value="ready">正常</option><option value="empty">空</option><option value="loading">加载</option><option value="error">错误</option><option value="degraded">降级</option><option value="forbidden">无权</option><option value="signed-out">未登录</option><option value="connecting">连接中</option><option value="logout-pending">退出核实中</option><option value="logout-unknown">退出待核实</option></select></label><p class="footnote">原型使用示例账号，仅预览界面；真实登录请打开 Sage。</p><div id="view"></div></main>
<script>
const selector=document.getElementById('state'),view=document.getElementById('view');
function intro(s) {
  return '<header class="page-header"><div class="page-header-row"><div class="page-heading"><h1 class="accessible-heading">空间概览</h1></div><div class="page-actions"><button data-refresh '+(s==='loading'?'disabled':'')+'>'+(s==='degraded'?'重新读取成员':'刷新成员')+'</button></div></div></header>';
}
const heading='<div class="panel-heading"><h2 id="members-title">空间成员</h2></div>';
function render(){let s=selector.value;document.getElementById('logout').hidden=!['ready','empty','loading','degraded','error'].includes(s);let content='';if(s==='ready')content='<div class="table-scroll"><table aria-labelledby="members-title"><thead><tr><th scope="col">成员</th><th scope="col">角色</th></tr></thead><tbody><tr><th scope="row"><span class="member-name">lin</span><span class="self">本人</span></th><td>管理者</td></tr></tbody></table></div>';if(s==='empty')content='<div class="notice"><h3>暂未读取到成员</h3><p>可刷新成员以再次核对。</p></div>';if(s==='loading')content='<div role="status" class="notice"><div><span class="status-text" data-tone="info">正在确认工作空间与成员…</span></div></div><div class="skeleton" aria-hidden="true"></div>';if(s==='degraded')content='<div class="notice warning" role="status"><p>成员信息暂时不可用，工作空间资料仍可查看。</p><p class="muted">关联编号：ui-safe-request</p></div>';if(content){view.innerHTML='<div class="workspace-layout">${sidebar(0)}<div class="workspace-main">'+intro(s)+'<section class="panel" aria-labelledby="members-title">'+heading+content+'</section></div></div>';}else{const copy={error:['暂时无法进入工作空间','暂时无法读取工作空间，请稍后重试。','重试读取'],forbidden:['无法访问此工作空间','当前账号已无权访问此工作空间。','使用其他账号登录'],connecting:['正在连接你的工作空间','正在安全验证登录身份…'],'signed-out':['你的个人工作空间','登录后直接进入自己的空间，你是这里的唯一管理者。','登录或注册'],'logout-pending':['本机已退出','正在核实原会话已撤销…','重新登录'],'logout-unknown':['本机已退出','本机已退出，会话撤销待核实。请重试核实。','重试核实退出']}[s];view.innerHTML='<section class="panel landing"><header class="page-header"><div class="page-header-row"><h1>'+copy[0]+'</h1></div></header><p role="'+(['error','forbidden'].includes(s)?'alert':'status')+'">'+copy[1]+'</p>'+(copy[2]?'<div><button class="primary" data-refresh>'+copy[2]+'</button></div>':'')+'</section>';}}
selector.addEventListener('change',render);document.getElementById('logout').onclick=()=>{selector.value='signed-out';render()};if(location.hash==='#signed-out')selector.value='signed-out';view.addEventListener('click',event=>{if(event.target.hasAttribute('data-refresh')){selector.value='ready';render()}});render();
</script></body></html>`;
const demoLoginQr = await QRCode.toString("MAIA PROTOTYPE - NOT A LOGIN CODE", {
  type: "svg",
  margin: 4,
});
const terminalBinding = readFileSync(
  new URL("scripts/prototypes/terminal-binding.html", root),
  "utf8",
).replace(
  "__DEMO_LOGIN_QR__",
  "data:image/svg+xml," + encodeURIComponent(demoLoginQr),
);
const affectedTasksPrototype = readFileSync(
  new URL("scripts/prototypes/affected-tasks.html", root),
  "utf8",
);
const terminalListStyles = readFileSync(new URL("src/features/terminals/terminal-list.css", root), "utf8");
const terminals = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maia 终端 · 交互原型</title><style>/* Generated from src/styles: pnpm prototype */
${tokens}
${css}
${terminalListStyles}
#revoke-reason { min-height: var(--control-height); min-width: 0; padding: var(--space-2) var(--space-3); border: var(--line-thin) solid var(--color-line); border-radius: var(--radius-control); font: inherit; }
.preview-menu-anchor { position: relative; }
.preview-menu { position: absolute; z-index: var(--z-skip); inset-block-start: 100%; inset-inline-end: 0; min-inline-size: max-content; padding: var(--space-2); background: var(--color-surface); }
.preview-menu button { display: block; inline-size: 100%; text-align: start; }
.preview-menu button + button { margin-block-start: var(--space-1); }</style></head><body>
<a class="skip" href="#main">跳到主要内容</a><header class="topbar"><div class="topbar-inner">${brand}<button id="logout">退出登录</button></div></header>
<div class="workspace-layout">${sidebar(1)}<main id="main" tabindex="-1">
<div id="terminal-overview">
<header class="page-header"><div class="page-header-row"><h1 class="accessible-heading" id="terminal-page-title">终端</h1><div class="page-actions"><button class="primary" id="add">添加终端</button></div></div></header>
<section class="panel terminal-collection" aria-labelledby="terminal-page-title">
  <div class="list-toolbar" role="group" aria-label="终端搜索与筛选"><input type="search" id="terminal-search" placeholder="本页终端名称" aria-label="本页终端名称"><div><button class="attention-filter" id="attention" aria-pressed="false">需处理</button><button id="clear-attention" hidden>清除筛选</button><p id="attention-count" role="status" class="terminal-notice-caption" hidden></p></div><button id="refresh">刷新终端</button></div>
  <div id="view"></div>
</section>
<p class="footnote">示例数据。 <label>预览状态 <select id="state"><option value="ready">日常列表</option><option value="binding-signed-in">终端已有企微登录</option><option value="binding-relogin">账号已绑定，企微待登录</option><option value="binding-reverify">企微登录未核验</option><option value="long">长名称与原因</option><option value="access-paused">接入已暂停</option><option value="access-revoked">已解除接入</option><option value="access-use">仅有使用权</option><option value="access-unknown">接入变更结果未知</option><option value="access-conflict">接入状态冲突</option><option value="access-unavailable">解除暂未完成</option><option value="mixed">个人与沙箱终端</option><option value="paused">自动刷新已暂停</option><option value="offline">离线</option><option value="low">低版本</option><option value="unknown">待确认</option><option value="empty">空</option><option value="loading">加载</option><option value="error">错误</option><option value="degraded">降级</option></select></label></p>
${terminalBinding}
</div>
<dialog id="dialog" class="panel terminal-dialog" aria-labelledby="terminal-dialog-title"><div class="notice">
<h2 id="terminal-dialog-title">添加终端</h2><p>在要接入的 Windows 电脑上下载专属 ZIP，解压到要保留的文件夹。双击解压目录里的 Celt.exe，电脑会自动登记到当前工作空间。以后也从这个目录启动 Celt.exe。</p><div id="installer-download"></div>
<div class="terminal-actions"><button id="close" autofocus>关闭</button><button class="primary" id="get-installer">下载专属 ZIP</button></div></div></dialog>
<dialog id="rename-dialog" class="panel terminal-dialog" aria-labelledby="rename-title">
  <form id="rename-form" class="notice">
    <h2 id="rename-title">重命名终端</h2>
    <label for="rename-name">终端名称</label>
    <input id="rename-name" maxlength="64" required>
    <p class="muted">输入 1 至 64 个字符。</p>
    <div class="terminal-actions"><button type="button" id="cancel-rename">取消</button><button class="primary">保存名称</button></div>
  </form>
</dialog>
<dialog id="revoke-dialog" class="panel terminal-dialog" aria-labelledby="revoke-title">
  <form id="revoke-form" class="notice">
    <h2 id="revoke-title">解除终端接入</h2>
    <p id="revoke-target"></p>
    <p>解除后此终端的客户端将失效，已绑定的账号会解绑。再次接入时，请从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe。</p>
    <label for="revoke-reason">解除原因</label>
    <input id="revoke-reason" maxlength="256" required>
    <div class="terminal-actions"><button type="button" id="cancel-revoke" autofocus>取消</button><button class="terminal-danger-action" id="confirm-revoke" disabled>确认解除接入</button></div>
  </form>
</dialog>
<dialog id="unbind-dialog" class="panel terminal-dialog" aria-labelledby="unbind-title">
  <form id="unbind-form" class="notice">
    <h2 id="unbind-title">解绑企微账号</h2>
    <p>将解除「前台电脑」与当前企微账号的绑定。此账号会留在账号列表，重新绑定终端前无法执行任务。Celt 将继续接入。</p>
    <div class="terminal-actions"><button type="button" id="cancel-unbind" autofocus>取消</button><button class="terminal-danger-action">确认解绑</button></div>
  </form>
</dialog>
<script>
const byId=(id)=>document.getElementById(id);
const seen='<time datetime="2026-11-05T08:00:00.000Z">2026年11月5日 16:00:00</time>';
const longName='WindowsTerminal'.repeat(4);
const details=new Set();
const demoStates=new Map();
const auditReasons=new Map();
const terminalNames=new Map();
let renameId;
let needsAttention=false;
let revokeId;
const status=(label, tone='neutral')=>'<span class="status-text" data-tone="'+tone+'">'+label+'</span>';
function record(id, name, state, sandbox=false) {
  const revoked=state==='access-revoked';
  const paused=['access-paused','access-conflict','access-unavailable'].includes(state);
  const unknown=state==='unknown';
  const offline=state==='offline'||revoked;
  const previous=offline||paused||['paused','degraded'].includes(byId('state').value);
  const runtime=unknown||state==='low'?'运行检查未上报':previous?'运行情况待确认':state==='wecom'?'企业微信未打开':'运行检查通过';
  const guidance=revoked?'如需重新接入，请从「添加终端」重新下载新版专属 ZIP，解压后双击 Celt.exe。':paused?'当前不能执行任务，恢复接入后可重新检查。':offline?'请在终端启动 Celt 并检查网络连接。':unknown?'请核对终端上的 Celt 是否已启动。':state==='wecom'?'可刷新状态。需要绑定时，请从终端列表发起，Celt 会打开企业微信。':state==='low'?'当前不能执行任务，可查看终端详情。':'';
  const access=revoked?'已解除接入':paused?'已暂停':'已激活';
  const config=unknown||state==='low'?'未上报':(previous?'配置状态待确认':'待应用')+'<p class="muted">期望第 3 版，发布于 '+seen+'</p><p class="muted">最近应用第 2 版，应用于 '+seen+'</p>';
  const facts=[['接入状态',access],['终端 ID',id],['最后在线',unknown?'待确认':seen],['Celt 版本',unknown?'待确认':(state==='low'?'0.1.0':'0.2.0')+'<p class="muted">最低 Celt 版本为 0.2.0。</p>'],['Windows 版本',unknown?'待确认':'Windows 11'],['主屏分辨率',unknown?'未上报':'1920 × 1080<p class="muted">上报于 '+seen+'</p>'],['运行检查',runtime+(unknown?'':'<p class="muted">'+(previous?'上次检查 ':'检查时间 ')+seen+'</p>')],['配置状态',config],['本机能力',unknown?'待确认':'<ul class="terminal-capabilities"><li>发送文本消息</li></ul>']];
  facts.push(['当前可见执行',id==='101'?'给客户 A 发送固定测试消息 · 准备执行':'无'],['可见等待数',id==='101'?'2':'0']);
  const displayName=terminalNames.get(id);
  if(displayName){
    facts.splice(1,0,['Windows 设备名',name]);
    const escaped=document.createElement('span');
    escaped.textContent=displayName;
    name=escaped.innerHTML;
  }
  const binding=terminalBinding.bound && id==='101' ? '<span class="terminal-record-kind"><span class="status-text" data-tone="success">已绑定</span>企业微信</span>' : !revoked && id==='101' && !terminalBinding.active ? '<button id="start-binding" class="terminal-bind-action">绑定企微账号</button>' : '';
  const relogin=id==='101'&&!terminalBinding.active&&['binding-relogin','binding-reverify'].includes(state)?'<button id="start-relogin" class="terminal-bind-action">'+(state==='binding-reverify'?'再次核验':'重新登录企微')+'</button>':'';
  const unknownAccess=state==='access-unknown';
  const accessActions=sandbox||revoked||state==='access-use'?'':'<button data-access="rename">重命名</button><button data-access="'+(paused?'resume':'pause')+'" '+(unknownAccess?'disabled':'')+'>'+(paused?'恢复接入':'暂停接入')+'</button><button data-access="revoke" '+(unknownAccess?'disabled':'')+'>解除接入</button>';
  const unbind=terminalBinding.bound&&id==='101'&&state!=='access-use'&&!revoked?'<button data-access="unbind">解绑企微账号</button>':'';
  const menu='<div class="preview-menu-anchor"><button id="terminal-more-'+id+'" data-menu="'+id+'" aria-expanded="false" aria-controls="preview-menu-'+id+'">更多</button><div class="panel preview-menu" id="preview-menu-'+id+'" hidden>'+accessActions+unbind+'<button '+(id==='101'?'id="show-affected-tasks"':'')+' data-affected>查看受影响任务</button></div></div>';
  const message={
    'access-unknown':'接入变更结果未知，请核对当前终端状态。',
    'access-conflict':'接入状态已变化，已核对当前状态。',
    'access-unavailable':'本次操作暂未完成，请稍后重试。',
  }[state];
  const feedback=message?'<div class="terminal-record-feedback"><p role="status">'+message+'</p>'+(unknownAccess?'<button data-access="check">核对接入状态</button>':'')+'</div>':'';
  const history=revoked?'<section class="terminal-audit" aria-label="接入变更记录"><h3>接入变更记录</h3><dl class="terminal-detail-facts"><div><dt>解除时间</dt><dd>'+seen+'</dd></div><div><dt>操作人 ID</dt><dd>2</dd></div><div class="terminal-audit-reason"><dt>解除原因</dt><dd data-audit-reason="'+id+'"></dd></div></dl></section>':'';
  const attention=Boolean(guidance||message);
  const runtimeFields=new Set(['接入状态','运行检查','配置状态']);
  const renderFacts=(heading,entries)=>'<h3 class="terminal-detail-heading">'+heading+'</h3><dl class="terminal-detail-facts">'+entries.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const open=details.has(id);
  const html='<li><article aria-labelledby="terminal-name-'+id+'" data-terminal-id="'+id+'"><div class="terminal-record-summary resource-row" '+(open?'data-selected="true" ':'')+(attention?'data-attention':'')+'><div class="terminal-record-identity resource-identity"><h2 class="terminal-record-name" id="terminal-name-'+id+'">'+name+'</h2><div class="terminal-record-kind"><span>'+(sandbox?'沙箱终端':'个人终端')+'</span>'+(revoked||paused?status(access,'warning'):'')+'</div></div><div class="terminal-record-field resource-status"><span class="terminal-mobile-label">连接</span>'+status(unknown?'待确认':offline?'离线':'在线',unknown?'neutral':offline?'warning':'success')+'</div><div class="terminal-record-field resource-metadata"><span class="terminal-mobile-label">运行检查</span>'+status(runtime,state==='wecom'?'warning':runtime==='运行检查通过'?'success':'neutral')+(guidance?'<p class="terminal-record-guidance">'+guidance+'</p>':'')+'</div><div class="terminal-record-actions resource-actions">'+binding+relogin+'<button class="text-action" data-details="'+id+'" aria-expanded="'+open+'" aria-controls="terminal-detail-'+id+'">详情</button>'+menu+'</div></div>'+feedback+'<div id="terminal-detail-'+id+'" class="terminal-detail-panel" role="region" aria-labelledby="terminal-name-'+id+'" '+(open?'':'hidden')+'>'+renderFacts('运行与配置',facts.filter(([label])=>runtimeFields.has(label)))+renderFacts('设备信息',facts.filter(([label])=>!runtimeFields.has(label)))+history+'</div></article></li>';
  return { html, attention, name };
}
function render(){
  const state=byId('state').value;
  const first=record('101', '前台电脑', demoStates.get('101')??(state==='mixed'||state==='paused'||state==='degraded'||state==='long'?'ready':state));
  const other=record('102', state==='mixed'?'前台电脑':state==='long'?longName:'财务电脑',demoStates.get('102')??(state==='long'?'access-revoked':'ready'),state==='mixed');
  const records=['empty','loading','error'].includes(state)?[]:[first,other,record('103','会议室电脑',demoStates.get('103')??'wecom')];
  const q=byId('terminal-search').value.trim().toLocaleLowerCase();
  const visible=records.filter(item=>(!needsAttention||item.attention)&&item.name.toLocaleLowerCase().includes(q));
  const heading='<div class="terminal-record-header" aria-hidden="true"><span>名称</span><span>连接</span><span>运行检查</span><span>操作</span></div>';
  const list=() => visible.length?heading+'<ul class="terminal-records" role="list">'+visible.map(({html})=>html).join('')+'</ul>':'<p class="notice">'+(needsAttention?'当前页没有需处理的终端。':'暂无终端。选择“添加终端”开始接入。')+'</p>';
  const views={
    loading:'<div class="notice" role="status">正在读取终端…</div><div class="skeleton" aria-hidden="true"></div>',
    error:'<div class="notice warning" role="alert"><p>暂时无法读取终端，请重试。</p></div>',
    degraded:'<div class="notice warning" role="alert"><p>暂时无法刷新终端，以下显示上次读取的状态。</p></div>'+list(),
    paused:'<p class="notice muted" role="status">自动刷新已暂停，当前显示上次读取的状态。可手动刷新终端。</p>'+list(),
  };
  byId('view').innerHTML=views[state]??list();
  for(const cell of byId('view').querySelectorAll('[data-audit-reason]')) cell.textContent=auditReasons.get(cell.dataset.auditReason)??(state==='long'&&cell.dataset.auditReason==='102'?'维护记录需保留。'.repeat(22):'电脑丢失');
  byId('attention').hidden=!records.length&&!needsAttention;
  byId('attention').setAttribute('aria-pressed',String(needsAttention));
  byId('clear-attention').hidden=!needsAttention;
  byId('attention-count').hidden=!needsAttention;
  byId('attention-count').textContent='当前页 '+visible.length+' 台需处理';
  byId('refresh').disabled=state==='loading';
}
let expiry;
let transfer;
function previewDownload(){
  clearTimeout(expiry);
  byId('get-installer').disabled=true;
  byId('installer-download').innerHTML='<p role="status">正在下载专属 ZIP…</p><p><progress aria-label="专属 ZIP 下载进度" value="50" max="100"></progress> <span aria-hidden="true">50%</span></p>';
  transfer=setTimeout(()=>{
    byId('get-installer').disabled=false;
    byId('installer-download').innerHTML='<p>原型预览。请在 <time datetime="2026-11-05T08:10:00.000Z">2026年11月5日 16:10:00</time> 前双击 Celt.exe 完成登记。</p><p class="muted">此 ZIP 只用于接入你的个人终端，请勿转发。</p>';
    expiry=setTimeout(()=>{byId('installer-download').innerHTML='<p role="alert">专属 ZIP 已过期，请重新下载。</p>'},15000);
  },1500);
}
byId('state').onchange=()=>{terminalBinding.reset();demoStates.clear();auditReasons.clear();details.clear();render()};
byId('terminal-search').oninput=render;
byId('attention').onclick=()=>{needsAttention=!needsAttention;render()};
byId('clear-attention').onclick=()=>{needsAttention=false;render();byId('attention').focus()};
byId('add').onclick=()=>byId('dialog').showModal();
byId('dialog').onclose=()=>{clearTimeout(transfer);clearTimeout(expiry);byId('get-installer').disabled=false;byId('installer-download').textContent=''};
byId('close').onclick=()=>byId('dialog').close();
byId('get-installer').onclick=previewDownload;
byId('refresh').onclick=()=>{if(['paused','degraded','error','loading'].includes(byId('state').value))byId('state').value='ready';else if(demoStates.get('101')==='wecom')demoStates.delete('101');else demoStates.set('101','wecom');render()};
function closeMenu(trigger){
  byId(trigger.getAttribute('aria-controls')).hidden=true;
  trigger.setAttribute('aria-expanded','false');
}
byId('view').addEventListener('click',(event)=>{
  const button=event.target.closest('button');
  if(!button) return;
  const id=button.closest('[data-terminal-id]')?.dataset.terminalId;
  if(button.dataset.menu){
    const menu=byId(button.getAttribute('aria-controls'));
    if(menu.hidden){menu.hidden=false;button.setAttribute('aria-expanded','true');menu.querySelector('button:not(:disabled)')?.focus()}
    else closeMenu(button);
  }
  if(button.dataset.details){
    const panel=byId(button.getAttribute('aria-controls'));
    if(details.has(id)) details.delete(id);else details.add(id);
    panel.hidden=!details.has(id);
    button.setAttribute('aria-expanded',String(details.has(id)));
  }
  const action=button.dataset.access;
  if(!action&&!button.hasAttribute('data-affected')) return;
  const trigger=byId('terminal-more-'+id);
  closeMenu(trigger);
  trigger.focus();
  if(button.hasAttribute('data-affected')) affectedTasks.open();
  if(action==='rename'){
    renameId=id;
    byId('rename-name').value=byId('terminal-name-'+id).textContent;
    byId('rename-dialog').showModal();
    byId('rename-name').select();
  }
  if(action==='revoke'){
    revokeId=id;
    byId('revoke-target').textContent='终端：'+byId('terminal-name-'+id).textContent+'（ID '+id+'）';
    byId('revoke-dialog').showModal();
  }
  if(action==='unbind') byId('unbind-dialog').showModal();
  if(action==='pause'||action==='resume'||action==='check'){
    demoStates.set(id,action==='resume'?'ready':'access-paused');
    render();
    byId('terminal-more-'+id)?.focus();
  }
});
byId('view').addEventListener('keydown',(event)=>{
  if(event.key!=='Escape') return;
  const trigger=event.target.closest('.preview-menu-anchor')?.querySelector('[data-menu][aria-expanded="true"]');
  if(trigger){closeMenu(trigger);trigger.focus()}
});
byId('cancel-rename').onclick=()=>byId('rename-dialog').close();
byId('rename-dialog').onclose=()=>byId('terminal-more-'+renameId)?.focus();
byId('rename-form').onsubmit=(event)=>{
  event.preventDefault();
  const name=byId('rename-name').value.trim();
  if(!name) return;
  terminalNames.set(renameId,name);
  byId('rename-dialog').close();
  render();
};
byId('cancel-revoke').onclick=()=>byId('revoke-dialog').close();
byId('cancel-unbind').onclick=()=>byId('unbind-dialog').close();
byId('unbind-dialog').onclose=()=>byId('terminal-more-101')?.focus();
byId('unbind-form').onsubmit=(event)=>{
  event.preventDefault();
  terminalBinding.reset();
  byId('unbind-dialog').close();
  render();
};
byId('revoke-dialog').onclose=()=>{byId('revoke-form').reset();byId('confirm-revoke').disabled=true;byId('terminal-more-'+revokeId)?.focus()};
byId('revoke-reason').oninput=(event)=>{byId('confirm-revoke').disabled=!event.target.value.trim()};
byId('revoke-form').onsubmit=(event)=>{
  event.preventDefault();
  const reason=byId('revoke-reason').value.trim();
  if(!reason) return;
  auditReasons.set(revokeId,reason);
  demoStates.set(revokeId,'access-revoked');
  byId('revoke-dialog').close();
  render();
};
byId('logout').onclick=()=>{location.href='personal-workspace.html#signed-out'};
render();
</script>${affectedTasksPrototype}</main></div></body></html>`;

const wecom = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maia 工作环境 · 交互原型</title><style>${tokens}\n${css}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}<a href="personal-workspace.html">个人工作空间</a></div></header><div class="workspace-layout">${sidebar(3)}<main id="main"><div id="wecom-entry"><header class="page-header"><div class="page-header-row"><div class="page-heading"><h1 class="accessible-heading">工作环境</h1></div><div class="page-actions"><button id="refresh">刷新安装状态</button></div></div></header><p class="footnote">合成数据原型，不代表真实安装通过；复制按钮仅演示失败后的手工传递。<label>预览状态 <select id="state"><option value="ready">正常</option><option value="empty">空</option><option value="member-scan">等待成员扫码</option><option value="member-completed">本次接入已完成</option><option value="member-expired">本次接入已过期</option><option value="loading">加载</option><option value="error">错误</option><option value="degraded">降级</option><option value="forbidden">无权</option><option value="unknown">结果未知</option><option value="administrator">独立管理员身份核验</option><option value="recovery-source">已保存结果可恢复</option><option value="recovery-expired">本轮恢复过期</option><option value="source-expired">已保存结果不可核验</option><option value="copy-failed">复制失败</option><option value="recovery-unknown">核验发起结果未知</option></select></label></p><section id="instances-panel" class="panel feature-section" aria-labelledby="instances-title"><div class="panel-heading"><h2 id="instances-title">已接入的企业</h2></div><div id="instances"></div></section><section id="install-panel" class="panel feature-section" aria-labelledby="install-title"><div class="panel-heading"><h2 id="install-title">本次接入</h2></div><div id="operation" class="notice"></div></section></div>
<div id="wecom-details" hidden>
  <header class="page-header">
    <div class="page-breadcrumb"><a href="#entry">返回工作环境</a></div>
    <div class="page-header-row">
      <div class="page-heading"><h1 tabindex="-1">企业微信接入详情</h1></div>
      <div class="page-actions"><a class="action-link primary" href="contacts.html">查看内部联系人</a><button id="instance-refresh">刷新接入状态</button></div>
    </div>
  </header>
  <section class="panel" aria-label="接入状态">
    <div class="notice">
      <p id="instance-feedback" role="status" hidden></p>
      <div class="result-summary"><h2>青禾科技</h2><span class="status-text" data-tone="success">已接入</span></div>
      <dl class="terminal-facts"><div><dt>我的企微身份</dt><dd>已绑定</dd></div><div><dt>通讯录</dt><dd><span class="status-text" data-tone="info">正在同步</span></dd></div><div><dt>授权范围</dt><dd>范围待核对</dd></div><div><dt>业务接入</dt><dd>Mint、Tea 共用此实例</dd></div><div><dt>Tea 会话存档</dt><dd>未开通</dd></div><div><dt>终端接入</dt><dd>本次接入未配置终端 <a href="terminals.html">接入终端并登记企微账号</a></dd></div><div><dt>最近可信时间</dt><dd>2026年11月15日 10:00</dd></div></dl>
    </div>
  </section>
</div></main></div><script>
const selector=document.getElementById('state'),operation=document.getElementById('operation'),instances=document.getElementById('instances');
const card='<div class="terminal-list"><article class="terminal-card"><div class="terminal-title"><h3>企业微信 · 青禾科技</h3><span class="status-text" data-tone="success">已安装</span></div><dl class="terminal-facts"><div><dt>通讯录</dt><dd>正在同步</dd></div><div><dt>授权范围</dt><dd>范围待核对</dd></div><div><dt>业务接入</dt><dd>Mint、Tea 共用此实例</dd></div><div><dt>Tea 会话存档</dt><dd>未开通</dd></div><div><dt>终端接入</dt><dd>本次接入未配置终端 <a href="terminals.html">接入终端并登记企微账号</a></dd></div><div><dt>最近可信时间</dt><dd>2026年11月15日 10:00</dd></div></dl><div class="actions"><a class="action-link primary" href="contacts.html">查看内部联系人</a></div></article></div>';
function render(){const s=selector.value;document.getElementById('install-panel').hidden=['ready','loading','error','degraded'].includes(s);document.getElementById('instances-panel').hidden=['empty','member-scan','member-expired','forbidden'].includes(s);document.getElementById('refresh').hidden=document.getElementById('instances-panel').hidden;document.getElementById('refresh').textContent=['error','degraded'].includes(s)?'重试读取安装状态':'刷新安装状态';document.getElementById('install-title').textContent=s==='empty'?'智能待办应用 · 未安装':s==='forbidden'?'无法访问此接入':'本次接入';operation.innerHTML=s==='empty'?'<p>使用成员扫码，或由企业管理员授权。</p><div class="terminal-actions"><button class="primary" data-member-start>成员扫码接入</button><button data-start>管理员接入</button></div>':s==='member-scan'?'<h3><span class="status-text" data-tone="info">等待企微授权</span></h3><p>用手机企业微信扫码并确认授权。本页会自动检查接入进展。</p><p class="activation-code">成员授权二维码（示意）</p><div class="terminal-actions"><a class="action-link" href="#operation">在企业微信内继续授权</a><button data-member-complete>模拟成员授权完成</button></div>':s==='member-expired'?'<h3><span class="status-text" data-tone="warning">本次接入已过期</span></h3><button data-member-start>重新授权</button>':s==='loading'?'<p role="status">正在核对本次接入…</p><div class="skeleton"></div>':s==='forbidden'?'<p role="alert">当前无权访问此企微接入，请核对工作空间与权限。</p>':s==='recovery-source'||s==='recovery-expired'?'<h3><span class="status-text" data-tone="warning">接入操作已过期</span></h3><p>只重新核验管理员身份，不会重新安装。</p><div><button data-recover>'+ (s==='recovery-expired'?'重新核验管理员身份':'使用已保存结果重新核验管理员身份') +'</button><button data-query>查询原操作</button></div>':s==='source-expired'?'<h3><span class="status-text" data-tone="warning">接入操作已过期</span></h3><p>已保存结果已不可核验，请重新取得可信授权。</p><button data-query>查询原操作</button>':s==='recovery-unknown'?'<p>结果待核实，请先核对原核验请求。</p><button data-query>核对原核验请求</button>':s==='administrator'||s==='copy-failed'?'<h3><span class="status-text" data-tone="warning">接入待核对</span></h3><p>应用授权已收到，还需在本次操作中核验企业管理员身份。</p><div class="terminal-actions"><button data-copy>复制管理员身份核验链接</button><a class="action-link" href="https://synthetic.example/recovery-identity" target="_blank" rel="noopener noreferrer">核验管理员身份</a><button data-query>查询原操作</button></div><p>保留此电脑页面与当前 Maia 登录；把此链接交给本次企业管理员，在手机企业微信内打开完成身份核验，无需在手机登录 Maia。完成后回到此电脑查询原操作。</p>'+(s==='copy-failed'?'<p role="status">复制失败，请选择下方只读链接手工复制。</p><label>管理员身份核验链接（只读）<input readonly value="https://synthetic.example/recovery-identity"></label>':'')+'':s==='unknown'||s==='error'?'<h3><span class="status-text" data-tone="warning">接入待核对</span></h3><p role="status">结果待核实，请查询原操作。</p><div><button data-query>查询原操作</button></div>':'<h3><span class="status-text" data-tone="success">企业微信已接入</span></h3>';instances.innerHTML=s==='forbidden'?'':s==='loading'?'<div class="skeleton"></div>':['empty','member-scan','member-expired'].includes(s)?'':s==='error'?'<p class="notice warning" role="alert">暂时无法读取企微实例，请重试。</p>':(s==='degraded'?'<p class="notice warning">暂时无法读取企微实例，当前保留上次读取的实例状态。</p>':'')+card;document.getElementById('refresh').disabled=s==='loading'||s==='forbidden';}
function showRoute() {
  const detail=document.getElementById('wecom-details');
  detail.hidden=location.hash!=='#instance-20';
  document.getElementById('wecom-entry').hidden=!detail.hidden;
  if(!detail.hidden){
    const retry=selector.value==='degraded';
    const feedback=document.getElementById('instance-feedback');
    feedback.hidden=!retry;
    feedback.textContent=retry?'刷新未完成，当前显示上次读取的接入状态。':'';
    document.getElementById('instance-refresh').textContent=retry?'重新读取':'刷新接入状态';
    detail.querySelector('h1').focus();
  }
}
document.getElementById('instance-refresh').onclick=()=>{
  selector.value='ready';
  render();
  const feedback=document.getElementById('instance-feedback');
  feedback.hidden=false;
  feedback.textContent='已刷新接入状态。';
  document.getElementById('instance-refresh').textContent='刷新接入状态';
};
window.addEventListener('hashchange',showRoute);
showRoute();
selector.onchange=render;document.getElementById('refresh').onclick=()=>{selector.value='ready';render()};operation.onclick=event=>{if(event.target.hasAttribute('data-member-start')){selector.value='member-scan';render()}else if(event.target.hasAttribute('data-member-complete')){selector.value='member-completed';render()}else if(event.target.hasAttribute('data-start')){selector.value='unknown';render()}else if(event.target.hasAttribute('data-copy')){selector.value='copy-failed';render()}else if(event.target.hasAttribute('data-recover')){selector.value='administrator';render()}else if(event.target.hasAttribute('data-query')){selector.value='ready';render()}};render();</script></body></html>`;
const contactPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maia 内部联系人 · 交互原型</title><style>${tokens}\n${css}
.directory-avatar{display:inline-block;width:var(--space-6);height:var(--space-6);background:var(--color-soft);border-radius:50%}
.directory-parent{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2) var(--space-3)}
.directory-return{min-block-size:var(--control-height);align-content:center;overflow-wrap:anywhere}
.contact-directory,.directory-maintenance{overflow-wrap:anywhere}
.contact-directory-layout:has(.department-filter:not([hidden])){border-block-start:0}
.contact-directory-results .contacts-table{table-layout:fixed}
.department-filter h2{margin:0 var(--space-2) var(--space-2)}
.directory-maintenance>summary{cursor:pointer;padding:var(--space-3) var(--space-5);color:var(--color-action)}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}<a class="action-link" href="personal-workspace.html#signed-out">退出登录</a></div></header><div class="workspace-layout">${sidebar(3)}<main id="main"><header class="page-header"><div class="page-breadcrumb directory-parent"><a class="directory-return" href="wecom-onboarding.html#instance-20">返回青禾科技</a><span id="installation" class="status-text" data-tone="success">已接入</span></div><div class="page-header-row"><div class="page-heading"><h1 class="accessible-heading">内部联系人</h1></div><div class="page-actions"><button id="refresh" type="button">刷新联系人</button></div></div></header><p class="footnote">合成数据原型，不证明官方姓名展示。<label>预览状态 <select id="state"><option value="ready">正常</option><option value="empty">空</option><option value="loading">加载</option><option value="error">错误</option><option value="degraded">降级</option><option value="pending">范围待核对</option><option value="forbidden">无权</option><option value="name-bound">官方组件已绑定</option><option value="name-loading">姓名准备中</option><option value="name-error">姓名加载失败</option><option value="name-expired">姓名授权过期</option><option value="name-configuration">登录授权未配置</option><option value="name-reload">姓名刷新恢复</option><option value="name-pending">姓名发起结果未知</option><option value="name-pending-blocked">姓名核对引用不可用</option></select></label></p><section class="panel feature-section contact-directory" aria-label="授权范围内的员工"><div class="contact-directory-layout"><aside id="departments" class="department-filter" aria-labelledby="departments-title"><h2 id="departments-title">按部门筛选</h2><ul class="department-options" role="tree" aria-label="授权部门"><li role="treeitem" tabindex="0" aria-level="1" data-department=""><span class="department-toggle" aria-hidden="true"></span><span class="department-label">全部授权人员</span></li><li role="treeitem" tabindex="-1" aria-level="1" aria-expanded="false" data-department="16"><span class="department-toggle" aria-hidden="true"><span class="department-chevron"></span></span><span class="department-label"></span></li><li role="treeitem" tabindex="-1" aria-level="2" data-department="17" style="--department-depth:1" hidden><span class="department-toggle" aria-hidden="true"></span><span class="department-label"></span></li><li role="treeitem" tabindex="-1" aria-level="2" data-department="18" style="--department-depth:1" hidden><span class="department-toggle" aria-hidden="true"></span><span class="department-label"></span></li></ul></aside><div class="contact-directory-results"><div class="list-toolbar" role="group" aria-label="员工搜索与筛选"><input id="position-search" type="search" placeholder="本页员工职位" aria-label="本页员工职位"></div><div id="view"></div><div id="names"></div></div></div></section><details id="maintenance" class="panel feature-section directory-maintenance"><summary>维护与同步</summary><div id="sync"></div></details></main></div><script>
const selector=document.getElementById('state'),view=document.getElementById('view'),sync=document.getElementById('sync'),names=document.getElementById('names'),departments=document.getElementById('departments');
let selectedDepartment='';
const departmentButtons=[...departments.querySelectorAll('[data-department]')];
function renderDepartments(state) {
  departments.hidden=['forbidden','pending','loading','error'].includes(state);
  const named=state==='name-bound';
  const titles=named?['合成总部','合成华东组','合成华南组']:['部门 16（名称受限）','部门 17（名称受限）','部门 18（名称受限）'];
  for(const [index,node] of departmentButtons.entries()){
    if(index>0) node.querySelector('.department-label').textContent=titles[index-1];
    node.setAttribute('aria-selected', String(node.dataset.department===selectedDepartment));
  }
}
function togglePrototypeBranch(){
  const open=departmentButtons[1].getAttribute('aria-expanded')==='false';
  departmentButtons[1].setAttribute('aria-expanded', String(open));
  for(const child of departmentButtons.slice(2)) child.hidden=!open;
}
function focusPrototypeNode(node){
  for(const item of departmentButtons) item.tabIndex=item===node?0:-1;
  node.focus();
}
function selectPrototypeNode(node){
  selectedDepartment=node.dataset.department;
  render();
}
departments.addEventListener('click',(event)=>{
  const node=event.target.closest('[data-department]');
  if(!node) return;
  focusPrototypeNode(node);
  if(node===departmentButtons[1]&&event.target.closest('.department-toggle')) togglePrototypeBranch();
  else selectPrototypeNode(node);
});
departments.addEventListener('keydown',(event)=>{
  const node=event.target;
  const parent=departmentButtons[1];
  const visible=departmentButtons.filter(item=>!item.hidden);
  const index=visible.indexOf(node);
  if(index<0) return;
  if(event.key==='ArrowRight'&&node===parent){
    if(parent.getAttribute('aria-expanded')==='false') togglePrototypeBranch();
    else focusPrototypeNode(departmentButtons[2]);
  } else if(event.key==='ArrowLeft'&&node===parent&&parent.getAttribute('aria-expanded')==='true') togglePrototypeBranch();
  else if(event.key==='ArrowLeft'&&index>1) focusPrototypeNode(parent);
  else if(event.key==='ArrowDown'&&visible[index+1]) focusPrototypeNode(visible[index+1]);
  else if(event.key==='ArrowUp'&&visible[index-1]) focusPrototypeNode(visible[index-1]);
  else if(event.key==='Home') focusPrototypeNode(visible[0]);
  else if(event.key==='End') focusPrototypeNode(visible[visible.length-1]);
  else if(event.key==='Enter'||event.key===' ') selectPrototypeNode(node);
  else if(!event.key.startsWith('Arrow')) return;
  event.preventDefault();
});
const jobSearch=document.querySelector('#position-search');
jobSearch.oninput=render;
const table='<div class="table-scroll" role="region" aria-label="联系人资料"><table class="contacts-table"><thead><tr><th scope="col">头像</th><th scope="col">姓名</th><th scope="col">职位</th></tr></thead><tbody><tr><td><span class="directory-avatar" aria-hidden="true"></span></td><th scope="row">NAME_LABEL</th><td>客户服务</td></tr></tbody></table></div>';
function render(){const s=selector.value;renderDepartments(s);view.innerHTML=s==='forbidden'?'<p class="notice warning" role="alert">当前无权读取此实例的联系人，请核对工作空间与权限。</p>':s==='loading'?'<p class="notice" role="status">正在核对联系人与当前权限…</p><div class="skeleton"></div>':s==='error'?'<p class="notice warning" role="alert">暂时无法读取联系人，已停止显示旧资料。请重试核对当前权限。</p>':s==='pending'?'<div class="notice"><p role="status">授权范围待核对，当前空列表不代表全量为零。</p><p class="muted">最近可信时间：2026年11月15日 10:00</p></div>':s==='empty'?'<p class="notice">当前页暂无可展示的联系人。请核对同步覆盖，或刷新当前范围。</p>':jobSearch.value.trim()&&!'客户服务'.includes(jobSearch.value.trim())?'<p class="notice">本页没有匹配职位。</p>':table.replace('NAME_LABEL',s==='name-bound'?(selectedDepartment==='17'?'合成孙八':'测试姓名'):'姓名暂不可展示');names.innerHTML=['forbidden','empty','pending','loading','error','name-bound'].includes(s)?'':'<div class="notice"><p role="status">'+(s==='name-pending'?'原姓名发起结果未知，请显式核对原请求；不会自动再次发送。':s==='name-pending-blocked'?'原姓名发起结果仍待核对，当前引用已过期、损坏或与账号/范围不符。放弃只清本地引用，不撤销服务端历史。':s==='name-bound'?'官方组件已绑定，实际姓名请本人核对；成员标识不能代表姓名。':s==='name-loading'?'正在准备官方姓名组件…':s==='name-configuration'?'普通浏览器姓名授权尚未配置，请联系管理员核对登录授权应用。':s==='name-expired'?'姓名授权已过期，请重新建立上下文。':s==='name-reload'?'请刷新页面后重新核对姓名展示。':s==='name-error'?'姓名展示未完成，请重新核对当前上下文与授权范围。':'姓名暂不可展示，可授权当前企业的姓名展示。')+'</p><div><button id="name-action" '+(s==='name-loading'||s==='name-configuration'||s==='name-pending-blocked'?'disabled':'')+'>'+(s.startsWith('name-pending')?'核对原姓名发起请求':s==='name-expired'?'重新建立姓名上下文':s==='name-reload'?'刷新页面恢复姓名展示':s==='name-bound'||s==='name-error'?'核对原姓名授权':'授权姓名展示')+'</button>'+(s.startsWith('name-pending')?'<button id="abandon-name">放弃本次姓名核验</button>':'')+'</div><p class="muted">姓名展示受限不改变联系人同步结果或实例归属。原型只模拟阶段，不呈现真人姓名。</p></div>';const nameTable=view.querySelector('.table-scroll');if(nameTable)nameTable.before(names);const abandonName=document.getElementById('abandon-name');if(abandonName)abandonName.onclick=()=>{selector.value='ready';render()};const nameAction=document.getElementById('name-action');if(nameAction)nameAction.onclick=()=>{selector.value='name-bound';render()};sync.innerHTML=s==='forbidden'?'':'<div class="panel-heading"><h2>联系人同步</h2></div><div class="notice"><span class="status-text" data-tone="'+(s==='degraded'?'warning':'success')+'">'+(s==='degraded'?'部分完成':'同步已完成')+'</span><p>'+(s==='degraded'?'覆盖不完整。上游资料暂不可用，当前覆盖仍有缺口。':'当前范围覆盖完整')+'</p><p class="muted">最近可信时间：2026年11月15日 10:00</p><div><button id="retry">补同步当前范围</button></div><p class="muted">同步、官方姓名展示、存档和终端条件分别核对。</p></div>';document.getElementById('installation').hidden=['loading','error','forbidden'].includes(s);document.getElementById('maintenance').hidden=s==='forbidden';document.getElementById('refresh').hidden=s==='forbidden';document.getElementById('refresh').disabled=s==='loading';const retry=document.getElementById('retry');if(retry){retry.disabled=s==='pending'||s==='loading';retry.onclick=()=>{selector.value='ready';render()}}}
selector.onchange=render;document.getElementById('refresh').onclick=()=>{selector.value='ready';render()};render();</script></body></html>`;

const accountListStyles = readFileSync(new URL("src/features/accounts/account-list.css", root), "utf8");
const accountsPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maia 账号 · 交互原型</title><style>${tokens}
${css}
${accountListStyles}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}</div></header><div class="workspace-layout">${sidebar(2)}<main id="main" tabindex="-1"><header class="page-header"><div class="page-header-row"><h1 class="accessible-heading">账号</h1><div class="actions"><label>预览状态 <select id="account-state"><option value="ready">已登记</option><option value="empty">未登记</option><option value="names">姓名受限</option></select></label></div></div></header>
<section class="panel feature-section accounts-panel" aria-label="工作账号">
<div class="list-toolbar" role="group" aria-label="账号搜索与筛选"><input type="search" id="account-search" placeholder="本页终端名称或完整账号 ID" aria-label="本页终端名称或完整账号 ID"><button id="unbound" class="attention-filter" aria-pressed="false">未绑定终端</button><span class="list-count" id="account-count" role="status"></span></div><div data-accounts></div></section></main></div>
<script>
const selector=document.querySelector('#account-state');
const view=document.querySelector('[data-accounts]');
const accountSearch=document.querySelector('#account-search');
const unbound=document.querySelector('#unbound');
accountSearch.oninput=render;
unbound.onclick=()=>{unbound.setAttribute('aria-pressed',String(unbound.getAttribute('aria-pressed')!=='true'));render()};
function accountRow(title, bound) {
  const status=bound?'已绑定终端':'未绑定终端';
  const terminal=bound?'<p title="前台电脑">前台电脑</p>':'<p>—</p>';
  return '<li class="account-row"><div class="resource-row"><div class="resource-identity"><h2>'+title+'</h2></div><div class="resource-status"><span class="status-text" data-tone="'+(bound?'success':'neutral')+'">'+status+'</span></div><div class="resource-metadata">'+terminal+'</div><div class="resource-actions"><button data-account-status>查看状态</button></div></div></li>';
}
function render(){
  const mode=selector.value;
  const unavailable='企微通讯录未提供姓名';
  const q=accountSearch.value.trim();
  const shown=[{title:'合成成员甲', id:'125',terminal:'前台电脑'}, {title:'合成成员乙',id:'126',terminal:''}].filter(x=>(unbound.getAttribute('aria-pressed')!=='true'||!x.terminal)&&(!q||x.terminal.includes(q)||x.id===q));
  document.querySelector('#account-count').textContent='本页 '+(mode==='empty'?0:shown.length)+' 个账号';
  view.innerHTML=mode==='empty'
    ? '<h2>还没有工作账号</h2><p>选择终端并绑定企微账号，完成后即可在这里查看。</p><a class="action-link" href="terminals.html">选择终端</a>'
    : '<ul class="account-list" role="list">'+shown.map(x=>accountRow(mode==='names'?unavailable:x.title,Boolean(x.terminal))).join('')+'</ul>';
}
view.addEventListener('click',event=>{
  if(event.target.matches('[data-back]')) return render();
  if(!event.target.matches('[data-account-status]')) return;
  const row=event.target.closest('.account-row').cloneNode(true);
  view.innerHTML='<h2>账号状态</h2><button data-back>返回账号</button>';
  const detail=document.createElement('div');
  detail.className='notice';
  detail.append(...row.querySelectorAll('h2, .status-text, p'));
  view.append(detail);
  view.querySelector('[data-back]').focus();
});
selector.onchange=render;render();
</script></body></html>`;

const taskContent = readFileSync(new URL("scripts/prototypes/fixed-tasks.html", root), "utf8");
const mobileStyles = readFileSync(new URL("src/styles/wecom-mobile.css", root), "utf8");
const executionContent = readFileSync(new URL("scripts/prototypes/task-execution.html", root), "utf8");
const taskPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>任务 · Maia 原型</title><style>${tokens}
${css}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}</div></header><div class="workspace-layout">${sidebar(4)}<main>${taskContent}</main></div></body></html>`;

const pluginContent = readFileSync(new URL("scripts/prototypes/plugins.html", root), "utf8");
const pluginStyles = readFileSync(new URL("src/features/plugins/plugin-catalog.css", root), "utf8");
const pluginPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>工作插件 · Maia 原型</title><style>${tokens}
${css}
${pluginStyles}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}</div></header><div class="workspace-layout">${sidebar(5)}<main id="main" tabindex="-1">${pluginContent}</main></div></body></html>`;

const installationContent = readFileSync(new URL("scripts/prototypes/plugin-installation.html", root), "utf8");
const installationStyles = readFileSync(new URL("src/features/terminals/plugin-installation.css", root), "utf8");
const installationPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plugin 安装 · Maia 原型</title><style>${tokens}
${css}
${terminalListStyles}
${pluginStyles}
${installationStyles}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}</div></header><div class="workspace-layout">${sidebar(1)}<main id="main" tabindex="-1">${installationContent}</main></div></body></html>`;

const authoringContent = readFileSync(new URL("scripts/prototypes/plugin-authoring.html", root), "utf8");
const authoringStyles = readFileSync(new URL("src/features/plugins/plugin-authoring.css", root), "utf8");
const authoringPrototype = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Action 与 Resource · Maia 原型</title><style>${tokens}
${css}
${pluginStyles}
${authoringStyles}</style></head><body><header class="topbar"><div class="topbar-inner">${brand}</div></header><div class="workspace-layout">${sidebar(5)}<main id="main" tabindex="-1">${authoringContent}</main></div></body></html>`;

for (const [name, content] of [
  ["action-editor", authoringPrototype
    .replace(authoringContent, () => readFileSync(new URL("scripts/prototypes/action-editor.html",root),"utf8"))
    .replace("</style>", () => readFileSync(new URL("src/features/plugins/work-plugins.css",root),"utf8")+"</style>")],
  ["plugins", pluginPrototype],
  ["plugin-authoring", authoringPrototype],
  ["plugin-installation", installationPrototype],
  ["task-execution", `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>任务执行</title><style>${tokens}\n${css}\n${mobileStyles}</style><body>${executionContent}</body></html>`],
  ["fixed-tasks", taskPrototype],
  ["personal-workspace", html],
  ["terminals", terminals],
  ["wecom-onboarding", wecom],
  ["contacts", contactPrototype],
  ["accounts", accountsPrototype],
]) {
  const target = new URL(`docs/prototypes/${name}.html`, root);
  if (process.argv.includes("--check")) {
    if (readFileSync(target, "utf8") !== content)
      throw new Error(
        `${name} 原型与 tokens 或布局不一致，请运行 pnpm prototype`,
      );
  } else writeFileSync(target, content);
}
if (process.argv.includes("--check")) console.log("独立原型与源码 tokens 一致");
