import React, { useEffect, useMemo, useState } from "react";

const ENDPOINT = "/api/secto";

const SOURCE_OPTIONS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "phone", label: "Teléfono" },
  { id: "local", label: "Mostrador" },
  { id: "other", label: "Otro" },
  { id: "pedidosya", label: "PedidosYa" },
  { id: "salon", label: "Salón" },
];

const METHOD_OPTIONS = [
  { id: "pickup", label: "Retiro" },
  { id: "delivery", label: "Delivery" },
];

const CATALOG = [
  {
    id: "combos",
    name: "COMBOS",
    items: [
      { id: "c01", name: "Combo individual", price: 440 },
      { id: "c02", name: "Combo pareja", price: 860 },
      { id: "c03", name: "Combo doble", price: 650 },
      { id: "c04", name: "Combo triple", price: 930 },
      { id: "c05", name: "3x2 Phila hot roll", price: 760 },
    ],
  },
  {
    id: "pokes",
    name: "POKES",
    items: [
      { id: "poke-seitan-tonkatsu", name: "Seitan tonkatsu", price: 720 },
      { id: "poke-crispy-protein", name: "Crispy protein", price: 720 },
      { id: "poke-custom", name: "Armá tu poke", price: 690 },
    ],
  },
  {
    id: "rolls",
    name: "ROLLS 10 piezas",
    items: [
      { id: "r01", name: "Mango Roll", price: 350 },
      { id: "r02", name: "Green Roll", price: 350 },
      { id: "r03", name: "Philadelphia Roll", price: 350 },
      { id: "r04", name: "Philadelphia Hot Roll", price: 380 },
      { id: "r05", name: "Sweet Crunch", price: 380 },
      { id: "r06", name: "Tempura Veggie", price: 380 },
      { id: "r07", name: "Spicy carrot", price: 380 },
      { id: "r08", name: "Nori furai", price: 420 },
      { id: "r09", name: "Creamy Tomato", price: 380 },
      { id: "r10", name: "Teriyaki Roll", price: 420 },
    ],
  },
  {
    id: "acompañamientos",
    name: "ACOMPAÑAMIENTOS",
    items: [
      { id: "a01", name: "Gyozas fritas (veganas)", price: 215 },
    ],
  },
  {
    id: "extras",
    name: "EXTRAS",
    items: [
      { id: "e01", name: "Salsa de soja", price: 60 },
      { id: "e03", name: "Wasabi", price: 60 },
      { id: "e04", name: "Gari (Jengibre)", price: 60 },
    ],
  },
  {
    id: "bebidas",
    name: "BEBIDAS",
    items: [
      { id: "b03", name: "Coca Cola 600cc", price: 135 },
      { id: "b02", name: "Coca Cola Zero 600cc", price: 135 },
      { id: "b05", name: "Sprite 600cc", price: 135 },
      { id: "b06", name: "Sprite Zero 600cc", price: 135 },
    ],
  },
];

const dayKey = value => new Intl.DateTimeFormat("sv-SE", {timeZone:"America/Montevideo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
const STORAGE_KEY = "secto_admin_recent_orders";

async function post(payload) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(
      `Respuesta no JSON (HTTP ${res.status}): ${text.slice(0, 200)}`
    );
  }

  if (!res.ok) {
    throw new Error(
      data?.error || `HTTP ${res.status}: ${text.slice(0, 200)}`
    );
  }

  if (data?.ok === false) {
    throw new Error(data?.error || "La API respondió con error");
  }

  return data;
}

function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";

  return new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
    maximumFractionDigits: 0,
  }).format(n);
}

function formatDate(value) {
  if (!value) return "-";

  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  return d.toLocaleString("es-UY", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function safeLoadRecentOrders() {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((o,i) => ({...o, localKey:o.localKey || `legacy-${i}-${o.createdAt || 0}`, stage:o.stage || "histórico"})) : [];
  } catch {
    return [];
  }
}

function OrderSummary({ order }) {
  if (!order) return null;

  const source =
    SOURCE_OPTIONS.find((x) => x.id === order.source)?.label ||
    order.source ||
    "Sin origen";

  const method =
    METHOD_OPTIONS.find((x) => x.id === order.method)?.label ||
    order.method ||
    "-";

  return (
    <div
      style={{
        border: "1px solid #e5e5e5",
        borderRadius: 12,
        padding: 12,
        display: "grid",
        gap: 8,
        background: "#fff",
      }}
    >
      <div
        style={{
          display: "flex",
          gap: 10,
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontWeight: 800 }}>
            {order.customer || order.name || "Sin nombre"}
          </div>
          <div style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>
            {source} · {method}
          </div>
        </div>

        <div style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 800 }}>
            {order.total != null ? formatMoney(order.total) : "-"}
          </div>
          <div style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>
            {order.paid ? "PAGADO" : "A PAGAR"}
          </div>
        </div>
      </div>

      {order.rawText && (
        <div
          style={{
            whiteSpace: "pre-wrap",
            fontSize: 13,
            lineHeight: 1.45,
            background: "#f7f7f7",
            borderRadius: 8,
            padding: 10,
          }}
        >
          {order.rawText}
        </div>
      )}

      <div
        style={{
          fontSize: 12,
          opacity: 0.65,
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 12px",
        }}
      >
        {order.id && <span>ID: {order.id}</span>}
        {order.time && <span>Hora: {order.time}</span>}
        {order.createdAt && <span>Creado: {formatDate(order.createdAt)}</span>}
      </div>
    </div>
  );
}

export default function Admin() {
  const [source, setSource] = useState("local");
  const [view, setView] = useState("pos");
  const [eventMode, setEventMode] = useState(false);
  const [eventPrice, setEventPrice] = useState("380");
  const [day, setDay] = useState(() => dayKey(Date.now()));
  const [now, setNow] = useState(Date.now());
  const [payment, setPayment] = useState("No registrado");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const updateLocal = (key, patch) => setRecentOrders(prev => prev.map(o => o.localKey === key ? {...o, ...patch} : o));
  const [method, setMethod] = useState("pickup");
  const [customer, setCustomer] = useState("");
  const [notes, setNotes] = useState("");
  const [paid, setPaid] = useState(false);
  const [time, setTime] = useState("ASAP");

  const [categoryId, setCategoryId] = useState(CATALOG[0].id);
  const [selectedItemId, setSelectedItemId] = useState(CATALOG[0].items[0].id);
  const [orderItems, setOrderItems] = useState([]);

  const [manualName, setManualName] = useState("");
  const [manualPrice, setManualPrice] = useState("");

  const [status, setStatus] = useState("");
  const [statusType, setStatusType] = useState("");
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);

  const [nextOrder, setNextOrder] = useState(null);
  const [recentOrders, setRecentOrders] = useState(() => safeLoadRecentOrders());

  const sourceLabel = useMemo(
    () => SOURCE_OPTIONS.find((x) => x.id === source)?.label || source,
    [source]
  );

  const selectedCategory = useMemo(
    () => CATALOG.find((cat) => cat.id === categoryId) || CATALOG[0],
    [categoryId]
  );

  const selectedCatalogItem = useMemo(
    () =>
      selectedCategory.items.find((item) => item.id === selectedItemId) ||
      selectedCategory.items[0],
    [selectedCategory, selectedItemId]
  );

  const total = useMemo(
    () =>
      orderItems.reduce(
        (sum, row) => sum + Number(row.price || 0) * Number(row.qty || 0),
        0
      ),
    [orderItems]
  );

  const rawText = useMemo(() => {
    const lines = orderItems.map(
      (row) =>
        `• ${row.name} x${row.qty} — ${formatMoney(row.price * row.qty)}`
    );

    if (notes.trim()) {
      lines.push("", `Notas: ${notes.trim()}`);
    }

    return lines.join("\n");
  }, [orderItems, notes]);

  const canSubmit = orderItems.length > 0 && !sending;

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(recentOrders)
      );
    } catch {
      setMessage("No se pudo guardar el historial local. No cierres esta pestaña.", "error");
    }
  }, [recentOrders]);

  const setMessage = (message, type = "") => {
    setStatus(message);
    setStatusType(type);
  };

  const addItem = (item) => {
    if (!item) return;

    setOrderItems((prev) => {
      const found = prev.find((row) => row.id === item.id);

      if (found) {
        return prev.map((row) =>
          row.id === item.id
            ? { ...row, qty: row.qty + 1 }
            : row
        );
      }

      return [...prev, { ...item, qty: 1 }];
    });
  };

  const changeQty = (id, delta) => {
    setOrderItems((prev) =>
      prev
        .map((row) =>
          row.id === id
            ? { ...row, qty: Math.max(0, row.qty + delta) }
            : row
        )
        .filter((row) => row.qty > 0)
    );
  };

  const removeItem = (id) => {
    setOrderItems((prev) => prev.filter((row) => row.id !== id));
  };

  const addManualItem = () => {
    const price = Number(manualPrice);

    if (!manualName.trim() || !manualPrice.trim() || !Number.isFinite(price) || price < 0) {
      setMessage("Completá nombre y precio válido del ítem manual.", "error");
      return;
    }

    addItem({
      id: `manual-${Date.now()}`,
      name: manualName.trim(),
      price,
    });

    setManualName("");
    setManualPrice("");
    setMessage("");
  };

  const ping = async () => {
    setChecking(true);
    setMessage("Pingeando…");

    try {
      const r = await post({ action: "ping" });
      setMessage(
        `PING OK\nbuildId: ${r?.buildId || "(sin buildId)"}`,
        "success"
      );
    } catch (e) {
      setMessage("PING ERROR: " + (e?.message || String(e)), "error");
    } finally {
      setChecking(false);
    }
  };

  const peekNext = async () => {
    setChecking(true);
    setMessage("Buscando próximo pedido sin imprimir…");

    try {
      const r = await post({ action: "next_unprinted" });

      if (r?.order?.id) {
        setNextOrder(r.order);
        setMessage(
          `NEXT UNPRINTED OK\nid: ${r.order.id}\nbuildId: ${
            r?.buildId || "(sin buildId)"
          }`,
          "success"
        );
      } else {
        setNextOrder(null);
        setMessage(
          `No hay pedidos pendientes de impresión.\nbuildId: ${
            r?.buildId || "(sin buildId)"
          }`,
          "success"
        );
      }
    } catch (e) {
      setNextOrder(null);
      setMessage("NEXT ERROR: " + (e?.message || String(e)), "error");
    } finally {
      setChecking(false);
    }
  };

  const submit = async () => {
    if (!canSubmit) return;

    setSending(true);
    setMessage("Guardando pedido…");

    const createdAt = Date.now();

    const order = {
      source,
      customer: customer.trim() || sourceLabel,
      rawText,
      total,
      paid,
      method,
      time: time.trim() || "ASAP",
      createdAt,
      manual: true,

      // Datos extra útiles para el Admin / futuras mejoras.
      // El backend actual puede ignorarlos sin afectar rawText/total.
      items: orderItems.map((row) => ({
        id: row.id,
        name: row.name,
        price: row.price,
        qty: row.qty,
      })),
      notes: notes.trim(),
      payment,
    };

    try {
      const r = await post({
        action: "new_order",
        order,
      });

      const id =
        r?.id ||
        r?.orderId ||
        r?.order?.id ||
        "(sin id)";

      const savedOrder = {
        ...order,
        localKey: `local-${createdAt}-${Math.random().toString(36).slice(2)}`,
        stage: "pendiente",
        payment,
        id,
        wroteRow: r?.wroteRow,
        buildId: r?.buildId,
      };

      setRecentOrders((prev) => [savedOrder, ...prev]);

      setMessage(
        `PEDIDO CREADO\nid: ${id} | total: ${formatMoney(total)} | wroteRow: ${
          r?.wroteRow ?? "(sin wroteRow)"
        } | buildId: ${r?.buildId || "(sin buildId)"}`,
        "success"
      );

      // Conservamos origen y entrega para cargar pedidos seguidos.
      setCustomer("");
      setNotes("");
      setPaid(false);
      setPayment("No registrado");
      setTime("ASAP");
      setOrderItems([]);
    } catch (e) {
      setMessage("ERROR: " + (e?.message || String(e)), "error");
    } finally {
      setSending(false);
    }
  };

  const clearForm = () => {
    setCustomer("");
    setNotes("");
    setPaid(false);
      setPayment("No registrado");
    setTime("ASAP");
    setOrderItems([]);
    setMessage("");
  };

  const clearHistory = () => {
    setRecentOrders([]);

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // no-op
    }
  };

  const copyOrder = async (order) => {
    const text = [
      order.customer ? `Cliente: ${order.customer}` : null,
      order.rawText || null,
      order.total != null ? `Total: ${formatMoney(order.total)}` : null,
      order.paid ? "Pagado" : "A pagar",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setMessage("Pedido copiado al portapapeles.", "success");
    } catch {
      setMessage("No se pudo copiar automáticamente.", "error");
    }
  };

  const fieldStyle = {
    width: "100%",
    boxSizing: "border-box",
    padding: 11,
    borderRadius: 10,
    border: "1px solid #ddd",
    background: "#fff",
    font: "inherit",
  };

  const buttonStyle = {
    padding: "11px 14px",
    borderRadius: 10,
    border: "1px solid #ddd",
    cursor: "pointer",
    background: "#fff",
    font: "inherit",
  };

  const active = recentOrders.filter(o => ["pendiente","preparando","listo"].includes(o.stage));
  const daily = recentOrders.filter(o => o.createdAt && dayKey(o.createdAt) === day);
  const gross = daily.reduce((a,o)=>a+Number(o.total||0),0);
  const localGross = daily.filter(o=>["local","salon"].includes(o.source)).reduce((a,o)=>a+Number(o.total||0),0);
  const hot = CATALOG.flatMap(c=>c.items).find(p=>p.id==="r04");
  const eventValid = eventPrice.trim() !== "" && Number.isFinite(Number(eventPrice)) && Number(eventPrice)>=0;
  const visible = eventMode ? [{...hot, price:Number(eventPrice), id:`event-r04-${eventPrice}`}]:selectedCategory.items;
  const stages = ["pendiente","preparando","listo","entregado"];
  return <div className="secto-pos">
    <style>{`
      .secto-pos{max-width:1440px;margin:auto;padding:20px;font:14px system-ui,sans-serif;color:#171717;background:#f5f5f3;min-height:100vh;box-sizing:border-box}
      .secto-pos *{box-sizing:border-box}.secto-pos button,.secto-pos input,.secto-pos select,.secto-pos textarea{font:inherit;color:inherit}.secto-pos button{border:1px solid #d4d4d4;background:white;border-radius:8px;padding:12px;cursor:pointer;min-height:44px}.secto-pos button:disabled{opacity:.45;cursor:not-allowed}.secto-pos button.on,.secto-pos button.primary{background:#171717;color:white;border-color:#171717}.secto-pos input:not([type=checkbox]),.secto-pos select,.secto-pos textarea{width:100%;padding:11px;border:1px solid #ccc;border-radius:8px;background:white}.secto-pos .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.secto-pos .panel{background:white;border:1px solid #ddd;border-radius:12px;padding:16px;min-width:0}.secto-pos .layout{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(300px,1fr);gap:16px;align-items:start}.secto-pos .products{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:16px 0}.secto-pos .product{text-align:left;min-height:90px;display:flex;flex-direction:column;justify-content:space-between}.secto-pos .tickets{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}.secto-pos .line{display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid #eee}.secto-pos .grow{flex:1;min-width:0}.secto-pos small{color:#666}.secto-pos h2{font-size:16px;margin:0 0 14px}.secto-pos .stack{display:grid;gap:10px}.secto-pos .total{font-size:30px;font-weight:800}.secto-pos .status{padding:12px;background:#eee;white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0}.secto-pos .error{background:#ffe5e5}.secto-pos .stage{font-weight:700;text-transform:uppercase;font-size:12px}.secto-pos .stage-pendiente{color:#a13c00}.secto-pos .stage-listo{color:#176b37}@media(max-width:760px){.secto-pos{padding:10px}.secto-pos .layout{grid-template-columns:1fr}}
    `}</style>
    <header className="bar" style={{marginBottom:16}}><div className="grow"><h1 style={{margin:0,fontSize:24}}>SECTO / POS</h1><small>Operativa individual · UYU</small></div><label><input type="checkbox" checked={eventMode} disabled={sending} onChange={e=>setEventMode(e.target.checked)}/> Modo evento</label></header>
    <nav className="bar" style={{marginBottom:16}}>{[["pos","Nueva comanda"],["kitchen",`Cocina (${active.length})`],["cash","Caja"],["history","Historial"]].map(([id,label])=><button key={id} className={view===id?"on":""} onClick={()=>setView(id)}>{label}</button>)}</nav>
    {status && <div role="status" className={`status ${statusType==="error"?"error":""}`}>{status}</div>}
    {view==="pos" && <fieldset disabled={sending} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="layout">
      <section className="panel"><h2>CATÁLOGO</h2>
      {eventMode?<label>Precio Hot Roll para evento<input type="number" min="0" value={eventPrice} onChange={e=>setEventPrice(e.target.value)}/></label>:<div className="bar">{CATALOG.filter(c=>c.id!=="pokes").map(c=><button key={c.id} className={categoryId===c.id?"on":""} onClick={()=>setCategoryId(c.id)}>{c.name}</button>)}</div>}
      <div className="products">{visible.map(p=><button key={p.id} className="product" disabled={eventMode&&!eventValid} onClick={()=>addItem(p)}><strong>{p.name}</strong><span>{formatMoney(p.price)}　+</span></button>)}</div>
      <details><summary>Producto manual / precio especial</summary><div className="stack" style={{marginTop:10}}><input placeholder="Producto" value={manualName} onChange={e=>setManualName(e.target.value)}/><input placeholder="Precio" type="number" min="0" value={manualPrice} onChange={e=>setManualPrice(e.target.value)}/><button onClick={addManualItem}>Agregar</button></div></details></section>
      <section className="panel stack"><h2>COMANDA ACTUAL</h2><div className="bar">{SOURCE_OPTIONS.map(o=><button key={o.id} className={source===o.id?"on":""} onClick={()=>{setSource(o.id);setMethod(o.id==="pedidosya"?"delivery":"pickup");}}>{o.label}</button>)}</div>
      <input placeholder="Mesa / cliente / número de pedido" value={customer} onChange={e=>setCustomer(e.target.value)}/><div className="bar"><select aria-label="Entrega" value={method} onChange={e=>setMethod(e.target.value)}>{METHOD_OPTIONS.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select><input aria-label="Horario" value={time} onChange={e=>setTime(e.target.value)} placeholder="ASAP / 20:00"/></div>
      {!orderItems.length&&<small>Seleccioná productos para empezar.</small>}{orderItems.map(row=><div className="line" key={row.id}><div className="grow"><strong>{row.name}</strong><br/><small>{formatMoney(row.price*row.qty)}</small></div><button onClick={()=>changeQty(row.id,-1)}>−</button><strong>{row.qty}</strong><button onClick={()=>changeQty(row.id,1)}>+</button><button aria-label={`Quitar ${row.name}`} onClick={()=>removeItem(row.id)}>×</button></div>)}
      <textarea rows={2} placeholder="Notas / variantes / rolls del combo" value={notes} onChange={e=>setNotes(e.target.value)}/><label><input type="checkbox" checked={paid} onChange={e=>{setPaid(e.target.checked);if(!e.target.checked)setPayment("No registrado");}}/> Ya pagó</label>{paid&&<select value={payment} onChange={e=>setPayment(e.target.value)}>{["No registrado","Efectivo","Tarjeta","Transferencia","Planta Baja","PedidosYa"].map(p=><option key={p}>{p}</option>)}</select>}
      <div className="total">{formatMoney(total)}</div><button className="primary" disabled={!canSubmit} onClick={submit}>{sending?"Guardando…":"Enviar comanda"}</button><button onClick={()=>{if(!orderItems.length||window.confirm("¿Descartar comanda actual?"))clearForm();}}>Limpiar</button></section>
    </div></fieldset>}
    {view==="kitchen"&&<><div className="bar" style={{marginBottom:12}}><button disabled={checking} onClick={peekNext}>Consultar próximo sin imprimir</button><small>Consulta del servidor; no importa ni marca como impreso.</small></div>{nextOrder&&<div className="panel"><OrderSummary order={nextOrder}/><button onClick={()=>copyOrder(nextOrder)}>Copiar pedido</button></div>}<div className="tickets">{active.slice().reverse().map(o=><article className="panel stack" key={o.localKey}><div className={`stage stage-${o.stage}`}>{o.stage} · {Math.max(0,Math.floor((now-Number(o.createdAt))/60000))} min</div><OrderSummary order={o}/><button className="primary" onClick={()=>updateLocal(o.localKey,{stage:stages[stages.indexOf(o.stage)+1]})}>{({pendiente:"Iniciar preparación",preparando:"Marcar listo",listo:"Entregar"})[o.stage]}</button><button onClick={()=>copyOrder(o)}>Copiar comanda</button></article>)}</div>{!active.length&&<p>No hay comandas locales activas.</p>}</>}
    {view==="cash"&&<section className="panel stack"><h2>CAJA LOCAL</h2><input type="date" value={day} onChange={e=>setDay(e.target.value)}/><small>Solo pedidos registrados desde este navegador. No es un cierre fiscal ni incluye automáticamente pedidos web.</small><div className="total">{formatMoney(gross)}</div><div>{daily.length} pedidos registrados</div>{SOURCE_OPTIONS.map(s=><div className="line" key={s.id}><span className="grow">{s.label}</span><strong>{formatMoney(daily.filter(o=>o.source===s.id).reduce((a,o)=>a+Number(o.total||0),0))}</strong></div>)}<div>Marcado pagado: {formatMoney(daily.filter(o=>o.paid).reduce((a,o)=>a+Number(o.total||0),0))}</div><div>Planta Baja (30% de salón y mostrador): {formatMoney(localGross*.3)}</div><strong>Secto estimado: {formatMoney(gross-localGross*.3)}</strong><small>Antes de comisiones, costos y ajustes. El reparto supone que salón y mostrador son ventas presenciales.</small><button onClick={()=>{const blob=new Blob([JSON.stringify(daily,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`secto-${day}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Exportar registros del día</button></section>}
    {view==="history"&&<div className="tickets">{recentOrders.map(o=><article className="panel stack" key={o.localKey}><small>{o.stage} · {o.payment||"Medio no registrado"}</small><OrderSummary order={o}/><button onClick={()=>copyOrder(o)}>Copiar</button></article>)}</div>}
    <details style={{marginTop:20}}><summary>Diagnóstico</summary><div className="bar"><button disabled={checking} onClick={ping}>Ping / buildId</button><button disabled={checking} onClick={peekNext}>Próximo sin imprimir</button></div>{nextOrder&&view!=="kitchen"&&<OrderSummary order={nextOrder}/>}</details>
    <p><small>Estados de cocina y medios de pago auxiliares guardados en este navegador. Los pedidos se envían al backend existente.</small></p>
  </div>;
}
