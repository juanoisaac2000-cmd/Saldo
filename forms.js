/* Formularios de carga. Una intención de guardado produce una sola operación. */
(() => {
  'use strict';
  const labels = {
    expense:'Gasto', income:'Ingreso', refund:'Devolución', payment:'Pago de tarjeta', transfer:'Mover plata',
    invest:'Invertir desde una cuenta', openInvest:'Registrar una inversión que ya tenía',
    value:'Actualizar valuación', withdraw:'Retirar capital', yieldCash:'Cobrar rendimiento',
    yieldReinvest:'Reinvertir rendimiento'
  };
  const regular = ['expense','income','refund','payment','transfer'];
  const actions = ['invest','value','withdraw','yieldCash','yieldReinvest'];
  const instruments = ['Plazo fijo','Fondo común de inversión','Acciones','Bonos','ETF','Otro'];
  const by = (group,id) => s[group].find(x => x.id===id);
  const opts = (group,current) => s[group].filter(x => !x.archived || x.id===current);
  const safe = value => esc(String(value ?? ''));
  const attr = (name,value) => ' '+name+'="'+safe(value)+'"';
  const option = (id,label,current) => '<option'+attr('value',id)+(id===current?' selected':'')+'>'+safe(label)+'</option>';
  const row = (label,control) => '<label class="field"><span>'+safe(label)+'</span>'+control+'</label>';
  const select = (name,items,current,placeholder) => '<select required'+attr('name',name)+'>'+(placeholder?option('',placeholder,current):'')+items.map(([id,label])=>option(id,label,current)).join('')+'</select>';
  const input = (name,value,extra='') => '<input'+attr('name',name)+attr('value',value)+extra+'>';
  const numeric = (name,value,required=true) => input(name,value,' type="text" inputmode="decimal" autocomplete="off" placeholder="0,00"'+(required?' required':''));
  const addLink = (group,label) => '<button class="btn secondary" type="button"'+attr('data-create',group)+'>'+safe(label)+'</button>';
  const printable = value => value==null?'':String(value).replace('.',',');
  function number(text) {
    let t=String(text??'').trim().replace(/\s/g,'');
    if (!t) return null;
    if (t.includes(',')) {
      if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(t)) return NaN;
      t=t.replace(/\./g,'').replace(',','.');
    } else if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(t)) t=t.replace(/\./g,'');
    return /^\d+(?:\.\d+)?$/.test(t)?Number(t):NaN;
  }
  function amountOf(text,label,zero=false) {
    const n=number(text);
    if(n==null || !Number.isFinite(n) || (zero?n<0:n<=0)) throw Error('Revisá '+label+'.');
    return n;
  }
  function accountLabel(a,balances) {
    const bank=by('banks',a.bank)?.name;
    const parts=[bank, a.name].filter((v,i,all)=> v && all.indexOf(v)===i);
    parts.push(a.cur);
    if (balances) parts.push(money(balances.accounts[a.id]??0,a.cur)+(a.opening==null?' · apertura pendiente':''));
    return parts.join(' · ');
  }
  function media(current) {
    const list=[];
    for(const card of s.cards) {
      if(card.archived && !current?.startsWith('c:'+card.id) && !current?.startsWith('d:'+card.id+':')) continue;
      const bank=by('banks',card.bank)?.name||'';
      const kind=card.type==='debit'?'Débito':'Crédito';
      const alias=card.name||bank;
      const label=alias.toLocaleLowerCase('es').startsWith(kind.toLocaleLowerCase('es'))?alias:kind+' '+alias;
      const extra=card.last4?' · '+card.last4:'';
      if(card.type==='credit') list.push(['c:'+card.id,label+' · '+card.cur+extra]);
      else for(const aid of card.accounts||[]) {
        const a=by('accounts',aid), key='d:'+card.id+':'+aid;
        if(!a || (a.archived && current!==key)) continue;
        const same=(card.accounts||[]).filter(id=>by('accounts',id)?.cur===a.cur).length>1;
        list.push([key,label+' · '+a.cur+(same?' · '+a.name:'')+extra]);
      }
    }
    for(const a of opts('accounts',(current||'').replace(/^a:/,''))) list.push(['a:'+a.id,accountLabel(a)]);
    return list;
  }
  function methodFields(method) {
    const [mode,id,aid]=String(method||'').split(':');
    if(mode==='c') return {card:id};
    if(mode==='d') return {card:id,account:aid};
    if(mode==='a') return {account:id};
    return {};
  }
  function methodFor(op) {
    return op.card ? (by('cards',op.card)?.type==='credit'?'c:'+op.card:'d:'+op.card+':'+op.account) : (op.account?'a:'+op.account:'');
  }
  function start(original,positionId,requested,investment) {
    const editing=!!original;
    const newPosition=investment && !original && !positionId;
    const initial=original||{};
    const pos=by('positions',positionId||initial.position);
    const opId=initial.id||uid(), pid=pos?.id||(newPosition?uid():null);
    const d={type:initial.type||requested||(investment?'invest':'expense'),date:initial.date||today(),amount:printable(initial.amount),
      method:initial.type==='expense'?methodFor(initial):'',category:initial.category||'',
      account:initial.account||'',to:initial.to||'',card:initial.card||'',original:initial.original||'',
      received:printable(initial.received),fee:printable(initial.fee||null),feeAccount:initial.feeAccount||'',
      merchant:initial.merchant||'',note:initial.note||'',booked:!!initial.booked,pcost:printable(pos?.cost),
      pname:pos?.name||'',pbank:pos?.bank||'',pcur:pos?.cur||'',ptype:pos?.type||instruments[0]};
    const title=editing?'Editar operación':investment?(newPosition?'Nueva inversión':pos?.name||'Inversión'):'Nuevo movimiento';
    modal(title,'<form class="op-form"></form>',dialog=>{
      const form=dialog.querySelector('form.op-form');
      let busy=false, feeAccountChosen=!!initial.feeAccount;
      function read() {
        for (const field of form.elements) {
          if (!field.name) continue;
          d[field.name]=field.type==='checkbox'?field.checked:field.value;
        }
      }
      function pick(key,options) {
        if(!options.some(([id])=>id===d[key])) d[key]=options[0]?.[0]||'';
      }
      function paint() {
        const type=d.type;
        let html='',cur='';
        const base={...s,ops:s.ops.filter(o=>o.id!==opId)};
        const balances=L.snapshot(base,d.date||today());
        let types=regular;
        if(investment) types=newPosition?['invest','openInvest']:editing?[initial.type]:actions;
        html+=row('Operación',select('type',types.map(x=>[x,labels[x]]),type));
        const accounts=s.accounts.filter(a=>!a.archived || (editing && [initial.account,initial.to,initial.feeAccount].includes(a.id)));
        const accountOptions=(code,withBalance,exclude)=>accounts.filter(a=>(!code||a.cur===code)&&a.id!==exclude).map(a=>[a.id,accountLabel(a,withBalance?balances:null)]);
        const accountSelect=(key,label,list)=>{
          pick(key,list);
          return row(label,select(key,list,d[key],list.length?null:'Agregá una cuenta compatible'));
        };
        const typeDate=()=>row('Fecha',input('date',d.date,' type="date" required'));
        if (investment) {
          if (newPosition) {
            const banks=opts('banks',d.pbank).map(b=>[b.id,b.name]), currencies=opts('currencies',d.pcur).map(c=>[c.id,c.id+' · '+c.name]);
            pick('pbank',banks);pick('pcur',currencies);
            html+=row('Nombre de la inversión',input('pname',d.pname,' maxlength="100" required'))+
              row('Institución',select('pbank',banks,d.pbank))+row('Tipo de inversión',select('ptype',instruments.map(x=>[x,x]),d.ptype))+
              row('Moneda',select('pcur',currencies,d.pcur));
          }
          cur=pos?.cur||d.pcur;
          const label={invest:'Aporte',openInvest:'Valor de apertura',value:'Nueva valuación total',withdraw:'Importe del retiro',yieldReinvest:'Rendimiento reinvertido',yieldCash:'Rendimiento cobrado'}[type];
          html+=row(label+' · '+cur,numeric('amount',d.amount));
          if (type==='openInvest') html+=row('Costo original · '+cur+' (opcional)',numeric('pcost',d.pcost,false));
          if (['invest','withdraw','yieldCash'].includes(type)) html+=accountSelect('account',type==='invest'?'Cuenta de origen':'Cuenta donde se acredita',accountOptions(cur,true));
          if (type==='yieldCash' || type==='yieldReinvest') html+='<label class="check"><input type="checkbox" name="booked"'+(d.booked?' checked':'')+'> Este rendimiento ya está incluido en la valuación</label>';
          html+=typeDate();
        } else if(type==='expense') {
          const list=media(d.method);pick('method',list);
          const mf=methodFields(d.method);
          cur=by('accounts',mf.account)?.cur||by('cards',mf.card)?.cur||'';
          const cats=opts('categories',d.category).map(c=>[c.id,c.name]);pick('category',cats);
          html+=row('Importe'+(cur?' · '+cur:''),numeric('amount',d.amount))+row('Categoría',select('category',cats,d.category))+
            row('Con qué pagaste',select('method',list,d.method,list.length?null:'Agregá un medio de pago'))+typeDate()+
            row('Comercio (opcional)',input('merchant',d.merchant,' maxlength="160" autocomplete="off"'));
        } else if(type==='transfer') {
          html+=accountSelect('account','Desde qué cuenta',accountOptions(null,true));
          html+=accountSelect('to','A qué cuenta',accountOptions(null,true,d.account));
          const src=by('accounts',d.account),dst=by('accounts',d.to);
          const exchange=src&&dst&&src.cur!==dst.cur;
          html+=row((exchange?'Cuánto entregaste':'Importe')+' · '+(src?.cur||''),numeric('amount',d.amount));
          if(exchange) html+=row('Cuánto recibiste · '+dst.cur,numeric('received',d.received));
          html+=typeDate()+row('Comisión (opcional)',numeric('fee',d.fee,false));
          if(!feeAccountChosen || !d.feeAccount) d.feeAccount=d.account;
          html+=accountSelect('feeAccount','Cuenta y moneda de la comisión',accountOptions(null,false))+ '<div class="transfer-preview" aria-live="polite"></div>';
        } else if(type==='income') {
          html+=accountSelect('account','Cuenta de destino',accountOptions(null,false));
          cur=by('accounts',d.account)?.cur||'';
          html+=row('Importe · '+cur,numeric('amount',d.amount))+row('Concepto',input('merchant',d.merchant,' required maxlength="160"'))+typeDate();
        } else if(type==='payment') {
          const cards=opts('cards',d.card).filter(c=>c.type==='credit').map(c=>[c.id,c.name+' · '+c.cur+' · deuda '+money(balances.cards[c.id]||0,c.cur)]);
          pick('card',cards);
          cur=by('cards',d.card)?.cur||'';
          html+=row('Tarjeta de crédito',select('card',cards,d.card,cards.length?null:'Agregá una tarjeta de crédito'))+
            accountSelect('account','Cuenta de origen',accountOptions(cur,true))+row('Importe del pago · '+cur,numeric('amount',d.amount))+typeDate();
        } else if(type==='refund') {
          const remaining=o=>o.amount-s.ops.filter(r=>r.type==='refund' && r.original===o.id && r.id!==opId).reduce((n,r)=>n+r.amount,0);
          const purchases=s.ops.filter(o=>o.type==='expense' && (remaining(o)>0 || o.id===initial.original)).sort((a,b)=>b.date.localeCompare(a.date));
          const list=purchases.map(o=>[o.id,fmtDate(o.date)+' · '+(o.merchant || by('categories',o.category)?.name || 'Compra')+' · '+money(o.amount,L.cur(s,o))]);
          pick('original',list);
          const originalOp=by('ops',d.original);
          cur=originalOp?L.cur(s,originalOp):'';
          html+=row('Compra original',select('original',list,d.original,list.length?null:'Sin compras para devolver'));
          if(originalOp) html+='<p class="sub">Disponible para devolver: '+safe(money(remaining(originalOp),cur))+'</p>';
          html+=row('Importe de la devolución · '+cur,numeric('amount',d.amount))+typeDate();
        }
        html+=row('Nota (opcional)',input('note',d.note,' maxlength="500"'));
        const add=[addLink('accounts','Cuenta'),addLink('currencies','Divisa')];
        if(type==='expense') add.push(addLink('cards','Tarjeta'),addLink('categories','Categoría'));
        if(newPosition) add.push(addLink('banks','Institución'));
        html+='<details class="inline-create"><summary>Agregar un elemento</summary><div class="actions">'+add.join('')+'</div></details>';
        html+='<p role="alert" class="form-error" hidden></p><div class="actions form-actions"><button class="btn primary" type="submit">Guardar</button>'+
          (editing?'<button class="btn secondary danger" type="button" data-remove>Eliminar</button>':'')+'</div>';
        form.innerHTML=html;
        if (type==='transfer') preview();
      }
      function op() {
        const o={id:opId,type:d.type,date:d.date,amount:amountOf(d.amount,'el importe',d.type==='value'||d.type==='openInvest'),note:d.note.trim()};
        if (d.type==='expense') Object.assign(o,methodFields(d.method),{category:d.category,merchant:d.merchant.trim()});
        if (d.type==='income') Object.assign(o,{account:d.account,merchant:d.merchant.trim()});
        if (d.type==='payment') Object.assign(o,{account:d.account,card:d.card});
        if (d.type==='refund') {
          const x=by('ops',d.original); if(!x) throw Error('Elegí una compra original.');
          Object.assign(o,{original:x.id,category:x.category,merchant:x.merchant});
          if(x.account) o.account=x.account;if(x.card) o.card=x.card;
        }
        if (d.type==='transfer') {
          const from=by('accounts',d.account), to=by('accounts',d.to);
          if(!from||!to||from.id===to.id) throw Error('Elegí dos cuentas distintas.');
          Object.assign(o,{account:from.id,to:to.id,received:from.cur===to.cur?o.amount:amountOf(d.received,'el importe recibido')});
          if(d.fee.trim()) {
            o.fee=amountOf(d.fee,'la comisión',true);
            if(o.fee) o.feeAccount=d.feeAccount;
          }
          if(from.cur!==to.cur) {
            const fx=L.fx(s,o);o.rate=fx.rate;o.rateUnit=fx.unit;
          }
        }
        if(investment) {
          o.position=pid;
          if(['invest','withdraw','yieldCash'].includes(d.type)) o.account=d.account;
          if(['yieldCash','yieldReinvest'].includes(d.type)) o.booked=d.booked;
        }
        return o;
      }
      function preview() {
        const target=form.querySelector('.transfer-preview');if(!target) return;
        try {
          const o=op(),temp={...s,ops:s.ops.filter(x=>x.id!==opId).concat(o)};
          const balances=L.snapshot(temp,o.date);
          const a=by('accounts',o.account),b=by('accounts',o.to),f=by('accounts',o.feeAccount);
          const line=(name,val)=>'<div class="row"><span class="row-body">'+safe(name)+'</span><strong class="amount">'+safe(val)+'</strong></div>';
          let h=line(a.cur===b.cur?'Importe transferido':'Importe cambiado',money(o.amount,a.cur));
          if(a.cur!==b.cur) {
            const fx=L.fx(s,o);
            h+=line('Recibís',money(o.received,b.cur))+line('Cotización efectiva',new Intl.NumberFormat('es-AR',{maximumFractionDigits:8}).format(fx.rate)+' '+fx.unit);
          }
          if(f&&o.fee) h+=line('Comisión · '+f.name,money(o.fee,f.cur));
          if(f&&o.fee && f.cur!==a.cur) h+=line('Débito total',money(o.amount,a.cur)+' + '+money(o.fee,f.cur));
          else h+=line('Débito total',money(o.amount+(o.fee||0),a.cur));
          h+='<h3>Saldos resultantes</h3>';
          for(const id of new Set([a.id,b.id,...(f&&o.fee?[f.id]:[])])) {
            const ac=by('accounts',id);
            h+=line(ac.name,money(balances.accounts[id]||0,ac.cur)+(ac.opening==null?' · apertura pendiente':''));
          }
          target.innerHTML='<section class="panel">'+h+'</section>';
        } catch {target.innerHTML='<p class="sub">Completá los importes para ver cómo quedan tus saldos.</p>';}
      }
      function error(err) {
        const notice=form.querySelector('.form-error'); notice.hidden=false; notice.textContent=err.message||String(err);
        notice.scrollIntoView({block:'nearest'});
      }
      form.addEventListener('input',evt=>{
        if(evt.target.tagName==='SELECT') return;
        read();
        if(d.type==='transfer') preview();
      });
      form.addEventListener('change',evt=>{
        const field=evt.target, oldType=d.type;read();
        if(field.name==='feeAccount') feeAccountChosen=true;
        if(field.name==='type' && oldType!==d.type) {
          d.account=initial.account||'';d.to=initial.to||'';d.card=initial.card||'';
        }
        if(['type','pcur','card','original','method','account','to','date','feeAccount'].includes(field.name)) paint();
      });
      form.addEventListener('click',evt=>{
        const btn=evt.target.closest('button'); if(!btn) return;
        if(btn.dataset.create) {
          read();
          const group=btn.dataset.create;
          C.form(group,null,id=>{
            if (group==='accounts') {d.account=id;if(d.type==='expense') d.method='a:'+id;}
            if (group==='categories') d.category=id;
            if (group==='cards') {
              const c=by('cards',id);
              if(c) {d.card=id; d.method=c.type==='credit'?'c:'+id:'d:'+id+':'+c.accounts[0];}
            }
            if (group==='currencies') d.pcur=id;
            if (group==='banks') d.pbank=id;
            paint();
          });
        }
        if(btn.hasAttribute('data-remove')) {
          const linked=s.ops.filter(o=>o.original===opId).length;
          const msg='Se van a recalcular los saldos y los resúmenes afectados.'+(linked?' También se eliminarán las devoluciones vinculadas ('+linked+').':'');
          modal('Confirmar eliminación','<p>'+safe(msg)+'</p><p role="alert" hidden></p><div class="actions"><button type="button" class="btn secondary" data-cancel>Cancelar</button><button type="button" class="btn primary" data-yes>Eliminar operación</button></div>',box=>{
            box.querySelector('[data-cancel]').onclick=closeModal;
            const yes=box.querySelector('[data-yes]');
            yes.onclick=async()=>{
              yes.disabled=true;
              try {await commit(state=>{state.ops=state.ops.filter(x=>x.id!==opId&&x.original!==opId);});closeModal();closeModal();}
              catch(err){const p=box.querySelector('[role=alert]');p.hidden=false;p.textContent=err.message;yes.disabled=false;}
            };
          });
        }
      });
      form.onsubmit=async evt=>{
        evt.preventDefault();if(busy) return;read();busy=true;
        const save=form.querySelector('[type=submit]');save.disabled=true;
        try {
          const o=op(),cost=d.type==='openInvest'&&d.pcost.trim()?amountOf(d.pcost,'el costo original',true):null;
          await commit(state=>{
            if(newPosition) state.positions.push({id:pid,name:d.pname.trim(),type:d.ptype,bank:d.pbank,cur:d.pcur,cost,archived:false});
            else if(d.type==='openInvest') state.positions.find(x=>x.id===pid).cost=cost;
            const i=state.ops.findIndex(x=>x.id===opId);
            if(editing && i<0) throw Error('Esta operación ya se eliminó.');
            if(i>=0 && state.ops[i].tricount)o.tricount=state.ops[i].tricount;
            if(i>=0) state.ops[i]=o;else state.ops.push(o);
            if(d.type==='expense' && editing) for(const r of state.ops.filter(x=>x.original===o.id)) {
              for(const key of ['account','card','category','merchant']) {
                if(o[key]) r[key]=o[key];else delete r[key];
              }
            }
          });
          closeModal();
        } catch(err) {busy=false;save.disabled=false;error(err);}
      };
      paint();
    });
  }
  window.openOp=id=>{
    const record=id?by('ops',id):null;
    start(record,record?.position,null,!!record?.position);
  };
  window.investmentForm=(positionId,type)=>start(null,positionId||null,type||'invest',true);
})();
