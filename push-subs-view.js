// remote/push-subs-view.js - B-2924 (v2.0.315). The phone's Settings -> Notifications card: "N phones get pushes", each phone with the day it was last seen
// and a Remove button (deletes that push_subs row). Read-only apart from Remove. Built with textContent only. Rules: remote/push-subs-lib.js (generated).
// The list never reads or shows a subscription or an endpoint; "This phone" is the row tagged with this phone's own id.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function toast(text, isError) {
    const t = $("toast");
    if (!t) return;
    t.textContent = text;
    t.hidden = false;
    t.classList.toggle("error", !!isError);
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 3500);
  }
  const L = () => self.ShopperPushSubsLib;
  const rest = (p, o) => (self.ShopperRemote ? self.ShopperRemote.sb(p, o) : Promise.resolve({ ok: false, reason: "not connected" }));
  let state = { rows: [], ok: null, reason: "" };
  let busy = false;

  function myId() {
    try { return String(JSON.parse(localStorage.getItem(L().PUSH_PHONE_ID_KEY) || "null") || ""); } catch (e) { return ""; }
  }

  function draw() {
    const host = $("stgPushSubsHost");
    if (!host || !L()) return;
    host.textContent = "";
    const card = el("section", "section stg-card push-subs-card");
    card.appendChild(el("h3", "section-head", "Notifications"));
    if (state.ok === null) { card.appendChild(el("p", "muted small", "Reading the phones...")); host.appendChild(card); return; }
    if (!state.ok) { card.appendChild(el("p", "muted small", "Could not read the phone list (" + (state.reason || "no answer") + ")." )); host.appendChild(card); return; }
    card.appendChild(el("p", "push-subs-count", L().phonesLine(state.rows.length)));
    const me = myId();
    for (const r of state.rows) {
      const row = el("div", "stg-row push-sub-row");
      const txt = el("div", "push-sub-text");
      txt.appendChild(el("div", null, r.name + (me && r.phoneId === me ? " (this phone)" : "")));
      txt.appendChild(el("div", "muted small", L().seenWords(r.updatedAt)));
      row.appendChild(txt);
      const rm = el("button", "ghost-btn push-sub-remove", "Remove");
      rm.type = "button";
      rm.setAttribute("aria-label", "Remove this phone from pushes: " + r.name);
      rm.addEventListener("click", () => remove(rm, r));
      row.appendChild(rm);
      card.appendChild(row);
    }
    if (state.rows.length > 1) card.appendChild(el("p", "muted small", "Pushes arrive twice when two rows are for the same phone. Remove the old ones."));
    host.appendChild(card);
  }

  async function remove(btn, r) {
    if (busy) return;
    const ask = typeof inPageConfirm === "function" ? inPageConfirm : null;
    if (ask && !(await ask(btn, "Remove this " + r.name + " from pushes? It stops getting pushes until you open Shopper on it again.", { yes: "Remove", no: "Keep" }))) return;
    busy = true;
    btn.disabled = true;
    try {
      const res = await L().removeSub(rest, r.endpoint);
      toast(res.ok ? "Removed" : "Not removed: " + res.reason, !res.ok);
    } finally { busy = false; }
    await load();
  }

  async function load() {
    if (!L()) return;
    const got = await L().listSubs(rest);
    state = { rows: got.rows, ok: got.ok, reason: got.reason };
    draw();
  }

  self.ShopperPushSubsView = Object.freeze({ shown: () => { draw(); return load(); }, draw, load });
})();
