
import React, {
  useMemo,
  useReducer,
  useState,
  useRef,
  useEffect,
} from "react";

/**
 * Secto Café – Página de pedidos
 * Promociones Phila Hot: 3x2 y 4x3 permanentes con interruptores manuales independientes
 * Pokes temporalmente desactivados.
 */

// ===== CONFIG =====
const PHONE_URUGUAY = "099079595";
const ORDERS_ENDPOINT = "/api/secto";
const GALLERY = [];

// ===== APERTURA =====
const TZ = "America/Montevideo";
const OPEN_DAYS = [1, 2, 3, 4, 5, 6];
const OPEN_HOUR_START = 18;
const OPEN_HOUR_END = 24;
const ASAP_CUTOFF_MINUTES = 23 * 60 + 30;
const FORCE_OPEN = false;
const FORCE_CLOSED = false;

// Horarios especiales de Navidad 2026 (Montevideo).
const CHRISTMAS_EVE = "2026-12-24";
const CHRISTMAS_DAY = "2026-12-25";
const CHRISTMAS_RESERVATIONS_OPEN = true; // Cambiar a false para cerrar reservas del 24 manualmente.
const CHRISTMAS_HOURS = ["15:00", "16:00", "17:00", "18:00", "19:00"];

// ===== PROMOCIONES =====
const EARLY_DISCOUNT_PERCENT = 10;
// Interruptor de promoción anticipada: true = activa, false = solo precios normales.
const ENABLE_EARLY_DISCOUNT = false;
const EARLY_DISCOUNT_END_HOUR = 18;

const FIXED_PROMO_PRICES = { c05: 990, c06: 1190 };
// true = mostrar 3x2; false = desactivar 3x2.
const ENABLE_THREE_BY_TWO = true;
// true = mostrar 4x3; false = desactivar 4x3.
const ENABLE_FOUR_BY_THREE = true;
const SPECIAL_PROMO_DATE = "2026-10-31";
const SPECIAL_PROMO_PERCENT = 20;

// Los pokes se conservan en el código,
// pero no aparecen en la carta.
const POKES_ENABLED = false;

function montevideoParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const value = (key) =>
    Number(
      parts.find((p) => p.type === key)?.value || 0
    );

  return {
    year: value("year"),
    month: value("month"),
    date: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

function getNowInTZ() {
  const now = new Date();

  const weekdayStr = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: TZ,
      weekday: "short",
    }
  ).format(now);

  const dayMap = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const { hour } = montevideoParts(now);

  return {
    day: dayMap[weekdayStr],
    hour,
  };
}

function todayInMontevideo() {
  const { year, month, date } =
    montevideoParts();

  return [
    year,
    String(month).padStart(2, "0"),
    String(date).padStart(2, "0"),
  ].join("-");
}

function advanceISODate(iso, days) {
  const [year, month, date] =
    iso.split("-").map(Number);

  return new Date(
    Date.UTC(year, month - 1, date + days)
  ).toISOString().slice(0, 10);
}

function isBusinessDate(iso) {
  if (iso === CHRISTMAS_DAY) return false;
  const [year, month, date] =
    iso.split("-").map(Number);

  const weekday = new Date(
    Date.UTC(year, month - 1, date)
  ).getUTCDay();

  return OPEN_DAYS.includes(weekday);
}

function isOrderDateAvailable(iso, today = todayInMontevideo()) {
  if (!isBusinessDate(iso)) return false;
  if (iso !== CHRISTMAS_EVE) return true;
  return CHRISTMAS_RESERVATIONS_OPEN && (today < CHRISTMAS_EVE || (today === CHRISTMAS_EVE && getCurrentMinutesInTZ() <= 18 * 60 + 30));
}

function scheduleDates() {
  const today = todayInMontevideo();

  return Array.from(
    { length: 8 },
    (_, i) => advanceISODate(today, i)
  ).filter((iso) => isOrderDateAvailable(iso, today));
}

function formatDeliveryDate(iso) {
  const [year, month, date] =
    iso.split("-").map(Number);

  return new Intl.DateTimeFormat("es-UY", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(
    new Date(Date.UTC(year, month - 1, date))
  );
}

function serviceHours(iso) {
  if (!iso || !isOrderDateAvailable(iso)) return [];
  return iso === CHRISTMAS_EVE ? CHRISTMAS_HOURS : HOURS;
}

function hoursForDate(iso) {
  if (!iso || !isOrderDateAvailable(iso)) return [];
  return iso === todayInMontevideo() ? futureHours() : serviceHours(iso);
}

// ===== DESCUENTO DINÁMICO =====

function getDiscountPercent(deliveryDate) {
  if (!ENABLE_EARLY_DISCOUNT) return 10;
  const today = todayInMontevideo();
  const { hour } = montevideoParts();

  // Pedidos futuros: descuento anticipado a cualquier hora.
  // Pedidos para hoy: 20% antes de las 18, 10% después.
  if (deliveryDate > today) return 20;
  if (deliveryDate === today && hour < EARLY_DISCOUNT_END_HOUR) return 20;
  return 10;
}

// Todos los porcentajes se aplican al precio de lista de PedidosYa.
// Doble y triple: 20% normal y 25% anticipado. Individual: 25% y 30%.
// El Hot Roll usa 10% normal y 20% anticipado.
// El descuento anticipado se aplica antes de las 18 para hoy,
// o a cualquier hora si se elige una fecha futura.
const FEATURED_DISCOUNTS = {
  c03: { normal: 20, early: 25 }, // Combo doble
  c04: { normal: 20, early: 25 }, // Combo triple
  c01: { normal: 25, early: 30 }, // Combo individual
};

function isAdvanceOrder(deliveryDate) {
  if (!ENABLE_EARLY_DISCOUNT) return false;
  const today = todayInMontevideo();
  return deliveryDate > today ||
    (deliveryDate === today && montevideoParts().hour < EARLY_DISCOUNT_END_HOUR);
}

function isPromoAvailable(id) {
  if (id === "c05") return ENABLE_THREE_BY_TWO;
  if (id === "c06") return ENABLE_FOUR_BY_THREE;
  return true;
}

function getItemDiscountPercent(item, deliveryDate) {
  if (Object.prototype.hasOwnProperty.call(FIXED_PROMO_PRICES, item.id)) return 0;
  const advance = isAdvanceOrder(deliveryDate);
  const featured = FEATURED_DISCOUNTS[item.id];
  return featured ? featured[advance ? "early" : "normal"] : advance ? 20 : 10;
}

function discountedItemPrice(item, deliveryDate) {
  if (Object.prototype.hasOwnProperty.call(FIXED_PROMO_PRICES, item.id)) {
    return FIXED_PROMO_PRICES[item.id];
  }
  return Math.round(item.price * (100 - getItemDiscountPercent(item, deliveryDate)) / 100);
}

function isEarlyDiscountActive(deliveryDate) {
  return isAdvanceOrder(deliveryDate);
}

function promoRemainingSeconds() {
  const now = montevideoParts();

  const secondsNow =
    now.hour * 3600 +
    now.minute * 60 +
    now.second;

  return Math.max(
    0,
    EARLY_DISCOUNT_END_HOUR * 3600 -
      secondsNow
  );
}

function countdownText(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  return [
    h,
    m,
    s,
  ].map((n) =>
    String(n).padStart(2, "0")
  ).join(":");
}

function isSpecialPromoToday() {
  return (
    todayInMontevideo() ===
    SPECIAL_PROMO_DATE
  );
}

function isOpenBySchedule() {
  const today = todayInMontevideo();
  if (!isOrderDateAvailable(today)) return false;
  const { day, hour } = getNowInTZ();
  if (today === CHRISTMAS_EVE) return hour >= 15 && hour < 19;
  return OPEN_DAYS.includes(day) && hour >= OPEN_HOUR_START && hour < OPEN_HOUR_END;
}

const currency = (uy) =>
  new Intl.NumberFormat("es-UY", {
    style: "currency",
    currency: "UYU",
  }).format(uy);

// ===== PRECIOS PROMOCIONALES =====

function PromoPrice({
  price,
  active,
  discountPercent,
  finalPrice,
  className = "",
}) {
  const percent =
    discountPercent ??
    (active ? EARLY_DISCOUNT_PERCENT : 0);

  if (percent <= 0) {
    return (
      <span className={className}>
        {currency(price)}
      </span>
    );
  }

  const shownPrice = finalPrice ?? Math.round(
    price * (1 - percent / 100)
  );

  return (
    <span className={className}>
      <span className="line-through text-neutral-400 mr-2">
        {currency(price)}
      </span>

      <span className="font-semibold text-neutral-900">
        {currency(shownPrice)}
      </span>
    </span>
  );
}

// ===== MENÚ =====

// Precios de referencia: importes visibles de PedidosYa en las capturas del usuario.
// El 10% y el 20% se calculan sobre estos valores.
// Phila Hot: $490 sin beneficio Plus (el precio Plus de $392 no es general).
// Productos sin precio verificable en capturas conservan el precio anterior.
const MENU = [
  {
    id: "combos",
    name: "COMBOS",
    items: [
     {
        id: "c03",
        name: "Combo doble",
        price: 850,
        img: "/Photos/combo doble.jpeg",
      },
      {
        id: "c04",
        name: "Combo triple",
        price: 1290,
        img: "/Photos/combo triple.jpg",
      },
      {
        id: "c01",
        name: "Combo individual",
        price: 640,
        img: "/Photos/combo ind.jpeg",
      },
      {
        id: "c02",
        name: "Combo pareja",
        price: 1150,
        img: "/Photos/combo pareja.jpeg",
      },
      
      

  
      
      {
        id: "c05",
        name: "3x2 Phila Hot Roll · 30 piezas",
        price: FIXED_PROMO_PRICES.c05,
        img: "/Photos/3x2.jpeg",
      },
      {
        id: "c06",
        name: "4x3 Phila Hot Roll · 40 piezas",
        price: FIXED_PROMO_PRICES.c06,
        img: "/Photos/4x3.jpg",
      },
    ],
  },
  {
    id: "rolls",
    name: "ROLLS 10 piezas",
    items: [
      {
        id: "r01",
        name: "Mango Roll - Mango | Palta | Pepino | Sésamo | Salsa Mango",
        price: 460,
        img: "/Photos/mango.jpg",
      },
      {
        id: "r02",
        name: "Green Roll - Palta | Pepino | Rúcula | Philadelphia vegano | Sésamo",
        price: 460,
        img: "/Photos/green.jpg",
      },
      {
        id: "r03",
        name: "Philadelphia Roll - Boniato | Palta | Philadelphia vegano | Sésamo",
        price: 460,
        img: "/Photos/phila.jpg",
      },
      {
        id: "r04",
        name: "Philadelphia Hot Roll - Boniato | Palta | Philadelphia vegano | Sésamo | Frito en panko | Taré | Verdeo",
        price: 490,
        img: "/Photos/hotroll.jpg",
      },
      {
        id: "r05",
        name: "Sweet Crunch - Boniato | Mango | Philadelphia vegano | Quinoa frita | Batayaki | Boniato frito",
        price: 490,
        img: "/Photos/sweet.jpg",
      },
      {
        id: "r06",
        name: "Tempura Veggie - Zucchini tempura | Palta | Philadelphia vegano | Sésamo | Verdeo",
        price: 480,
        img: "/Photos/tempura.jpg",
      },
      {
        id: "r07",
        name: "Spicy carrot - Boniato | Palta | Philadelphia vegano | Spicy carrot | Verdeo",
        price: 490,
        img: "/Photos/spicy.jpg",
      },
      {
        id: "r08",
        name: "Nori furai - Boniato | Palta | Spicy carrot | Verdeo | Sésamo",
        price: 490,
        img: "/Photos/nori.jpg",
      },
      {
        id: "r09",
        name: "Creamy Tomato - Tomate seco | Palta | Rúcula | Philadelphia vegano | Batayaki | Verdeo",
        price: 490,
        img: "/Photos/creamy.jpg",
      },
      {
        id: "r10",
        name: "Teriyaki Roll - Boniato tempura | Mango | Quinoa frita | Verdeo | Teriyaki",
        price: 480,
        img: "/Photos/teri.jpg",
      },
    ],
  },
  {
    id: "acompañamientos",
    name: "ACOMPAÑAMIENTOS",
    items: [
      {
        id: "a01",
        name: "5 gyozas fritas (veganas)",
        price: 290,
        img: "/Photos/gyoza.JPG",
      },
      {
        id: "a02",
        name: "Gyozas fritas XL (10 piezas, veganas)",
        price: 560,
      },
    ],
  },
  {
    id: "extras",
    name: "EXTRAS",
    items: [
      {
        id: "e01",
        name: "Salsa de soja",
        price: 70,
        img: "/Photos/soja.jpeg",
      },
      {
        id: "e03",
        name: "Wasabi",
        price: 70,
        img: "/Photos/wasabi.jpeg",
      },
      {
        id: "e04",
        name: "Gari (Jengibre)",
        price: 70,
        img: "/Photos/gari.jpeg",
      },
    ],
  },
  {
    id: "bebidas",
    name: "BEBIDAS",
    items: [
      {
        id: "b03",
        name: "Coca Cola 600cc",
        price: 150,
        img: "/Photos/coca.png",
      },
      {
        id: "b02",
        name: "Coca Cola Zero 600cc",
        price: 150,
        img: "/Photos/coca zero.png",
      },
      {
        id: "b05",
        name: "Sprite 600cc",
        price: 150,
        img: "/Photos/sprite.png",
      },
      {
        id: "b06",
        name: "Sprite Zero 600cc",
        price: 150,
        img: "/Photos/sprite zero.png",
      },
    ],
  },
];

// ===== ZONAS =====

const FREE_DELIVERY_MINIMUM = 1500;

const ZONES = [
  {
    id: "cv",
    name: "Ciudad Vieja",
    fee: 0,
  },
  {
    id: "centro",
    name: "Centro / Cordón / Aguada",
    fee: 140,
  },
  {
    id: "pocitos",
    name: "Parque Rodó / Punta Carretas / Pocitos",
    fee: 220,
  },
  {
    id: "otras",
    name: "Otras zonas coordinar",
    fee: 300,
  },
];

// ===== HORARIOS =====

const HOURS = [
  "19:00",
  "20:00",
  "21:00",
  "22:00",
  "23:00",
  "00:00",
];

const COMBO_CONFIG = {
  c01: { rolls: 1, drinks: 1 },
  c02: { rolls: 2, drinks: 2 },
  c03: { rolls: 2, drinks: 0 },
  c04: { rolls: 3, drinks: 0 },
};

const ROLL_OPTIONS =
  MENU.find((cat) => cat.id === "rolls")
    ?.items.map((item) => ({
      id: item.id,
      name: item.name.split(" - ")[0],
    })) || [];

const DRINK_OPTIONS =
  MENU.find((cat) => cat.id === "bebidas")
    ?.items.map((item) => ({
      id: item.id,
      name: item.name,
    })) || [];

function getCurrentMinutesInTZ() {
  const { hour, minute } = montevideoParts();
  return hour * 60 + minute;
}

function futureHours() {
  const nowMin = getCurrentMinutesInTZ();

  return serviceHours(todayInMontevideo()).filter((h) => {
    const [H, M] = h.split(":").map(Number);

    const departureMinutes =
      h === "00:00"
        ? 24 * 60
        : H * 60 + M;

    return (
      nowMin < ASAP_CUTOFF_MINUTES &&
      departureMinutes >= nowMin + 30
    );
  });
}

function nextAsapDeparture() {
  return futureHours()[0] || null;
}

 // ===== CARRITO =====

function reducer(state, action) {
  const next = { ...state };

  if (action.type === "add") {
    const key = action.item.id;

    const delta =
      typeof action.qty === "number" &&
      action.qty > 0
        ? action.qty
        : 1;

    const qty =
      (state[key]?.qty || 0) + delta;

    next[key] = {
      item: action.item,
      qty,
    };
  }

  if (action.type === "remove") {
    const key = action.item.id;

    const qty = Math.max(
      0,
      (state[key]?.qty || 0) - 1
    );

    if (qty > 0) {
      next[key] = {
        item: action.item,
        qty,
      };
    } else {
      delete next[key];
    }
  }

  if (action.type === "removeAll") {
    delete next[action.item.id];
  }

  if (action.type === "clear") {
    return {};
  }

  return next;
}

// ===== WHATSAPP =====

function buildWhatsAppText(order) {
  const {
    items,
    subtotal,
    discount = 0,
    discountPercent = 0,
    zone,
    fee,
    total,
    method,
    name,
    phone,
    address,
    notes,
    time,
    comboSelections = [],
    paid,
  } = order;

  const header =
    "Pedido Secto Cafe — " +
    new Date().toLocaleString("es-UY", {
      timeZone: TZ,
    });

  const lines = items.map(
    ({ item, qty }) =>
      "• " +
      item.name +
      " x" +
      qty +
      " — " +
      currency(discountedItemPrice(item, order.deliveryDate) * qty)
  );

  const comboLines = comboSelections.flatMap(
    (combo) => {
      const details = [];

      if (combo.rolls?.length) {
        details.push(
          "Rolls: " +
          combo.rolls.join(" / ")
        );
      }

      if (combo.drinks?.length) {
        details.push(
          "Bebidas: " +
          combo.drinks.join(" / ")
        );
      }

      return details.length
        ? [
            "  ↳ " +
              combo.comboName +
              " — " +
              details.join(" · "),
          ]
        : [];
    }
  );

  const zona =
    ZONES.find((z) => z.id === zone)
      ?.name || "";

  const info = [
    "Metodo: " +
      (method === "pickup"
        ? "Retiro en local"
        : "Delivery"),

    method === "delivery"
      ? "Zona: " +
        zona +
        " (" +
        currency(fee) +
        ")"
      : null,

    "Entrega: " + time,

    method === "delivery"
      ? "Importante: horario de salida del local, no de entrega."
      : null,

    "Nombre: " + name,
    "Tel: " + phone,

    method === "delivery"
      ? "Direccion: " + address
      : null,

    notes
      ? "Notas: " + notes
      : null,

    paid
      ? "Estado: Pagado"
      : "Estado: A pagar",
  ].filter(Boolean);

  return [
    header,
    "",
    "Items:",
    ...lines,
    ...comboLines,
    "",
    "Subtotal: " + currency(subtotal),

    ...(discount > 0
      ? [
          "Ahorro comprando en la web: -" + currency(discount),
        ]
      : []),

    "Envio: " +
      (method === "delivery"
        ? fee === 0
          ? "GRATIS"
          : currency(fee)
        : "Retiro en local"),

    "Total: " + currency(total),
    "",
    ...info,
  ].join("\n");
}

// ===== POKES =====
// Conservamos toda la configuración.
// POKES_ENABLED = false los oculta de la carta.

const FIXED_POKES = [
  {
    id: "poke-seitan-tonkatsu",
    name: "Seitan tonkatsu",
    description:
      "Arroz de sushi, milanesa panko, palta, zanahoria, repollo, Philadelphia vegano, pepino, mayo spicy, verdeo, sésamo.",
    price: 640,
    img: "/Photos/tonkatsu.jpeg",
    tags: ["Vegano", "Picante"],
  },
  {
    id: "poke-crispy-protein",
    name: "Crispy protein",
    description:
      "Arroz de sushi, tofu, cebolla crispy, quinoa frita, edamame, Philadelphia vegano, palta, zanahoria, repollo, teriyaki, verdeo, sésamo.",
    price: 640,
    img: "/Photos/crispy.jpeg",
    tags: ["Sin gluten", "Vegano"],
  },
];

const POKE_BASE_PRICE = 660;
const POKE_EXTRA_TOPPING = 60;
const POKE_EXTRA_SAUCE = 40;

const POKE_BASES = [
  "Arroz sushi",
  "Mix verdes",
];

const POKE_PROTEINS = [
  {
    name: "Boniato asado",
    extraPrice: 80,
  },
  {
    name: "Edamame",
    extraPrice: 80,
  },
  {
    name: "Garbanzos",
    extraPrice: 80,
  },
  {
    name: "Seitan tonkatsu (mila)",
    extraPrice: 100,
  },
  {
    name: "Tofu",
    extraPrice: 80,
  },
];

const POKE_TOPPINGS = [
  "Cebolla crispy",
  "Cebolla de verdeo",
  "Cebolla morada",
  "Choclo",
  "Mango",
  "Maíz frito",
  "Palta",
  "Pepino",
  "Philadelphia vegano",
  "Quinoa frita",
  "Repollo",
  "Rúcula",
  "Sésamo",
  "Tomate cherry",
  "Zanahoria",
];

const POKE_SAUCES = [
  "Mayo wasabi",
  "Salsa de mango",
  "Soja",
  "Spicy mayo",
  "Teriyaki",
];

// ===== POKE PERSONALIZADO =====

function PokeBuilder({
  onAdd,
  isOpen,
  earlyDiscountActive,
  discountPercent = 0,
}) {
  const [base, setBase] = useState("");
  const [proteins, setProteins] =
    useState([]);
  const [toppings, setToppings] =
    useState([]);
  const [sauces, setSauces] =
    useState([]);
  const [feedback, setFeedback] =
    useState("");

  const toggleInArray = (value, setFn) => {
    setFn((prev) =>
      prev.includes(value)
        ? prev.filter((x) => x !== value)
        : [...prev, value]
    );
  };

  const extraProteinTotal = proteins
    .slice(1)
    .reduce((sum, name) => {
      const found = POKE_PROTEINS.find(
        (p) => p.name === name
      );

      return (
        sum + (found?.extraPrice || 0)
      );
    }, 0);

  const chargeableToppings =
    toppings.filter(
      (t) => t !== "Sésamo"
    );

  const extraToppingCount = Math.max(
    0,
    chargeableToppings.length - 5
  );

  const extraToppingTotal =
    extraToppingCount *
    POKE_EXTRA_TOPPING;

  const extraSauceCount = Math.max(
    0,
    sauces.length - 2
  );

  const extraSauceTotal =
    extraSauceCount *
    POKE_EXTRA_SAUCE;

  const unitPrice =
    POKE_BASE_PRICE +
    extraProteinTotal +
    extraToppingTotal +
    extraSauceTotal;

  const canAdd =
    Boolean(base) &&
    proteins.length >= 1 &&
    toppings.length >= 1 &&
    sauces.length >= 1;

  const handleAdd = () => {
    if (
      !canAdd ||
      FORCE_CLOSED ||
      !POKES_ENABLED
    ) {
      return;
    }

    const description =
      "Armá tu poke — Base: " +
      base +
      " | Proteína" +
      (proteins.length > 1
        ? "s"
        : "") +
      ": " +
      proteins.join(", ") +
      " | Toppings: " +
      toppings.join(", ") +
      " | Salsas: " +
      sauces.join(", ");

    const item = {
      id: "poke-custom-" + Date.now(),
      name: description,
      price: unitPrice,
    };

    onAdd(item, 1);

    setBase("");
    setProteins([]);
    setToppings([]);
    setSauces([]);

    setFeedback(
      "Poke agregado al pedido"
    );

    setTimeout(() => {
      setFeedback("");
    }, 1500);
  };

  return (
    <details className="border border-neutral-200 rounded-2xl bg-white overflow-hidden">
      <summary className="cursor-pointer list-none p-4 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-neutral-900 leading-tight">
            Armá tu poke
          </h3>

          <p className="text-xs text-neutral-500 mt-1">
            1 proteína · 5 toppings ·
            2 salsas incluidas
          </p>
        </div>

        <div className="text-right shrink-0">
          <p className="text-sm text-neutral-900">
            Desde {currency(POKE_BASE_PRICE)}
          </p>

          <p className="text-[11px] text-neutral-400">
            Tocá para armar
          </p>
        </div>
      </summary>

      <div className="border-t border-neutral-200 p-4 space-y-6">
        <div>
          <p className="text-xs text-neutral-500 uppercase tracking-[0.15em] mb-2">
            Base · elegí 1
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {POKE_BASES.map((option) => (
              <label
                key={option}
                className={
                  "flex items-center justify-between rounded-xl border px-3 py-2 text-sm cursor-pointer " +
                  (base === option
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : "border-neutral-200 text-neutral-700")
                }
              >
                <span>{option}</span>

                <input
                  type="radio"
                  name="poke-base"
                  checked={base === option}
                  onChange={() =>
                    setBase(option)
                  }
                  className="accent-black"
                />
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs text-neutral-500 uppercase tracking-[0.15em] mb-2">
            Proteína · 1 incluida
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {POKE_PROTEINS.map(
              (option) => {
                const selected =
                  proteins.includes(
                    option.name
                  );

                const index =
                  proteins.indexOf(
                    option.name
                  );

                const isExtra =
                  selected &&
                  index > 0;

                return (
                  <button
                    key={option.name}
                    type="button"
                    onClick={() =>
                      toggleInArray(
                        option.name,
                        setProteins
                      )
                    }
                    className={
                      "flex items-center justify-between text-xs border rounded-xl px-3 py-2 text-left " +
                      (selected
                        ? "bg-neutral-900 text-white border-neutral-900"
                        : "border-neutral-200 text-neutral-700")
                    }
                  >
                    <span>
                      {option.name}
                    </span>

                    <span>
                      {isExtra
                        ? `+ ${currency(option.extraPrice)}`
                        : selected
                          ? "✓"
                          : "+"}
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div>
          <p className="text-xs text-neutral-500 uppercase tracking-[0.15em] mb-2">
            Toppings · 5 incluidos
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {POKE_TOPPINGS.map(
              (option) => {
                const selected =
                  toppings.includes(option);

                const chargeableIndex =
                  option === "Sésamo"
                    ? -1
                    : chargeableToppings.indexOf(
                        option
                      );

                const isExtra =
                  selected &&
                  option !== "Sésamo" &&
                  chargeableIndex >= 5;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      toggleInArray(
                        option,
                        setToppings
                      )
                    }
                    className={
                      "flex items-center justify-between text-xs border rounded-xl px-3 py-2 text-left " +
                      (selected
                        ? "bg-neutral-900 text-white border-neutral-900"
                        : "border-neutral-200 text-neutral-700")
                    }
                  >
                    <span>
                      {option}
                      {option === "Sésamo"
                        ? " · gratis"
                        : ""}
                    </span>

                    <span>
                      {isExtra
                        ? `+ ${currency(POKE_EXTRA_TOPPING)}`
                        : selected
                          ? "✓"
                          : "+"}
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div>
          <p className="text-xs text-neutral-500 uppercase tracking-[0.15em] mb-2">
            Salsas · 2 incluidas
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {POKE_SAUCES.map(
              (option) => {
                const selected =
                  sauces.includes(option);

                const index =
                  sauces.indexOf(option);

                const isExtra =
                  selected &&
                  index >= 2;

                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      toggleInArray(
                        option,
                        setSauces
                      )
                    }
                    className={
                      "flex items-center justify-between text-xs border rounded-xl px-3 py-2 text-left " +
                      (selected
                        ? "bg-neutral-900 text-white border-neutral-900"
                        : "border-neutral-200 text-neutral-700")
                    }
                  >
                    <span>
                      {option}
                    </span>

                    <span>
                      {isExtra
                        ? `+ ${currency(POKE_EXTRA_SAUCE)}`
                        : selected
                          ? "✓"
                          : "+"}
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-neutral-200">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-neutral-500">
              Total poke
            </span>

            <span className="text-lg font-medium text-neutral-900">
              <PromoPrice
                price={unitPrice}
                active={earlyDiscountActive}
                discountPercent={discountPercent}
              />
            </span>
          </div>

          <button
            type="button"
            onClick={handleAdd}
            disabled={
              !canAdd ||
              FORCE_CLOSED ||
              !POKES_ENABLED
            }
            className="w-full rounded-2xl py-3 text-sm bg-black text-white disabled:bg-neutral-100 disabled:text-neutral-400"
          >
            Agregar poke al pedido
          </button>

          {!canAdd && (
            <p className="text-[11px] text-neutral-400 mt-2">
              Elegí base, al menos
              1 proteína, 1 topping
              y 1 salsa.
            </p>
          )}

          {feedback && (
            <p className="text-[11px] text-neutral-500 mt-2">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </details>
  );
}

function PokesSection({
  cart,
  dispatch,
  isOpen,
  showCartPeek,
  setCartHighlight,
  earlyDiscountActive,
  discountPercent,
}) {
  if (!POKES_ENABLED) return null;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-sm tracking-[0.2em] text-neutral-500">
          POKES
        </h2>
        <span className="h-[1px] flex-1 ml-4 bg-neutral-200" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {FIXED_POKES.map((item) => (
          <article
            key={item.id}
            className="border border-neutral-200 rounded-2xl overflow-hidden bg-white"
          >
            {item.img && (
              <div className="aspect-[4/3] overflow-hidden">
                <img
                  src={item.img}
                  alt={item.name}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            )}

            <div className="p-4">
              <h3 className="text-neutral-900">
                {item.name}
              </h3>

              <p className="text-sm text-neutral-500 mt-2">
                {item.description}
              </p>

              <p className="text-[11px] text-neutral-400 mt-2">
                {item.tags?.join(" · ")}
              </p>

              <div className="mt-3 flex items-center justify-between gap-3">
                <PromoPrice
                  price={item.price}
                  active={earlyDiscountActive}
                  discountPercent={discountPercent}
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: "remove",
                        item,
                      })
                    }
                    className="px-3 py-2 rounded-xl border"
                  >
                    -
                  </button>

                  <span>
                    {cart[item.id]?.qty || 0}
                  </span>

                  <button
                    type="button"
                    disabled={FORCE_CLOSED}
                    onClick={() => {
                      dispatch({
                        type: "add",
                        item,
                      });

                      showCartPeek();
                      setCartHighlight(true);

                      setTimeout(
                        () => setCartHighlight(false),
                        600
                      );
                    }}
                    className="px-3 py-2 rounded-xl border"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-4">
        <PokeBuilder
          isOpen={isOpen}
          earlyDiscountActive={earlyDiscountActive}
          discountPercent={discountPercent}
          onAdd={(item, qty) => {
            dispatch({
              type: "add",
              item,
              qty,
            });

            showCartPeek();
            setCartHighlight(true);

            setTimeout(
              () => setCartHighlight(false),
              600
            );
          }}
        />
      </div>
    </div>
  );
}

// ===== COMPONENTE PRINCIPAL =====

export default function SectoCafePedidos() {
  const [cart, dispatch] = useReducer(reducer, {});
  const [method, setMethod] = useState("delivery");
  const [zone, setZone] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [time, setTime] = useState("asap");

  const [deliveryDate, setDeliveryDate] =
    useState(todayInMontevideo);

  const [comboSelections, setComboSelections] =
    useState({});

  const cartRef = useRef(null);

  const [cartHighlight, setCartHighlight] =
    useState(false);

  const [cartPeek, setCartPeek] =
    useState(false);

  const [sending, setSending] =
    useState(false);

  const [clockTick, setClockTick] =
    useState(0);

  // Actualización en tiempo real.
  useEffect(() => {
    const timer = setInterval(() => {
      setClockTick((n) => n + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const items = useMemo(
    () => Object.values(cart),
    [cart]
  );

  const comboInstances = useMemo(() => {
    const result = [];

    items.forEach(({ item, qty }) => {
      const config = COMBO_CONFIG[item.id];

      if (!config) return;

      for (let i = 0; i < qty; i += 1) {
        result.push({
          item,
          index: i,
          key: `${item.id}-${i}`,
          config,
        });
      }
    });

    return result;
  }, [items]);

  const setComboChoice = (
    key,
    type,
    index,
    value
  ) => {
    setComboSelections((prev) => {
      const current = prev[key] || {
        rolls: [],
        drinks: [],
      };

      const nextValues = [
        ...(current[type] || []),
      ];

      nextValues[index] = value;

      return {
        ...prev,
        [key]: {
          ...current,
          [type]: nextValues,
        },
      };
    });
  };

  const combosComplete = comboInstances.every(
    ({ key, config }) => {
      const selection =
        comboSelections[key] || {};

      const rolls = selection.rolls || [];
      const drinks = selection.drinks || [];

      return (
        rolls
          .slice(0, config.rolls)
          .filter(Boolean).length === config.rolls &&
        drinks
          .slice(0, config.drinks)
          .filter(Boolean).length === config.drinks
      );
    }
  );

  const subtotal = useMemo(
    () =>
      items.reduce(
        (sum, { item, qty }) =>
          sum + item.price * qty,
        0
      ),
    [items]
  );

  // ===== FECHAS Y DESCUENTOS =====

  const today = todayInMontevideo();
  const availableDates = scheduleDates();

  const selectedDate =
    availableDates.includes(deliveryDate)
      ? deliveryDate
      : availableDates[0] || today;

  // Base PedidosYa: 10% normal, 20% anticipado.
  // Doble y triple: 20% normal, 25% anticipado. Individual: 25% y 30%.
  const discountPercent =
    getDiscountPercent(selectedDate);

  const earlyDiscountActive =
    isAdvanceOrder(selectedDate);

  const discountedSubtotal = items.reduce(
    (sum, { item, qty }) => sum + discountedItemPrice(item, selectedDate) * qty,
    0
  );
  const discount = subtotal - discountedSubtotal;
  const invalidThreeByTwo = Boolean(cart.c05) && !isPromoAvailable("c05");
  const invalidFourByThree = Boolean(cart.c06) && !isPromoAvailable("c06");

  useEffect(() => {
    if (invalidThreeByTwo) dispatch({ type: "removeAll", item: { id: "c05" } });
    if (invalidFourByThree) dispatch({ type: "removeAll", item: { id: "c06" } });
  }, [invalidThreeByTwo, invalidFourByThree]);

  // ===== ENVÍO GRATIS =====

  const hasFreeDelivery =
    discountedSubtotal >=
    FREE_DELIVERY_MINIMUM;

  const fee = useMemo(() => {
    if (
      method !== "delivery" ||
      discountedSubtotal >=
        FREE_DELIVERY_MINIMUM
    ) {
      return 0;
    }

    return (
      ZONES.find((z) => z.id === zone)
        ?.fee || 0
    );
  }, [
    method,
    zone,
    discountedSubtotal,
  ]);

  const total =
    discountedSubtotal + fee;

  const missingForFreeDelivery =
    hasFreeDelivery
      ? 0
      : Math.max(
          0,
          Math.ceil(FREE_DELIVERY_MINIMUM - discountedSubtotal)
        );

  const freeDeliveryProgress = Math.min(
    100,
    (
      discountedSubtotal /
      FREE_DELIVERY_MINIMUM
    ) * 100
  );

  // ===== HORARIOS =====

  const scheduleOpen =
    isOpenBySchedule();

  const asapDeparture =
    nextAsapDeparture();

  const asapAvailable =
    scheduleOpen && !!asapDeparture;

  const availableHours =
    hoursForDate(selectedDate);

  const isEveningDeparture =
    method === "delivery" &&
    time !== "asap" &&
    /^\d{2}:\d{2}$/.test(time);

  const departureNote =
    "Los horarios indicados son de salida del local, no de llegada";

  const validTime =
    time === "asap"
      ? selectedDate === today &&
        asapAvailable
      : availableHours.includes(time);

  useEffect(() => {
    if (deliveryDate !== selectedDate) {
      setDeliveryDate(selectedDate);
    }

    if (
      time === "asap" &&
      (selectedDate !== today || !asapAvailable)
    ) {
      setTime(
        availableHours[0] || ""
      );
    } else if (
      time !== "asap" &&
      !availableHours.includes(time)
    ) {
      setTime(
        selectedDate === today &&
          asapAvailable
          ? "asap"
          : availableHours[0] || ""
      );
    }
  }, [
    deliveryDate,
    selectedDate,
    today,
    time,
    asapAvailable,
    clockTick,
  ]);

  const isOpen =
    (FORCE_OPEN && !FORCE_CLOSED) ||
    (!FORCE_CLOSED && scheduleOpen);

  const canSend =
    subtotal > 0 &&
    name.trim().length > 0 &&
    phone.trim().length > 0 &&
    validTime &&
    combosComplete &&
    !invalidThreeByTwo &&
    !invalidFourByThree &&
    (
      method === "pickup" ||
      (zone !== "" && address.trim().length > 0)
    );

  const canSendNow =
    canSend &&
    !FORCE_CLOSED &&
    !sending;

  const showCartPeek = () => {
    setCartPeek(true);
  };

  // ===== CREAR PEDIDO =====

  const getOrder = (extra = {}) => {
    const selectedSlot =
      time === "asap"
        ? asapDeparture
        : time;

    const actualDepartureDate =
      selectedSlot === "00:00"
        ? advanceISODate(selectedDate, 1)
        : selectedDate;

    return {
      items,
      subtotal,
      discount,
      discountPercent: subtotal ? Math.round(discount / subtotal * 100) : 0,
      discountedSubtotal,
      zone,
      fee,
      total,
      method,
      name,
      phone,
      address,
      notes,

      time:
        actualDepartureDate +
        " " +
        selectedSlot,

      deliveryDate:
        time === "asap"
          ? todayInMontevideo()
          : selectedDate,

      serviceSlot: selectedSlot,
      requestedAsap: time === "asap",

      comboSelections:
        comboInstances.map(
          ({ item, key }) => {
            const selection =
              comboSelections[key] || {};

            return {
              comboId: item.id,
              comboName: item.name,

              rolls:
                (selection.rolls || []).map(
                  (id) =>
                    ROLL_OPTIONS.find(
                      (r) => r.id === id
                    )?.name || id
                ),

              drinks:
                (selection.drinks || []).map(
                  (id) =>
                    DRINK_OPTIONS.find(
                      (d) => d.id === id
                    )?.name || id
                ),
            };
          }
        ),

      ...extra,
    };
  };

  // ===== WHATSAPP =====

  const getWhatsAppUrl = (order) => {
    const text =
      buildWhatsAppText(order);

    const encoded =
      encodeURIComponent(text);

    const phoneDigits =
      PHONE_URUGUAY.replace(/\D/g, "");

    return (
      "https://wa.me/598" +
      phoneDigits.replace(/^0/, "") +
      "?text=" +
      encoded
    );
  };

  const openWhatsAppWithOrder = (order) => {
    window.location.href =
      getWhatsAppUrl(order);
  };

  useEffect(() => {
    if (items.length === 0) {
      setCartPeek(false);
    }
  }, [items.length]);

  // ===== ENVIAR A KITCHEN =====

  const sendOrder = async (paid = false) => {
    if (cart.c05 && !isPromoAvailable("c05")) {
      dispatch({ type: "removeAll", item: { id: "c05" } });
      alert("La promoción 3x2 no está disponible en este momento.");
      return;
    }
    if (cart.c06 && !isPromoAvailable("c06")) {
      dispatch({ type: "removeAll", item: { id: "c06" } });
      alert("La promoción 4x3 no está disponible en este momento.");
      return;
    }
    // Comprobar nuevamente las fechas y horarios justo antes de registrar el pedido.
    const liveToday = todayInMontevideo();
    const liveSlot = time === "asap" ? nextAsapDeparture() : time;
    if (!scheduleDates().includes(selectedDate) ||
        !liveSlot || !hoursForDate(selectedDate).includes(liveSlot) ||
        (time === "asap" && (selectedDate !== liveToday || !isOpenBySchedule() || liveSlot !== asapDeparture))) {
      alert("El horario seleccionado ya no está disponible. Elegí otra fecha u horario.");
      return;
    }
    if (!canSendNow || !validTime) {
      alert(
        "Revisá los datos del pedido. Completá nombre, teléfono, dirección/zona y todas las opciones de los combos."
      );
      return;
    }

    // Revalidar el descuento al enviar.
    // Aplica el porcentaje vigente al momento de enviar.
    const currentDiscountPercent =
      getDiscountPercent(selectedDate);

    const currentDiscountedSubtotal = items.reduce(
      (sum, { item, qty }) =>
        sum + discountedItemPrice(item, selectedDate) * qty,
      0
    );
    const currentDiscount = subtotal - currentDiscountedSubtotal;

    // Protección adicional: no registrar delivery sin zona válida.
    if (method === "delivery" && !ZONES.some((z) => z.id === zone)) {
      alert("Seleccioná una zona de entrega antes de enviar el pedido.");
      return;
    }

    const currentFee =
      method !== "delivery" ||
      currentDiscountedSubtotal >=
        FREE_DELIVERY_MINIMUM
        ? 0
        : ZONES.find(
            (z) => z.id === zone
          )?.fee || 0;

    const order = getOrder({
      discount: currentDiscount,
      discountPercent: subtotal ? Math.round(currentDiscount / subtotal * 100) : 0,
      discountedSubtotal:
        currentDiscountedSubtotal,
      fee: currentFee,
      total:
        currentDiscountedSubtotal +
        currentFee,
      paid,
      createdAt: Date.now(),
      source: "web",
    });

    try {
      setSending(true);

      const res = await fetch(
        ORDERS_ENDPOINT,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            action: "new_order",
            order,
          }),
        }
      );

      const data = await res
        .json()
        .catch(() => null);

      if (
        !res.ok ||
        data?.ok === false
      ) {
        throw new Error(
          data?.error ||
          "No se pudo guardar el pedido"
        );
      }

      openWhatsAppWithOrder({
        ...order,
        id: data?.id || order.id,
      });
    } catch (err) {
      alert(
        "No se pudo registrar el pedido para impresión: " +
          (err?.message || err)
      );
    } finally {
      setSending(false);
    }
  };

  // ===== INTERFAZ =====

  return (
    <div className="min-h-screen bg-white text-neutral-800">

      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/90 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <a
              href="/"
              aria-label="Inicio Secto Cafe"
            >
              <img
                src="/logo-secto.png"
                alt="Secto Cafe"
                className="h-10 w-auto max-w-[140px] object-contain"
              />
            </a>

            <div className="leading-tight">
              <p className="text-xs tracking-[0.25em] text-neutral-500">
                {isOpen
                  ? "Sushi vegano - pedidos abiertos"
                  : "Sushi vegano - programá tu pedido"}
              </p>
            </div>
          </div>

          <div className="hidden sm:block text-sm text-neutral-500">
            SECTO CAFE — Piedras 276
          </div>
        </div>
      </header>

      {GALLERY.length > 0 && (
        <section className="max-w-6xl mx-auto px-4 pt-6">
          <div className="columns-1 sm:columns-2 lg:columns-3 gap-4">
            {GALLERY.map((src, i) => (
              <img
                key={i}
                src={src}
                alt="Secto - Sushi Vegano"
                className="mb-4 w-full rounded-2xl border border-neutral-900 object-cover"
              />
            ))}
          </div>
        </section>
      )}

      {/* Banner navideño temporal; vuelve al mensaje habitual después del 25. */}
      <section className="max-w-6xl mx-auto px-4 pt-5">
        {today <= CHRISTMAS_DAY && today >= "2026-12-22" ? (
          <div className="rounded-2xl bg-neutral-950 text-white px-5 py-6 sm:px-8 sm:py-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-neutral-300 mb-2">NAVIDAD · SECTO</p>
                <h1 className="text-2xl sm:text-3xl leading-tight font-bold max-w-xl">QUE TU CENA DE NAVIDAD NO SEA UNA <span className="underline decoration-2 underline-offset-4">ENSALADA.</span></h1>
                <p className="text-sm text-neutral-300 mt-3">Sushi 100% vegetal para tus fiestas.</p>
                <p className="text-sm mt-3"><span className="font-semibold">24/12:</span> salidas de 15 a 19 h · <span className="font-semibold">25/12:</span> cerrado.</p>
                <p className="text-sm text-neutral-300 mt-1">{availableDates.includes(CHRISTMAS_EVE) ? (today < CHRISTMAS_EVE ? "Reservá hasta el 23/12 para asegurar tu pedido." : "Últimas reservas sujetas a disponibilidad.") : "Las reservas para el 24 ya cerraron."}</p>
              </div>
              {availableDates.includes(CHRISTMAS_EVE) && (
                <button type="button" onClick={() => {
                  setDeliveryDate(CHRISTMAS_EVE);
                  setTime(hoursForDate(CHRISTMAS_EVE)[0] || "");
                  document.getElementById("secto-menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }} className="rounded-xl bg-white text-neutral-950 px-5 py-3 font-semibold text-sm whitespace-nowrap">
                  {selectedDate === CHRISTMAS_EVE ? "Elegí tu sushi para el 24" : "Reservá para el 24"}
                </button>
              )}
            </div>
          </div>
        ) : (
        <div className="rounded-2xl bg-neutral-950 text-white px-5 py-4">
          <p className="text-lg font-semibold">PEDÍ DIRECTO, PAGÁ MENOS.</p>
          <p className="text-sm text-neutral-200 mt-1">
            {earlyDiscountActive
              ? "Hasta 30% OFF en productos seleccionados"
              : "Hasta 25% OFF en productos seleccionados"}
          </p>
          <p className="text-xs text-neutral-300 mt-2">
            {ENABLE_EARLY_DISCOUNT
              ? "Pedí antes de las 18:00 o programá para otro día y conseguí hasta 30% OFF."
              : "Descuentos directos en productos seleccionados."}
          </p>
          {selectedDate === today && earlyDiscountActive && (
            <p className="text-xs font-semibold text-neutral-100 mt-2">
              Descuento anticipado activo · Quedan {countdownText(promoRemainingSeconds())}
            </p>
          )}
        </div>
        )}
      </section>

      <main id="secto-menu" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">

        <section className="lg:col-span-2 space-y-8">
          {MENU.map((cat) => (
            <React.Fragment key={cat.id}>
              <div>
                <div className="flex items-baseline justify-between mb-3">
                  <h2 className="text-sm tracking-[0.2em] text-neutral-500">
                    {cat.name}
                  </h2>

                  <span className="h-[1px] flex-1 ml-4 bg-neutral-200" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {cat.items.filter((item) => isPromoAvailable(item.id)).map((item) => (
                    <article
                      key={item.id}
                      className="group border border-neutral-200 rounded-2xl overflow-hidden bg-white"
                    >
                      {item.img && (
                        <div className="aspect-[4/3] overflow-hidden">
                          <img
                            src={item.img}
                            alt={item.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                      )}

                      <div className="p-4 flex items-start justify-between gap-4">
                        <div>
                          <h3 className="text-neutral-900 leading-tight">
                            {item.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <span className="inline-flex rounded-md px-2 py-1 text-[11px] font-bold tracking-wide text-neutral-900" style={{ backgroundColor: "#b6b6b6" }}>
                              {item.id === "c05" ? "PROMO 3x2" : item.id === "c06" ? "PROMO 4x3" : `${getItemDiscountPercent(item, selectedDate)}% OFF`}
                            </span>
                            {["c03", "c04"].includes(item.id) && (
                              <span className="text-[11px] font-medium text-neutral-600">
                                Combo destacado
                              </span>
                            )}
                          </div>

                          <p className="text-sm text-neutral-500 mt-1">
                            <PromoPrice
                              price={item.price}
                              active={earlyDiscountActive}
                              discountPercent={getItemDiscountPercent(item, selectedDate)}
                              finalPrice={discountedItemPrice(item, selectedDate)}
                            />
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              dispatch({
                                type: "remove",
                                item,
                              })
                            }
                            className="px-3 py-2 rounded-xl border border-neutral-200"
                          >
                            -
                          </button>

                          <span className="w-6 text-center text-neutral-600">
                            {cart[item.id]?.qty || 0}
                          </span>

                          <button
                            type="button"
                            onClick={() => {
                              dispatch({
                                type: "add",
                                item,
                              });

                              showCartPeek();
                              setCartHighlight(true);

                              setTimeout(
                                () =>
                                  setCartHighlight(false),
                                600
                              );
                            }}
                            disabled={FORCE_CLOSED}
                            className="px-3 py-2 rounded-xl border border-neutral-200 bg-neutral-50 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {cat.id === "combos" &&
                POKES_ENABLED && (
                  <PokesSection
                    cart={cart}
                    dispatch={dispatch}
                    isOpen={isOpen}
                    earlyDiscountActive={earlyDiscountActive}
                    discountPercent={discountPercent}
                    showCartPeek={showCartPeek}
                    setCartHighlight={setCartHighlight}
                  />
                )}
            </React.Fragment>
          ))}
        </section>

        {/* ===== CARRITO PRINCIPAL ===== */}

        <aside className="lg:col-span-1">
          <div
            ref={cartRef}
            className={
              "border border-neutral-200 rounded-2xl p-4 sticky top-20 bg-white transition-shadow " +
              (cartHighlight
                ? "shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
                : "")
            }
          >
            <h2 className="text-sm tracking-[0.2em] text-neutral-500">
              TU PEDIDO
            </h2>

            <div className="space-y-3 max-h-[45vh] overflow-auto pr-1 mt-1">
              {items.length === 0 && (
                <p className="text-sm text-neutral-500">
                  Agregá items del catálogo
                </p>
              )}

              {items.map(({ item, qty }) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="pr-2">
                    <p className="text-neutral-800">
                      {item.name}
                    </p>

                    <p className="text-neutral-500">
                      x{qty}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-neutral-700">
                      <PromoPrice
                        price={item.price * qty}
                        active={earlyDiscountActive}
                        discountPercent={getItemDiscountPercent(item, selectedDate)}
                              finalPrice={discountedItemPrice(item, selectedDate) * qty}
                      />
                    </div>

                    <button
                      type="button"
                      aria-label={`Quitar ${item.name} del carrito`}
                      onClick={() => {
                        dispatch({
                          type: "removeAll",
                          item,
                        });

                        setComboSelections((prev) => {
                          const next = { ...prev };

                          Object.keys(next)
                            .filter((key) =>
                              key.startsWith(
                                `${item.id}-`
                              )
                            )
                            .forEach((key) => {
                              delete next[key];
                            });

                          return next;
                        });
                      }}
                      className="w-7 h-7 rounded-full border border-neutral-200 text-neutral-400 hover:text-neutral-900 flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* ===== OPCIONES DE COMBOS ===== */}

            {comboInstances.length > 0 && (
              <div className="mt-4 space-y-4">
                <div>
                  <h3 className="text-xs tracking-[0.16em] text-neutral-500">
                    ELEGÍ LOS ROLLS
                  </h3>

                  <p className="text-xs text-neutral-400 mt-1">
                    Completá las opciones de cada combo
                    antes de enviar.
                  </p>
                </div>

                {comboInstances.map(
                  ({ item, index, key, config }) => {
                    const selection =
                      comboSelections[key] || {
                        rolls: [],
                        drinks: [],
                      };

                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-neutral-200 p-3 space-y-2"
                      >
                        <div className="text-sm font-medium text-neutral-800">
                          {item.name}
                          {cart[item.id]?.qty > 1
                            ? ` #${index + 1}`
                            : ""}
                        </div>

                        {Array.from({
                          length: config.rolls,
                        }).map((_, rollIndex) => (
                          <select
                            key={`roll-${rollIndex}`}
                            value={
                              selection.rolls?.[
                                rollIndex
                              ] || ""
                            }
                            onChange={(e) =>
                              setComboChoice(
                                key,
                                "rolls",
                                rollIndex,
                                e.target.value
                              )
                            }
                            className="w-full bg-white border border-neutral-200 rounded-xl p-2 text-sm"
                          >
                            <option value="">
                              Elegí roll {rollIndex + 1}
                            </option>

                            {ROLL_OPTIONS.map((roll) => (
                              <option
                                key={roll.id}
                                value={roll.id}
                              >
                                {roll.name}
                              </option>
                            ))}
                          </select>
                        ))}

                        {Array.from({
                          length: config.drinks,
                        }).map((_, drinkIndex) => (
                          <select
                            key={`drink-${drinkIndex}`}
                            value={
                              selection.drinks?.[
                                drinkIndex
                              ] || ""
                            }
                            onChange={(e) =>
                              setComboChoice(
                                key,
                                "drinks",
                                drinkIndex,
                                e.target.value
                              )
                            }
                            className="w-full bg-white border border-neutral-200 rounded-xl p-2 text-sm"
                          >
                            <option value="">
                              Elegí bebida {drinkIndex + 1}
                            </option>

                            {DRINK_OPTIONS.map((drink) => (
                              <option
                                key={drink.id}
                                value={drink.id}
                              >
                                {drink.name}
                              </option>
                            ))}
                          </select>
                        ))}
                      </div>
                    );
                  }
                )}
              </div>
            )}

            <hr className="my-4 border-neutral-200" />

            {/* ===== MÉTODO DE ENTREGA ===== */}

            <div className="grid grid-cols-2 gap-2 text-sm mb-3">
              <button
                type="button"
                className={`rounded-xl p-2 border ${
                  method === "delivery"
                    ? "bg-neutral-100 border-neutral-300"
                    : "border-neutral-200"
                }`}
                onClick={() => setMethod("delivery")}
              >
                Delivery
              </button>

              <button
                type="button"
                className={`rounded-xl p-2 border ${
                  method === "pickup"
                    ? "bg-neutral-100 border-neutral-300"
                    : "border-neutral-200"
                }`}
                onClick={() => setMethod("pickup")}
              >
                Retiro
              </button>
            </div>

            {method === "delivery" && (
              <div className="space-y-2">
                <label className="text-xs text-neutral-500">
                  Zona de entrega
                </label>

                {hasFreeDelivery && (
                  <p className="text-xs font-semibold text-neutral-900">
                    Envío gratis desde $1.500
                    después de descuentos.
                  </p>
                )}

                <select
                  value={zone}
                  onChange={(e) =>
                    setZone(e.target.value)
                  }
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2"
                >
                  <option value="" disabled>Elegí tu zona de entrega</option>
                  {ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name} —{" "}
                      {hasFreeDelivery || z.fee === 0
                        ? "GRATIS"
                        : currency(z.fee)}
                    </option>
                  ))}
                </select>

                <label className="text-xs text-neutral-500">
                  Dirección
                </label>

                <input
                  value={address}
                  onChange={(e) =>
                    setAddress(e.target.value)
                  }
                  placeholder="Calle, número, apto, referencia"
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2 placeholder-neutral-400"
                />
              </div>
            )}

            {/* ===== DATOS DEL CLIENTE ===== */}

            <div className="grid grid-cols-2 gap-2 mt-3">
              <div>
                <label className="text-xs text-neutral-500">
                  Nombre
                </label>

                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2 placeholder-neutral-400"
                />
              </div>

              <div>
                <label className="text-xs text-neutral-500">
                  Teléfono
                </label>

                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09xxxxxxx"
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2 placeholder-neutral-400"
                />
              </div>
            </div>

            {/* ===== FECHA Y HORARIO ===== */}

            <div className="mt-3">
              <label className="text-xs text-neutral-500">
                ¿Cuándo lo querés?
              </label>

              <div className="grid grid-cols-2 gap-2 mt-1">
                <select
                  aria-label="Día de entrega"
                  value={selectedDate}
                  onChange={(e) => {
                    const next = e.target.value;

                    setDeliveryDate(next);

                    setTime(
                      next === today && asapAvailable
                        ? "asap"
                        : hoursForDate(next)[0] || ""
                    );
                  }}
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2"
                >
                  {availableDates.map((d) => (
                    <option key={d} value={d}>
                      {d === today
                        ? "Hoy"
                        : d === advanceISODate(today, 1)
                          ? "Mañana"
                          : formatDeliveryDate(d)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Horario de entrega"
                  value={time}
                  onChange={(e) =>
                    setTime(e.target.value)
                  }
                  className="w-full bg-white border border-neutral-200 rounded-xl p-2"
                >
                  {selectedDate === today &&
                    asapAvailable && (
                      <option value="asap">
                        Lo antes posible · salida{" "}
                        {asapDeparture}
                      </option>
                    )}

                  {availableHours.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}

                  {availableHours.length === 0 &&
                    !(
                      selectedDate === today &&
                      asapAvailable
                    ) && (
                      <option value="">
                        Elegí otro día
                      </option>
                    )}
                </select>
              </div>

              {earlyDiscountActive && (
                <p className="text-xs font-semibold text-green-700 mt-2">
                  ✓ Anticipado aplicado: 20% en productos generales y hasta 30% en combos seleccionados ·{" "}
                  {selectedDate === today
                    ? "pedido realizado antes de las 18:00"
                    : "pedido programado para otro día"}
                </p>
              )}

              <p className="text-xs text-neutral-500 mt-1">
                {selectedDate === CHRISTMAS_EVE
                  ? "Horario especial del 24/12: salidas de 15:00 a 19:00."
                  : "Lo antes posible se asigna a la siguiente salida · Salidas de 19:00 a 00:00."}
              </p>

              {(isEveningDeparture ||
                time === "asap") && (
                <p className="mt-2 text-xs font-medium text-neutral-800">
                  {departureNote}
                </p>
              )}
            </div>

            {/* ===== NOTAS ===== */}

            <div className="mt-3">
              <label className="text-xs text-neutral-500">
                Notas
              </label>

              <textarea
                value={notes}
                onChange={(e) =>
                  setNotes(e.target.value)
                }
                placeholder="Timbre roto, indicaciones de entrega, etc."
                className="w-full bg-white border border-neutral-200 rounded-xl p-2 placeholder-neutral-400"
                rows={2}
              />
            </div>

            {/* ===== ENVÍO GRATIS ===== */}

            {method === "delivery" && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-3 text-xs mt-3">
                {hasFreeDelivery ? (
                  <p className="font-semibold text-neutral-900">
                    ✓ ¡Conseguiste envío gratis!
                  </p>
                ) : (
                  <>
                    <p className="font-semibold text-neutral-900">
                      Envío gratis desde{" "}
                      {currency(FREE_DELIVERY_MINIMUM)}
                    </p>

                    <p className="mt-1 text-neutral-600">
                      Agregá{" "}
                      {currency(missingForFreeDelivery)}{" "}
                      en productos para conseguirlo.
                    </p>

                    <div className="mt-2 h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                      <div
                        className="h-full bg-neutral-900 rounded-full"
                        style={{
                          width: `${freeDeliveryProgress}%`,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* ===== TOTALES ===== */}

            <div className="text-sm space-y-1 mt-4">
              <div className="flex justify-between">
                <span className="text-neutral-500">
                  Subtotal
                </span>
                <span>{currency(subtotal)}</span>
              </div>

              {discount > 0 && (
                <div className="flex justify-between font-medium text-neutral-900">
                  <span>
                    Ahorro web (descuentos por producto)
                  </span>

                  <span>
                    −{currency(discount)}
                  </span>
                </div>
              )}

              {method === "delivery" && (
                <div className="flex justify-between">
                  <span className="text-neutral-500">
                    Envío
                  </span>

                  <span>
                    {fee === 0
                      ? "GRATIS"
                      : currency(fee)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-neutral-900 font-medium">
                <span>Total</span>
                <span>{currency(total)}</span>
              </div>
            </div>

            {/* ===== CONFIRMACIÓN ===== */}

            <div className="grid grid-cols-1 gap-2 mt-4">
              <div
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
                role="alert"
              >
                <strong>
                  Un último paso para confirmar
                </strong>

                <p className="mt-1">
                  Al abrir WhatsApp, enviá el mensaje
                  para completar tu pedido.
                </p>
              </div>

              <button
                type="button"
                onClick={() => sendOrder(false)}
                disabled={!canSendNow}
                className={`w-full rounded-2xl py-3 text-center ${
                  canSendNow
                    ? "bg-black text-white"
                    : "bg-neutral-100 text-neutral-600"
                }`}
              >
                {sending
                  ? "Preparando WhatsApp..."
                  : "Confirmar por WhatsApp"}
              </button>

              <button
                type="button"
                onClick={() => {
                  dispatch({ type: "clear" });
                  setComboSelections({});
                }}
                className="w-full rounded-2xl py-2 text-sm border border-neutral-200"
              >
                Vaciar carrito
              </button>

              {!isOpen && (
                <p className="text-xs text-neutral-500 mt-1">
                  El local está cerrado ahora, pero
                  podés programar tu pedido.
                </p>
              )}

              <p className="text-xs text-neutral-500 mt-1">
                Pagás por transferencia o al recibir
                (efectivo | POS).
              </p>
            </div>
          </div>
        </aside>
      </main>

      {/* ===== CARRITO MÓVIL ===== */}

      {items.length > 0 && (
        <div
          className={
            "lg:hidden fixed right-3 top-24 z-50 w-[340px] max-w-[90vw] max-h-[78vh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-lg p-4 transition-transform duration-300 " +
            (cartPeek
              ? "translate-x-0"
              : "translate-x-[120%]")
          }
          style={{
            WebkitTapHighlightColor: "transparent",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm tracking-[0.2em] text-neutral-500">
                TU PEDIDO
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCartPeek(false)}
              className="text-sm border border-neutral-200 rounded-xl px-2 py-1 text-neutral-500"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 max-h-[34vh] overflow-auto pr-1">
            <div className="space-y-2">
              {items.map(({ item, qty }) => (
                <div
                  key={item.id}
                  className="flex justify-between gap-3 text-sm"
                >
                  <div className="text-neutral-800 leading-tight">
                    <div className="font-medium">
                      {item.name}
                    </div>

                    <div className="text-neutral-500">
                      x{qty}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <div className="text-neutral-700">
                      <PromoPrice
                        price={item.price * qty}
                        active={earlyDiscountActive}
                        discountPercent={getItemDiscountPercent(item, selectedDate)}
                              finalPrice={discountedItemPrice(item, selectedDate) * qty}
                      />
                    </div>

                    <button
                      type="button"
                      aria-label={`Quitar ${item.name} del carrito`}
                      onClick={() => {
                        dispatch({
                          type: "removeAll",
                          item,
                        });

                        setComboSelections((prev) => {
                          const next = { ...prev };

                          Object.keys(next)
                            .filter((key) =>
                              key.startsWith(
                                `${item.id}-`
                              )
                            )
                            .forEach((key) => {
                              delete next[key];
                            });

                          return next;
                        });
                      }}
                      className="w-7 h-7 rounded-full border border-neutral-200 text-neutral-400 hover:text-neutral-900 flex items-center justify-center"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ===== COMBOS MÓVIL ===== */}

          {comboInstances.length > 0 && (
            <div className="mt-3 pt-3 border-t border-neutral-200 space-y-3">
              <div>
                <div className="text-xs tracking-[0.16em] text-neutral-500">
                  ELEGÍ TUS ROLLS
                </div>

                <div className="text-[11px] text-neutral-400 mt-1">
                  Completá las opciones antes de enviar.
                </div>
              </div>

              {comboInstances.map(
                ({ item, index, key, config }) => {
                  const selection =
                    comboSelections[key] || {
                      rolls: [],
                      drinks: [],
                    };

                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-neutral-200 p-3 space-y-2"
                    >
                      <div className="text-sm font-medium text-neutral-800">
                        {item.name}
                        {cart[item.id]?.qty > 1
                          ? ` #${index + 1}`
                          : ""}
                      </div>

                      {Array.from({
                        length: config.rolls,
                      }).map((_, rollIndex) => (
                        <select
                          key={`mobile-roll-${rollIndex}`}
                          value={
                            selection.rolls?.[
                              rollIndex
                            ] || ""
                          }
                          onChange={(e) =>
                            setComboChoice(
                              key,
                              "rolls",
                              rollIndex,
                              e.target.value
                            )
                          }
                          className="w-full bg-white border border-neutral-200 rounded-xl p-2 text-sm"
                        >
                          <option value="">
                            Elegí roll {rollIndex + 1}
                          </option>

                          {ROLL_OPTIONS.map((roll) => (
                            <option
                              key={roll.id}
                              value={roll.id}
                            >
                              {roll.name}
                            </option>
                          ))}
                        </select>
                      ))}

                      {Array.from({
                        length: config.drinks,
                      }).map((_, drinkIndex) => (
                        <select
                          key={`mobile-drink-${drinkIndex}`}
                          value={
                            selection.drinks?.[
                              drinkIndex
                            ] || ""
                          }
                          onChange={(e) =>
                            setComboChoice(
                              key,
                              "drinks",
                              drinkIndex,
                              e.target.value
                            )
                          }
                          className="w-full bg-white border border-neutral-200 rounded-xl p-2 text-sm"
                        >
                          <option value="">
                            Elegí bebida {drinkIndex + 1}
                          </option>

                          {DRINK_OPTIONS.map((drink) => (
                            <option
                              key={drink.id}
                              value={drink.id}
                            >
                              {drink.name}
                            </option>
                          ))}
                        </select>
                      ))}
                    </div>
                  );
                }
              )}
            </div>
          )}

          {/* ===== TOTAL MÓVIL ===== */}

          <div className="mt-3 pt-3 border-t border-neutral-200 text-sm space-y-3">
            {method === "delivery" && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-3 text-xs">
                {hasFreeDelivery ? (
                  <p className="font-semibold text-neutral-900">
                    ✓ ¡Conseguiste envío gratis!
                  </p>
                ) : (
                  <>
                    <p className="font-semibold text-neutral-900">
                      Envío gratis desde{" "}
                      {currency(FREE_DELIVERY_MINIMUM)}
                    </p>

                    <p className="mt-1 text-neutral-600">
                      Agregá{" "}
                      {currency(missingForFreeDelivery)}{" "}
                      en productos para conseguirlo.
                    </p>

                    <div className="mt-2 h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                      <div
                        className="h-full bg-neutral-900 rounded-full"
                        style={{
                          width: `${freeDeliveryProgress}%`,
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {discount > 0 && (
              <div className="flex justify-between text-xs font-medium">
                <span>
                  Descuentos aplicados
                </span>

                <span>
                  −{currency(discount)}
                </span>
              </div>
            )}

            <div className="flex justify-between">
              <span className="text-neutral-500">
                Total
              </span>

              <span className="text-neutral-900 font-medium">
                {currency(total)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => setCartPeek(false)}
                className="w-full rounded-2xl py-2 border border-neutral-200 text-sm"
              >
                Seguir comprando
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!combosComplete) return;

                  setCartPeek(false);

                  if (cartRef.current) {
                    cartRef.current.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }
                }}
                disabled={!combosComplete}
                className={`w-full rounded-2xl py-3 text-center ${
                  combosComplete
                    ? "bg-black text-white"
                    : "bg-neutral-100 text-neutral-400 cursor-not-allowed"
                }`}
              >
                {combosComplete
                  ? "Terminar pedido"
                  : "Completá tu combo"}
              </button>
            </div>

            <p className="text-[11px] text-neutral-500">
              Vas a completar nombre, teléfono y
              dirección antes de enviarlo.
            </p>
          </div>
        </div>
      )}

      {/* ===== BOTÓN FLOTANTE MÓVIL ===== */}

      {items.length > 0 && !cartPeek && (
        <button
          type="button"
          onClick={() => setCartPeek(true)}
          className="lg:hidden fixed right-3 top-24 z-40 rounded-2xl bg-black text-white px-4 py-3 shadow-lg text-sm"
        >
          Tu pedido · {currency(total)}
        </button>
      )}

      {/* ===== FOOTER ===== */}

      <footer className="max-w-6xl mx-auto px-4 pb-10 text-xs text-neutral-500">
        <hr className="border-neutral-200 mb-4" />
        © {new Date().getFullYear()} - Secto Cafe · Lun - Sab | 18 a 00 hs
      </footer>
    </div>
  );
}
