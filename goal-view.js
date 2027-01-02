// remote/goal-view.js - B-2560 (v2.0.232): the phone's "Goal" view inside the Cash tab (Cash | Margin | Goal).
// The laptop words everything (lib/sustain-goal-view.js buildGoalRemote - the same lib the laptop's Spend goal section draws from) and Main
// publishes it in the dashboard extra (p.dashboard.extra.sustainGoal); this file only lays it out: the verdict pill and headline, the lead
// figure with its dated rows, and the cash check with its day-by-day walk in a fold. Owns no numbers and no rules.
// B-3138: no daily suggestion, no Apply, no formula, no 60-day strip - an older laptop's are not drawn.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const TONE = { good: "ai-banner-info", warn: "ai-banner-warn", bad: "ai-banner-warn", info: "" };
  const Q_TONE = { good: "gvm-good", bad: "gvm-bad", warn: "gvm-warn" };
  let block = null;
  let drawn = "";

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  const mode = () => { const p = $("cashFlowPane"); return p ? p.dataset.cfmMode : ""; };
  const visible = () => { const p = $("cashFlowPane"); return !!(p && !p.hidden); };
  const shownNow = () => visible() && mode() === "goal";

  function card(title, head) {
    const c = el("section", "cfm-card gvm-card");
    const h = el("div", "cfm-card-head");
    h.append(el("h3", "cfm-h", title));
    if (head) h.append(head);
    c.append(h);
    return c;
  }
  function note(text) { return el("p", "cfm-note cfm-keep", text); }

  // B-3128: "January's spend goal [$75,000] Save" - the laptop page's box (cashflow/monthly-goal-box.js; the limits, the reading and the question are
  // lib/monthly-goal-typed.js, copied here because this is a classic script). One node that the redraws put back, so typed text stays. The laptop
  // checks the amount and the month again and writes the sheet.
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MG_MIN = 1000, MG_MAX = 300000;
  const MG_NOTE = "Next month starts from this goal plus your growth %.";
  const usd = (n) => "$" + Math.round(Number(n)).toLocaleString("en-US");
  const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).slice(0, 7);
  const mg = { node: null, use: null, input: null, save: null, said: null, label: null, typed: false, busy: false, saved: null };
  function mgCurrent(month) { // dollars, or null when this month's goal is not known here
    const g = block && block.monthGoal;
    const pub = g && g.month === month ? Math.round(g.cents / 100) : null;
    if (mg.saved && (mg.saved.month !== month || mg.saved.dollars === pub || Date.now() - mg.saved.at > 10 * 60 * 1000)) mg.saved = null;
    return mg.saved ? mg.saved.dollars : pub; // the amount just saved, until the laptop publishes it
  }
  function mgShow() {
    const month = thisMonth(), cur = mgCurrent(month);
    mg.label.textContent = MONTHS[Number(month.slice(5, 7)) - 1] + "'s spend goal";
    if (!mg.typed) mg.input.value = cur == null ? "" : usd(cur);
    mg.input.disabled = mg.save.disabled = mg.busy;
    mg.save.textContent = mg.busy ? "Saving..." : "Save";
    const hold = block && block.holdCents ? Math.round(block.holdCents / 100) : null; // B-3132: the advice's own amount
    mg.use.hidden = hold == null || hold === cur || mg.busy;
    if (hold != null) { mg.use.textContent = `Use ${usd(hold)}`; mg.use.dataset.dollars = String(hold); }
  }
  async function mgSave() {
    if (mg.busy) return;
    const month = thisMonth(), cur = mgCurrent(month), name = MONTHS[Number(month.slice(5, 7)) - 1];
    const s = mg.input.value.trim();
    const n = /^\$?\s*(\d+|\d{1,3}(,\d{3})+)$/.test(s) ? Number(s.replace(/[$,\s]/g, "")) : NaN;
    if (!Number.isInteger(n) || n < MG_MIN || n > MG_MAX) { mg.said.textContent = `Type a whole dollar amount from ${usd(MG_MIN)} to ${usd(MG_MAX)}.`; return; }
    if (n === cur) { mg.typed = false; mgShow(); mg.said.textContent = `${name}'s goal is already ${usd(n)}.`; return; }
    if (typeof self.inPageConfirm !== "function") return; // no confirm card = nothing is sent
    if (!(await self.inPageConfirm(mg.save, cur == null ? `Set ${name}'s goal to ${usd(n)}?` : `Change ${name}'s goal from ${usd(cur)} to ${usd(n)}?`)) || mg.busy) return;
    const R = self.ShopperRemote;
    mg.busy = true; mg.said.textContent = "Sent to the laptop, saving to the sheet..."; mgShow();
    let status = "not sent", row = null;
    try {
      const id = await R.sendCommand("monthlyGoalSet", { monthlyDollars: n, month });
      if (id) { status = await R.waitFor(id); row = await R.commandRow(id); }
    } catch (e) { /* said below */ }
    mg.busy = false;
    if (status === "done") { mg.saved = { month, dollars: n, at: Date.now() }; mg.typed = false; mg.said.textContent = (row && row.result && row.result.note) || `${name}'s goal is now ${usd(n)}.`; }
    else if (status === "timeout") mg.said.textContent = "No answer from the laptop yet, so the goal may not be saved.";
    else mg.said.textContent = "Not saved" + (row && row.reason ? `: ${row.reason}` : ".");
    mgShow();
  }
  function monthGoalCard() {
    if (!mg.node) {
      mg.node = el("section", "cfm-card gvm-card gvm-month");
      mg.label = el("label", "cfm-h"); mg.label.htmlFor = "gvmMonthGoal";
      mg.input = el("input", "inv-filter gvm-month-input");
      mg.input.id = "gvmMonthGoal"; mg.input.type = "text"; mg.input.inputMode = "numeric"; mg.input.autocomplete = "off"; mg.input.maxLength = 12; mg.input.placeholder = "$";
      mg.input.addEventListener("input", () => { mg.typed = true; mg.said.textContent = MG_NOTE; });
      mg.input.addEventListener("keydown", (e) => { if (e.key === "Enter") mgSave(); });
      mg.save = el("button", "primary-btn gvm-month-save", "Save"); mg.save.type = "button";
      mg.save.addEventListener("click", mgSave);
      mg.use = el("button", "secondary-btn gvm-month-save", ""); mg.use.type = "button"; mg.use.setAttribute("data-v2-figure", "");
      mg.use.addEventListener("click", () => { mg.input.value = usd(mg.use.dataset.dollars); mg.typed = true; mgSave(); });
      const row = el("div", "gvm-month-row"); row.append(mg.input, mg.save, mg.use);
      mg.said = note(MG_NOTE); mg.said.setAttribute("role", "status");
      mg.node.append(mg.label, row, mg.said);
    }
    mgShow();
    return mg.node;
  }

  function miniTable(head, rows, cls) {
    const t = el("table", "mgm-mini " + (cls || ""));
    const hr = t.createTHead().insertRow();
    head.forEach((h, i) => hr.append(el("th", i ? "num" : "", h)));
    const tb = t.createTBody();
    rows.forEach((r) => { const tr = tb.insertRow(); r.cells.forEach((v, i) => { const td = tr.insertCell(); if (i) td.className = "num"; td.textContent = v; }); if (r.min) tr.className = "gvm-min"; });
    return t;
  }

  function leadCard(b) {
    const L = b.lead;
    if (!L || L.mode !== "lead") return null;
    const c = card("Spend goal");
    const tile = el("div", "gvm-lead gvm-lead-" + (L.tone || "info"));
    tile.append(el("div", "cfm-stat-label", L.label), el("div", "cfm-stat-value", L.value));
    c.append(tile);
    const t = el("table", "mgm-mini gvm-others");
    const tb = t.createTBody();
    for (const x of L.rows) {
      const tr = tb.insertRow();
      tr.dataset.figure = x.id;
      const first = tr.insertCell();
      first.append(el("div", "gvm-fig", x.label));
      if (x.note) first.append(el("div", "gvm-fig-note", x.note));
      const v = tr.insertCell(); v.className = "num"; v.textContent = x.value;
    }
    c.append(t);
    if (b.asOf) c.append(note(b.asOf));
    return c;
  }

  function questionCard(q) {
    const c = el("section", "cfm-card gvm-card gvm-q " + (Q_TONE[q.tone] || ""));
    c.dataset.q = q.id;
    c.append(el("h3", "cfm-h", q.title), el("p", "gvm-answer", q.answer));
    c.firstChild.setAttribute("data-v2-figure", ""); // B-2962: the title carries a live figure
    for (const t of q.lines) c.append(note(t));
    for (const t of q.after) c.append(note(t));
    if (q.walk) {
      const wrap = el("div", "mgm-table-wrap");
      wrap.append(miniTable(q.walk.head, q.walk.rows.map((r) => ({ cells: r.c, min: r.min })), "gvm-walk-table"));
      if (self.ShopperFold && self.ShopperFold.details) { // B-2573: the phone remembers open / closed (like the laptop's cash walk)
        const inner = el("div", "gvm-walk");
        inner.append(wrap, note(q.walk.note));
        c.append(self.ShopperFold.details(q.walk.title, "cash:walk", inner));
      } else {
        const d = el("details", "mgm-fold gvm-walk");
        d.append(el("summary", "cfm-h", q.walk.title));
        d.append(wrap, note(q.walk.note));
        c.append(d);
      }
    }
    return c;
  }

  // B-3152 (V2): the month's verdict beside the lowest day, the cash walk as a chart, the exact figures one tap away. Same block, same words.
  const C = self.ShopperChart, V = document.documentElement.hasAttribute("data-v2") && C && C.cfvVerdict ? C : null, walkPick = { i: null };
  function charts(host) {
    const L = block.lead && block.lead.mode === "lead" ? block.lead : null, q = (block.questions || []).find((x) => x.id === "dip"), W = q && q.walk ? q.walk.rows : [];
    const rows = V.cfvWalkRows(W, (r) => r.c), min = W.findIndex((r) => r.min), floor = block.floorCents != null ? block.floorCents / 100 : null;
    const cash = q ? V.cfvCashCard({ q, rows, min, floor, urgent: block.urgent || q.lines, st: walkPick }) : null; // an older laptop does not say which lines are urgent: all stay in sight
    if (L) host.append(V.cfvVerdict({ label: L.label, value: L.value, headline: block.headline, low: cash && min >= 0 ? { amount: V.cfvUsd(rows[min].bal), day: rows[min].label, short: q.tone === "warn" } : null, onLow: () => cash.open() }));
    else if (block.headline) host.append(el("p", "gvm-headline cfm-keep", block.headline));
    if (cash) { cash.node.dataset.q = q.id; host.append(cash.node); }
    const a = L && V.cfvGoalAmounts(L); if (a) { const c = V.cfvCard({ title: "The monthly amounts, side by side" }); c.append(a); host.append(c); }
    if (L) { const c = leadCard(block), d = V.cfvCard({ title: "Every figure, with its date" }); d.append(V.cfvMore("Show the figures", [c.querySelector(".gvm-others")], "goal:figures")); if (block.asOf) d.append(el("p", "cfv-note", block.asOf)); host.append(d); }
  }

  function draw(force) {
    const host = $("cfmGoalHost");
    if (!host) return;
    const key = JSON.stringify([block ? block.at : 0, block ? block.holdCents : 0, block ? block.currentDailyCents : 0, block ? block.monthGoal : 0, mode(), visible()]);
    if (!force && key === drawn) return;
    drawn = key;
    const typing = mg.input && document.activeElement === mg.input;
    host.textContent = "";
    host.append(monthGoalCard());
    if (typing) mg.input.focus();
    if (!block) { host.append(el("p", "muted small", "The laptop has not worked out the spend goal yet - it does when Sellerboard and the Books are read.")); return; }
    const head = el("div", "gvm-head");
    head.append(el("span", "ai-banner " + (TONE[block.tone] || ""), block.pill));
    host.append(head);
    if (block.notReady) {
      host.append(note(block.reason || "Not ready yet."));
      if (block.missing && block.missing.length) host.append(note("Missing: " + block.missing.join("; ")));
      return;
    }
    if (block.headline && !V) host.append(el("p", "gvm-headline cfm-keep", block.headline));
    if (V) { charts(host); return; }
    const lead = leadCard(block); if (lead) host.append(lead);
    for (const q of block.questions || []) if (q.id === "dip") host.append(questionCard(q));
  }

  function render(p) {
    const ex = p && p.dashboard && p.dashboard.extra;
    block = ex && ex.sustainGoal && typeof ex.sustainGoal === "object" ? ex.sustainGoal : null;
    draw(false);
  }
  function shown() { draw(true); }
  // The mode buttons belong to remote/margin-view.js (it sets the mode); this only redraws once it has.
  function wire() {
    const bar = $("cfmMode");
    if (bar && !bar.dataset.gvmWired) {
      bar.dataset.gvmWired = "1";
      bar.addEventListener("click", () => setTimeout(() => draw(true), 0));
    }
  }
  wire();
  self.ShopperGoalView = { render, shown, wire };
})();
