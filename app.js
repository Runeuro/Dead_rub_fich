window.addEventListener('load',()=>{setTimeout(()=>{const s=document.getElementById('startupSplash');if(s){s.classList.add('done');setTimeout(()=>s.remove(),260)}},850)});


const URL='https://xeueknrdngciphkwddfu.supabase.co';
const KEY='sb_publishable_r-nKoe46FVG9AKyMDCQFJg_hTL6uws4';
const H={'apikey':KEY,'Authorization':'Bearer '+KEY,'Content-Type':'application/json','Prefer':'return=representation'};
let ordersData=[],dodelkiRows=[],orderedRows=[],expenseHistory=[],refreshBusy=false,toastTimer=null;
let ordersDataSignature='';
let archivePanelOpen=false;
const SCHEDULE_DAYS=['ПН','ВТ','СР','ЧТ','ПТ'];
const SCHEDULE_WORKERS=['Игорь','Константин К','Сергей Ю','Владимир','Павел','Константин Х','Сергей Ш'];
let scheduleState={names:[...SCHEDULE_WORKERS],cells:{}};
let expenseRows=[];
let expenseBaseBalance=0;
let expenseDraftTimer=null;
let expenseDraftLoaded=false;
let openExpenseHistoryIds=new Set();
let remindersRows=[];

/* === ЛЕНИВАЯ ЗАГРУЗКА ПО СЕКЦИЯМ === */
// Каждая секция регистрирует свою функцию обновления. Таймер автообновления
// запускается только для активной секции и очищается при переходе на другую.
const AUTO_REFRESH_MS = 30000;
let activeSectionId = null;
let sectionRefreshTimer = null;

// Какие таблицы нужны каждой секции (для частичной загрузки).
// null = не делать доп. запросов, только перерисовать из текущего состояния.
const sectionLoaders = {
  orders:   async () => { const changed=await loadOrdersSlice(); if(changed){ renderOrders(); renderArchivePanel(); } },
  dodelki:  async () => { await loadDodelkiSlice();    renderDodelki(); },
  ordered:  async () => { await loadOrderedSlice();    renderOrdered(); },
  schedule: async () => { await loadScheduleSlice();   renderScheduleAll(); },
  dashboard:async () => { await loadAll(true);         renderDashboard(); },
  expenses: async () => { await loadExpensesSlice();   renderExpenseRows(); renderExpenseTotal(); renderExpenseHistory(); },
  reminders:async () => { await loadRemindersSlice();  renderReminders(); renderHomeDate(); },
  todo:async () => { await loadScheduleState(); renderTodo(); renderHomeTomorrow(); }
};

/* Точечные загрузки — вместо семи таблиц сразу, тянем только то, что нужно секции. */
async function loadOrdersSlice(){
  try{
    const [ps,os]=await Promise.all([
      api('periods?select=*&order=sort_order.asc'),
      api('orders?select=*&order=sort_order.asc')
    ]);
    const nextData=ps.map(p=>({id:p.id,period:p.title,rows:os.filter(o=>o.period_id===p.id).map(o=>({id:o.id,number:o.number,product:o.product,address:o.address,ldsp:o.ldsp,furniture:o.furniture,facades:o.facades,assembly_ready:o.assembly_ready,assembler:o.assembler,installer:o.installer,note:o.note,ready:o.ready,created_at:o.created_at,updated_at:o.updated_at})),archived:!!p.archived}));
    const nextSignature=JSON.stringify(nextData);
    const changed=nextSignature!==ordersDataSignature;
    ordersData=nextData;
    ordersDataSignature=nextSignature;
    setStatus('● Онлайн',true);
    return changed;
  }catch(e){ console.error('[loadOrdersSlice]',e); setStatus('Ошибка загрузки',false); return false; }
}
async function loadDodelkiSlice(){
  try{
    dodelkiRows=await api('dodelki?select=*&order=completed.asc,sort_order.asc,created_at.asc');
    setStatus('● Онлайн',true);
  }catch(e){ console.error('[loadDodelkiSlice]',e); setStatus('Ошибка загрузки',false); }
}
async function loadOrderedSlice(){
  try{
    orderedRows=await api('ordered_positions?select=*&order=sort_order.asc');
    setStatus('● Онлайн',true);
  }catch(e){ console.error('[loadOrderedSlice]',e); setStatus('Ошибка загрузки',false); }
}
async function loadScheduleSlice(){
  try{
    const [os,dr]=await Promise.all([
      api('orders?select=*&order=sort_order.asc'),
      api('dodelki?select=*&order=completed.asc,sort_order.asc,created_at.asc')
    ]);
    // Восстанавливаем минимально нужные поля для пула заказов и доделок.
    // Полная структура periods/orders не требуется — schedule использует только строки заказов.
    // Но для сохранения совместимости с scheduleBricks() держим ordersData в форме периодов.
    // Поэтому — просто перезагрузим periods тоже.
    const ps=await api('periods?select=*&order=sort_order.asc');
    ordersData=ps.map(p=>({id:p.id,period:p.title,rows:os.filter(o=>o.period_id===p.id).map(o=>({id:o.id,number:o.number,product:o.product,address:o.address,ldsp:o.ldsp,furniture:o.furniture,facades:o.facades,assembly_ready:o.assembly_ready,assembler:o.assembler,installer:o.installer,note:o.note,ready:o.ready,created_at:o.created_at,updated_at:o.updated_at})),archived:!!p.archived}));
    ordersDataSignature=JSON.stringify(ordersData);
    dodelkiRows=dr;
    await loadScheduleState();
    setStatus('● Онлайн',true);
  }catch(e){ console.error('[loadScheduleSlice]',e); setStatus('Ошибка загрузки',false); }
}
async function loadExpensesSlice(){
  try{
    const [ex,ed]=await Promise.all([
      api('expenses?select=*&order=created_at.desc'),
      api('expense_drafts?id=eq.1&select=*')
    ]);
    expenseHistory=Array.isArray(ex)?ex:[];
    await loadScheduleState();
  if(!expenseDraftLoaded || !isEditing()){
      const draft=Array.isArray(ed)&&ed[0]?ed[0]:null;
      expenseRows=draft&&Array.isArray(draft.items)?draft.items.map(x=>({date:x.date||'',description:x.description||'',amount:x.amount??''})):[];
      const bal=draft?roundMoney(parseNum(draft.balance)):0;
      expenseBaseBalance=bal;
      const be=document.getElementById('expenseBalance');
      if(be)be.value=fmtMoney(bal-expensesSum());
      expenseDraftLoaded=true;
    }
    setStatus('● Онлайн',true);
  }catch(e){ console.error('[loadExpensesSlice]',e); setStatus('Ошибка загрузки',false); }
}
async function loadRemindersSlice(){
  try{
    remindersRows=await api('reminders?select=*&order=event_date.asc,created_at.asc');
    setStatus('● Онлайн',true);
  }catch(e){ console.error('[loadRemindersSlice]',e); setStatus('Ошибка загрузки',false); }
}

// Останавливает автообновление предыдущей секции.
function stopSectionRefresh(){
  if(sectionRefreshTimer){ clearInterval(sectionRefreshTimer); sectionRefreshTimer=null; }
}
// Запускает автообновление для конкретной секции.
function startSectionRefresh(id){
  stopSectionRefresh();
  activeSectionId=id;
  const loader=sectionLoaders[id];
  if(!loader) return;
  // Первый прогон — сразу (без ожидания таймера), но не блокируем UI.
  Promise.resolve().then(()=>{ if(activeSectionId===id) loader().catch(()=>{}); });
  sectionRefreshTimer=setInterval(()=>{
    if(isEditing()) return;                 // не мешаем вводу
    if(document.hidden) return;             // вкладка не активна — пропускаем
    if(activeSectionId!==id) return;        // секция уже сменилась — не трогаем
    loader().catch(()=>{});
  }, AUTO_REFRESH_MS);
}

const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const isEditing=()=>{const e=document.activeElement;return !!e&&(e.tagName==='INPUT'||e.tagName==='TEXTAREA'||e.tagName==='SELECT')};
function toast(msg){const t=document.getElementById('toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.add('hidden'),2600)}
function confirmDelete(details=''){return confirm('Уверен, что это надо удалить?'+(details?'\n\n'+details:''))}
function setStatus(text,ok=true){const e=document.getElementById('globalStatus');e.textContent=text;e.className='status '+(ok?'online':'offline')}
async function api(path,opt={}){
 const r=await fetch(URL+'/rest/v1/'+path,{...opt,headers:{...H,...(opt.headers||{})}});
 const raw=r.status===204?'':await r.text();
 if(!r.ok){
   let detail=raw;
   try{const j=raw?JSON.parse(raw):null;detail=j?.message||j?.hint||j?.details||j?.error||raw}catch(_){}
   const err=new Error(`${r.status} ${detail||r.statusText||'Request failed'}`);
   err.status=r.status;err.path=path;
   throw err;
 }
 if(!raw)return null;
 try{return JSON.parse(raw)}catch(_){return raw}
}
function apiErrorText(label,e){return `${label}: ${e?.message||String(e)}`}

/* === ТЕМА === */
function applyTheme(theme){
  document.documentElement.setAttribute('data-theme',theme);
  try{localStorage.setItem('rubanok_theme',theme)}catch(e){}
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', theme==='light'?'#f5f5f7':'#121212');
}
function toggleTheme(){
  const cur=document.documentElement.getAttribute('data-theme')||'dark';
  applyTheme(cur==='dark'?'light':'dark');
}
(function initTheme(){
  let saved='dark';
  try{saved=localStorage.getItem('rubanok_theme')||'dark'}catch(e){}
  applyTheme(saved);
})();

/* === ДОДЕЛКИ === */
function renderDodelki(){
  const q=(document.getElementById('dodelkiSearch')?.value||'').trim().toLocaleLowerCase('ru');
  // Фильтруем общий массив ДО разделения на активные и выполненные:
  // поэтому поиск одновременно охватывает обе таблицы.
  const visible=dodelkiRows.filter(r=>!q||Object.entries(r).some(([k,v])=>!['id','created_at','updated_at','sort_order'].includes(k)&&String(v??'').toLocaleLowerCase('ru').includes(q)));
  const active=visible.filter(r=>!r.completed);
  const done=visible.filter(r=>r.completed);

  const head=`<table class="dodelki-table"><colgroup><col style="width:120px"><col style="width:28%"><col style="width:34%"><col style="width:18%"><col style="width:90px"><col style="width:35px"></colgroup><thead><tr><th>№ заказа</th><th>Адрес</th><th>Описание</th><th>Монтажник</th><th>Готово</th><th></th></tr></thead><tbody>`;

  const dk=document.getElementById('dodelkiDesktop'),dm=document.getElementById('dodelkiMobile');
  dk.innerHTML=head+(active.length?active.map(dodelkaTableRow).join(''):'<tr><td colspan="6" class="empty">Нет активных позиций</td></tr>')+'</tbody></table>';
  dm.innerHTML=active.length?active.map(dodelkaMobileRow).join(''):'<div class="empty">Нет активных позиций</div>';

  const dkd=document.getElementById('dodelkiDoneDesktop'),dmd=document.getElementById('dodelkiDoneMobile');
  dkd.innerHTML=head+(done.length?done.map(dodelkaTableRow).join(''):'<tr><td colspan="6" class="empty">Пока ничего не выполнено</td></tr>')+'</tbody></table>';
  dmd.innerHTML=done.length?done.map(dodelkaMobileRow).join(''):'<div class="empty">Пока ничего не выполнено</div>';

  document.getElementById('dodelkiDoneCount').textContent=done.length;
}
function dodelkaTableRow(r){const i=dodelkiRows.indexOf(r);return `<tr class="row-enter ${r.completed?'completed':''}"><td><input type="text" value="${esc(r.order_number)}" onchange="editDodelka(${i},'order_number',this.value)"></td><td><input type="text" value="${esc(r.address)}" onchange="editDodelka(${i},'address',this.value)"></td><td><input type="text" value="${esc(r.description)}" onchange="editDodelka(${i},'description',this.value)"></td><td><input type="text" value="${esc(r.installer)}" onchange="editDodelka(${i},'installer',this.value)"></td><td class="center"><input class="done-check" type="checkbox" ${r.completed?'checked':''} onchange="completeDodelka(${i},this.checked)"></td><td><button class="delete" onclick="delDodelka(${i})">×</button></td></tr>`}
function dodelkaMobileRow(r){const i=dodelkiRows.indexOf(r);return `<div class="m-row ${r.completed?'completed':''}"><div class="m-grid"><div class="m-field"><div class="m-label">№ заказа</div><input class="m-input" value="${esc(r.order_number)}" onchange="editDodelka(${i},'order_number',this.value)"></div><div class="m-field"><div class="m-label">Монтажник</div><input class="m-input" value="${esc(r.installer)}" onchange="editDodelka(${i},'installer',this.value)"></div><div class="m-field wide"><div class="m-label">Адрес</div><input class="m-input" value="${esc(r.address)}" onchange="editDodelka(${i},'address',this.value)"></div><div class="m-field wide"><div class="m-label">Описание</div><input class="m-input" value="${esc(r.description)}" onchange="editDodelka(${i},'description',this.value)"></div></div><div class="m-actions"><label class="m-ready"><input class="done-check" type="checkbox" ${r.completed?'checked':''} onchange="completeDodelka(${i},this.checked)"> Готово</label><button class="delete" onclick="delDodelka(${i})">Удалить ×</button></div></div>`}
async function editDodelka(i,k,v){dodelkiRows[i][k]=v;try{await api('dodelki?id=eq.'+dodelkiRows[i].id,{method:'PATCH',body:JSON.stringify({[k]:v,updated_at:new Date().toISOString()})})}catch(e){toast('Ошибка сохранения')}}
async function completeDodelka(i,v){const row=dodelkiRows[i];row.completed=v;if(v){const el=document.querySelector(`#dodelkiDesktop tr input[on*='completeDodelka(${i},']`)?.closest('tr');if(el){el.classList.add('task-done-anim');await new Promise(resolve=>setTimeout(resolve,340));}}renderDodelki();renderBrickSources();try{await api('dodelki?id=eq.'+row.id,{method:'PATCH',body:JSON.stringify({completed:v,updated_at:new Date().toISOString()})})}catch(e){toast('Ошибка сохранения')}}
async function addDodelka(){try{const x=await api('dodelki',{method:'POST',body:JSON.stringify({sort_order:dodelkiRows.length})});dodelkiRows.push(x[0]);renderDodelki();renderBrickSources()}catch(e){toast('Не удалось добавить строку')}}
async function delDodelka(i){if(!confirmDelete('Доделка будет удалена без возможности восстановления.'))return;try{await api('dodelki?id=eq.'+dodelkiRows[i].id,{method:'DELETE'});dodelkiRows.splice(i,1);renderDodelki();renderBrickSources()}catch(e){toast('Ошибка удаления')}}

/* === ЗАКАЗНЫЕ ПОЗИЦИИ === */
function orderedDone(r){return!!(r.ordered&&r.in_workshop)}
function orderedGroupKey(r){return String(r.order_number||'').trim().toLocaleLowerCase('ru')||'__empty_'+r.id}
function orderedGroupDone(group){return group.length>0&&group.every(orderedDone)}
function orderedGroups(rows){const groups=new Map();rows.forEach(r=>{const key=orderedGroupKey(r);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)});return [...groups.values()]}
function renderOrdered(){
  const q=(document.getElementById('orderedSearch')?.value||'').trim().toLocaleLowerCase('ru');
  // Сначала ищем по всему массиву, затем раскладываем совпадения
  // по активным и готовым группам. Готовые позиции не выпадают из поиска.
  const visible=orderedRows.filter(r=>!q||Object.entries(r).some(([k,v])=>!['id','created_at','updated_at','sort_order'].includes(k)&&String(v??'').toLocaleLowerCase('ru').includes(q)));
  const groups=orderedGroups(visible);
  const activeGroups=groups.filter(g=>!orderedGroupDone(g));
  const doneGroups=groups.filter(g=>orderedGroupDone(g));
  const head=`<table class="ordered-table"><colgroup><col style="width:120px"><col><col style="width:85px"><col style="width:85px"><col style="width:42px"></colgroup><thead><tr><th>№ заказа</th><th>Наименование</th><th>Заказано</th><th>В цеху</th><th></th></tr></thead><tbody>`;
  const dk=document.getElementById('orderedDesktop'),dm=document.getElementById('orderedMobile');
  dk.innerHTML=head+activeGroups.map(orderedGroupedRows).join('')+(activeGroups.length?'':'<tr><td colspan="5" class="empty">Нет активных позиций</td></tr>')+'</tbody></table>';
  dm.innerHTML=activeGroups.length?activeGroups.flat().map(orderedMobileRow).join(''):'<div class="empty">Нет активных позиций</div>';
  const dkd=document.getElementById('orderedDoneDesktop'),dmd=document.getElementById('orderedDoneMobile');
  dkd.innerHTML=head+doneGroups.map(orderedGroupedRows).join('')+(doneGroups.length?'':'<tr><td colspan="5" class="empty">Пока ничего не готово</td></tr>')+'</tbody></table>';
  dmd.innerHTML=doneGroups.length?doneGroups.flat().map(orderedMobileRow).join(''):'<div class="empty">Пока ничего не готово</div>';
  document.getElementById('orderedDoneCount').textContent=doneGroups.reduce((n,g)=>n+g.length,0);
}
function orderedGroupedRows(group){
  let html='';
  group.forEach((r,n)=>{const i=orderedRows.indexOf(r);html+=`<tr class="${orderedDone(r)?'completed':''}">${n===0?`<td rowspan="${group.length}" style="vertical-align:top"><input type="text" value="${esc(r.order_number)}" onchange="editOrdered(${i},'order_number',this.value)" aria-label="Номер заказа"></td>`:''}<td><input type="text" value="${esc(r.description)}" onchange="editOrdered(${i},'description',this.value)" placeholder="Наименование позиции"></td><td class="center"><input class="big-check" type="checkbox" ${r.ordered?'checked':''} onchange="toggleOrdered(${i},'ordered',this.checked)"></td><td class="center"><input class="big-check" type="checkbox" ${r.in_workshop?'checked':''} onchange="toggleOrdered(${i},'in_workshop',this.checked)"></td><td><button class="delete" onclick="delOrdered(${i})" title="Удалить позицию">×</button></td></tr>`});
  return html;
}
async function editOrdered(i,k,v){
  const row=orderedRows[i];if(!row)return;
  if(k==='order_number'){
    const number=String(v||'').trim();
    const duplicates=number?orderedRows.filter((r,j)=>j!==i&&String(r.order_number||'').trim().toLowerCase()===number.toLowerCase()):[];
    if(duplicates.length){const ok=confirm(`Заказ № ${number} уже существует (${duplicates.length} поз.). Объединить позиции в один заказ?`);if(!ok){renderOrdered();return;}}
    v=number;
  }
  row[k]=v;
  try{await api('ordered_positions?id=eq.'+row.id,{method:'PATCH',body:JSON.stringify({[k]:v,updated_at:new Date().toISOString()})});renderOrdered();}
  catch(e){toast('Ошибка сохранения');}
}
async function toggleOrdered(i,k,v){const row=orderedRows[i];if(!row)return;row[k]=v;renderOrdered();try{await api('ordered_positions?id=eq.'+row.id,{method:'PATCH',body:JSON.stringify({[k]:v,updated_at:new Date().toISOString()})})}catch(e){toast('Ошибка сохранения')}}
async function addOrdered(){
  const number=prompt('Номер заказа для новой позиции (можно оставить пустым):','');if(number===null)return;
  const clean=number.trim();
  if(clean&&orderedRows.some(r=>String(r.order_number||'').trim().toLowerCase()===clean.toLowerCase())){
    if(!confirm(`Заказ № ${clean} уже существует. Добавить новую позицию к нему?`))return;
    await addOrderedToOrder(clean);return;
  }
  await createOrderedRow(clean);
}
async function addOrderedToOrder(number){await createOrderedRow(String(number||'').trim())}
async function addOrderedToOrderByIndex(i){const row=orderedRows[i];if(row)await createOrderedRow(String(row.order_number||'').trim())}
async function createOrderedRow(number){
  try{const payload={order_number:number||'',description:'',ordered:false,in_workshop:false,sort_order:orderedRows.length};const x=await api('ordered_positions',{method:'POST',body:JSON.stringify(payload)});orderedRows.push(x[0]);renderOrdered();toast('Позиция добавлена');}
  catch(e){toast('Не удалось добавить строку')}
}
function orderedCreatedTime(r){const d=Date.parse(r.created_at||r.updated_at||'');return Number.isFinite(d)?d:0}
async function reconcileOrderedDuplicates(){
  const scanBtn=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Свериться'));if(scanBtn){scanBtn.classList.add('reconcile-running');scanBtn.disabled=true;scanBtn.textContent='⟳ Проверяем…';}
  await new Promise(resolve=>setTimeout(resolve,450));
  const groups=orderedGroups(orderedRows.filter(r=>String(r.order_number||'').trim()));
  const duplicates=groups.filter(g=>g.length>1);
  if(!duplicates.length){if(scanBtn){scanBtn.classList.remove('reconcile-running');scanBtn.disabled=false;scanBtn.textContent='↻ Свериться';}alert('Дублей номеров заказов не найдено.');return;}
  document.querySelectorAll('#orderedDesktop tr,#orderedDoneDesktop tr').forEach(tr=>{if(duplicates.some(g=>g.some(r=>String(r.order_number||'').trim()===tr.textContent.trim().split('\n')[0])))tr.classList.add('duplicate-found')});
  for(const group of duplicates){
    const number=String(group[0].order_number||'').trim();
    const list=group.map((r,i)=>`${i+1}. ${r.description||'Без наименования'} — ${orderedDone(r)?'готово':'в работе'}`).join('\n');
    if(confirm(`Найден дубль заказа № ${number} (${group.length} строк):\n\n${list}\n\nОбъединить в один заказ?\nОК — объединить, Отмена — выбрать дальнейшее действие.`)){
      // Группировка выполняется по номеру; все позиции сохраняются. Статус группы автоматически остаётся «В работе», пока хотя бы одна позиция не закрыта.
      continue;
    }
    if(confirm(`Заказ № ${number}: оставить все строки как есть?\nОК — ничего не менять, Отмена — удалить дубликат, созданный последним.`))continue;
    const sorted=[...group].sort((a,b)=>orderedCreatedTime(a)-orderedCreatedTime(b));
    const latest=sorted[sorted.length-1];
    if(!confirm(`Удалить последнюю добавленную дублирующую позицию заказа № ${number}?\n${latest.description||'Без наименования'}\nЭто действие необратимо.`))continue;
    try{await api('ordered_positions?id=eq.'+latest.id,{method:'DELETE'});orderedRows=orderedRows.filter(r=>String(r.id)!==String(latest.id));toast(`Удалён последний дубль заказа № ${number}`)}catch(e){toast(`Не удалось удалить дубль заказа № ${number}`)}
  }
  renderOrdered();if(scanBtn){scanBtn.classList.remove('reconcile-running');scanBtn.disabled=false;scanBtn.textContent='↻ Свериться';}
}
async function delOrdered(i){if(!confirmDelete('Заказная позиция будет удалена без возможности восстановления.'))return;try{await api('ordered_positions?id=eq.'+orderedRows[i].id,{method:'DELETE'});orderedRows.splice(i,1);renderOrdered()}catch(e){toast('Ошибка удаления')}}
function orderedMobileRow(r){const i=orderedRows.indexOf(r);return `<div class="m-row ${orderedDone(r)?'completed':''}"><div class="m-grid"><div class="m-field"><div class="m-label">№ заказа</div><input class="m-input" value="${esc(r.order_number)}" onchange="editOrdered(${i},'order_number',this.value)"></div><div class="m-field wide"><div class="m-label">Наименование</div><input class="m-input" value="${esc(r.description)}" onchange="editOrdered(${i},'description',this.value)"></div></div><div class="m-checks" style="grid-template-columns:1fr 1fr"><div class="m-check"><input class="big-check" type="checkbox" ${r.ordered?'checked':''} onchange="toggleOrdered(${i},'ordered',this.checked)"><br>Заказано</div><div class="m-check"><input class="big-check" type="checkbox" ${r.in_workshop?'checked':''} onchange="toggleOrdered(${i},'in_workshop',this.checked)"><br>В цеху</div></div><div class="m-actions"><span></span><button class="delete" onclick="delOrdered(${i})">Удалить ×</button></div></div>`}

function toggleDone(id){document.getElementById(id).classList.toggle('open')}

/* === ГРАФИК === */
function scheduleCellKey(row,day){return row+'_'+day}
function getCell(row,day){return scheduleState.cells[scheduleCellKey(row,day)]||''}
function setCell(row,day,value){
  scheduleState.cells[scheduleCellKey(row,day)]=value;
  queueScheduleSave();
  renderBrickSources();
}
function normaliseScheduleState(raw){
  const s=raw||{};
  const cells={};
  const srcCells=s.cells||{};
  Object.entries(srcCells).forEach(([k,v])=>{
    if(typeof v==='string'){cells[k]=v;return}
    if(v&&typeof v==='object'){
      const parts=[];
      if(Array.isArray(v.items)) v.items.forEach(it=>{if(it&&it.number)parts.push(it.number+(it.note?' ('+it.note+')':''))});
      if(v.dayNote) parts.push(v.dayNote);
      cells[k]=parts.join('\n');
      return;
    }
    if(Array.isArray(v)){
      const parts=[];
      v.forEach(it=>{if(it&&it.type==='C')parts.push(it.text||'');else if(it&&it.number)parts.push(it.number+(it.note?' ('+it.note+')':''))});
      cells[k]=parts.filter(Boolean).join('\n');
    }
  });
  return {names:[...SCHEDULE_WORKERS],cells,notes:typeof s.notes==='string'?s.notes:'',todos:Array.isArray(s.todos)?s.todos:[]};
}
async function loadScheduleState(){
 try{
  const rows=await api('schedule_state?id=eq.1&select=state');
  if(rows&&rows[0]&&rows[0].state){scheduleState=normaliseScheduleState(rows[0].state)}
  else{scheduleState=normaliseScheduleState({})}
 }catch(e){scheduleState=normaliseScheduleState({})}
}
let scheduleSaveTimer=null;
async function saveScheduleState(showError=true){
 clearTimeout(scheduleSaveTimer);
 const payload={id:1,state:scheduleState,updated_at:new Date().toISOString()};
 try{await api('schedule_state?on_conflict=id',{method:'POST',headers:{'Prefer':'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(payload)});return true}
 catch(e){if(showError)toast('Не удалось сохранить данные в базе: '+(e?.message||'ошибка'));return false}
}
function queueScheduleSave(){clearTimeout(scheduleSaveTimer);scheduleSaveTimer=setTimeout(()=>saveScheduleState(),180)}
function setScheduleNotes(value){
  scheduleState.notes=String(value??'');
  const status=document.getElementById('scheduleNotesStatus');
  if(status)status.textContent='Сохраняем…';
  clearTimeout(scheduleSaveTimer);
  scheduleSaveTimer=setTimeout(async()=>{
    await saveScheduleState();
    if(status)status.textContent='Сохранено';
  },500);
}
function renderScheduleNotes(){
  const field=document.getElementById('scheduleNotes');
  if(field && field.value!==(scheduleState.notes||''))field.value=scheduleState.notes||'';
}

function renderSchedule(){
 const board=document.getElementById('scheduleBoard');if(!board)return;
 let out='<div class="schedule-grid"><div class="schedule-cell schedule-head">Монтажник</div>';
 SCHEDULE_DAYS.forEach(d=>out+=`<div class="schedule-cell schedule-head">${d}</div>`);
 for(let r=0;r<SCHEDULE_WORKERS.length;r++){
   out+=`<div class="schedule-cell schedule-name">${esc(SCHEDULE_WORKERS[r])}</div>`;
   for(let d=0;d<5;d++){
     out+=`<div class="schedule-cell"><textarea class="schedule-input" placeholder="Что делает…" oninput="setCell(${r},${d},this.value)">${esc(getCell(r,d))}</textarea></div>`;
   }
 }
 out+='</div>';board.innerHTML=out;
}
function scheduleBricks(){
 const mounting=[],fixes=[];
 for(const p of ordersData)for(const r of p.rows){
   if(!r.ready&&r.ldsp&&r.furniture&&(r.facades||r.assembly_ready))mounting.push({type:'M',id:String(r.id),number:r.number||'Без номера',worker:r.assembler||'',product:r.product||'',address:r.address||''});
 }
 for(const r of dodelkiRows){
   if(!r.completed)fixes.push({type:'D',id:String(r.id),number:r.order_number||'Без номера',worker:r.installer||'',product:r.description||'',address:r.address||''});
 }
 return{mounting,fixes}
}
function scheduleUsedNumbers(){
  const used=new Set();
  const haystack=Object.values(scheduleState.cells||{}).map(v=>String(v||'')).join('\n');
  if(!haystack)return used;
  const all=[];
  for(const p of ordersData)for(const r of p.rows)if(r.number)all.push(String(r.number).trim());
  for(const r of dodelkiRows)if(r.order_number)all.push(String(r.order_number).trim());
  const uniq=[...new Set(all.filter(Boolean))].sort((a,b)=>b.length-a.length);
  for(const num of uniq){
    const rx=new RegExp('(^|[^0-9A-Za-zА-Яа-я])'+num.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^0-9A-Za-zА-Яа-я]|$)');
    if(rx.test(haystack))used.add(num);
  }
  return used;
}
function poolItemHTML(x){
  const tag=x.type==='M'?'М':'Д';
  const tagCls=x.type==='M'?'':'d';
  const worker=x.worker?`<span class="worker">${esc(x.worker)}</span>`:'';
  const meta=[x.product,x.address].filter(Boolean).join(' / ');
  return `<div class="schedule-pool-item" data-number="${esc(String(x.number).trim())}">
    <span class="tag ${tagCls}">${tag}</span>
    <div class="main">
      <div class="line1"><span class="num">${esc(x.number)}</span>${worker}</div>
      ${meta?`<div class="meta" title="${esc(meta)}">${esc(meta)}</div>`:''}
    </div>
  </div>`;
}
function renderBrickSources(){
  const s=scheduleBricks();
  const used=scheduleUsedNumbers();
  const m=document.getElementById('scheduleMounting'),d=document.getElementById('scheduleDodelki');
  if(!m||!d)return;

  m.innerHTML=s.mounting.length?s.mounting.map(poolItemHTML).join(''):'<div class="schedule-pool-empty">Нет доступных заказов</div>';
  d.innerHTML=s.fixes.length?s.fixes.map(poolItemHTML).join(''):'<div class="schedule-pool-empty">Нет доступных доделок</div>';

  document.querySelectorAll('#scheduleMounting .schedule-pool-item, #scheduleDodelki .schedule-pool-item').forEach(el=>{
    const num=el.getAttribute('data-number')||'';
    if(num && used.has(num)) el.classList.add('used');
  });

  document.getElementById('scheduleMountingCount').textContent=s.mounting.length;
  document.getElementById('scheduleDodelkiCount').textContent=s.fixes.length;
}
function renderScheduleAll(){renderSchedule();renderBrickSources();renderScheduleNotes()}
async function clearSchedule(){
  if(!confirmDelete('Будут очищены все записи в расписании. Заметки на полях останутся.'))return;
  scheduleState={names:[...SCHEDULE_WORKERS],cells:{},notes:scheduleState.notes||'',todos:Array.isArray(scheduleState.todos)?scheduleState.todos:[]};
  await saveScheduleState();renderScheduleAll();toast('Расписание очищено');
}

/* === ЗАКАЗЫ === */
function blankOrder(){return{number:'',product:'',address:'',ldsp:false,furniture:false,facades:false,assembly_ready:false,assembler:'',installer:'',note:'',ready:false}}

/* Полная загрузка — нужна при старте (для главной, графика и dashboard),
   а также как резерв для dashboard. Секции с ленивой загрузкой её не вызывают. */
async function loadAll(silent=false){
 if(refreshBusy)return;refreshBusy=true;
 const errors=[];
 const get=async(label,path,fallback)=>{
   try{return await api(path)}
   catch(e){console.error('[Rubanok]',label,path,e);errors.push(apiErrorText(label,e));return fallback}
 };
 try{
  const [ps,os,dr,op,ex,ed,rm]=await Promise.all([
    get('Заказы — периоды','periods?select=*&order=sort_order.asc',[]),
    get('Заказы — строки','orders?select=*&order=sort_order.asc',[]),
    get('Доделки','dodelki?select=*&order=completed.asc,sort_order.asc,created_at.asc',[]),
    get('Заказные позиции','ordered_positions?select=*&order=sort_order.asc',[]),
    get('Расходы — история','expenses?select=*&order=created_at.desc',[]),
    get('Расходы — черновик','expense_drafts?id=eq.1&select=*',[]),
    get('Напоминания','reminders?select=*&order=event_date.asc,created_at.asc',[])
  ]);
  ordersData=ps.map(p=>({id:p.id,period:p.title,rows:os.filter(o=>o.period_id===p.id).map(o=>({id:o.id,number:o.number,product:o.product,address:o.address,ldsp:o.ldsp,furniture:o.furniture,facades:o.facades,assembly_ready:o.assembly_ready,assembler:o.assembler,installer:o.installer,note:o.note,ready:o.ready,created_at:o.created_at,updated_at:o.updated_at})),archived:!!p.archived}));
    ordersDataSignature=JSON.stringify(ordersData);
  dodelkiRows=dr;orderedRows=op;expenseHistory=Array.isArray(ex)?ex:[];remindersRows=Array.isArray(rm)?rm:[];
  await loadScheduleState();
  if(!expenseDraftLoaded || !isEditing()){
    const draft=Array.isArray(ed)&&ed[0]?ed[0]:null;
    expenseRows=draft&&Array.isArray(draft.items)?draft.items.map(x=>({date:x.date||'',description:x.description||'',amount:x.amount??''})):[];
    const bal=draft?roundMoney(parseNum(draft.balance)):0;
    expenseBaseBalance=bal;
    const be=document.getElementById('expenseBalance');
    if(be)be.value=fmtMoney(bal-expensesSum());
    expenseDraftLoaded=true;
  }
  renderOrders();renderArchivePanel();renderDodelki();renderOrdered();renderScheduleAll();renderExpenseRows();renderExpenseTotal();renderExpenseHistory();renderReminders();renderHomeDate();
  if(errors.length){
    setStatus('Ошибка загрузки',false);
    console.error('[Rubanok] Ошибки загрузки:',errors);
    if(!silent)toast('Не загрузилось: '+errors.join(' · '));
  }else{
    setStatus('● Онлайн',true);
  }
 }catch(e){
  console.error('[Rubanok] Критическая ошибка загрузки',e);
  setStatus('Ошибка соединения',false);
  if(!silent)toast('Не удалось загрузить данные: '+(e?.message||e));
 }finally{refreshBusy=false}
}
function periodOpen(id){return localStorage.getItem('period_'+id)!=='closed'}function setPeriodOpen(id,open){localStorage.setItem('period_'+id,open?'open':'closed')}
function orderMatches(r,q){return !q||[r.number,r.product,r.address].some(v=>String(v||'').toLowerCase().includes(q.toLowerCase()))}

function archivePeriodOpen(id){return localStorage.getItem('archive_period_'+id)==='open'}
function setArchivePeriodOpen(id,open){localStorage.setItem('archive_period_'+id,open?'open':'closed')}

function renderOrders(){
  ordersDataSignature=JSON.stringify(ordersData);
  const root=document.getElementById('ordersApp');
  const q=(document.getElementById('orderSearch')?.value||'').trim().toLocaleLowerCase('ru');
  const archiveEl=document.getElementById('archivePanel');

  if(q){
    // Во время поиска просматриваем ВСЕ периоды, включая архивные.
    // На экране остаются только периоды, в которых есть совпадения.
    if(archiveEl)archiveEl.innerHTML='';
    const matches=[];
    ordersData.forEach(p=>{
      const rows=p.rows.filter(r=>[r.number,r.product,r.address,r.assembler,r.installer,r.note].some(v=>String(v??'').toLocaleLowerCase('ru').includes(q)));
      if(rows.length)matches.push({p,pi:ordersData.indexOf(p),rows});
    });
    if(!matches.length){root.innerHTML='<div class="card"><div class="empty">Ничего не найдено ни в активных периодах, ни в архиве</div></div>';return;}
    root.innerHTML='<div class="periods-wrap search-periods">'+matches.map(({p,pi,rows})=>renderPeriodBlock(p,pi,rows,!!p.archived,true)).join('')+'</div>';
    return;
  }

  const activePeriods=ordersData.filter(p=>!p.archived);
  if(!activePeriods.length){root.innerHTML='<div class="card"><div class="empty">Нет периодов</div></div>';if(archivePanelOpen)renderArchivePanel();return}
  const collapsed=[],expanded=[];
  activePeriods.forEach((p)=>{
    const pi=ordersData.indexOf(p);
    const rows=p.rows;
    const open=periodOpen(p.id);
    if(open) expanded.push({p,pi,rows});
    else collapsed.push({p,pi});
  });
  let html='<div class="periods-wrap">';
  if(collapsed.length){
    html+='<div class="periods-chips">';
    collapsed.forEach(({p,pi})=>{
      html+=`<button class="period-chip" onclick="togglePeriod(${pi})" title="Развернуть период">${esc(p.period||'Без названия')}</button>`;
    });
    html+='</div>';
  }
  expanded.forEach(({p,pi,rows})=>{html+=renderPeriodBlock(p,pi,rows,false);});
  html+='</div>';
  root.innerHTML=html;
  if(archivePanelOpen)renderArchivePanel();
}
function renderPeriodBlock(p,pi,rows,isArchived,searchMode=false){
  return `<section class="period open ${isArchived?'period-archived':''}">
      <div class="period-head">
        <button class="period-toggle" onclick="${searchMode?'void(0)':`togglePeriod(${pi})`}">
          <span class="chevron">›</span>
          <input class="period-title-input" value="${esc(p.period)}" onclick="event.stopPropagation()" onchange="editPeriod(${pi},this.value)">
          <span class="period-meta">${p.rows.length} строк</span>
        </button>
        <div class="period-tools">
          <button class="btn btn-sm" onclick="addOrderRow(${pi})">＋ Строка</button>
          <button class="btn btn-sm btn-danger" onclick="delPeriod(${pi})">− Период</button>
          <label class="archive-check ${p.archived?'checked':''}" title="Отметить как архив">
            <input type="checkbox" ${p.archived?'checked':''} onchange="toggleArchivePeriod(${pi},this.checked)">
            Архив
          </label>
        </div>
      </div>
      <div class="period-body">
        <div class="table-wrap desktop-table">
          <table>
            <colgroup><col class="col-num"><col class="col-product"><col><col style="width:54px"><col style="width:54px"><col style="width:72px"><col style="width:92px"><col class="col-worker"><col class="col-worker"><col class="col-note"><col style="width:34px"></colgroup>
            <thead><tr><th>№ / готово</th><th>Изделие</th><th>Адрес</th><th>ЛДСП</th><th>Фур-ра</th><th>Фасады</th><th>Готовность<br>к сборке</th><th>Сборщик</th><th>Монтажник</th><th>Примечание</th><th></th></tr></thead>
            <tbody>${rows.length?rows.map(r=>orderTableRow(pi,p.rows.indexOf(r),r)).join(''):'<tr><td colspan="11" class="empty">Ничего не найдено</td></tr>'}</tbody>
          </table>
        </div>
        <div class="mobile-list">${rows.length?rows.map(r=>orderMobileRow(pi,p.rows.indexOf(r),r)).join(''):'<div class="empty">Ничего не найдено</div>'}</div>
      </div>
    </section>`;
}
function orderTableRow(pi,ri,r){return `<tr><td><input type="text" value="${esc(r.number)}" onchange="editOrder(${pi},${ri},'number',this.value,this)" style="width:calc(100% - 34px);display:inline-block"><button class="ready-btn ${r.ready?'on':''}" onclick="toggleOrder(${pi},${ri},'ready',${!r.ready},this)">${r.ready?'✓':''}</button></td><td><input type="text" value="${esc(r.product)}" onchange="editOrder(${pi},${ri},'product',this.value,this)"></td><td><input type="text" value="${esc(r.address)}" onchange="editOrder(${pi},${ri},'address',this.value,this)"></td>${materialCell(pi,ri,'ldsp',r.ldsp,'ЛДСП')}${materialCell(pi,ri,'furniture',r.furniture,'Фур-ра')}${materialCell(pi,ri,'facades',r.facades,'Фасады')}${materialCell(pi,ri,'assembly_ready',r.assembly_ready,'Готовность к сборке')}<td><input type="text" value="${esc(r.assembler)}" onchange="editOrder(${pi},${ri},'assembler',this.value,this)"></td><td><input type="text" value="${esc(r.installer)}" onchange="editOrder(${pi},${ri},'installer',this.value,this)"></td><td><input type="text" value="${esc(r.note)}" onchange="editOrder(${pi},${ri},'note',this.value,this)"></td><td><button class="delete" onclick="delOrderRow(${pi},${ri})">×</button></td></tr>`}
function materialCell(pi,ri,k,v,title){return `<td class="center"><button class="material ${v?'on':''}" title="${title}" onclick="toggleOrder(${pi},${ri},'${k}',${!v},this)"></button></td>`}
function orderMobileRow(pi,ri,r){return `<div class="m-row"><div class="m-grid"><div class="m-field"><div class="m-label">№ заказа</div><input class="m-input" value="${esc(r.number)}" onchange="editOrder(${pi},${ri},'number',this.value,this)"></div><div class="m-field"><div class="m-label">Изделие</div><input class="m-input" value="${esc(r.product)}" onchange="editOrder(${pi},${ri},'product',this.value,this)"></div><div class="m-field wide"><div class="m-label">Адрес</div><input class="m-input" value="${esc(r.address)}" onchange="editOrder(${pi},${ri},'address',this.value,this)"></div><div class="m-field"><div class="m-label">Сборщик</div><input class="m-input" value="${esc(r.assembler)}" onchange="editOrder(${pi},${ri},'assembler',this.value,this)"></div><div class="m-field"><div class="m-label">Монтажник</div><input class="m-input" value="${esc(r.installer)}" onchange="editOrder(${pi},${ri},'installer',this.value,this)"></div><div class="m-field wide"><div class="m-label">Примечание</div><input class="m-input" value="${esc(r.note)}" onchange="editOrder(${pi},${ri},'note',this.value,this)"></div></div><div class="m-checks">${mobileCheck(pi,ri,'ldsp',r.ldsp,'ЛДСП')}${mobileCheck(pi,ri,'furniture',r.furniture,'Фур-ра')}${mobileCheck(pi,ri,'facades',r.facades,'Фасады')}${mobileCheck(pi,ri,'assembly_ready',r.assembly_ready,'Сборка')}</div><div class="m-actions"><label class="m-ready"><button class="ready-btn ${r.ready?'on':''}" onclick="toggleOrder(${pi},${ri},'ready',${!r.ready},this)">${r.ready?'✓':''}</button> Проект готов</label><button class="delete" onclick="delOrderRow(${pi},${ri})">Удалить ×</button></div></div>`}
function mobileCheck(pi,ri,k,v,label){return `<div class="m-check"><button class="material ${v?'on':''}" onclick="toggleOrder(${pi},${ri},'${k}',${!v},this)"></button>${label}</div>`}
async function editOrder(pi,ri,k,v,el){ordersData[pi].rows[ri][k]=v;ordersDataSignature=JSON.stringify(ordersData);const row=el?.closest('tr,.m-row');if(row)row.classList.add('row-changed');const q=(document.getElementById('orderSearch')?.value||'').trim();if(q)renderOrders();try{await api('orders?id=eq.'+ordersData[pi].rows[ri].id,{method:'PATCH',body:JSON.stringify({[k]:v,updated_at:new Date().toISOString()})})}catch(e){toast('Ошибка сохранения')}}
async function toggleOrder(pi,ri,k,v,el){ordersData[pi].rows[ri][k]=v;ordersDataSignature=JSON.stringify(ordersData);if(el){el.classList.toggle('on',!!v);if(k==='ready')el.textContent=v?'✓':'';}const row=el?.closest('tr,.m-row');if(row)row.classList.add('row-changed');renderBrickSources();try{await api('orders?id=eq.'+ordersData[pi].rows[ri].id,{method:'PATCH',body:JSON.stringify({[k]:v,updated_at:new Date().toISOString()})})}catch(e){toast('Ошибка сохранения')}}
function togglePeriod(pi){const p=ordersData[pi];if(p.archived){const open=!archivePeriodOpen(p.id);setArchivePeriodOpen(p.id,open);renderArchivePanel()}else{const open=!periodOpen(p.id);setPeriodOpen(p.id,open);renderOrders()}}
async function editPeriod(pi,v){ordersData[pi].period=v;try{await api('periods?id=eq.'+ordersData[pi].id,{method:'PATCH',body:JSON.stringify({title:v})})}catch(e){toast('Ошибка сохранения')}}
async function toggleArchivePeriod(pi,archived){
  const p=ordersData[pi];
  try{
    await api('periods?id=eq.'+p.id,{method:'PATCH',body:JSON.stringify({archived:!!archived})});
    p.archived=!!archived;
    renderOrders();renderArchivePanel();
    toast(archived?'Период перенесён в архив':'Период возвращён из архива');
  }catch(e){
    toast('Ошибка. Проверьте, что в таблице periods есть столбец archived (boolean).');
    renderOrders();renderArchivePanel();
  }
}
function toggleArchivePanel(){
  archivePanelOpen=!archivePanelOpen;
  renderArchivePanel();
}
function renderArchivePanel(){
  const el=document.getElementById('archivePanel');if(!el)return;
  if(!archivePanelOpen){el.innerHTML='';return}
  const archived=ordersData.filter(p=>p.archived);
  if(!archived.length){
    el.innerHTML=`<div class="archive-panel"><div class="archive-panel-head"><span>🗄 Архив периодов</span><button onclick="toggleArchivePanel()" title="Скрыть">×</button></div><div class="archive-empty">В архиве пусто</div></div>`;
    return;
  }
  let html=`<div class="archive-panel">
    <div class="archive-panel-head"><span class="archived-chip-label">🗄 Архив периодов · ${archived.length}</span><button onclick="toggleArchivePanel()" title="Скрыть">×</button></div>
    <div class="periods-chips">`;
  archived.forEach((p)=>{
    html+=`<button class="period-chip archived" onclick="openArchivePeriod(${ordersData.indexOf(p)})" title="Развернуть архивный период">${esc(p.period||'Без названия')}</button>`;
  });
  html+='</div>';
  archived.forEach((p)=>{
    if(!archivePeriodOpen(p.id))return;
    const pi=ordersData.indexOf(p);
    const rows=p.rows;
    html+=renderPeriodBlock(p,pi,rows,true);
  });
  html+='</div>';
  el.innerHTML=html;
}
function openArchivePeriod(pi){
  const p=ordersData[pi];
  const open=!archivePeriodOpen(p.id);
  setArchivePeriodOpen(p.id,open);
  renderArchivePanel();
}
async function addPeriod(){try{const r=await api('periods',{method:'POST',body:JSON.stringify({title:'Новый период',sort_order:ordersData.length,archived:false})});const p={id:r[0].id,period:r[0].title,rows:[],archived:false};ordersData.push(p);setPeriodOpen(p.id,true);await addOrderRow(ordersData.length-1);renderOrders()}catch(e){toast('Не удалось создать период')}}
async function addOrderRow(pi){try{const r=blankOrder(),x=await api('orders',{method:'POST',body:JSON.stringify({period_id:ordersData[pi].id,...r,sort_order:ordersData[pi].rows.length})});ordersData[pi].rows.push({...r,id:x[0].id});if(ordersData[pi].archived){setArchivePeriodOpen(ordersData[pi].id,true);renderArchivePanel()}else{setPeriodOpen(ordersData[pi].id,true);renderOrders()}}catch(e){toast('Не удалось добавить строку')}}
async function delOrderRow(pi,ri){if(!confirmDelete('Строка заказа будет удалена без возможности восстановления.'))return;try{await api('orders?id=eq.'+ordersData[pi].rows[ri].id,{method:'DELETE'});ordersData[pi].rows.splice(ri,1);if(ordersData[pi].archived)renderArchivePanel();else renderOrders();renderBrickSources()}catch(e){toast('Ошибка удаления')}}
async function delPeriod(pi){if(!confirmDelete('Будет удалён период и связанные с ним заказы, если база настроена на каскадное удаление.'))return;try{await api('periods?id=eq.'+ordersData[pi].id,{method:'DELETE'});ordersData.splice(pi,1);renderOrders();renderArchivePanel()}catch(e){toast('Ошибка удаления периода')}}

function clearSearch(id,fn){document.getElementById(id).value='';fn();document.getElementById(id).focus()}

/* === РАСХОДЫ === */
function parseNum(s){
  if(typeof s==='number')return s;
  const v=String(s||'').replace(/\s/g,'').replace(',','.').replace(/[^\d.\-]/g,'');
  const n=parseFloat(v);
  return isNaN(n)?0:n;
}
function fmtMoney(n){
  const v=Number(n)||0;
  return v.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function queueExpenseDraftSave(){
  clearTimeout(expenseDraftTimer);
  expenseDraftTimer=setTimeout(saveExpenseDraft,350);
}
async function saveExpenseDraft(){
  const balance=roundMoney(expenseBaseBalance);
  const items=expenseRows.map(r=>({date:r.date||'',description:r.description||'',amount:roundMoney(parseNum(r.amount))}));
  try{
    await api('expense_drafts?id=eq.1',{method:'PATCH',body:JSON.stringify({balance,items,updated_at:new Date().toISOString()})});
  }catch(e){}
}
async function clearExpenseDraft(balance=0){
  clearTimeout(expenseDraftTimer);
  try{
    await api('expense_drafts?id=eq.1',{method:'PATCH',body:JSON.stringify({balance,items:[],updated_at:new Date().toISOString()})});
  }catch(e){throw e}
}
function renderExpenseRows(){
  const tb=document.getElementById('expenseRowsBody');if(!tb)return;
  if(!expenseRows.length){tb.innerHTML='<tr><td colspan="4" class="empty">Нет расходов — нажмите «＋ Строка»</td></tr>';return}
  tb.innerHTML=expenseRows.map((r,i)=>`
    <tr>
      <td><input type="text" value="${esc(r.date)}" placeholder="ДД.ММ.ГГ" oninput="editExpense(${i},'date',this.value)"></td>
      <td><input type="text" value="${esc(r.description)}" placeholder="На что потрачено…" oninput="editExpense(${i},'description',this.value)"></td>
      <td><input type="text" value="${esc(r.amount)}" placeholder="0" inputmode="decimal" oninput="editExpense(${i},'amount',this.value)" onblur="formatExpenseInput(${i},this)"></td>
      <td><button class="delete" onclick="delExpenseRow(${i})">×</button></td>
    </tr>`).join('');
}
function formatExpenseInput(i,input){if(String(expenseRows[i]?.amount??'').trim()==='')return;const n=parseNum(expenseRows[i].amount);expenseRows[i].amount=fmtMoney(roundMoney(n));input.value=expenseRows[i].amount;renderExpenseTotal();queueExpenseDraftSave()}
function editExpense(i,k,v){expenseRows[i][k]=k==='amount'&&String(v).trim()!==''?String(v):v;renderExpenseTotal();queueExpenseDraftSave()}
function onBalanceInput(){renderExpenseTotal();queueExpenseDraftSave()}
function roundMoney(n){return Math.round((Number(n)||0)*100)/100}
function openBalanceDeposit(){
  const m=document.getElementById('balanceModal');if(!m)return;
  m.classList.remove('hidden');
  const i=document.getElementById('balanceDepositAmount');if(i){i.value='';setTimeout(()=>i.focus(),50)}
}
function closeBalanceDeposit(){document.getElementById('balanceModal')?.classList.add('hidden')}
async function confirmBalanceDeposit(){
  const add=roundMoney(parseNum(document.getElementById('balanceDepositAmount')?.value||0));
  if(add<=0){toast('Введите сумму больше нуля');return}
  const oldBalance=roundMoney(expenseBaseBalance);
  const balanceBeforeExpenses=roundMoney(oldBalance+add);
  const sum=roundMoney(expensesSum());
  const newBalance=roundMoney(balanceBeforeExpenses-sum);
  const items=expenseRows.map(r=>({date:r.date||'',description:r.description||'',amount:roundMoney(parseNum(r.amount))}));
  const now=new Date();
  const name=now.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric'})+' '+now.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  try{
    if(items.length){
      await api('expenses',{method:'POST',body:JSON.stringify({name,income:add,balance:balanceBeforeExpenses,items,total:newBalance})});
      expenseRows=[];
    }
    expenseBaseBalance=newBalance;
    const input=document.getElementById('expenseBalance');if(input)input.value=fmtMoney(expenseBaseBalance);
    await clearExpenseDraft(expenseBaseBalance);
    await loadExpensesSlice();renderExpenseRows();renderExpenseTotal();renderExpenseHistory();
    closeBalanceDeposit();toast(items.length?'Расходы сохранены в истории, баланс обновлён':'Баланс пополнен');
  }catch(e){console.error(e);toast('Не удалось сохранить изменения. Проверьте соединение с базой.');}
}
function addExpenseRow(){
  const today=new Date();const dd=String(today.getDate()).padStart(2,'0');const mm=String(today.getMonth()+1).padStart(2,'0');
  expenseRows.push({date:`${dd}.${mm}`,description:'',amount:''});
  renderExpenseRows();renderExpenseTotal();queueExpenseDraftSave();
  const inputs=document.querySelectorAll('#expenseRowsBody tr:last-child input');if(inputs[1])inputs[1].focus();
}
function delExpenseRow(i){if(!confirmDelete('Строка расхода будет удалена из текущего черновика.'))return;expenseRows.splice(i,1);renderExpenseRows();renderExpenseTotal();queueExpenseDraftSave()}
function expensesSum(){return roundMoney(expenseRows.reduce((s,r)=>s+roundMoney(parseNum(r.amount)),0))}
function renderExpenseTotal(){
  const bal=roundMoney(expenseBaseBalance-expensesSum());
  const input=document.getElementById('expenseBalance');if(input)input.value=fmtMoney(bal);
}
async function deleteExpenseHistory(id){
  if(!confirmDelete('Сохранённая таблица расходов будет удалена из истории.'))return;
  try{
    await api('expenses?id=eq.'+id,{method:'DELETE'});
    expenseHistory=expenseHistory.filter(h=>h.id!==id);
    openExpenseHistoryIds.delete(id);
    renderExpenseHistory();
    toast('Таблица удалена из истории');
  }catch(e){toast('Не удалось удалить таблицу')}
}
function renderExpenseHistory(){
  const list=document.getElementById('expenseHistoryList');if(!list)return;
  if(!expenseHistory.length){openExpenseHistoryIds.clear();list.innerHTML='<div class="card"><div class="empty">История пуста</div></div>';return}
  const validIds=new Set(expenseHistory.map(h=>h.id));
  openExpenseHistoryIds=new Set([...openExpenseHistoryIds].filter(id=>validIds.has(id)));
  list.innerHTML=expenseHistory.map((h)=>{
    const items=Array.isArray(h.items)?h.items:[];
    const expenseSum=roundMoney(items.reduce((s,i)=>s+Number(i.amount||0),0));
    const balanceAfter=roundMoney(Number(h.total||0));
    const balanceBefore=roundMoney(Number(h.balance||0));
    const income=h.income!==undefined&&h.income!==null?roundMoney(Number(h.income)):roundMoney(balanceBefore+expenseSum-balanceAfter);
    const incomeLabel=h.income!==undefined&&h.income!==null?'':'*';
    const rows=items.length?items.map(it=>`
      <tr>
        <td style="width:140px">${esc(it.date||'')}</td>
        <td>${esc(it.description||'')}</td>
        <td style="width:160px;text-align:right;font-variant-numeric:tabular-nums">${fmtMoney(it.amount)}</td>
      </tr>`).join(''):'<tr><td colspan="3" class="empty">Пусто</td></tr>';
    return `<div class="expense-history-item ${openExpenseHistoryIds.has(h.id)?'open':''}" id="expHist${h.id}">
      <div class="expense-history-head" role="button" tabindex="0" onclick="toggleExpenseHistory(${h.id})" onkeydown="if(event.key==='Enter'||event.key===' ')toggleExpenseHistory(${h.id})">
        <span class="chevron">›</span>
        <span class="expense-history-date">${esc(h.name||'Без названия')}</span>
        <span class="expense-history-metrics">
          <span>Внесено <b>${fmtMoney(income)}${incomeLabel}</b></span>
          <span>Расходы <b>${fmtMoney(expenseSum)}</b></span>
          <span>Баланс <b>${fmtMoney(balanceAfter)}</b></span>
          <span>${items.length} строк</span>
        </span>
        <button class="btn btn-sm btn-danger" type="button" onclick="event.stopPropagation();deleteExpenseHistory(${h.id})">Удалить</button>
      </div>
      <div class="expense-history-body">
        <table class="ordered-table">
          <thead><tr><th>Дата</th><th>Описание</th><th style="text-align:right">Сумма</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
  }).join('');
}function toggleExpenseHistory(id){
  const el=document.getElementById('expHist'+id);if(!el)return;
  const open=!el.classList.contains('open');
  el.classList.toggle('open',open);
  if(open)openExpenseHistoryIds.add(id);else openExpenseHistoryIds.delete(id);
}


/* === НАПОМИНАНИЯ === */
function gmt7Now(){
  // Используем локальное время устройства/системы без ручного смещения часового пояса.
  return new Date();
}
function parseReminderDate(v){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||''));return m?new Date(Date.UTC(+m[1],+m[2]-1,+m[3])):null}
function getReminderTarget(r,from=new Date()){
  const base=parseReminderDate(r.event_date);if(!base)return null;
  if(r.type!=='birthday')return base;
  const y=from.getUTCFullYear(), candidate=new Date(Date.UTC(y,base.getUTCMonth(),base.getUTCDate()));
  return candidate>=new Date(Date.UTC(y,from.getUTCMonth(),from.getUTCDate()))?candidate:new Date(Date.UTC(y+1,base.getUTCMonth(),base.getUTCDate()));
}
function reminderDays(r,from=new Date()){
  const today=new Date(Date.UTC(from.getUTCFullYear(),from.getUTCMonth(),from.getUTCDate()));
  const target=getReminderTarget(r,today);return target?Math.round((target-today)/86400000):999999;
}
function reminderDateText(d){return d?d.toLocaleDateString('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'}):''}
function reminderDaysText(n){if(n===0)return'сегодня';if(n===1)return'завтра';if(n>1&&n<5)return`через ${n} дн.`;if(n===5)return'через 5 дн.';return`через ${n} дн.`}
function renderReminders(){
  const up=document.getElementById('reminderUpcoming'),all=document.getElementById('reminderAllBody');if(!up||!all)return;
  const now=new Date();
  const upcoming=remindersRows.map(r=>({...r,_days:reminderDays(r,now),_target:getReminderTarget(r,now)})).filter(r=>r._days>=0&&r._days<=5).sort((a,b)=>a._days-b._days);
  up.innerHTML=upcoming.length?upcoming.map(r=>`<div class="reminder-item"><div class="date">${reminderDateText(r._target)}</div><div class="desc">${esc(r.description)}</div><div class="type">${r.type==='birthday'?'🎂 ДР':'📌 Событие'}</div><div class="days">${reminderDaysText(r._days)}</div><button class="delete" onclick="deleteReminder(${r.id})">×</button></div>`).join(''):'<div class="reminder-empty">На ближайшие 5 дней ничего нет</div>';
  const rows=remindersRows.map(r=>({...r,_days:reminderDays(r,now),_target:getReminderTarget(r,now)})).sort((a,b)=>a._target-b._target);
  all.innerHTML=rows.length?rows.map(r=>`<tr><td>${reminderDateText(r._target)}</td><td>${esc(r.description)}</td><td>${r.type==='birthday'?'ДР':'Событие'}</td><td>${r._days>=0?reminderDaysText(r._days):'прошло'}</td><td><button class="delete" onclick="deleteReminder(${r.id})">×</button></td></tr>`).join(''):'<tr><td colspan="5" class="empty">Напоминаний пока нет</td></tr>';
}
async function addReminder(){
  const type=document.getElementById('reminderType')?.value||'event',description=(document.getElementById('reminderDescription')?.value||'').trim(),event_date=document.getElementById('reminderDate')?.value||'';
  if(!description||!event_date){toast('Заполните описание и дату');return}
  try{
    const x=await api('reminders',{method:'POST',body:JSON.stringify({type,description,event_date})});
    remindersRows.push(x[0]);remindersRows.sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date)));
    document.getElementById('reminderDescription').value='';document.getElementById('reminderDate').value='';
    renderReminders();renderHomeDate();toast('Напоминание добавлено');
  }catch(e){toast('Не удалось добавить напоминание')}
}
async function deleteReminder(id){
  if(!confirmDelete('Напоминание будет удалено без возможности восстановления.'))return;
  try{await api('reminders?id=eq.'+id,{method:'DELETE'});remindersRows=remindersRows.filter(r=>r.id!==id);renderReminders();renderHomeDate()}catch(e){toast('Не удалось удалить напоминание')}
}
let lastTomorrowRenderMinute=-1;
function greetingForHour(hour){
  if(hour>=23||hour<5)return 'Хватит, пора спать';
  if(hour>=5&&hour<12)return 'Доброе утро!';
  if(hour>=12&&hour<18)return 'Добрый день!';
  return 'Добрый вечер!';
}
function renderHomeDate(){
  const d=new Date();
  const greeting=document.getElementById('homeGreeting');
  if(greeting)greeting.textContent=greetingForHour(d.getHours());
  const clock=document.getElementById('homeClock');
  const date=document.getElementById('homeDate');
  if(clock)clock.textContent=d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  if(date)date.textContent=d.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const legacy=document.getElementById('homeDateWidget');
  if(legacy && legacy.classList.contains('home-datetime')){
    legacy.innerHTML=`<div class="now">${d.toLocaleDateString('ru-RU',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'})} · ${d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</div><div class="next">Нажмите, чтобы открыть дни рождения</div>`;
  }
  const minuteKey=Math.floor(d.getTime()/60000);if(minuteKey!==lastTomorrowRenderMinute){lastTomorrowRenderMinute=minuteKey;renderHomeTomorrow();}
}
let editingBirthdayId=null;
function openBirthdayPanel(){
  const modal=document.getElementById('birthdayModal');if(!modal)return;
  const list=document.getElementById('birthdayList'),now=new Date();
  const rows=(remindersRows||[]).filter(r=>r.type==='birthday').map(r=>({...r,_days:reminderDays(r,now),_target:getReminderTarget(r,now)})).sort((a,b)=>a._days-b._days);
  list.innerHTML=rows.length?rows.map(r=>`<div class="birthday-row"><span class="birthday-emoji">✿</span><span class="birthday-name">${esc(r.description)}</span><span class="birthday-when">${r._days===0?'Сегодня':r._days===1?'Завтра':reminderDaysText(r._days)}<small class="birthday-date">${reminderDateText(r._target)}</small></span><span class="birthday-row-actions"><button onclick="openBirthdayEditor(${r.id})" title="Изменить">✎</button><button onclick="removeBirthdayEntry(${r.id})" title="Удалить">×</button></span></div>`).join(''):'<div class="birthday-empty">Дни рождения пока не добавлены</div>';
  modal.classList.remove('hidden');
}
function openBirthdayEditor(id){
  editingBirthdayId=id||null;
  const editor=document.getElementById('birthdayEditor');if(!editor)return;
  const row=id?(remindersRows||[]).find(r=>String(r.id)===String(id)):null;
  document.getElementById('birthdayEditName').value=row?.description||'';
  document.getElementById('birthdayEditDate').value=row?.event_date||'';
  editor.classList.remove('hidden');document.getElementById('birthdayEditName').focus();
}
function closeBirthdayEditor(){editingBirthdayId=null;document.getElementById('birthdayEditor')?.classList.add('hidden')}
async function saveBirthdayEntry(){
  const description=document.getElementById('birthdayEditName').value.trim(),event_date=document.getElementById('birthdayEditDate').value;
  if(!description||!event_date){toast('Укажи имя и дату рождения');return}
  try{
    if(editingBirthdayId){
      const result=await api('reminders?id=eq.'+editingBirthdayId,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({description,event_date,type:'birthday'})});
      const updated=Array.isArray(result)?result[0]:null;
      remindersRows=remindersRows.map(r=>String(r.id)===String(editingBirthdayId)?(updated||{...r,description,event_date,type:'birthday'}):r);
      toast('День рождения обновлён');
    }else{
      const result=await api('reminders',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({type:'birthday',description,event_date})});
      if(result?.[0])remindersRows.push(result[0]);toast('День рождения добавлен');
    }
    remindersRows.sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date)));
    closeBirthdayEditor();renderReminders();renderHomeDate();openBirthdayPanel();
  }catch(e){toast('Не удалось сохранить: '+(e.message||'ошибка'))}
}
async function removeBirthdayEntry(id){
  if(!confirmDelete('Удалить этот день рождения?'))return;
  try{await api('reminders?id=eq.'+id,{method:'DELETE'});remindersRows=remindersRows.filter(r=>String(r.id)!==String(id));renderReminders();renderHomeDate();openBirthdayPanel();toast('День рождения удалён')}
  catch(e){toast('Не удалось удалить день рождения')}
}
function closeBirthdayPanel(){document.getElementById('birthdayModal')?.classList.add('hidden');}


/* === ДЕЛА / БЫСТРОЕ ДОБАВЛЕНИЕ / ЗАВТРА === */
function todoItems(){if(!Array.isArray(scheduleState.todos))scheduleState.todos=[];return scheduleState.todos}
function renderTodo(){const el=document.getElementById('todoList');if(!el)return;const rows=todoItems();el.innerHTML=rows.length?rows.map((t,i)=>`<div class="todo-item ${t.done?'done':''}"><input type="checkbox" ${t.done?'checked':''} onchange="toggleTodo(${i},this.checked)" aria-label="Выполнено"><div class="todo-text">${esc(t.text)}</div><button class="delete" onclick="deleteTodo(${i})" title="Удалить">×</button></div>`).join(''):'<div class="empty">Пока дел нет — добавь первую заметку выше.</div>'}
async function addTodo(e){if(e)e.preventDefault();const input=document.getElementById('todoInput');const text=String(input?.value||'').trim();if(!text)return;const item={id:Date.now()+'-'+Math.random().toString(36).slice(2,7),text,done:false,created_at:new Date().toISOString()};todoItems().unshift(item);if(input)input.value='';renderTodo();const saved=await saveScheduleState(false);if(saved){renderHomeTomorrow();toast('Дело сохранено в базе данных')}else{todoItems().shift();if(input)input.value=text;renderTodo();toast('Не удалось сохранить дело в базе. Проверь соединение и попробуй ещё раз.')}}
async function toggleTodo(i,done){const t=todoItems()[i];if(!t)return;const previous=!!t.done;t.done=!!done;const saved=await saveScheduleState(false);if(!saved){t.done=previous;toast('Не удалось сохранить изменение в базе данных')}renderTodo()}
async function deleteTodo(i){if(!confirmDelete('Удалить эту заметку?'))return;const removed=todoItems().splice(i,1)[0];renderTodo();const saved=await saveScheduleState(false);if(saved){renderHomeTomorrow();toast('Дело удалено')}else{todoItems().splice(i,0,removed);renderTodo();toast('Не удалось удалить дело из базы данных')}}
function openQuickAdd(){document.getElementById('quickAddModal')?.classList.remove('hidden')}
function closeQuickAdd(){document.getElementById('quickAddModal')?.classList.add('hidden')}
function quickAdd(kind){closeQuickAdd();if(kind==='order'){showSection('orders');setTimeout(()=>addPeriod(),100)}else if(kind==='dodelka'){showSection('dodelki');setTimeout(()=>addDodelka(),100)}else if(kind==='todo'){showSection('todo');setTimeout(()=>document.getElementById('todoInput')?.focus(),120)}else if(kind==='expense'){showSection('expenses');setTimeout(()=>addExpenseRow(),100)}}
function renderHomeTomorrow(){
  const el=document.getElementById('homeTomorrowList');if(!el)return;
  const now=gmt7Now(),tomorrow=new Date(now);
  tomorrow.setDate(tomorrow.getDate()+1);
  const day=tomorrow.getDay();
  const dayLabel=tomorrow.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
  const title=el.closest('.home-tomorrow')?.querySelector('.home-tomorrow-head span, .home-tomorrow-title, h3, .section-title');
  if(title)title.textContent='ЗАВТРА · '+dayLabel.toLocaleUpperCase('ru-RU');
  if(day===0||day===6){
    el.innerHTML='<div class="home-tomorrow-empty">В графике нет колонок на выходные.</div>';return;
  }
  const col=day-1,items=[];
  const norm=v=>String(v??'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ').trim();
  const escapeReg=v=>String(v).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const findByNumber=(rows,field,number)=>rows.find(r=>{
    const value=String(r[field]??'').trim();
    return value && new RegExp('(^|[^0-9])'+escapeReg(value)+'([^0-9]|$)').test(String(number));
  });
  for(let wi=0;wi<SCHEDULE_WORKERS.length;wi++){
    const worker=SCHEDULE_WORKERS[wi];
    const raw=String(getCell(wi,col)||'').trim();
    if(!raw)continue;
    // В расписании каждая новая строка — отдельное задание. Запятые и тире
    // внутри описания не разделяют задачу.
    const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    for(const line of lines){
      const numberMatch=line.match(/\b\d{3,}\b/);
      const number=numberMatch?numberMatch[0]:'';
      const order=number?findByNumber(ordersData.flatMap(p=>p.rows||[]),'number',number):null;
      const fix=number?findByNumber(dodelkiRows,'order_number',number):null;
      let item;
      if(order){
        item={key:'order:'+String(order.id??order.number),type:'Монтаж',title:'Заказ № '+order.number,address:order.address||'',worker};
      }else if(fix){
        item={key:'fix:'+String(fix.id??fix.order_number)+':'+norm(fix.description),type:'Доделка',title:'Доделка · '+(fix.order_number?'№ '+fix.order_number:'')+(fix.description?' — '+fix.description:''),address:fix.address||'',worker};
      }else{
        // Свободная запись графика не превращается в выдуманный номер заказа.
        // Пробуем найти доделку по тексту описания, иначе показываем как задачу.
        const fixByText=dodelkiRows.find(r=>{
          const desc=norm(r.description),text=norm(line);
          return desc && (text.includes(desc)||desc.includes(text));
        });
        if(fixByText){
          item={key:'fix:'+String(fixByText.id??fixByText.order_number)+':'+norm(fixByText.description),type:'Доделка',title:'Доделка'+(fixByText.order_number?' · № '+fixByText.order_number:'')+(fixByText.description?' — '+fixByText.description:''),address:fixByText.address||'',worker};
        }else{
          item={key:'task:'+norm(line),type:'По графику',title:line,address:'',worker};
        }
      }
      const existing=items.find(x=>x.key===item.key);
      if(existing){
        if(!existing.workers.includes(worker))existing.workers.push(worker);
      }else{
        items.push({...item,workers:[worker]});
      }
    }
  }
  el.innerHTML=items.length?items.map(x=>`<div class="home-tomorrow-item"><b>${esc(x.title)}</b><span>${esc(x.address||'Адрес не указан')}</span><span>Монтажник: ${esc(x.workers.join(', '))}</span></div>`).join(''):'<div class="home-tomorrow-empty">На завтра пока ничего не внесено в график.</div>';
}

/* === DASHBOARD === */
let dashCharts={};
const DASH_COLORS={orange:'#ff8c1a',orangeSoft:'rgba(255,140,26,.25)',green:'#2ea043',blue:'#4a9eff',red:'#ff5c5c',purple:'#a78bfa',gray:'#5a5a5e'};
function destroyChart(key){if(dashCharts[key]){try{dashCharts[key].destroy()}catch(e){} delete dashCharts[key]}}
function isLight(){return document.documentElement.getAttribute('data-theme')==='light'}
function chartDefaults(){
  const light=isLight();
  return {
    color:light?'#1d1d1f':'#e8e8ea',
    borderColor:light?'#e5e5ea':'#2e2e30',
    font:{family:'-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',size:11},
    tooltipBg:light?'#ffffff':'#242426',
    tooltipBorder:light?'#e5e5ea':'#2e2e30'
  };
}
function applyChartDefaults(){
  if(!window.Chart)return;
  const d=chartDefaults();
  Chart.defaults.color=d.color;
  Chart.defaults.borderColor=d.borderColor;
  Chart.defaults.font.family=d.font.family;
  Chart.defaults.font.size=d.font.size;
}

function collectDashboardStats(){
  const stats={ordersActive:0,ordersReady:0,dodelkiActive:0,dodelkiDone:0,orderedActive:0,orderedDone:0,avgOrderDays:null,workers:{},materials:{ldsp:0,furniture:0,facades:0,assembly_ready:0},ordersTotal:0};
  let sumDays=0, countDays=0;
  for(const p of ordersData)for(const r of p.rows){
    stats.ordersTotal++;
    if(r.ready) stats.ordersReady++; else stats.ordersActive++;
    if(r.ldsp) stats.materials.ldsp++;
    if(r.furniture) stats.materials.furniture++;
    if(r.facades) stats.materials.facades++;
    if(r.assembly_ready) stats.materials.assembly_ready++;
    const worker=(r.installer||'').trim();
    if(worker){if(!stats.workers[worker]) stats.workers[worker]={orders:0,dodelki:0};stats.workers[worker].orders++}
    if(r.ready&&r.created_at&&r.updated_at){
      const a=new Date(r.created_at).getTime(), b=new Date(r.updated_at).getTime();
      if(!isNaN(a)&&!isNaN(b)&&b>a){sumDays+=(b-a)/86400000;countDays++}
    }
  }
  if(countDays) stats.avgOrderDays=sumDays/countDays;
  for(const r of dodelkiRows){
    if(r.completed) stats.dodelkiDone++; else stats.dodelkiActive++;
    const worker=(r.installer||'').trim();
    if(worker){if(!stats.workers[worker]) stats.workers[worker]={orders:0,dodelki:0};stats.workers[worker].dodelki++}
  }
  for(const r of orderedRows){if(orderedDone(r)) stats.orderedDone++; else stats.orderedActive++}
  return stats;
}
function renderKpis(stats){
  const grid=document.getElementById('kpiGrid');if(!grid)return;
  const cards=[
    {label:'Заказы в работе',value:stats.ordersActive,hint:`из ${stats.ordersTotal} всего`,cls:''},
    {label:'Заказы готово',value:stats.ordersReady,hint:`${stats.ordersTotal?Math.round(stats.ordersReady/stats.ordersTotal*100):0}% от всех`,cls:'green'},
    {label:'Доделки в работе',value:stats.dodelkiActive,hint:`${stats.dodelkiDone} выполнено`,cls:'blue'},
    {label:'Заказные позиции',value:stats.orderedActive,hint:`${stats.orderedDone} готово`,cls:''},
    {label:'Средний срок заказа',value:stats.avgOrderDays==null?'—':stats.avgOrderDays.toFixed(1),unit:stats.avgOrderDays==null?'':'дн.',hint:'по готовым заказам',cls:'red'}
  ];
  grid.innerHTML=cards.map(c=>`
    <div class="kpi-card ${c.cls}">
      <div class="kpi-label">${esc(c.label)}</div>
      <div class="kpi-value">${esc(String(c.value))}${c.unit?`<span class="unit">${esc(c.unit)}</span>`:''}</div>
      <div class="kpi-hint">${esc(c.hint)}</div>
    </div>`).join('');
}
function renderOrdersStatusChart(stats){
  destroyChart('status');
  const ctx=document.getElementById('chartOrdersStatus');if(!ctx||!window.Chart)return;
  const d=chartDefaults();
  dashCharts.status=new Chart(ctx,{type:'doughnut',data:{labels:['В работе','Готово'],datasets:[{data:[stats.ordersActive,stats.ordersReady],backgroundColor:[DASH_COLORS.orange,DASH_COLORS.green],borderColor:isLight()?'#ffffff':'#1c1c1e',borderWidth:3,hoverOffset:6}]},options:{responsive:true,maintainAspectRatio:false,cutout:'62%',plugins:{legend:{position:'bottom',labels:{padding:14,boxWidth:12,boxHeight:12,usePointStyle:true,pointStyle:'circle'}},tooltip:{backgroundColor:d.tooltipBg,borderColor:d.tooltipBorder,borderWidth:1,padding:10}}}});
}
function renderWorkersChart(stats){
  destroyChart('workers');
  const ctx=document.getElementById('chartWorkers');if(!ctx||!window.Chart)return;
  const d=chartDefaults();
  const names=Object.keys(stats.workers);
  if(!names.length){dashCharts.workers=new Chart(ctx,{type:'bar',data:{labels:['Нет данных'],datasets:[{data:[0],backgroundColor:DASH_COLORS.gray}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}}}});return}
  names.sort((a,b)=>{const sa=stats.workers[a].orders+stats.workers[a].dodelki;const sb=stats.workers[b].orders+stats.workers[b].dodelki;return sb-sa});
  dashCharts.workers=new Chart(ctx,{type:'bar',data:{labels:names,datasets:[{label:'Заказы',data:names.map(n=>stats.workers[n].orders),backgroundColor:DASH_COLORS.orange,borderRadius:6,stack:'w'},{label:'Доделки',data:names.map(n=>stats.workers[n].dodelki),backgroundColor:DASH_COLORS.blue,borderRadius:6,stack:'w'}]},options:{responsive:true,maintainAspectRatio:false,indexAxis:'y',scales:{x:{stacked:true,grid:{color:isLight()?'rgba(0,0,0,.06)':'rgba(255,255,255,.05)'},ticks:{precision:0}},y:{stacked:true,grid:{display:false}}},plugins:{legend:{position:'bottom',labels:{padding:12,boxWidth:12,boxHeight:12,usePointStyle:true,pointStyle:'circle'}},tooltip:{backgroundColor:d.tooltipBg,borderColor:d.tooltipBorder,borderWidth:1,padding:10}}}});
}
function renderMaterialsChart(stats){
  destroyChart('materials');
  const ctx=document.getElementById('chartMaterials');if(!ctx||!window.Chart)return;
  const d=chartDefaults();
  const total=stats.ordersTotal||1;
  const labels=['ЛДСП','Фурнитура','Фасады','Готовы к сборке'];
  const data=[stats.materials.ldsp,stats.materials.furniture,stats.materials.facades,stats.materials.assembly_ready];
  const percents=data.map(v=>Math.round(v/total*100));
  dashCharts.materials=new Chart(ctx,{type:'bar',data:{labels,datasets:[{label:'% заказов',data:percents,backgroundColor:[DASH_COLORS.orange,DASH_COLORS.blue,DASH_COLORS.purple,DASH_COLORS.green],borderRadius:6,maxBarThickness:42}]},options:{responsive:true,maintainAspectRatio:false,scales:{y:{beginAtZero:true,max:100,grid:{color:isLight()?'rgba(0,0,0,.06)':'rgba(255,255,255,.05)'},ticks:{callback:v=>v+'%'}},x:{grid:{display:false}}},plugins:{legend:{display:false},tooltip:{backgroundColor:d.tooltipBg,borderColor:d.tooltipBorder,borderWidth:1,padding:10,callbacks:{label:(item)=>`${item.parsed.y}% (${data[item.dataIndex]} из ${stats.ordersTotal})`}}}}});
}
function renderDashboard(){
  if(!window.Chart)return;
  applyChartDefaults();
  const stats=collectDashboardStats();
  renderKpis(stats);
  renderOrdersStatusChart(stats);
  renderWorkersChart(stats);
  renderMaterialsChart(stats);
}

/* === ЭКСПОРТ И РЕЗЕРВНАЯ КОПИЯ (ТОЛЬКО ЧТЕНИЕ) === */
function toggleExportMenu(){document.getElementById('exportMenu')?.classList.toggle('hidden')}
function setExportVisibility(isHome){const el=document.querySelector('.export-control');if(el)el.classList.toggle('is-home',!!isHome);if(!isHome)document.getElementById('exportMenu')?.classList.add('hidden')}
document.addEventListener('click',e=>{const c=document.querySelector('.export-control');if(c&&!c.contains(e.target))document.getElementById('exportMenu')?.classList.add('hidden')});
const EXPORT_TABLES=['periods','orders','dodelki','ordered_positions','expenses','expense_drafts','schedule_state','reminders'];
const EXPORT_PAGE_SIZE=1000;
async function fetchAllTableRows(table){
  const all=[];let from=0;let expected=null;
  while(true){
    const to=from+EXPORT_PAGE_SIZE-1;
    const response=await fetch(URL+'/rest/v1/'+table+'?select=*',{method:'GET',headers:{...H,'Range-Unit':'items','Range':`${from}-${to}`,'Prefer':'count=exact'}});
    const raw=response.status===204?'':await response.text();
    if(!response.ok){let msg=raw;try{const j=JSON.parse(raw);msg=j.message||j.details||j.hint||raw}catch(_){};throw new Error(`${table}: HTTP ${response.status} — ${msg}`)}
    let rows;try{rows=raw?JSON.parse(raw):[]}catch(_){throw new Error(`${table}: сервер вернул некорректный JSON`)}
    if(!Array.isArray(rows))throw new Error(`${table}: ожидался массив строк`);
    const cr=response.headers.get('content-range');
    if(cr){const m=cr.match(/\/(\d+|\*)$/);if(m&&m[1]!=='*')expected=Number(m[1])}
    all.push(...rows);
    if(rows.length<EXPORT_PAGE_SIZE)break;
    from+=rows.length;
    if(from>1000000)throw new Error(`${table}: превышен предохранительный лимит выгрузки`);
  }
  if(expected!==null&&all.length!==expected)throw new Error(`${table}: выгружено ${all.length} строк из ${expected}; выгрузка неполная`);
  const ids=all.filter(r=>r&&r.id!==undefined).map(r=>String(r.id));
  if(ids.length!==new Set(ids).size)throw new Error(`${table}: обнаружены повторяющиеся id; выгрузка остановлена`);
  return {rows:all,count:all.length,expected:expected===null?all.length:expected,complete:true};
}
async function collectDatabaseExport(){
  const data={},report=[];
  for(const table of EXPORT_TABLES){
    const result=await fetchAllTableRows(table);data[table]=result.rows;report.push({table,...result});
  }
  const count=(t)=>data[t]?.length||0;
  const periodById=new Map(data.periods.map(p=>[String(p.id),p]));
  const orders=data.orders.map(o=>({...o,period_title:periodById.get(String(o.period_id))?.title??'',period_archived:!!periodById.get(String(o.period_id))?.archived}));
  const json={format:'Dead_rub Supabase backup',version:1,exported_at:new Date().toISOString(),source:'GitHub Pages client-side export',tables:data,verification:{complete:report.every(x=>x.complete&&x.count===x.expected),tables:report,total_rows:report.reduce((n,x)=>n+x.count,0)}};
  if(!json.verification.complete)throw new Error('Проверка полноты не пройдена. Файлы не созданы.');
  return {data,report,json,orders};
}
function downloadBlob(blob,filename){const objectUrl=window.URL.createObjectURL(blob),a=document.createElement('a');a.href=objectUrl;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>window.URL.revokeObjectURL(objectUrl),1500)}
function exportTimestamp(){return new Date().toISOString().replace(/[:.]/g,'-').replace(/Z$/,'Z')}
function styleWorksheet(ws,{landscape=false}={}){
  ws.views=[{state:'frozen',ySplit:1}];
  ws.autoFilter=ws.rowCount>1?{from:{row:1,column:1},to:{row:1,column:ws.columnCount}}:undefined;
  ws.pageSetup={paperSize:ws.workbook?.xlsx?.PaperSize?.A4||9,orientation:landscape?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.25,right:.25,top:.45,bottom:.45,header:.2,footer:.2}};
  ws.getRow(1).height=30;
  ws.getRow(1).eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'},size:11};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF30343B'}};c.alignment={vertical:'middle',horizontal:'center',wrapText:true};c.border={bottom:{style:'medium',color:{argb:'FFFF8C1A'}}}});
  for(let r=2;r<=ws.rowCount;r++){const row=ws.getRow(r);row.alignment={vertical:'top',wrapText:true};if(r%2===0)row.eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF3F5F7'}}});row.eachCell(c=>{c.border={bottom:{style:'hair',color:{argb:'FFD9DDE2'}}};if(typeof c.value==='boolean')c.value=c.value?'Да':'Нет'})}
  ws.eachRow(row=>row.eachCell(c=>{if(c.value instanceof Date)c.numFmt='dd.mm.yyyy hh:mm'}));
}
function addJsonSheet(wb,data){
  const ws=wb.addWorksheet('JSON БД');ws.columns=[{header:'Таблица',key:'table',width:24},{header:'№ строки',key:'index',width:12},{header:'ID',key:'id',width:18},{header:'Полная запись JSON',key:'json',width:100}];
  for(const table of EXPORT_TABLES){const rows=data[table]||[];if(!rows.length)ws.addRow({table,index:0,id:'',json:'[]'});rows.forEach((row,i)=>ws.addRow({table,index:i+1,id:row?.id??'',json:JSON.stringify(row)}))}
  styleWorksheet(ws);return ws;
}
function prepareWorkbookData(wb,pack){
  const d=pack.data;
  const wsO=wb.addWorksheet('Заказы');
  wsO.columns=[
    {header:'Период',key:'period',width:20},{header:'Архивный период',key:'archived',width:15},{header:'№ заказа',key:'number',width:15},{header:'Изделие',key:'product',width:30},{header:'Адрес',key:'address',width:32},
    {header:'ЛДСП',key:'ldsp',width:10},{header:'Фурнитура',key:'furniture',width:12},{header:'Фасады',key:'facades',width:10},{header:'Готово к сборке',key:'assembly_ready',width:16},{header:'Сборщик',key:'assembler',width:18},{header:'Монтажник',key:'installer',width:18},{header:'Примечание',key:'note',width:36},{header:'Проект готов',key:'ready',width:14},{header:'Создан',key:'created_at',width:21},{header:'Обновлён',key:'updated_at',width:21},{header:'ID',key:'id',width:12},{header:'period_id',key:'period_id',width:12}
  ];
  pack.orders.forEach(o=>wsO.addRow({period:o.period_title,archived:o.period_archived,number:o.number,product:o.product,address:o.address,ldsp:o.ldsp,furniture:o.furniture,facades:o.facades,assembly_ready:o.assembly_ready,assembler:o.assembler,installer:o.installer,note:o.note,ready:o.ready,created_at:o.created_at,updated_at:o.updated_at,id:o.id,period_id:o.period_id}));styleWorksheet(wsO,{landscape:true});
  const wsD=wb.addWorksheet('Доделки');wsD.columns=[{header:'№ заказа',key:'order_number',width:17},{header:'Адрес',key:'address',width:32},{header:'Описание',key:'description',width:42},{header:'Монтажник',key:'installer',width:20},{header:'Выполнена',key:'completed',width:14},{header:'Порядок',key:'sort_order',width:12},{header:'Создана',key:'created_at',width:21},{header:'Обновлена',key:'updated_at',width:21},{header:'ID',key:'id',width:12}];d.dodelki.forEach(r=>wsD.addRow(r));styleWorksheet(wsD,{landscape:true});
  const wsP=wb.addWorksheet('Заказные позиции');wsP.columns=[{header:'№ заказа',key:'order_number',width:18},{header:'Текст / описание',key:'description',width:48},{header:'Заказано',key:'ordered',width:14},{header:'В цеху',key:'in_workshop',width:14},{header:'Порядок',key:'sort_order',width:12},{header:'Создана',key:'created_at',width:21},{header:'Обновлена',key:'updated_at',width:21},{header:'ID',key:'id',width:12}];d.ordered_positions.forEach(r=>wsP.addRow(r));styleWorksheet(wsP,{landscape:true});
  const wsE=wb.addWorksheet('Расходы');wsE.columns=[{header:'Дата записи',key:'name',width:22},{header:'Дата расхода',key:'date',width:17},{header:'Описание расхода',key:'description',width:44},{header:'Сумма расхода',key:'amount',width:18},{header:'Баланс на момент записи',key:'balance',width:23},{header:'Итог записи',key:'total',width:18},{header:'Строк в записи',key:'items_count',width:15},{header:'ID записи',key:'id',width:13},{header:'Создана',key:'created_at',width:22}];
  for(const ex of d.expenses){const items=Array.isArray(ex.items)?ex.items:[];if(items.length){items.forEach((it,i)=>wsE.addRow({name:ex.name,income:ex.income,date:it.date,description:it.description,amount:it.amount,balance:ex.balance,total:ex.total,items_count:items.length,id:ex.id,created_at:ex.created_at}))}else wsE.addRow({name:ex.name,income:ex.income,date:'',description:'(нет отдельных строк расходов)',amount:'',balance:ex.balance,total:ex.total,items_count:0,id:ex.id,created_at:ex.created_at})}
  styleWorksheet(wsE,{landscape:true});
  const wsMeta=addJsonSheet(wb,d);
  // Указываем проверенные количества в примечании к имени листа JSON через отдельные строки.
  wsMeta.headerFooter={oddFooter:'Dead_rub backup · &D · Страница &P из &N'};
}
async function exportFullWorkbook(){
  document.getElementById('exportMenu')?.classList.add('hidden');
  try{if(!window.ExcelJS)throw new Error('Не загрузилась библиотека Excel. Проверьте подключение к интернету и обновите страницу.');toast('Проверяю данные Supabase…');const pack=await collectDatabaseExport();const wb=new ExcelJS.Workbook();wb.creator='Dead_rub';wb.created=new Date();wb.modified=new Date();prepareWorkbookData(wb,pack);const buf=await wb.xlsx.writeBuffer();downloadBlob(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Dead_rub_backup_${exportTimestamp()}.xlsx`);toast(`Excel готов · ${pack.report.reduce((n,x)=>n+x.count,0)} строк проверено`)}catch(e){console.error('[exportFullWorkbook]',e);alert('Экспорт остановлен: '+(e?.message||e)+'\n\nФайл не создан, потому что полнота данных не подтверждена.');}
}
async function exportFullJson(){
  document.getElementById('exportMenu')?.classList.add('hidden');
  try{toast('Проверяю данные Supabase…');const pack=await collectDatabaseExport();const blob=new Blob([JSON.stringify(pack.json,null,2)],{type:'application/json;charset=utf-8'});downloadBlob(blob,`Dead_rub_backup_${exportTimestamp()}.json`);toast(`JSON готов · ${pack.json.verification.total_rows} строк проверено`)}catch(e){console.error('[exportFullJson]',e);alert('Резервная копия не создана: '+(e?.message||e)+'\n\nПолнота данных не подтверждена.');}
}
async function exportScheduleWorkbook(){
  try{
    if(!window.ExcelJS)throw new Error('Не загрузилась библиотека Excel. Обновите страницу при подключённом интернете.');
    const rows=await fetchAllTableRows('schedule_state');
    if(rows.count>1)throw new Error(`В schedule_state найдено ${rows.count} записей вместо ожидаемой одной.`);
    const raw=rows.rows[0]?.state||{};const state=normaliseScheduleState(raw);
    const wb=new ExcelJS.Workbook();wb.creator='Dead_rub';const ws=wb.addWorksheet('График');
    ws.columns=[{header:'Монтажник',key:'worker',width:22},...SCHEDULE_DAYS.map(day=>({header:day,key:day,width:34}))];
    SCHEDULE_WORKERS.forEach((worker,i)=>{const obj={worker};SCHEDULE_DAYS.forEach((day,j)=>{obj[day]=String(state.cells[scheduleCellKey(i,j)]||'')});ws.addRow(obj)});
    styleWorksheet(ws,{landscape:true});ws.pageSetup={paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:1,margins:{left:.25,right:.25,top:.35,bottom:.35,header:.15,footer:.2}};ws.pageSetup.printArea=`A1:F${SCHEDULE_WORKERS.length+1}`;ws.pageSetup.horizontalDpi=300;ws.pageSetup.verticalDpi=300;
    ws.getColumn(1).eachCell((c,r)=>{if(r>1){c.font={bold:true};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE8EAED'}}}});
    for(let r=2;r<=ws.rowCount;r++){ws.getRow(r).height=78;ws.getRow(r).eachCell(c=>c.alignment={vertical:'top',horizontal:'left',wrapText:true})}
    const buf=await wb.xlsx.writeBuffer();downloadBlob(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`Dead_rub_grafik_${exportTimestamp()}.xlsx`);toast('Excel графика готов к печати');
  }catch(e){console.error('[exportScheduleWorkbook]',e);alert('Не удалось выгрузить график: '+(e?.message||e));}
}


/* === ГЛОБАЛЬНЫЙ ПОИСК ПО ВСЕМ РАЗДЕЛАМ === */
function openGlobalSearch(){const m=document.getElementById('globalSearchModal');m?.classList.remove('hidden');const i=document.getElementById('globalSearchInput');if(i){i.value='';document.getElementById('globalSearchResults').innerHTML='<div class="empty">Введите запрос для поиска</div>';setTimeout(()=>i.focus(),40)}}
function closeGlobalSearch(){document.getElementById('globalSearchModal')?.classList.add('hidden')}
let globalSearchTimer=null,globalSearchSeq=0;
function runGlobalSearch(){clearTimeout(globalSearchTimer);globalSearchTimer=setTimeout(()=>performGlobalSearch(),180)}
async function performGlobalSearch(){
 const q=(document.getElementById('globalSearchInput')?.value||'').trim().toLocaleLowerCase('ru');const out=document.getElementById('globalSearchResults');if(!out)return;
 if(q.length<1){out.innerHTML='<div class="empty">Введите запрос для поиска</div>';return}
 const seq=++globalSearchSeq;out.innerHTML='<div class="empty">Ищу по всем таблицам…</div>';
 const sources=[];const add=(where,record,fields)=>{const shown=fields.map(([label,val])=>val==null?'':`${label}: ${val}`).filter(Boolean);const known=new Set(fields.map(([label])=>label));const extra=Object.entries(record||{}).filter(([k,v])=>!known.has(k)&&v!=null&&typeof v!=='object'&&String(v).trim()&&String(v).toLocaleLowerCase('ru').includes(q)).map(([k,v])=>`${k}: ${v}`);const text=[...shown,...extra].join(' · ');const searchable=JSON.stringify(record||{}).toLocaleLowerCase('ru');if(searchable.includes(q)||text.toLocaleLowerCase('ru').includes(q))sources.push({where,text:text||JSON.stringify(record)})};
 try{
  const [ps,os,ds,ops,ex,rs,ed,ss]=await Promise.all([
   api('periods?select=*&order=sort_order.asc'),api('orders?select=*&order=sort_order.asc'),api('dodelki?select=*&order=created_at.desc'),api('ordered_positions?select=*&order=sort_order.asc'),api('expenses?select=*&order=created_at.desc'),api('reminders?select=*&order=event_date.asc'),api('expense_drafts?select=*'),api('schedule_state?select=*')
  ]);
  const periods=new Map((ps||[]).map(x=>[x.id,x.title]));
  (os||[]).forEach(r=>add('Заказы · '+(periods.get(r.period_id)||'Период'),r,[['№ заказа',r.number],['Изделие',r.product],['Адрес',r.address],['Сборщик',r.assembler],['Монтажник',r.installer],['Комментарий',r.note],['Статус',r.ready?'Готово':'В работе']]));
  (ds||[]).forEach(r=>add('Доделки',r,[['№ заказа',r.order_number],['Адрес',r.address],['Описание',r.description],['Монтажник',r.installer],['Статус',r.completed?'Выполнено':'В работе']]));
  (ops||[]).forEach(r=>add('Заказные позиции',r,[['№ заказа',r.order_number],['Описание',r.description],['Заказано',r.ordered?'Да':'Нет'],['В цеху',r.in_workshop?'Да':'Нет']]));
  (ex||[]).forEach(r=>{const its=Array.isArray(r.items)?r.items:[];add('Расходы · история',r,[['Период',r.name],['Сумма',fmtMoney(r.total)],['Строки',its.map(x=>x.description+' '+x.amount).join(' ')]]);its.forEach(it=>add('Расходы · '+(r.name||'История'),it,[['Дата',it.date],['Описание',it.description],['Сумма',fmtMoney(it.amount)]]))});
  (rs||[]).forEach(r=>add('Напоминания',r,[['Дата',r.event_date],['Описание',r.description],['Тип',r.type]]));
  (ed||[]).forEach(r=>add('Расходы · текущий черновик',r,[['Баланс',fmtMoney(r.balance)],['Расходы',JSON.stringify(r.items||[])]]));
  (ss||[]).forEach(r=>add('График · расписание и заметки',r,[['Данные графика',JSON.stringify(r.state||{})]]));
  if(seq!==globalSearchSeq)return;
  out.innerHTML=sources.length?sources.slice(0,150).map(x=>`<div class="global-result"><b>${esc(x.where)}</b>${esc(x.text)}</div>`).join(''):`<div class="empty">Ничего не найдено по запросу «${esc(q)}»</div>`;
 }catch(e){if(seq===globalSearchSeq)out.innerHTML='<div class="empty">Не удалось выполнить поиск: проверьте соединение с базой.</div>';console.error('[globalSearch]',e)}
}

/* === НАВИГАЦИЯ === */
const sectionTitles={orders:'Заказы',dodelki:'Доделки',ordered:'Заказные позиции',schedule:'График',expenses:'Расходы'};
function setActiveNav(id){
  document.querySelectorAll('[data-nav]').forEach(el=>el.classList.toggle('active',el.dataset.nav===id));
}
function showHome(push=true){
  setExportVisibility(true);
  stopSectionRefresh();
  activeSectionId=null;
  document.body.classList.remove('workspace-mode');
  document.body.classList.add('home-mode');
  document.getElementById('siteHeader').style.display='none';
  document.getElementById('cover').style.display='block';
  document.querySelectorAll('.section').forEach(s=>s.style.display='none');
  setActiveNav('');
  window.scrollTo({top:0,behavior:'smooth'});
  renderHomeDate();
  if(push&&location.hash)history.pushState({},'',location.pathname+location.search);
}
function showSection(id,push=true){
  const s=document.getElementById(id);if(!s||!sectionTitles[id])return;
  setExportVisibility(false);
  document.body.classList.remove('home-mode');
  document.body.classList.add('workspace-mode');
  document.getElementById('siteHeader').style.display='block';
  document.getElementById('cover').style.display='none';
  document.querySelectorAll('.section').forEach(x=>x.style.display='none');
  s.style.display='block';
  document.getElementById('pageTitle').textContent=sectionTitles[id]||'';
  setActiveNav(id);
  window.scrollTo({top:0,behavior:'smooth'});
  if(id==='expenses'){renderExpenseRows();renderExpenseTotal();renderExpenseHistory()}
  if(push)history.pushState({},'', '#'+id);
  startSectionRefresh(id);
}
function routeFromHash(){const id=location.hash.replace('#','');if(sectionTitles[id])showSection(id,false);else showHome(false)}
window.addEventListener('popstate',routeFromHash);window.addEventListener('hashchange',routeFromHash);

/* Домашние часы: перерисовываем раз в секунду, независимо от секции. */
setInterval(renderHomeDate,1000);

/* При смене темы графики перерисовываются сразу (без затухания) */
const _origToggleTheme=toggleTheme;
toggleTheme=function(){
  _origToggleTheme();
  
};

/* Пауза автообновления при уходе со вкладки — не тратим запросы зря. */
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) return;
  if(activeSectionId && sectionLoaders[activeSectionId]){
    sectionLoaders[activeSectionId]().catch(()=>{});
  }
});

(async()=>{
  await loadScheduleState();
  await loadAll();
  routeFromHash();
  renderExpenseRows();
  renderExpenseTotal();
  renderExpenseHistory();
  renderReminders();
  renderHomeDate();
})();

/* === ЦБ РФ: курсы валют === */
async function loadCurrencyRates(){
  const box=document.getElementById('currencyRates');if(!box)return;
  try{
    const response=await fetch('https://www.cbr-xml-daily.ru/daily_json.js',{cache:'no-store'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json(),codes=[
      ['USD','Доллар США'],['EUR','Евро'],['CNY','Юань'],['KZT','Тенге'],['THB','Тайский бат'],['TRY','Турецкая лира']
    ];
    box.innerHTML=codes.map(([code,name])=>{
      const v=data.Valute?.[code];if(!v)return '';
      const rate=Number(v.Value)/Math.max(1,Number(v.Nominal)||1);
      return `<div class="currency-row"><span class="currency-code">${code}</span><span class="currency-name">${name}</span><strong class="currency-value">${rate.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})} ₽</strong></div>`;
    }).join('')||'<div class="currency-error">Курсы временно недоступны</div>';
    const updated=document.getElementById('currencyUpdated');if(updated)updated.textContent='На '+new Date(data.Date||Date.now()).toLocaleDateString('ru-RU');
  }catch(e){console.warn('[currency]',e);box.innerHTML='<div class="currency-error">Не удалось загрузить курсы. Проверьте подключение.</div>'}
}
loadCurrencyRates();setInterval(loadCurrencyRates,6*60*60*1000);

/* Sidebar auto-reveal at the left screen edge while working */
(function initSidebarReveal(){
  const edge=document.getElementById('navEdge'),side=document.getElementById('sideNav');if(!edge||!side)return;
  let closeTimer;
  const coarse=window.matchMedia('(hover: none), (pointer: coarse)').matches;
  const open=()=>{clearTimeout(closeTimer);if(document.body.classList.contains('workspace-mode')||document.body.classList.contains('home-mode')){document.body.classList.add('sidebar-peek');edge.setAttribute('aria-expanded','true')}};
  const close=()=>{clearTimeout(closeTimer);closeTimer=setTimeout(()=>{document.body.classList.remove('sidebar-peek');edge.setAttribute('aria-expanded','false')},140)};
  if(coarse){
    edge.addEventListener('click',()=>document.body.classList.contains('sidebar-peek')?close():open());
    side.addEventListener('click',e=>{if(e.target.closest('button,a')){close();}});
  }else{
    edge.addEventListener('pointerenter',open);side.addEventListener('pointerenter',open);side.addEventListener('pointerleave',close);edge.addEventListener('pointerleave',close);
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
})();




(function(){
 document.querySelectorAll('.table-wrap.desktop-table,.schedule-wrap').forEach(el=>{el.setAttribute('role','region');el.setAttribute('aria-label','Таблица. Прокручивайте по горизонтали для просмотра всех столбцов');el.setAttribute('tabindex','0')});
 if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window){
  const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in-view');io.unobserve(e.target)}}),{threshold:.08});
  document.querySelectorAll('.card,.table-wrap,.schedule-wrap').forEach(el=>{el.classList.add('reveal-on-scroll');io.observe(el)});
 }
})();



/* Parallax follows both page scrolling and the table's own horizontal/vertical scroll. */
(function initVisibleTableParallax(){
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduce)return;
 const tables=()=>document.querySelectorAll('.workspace-mode .table-wrap,.workspace-mode .schedule-wrap');
 let frame=0;
 function update(){
   frame=0;
   const vh=innerHeight||800;
   tables().forEach(el=>{
     const r=el.getBoundingClientRect();
     if(r.bottom<0||r.top>vh)return;
     const center=(r.top+r.height/2-vh/2)/(vh/2);
     const y=Math.max(-12,Math.min(12,-center*9));
     const maxX=Math.max(1,el.scrollWidth-el.clientWidth);
     const x=-(el.scrollLeft/maxX)*9;
     el.style.setProperty('--parallax-y',y.toFixed(1)+'px');
     el.style.setProperty('--parallax-x',x.toFixed(1)+'px');
   });
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update)}
 addEventListener('scroll',schedule,{passive:true});
 addEventListener('resize',schedule,{passive:true});
 document.addEventListener('scroll',e=>{if(e.target.matches?.('.table-wrap,.schedule-wrap'))schedule()},true);
 const observer=new MutationObserver(schedule);observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style']});
 schedule();
})();
/* Keep the soft screen transition without changing the native cursor or button movement. */
(function(){
 const sectionObserver=new MutationObserver(()=>{
  document.querySelectorAll('.section[style*="display: block"]').forEach(el=>{
   if(!el.dataset.transitioned){el.dataset.transitioned='1';el.classList.remove('section-enter');void el.offsetWidth;el.classList.add('section-enter')}
  });
 });
 sectionObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['style']});
})();


/* === FLOATING CALCULATOR === */
let calcValue='0',calcStored=null,calcOperator=null,calcWaiting=false,calcExpression='';
function calcFormat(value){
  if(!Number.isFinite(value))return 'Ошибка';
  const rounded=Math.round((value+Number.EPSILON)*1e10)/1e10;
  return String(rounded).replace('.',',');
}
function calcRead(){return Number(String(calcValue).replace(',','.'))}
function calcPaint(){
  const display=document.getElementById('calcDisplay'),expression=document.getElementById('calcExpression');
  if(display)display.textContent=calcFormat(calcRead());
  if(expression)expression.textContent=calcExpression||' ';
}
function openCalculator(){
  const panel=document.getElementById('floatingCalculator');if(!panel)return;
  panel.classList.remove('hidden');panel.classList.add('calc-open');
  calcPaint();
}
function closeCalculator(){
  const panel=document.getElementById('floatingCalculator');if(!panel)return;
  panel.classList.add('hidden');panel.classList.remove('calc-open');
}
function calcClear(){calcValue='0';calcStored=null;calcOperator=null;calcWaiting=false;calcExpression='';calcPaint()}
function calcInputDigit(d){
  if(calcWaiting){calcValue=d;calcWaiting=false}
  else calcValue=calcValue==='0'?d:calcValue+d;
  if(calcValue.length>16)calcValue=calcValue.slice(0,16);
  calcPaint();
}
function calcDecimal(){if(calcWaiting){calcValue='0,';calcWaiting=false}else if(!calcValue.includes(','))calcValue+=',';calcPaint()}
function calcCompute(a,b,op){switch(op){case '+':return a+b;case '−':return a-b;case '×':return a*b;case '÷':return b===0?NaN:a/b;default:return b}}
function calcChooseOperator(op){
  const current=calcRead();
  if(calcOperator&&calcStored!==null&&!calcWaiting){calcStored=calcCompute(calcStored,current,calcOperator);calcValue=String(calcStored);}
  else calcStored=current;
  calcOperator=op;calcWaiting=true;calcExpression=calcFormat(calcStored)+' '+op;calcPaint();
}
function calcEquals(){
  if(!calcOperator||calcStored===null)return;
  const a=calcStored,b=calcRead(),result=calcCompute(a,b,calcOperator);
  calcExpression=calcFormat(a)+' '+calcOperator+' '+calcFormat(b)+' =';
  calcValue=Number.isFinite(result)?String(Math.round((result+Number.EPSILON)*1e10)/1e10):'NaN';
  calcStored=null;calcOperator=null;calcWaiting=true;calcPaint();
}
function calcAction(action,value){
  if(action==='digit')return calcInputDigit(value);
  if(action==='decimal')return calcDecimal();
  if(action==='clear')return calcClear();
  if(action==='operator')return calcChooseOperator(value);
  if(action==='equals')return calcEquals();
  if(action==='sign'){const n=-calcRead();calcValue=String(n);calcPaint();return}
  if(action==='percent'){calcValue=String(calcRead()/100);calcPaint();return}
}
(function initCalculator(){
  const panel=document.getElementById('floatingCalculator');if(!panel)return;
  panel.addEventListener('click',e=>{const key=e.target.closest('[data-calc]');if(key)calcAction(key.dataset.calc,key.dataset.value)});
  addEventListener('keydown',e=>{
    if(panel.classList.contains('hidden'))return;
    if(e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
    const k=e.key;
    if(/^\d$/.test(k)){calcInputDigit(k);e.preventDefault()}
    else if(k==='.'||k===','){calcDecimal();e.preventDefault()}
    else if(k==='+'||k==='-'||k==='*'||k==='/'){calcChooseOperator(k==='-'?'−':k==='*'?'×':k==='/'?'÷':k);e.preventDefault()}
    else if(k==='Enter'||k==='='){calcEquals();e.preventDefault()}
    else if(k==='Escape'){closeCalculator();e.preventDefault()}
    else if(k==='Backspace'){calcValue=calcValue.length>1?calcValue.slice(0,-1):'0';calcPaint();e.preventDefault()}
  });
  const handle=document.getElementById('calcDragHandle');let drag=null;
  handle.addEventListener('pointerdown',e=>{
    if(e.target.closest('button'))return;
    const r=panel.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};
    panel.style.left=r.left+'px';panel.style.top=r.top+'px';panel.style.right='auto';panel.style.bottom='auto';
    handle.setPointerCapture?.(e.pointerId);e.preventDefault();
  });
  handle.addEventListener('pointermove',e=>{
    if(!drag)return;
    const w=panel.offsetWidth,h=panel.offsetHeight;
    const left=Math.max(8,Math.min(innerWidth-w-8,e.clientX-drag.dx));
    const top=Math.max(8,Math.min(innerHeight-h-8,e.clientY-drag.dy));
    panel.style.left=left+'px';panel.style.top=top+'px';
  });
  const end=()=>{drag=null};handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  addEventListener('resize',()=>{
    if(panel.classList.contains('hidden')||!panel.style.left)return;
    const r=panel.getBoundingClientRect();
    panel.style.left=Math.max(8,Math.min(innerWidth-r.width-8,r.left))+'px';
    panel.style.top=Math.max(8,Math.min(innerHeight-r.height-8,r.top))+'px';
  },{passive:true});
})();



/* === ANONYMOUS SHARED WORKSPACE CHAT ===
   Public anonymous room; database trigger retains only the newest 300 messages. */
const CHAT_ENDPOINT=URL+'/rest/v1/workspace_chat';
let chatPollTimer=null,chatLastMessageId=0,chatLoading=false;
function openWorkspaceChat(){
  const panel=document.getElementById('workspaceChat');if(!panel)return;
  panel.classList.remove('hidden');requestAnimationFrame(()=>panel.classList.add('chat-open'));
  loadWorkspaceChat(true);
  if(chatPollTimer)clearInterval(chatPollTimer);
  chatPollTimer=setInterval(()=>{if(!panel.classList.contains('hidden'))loadWorkspaceChat(false)},7000);
  setTimeout(()=>document.getElementById('chatMessageInput')?.focus(),100);
}
function closeWorkspaceChat(){
  const panel=document.getElementById('workspaceChat');if(!panel)return;
  panel.classList.remove('chat-open');
  setTimeout(()=>panel.classList.add('hidden'),190);
  if(chatPollTimer){clearInterval(chatPollTimer);chatPollTimer=null}
}
function escapeChatText(value){
  return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function renderWorkspaceChat(rows){
  const box=document.getElementById('chatMessages');if(!box)return;
  const wasBottom=box.scrollHeight-box.scrollTop-box.clientHeight<70;
  if(!rows.length){box.innerHTML='<div class="chat-empty">Пока сообщений нет. Начни разговор 👋</div>';return}
  box.innerHTML=rows.map(row=>{
    const d=new Date(row.created_at);
    const stamp=Number.isNaN(d.getTime())?'':d.toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    return `<article class="chat-message"><p>${escapeChatText(row.message)}</p><time>${stamp}</time></article>`;
  }).join('');
  if(wasBottom)box.scrollTop=box.scrollHeight;
}
async function loadWorkspaceChat(initial=false){
  if(chatLoading)return;chatLoading=true;
  try{
    const response=await fetch(CHAT_ENDPOINT+'?select=id,message,created_at&order=id.desc&limit=300',{headers:{apikey:KEY,Authorization:'Bearer '+KEY}});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const rows=await response.json();rows.reverse();
    chatLastMessageId=rows.length?rows[rows.length-1].id:0;
    renderWorkspaceChat(rows);
  }catch(error){
    const box=document.getElementById('chatMessages');
    if(box&&initial)box.innerHTML='<div class="chat-empty">Не удалось подключиться к чату. Проверьте соединение.</div>';
    console.warn('Workspace chat:',error);
  }finally{chatLoading=false}
}
async function sendWorkspaceChatMessage(event){
  event.preventDefault();
  const input=document.getElementById('chatMessageInput');if(!input)return;
  const message=input.value.trim();if(!message)return;
  const button=document.querySelector('#chatForm button');if(button)button.disabled=true;
  try{
    const response=await fetch(CHAT_ENDPOINT,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({message})});
    if(!response.ok){const detail=await response.text();throw new Error(detail||'HTTP '+response.status)}
    input.value='';await loadWorkspaceChat(true);
  }catch(error){showToast?.('Не удалось отправить сообщение');console.warn('Workspace chat send:',error)}
  finally{if(button)button.disabled=false;input.focus()}
}
(function initWorkspaceChat(){
  const form=document.getElementById('chatForm'),panel=document.getElementById('workspaceChat'),handle=document.getElementById('chatDragHandle');
  if(form)form.addEventListener('submit',sendWorkspaceChatMessage);
  if(!panel||!handle)return;
  let drag=null;
  handle.addEventListener('pointerdown',e=>{
    if(e.target.closest('button'))return;
    const r=panel.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};
    panel.style.left=r.left+'px';panel.style.top=r.top+'px';panel.style.right='auto';panel.style.bottom='auto';
    handle.setPointerCapture?.(e.pointerId);e.preventDefault();
  });
  handle.addEventListener('pointermove',e=>{
    if(!drag)return;
    const left=Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,e.clientX-drag.dx));
    const top=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,e.clientY-drag.dy));
    panel.style.left=left+'px';panel.style.top=top+'px';
  });
  const end=()=>{drag=null};handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.classList.contains('hidden'))closeWorkspaceChat()});
})();
