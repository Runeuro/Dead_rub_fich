const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];

const orders = [
  {id:1042,date:"25.12.2026",name:"Шкаф в прихожую",type:"Корпусная мебель",status:"В работе",amount:48500},
  {id:1041,date:"24.12.2026",name:"Кухонный гарнитур",type:"Кухня",status:"Ожидает",amount:126000},
  {id:1040,date:"23.12.2026",name:"Шкаф в спальню",type:"Корпусная мебель",status:"Завершён",amount:73500},
  {id:1039,date:"22.12.2026",name:"Тумба под ТВ",type:"Мебель",status:"В работе",amount:18900},
  {id:1038,date:"20.12.2026",name:"Гардеробная",type:"Корпусная мебель",status:"Ожидает",amount:92000},
  {id:1037,date:"19.12.2026",name:"Стол письменный",type:"Мебель",status:"Завершён",amount:24500},
  {id:1036,date:"18.12.2026",name:"Комод",type:"Мебель",status:"В работе",amount:31800},
  {id:1035,date:"17.12.2026",name:"Прихожая",type:"Корпусная мебель",status:"В работе",amount:56700}
];
const tasks = [
  {name:"Регулировка фасада",order:1042,date:"Просрочено",detail:"Шкаф в прихожую · Проверить петли"},
  {name:"Замена направляющей",order:1039,date:"Просрочено",detail:"Тумба под ТВ · Левая секция"},
  {name:"Подклеить кромку",order:1038,date:"Сегодня",detail:"Гардеробная · Полка №3"},
  {name:"Установить ручки",order:1041,date:"26 декабря",detail:"Кухонный гарнитур"},
  {name:"Подогнать цоколь",order:1037,date:"27 декабря",detail:"Стол письменный"}
];
const positions = [
  ["Направляющие скрытого монтажа","№1042","МДМ Комплект","Ожидает","28.12.2026"],
  ["Петли с доводчиком","№1041","Мебель-Сервис","Заказано","27.12.2026"],
  ["Профиль Gola","№1041","МДМ Комплект","Ожидает","30.12.2026"],
  ["Ручки 160 мм","№1038","Фурнитура.ру","Получено","22.12.2026"],
  ["Подсветка LED","№1040","Свет-Мастер","Получено","20.12.2026"]
];
const expenses = [
  ["Фурнитура для заказа №1042","24.12.2026","Материалы","Подтверждено",12500],
  ["ЛДСП и кромка","22.12.2026","Материалы","Подтверждено",28400],
  ["Расходные материалы","20.12.2026","Производство","Черновик",6300],
  ["Доставка","18.12.2026","Логистика","Подтверждено",4200],
  ["Инструмент","15.12.2026","Оборудование","Подтверждено",8700]
];
const money = n => new Intl.NumberFormat("ru-RU").format(n) + " ₽";
const statusClass = s => s==="В работе"?"work":s==="Ожидает"?"wait":"done";
const statusHTML = s => `<span class="status ${statusClass(s)}">${s}</span>`;

function renderRecent(){
  $("#recentOrdersBody").innerHTML = orders.slice(0,4).map(o=>`<tr><td><span class="order-name">Заказ №${o.id}</span><span class="sub-cell">${o.name}</span></td><td>${o.date}</td><td>${o.type}</td><td>${statusHTML(o.status)}</td><td class="align-right">${money(o.amount)}</td><td><button class="row-menu" aria-label="Действия">···</button></td></tr>`).join("");
}
function renderOrders(){
  const q = ($("#ordersSearch")?.value||"").toLowerCase();
  const status = $("#ordersStatus")?.value||"";
  let list = orders.filter(o=>(!status||o.status===status)&&(`${o.id} ${o.name} ${o.type}`.toLowerCase().includes(q)));
  const sort = window.orderSort || "id";
  list.sort((a,b)=>sort==="amount"?b.amount-a.amount:sort==="date"?b.id-a.id:b.id-a.id);
  $("#ordersTableBody").innerHTML = list.map(o=>`<tr><td><input type="checkbox" class="order-check" data-id="${o.id}" aria-label="Выбрать заказ ${o.id}"></td><td><span class="order-name">№${o.id}</span><span class="sub-cell">${o.name}</span></td><td>${o.date}</td><td>${o.type}</td><td>${statusHTML(o.status)}</td><td class="align-right">${money(o.amount)}</td><td><button class="row-menu">···</button></td></tr>`).join("") || `<tr><td colspan="7" style="text-align:center;padding:35px;color:#9aa39c">Ничего не найдено</td></tr>`;
  $("#ordersCount").textContent = `Показано ${list.length} из ${orders.length}`;
  $$(".order-check").forEach(c=>c.addEventListener("change",updateBulk));
}
function updateBulk(){
  const count=$$(".order-check:checked").length;
  $("#selectedCount").textContent=`Выбрано: ${count}`;
  $("#bulkBar").classList.toggle("hidden",count===0);
}
function renderTasks(){
  const q=($("#tasksSearch")?.value||"").toLowerCase(), f=$("#tasksFilter")?.value||"";
  const list=tasks.filter(t=>(`${t.name} ${t.order} ${t.detail}`.toLowerCase().includes(q))&&(!f||t.date===f));
  $("#tasksList").innerHTML=list.map((t,i)=>`<div class="task-row"><input class="task-check" type="checkbox" aria-label="Завершить ${t.name}"><div class="task-main"><strong>${t.name}</strong><small>${t.detail} · Заказ №${t.order}</small></div><span class="task-date ${t.date==="Просрочено"?"overdue":""}">${t.date}</span></div>`).join("")||`<p style="padding:25px;color:#9aa39c">Нет подходящих задач.</p>`;
  $$(".task-check").forEach((c,i)=>c.addEventListener("change",()=>{if(c.checked){tasks.splice(i,1);renderTasks();toast("Доделка отмечена как завершённая");}}));
}
function renderPositions(){
  const q=($("#positionsSearch")?.value||"").toLowerCase();
  $("#positionsBody").innerHTML=positions.filter(p=>p.join(" ").toLowerCase().includes(q)).map(p=>`<tr><td><span class="order-name">${p[0]}</span></td><td>${p[1]}</td><td>${p[2]}</td><td><span class="status ${p[3]==="Получено"?"done":"wait"}">${p[3]}</span></td><td>${p[4]}</td></tr>`).join("");
}
function renderExpenses(){
  const q=($("#expensesSearch")?.value||"").toLowerCase();
  $("#expensesBody").innerHTML=expenses.filter(e=>e.join(" ").toLowerCase().includes(q)).map(e=>`<tr><td><span class="order-name">${e[0]}</span></td><td>${e[1]}</td><td>${e[2]}</td><td><span class="status ${e[3]==="Подтверждено"?"done":"wait"}">${e[3]}</span></td><td class="align-right">${money(e[4])}</td></tr>`).join("");
}
function renderChart(period="month"){
  const data=period==="week"?[4,6,5,8,7,10,8]:period==="quarter"?[8,10,9,13,11,15,12,14,13,16,14,17]:[7,9,8,12,10,13,11,15];
  const labels=period==="week"?["Пн","Вт","Ср","Чт","Пт","Сб","Вс"]:period==="quarter"?["Окт","Ноя","Дек","Янв","Фев","Мар","Апр","Май","Июн","Июл","Авг","Сен"]:["1–4","5–8","9–12","13–16","17–20","21–24","25–28","29–31"];
  const max=18;
  $("#chartBars").innerHTML=data.map((v,i)=>`<div class="bar-group" title="${labels[i]}: ${v} заказов"><div class="bar secondary" style="height:${Math.max(4,(v*.72/max)*100)}%"></div><div class="bar" style="height:${v/max*100}%"></div></div>`).join("");
  $("#chartLabels").innerHTML=labels.map(l=>`<span>${l}</span>`).join("");
  $("#chartTotal").textContent=data.reduce((a,b)=>a+b,0);
}
const viewNames={overview:"Главная",orders:"Заказы",dodelki:"Доделки",positions:"Заказные позиции",schedule:"Расписание",finance:"Финансы",reminders:"Напоминания",backup:"Данные и экспорт",settings:"Настройки"};
function showView(name){
  $$(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${name}`));
  $$(".nav-item,.mobile-nav button").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
  $("#crumbCurrent").textContent=viewNames[name]||"Главная";
  $("#sidebar").classList.remove("mobile-open");
  window.scrollTo({top:0,behavior:"smooth"});
}
$$("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
$$("[data-view-link]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.viewLink)));
$("#mobileMore").addEventListener("click",()=>{const choices=["positions","schedule","reminders","backup","settings"];showView(choices[(choices.indexOf(window.moreView||"positions")+1)%choices.length]);window.moreView=viewNames[$(".view.active")?.id?.replace("view-","")]||"positions";});
$("#menuToggle").addEventListener("click",()=>toast("На мобильном используйте нижнюю навигацию."));
$("#chartPeriod").addEventListener("change",e=>renderChart(e.target.value));
$("#ordersSearch").addEventListener("input",renderOrders);$("#ordersStatus").addEventListener("change",renderOrders);
$("#clearOrdersFilters").addEventListener("click",()=>{$("#ordersSearch").value="";$("#ordersStatus").value="";renderOrders();});
$("#tasksSearch").addEventListener("input",renderTasks);$("#tasksFilter").addEventListener("change",renderTasks);
$("#positionsSearch").addEventListener("input",renderPositions);$("#expensesSearch").addEventListener("input",renderExpenses);
$$("[data-sort]").forEach(el=>el.addEventListener("click",()=>{window.orderSort=el.dataset.sort;renderOrders();}));
$("#selectAllOrders").addEventListener("change",e=>{$$(".order-check").forEach(c=>c.checked=e.target.checked);updateBulk();});
$("#bulkComplete").addEventListener("click",()=>{const ids=$$(".order-check:checked").map(c=>+c.dataset.id);orders.forEach(o=>{if(ids.includes(o.id))o.status="Завершён"});renderOrders();renderRecent();$("#bulkBar").classList.add("hidden");toast(`Обновлено заказов: ${ids.length}`);});
$("#bulkDelete").addEventListener("click",()=>{const ids=$$(".order-check:checked").map(c=>+c.dataset.id);if(!confirm(`Удалить выбранные заказы (${ids.length}) из демо-списка?`))return;for(let i=orders.length-1;i>=0;i--)if(ids.includes(orders[i].id))orders.splice(i,1);renderOrders();renderRecent();$("#bulkBar").classList.add("hidden");toast("Выбранные записи удалены из демо-списка");});
function toast(message,error=false){const el=document.createElement("div");el.className="toast"+(error?" error":"");el.textContent=message;$("#toastRegion").append(el);setTimeout(()=>el.remove(),3000);}
let modalType="order";
function openModal(type="order"){modalType=type;$("#modalTitle").textContent=type==="order"?"Новый заказ":type==="task"?"Новая доделка":type==="position"?"Новая позиция":type==="expense"?"Новый расход":"Новое напоминание";$("#recordName").value="";$("#recordDate").value=new Date().toISOString().slice(0,10);$("#recordStatus").value="В работе";$("#recordAmount").value="";$("#recordNote").value="";$("#modalBackdrop").classList.remove("hidden");setTimeout(()=>$("#recordName").focus(),50);}
function closeModal(){$("#modalBackdrop").classList.add("hidden");}
["newOrderButton","ordersNewButton"].forEach(id=>$("#"+id).addEventListener("click",()=>openModal("order")));
$("#newTaskButton").addEventListener("click",()=>openModal("task"));$("#newPositionButton").addEventListener("click",()=>openModal("position"));$("#newExpenseButton").addEventListener("click",()=>openModal("expense"));$("#newReminderButton").addEventListener("click",()=>openModal("reminder"));
$("#closeModal").addEventListener("click",closeModal);$("#cancelModal").addEventListener("click",closeModal);
$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal();});
$("#recordForm").addEventListener("submit",e=>{e.preventDefault();const name=$("#recordName").value.trim();if(!name){toast("Введите название записи",true);return;}const amount=Number($("#recordAmount").value||0);if(amount<0){toast("Сумма не может быть отрицательной",true);return;}
  if(modalType==="order"){const id=Math.max(...orders.map(o=>o.id))+1;orders.unshift({id,date:new Date($("#recordDate").value||Date.now()).toLocaleDateString("ru-RU"),name,type:"Новая работа",status:$("#recordStatus").value,amount});renderOrders();renderRecent();}
  else if(modalType==="task"){tasks.unshift({name,order:1042,date:"Сегодня",detail:$("#recordNote").value||"Новая задача"});renderTasks();}
  else if(modalType==="position"){positions.unshift([name,"—","Не указан","Ожидает",new Date($("#recordDate").value||Date.now()).toLocaleDateString("ru-RU")]);renderPositions();}
  else if(modalType==="expense"){expenses.unshift([name,new Date($("#recordDate").value||Date.now()).toLocaleDateString("ru-RU"),"Прочее","Черновик",amount]);renderExpenses();}
  closeModal();toast("Запись добавлена в демо-данные");
});
function openSearch(){$("#searchOverlay").classList.remove("hidden");$("#globalSearchInput").value="";$("#globalSearchResults").innerHTML='<p class="search-empty">Начните вводить запрос для поиска по демо-данным.</p>';setTimeout(()=>$("#globalSearchInput").focus(),40);}
function closeSearch(){$("#searchOverlay").classList.add("hidden");}
$("#globalSearchOpen").addEventListener("click",openSearch);
$("#globalSearchInput").addEventListener("input",e=>{
  const q=e.target.value.toLowerCase().trim();if(!q){$("#globalSearchResults").innerHTML='<p class="search-empty">Начните вводить запрос для поиска по демо-данным.</p>';return;}
  const results=[];
  orders.filter(o=>`${o.id} ${o.name} ${o.type}`.toLowerCase().includes(q)).forEach(o=>results.push({title:`Заказ №${o.id} · ${o.name}`,sub:`${o.type} · ${o.status} · ${money(o.amount)}`,type:"Заказ",view:"orders"}));
  tasks.filter(t=>`${t.name} ${t.order} ${t.detail}`.toLowerCase().includes(q)).forEach(t=>results.push({title:t.name,sub:`Заказ №${t.order} · ${t.date}`,type:"Доделка",view:"dodelki"}));
  expenses.filter(t=>t.join(" ").toLowerCase().includes(q)).forEach(t=>results.push({title:t[0],sub:`${t[1]} · ${money(t[4])}`,type:"Расход",view:"finance"}));
  positions.filter(t=>t.join(" ").toLowerCase().includes(q)).forEach(t=>results.push({title:t[0],sub:`${t[1]} · ${t[2]} · ${t[3]}`,type:"Позиция",view:"positions"}));
  $("#globalSearchResults").innerHTML=results.length?results.slice(0,12).map((r,i)=>`<button class="search-result" data-result="${i}"><span><strong>${r.title}</strong><small>${r.sub}</small></span><em>${r.type}</em></button>`).join(""):'<p class="search-empty">Ничего не найдено. Попробуйте другой запрос.</p>';
  $$(".search-result").forEach((b,i)=>b.addEventListener("click",()=>{showView(results[i].view);closeSearch();}));
});
$("#searchOverlay").addEventListener("click",e=>{if(e.target.id==="searchOverlay")closeSearch();});
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();openSearch();}if(e.key==="Escape"){closeSearch();closeModal();}});
$("#exportJson").addEventListener("click",()=>download("rubanok-demo-backup.json",JSON.stringify({exportedAt:new Date().toISOString(),demo:true,orders,tasks,positions,expenses},null,2),"application/json"));
$("#exportCsv").addEventListener("click",()=>{const rows=[["Тип","Название","Дата","Статус","Сумма"],...orders.map(o=>["Заказ",`№${o.id} ${o.name}`,o.date,o.status,o.amount]),...expenses.map(e=>["Расход",e[0],e[1],e[3],e[4]])];const csv="\uFEFF"+rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(";")).join("\n");download("rubanok-demo-export.csv",csv,"text/csv;charset=utf-8");});
function download(name,content,type){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);toast("Файл подготовлен к скачиванию");}
$("#notificationsButton").addEventListener("click",()=>toast("Уведомлений для демо-режима нет."));
// Demo schedule
let weekOffset=0;
function renderSchedule(){const start=new Date(2026,11,22+weekOffset*7),names=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"],events={0:["Сборка шкафа"],1:["Монтаж кухни"],2:["Раскрой деталей"],3:["Доставка","Регулировка"],4:["Сборка комода"],5:[],6:[]};$("#weekLabel").textContent=`${start.getDate()} — ${new Date(start.getFullYear(),start.getMonth(),start.getDate()+6).getDate()} декабря 2026`;$("#weekGrid").innerHTML=names.map((n,i)=>{const d=new Date(start);d.setDate(start.getDate()+i);return `<div class="day-column ${weekOffset===0&&i===3?"today":""}"><div class="day-name">${n}</div><div class="day-number">${d.getDate()}</div>${(events[i]||[]).map((ev,j)=>`<div class="day-event ${j%2?"blue-event":""}">${ev}</div>`).join("")}</div>`}).join("");}
$("#prevWeek").addEventListener("click",()=>{weekOffset--;renderSchedule()});$("#nextWeek").addEventListener("click",()=>{weekOffset++;renderSchedule()});$("#todaySchedule").addEventListener("click",()=>{weekOffset=0;renderSchedule()});
const now=new Date();$("#todayLabel").textContent=now.toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
renderRecent();renderOrders();renderTasks();renderPositions();renderExpenses();renderChart();renderSchedule();
