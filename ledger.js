/* Motor contable. Cada operación se conserva una vez; sus asientos se derivan al leerla. */
(() => {
  "use strict";
  const collections = ["banks", "currencies", "accounts", "cards", "categories", "positions", "ops", "rates"];
  const types = new Set(["expense", "income", "refund", "payment", "transfer", "invest", "openInvest", "value", "withdraw", "yieldCash", "yieldReinvest"]);
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  };
  function seed() {
    const banks = [
      ["boa","Bank of America","US","bank"], ["santander","Santander Argentina","AR","bank"],
      ["mp","Mercado Pago","AR","wallet"], ["cash","Efectivo","","cash"]
    ].map(([id,name,country,type]) => ({id,name,country,type,archived:false}));
    const accounts = [
      ["boa-usd","Cuenta en dólares","boa","USD"], ["santander-ars","Cuenta en pesos","santander","ARS"],
      ["santander-usd","Cuenta en dólares","santander","USD"], ["mp-ars","Billetera","mp","ARS"],
      ["cash-ars","Efectivo en pesos","cash","ARS"], ["cash-usd","Efectivo en dólares","cash","USD"]
    ].map(([id,name,bank,cur]) => ({id,name,bank,cur,opening:null,date:"",archived:false}));
    const cards = [
      ["boa-debit","Débito Bank of America","boa","debit","USD",["boa-usd"]],
      ["boa-credit","Crédito Bank of America","boa","credit","USD",[]],
      ["santander-debit","Débito Santander","santander","debit",null,["santander-ars","santander-usd"]]
    ].map(([id,name,bank,type,cur,accounts]) => ({id,name,bank,type,cur,accounts,network:"",last4:"",opening:null,date:"",archived:false}));
    const categories = [
      ["supermarket","Supermercado"],["dining","Comidas afuera"],["housing","Vivienda"],
      ["utilities","Servicios"],["transport","Transporte"],["health","Salud"],["sport","Deporte"],
      ["shopping","Compras"],["travel","Viajes"],["subscriptions","Suscripciones"],["fee","Comisiones"]
    ].map(([id,name])=>({id,name,archived:false}));
    const currencies = [
      {id:"ARS",name:"Peso argentino",symbol:"$",decimals:2,archived:false},
      {id:"USD",name:"Dólar estadounidense",symbol:"US$",decimals:2,archived:false}
    ];
    return {version:1,banks,currencies,accounts,cards,categories,positions:[],ops:[],rates:[]};
  }
  const lookup = (s, list, id) => s[list].find(item => item.id === id);
  function source(s,o) {
    return o.type === "refund" ? lookup(s,"ops",o.original) : o;
  }
  function cur(s,o) {
    const x = source(s,o);
    if (!x) return undefined;
    if (["invest","openInvest","value","withdraw","yieldCash","yieldReinvest"].includes(x.type)) return lookup(s,"positions",x.position)?.cur;
    const card = x.card && lookup(s,"cards",x.card);
    if (["expense","payment"].includes(x.type) && card?.type === "credit") return card.cur;
    return lookup(s,"accounts",x.account)?.cur;
  }
  function entries(s,o) {
    const x = source(s,o);
    // Una importación histórica carece de cuenta de pago confirmada.
    if(x?.tricount?.historyAccount && x.account===x.tricount.historyAccount && !x.card)return [];
    const out = [];
    const account = (id,delta) => out.push({kind:"account",id,delta});
    const card = (id,delta) => out.push({kind:"card",id,delta});
    const position = delta => out.push({kind:"position",id:o.position,delta});
    const n = o.amount;
    switch (o.type) {
      case "expense": case "refund": {
        if (!x) break;
        const charge = o.type === "expense" ? n : -n;
        if (lookup(s,"cards",x.card)?.type === "credit") card(x.card,charge);
        else account(x.account,-charge);
        break;
      }
      case "income": account(o.account,n); break;
      case "payment": account(o.account,-n); card(o.card,-n); break;
      case "transfer": {
        const oneCurrency = cur(s,o) === lookup(s,"accounts",o.to)?.cur;
        account(o.account,-n);
        account(o.to,oneCurrency ? n : o.received);
        if (o.fee) account(o.feeAccount,-o.fee);
        break;
      }
      case "openInvest": position(n); break;
      case "invest": account(o.account,-n); position(n); break;
      case "withdraw": account(o.account,n); position(-n); break;
      case "yieldCash": account(o.account,n); if (o.booked) position(-n); break;
      case "yieldReinvest": if (!o.booked) position(n); break;
      case "value": out.push({kind:"position",id:o.position,delta:0,absolute:n}); break;
    }
    return out;
  }
  function flow(s,o) {
    const result = {cur:cur(s,o),income:0,expense:0,category:null};
    if (o.type === "expense" || o.type === "refund") {
      result.expense = o.type === "expense" ? o.amount : -o.amount;
      result.category = source(s,o)?.category;
    } else if (o.type === "income" || o.type === "yieldCash") {
      result.income = o.amount;
    } else if (o.type === "transfer" && o.fee) {
      result.cur = lookup(s,"accounts",o.feeAccount)?.cur;
      result.expense = o.fee;
      result.category = "fee";
    }
    return result;
  }
  function fx(s,o) {
    const a = lookup(s,"accounts",o.account)?.cur, b = lookup(s,"accounts",o.to)?.cur;
    if (!a || !b || a === b || !o.amount || !o.received) return {rate:null,unit:""};
    const invert = a === "ARS" && b === "USD";
    return {rate:invert ? o.amount/o.received : o.received/o.amount,unit:invert ? "ARS por USD" : b+" por "+a};
  }
  function ascending(ops) {
    return [...ops].sort((a,b) => a.date.localeCompare(b.date));
  }
  function initial(s,cut) {
    const state = {};
    for (const list of ["accounts","cards","positions"]) {
      state[list] = Object.create(null);
      for (const x of s[list]) state[list][x.id] = list !== "positions" && x.opening != null && x.date <= cut ? x.opening : 0;
    }
    return state;
  }
  function round(s,id,v) {
    const scale = 10 ** (lookup(s,"currencies",id)?.decimals ?? 2);
    return Math.round(v*scale)/scale;
  }
  function apply(s,balances,o) {
    for (const e of entries(s,o)) {
      const list = e.kind+"s";
      const row = lookup(s,list,e.id);
      const balance = e.absolute ?? balances[list][e.id]+e.delta;
      balances[list][e.id] = round(s,row.cur,balance);
    }
  }
  function snapshot(s,cut=today()) {
    const result = initial(s,cut);
    for (const o of ascending(s.ops.filter(o=>o.date<=cut))) apply(s,result,o);
    return result;
  }
  function metrics(s,cut,currency) {
    const balances = snapshot(s,cut);
    const total = list => round(s,currency,s[list].filter(x=>x.cur===currency).reduce((sum,x)=>sum+balances[list][x.id],0));
    const available = total("accounts"), invested = total("positions"), debt = total("cards");
    const q=s.sharedSummary?.sharedDebt; const personalDebt=q && q.currency===currency && q.date<=cut && Number.isFinite(q.amount) ? q.amount : 0;
    return {available,invested,debt,personalDebt,net:round(s,currency,available+invested-debt-personalDebt)};
  }
  function ensure(ok,message) { if (!ok) throw new Error(message); }
  function validDate(value) {
    if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value+"T00:00:00Z");
    return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10)===value;
  }
  function validate(s) {
    ensure(s && s.version===1,"La versión del respaldo es incompatible.");
    const indexes = {};
    for (const key of collections) {
      ensure(Array.isArray(s[key]),"Falta una colección de datos: "+key+".");
      indexes[key] = new Map();
      for (const x of s[key]) {
        ensure(x && typeof x.id==="string" && x.id.trim() && !["constructor","__proto__","prototype"].includes(x.id),"Hay un identificador inválido.");
        ensure(!indexes[key].has(x.id),"Hay un identificador duplicado: "+x.id+".");
        indexes[key].set(x.id,x);
        if (key!=="ops" && key!=="rates") ensure(typeof x.name==="string" && x.name.trim(),"Completá el nombre.");
      }
    }
    ensure(s.currencies.some(c=>!c.archived),"Conservá al menos una divisa activa.");
    function ref(list,id,label) {
      const x = indexes[list].get(id);
      ensure(x,"Falta el vínculo con "+label+".");
      return x;
    }
    const currency = id => ref("currencies",id,"la divisa");
    function money(n,code,allowZero=false,signed=false) {
      const d = currency(code).decimals;
      ensure(typeof n==="number" && Number.isFinite(n) && (signed || (allowZero ? n>=0 : n>0)),"Revisá el importe en "+code+".");
      const units = n*10**d;
      ensure(Number.isSafeInteger(Math.round(units)) && Number(n.toFixed(d))===n,"El importe supera la precisión de "+code+".");
    }
    for (const x of s.currencies) {
      ensure(/^[A-Z][A-Z0-9]{1,11}$/.test(x.id),"Usá un código de divisa en mayúsculas.");
      ensure(Number.isInteger(x.decimals) && x.decimals>=0 && x.decimals<=8,"Revisá los decimales de la divisa.");
      ensure(typeof x.symbol==="string","Falta el símbolo de la divisa.");
    }
    for (const x of [...s.accounts,...s.cards,...s.positions]) {
      ref("banks",x.bank,"la institución");
      if (x.type!=="debit" || x.cur) currency(x.cur);
    }
    for (const x of s.cards) {
      ensure(x.type==="debit" || x.type==="credit","Revisá el tipo de tarjeta.");
      ensure(!x.last4 || /^\d{4}$/.test(x.last4),"Ingresá solo los últimos cuatro dígitos.");
      ensure(Array.isArray(x.accounts),"Revisá las cuentas vinculadas a la tarjeta.");
      for (const id of x.accounts) ref("accounts",id,"la cuenta de débito");
      if (x.type==="debit") ensure(x.opening==null || x.opening===0,"La tarjeta de débito usa el saldo de su cuenta.");
    }
    for (const x of [...s.accounts,...s.cards.filter(x=>x.type==="credit")]) {
      if (x.opening!=null) {
        ensure(validDate(x.date),"Elegí una fecha de apertura válida.");
        money(x.opening,x.cur,true,true);
      }
    }
    for (const x of s.positions) if (x.cost!=null) money(x.cost,x.cur,true);
    for (const x of s.rates) {
      currency(x.from); currency(x.to);
      ensure(x.from!==x.to && validDate(x.date) && Number.isFinite(x.rate) && x.rate>0,"Revisá la cotización y su fecha.");
    }
    const refunded = new Map(), opened = new Set();
    const balances = initial(s,"9999-12-31");
    const seen = new Set();
    for (const o of ascending(s.ops)) {
      ensure(types.has(o.type) && validDate(o.date),"La operación tiene una fecha o un tipo inválido.");
      const account = id => {
        const a = ref("accounts",id,"la cuenta");
        ensure(a.opening==null || a.date<=o.date,"La operación es anterior a la apertura de "+a.name+".");
        return a;
      };
      const card = () => {
        const c = ref("cards",o.card,"la tarjeta");
        ensure(c.opening==null || !c.date || c.date<=o.date,"La operación es anterior a la apertura de la tarjeta.");
        return c;
      };
      const same = (a,b) => ensure(a===b,"Las divisas deben coincidir.");
      if (o.type==="expense") {
        ref("categories",o.category,"la categoría");
        const c = o.card ? card() : null;
        if (c?.type!=="credit") {
          account(o.account);
          if (c) ensure(c.accounts.includes(o.account),"La cuenta no está vinculada a esta tarjeta de débito.");
        }
      } else if (o.type==="refund") {
        const purchase = ref("ops",o.original,"la compra original");
        ensure(purchase.type==="expense" && seen.has(purchase.id),"La devolución debe ser posterior a la compra.");
        const sum = round(s,cur(s,purchase),(refunded.get(purchase.id)??0)+o.amount);
        ensure(sum<=purchase.amount,"La devolución supera el importe pendiente de devolver.");
        refunded.set(purchase.id,sum);
      } else if (o.type==="income") account(o.account);
      else if (o.type==="payment") {
        const c = card();
        ensure(c.type==="credit","Elegí una tarjeta de crédito.");
        same(c.cur,account(o.account).cur);
      } else if (o.type==="transfer") {
        const a = account(o.account), b = account(o.to);
        ensure(a.id!==b.id,"Elegí dos cuentas distintas.");
        if (a.cur!==b.cur) money(o.received,b.cur);
        else ensure(o.received==null || o.received===0 || o.received===o.amount,"Revisá el importe recibido.");
        if (o.fee!=null && o.fee!==0) money(o.fee,account(o.feeAccount).cur);
      } else {
        const p = ref("positions",o.position,"la inversión");
        if (["invest","withdraw","yieldCash"].includes(o.type)) same(account(o.account).cur,p.cur);
        if (o.type==="openInvest") ensure(!opened.has(p.id),"La apertura debe ser la primera operación de la inversión.");
        opened.add(p.id);
      }
      money(o.amount,cur(s,o),["value","openInvest"].includes(o.type));
      apply(s,balances,o);
      if (o.position) ensure(balances.positions[o.position]>=0,"El retiro excede el valor de la inversión a esa fecha.");
      seen.add(o.id);
    }
    return true;
  }
  globalThis.L = Object.freeze({seed,snapshot,metrics,entries,flow,cur,fx,validate});
})();
