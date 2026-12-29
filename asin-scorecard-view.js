// remote/asin-scorecard-view.js - B-2701: the phone's Money > ASIN Scorecard.
//
// The laptop page's best 15 / worst 15 on the phone: two folds (closed, with counts - B-2658), one card per ASIN (rank, score ring, three why chips,
// the signal strip). A tap opens a full-screen breakout - the pie of the sales dollar, every signal as a diverging bar with its plain line, the
// numbers, stacked - drawn by the SAME code as the laptop page: lib/asin-scorecard.js + lib/donut-svg.js, wrapped unchanged in asin-scorecard-lib.js.
// The list comes from the laptop's last Dashboard refresh (payload dashboard.spend.asinScorecard, lib/remote-asin-scorecard.js). READ-ONLY: the one
// command is asinScorecardRecompute (no payload). Also draws the buy list card's small Top / Bottom badge (badge()). textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var A = root.ShopperAsinScore;
  var doc = root.document;
  var pane = doc.getElementById("asinScorePane");
  if (!P || !A || !pane) return;
  var U = P.ui;
  try { if (typeof REMOTE_LABELS !== "undefined") { REMOTE_LABELS.asinScorecardRecompute = "Recompute the ASIN Scorecard"; REMOTE_LABELS.asinScorecardMark = "Mark an ASIN Keep / Retire"; } } catch (e) { /* labels are cosmetic */ }

  var MAX_PTS = 25;
  var data = null; // the payload's { at, from, to, eligible, best, worst } (null = not sent yet)
  var drawnKey = "";
  var sheet = null;
  var sheetAsin = "";
  var ranksSrc = null;
  var ranksCache = null;

  function el(tag, cls, text) { return U.el(tag, cls, text); }

  // The payload is COMPACT (lib/remote-asin-scorecard.js): positional points, text for the biggest movers, [key, value] pie, short stat keys.
  // inflate() rebuilds the full shape (labels from the wrapped lib's SCORE_WEIGHTS) once per payload; the drawing code below never sees the compact form.
  var STAT = { u3: "units30", u9: "units90", s9: "sales90", n3: "net30", n9: "net90", m3: "margin30", m9: "margin90", tr: "trend", rf: "refunds90", rr: "refundRate", vr: "vocReturnRate", rt: "rating", rv: "reviews", bb: "bankBuys", ub: "underBuys", be: "bankEffect", aa: "atAmazon", cv: "cover", ag: "aged181", ai: "ais", b1: "buys180", tf: "transfer", i3: "inStock30", tp: "topReason", vg: "vocGrade", vp: "vocPcx" };
  var PIE = { cogs: "Cost of goods", fees: "Amazon fees & other", costs: "Costs & fees", profit: "Net profit", lost: "Lost" };
  function inflateOne(x) {
    if (!x || Array.isArray(x.signals) || !Array.isArray(x.p)) return x; // already full (or junk)
    var W = A.SCORE_WEIGHTS || [];
    var sigs = W.map(function (w, i) {
      var nd = x.p[i] == null;
      var pts = nd ? 0 : Number(x.p[i]);
      var txt = x.x && x.x[i] != null ? String(x.x[i]) : nd ? "no data" : pts === 0 ? "No effect on the score" : "";
      return { key: w.key, label: w.label, pts: pts, nodata: nd, text: txt };
    });
    var byKey = {};
    sigs.forEach(function (g) { byKey[g.key] = g; });
    // chips: the short sentence like the laptop; label + points only as a fallback
    var reasons = (x.c || []).map(function (k) {
      var g = byKey[k];
      if (!g) return null;
      var gi = W.findIndex(function (w) { return w.key === k; });
      var line = x.x && x.x[gi] != null ? String(x.x[gi]) : "";
      return { key: k, label: g.label, text: line || g.label + " " + signedPts(g.pts), pts: g.pts, tone: g.pts > 0 ? "good" : "bad" };
    }).filter(Boolean);
    var st = {};
    var raw = x.st || {};
    Object.keys(STAT).forEach(function (k) { st[STAT[k]] = raw[k] == null ? null : raw[k]; });
    st.hrra = !!raw.hr;
    st.underNow = raw.un == null ? null : !!raw.un;
    st.noSales30 = !!raw.ns;
    st.creep = raw.cr ? { last3Avg: raw.cr[0], avg90: raw.cr[1], pct: raw.cr[2] } : null;
    var pie = null;
    if (x.pie && Array.isArray(x.pie.s) && x.pie.s.length) {
      var tot = x.pie.s.reduce(function (a, e) { return a + Number(e[1]); }, 0);
      pie = { total: Math.round(tot * 100) / 100, loss: !!x.pie.loss, slices: x.pie.s.map(function (e) { return { key: e[0], label: PIE[e[0]] || e[0], value: e[1], pct: tot > 0 ? Math.round((Number(e[1]) / tot) * 1000) / 10 : 0 }; }) };
    }
    // B-2708: why it is (not) in play - { state, why, mark, buyAgain }
    var a = x.a || null;
    var activity = a ? { state: a.s === "w" ? "winding" : a.s === "r" ? "retired" : "active", why: a.w || "", mark: a.m === "k" ? "keep" : a.m === "r" ? "retire" : "", buyAgain: !!a.b } : null;
    return { asin: x.asin, title: x.title, rank: x.rank, score: x.score, grade: x.grade, reasons: reasons, signals: sigs, pie: pie, stats: st, activity: activity, early: x.e ? { why: String(x.e) } : null, spark: Array.isArray(x.sp) ? x.sp : null }; // B-2717
  }
  var inflated = null, inflatedSrc = null;
  function inflate(sc) {
    if (!sc || !Array.isArray(sc.best)) return null;
    if (sc === inflatedSrc) return inflated;
    inflatedSrc = sc;
    inflated = { at: sc.at, from: sc.from, to: sc.to, eligible: sc.eligible, best: sc.best.map(inflateOne), worst: (sc.worst || []).map(inflateOne), winding: (sc.winding || []).map(inflateOne), retired: (sc.retired || []).map(inflateOne), early: (sc.early || []).map(inflateOne), cnt: Array.isArray(sc.cnt) ? sc.cnt : null };
    return inflated;
  }
  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function money(n, cents) {
    var v = Number(n);
    if (n == null || !isFinite(v)) return "—";
    var a = Math.abs(v);
    var body = cents || a < 100 ? a.toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ",") : group(Math.round(a));
    return (v < 0 ? "-$" : "$") + body;
  }
  function pct(n) { return n == null || !isFinite(Number(n)) ? "—" : (Math.round(Number(n) * 10) / 10).toFixed(1) + "%"; }
  function whole(n) { return n == null || !isFinite(Number(n)) ? "—" : group(Math.round(Number(n))); }
  function signedPts(p) { return (p > 0 ? "+" : p < 0 ? "−" : "") + Math.abs(Math.round(Number(p) * 10) / 10); }

  // ---- cards ----------------------------------------------------------------------------------------------------------------------
  function chip(r) {
    var c = el("span", "asp-chip asp-chip-" + (r.tone === "good" ? "good" : "bad"), r.text);
    return c;
  }
  function card(x, side) {
    var b = el("div", "asp-card asp-card-" + side);
    b.setAttribute("role", "button");
    b.tabIndex = 0;
    b.setAttribute("data-asin", x.asin);
    var act = x.activity || null;
    b.setAttribute("aria-label", (side === "good" ? "Best number " + x.rank : side === "bad" ? "Worst number " + x.rank : "Not buying now") + ": " + (x.title || x.asin) + ", score " + x.score + " of 100" + (act && act.buyAgain ? ", buy again?" : "") + ". Open the breakout.");
    var top = el("span", "asp-top");
    if (side !== "off") top.appendChild(el("span", "asp-rank", "#" + x.rank));
    top.appendChild(A.scoreRingSvg(doc, { score: x.score, grade: x.grade, size: 46 }));
    var mid = el("span", "asp-mid");
    mid.appendChild(el("span", "asp-title", x.title || "(no name on file)"));
    mid.appendChild(el("span", "asp-asin", x.asin + " · grade " + x.grade));
    top.appendChild(mid);
    b.appendChild(top);
    var earlyHere = !!(x.early && side === "off" && (!act || act.state === "active")); // B-2808: a too-early card says how little has reached Amazon
    if (earlyHere || (act && act.why)) { // B-2708
      var why = el("span", "asp-why", "");
      if (act && act.buyAgain) why.appendChild(el("span", "asp-chip asp-chip-good asp-again", "Buy again?"));
      why.appendChild(doc.createTextNode(earlyHere ? x.early.why : act.why));
      b.appendChild(why);
    }
    var chips = el("span", "asp-chips");
    (x.reasons || []).slice(0, 3).forEach(function (r) { chips.appendChild(chip(r)); });
    b.appendChild(chips);
    var strip = el("span", "asp-strip");
    // B-2717: the 90-day net profit sparkline (estimated: units sold a day x Sellerboard's profit per unit); the signal strip only until the next Recompute stores one
    var CH = root.ShopperChart, sp = Array.isArray(x.spark) ? x.spark : null;
    if (CH && CH.sparkSvg && sp && sp.filter(function (v) { return v != null; }).length >= 2) {
      var neg = !!(x.stats && Number(x.stats.net90) < 0);
      strip.appendChild(CH.sparkSvg(sp, { width: 170, height: 24, cls: "s-spark asp-spark" + (neg ? " s-spark-neg" : ""), label: "Net profit, last 90 days (estimated)", zero: true }));
      strip.title = "Net profit, last 90 days - estimated from units sold each day x Sellerboard's profit per unit";
    } else strip.appendChild(A.miniBarsSvg(doc, { signals: x.signals || [], max: MAX_PTS, label: "Signal strengths: green up, red down" }));
    b.appendChild(strip);
    b.addEventListener("click", function () { open(x.asin); });
    b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(x.asin); } });
    return b;
  }
  // B-2708: "Not buying now" - winding down, then retired, in one fold (closed, with its count)
  function offFold(d) {
    var s = el("div", "section dash-sec asp-sec");
    s.setAttribute("data-asc", "off");
    s.appendChild(el("h3", "", "Not buying now"));
    var lines = el("div", "lines asp-lines");
    [["Winding down (stock left to sell or on the way)", d.winding, d.cnt ? d.cnt[1] : 0, d.cnt ? d.cnt[3] : 0], ["Retired", d.retired, d.cnt ? d.cnt[2] : 0, d.cnt ? d.cnt[4] : 0]].forEach(function (g) {
      if (!g[1].length) return;
      lines.appendChild(el("p", "muted small asp-off-head", g[0] + " - " + whole(g[2] || g[1].length)));
      g[1].forEach(function (x) { lines.appendChild(card(x, "off")); });
      if (g[2] > g[1].length) lines.appendChild(el("p", "muted small asp-more", "and " + whole(g[2] - g[1].length) + " more (on the laptop page)"));
    });
    s.appendChild(lines);
    return s;
  }
  // B-2808: "Too early to judge" - a closed fold with its count (cards say how little has reached Amazon)
  function earlyFold(d) {
    var s = el("div", "section dash-sec asp-sec");
    s.setAttribute("data-asc", "early");
    s.appendChild(el("h3", "", "Too early to judge"));
    var lines = el("div", "lines asp-lines");
    var n = d.cnt && d.cnt[5] != null ? d.cnt[5] : d.early.length;
    var more = d.cnt && d.cnt[6] ? d.cnt[6] : 0;
    lines.appendChild(el("p", "muted small asp-off-head", "Under 10 sold and under 14 days in stock so far - " + whole(n)));
    d.early.forEach(function (x) { lines.appendChild(card(x, "off")); });
    if (more > 0 || n > d.early.length) lines.appendChild(el("p", "muted small asp-more", "and " + whole(Math.max(more, n - d.early.length)) + " more (on the laptop page)"));
    s.appendChild(lines);
    return s;
  }
  function fold(key, title, list, side) {
    var s = el("div", "section dash-sec asp-sec");
    s.setAttribute("data-asc", key);
    s.appendChild(el("h3", "", title));
    var lines = el("div", "lines asp-lines");
    list.forEach(function (x) { lines.appendChild(card(x, side)); });
    s.appendChild(lines);
    return s;
  }

  // ---- the breakout ---------------------------------------------------------------------------------------------------------------
  function fig(label, value, sub, cls) {
    var f = el("div", "asp-fig");
    f.appendChild(el("span", "asp-fig-l", label));
    f.appendChild(el("b", "asp-fig-v" + (cls ? " " + cls : ""), value == null || value === "" ? "—" : value));
    if (sub) f.appendChild(el("span", "asp-fig-s", sub));
    return f;
  }
  function pie(x) {
    var wrap = el("div", "asp-pie");
    var p = x.pie;
    if (!p || !p.slices || !p.slices.length) { wrap.appendChild(el("p", "muted small", "No pie - Sellerboard has no 90-day sales for this ASIN.")); return wrap; }
    var lost = p.slices.filter(function (s) { return s.key === "lost"; })[0];
    var profit = p.slices.filter(function (s) { return s.key === "profit"; })[0];
    wrap.appendChild(A.donutSvg(doc, { slices: p.slices, big: lost ? "-" + money(lost.value) : profit ? money(profit.value) : money(p.total), small: lost ? "lost in 90 d" : "profit in 90 d", label: "Where each sales dollar went over 90 days" }));
    var legend = el("ul", "asp-legend");
    p.slices.forEach(function (s) {
      var li = el("li", "asp-leg");
      li.appendChild(el("span", "asp-swatch dn-s-" + s.key));
      li.appendChild(el("span", "asp-leg-l", s.label));
      li.appendChild(el("b", "asp-leg-v", money(s.value) + " · " + pct(s.pct)));
      legend.appendChild(li);
    });
    wrap.appendChild(legend);
    return wrap;
  }
  function signals(x) {
    var box = el("div", "asp-sigs");
    (x.signals || []).forEach(function (s) {
      var row = el("div", "asp-sig" + (s.nodata ? " asp-sig-off" : ""));
      row.setAttribute("data-key", s.key);
      row.appendChild(el("span", "asp-sig-l", s.label));
      row.appendChild(A.barRowSvg(doc, { pts: s.pts, max: MAX_PTS, label: s.label + ": " + signedPts(s.pts) + " points" }));
      row.appendChild(el("b", "asp-sig-p" + (s.pts > 0 ? " asp-up" : s.pts < 0 ? " asp-down" : ""), s.nodata ? "—" : signedPts(s.pts)));
      row.appendChild(el("span", "asp-sig-t", s.text));
      box.appendChild(row);
    });
    return box;
  }
  function stats(x) {
    var t = x.stats || {};
    var g = el("div", "asp-grid");
    g.appendChild(fig("Units 30 d / 90 d", whole(t.units30) + " / " + whole(t.units90)));
    g.appendChild(fig("Sales 90 d", money(t.sales90)));
    g.appendChild(fig("Net profit 90 d", money(t.net90), t.net30 != null ? "30 d: " + money(t.net30) : "", t.net90 < 0 ? "asp-down" : ""));
    var arrow = t.trend == null ? "" : t.trend > 0.05 ? "▲" : t.trend < -0.05 ? "▼" : "▬";
    g.appendChild(fig("Margin 30 d / 90 d", pct(t.margin30) + " / " + pct(t.margin90), t.trend == null ? "" : arrow + " " + (t.trend > 0 ? "+" : "") + t.trend + " points", t.trend < -0.05 ? "asp-down" : t.trend > 0.05 ? "asp-up" : ""));
    g.appendChild(fig("Refund rate 90 d", t.refundRate == null ? "—" : pct(t.refundRate), [t.refunds90 != null ? whole(t.refunds90) + " refunded" : "", t.vocReturnRate != null ? "Seller Central " + pct(t.vocReturnRate) : "", t.topReason ? "top reason: " + t.topReason : ""].filter(Boolean).join(" · ")));
    g.appendChild(fig("Voice of the customer", t.vocGrade || "—", [t.vocPcx && t.vocPcx !== t.vocGrade ? "product experience " + t.vocPcx : "", t.rating != null ? t.rating + "★" : "", t.reviews != null ? whole(t.reviews) + " reviews" : "", t.hrra ? "HRRA risk" : ""].filter(Boolean).join(" · "), /poor/i.test(t.vocGrade || "") ? "asp-down" : ""));
    g.appendChild(fig("Underwater", t.bankBuys ? whole(t.underBuys) + " of " + whole(t.bankBuys) + " buys" : "—", t.bankEffect != null ? "Bank effect " + money(t.bankEffect, true) + (t.underNow ? " · underwater now" : "") : "", t.underBuys > 0 ? "asp-down" : ""));
    var c = t.creep;
    g.appendChild(fig("Last 3 buys vs 90-d average", c ? money(c.last3Avg, true) + " vs " + money(c.avg90, true) : "—", c ? (c.pct > 0 ? "+" : "") + c.pct + "%" : "needs 4+ buys in 90 d", c && c.pct >= 8 ? "asp-down" : ""));
    var cover = t.noSales30 ? (t.inStock30 != null ? "none sold in " + whole(t.inStock30) + " in-stock d" : "none sold in 30 d") : t.cover != null ? whole(t.cover) + " days of cover" : "";
    g.appendChild(fig("At Amazon", t.atAmazon == null ? "—" : whole(t.atAmazon), [t.transfer > 0 ? "+ " + whole(t.transfer) + " in transfer" : "", cover, t.aged181 > 0 ? whole(t.aged181) + " aged 181+ d" : "", t.ais > 0 ? "aged fee ~" + money(t.ais, true) : ""].filter(Boolean).join(" · "), t.aged181 > 0 || t.noSales30 ? "asp-down" : ""));
    g.appendChild(fig("Buys in 180 d", whole(t.buys180)));
    return g;
  }
  function find(asin) {
    if (!data) return null;
    var hit = null;
    (data.best || []).forEach(function (x) { if (!hit && x.asin === asin) hit = { x: x, list: "best" }; });
    (data.worst || []).forEach(function (x) { if (!hit && x.asin === asin) hit = { x: x, list: "worst" }; });
    (data.early || []).forEach(function (x) { if (!hit && x.asin === asin) hit = { x: x, list: "early" }; });
    (data.winding || []).forEach(function (x) { if (!hit && x.asin === asin) hit = { x: x, list: "winding" }; });
    (data.retired || []).forEach(function (x) { if (!hit && x.asin === asin) hit = { x: x, list: "retired" }; });
    return hit;
  }
  function link(text, href) { var a = el("a", "mini-btn asp-link", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; }
  // B-2708: Keep / Retire / Back to automatic - the laptop writes the mark and re-sorts; the list here follows with the next Dashboard refresh
  function markBar(x) {
    var act = x.activity;
    if (!act) return;
    var bar = el("div", "asp-mark");
    if (act.why) bar.appendChild(el("p", "muted small asp-mark-why", x.early && act.state === "active" ? x.early.why : act.why)); // B-2808
    function btn(text, mark) {
      var b = el("button", "mini-btn asp-mark-btn", text);
      b.type = "button";
      b.setAttribute("data-mark", mark);
      b.addEventListener("click", function () {
        U.send("asinScorecardMark", { asin: x.asin, mark: mark }, b).then(function (r) { U.say(r, mark === "auto" ? "Back to automatic - it shows here after the next Dashboard refresh" : (mark === "keep" ? "Kept" : "Retired") + " - it moves here after the next Dashboard refresh"); });
      });
      return b;
    }
    bar.appendChild(btn(act.state === "active" ? "Retire" : "Keep", act.state === "active" ? "retire" : "keep"));
    if (act.mark) bar.appendChild(btn("Back to automatic", "auto"));
    sheet.appendChild(bar);
  }
  function drawSheet(hit) {
    var x = hit.x;
    sheet.textContent = "";
    var head = el("div", "asp-d-head");
    var back = el("button", "mini-btn asp-back", "Back");
    back.type = "button";
    back.addEventListener("click", close);
    head.appendChild(back);
    head.appendChild(A.scoreRingSvg(doc, { score: x.score, grade: x.grade, size: 56 }));
    var ht = el("div", "asp-d-ht");
    ht.appendChild(el("h2", "asp-d-title", x.title || "(no name on file)"));
    ht.appendChild(el("div", "asp-d-sub", x.asin + " · " + (hit.list === "best" ? "Best #" + x.rank : hit.list === "worst" ? "Worst #" + x.rank : hit.list === "early" ? "Too early to judge" : hit.list === "winding" ? "Winding down" : "Retired") + " · score " + x.score + " · grade " + x.grade));
    head.appendChild(ht);
    sheet.appendChild(head);
    markBar(x);
    var s1 = el("div", "section asp-d-sec"); s1.appendChild(el("h3", "", "Where each sales dollar went (90 days)")); s1.appendChild(pie(x)); sheet.appendChild(s1);
    var s2 = el("div", "section asp-d-sec"); s2.appendChild(el("h3", "", "What moved the score")); s2.appendChild(signals(x)); sheet.appendChild(s2);
    var s3 = el("div", "section asp-d-sec"); s3.appendChild(el("h3", "", "The numbers")); s3.appendChild(stats(x)); sheet.appendChild(s3);
    var l = el("div", "asp-links");
    l.appendChild(link("Voice of the Customer", "https://sellercentral.amazon.com/voice-of-the-customer"));
    l.appendChild(link("Amazon listing", "https://www.amazon.com/dp/" + encodeURIComponent(x.asin)));
    sheet.appendChild(l);
  }
  function open(asin) {
    var hit = find(asin);
    if (!hit) { U.toast("That ASIN is not on the Scorecard now.", true); return; }
    if (!sheet) { sheet = el("div", "asp-sheet"); sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); pane.appendChild(sheet); }
    sheetAsin = asin;
    drawSheet(hit);
    sheet.hidden = false;
    sheet.scrollTop = 0;
    doc.body.classList.add("asp-open");
  }
  function close() {
    sheetAsin = "";
    if (sheet) sheet.hidden = true;
    doc.body.classList.remove("asp-open");
  }

  // ---- the pane -------------------------------------------------------------------------------------------------------------------
  function stamp(d) { try { return new Date(d.at).toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }
  function draw() {
    var key = JSON.stringify(data);
    if (key === drawnKey) return;
    drawnKey = key;
    // a breakout being read is left alone; its numbers refresh with the next draw
    var keep = sheet && !sheet.hidden ? sheetAsin : "";
    var old = sheet;
    pane.textContent = "";
    sheet = null;
    var head = el("div", "asp-head");
    var rc = el("button", "primary-btn mini-btn asp-recompute", "Recompute");
    rc.type = "button";
    rc.addEventListener("click", function () {
      U.send("asinScorecardRecompute", {}, rc, "Working out the scorecard...").then(function (r) { U.say(r, "Scorecard recomputed - it shows here after the next Dashboard refresh"); });
    });
    head.appendChild(rc);
    head.appendChild(el("p", "muted small asp-status", !data ? "Not read yet - refresh the Dashboard on the laptop." : (data.best.length + data.worst.length ? "As of " + stamp(data) + " · " + (data.eligible == null ? "?" : whole(data.eligible)) + " ASINs scored" + (data.from ? " · Sellerboard " + data.from + " to " + data.to : "") + (data.cnt ? " · " + whole(data.cnt[0]) + " active, " + whole(data.cnt[1]) + " winding down, " + whole(data.cnt[2]) + " retired" + (data.cnt[5] > 0 ? ", " + whole(data.cnt[5]) + " too early to judge" : "") : "") : "Nothing is scored yet - tap Recompute (it reads Sellerboard's figures itself, about a minute).")));
    pane.appendChild(head);
    if (data) {
      pane.appendChild(fold("best", "Best 15", data.best, "good"));
      pane.appendChild(fold("worst", "Worst 15", data.worst, "bad"));
      if (data.early && data.early.length) pane.appendChild(earlyFold(data)); // B-2808
      if ((data.winding && data.winding.length) || (data.retired && data.retired.length)) pane.appendChild(offFold(data)); // B-2708
      else if (!data.cnt && data.best.length + data.worst.length) pane.appendChild(el("p", "muted small asp-status", "Tap Recompute to sort out ASINs you are no longer buying."));
    }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (keep) { var hit = find(keep); if (hit) open(keep); else close(); }
  }

  P.register("asinscore", {
    pane: pane,
    shown: function () { draw(); },
    left: function () { close(); },
    render: function (p) {
      var sp = p && p.dashboard && p.dashboard.spend;
      data = sp && sp.asinScorecard && Array.isArray(sp.asinScorecard.best) ? inflate(sp.asinScorecard) : null;
      draw();
    }
  });

  // The buy list card's corner pill (display only). sc = the payload's asinScorecard (app.js hands it over). -> a button or null.
  function ranksFor(sc) {
    if (sc !== ranksSrc) { ranksSrc = sc; ranksCache = sc ? A.scorecardRanks({ at: sc.at, best: sc.best, worst: sc.worst }) : null; }
    return ranksCache;
  }
  function badge(asin, sc) {
    var b = A.scorecardBadgeLabel(asin, ranksFor(sc));
    if (!b) return null;
    var n = el("span", "asp-badge asp-badge-" + b.kind, b.label);
    n.setAttribute("role", "button");
    n.tabIndex = 0;
    n.title = b.title;
    n.setAttribute("aria-label", b.title);
    function go(e) {
      e.stopPropagation();
      if (typeof root.switchTab === "function") root.switchTab("asinscore");
      data = sc && Array.isArray(sc.best) ? inflate(sc) : data;
      draw();
      open(asin);
    }
    n.addEventListener("click", go);
    n.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
    return n;
  }

  root.ShopperAsinScorecardView = Object.freeze({ badge: badge, open: open, close: close });
})(self);
