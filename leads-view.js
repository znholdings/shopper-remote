// remote/leads-view.js - B-2103 (v2.0.162): Tracked Leads (Sourcing) on the phone. Cards come from payload.pages.leads (the laptop page's own SHOPPER_LEADS_GET,
// thinned: 100 cards). Sorting and the filter chips are done here. Writes (each one laptop handler): leadsAdd {asin,url,cost?,origin}, leadsSetCost {asin,cost},
// leadsUntrack {asin}, leadsSendToBuylist {asin,qty}, leadsRefreshNow. DOM API, textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  var pane = doc.getElementById("leadsPane");
  if (!P || !pane) return;
  var U = P.ui;
  var ORIGIN_WORD = { sibling: "Sibling of your source", brand: "Your brand", history: "Your history" }; // B-2597: the words of lib/lead-intake.js LI_WORDS (plain script, no imports)
  if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { leadsAdd: "Tracked Leads: add", leadsSetCost: "Tracked Leads: cost", leadsSetSalePrice: "Tracked Leads: sale price", leadsUntrack: "Tracked Leads: untrack", leadsSendToBuylist: "Tracked Leads: send to Buylist", leadsUnarchive: "Tracked Leads: unarchive", leadsGraduate: "Tracked Leads: graduate", leadsRefreshNow: "Tracked Leads: refresh now", leadsSetOfferFlags: "Tracked Leads: batteries / dangerous goods", leadsOfferQuestions: "Tracked Leads: ask Amazon about batteries / dangerous goods", newSkuOosRetry: "New SKUs Out of Stock: try again", newSkuOosRemove: "New SKUs Out of Stock: remove" });

  // B-2880: the words of lib/lead-listing-only.js - a pinned copy (the phone cannot import a module); test/v20303-b2880-listing-only.test.mjs keeps the two equal
  var LO = {
    ASK: "Just create the listing without buying?", YES: "Yes, create it", NO: "Cancel", BLANK: "Type a quantity.",
    GRAD_ASK: "Listing created. Take it off Tracked Leads?", GRAD_ASK_HAD: "This listing already exists. Take it off Tracked Leads?", GRAD_YES: "Yes, graduate it (keeps the store link for restocks)", GRAD_NO: "Keep tracking", // B-3056
    words: function (r) {
      var sku = String((r && r.offerSku) || "");
      var base = r && r.offerMade === true && isFinite(Number(r.offerPrice)) ? "Created the offer " + sku + " at $" + Number(r.offerPrice).toFixed(2) + ". Not on the Buylist." : "Already has SKU " + sku + " - nothing created, not on the Buylist.";
      var warn = r && r.offerWarn ? String(r.offerWarn).trim() : "";
      return { text: warn ? warn + " " + base : base, warn: !!warn };
    }
  };
  var data = null;
  var oos = null; // B-2499: payload.pages.newSkuOos { listed, retrying, today, stale }
  var sig = "";
  var saleTyped = {}, costTyped = {}; // B-2434: a typed, unsaved sale price / cost (page memory only); drawn back after a redraw, dropped only when its save answers ok
  var pendingDraw = false; // B-2434: new data arrived while a footer box was being typed in; drawn when focus leaves the footer
  function keepTyped(box, mem, asin) { if (mem[asin] != null) box.value = String(mem[asin]); box.addEventListener("input", function () { mem[asin] = box.value; }); }
  function enterSaves(box, b) { box.addEventListener("keydown", function (e) { if (e && e.key === "Enter" && !b.disabled) { if (e.preventDefault) e.preventDefault(); b.click(); } }); }
  var sort = "score";
  var flt = { minRoi: null, offers: "", hideGated: false, hideAmazon: false };
  var f = {};
  var tab = "active"; function split() { return !!(data && data.counts && Array.isArray(data.archived)); } function arch() { return split() && tab === "archived"; } // B-2411: Active / Archived tabs
  var SB = root.ShopperSourcingSearch; // B-2288
  var sbar = SB ? SB.bar(pane, { units: "#leadsPane .pg-ld-row", placeholder: "ASIN, brand, product, store", cut: function () { return !!(data && (split() ? (arch() ? data.counts.archived > (data.archived || []).length : data.counts.active > (data.rows || []).length) : data.total > (data.rows || []).length)); } }) : null;

  var SHOPNAME = { walmart: "Walmart", samsclub: "Sam's Club", target: "Target", walgreens: "Walgreens", homedepot: "Home Depot" };
  // B-2290: the words of lib/lead-blank-words.js - a pinned copy (the phone cannot import a module); test/v20196-b2290-*.test.mjs keeps the two equal
  var W = {
    NOT_READ: "not read yet", NO_COST: "cost not read yet", NO_FEES: "Amazon fees not read yet", NO_PRICE: "no price to work from - add a Desired sale price",
    bbNote: function (r) { return r.offersAt ? "no Buy Box right now" : "not read yet"; },
    fbaNote: function (r) { return r.offersAt && r.fbaCount === 0 ? "no FBA seller" : r.offersAt ? "no FBA price" : "not read yet"; },
    noPrice: function (r) { var avgOk = !(r.alt && r.alt.avg && r.alt.avg.stale); return [r.bb, r.lowFba, r.lowNew, avgOk ? r.bbAvg90 : null, avgOk ? r.bbAvg30 : null, r.salePrice].every(function (v) { return v == null; }); }, // B-2292 (a) / B-2296: a stale average is not a price // B-2292 (a)
    feesNote: function (r) { return r.cost == null ? (r.packNeeded === true && r.amzPack && r.costState !== "ask" && r.costState !== "reading" ? "type the store pack on the desktop to see the cost" : "cost not read yet") : r.feesMissing ? (r.feesErr === "403" ? "Amazon refused the fee read" : r.feesErr ? "Amazon gave no fee estimate (" + r.feesErr + ")" : W.noPrice(r) ? W.NO_PRICE : "Amazon fees not read yet") : null; }, // B-2307
    scenario: { low: "at lowest offer", avg90: "at 90-day average", avg30: "at 30-day average", sp: "at your price", ssp: "at suggested price" },
    ageWords: function (h) { return h && (h.scenario === "avg90" || h.scenario === "avg30") && Number(h.ageDays) >= 2 ? ", " + Math.floor(Number(h.ageDays)) + " days old" : ""; } // B-2296: a Buy Box average 2+ days old says so
  };
  // B-2412: the words of lib/lead-handover.js leadRunWords - a pinned copy (the phone cannot import a module); test/v20214-b2412-read-now.test.mjs keeps the two equal
  function runWords(r) {
    if (!r || !Number(r.at) || Date.now() - Number(r.at) > 65 * 60000) return "";
    var hm; try { hm = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", hour12: false }).format(new Date(Number(r.at))); } catch (e) { hm = ""; }
    var step = String(r.step || "offers");
    return "Reading now on " + (r.by || "the Main computer") + " (started " + hm + ") - " + step + (step === "store pages" ? " " + (Number(r.done) || 0) + " of " + (Number(r.of) || 0) : "");
  }
  function soldText(r) { return r.sold == null ? "-" : r.soldEst ? "~" + r.sold : String(r.sold); } // B-2290: "~N" = estimated from rank drops
  var FR = root.ShopperLeadFirstRead || null; // B-3055
  function blank(r, words) { return FR ? FR.blankWords(r, words, arch()) : words; }
  function money(v) { return v == null ? "-" : "$" + Number(v).toFixed(2); }
  function pct(v) { return v == null ? "-" : v + "%"; }
  function nz(v) { return v == null ? "-" : String(v); }
  function link(text, href) { var a = U.el("a", "", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; }

  var SORTS = [["score", "Best first (score)"], ["roiBB", "ROI at Buy Box"], ["roiFBA", "ROI at lowest FBA"], ["net", "Profit per item"], ["sold", "Sales a month"], ["offers", "Fewest offers"], ["newest", "Newest added"]];
  var CMP = {
    score: function (a, b) { return (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score); },
    roiBB: function (a, b) { return (b.roiBB == null ? -1e9 : b.roiBB) - (a.roiBB == null ? -1e9 : a.roiBB); },
    roiFBA: function (a, b) { return (b.roiFBA == null ? -1e9 : b.roiFBA) - (a.roiFBA == null ? -1e9 : a.roiFBA); },
    net: function (a, b) { return (b.netProfit == null ? -1e9 : b.netProfit) - (a.netProfit == null ? -1e9 : a.netProfit); },
    sold: function (a, b) { return (b.sold == null ? -1 : b.sold) - (a.sold == null ? -1 : a.sold); },
    offers: function (a, b) { return (a.offers == null ? 1e9 : a.offers) - (b.offers == null ? 1e9 : b.offers); },
    newest: function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); }
  };
  function visible() {
    return ((arch() ? data.archived : data.rows) || []).filter(function (r) {
      if (flt.minRoi != null && !(r.roiBB != null && r.roiBB >= flt.minRoi)) return false;
      if (flt.offers === "falling" && !(r.offersTrend30 && r.offersTrend30.dir === "down")) return false;
      if (flt.offers === "rising" && !(r.offersTrend30 && r.offersTrend30.dir === "up")) return false;
      if (flt.hideGated && r.gated === true) return false;
      if (flt.hideAmazon && r.amazon === true) return false;
      return true;
    }).sort(CMP[sort] || CMP.score);
  }

  // B-2424: the rows of the card's Amazon Listing list - a pinned copy of sourcing/tracked-table.js listingRows (test/v20214-b2424-lead-cards.test.mjs keeps the two equal)
  function bsrWords(r) { return String(r.bsr) + (r.bsrChange30 == null ? "" : r.bsrChange30 > 0 ? " (30 days: " + r.bsrChange30 + "% worse)" : r.bsrChange30 < 0 ? " (30 days: " + (-r.bsrChange30) + "% better)" : " (30 days: same)"); }
  function sentDay(ms) { return new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }); } // B-2411
  function listingRows(r) {
    var t = function (x) { return x ? x.text : "-"; };
    var rows = [{ k: "ASIN", parts: [{ t: r.asin }] }];
    if (r.bsr != null) rows.push({ k: "Rank", parts: [{ t: bsrWords(r) }] });
    if (r.offers != null) rows.push({ k: "Offers", parts: [{ t: r.offers + " (15 days " + t(r.offersTrend15) + " · 30 days " + t(r.offersTrend30) + ")" }] });
    if (r.fbaCount != null || r.fbmCount != null) rows.push({ k: "FBA / FBM", parts: [{ t: nz(r.fbaCount) + " / " + nz(r.fbmCount) }] });
    rows.push({ k: "Access", parts: [{ t: r.gated === true ? "gated" : r.gated === false ? "ungated" : blank(r, "gating unknown"), warn: r.gated === true }] });
    var flags = [];
    if (r.amazon) flags.push({ t: "Amazon on listing" + (r.amazonShare != null ? " (wins " + r.amazonShare + "% of the Buy Box)" : ""), warn: true });
    (r.tags || []).forEach(function (x) { if (x !== "Generic brand") flags.push({ t: x, warn: true }); }); // B-2410: it is the red pill at the top of the card
    if (r.scoreNote) flags.push({ t: r.scoreNote, warn: true }); // B-2290
    if (r.blocked) flags.push({ t: "on your Blacklist", warn: true });
    if (r.inCatalog) flags.push({ t: "now in your catalog" });
    if (r.sentAt) flags.push({ t: "On buylist ×" + (r.sentQty || "?") + ", sent " + sentDay(r.sentAt) }); // B-2411
    if (r.offer && r.offer.sku) flags.push(r.offer.warn ? { t: "⚠ Existing SKU " + r.offer.sku + " reused", warn: true, cls: "pg-ld-offer" } : { t: "Offer " + r.offer.sku + " created", cls: "pg-ld-offer" }); // B-2327: the last Send to Buylist's Amazon offer
    if (r.offer && r.offer.chk) flags.push({ t: r.offer.chk, warn: true, cls: "pg-ld-offer" }); else if (r.offer && r.offer.chkNote) flags.push({ t: r.offer.chkNote, cls: "pg-ld-offer" }); // B-2437
    if (flags.length) rows.push({ k: "Flags", parts: flags });
    var sold = [{ t: soldText(r), cls: "pg-ld-val" }];
    if (r.soldEst) sold.push({ t: "est. from rank drops (30 days)", cls: "muted small" }); // B-2290
    if (r.share != null) sold.push({ t: "about " + r.share + " to you", cls: "muted small" });
    rows.push({ k: "Sold/mo", parts: sold, cls: "pg-ld-sold" });
    return rows;
  }
  function listingDl(r) {
    var dl = U.el("dl", "pg-ld-dl pg-ld-meta");
    listingRows(r).forEach(function (row) {
      var dt = U.el("dt", "", row.k); dt.setAttribute("data-nosearch", "1");
      var dd = U.el("dd", row.cls || "");
      row.parts.forEach(function (b, i) { if (i && !row.cls) dd.appendChild(doc.createTextNode(" · ")); dd.appendChild(U.el("span", ((b.warn ? "pg-ld-warn " : "") + (b.cls || "")).trim(), b.t)); });
      dl.appendChild(dt); dl.appendChild(dd);
    });
    return dl;
  }
  // the cost note under Cost/unit, the price-change line under the retailer, the Buy Box average under the table (the three lines the old facts line held)
  function costNote(r) {
    if (r.costPlan) return "from the source you confirmed"; // B-3003
    if (!(r.costTyped || r.packNote || r.packNeeded || r.amzPack)) return "";
    return r.costTyped ? "typed by you" : [r.packNeeded ? "store pack not read (type it on the desktop)" : r.packNote, r.amzPack ? "×" + r.amzPack.n + (r.amzPack.src === "Pack Of" ? ": your Pack Of " + r.amzPack.n : ": Amazon " + r.amzPack.n + "-pk") : ""].filter(Boolean).join(" · ");
  }
  function srcChangeLine(r) { return r.srcChange ? "Source price since tracked: " + (r.srcChange.delta === 0 ? "same" : (r.srcChange.delta > 0 ? "▲ " : "▼ ") + money(Math.abs(r.srcChange.delta)) + " (" + r.srcChange.pct + "%)") + " · was " + money(r.srcChange.was) : ""; }
  function bbAvgLine(r) { return r.bbAvg90 != null || r.bbAvg30 != null ? "Buy Box 90-day average " + money(r.bbAvg90) + (r.bbAvg30 != null ? " · 30-day " + money(r.bbAvg30) : "") : ""; }
  function scenRows(r) {
    var alt = { low: (r.alt && r.alt.low) || {}, avg: (r.alt && r.alt.avg) || {} };
    var noCost = blank(r, W.feesNote(r)); // B-2290: "cost not read yet" or "Amazon fees not read yet"; B-3055
    var rows = [{ name: "Buy Box", price: r.bb, profit: r.profitBB, roi: r.roiBB, margin: r.marginBB, note: blank(r, W.bbNote(r)), feesNote: noCost }, { name: "Lowest FBA", price: r.lowFba, profit: r.profitFBA, roi: r.roiFBA, margin: r.marginFBA, note: blank(r, W.fbaNote(r)), feesNote: noCost }];
    if (r.lowNew != null && r.lowNew !== r.bb && r.lowNew !== r.lowFba) rows.push({ name: "Lowest offer", price: r.lowNew, profit: alt.low.profit, roi: alt.low.roi, margin: alt.low.margin, feesNote: noCost }); // B-2290
    if (alt.avg.price != null) rows.push({ name: (alt.avg.days === 30 ? "30-day avg" : "90-day avg") + (alt.avg.ageDays >= 2 ? " (" + Math.floor(alt.avg.ageDays) + "\u00a0d\u00a0old)" : ""), price: alt.avg.price, profit: alt.avg.profit, roi: alt.avg.roi, margin: alt.avg.margin, feesNote: noCost }); // B-2290
    if (r.salePrice != null) rows.push({ name: r.saleAuto ? "At Shopper's price" : "At your price", price: r.salePrice, profit: r.profitSP, roi: r.roiSP, margin: r.marginSP, feesNote: noCost });
    else if (r.suggestedSalePrice && r.suggestedSalePrice.price != null) rows.push({ name: "At suggested price", price: r.suggestedSalePrice.price, profit: r.suggestedSalePrice.profit, roi: r.suggestedSalePrice.roi, margin: r.suggestedSalePrice.margin, feesNote: noCost }); // B-2413
    return rows;
  }

  // B-2289: "Suggested 12 · 21-day test" with the Why lines under a tap; no suggestion -> the one reason line
  function suggestLine(c, r) {
    var s = r.suggest;
    if (!s) return;
    if (!s.qty) { var nd = U.el("div", "muted small pg-ld-sug", "No suggestion: " + ((s.why && s.why[0]) || "not enough data")); nd.setAttribute("data-nosearch", "1"); c.appendChild(nd); return; } // B-2296: boilerplate is not a search word
    var d = U.el("details", "pg-ld-sug");
    d.setAttribute("data-nosearch", "1");
    d.appendChild(U.el("summary", "muted small", "Suggested " + s.qty + " \u00b7 " + s.days + "-day test - why?"));
    var ul = U.el("ul", "muted small pg-ld-sug-why");
    (s.why || []).forEach(function (w) { ul.appendChild(U.el("li", "", w)); });
    d.appendChild(ul);
    c.appendChild(d);
  }
  // B-2413: "Suggested $23.87 - why?" with the why lines under a tap; no price -> the one reason line
  function dspLine(c, r) {
    var s = r.suggestedSalePrice;
    if (!s) return;
    if (s.price == null) { if (FR && FR.firstReadState(r, Date.now(), arch()) === "reading") return; var nd = U.el("div", "muted small pg-ld-dsp", "No suggested price: " + ((s.why && s.why[0]) || "not enough data")); nd.setAttribute("data-nosearch", "1"); c.appendChild(nd); return; }
    var d = U.el("details", "pg-ld-dsp");
    d.setAttribute("data-nosearch", "1");
    d.appendChild(U.el("summary", "muted small", "Suggested $" + Number(s.price).toFixed(2) + " - why?"));
    var ul = U.el("ul", "muted small pg-ld-sug-why");
    (s.why || []).forEach(function (w) { ul.appendChild(U.el("li", "", w)); });
    d.appendChild(ul);
    c.appendChild(d);
  }
  // B-2433: "Needs batteries" / "Dangerous goods (hazmat)" boxes, Amazon's follow-up questions and the refusal line (same words as the laptop row; r.offerQ / r.offerNeed are flat strings)
  var OQ_FROM = { catalog: "ticked from Amazon's catalog", keepa: "ticked from Keepa (hazmat)" };
  var OQ_DG = "supplier_declared_dg_hz_regulation";
  var oqAsked = {}, oqDraft = {};
  function oqOpts(s) { return String(s || "").split("|").filter(Boolean).map(function (x) { var i = x.indexOf("~"); return i < 0 ? [x, x] : [x.slice(0, i), x.slice(i + 1)]; }); }
  function oqFail(q) {
    if (!q || !(Number(q.failAt) > 0)) return "";
    var when = "";
    try { var p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }).formatToParts(new Date(Number(q.failAt))); var g = function (t) { var x = p.filter(function (y) { return y.type === t; })[0]; return x ? x.value : ""; }; when = g("month") + "/" + g("day") + " " + g("hour") + ":" + g("minute") + " " + g("dayPeriod"); } catch (e) { when = ""; }
    var why = String(q.failWhy || "Amazon would not take the offer").replace(/\s*-\s*(no offer made,\s*)?nothing added\.?\s*$/i, "").trim();
    return "⚠ Offer refused" + (when ? " " + when : "") + ": " + why + " - not on the Buylist";
  }
  function offerBox(foot, r) {
    var q = r.offerQ || {}, need = Array.isArray(r.offerNeed) ? r.offerNeed : [];
    var box = U.el("div", "pg-ld-offerq");
    var boxes = U.el("div", "pg-ld-offerq-boxes");
    function chk(key, label, on, from) {
      var l = U.el("label", "pg-ld-offerq-chk");
      var c = U.input("checkbox", { "data-flag": key }); c.className = ""; c.checked = !!on; c.setAttribute("aria-label", label + " for " + r.asin);
      c.addEventListener("change", function () {
        c.disabled = true; oqAsked[r.asin] = true;
        var f = {}; f[key] = c.checked;
        U.send("leadsSetOfferFlags", { asin: r.asin, flags: f }, null).then(function (res) {
          if (!res.ok) { U.say(res); c.disabled = false; return null; }
          return U.send("leadsOfferQuestions", { asin: r.asin }, null).then(function (a) { if (!a.ok) U.say(a); else if (a.result && a.result.note) U.toast(String(a.result.note), false); c.disabled = false; });
        });
      });
      l.appendChild(c); l.appendChild(U.el("span", "", label));
      if (on && from && OQ_FROM[from]) l.appendChild(U.el("span", "muted small", " (" + OQ_FROM[from] + ")"));
      if (on && key === "dg") l.appendChild(U.el("span", "bl-hazmat-chip", "\u26a0 HAZMAT")); // B-2435
      return l;
    }
    boxes.appendChild(chk("batteries", "Needs batteries", q.bat, q.batFrom));
    boxes.appendChild(chk("dg", "Dangerous goods (hazmat)", q.dg, q.dgFrom));
    box.appendChild(boxes);
    if (q.bat || q.dg) {
      if (!q.asked) {
        box.appendChild(U.el("div", "muted small", "Asking Amazon what it needs..."));
        if (!oqAsked[r.asin]) { oqAsked[r.asin] = true; U.send("leadsOfferQuestions", { asin: r.asin }, null).then(function (a) { if (!a.ok) U.say(a); }); }
      } else if (!need.length) box.appendChild(U.el("div", "muted small", "Amazon asks nothing more for this one."));
      else {
        box.appendChild(U.el("div", q.missing ? "small pg-ld-warn" : "muted small", q.missing ? q.missing + " answer" + (q.missing === 1 ? "" : "s") + " missing" : "answered"));
        var draft = oqDraft[r.asin] = oqDraft[r.asin] || {}, fields = [];
        need.slice().sort(function (a, b) { return (a.attr === OQ_DG ? -1 : 0) - (b.attr === OQ_DG ? -1 : 0); }).forEach(function (n) {
          var cur = n.attr === OQ_DG ? q.dgReg : (q.details || {})[n.attr];
          var val = draft[n.attr] != null ? draft[n.attr] : cur == null ? "" : String(cur);
          var inp, opts = oqOpts(n.opts);
          if (n.kind === "enum" && opts.length) inp = U.select([["", "Pick one"]].concat(opts));
          else if (n.kind === "boolean") inp = U.select([["", "Pick one"], ["true", "Yes"], ["false", "No"]]);
          else inp = U.input(n.kind === "number" ? "number" : "text", {});
          inp.value = val; inp.setAttribute("data-attr", n.attr); inp.setAttribute("aria-label", n.label + " for " + r.asin);
          var sync = function () { draft[n.attr] = inp.value; };
          inp.addEventListener("input", sync); inp.addEventListener("change", sync);
          box.appendChild(U.field(n.label + (n.unit ? " (" + String(n.unit).replace(/_/g, " ") + ")" : ""), inp));
          fields.push([n, inp]);
        });
        var sv = U.btn("Save answers", "mini-btn", function () {
          var flags = { details: {} };
          fields.forEach(function (p) { var v = String(p[1].value == null ? "" : p[1].value).trim(); if (p[0].attr === OQ_DG) flags.dgReg = v; else flags.details[p[0].attr] = p[0].kind === "boolean" && v ? v === "true" : v; });
          U.send("leadsSetOfferFlags", { asin: r.asin, flags: flags }, sv).then(function (res) {
            if (!res.ok) { U.say(res); return null; }
            delete oqDraft[r.asin];
            return U.send("leadsOfferQuestions", { asin: r.asin }, sv).then(function (a) { U.say(a, "Saved"); });
          });
        });
        box.appendChild(sv);
      }
      if (r.offer && r.offer.warn) box.appendChild(U.el("div", "muted small", "Existing SKU - battery / hazmat answers not sent"));
    }
    var fail = oqFail(q);
    if (fail) box.appendChild(U.el("div", "small pg-ld-warn pg-ld-offerq-fail", fail));
    foot.appendChild(box);
  }
  // B-2308: the answer next to the Save button (the toast is easy to miss); kept 4 s through a redraw
  var sendingNow = {}; // B-2327: ASINs whose Send to Buylist is running (a redraw keeps their button off)
  var savedMap = {};
  function savedSpan(asin, kind) {
    var k = asin + "|" + kind, v = savedMap[k], sp = U.el("span", "small pg-ld-saved" + (v && v.warn ? " pg-ld-saved-warn" : ""), v && v.until > Date.now() ? v.text : "");
    sp.setAttribute("aria-live", "polite"); sp.setAttribute("data-kind", kind); sp.setAttribute("data-nosearch", "1");
    sp.style.display = "inline-block"; sp.style.minWidth = "5rem";
    return sp;
  }
  function flash(sp, asin, kind, res, cleared) {
    var bad = !res || res.ok === false, text = bad ? String((res && (res.reason || res.error)) || "That did not work.").slice(0, 120) : cleared ? "Cleared \u2713" : "Saved \u2713";
    var k = asin + "|" + kind; savedMap[k] = { text: text, warn: bad, until: Date.now() + 4000 };
    sp.textContent = text; sp.className = "small pg-ld-saved" + (bad ? " pg-ld-saved-warn" : "");
    if (typeof setTimeout === "function") setTimeout(function () { if (savedMap[k] && savedMap[k].until <= Date.now()) { delete savedMap[k]; } sp.textContent = ""; }, 4050);
  }
  var V2 = !!(doc.documentElement && doc.documentElement.hasAttribute && doc.documentElement.hasAttribute("data-v2")); // B-2977
  // B-2977: a tab or a filter that is on says so (aria-pressed) and is drawn as the open step in V2, not as a blue action button
  function step(label, on, fn) { var b = U.btn(label, on && !V2 ? "primary-btn" : "mini-btn", fn); if (V2) b.setAttribute("aria-pressed", String(!!on)); return b; }
  var addNode = null;
  // B-2977 (V2): "Add a lead" is one closed line holding the whole form. The same node is put back after every redraw, so what is typed in it (and the open state) stays.
  function addFold() {
    if (addNode) return addNode;
    var d = U.el("details", "pg-sec pg-v2-add"), s = addBox(), h = s.querySelector("h3");
    d.appendChild(U.el("summary", "", "Add a lead"));
    if (h) h.hidden = true;
    d.appendChild(s);
    return (addNode = d);
  }
  function sec(title) { var s = U.el("section", "pg-ld-sec"); var h = U.el("h3", "pg-ld-h", title); h.setAttribute("data-nosearch", "1"); s.appendChild(h); return s; }
  function metricCell(label, node) { var m = U.el("div", "pg-ld-m"); var k = U.el("span", "pg-ld-k", label); k.setAttribute("data-nosearch", "1"); m.appendChild(k); m.appendChild(node); return m; }
  function card(r) {
    var c = U.el("div", "line pg-card pg-ld-row" + (r.blocked ? " pg-ld-off" : ""));
    c.setAttribute("data-asin", r.asin);
    c.setAttribute("data-search", [r.brand, r.url, r.retailer, SHOPNAME[r.retailer]].filter(Boolean).join(" ")); // B-2288: hidden search words
    var h = r.headline || null, LB = root.ShopperLeadBand;
    // the band: pill first, score + title, A / K / G, Untrack
    var band = U.el("div", "pg-ld-band");
    if ((r.tags || []).indexOf("Generic brand") >= 0) band.appendChild(U.el("div", "pg-brandwarn", "⚠ Generic brand on Amazon")); // B-2410: loud, first on the card
    var t = U.el("div", "pg-ld-title");
    if (r.score != null) t.appendChild(U.el("b", "pg-cp-score", r.score + " "));
    if (ORIGIN_WORD[r.origin]) { var og = U.el("span", "pg-origin", ORIGIN_WORD[r.origin]); og.setAttribute("data-nosearch", "1"); t.appendChild(og); t.appendChild(doc.createTextNode(" ")); } // B-2597 (rest): the origin pill of a lead-intake lead
    if (r.outcome && r.outcome.text) { var oc = U.el("span", "oc-tag" + (r.outcome.thin ? " is-thin" : "") + (r.outcome.tested ? "" : " is-untested"), r.outcome.text); oc.title = r.outcome.hover || ""; oc.setAttribute("data-nosearch", "1"); t.appendChild(oc); t.appendChild(doc.createTextNode(" ")); } // B-2604: the learned-guess tag, shown beside the score
    t.appendChild(doc.createTextNode(String(r.title || r.asin)));
    band.appendChild(t);
    var links = U.el("div", "pg-cp-links small");
    links.appendChild(link("A", "https://www.amazon.com/dp/" + r.asin));
    links.appendChild(link("K", "https://keepa.com/#!product/1-" + r.asin));
    links.appendChild(link("G", "https://www.google.com/search?q=" + encodeURIComponent(String(r.title || r.asin).slice(0, 120))));
    band.appendChild(links);
    var ut = U.btn("Untrack", "danger-btn", function () { U.confirmSend("Stop tracking " + r.asin + "?", "leadsUntrack", { asin: r.asin }, ut, "Untracked"); });
    band.appendChild(ut);
    c.appendChild(band);
    if (FR) { var first = U.el("div", "pg-ld-first"); if (FR.firstReadBar(first, r, arch())) c.appendChild(first); } // B-3055: the lead's own progress bar
    // Amazon Listing
    var s1 = sec("Amazon Listing"); s1.appendChild(listingDl(r)); c.appendChild(s1);
    // Retailer Source: the retailer + its Source link first, the price-change line, then what Auto-find found when there is no link / a plan
    var s2 = sec("Retailer Source");
    var line = U.el("div", "pg-ld-source");
    if (r.set) { // B-2753: a set lead - the chip, one line per part (each links to its page), Edit set
      var sx = U.el("div", "pg-ld-setlines");
      var chip = U.el("span", "pg-ld-setchip", "Set of " + r.set.n); chip.title = "2 or more store listings bought together make ONE Amazon unit"; sx.appendChild(chip);
      (r.set.lines || []).forEach(function (t, i) { var u = r.set.urls && r.set.urls[i]; var d = U.el("div", "small"); if (u && /^https?:\/\//i.test(u)) d.appendChild(link(t, u)); else d.textContent = t; sx.appendChild(d); });
      if (r.set.note) { var sn = U.el("div", "small pg-ld-warn", r.set.note); sn.setAttribute("data-nosearch", "1"); sx.appendChild(sn); }
      if (root.ShopperSetEditorPhone) sx.appendChild(U.btn("Edit set", "mini-btn sev-edit-set", function () { root.ShopperSetEditorPhone.open(r.asin); }));
      line.appendChild(sx);
    } else
    if (r.url) { line.appendChild(U.el("b", "", r.retailer ? (SHOPNAME[r.retailer] || r.retailer) : "Store")); line.appendChild(link("Source", r.url)); } else line.appendChild(U.el("b", "muted", "No source yet"));
    s2.appendChild(line);
    var sc = srcChangeLine(r); if (sc) s2.appendChild(U.el("div", "muted small pg-ld-help", sc));
    { var mb = (!r.url || r.plan) && root.ShopperMatchBlock ? root.ShopperMatchBlock.block(r.asin, r.match) : null; if (mb) s2.appendChild(mb); } // B-2108: no link yet -> what Auto-find sources found
    c.appendChild(s2);
    // Pricing: Cost/unit, Profit/unit (+ which price), Margin, ROI, the table, the Buy Box average
    var s3 = sec("Pricing"), ms = U.el("div", "pg-ld-metrics");
    var cn = U.el("div", "pg-ld-cost"); cn.appendChild(U.el("span", "pg-ld-val", money(r.cost)));
    var cnote = costNote(r); if (cnote) cn.appendChild(U.el("span", "muted small pg-ld-help pg-ld-facts", cnote));
    ms.appendChild(metricCell("Cost/unit", cn));
    var pn = U.el("div", "pg-ld-profit"); pn.appendChild(U.el("span", "pg-ld-val", money(h ? h.profit : null)));
    { var sw = h && W.scenario[h.scenario] ? W.scenario[h.scenario] + W.ageWords(h) : ""; if (sw) pn.appendChild(U.el("span", "muted small pg-ld-scen", sw)); else if (!h && r.feesMissing && W.noPrice(r)) pn.appendChild(U.el("span", "muted small pg-ld-scen", W.NO_PRICE)); } // B-2292 (a) // B-2290: says which price the headline used
    ms.appendChild(metricCell("Profit/unit", pn));
    if (LB) { ms.appendChild(metricCell("Margin", LB.metric("Margin", h ? h.margin : null, LB.MARGIN_SCALE))); ms.appendChild(metricCell("ROI", LB.metric("ROI", h ? h.roi : null, LB.ROI_SCALE))); }
    if (V2) band.appendChild(ms); else s3.appendChild(ms); // B-2977: cost, profit, margin and ROI stay in sight with the score while the sections are folded
    if (LB) s3.appendChild(LB.rowsTable(scenRows(r)));
    var bbl = bbAvgLine(r); if (bbl) s3.appendChild(U.el("div", "muted small pg-ld-help", bbl));
    c.appendChild(s3);
    // the footer: cost + Save cost, sale price + Save price, Send (or Unarchive), the suggested first buy
    var foot = U.el("div", "pg-ld-foot");
    var acts = U.el("div", "pg-ld-pair");
    if (r.costState === "ask" || r.costState === "reading") acts.appendChild(U.el("div", "small pg-cp-why", r.costState === "reading" ? "Reading the store page..." : "Cost not read - enter it."));
    { // B-2313: the cost box is always there; blank + Save clears the typed cost
      var cost = U.input("text", { placeholder: r.costTyped ? "Cost per item" : r.cost != null ? "Cost (read $" + Number(r.cost).toFixed(2) + ")" : "Enter cost", inputmode: "decimal" });
      if (r.costTyped && r.cost != null) cost.value = String(r.cost);
      keepTyped(cost, costTyped, r.asin); // B-2434
      var csv = savedSpan(r.asin, "cost");
      var sc2 = U.btn("Save cost", "mini-btn", function () { var v = cost.value.trim(); U.send("leadsSetCost", { asin: r.asin, cost: v || null }, sc2).then(function (res) { if (res && res.ok) delete costTyped[r.asin]; flash(csv, r.asin, "cost", res, !v); U.say(res, v ? "Cost saved" : "Cost cleared"); }); });
      enterSaves(cost, sc2); // B-2434
      acts.appendChild(cost); acts.appendChild(sc2); acts.appendChild(csv);
    }
    foot.appendChild(acts);
    acts = U.el("div", "pg-ld-pair");
    var dspS = r.suggestedSalePrice, hasSug = r.salePrice == null && !!dspS && dspS.price != null; // B-2413: an empty box + Save keeps the suggestion as his own price
    var sale = U.input("text", { placeholder: hasSug ? "Suggested $" + Number(dspS.price).toFixed(2) : "Desired sale price", inputmode: "decimal" }); // B-2135: empty + Save clears it
    if (r.salePrice != null) sale.value = String(r.salePrice);
    keepTyped(sale, saleTyped, r.asin); // B-2434: a typed, unsaved price is drawn back; a refused save keeps it
    var psv = savedSpan(r.asin, "price");
    var sp = U.btn("Save price", "mini-btn", function () { var v = sale.value.trim() || (hasSug ? String(dspS.price) : ""); U.send("leadsSetSalePrice", { asin: r.asin, salePrice: v || null }, sp).then(function (res) { if (res && res.ok) delete saleTyped[r.asin]; flash(psv, r.asin, "price", res, /^[\s$,]*$/.test(v)); U.say(res, /^[\s$,]*$/.test(v) ? "Price cleared" : "Price saved"); }); });
    enterSaves(sale, sp); // B-2434: Enter = Save price
    acts.appendChild(sale); acts.appendChild(sp); acts.appendChild(psv);
    if (r.saleAuto) acts.appendChild(U.el("span", "muted small pg-ld-sale-auto", "Shopper's price")); // B-3003
    foot.appendChild(acts);
    dspLine(foot, r); // B-2413
    acts = U.el("div", "pg-ld-pair");
    if (arch() && !r.sentAt) acts.appendChild(U.el("span", "muted small", "Listing created, not on the Buylist")); // B-3056
    if (arch()) { var ua = U.btn("Unarchive", "mini-btn", function () { U.send("leadsUnarchive", { asin: r.asin }, ua).then(function (res) { U.say(res, "Unarchived - back on Active"); }); }); acts.appendChild(ua); } else { // B-2411: an archived card offers Unarchive instead of Send
    var sb = U.btn("Send to Buylist", "mini-btn", function () {
      if (sendingNow[r.asin]) return; // B-2327: never two at once - it makes an Amazon offer
      var q = root.prompt ? root.prompt("How many of " + r.asin + " for the Buylist? (0 to 9999, 0 = listing only)", String(r.suggest && r.suggest.qty ? r.suggest.qty : 1)) : null;
      if (q == null) return;
      var raw = String(q).trim() === "" ? NaN : Number(q); // B-2880: a blank is never 0
      var n = raw === 0 ? 0 : Math.round(raw);
      if (!(raw >= 0 && raw <= 9999) || (raw !== 0 && n < 1)) { U.toast(String(q).trim() === "" ? LO.BLANK : "Type a number from 0 to 9999.", true); return; } // 0.4 is not 0 either
      sendingNow[r.asin] = true; // B-2880: held from here - through the question too, so a second tap cannot open a second question
      if (n === 0) { // B-2880: 0 = create the listing only - the phone's in-page confirm (no box = nothing sent)
        var asked = typeof root.inPageConfirm === "function" ? root.inPageConfirm(sb, LO.ASK, { yes: LO.YES, no: LO.NO }) : Promise.resolve(false);
        Promise.resolve(asked).then(function (yes) { if (yes) go(0); else delete sendingNow[r.asin]; }, function () { delete sendingNow[r.asin]; });
        return;
      }
      go(n);
    });
    function go(n) {
      var msg = { asin: r.asin, qty: n, shownPrice: sale.value.trim() || null }; // B-3003: the price the box shows
      if (n === 0) msg.listingOnly = true; // B-2880: the background refuses 0 without it
      U.send("leadsSendToBuylist", msg, sb).then(function (res) {
        delete sendingNow[r.asin];
        var ans = res && res.result && typeof res.result === "object" ? res.result : null;
        if (res && res.ok && ans && ans.listingOnly === true) { var w = LO.words(ans); U.toast(w.text, w.warn); askGraduate(ans); } // B-2880: never "Sent to the Buylist"
        else if (res && res.ok && ans && ans.offerWarn) U.toast(String(ans.offerWarn) + " Sent to the Buylist.", true); // B-2327: the warning leads the text, in the warning style
        else U.say(res, ans && ans.offerSku && ans.offerMade ? "Sent to the Buylist - offer " + ans.offerSku + " created" : "Sent to the Buylist");
        if (res && res.ok && ans && ans.rankLine && ans.listingOnly !== true && root.ShopperLeadRankPhone) root.ShopperLeadRankPhone.afterSend(ans.rankLine); // B-3004
      });
    }
    function askGraduate(ans) { // B-3056: "Keep tracking" / Escape writes nothing
      if (typeof root.inPageConfirm !== "function") return;
      root.inPageConfirm(sb, ans.offerMade === true ? LO.GRAD_ASK : LO.GRAD_ASK_HAD, { yes: LO.GRAD_YES, no: LO.GRAD_NO }).then(function (yes) {
        if (!yes) return;
        U.toast("Saving...");
        U.send("leadsGraduate", { asin: r.asin }, sb).then(function (res) { U.say(res, (res && res.result && res.result.text) || "Moved to Archived"); });
      });
    }
    sb.disabled = !!r.blocked || !!sendingNow[r.asin];
    if (sendingNow[r.asin]) sb.textContent = "Working...";
    acts.appendChild(sb);
    }
    foot.appendChild(acts);
    if (r.sentAt && root.ShopperLeadRankPhone) foot.appendChild(root.ShopperLeadRankPhone.mark(r.asin)); // B-3004
    suggestLine(foot, r); // B-2289
    if (!arch()) offerBox(foot, r); // B-2433
    c.appendChild(foot);
    return c;
  }

  // B-2753 (n1211): the "Set listing" box. Ticked: the Source URL field hides and 2 to 4 rows (link, pieces per Amazon unit, pack on the listing) show - the SAME rows as the
  // phone's set editor (remote/set-editor-view.js rowsKit). The box and its rows live in the page so a redraw (new data) does not wipe them.
  var setBox = { on: false, rows: null, add: null };
  function setKit() { return root.ShopperSetEditorPhone && root.ShopperSetEditorPhone.rowsKit ? root.ShopperSetEditorPhone.rowsKit : null; }
  function setBlankRows() { var K = setKit(); if (!K || !setBox.rows) return; setBox.rows.textContent = ""; K.addRow(setBox.rows, setBox.add); K.addRow(setBox.rows, setBox.add); }
  function addBox() {
    var s = U.section("Add a lead");
    f.asin = U.input("text", { placeholder: "ASIN (B0...)", autocapitalize: "characters", maxlength: "10" });
    f.url = U.input("url", { placeholder: "Source URL (or leave empty - Shopper looks in the morning)" });
    f.cost = U.input("text", { placeholder: "Cost per item (optional)", inputmode: "decimal" });
    f.sale = U.input("text", { placeholder: "Desired Sale Price (optional)", inputmode: "decimal" }); // B-2135
    var K0 = setKit();
    s.appendChild(U.field("ASIN", f.asin));
    var chk = U.input("checkbox", {}); chk.className = "pg-check"; chk.checked = !!(setBox.on && K0); chk.setAttribute("aria-label", "Set listing");
    var chkL = U.el("label", "pg-field pg-ld-setbox"); chkL.title = "This ASIN is 2+ store listings bought together"; chkL.appendChild(chk); chkL.appendChild(doc.createTextNode(" Set listing"));
    if (K0) s.appendChild(chkL);
    var urlF = U.field("Source URL", f.url);
    var setWrap = U.el("div", "pg-ld-set");
    if (K0) {
      K0.ensureCss();
      if (!setBox.rows) { setBox.rows = U.el("div", "sev-rows"); setBox.add = U.el("button", "secondary-btn sev-add", "+ Add listing"); setBox.add.type = "button"; setBox.add.addEventListener("click", function () { var K = setKit(); if (K) K.addRow(setBox.rows, setBox.add); }); setBlankRows(); }
      setWrap.appendChild(setBox.rows); setWrap.appendChild(setBox.add);
      setWrap.appendChild(U.el("p", "muted small", "One row per listing: its link, how many pieces of it make ONE Amazon unit, and the pack on that listing (1 unless it is itself a multi-pack). Listing 1 is the lead's Main source."));
    }
    var costF = U.field(setBox.on && K0 ? "Cost per Amazon unit - the whole set (optional)" : "Cost (only if the page can't be read)", f.cost);
    function show() { var on = !!(chk.checked && setKit()); setBox.on = on; urlF.hidden = on; setWrap.hidden = !on; var cl = costF.children && costF.children[0]; if (cl) cl.textContent = on ? "Cost per Amazon unit - the whole set (optional)" : "Cost (only if the page can't be read)"; f.cost.placeholder = on ? "Whole set per Amazon unit (optional)" : "Cost per item (optional)"; }
    chk.addEventListener("change", show);
    s.appendChild(urlF); s.appendChild(setWrap); s.appendChild(costF); s.appendChild(U.field("Desired Sale Price (optional)", f.sale));
    show();
    var b = U.btn("+ Add lead", "primary-btn", function () {
      var a = f.asin.value.trim(), u = f.url.value.trim();
      if (!a) { U.toast("Type the ASIN.", true); return; }
      var payload = { asin: a, url: u, cost: f.cost.value.trim() || null, salePrice: f.sale.value.trim() || null, origin: "hand" }, isSet = !!(setBox.on && setKit());
      if (isSet) { // B-2753: the set rides in the command ("set" is on the closed onlyFields list); the laptop checks it all again before anything is saved
        var K = setKit(), parts = K.read(setBox.rows), why = K.check(parts);
        if (why) { U.toast(why, true); return; }
        payload.url = parts[0].url; payload.set = { parts: parts };
      }
      U.send("leadsAdd", payload, b).then(function (res) {
        var ans = res && res.result && typeof res.result === "object" ? res.result : null;
        U.say(res, isSet ? (ans && ans.text) || "Tracked as a set" : "Tracked");
        if (res.ok) { f.asin.value = ""; f.url.value = ""; f.cost.value = ""; f.sale.value = ""; if (isSet) { chk.checked = false; setBox.on = false; setBlankRows(); show(); } }
      });
    });
    s.appendChild(b);
    return s;
  }

  function chips() {
    var s = U.section("Sort and filter");
    var so = U.select(SORTS); so.value = sort; so.addEventListener("change", function () { sort = so.value; draw(); });
    s.appendChild(U.field("Sort by", so));
    var row = U.el("div", V2 ? "pg-row pg-v2-chips" : "pg-row");
    function chip(label, on, fn) { row.appendChild(step(label, on, function () { fn(); draw(); })); }
    chip("ROI 30%+", flt.minRoi === 30, function () { flt.minRoi = flt.minRoi === 30 ? null : 30; });
    chip("Offers falling", flt.offers === "falling", function () { flt.offers = flt.offers === "falling" ? "" : "falling"; });
    chip("Offers rising", flt.offers === "rising", function () { flt.offers = flt.offers === "rising" ? "" : "rising"; });
    chip("Hide gated", flt.hideGated, function () { flt.hideGated = !flt.hideGated; });
    chip("Hide Amazon", flt.hideAmazon, function () { flt.hideAmazon = !flt.hideAmazon; });
    s.appendChild(row);
    return s;
  }

  // B-2499: "New SKUs Out of Stock (N)" at the top of Tracked Leads - first-time buys that stayed out of stock through every retry. The words of sourcing/new-sku-oos-card.js (pinned copy: the phone cannot import a module).
  function mdShort(d) { var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(d || "")); return m ? (+m[2]) + "/" + (+m[3]) : String(d || ""); }
  function oosCard() {
    var listed = oos && Array.isArray(oos.listed) ? oos.listed : [], retrying = oos && Array.isArray(oos.retrying) ? oos.retrying : [];
    if (!listed.length && !retrying.length) return null;
    var s = U.section("New SKUs Out of Stock (" + listed.length + ")");
    s.appendChild(U.el("p", "muted small", "First-time buys that stayed out of stock through every retry (5 days, then day 12 and day 19). Shopper has stopped trying these."));
    if (oos.stale) s.appendChild(U.el("p", "muted small", "The sheet could not be read just now - this is the last copy Shopper saved."));
    if (!listed.length) s.appendChild(U.el("p", "muted small", "Nothing listed yet."));
    listed.forEach(function (r) {
      var c = U.el("div", "pg-oos-row"); c.setAttribute("data-asin", r.asin);
      var t = U.el("div", "pg-ld-title"); t.appendChild(link(r.asin, "https://www.amazon.com/dp/" + r.asin)); t.appendChild(doc.createTextNode(" " + String(r.title || ""))); c.appendChild(t);
      var tries = (r.tries || []).length, bits = [];
      if (r.source) bits.push(r.source);
      bits.push(r.reason === "resurrected" ? "back after 60+ days" : r.reason === "backfill" ? "found in the look-back" : "new SKU");
      if (r.firstOos) bits.push("out of stock " + mdShort(r.firstOos));
      bits.push(tries ? tries + (tries === 1 ? " try (" : " tries (") + (r.tries || []).map(mdShort).join(", ") + ")" : "no tries yet");
      if (r.qty) bits.push("qty " + r.qty);
      c.appendChild(U.el("p", "muted small", bits.join(" \u00b7 ")));
      var row = U.el("div", "pg-row");
      var again = U.btn("Try again", "primary-btn", function () { U.send("newSkuOosRetry", { asin: r.asin }, again).then(function (res) { U.say(res, (res && res.result && res.result.text) || "Will try again from tomorrow."); }); });
      var rm = U.btn("Remove", "danger-btn", function () { U.confirmSend("Take " + r.asin + " off the list? It is not put on a buy list again.", "newSkuOosRemove", { asin: r.asin }, rm, "Removed"); });
      row.appendChild(again); row.appendChild(rm); c.appendChild(row);
      s.appendChild(c);
    });
    if (retrying.length) s.appendChild(U.el("p", "muted small", "Retrying (" + retrying.length + "): " + retrying.map(function (r) { return r.asin + " - " + (r.nextTry ? "next " + mdShort(r.nextTry) : "last try passed") + " (" + (r.tries || []).length + " of 7 done)"; }).join(" \u00b7 ")));
    return s;
  }

  // B-2613: First-buy sizing - the laptop panel, short (a pinned copy of the words in sourcing/first-buy-sizing-card.js; the setting is shown read-only, it is changed in Settings)
  var sizingOpen = false;
  function sizingCard() {
    var z = data && data.sizing;
    if (!z) return null;
    var rows = Array.isArray(z.rows) ? z.rows : [];
    var det = U.el("details", "pg-ld-sizing");
    if (sizingOpen) det.open = true;
    det.addEventListener("toggle", function () { sizingOpen = !!det.open; });
    det.appendChild(U.el("summary", "pg-ld-h", "First-buy sizing (" + rows.length + ")"));
    det.appendChild(U.el("p", "muted small", z.on ? "Using the learned days where a category has 6+ first buys (otherwise " + (z.testDays || 21) + " days)." : "Using " + (z.testDays || 21) + " days for every lead."));
    if (!rows.length) det.appendChild(U.el("p", "muted small", "No first buy has sold for 30 days yet - nothing to learn from."));
    rows.forEach(function (r) {
      var line = r.n < 3 ? r.category + ": " + r.n + " first " + (r.n === 1 ? "buy" : "buys") + " - not enough yet" : r.category + ": " + r.n + " first buys sold at " + r.ratio + "x the estimate - would suggest " + r.days + " days" + (r.thin ? " (thin)" : "");
      det.appendChild(U.el("div", "small", line));
      (Array.isArray(r.lots) ? r.lots : []).slice(0, 3).forEach(function (w) { det.appendChild(U.el("div", "muted small pg-ld-sizing-lot", String(w))); });
    });
    return det;
  }

  function draw() {
    if (sbar) sbar.remember(); // B-2288: the search box keeps its focus across the wipe
    var typing = addNode && addNode.contains(doc.activeElement) ? doc.activeElement : null; // B-2977
    pane.textContent = "";
    if (!data) { pane.appendChild(U.el("p", "muted small pg-sec", "Tracked Leads load from the computer...")); return; }
    var st = data.status || {};
    var head = U.section("");
    head.appendChild(U.el("p", "muted small", (split() ? data.counts.active + " active · " + data.counts.archived + " archived" : (data.total || 0) + " leads") + " · last read " + (st.lastRunAt ? new Date(st.lastRunAt).toLocaleString() : "never") + " · next " + (st.nextSlot || "-") + " Central · " + (st.tokensToday || 0) + " of " + (st.cap || 0) + " Keepa tokens used today"));
    { var rw = st.running ? runWords(st.running) : ""; if (rw) head.appendChild(U.el("p", "small pg-ld-run", rw)); } // B-2412
    if (st.searchNote) head.appendChild(U.el("p", "muted small", st.searchNote)); // B-2412
    if (st.noCredentials) head.appendChild(U.el("p", "small pg-cp-why", "Amazon is not connected on the main computer - the live Buy Box and offers are not being read."));
    if (st.keepaUsedUp) head.appendChild(U.el("p", "small pg-cp-why", "Keepa numbers are from " + (st.keepaAt ? new Date(st.keepaAt).toLocaleString() : "an earlier read") + " - today's lead tokens are used."));
    var rb = U.btn("Read leads now", "mini-btn", function () { U.send("leadsRefreshNow", {}, rb).then(function (res) { U.say(res, (res && res.result && res.result.text) || "Started"); }); });
    head.appendChild(rb);
    { var oc = oosCard(); if (oc) pane.appendChild(oc); } // B-2499: at the top, above the header
    pane.appendChild(head);
    { var zc = sizingCard(); if (zc) pane.appendChild(zc); } // B-2613
    pane.appendChild(V2 ? addFold() : addBox());
    if (typing) typing.focus();
    var chipsNode = chips();
    pane.appendChild(chipsNode);
    if (sbar) sbar.reattach(chipsNode); // B-2288
    if (split()) { // B-2411: Active / Archived
      var trow = U.el("div", V2 ? "pg-row pg-v2-tabs" : "pg-row");
      [["active", "Active (" + data.counts.active + ")"], ["archived", "Archived (" + data.counts.archived + ")"]].forEach(function (t) { trow.appendChild(step(t[1], tab === t[0], function () { tab = t[0]; draw(); })); });
      pane.appendChild(trow);
    }
    var rows = visible();
    var of = split() ? (arch() ? data.counts.archived : data.counts.active) : (data.total || 0);
    var s = U.section((arch() ? "Archived" : "Leads") + " (" + rows.length + (rows.length !== of ? " of " + of : "") + ")");
    if (!rows.length) s.appendChild(U.el("p", "muted small", arch() ? (data.counts.archived ? "No archived lead matches these filters." : "Nothing archived yet - leads you send to the Buylist or graduate land here.") : (of ? "No lead matches these filters." : split() && data.counts.archived ? "No active leads - every lead has been sent to the Buylist or graduated (see Archived)." : "No leads yet. Add one above, or press + on a Competitor ASINs row.")));
    if (FR) FR.firstReadPrune(rows);
    rows.forEach(function (r) { s.appendChild(card(r)); });
    pane.appendChild(s);
  }

  // B-2434: true while a footer input (cost / sale price / ...) has focus: a redraw would end the typing
  function typingInFoot() { var a = doc.activeElement; return !!(a && a.tagName === "INPUT" && a.type !== "checkbox" && pane.contains(a) && a.closest && a.closest(".pg-ld-foot")); }
  pane.addEventListener("focusout", function (e) {
    if (!pendingDraw) return;
    var to = e && e.relatedTarget; // moving to another footer control (the Save button) keeps the card: a redraw now would eat the tap
    if (to && to.closest && to.closest(".pg-ld-foot") && pane.contains(to)) return;
    setTimeout(function () { if (pendingDraw && !typingInFoot()) { pendingDraw = false; draw(); } }, 300); // a short wait: a tap on Save (Safari gives the button no focus) must land before the card is rebuilt
  });

  function render(p) {
    var d = U.pageData(p, "leads");
    oos = U.pageData(p, "newSkuOos"); // B-2499
    var s = JSON.stringify([d, oos]);
    if (s === sig) return;
    if (root.ShopperMatchBlock && root.ShopperMatchBlock.boxBusy && root.ShopperMatchBlock.boxBusy(pane)) return; // B-2633: a half-typed Reject note is never wiped
    sig = s;
    data = d;
    if (typingInFoot()) { pendingDraw = true; return; } // B-2434: new data is kept; it is drawn when the footer box loses focus
    pendingDraw = false;
    draw();
  }

  draw();
  P.register("leads", { pane: pane, render: render });
})(self);
