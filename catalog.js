/* Catálogos editables. Las relaciones usan identificadores estables, incluso al archivar. */
window.C = (() => {
  const collections = {banks:"Instituciones",accounts:"Cuentas",cards:"Tarjetas",currencies:"Divisas",categories:"Categorías",rates:"Cotizaciones"};
  const nouns = {banks:"institución",accounts:"cuenta",cards:"tarjeta",currencies:"divisa",categories:"categoría",rates:"cotización"};
  const types = {bank:"Banco",wallet:"Billetera",broker:"Bróker",cash:"Efectivo"};
  const catalogue = [
    ...["Bank of America","Chase","Wells Fargo","Citi","Capital One","U.S. Bank","PNC","TD Bank","American Express","Discover"].map(name=>({name,country:"US",type:"bank"})),
    ...["Banco Nación","Banco Provincia","Banco Galicia","Santander Argentina","BBVA Argentina","Banco Macro","Banco Ciudad","Banco Credicoop","Banco Patagonia","Banco Supervielle"].map(name=>({name,country:"AR",type:"bank"})),
    {name:"Mercado Pago",country:"AR",type:"wallet"}
  ];
  const currencyList = [
    ["ARS","Peso argentino","$",2],["USD","Dólar estadounidense","US$",2],["EUR","Euro","€",2],["BRL","Real brasileño","R$",2],["UYU","Peso uruguayo","$",2],["GBP","Libra esterlina","£",2],["CAD","Dólar canadiense","CA$",2],["CHF","Franco suizo","Fr",2],["JPY","Yen japonés","¥",0],["CLP","Peso chileno","$",0],["MXN","Peso mexicano","$",2],["PYG","Guaraní paraguayo","₲",0],["PEN","Sol peruano","S/",2],["COP","Peso colombiano","$",2],["AUD","Dólar australiano","A$",2],["KWD","Dinar kuwaití","KD",3]
  ];
  const names = {expense:"Compra",income:"Ingreso",transfer:"Mover plata",refund:"Devolución",payment:"Pago de tarjeta",invest:"Aporte",openInvest:"Apertura",value:"Valuación",withdraw:"Retiro",yieldCash:"Rendimiento cobrado",yieldReinvest:"Rendimiento reinvertido"};
  const bankLabel = b => types[b.type] || "Institución";
  const obj = (kind,id) => s[kind].find(x=>x.id===id);
  const getName = (kind,id) => obj(kind,id)?.name ?? id ?? "";
  const text = value => esc(String(value ?? ""));
  const country = code => ({AR:"Argentina",US:"Estados Unidos",other:"Otro país"})[code] || code || "";
  const normalize = val => String(val).toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const choices = (arr,sel,label=x=>x.name) => arr.map(x=>`<option value="${text(x.id)}" ${x.id===sel?"selected":""}>${text(label(x))}</option>`).join("");
  const active = (kind,selected) => s[kind].filter(x=>!x.archived || x.id===selected);
  const input = (name,label,val="",attrs="") => `<label>${label}<input name="${name}" value="${text(val)}" ${attrs}></label>`;
  const select = (name,label,options,attrs="") => `<label>${label}<select name="${name}" ${attrs}>${options}</select></label>`;
  const pairs = (object,value) => choices(Object.entries(object).map(([id,name])=>({id,name})),value);
  const empty = msg => `<p class="empty">${text(msg)}</p>`;
  const entityRow = (kind,id,title,sub,value,mark="") => `<button type="button" class="row" data-entity="${kind}" data-id="${text(id)}"><span class="avatar ${text(id)}">${text(mark || String(title).split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase())}</span><span class="row-body"><strong>${text(title)}</strong><small>${text(sub)}</small></span><span class="amount">${text(value)}</span></button>`;
  const pending = o => o.opening==null ? " · Apertura pendiente" : "";
  let tab = "banks", archived = false, query = "";
  function rows() {
    const snap=L.snapshot(s,today());
    const arr=s[tab].filter(x=>Boolean(x.archived)===archived && normalize([x.name,x.id].join(" ")).includes(normalize(query)));
    return arr.map(x=>{
      if (tab==="banks") {
        const counts=["accounts","cards","positions"].map(k=>s[k].filter(e=>e.bank===x.id&&!e.archived).length);
        const detail=[counts[0] && counts[0]+" cuenta"+(counts[0]===1?"":"s"),counts[1] && counts[1]+" tarjeta"+(counts[1]===1?"":"s"),counts[2] && counts[2]+(counts[2]===1?" inversión":" inversiones")].filter(Boolean).join(" · ");
        return entityRow(tab,x.id,x.name,detail || bankLabel(x),country(x.country));
      }
      if (tab==="accounts") return entityRow(tab,x.id,x.name,getName("banks",x.bank)+pending(x),money(snap.accounts[x.id]||0,x.cur),x.cur);
      if (tab==="cards") return entityRow(tab,x.id,x.name,getName("banks",x.bank)+(x.last4?" · •••• "+x.last4:""),x.type==="credit"?"Deuda "+money(snap.cards[x.id]||0,x.cur):"Débito",x.type==="credit"?"CR":"DB");
      if(tab==="currencies") return entityRow(tab,x.id,x.name,x.decimals+" decimales",x.id,x.symbol);
      if(tab==="rates") return entityRow(tab,x.id,x.from+" en "+x.to,fmtDate(x.date),String(x.rate).replace(".",","),"↔");
      return entityRow(tab,x.id,x.name,"Categoría de gastos","");
    }).join("") || empty(archived?"Sin elementos archivados.":"No hay elementos que coincidan.");
  }
  function page() {
    return `<div class="page-head"><div><h1>Cuentas</h1><p class="sub">Tus instituciones, medios de pago y divisas.</p></div><button class="btn secondary" data-opening>Saldos de apertura</button></div>
    <div class="tabs">${Object.entries(collections).map(([k,v])=>`<button class="chip ${k===tab?"active":""}" data-cat-tab="${k}">${v}</button>`).join("")}</div>
    <section class="panel"><div class="panel-head"><h2>${collections[tab]}</h2><button class="btn primary" data-add>+ Agregar ${nouns[tab]}</button></div>
    <div class="form-grid">${input("catalogSearch","Buscar",query,`type="search" placeholder="${tab==="currencies"?"Nombre o código":"Nombre"}"`)}<label>Mostrar<select name="catalogArchive"><option value="active">Activos</option><option value="archived" ${archived?"selected":""}>Archivados</option></select></label></div><div id="catalog-rows">${rows()}</div></section>`;
  }
  function bind(){
    document.querySelectorAll("[data-cat-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.catTab;query="";archived=false;render();});
    const search=document.querySelector('[name="catalogSearch"]');
    if (!search) return;
    search.oninput=()=>{query=search.value;document.querySelector("#catalog-rows").innerHTML=rows();};
    document.querySelector('[name="catalogArchive"]').onchange=e=>{archived=e.target.value==="archived";render();};
    document.querySelector("[data-opening]").onclick=openings;
    document.querySelector("[data-add]").onclick=()=>form(tab);
    document.querySelector("#catalog-rows").onclick=e=>handleRow(e);
  }
  function handleRow(e) {
    const b=e.target.closest("[data-entity]"); if(!b)return;
    const {entity:k,id}=b.dataset;
    if(k==="banks") detail(id);
    else if(k==="accounts" || k==="cards") statement(k,id);
    else form(k,id);
  }
  // Al cerrar una operación anidada, refrescá el detalle que vuelve a quedar visible.
  function refreshOnReturn(node,refresh){
    let current=s;
    const obs=new MutationObserver(()=>{
      if(!node.isConnected){obs.disconnect();return;}
      const stack=document.querySelectorAll("dialog[open]");
      if(stack[stack.length-1]?.contains(node) && current!==s){current=s;refresh();}
    });
    obs.observe(document.body,{childList:true});
  }
  function detail(id) {
    const b=obj("banks",id); if(!b)return;
    const snap=L.snapshot(s,today());
    const linked = k=>s[k].filter(x=>x.bank===id);
    const group=(title,items)=>`<section><h3>${title}</h3>${items.join("")||empty("Sin registros.")}</section>`;
    modal(b.name,`<div id="institution-detail"><p class="sub">${text([bankLabel(b),country(b.country)].filter(Boolean).join(" · "))}</p><button class="btn secondary" data-edit>Editar institución</button>
      ${group("Cuentas",linked("accounts").map(x=>entityRow("accounts",x.id,x.name,x.cur+pending(x),money(snap.accounts[x.id]||0,x.cur),x.cur)))}
      ${group("Tarjetas",linked("cards").map(x=>entityRow("cards",x.id,x.name,x.network || "Red pendiente",x.type==="credit"?"Deuda "+money(snap.cards[x.id]||0,x.cur):"Débito")))}
      ${group("Inversiones",linked("positions").map(x=>`<div class="row"><span class="row-body"><strong>${text(x.name)}</strong><small>${text(x.type)}</small></span><span class="amount">${text(money(snap.positions[x.id]||0,x.cur))}</span></div>`))}</div>`,()=>{
        const el=document.querySelector("#institution-detail");
        el.onclick=handleRow;
        refreshOnReturn(el,()=>{closeModal();detail(id);});
        el.querySelector("[data-edit]").onclick=()=>form("banks",id,()=>{closeModal();detail(id);});
      });
  }
  function statement(kind,id) {
    const item=obj(kind,id);
    modal(item.name,`<div id="entity-statement"><p class="sub">${text(getName("banks",item.bank))}</p><div class="form-grid">${input("statementMonth","Período",today().slice(0,7),'type="month" required')}<button class="btn secondary" data-edit>Editar ${nouns[kind]}</button></div><div data-lines></div></div>`,()=>{
      const el=document.querySelector("#entity-statement");
      const month=el.querySelector("input");
      function draw() {
        const snap=L.snapshot(s,today()), ops=s.ops.filter(op=>op.date.startsWith(month.value)).slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
        const matching=ops.filter(op=>kind==="cards" ? (op.card===id || (op.type==="refund" && obj("ops",op.original)?.card===id)) : L.entries(s,op).some(x=>x.kind==="account" && x.id===id));
        const line=op=>{
          const original=op.type==="refund"?obj("ops",op.original):null;
          const acc=obj("accounts",original?.account || op.account);
          const delta=kind==="accounts"?L.entries(s,op).filter(x=>x.kind==="account"&&x.id===id).reduce((v,x)=>v+x.delta,0):op.amount;
          const currency=kind==="accounts"?item.cur:(item.cur || acc?.cur || L.cur(s,op));
          return `<button type="button" class="row" data-op="${text(op.id)}"><span class="row-body"><strong>${text(op.merchant || names[op.type])}</strong><small>${text([fmtDate(op.date),names[op.type],kind==="cards"?acc?.name:""].filter(Boolean).join(" · "))}</small></span><span class="amount">${kind==="accounts"&&delta>0?"+":""}${text(money(delta,currency))}</span></button>`;
        };
        let body="";
        if (kind==="cards" && item.type==="credit"){
          body=`<h3>Deuda pendiente total</h3><p class="stat-value">${text(money(snap.cards[id]||0,item.cur))}</p>`;
          for (const [type,title] of [["expense","Compras"],["refund","Devoluciones"],["payment","Pagos"]]){
            const part=matching.filter(o=>o.type===type);
            body+=`<h3>${title} · ${text(money(part.reduce((v,o)=>v+o.amount,0),item.cur))}</h3>${part.map(line).join("")||empty("Sin movimientos en el período.")}`;
          }
        } else body=(kind==="accounts"?`<h3>Saldo actual</h3><p class="stat-value">${text(money(snap.accounts[id]||0,item.cur))}</p>`:"")+`<h3>Movimientos del período</h3>${matching.map(line).join("")||empty("Sin movimientos en el período.")}`;
        el.querySelector("[data-lines]").innerHTML=body;
      }
      draw();month.onchange=draw;refreshOnReturn(el,draw);
      el.querySelector("[data-edit]").onclick=()=>form(kind,id,()=>{closeModal();statement(kind,id);});
      el.querySelector("[data-lines]").onclick=e=>{const b=e.target.closest("[data-op]");if(b)openOp(b.dataset.op);};
    });
  }
  const localNumber = (v, digits) => {
    const val=String(v??"").trim().replace(/\s/g,"");
    if(!val)return null;
    if(!/^[+-]?\d+(?:[.,]\d+)*$/.test(val))throw Error("Ingresá un importe válido.");
    if(val.includes(","))return Number(val.replaceAll(".","").replace(",","."));
    const pieces=val.split(".");
    if(pieces.length>1 && digits!=null && (pieces.length>2 || pieces[1].length>digits) && pieces.slice(1).every(p=>p.length===3))return Number(pieces.join(""));
    return Number(val);
  };
  function openings() {
    const items=[...s.accounts.filter(x=>!x.archived).map(x=>["accounts",x]),...s.cards.filter(x=>x.type==="credit"&&!x.archived).map(x=>["cards",x])];
    modal("Saldos de apertura",`<form id="catalog-opening"><p>Ingresá el saldo de cada cuenta y la deuda de tus tarjetas a la fecha elegida. Dejá vacío lo que quieras completar después.</p>
      ${items.map(([k,x],i)=>`<fieldset><legend>${text(getName("banks",x.bank))} · ${text(x.name)}</legend><div class="form-grid">${input("v"+i,(k==="cards"?"Deuda":"Saldo")+" inicial · "+text(x.cur),x.opening,'inputmode="decimal" placeholder="Pendiente"')}${input("d"+i,"Fecha de apertura",x.date || today(),'type="date"')}</div></fieldset>`).join("")}
      <div class="actions"><button type="button" class="btn secondary" data-skip>Completar después</button><button class="btn primary">Guardar saldos</button></div><p role="alert"></p></form>`,()=>{
        const f=document.querySelector("#catalog-opening");
        f.querySelector("[data-skip]").onclick=closeModal;
        f.onsubmit=async e=>{e.preventDefault();const btn=f.querySelector('[class="btn primary"]');btn.disabled=true;try{
          await commit(d=>items.forEach(([k,x],i)=>{const item=d[k].find(y=>y.id===x.id),amt=localNumber(f.elements["v"+i].value,obj("currencies",x.cur)?.decimals),dt=f.elements["d"+i].value;if(amt!==null&&!dt)throw Error("Indicá la fecha de cada saldo confirmado.");item.opening=amt;item.date=amt===null?null:dt;}));closeModal();
        }catch(err){f.querySelector('[role="alert"]').textContent=err.message;}finally{btn.disabled=false;}};
      });
  }
  const refSelect=(kind,name,label,id,addable=true)=>select(name,label,choices(active(kind,id),id,x=>kind==="currencies"?x.id+" · "+x.name:x.name))+(addable?`<button type="button" class="chip" data-inline="${kind}" data-target="${name}">+ Agregar ${nouns[kind]}</button>`:"");
  function fields(kind,x,isNew) {
    if (kind==="banks")return (isNew?
      `<div class="form-grid">${input("lookup","Buscar en el catálogo","","type=search placeholder='Nombre de la entidad'")}${select("countryFilter","Filtrar por país",pairs({"":"Todos",US:"Estados Unidos",AR:"Argentina",other:"Otro país"},""))}${select("typeFilter","Filtrar por tipo",pairs({"":"Todos",...types},""))}</div>${select("catalogChoice","Elegir institución","")}`:"")+
      input("name","Nombre de la institución",x.name,"required maxlength=90")+select("country","País",pairs({AR:"Argentina",US:"Estados Unidos",other:"Otro país"},x.country))+select("type","Tipo de institución",pairs(types,x.type));
    if (kind==="currencies")return (isNew?input("lookup","Buscar divisa","","type=search placeholder='Nombre o código'")+select("currencyChoice","Divisas disponibles",""):"")+
      input("name","Nombre de la divisa",x.name,"required maxlength=70")+input("code","Código",x.id,`required minlength=2 maxlength=12 pattern="[A-Za-z][A-Za-z0-9]{1,11}" ${isNew?"":"readonly"}`)+input("symbol","Símbolo",x.symbol,"required maxlength=10")+input("decimals","Decimales",x.decimals??2,`type="number" min="0" max="8" step="1" required`);
    if(kind==="categories")return input("name","Nombre de la categoría",x.name,"required maxlength=80");
    if(kind==="rates")return refSelect("currencies","from","Moneda de origen",x.from)+refSelect("currencies","to","Moneda de referencia",x.to || s.currencies.find(c=>c.id!==s.currencies[0]?.id)?.id)+input("rate","Valor de una unidad de origen en la moneda de referencia",x.rate,"required inputmode=decimal")+input("date","Fecha de la cotización",x.date||today(),'type="date" required');
    const bank=refSelect("banks","bank",kind==="cards"?"Entidad emisora":"Institución",x.bank);
    const openFields=(debt=false)=>input("opening",debt?"Deuda de apertura":"Saldo de apertura",x.opening,'inputmode="decimal" placeholder="Pendiente"')+input("date","Fecha de apertura",x.date||today(),'type="date"');
    if(kind==="accounts")return bank+input("name","Nombre de la cuenta",x.name,"required maxlength=80")+refSelect("currencies","cur","Moneda",x.cur)+openFields();
    const knownNetworks=["Visa","Mastercard","American Express","Discover","Cabal"];
    return bank+select("type","Tipo de tarjeta",pairs({debit:"Débito",credit:"Crédito"},x.type))+select("network","Red",choices([...knownNetworks,"Otra"].map(id=>({id,name:id})),knownNetworks.includes(x.network)?x.network:x.network?"Otra":"Visa"))+
      input("customNetwork","Nombre de la red",knownNetworks.includes(x.network)?"":x.network,"maxlength=35")+input("name","Alias de la tarjeta",x.name,"required maxlength=80")+input("last4","Últimos cuatro dígitos (opcional)",x.last4,'inputmode="numeric" pattern="[0-9]{4}" maxlength="4"')+
      `<fieldset data-debit><legend>Cuentas vinculadas</legend><div data-account-options></div><button class="chip" type="button" data-inline="accounts">+ Agregar cuenta</button></fieldset><div data-credit>${refSelect("currencies","cur","Moneda de la deuda",x.cur)}${openFields(true)}</div>`;
  }
  function form(kind,id,afterSaved) {
    if(!Object.hasOwn(nouns,kind))return;
    const x=obj(kind,id) || {},isNew=!x.id,key=uid();
    const title=(isNew?"Agregar ":"Editar ")+nouns[kind];
    modal(title,`<form id="cat-${text(key)}" class="catalog-form">${fields(kind,x,isNew)}
       <div class="actions">${isNew?"":`<button type="button" class="btn secondary" data-archive>${x.archived?"Reactivar":"Archivar"}</button>`}<button class="btn primary" type="submit">Guardar</button></div><p role="alert"></p></form>`,()=>{
      const f=document.getElementById("cat-"+key), el=name=>f.elements.namedItem(name), val=name=>el(name)?.value.trim() || "", err=f.querySelector('[role="alert"]');
      let keeps=new Set(x.accounts || []);
      function cardAccounts() {
        const box=f.querySelector("[data-account-options]");
        const list=s.accounts.filter(a=>a.bank===val("bank")&&(!a.archived||keeps.has(a.id)));
        box.innerHTML=list.map(a=>`<label><input type="checkbox" value="${text(a.id)}" ${keeps.has(a.id)?"checked":""}> ${text(a.name)} · ${text(a.cur)}</label>`).join("")||empty("Agregá una cuenta de esta institución para vincularla.");
        box.onchange=e=>e.target.checked?keeps.add(e.target.value):keeps.delete(e.target.value);
      }
      if(kind==="banks" && isNew) {
        function filter(){
          const matches=catalogue.filter(b=>(!val("countryFilter")||b.country===val("countryFilter"))&&(!val("typeFilter")||b.type===val("typeFilter"))&&normalize(b.name).includes(normalize(val("lookup"))));
          el("catalogChoice").innerHTML='<option value="">Otra institución / cargar manualmente</option>'+choices(matches.map(b=>({id:b.name,name:b.name})));
          if(val("countryFilter"))el("country").value=val("countryFilter");if(val("typeFilter"))el("type").value=val("typeFilter");
        }
        el("lookup").oninput=filter;el("countryFilter").onchange=filter;el("typeFilter").onchange=filter;filter();
        el("catalogChoice").onchange=()=>{const b=catalogue.find(b=>b.name===val("catalogChoice"));if(b){for(const k of ["name","country","type"])el(k).value=b[k];}else el("name").value="";};
      }
      if(kind==="currencies"&&isNew){
        function list(){el("currencyChoice").innerHTML='<option value="">Divisa personalizada</option>'+choices(currencyList.filter(c=>!obj("currencies",c[0])&&normalize(c[0]+" "+c[1]).includes(normalize(val("lookup")))).map(c=>({id:c[0],name:c[0]+" · "+c[1]})));}
        list();el("lookup").oninput=list;
        el("currencyChoice").onchange=()=>{const a=currencyList.find(c=>c[0]===val("currencyChoice"))||["","","",2];["code","name","symbol","decimals"].forEach((k,i)=>el(k).value=a[i]);};
      }
      if(kind==="cards") {
        const sync=()=>{f.querySelector("[data-credit]").hidden=val("type")!=="credit";f.querySelector("[data-debit]").hidden=val("type")!=="debit";el("customNetwork").closest("label").hidden=val("network")!=="Otra";};
        sync();cardAccounts();el("type").onchange=sync;el("network").onchange=sync;el("bank").onchange=cardAccounts;
      }
      f.querySelectorAll("[data-inline]").forEach(b=>b.onclick=()=>form(b.dataset.inline,null,newId=>{
        if(b.dataset.target){
          const target=el(b.dataset.target);target.add(new Option(getName(b.dataset.inline,newId),newId));target.value=newId;target.dispatchEvent(new Event("change"));
        }else{const acc=obj("accounts",newId);el("bank").value=acc.bank;keeps.add(newId);cardAccounts();}
      }));
      const archive=f.querySelector("[data-archive]");
      if(archive)archive.onclick=async()=>{archive.disabled=true;try{await commit(d=>{d[kind].find(i=>i.id===id).archived=!x.archived;});closeModal();afterSaved?.(id);}catch(e){err.textContent=e.message;}finally{archive.disabled=false;}};
      f.onsubmit=async e=>{
        e.preventDefault();const save=f.querySelector('[type="submit"]');if(save.disabled)return;save.disabled=true;
        try {
          let rec={...x,id:id||uid(),name:val("name"),archived:!!x.archived};
          if(kind==="banks")Object.assign(rec,{type:val("type"),country:val("country")});
          if(kind==="currencies"){
            Object.assign(rec,{id:val("code").toUpperCase(),symbol:val("symbol"),decimals:Number(val("decimals"))});
            if(isNew && obj(kind,rec.id))throw Error("Ya existe una divisa con ese código.");
          }
          if(kind==="rates")Object.assign(rec,{name:val("from")+" / "+val("to"),from:val("from"),to:val("to"),rate:localNumber(val("rate")),date:val("date")});
          if(kind==="accounts"||kind==="cards"){
            Object.assign(rec,{bank:val("bank"),cur:val("cur"),opening:localNumber(val("opening"),obj("currencies",val("cur"))?.decimals),date:val("date")||null});
            if(rec.opening==null)rec.date=null;
          }
          if(kind==="cards"){
            const debit=val("type")==="debit";
            Object.assign(rec,{type:val("type"),network:val("network")==="Otra"?(val("customNetwork")||"Otra"):val("network"),last4:val("last4"),accounts:debit?[...f.querySelectorAll("[data-account-options] input:checked")].map(i=>i.value):[]});
            if(debit){rec.opening=null;rec.date=null;rec.cur=null;if(!rec.accounts.length)throw Error("Vinculá al menos una cuenta de débito.");}
          }
          if(!isNew && (kind==="accounts"||kind==="cards")){
            const inUse=s.ops.some(o=>[o.account,o.to,o.feeAccount,o.card].includes(id));
            if(inUse && ((rec.type!=="debit" && rec.cur!==x.cur) || rec.type!==x.type || rec.bank!==x.bank))throw Error("Esta cuenta o tarjeta tiene movimientos. Para cambiar la institución, el tipo o la moneda, creá un elemento nuevo.");
          }
          await commit(d=>{const idx=d[kind].findIndex(y=>y.id===rec.id);if(idx>=0)d[kind][idx]=rec;else d[kind].push(rec);});
          closeModal();afterSaved?.(rec.id);
        }catch(e){err.textContent=e.message;}finally{save.disabled=false;}
      };
    });
  }
  return {render:page,bind,form,openings,detail,statement};
})();
