const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  msg = $("#msg");
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (n) => "₱" + n.toLocaleString("en-PH");
let token = "",
  admin = false,
  stock = [],
  cart = {},
  email = "",
  busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.classList.add("busy");
  msg.textContent = "";
  try {
    await fn();
  } catch (e) {
    modal.close();
    msg.textContent = e.message;
    scrollTo(0, 0);
  } finally {
    busy = false;
    document.body.classList.remove("busy");
  }
}
async function api(path, data, method = data ? "POST" : "GET") {
  if (!PROJECT || !PUBLISHABLE_KEY)
    throw Error("Connect Supabase in config.js first. See the setup guide.");
  const headers = {
    apikey: PUBLISHABLE_KEY,
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(
    PROJECT.replace(/\/$/, "") +
      (path.startsWith("auth/") ? "/" : "/rest/v1/") +
      path,
    { method, headers, body: JSON.stringify(data) },
  );
  const raw = await res.text(),
    out = raw ? JSON.parse(raw) : null;
  if (!res.ok) {
    if (res.status === 401 && token) {
      reset();
      throw Error("Session expired. Sign in again.");
    }
    throw Error(
      out?.msg || out?.message || out?.error_description || "Request failed",
    );
  }
  return out;
}
function reset() {
  token = email = "";
  admin = false;
  cart = {};
  stock = [];
  login();
}
function login(join = false) {
  main.innerHTML = `<section class="hero"><div class="art"><small>01 / EVERYDAY ESSENTIALS</small><img src="product2.jpg" alt="Essential hoodie"></div><div class="panel"><small>ERIXON / ACCOUNT</small><h1>${join ? "Create account" : "Welcome back"}</h1><p>${join ? "Register to shop and track your orders." : "Sign in to your store dashboard."}</p>
<form><label>Email<input name=email type=email autocomplete=username required></label><label>Password<input name=password type=password minlength=8 autocomplete="${join ? "new" : "current"}-password" placeholder="At least 8 characters" required></label><button>${join ? "Register" : "Sign in"}</button><button type=button class=alt onclick="login(${!join})">${join ? "Back to sign in" : "Create account"}</button></form></div></section>`;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const credentials = Object.fromEntries(new FormData(e.target));
    run(async () => {
      if (join) {
        await api("auth/v1/signup", credentials);
        login();
        msg.textContent =
          "Check your inbox to confirm your email before signing in.";
        return;
      }
      const session = await api(
        "auth/v1/token?grant_type=password",
        credentials,
      );
      token = session.access_token;
      email = session.user.email;
      try {
        admin = (await api("staff?select=uid")).length > 0;
        await loadStore();
      } catch (e) {
        reset();
        throw e;
      }
    });
  };
}
function shell(title, body) {
  main.innerHTML = `<nav><button onclick="run(loadStore)">${admin ? "Inventory" : "Shop"}</button><button class=alt onclick="run(orders)">${admin ? "Manage orders" : "My orders"}</button>${admin ? "" : '<button class=alt onclick="bag()">Bag (<span id=count></span>)</button>'}<button class=alt onclick="run(async()=>{try{await api('auth/v1/logout?scope=local',{})}finally{reset()}})">Sign out</button></nav><p>${admin ? "Admin" : "Customer"} · ${esc(email)}</p><h1>${title}</h1>${body}`;
  count();
  scrollTo(0, 0);
}
function count() {
  if ($("#count"))
    $("#count").textContent = Object.values(cart).reduce((a, b) => a + b, 0);
}
const get = (id) => stock.find((p) => p.id == id);
async function loadStore() {
  stock = await api("stock?order=id.asc");
  for (const id in cart) if (!get(id)) delete cart[id];
  shell(
    admin ? "Inventory" : "Shop the collection",
    `${admin ? '<button onclick="edit()">+ Add variant</button> · ' + stock.length + " variants · " + stock.reduce((s, p) => s + p.qty, 0) + " units" : ""}<p><input type=search placeholder="Search name, category or color" oninput="display(this.value)"></p><div class=grid></div>`,
  );
  display("");
}
function display(q) {
  const groups = new Map();
  for (const p of stock.filter((p) =>
    [p.name, p.category, p.color]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )) {
    const key = admin ? p.id : JSON.stringify([p.name, p.color]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  $(".grid").innerHTML =
    Array.from(groups.values(), (rows) => {
      const p = rows[0];
      return `<article><img src="${esc(p.photo)}" alt="${esc(p.name)}"><h3>${esc(p.name)}</h3><p>${esc(p.category)} · ${esc(p.color)}</p>${admin ? `<p>${esc(p.size)} · ${money(p.price)} · ${p.qty} left</p><div class=row><button onclick="edit(${p.id})">Edit</button><button class=alt onclick="patch(${p.id},{active:${!p.active}})">${p.active ? "Archive" : "Restore"}</button></div>` : `<select aria-label="Size and price">${rows.map((x) => `<option value="${x.id}" ${x.qty ? "" : "disabled"}>${esc(x.size)} · ${money(x.price)} · ${x.qty} left</option>`).join("")}</select><p><button onclick="add(this.closest('article').querySelector('select').value,this)">Add to bag</button></p>`}</article>`;
    }).join("") || "No matching products.";
}
function add(id, b) {
  if (!get(id) || (cart[id] || 0) >= get(id).qty)
    return alert("No more stock for this size.");
  cart[id] = (cart[id] || 0) + 1;
  count();
  b.textContent = "Added ✓";
  setTimeout(() => (b.textContent = "Add to bag"), 900);
}
function bag() {
  let total = 0;
  const items = Object.entries(cart)
    .map(([id, n]) => {
      const p = get(id);
      total += n * p.price;
      return `<article class=row>${esc(p.name)} / ${esc(p.color)} / ${esc(p.size)} × ${n} · ${money(n * p.price)}<button onclick="if(!--cart[${id}])delete cart[${id}];bag()">Remove one</button></article>`;
    })
    .join("");
  shell(
    "Shopping bag",
    items
      ? `${items}<h2>Total ${money(total)}</h2><form><label>Recipient, phone and delivery address (sample data)<input name=destination minlength=5 maxlength=350 required></label>Cash on delivery · Simulated · Free shipping<button>Place demo order</button></form>`
      : "Your bag is empty.",
  );
  if (items)
    $("form").onsubmit = (e) => {
      e.preventDefault();
      const destination = e.target.elements.destination.value;
      run(async () => {
        const oid = await api("rpc/checkout", {
          destination,
          bag: Object.entries(cart).map(([id, n]) => ({
            id: +id,
            n,
            cost: get(id).price,
          })),
        });
        cart = {};
        shell("Order #" + oid + " placed", "View My orders for details.");
        await orders();
      });
    };
}
async function orders() {
  const rows = await api("sales?order=id.desc");
  shell(
    admin ? "Manage orders" : "My orders",
    rows
      .map(
        (o) =>
          `<article><div class=row><b>#${o.id} · ${esc(o.status)}</b>${new Date(o.created).toLocaleString()}</div><p>${esc(o.delivery)}</p>${o.items.map((x) => `<p>${esc(x.label)} × ${x.n} · ${money(x.cost * x.n)}</p>`).join("")}<h3>${money(o.total)} · Demo COD</h3>${admin ? ({ Pending: ["Processing", "Cancelled"], Processing: ["Shipped", "Cancelled"], Shipped: ["Completed"] }[o.status] || []).map((s) => `<button onclick="advance(${o.id},'${s}')">Mark ${s}</button>`).join(" ") : ""}</article>`,
      )
      .join("") || "No orders yet.",
  );
}
function advance(oid, next_state) {
  if (confirm("Mark order " + next_state + "?"))
    run(async () => {
      await api("rpc/advance", { oid, next_state });
      await orders();
    });
}
function patch(id, data) {
  run(async () => {
    await api(id ? "stock?id=eq." + id : "stock", data, id ? "PATCH" : "POST");
    await loadStore();
  });
}
function edit(id) {
  const p = get(id) || {};
  modal.innerHTML = `<form><h2>Product variant</h2>${["name", "category", "size", "color", "price", "qty"].map((k) => `<label>${k}<input name="${k}" required value="${esc(p[k] ?? "")}" ${["price", "qty"].includes(k) ? "type=number min=" + (k === "price" ? 1 : 0) : "maxlength=60"}></label>`).join("")}<label>Photo <select name=photo>${Array.from({ length: 8 }, (_, i) => `<option ${p.photo === "product" + (i + 1) + ".jpg" ? "selected" : ""}>product${i + 1}.jpg</option>`).join("")}</select></label><button>Save</button><button class=alt type=button onclick="this.closest('dialog').close()">Cancel</button></form>`;
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    modal.close();
    patch(id, Object.fromEntries(new FormData(e.target)));
  };
  modal.showModal();
}
login();
