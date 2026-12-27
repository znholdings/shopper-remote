// remote/packing-view.js - B-1426 / B-1429 (v2.0.92). Packing data on the
// phone's Ship tab: a "Packing data" button opens a full-screen sheet with the
// SAME form the laptop page has (remote/packing-lib.js is the generated copy
// of lib/packing-form.js + lib/packing-form-view.js). ⚠ Owns no rules: every
// tap is a whitelisted command (lib/remote-protocol.js packing*) the laptop
// answers and checks; nothing here reaches ScanPower, a listing or a run.
//
// The laptop must be there - the same rule as Manual Print: a command the
// laptop did not pick up within 50 s is refused (never run late) and the
// phone takes it back at 60 s (remote/manual-print-view.js runCommand).
// Classic script: sets self.ShopperPackingView, draws its button into
// #packingHost (index.html, the Ship tab). Built with textContent only.
(function (root) {
  "use strict";
  const OFFLINE = "The computer isn't connected - try again when it is.";
  let cur = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  const mp = () => root.ShopperManualPrint || null;
  // v2.0.119 (B-1606): the progress of a plan being made arrives in the state the app already polls (projection field packingProgress);
  // app.js hands it to pushProgress and the open Plan tab draws it. (The relay runs one command at a time, so a "progress" command could not answer mid-plan.)
  const feed = new Set();
  let lastProgress = null;
  function progressFeed(fn) { feed.add(fn); if (lastProgress) { try { fn(lastProgress); } catch (e) { /* a screen that is gone */ } } return () => { feed.delete(fn); }; }
  function pushProgress(p) { lastProgress = p && typeof p === "object" ? p : null; for (const fn of [...feed]) { try { fn(lastProgress); } catch (e) { feed.delete(fn); } } }

  // name, payload -> the laptop's answer object; throws Error(plain words) when there is none.
  async function api(name, payload) {
    const M = mp();
    if (!M || typeof M.runCommand !== "function") throw new Error(OFFLINE);
    const out = await M.runCommand(name, payload || {});
    if (out.status === "done" && out.result && typeof out.result === "object") return out.result;
    if (out.status === "offline" || (out.status === "rejected" && /was not connected/.test(String(out.reason || "")))) throw new Error(OFFLINE);
    if (out.status === "not sent") throw new Error("That did not reach the computer.");
    if (out.status === "timeout") throw new Error("The computer did not answer in 3 minutes.");
    if (out.status === "rejected") throw new Error("The computer refused it" + (out.reason ? " - " + out.reason : "") + ".");
    throw new Error(out.reason || "The computer gave no answer.");
  }

  function close() {
    if (!cur) return;
    cur.overlay.remove();
    document.removeEventListener("keydown", cur.onKey);
    document.body.classList.remove("pk-open");
    cur = null;
  }

  // The full-screen sheet (head + Close + Esc); returns the body to draw into.
  function openSheet(label) {
    if (cur) close();
    const overlay = el("div", "pk-overlay");
    const sheet = el("div", "pk-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", label);
    const head = el("div", "pk-sheet-head");
    const x = el("button", "pk-sheet-x", "Close");
    x.type = "button";
    x.addEventListener("click", close);
    // v2.0.113 (B-1553): the app menu stays reachable on every packing tab - this header never scrolls away; "Menu" closes the sheet and opens the sidebar.
    const menu = el("button", "pk-sheet-x pk-sheet-menu", "Menu");
    menu.type = "button";
    menu.setAttribute("aria-label", "Open the app menu");
    menu.addEventListener("click", () => {
      close();
      const burger = document.getElementById("navBtn");
      if (burger && typeof burger.click === "function") burger.click();
    });
    const btns = el("div", "pk-sheet-btns");
    btns.append(menu, x);
    head.append(el("div", "pk-sheet-title", label), btns);
    const host = el("div", "pk-sheet-body");
    sheet.append(head, host);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
    document.body.classList.add("pk-open");
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    cur = { overlay, onKey };
    return host;
  }

  function open() {
    const P = root.ShopperPacking;
    if (!P || typeof P.mountPackingUi !== "function") return;
    if (cur && cur.main) return; // B-1914: already open - a second "Plan boxes" pick keeps the plan on screen
    const host = openSheet("Packing data");
    if (cur) cur.main = true;
    P.mountPackingUi(host, { api, surface: "phone", canSeed: true, progressFeed, fold: self.ShopperFold });
  }

  // B-1512 (v2.0.106): the Inventory row's "Packing" button - the one-product form (lib/packing-product-form.js) for that ASIN.
  // B-1515 (v2.0.107): p.onSaved() runs after a save closes the sheet (the Stock rows refresh their badges).
  // `apiFn` is injectable for a test; the default is the laptop command line above.
  function openProduct(p, apiFn) {
    const P = root.ShopperPacking;
    if (!P || typeof P.drawProductForm !== "function" || !p || !p.asin) return null;
    const call = apiFn || api;
    const sheet = openSheet("Packing data");
    const host = el("div", "pk-root pk-phone");
    sheet.appendChild(host);
    host.appendChild(el("div", "pk-note", "Asking the computer..."));
    Promise.resolve().then(() => call("packingProduct", { asin: p.asin, msku: p.msku || "", title: p.title || "" })).then((r) => {
      if (!cur || !host.isConnected) return;
      host.textContent = "";
      if (!r || !r.ok || !r.row) { host.appendChild(el("div", "pk-msg pk-msg-bad", (r && r.error) || "Could not read this product's packing data.")); return; }
      P.drawProductForm(host, { api: call, surface: "phone", doc: document, row: r.row, onNext: typeof p.onNext === "function" ? () => { close(); p.onNext(); } : undefined, onSaved: () => { close(); if (typeof p.onSaved === "function") { try { p.onSaved(); } catch (e) { /* the badge refresh must never break the sheet */ } } }, onCancel: close });
    }).catch((err) => {
      host.textContent = "";
      host.appendChild(el("div", "pk-msg pk-msg-bad", String((err && err.message) || err)));
    });
    return host;
  }

  function mount(host) {
    if (!host || host.__pk) return;
    host.__pk = true;
    const wrap = el("div", "pk-entry");
    const b = el("button", "rc-btn pk-entry-btn", "Packing data");
    b.type = "button";
    b.addEventListener("click", open);
    wrap.append(b);
    // B-2069 (v2.0.158): the caption sits behind an ⓘ beside the button.
    if (self.ShopperInfoTip) self.ShopperInfoTip.add(wrap, "Size, weight and prep for the products in a shipment.", { id: "ship-pk", after: b });
    else wrap.append(el("div", "pk-entry-note", "Size, weight and prep for the products in a shipment."));
    host.appendChild(wrap);
  }

  // B-1451: the phone menu's "Packing planner" button (#tabPacking, remote/index.html) opens the sheet straight away.
  function wireMenu() {
    const t = typeof document !== "undefined" && document.getElementById ? document.getElementById("tabPacking") : null;
    if (t && !t.__pk) { t.__pk = true; t.addEventListener("click", open); }
  }
  // B-1914 (v2.0.146): picking any other page in the drawer leaves the sheet (it used to stay on top of the page the pick opened).
  function wireLeave() {
    const nav = typeof document !== "undefined" && document.getElementById ? document.getElementById("phoneNav") : null;
    if (!nav || nav.__pkLeave) return;
    nav.__pkLeave = true;
    nav.addEventListener("click", (e) => {
      const t = e.target && e.target.closest ? e.target.closest(".tab") : null;
      if (!t || t.id === "tabPacking") return;
      close();
    });
  }
  root.ShopperPackingView = Object.freeze({ open, openProduct, close, mount, api, pushProgress, _current: () => cur });
  if (typeof document !== "undefined" && document.getElementById) { mount(document.getElementById("packingHost")); wireMenu(); wireLeave(); }
})(typeof self !== "undefined" ? self : globalThis);
