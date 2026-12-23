// remote/goal-view.js - B-2560 (v2.0.232): the phone's "Goal" view inside the Cash tab (Cash | Margin | Goal).
// The laptop words everything (lib/sustain-goal-view.js buildGoalRemote - the same lib the laptop's Spend goal section draws from) and Main
// publishes it in the dashboard extra (p.dashboard.extra.sustainGoal); this file only lays it out: the verdict pill and headline, the lead
// figure with its dated rows, the goals with their Apply, the three questions (the dip card holds the cash walk in a fold) and the 60-day
// strip, drawn with the laptop's chart code (cashflow-lib.js). Owns no numbers and no rules.
// Apply = the existing "sustainApply" phone command ({ dailyCents } only), behind the in-page confirm with the laptop's own sentence.
// The cents on a button are the ones the laptop listed; the laptop's handler checks them against the stored result again.
(function () {
  "use strict";
  const C = self.ShopperChart;
  const $ = (id) => document.getElementById(id);
  const TONE = { good: "ai-banner-info", warn: "ai-banner-warn", bad: "ai-banner-warn", info: "" };
  const Q_TONE = { good: "gvm-good", bad: "gvm-bad", warn: "gvm-warn" };
  let block = null;
  let drawn = "";
  const sent = {}; // B-2573: cents -> ms of the Apply that was sent; a redraw inside 3 minutes keeps that button off ("Sent to the laptop")
  const SENT_MS = 3 * 60 * 1000;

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

  // One confirm-first Apply: the laptop's own sentence, then exactly one sustainApply with the cents the laptop listed.
  function applyBtn(a) {
    const b = el("button", "secondary-btn gvm-apply", a.label);
    b.type = "button";
    b.dataset.cents = String(a.cents);
    b.setAttribute("data-v2-figure", "");
    if (sent[a.cents] && Date.now() - sent[a.cents] < SENT_MS) { b.disabled = true; b.textContent = "Sent to the laptop"; }
    b.addEventListener("click", async () => {
      if (b.disabled) return;
      if (typeof self.inPageConfirm !== "function") return; // no confirm card = nothing is sent
      const yes = await self.inPageConfirm(b, a.question); // the laptop's sentence already says it sets this month's goal on the sheet
      if (!yes || b.disabled) return;
      b.disabled = true;
      self.ShopperRemote.sendCommand("sustainApply", { dailyCents: a.cents });
      sent[a.cents] = Date.now();
      b.textContent = "Sent to the laptop";
    });
    return b;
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
    if (!L) return null;
    const c = card("Spend goal");
    if (L.mode === "lead") {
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
    } else {
      const grid = el("div", "gvm-stats");
      for (const x of L.stats) { const s = el("div", "cfm-stat"); s.append(el("div", "cfm-stat-label", x.label), el("div", "cfm-stat-value", x.value)); grid.append(s); }
      c.append(grid);
    }
    if (b.asOf) c.append(note(b.asOf));
    return c;
  }

  function goalsCard(b) {
    if (!b.goals || !b.goals.length) return null;
    const c = card("Goals");
    for (const g of b.goals) {
      const row = el("div", "gvm-goal");
      row.dataset.goal = g.id;
      row.append(el("div", "gvm-goal-name", g.label), el("div", "gvm-goal-nums", `${g.daily} a day, buying 7 days · ${g.weekday} per buying day`));
      if (g.apply) { const act = el("div", "gvm-apply-row"); act.append(applyBtn(g.apply)); row.append(act); }
      c.append(row);
    }
    c.append(note(b.goalNote));
    return c;
  }

  // B-2921 B: "The N-day formula" - the laptop's fold (lib/sustain-goal-view.js sustainFormulaLines, published as block.formula), closed until opened, remembered like the cash walk.
  const sCents = (c) => (c == null || !Number.isFinite(Number(c)) ? "-" : (Number(c) < 0 ? "-$" : "$") + Math.round(Math.abs(Number(c)) / 100).toLocaleString("en-US"));
  function formulaCard(b) {
    const F = b.formula;
    if (!F || !F.lines || !F.lines.length) return null;
    const inner = el("div", "gvm-fl-lines");
    for (const l of F.lines) {
      const row = el("div", "gvm-fl" + (l.cls === "sus-sub" ? " gvm-fl-sub" : l.cls === "sus-total" ? " gvm-fl-total" : ""));
      row.append(el("span", "gvm-fl-label", String(l.label).trim()), el("span", "gvm-fl-val", l.cents != null ? sCents(l.cents) : l.text || ""));
      inner.append(row);
    }
    const c = el("section", "cfm-card gvm-card gvm-formula");
    c.dataset.formula = "1";
    if (self.ShopperFold && self.ShopperFold.details) c.append(self.ShopperFold.details(F.title, "cash:formula", inner));
    else {
      const d = el("details", "mgm-fold gvm-fl-fold");
      d.append(el("summary", "cfm-h", F.title), inner);
      c.append(d);
    }
    return c;
  }

  function questionCard(q) {
    const c = el("section", "cfm-card gvm-card gvm-q " + (Q_TONE[q.tone] || ""));
    c.dataset.q = q.id;
    c.append(el("h3", "cfm-h", q.title), el("p", "gvm-answer", q.answer));
    c.firstChild.setAttribute("data-v2-figure", ""); // B-2962: the title carries a live figure
    for (const t of q.lines) c.append(note(t));
    if (q.applies.length) { const row = el("div", "gvm-apply-row"); for (const a of q.applies) row.append(applyBtn(a)); c.append(row); }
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

  function stripCard(b) {
    const s = b.strip;
    if (!s || !s.days || !s.days.length) return null;
    const c = card("Next 60 days: payouts in, fixed business costs out");
    const box = el("div", "cfm-chart");
    box.id = "gvmStrip";
    c.append(box);
    const lg = el("div", "s-legend");
    for (const [k, t] of b.stripLegend || []) { const sp = el("span"); sp.append(el("i", k), document.createTextNode(t)); lg.append(sp); }
    c.append(lg);
    const split = Array.isArray(s.ownedCents);
    const drawStrip = () => {
      const lines = [];
      if (split) lines.push({ values: s.ownedCents.map((v) => Math.round(v / 100)), cls: "s-mark-2", label: "from stock owned" });
      lines.push({ values: s.outCents.map((v) => Math.round(v / 100)), cls: "s-mark-3", label: "fixed cost due" });
      C.drawChart(box, { days: s.days, bars: s.inCents.map((v) => Math.round(v / 100)), barLabel: "Payout", lines, height: 220, title: "60-day strip" });
    };
    return { c, draw: drawStrip };
  }

  function draw(force) {
    const host = $("cfmGoalHost");
    if (!host) return;
    const key = JSON.stringify([block ? block.at : 0, mode(), visible()]);
    if (!force && key === drawn) return;
    drawn = key;
    host.textContent = "";
    if (!block) { host.append(el("p", "muted small", "The laptop has not worked out the spend goal yet - it does when Sellerboard and the Books are read.")); return; }
    const head = el("div", "gvm-head");
    head.append(el("span", "ai-banner " + (TONE[block.tone] || ""), block.pill));
    host.append(head);
    if (block.notReady) {
      host.append(note(block.reason || "Not ready yet."));
      if (block.missing && block.missing.length) host.append(note("Missing: " + block.missing.join("; ")));
      return;
    }
    if (block.headline) host.append(el("p", "gvm-headline cfm-keep", block.headline));
    const draws = [];
    const lead = leadCard(block); if (lead) host.append(lead);
    const goals = goalsCard(block); if (goals) host.append(goals);
    const formula = formulaCard(block); if (formula) host.append(formula); // B-2921 B
    for (const q of block.questions || []) host.append(questionCard(q));
    const strip = stripCard(block);
    if (strip) { host.append(strip.c); draws.push(strip.draw); }
    if (shownNow()) for (const f of draws) { try { f(); } catch (e) { /* one chart never breaks the view */ } }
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
    let t = null;
    if (!self.__gvmResize) { self.__gvmResize = true; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { if (shownNow()) draw(true); }, 150); }); }
  }
  wire();
  self.ShopperGoalView = { render, shown, wire };
})();
