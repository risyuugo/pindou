const $ = id => document.getElementById(id);
let collections = [], colors = [], activeCollectionId = null;
let editingCollectionId = null, editingColorId = null, toastTimer;
const activeLetters = { color: "", allColor: "", consume: "", restock: "" };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const stock = c => Math.max(0, Number(c.remaining ?? (Number(c.total || 0) - Number(c.used || 0))));
const sheetCount = c => Number(c.sheetCount || 0);
const threshold = () => Number(localStorage.getItem("beadGlobalThreshold") ?? 20);
const fmt = n => Number(n || 0).toLocaleString("zh-CN");
const codeCollator = new Intl.Collator("en", {numeric:true, sensitivity:"base"});
const sortByCode = items => [...items].sort((a,b) => {
  const ac=String(a.code||"").trim(), bc=String(b.code||"").trim();
  const ai=ac.charAt(0).toLocaleUpperCase(), bi=bc.charAt(0).toLocaleUpperCase();
  return codeCollator.compare(ai,bi) || codeCollator.compare(ac,bc);
});
const escapeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const isLow = c => threshold() > 0 && stock(c) < threshold();

async function refresh() {
  [collections, colors] = await Promise.all([BeadDB.getCollections(), BeadDB.getColors()]);
  // Upgrade older records without losing their currently calculated remaining stock.
  for (const c of colors) {
    if (c.remaining === undefined || c.sheetCount === undefined || c.usedQuantity === undefined) {
      await BeadDB.saveColor({...c, remaining:stock(c), sheetCount:c.sheetCount ?? 0, usedQuantity:c.usedQuantity ?? Number(c.used || 0)});
    }
  }
  colors = await BeadDB.getColors();
  $("globalThreshold").value = threshold();
  renderAll();
}
function notify(message) {
  const t = $("toast"); t.textContent = message; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
}
function renderAll() {
  $("statCollections").textContent = fmt(collections.length);
  $("statColors").textContent = fmt(colors.length);
  $("statRemaining").textContent = fmt(colors.reduce((s,c) => s + stock(c), 0));
  $("statUsed").textContent = fmt(colors.reduce((s,c) => s + Number(c.usedQuantity ?? c.used ?? 0), 0));
  $("statLow").textContent = fmt(colors.filter(isLow).length);
  renderCollections(); renderRestock(); renderConsume(); renderAllColors();
  if (activeCollectionId && collections.some(c => c.id === activeCollectionId)) renderDetail();
  else if (activeCollectionId) closeDetail();
}

function firstCodeChar(code) {
  const ch = String(code || "").trim().charAt(0).toLocaleUpperCase();
  return ch || "#";
}
function renderLetterJump(containerId, items, key) {
  const el = $(containerId);
  if (!el) return;
  const letters = [...new Set(items.map(x => firstCodeChar(x.code)))].sort((a,b) => codeCollator.compare(a,b));
  const current = activeLetters[key] || "";
  el.innerHTML = letters.length
    ? `<button type="button" class="letter-btn ${current ? "" : "active"}" data-letter="" data-letter-key="${key}">全部</button>` +
      letters.map(ch => `<button type="button" class="letter-btn ${current === ch ? "active" : ""}" data-letter="${escapeHtml(ch)}" data-letter-key="${key}">${escapeHtml(ch)}</button>`).join("")
    : "";
}

function renderCollections() {
  const list = $("collectionList");
  list.innerHTML = collections.map(c => {
    const cs = colors.filter(x => x.collectionId === c.id);
    return `<button class="collection-card" data-open-collection="${c.id}"><span class="collection-symbol">▦</span><span class="collection-count">${cs.length} 种颜色</span><h3>${escapeHtml(c.name)}</h3><p>${escapeHtml(c.note || "点击查看颜色库存")}</p></button>`;
  }).join("");
  $("emptyCollections").classList.toggle("hidden", collections.length !== 0 || !!activeCollectionId);
  list.classList.toggle("hidden", !!activeCollectionId || collections.length === 0);
}
function openCollection(id) { activeCollectionId = id; renderCollections(); renderDetail(); }
function closeDetail() { activeCollectionId = null; $("collectionDetail").classList.add("hidden"); renderCollections(); }
function renderDetail() {
  const collection = collections.find(c => c.id === activeCollectionId);
  if (!collection) return closeDetail();
  $("collectionDetail").classList.remove("hidden");
  $("detailTitle").textContent = collection.name;
  const cs = colors.filter(c => c.collectionId === activeCollectionId);
  $("detailMeta").textContent = `${cs.length} 种颜色 · 剩余 ${fmt(cs.reduce((s,c)=>s+stock(c),0))} 颗`;
  const q = $("colorSearch").value.trim().toLowerCase();
  renderLetterJump("colorLetterJump", cs, "color");
  const filtered = sortByCode(cs).filter(c => (!activeLetters.color || firstCodeChar(c.code) === activeLetters.color) && `${c.code} ${c.name || ""} ${c.hex}`.toLowerCase().includes(q));
  $("colorList").innerHTML = filtered.length ? filtered.map(c => `
    <article class="color-row">
      <div class="color-identity"><span class="swatch" style="background:${escapeHtml(c.hex)}"></span><div><strong>${escapeHtml(c.code)} ${c.name ? "· " + escapeHtml(c.name) : ""}${isLow(c) ? '<span class="low-pill">库存不足</span>' : ""}</strong><small>${escapeHtml(c.hex.toUpperCase())}</small></div></div>
      <div class="metric"><small>使用数量</small><strong>${fmt(c.usedQuantity ?? c.used ?? 0)}</strong></div>
      <div class="metric"><small>剩余数量</small><strong class="remaining ${isLow(c) ? "low" : ""}">${fmt(stock(c))}</strong></div>
      <div class="metric"><small>使用图纸次数</small><strong>${fmt(sheetCount(c))}</strong></div>
      <div class="row-actions"><button class="icon-btn" title="编辑" data-edit-color="${c.id}">✎</button><button class="icon-btn" title="删除" data-delete-color="${c.id}">×</button></div>
    </article>`).join("") : `<div class="empty-state"><h3>${q ? "没有找到匹配的颜色" : "这个合集还没有颜色"}</h3><p>${q ? "换一个色号或颜色名称试试。" : "添加第一种颜色，开始记录库存吧。"}</p>${q ? "" : '<button class="primary-btn" id="detailEmptyAdd">＋ 添加颜色</button>'}</div>`;
}
function renderAllColors() {
  const q=$("allColorSearch").value.trim().toLowerCase();
  const sortKey=$("allColorSort")?.value || "code";
  const direction=$("allColorSortDirection")?.dataset.direction || "asc";
  const groups=new Map();
  for(const c of colors){
    const key=String(c.code||"").trim().toLocaleUpperCase();
    if(!groups.has(key))groups.set(key,{code:c.code,name:c.name||"",hex:c.hex,usedQuantity:0,remaining:0,sheetCount:0,collections:new Set(),count:0});
    const g=groups.get(key);
    g.usedQuantity+=Number(c.usedQuantity??c.used??0);
    g.remaining+=stock(c);
    g.sheetCount+=sheetCount(c);
    g.collections.add(collections.find(x=>x.id===c.collectionId)?.name||"未知合集");
    g.count++;
    if(!g.name&&c.name)g.name=c.name;
  }
  const rows=[...groups.values()];
  renderLetterJump("allColorLetterJump", rows, "allColor");
  rows.sort((a,b)=>{
    let result;
    if(sortKey==="code"){
      const ai=String(a.code||"").trim().charAt(0).toLocaleUpperCase();
      const bi=String(b.code||"").trim().charAt(0).toLocaleUpperCase();
      result=codeCollator.compare(ai,bi)||codeCollator.compare(String(a.code||""),String(b.code||""));
    }else{
      result=Number(a[sortKey]||0)-Number(b[sortKey]||0);
      if(result===0)result=codeCollator.compare(String(a.code||""),String(b.code||""));
    }
    return direction==="desc"?-result:result;
  });
  const filtered=rows.filter(g=>(!activeLetters.allColor || firstCodeChar(g.code) === activeLetters.allColor) && `${g.code} ${g.name} ${[...g.collections].join(" ")}`.toLowerCase().includes(q));
  $("allColorList").innerHTML=filtered.length?filtered.map(g=>`
    <article class="color-row all-color-row">
      <div class="color-identity"><span class="swatch" style="background:${escapeHtml(g.hex)}"></span><div><strong>${escapeHtml(g.code)} ${g.name?"· "+escapeHtml(g.name):""}${threshold()>0&&g.remaining<threshold()?'<span class="low-pill">库存不足</span>':""}</strong><small>${escapeHtml([...g.collections].join("、"))} · 来自 ${g.count} 个合集记录</small></div></div>
      <div class="all-color-metrics">
        <span class="compact-metric"><small>使用</small><strong>${fmt(g.usedQuantity)}</strong></span>
        <span class="compact-metric"><small>剩余</small><strong class="remaining ${threshold()>0&&g.remaining<threshold()?"low":""}">${fmt(g.remaining)}</strong></span>
        <span class="sheet-badge">图纸 ${fmt(g.sheetCount)}</span>
      </div>
    </article>`).join(""):`<div class="empty-state"><h3>${q?"没有找到匹配的颜色":"还没有颜色数据"}</h3><p>${q?"请换一个色号或颜色名称试试。":"添加颜色后，这里会自动按色号汇总所有合集的库存。"}</p></div>`;
}

function showView(view) {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
}
function openCollectionDialog(collection=null) {
  editingCollectionId = collection?.id || null;
  $("collectionDialogTitle").textContent = collection ? "编辑合集" : "新建合集";
  $("collectionName").value = collection?.name || ""; $("collectionNote").value = collection?.note || "";
  $("collectionDialog").showModal(); $("collectionName").focus();
}
function openColorDialog(color=null) {
  editingColorId = color?.id || null;
  $("colorDialogTitle").textContent = color ? "编辑颜色" : "添加颜色";
  $("colorCode").value = color?.code || ""; $("colorName").value = color?.name || "";
  $("colorHex").value = color?.hex || "#E9A7B5";
  $("colorPicker").value = /^#[0-9a-fA-F]{6}$/.test(color?.hex || "") ? color.hex : "#E9A7B5";
  $("colorUsedQuantity").value = color ? Number(color.usedQuantity ?? color.used ?? 0) : "";
  $("colorRemaining").value = color ? stock(color) : "";
  $("colorSheetCount").value = color ? sheetCount(color) : "";
  $("colorDialog").showModal(); $("colorCode").focus();
}
function populateBatch(selectId, listId, mode) {
  const select=$(selectId), previous=select.value;
  select.innerHTML=collections.length?collections.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join(""):'<option value="">请先创建合集</option>';
  if(collections.some(c=>c.id===previous)) select.value=previous;
  const id=select.value, cs=sortByCode(colors.filter(c=>c.collectionId===id)), list=$(listId);
  const attr=mode==="restock"?"restock":"consume";
  renderLetterJump(mode==="restock"?"restockLetterJump":"consumeLetterJump", cs, mode);
  list.innerHTML=cs.length?cs.map(c=>`<div class="restock-item" data-code-initial="${escapeHtml(firstCodeChar(c.code))}">
    <div class="color-identity"><span class="swatch" style="background:${escapeHtml(c.hex)}"></span><div><strong>${escapeHtml(c.code)} ${escapeHtml(c.name||"")}</strong><small>当前剩余 ${fmt(stock(c))} 颗 · 图纸 ${fmt(sheetCount(c))} 次</small></div></div>
    <label><small>${mode==="restock"?"补豆数量":"本次消耗"}</small><input type="number" min="0" step="1" value="" data-${attr}-amount="${c.id}" aria-label="${escapeHtml(c.code)}${mode==="restock"?"补豆":"消耗"}数量"></label>
    <small>操作后剩余：<b data-${attr}-new="${c.id}">${fmt(stock(c))}</b></small>
  </div>`).join(""):`<div class="empty-state"><h3>${collections.length?"这个合集还没有颜色":"请先创建合集"}</h3><p>${collections.length?"添加颜色后就可以在这里批量操作。":"先去「合集与库存」创建一个合集。"}</p></div>`;
  updateBatch(mode);
}
function updateBatch(mode) {
  const attr=mode==="restock"?"restock":"consume";
  const inputs=[...document.querySelectorAll(`[data-${attr}-amount]`)];
  const count=inputs.filter(i=>Number(i.value)>0).length;
  $(`${mode}Summary`).textContent=`已选择 ${count} 种颜色`;
  inputs.forEach(i=>{
    const c=colors.find(x=>x.id===i.dataset[`${attr}Amount`]);
    const out=document.querySelector(`[data-${attr}-new="${i.dataset[`${attr}Amount`]}"]`);
    if(c&&out) out.textContent=fmt(Math.max(0,stock(c)+(mode==="restock"?1:-1)*Math.max(0,Number(i.value)||0)));
  });
}
function renderRestock(){populateBatch("restockCollection","restockList","restock");}
function renderConsume(){populateBatch("consumeCollection","consumeList","consume");}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function exportJson(){
  const data={app:"拼豆库存管理",version:2,exportedAt:new Date().toISOString(),globalThreshold:threshold(),collections,colors};
  downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:"application/json;charset=utf-8"}),`拼豆库存备份_${new Date().toISOString().slice(0,10)}.json`);notify("完整备份已导出");
}
function exportExcel(){
  if(!window.XLSX){notify("Excel 组件加载失败，请检查网络后重试");return;}
  const rows=colors.map(c=>({合集:collections.find(x=>x.id===c.collectionId)?.name||"",色号:c.code,颜色名称:c.name||"",HEX颜色:c.hex.toUpperCase(),"使用数量":Number(c.usedQuantity ?? c.used ?? 0),"剩余数量":stock(c),"使用图纸次数":sheetCount(c),"统一低库存提醒阈值":threshold(),"库存状态":isLow(c)?"库存不足":"正常"}));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),"拼豆库存");
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(collections.map(c=>({合集名称:c.name,备注:c.note||"",颜色种类:colors.filter(x=>x.collectionId===c.id).length}))),"合集列表");
  const merged=new Map();
  for(const c of colors){const key=String(c.code||"").trim().toUpperCase();if(!merged.has(key))merged.set(key,{色号:c.code,颜色名称:c.name||"",HEX颜色:c.hex,使用数量合计:0,剩余数量合计:0,使用图纸次数合计:0,所属合集:new Set()});const g=merged.get(key);g["使用数量合计"]+=Number(c.usedQuantity??c.used??0);g["剩余数量合计"]+=stock(c);g["使用图纸次数合计"]+=sheetCount(c);g["所属合集"].add(collections.find(x=>x.id===c.collectionId)?.name||"未知合集");}
  const mergedRows=[...merged.values()].map(g=>({...g,所属合集:[...g.所属合集].join("、")})).sort((a,b)=>codeCollator.compare(String(a.色号).charAt(0),String(b.色号).charAt(0))||codeCollator.compare(a.色号,b.色号));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(mergedRows),"全颜色汇总");
  XLSX.writeFile(wb,`拼豆库存表格_${new Date().toISOString().slice(0,10)}.xlsx`);notify("Excel 表格已导出");
}
async function importJson(file){
  if(!file)return;
  try{
    const data=JSON.parse(await file.text());if(!Array.isArray(data.collections)||!Array.isArray(data.colors))throw new Error("备份文件格式不正确");
    const ids=new Set(data.collections.map(c=>c.id));
    if(data.colors.some(c=>!c.id||!ids.has(c.collectionId)||!/^#[0-9a-fA-F]{6}$/.test(c.hex)))throw new Error("备份中的颜色数据不完整");
    if(!confirm(`确定恢复备份吗？当前 ${collections.length} 个合集和 ${colors.length} 种颜色将被备份文件替换。`))return;
    const upgraded=data.colors.map(c=>({...c,remaining:stock(c),usedQuantity:c.usedQuantity??Number(c.used||0),sheetCount:c.sheetCount??0}));
    await BeadDB.replaceAll(data.collections,upgraded);
    if(Number.isInteger(data.globalThreshold)&&data.globalThreshold>=0)localStorage.setItem("beadGlobalThreshold",String(data.globalThreshold));
    activeCollectionId=null;$("colorSearch").value="";await refresh();notify("备份恢复成功");
  }catch(e){alert(`无法恢复备份：${e.message}`);}finally{$("importJsonInput").value="";}
}

async function importExcel(file){
  if(!file)return;
  try{
    if(!window.XLSX)throw new Error("Excel 组件加载失败，请检查网络后重试");
    const data=new Uint8Array(await file.arrayBuffer());
    const wb=XLSX.read(data,{type:"array"});
    const sheet=wb.Sheets["拼豆库存"]||wb.Sheets[wb.SheetNames[0]];
    if(!sheet)throw new Error("表格中没有可读取的工作表");
    const rows=XLSX.utils.sheet_to_json(sheet,{defval:"",raw:false});
    if(!rows.length)throw new Error("库存工作表没有数据");
    const first=rows[0];
    const required=["合集","色号","HEX颜色","剩余数量"];
    if(!required.every(k=>Object.prototype.hasOwnProperty.call(first,k)))throw new Error("表格列名不正确。请使用网站导出的 Excel，至少需要：合集、色号、HEX颜色、剩余数量。");
    const parsed=rows.map((r,i)=>{
      const collectionName=String(r["合集"]||"").trim(),code=String(r["色号"]||"").trim(),hex=String(r["HEX颜色"]||"").trim().toUpperCase();
      const number=(v,label)=>{const n=Number(v===""?0:String(v).replace(/,/g,""));if(!Number.isSafeInteger(n)||n<0)throw new Error(`第 ${i+2} 行的「${label}」必须是大于或等于 0 的整数`);return n;};
      if(!collectionName||!code)throw new Error(`第 ${i+2} 行缺少合集名称或色号`);
      if(!/^#[0-9A-F]{6}$/.test(hex))throw new Error(`第 ${i+2} 行 HEX 颜色格式不正确`);
      return {collectionName,code,name:String(r["颜色名称"]||"").trim(),hex,usedQuantity:number(r["使用数量"],"使用数量"),remaining:number(r["剩余数量"],"剩余数量"),sheetCount:number(r["使用图纸次数"],"使用图纸次数")};
    });
    const unique=new Set();
    for(const r of parsed){const key=r.collectionName.toLowerCase()+"\u0000"+r.code.toUpperCase();if(unique.has(key))throw new Error(`表格中存在重复记录：${r.collectionName} / ${r.code}`);unique.add(key);}
    if(!confirm(`准备导入 ${parsed.length} 条颜色记录。相同合集和色号的记录将更新，新的合集或颜色将添加；其他未出现在表格中的数据会保留。确定继续吗？`))return;
    const currentCollections=[...collections],currentColors=[...colors];
    const collectionMap=new Map(currentCollections.map(c=>[c.name.trim().toLowerCase(),c]));
    const colorMap=new Map(currentColors.map(c=>[c.collectionId+"\u0000"+String(c.code).trim().toUpperCase(),c]));
    let addedCollections=0,addedColors=0,updatedColors=0;
    for(const r of parsed){
      let collection=collectionMap.get(r.collectionName.toLowerCase());
      if(!collection){collection={id:uid(),name:r.collectionName,note:"",createdAt:new Date().toISOString()};currentCollections.push(collection);collectionMap.set(r.collectionName.toLowerCase(),collection);addedCollections++;}
      const key=collection.id+"\u0000"+r.code.toUpperCase();
      const old=colorMap.get(key);
      const color={id:old?.id||uid(),collectionId:collection.id,code:r.code,name:r.name,hex:r.hex,usedQuantity:r.usedQuantity,remaining:r.remaining,sheetCount:r.sheetCount,createdAt:old?.createdAt||new Date().toISOString()};
      if(old)updatedColors++;else addedColors++;
      colorMap.set(key,color);
    }
    await BeadDB.replaceAll(currentCollections,[...colorMap.values()]);
    activeCollectionId=null;$("colorSearch").value="";await refresh();
    notify(`导入完成：新增 ${addedColors} 种、更新 ${updatedColors} 种颜色`);
    alert(`Excel 导入完成！\n新增合集：${addedCollections} 个\n新增颜色：${addedColors} 种\n更新颜色：${updatedColors} 种`);
  }catch(e){alert(`无法导入 Excel：${e.message}`);}finally{$("importExcelInput").value="";}
}
document.addEventListener("click", e => {const button=e.target.closest("[data-letter-key]");if(!button)return;const key=button.dataset.letterKey;activeLetters[key]=button.dataset.letter||"";if(key==="color")renderDetail();else if(key==="allColor")renderAllColors();else {const parent=button.parentElement;parent.querySelectorAll(".letter-btn").forEach(b=>b.classList.toggle("active",b.dataset.letter===(activeLetters[key]||"")));applyBatchSearch(key);}});
$("addCollectionBtn").onclick=$("addCollectionBtn2").onclick=$("emptyAddBtn").onclick=()=>openCollectionDialog();
$("collectionForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("collectionName").value.trim();if(!name)return;const old=collections.find(c=>c.id===editingCollectionId);await BeadDB.saveCollection({id:editingCollectionId||uid(),name,note:$("collectionNote").value.trim(),createdAt:old?.createdAt||new Date().toISOString()});$("collectionDialog").close();await refresh();notify(editingCollectionId?"合集已更新":"合集已创建");});
$("collectionList").addEventListener("click",e=>{const b=e.target.closest("[data-open-collection]");if(b)openCollection(b.dataset.openCollection);});
$("backToCollections").onclick=closeDetail;
$("editCollectionBtn").onclick=()=>openCollectionDialog(collections.find(c=>c.id===activeCollectionId));
$("deleteCollectionBtn").onclick=async()=>{const c=collections.find(x=>x.id===activeCollectionId);if(!c)return;if(!confirm(`确定删除合集「${c.name}」及其中所有颜色吗？此操作无法撤销。`))return;await BeadDB.deleteColorsForCollection(c.id);await BeadDB.deleteCollection(c.id);closeDetail();await refresh();notify("合集已删除");};
$("addColorBtn").onclick=()=>openColorDialog();$("colorSearch").oninput=renderDetail;
$("colorList").addEventListener("click",async e=>{const edit=e.target.closest("[data-edit-color]"),del=e.target.closest("[data-delete-color]");if(edit)openColorDialog(colors.find(c=>c.id===edit.dataset.editColor));if(del){const c=colors.find(x=>x.id===del.dataset.deleteColor);if(c&&confirm(`确定删除色号「${c.code}」吗？`)){await BeadDB.deleteColor(c.id);await refresh();notify("颜色已删除");}}if(e.target.id==="detailEmptyAdd")openColorDialog();});
$("colorPicker").oninput=e=>$("colorHex").value=e.target.value.toUpperCase();
$("colorHex").oninput=e=>{if(/^#[0-9a-fA-F]{6}$/.test(e.target.value))$("colorPicker").value=e.target.value;};
$("colorForm").addEventListener("submit",async e=>{
  e.preventDefault();const hex=$("colorHex").value.trim().toUpperCase(),usedQuantity=Number($("colorUsedQuantity").value),remaining=Number($("colorRemaining").value),count=Number($("colorSheetCount").value);
  if(!/^#[0-9A-F]{6}$/.test(hex))return alert("请输入正确的 HEX 颜色，例如 #E9A7B5。");
  if([usedQuantity,remaining,count].some(n=>!Number.isSafeInteger(n)||n<0))return alert("数量必须是大于或等于 0 的整数。");
  const old=colors.find(c=>c.id===editingColorId),code=$("colorCode").value.trim();
  if(colors.some(c=>c.collectionId===activeCollectionId&&c.code.toLowerCase()===code.toLowerCase()&&c.id!==editingColorId))return alert("这个合集里已经存在相同色号，请检查后再保存。");
  await BeadDB.saveColor({id:editingColorId||uid(),collectionId:activeCollectionId,code,name:$("colorName").value.trim(),hex,usedQuantity,remaining,sheetCount:count,createdAt:old?.createdAt||new Date().toISOString()});
  $("colorDialog").close();await refresh();notify(editingColorId?"颜色已更新":"颜色已添加");
});
$("globalThreshold").onchange=()=>{const n=Number($("globalThreshold").value);if(!Number.isSafeInteger(n)||n<0){alert("提醒阈值必须是大于或等于 0 的整数。");$("globalThreshold").value=threshold();return;}localStorage.setItem("beadGlobalThreshold",String(n));renderAll();notify("统一低库存阈值已更新");};
$("restockCollection").onchange=()=>{activeLetters.restock="";renderRestock();applyBatchSearch("restock");};$("restockSearch").oninput=()=>applyBatchSearch("restock");$("consumeSearch").oninput=()=>applyBatchSearch("consume");
function applyBatchSearch(mode){
  const q=$(mode==="restock"?"restockSearch":"consumeSearch").value.trim().toLowerCase();
  const selector=mode==="restock"?"#restockList .restock-item":"#consumeList .restock-item";
  document.querySelectorAll(selector).forEach(row=>{const letter=activeLetters[mode];const matchesText=row.textContent.toLowerCase().includes(q);const matchesLetter=!letter||row.dataset.codeInitial===letter;row.classList.toggle("hidden",!(matchesText&&matchesLetter));});
}
$("restockList").addEventListener("input",e=>{if(e.target.matches("[data-restock-amount]"))updateBatch("restock");});
$("applyRestockBtn").onclick=async()=>{
  const inputs=[...document.querySelectorAll("[data-restock-amount]")],updates=inputs.map(i=>({id:i.dataset.restockAmount,amount:Number(i.value)})).filter(x=>x.amount>0);
  if(!updates.length)return notify("请先填写需要补豆的数量");
  if(updates.some(x=>!Number.isSafeInteger(x.amount)||x.amount<0))return alert("补豆数量必须是大于或等于 0 的整数。");
  for(const u of updates){const c=colors.find(x=>x.id===u.id);if(c)await BeadDB.saveColor({...c,remaining:stock(c)+u.amount});}
  await refresh();notify(`已为 ${updates.length} 种颜色补豆`);
};
$("consumeCollection").onchange=()=>{activeLetters.consume="";renderConsume();applyBatchSearch("consume");};$("consumeList").addEventListener("input",e=>{if(e.target.matches("[data-consume-amount]"))updateBatch("consume");});
$("applyConsumeBtn").onclick=async()=>{
  const inputs=[...document.querySelectorAll("[data-consume-amount]")],updates=inputs.map(i=>({id:i.dataset.consumeAmount,amount:Number(i.value)})).filter(x=>x.amount>0);
  if(!updates.length)return notify("请先填写本次要消耗的数量");
  if(updates.some(x=>!Number.isSafeInteger(x.amount)||x.amount<0))return alert("消耗数量必须是大于或等于 0 的整数。");
  if(updates.some(u=>{const c=colors.find(x=>x.id===u.id);return !c||u.amount>stock(c);}))return alert("有颜色的消耗数量超过当前剩余数量，请检查后再提交。");
  for(const u of updates){const c=colors.find(x=>x.id===u.id);if(c)await BeadDB.saveColor({...c,remaining:stock(c)-u.amount,usedQuantity:Number(c.usedQuantity ?? c.used ?? 0)+u.amount,sheetCount:sheetCount(c)+1});}
  await refresh();notify(`已消耗 ${updates.length} 种颜色；对应使用图纸次数各加 1`);
};
$("allColorSearch").oninput=renderAllColors;
$("allColorSort").onchange=renderAllColors;
$("allColorSortDirection").dataset.direction="asc";
$("allColorSortDirection").onclick=()=>{
  const next=$("allColorSortDirection").dataset.direction==="asc"?"desc":"asc";
  $("allColorSortDirection").dataset.direction=next;
  $("allColorSortDirection").textContent=next==="asc"?"升序 ↑":"降序 ↓";
  renderAllColors();
};
$("exportJsonBtn").onclick=exportJson;$("exportExcelBtn").onclick=exportExcel;$("importJsonInput").onchange=e=>importJson(e.target.files[0]);$("importExcelInput").onchange=e=>importExcel(e.target.files[0]);
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>showView(b.dataset.view));
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>$(b.dataset.close).close());
(async function init(){try{await refresh();}catch(e){console.error(e);alert("数据库初始化失败。请使用较新的 Chrome、Safari 或 Edge 浏览器，并通过 HTTPS 或 localhost 打开网站。");}})();
