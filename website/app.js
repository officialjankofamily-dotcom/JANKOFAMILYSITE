"use strict";
const $ = (id) => document.getElementById(id);
const CART_KEY = "jankofamily-cart";
const money = (cents) => "S$" + (cents / 100).toLocaleString("en-SG", { minimumFractionDigits: 2 });
const natural = (a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

let cards = [];
let loaded = false;
let loading = null;
let cart = readCart(); // { cardId: quantity }

/* ---------- Reading the Google Sheet ---------- */

function parseCsv(text) {
  const rows = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

// Accepts a file in images/, a full web link, or a Google Drive share link.
function imageUrl(value) {
  if (!value) return "";
  const drive = value.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?.*?id=)([\w-]+)/);
  if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w800`;
  if (/^https?:\/\//i.test(value)) return value;
  return "images/" + value.replace(/^images\//, "").split("/").map(encodeURIComponent).join("/");
}

function toCards(rows) {
  const head = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim().toUpperCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const at = {
    name: col("PRODUCT NAME", "NAME", "CARD NAME"),
    set: col("SET", "CATEGORY"),
    number: col("CARD NUMBER", "NUMBER", "CARD NO"),
    stock: col("STOCK", "QTY", "QUANTITY"),
    price: col("PRICING", "PRICE"),
    image: col("IMAGE", "PHOTO", "PICTURE"),
  };
  if (at.name < 0 || at.stock < 0 || at.price < 0) throw new Error("Sheet is missing a needed column");

  const byId = new Map();
  rows.slice(1).forEach((row, i) => {
    const get = (key) => (at[key] < 0 ? "" : (row[at[key]] || "").trim());
    const name = get("name");
    if (!name) return;
    const digits = get("price").replace(/[^\d.]/g, "");
    const price = Math.round(parseFloat(digits) * 100);
    const stock = Math.floor(Number(get("stock").replace(/,/g, "")));
    if (!(price > 0)) { console.warn(`Row ${i + 2} (${name}) has no price, so it is hidden.`); return; }
    if (!(stock > 0)) return; // sold out
    const set = get("set") || "Other cards";
    const number = get("number");
    let id = [set, number, name].join("|").toLowerCase();
    // Same card listed twice at another price, for example another condition
    if (byId.has(id)) id += "|" + price;
    if (byId.has(id)) { byId.get(id).stock += stock; return; }
    byId.set(id, { id, name, set, number, stock, price, image: imageUrl(get("image")) });
  });
  return [...byId.values()];
}

async function fetchSheet() {
  const base = `https://docs.google.com/spreadsheets/d//1dmY--9bBjqzuA-ak3bGLcOKZqbaPjjoQWKm0FTk36mQ/edit?usp=sharing${SHOP.sheetId}`;
  const urls = [
    `${base}/export?format=csv&gid=${SHOP.sheetTab}`,
    `${base}/gviz/tq?tqx=out:csv&headers=1&gid=${SHOP.sheetTab}`,
  ];
  let problem;
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error("Sheet answered " + res.status);
      return toCards(parseCsv(await res.text()));
    } catch (e) { problem = e; }
  }
  throw problem;
}

function load() {
  loading ||= fetchSheet().then((next) => {
    cards = next;
    loaded = true;
    fillSets();
    matchCartToStock();
    render();
    return true;
  }).catch((e) => {
    console.error(e);
    if (!loaded) {
      $("status").textContent = "The card list didn't load. Check your connection and try again.";
      $("status").append(button("plain", "Try again", () => { $("status").textContent = "Loading cards…"; load(); }));
    }
    return false;
  }).finally(() => { loading = null; });
  return loading;
}

/* ---------- Card list ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(className, text, onClick, label) {
  const b = el("button", className, text);
  b.type = "button";
  if (label) b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

function fillSets() {
  const select = $("set"), chosen = select.value;
  const sets = [...new Set(cards.map((c) => c.set))];
  select.replaceChildren(new Option("All sets", ""), ...sets.map((s) => new Option(s, s)));
  select.value = sets.includes(chosen) ? chosen : "";
}

const wide = matchMedia("(min-width:1080px)");
const medium = matchMedia("(min-width:700px)");
const columns = () => (wide.matches ? 6 : medium.matches ? 4 : 2);

function render() {
  if (!loaded) return;
  const words = $("q").value.toLowerCase().split(/\s+/).filter(Boolean);
  const set = $("set").value, sort = $("sort").value;
  const found = cards.filter((c) => {
    const text = `${c.name} ${c.number} ${c.set}`.toLowerCase();
    return (!set || c.set === set) && words.every((w) => text.includes(w));
  });

  const groups = new Map();
  if (sort === "set") {
    for (const c of found) groups.set(c.set, [...(groups.get(c.set) || []), c]);
    for (const list of groups.values()) list.sort((a, b) => natural(a.number, b.number) || natural(a.name, b.name));
  } else if (found.length) {
    found.sort((a, b) => (sort === "low" ? a.price - b.price : b.price - a.price));
    groups.set(set || "All sets", found);
  }

  $("status").textContent = found.length
    ? `${found.length} ${found.length === 1 ? "card" : "different cards"} in stock`
    : cards.length ? "No cards match. Try a shorter name or choose All sets." : "Everything is sold out right now. Check back soon.";

  $("stock").replaceChildren(...[...groups].map(([title, list]) => {
    const section = el("section", "set");
    const head = el("div", "set-head");
    head.append(el("h2", "", title), el("p", "", `${list.length} in stock`));
    const binder = el("ul", "binder");
    list.forEach((c) => binder.append(pocket(c, sort !== "set")));
    const gaps = (columns() - (list.length % columns())) % columns();
    for (let i = 0; i < gaps; i++) {
      const gap = el("li", "pocket vacant");
      gap.setAttribute("aria-hidden", "true");
      binder.append(gap);
    }
    section.append(head, binder);
    return section;
  }));
}

function pocket(c, showSet) {
  const li = el("li", "pocket");
  let face;
  if (c.image) {
    face = button("face", "", () => {
      $("zoomImg").src = c.image;
      $("zoomImg").alt = c.name;
      $("zoom").showModal();
    }, `Enlarge photo of ${c.name}`);
    const img = el("img");
    img.loading = "lazy";
    img.alt = "";
    img.onerror = () => face.replaceWith(el("div", "face", "No photo yet"));
    img.src = c.image;
    face.append(img);
  } else face = el("div", "face", "No photo yet");

  const details = [showSet && c.set, c.number].filter(Boolean).join(", ");
  li.append(face, el("h3", "", c.name));
  if (details) li.append(el("p", "meta", details));
  const buy = el("div", "buy");
  const price = el("p", "price");
  price.append(el("strong", "", money(c.price)), el("span", "", `${c.stock} left`));
  const control = el("div");
  control.dataset.card = c.id;
  drawControl(control, c);
  buy.append(price, control);
  li.append(buy);
  return li;
}

function drawControl(box, c) {
  box.replaceChildren(cart[c.id]
    ? stepper(c)
    : button("gold", "Add to cart", () => setQty(c, 1), `Add ${c.name} ${c.number} to cart`));
}

function stepper(c) {
  const box = el("div", "step");
  const less = button("", "−", () => setQty(c, cart[c.id] - 1), `Remove one ${c.name}`);
  const more = button("", "+", () => setQty(c, cart[c.id] + 1), `Add one more ${c.name}`);
  less.dataset.act = "less";
  more.dataset.act = "more";
  more.disabled = cart[c.id] >= c.stock;
  box.append(less, el("span", "", String(cart[c.id])), more);
  return box;
}

/* ---------- Cart ---------- */

function readCart() {
  const clean = Object.create(null);
  try {
    for (const [id, n] of Object.entries(JSON.parse(localStorage.getItem(CART_KEY)) || {}))
      if (Number.isInteger(n) && n > 0) clean[id] = n;
  } catch { /* storage blocked or damaged: start empty */ }
  return clean;
}
function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* cart lasts for this visit only */ }
}

function setQty(c, qty) {
  const active = document.activeElement;
  const area = active?.closest("#cart") ? $("cartLines") : $("stock");
  const act = active?.dataset.act;
  qty = Math.min(qty, c.stock);
  if (qty > 0) cart[c.id] = qty; else delete cart[c.id];
  saveCart();
  $("cartNotice").hidden = true;
  document.querySelectorAll("#stock [data-card]").forEach((box) => { if (box.dataset.card === c.id) drawControl(box, c); });
  drawCart();
  // Keep keyboard focus on the control that was just used
  const box = [...area.querySelectorAll("[data-card]")].find((b) => b.dataset.card === c.id);
  const next = box?.querySelector(`[data-act="${act || "more"}"]:not(:disabled)`) || box?.querySelector("button:not(:disabled)");
  (next || (area === $("cartLines") ? $("cartClose") : null))?.focus();
}

// Someone may have bought a card since it was added.
function matchCartToStock() {
  const changes = [];
  for (const id of Object.keys(cart)) {
    const c = cards.find((x) => x.id === id);
    if (!c) { changes.push(`${id.split("|")[2]} is no longer available and was removed.`); delete cart[id]; }
    else if (cart[id] > c.stock) { changes.push(`Only ${c.stock} of ${c.name} left, so your quantity was lowered.`); cart[id] = c.stock; }
  }
  if (changes.length) {
    saveCart();
    $("cartNotice").textContent = changes.join(" ");
    $("cartNotice").hidden = false;
  }
  drawCart();
}

const cartItems = () => cards.filter((c) => cart[c.id]);
const cartTotal = () => cartItems().reduce((sum, c) => sum + c.price * cart[c.id], 0);

function drawCart() {
  const items = cartItems();
  $("cartCount").textContent = Object.values(cart).reduce((a, b) => a + b, 0);
  $("cartLines").replaceChildren(...items.map((c) => {
    const li = el("li");
    const what = el("div");
    what.append(el("h3", "", c.name), el("p", "meta", [c.set, c.number].filter(Boolean).join(", ")));
    const box = el("div");
    box.dataset.card = c.id;
    box.append(stepper(c));
    li.append(what, el("strong", "", money(c.price * cart[c.id])), box);
    return li;
  }));
  $("cartEmpty").hidden = items.length > 0;
  $("cartFoot").hidden = items.length === 0;
  $("total").textContent = money(cartTotal());
  $("orderText").hidden = true;
  $("copyMsg").textContent = "Copy your order, then paste it to us in chat.";
}

function orderText() {
  const lines = cartItems().map((c) =>
    `${cart[c.id]} x ${c.name} (${[c.set, c.number].filter(Boolean).join(", ")}) ${money(c.price * cart[c.id])}`);
  return [`${SHOP.name} order`, "", ...lines, "", `Total: ${money(cartTotal())}`].join("\n");
}

async function copyOrder() {
  const text = orderText();
  try {
    await navigator.clipboard.writeText(text);
    $("copyMsg").textContent = "Order copied. Paste it to us in chat.";
  } catch {
    $("orderText").value = text;
    $("orderText").hidden = false;
    $("orderText").select();
    $("copyMsg").textContent = "Your browser blocked copying. Select the text below and copy it.";
  }
}

/* ---------- Start ---------- */

if (SHOP.logo) {
  const logo = el("img");
  logo.src = SHOP.logo;
  logo.alt = SHOP.name;
  $("brand").replaceChildren(logo);
}
for (const [label, url] of [["Open Telegram", SHOP.telegram], ["Open Instagram", SHOP.instagram]]) {
  if (!/^https:\/\//.test(url)) continue;
  const a = el("a", "", label);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  $("links").append(a);
}
$("finder").addEventListener("submit", (e) => e.preventDefault());
$("q").addEventListener("input", render);
$("set").addEventListener("change", render);
$("sort").addEventListener("change", render);
wide.addEventListener("change", render);
medium.addEventListener("change", render);
$("cartOpen").addEventListener("click", () => { $("cart").showModal(); load(); });
$("cartClose").addEventListener("click", () => $("cart").close());
$("cart").addEventListener("click", (e) => {
  if (e.target === $("cart") && e.clientX < $("cart").getBoundingClientRect().left) $("cart").close();
});
$("cart").addEventListener("close", () => { $("cartNotice").hidden = true; });
$("copy").addEventListener("click", copyOrder);
$("clear").addEventListener("click", () => { cart = Object.create(null); saveCart(); drawCart(); render(); $("cartClose").focus(); });
$("zoomClose").addEventListener("click", () => $("zoom").close());
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
load();
