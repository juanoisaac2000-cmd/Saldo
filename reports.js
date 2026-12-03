// Monthly reports use the same dated ledger snapshots as the dashboard.
window.R = (() => {
  'use strict';
  const types = {expense:'Gasto', income:'Ingreso', refund:'Devolución', payment:'Pago de tarjeta', transfer:'Mover plata', invest:'Aporte a inversión', openInvest:'Apertura de inversión', value:'Valuación', withdraw:'Retiro de capital', yieldCash:'Rendimiento cobrado', yieldReinvest:'Rendimiento reinvertido'};
  const names = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  let month, currency, group = 'category', selectedCard;
  const date = d => d ? new Date(d + 'T00:00:00Z') : null;
  const iso = d => d.toISOString().slice(0,10);
  const monthLabel = m => names[Number(m.slice(5)) - 1] + ' ' + m.slice(0,4);
  const endOf = m => iso(new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)));
  const dayBefore = d => iso(new Date(date(d).getTime() - 86400000));
  const lastDate = m => [endOf(m),today()].sort()[0];
  const find = (list,id) => list.find(item => item.id === id);
  const label = (list,id) => find(list,id)?.name || '';
  const bankName = id => label(s.banks,id);
  const orig = op => op.type === 'refund' ? find(s.ops,op.original) || op : op;
  const opsDuring = (start,end) => s.ops.filter(op => op.date >= start && op.date <= end).sort((a,b)=>a.date.localeCompare(b.date));
  const add = (map,key,val) => map.set(key,(map.get(key) || 0) + val);
  const rounded = (v,cur) => Number(v.toFixed(find(s.currencies,cur)?.decimals ?? 2));
  const rows = (map,cur) => [...map].sort((a,b)=>b[1]-a[1]).map(([key,amount]) => amountRow(key,amount,cur)).join('');
  function amountRow(key,amount,cur,sub='') {
    return '<div class="row"><div class="row-body"><strong>'+esc(key)+'</strong>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div><b class="amount">'+esc(money(amount,cur))+'</b></div>';
  }
  const options = (pairs,value) => pairs.map(([id,name]) => '<option value="'+esc(id)+'"'+(value===id?' selected':'')+'>'+esc(name)+'</option>').join('');
  function sources(op, isFee = op.type === 'transfer') {
    const base = orig(op);
    const card = isFee ? null : find(s.cards,base.card);
    const account = find(s.accounts,isFee ? op.feeAccount : base.account);
    return {card,account,bank: card?.bank || account?.bank};
  }
  function summary(ops,cur) {
    const result = {income:0,expense:0,invest:0,withdraw:0,yieldCash:0,yieldReinvest:0,cashIncome:0,category:new Map(),bank:new Map(),account:new Map(),method:new Map()};
    for (const op of ops) {
      const flow = L.flow(s,op) || {};
      if (L.cur(s,op) === cur && ['invest','withdraw','yieldCash','yieldReinvest'].includes(op.type)) result[op.type] += op.amount;
      if (flow.cur !== cur) continue;
      result.income += flow.income || 0;
      result.expense += flow.expense || 0;
      if (op.type === 'yieldCash') result.cashIncome += flow.income || 0;
      if (!flow.expense) continue;
      const {card,account,bank} = sources(op);
      const credit = card?.type === 'credit';
      const category = label(s.categories,flow.category) || (op.type === 'transfer' ? 'Comisiones' : 'Sin categoría');
      add(result.category,category,flow.expense);
      add(result.bank,bankName(bank) || 'Sin institución',flow.expense);
      add(result.account,credit?'Crédito · '+card.name:account?[bankName(account.bank),account.name].filter(Boolean).join(' · '):'Sin cuenta',flow.expense);
      add(result.method,op.type === 'transfer' ? 'Comisión · '+(account?.name || '') : card ? card.name+' ('+(credit?'crédito':'débito')+')' : [bankName(bank),account?.name].filter(Boolean).join(' · ') || 'Cuenta',flow.expense);
    }
    for (const [key,val] of Object.entries(result)) {
      if (typeof val==='number') result[key]=rounded(val,cur);
      else for (const [item,amount] of val) val.set(item,rounded(amount,cur));
    }
    return result;
  }
  function series(ops,cur,end) {
    const days = Array(Number(end.slice(-2))).fill(0);
    for (const op of ops) {
      const f=L.flow(s,op);
      if (f?.cur===cur) days[Number(op.date.slice(-2))-1] += f.expense || 0;
    }
    let total=0;
    return days.map(n=>rounded(total+=n,cur));
  }
  function compare(m,cur,cutoff,ops) {
    const prev=dayBefore(m+'-01').slice(0,7);
    const prevStart=prev+'-01';
    const n=Math.min(Number(endOf(prev).slice(-2)),Number(cutoff.slice(-2)));
    const prevEnd=prev+'-'+String(n).padStart(2,'0');
    const previous=opsDuring(prevStart,prevEnd);
    const hasHistory=s.accounts.some(a=>a.cur===cur&&a.opening!=null&&a.date<=prevStart) ||
      s.cards.some(c=>c.cur===cur&&c.opening!=null&&c.date<=prevStart) ||
      s.ops.some(op=>op.date<=prevStart&&(L.cur(s,op)===cur || L.flow(s,op)?.cur===cur));
    const current=series(ops,cur,cutoff), prior=series(previous,cur,prevEnd);
    const change=rounded(current[n-1]-prior.at(-1),cur);
    // Use the same number of days on both sides if the earlier month was shorter.
    const base=prior.at(-1);
    const percent=base===0?'':' ('+new Intl.NumberFormat('es-AR',{maximumFractionDigits:1,signDisplay:'exceptZero'}).format(100*change/Math.abs(base))+'%)';
    const days='Del 1 al '+n+' de '+monthLabel(m)+' frente al mismo tramo de '+monthLabel(prev);
    return {current,prior:hasHistory?prior:[],text:hasHistory?days+' · '+(change>0?'+':'')+money(change,cur)+percent:'Sin historial suficiente'};
  }
  function chart(data,cur) {
    const w=540,h=134,left=56,right=524,top=12,bottom=108;
    const min=Math.min(0,...data.current,...data.prior),max=Math.max(0,...data.current,...data.prior);
    const range=max-min || 1, days=Math.max(data.current.length,data.prior.length,2)-1;
    const y=n=>top+(max-n)/range*(bottom-top);
    const points=list=>list.map((v,i)=>(left+i/days*(right-left)).toFixed(2)+','+y(v).toFixed(2)).join(' ');
    const nf=new Intl.NumberFormat('es-AR',{notation:'compact',maximumFractionDigits:1});
    const grid=[...new Set([max,min,(max+min)/2])].map(t=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(t)+'" y2="'+y(t)+'" stroke="#d9e2e4"/><text x="'+(left-8)+'" y="'+(y(t)+4)+'" text-anchor="end">'+esc(nf.format(t))+'</text>').join('');
    return '<svg viewBox="0 0 '+w+' '+h+'" width="100%" role="img" aria-label="Gasto acumulado por día en '+esc(cur)+'" style="font:12px system-ui;fill:#455861">'+grid+
      (data.prior.length?'<polyline points="'+points(data.prior)+'" fill="none" stroke="#76848b" stroke-width="2" stroke-dasharray="5 5"/>':'')+
      '<polyline points="'+points(data.current)+'" fill="none" stroke="#008777" stroke-width="3"/><circle r="3" fill="#008777" cx="'+(left+(data.current.length-1)/days*(right-left))+'" cy="'+y(data.current.at(-1))+'"/><text x="'+left+'" y="130">Día 1</text><text x="'+right+'" y="130" text-anchor="end">Día '+data.current.length+'</text></svg>';
  }
  function accountRows(m,cutoff,ops,before,after) {
    return s.accounts.map(a=>{
      const openingThisMonth=a.opening!=null && a.date>=m+'-01' && a.date<=cutoff ? a.opening:0;
      let incoming=0,outgoing=0;
      ops.forEach(op=>L.entries(s,op).filter(e=>e.kind==='account' && e.id===a.id).forEach(e=>{if(e.delta>0) incoming+=e.delta; else outgoing-=e.delta;}));
      return [bankName(a.bank),a.name,a.cur,before.accounts[a.id] || 0,rounded(incoming,a.cur),rounded(outgoing,a.cur),after.accounts[a.id] || 0,openingThisMonth,a.opening==null || a.date>cutoff ? 'Pendiente':'Confirmado'];
    });
  }
  function cardActivity(card,ops,account) {
    const a={purchases:0,refunds:0,payments:0};
    for (const op of ops) {
      const source=orig(op);
      if (source.card!==card.id || (account && source.account!==account)) continue;
      if (op.type==='expense') a.purchases+=op.amount;
      if (op.type==='refund') a.refunds+=op.amount;
      if (op.type==='payment') a.payments+=op.amount;
    }
    const cur=account?find(s.accounts,account)?.cur:card.cur;
    for (const field of Object.keys(a)) a[field]=rounded(a[field],cur);
    return a;
  }
  function cardRows(m,cutoff,ops,before,after) {
    const result=[];
    for (const c of s.cards) {
      if (c.type==='credit') {
        const v=cardActivity(c,ops);
        result.push([bankName(c.bank),c.name,'Crédito','',c.cur,before.cards[c.id] || 0,v.purchases,v.refunds,v.payments,after.cards[c.id] || 0,null,c.opening!=null && c.date>=m+'-01'&&c.date<=cutoff ? c.opening:0,c.opening==null||c.date>cutoff?'Pendiente':'Confirmada']);
      } else {
        const ids=new Set([...c.accounts,...ops.filter(op=>orig(op).card===c.id).map(op=>orig(op).account)]);
        for (const id of ids) {
          const a=find(s.accounts,id);
          if (!a) continue;
          const v=cardActivity(c,ops,id);
          result.push([bankName(c.bank),c.name,'Débito',a.name,a.cur,null,v.purchases,v.refunds,null,null,rounded(v.purchases-v.refunds,a.cur),null,'']);
        }
      }
    }
    return result;
  }
  function investmentRows(cutoff,ops,before,after) {
    const result=[];
    for (const p of s.positions) {
      const history=s.ops.filter(op=>op.position===p.id && op.date<=cutoff).sort((a,b)=>a.date.localeCompare(b.date));
      if (!history.length) continue;
      const selected=ops.filter(op=>op.position===p.id);
      const sum=type=>rounded(selected.filter(op=>op.type===type).reduce((n,op)=>n+op.amount,0),p.cur);
      const cashAlreadyValued=selected.filter(op=>op.type==='yieldCash' && op.booked).reduce((n,op)=>n+op.amount,0);
      const valued=history.filter(op=>['value','openInvest'].includes(op.type)).at(-1);
      result.push([bankName(p.bank),p.name,p.cur,before.positions[p.id]||0,sum('invest'),sum('withdraw'),sum('yieldCash'),sum('yieldReinvest'),after.positions[p.id]||0,date(valued?.date || history[0].date),sum('openInvest'),cashAlreadyValued]);
    }
    return result;
  }
  function movementRows(ops) {
    return ops.map(op=>{
      const source=orig(op);
      const {account,card}=sources(op,false);
      const to=find(s.accounts,op.to),fee=find(s.accounts,op.feeAccount),p=find(s.positions,op.position);
      const sourceLabel=account?.name || '';
      const fx=op.type==='transfer' && account?.cur!==to?.cur?L.fx(s,op):null;
      return [date(op.date),types[op.type],label(s.categories,source.category),op.merchant || op.note || p?.name || '',bankName(card?.bank||account?.bank||p?.bank),sourceLabel,card?.name||'',op.amount,L.cur(s,op),op.type==='transfer'?[bankName(account?.bank),sourceLabel].filter(Boolean).join(' · '):'',to?[bankName(to.bank),to.name].filter(Boolean).join(' · '):'',to?(to.cur===account?.cur?op.amount:op.received):null,to?.cur||'',fx?.rate??null,fx?.unit||'',op.fee||null,op.fee?fee?.cur:'',op.fee?fee?.name:'',op.note||'',p?.name||'',op.id,op.original||'',op.original ? date(source.date):null];
    });
  }
  const moveHeader=['Fecha','Tipo','Categoría','Comercio o descripción','Institución','Cuenta','Tarjeta','Importe','Divisa','Origen','Destino','Importe recibido','Divisa recibida','Cotización','Unidad de cotización','Comisión','Divisa comisión','Cuenta comisión','Nota','Inversión','ID operación','ID compra original','Fecha de compra original'];
  function sheets(m,cutoff=lastDate(m)) {
    const ops=opsDuring(m+'-01',cutoff);
    const before=L.snapshot(s,dayBefore(m+'-01')),after=L.snapshot(s,cutoff);
    const partial=m===today().slice(0,7)?'Parcial':'Cerrado';
    const totals=[['Período','Estado','Corte','Generado el','Divisa','Concepto','Detalle','Importe']];
    for (const c of s.currencies) {
      const cur=c.id, f=summary(ops,cur), v=L.metrics(s,cutoff,cur);
      const addLine=(concept,amount,detail='')=>totals.push([m,partial,date(cutoff),date(today()),cur,concept,detail,rounded(amount,cur)]);
      addLine('Ingresos',f.income);addLine('Gastos netos',f.expense);addLine('Diferencia',f.income-f.expense);
      addLine('Disponible',v.available);addLine('Inversiones',v.invested);addLine('Deuda',v.debt);addLine('Patrimonio neto',v.net);
      for (const [cat,total] of f.category) addLine('Gasto por categoría',total,cat);
    }
    return [
      {name:'Resumen mensual',rows:totals},
      {name:'Movimientos',rows:[moveHeader,...movementRows(ops)]},
      {name:'Saldos por cuenta',rows:[['Institución','Cuenta','Divisa','Saldo inicial del mes','Entradas','Salidas','Saldo final','Apertura en el mes','Saldo de apertura'],...accountRows(m,cutoff,ops,before,after)]},
      {name:'Tarjetas',rows:[['Institución','Tarjeta','Tipo','Cuenta vinculada','Divisa','Deuda inicial','Compras','Devoluciones','Pagos','Deuda final','Gasto neto débito','Apertura en el mes','Deuda de apertura'],...cardRows(m,cutoff,ops,before,after)]},
      {name:'Inversiones',rows:[['Institución','Inversión','Divisa','Valor inicial','Aportes','Retiros de capital','Rendimientos cobrados','Rendimientos reinvertidos','Valor al cierre','Última valuación','Apertura en el mes','Rendimiento cobrado ya valuado'],...investmentRows(cutoff,ops,before,after)]}
    ];
  }
  function csv(ops=s.ops.slice().sort((a,b)=>a.date.localeCompare(b.date)),filename='Finanzas_movimientos.csv') {
    function cell(v) {
      if (v instanceof Date) v=fmtDate(iso(v));
      if (typeof v==='number') v=String(v).replace('.',',');
      else if (typeof v==='string' && /^[\s]*[=+@-]/.test(v)) v="'"+v;
      return '"'+String(v??'').replaceAll('"','""')+'"';
    }
    const content=[moveHeader,...movementRows(ops)].map(row=>row.map(cell).join(';')).join('\r\n');
    return download(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}),filename);
  }
  function cardDetail(id,m=month || today().slice(0,7),cur) {
    const c=find(s.cards,id);
    if (!c) return '';
    const cutoff=lastDate(m),ops=opsDuring(m+'-01',cutoff);
    const txs=ops.filter(op=>orig(op).card===id && (!cur||L.cur(s,op)===cur)).reverse();
    const details=txs.length?'<details><summary>Ver operaciones del período ('+txs.length+')</summary>'+txs.map(op=>amountRow(op.merchant || orig(op).merchant || types[op.type],op.amount,L.cur(s,op),[types[op.type],fmtDate(op.date),label(s.accounts,orig(op).account)].filter(Boolean).join(' · '))).join('')+'</details>':'';
    if (c.type==='credit') {
      const a=cardActivity(c,ops);
      return amountRow('Compras',a.purchases,c.cur)+amountRow('Devoluciones',a.refunds,c.cur)+amountRow('Pagos',a.payments,c.cur)+amountRow('Deuda al '+fmtDate(cutoff),L.snapshot(s,cutoff).cards[c.id]||0,c.cur,'Incluye períodos anteriores')+details;
    }
    const relevant=s.accounts.filter(a=>(!cur||a.cur===cur)&&(c.accounts.includes(a.id)||ops.some(op=>orig(op).card===id&&orig(op).account===a.id)));
    return (relevant.map(a=>{
      const v=cardActivity(c,ops,a.id);
      return amountRow(a.name,v.purchases-v.refunds,a.cur,'Compras '+money(v.purchases,a.cur)+' · Devoluciones '+money(v.refunds,a.cur));
    }).join('')||'<p class="sub">Sin compras en esta divisa.</p>')+details;
  }
  function stat(label,value) {return '<div class="stat"><span class="stat-label">'+esc(label)+'</span><strong class="stat-value">'+esc(value)+'</strong></div>';}
  function renderSummary() {
    month ||= today().slice(0,7);
    if (!find(s.currencies,currency)) currency=s.currencies.find(c=>c.id==='ARS')?.id || s.currencies[0].id;
    const cutoff=lastDate(month),ops=opsDuring(month+'-01',cutoff);
    const f=summary(ops,currency), cmp=compare(month,currency,cutoff,ops);
    const cards=s.cards.filter(c=>c.type==='credit'?c.cur===currency:c.accounts.some(id=>find(s.accounts,id)?.cur===currency)||ops.some(op=>orig(op).card===c.id&&L.cur(s,op)===currency));
    if (!find(cards,selectedCard)) selectedCard=cards[0]?.id;
    const groups={category:'Categoría',bank:'Institución',account:'Cuenta',method:'Medio de pago'};
    return '<div class="page-head"><div><h1>Resumen mensual</h1><p class="sub">'+(month===today().slice(0,7)?'Parcial':'Cierre')+' al '+fmtDate(cutoff)+'</p></div><button class="btn primary" id="export-xlsx">Exportar '+monthLabel(month)+' a Excel</button></div>'+
      '<div class="report-controls" style="display:flex;gap:12px;flex-wrap:wrap;margin:16px 0"><label>Mes<input id="report-month" type="month" max="'+today().slice(0,7)+'" value="'+month+'"></label><label>Divisa<select id="report-currency">'+options(s.currencies.map(c=>[c.id,c.id]),currency)+'</select></label></div>'+
      '<div class="stats">'+stat('Ingresos',money(f.income,currency))+stat('Gastos netos',money(f.expense,currency))+stat('Diferencia',money(f.income-f.expense,currency))+'</div>'+
      '<div class="dashboard-grid"><section class="panel"><div class="panel-head"><h2>Gasto acumulado</h2></div>'+chart(cmp,currency)+'<p class="sub">Línea continua · '+esc(monthLabel(month))+(cmp.prior.length?' &nbsp; / &nbsp; Línea punteada · mes anterior':'')+'</p><p>'+esc(cmp.text)+'</p></section>'+
      '<section class="panel"><div class="panel-head"><h2>Gastos por '+groups[group].toLowerCase()+'</h2></div><label>Agrupar por<select id="report-group">'+options(Object.entries(groups),group)+'</select></label>'+(rows(f[group],currency)||'<p class="sub">Sin gastos en el período.</p>')+'</section>'+
      '<section class="panel"><div class="panel-head"><h2>Actividad de inversiones</h2></div>'+amountRow('Aportes propios',f.invest,currency)+amountRow('Retiros de capital',f.withdraw,currency)+amountRow('Rendimientos cobrados',f.yieldCash,currency,money(f.cashIncome,currency)+' incluidos en ingresos')+amountRow('Rendimientos reinvertidos',f.yieldReinvest,currency)+'</section>'+
      '<section class="panel"><div class="panel-head"><h2>Detalle por tarjeta</h2></div>'+(cards.length?'<label>Tarjeta<select id="report-card">'+options(cards.map(c=>[c.id,c.name]),selectedCard)+'</select></label>'+cardDetail(selectedCard,month,currency):'<p class="sub">Sin tarjetas en esta divisa.</p>')+'</section></div>'+
      '<p><button class="btn secondary" id="export-csv">Exportar todos los movimientos a CSV</button></p>';
  }
  function bind() {
    const el=id=>document.getElementById(id);
    if (!el('report-month')) return;
    el('report-month').onchange=e=>{if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)&&e.target.value<=today().slice(0,7)) month=e.target.value; render();};
    el('report-currency').onchange=e=>{currency=e.target.value;render();};
    el('report-group').onchange=e=>{group=e.target.value;render();};
    if (el('report-card')) el('report-card').onchange=e=>{selectedCard=e.target.value;render();};
    el('export-xlsx').onclick=()=>download(makeXlsx(sheets(month)),'Finanzas_'+month+'.xlsx');
    el('export-csv').onclick=()=>csv();
  }
  return {render:renderSummary,bind,sheets,csv,cardDetail};
})();
