// remote/match-block.js - B-2108 (v2.0.163): the "Source found" block on the phone (a Competitor ASINs row, a Tracked Leads card with no link).
// ShopperMatchBlock.block(asin, m) -> a node or null. m = lib/source-match-view.js matchView() (thinned). Writes: matchConfirm / matchReject {asin, url}, matchFindAgain {asin}
// (each one laptop handler). DOM API, textContent only. The same words as sourcing/source-match-block.js.
// B-2220 (v2.0.178): cost, then profit / ROI / margin at the Buy Box and at the lowest FBA (moneyLines = the desktop's, same words); a cheaper pack variant leads.
// B-2222 (v2.0.178): Reject asks why. B-2633: the "Why is this not a good lead?" box first (500), the 8 taps (REASONS = lib/source-match-lessons.js TAP_REASONS, kept in step by a test) are optional.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  if (!P || !P.ui) return;
  var U = P.ui;
  var doc = root.document;
  if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { matchConfirm: "Source: confirm", matchReject: "Source: reject", matchUndo: "Source: undo confirm", matchFindAgain: "Source: find again", matchPackOf: "Source: Amazon pack" });
  var SHOP = { walmart: "Walmart", samsclub: "Sam's Club", target: "Target", walgreens: "Walgreens", homedepot: "Home Depot" };
  function money(v) { return v == null ? "-" : "$" + Number(v).toFixed(2); }
  function packWords(c) {
    if (!c || (c.buyUnits === 1 && c.sellUnits === 1)) return "";
    return c.sellUnits === 1 ? "buy " + c.buyUnits + ", sell as 1" : c.buyUnits === 1 ? "buy 1, sell as " + c.sellUnits : "buy " + c.buyUnits + ", sell as " + c.sellUnits;
  }
  var REASONS = [["different_product", "Different product"], ["different_brand", "Different brand"], ["wrong_size", "Wrong size / count"], ["wrong_variant", "Wrong flavor / scent / variant"], ["packaging", "Packaging too different"], ["third_party", "Not sold by the store (3rd party)"], ["price_wrong", "Price wrong"], ["out_of_stock", "Out of stock / limited"]]; // B-2633: the 8 optional taps (lib/source-match-lessons.js TAP_REASONS, kept in step by a test)
  // B-2225: the laptop handler's answer is in res.result (pages-view send() -> { ok, started, reason, result }) - one reader for every toast
  function said(res, dflt) { return (res && res.result && res.result.text) || dflt; }
  // B-2238: the size check in plain words (the same words as sourcing/source-match-block.js; c.size undefined = an old row, drawn as before; null = not checked yet)
  function unitWords(a) { return !a ? "" : a.unit === "ct" ? "" : " " + a.unit; }
  function sizeFail(z) {
    if (!z) return "Size not checked yet";
    if (z.reason === "split-pack") return "Would need to open packs";
    if (z.reason === "unit-mismatch") return "Sizes cannot be compared";
    if (z.reason === "pack-check") return "Pack check - Amazon may be a multipack" + (z.why ? " (" + z.why + ")" : ""); // B-2634
    if (z.reason === "variant-price") return "Price is for another size/count" + (z.why ? " (" + z.why + ")" : ""); // B-2650: the same words as lib/target-variant-guard.js VARIANT_PRICE_WORDS (a classic script cannot import; a test pins them equal)
    if (z.reason === "too-small") return "Too small: " + (z.have ? z.have.n : "?") + unitWords(z.have) + " vs " + (z.need ? z.need.n : "?") + unitWords(z.need);
    return "Size not checked";
  }
  function planWords(c) {
    var z = c && c.size;
    if (!z || !z.ok) return "";
    var v = c.bestVariant && z.variant ? c.bestVariant : null;
    var cost = (v || c).cost;
    var k = Number(z.k) || 1;
    return "buy " + k + " \u00d7 " + (z.label || "package") + (z.have && z.need ? " = " + z.have.n + " for " + z.need.n + unitWords(z.need) : "") + (cost != null ? " \u00b7 " + money(cost) + " per Amazon unit" : "") + (k > 6 ? " \u00b7 " + k + " packages per unit" : "") + (Number(z.amzPack) > 1 ? " \u00b7 Amazon pack of " + Number(z.amzPack) + (z.amzPackCheck ? " (title and size words differ - check)" : "") : ""); // B-2637 // B-2634
  }
  // B-2634: the small "Amazon pack" box of a pick = Zach's own Pack Of edit for the ASIN (same words / rule as sourcing/source-match-block.js packBox); empty = Amazon's own words again
  function packBox(asin, c) {
    var z = c && c.size;
    if (!c || c.notSource || c.dead || !z) return null;
    if (!(z.reason === "pack-check" || Number(z.amzPack) > 1)) return null;
    var row = U.el("div", "pg-row pg-sm-pack");
    row.appendChild(U.el("span", "small", "Amazon pack"));
    var box = U.input("number", { min: "1", max: "24", step: "1", inputmode: "numeric", placeholder: "1", "aria-label": "How many packs the Amazon listing holds (1 = a single)" });
    if (Number(z.amzPack) > 1) box.value = String(Number(z.amzPack));
    var save = U.btn("Save", "mini-btn", function () { U.send("matchPackOf", { asin: asin, n: box.value }, save).then(function (res) { U.say(res, said(res, "Saved")); }); });
    row.appendChild(box); row.appendChild(save);
    return row;
  }
  function pct(v) { return v == null ? "-" : v + "%"; }
  function priceLine(name, price, profit, roi, margin, note, feesNote) {
    if (price == null) return name + ": " + (note || "-");
    if (profit == null) return name + " " + money(price) + ": " + (feesNote || "profit not worked out");
    return name + " " + money(price) + ": profit " + money(profit) + " \u00b7 ROI " + pct(roi) + " \u00b7 margin " + pct(margin);
  }
  function moneyLines(c) {
    var v = c && c.bestVariant ? c.bestVariant : null;
    var e = v || c;
    var out = [];
    if (c && !c.notSource && c.dead) { // B-2270: the store says the listing is not available - no money lines, greyed
      out.push("Not available on the store");
      if (c.tags && c.tags.length) out.push(c.tags.join(" \u00b7 "));
      return out;
    }
    if (c && !c.notSource && c.size !== undefined && !(c.size && c.size.ok)) {
      out.push(sizeFail(c.size));
      if (c.tags && c.tags.length) out.push(c.tags.join(" \u00b7 "));
      return out;
    }
    if (c && c.notSource) {
      out.push(c.notSource);
      if (c.price != null) out.push("page price " + money(c.price));
      return out;
    }
    if (!c || (c.price == null && !v) || e.cost == null) {
      out.push("price not read yet");
      var pk0 = packWords(c); if (pk0) out.push(pk0);
    } else {
      var planned = c.size !== undefined && c.size && c.size.ok;
      if (planned) out.push(planWords(c));
      else if (v) out.push(v.label + " at " + money(v.price) + " = " + money(v.perPiece) + " each (cheaper than the single)");
      var pk = v || planned ? "" : packWords(c);
      out.push("cost per item you sell " + money(e.cost) + (pk ? " \u00b7 " + pk : ""));
      out.push(priceLine("Buy Box", e.bbPrice, e.profitBb, e.roiBb, e.marginBb, c.bbNote, c.feesNote));
      out.push(priceLine("Lowest FBA", e.fbaPrice, e.profitFba, e.roiFba, e.marginFba, c.fbaNote, c.feesNote));
      if (v) out.push("the single on this listing: cost " + money(c.cost) + " \u00b7 ROI " + pct(c.roiBb != null ? c.roiBb : c.roiFba));
      if (v) out.push(planned ? "Pick the " + v.label + " on the store page - the link opens on another size" : "Confirm saves this listing; choose the " + v.label + " on the first buy"); // B-2230: the URL opens on the single
    }
    if (c && c.tags && c.tags.length) out.push(c.tags.join(" \u00b7 "));
    return out;
  }
  // B-2633: "Why is this not a good lead?" - a box first (500 characters), then the reasons as optional one-press taps. o = { title, placeholder, taps:[[id,label]], textRequired, onTap(id, text, btn), onSave(text, btn) } (each returns a promise or nothing)
  function whyBox(o) {
    var row = U.el("div", "pg-rw-box pg-sm-why"); row.hidden = true;
    row.appendChild(U.el("div", "small", o.title));
    var ta = U.el("textarea", "pg-input"); ta.maxLength = 500; ta.rows = 3; ta.placeholder = o.placeholder || ""; ta.setAttribute("aria-label", o.title);
    row.appendChild(ta);
    function text() { return String(ta.value == null ? "" : ta.value).trim(); }
    var save;
    function sync() { save.disabled = !!o.textRequired && !text(); }
    function after(p) { if (p && p.then) p.then(function (res) { if (res && res.ok) { ta.value = ""; paused.hidden = true; if (!(o.keepOpen && o.keepOpen(res))) row.hidden = true; } sync(); }, sync); else sync(); } // a saved note clears and closes the box (the page redraw is held while a draft is typed)
    save = U.btn("Save", "mini-btn pg-rw-save", function () { if (o.textRequired && !text()) return; after(o.onSave && o.onSave(text(), save)); });
    ta.addEventListener("input", sync); sync();
    if (o.choices) { // B-3000: [{ label, help, onPick(text, btn) }] takes the place of Save
      var list = U.el("div", "pg-rw-choices");
      o.choices.forEach(function (ch) {
        var c = U.el("div", "pg-rw-choice");
        var b = U.btn(ch.label, "mini-btn pg-rw-pick", function () { after(ch.onPick(text(), b)); });
        c.appendChild(b); c.appendChild(U.el("div", "muted small", ch.help)); list.appendChild(c);
      });
      row.appendChild(list);
    } else row.appendChild(save);
    if (o.taps && o.taps.length) {
      row.appendChild(U.el("div", "muted small", "Or one tap:"));
      var chips = U.el("div", "pg-sm-chips");
      o.taps.forEach(function (r) { var b = U.btn(r[1], "mini-btn pg-sm-chip", function () { after(o.onTap && o.onTap(r[0], text(), b)); }); chips.appendChild(b); });
      row.appendChild(chips);
    }
    var paused = U.el("div", "muted small pg-rw-paused", "Page updates are paused while you write - they come back after Save or when you close this box."); paused.hidden = true; // B-2638: shown only when a page refresh was held for this box
    row.appendChild(paused);
    row.focusBox = function () { if (ta.focus) ta.focus(); };
    return row;
  }
  function kindOf(res) { return res && res.result && res.result.kind; } // the handler reply rides in res.result
  function reasonRow(asin, c, opts) {
    function done(res) { U.say(res, said(res, "Rejected")); lead(res); }
    var out = null;
    // B-2638: a "bad lead" note -> one button "Reject the whole ASIN too" (B-3000 words; the lead's own Reject: one ASIN, no second note)
    function lead(res) {
      if (!out || !res || !res.ok || kindOf(res) !== "lead" || !(opts && opts.leadReject)) return;
      out.textContent = ""; out.appendChild(U.el("div", "muted small", "Rejected this listing."));
      var b = U.btn("Reject the whole ASIN too", "mini-btn pg-rw-lead", function () { U.send("compSeen", { asins: [asin] }, b).then(function (r2) { U.say(r2, "Rejected"); }); });
      out.appendChild(b); out.hidden = false;
    }
    var box = whyBox({
      keepOpen: function (res) { return !!(res && kindOf(res) === "lead" && opts && opts.leadReject); },
      title: "Why is this not a good lead?", placeholder: "e.g. too many sellers, price falling, sells slowly, wrong size", taps: REASONS, textRequired: true,
      onTap: function (id, text, b) { return U.send("matchReject", { asin: asin, url: c.url, reason: id, note: text }, b).then(function (res) { done(res); return res; }); },
      onSave: function (text, b) { return U.send("matchReject", { asin: asin, url: c.url, reason: "", note: text }, b).then(function (res) { done(res); return res; }); }
    });
    out = U.el("div", "pg-rw-after"); out.hidden = true; box.appendChild(out);
    return box;
  }
  function pickLine(asin, c, opts) {
    var box = U.el("div", "pg-sm-pick");
    if (c.dead && !c.notSource) box.style.opacity = "0.55"; // B-2270
    var head = U.el("div", "small");
    head.appendChild(U.el("b", "", (SHOP[c.retailer] || c.retailer || "Store") + " "));
    if (c.confirmed) head.appendChild(U.el("b", "pg-cp-kind pg-sm-confirmed", "Confirmed")); // B-2240
    if (c.brand === "different") head.appendChild(U.el("b", "pg-cp-kind pg-sm-diffbrand", "\u26A0 Different brand")); // B-2571
    if (!c.notSource) head.appendChild(U.el("b", "pg-cp-kind pg-cp-kind-" + (c.matchKind === "upc" ? "upc" : "close"), c.matchKind === "upc" ? "UPC match" : "Close match")); // B-2221
    var a = U.el("a", "", c.title || "the listing"); a.href = c.url; a.target = "_blank"; a.rel = "noopener"; head.appendChild(a);
    box.appendChild(head);
    var scen = root.ShopperLeadBand ? root.ShopperLeadBand.scenarioTable(c) : null; // B-2242: Buy Box / Lowest FBA as a 5-column table (both rows always)
    moneyLines(c).filter(function (line) { var planned = c.size !== undefined && c.size && c.size.ok; return (!scen || !/^(Buy Box|Lowest FBA)\b/.test(line)) && !(scen && planned && /^cost per item you sell/.test(line)); }).forEach(function (line) { box.appendChild(U.el("div", "muted small", line)); });
    if (scen) box.appendChild(scen);
    if (c.reason) box.appendChild(U.el("div", "muted small", c.reason));
    { var pb = packBox(asin, c); if (pb) box.appendChild(pb); } // B-2634
    var acts = U.el("div", "pg-row");
    var ok = U.btn("Confirm", "mini-btn", function () { U.send("matchConfirm", { asin: asin, url: c.url }, ok).then(function (res) { U.say(res, said(res, "Saved")); }); });
    var why = reasonRow(asin, c, opts);
    var no = U.btn("Reject this source", "mini-btn", /* B-3000 */ function () { why.hidden = !why.hidden; });
    var undo = U.btn("Undo", "mini-btn", function () { U.send("matchUndo", { asin: asin }, undo).then(function (res) { U.say(res, said(res, "Undone")); }); }); // B-2240: Confirm becomes Undo
    if (c.confirmed) acts.appendChild(undo);
    else if (!c.notSource && !c.dead && (c.size === undefined || (c.size && c.size.ok))) acts.appendChild(ok); // B-2238: a pick that failed the size check has no Confirm
    if (c.confirmed && c.planDrift) { // B-2637: the plan he confirmed is not what Amazon reads as now - say so and offer to confirm again (the same matchConfirm command)
      var dr = c.planDrift;
      box.appendChild(U.el("div", "muted small pg-sm-drift", "Plan changed - confirm again. You confirmed buy " + dr.was + "; Amazon is a pack of " + dr.pack + " \u2192 buy " + dr.now + "."));
      var again = U.btn("Confirm again", "mini-btn", function () { U.send("matchConfirm", { asin: asin, url: c.url }, again).then(function (res) { U.say(res, said(res, "Saved")); }); });
      acts.appendChild(again);
    }
    acts.appendChild(no);
    box.appendChild(acts);
    box.appendChild(why);
    return box;
  }
  // B-2636: the same words as lib/cheaper-alternate.js - "See 2 more · one at $9.97 per Amazon unit" when a hidden, size-passing, live listing costs less than #1
  var LEAD_STORES = ["walmart", "samsclub", "target", "homedepot", "walgreens"]; // B-2638: the same list as LEAD_RETAILERS in lib/comp-leads-filter.js (this file has no imports)
  function unitCost(c) { var v = c && (c.bestVariant || c).cost; return v != null && v !== "" && isFinite(Number(v)) ? Number(v) : null; }
  function seeMore(m, n) {
    var shown = m && m.best ? unitCost(m.best) : null, low = null;
    if (shown != null) (m.more || []).forEach(function (c) {
      if (!c || !c.url || c.notSource || c.dead || !(c.size && c.size.ok === true)) return;
      if ((c.brand === "different" && !c.confirmed) || LEAD_STORES.indexOf(c.retailer) < 0) return; // B-2638: an alternate that could never be a lead is not "one at $X"
      var v = unitCost(c); if (v != null && v < shown && (low == null || v < low)) low = v;
    });
    return "See " + n + " more" + (low != null ? " \u00B7 one at $" + low.toFixed(2) + " per Amazon unit" : "");
  }
  // B-2633: is a Reject box open in `scope` with a draft (focused or words typed)? The page redraw waits then.
  function boxBusy(scope) {
    if (!scope || !scope.querySelectorAll) return false;
    var act = doc.activeElement, list = scope.querySelectorAll(".pg-rw-box");
    for (var i = 0; i < list.length; i++) {
      var ta = list[i].querySelector("textarea");
      if (!list[i].hidden && ta && (act === ta || String(ta.value || "").trim())) { var pz = list[i].querySelector(".pg-rw-paused"); if (pz) pz.hidden = false; return true; } // B-2638: say the page is on hold
    }
    return false;
  }
  root.ShopperMatchBlock = { boxBusy: boxBusy, whyBox: whyBox, block: function (asin, m, opts) {
    if (!m) return null;
    var w = U.el("div", "pg-sm-block");
    if (m.status === "confirmed") { w.appendChild(U.el("div", "muted small", "Source saved - Shopper asks once on the first buy")); return w; }
    if (m.status === "searching") { w.appendChild(U.el("div", "muted small", "Looking for a source...")); return w; }
    if (m.status === "capped") { w.appendChild(U.el("div", "muted small", m.unusable && m.why ? "Auto-find: " + m.why : "Auto-find is waiting for tomorrow (today's matches are used).")); return w; } // B-2644: an unusable-answer row says its own reason
    if (m.status === "nokey") { w.appendChild(U.el("div", "muted small", "Auto-find needs the Anthropic key in the Settings tab.")); return w; }
    if (m.status === "none") {
      w.appendChild(U.el("div", "muted small", "No source yet" + (m.why ? " - " + m.why : "")));
      var fa = U.btn("Find again", "mini-btn", function () { U.send("matchFindAgain", { asin: asin }, fa).then(function (res) { U.say(res, said(res, "Done")); }); });
      w.appendChild(fa);
      return w;
    }
    if (m.status !== "found" || !m.best || !m.best.url) return null;
    w.appendChild(U.el("b", "small", "Source found"));
    w.appendChild(pickLine(asin, m.best, opts));
    var others = (m.more || []).filter(function (c) { return c && c.url; }); // review: never draw an empty (thinned-away) pick
    if (others.length) {
      var more = U.el("div", "pg-sm-more"); more.hidden = true;
      others.forEach(function (c) { more.appendChild(pickLine(asin, c, opts)); });
      var label = function () { return more.hidden ? seeMore(m, others.length) : "Hide"; }; // B-2636
      var t = U.btn(label(), "mini-btn", function () { more.hidden = !more.hidden; t.textContent = label(); });
      w.appendChild(t); w.appendChild(more);
    }
    return w;
  } };
})(self);
