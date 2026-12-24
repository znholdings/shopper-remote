// remote/buylist-card-view.js - B-2859 (V2 Stage 2, Buylist, phone). Classic script (self.ShopperBlCard); DOM only, text nodes only (no innerHTML on live text).
// The phone Buy list card's V2 parts, drawn from the payload's own fields (lib/remote-protocol.js):
//   pctBlock(i)        the three margin bars (30d / 60d / RP) as ONE button; a tap opens the dollars behind them (A3). Same words as the laptop (ShopperGlance.sbPeriodTitle).
//   pctLines(i, kinds) the dollar lines (the More sheet shows all six, always open)
//   roiCell(i, key)    one ROI cell with its bar (More sheet)
//   chipsRow(i)        VoC / flag strip / stuck / adjusted / concern chips (A2); display only
//   whyBand(i)         the card's Why band: concern, stuck, adjusted, flags, VoC, then the reason and the Buy Score words
//   fit(root)          after a draw: chips wrap to at most 2 lines ("+N" opens Why), an Approve label that does not fit puts the controls on two rows
//   snapshot(listEl) / prime: keep each bar's placement across the full redraw (no flicker)
// Open states (the Why band, the dollars) live in module Sets of ASINs: a redraw keeps them, a reload closes them.
(function () {
  "use strict";
  var root = typeof self !== "undefined" ? self : globalThis;
  var MARGIN_WARN = 12; // the desktop's MARGIN_WARN_THRESHOLD (buylist/buylist.js): a margin strictly under 12 % is the warning look
  var meters = null;
  var snap = null;
  var ctx = { sbPeriods: null };
  var whyOpen = new Set();
  var pctOpen = new Set();

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function fmtPct(n) { return typeof n === "number" && Number.isFinite(n) ? n.toFixed(1) + "%" : "-"; }
  function getMeters() {
    if (!meters && root.ShopperMeter) meters = root.ShopperMeter.makeMeters();
    return meters;
  }

  // ---- B-2859 R2: where a bar's number goes. ONE rule for the card, the %-button cells and the More sheet: ShopperGlance.placeMeter
  // (lib/buylist-meter-place.js, the very function the laptop table calls). Same scale always (the fill is value / cap); only the number moves:
  // INSIDE the fill, else OUTSIDE beside it, else ABOVE a thin full-width track - all inside the 22 px box. A track always exists.
  // The shared meter (lib/v2-meter.js) still paints the STATE (data-sign / data-missing / data-over / --extent) from the raw number; its own
  // placement is switched off for these bars (remove() right after paint) because its "plain" answer drops the track.
  var placeRO = null, placeQueued = false, placeSet = new Set();
  function placeOne(m) {
    var G = root.ShopperGlance;
    if (!G || typeof G.placeMeter !== "function" || !m.isConnected) return;
    var span = m.firstElementChild;
    var w = m.clientWidth;
    if (!span || !(w > 0)) return; // hidden (another tab): the observer fires again when it shows
    var t = span.getBoundingClientRect().width;
    var state = m.hasAttribute("data-missing") ? "missing" : m.getAttribute("data-sign") === "neg" ? "loss" : m.getAttribute("data-sign") === "zero" ? "zero" : "normal";
    var ext = parseFloat(m.style.getPropertyValue("--extent"));
    var r = G.placeMeter({ width: w, fill: Number.isFinite(ext) ? ext / 100 : 0, textWidth: t, state: state });
    if (m.dataset.place !== r.place) m.dataset.place = r.place;
    var tl = Math.round(r.textLeft * 100) / 100 + "px";
    if (m.style.getPropertyValue("--bl-tl") !== tl) m.style.setProperty("--bl-tl", tl);
    m.style.setProperty("--label-size", Math.ceil(t) + "px");
  }
  function placeFlush() {
    placeQueued = false;
    placeSet.forEach(function (m) { if (m.isConnected) placeOne(m); else { placeSet["delete"](m); if (placeRO) { placeRO.unobserve(m); if (m.firstElementChild) placeRO.unobserve(m.firstElementChild); } } });
  }
  function placeQueue() { if (!placeQueued) { placeQueued = true; (root.requestAnimationFrame || setTimeout)(placeFlush); } }
  function placeWatch(m) {
    if (!placeRO && typeof ResizeObserver === "function") placeRO = new ResizeObserver(placeQueue);
    placeSet.add(m);
    if (placeRO) { placeRO.observe(m); if (m.firstElementChild) placeRO.observe(m.firstElementChild); } // the number's own width too (its text can change under the same meter)
    placeOne(m); // at once when it already has a width (a redraw keeps the old answer through the snapshot first)
    placeQueue();
    if (!placeWatch.fonts && root.document && root.document.fonts && root.document.fonts.ready) { placeWatch.fonts = true; root.document.fonts.ready.then(placeQueue); }
  }

  // ---- the six percentages: state from the RAW number on every paint (A5) ----
  // missing -> no bar, "-"; loss (< 0) -> signed red text, no fill; zero -> neutral, no fill (and the low marker: Zach ruled "keep it flagged"); a margin strictly under 12 % -> the warning fill with
  // high-contrast text; otherwise the margin / ROI fill. A ROI never takes the warning look (the desktop only reds a negative ROI = a loss).
  function stateOf(value, kind) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "missing";
    if (value < 0) return "loss";
    if (value === 0) return "zero";
    if (kind === "margin" && value < MARGIN_WARN) return "warning";
    return "normal";
  }
  // The low-margin marker: the app's own rule (buylist.js .margin-low) - a margin under 12 % (a loss and a true 0 % too: Zach's ruling "keep it flagged"),
  // or a negative ROI. Never for a missing value. No text of its own: the number's text is unchanged.
  function lowFlag(value, kind) {
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    return kind === "roi" ? value < 0 : value < MARGIN_WARN;
  }
  function lowMark(kind) {
    var m = el("i", "bl-low-mark");
    m.setAttribute("role", "img");
    m.setAttribute("aria-label", kind === "roi" ? "Negative ROI" : "Low margin");
    return m;
  }
  // key = "m30" | "m60" | "mrp" | "r30" | "r60" | "rrp"
  function pctCell(label, value, kind, asin, key) {
    var cell = el("span", "bl-pct-cell");
    cell.setAttribute("data-key", key);
    cell.appendChild(el("span", "bl-pct-label", label));
    var st = stateOf(value, kind);
    cell.setAttribute("data-v2-state", st);
    if (st === "missing") {
      var dash = el("span", "bl-pct-missing", "-");
      cell.appendChild(dash);
      return cell;
    }
    var m = el("span", "s-v2-meter" + (kind === "roi" ? " roi" : ""));
    m.appendChild(el("span", "", ""));
    var mm = getMeters();
    cell.appendChild(m);
    if (mm) {
      mm.paint(m, value, kind === "roi" ? 150 : 50, fmtPct(value));
      mm.remove(m); // the shared placement is off for these bars (see placeMeter above); the state it just wrote stays
      var s = snap && snap.get(asin + "|" + key);
      if (s && s.v === value) { // unchanged value: the old placement at once (state was just recomputed above, never copied)
        if (s.place) m.dataset.place = s.place;
        if (s.extent) m.style.setProperty("--extent", s.extent);
        if (s.size) m.style.setProperty("--label-size", s.size);
        if (s.tl) m.style.setProperty("--bl-tl", s.tl);
      }
      placeWatch(m);
    } else m.firstChild.textContent = fmtPct(value);
    if (lowFlag(value, kind)) cell.appendChild(lowMark(kind));
    cell.__v = value; // for snapshot()
    return cell;
  }

  // one element or a list of them (B-2983: only the cards about to be redrawn). Several calls before endSnapshot() add up.
  function snapshot(listEl) {
    var map = snap || new Map();
    var from = !listEl ? [] : listEl.nodeType ? [listEl] : listEl;
    for (var f = 0; f < from.length; f++) {
      if (from[f].nodeType !== 1) continue;
      var cells = from[f].querySelectorAll(".bl-pct-cell[data-key]");
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k], m = c.querySelector(".s-v2-meter");
        var line = c.closest(".line[data-asin]");
        if (!m || !line || typeof c.__v !== "number") continue;
        map.set(line.dataset.asin + "|" + c.getAttribute("data-key"), { v: c.__v, place: m.dataset.place || "", extent: m.style.getPropertyValue("--extent"), size: m.style.getPropertyValue("--label-size"), tl: m.style.getPropertyValue("--bl-tl") });
        placeSet["delete"](m); if (placeRO) { placeRO.unobserve(m); if (m.firstElementChild) placeRO.unobserve(m.firstElementChild); } // the old bars leave the observer (no leak on a full redraw)
      }
    }
    snap = map;
    return map;
  }
  function endSnapshot() { snap = null; }

  // ---- the dollars behind the percentages (A3) ----
  function sbTitle(i, key, kind) {
    var G = root.ShopperGlance;
    var per = i && i.sbPeriod;
    var label = key === "d60" ? "last 60 days" : "last 30 days";
    var dates = ctx.sbPeriods;
    if (G && typeof G.sbPeriodTitle === "function") return G.sbPeriodTitle(per ? per[key] : null, dates && dates[key], label, kind);
    return "";
  }
  var RP_WORDS = { margin: "Replen Pulse margin - current, at today's Buy Box price", roi: "Replen Pulse ROI - before refunds" };
  // kinds: "margin" (the card's three) | "all" (the sheet's six)
  function pctLines(i, kinds) {
    var wrap = el("div", "bl-pct-detail-lines");
    var rows = [["30d margin", sbTitle(i, "d30", "margin")], ["60d margin", sbTitle(i, "d60", "margin")], ["RP margin", RP_WORDS.margin]];
    if (kinds === "all") rows.push(["30d ROI", sbTitle(i, "d30", "roi")], ["60d ROI", sbTitle(i, "d60", "roi")], ["RP ROI", RP_WORDS.roi]);
    var vals = [[i && i.sb30MarginPct, "margin"], [i && i.sb60MarginPct, "margin"], [i && i.rpMarginPct, "margin"], [i && i.sb30RoiPct, "roi"], [i && i.sb60RoiPct, "roi"], [i && i.rpRoiPct, "roi"]];
    rows.forEach(function (r, n) {
      var p = el("p", "bl-pct-line");
      if (lowFlag(vals[n][0], vals[n][1])) p.appendChild(lowMark(vals[n][1]));
      p.appendChild(el("b", "", r[0] + ": "));
      p.appendChild(document.createTextNode(r[1]));
      wrap.appendChild(p);
    });
    return wrap;
  }

  // The card's margin bars: ONE button (>= 44 px) + the detail under it. onChange() lets the caller keep its own state (none needed: the Set is here).
  function pctBlock(i) {
    var asin = i.asin || "";
    var block = el("div", "bl-stats bl-meters");
    var btn = el("button", "ghost-btn bl-pct-btn"); // a quiet-level button (button-levels.css) drawn as the bars by buylist-v2.css
    btn.type = "button";
    btn.setAttribute("data-v2-figure", "");
    btn.appendChild(pctCell("30d", i.sb30MarginPct, "margin", asin, "m30"));
    btn.appendChild(pctCell("60d", i.sb60MarginPct, "margin", asin, "m60"));
    btn.appendChild(pctCell("RP", i.rpMarginPct, "margin", asin, "mrp"));
    var det = el("div", "bl-pct-detail");
    det.id = "blpct-" + asin;
    det.appendChild(pctLines(i, "margin"));
    var open = pctOpen.has(asin);
    det.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.setAttribute("aria-controls", det.id);
    btn.setAttribute("aria-label", "Margins 30 day, 60 day and Replen Pulse. Show the dollars behind them");
    btn.addEventListener("click", function () {
      var now = det.hidden; // hidden -> open
      det.hidden = !now;
      btn.setAttribute("aria-expanded", String(now));
      if (now) pctOpen.add(asin); else pctOpen["delete"](asin);
    });
    block.append(btn, det);
    return block;
  }

  // One ROI cell for the More sheet: .bl-stat with the same label / value markup as the other cells, the value is a bar
  function roiCell(i, key) {
    var map = { r30: ["30d ROI", i.sb30RoiPct], r60: ["60d ROI", i.sb60RoiPct], rrp: ["RP ROI", i.rpRoiPct] };
    var d = map[key];
    var c = el("div", "bl-stat bl-stat-meter");
    c.appendChild(el("span", "bs-label", d[0]));
    var pc = pctCell("", d[1], "roi", i.asin || "", key + "s"); // key + "s": its own snapshot slot (the card has no ROI bar)
    pc.querySelector(".bl-pct-label").hidden = true;
    var v = el("span", "bs-value");
    v.appendChild(pc);
    c.appendChild(v);
    return c;
  }

  // ---- A2: chips + the Why band ----
  function chip(cls, text, title) {
    var c = el("span", "bl-chip " + cls, text);
    c.setAttribute("data-v2-figure", "");
    if (title) c.title = title;
    return c;
  }
  function hasExtras(i) { return !!(i && (i.voc || i.flags || i.stuck || i.adjusted || i.concern)); }
  function chipsRow(i) {
    if (!hasExtras(i)) return null;
    var row = el("div", "bl-chips");
    row.setAttribute("role", "list");
    var n = 0;
    function add(c) { c.setAttribute("role", "listitem"); row.appendChild(c); n++; }
    if (i.concern) add(chip("bl-chip-concern", "\u26a0 Check", "Open Why for the reason"));
    if (i.voc) add(chip("bl-chip-voc bl-voc-" + (i.voc.cls || "none"), i.voc.label, i.voc.title));
    if (i.flags && Array.isArray(i.flags.badges)) i.flags.badges.forEach(function (b) { add(chip("bl-chip-flag bl-chip-flag-" + (b.kind || "x"), b.text, i.flags.title)); });
    if (i.stuck) add(chip("bl-chip-stuck", i.stuck.label, i.stuck.why));
    if (i.adjusted) add(chip(i.adjusted.kind === "past" ? "bl-chip-past" : "bl-chip-adjusted", i.adjusted.text, i.adjusted.why));
    return n ? row : null;
  }

  function stopLine(why) {
    // the desktop's "Click to stop adjusting ..." line cannot be used here (display-only chip, question Z-A): say where to do it
    var lines = String(why || "").split("\n").filter(function (l) { return !/^Click to stop adjusting/i.test(l.trim()); });
    return lines.join("\n");
  }
  function whyBand(i, id) {
    var band = el("div", "bl-why");
    band.id = id;
    var any = false;
    function part(cls, text, head) {
      if (!text) return;
      any = true;
      var p = el("p", "bl-why-part " + cls);
      if (head) p.appendChild(el("b", "bl-why-head", head + " "));
      p.appendChild(document.createTextNode(text));
      band.appendChild(p);
    }
    part("bl-why-concern", i.concern, "");
    if (i.stuck) part("bl-why-stuck", i.stuck.why, i.stuck.label + ".");
    if (i.adjusted) part("bl-why-adjusted", i.adjusted.kind === "past" ? i.adjusted.why : stopLine(i.adjusted.why) + "\nStop adjusting on the computer.", "");
    if (i.flags) { part("bl-why-flags", [i.flags.info, i.flags.title].filter(Boolean).join("\n"), ""); }
    if (i.voc) part("bl-why-voc", i.voc.title, "");
    part("bl-why-reason", i.rationale, "");
    part("bl-why-score", i.scoreReason, "");
    if (!any) band.appendChild(el("p", "bl-why-part bl-why-none", "No reason was recorded for this line."));
    return band;
  }
  function isWhyOpen(asin) { return whyOpen.has(asin); }
  function setWhyOpen(asin, on) { if (on) whyOpen.add(asin); else whyOpen["delete"](asin); }

  // The label's own text width against the room inside the button. (scrollWidth would also count the Retro pixel face's decorative ::before / ::after,
  // which stick out of the box on purpose - they are not text.)
  function labelFits(btn) {
    var cs = getComputedStyle(btn);
    var room = btn.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    var r = document.createRange();
    r.selectNodeContents(btn);
    var w = r.getBoundingClientRect().width;
    return w <= room + 0.5;
  }

  // ---- after the cards are in the page ----
  function fit(rootEl) {
    if (rootEl && !rootEl.nodeType) { for (var q = 0; q < rootEl.length; q++) fit(rootEl[q]); return; } // B-2983: only the redrawn cards
    var scope = rootEl || document;
    // chips: at most two lines; the rest become "+N" (a button >= 44 px that opens Why)
    var rows = scope.querySelectorAll(".bl-chips");
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var old = row.querySelector(".bl-more-chip");
      if (old) old.remove();
      var kids = Array.prototype.slice.call(row.querySelectorAll(".bl-chip"));
      kids.forEach(function (k) { k.hidden = false; });
      if (!kids.length || !row.getClientRects().length) continue;
      // B-2985: a line = the same middle, not the same top (the Prep Center box on line one is taller than a chip). The box counts as line one, it is never folded.
      var mid = function (k) { return Math.round(k.offsetTop + k.offsetHeight / 2); };
      var tops = [];
      [].concat(row.querySelector(".bl-pc-cell") || [], kids).forEach(function (k) { var t = mid(k); if (!tops.some(function (x) { return Math.abs(x - t) <= 4; })) tops.push(t); });
      tops.sort(function (a, b) { return a - b; });
      if (tops.length <= 2) continue;
      var limit = tops[1] + 4;
      var hidden = kids.filter(function (k) { return mid(k) > limit; });
      hidden.forEach(function (k) { k.hidden = true; });
      var more = el("button", "bl-more-chip");
      more.type = "button";
      more.setAttribute("data-more", String(hidden.length));
      more.setAttribute("aria-label", hidden.length + " more. Open Why");
      var plus = el("span", "bl-chip", "+" + hidden.length);
      plus.setAttribute("data-v2-figure", ""); // a live count: the body face whole
      more.appendChild(plus);
      more.addEventListener("click", function () {
        var line = more.closest(".line[data-asin]");
        var b = line && line.querySelector(".bl-why-btn");
        if (b && b.getAttribute("aria-expanded") !== "true") b.click();
      });
      row.appendChild(more);
      // the "+N" button itself may start a third line: take one more chip off
      var guard = 0;
      while (mid(more) > limit && guard++ < 6) {
        var vis = kids.filter(function (k) { return !k.hidden; });
        if (!vis.length) break;
        vis[vis.length - 1].hidden = true;
        more.setAttribute("data-more", String(+more.getAttribute("data-more") + 1));
        more.firstChild.textContent = "+" + more.getAttribute("data-more");
        more.setAttribute("aria-label", more.getAttribute("data-more") + " more. Open Why");
      }
    }
    // controls: a label that does not fit its button never clips - the controls take two rows
    var ctl = scope.querySelectorAll(".buy-controls");
    for (var c = 0; c < ctl.length; c++) {
      var box = ctl[c];
      box.classList.remove("bl-controls-2row");
      if (!box.getClientRects().length) continue;
      var btns = box.querySelectorAll(".bl-approve-btn, .bl-why-btn, .bl-set-btn");
      var clipped = false;
      for (var b2 = 0; b2 < btns.length; b2++) if (!labelFits(btns[b2])) clipped = true;
      if (clipped) box.classList.add("bl-controls-2row");
    }
  }

  // A list drawn while its tab is hidden has no layout yet: fit when it first gets one, and again when its width changes (a rotation, the keyboard)
  var watching = null, watchW = -1, fitFrame = 0;
  function watch(listEl) {
    if (watching === listEl || !listEl || typeof ResizeObserver !== "function") return;
    watching = listEl;
    new ResizeObserver(function () {
      var w = Math.round(listEl.getBoundingClientRect().width);
      if (w === watchW || !w) return;
      watchW = w;
      if (fitFrame) cancelAnimationFrame(fitFrame);
      fitFrame = requestAnimationFrame(function () { fitFrame = 0; fit(listEl); });
    }).observe(listEl);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fit(listEl); });
  }
  function setContext(c) { ctx = { sbPeriods: (c && c.sbPeriods) || null }; }
  function reset() { whyOpen.clear(); pctOpen.clear(); }

  root.ShopperBlCard = {
    pctBlock: pctBlock, pctLines: pctLines, roiCell: roiCell, chipsRow: chipsRow, whyBand: whyBand, fit: fit, watch: watch, snapshot: snapshot, endSnapshot: endSnapshot,
    isWhyOpen: isWhyOpen, setWhyOpen: setWhyOpen, setContext: setContext, stateOf: stateOf, lowFlag: lowFlag, labelFits: labelFits, reset: reset, hasExtras: hasExtras, MARGIN_WARN: MARGIN_WARN
  };
})();
