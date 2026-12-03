// Importación personal de Tricount. El archivo se procesa en el dispositivo.
const Tricount = (() => {
  const months = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const categoryIds = {'Supermercado':'supermarket','Transporte':'transport','Compras':'shopping','Bares y Restaurantes':'dining','Alojamiento':'housing','Alquiler y Cargos':'housing','Servicios 🛜':'utilities','Asistencia sanitaria':'health'};
  const format = 'Saldo.Tricount.1';
  function parseCSV(input) {
    const text=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    const rows=[]; let row=[],value='',quoted=false;
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if(c==='"') {
        if(quoted && text[i+1]==='"'){value+='"';i++}else quoted=!quoted;
      }else if(!quoted && (c===','||c==='\n')){
        row.push(value);value='';if(c==='\n'){rows.push(row);row=[]}
      }else value+=c;
    }
    if(quoted)throw Error('El CSV tiene una comilla sin cerrar.');
    if(row.length||value)rows.push([...row,value]);
    return rows;
  }
  function convert(input) {
    const [header,...body]=parseCSV(input);
    if(!header?.includes('Tipo de transacción')||!header.includes('Fecha y hora'))throw Error('Elegí el CSV original de Tricount en español o el JSON preparado para importar.');
    const footer=body.at(-1)?.[0]?.match(/^tricount (.+) - Exportado el (.+)$/i);
    const group=footer?.[1]||'Tricount';
    const rows=[];let total=null;
    for(const [i,cells] of body.entries()){
      if(cells.every(c=>!c.trim())||(footer && i===body.length-1))continue;
      if(cells.length!==header.length)throw Error('Cantidad de columnas inesperada en la fila '+(i+2)+'.');
      const raw=Object.fromEntries(header.map((k,j)=>[k,cells[j]]));
      if(raw['Título']==='Total' && !raw['Tipo de transacción']){total=raw;continue}
      rows.push(raw);
    }
    return {format,group,rows,total,exported:footer?.[2]||''};
  }
  function isoDate(time) {
    const m=/^(\d{1,2}) de ([a-z]+) de (\d{4}) (\d{2}):(\d{2})$/i.exec(time);
    if(!m||!months.includes(m[2].toLowerCase()))throw Error('Fecha de Tricount desconocida: '+time);
    return [m[3],String(months.indexOf(m[2].toLowerCase())+1).padStart(2,'0'),m[1].padStart(2,'0')].join('-');
  }
  function cents(value){if(typeof value!=='string'||!/^[-+]?\d+(\.\d{1,2})?$/.test(value))throw Error('Importe inválido en el archivo.');return Math.round(Number(value)*100)}
  async function fingerprint(fields){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(fields)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}
  async function prepare(doc){
    if(doc.format!==format||typeof doc.group!=='string'||!Array.isArray(doc.rows)||!doc.rows.length)throw Error('El archivo no contiene una importación de Tricount válida.');
    const occurrences=new Map(),result=[];let sum=0;
    for(const raw of doc.rows){
      const type={Gasto:'expense',Ingreso:'income'}[raw['Tipo de transacción']];
      if(!type)throw Error('Tipo pendiente de interpretar: '+raw['Tipo de transacción']);
      const personal=Object.keys(raw).filter(k=>k.startsWith('Afecta a '));
      const original=cents(raw['Importe']),payer=raw['Pagado por'];
      if(personal.length!==1 || personal[0]!=='Afecta a '+payer || cents(raw[personal[0]])!==-original || cents(raw['Ha sido pagado por '+payer])!==original)throw Error('Este archivo contiene repartos entre personas. Revisá la atribución antes de importarlo.');
      const cur=raw['Divisa'];if(!/^[A-Z]{3}$/.test(cur)||!original)throw Error('Moneda o importe no válido.');
      const title=raw['Título'],cat=raw['Categoría']||'Sin categoría',time=raw['Fecha y hora'];
      const key=await fingerprint([doc.group,time,title,original,cur,type,cat,payer]);const seq=(occurrences.get(key)||0)+1;occurrences.set(key,seq);
      const review=/ahorros|transferencia|efectivo/i.test(title);
      const alternate=Object.keys(raw).find(k=>k.startsWith('Importe en divisa por defecto'));
      if(alternate)sum+=cents(raw[alternate]);
      result.push({id:'tc-'+key+'-'+seq,date:isoDate(time),merchant:title,amount:Math.abs(original)/100,type,cur,cat,review,raw});
    }
    if(doc.total){const k=Object.keys(doc.total).find(k=>k.startsWith('Importe en divisa por defecto'));if(k&&cents(doc.total[k])!==sum)throw Error('El total de control de Tricount difiere de la suma de sus filas.')}
    return result;
  }
  function addRecord(arr,object){if(!arr.some(x=>x.id===object.id))arr.push(object)}
  function merge(d,rows,group){
    const known=new Set(d.ops.map(o=>o.id));let added=0;
    for(const row of rows){
      if(known.has(row.id))continue;
      if(!d.currencies.some(c=>c.id===row.cur))throw Error('Agregá la divisa '+row.cur+' en Cuentas antes de importar.');
      const bank='tc-history',account=bank+'-'+row.cur;
      addRecord(d.banks,{id:bank,name:'Historial Tricount',type:'other',country:'',archived:true});
      addRecord(d.accounts,{id:account,name:'Histórico sin medio de pago',bank,cur:row.cur,opening:null,date:null,archived:true});
      const category=categoryIds[row.cat]||'tc-cat-'+encodeURIComponent(row.cat);
      addRecord(d.categories,{id:category,name:row.cat,archived:false});
      d.ops.push({id:row.id,type:row.type,date:row.date,amount:row.amount,merchant:row.merchant,category,account,note:[group,row.cat,row.raw['Fecha y hora'],row.review?'Revisar si fue un movimiento entre cuentas propias.':''].filter(Boolean).join(' · '),tricount:{group,original:row.raw,historyAccount:account}});
      known.add(row.id);added++;
    }
    return added;
  }
  async function select(file){
    if(!file)return;
    try{
      const contents=(await file.text()).replace(/^\uFEFF/,'');
      const doc=contents.trimStart().startsWith('{')?JSON.parse(contents):convert(contents);
      const rows=await prepare(doc),draft=structuredClone(s),added=merge(draft,rows,doc.group);L.validate(draft);
      const sums=new Map();for(const r of rows){const key=r.cur+' '+(r.type==='income'?'ingresos':'gastos');sums.set(key,(sums.get(key)||0)+Math.round(r.amount*100))}
      modal('Importar movimientos de Tricount','<p>'+esc(doc.group)+' · '+rows.length+' movimientos. Se agregarán <strong>'+added+'</strong> y se omitirán '+(rows.length-added)+' ya importados.</p><ul>'+[...sums].map(([k,v])=>'<li>'+esc(k)+': '+esc(money(v/100,k.split(' ')[0]))+'</li>').join('')+'</ul><p>Se incorporan al historial y a los resúmenes. Los saldos de tus cuentas se conservan porque el archivo no identifica el medio de pago.</p><div class="actions"><button class="btn secondary" data-cancel>Cancelar</button><button class="btn primary" data-ok '+(added?'':'disabled')+'>Confirmar importación</button></div>',box=>{
        box.querySelector('[data-cancel]').onclick=closeModal;
        const ok=box.querySelector('[data-ok]');ok.onclick=async()=>{ok.disabled=true;try{let count;await commit(d=>{count=merge(d,rows,doc.group)});closeModal();modal('Importación completada','<p>'+count+' movimientos agregados.</p>')}catch(err){showError(err);ok.disabled=false}};
      });
    }catch(err){showError(err)}
  }
  return {convert,prepare,merge,select};
})();
