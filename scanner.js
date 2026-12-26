// Cazachollos — motor de búsqueda y filtrado (Wallapop + Vinted)
// Sin inteligencia artificial: reglas fijas, 0 tokens.
import { classify, classifyShop, targetsOf, familyOf, refPrice, FAMILIES } from "./filtro.js";
export { classify, classifyShop, targetsOf, familyOf, FAMILIES };

export const MURCIA = { lat: 37.9922, lon: -1.1307 };

export const DEFAULT_SETTINGS = {
  minDiscount: 15,          // % mínimo bajo la mediana para mostrar
  goodDiscount: 20,         // % para tier A
  greatDiscount: 30,        // % para tier S
  intervalMin: 30,          // cada 30 min
  autoLocal: true,          // búsqueda automática en este PC cada 30 min
  githubUser: "",           // usuario de GitHub para ver los chollos de la nube
  localRadiusKm: 50,        // venta en mano: solo cerca de Murcia
  useWallapop: true,
  useVinted: true,
  allowForeignVinted: true, // Vinted fuera de España (siempre con envío)
  telegramToken: "",
  telegramChatId: "",
  desktopNotifications: true,
  paused: false,
  useShops: true,           // ofertas de tiendas (Chollómetro)
  dailySummary: true,       // resumen diario por Telegram a las 21:00
  telegramMinTier: "B",     // tier mínimo que se manda a Telegram
};

// nombre, palabras, min, max, estricto (anti-estafa reforzado). Qué es cada anuncio lo decide filtro.js
const S = (id, name, kw, min, max, strict = false, on = true) => ({ id, name, kw, min, max, strict, on });
export const DEFAULT_SEARCHES = [
  S("switch", "Nintendo Switch", "nintendo switch consola", 50, 250),
  S("oled", "Switch OLED", "nintendo switch oled", 100, 350),
  S("lite", "Switch Lite", "nintendo switch lite", 45, 180),
  S("switch2", "Nintendo Switch 2", "nintendo switch 2", 220, 600, true),
  S("ps5", "PS5", "ps5 consola", 180, 600, true),
  S("ip12", "iPhone 12", "iphone 12", 80, 300),
  S("ip13", "iPhone 13", "iphone 13", 120, 400),
  S("ip13p", "iPhone 13 Pro", "iphone 13 pro", 200, 550),
  S("ip14", "iPhone 14", "iphone 14", 160, 450),
  S("ip14p", "iPhone 14 Pro", "iphone 14 pro", 250, 650),
  S("ip15", "iPhone 15", "iphone 15", 220, 600),
  S("ip15p", "iPhone 15 Pro", "iphone 15 pro", 320, 800),
  S("airpodspro", "AirPods Pro", "airpods pro", 50, 250, true),
  S("airpods", "AirPods", "airpods", 30, 180, true),
  S("watchse", "Apple Watch SE", "apple watch se", 50, 250),
  S("watch8", "Apple Watch Series 8/9", "apple watch series", 100, 450),
  S("dualsense", "Mando PS5", "mando dualsense ps5", 15, 90, false, false),
];

const H_WALLA = { "X-DeviceOS": "0", Accept: "application/json, text/plain, */*" };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let MARKET = null; // se rellena durante runScan: [{search, platform, median, count}]
let REFS = {};    // precio de referencia de Wallapop por búsqueda y versión

export function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  if (!s.length) return 0;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function distanceKm(a, b) {
  const R = 6371, toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLon = toR(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ------------------------------- WALLAPOP -------------------------------
export async function wallapopSearch(s, pages = 6) {
  let url = `https://api.wallapop.com/api/v3/search?source=search_box&keywords=${encodeURIComponent(s.kw)}&order_by=newest&min_sale_price=${s.min}&max_sale_price=${s.max}&latitude=${MURCIA.lat}&longitude=${MURCIA.lon}`;
  const out = [];
  for (let p = 0; p < pages && url; p++) {
    const r = await fetch(url, { headers: H_WALLA });
    if (!r.ok) throw new Error("Wallapop respondió " + r.status);
    const j = await r.json();
    out.push(...(j?.data?.section?.payload?.items || []));
    const np = j?.meta?.next_page;
    url = np ? `https://api.wallapop.com/api/v3/search?next_page=${encodeURIComponent(np)}` : null;
    await sleep(600);
  }
  return out;
}

const wUserCache = new Map();
export async function wallapopUser(id) {
  if (wUserCache.has(id)) return wUserCache.get(id);
  const [u, s] = await Promise.all([
    fetch(`https://api.wallapop.com/api/v3/users/${id}`, { headers: H_WALLA }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`https://api.wallapop.com/api/v3/users/${id}/stats`, { headers: H_WALLA }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const c = Object.fromEntries((s?.counters || []).map((x) => [x.type, x.value]));
  const info = {
    days: u?.register_date ? Math.floor((Date.now() - u.register_date) / 864e5) : -1,
    reviews: c.reviews || 0,
    sells: c.sells || 0,
    listed: c.publish || 0,
    stars: s?.ratings?.[0]?.value ? s.ratings[0].value / 20 : 0,
    name: u?.micro_name || "",
  };
  wUserCache.set(id, info);
  await sleep(300);
  return info;
}

// Reglas de confianza Wallapop (las que pidió Yoel)
export function wallapopTrust(u, strict) {
  if (u.days >= 0 && u.days <= 7) return { ok: false, why: "cuenta creada hace " + u.days + " días" };
  if (strict) {
    // PS5 / Switch 2: patrón de estafa = cuenta nueva, 0 reseñas, 1-3 productos
    if (u.reviews === 0 && u.listed <= 3 && u.days < 60) return { ok: false, why: "patrón de estafa (cuenta reciente, sin reseñas, pocos productos)" };
    if (u.reviews >= 2) return { ok: true, why: `${u.reviews} valoraciones` };
    if (u.days >= 365) return { ok: true, why: `cuenta de ${Math.floor(u.days / 365)} año(s)` };
    return { ok: false, why: "pocas valoraciones para producto de riesgo" };
  }
  if (u.reviews >= 1 || u.sells >= 1) return { ok: true, why: `${u.reviews} valoraciones` };
  if (u.days >= 180) return { ok: true, why: `sin valoraciones pero cuenta de ${Math.round(u.days / 30)} meses` };
  return { ok: false, why: "sin valoraciones y cuenta reciente" };
}

// ficha completa del anuncio: descripción entera, modelo oficial, estado, y si sigue a la venta
export async function wallapopItem(id) {
  const r = await fetch(`https://api.wallapop.com/api/v3/items/${id}`, { headers: H_WALLA });
  if (r.status === 404 || r.status === 410) return { gone: true };
  if (!r.ok) throw new Error("Wallapop respondió " + r.status);
  const j = await r.json(), a = j.type_attributes || {};
  return {
    gone: !!j.sold?.flag, reserved: !!j.reserved?.flag, price: j.price?.cash?.amount ?? null, title: j.title?.original || "", desc: j.description?.original || "",
    attrs: { model: a.model?.value || "", storage: a.storage_capacity?.value || "", condition: a.condition?.value || "" },
  };
}

// búsquedas propias que no reconoce el filtro: tienen que salir todas sus palabras en el título
const plain = (x) => String(x || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const wordsOk = (s, title) => { const t = plain(title); return plain(s.kw).split(/\s+/).filter((w) => w.length > 1).every((w) => t.includes(w)); };
const isMine = (s, c, title) => { const t = targetsOf(s); return t ? t.includes(c.model) : wordsOk(s, title); };

const CAT_OK = { switch: /consola|videojuego|juguete|inform|port|tecnolog|otros/i, ps5: /consola|videojuego|inform|tecnolog|otros/i };
function wallapopPool(raw) {
  const out = new Map();
  for (const i of raw) {
    if (out.has(i.id) || i?.location?.country_code !== "ES" || i?.reserved?.flag) continue;
    const leaf = (i.taxonomy || []).at(-1)?.name || "";
    const c = classify({ title: i.title, desc: i.description, price: i.price?.amount, leaf });
    const fam = (c.model || "").split("-")[0];
    if (leaf && CAT_OK[fam] && !CAT_OK[fam].test(leaf)) continue;
    out.set(i.id, { i, c, p: i.price.amount, v: c.variant });
  }
  return [...out.values()];
}

async function pickWallapop(s, pool, cfg, seen, log) {
  const known = !!targetsOf(s);
  const list = pool.filter((x) => (known ? x.c.ok : !/averías|bloqueado|copia|fuera de la app/.test(x.c.why)) && isMine(s, x.c, x.i.title) && x.p >= s.min && x.p <= s.max);
  if (list.length < 6) { log(`Wallapop · ${s.name}: pocos anuncios buenos (${list.length}), salto`); return []; }
  const med = median(list.map((x) => x.p)), low = [...list].sort((a, b) => a.p - b.p).slice(0, Math.max(1, Math.floor(list.length / 4)));
  MARKET?.push({ search: s.name, platform: "Wallapop", median: Math.round(med), count: list.length, low: Math.round(median(low.map((x) => x.p))) });
  REFS[s.name] = (v) => refPrice(list, v);
  const deals = [];
  const cands = list.map((x) => ({ ...x, ref: refPrice(list, x.v) }))
    .filter((x) => x.p <= x.ref * (1 - cfg.minDiscount / 100) && !seen[`w${x.i.id}@${x.p}`])
    .sort((a, b) => a.p / a.ref - b.p / b.ref).slice(0, 14);
  for (const { i, p, c, ref: ref0 } of cands) {
    const skip = (why) => log(`Descartado (${s.name}): ${i.title.slice(0, 40)} — ${why}`);
    const ship = !!i?.shipping?.user_allows_shipping;
    const dist = i.location?.latitude ? distanceKm(MURCIA, { lat: i.location.latitude, lon: i.location.longitude }) : 9999;
    if (!ship && dist > cfg.localRadiusKm) continue; // en mano solo cerca de Murcia
    seen[`w${i.id}@${p}`] = Date.now();
    // segunda comprobación con la ficha completa
    let ref = ref0, variant = c.variant;
    try {
      const it = await wallapopItem(i.id);
      if (it.gone || it.reserved) { skip("ya no está disponible"); continue; }
      if (known) {
        const k = classify({ title: i.title, desc: it.desc || i.description, price: p, attrs: it.attrs });
        if (!k.ok || !isMine(s, k, i.title)) { skip(k.why || "es otro modelo"); continue; }
        variant = k.variant; ref = refPrice(list, variant);
      }
      await sleep(250);
    } catch (e) { /* sin ficha: vale lo que ya sabemos */ }
    const disc = Math.round((1 - p / ref) * 100);
    if (disc < cfg.minDiscount) continue;
    if (p < ref * (s.strict ? 0.45 : 0.33)) { skip("precio demasiado bajo para ser real"); continue; }
    const u = await wallapopUser(i.user_id);
    const t = wallapopTrust(u, s.strict);
    if (!t.ok) { skip(t.why); continue; }
    deals.push({
      f: 4, key: "w" + i.id, platform: "Wallapop", search: s.name, variant, title: i.title, price: p, median: Math.round(ref), discount: disc,
      url: `https://es.wallapop.com/item/${i.web_slug}`, img: i.images?.[0]?.urls?.medium || i.images?.[0]?.urls?.small || "",
      city: i.location?.city || "", country: "ES", ship, distKm: Math.round(dist),
      seller: { id: i.user_id, name: u.name, reviews: u.reviews, stars: u.stars, days: u.days, why: t.why },
      found: Date.now(),
    });
  }
  log(`Wallapop · ${s.name}: ${list.length} anuncios, mediana ${Math.round(med)} €, ${deals.length} chollos nuevos`);
  return deals;
}

// -------------------------------- VINTED --------------------------------
export function unescapeHtmlJson(h) { return h.replace(/\\"/g, '"').replace(/\\u0026/g, "&"); }

function parseVintedCatalog(html) {
  const h = unescapeHtmlJson(html);
  const items = [];
  const re = /"productItem":\{"id":(\d+),"title":"((?:[^"\\]|\\.)*)","url":"([^"]+)"[\s\S]*?"price":\{"amount":"([\d.]+)"[\s\S]*?"thumbnailUrl":"([^"]*)"[\s\S]*?"user":\{"id":(\d+)/g;
  let m;
  while ((m = re.exec(h))) {
    items.push({ id: m[1], title: m[2], url: "https://www.vinted.es" + m[3], price: parseFloat(m[4]), img: m[5], userId: m[6] });
  }
  return items;
}

// categorías de Vinted: así «Nintendo» solo busca en Consolas, no en juegos
const VCAT = { switch: 3025, ps5: 3025, iphone: 3661, airpods: 3678, watch: 3035, dualsense: 3570 };
async function vintedSearch(s) {
  const cat = VCAT[(targetsOf(s)?.[0] || "").split("-")[0]];
  const url = `https://www.vinted.es/catalog?search_text=${encodeURIComponent(s.kw)}${cat ? "&catalog[]=" + cat : ""}&order=newest_first&price_from=${s.min}&price_to=${s.max}`;
  const r = await fetch(url, { credentials: "include" });
  if (!r.ok) throw new Error("Vinted respondió " + r.status);
  return parseVintedCatalog(await r.text());
}

const vUserCache = new Map();
let vDebugDone = false;
export async function vintedUser(id) {
  if (vUserCache.has(id)) return vUserCache.get(id);
  let info = { reviews: 0, items: 0, country: "?", city: "", name: "", rep: 0 };
  try {
    const res = await fetch(`https://www.vinted.es/member/${id}`, { credentials: "include" });
    const h = unescapeHtmlJson(await res.text());
    // ancla: objeto del perfil (con sesión: "id":ID,"login"; sin sesión: ruta /member/ID-login)
    let i = h.lastIndexOf(`"id":${id},"login"`);
    if (i < 0) i = h.indexOf(`member/${id}-`);
    if (i < 0) i = h.lastIndexOf(`"id":${id}`);
    if (!vDebugDone) { vDebugDone = true; console.log(`[debug Vinted perfil] estado ${res.status}, ${h.length} bytes, pos:${i}`); }
    const seg = i >= 0 ? h.slice(Math.max(0, i - 4000), i + 4000) : "";
    const center = Math.min(i, 4000);
    const g = (k) => {
      const re = new RegExp(`"${k}":("[^"]*"|[\\d.]+)`, "g");
      let best = null, bd = Infinity, m;
      while ((m = re.exec(seg))) { const d = Math.abs(m.index - center); if (d < bd) { bd = d; best = m[1]; } }
      return best;
    };
    const loginFromPath = (h.slice(i, i + 200).match(new RegExp(`member/${id}-([^"/?]+)`)) || [])[1];
    info = {
      name: (g("login") || loginFromPath || "").replace(/"/g, ""),
      reviews: parseInt(g("feedback_count") || "0", 10),
      rep: parseFloat(g("feedback_reputation") || "0"),
      items: parseInt(g("total_items_count") || g("item_count") || "0", 10),
      country: (g("country_iso_code") || g("country_code") || '"?"').replace(/"/g, ""),
      city: (g("city") || "").replace(/"/g, ""),
    };
  } catch (e) { /* sin datos */ }
  vUserCache.set(id, info);
  await sleep(700);
  return info;
}

export function vintedTrust(u, strict) {
  if (u.reviews >= 3 && u.rep > 0 && u.rep < 0.8) return { ok: false, why: `valoraciones malas (${(u.rep * 5).toFixed(1)}★)` };
  if (strict) {
    if (u.reviews >= 5) return { ok: true, why: `${u.reviews} valoraciones` };
    return { ok: false, why: `solo ${u.reviews} valoraciones (producto de riesgo)` };
  }
  if (u.reviews >= 3) return { ok: true, why: `${u.reviews} valoraciones` };
  if (u.reviews >= 1 && u.items >= 5) return { ok: true, why: `${u.reviews} valoraciones y ${u.items} artículos` };
  return { ok: false, why: "sin valoraciones suficientes" };
}

async function vintedDesc(url) {
  try {
    const r = await fetch(url, { credentials: "include" });
    if (r.status === 404) return { gone: true };
    const h = unescapeHtmlJson(await r.text());
    const m = h.match(/"description":"((?:[^"\\]|\\.){0,2500})"/);
    return { desc: m ? m[1].replace(/\\n/g, " . ").replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))) : "" };
  } catch { return { desc: "" }; }
}
export const vintedFees = (p) => Math.round((0.7 + p * 0.05) * 100) / 100; // protección al comprador

async function scanVinted(s, cfg, seen, log) {
  const known = !!targetsOf(s);
  const all = (await vintedSearch(s)).map((i) => { const c = classify({ title: i.title, price: i.price }); return { i, c, p: i.price, v: c.variant }; })
    .filter((x) => isMine(s, x.c, x.i.title) && (known ? x.c.ok || x.c.doubt : !/averías|bloqueado|copia/.test(x.c.why)));
  const list = all.filter((x) => x.c.ok || !known);
  if (list.length < 6) { log(`Vinted · ${s.name}: pocos anuncios buenos (${list.length}), salto`); return []; }
  const med = median(list.map((x) => x.p));
  MARKET?.push({ search: s.name, platform: "Vinted", median: Math.round(med), count: list.length });
  // se revende en España: manda el precio más bajo entre Vinted y Wallapop
  const refOf = (v) => Math.min(refPrice(list, v), REFS[s.name]?.(v) || Infinity);
  const deals = [];
  const cands = all.filter((x) => x.p <= refOf(x.v) * (1 - cfg.minDiscount / 100) && !seen[`v${x.i.id}@${x.p}`])
    .sort((a, b) => a.p - b.p).slice(0, 10);
  for (const { i, c } of cands) {
    seen[`v${i.id}@${i.price}`] = Date.now();
    const skip = (why) => log(`Descartado Vinted (${s.name}): ${i.title.slice(0, 40)} — ${why}`);
    const x = await vintedDesc(i.url);
    if (x.gone) { skip("ya no está disponible"); continue; }
    let variant = c.variant;
    if (known) {
      const k = classify({ title: i.title, desc: x.desc || "", price: i.price });
      if (!k.ok || !isMine(s, k, i.title)) { skip(k.why || "es otro modelo"); continue; }
      variant = k.variant;
    }
    const ref = refOf(variant), disc = Math.round((1 - i.price / ref) * 100);
    if (disc < cfg.minDiscount) continue;
    if (i.price < ref * (s.strict ? 0.45 : 0.33)) { skip("precio demasiado bajo para ser real"); continue; }
    const u = await vintedUser(i.userId);
    const t = vintedTrust(u, s.strict);
    if (!t.ok) { skip(t.why); continue; }
    if (u.country !== "ES" && !cfg.allowForeignVinted) continue;
    deals.push({
      f: 4, key: "v" + i.id, platform: "Vinted", search: s.name, variant, title: i.title, price: i.price, median: Math.round(ref),
      discount: disc, url: i.url, img: i.img, city: u.city, country: u.country, ship: true, distKm: null,
      seller: { id: i.userId, name: u.name, reviews: u.reviews, stars: u.rep * 5, days: -1, why: t.why }, found: Date.now(),
    });
  }
  log(`Vinted · ${s.name}: ${list.length} anuncios, mediana ${Math.round(med)} €, ${deals.length} chollos nuevos`);
  return deals;
}

// ------------------------------- PUNTUACIÓN -------------------------------
export function tierOf(d, cfg) {
  if (d.discount >= cfg.greatDiscount) return "S";
  if (d.discount >= cfg.goodDiscount) return "A";
  return "B";
}

export function scoreOf(d, cfg) {
  let sc = d.discount;
  const foreign = d.country && d.country !== "ES";
  if (foreign && d.discount >= cfg.greatDiscount) sc += 10;        // chollazo de fuera con envío: prioridad
  if (/^AirPods/.test(d.search)) sc -= 20;                           // muchísimas copias: nunca por delante de una consola o un iPhone
  if (!d.ship) sc += 3;                                              // en mano en Murcia: sin gastos de envío
  sc += Math.min(10, Math.log2(1 + (d.seller?.reviews || 0)) * 2);   // vendedor con historial
  return Math.round(sc);
}

// Lo que ganarías de verdad: vendes algo por debajo del mercado y restas envío y comisiones de compra
export const marginOf = (d) => Math.max(0, Math.round(d.median * 0.97 - d.price - (d.platform === "Vinted" ? vintedFees(d.price) + 3 : d.ship ? 3 : 0)));

const blocked = (e) => /respondió (401|403|429)/.test(e.message);
export async function runScan(cfg, searches, seen, log, market) {
  MARKET = market || null; REFS = {};
  const all = [], on = searches.filter((x) => x.on !== false);
  if (cfg.useWallapop) {
    // primero se junta todo y luego se reparte: una OLED mal titulada acaba en OLED, no en Switch
    const raw = []; let stop = false;
    for (const s of on) {
      if (stop) break;
      try { raw.push(...(await wallapopSearch(s))); }
      catch (e) { log(`Error Wallapop · ${s.name}: ${e.message}`); if (blocked(e)) { stop = true; log("Wallapop está bloqueando las búsquedas: lo dejo hasta la próxima vuelta"); } }
    }
    const pool = wallapopPool(raw);
    const bad = pool.filter((x) => !x.c.ok).length;
    if (pool.length) log(`Filtro: ${pool.length} anuncios leídos, ${bad} fuera (juegos, accesorios, averiados, incompletos, otros modelos…)`);
    if (pool.length) for (const s of on) {
      try { all.push(...(await pickWallapop(s, pool, cfg, seen, log))); } catch (e) { log(`Error Wallapop · ${s.name}: ${e.message}`); }
    }
  }
  if (cfg.useVinted) for (const s of on) {
    try { all.push(...(await scanVinted(s, cfg, seen, log))); }
    catch (e) { log(`Error Vinted · ${s.name}: ${e.message}`); if (blocked(e)) { log("Vinted está bloqueando las búsquedas: lo dejo hasta la próxima vuelta"); break; } }
  }
  for (const d of all) { d.tier = tierOf(d, cfg); d.score = scoreOf(d, cfg); }
  return dedupe(all).sort((a, b) => b.score - a.score);
}

// mismo anuncio (o el mismo producto resubido por el mismo vendedor) → solo el más nuevo
export function dedupe(deals) {
  const keys = new Set(), same = new Set(), out = [];
  for (const d of [...deals].sort((a, b) => b.found - a.found)) {
    const k2 = d.seller?.name ? [d.platform, d.seller.name, d.search, String(d.title).toLowerCase().replace(/\W+/g, "")].join("|") : d.key;
    if (keys.has(d.key) || same.has(k2)) continue;
    keys.add(d.key); same.add(k2); out.push(d);
  }
  return out;
}

// repasa chollos guardados: quita repetidos, viejos (7 días) y los que no pasan el filtro nuevo
export function refilter(deals, searches) {
  const week = Date.now() - 7 * 864e5;
  return dedupe((deals || []).filter((d) => {
    if (!d || !d.key || d.found < week) return false;
    if (d.f >= 4) return true;
    const s = (searches || []).find((x) => x.name === d.search) || DEFAULT_SEARCHES.find((x) => x.name === d.search);
    if (!s || !targetsOf(s)) return true;
    const c = classify({ title: d.title, price: d.price });
    return c.ok && isMine(s, c, d.title) && d.discount < 67;
  }).map((d) => (d.f >= 3 ? d : { ...d, f: 3, score: (d.score || 0) - (/^AirPods/.test(d.search) ? 20 : 0) })));
}
export function refilterShops(list, searches) {
  const week = Date.now() - 7 * 864e5;
  return (list || []).filter((d) => d.found > week && shopSearch(d.title, searches, d.price));
}

// quita los que ya se han vendido o reservado y actualiza el precio si ha cambiado
export async function pruneSold(deals, cfg, max = 60) {
  const out = []; let n = 0, gone = 0, stop = false;
  for (const d of deals) {
    if (d.platform !== "Wallapop" || stop || n >= max || Date.now() - d.found < 15 * 6e4) { out.push(d); continue; }
    n++;
    try {
      const it = await wallapopItem(d.key.slice(1));
      await sleep(200);
      if (it.gone || it.reserved) { gone++; continue; }
      if (it.price && it.price !== d.price) {
        const disc = Math.round((1 - it.price / d.median) * 100);
        if (disc < cfg.minDiscount) { gone++; continue; }
        const x = { ...d, price: it.price, discount: disc }; x.tier = tierOf(x, cfg); x.score = scoreOf(x, cfg); out.push(x); continue;
      }
      out.push(d);
    } catch (e) { if (blocked(e)) stop = true; out.push(d); }
  }
  return { deals: out, gone, checked: n };
}


// ============================================================================
//  v3 · ANALIZADOR DE ANUNCIOS (para el panel que aparece en cada anuncio)
// ============================================================================
// ¿a qué búsqueda pertenece este título? (también sirve para tus propios anuncios)
export function matchSearch(title, searches, price) {
  const c = classify({ title, price });
  if (/accesorio|juego|caja|servicio|solo un auricular|varias unidades|mezcla/.test(c.why || "")) return null;
  const inRange = (s) => price == null || (price >= s.min * 0.5 && price <= s.max * 1.3);
  return searches.find((s) => { const t = targetsOf(s); return t && t.includes(c.model) && inRange(s); }) || null;
}
function shopSearch(title, searches, price) {
  const c = classifyShop(title, price);
  return (c && (searches || []).find((s) => s.on !== false && targetsOf(s)?.includes(c.model) && (!price || (price >= s.min && price <= s.max * 1.5)))) || null;
}

const round5 = (x) => Math.max(5, Math.floor(x / 5) * 5);

// Datos que manda el panel: {platform, title, price, description, userId, ship, city}
export async function analyzeListing(data, searches, marketHistory, cfg) {
  const s = matchSearch(data.title, searches, data.price);
  const cl = classify({ title: data.title, desc: data.description || "", price: data.price });
  const out = { ...data, search: s?.name || null, flags: [], verdict: "?", notes: [] };
  // 1) precio de mercado: último dato guardado o búsqueda en vivo en Wallapop
  let med = null, n = 0, source = "";
  const hist = s ? (marketHistory?.[s.name] || []) : [];
  const last = [...hist].reverse().find((p) => p.w);
  if (last && Date.now() - last.t < 3 * 864e5) { med = last.w; n = last.wn || 0; source = "último escaneo"; }
  if (!med && s) {
    try {
      const raw = await wallapopSearch(s, 2);
      const good = wallapopPool(raw).filter((x) => x.c.ok && isMine(s, x.c, x.i.title));
      if (good.length >= 5) { med = Math.round(refPrice(good, cl.variant)); n = good.length; source = "Wallapop ahora"; }
    } catch (e) { out.notes.push("No pude consultar el mercado: " + e.message); }
  }
  out.median = med; out.sample = n; out.source = source;
  // 2) problemas en el texto
  if (!cl.ok && cl.why && cl.why !== "no reconozco el producto") out.flags.push("Ojo: " + cl.why + (cl.hit ? ` («${cl.hit}»)` : ""));
  // 3) vendedor
  if (data.platform === "Wallapop" && data.userId) {
    const u = await wallapopUser(data.userId);
    const t = wallapopTrust(u, !!s?.strict);
    out.seller = { ...u, ok: t.ok, why: t.why };
  } else if (data.platform === "Vinted" && data.userId) {
    const u = await vintedUser(data.userId);
    const t = vintedTrust(u, !!s?.strict);
    out.seller = { name: u.name, reviews: u.reviews, stars: u.rep * 5, country: u.country, ok: t.ok, why: t.why };
  }
  if (out.seller && !out.seller.ok) out.flags.push("Vendedor: " + out.seller.why);
  // 4) números
  if (med && data.price) {
    out.discount = Math.round((1 - data.price / med) * 100);
    const resale = Math.round(med * 0.97);                 // vendes un pelín por debajo de la mediana para rotar rápido
    const costs = data.platform === "Vinted" ? 4 : (data.ship ? 3 : 0); // envío/protección aprox.
    out.resale = resale;
    out.profit = Math.round(resale - data.price - costs);
    out.maxBuy = round5(resale * 0.8 - costs);                // compra máxima para ganar ~20 %
    out.offer = round5(Math.min(data.price * 0.85, out.maxBuy - 5)); // primera oferta sugerida
    const tier = out.discount >= cfg.greatDiscount ? "S" : out.discount >= cfg.goodDiscount ? "A" : out.discount >= cfg.minDiscount ? "B" : "-";
    out.verdict = out.flags.length ? "RIESGO" : tier === "-" ? (data.price <= out.maxBuy ? "NEGOCIAR" : "CARO") : "TIER " + tier;
  } else {
    out.verdict = s ? "SIN DATOS" : "NO VIGILADO";
    if (!s) out.notes.push("Este producto no está en tus búsquedas; añádelo para calcular su precio de mercado.");
  }
  return out;
}

// ============================================================================
//  v3 · CHOLLÓMETRO (ofertas de tiendas → arbitraje con precio de Wallapop)
// ============================================================================
function decodeXml(s) { return String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'"); }
export function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const tag = (t) => decodeXml((b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)<\\/${t}>`)) || [])[1]);
    const mer = b.match(/<pepper:merchant[^>]*name="([^"]*)"[^>]*price="([^"]*)"/) || b.match(/<pepper:merchant[^>]*price="([^"]*)"[^>]*name="([^"]*)"/);
    const priceTxt = mer ? (mer[0].match(/price="([^"]*)"/) || [])[1] : "";
    const merchant = mer ? (mer[0].match(/name="([^"]*)"/) || [])[1] : "";
    const img = (b.match(/<media:content[^>]*url="([^"]+)"/) || b.match(/<media:thumbnail[^>]*url="([^"]+)"/) || [])[1] || "";
    const price = parseFloat(String(priceTxt).replace(/[^\d,.]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", "."));
    items.push({ guid: tag("guid") || tag("link"), title: tag("title"), link: tag("link"), cat: tag("category"), merchant, price: isNaN(price) ? null : price, img, date: Date.parse(tag("pubDate")) || Date.now() });
  }
  return items;
}

export async function scanChollometro(searches, marketHistory, seenShop) {
  const feeds = ["https://www.chollometro.com/rss/nuevos", "https://www.chollometro.com/rss/hot"];
  const all = [];
  for (const f of feeds) {
    try { const r = await fetch(f); if (r.ok) all.push(...parseRss(await r.text())); } catch (e) { /* feed caído */ }
  }
  const uniq = new Map(all.map((i) => [i.guid, i]));
  const out = [];
  for (const i of uniq.values()) {
    if (seenShop[i.guid]) continue;
    const s = i.price ? shopSearch(i.title, searches, i.price) : null;
    if (!s) continue;
    seenShop[i.guid] = Date.now();
    const hist = marketHistory?.[s.name] || [];
    const last = [...hist].reverse().find((p) => p.w);
    const med = last?.w || null;
    const margin = med ? Math.round(med * 0.95 - i.price - 4) : null;
    out.push({ ...i, search: s.name, median: med, margin, arbitrage: margin != null && margin >= Math.max(15, i.price * 0.12), found: Date.now() });
  }
  return out;
}
