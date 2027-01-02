// remote/fixed-view.js - B-2962 (V2 Stage 2): the phone's "Fixed costs & worth" view inside the Cash tab (Cash | Margin | Goal | Fixed costs & worth). READ-ONLY:
// no button here sends anything. The laptop words everything (lib/sustain-fixed-view.js buildFixedRemote, published as p.dashboard.extra.sustainFixed).
// V2 off: returns at once. V2 on: adds its mode button and its host to the page; without the laptop's block (an older version) the button stays hidden.
(function () {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2")) return;
  const $ = (id) => document.getElementById(id);
  const PILL = { good: "s-pill-good", warn: "s-pill-warn", bad: "s-pill-bad", info: "s-pill-info" };
  let block = null, drawn = "";
  const open = new Set(); // opened month rows (memory only)
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }
  const pane = () => $("cashFlowPane");
  const mode = () => { const p = pane(); return p ? p.dataset.cfmMode : ""; };

  const strip = $("cfmMode"), goal = $("cfmGoalHost");
  const btn = el("button", "cfm-tab", "Fixed costs & worth");
  btn.type = "button"; btn.dataset.mode = "fixed"; btn.hidden = true; btn.setAttribute("aria-pressed", "false");
  if (strip) { strip.append(btn); strip.setAttribute("aria-label", "Cash Flow views"); strip.addEventListener("click", () => setTimeout(() => draw(true), 0)); }
  if (goal) { const h = el("div", "mgm-host"); h.id = "cfmFixedHost"; goal.after(h); }

  const note = (t) => el("p", "cfm-note cfm-keep", t);
  function card(key, title, summary) {
    const c = el("section", "cfm-card mv2-card");
    c.dataset.fixed = key;
    c.append(self.ShopperMarginV2.head(title, summary));
    return c;
  }
  function table(hd, rows, cls) {
    const t = el("table", "mgm-mini " + cls), hr = t.createTHead().insertRow(), b = t.createTBody();
    hd.forEach((h, i) => { const th = el("th", i ? "num" : "", h); th.scope = "col"; hr.append(th); });
    rows.forEach((r) => { const tr = b.insertRow(); r.forEach((v, i) => { const td = tr.insertCell(); if (i) td.className = "num"; td.textContent = v; }); });
    return t;
  }
  function household(h) {
    const c = card("household", "Household trend (totals)", h.summary);
    if (h.rows.length) {
      const w = el("div", "mv2-scroll cfm-keep"), t = table(h.head, h.rows, "fvm-hh");
      Array.prototype.forEach.call(t.tBodies[0].rows, (tr, i) => { const m = /^(\S+)(.*)$/.exec(h.rows[i][0]); if (m) { tr.cells[0].textContent = m[2]; tr.cells[0].prepend(el("span", "fvm-month", m[1])); } }); // "2026-10" stays whole, "(so far)" may wrap
      w.append(t);
      c.append(w);
    }
    h.notes.forEach((t) => c.append(note(t)));
    return c;
  }
  function amex(a) {
    const c = card("amex", "AMEX and tax", a.summary);
    a.lines.forEach((l) => { const r = el("div", "gvm-fl"); r.append(el("span", "gvm-fl-label", l[0]), el("span", "gvm-fl-val", l[1])); c.append(r); });
    a.notes.forEach((t) => c.append(note(t)));
    return c;
  }
  function worth(w) {
    const c = card("worth", "Business worth at each month-end", w.summary);
    if (w.rows.length) {
      const t = table(w.head, w.rows.map((r) => r.cells), "fvm-worth");
      Array.prototype.slice.call(t.tBodies[0].rows).forEach((tr, i) => {
        const r = w.rows[i], b = el("button", "mv2-row-btn"), d = el("tr", "mv2-detail"), td = d.insertCell(), dl = el("div", "mv2-dl"), car = el("span", "mv2-caret", "\u25B8");
        b.type = "button"; car.setAttribute("aria-hidden", "true");
        b.append(car, el("span", null, r.cells[0]));
        b.setAttribute("aria-label", `${r.cells[0]}: more figures`);
        d.id = "fvmWorthDetail" + i; b.setAttribute("aria-controls", d.id);
        tr.cells[0].textContent = ""; tr.cells[0].append(b);
        td.colSpan = 4;
        r.detail.forEach((v, j) => { const x = el("div"); x.append(el("span", null, w.detailHead[j]), el("b", null, v)); dl.append(x); });
        td.append(dl);
        if (r.reason) td.append(note(r.reason));
        const set = (on) => { d.hidden = !on; b.setAttribute("aria-expanded", String(on)); if (on) open.add(r.cells[0]); else open.delete(r.cells[0]); };
        set(open.has(r.cells[0]));
        tr.classList.add("mv2-row");
        tr.addEventListener("click", () => set(d.hidden));
        tr.after(d);
      });
      c.append(t);
    }
    if (w.top) c.append(note(w.top));
    w.notes.forEach((t) => c.append(note(t)));
    return c;
  }
  function plan(p) {
    const c = card("plan", "Recurring payments learned", p.summary);
    c.append(note(p.note));
    const list = (title, count, rows, empty) => {
      const h = el("h4", "fvm-sub", title + " ");
      h.append(el("span", "count s-v2-badge", count));
      c.append(h);
      if (!rows.length) { c.append(note(empty)); return; }
      const ul = el("ul", "fvm-plan");
      rows.forEach((r) => { const li = el("li"); li.append(el("span", "fvm-who", r.who), el("b", null, r.amount), el("span", "fvm-meta", r.meta)); ul.append(li); });
      c.append(ul);
    };
    if (p.todoCount + p.doneCount) {
      list("To confirm", p.todoCount, p.todo, "Everything is confirmed.");
      if (p.doneCount) list("Confirmed", p.doneCount, p.done, "");
    }
    return c;
  }

  // B-3152: what changed the worth, and the household months, as charts above the exact cards. The laptop's own words give the figures (whole dollars).
  const C = self.ShopperChart, picked = {};
  function charts(host) {
    if (!C || !C.cfvWorthCard) return;
    if (block.worth && block.worth.rows.length) host.append(C.cfvWorthCard(C.cfvWorthWords(block.worth.rows), picked, { slack: 5 }));
    const rows = block.household ? block.household.rows.map((r) => ({ month: r[0].slice(0, 7), partial: /so far/.test(r[0]), out: C.cfvNum(r[1]), in: C.cfvNum(r[2]) })) : [];
    if (rows.length) host.append(C.cfvHouseholdCard(rows));
  }

  function draw(force) {
    const host = $("cfmFixedHost"), p = pane();
    if (!host || !p) return;
    btn.hidden = !block && mode() !== "fixed";
    const key = JSON.stringify([block ? block.at : 0, block && block.plan ? block.plan.summary : "", mode(), p.hidden]);
    if (!force && key === drawn) return;
    drawn = key;
    host.textContent = "";
    if (mode() !== "fixed") return;
    if (!block) { host.append(el("p", "muted small", "Nothing computed yet. Press Recompute on the laptop's Cash Flow page.")); return; }
    const h = el("div", "fvm-head");
    h.append(el("span", "mv2-pill " + (PILL[block.tone] || PILL.info), block.pill));
    if (block.asOf) h.append(el("span", "fvm-asof", block.asOf));
    host.append(h, el("p", "fvm-where", "Recompute, Confirm / Dismiss and Leave out are on the laptop (Cash Flow \u2192 Fixed costs & worth)."));
    charts(host);
    if (block.household) host.append(household(block.household));
    if (block.amex) host.append(amex(block.amex));
    if (block.worth) host.append(worth(block.worth));
    if (block.plan) host.append(plan(block.plan));
  }
  function render(p) {
    const ex = p && p.dashboard && p.dashboard.extra;
    block = ex && ex.sustainFixed && typeof ex.sustainFixed === "object" ? ex.sustainFixed : null;
    draw(false);
  }
  self.ShopperFixedView = { render, shown() { draw(true); } };
})();
