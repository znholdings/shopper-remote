// remote/cashflow-view.js - B-765 (v2.0.8): the phone's "Cash" tab.
//
// The laptop's Cash Flow page on the phone: the four 30-day tiles, day by
// day, the projection, stock at Amazon, payouts 7/14/30, buying vs payouts
// and the 13-week trends. Owns no rules: the laptop works everything out
// with the page's own analysis (lib/cash-flow-remote.js) after each
// Sellerboard read, and the charts are drawn by the laptop's chart code
// (cashflow-lib.js = lib/s-chart.js + the range rules, wrapped unchanged). This file only
// slices to the range picked and lays it out. "Read Sellerboard now" and
// "Reload" are commands the laptop runs.
(function () {
  "use strict";
  const C = self.ShopperChart;
  const $ = (id) => document.getElementById(id);
  // B-3152 (V2): a number and one line on each card, money in against buying on top, and one date across the charts. V2 off: nothing of it is drawn.
  const V = document.documentElement.hasAttribute("data-v2") && C && C.cfvMoneyCard ? C : null, link = V ? V.cfvLink() : null;
  const plot = (key, label) => (V ? V.cfvLinkPlot(link, key, label) : undefined);
  const lastOf = (a) => { const b = (a || []).filter((v) => v != null); return b.length ? b[b.length - 1] : null; };
  const VIEW_KEY = "shopperCashFlowPhoneView";
  // B-1060 (v2.0.53): `notes` = the explanations shown (the "Details" toggle).
  const view = { days: 90, series: "sales", proj: "sales", notes: false, range: "days", from: "", to: "" };
  try { Object.assign(view, JSON.parse(localStorage.getItem(VIEW_KEY) || "{}")); } catch (e) { /* defaults */ }
  let data = null; // { model, pull }
  let drawnKey = "";

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function ago(ms) {
    if (!ms) return "never";
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  }
  function saveView() { try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (e) { /* fine */ } }
  // B-3015: the picked range over the model's own days (lib/cash-flow-range.js, in cashflow-lib.js)
  const rangeOf = (m) => C.resolveRange(view, { start: m.days[0], end: m.end, today: m.today });
  const tail = (a) => { const m = data && data.model; return Array.isArray(a) && m ? a.slice(...C.sliceIdx(m.days, rangeOf(m))) : []; };
  const noDays = (c) => { if (tail(data.model.days).length) return false; c.append(empty("No finished day in this range yet.")); return true; };
  // the second row: the laptop's ready-made cards; Custom is worked out here. null = an older laptop build (30-day row only).
  function rangeTiles(m) {
    if (!m.rangeTiles) return null;
    const range = rangeOf(m);
    if (range.kind !== "custom") return m.rangeTiles[range.kind === "days" ? String(range.n) : range.kind] || null;
    return (m.tiles || []).map((t) => {
      const s = m.daily && m.daily[t.key];
      const c = s ? C.changeFor({ key: t.key, days: m.days, values: s.bars, expected: m.expected, range }) : null;
      return C.phoneTile({ key: t.key, label: t.label.replace(/ · last 30 days$/, ""), c, range, hasSb: m.hasSb, hasSpend: !!(m.daily && m.daily.spend), verdict: t.verdict });
    });
  }
  const visible = () => { const p = $("cashFlowPane"); return !!(p && !p.hidden); };

  function tabs(id, items, current, onPick) {
    const box = el("div", "cfm-tabs");
    box.id = id;
    box.setAttribute("role", "group");
    for (const [value, label] of items) {
      const b = el("button", "cfm-tab", label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(String(value) === String(current)));
      b.addEventListener("click", () => onPick(value));
      box.append(b);
    }
    return box;
  }
  function legend(items) {
    const box = el("div", "s-legend");
    for (const [k, text] of items) {
      const s = el("span");
      s.append(el("i", k), document.createTextNode(text));
      box.append(s);
    }
    return box;
  }
  function card(title, head, key) {
    const c = el("section", "cfm-card");
    if (key) c.dataset.cfmKey = key; // B-2658: a fixed fold key (a rename keeps it)
    const h = el("div", "cfm-card-head");
    h.append(el("h3", "cfm-h", title));
    if (head) h.append(head);
    c.append(h);
    return c;
  }
  function chartBox(id) {
    const d = el("div", "cfm-chart");
    d.id = id;
    return d;
  }
  function empty(text) { return el("div", "cfm-empty", text); }

  function renderStatus(m, pull) {
    const bits = [];
    if (m && m.hasSb) bits.push(`Sellerboard days ${m.start} to ${m.end}`);
    bits.push(`read ${ago(m && m.sbReadAt)}`);
    if (m && m.spendAt) bits.push(`All Orders spend read ${ago(m.spendAt)}`);
    if (pull && pull.running) bits.push(`reading now: ${pull.step || "..."}`);
    if (m && m.builtAt) bits.push(`worked out ${ago(m.builtAt)}`);
    if (m && m.sources) bits.push(m.sources); // B-2091 (v2.0.160): sales / payout from Amazon, net profit from Sellerboard
    $("cfmStatus").textContent = bits.join(" · ");
    const problems = [...((m && m.problems) || [])];
    if (!m) problems.unshift("The laptop has not worked out the cash flow for the phone yet - it does after its next Sellerboard read (every 6 hours), or tap Reload.");
    if (pull && pull.ok === false && pull.error) problems.push(`Last Sellerboard read failed: ${pull.error}`);
    const b = $("cfmBanner");
    b.hidden = !problems.length;
    b.textContent = problems.join(" ");
    b.className = "ai-banner " + (pull && pull.ok === false ? "ai-banner-warn" : "ai-banner-info");
    const btn = $("cfmPull");
    btn.disabled = !!(pull && pull.running);
    // B-1087 (v2.0.55): short enough for one row with Reload and Details at 375 (the full words in the tooltip).
    btn.textContent = pull && pull.running ? "Reading..." : "Read Sellerboard";
    btn.title = pull && pull.running ? "Reading Sellerboard..." : "Read Sellerboard now";
  }

  // range = null: the fixed 30-day row
  function tilesEl(m, list = m.tiles, range = null) {
    const box = el("div", "cfm-tiles");
    for (const t of list || []) {
      const d = el("div", "cfm-stat");
      d.append(el("div", "cfm-stat-label", t.label), el("div", "cfm-stat-value", t.value));
      // B-2717: the card's days (the Day by day bars), as on the laptop
      const ds = m.daily && m.daily[t.key];
      const sv = !ds || !Array.isArray(ds.bars) || t.value === "-" ? [] : range ? C.sparkValues(ds.bars, ds.roll7, m.days, range) : ds.bars.slice(-30);
      if (C && C.sparkSvg && sv.filter((v) => v != null).length >= 2) { const sp = el("div", "cfm-stat-spark"); sp.appendChild(C.sparkSvg(sv, { width: 120, height: 26, label: t.label.replace(" · ", ", day by day, "), zero: true })); d.append(sp); }
      const sub = el("div", "cfm-stat-sub");
      // B-1085 (v2.0.55): the change stays; "vs the 30 days before (a normal swing ...)" and the
      // 13-week trend line go behind Details (the Trends card says the trend).
      if (t.change) {
        sub.append(el("b", t.change.cls, t.change.pct), el("span", "cfm-tile-note", t.change.rest));
      } else sub.textContent = t.empty || "";
      d.append(sub);
      if (t.level) d.append(el("div", "cfm-stat-sub cfm-stat-raw", t.level)); // B-2549: where sales are now vs what spend brings
      if (t.raw) { // B-2469: the raw change, second and smaller (its words follow with Details)
        const rw = el("div", "cfm-stat-sub cfm-stat-raw");
        rw.append(el("span", "cfm-raw-pct", t.raw.pct + " raw"), el("span", "cfm-tile-note", t.raw.rest.replace(/^ raw/, "")));
        d.append(rw);
      }
      if (t.verdict) d.append(el("div", "cfm-stat-sub cf-verdict cfm-tile-note", t.verdict));
      box.append(d);
    }
    return box;
  }

  // B-3152: one card a figure, the last 30 days beside the picked range
  function pairsEl(m, more) {
    const box = el("div", "cfm-pairs"), r = rangeOf(m), a = [...tilesEl(m).children], b = more && !(r.kind === "days" && r.n === 30) ? [...tilesEl(m, more, r).children] : [];
    a.forEach((d, i) => {
      const c = el("section", "cfm-pair"), h = el("div", "cfm-pair-in");
      for (const x of [d, b[i]]) if (x) { const l = x.querySelector(".cfm-stat-label"), [name, w] = l.textContent.split(" · "); if (!c.firstChild) c.append(el("h3", "cfm-h", name)); if (w) { const t = w.replace(/^last (?=\d)/i, ""); l.textContent = t[0].toUpperCase() + t.slice(1); } h.append(x); }
      c.append(h); box.append(c);
    });
    return box;
  }

  function say(c, num, label, line) {
    if (!V || !num || num === "-") return;
    const b = el("div", "cfv-say"), h = el("div", "cfv-lead"); h.append(el("b", "cfv-num", num), el("span", "cfv-lab", label)); b.append(h); if (line) b.append(el("p", "cfv-line", line)); c.append(b);
  }
  function moneyCard(m) {
    const s = m.daily || {}, h = el("div", "cfv-host");
    if (s.payout) h.append(V.cfvMoneyCard({ days: tail(m.days), payout: tail(s.payout.bars), spend: s.spend ? tail(s.spend.bars) : null, settledThrough: m.settledThrough || "", range: rangeOf(m).label, link }));
    return h;
  }
  function dayFigures(v) {
    const m = data && data.model; if (!m) return [];
    const at = m.days.map((d, i) => (V.cfvInLink(v, d) ? i : -1)).filter((i) => i >= 0), sum = (k) => { const b = m.daily[k] && m.daily[k].bars, x = b ? at.map((i) => b[i]).filter((z) => z != null) : []; return x.length ? V.cfvUsd(x.reduce((t, z) => t + z, 0)) : "-"; };
    const st = m.stock || {}, k = st.days ? st.days.map((d) => V.cfvInLink(v, d)).lastIndexOf(true) : -1, p = m.proj && m.proj[view.proj], f = p && p.ok && v.from === v.to ? p.futDays.indexOf(v.from) : -1, n = m.disbursement && (m.disbursement.nights || []).find((x) => V.cfvInLink(v, x.day));
    return [["Sales", sum("sales")], ["Payouts", sum("payout")], ["Buying", sum("spend")], ["Profit", sum("netProfit")], ["Stock", k >= 0 ? V.cfvUsd((st.available[k] || 0) + (st.inbound[k] || 0) + (st.transfer[k] || 0)) : "-"], [`${view.proj === "sales" ? "Sales" : "Payout"} forecast`, f >= 0 ? `${V.cfvUsd(p.point[f])} (${V.cfvUsd(p.low[f])} to ${V.cfvUsd(p.high[f])})` : "-"], ["Disbursement", n && n.cents != null ? V.cfvUsd(n.cents / 100) : "-"]];
  }
  const dateBar = V ? V.cfvDateBar(link, dayFigures) : null;
  function nights(chart) { if (!V || !chart) return; const read = el("p", "cfv-nights-read"); chart.after(read); V.cfvLinkNights(chart, link, read); }

  function dailyCard(m) {
    const c = card("Day by day", tabs("cfmSeries", [["sales", "Sales"], ["payout", "Est. payout"], ["spend", "Spend"], ["netProfit", "Net profit"]], view.series, (v) => { view.series = v; saveView(); draw(true); }), "cash:daily");
    const s = m.daily && m.daily[view.series];
    if (!s) { c.append(empty(view.series === "spend" ? "All Orders spend could not be read." : "No Sellerboard days yet.")); return { c }; }
    if (noDays(c)) return { c };
    const box = chartBox("cfmDaily"), r7 = lastOf(s.roll7);
    if (V) say(c, r7 == null ? "" : V.cfvUsd(r7), `a day, last 7 days of ${{ sales: "sales", payout: "estimated payouts", spend: "buying", netProfit: "net profit" }[view.series]}`, (/^13-week trend: [^-]+/.exec(s.trend) || [""])[0].trim());
    c.append(box, legend([["kbar", "each day"], ["k1", "7-day average"], ["k2", "28-day average"]]), el("p", "cfm-note", s.trend));
    return { c, draw: () => C.drawChart(box, { days: tail(m.days), bars: tail(s.bars), barLabel: "Day", lines: [{ values: tail(s.roll7), cls: "s-mark-1", label: "7-day avg" }, { values: tail(s.roll28), cls: "s-mark-2", label: "28-day avg" }], title: view.series, onPlot: plot("daily", "Day by day") }) };
  }

  function projCard(m) {
    const c = card("Projection", tabs("cfmProjSeries", [["sales", "Sales"], ["payout", "Est. payout"]], view.proj, (v) => { view.proj = v; saveView(); draw(true); }), "cash:projection");
    const p = m.proj && m.proj[view.proj];
    if (!p || !p.ok) { c.append(empty((p && p.text) || "No Sellerboard days yet.")); return { c }; }
    const box = chartBox("cfmProj"), n30 = (p.cards || [])[0];
    if (n30) say(c, n30.value, `${view.proj === "sales" ? "sales" : "payouts"} expected, next 30 days`, String(n30.sub).split(" · ")[0].replace("80% range ", "80% range: ") + ".");
    c.append(box, legend([["k1", "7-day average (actual)"], ["k2", "forecast"], ["kband", "80% range"], ["k4", "from stock already at Amazon"]]));
    const grid = el("div", "cfm-proj-grid");
    for (const k of p.cards || []) {
      // B-1060 (v2.0.53): "Why" is all explanation; "How sure" keeps its value, its sentence goes behind Details.
      const d = el("div", "cfm-stat" + (k.label === "Why" ? " cfm-explain" : k.label === "How sure" ? " cfm-explain-sub" : ""));
      d.append(el("div", "cfm-stat-label", k.label), el("div", "cfm-stat-value", k.value), el("div", "cfm-stat-sub", k.sub));
      grid.append(d);
    }
    c.append(grid);
    if (p.stockNote) c.append(el("p", "cfm-note cfm-keep", p.stockNote)); // B-2558
    const nullsH = p.histDays.map(() => null);
    return {
      c,
      draw: () => C.drawChart(box, {
        days: [...p.histDays, ...p.futDays],
        split: p.histDays.length,
        band: { low: [...nullsH, ...p.low], high: [...nullsH, ...p.high] },
        lines: [
          { values: [...p.roll7, ...p.futDays.map(() => null)], cls: "s-mark-1", label: "7-day avg" },
          { values: [...nullsH, ...p.point], cls: "s-mark-2", label: "forecast" },
          ...(p.stock ? [{ values: [...nullsH, ...p.stock], cls: "s-mark-4", label: "from stock", dash: true }] : []),
        ],
        title: "projection",
        onPlot: plot("proj", "Projection"),
      }),
    };
  }

  function stockCard(m) {
    const c = card("Stock at Amazon (at cost)", null, "cash:stock");
    const st = m.stock || {};
    const out = { c };
    if (!st.days || !st.days.length) return {}; // B-2084: no history = no card (render() adds one note)
    else {
      const box = chartBox("cfmStock"), e = st.days.length - 1;
      if (V) say(c, V.cfvUsd((st.available[e] || 0) + (st.inbound[e] || 0) + (st.transfer[e] || 0)), `at cost, ${V.cfvDay(st.days[e])}`, `${V.cfvUsd(st.available[e])} of it can sell now.`);
      c.append(box, legend([["k4", "Available"], ["k3", "Inbound"], ["k1", "FC transfer / processing"]]));
      out.draw = () => C.drawStacked(box, { days: st.days, series: [{ values: st.available, cls: "a-available" }, { values: st.inbound, cls: "a-inbound" }, { values: st.transfer, cls: "a-transfer" }].map((x, i) => (V ? { ...x, label: ["Available", "Inbound", "FC transfer / processing"][i] } : x)), onPlot: plot("stock", "Stock at Amazon") });
    }
    c.append(el("p", "cfm-sentence", st.sentence || ""), el("p", "cfm-note", st.note || ""));
    return out;
  }

  function payoutsCard(m) {
    const c = card("Payouts: 7 / 14 / 30 days", null, "cash:payouts");
    if (!m.payouts) { c.append(empty("No Sellerboard days yet.")); return { c }; }
    if (noDays(c)) return { c };
    const box = chartBox("cfmPayouts"), p30 = lastOf(m.payouts.p30);
    if (V) say(c, p30 == null ? "" : V.cfvUsd(p30), "over the last 30 days");
    c.append(box, legend([["k3", "7 days"], ["k1", "14 days"], ["k2", "30 days"]]));
    return { c, draw: () => C.drawChart(box, { days: tail(m.days), height: 220, lines: [{ values: tail(m.payouts.p7), cls: "s-mark-3", label: "7 days" }, { values: tail(m.payouts.p14), cls: "s-mark-1", label: "14 days" }, { values: tail(m.payouts.p30), cls: "s-mark-2", label: "30 days" }], peaks: { line: 2, count: 3, minGap: 14 }, onPlot: plot("payouts", "Estimated payouts") }) }; // B-2762: #1 / #2 / #3 on the 30-day line
  }

  function buyCard(m) {
    const c = card("Buying vs payouts", null, "cash:buying");
    if (!m.hasSb) return { c: null };
    if (!m.buyVsPay) { c.append(empty("All Orders spend could not be read.")); return { c }; }
    if (noDays(c)) return { c };
    const box = chartBox("cfmBuyVsPay"), ratio = lastOf(m.buyVsPay);
    say(c, ratio == null ? "" : `${ratio.toFixed(2)}x`, "spent for each $1 of payouts, last 30 days", ratio > 1 ? "More is going into stock than is coming back." : "More is coming back than is going into stock.");
    // B-1060 (v2.0.53): the figure (first sentence) stays; what it means goes behind Details.
    const bvp = String(m.buyVsPayNote || "");
    const cut = bvp.indexOf(". ");
    c.append(box, el("p", "cfm-note cfm-keep", cut > 0 ? bvp.slice(0, cut + 1) : bvp));
    if (cut > 0) c.append(el("p", "cfm-note", bvp.slice(cut + 2)));
    return { c, draw: () => C.drawChart(box, { days: tail(m.days), height: 220, ref: 1, yFormat: (v) => v.toFixed(2) + "x", lines: [{ values: tail(m.buyVsPay), cls: "s-mark-5", label: "spend ÷ payout (30 days)" }], onPlot: plot("ratio", "Buying vs payouts") }) };
  }

  function trendsCard(m) {
    const c = card("Trends", null, "cash:trends");
    c.append(el("p", "cfm-note", "Last 13 whole weeks, weekly totals (the weekday rhythm is gone), robust slope (Theil-Sen). A trend is only called rising or falling when its 90% range does not include \"flat\"."));
    // B-1085 (v2.0.55): three columns fit the phone; the 90% range, % a week and the weekly
    // average are one line per row under the table, behind Details. Nothing off-screen.
    const wrap = el("div", "cfm-table-wrap");
    const t = el("table", "cfm-table cfm-trends");
    const head = t.createTHead().insertRow();
    ["", "Trend", "Per week"].forEach((h, i) => { const th = el("th", i >= 2 ? "num" : "", h); head.append(th); });
    const body = t.createTBody();
    const more = el("ul", "cfm-note cfm-trend-more");
    for (const r of m.trends || []) {
      const row = body.insertRow();
      [r.label, r.verdict, r.perWeek].forEach((v, i) => {
        const td = row.insertCell();
        td.textContent = v;
        if (i >= 2) td.className = "num";
        if (i === 1) td.className = r.cls + (r.cls !== "cf-flat" ? " cf-verdict" : "");
      });
      const li = el("li");
      const bits = [r.range && r.range !== "-" ? `90% range ${r.range}` : "", r.pctWeek && r.pctWeek !== "-" ? `${r.pctWeek} a week` : "", r.avg && r.avg !== "-" ? `weekly average ${r.avg}` : ""].filter(Boolean);
      li.append(el("b", null, r.label + ": "), document.createTextNode(bits.length ? bits.join(" · ") : "not enough weeks yet"));
      more.append(li);
    }
    wrap.append(t);
    if (V) { // the 90% range as a bar around "flat"; the table is under it
      const rows = (m.trends || []).map((r) => ({ r, v: [...String(r.range || "").split(" to "), r.perWeek].map(V.cfvNum) })).filter((x) => x.v.length === 3 && x.v.every((z) => z != null)), top = Math.max(1, ...rows.flatMap((x) => x.v.map(Math.abs))), tb = el("div", "cfv-trends");
      rows.forEach(({ r, v }) => { const d = el("div", "cfv-trend"), h = el("div", "cfv-row-h"); h.append(el("span", null, r.label), el("span", "cfv-pill" + (r.cls === "cf-flat" ? "" : " is-info"), r.verdict), el("b", null, `${V.cfvPlus(v[2])} a week`)); d.append(h, V.cfvTrendBar(v[0], v[2], v[1], top)); tb.append(d); });
      if (rows.length) { tb.append(el("p", "cfv-note", "Center line = flat. Bar = the 90% range. When the bar crosses the center, it is not called rising or falling.")); c.append(tb); }
    }
    c.append(wrap);
    if (more.childNodes.length) c.append(more);
    return { c };
  }

  // Lays the tab out; charts need the pane's real width, so they are drawn
  // only while it shows (and again when it is opened - shown()).
  function draw(force) {
    const m = data && data.model;
    const pull = data && data.pull;
    renderStatus(m, pull);
    const key = JSON.stringify([m ? m.builtAt : 0, m && m.disbursement ? m.disbursement.readAt : 0, m && m.autoPayout ? [m.autoPayout.at, m.autoPayout.on, m.autoPayout.payoutCopy ? m.autoPayout.payoutCopy.name + m.autoPayout.payoutCopy.online : "", m.autoPayout.probeText] : 0, view, visible()]); // B-2670: + the automatic payout copy
    if (!force && key === drawnKey) return;
    drawnKey = key;
    const body = $("cfmBody");
    body.textContent = "";
    renderRange(m);
    if (!m) return;
    if (!V) body.append(tilesEl(m));
    const more = rangeTiles(m);
    if (V) body.append(pairsEl(m, more));
    else if (more) body.append(tilesEl(m, more, rangeOf(m)));
    const parts = [dailyCard(m), projCard(m), stockCard(m), payoutsCard(m), buyCard(m), trendsCard(m)];
    for (const p of parts) if (p.c) body.append(p.c);
    if (!(m.stock && m.stock.days && m.stock.days.length)) body.append(el("p", "cfm-note", "No Amazon stock history yet (the hourly SP-API pull writes it) - the Stock at Amazon card shows once it does."));
    if (self.ShopperDisbursementView) self.ShopperDisbursementView.mount(body, m); // B-2657: the Disbursement card on top + the payout renames
    if (V) { body.prepend(moneyCard(m)); body.append(dateBar); } // B-3152
    if (visible()) for (const p of parts) if (p.draw) p.draw();
    if (V) link.set(link.get());
  }

  // the pressed range button + Custom's From / To (typed MM/DD/YYYY, remote/date-input.js)
  function renderRange(m) {
    const kind = view.range === "month" || view.range === "last-month" || view.range === "custom" ? view.range : "days";
    for (const b of $("cfmRange").querySelectorAll("button")) b.setAttribute("aria-pressed", String(kind === "days" ? Number(b.dataset.days) === view.days : b.dataset.range === kind));
    const row = $("cfmCustom");
    if (!row) return;
    row.hidden = kind !== "custom";
    const D = self.ShopperDateInput;
    if (kind !== "custom" || !D) return;
    for (const [id, key] of [["cfmFrom", "from"], ["cfmTo", "to"]]) {
      const input = $(id);
      if (document.activeElement !== input && view[key]) input.value = D.isoToTyped(view[key]);
    }
  }

  function applyNotes() {
    const pane = $("cashFlowPane");
    if (pane) pane.classList.toggle("cfm-notes-on", !!view.notes);
    const b = $("cfmNotesToggle");
    if (b) { b.classList.toggle("is-on", !!view.notes); b.setAttribute("aria-expanded", view.notes ? "true" : "false"); }
  }

  // applied when both boxes hold a real date; reversed dates count swapped (resolveRange), the boxes are put in order on leaving them
  function applyCustom() {
    const D = self.ShopperDateInput;
    const from = D.readValue($("cfmFrom").value), to = D.readValue($("cfmTo").value);
    for (const [id, v] of [["cfmFrom", from], ["cfmTo", to]]) if ($(id).value.length === 10 && !v) $(id).setAttribute("aria-invalid", "true");
    if (!from || !to) return;
    if (from === view.from && to === view.to) return;
    view.from = from; view.to = to; saveView(); draw(true);
  }

  function orderCustom(e) {
    if ($("cfmCustom").contains(e.relatedTarget) || !(view.from && view.to && view.from > view.to)) return;
    [view.from, view.to] = [view.to, view.from];
    const D = self.ShopperDateInput;
    $("cfmFrom").value = D.isoToTyped(view.from); $("cfmTo").value = D.isoToTyped(view.to); saveView();
  }

  function render(cashFlow) {
    data = cashFlow && typeof cashFlow === "object" ? cashFlow : null;
    draw(false);
  }
  function shown() { draw(true); }

  function wire() {
    const range = $("cfmRange");
    if (range) range.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-days], button[data-range]");
      if (!b) return;
      if (b.dataset.days) { view.days = Number(b.dataset.days); view.range = "days"; }
      else {
        // Custom starts from the dates used last, else the range that was showing
        const m = data && data.model;
        if (b.dataset.range === "custom" && m && !(view.from && view.to)) { const r = rangeOf(m); view.from = r.from <= r.to ? r.from : r.to; view.to = r.to; }
        view.range = b.dataset.range;
      }
      saveView();
      draw(true);
    });
    if (self.ShopperDateInput && $("cfmFrom")) for (const id of ["cfmFrom", "cfmTo"]) { self.ShopperDateInput.attach($(id)); $(id).addEventListener("input", applyCustom); $(id).addEventListener("focusout", orderCustom); }
    const pull = $("cfmPull");
    if (pull) pull.addEventListener("click", () => {
      pull.disabled = true;
      pull.textContent = "Asking...";
      self.ShopperRemote.sendCommand("cashFlowPull", {});
    });
    const notes = $("cfmNotesToggle");
    if (notes) notes.addEventListener("click", () => { view.notes = !view.notes; saveView(); applyNotes(); });
    applyNotes();
    const reload = $("cfmReload");
    if (reload) reload.addEventListener("click", () => self.ShopperRemote.sendCommand("cashFlowRefresh", {}));
    let t = null;
    window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => { if (visible()) draw(true); }, 150); });
  }

  if (!C) {
    self.ShopperCashFlowView = { render() {}, shown() {}, wire() {}, missing: true };
    return;
  }
  self.ShopperCashFlowView = { render, shown, wire, nights };
})();
