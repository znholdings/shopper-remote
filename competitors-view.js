// remote/competitors-view.js - B-2043 (v2.0.154): Competitor ASINs (Sourcing) on the phone. Rows come from payload.pages.competitors (the laptop page's own
// SHOPPER_COMP_GET, thinned: 100 rows a list). Writes (each one laptop handler): compSeen {asins} (Reject), compSeenAll {seller | all:true} (Reject all), compUnseen {asins} (Un-reject), compTrack {seller, action}, compWatch {asin}, compWatchAdd {asin, url} (B-2721), compUnwatch {asins}, compWatchRecheck, compWalmartRetry (B-2620), compWalmartQuietEnd (B-2662), compWatchMinSales {value} (B-2461).
// The filter numbers are read-only here - "change on the desktop" (Zach 11/11). DOM API, textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  var pane = doc.getElementById("competitorsPane");
  if (!P || !pane) return;
  var U = P.ui;
  var ORIGIN_WORD = { sibling: "Sibling of your source", brand: "Your brand", history: "Your history" }; // B-2597: the words of lib/lead-intake.js LI_WORDS (this file is a plain script, no imports)
  if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { compSeen: "Competitors: reject", compSeenAll: "Competitors: reject all", compUnseen: "Competitors: un-reject", compWatch: "Competitors: watch", compWatchAdd: "Competitors: add to Watching", compUnwatch: "Competitors: stop watching", compWatchRecheck: "Competitors: re-check watching now", compWalmartRetry: "Competitors: try Walmart again", compWalmartQuietEnd: "Competitors: end the Walmart quiet test", gatedBrandFix: "Gated brands: correct a row", compWatchMinSales: "Competitors: watching sales a month", compTrack: "Competitors: pin / drop / add", compRunNow: "Competitors: run now", compLeadBar: "Competitors: leads profit bar", compRerank: "Competitors: re-rank now" });

  var data = null;
  var tab = "leads"; // B-2221 (v2.0.179): Leads is the default
  var bar = null; // the sliders' local value until it is saved (null = the saved one from the laptop)
  var barTimer = null;
  var KIND = { upc: "UPC match", close: "Close match" };
  var SHOPS = { walmart: "Walmart", samsclub: "Sam's Club", target: "Target", walgreens: "Walgreens", homedepot: "Home Depot" };
  var pick = "";
  var sig = "";
  var f = {};
  var SB = root.ShopperSourcingSearch; // B-2288
  var sbar = SB ? SB.bar(pane, {
    units: "#competitorsPane .pg-cp-row, #competitorsPane .pg-cp-seller", placeholder: "ASIN, brand, product, seller, store",
    also: function (toks) { return data ? SB.alsoText(SB.tabsWithHits(data, barNow(), toks, pick), tab) : ""; },
    cut: function () { return cutNow(); }
  }) : null;
  // true when the open tab holds only part of its list (the phone gets the top 100 rows of each)
  function cutNow() {
    if (!data) return false;
    var c = data.counts || {}, n = function (a) { return (a || []).length; };
    if (tab === "leads") return !!(data.leads && data.leads.atBar > n(data.leads.rows));
    if (tab === "waiting") return !!(data.waiting && data.waiting.count > n(data.waiting.rows));
    if (tab === "watching") return !!(data.watching && data.watching.cut);
    if (tab === "all") return c.all > n(data.all);
    if (tab === "candidates") return c.candidates > n(data.candidates && data.candidates.today) + n(data.candidates && data.candidates.older);
    return false;
  }

  function todayCt() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now()); } // B-2620
  // B-2312: the Auto-find ready line (same words as lib/ready-line.js)
  function readyWords(job, left) {
    var f = function (ms, o) { return new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "America/Chicago" }, o)).format(ms); };
    var now = Date.now(), p = todayCt();
    var j = job && job.day === p ? job : null;
    if (j && j.finished) return "Auto-find done" + (j.finishedAt > 0 ? " " + f(j.finishedAt, { hour: "numeric", minute: "2-digit" }) : "") + " (" + (j.searches || 0) + " searched)";
    if (j && j.stop && j.stop.final) return "Auto-find stopped " + f(j.stop.at, { hour: "numeric", minute: "2-digit" }) + " - could not reach Walmart (" + j.stop.why + "); " + (Number(j.searches) || 0) + " searched, the rest wait for tomorrow"; // B-2583
    if (j && j.stop) return "Auto-find waiting - could not reach Walmart (" + j.stop.why + "); trying again " + f(j.stop.retryAt, { hour: "numeric", minute: "2-digit" }); // B-2583
    if (j && j.started) return "Auto-find searching - " + Math.max(0, Number(left) || 0) + " left";
    return Number(f(now, { hour: "numeric", hour12: false })) % 24 >= 9 ? "Auto-find did not start today" : "Auto-find starts 3 AM"; // B-2442 (lib/ready-line.js builds it from MATCH_WINDOW_CT)
  }

  function money(v) { return v == null ? "-" : "$" + Number(v).toFixed(2); }
  function nz(v) { return v == null ? "-" : String(v); }
  function label(id) { var s = data && (data.sellers || []).filter(function (x) { return x.id === id; })[0]; return s && s.name ? s.name : id; }
  function link(text, href) { var a = U.el("a", "", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; }

  // B-3000: the source listing a lead row shows (the same rule as sourcing/reject-why-box.js sourceUrlOf). "" = no listing to reject.
  function sourceUrlOf(it) {
    var m = it && it.match;
    if (!m || m.status !== "found") return "";
    var picks = [m.best].concat(m.more || []).filter(function (c) { return c && c.url && !c.notSource; });
    var u = (it.leadInfo && it.leadInfo.url) || "";
    var hit = u ? picks.filter(function (c) { return c.url === u; })[0] || picks.filter(function (c) { return c.url.indexOf(u) === 0; })[0] : null; // the phone cuts long strings
    return hit ? hit.url : picks[0] ? picks[0].url : "";
  }
  // B-2633: the lead's own Reject opens the "Why is this not a good lead?" box ("Reject all ASINs" stays one press). -> { button, box }
  // B-3000: with a source listing it asks "This source only" (matchReject) or "The whole ASIN" (compSeen), and the note goes with either. With none it is "Reject ASIN" + Save.
  function rejectBox(it) {
    var M = root.ShopperMatchBlock;
    var url = M && M.whyBox ? sourceUrlOf(it) : "";
    function whole(text, b) { return U.send("compSeen", { asins: [it.asin], note: text }, b).then(function (res) { U.say(res, "Rejected"); return res; }); }
    var o = { title: "Why is this not a good lead?", placeholder: "Why is this not a good lead? (optional)", taps: [], textRequired: false };
    if (url) o.choices = [
      { label: "This source only", help: "Shopper looks for another source tomorrow morning", onPick: function (text, b) { return U.send("matchReject", { asin: it.asin, url: url, reason: "", note: text }, b).then(function (res) { U.say(res, (res && res.result && res.result.text) || "Rejected this source."); return res; }); } },
      { label: "The whole ASIN", help: "Never shown again, from any source", onPick: whole }
    ];
    else o.onSave = whole;
    var box = M && M.whyBox ? M.whyBox(o) : null;
    var btn = U.btn(url ? "Reject lead" : "Reject ASIN", "mini-btn", function () {
      if (!box) { U.send("compSeen", { asins: [it.asin] }, btn).then(function (res) { U.say(res, "Rejected"); }); return; }
      box.hidden = !box.hidden; if (!box.hidden && box.focusBox) box.focusBox();
    });
    return { button: btn, box: box };
  }
  function row(it, showSeen, watchBtn) { // B-2461: watchBtn = a Watch button (Leads / Waiting / Candidates rows)
    var r = U.el("div", "line pg-cp-row" + (it.seen ? " pg-cp-seen" : ""));
    r.setAttribute("data-search", [it.brand].concat(it.sellers || []).filter(Boolean).join(" ")); // B-2288: hidden search words
    var main = U.el("div", "pg-cp-main");
    var t = U.el("div", "");
    if (it.score != null) t.appendChild(U.el("b", "pg-cp-score", it.score + " "));
    if (it.outcome && it.outcome.text) { var oc = U.el("span", "oc-tag" + (it.outcome.thin ? " is-thin" : "") + (it.outcome.tested ? "" : " is-untested"), it.outcome.text); oc.title = it.outcome.hover || ""; oc.setAttribute("data-nosearch", "1"); t.appendChild(oc); t.appendChild(doc.createTextNode(" ")); } // B-2604: the learned-guess tag (Leads rows only), shown beside the score
    var stores = Math.max(Number(it.stores) || 0, (it.sellers || []).length);
    if (stores >= 2) t.appendChild(U.el("b", "pg-cp-multi", "In " + stores + " storefronts "));
    t.appendChild(doc.createTextNode(String(it.title || it.asin)));
    main.appendChild(t);
    var fromTxt = (it.sellers || []).length ? "from " + (it.sellers || []).map(label).join(", ") : ""; // B-2606: a Keepa-search row has no seller yet - no empty "from "
    main.appendChild(U.el("div", "muted small", [it.asin, "rank " + nz(it.rank), money(it.price), "sold/mo " + nz(it.sold), "offers " + nz(it.offers), it.amazon ? "Amazon on listing" : "", it.origin === "standing" ? "standing catalog: " + (it.carry ? it.carry.n : 1) + " tracked sellers carry it" : "", it.originLabel || "", "first seen " + it.firstSeen, it.origin === "standing" ? fromTxt : it.origin ? (ORIGIN_WORD[it.origin] || (it.originLabel ? fromTxt : it.origin)) : fromTxt].filter(Boolean).join(" · ")));
    if (it.verdict === "filtered") main.appendChild(U.el("div", "small pg-cp-why", "Filtered: " + it.reason));
    if (it.tags && it.tags.length) main.appendChild(U.el("div", "muted small", it.tags.join(" \u00b7 ")));
    if (it.intake && it.intake.length) main.appendChild(U.el("div", "small pg-cp-intake", it.intake.map(function (x) { return typeof x === "string" ? x : x.t; }).join(" \u00b7 "))); // B-2609
    if (it.leadInfo) { // B-2221 / B-2242: the Leads band (Source, cost, profit, Margin % and ROI bars, sold/mo) - the lower of Buy Box / lowest FBA
      var li = U.el("div", "small pg-cp-leadline");
      li.appendChild(U.el("b", "pg-cp-kind pg-cp-kind-" + (it.leadInfo.matchKind === "upc" ? "upc" : "close"), KIND[it.leadInfo.matchKind === "upc" ? "upc" : "close"]));
      main.appendChild(li);
      if (root.ShopperLeadBand) main.appendChild(root.ShopperLeadBand.band(it.leadInfo, it.sold));
    }
    if (it.lead) main.appendChild(U.el("div", "muted small", "Tracked as a lead")); // B-2103
    { var mb = root.ShopperMatchBlock ? root.ShopperMatchBlock.block(it.asin, it.match, { leadReject: true }) : null; if (mb) main.appendChild(mb); } // B-2108: the auto-found source
    var links = U.el("div", "pg-cp-links small");
    links.appendChild(link("A", "https://www.amazon.com/dp/" + it.asin));
    links.appendChild(link("K", "https://keepa.com/#!product/1-" + it.asin));
    links.appendChild(link("G", "https://www.google.com/search?q=" + encodeURIComponent(String(it.title || it.asin).slice(0, 120))));
    if (!it.lead) { // B-2103: "+" = track this as a lead (asks for the Source URL)
      var plus = U.btn("+", "mini-btn", function () {
        var cu = it.match && it.match.confirmed && it.match.confirmed.url; // B-2240: + carries the confirmed source (no link to type)
        if (cu) { U.send("leadsAdd", { asin: it.asin, url: cu, origin: "comp" }, plus).then(function (res) { U.say(res, "Tracked"); }); return; }
        var u = root.prompt ? root.prompt("Source URL for " + it.asin + " (the store page)") : "";
        if (!u || !String(u).trim()) return;
        U.send("leadsAdd", { asin: it.asin, url: String(u).trim(), origin: "comp" }, plus).then(function (res) { U.say(res, "Tracked"); });
      });
      plus.title = "Track this lead";
      links.appendChild(plus);
    }
    main.appendChild(links);
    r.appendChild(main);
    var acts = U.el("div", "pg-cp-acts"); var boxAfter = null;
    if (watchBtn && !it.seen && !it.lead) { var w = U.btn("Watch", "mini-btn", function () { U.send("compWatch", { asin: it.asin }, w).then(function (res) { U.say(res, "Watching"); }); }); acts.appendChild(w); } // B-2461
    if (it.watching) acts.appendChild(U.el("span", "muted small", "watching"));
    if (showSeen && !it.seen) {
      var rb = rejectBox(it); // B-2633: Reject opens the "Why is this not a good lead?" box (Save with it empty rejects as before)
      acts.appendChild(rb.button); boxAfter = rb.box; // B-2461: was "✓ Seen"
    } else if (it.seen) {
      var u = U.btn("Un-reject", "mini-btn", function () { U.send("compUnseen", { asins: [it.asin] }, u).then(function (res) { U.say(res, "Back to not rejected"); }); });
      acts.appendChild(u);
    }
    if (acts.childNodes.length) r.appendChild(acts);
    if (boxAfter) r.appendChild(boxAfter);
    return r;
  }
  function list(title, items, showSeen, empty, watchBtn) {
    var s = U.section(title + " (" + items.length + ")");
    if (!items.length) s.appendChild(U.el("p", "muted small", empty));
    items.forEach(function (it) { s.appendChild(row(it, showSeen, watchBtn)); });
    return s;
  }

  // B-2221: the same rule as lib/comp-leads-filter.js leadPasses (a test runs both over a grid)
  function leadPasses(info, b) { return !!info && isFinite(info.roi) && isFinite(info.profit) && info.roi >= b.minRoi && info.profit >= b.minProfit; }
  function barNow() {
    var b = bar || (data && data.leads && data.leads.bar) || { minRoi: 20, minProfit: 0 };
    return { minRoi: Number(b.minRoi) >= 0 ? Number(b.minRoi) : 20, minProfit: Number(b.minProfit) >= 0 ? Number(b.minProfit) : 0 };
  }
  function visibleLeads() { var b = barNow(); return ((data.leads && data.leads.rows) || []).filter(function (r) { return leadPasses(r.leadInfo, b); }); }
  function saveBar() {
    var mine = barNow();
    if (barTimer) clearTimeout(barTimer);
    barTimer = setTimeout(function () {
      barTimer = null;
      U.send("compLeadBar", { minRoi: mine.minRoi, minProfit: mine.minProfit }).then(function (res) {
        if (res && res.ok) { if (data && data.leads) data.leads.bar = mine; if (bar && bar.minRoi === mine.minRoi && bar.minProfit === mine.minProfit) bar = null; } else U.say(res, "");
      });
    }, 500);
  }
  function slider(name, min, max, step, value, fmt, set) {
    var box = U.el("label", "pg-cp-slider");
    var head = U.el("div", "pg-cp-slider-head small");
    head.appendChild(U.el("span", "", name));
    var val = U.el("b", "", fmt(value)); head.appendChild(val);
    var inp = U.input("range", { min: String(min), max: String(max), step: String(step), "aria-label": name });
    inp.value = String(value);
    inp.addEventListener("input", function () { var v = Number(inp.value); val.textContent = fmt(v); set(v); });
    box.appendChild(head); box.appendChild(inp);
    return box;
  }
  // B-3000: every ASIN rejected for good, with Un-reject (the same list as the desktop, at most 100 rows)
  var rejectedOpen = false;
  function rejectedFold() {
    var R = data.rejected;
    if (!R || !R.count) return null;
    var det = U.el("details", "pg-cp-rejected"); det.open = rejectedOpen;
    det.appendChild(U.el("summary", "", "Rejected ASINs (" + R.count + ")"));
    det.addEventListener("toggle", function () { rejectedOpen = det.open; });
    (R.rows || []).forEach(function (x) {
      var row = U.el("div", "pg-cp-rej");
      var main = U.el("div", "");
      main.appendChild(U.el("div", "small", x.title || x.asin));
      var meta = U.el("div", "muted small", [x.title ? x.asin : "", x.at ? "rejected " + dayWords(x.at) : ""].filter(Boolean).join(" \u00b7 ") + " ");
      meta.appendChild(link("A", "https://www.amazon.com/dp/" + x.asin));
      main.appendChild(meta);
      row.appendChild(main);
      var u = U.btn("Un-reject", "mini-btn", function () { U.send("compUnseen", { asins: [x.asin] }, u).then(function (res) { U.say(res, "Back to not rejected"); }); });
      row.appendChild(u);
      det.appendChild(row);
    });
    if (R.count > (R.rows || []).length) det.appendChild(U.el("p", "muted small", (R.count - R.rows.length) + " older ones are on the computer."));
    return det;
  }
  function leadsTab() {
    var s = U.section("Leads");
    var L = data.leads || { rows: [], hiddenGating: 0 };
    s.appendChild(U.el("p", "muted small", "Ungated, with a source at Walmart / Sam's Club / Target / Home Depot that makes this profit at the LOWER of the Buy Box and the lowest FBA price. Close matches first."));
    var b0 = barNow();
    var cur = { minRoi: b0.minRoi, minProfit: b0.minProfit };
    var count = U.el("p", "muted small");
    var holder = U.el("div", "");
    var tabBtn = null;
    function fill() {
      var rows = visibleLeads();
      var sent = (L.rows || []).length;
      count.textContent = rows.length + " of " + (L.atBar != null ? L.atBar : sent) + " leads at this bar" + (L.atBar > sent ? " - showing the top " + sent + " of " + L.atBar + "; let go of the slider to reload" : "");
      holder.textContent = "";
      if (!rows.length) holder.appendChild(U.el("p", "muted small", (L.rows || []).length ? "No leads at this bar - slide it down to see more." : "No leads yet - see Waiting for a source."));
      rows.forEach(function (it) { holder.appendChild(row(it, true, true)); });
      if (tabBtn) tabBtn.textContent = "Leads" + (rows.length ? " (" + rows.length + ")" : "");
    }
    s.appendChild(slider("Minimum ROI", 0, 100, 5, cur.minRoi, function (v) { return v + "%"; }, function (v) { cur.minRoi = v; bar = { minRoi: cur.minRoi, minProfit: cur.minProfit }; fill(); saveBar(); }));
    s.appendChild(slider("Minimum profit per item", 0, 10, 0.5, cur.minProfit, function (v) { return "$" + Number(v).toFixed(2); }, function (v) { cur.minProfit = v; bar = { minRoi: cur.minRoi, minProfit: cur.minProfit }; fill(); saveBar(); }));
    s.appendChild(count);
    if (L.sizeWaiting) s.appendChild(U.el("p", "muted small", L.sizeWaiting + " waiting for a size check.")); // B-2238
    if (L.intakeHeld) s.appendChild(U.el("p", "muted small", L.intakeHeld + " more new-source leads are held for later days.")); // B-2597
    if (L.intakeOn) s.appendChild(U.el("p", "muted small", "New-source leads: " + ["sibling", "brand", "history"].map(function (o) { return ORIGIN_WORD[o] + " " + (L.intakeOn[o] ? "on" : "off"); }).join(" · ") + ". Switch them in Settings → Sourcing.")); // B-2597 (rest)
    if (L.hiddenGating) s.appendChild(U.el("p", "muted small", L.hiddenGating + " more are hidden: Amazon would not say whether you are gated. Shopper asks Amazon again each morning (up to 100 a day)."));
    s.appendChild(holder);
    { var rf = rejectedFold(); if (rf) s.appendChild(rf); } // B-3000
    tabBtn = pane.querySelector("[data-leads-tab]");
    fill();
    return s;
  }
  function waitingTab() {
    var W = data.waiting || { rows: [], count: 0 };
    var s = U.section("Waiting for a source (" + W.count + ")");
    s.appendChild(U.el("p", "muted small", W.count + " waiting for a source match. Shopper looks 3 - 9 AM Central (and finishes the day's list if it runs over), best score first, up to 150 a day."));
    if (!(W.rows || []).length) s.appendChild(U.el("p", "muted small", "Nothing is waiting for a source match."));
    if (data.matchReach && data.matchReach.length) s.appendChild(U.el("p", "muted small", "Store reach, last 7 days: " + data.matchReach.join(" \u00b7 "))); // B-2584
    if (W.noOffer) s.appendChild(U.el("p", "muted small", W.noOffer + " have no offer on Amazon right now (shown last).")); // B-2588
    (W.rows || []).forEach(function (it) { // B-2588
      var r = row(it, true, true);
      if (it.waitWhy) r.appendChild(U.el("div", "muted small", it.waitWhy === "no offer on Amazon" ? "No offer on Amazon right now - checked again every 3 days." : /^Amazon gave no fee estimate/.test(it.waitWhy) ? it.waitWhy + "." : "Amazon fees not read yet."));
      s.appendChild(r);
    });
    return s;
  }

  // ---- B-2461: Watching (the same then -> now rows as the desktop) ----
  function dayWords(ms) {
    if (!(Number(ms) > 0)) return "";
    var p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "numeric", day: "numeric" }).formatToParts(Number(ms));
    var g = function (t) { var x = p.filter(function (y) { return y.type === t; })[0]; return x ? x.value : ""; };
    return g("weekday") + " " + g("month") + "/" + g("day");
  }
  function pctW(v) { return v == null ? "-" : v + "%"; }
  function num0(v) { return v == null ? "-" : Number(v).toLocaleString("en-US"); }
  function thenNow(a, b, fmt, checked) { var x = fmt(a); if (!checked) return x; var y = fmt(b); return x === y ? y : x + " \u2192 " + y; }
  var WFIELDS = [["Cost / unit", "cost", money], ["ROI", "roi", pctW], ["Profit / unit", "profit", money], ["Sales / mo (est.)", "estSales", num0], ["Rank", "rank", num0], ["Offers", "offers", nz], ["Buy Box", "bb", money]];
  function watchRow(it) {
    var r = U.el("div", "line pg-cp-row pg-cp-wrow" + (it.gone ? " pg-cp-seen" : "") + (it.improved ? " pg-cp-improved" : ""));
    r.setAttribute("data-search", [it.snap && it.snap.retailer, it.snap && it.snap.url].filter(Boolean).join(" "));
    var main = U.el("div", "pg-cp-main");
    var t = U.el("div", "");
    if (it.improved) t.appendChild(U.el("b", "pg-cp-badge", "Improved "));
    t.appendChild(doc.createTextNode(String(it.title || it.asin)));
    main.appendChild(t);
    var url = (it.now && it.now.url) || (it.snap && it.snap.url) || "";
    var shop = SHOPS[(it.now && it.now.retailer) || (it.snap && it.snap.retailer)] || "";
    main.appendChild(U.el("div", "muted small", [it.asin, it.checkedAt ? "checked " + dayWords(it.checkedAt) : it.filling ? "filling\u2026" : "not checked yet", shop, "watching since " + dayWords(it.at), it.manual ? "added by hand" : ""].filter(Boolean).join(" \u00b7 ")));
    if (it.fillNote) main.appendChild(U.el("div", "muted small", it.fillNote));
    if (it.stocked) main.appendChild(U.el("div", "small pg-cp-why", "You stock it now - not re-checked."));
    else if (it.gone) main.appendChild(U.el("div", "small pg-cp-why", "Source gone - the listing is not available (or the wrong size)."));
    else if (it.waits) main.appendChild(U.el("div", "muted small", "Waits for Keepa tokens - price only this time."));
    var grid = U.el("div", "pg-cp-wgrid");
    WFIELDS.forEach(function (f) {
      var c = U.el("div", "pg-cp-wcell");
      c.appendChild(U.el("span", "muted small", f[0]));
      c.appendChild(U.el("b", "small", thenNow(it.snap && it.snap[f[1]], it.now && it.now[f[1]], f[2], !!(it.checkedAt && it.now))));
      grid.appendChild(c);
    });
    main.appendChild(grid);
    var links = U.el("div", "pg-cp-links small");
    links.appendChild(link("A", "https://www.amazon.com/dp/" + it.asin));
    links.appendChild(link("K", "https://keepa.com/#!product/1-" + it.asin));
    if (url) links.appendChild(link(shop || "Source", url));
    main.appendChild(links);
    r.appendChild(main);
    var acts = U.el("div", "pg-cp-acts");
    var tr = U.btn("+ Track", "mini-btn", function () {
      var u = url || (root.prompt ? root.prompt("Source URL for " + it.asin + " (the store page)") : "");
      if (!u || !String(u).trim()) return;
      U.send("leadsAdd", { asin: it.asin, url: String(u).trim(), origin: "comp" }, tr).then(function (res) { U.say(res, "Tracked"); });
    });
    acts.appendChild(tr);
    var rj = rejectBox(it); // B-2633
    acts.appendChild(rj.button);
    var uw = U.btn("Unwatch", "mini-btn", function () { U.send("compUnwatch", { asins: [it.asin] }, uw).then(function (res) { U.say(res, "Not watching"); }); });
    acts.appendChild(uw);
    r.appendChild(acts);
    if (rj.box) r.appendChild(rj.box);
    return r;
  }
  function watchingTab() {
    var W = data.watching || { rows: [], count: 0, improved: 0, minSales: 10 };
    var s = U.section("Watching (" + W.count + (W.improved ? " \u00b7 " + W.improved + " improved" : "") + ")");
    s.appendChild(U.el("p", "muted small", "Leads parked to look at again. The main computer re-checks them Monday mornings and on Re-check now. Improved = clears the Leads profit bar AND sells at least the number below a month."));
    var rb = U.btn("Re-check now", "primary-btn", function () { U.send("compWatchRecheck", {}, rb).then(function (res) { var r = res && res.result; U.say(res, r && r.handedOver ? "Sent to the " + r.handedTo : "Started"); }); });
    s.appendChild(rb);
    // B-2721: add an ASIN by hand - Shopper fills the rest (Keepa + the store link's price, or one search of the stores)
    f.wAsin = U.input("text", { placeholder: "ASIN or Amazon link", maxlength: "200", autocapitalize: "characters" });
    f.wUrl = U.input("text", { placeholder: "Store link (optional)", maxlength: "400" });
    s.appendChild(U.field("ASIN or Amazon link", f.wAsin));
    s.appendChild(U.field("Store link (optional)", f.wUrl));
    var wb = U.btn("+ Watch", "primary-btn", function () {
      var a = f.wAsin.value.trim();
      if (!a) { U.toast("Type the ASIN or paste the Amazon link.", true); return; }
      U.send("compWatchAdd", { asin: a, url: f.wUrl.value.trim() }, wb).then(function (res) { U.say(res, "Added"); if (res && res.ok) { f.wAsin.value = ""; f.wUrl.value = ""; } });
    });
    s.appendChild(wb);
    f.minSales = U.input("number", { min: "0", max: "10000", step: "1", inputmode: "numeric" });
    f.minSales.value = String(W.minSales == null ? 10 : W.minSales);
    s.appendChild(U.field("Improved needs sales a month of at least", f.minSales));
    var sv = U.btn("Save number", "mini-btn", function () {
      var v = f.minSales.value.trim();
      U.send("compWatchMinSales", { value: v === "" ? null : Number(v) }, sv).then(function (res) { U.say(res, "Saved"); });
    });
    s.appendChild(sv);
    var last = W.last ? "Last re-check " + dayWords(W.last.at) + ": " + W.last.checked + " of " + W.last.of + (W.last.note ? " (" + W.last.note + ")" : "") : W.running ? "Re-checking now..." : "Not re-checked yet - Monday morning, or press Re-check now.";
    s.appendChild(U.el("p", "muted small", W.running && W.last ? "Re-checking now... " + last : last));
    if (W.full) s.appendChild(U.el("p", "small pg-cp-why", "Watching is full (300) \u2014 unwatch some first."));
    if (!(W.rows || []).length) s.appendChild(U.el("p", "muted small", "Nothing is being watched. Use Watch on a lead, a Waiting row or a Candidate, or type an ASIN above."));
    (W.rows || []).forEach(function (it) { s.appendChild(watchRow(it)); });
    return s;
  }

  function filtersBox() {
    var fl = data.filters || { rows: [] };
    var s = U.section("Filters");
    s.appendChild(U.el("p", "muted small", (fl.learned ? "Learned from " + fl.winnersUsed + " of your winners." : "Using defaults - not enough sales history yet.") + " To change a number, change it on the desktop."));
    (fl.rows || []).forEach(function (r) { s.appendChild(U.el("div", "pg-kv small", r.label + ": " + nz(r.value) + (r.yours != null ? " (yours; learned " + nz(r.learned) + ")" : " (learned)"))); });
    s.appendChild(U.el("div", "pg-kv small", "Amazon on the listing: " + (fl.amazonOk ? "allowed" : "filtered out")));
    return s;
  }

  function sellersTab() {
    var out = doc.createDocumentFragment();
    var s = U.section("Sellers (" + (data.sellers || []).length + ")");
    (data.sellers || []).forEach(function (r) {
      var c = U.el("div", "pg-card pg-cp-seller");
      var tracked = r.state === "dropped" ? "dropped" : r.tracked === "pinned" ? "pinned" : r.tracked === "added" ? "added by you" : r.tracked === "auto" ? (r.protected ? "tracked (auto, protected)" : "tracked (auto)") : "not tracked"; // B-2607
      c.appendChild(U.el("b", "", r.name || r.id));
      c.appendChild(U.el("div", "muted small", [r.name ? r.id : "", r.overlapPct + "% overlap", r.asins + " ASINs shared", r.fbaAsins + " FBA / " + r.fbmAsins + " FBM", r.bbDays + " Buy Box days", tracked, (r.unseenCandidates || 0) + " new to look at", (r.unseen != null ? r.unseen : r.unseenCandidates || 0) + " not rejected"].filter(Boolean).join(" · ")));
      if (r.res) c.appendChild(U.el("div", "muted small", "$" + r.res.p + " profit / " + r.res.l + " leads in 90 days")); // B-2607
      var acts = U.el("div", "pg-row");
      if ((r.unseen != null ? r.unseen : r.unseenCandidates) > 0) { var m = U.btn("Reject all ASINs", "mini-btn", function () { U.confirmSend("Reject all " + (r.unseen != null ? r.unseen : r.unseenCandidates) + " not-rejected ASINs from " + (r.name || r.id) + "?", "compSeenAll", { seller: r.id }, m, "Rejected"); }); acts.appendChild(m); } // B-2461: asks first
      if (r.state !== "pinned") { var p = U.btn("Pin", "mini-btn", function () { U.send("compTrack", { seller: r.id, action: "pin" }, p).then(function (res) { U.say(res, "Pinned"); }); }); acts.appendChild(p); }
      if (r.state !== "dropped") { var d = U.btn("Drop", "danger-btn", function () { U.confirmSend("Stop tracking " + (r.name || r.id) + "?", "compTrack", { seller: r.id, action: "drop" }, d, "Dropped"); }); acts.appendChild(d); }
      if (r.state) { var cl = U.btn("Back to auto", "mini-btn", function () { U.send("compTrack", { seller: r.id, action: "clear" }, cl).then(function (res) { U.say(res, "Back to auto"); }); }); acts.appendChild(cl); }
      c.appendChild(acts);
      s.appendChild(c);
    });
    if (!(data.sellers || []).length) s.appendChild(U.el("p", "muted small", "No sellers ranked yet - the first read has to finish on the computer."));
    // B-2607: who went in / out at the re-ranks, and why (the protect number is set on the desktop)
    var sw = (data.status && data.status.swaps) || [];
    var swBox = U.section("Changes at the re-ranks");
    if (data.status && data.status.over) swBox.appendChild(U.el("p", "muted small", "Tracking " + (data.status.trackN + data.status.over) + " of " + data.status.trackN + " - " + data.status.over + " over until a seller goes 90 days with nothing useful."));
    if (!sw.length) swBox.appendChild(U.el("p", "muted small", "No seller has been swapped in or out yet - the first swap can happen 90 days after this release."));
    sw.forEach(function (w) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(w.day || ""));
      var day = m ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1] + " " + Number(m[3]) : String(w.day || "");
      var sc = U.el("div", "pg-card");
      sc.appendChild(U.el("b", "", (w.dir === "in" ? "In" : "Out") + " - " + (w.name || w.id)));
      sc.appendChild(U.el("div", "muted small", day + " - " + w.why));
      swBox.appendChild(sc);
    });
    out.appendChild(s);
    out.appendChild(swBox);
    var add = U.section("Add a seller");
    f.add = U.input("text", { placeholder: "Seller id (starts with A) or storefront link", autocapitalize: "characters" });
    add.appendChild(U.field("Seller", f.add));
    var ab = U.btn("Add seller", "primary-btn", function () {
      var v = f.add.value.trim();
      if (!v) { U.toast("Type the seller id or paste the link.", true); return; }
      U.send("compTrack", { seller: v, action: "add" }, ab).then(function (res) { U.say(res, "Added"); if (res.ok) f.add.value = ""; });
    });
    add.appendChild(ab);
    out.appendChild(add);
    out.appendChild(filtersBox());
    return out;
  }

  function allTab() {
    var out = doc.createDocumentFragment();
    var s = U.section("Everything added (" + (data.counts ? data.counts.all + " not rejected" : (data.all || []).length) + ")");
    var ids = [];
    (data.all || []).forEach(function (x) { (x.sellers || []).forEach(function (i) { if (ids.indexOf(i) < 0) ids.push(i); }); });
    var sel = U.select([["", "All sellers"]].concat(ids.map(function (i) { return [i, label(i)]; })));
    sel.value = pick;
    sel.addEventListener("change", function () { pick = sel.value; draw(); });
    s.appendChild(sel);
    var rowsFor = (data.all || []).filter(function (x) { return !pick || (x.sellers || []).indexOf(pick) >= 0; });
    var unseenHere = rowsFor.filter(function (x) { return !x.seen && !x.watching; }).length; // the handler leaves the Watching pool alone
    var bulk = U.el("div", "pg-row");
    if (pick && unseenHere) { var m = U.btn("Reject all ASINs (" + unseenHere + ")", "mini-btn", function () { U.confirmSend("Reject all " + unseenHere + " from " + label(pick) + "?", "compSeenAll", { seller: pick }, m, "Rejected"); }); bulk.appendChild(m); }
    var everything = data.counts ? data.counts.all : (data.all || []).filter(function (x) { return !x.seen; }).length;
    if (everything) { var ev = U.btn("Reject every ASIN (" + everything + ")", "mini-btn", function () { U.confirmSend("Reject all " + everything + " not-rejected ASINs? (The Watching pool is left alone.)", "compSeenAll", { all: true }, ev, "Rejected"); }); bulk.appendChild(ev); }
    s.appendChild(bulk);
    var rows = rowsFor;
    rows.forEach(function (it) { s.appendChild(row(it, true)); });
    if (!rows.length) s.appendChild(U.el("p", "muted small", "Nothing here yet."));
    out.appendChild(s);
    return out;
  }

  // B-2596: the Funnel tab - a card per week, newest first (read-only; the numbers come from the laptop's compPageData funnel)
  // ---- B-2611: Restock sources (the monthly cheaper-source pass; report only - the same words as the desktop, at most 30 rows) ----
  function restockTab() {
    var R = data && data.restock;
    var s = U.section("Restock sources" + (R && R.ready ? " (" + (R.cheaper || 0) + ")" : ""));
    if (!R || !R.ready) { s.appendChild(U.el("p", "muted small", (R && R.first) || "The first pass starts at 3 AM on the 1st (or the next Auto-find morning).")); return s; }
    s.appendChild(U.el("p", "muted small", R.head));
    if (R.note) s.appendChild(U.el("p", "muted small", R.note));
    if (!(R.rows || []).length) s.appendChild(U.el("p", "muted small", R.empty || "No cheaper whole-package source found yet this month."));
    (R.rows || []).forEach(function (r) {
      var box = U.el("div", "line");
      var t = U.el("div", "", r.title + " ");
      var a = U.el("a", "", r.asin); a.setAttribute("href", r.asinUrl); a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener noreferrer"); t.appendChild(a);
      box.appendChild(t);
      var l = U.el("div", "muted small", r.line + " \u00b7 ");
      if (/^https?:\/\//i.test(String(r.url || ""))) { var b = U.el("a", "", "open the store page"); b.setAttribute("href", r.url); b.setAttribute("target", "_blank"); b.setAttribute("rel", "noopener noreferrer"); l.appendChild(b); }
      box.appendChild(l);
      s.appendChild(box);
    });
    if (R.hidden) s.appendChild(U.el("p", "muted small", R.hidden + " more on the laptop."));
    return s;
  }

  // ---- B-2601: Gated brands (read only - the same groups and words as the desktop, at most 30 rows a group; a plain link Zach opens himself) ----
  function gatedTab() {
    var G = data && data.gatedBrands;
    var s = U.section("Gated brands");
    if (!G || !G.ready) { s.appendChild(U.el("p", "muted small", (G && G.first) || "The first board is built on Main after the morning's Auto-find list is done.")); return s; }
    if (G.status) s.appendChild(U.el("p", G.stop ? "small" : "muted small", G.status));
    if (G.note) s.appendChild(U.el("p", "muted small", G.note));
    var a = function (href, text) { var x = U.el("a", "", text); if (/^https:\/\//i.test(String(href || ""))) { x.setAttribute("href", href); x.setAttribute("target", "_blank"); x.setAttribute("rel", "noopener noreferrer"); } return x; };
    [["Approved", G.approved, "None yet."], ["Needs documents", G.documents, "None yet."], ["Couldn't tell / error", G.unclear, "None."], ["Next up", G.next, "No gated brand is waiting."]].forEach(function (g) {
      var rows = (g[1] || []).slice(0, 30);
      s.appendChild(U.el("p", "small", g[0] + " (" + rows.length + ")"));
      if (!rows.length) s.appendChild(U.el("p", "muted small", g[2]));
      rows.forEach(function (r) {
        var box = U.el("div", "line");
        var t = U.el("div", "", r.name + " ");
        if (r.asinUrl) t.appendChild(a(r.asinUrl, r.asin));
        (r.asins || []).forEach(function (x) { t.appendChild(doc.createTextNode(" ")); t.appendChild(a("https://www.amazon.com/dp/" + x, x)); });
        box.appendChild(t);
        var l = U.el("div", "muted small", r.line);
        if (r.url) { l.appendChild(doc.createTextNode(" \u00b7 ")); l.appendChild(a(r.url, "open the approval page")); }
        box.appendChild(l);
        if (r.snippet) box.appendChild(U.el("div", "muted small", "\"" + r.snippet + "\""));
        // B-2618: the page words Shopper kept + Mark approved / Needs documents / Undo (a tap edits the shared row only - nothing is opened or pressed on Amazon)
        if (r.page) [["title", "Page title"], ["heads", "Headings"], ["text", "Page text"], ["fields", "Fields"], ["buttons", "Buttons"]].forEach(function (p) {
          var v = String(r.page[p[0]] || "");
          if (!v || (p[0] === "text" && r.snippet && v.slice(0, 60) === String(r.snippet).slice(0, 60))) return;
          box.appendChild(U.el("div", "muted small", p[1] + ": " + v));
        });
        if (r.fixable || r.undo) {
          var acts = U.el("div", "line");
          var fix = function (label, choice) { var b = U.btn(label, "mini-btn", function () { U.send("gatedBrandFix", { key: r.key, choice: choice, seen: { state: r.seenState, at: r.seenAt } }, b).then(function (res) { U.say(res, "Saved"); }); }); acts.appendChild(b); acts.appendChild(doc.createTextNode(" ")); };
          if (r.fixable) { fix("Mark approved", "approved"); fix("Needs documents", "documents"); }
          if (r.undo) fix("Undo", "undo");
          box.appendChild(acts);
        }
        s.appendChild(box);
      });
    });
    return s;
  }

  function funnelTab() {
    var out = doc.createDocumentFragment();
    var f = data && data.funnel;
    var s = U.section("Funnel");
    if (!f || !f.weeks) { s.appendChild(U.el("p", "muted small", "The funnel could not be worked out - the other tabs are fine.")); out.appendChild(s); return out; }
    var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var fn = function (v) { return Number(v || 0).toLocaleString("en-US"); };
    var wk = function (iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); return m ? MON[Number(m[2]) - 1] + " " + Number(m[3]) : String(iso || ""); };
    var STEP = { candidate: "candidate", searched: "searched", found: "found", priced: "priced", shown: "shown", confirmed: "confirmed", bought: "bought" };
    (f.noteLines || []).forEach(function (t) { s.appendChild(U.el("p", "muted small", t)); });
    if (!f.haveBought) s.appendChild(U.el("p", "muted small", "Bought and margin show - until the order history has been read."));
    var card = function (title, row) {
      var c = row.counts || {};
      var line = fn(c.in) + " in \u00b7 " + fn(c.gated) + " gated \u00b7 " + fn(c.candidate) + (c.candidate === 1 ? " candidate" : " candidates") + " \u00b7 " + fn(c.searched) + " searched \u00b7 " + fn(c.found) + " found \u00b7 " + fn(c.priced) + " priced \u00b7 " + fn(c.shown) + " shown \u00b7 " + fn(c.confirmed) + " confirmed \u00b7 " + (c.bought == null ? "-" : fn(c.bought)) + " bought";
      var box = U.el("div", "line pg-cp-funnel" + (row.trimmed ? " pg-cp-faint" : ""));
      box.appendChild(U.el("div", "", title));
      box.appendChild(U.el("div", "small", line));
      if (row.lostMost) box.appendChild(U.el("div", "muted small", "Lost most before " + (STEP[row.lostStage] || row.lostStage) + ": " + row.lostMost));
      var bits = [];
      [30, 60, 90].forEach(function (k) { if (row["m" + k] != null) bits.push(k + " days " + row["m" + k] + "% (" + row["n" + k] + ")"); });
      if (bits.length) box.appendChild(U.el("div", "muted small", "Margin on sale: " + bits.join(" \u00b7 ")));
      return box;
    };
    if (f.total) s.appendChild(card("All weeks", f.total));
    f.weeks.forEach(function (w) {
      if (!(w.counts && w.counts.in) && !w.partial) return; // an empty past week is not a card
      s.appendChild(card("Week of " + wk(w.week) + (w.partial ? " (so far)" : "") + (w.trimmed ? " (search results trimmed)" : ""), w));
    });
    out.appendChild(s);
    return out;
  }

  function draw() {
    if (sbar) sbar.remember(); // B-2288: the search box keeps its focus across the wipe
    pane.textContent = "";
    if (!data) { pane.appendChild(U.el("p", "muted small pg-sec", "Competitor ASINs load from the computer...")); return; }
    var st = data.status || {};
    var head = U.section("");
    var pg = st.running ? (st.progress || { label: "Working…", pct: 0, counts: "", left: "" }) : null;
    if (pg) {
      var box = U.el("div", "pg-cp-prog");
      box.appendChild(U.el("div", "pg-cp-prog-step small", pg.label || "Working…"));
      var track = U.el("div", "pg-cp-prog-track"); track.setAttribute("role", "progressbar"); track.setAttribute("aria-valuenow", String(pg.pct || 0));
      var fill = U.el("div", "pg-cp-prog-fill"); fill.style.width = (pg.pct || 0) + "%";
      track.appendChild(fill); box.appendChild(track);
      box.appendChild(U.el("div", "muted small", [pg.counts, pg.left].filter(Boolean).join(" · ")));
      head.appendChild(box);
    }
    head.appendChild(U.el("p", "muted small", "Last read " + (st.lastRunAt ? new Date(st.lastRunAt).toLocaleString() : "never") + " · " + (st.tokensToday || 0) + " of " + (st.cap || 0) + " Keepa tokens used today"));
    var fr = null; if (st.finder && st.finder.runs) { for (var fi = 0; fi < st.finder.runs.length; fi++) if (st.finder.runs[fi] && st.finder.runs[fi].id === "standing") { fr = st.finder.runs[fi]; break; } } // B-2600: the last weekly Product Finder run (same words as the desktop)
    if (fr) { var fm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(st.finder.day || "")), MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; head.appendChild(U.el("p", "muted small", "Last Keepa search: " + (fm ? (MO[Number(fm[2]) - 1] || fm[2]) + " " + Number(fm[3]) + " - " : "") + (fr.why ? "standing catalog - Keepa refused it (" + fr.why + ")" : "standing catalog " + (fr.total != null ? fr.total : fr.got) + " listings, " + (fr.tokens || 0) + " tokens, " + (fr.added || 0) + " added"))); }
    var ks = st.finder && st.finder.runs ? st.finder.runs.filter(function (x) { return x && x.id !== "standing" && x.label; }) : []; // B-2606: the saved Keepa searches (same words as the desktop)
    if (ks.length) {
      var km = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(st.finder.day || "")), KMO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      head.appendChild(U.el("p", "muted small", "Last Keepa searches" + (km ? ": " + (KMO[Number(km[2]) - 1] || km[2]) + " " + Number(km[3]) : "")));
      ks.forEach(function (x) { head.appendChild(U.el("p", "muted small", x.why ? x.label + ": Keepa refused it (" + x.why + ")" : x.label + ": " + (x.got || 0) + (x.total != null ? " of " + x.total : "") + " back" + (x.brands ? " (brands " + x.brands + (x.brandsOf ? " of " + x.brandsOf : "") + ")" : "") + ", " + (x.tokens || 0) + " tokens, " + (x.added || 0) + " added")); });
    }
    head.appendChild(U.el("p", "muted small", readyWords(data.matchJob, data.waiting && data.waiting.count))); // B-2312: same words as the desktop
    if (data.handover && data.handover.text) head.appendChild(U.el("p", "small", data.handover.text)); // B-2060
    var runRow = U.el("div", "pg-row"); // B-2060: on a Viewer these are handed to the main computer
    var sentText = function (res, fallback) { var r = res && res.result; return r && r.handedOver ? "Sent to the " + r.handedTo : fallback; };
    var rb = U.btn("Run today's read", "mini-btn", function () { U.send("compRunNow", {}, rb).then(function (res) { U.say(res, sentText(res, "Started")); }); });
    var rr = U.btn("Re-rank sellers", "mini-btn", function () { U.send("compRerank", {}, rr).then(function (res) { U.say(res, sentText(res, "Re-ranked")); }); });
    runRow.appendChild(rb); runRow.appendChild(rr);
    var mj = data.matchJob && data.matchJob.day === todayCt() ? data.matchJob : null; // B-2620 / B-2622: only today's Auto-find
    var wmHold = !!(mj && mj.stop && mj.hold && Number(mj.hold.until) > Date.now()); // the Walmart check is open on the main computer for Zach
    var wmStop = !!(mj && mj.stop && !wmHold); // Try Walmart again - only while today's Auto-find waits on Walmart
    var wmTrying = !!(mj && !mj.stop && Number(mj.retrying) > 0 && Date.now() - Number(mj.retrying) < 10 * 60000); // pressed, no answer yet
    var wmTest = !!(wmStop && mj.stop.kind === "test"); // B-2662: the Walmart quiet test - the button ends it
    if (wmStop || wmTrying) {
      var wb = U.btn(wmTrying ? "Trying Walmart now..." : wmTest ? "End the test" : "Try Walmart again", "mini-btn", function () { U.send(wmTest ? "compWalmartQuietEnd" : "compWalmartRetry", {}, wb).then(function (res) { var r = res && res.result; var good = !!(res && res.ok) && !(r && r.ok === false); wb.textContent = good ? "Trying Walmart now..." : wmTest ? "End the test" : "Try Walmart again"; wb.disabled = good; U.say(res, r && r.handedOver ? "Sent to the " + r.handedTo : (r && r.text) || "Walmart is back in"); }); });
      if (wmTrying) wb.disabled = true;
      runRow.appendChild(wb);
    }
    head.appendChild(runRow);
    if (wmHold) head.appendChild(U.el("p", "small pg-cp-why", "Walmart's bot check is open on the main computer, in front. Pass it there yourself (press and hold), then leave the tab open - Auto-find carries on by itself. It waits until " + new Date(Number(mj.hold.until)).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }) + ", then closes the tab.")); // B-2622 (the same words as lib/source-match-wall-hold.js holdWords)
    else if (wmTest) head.appendChild(U.el("p", "small pg-cp-why", "Walmart quiet test" + (/(\d+\/\d+)\s*$/.test(String(mj.stop.why || "")) ? " until " + String(mj.stop.why).match(/(\d+\/\d+)\s*$/)[1] : "") + ": Auto-find makes no new searches and the buylist skips Walmart price checks, to see if the evening bot checks stop. Buy runs are unchanged.")); // B-2662 (the same words as sourcing/competitors.js quietTestWords)
    else if (wmStop) head.appendChild(U.el("p", "small pg-cp-why", "Auto-find could not reach Walmart (" + data.matchJob.stop.why + "). On the main computer open Walmart Business, pass the check (sign in if it asks), then press Try Walmart again.")); // B-2620
    if (st.role403) head.appendChild(U.el("p", "small pg-cp-why", "Amazon refused the daily offer read - the SP-API app needs the Pricing role."));
    var tabs = U.el("div", doc.documentElement.hasAttribute("data-v2") ? "pg-row pg-v2-tabs" : "pg-row"); // B-2977
    [["leads", "Leads"], ["waiting", "Waiting"], ["watching", "Watching"], ["restock", "Restock"], ["candidates", "Candidates"], ["sellers", "Sellers"], ["all", "All new"], ["gated", "Gated"], ["funnel", "Funnel"]].forEach(function (t) { // B-2596: Funnel; B-2601: Gated
      var n = t[0] === "leads" ? visibleLeads().length : t[0] === "waiting" ? (data.waiting ? data.waiting.count : 0) : t[0] === "watching" ? (data.watching ? data.watching.count : 0) : t[0] === "restock" ? (data.restock ? data.restock.cheaper || 0 : 0) /* B-2611 */ : data.counts ? (t[0] === "candidates" ? data.counts.candidates : t[0] === "all" ? data.counts.all : 0) : 0;
      var imp = t[0] === "watching" && data.watching ? data.watching.improved || 0 : 0; // B-2461
      var b = U.btn(t[1] + (n > 0 ? " (" + n + (imp ? " \u00b7 " + imp + " improved" : "") + ")" : ""), tab === t[0] && !tabs.classList.contains("pg-v2-tabs") ? "primary-btn" : "mini-btn", function () { tab = t[0]; draw(); });
      if (tabs.classList.contains("pg-v2-tabs")) b.setAttribute("aria-pressed", String(tab === t[0])); // B-2977
      if (t[0] === "leads") b.setAttribute("data-leads-tab", "1");
      tabs.appendChild(b);
    });
    head.appendChild(tabs);
    pane.appendChild(head);
    if (sbar) sbar.reattach(head); // B-2288
    if (tab === "leads") pane.appendChild(leadsTab());
    else if (tab === "waiting") pane.appendChild(waitingTab());
    else if (tab === "watching") pane.appendChild(watchingTab());
    else if (tab === "restock") pane.appendChild(restockTab()); // B-2611
    else if (tab === "gated") pane.appendChild(gatedTab()); // B-2601
    else if (tab === "sellers") pane.appendChild(sellersTab());
    else if (tab === "all") pane.appendChild(allTab());
    else if (tab === "funnel") pane.appendChild(funnelTab()); // B-2596
    else {
      var c = data.candidates || { today: [], older: [] };
      if (data.matchStats && data.matchStats.length) pane.appendChild(U.el("p", "muted small", "Auto-found sources you rejected, last 60 days: " + data.matchStats.join(" · "))); // B-2222 (informational)
      if (!(c.today || []).length && !(c.older || []).length && !(data.filtered || []).length) {
        // B-2074: three empty headed blocks -> one line.
        pane.appendChild(U.el("p", "muted small", st.hasData ? "Nothing new - nothing found today, nothing waiting, nothing filtered." : "No data yet - the first read runs on the computer after 4 AM Central."));
      } else {
        pane.appendChild(list("Found today", c.today || [], true, st.hasData ? "Nothing new today that passes the filters." : "No data yet - the first read runs on the computer after 4 AM Central.", true));
        pane.appendChild(list("Earlier, not rejected", c.older || [], true, "Nothing older is waiting.", true));
        var fs = U.section("Filtered (" + (data.filteredTotal || 0) + ")");
        (data.filtered || []).slice(0, 30).forEach(function (it) { fs.appendChild(row(it, true)); });
        if (!(data.filtered || []).length) fs.appendChild(U.el("p", "muted small", "Nothing filtered yet."));
        if (data.counts && data.counts.gated) fs.appendChild(U.el("p", "muted small cp-gated-note", data.counts.gated + " gated kept as a list (not shown) - you are not approved to sell them.")); // B-2589
        pane.appendChild(fs);
      }
    }
  }

  function render(p) {
    var d = U.pageData(p, "competitors");
    var s = JSON.stringify(d);
    if (s === sig) return;
    if (root.ShopperMatchBlock && root.ShopperMatchBlock.boxBusy && root.ShopperMatchBlock.boxBusy(pane)) return; // B-2633: a half-typed "Why is this not a good lead?" note is never wiped - the next update draws
    sig = s;
    data = d;
    draw();
  }

  draw();
  P.register("competitors", { pane: pane, render: render });
})(self);
