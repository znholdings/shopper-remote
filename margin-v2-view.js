// remote/margin-v2-view.js - B-2962 (V2 Stage 2, Cash Flow, phone). Classic script, before margin-view.js.
// V2 off: self.ShopperMarginV2 stays undefined and margin-view.js draws today's cards. V2 on (and the laptop sent block.v2): the Margin outlook, the buy weeks
// and the buy months cards. It lays out what the laptop worded (block.cards + block.v2, lib/margin-v2-view.js); it owns no number and no rule.
(function () {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2")) return;
  const NS = "http://www.w3.org/2000/svg";
  const PILL = { good: "s-pill-good", warn: "s-pill-warn", bad: "s-pill-bad", info: "s-pill-info" };
  let meters = null;
  const openWeeks = new Set(); // the week rows opened by a tap (memory only)
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }

  // A card's head: title, one summary line (seen while the card is closed), pill. The fold button joins it (remote/fold-targets.js).
  function head(title, summary, tone, verdict) {
    const h = el("div", "cfm-card-head mv2-head"), t = el("div", "mv2-headtext");
    t.append(el("h3", "cfm-h", title));
    if (summary) { const s = el("span", "mv2-sum", summary); s.setAttribute("data-v2-figure", ""); t.append(s); }
    h.append(t);
    if (verdict) h.append(el("span", "mv2-pill " + (PILL[tone] || PILL.info), verdict));
    return h;
  }
  function card(id, title, summary, tone, verdict) {
    const c = el("section", "cfm-card mgm-answer mv2-card");
    c.dataset.card = id;
    c.append(head(title, summary, tone, verdict));
    c.querySelector("h3").classList.add("mv2-title"); // these three share one Retro face, apart from the longer titles below
    return c;
  }
  const note = (t, cls) => el("p", "cfm-note cfm-keep" + (cls ? " " + cls : ""), t);
  function table(hd, rows, cls) {
    const t = el("table", "mgm-mini " + cls), hr = t.createTHead().insertRow(), b = t.createTBody();
    hd.forEach((h, i) => { const th = el("th", i ? "num" : "", h); th.scope = "col"; hr.append(th); });
    rows.forEach((r) => { const tr = b.insertRow(); r.forEach((v, i) => { const td = tr.insertCell(); if (i) td.className = "num"; td.textContent = v; }); });
    return t;
  }
  function why(c, id, first) {
    const b = el("div", "mgm-why-body");
    (first || []).forEach((t) => { if (t) b.append(note(t)); });
    if (c.table) {
      const w = el("div", "mgm-table-wrap cfm-keep");
      w.append(table(c.table.head, c.table.rows, c.id === "needed" ? "mgm-needed-table" : c.tableKind === "bridge" ? "mgm-why-table mgm-bridge-table" : "mgm-why-table"));
      b.append(w);
      if (c.tableNote) b.append(note(c.tableNote, "mgm-table-note"));
    }
    (c.more || []).forEach((t) => b.append(note(t)));
    const box = el("div", "mv2-why");
    if (!b.childNodes.length) return box;
    box.append(b);
    if (self.ShopperWhy) self.ShopperWhy.wrap([b], { id });
    return box;
  }
  // No figure = the plain text ("-"), never an empty bar.
  function meter(td, value, cap, text, roi) {
    if (!meters || !Number.isFinite(value)) { td.textContent = text; return; }
    const m = el("div", "s-v2-meter" + (roi ? " roi" : ""));
    m.append(el("span"));
    td.textContent = "";
    td.classList.add("mv2-meter-cell");
    td.append(m);
    meters.paint(m, value, cap, text);
  }

  function outlook(b) {
    const o = b.v2.outlook, lead = b.cards[0], need = b.cards.find((c) => c.id === "needed");
    const pair = o.nowPct != null ? `${o.nowText} ${o.nowLabel} \u2192 ${o.fcText} ${o.fcLabel}` : lead.ready ? lead.key : "";
    const c = card("outlook", "Margin outlook", [pair, need ? `${need.title}: ${need.verdict}` : ""].filter(Boolean).join(" \u00b7 "), lead.tone, lead.verdict);
    c.classList.add("mv2-outlook");
    c.append(el("p", "mv2-q", lead.title));
    if (o.nowPct != null) {
      const p = el("div", "mv2-pair"), side = (cls, v, l) => { const d = el("div", cls); d.append(el("b", null, v), " ", el("span", null, l)); return d; };
      p.append(side("mv2-now", o.nowText, o.nowLabel), " ", el("span", "mv2-arrow", "\u2192"), " ", side("mv2-fc", o.fcText, o.fcLabel));
      c.append(p);
    }
    if (lead.ready && o.keyText) c.append(el("div", "mgm-key", o.keyText));
    if (lead.ready && lead.keyLabel) c.append(el("div", "mv2-sub", lead.keyLabel));
    c.append(el("p", "mv2-sentence", lead.sentence));
    if (lead.note) c.append(el("p", "mv2-sub", lead.note));
    c.append(why(lead, "mgm-why-" + lead.id));
    if (o.requiredText) c.append(el("div", "mv2-req", o.requiredText));
    if (o.nowPct != null) {
      const pic = el("div", "mv2-pic"), s = document.createElementNS(NS, "svg");
      pic.setAttribute("aria-hidden", "true");
      s.setAttribute("viewBox", "0 0 100 100"); s.setAttribute("preserveAspectRatio", "none");
      const line = (cls, y1, y2) => { const l = document.createElementNS(NS, "line"); [["class", cls], ["x1", 0], ["x2", 100], ["y1", y1], ["y2", y2]].forEach((a) => l.setAttribute(a[0], a[1])); s.append(l); };
      if (o.yReq != null) line("mv2-pic-req", o.yReq, o.yReq);
      line("mv2-pic-path", o.yNow, o.yFc);
      const dot = (x, y) => { const d = el("i"); d.style.left = x + "%"; d.style.top = y + "%"; return d; };
      pic.append(s, dot(0, o.yNow), dot(100, o.yFc));
      const days = el("div", "mv2-days");
      days.append(el("span", null, o.fromText), el("span", null, o.toText));
      c.append(pic, days);
    }
    if (need) {
      const g = el("div", "mv2-gap"), l = el("div", "mv2-gap-line");
      g.dataset.card = need.id;
      l.append(el("span", "mv2-gap-title", need.title), el("b", null, need.verdict));
      if (need.ready && need.key) l.append(el("span", "mv2-gap-key", need.key));
      g.append(l);
      if (!need.ready) g.append(el("p", "mv2-gap-note", need.sentence));
      if (o.cashLine) g.append(el("p", "mv2-gap-note mv2-gap-cash", o.cashLine));
      g.append(why(need, "mgm-why-needed", need.ready ? [need.keyLabel, need.sentence] : []));
      c.append(g);
    }
    return c;
  }

  function weeks(b) {
    const k = b.cards.find((c) => c.id === "picking"), w = k.weekTable, X = b.v2.weeks || [], caps = b.v2.caps || {};
    const c = card("picking", k.title, k.ready ? k.key : k.sentence, k.tone, k.verdict);
    if (k.ready && k.key) c.append(el("div", "mgm-key", k.key), el("div", "mv2-sub", k.keyLabel));
    c.append(el("p", "mv2-sentence", k.sentence));
    if (k.note) c.append(el("p", "mv2-sub", k.note));
    if (w && w.phoneRows && w.phoneRows.length) {
      if (w.title) c.append(el("h4", "mgm-panel-head mgm-weeks-head cfm-keep", w.title));
      const t = table(w.phoneHead || [], w.phoneRows, "mgm-weeks-table mv2-weeks");
      t.id = "mgmBuyWeeks";
      Array.prototype.slice.call(t.tBodies[0].rows).forEach((tr, i) => {
        const r = w.phoneRows[i], x = X[i] || {};
        if ((w.partial || [])[i]) tr.classList.add("mgm-partial");
        meter(tr.cells[2], x.early, caps.weekMargin || 25, r[2]);
        meter(tr.cells[3], x.sold, caps.costSold || 100, r[3], true);
        if (!x.detail) return;
        const btn = el("button", "mv2-row-btn"), d = el("tr", "mv2-detail"), td = d.insertCell(), dl = el("div", "mv2-dl");
        btn.type = "button";
        const car = el("span", "mv2-caret", "\u25B8"); car.setAttribute("aria-hidden", "true");
        btn.append(car, el("span", null, String(r[0]).replace(/^(\w+) (\d+)/, "$1\u00a0$2")));
        btn.setAttribute("aria-label", `Week of ${r[0]}: more figures`);
        d.id = "mgmWeekDetail" + i; btn.setAttribute("aria-controls", d.id);
        tr.cells[0].textContent = ""; tr.cells[0].append(btn);
        td.colSpan = 4;
        x.detail.forEach((p) => { const row = el("div"); row.append(el("span", null, p[0]), el("b", null, p[1])); dl.append(row); });
        td.append(dl);
        const set = (on) => { d.hidden = !on; btn.setAttribute("aria-expanded", String(on)); if (on) openWeeks.add(r[0]); else openWeeks.delete(r[0]); };
        set(openWeeks.has(r[0]));
        tr.classList.add("mv2-row");
        tr.addEventListener("click", () => set(d.hidden)); // the whole row is the target; the button makes it reachable by keyboard
        tr.after(d);
      });
      c.append(t);
      if (w.note) c.append(note(w.note, "mgm-weeks-note"));
    }
    c.append(why(k, "mgm-why-picking"));
    return c;
  }

  // The months of a row as a small line; the figures beside it are the information.
  function spark(vals) {
    const v = vals.filter((x) => x != null), s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "polyline");
    if (v.length < 2) return "";
    const lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), pts = [];
    vals.forEach((x, i) => { if (x != null) pts.push(`${(2 + (i / (vals.length - 1)) * 76).toFixed(1)},${(hi === lo ? 12 : 21 - ((x - lo) / (hi - lo)) * 18).toFixed(1)}`); });
    s.setAttribute("class", "mv2-spark"); s.setAttribute("viewBox", "0 0 80 24"); s.setAttribute("aria-hidden", "true");
    p.setAttribute("points", pts.join(" "));
    s.append(p);
    return s;
  }
  function months(b) {
    const x = b.v2.matrix, last = x.months[x.months.length - 1];
    const c = card("months", x.title, last ? `${last.name}: ${last.margin}` : x.early.length ? `${x.early[0].name}: ${x.early[0].text}` : "", x.tone, x.verdict);
    c.append(note(x.sub));
    if (x.months.length) {
      const wrap = el("div", "mv2-scroll cfm-keep");
      wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", x.title);
      const t = table([""].concat(x.months.map((m) => m.short), ["Trend"]), x.rows.map((r) => [r[1]].concat(x.months.map((m) => m[r[0]]), [""])), "mv2-months");
      t.id = "mgmMonths";
      x.rows.forEach((r, i) => { const tr = t.tBodies[0].rows[i]; tr.cells[x.months.length + 1].append(spark(x.months.map((m) => m[r[2]]))); x.months.forEach((m, j) => { if (m.early) tr.cells[j + 1].classList.add("mgm-early"); }); });
      wrap.append(t);
      const cue = el("p", "mv2-cue", "\u2039 older months");
      cue.hidden = x.months.length <= 3; // three months and the trend fit; more scroll
      c.append(wrap, cue);
    }
    x.early.forEach((m) => {
      const s = el("div", "mv2-early"), td = el("div", "mv2-early-meter");
      meter(td, m.maturedPct, (b.v2.caps || {}).matured || 100, `${Math.round(m.maturedPct)}%`);
      s.append(el("b", null, `${m.name} buys`), td, el("span", null, m.text), el("span", "mv2-early-speed", `Sold by 30 / 60 days: ${m.speed}`));
      c.append(s);
    });
    c.append(why({ id: "months", more: (x.notes || []).map((n) => `${n[0]}: ${n[1]}`) }, "mgm-why-months", [x.sentence].concat(x.partial || [])));
    return c;
  }

  const usable = (b) => !!(b && b.v2 && b.v2.outlook && b.v2.matrix && Array.isArray(b.cards) && b.cards.length && b.cards.find((c) => c.id === "picking"));
  // Draws the three cards and returns true; false = the caller draws the cards as before (an older laptop).
  function top(host, b) {
    if (meters) { meters.dispose(); meters = null; }
    if (!usable(b)) return false;
    meters = self.ShopperMeter ? self.ShopperMeter.makeMeters() : null;
    host.append(outlook(b), weeks(b));
    if (b.v2.matrix.has) host.append(months(b));
    return true;
  }
  // Summary of a chart card = the first whole sentence of its takeaway (all of it stands inside the open card).
  // The laptop's order for the rest: last 30 days, trend, sale weeks (with accuracy + old stock), the proof table; then what is a fold there. Summary lines too.
  function finish(host, b) {
    const by = (id) => host.querySelector(":scope > #" + id), lift = by("mgmLiftCard"), trend = by("mgmTrendCard"), sbs = by("mgmSbStyle");
    if (lift && trend) lift.before(trend);
    if (sbs) (lift || trend || by("mgmTrends") || sbs).after(sbs);
    const T = (b.trends || []).filter((r) => (r.id === "margin" || r.id === "roi") && r.last30 != null).map((r) => `${r.id === "roi" ? "ROI" : "Margin"} ${Number(r.last30).toFixed(1)}%`);
    host.querySelectorAll(":scope > section.cfm-card").forEach((c) => {
      const h = c.firstElementChild;
      if (!h || h.tagName !== "H3") return;
      const tk = c.querySelector(":scope > .mgm-takeaway"), sum = tk ? (/^.*?\.(?=\s|$)/.exec(tk.textContent) || [tk.textContent])[0] : c.id === "mgmTrends" ? T.join(" \u00b7 ") : "";
      const hd = head(h.textContent, sum);
      h.replaceWith(hd);
    });
    const m = host.querySelector(".mv2-scroll");
    if (m) m.scrollLeft = m.scrollWidth;
  }
  self.ShopperMarginV2 = Object.freeze({ top, finish, head });
})();
