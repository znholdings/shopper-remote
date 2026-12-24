// remote/buylist-goal-view.js - B-2859 (V2 Stage 2, Buylist, phone). Classic script (self.ShopperBuylistGoal); DOM only, text nodes only.
// The goal card at the top of the phone's Buylist: a 128 px hero ("Left to approve" + the ring, the existing "Approved $X of $Y goal" line as the pill),
// a stats row (Daily goal / Month to date / Cushion) and the Breakdown fold (the nine chips the laptop shows). The numbers are the SAME model the
// laptop's goal area draws (ShopperGlance.buylistGoalModel / buylistPinMode, remote/dash-lib.js = lib/buylist-goal-model.js).
// No "Edit goal": the phone cannot set the goal (P-246). Nothing here writes anything.
//   paint(args)      args = { approved, goal, hasTarget, tpToday, sections: { list, past, oldMeat }, day, monthlyGoal, cushionLabel } | null (no list: the card hides)
//   bind(fn)         fn() -> the same args from the page's latest payload; a 2-second tick repaints when they change
// Pin (full): the hero sticks under the top edge (z 40). Compact (a short visual viewport - the keyboard is up, or a small window): the hero scrolls
// away and a 56 px one-line summary sticks instead; tapping it opens the hero pinned, tapping Hide (or Esc) closes it.
// The open state is memory only. The one stored thing is the existing shared fold buylist:breakdown (ShopperFold), closed by default.
(function () {
  "use strict";
  var root = typeof self !== "undefined" ? self : globalThis;
  var SVGNS = "http://www.w3.org/2000/svg";
  var PIN_BUDGET = 0.25; // phone: the pinned hero may take a quarter of the visible height (128 px is 15 % of 844; with the keyboard up at 480 it is 27 %: compact)
  var FOLD_KEY = "buylist:breakdown";

  var host = null, hero = null, line = null, panel = null, statsEl = null, bdBtn = null, bdBody = null, pill = null;
  var ringValue = null, ringSteps = null, ringPct = null, numEl = null, labelEl = null, lineText = null, lineRing = null;
  var last = null, lastKey = "", binder = null, mode = "full", pinOpen = false, ro = null, io = null, lineWanted = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function G() { return root.ShopperGlance || {}; }
  function usd(n) { return G().blMoneyText ? G().blMoneyText(n) : "$" + (Number(n) || 0).toFixed(2); }
  function figure(n) { n.setAttribute("data-v2-figure", ""); return n; }

  // "$4,320.22" -> whole "$4,320" + fraction ".22" (the fraction takes the number's smaller size)
  function setNumber(node, text) {
    node.textContent = "";
    node.style.setProperty("--bl-len", String(Math.max(String(text).length, 4))); // the CSS sizes the amount from its length and its column (never measured by script)
    var m = /^(-?\$[\d,]+)(\.\d+)?$/.exec(text);
    if (!m) { node.appendChild(document.createTextNode(text)); return; }
    node.appendChild(document.createTextNode(m[1]));
    if (m[2]) node.appendChild(el("span", "s-v2-fraction", m[2]));
  }

  function build() {
    host = document.getElementById("blGoalHost");
    if (!host || hero) return !!hero;
    hero = el("section", "bl-goal-hero");
    hero.id = "blGoalHero";
    hero.setAttribute("role", "group");
    hero.setAttribute("aria-label", "Today's goal");
    var copy = el("div", "bl-hero-copy");
    labelEl = el("span", "bl-hero-label s-v2-short-label", "Left to approve");
    numEl = figure(el("span", "bl-hero-num s-v2-number", "-"));
    copy.append(labelEl, numEl);
    pill = document.getElementById("buylistApproved"); // the existing line, moved in as the pill (its text is written by renderBuylist, unchanged)
    if (pill) { pill.classList.add("bl-hero-pill"); pill.setAttribute("data-v2-figure", ""); copy.appendChild(pill); }
    var wrap = el("div", "bl-ring-wrap");
    var svg = svgEl("svg", { "class": "s-v2-ring", viewBox: "0 0 128 128", role: "img", focusable: "false" });
    ringValue = svgEl("circle", { "class": "value", pathLength: "100", "stroke-dasharray": "0 100" });
    ringSteps = svgEl("circle", { "class": "steps", pathLength: "100" });
    svg.append(svgEl("circle", { "class": "track" }), ringValue, ringSteps);
    wrap.append(svg, figure(el("span", "bl-ring-pct", "")));
    ringPct = wrap.lastChild;
    hero.append(copy, wrap);
    var hide = el("button", "ghost-btn bl-hero-hide", "Hide goal \u25b4");
    hide.type = "button";
    hide.addEventListener("click", function () { setOpen(false); });
    hero.appendChild(hide);

    line = el("button", "ghost-btn bl-pin-line");
    line.id = "blPinLine";
    line.type = "button";
    line.hidden = true;
    line.setAttribute("aria-expanded", "false");
    line.setAttribute("aria-controls", "blGoalHero");
    lineRing = el("span", "bl-line-ring");
    lineText = figure(el("span", "bl-line-text"));
    line.append(lineRing, lineText, el("span", "bl-line-more", "Show goal \u25be"));
    line.addEventListener("click", function () { setOpen(true); });

    panel = el("section", "bl-goal-panel");
    panel.id = "blGoalPanel";
    panel.setAttribute("aria-label", "Daily goal, month to date and cushion");
    statsEl = el("div", "bl-goal-stats");
    bdBtn = el("button", "ghost-btn bl-breakdown-btn", "Breakdown");
    bdBtn.type = "button";
    bdBtn.setAttribute("aria-controls", "blBreakdown");
    bdBtn.addEventListener("click", function () {
      var F = root.ShopperFold;
      var open = !(F ? F.get(FOLD_KEY, false) : !bdBody.hidden);
      if (F) F.set(FOLD_KEY, open); else syncFold(open);
    });
    bdBody = el("div", "bl-breakdown");
    bdBody.id = "blBreakdown";
    bdBody.setAttribute("data-v2-figure", "");
    panel.append(statsEl, bdBtn, bdBody);
    host.append(hero, line, panel);
    syncFold(root.ShopperFold ? root.ShopperFold.get(FOLD_KEY, false) : false);
    if (root.ShopperFold && typeof root.ShopperFold.onChange === "function") root.ShopperFold.onChange(function () { syncFold(root.ShopperFold.get(FOLD_KEY, false)); });

    // pin mode + the one-line summary's visibility
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && pinOpen) setOpen(false); });
    if (typeof ResizeObserver === "function") { ro = new ResizeObserver(function () { remeasure(); }); ro.observe(hero); ro.observe(document.documentElement); }
    if (root.visualViewport) root.visualViewport.addEventListener("resize", function () { remeasure(); });
    root.addEventListener("resize", function () { remeasure(); });
    if (typeof IntersectionObserver === "function") {
      io = new IntersectionObserver(function (es) { lineWanted = !es[es.length - 1].isIntersecting; applyMode(); }, { threshold: 0 });
      io.observe(hero);
    }
    return true;
  }

  function syncFold(open) {
    if (!bdBtn) return;
    bdBody.hidden = !open;
    bdBtn.setAttribute("aria-expanded", String(!!open));
  }

  function setOpen(on) {
    pinOpen = !!on;
    applyMode();
    if (!on && line && !line.hidden) { try { line.focus({ preventScroll: true }); } catch (e) { /* none */ } }
  }

  // full | compact from the model (the SAME function the laptop uses), on the visible height
  // The pill under the big figure (R2): "Approved $1,212.00 of $4,320.00 goal" - amounts with thousands commas, never split - and the "· $3,108.00 left" part,
  // which only repeats the big figure, is shown only where it fits on the pill's own last line (fitPill).
  function paintPill(a, m, goal) {
    var approved = Number(a.approved) || 0;
    var leftC = Math.round((goal - approved) * 100) / 100;
    var tail = leftC > 0 ? usd(leftC) + " left" : leftC === 0 ? "goal met" : usd(-leftC) + " over goal";
    var note = a.tpToday ? " (with today's Target plans)" : "";
    pill.textContent = "";
    var main = el("span", "bl-pill-main");
    main.appendChild(document.createTextNode("Approved "));
    main.appendChild(el("span", "bl-pill-amt", usd(approved)));
    main.appendChild(document.createTextNode(" of "));
    // R3 (Codex ruling 3): the goal amount and the word "goal" are ONE unbreakable unit (a nowrap span: the text itself is unchanged), so "goal" never stands alone on a line
    var gu = el("span", "bl-pill-goal");
    gu.appendChild(el("span", "bl-pill-amt", usd(goal)));
    gu.appendChild(document.createTextNode(" goal"));
    main.appendChild(gu);
    pill.appendChild(main);
    pill.appendChild(el("span", "bl-pill-left", " \u00b7 " + tail + note));
  }
  function fitPill() {
    if (!pill) return;
    var lft = pill.querySelector(".bl-pill-left"), main = pill.querySelector(".bl-pill-main");
    if (!lft || !main) return;
    lft.hidden = false;
    if (!(pill.clientWidth > 0)) return;
    // shown only when the whole pill is one line (it only repeats the big figure)
    var mr = main.getClientRects(), lr = lft.getClientRects();
    if (!mr.length || !lr.length) return;
    var lastMain = mr[mr.length - 1], firstLeft = lr[0];
    if (lr.length > 1 || firstLeft.top > mr[0].top + 2 || lastMain.top > mr[0].top + 2) lft.hidden = true; // only when the whole pill is ONE line
  }
  // The compact line: a SHORT but COMPLETE label at every width ("Left to approve" -> "Left"; the " approved" word goes whole when it cannot fit) - never a cut word.
  function fitLine() {
    if (!line || line.hidden) return;
    var w = line.querySelector(".bl-line-left .bl-line-word"), sw = line.querySelector(".bl-line-sub .bl-line-word"), sub = line.querySelector(".bl-line-sub");
    if (w) { w.textContent = "Left to approve "; w.hidden = false; if (w.scrollWidth > w.clientWidth + 1) w.textContent = "Left"; }
    if (sw && sub && sw.getAttribute("data-full")) { sw.hidden = false; if (sub.scrollWidth > sub.clientWidth + 1 || sw.scrollWidth > sw.clientWidth + 1) sw.hidden = true; }
  }

  function remeasure() {
    if (!hero) return;
    fitStats(); // the stats may have been painted while the tab was hidden (no width): fit them as soon as there is a width
    var fn = G().buylistPinMode;
    var viewH = (root.visualViewport && root.visualViewport.height) || root.innerHeight || 0;
    var natural = 128; // the hero's own height; measured when it is laid out (it is, except while a compact line stands in for it)
    var h = hero.getBoundingClientRect().height;
    if (h > 40 && !pinOpen) natural = Math.max(natural, Math.round(h));
    mode = fn ? fn({ pinH: natural, headH: 0, viewH: viewH, budget: PIN_BUDGET }) : "full";
    applyMode();
    fitPill();
  }

  function applyMode() {
    if (!host || !hero) return;
    if (host.getAttribute("data-pin") !== mode) host.setAttribute("data-pin", mode);
    hero.setAttribute("data-open", pinOpen ? "1" : "0");
    var showLine = mode === "compact" && !pinOpen && lineWanted && !!(last && last.hasList);
    if (line.hidden !== !showLine) line.hidden = !showLine;
    line.setAttribute("aria-expanded", String(pinOpen));
    var h = 0;
    if (mode === "full") h = 128;
    else if (pinOpen) h = Math.round(hero.getBoundingClientRect().height) || 128;
    else if (showLine) h = 56;
    if (document.documentElement.style.getPropertyValue("--bl-pin-h") !== h + "px") document.documentElement.style.setProperty("--bl-pin-h", h + "px");
    fitLine();
  }

  function sectionTotals(a) { var s = a.sections || {}; return { list: Number(s.list) || 0, past: Number(s.past) || 0, oldMeat: Number(s.oldMeat) || 0 }; }

  function stat(label, valueNode, extra, cls) {
    var d = el("div", "s-stat" + (cls ? " " + cls : ""));
    d.append(el("div", "s-stat-label s-v2-short-label", label), valueNode);
    if (extra) d.append.apply(d, extra);
    return d;
  }

  function paintStats(a, m) {
    var day = a.day || {};
    var goalText = a.hasTarget || (Number(a.goal) > 0) ? usd(Number(a.goal)) : "-";
    var key = JSON.stringify([goalText, day.month, day.cushion, a.monthlyGoal, m.monthPct, m.monthFill]);
    if (key === statsKey && statsEl.firstChild) return; // B-2983: an Approve changes none of the three
    statsKey = key;
    statsEl.textContent = "";
    statsEl.appendChild(stat("Daily goal", figure(el("div", "s-stat-value", goalText))));
    var month = Number(day.month);
    var mExtra = null;
    var mg = Number(a.monthlyGoal);
    if (m.monthPct != null && mg > 0) {
      var bar = el("div", "bl-goal-bar"), fill = el("div", "bl-goal-fill");
      fill.style.width = Math.round(m.monthFill * 100) + "%";
      bar.appendChild(fill);
      mExtra = [bar, figure(el("div", "s-stat-sub bl-goal-sub", m.monthPct + "% of " + usd(mg)))];
    }
    statsEl.appendChild(stat("Month to date", figure(el("div", "s-stat-value", Number.isFinite(month) ? usd(month) : "-")), mExtra));
    var cu = Number(day.cushion);
    var cuNode = figure(el("div", "s-stat-value spend-chip-cushion-" + (cu >= 0 ? "positive" : "negative"), Number.isFinite(cu) ? usd(cu) : "-"));
    statsEl.appendChild(stat("Cushion", cuNode));
  }

  function chip(label, value, cls) {
    var d = el("div", "bl-bd-chip" + (cls ? " " + cls : ""));
    d.append(el("span", "bl-bd-label", label), el("span", "bl-bd-value", value));
    return d;
  }
  function paintBreakdown(a) {
    var day = a.day || {}, t = sectionTotals(a);
    var n = function (v) { return Number.isFinite(Number(v)) && v !== null && v !== "" ? usd(Number(v)) : "-"; };
    var cu = Number(day.cushion);
    var groups = [
      ["Overall", [["Monthly goal", n(a.monthlyGoal)], ["Month spend", n(day.month)], ["Month minimum", n(day.monthMinimum)]]],
      ["Today's Numbers", [["Current Cushion", n(day.cushion), Number.isFinite(cu) ? (cu >= 0 ? "spend-chip-cushion-positive" : "spend-chip-cushion-negative") : ""],
        [a.cushionLabel ? "Cushion Target (" + a.cushionLabel + ")" : "Cushion Target", n(day.cushionTarget)], ["Spend Needed", n(a.goal)]]],
      ["Buylist", [["Adjusted list", usd(t.list)], ["Past 3\u00d7 goal", usd(t.past)], ["Old Meat", usd(t.oldMeat)]]],
    ];
    bdBody.textContent = "";
    groups.forEach(function (g) {
      var box = el("div", "bl-bd-group");
      box.appendChild(el("div", "spend-group-title", g[0]));
      var row = el("div", "bl-bd-row spend-group-row");
      g[1].forEach(function (c) { row.appendChild(chip(c[0], c[1], c[2])); });
      box.appendChild(row);
      bdBody.appendChild(box);
    });
  }

  // measured pairs: when a figure does not fit its third of the row, the three stats stack as rows (label left, figure right) - never a clipped or wrapped number
  var statsKey = "", fitKey = "";
  function fitStats() {
    if (!statsEl) return;
    // B-2983: the same figures at the same width keep the answer (every measure here makes the browser lay the page out again)
    var k = [statsKey, statsEl.clientWidth, document.documentElement.getAttribute("data-theme"), document.fonts ? document.fonts.status : ""].join("|");
    if (k === fitKey && statsEl.clientWidth > 0) return;
    fitKey = k;
    var was = statsEl.getAttribute("data-stack");
    statsEl.removeAttribute("data-stack");
    if (!(statsEl.clientWidth > 0)) return; // not laid out yet (the tab is hidden): remeasure() asks again when it shows
    // R3 (Opus): judge the labels in the face the theme draws them in (Retro: the pixel face). A label the Starlight helper sent to the body face in the
    // OTHER layout would otherwise fit the three columns and keep them (Retro then settled either way, by timing). The mark is lifted for the measure
    // and put back at once (a class change does not wake the helper); when the layout changes, the helper judges the stats again in the new one.
    var marked = Array.prototype.slice.call(statsEl.querySelectorAll(".s-sl-body"));
    marked.forEach(function (m) { m.classList.remove("s-sl-body"); });
    var vals = statsEl.querySelectorAll(".s-stat-value, .s-stat-sub, .s-stat-label"); // a clipped label counts as "does not fit" too
    for (var i = 0; i < vals.length; i++) {
      if (vals[i].scrollWidth > vals[i].clientWidth + 1) { statsEl.setAttribute("data-stack", "1"); break; }
    }
    marked.forEach(function (m) { m.classList.add("s-sl-body"); });
    if (statsEl.getAttribute("data-stack") !== was && marked.length && root.ShopperStarlight && typeof root.ShopperStarlight.scan === "function") root.ShopperStarlight.scan(host);
  }

  // R2 (the phone's blank space): the + Add ASIN host moves out of the steps strip into the Approve row's own wrapper (once; the strip only redraws its own list). Then the face helper judges
  // Approve Adjusted + Add ASIN as one row, and the steps' date label no longer sends the Add ASIN button (and, through its row, Approve) to the body face.
  function placeAdd() {
    var h = document.querySelector("#buyTabsHostBuylist .buy-add-host"), c = document.querySelector("#buylistPane > .controls");
    if (h && c && h.parentNode !== c) c.appendChild(h);
    // R3 (Codex ruling 1): the enabled Approve Adjusted is the page's filled action - the app's registered primary level (button-levels), the same class the card's Approve uses. Its click handler,
    // its confirm question and its command are untouched (they are bound to the element, not to the class); V2 off never runs this, so it keeps secondary-btn.
    var ap = document.getElementById("approveAllBtn");
    if (ap && !ap.classList.contains("primary-btn")) { ap.classList.remove("secondary-btn"); ap.classList.add("primary-btn"); }
  }
  function paint(a) {
    if (!build()) return;
    placeAdd();
    if (!a) { last = null; lastKey = ""; host.hidden = true; applyMode(); return; }
    host.hidden = false;
    last = a;
    last.hasList = true;
    var gm = G().buylistGoalModel;
    var goal = a.hasTarget ? Number(a.goal) : NaN;
    var m = gm ? gm({ approved: Number(a.approved) || 0, goal: goal, monthSpend: Number((a.day || {}).month), monthlyGoal: Number(a.monthlyGoal), cushion: Number((a.day || {}).cushion), fmt: usd }) : { state: "none", left: null, pct: null, ringFill: 0, monthPct: null, monthFill: 0 };
    hero.setAttribute("data-state", m.state);
    labelEl.textContent = "Left to approve";
    if (m.state === "none") setNumber(numEl, "-");
    else setNumber(numEl, usd(m.left));
    if (pill && !pill.textContent) pill.textContent = "No spend target for this run";
    else if (pill && m.state !== "none") paintPill(a, m, goal);
    else if (pill && a.hasList !== false && /^Approved:/.test(pill.textContent)) pill.textContent = "Approved: " + usd(Number(a.approved) || 0) + (a.tpToday ? " (with today's Target plans)" : "");
    var pct = m.state === "none" ? null : m.pct;
    ringValue.setAttribute("stroke-dasharray", (m.state === "none" ? 0 : Math.round(m.ringFill * 1000) / 10) + " 100");
    ringPct.textContent = pct == null ? "" : pct + "%";
    var svg = ringValue.ownerSVGElement;
    svg.setAttribute("aria-label", pct == null ? "No spend target for this run" : pct + "% of today's goal approved");
    // the one-line summary (compact mode)
    lineText.textContent = "";
    // each line is a WORD part (may shorten with "...") and an AMOUNT part (never cut, never split): a narrow phone shortens the words only
    var left = el("b", "bl-line-left");
    left.appendChild(el("span", "bl-line-word", "Left to approve "));
    left.appendChild(el("span", "bl-line-amt", m.state === "none" ? "-" : usd(m.left)));
    lineText.appendChild(left);
    var sub = el("span", "bl-line-sub");
    if (m.state === "none") sub.appendChild(el("span", "bl-line-word", "No spend target for this run"));
    else { sub.appendChild(el("span", "bl-line-amt", usd(Number(a.approved) || 0) + " / " + usd(goal))); var aw = el("span", "bl-line-word", " approved"); aw.setAttribute("data-full", "1"); sub.appendChild(aw); }
    lineText.appendChild(sub);
    lineRing.style.setProperty("--p", (m.state === "none" ? 0 : Math.round(m.ringFill * 100)) + "%");
    lineRing.setAttribute("aria-hidden", "true");
    lineRing.textContent = "";
    paintStats(a, m);
    paintBreakdown(a);
    lastKey = JSON.stringify([a.approved, a.goal, a.hasTarget, a.day, a.monthlyGoal, a.sections, a.cushionLabel, pill ? pill.textContent : ""]);
    syncFold(root.ShopperFold ? root.ShopperFold.get(FOLD_KEY, false) : (bdBody && !bdBody.hidden));
    remeasure(); // fits the stats and the pill too; the labels are re-judged by the Starlight helper (the goal card is one data-sl-unit)
  }

  // the 2-second tick: the day numbers (cushion, month) move with the payload without the list changing
  function bind(fn) {
    binder = fn;
    if (typeof setInterval === "function") setInterval(function () {
      if (!binder || !hero || host.hidden) return;
      var pane = document.getElementById("buylistPane");
      if (pane && pane.hidden) return;
      var a;
      try { a = binder(); } catch (e) { return; }
      if (!a) return;
      var key = JSON.stringify([a.approved, a.goal, a.hasTarget, a.day, a.monthlyGoal, a.sections, a.cushionLabel, pill ? pill.textContent : ""]);
      if (key !== lastKey) paint(a);
    }, 2000);
  }

  root.ShopperBuylistGoal = { paint: paint, bind: bind, remeasure: remeasure, PIN_BUDGET: PIN_BUDGET, FOLD_KEY: FOLD_KEY, _state: function () { return { mode: mode, open: pinOpen }; } };
})();
