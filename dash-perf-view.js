// remote/dash-perf-view.js - B-2845 (V2 Stage 2, Dashboard, phone): the "Business performance" block, the Stock mix bar and the
// Do next row icons. Classic script (self.ShopperDashPerf); DOM only - every figure comes from self.ShopperGlance.perfCards /
// stockMix / doNextIconOf (remote/dash-lib.js). Text nodes only, no innerHTML except the fixed icon path markup from the bundle.
//   render(host, cards, { goTo })  Yesterday card + This Month (tap-to-open row) into host; stockMix(node, mix); icon(name)
// The This Month open state lives in memory only (phone folds start closed, B-2658): a redraw keeps it, a reload closes it.
(function () {
  "use strict";
  var root = typeof self !== "undefined" ? self : globalThis;
  var SVGNS = "http://www.w3.org/2000/svg";
  var mtdOpen = false;
  var meters = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  // Row / tile icon: span.gl-icon > svg (24 box, line + the stepped Starlight variant where the bundle has one; CSS shows one of them).
  function icon(name, sev) {
    var G = root.ShopperGlance || {};
    var paths = G.DO_NEXT_ICON_PATHS || {}, pixel = G.DO_NEXT_ICON_PIXEL || {};
    var span = el("span", "gl-icon");
    if (sev) span.setAttribute("data-sev", sev);
    span.setAttribute("aria-hidden", "true");
    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    function group(cls, markup) {
      var g = document.createElementNS(SVGNS, "g");
      g.setAttribute("class", cls);
      var tmp = document.createElementNS(SVGNS, "svg");
      tmp.innerHTML = markup; // fixed path markup from lib/do-next-areas.js (no live text)
      while (tmp.firstChild) g.appendChild(tmp.firstChild);
      svg.appendChild(g);
    }
    if (paths[name]) group("ic-line", paths[name]);
    if (pixel[name]) group("ic-pixel", pixel[name]);
    span.appendChild(svg);
    return span;
  }

  // The margin meter: ShopperMeter.paint owns the state (data-sign / data-missing / data-over) from the RAW number on every call.
  function paintMargin(m, card) {
    var points = card.marginPoints == null ? NaN : Number(card.marginPoints);
    var wrap = el("div", "s-v2-meter dash-margin-meter");
    var span = el("span", "", card.marginText);
    wrap.appendChild(span);
    if (m && typeof m.paint === "function") {
      m.paint(wrap, points, 50, card.marginText);
      if (!Number.isFinite(points)) span.textContent = card.marginText; // "-" as the card says it (paint writes the long dash)
    }
    return wrap;
  }

  function figure(cls, text) {
    var n = el("span", cls, text);
    n.setAttribute("data-v2-figure", "");
    return n;
  }

  // B-2968: the comparison (same words, figures and shapes as the laptop: ShopperGlance.compareShapes). The difference and the chart sit in the hero; the dates,
  // the "raw profit" line and the spend line under it. Hidden = one reason line, nothing else.
  function svgEl(tag, attrs, title) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    if (title) { var t = document.createElementNS(SVGNS, "title"); t.textContent = title; n.appendChild(t); }
    return n;
  }
  function compareChart(G, c) {
    var s = G.compareShapes(c), box = G.COMPARE_BOX;
    var svg = svgEl("svg", { "class": "dash-compare-chart", viewBox: "0 0 " + box.w + " " + box.h, preserveAspectRatio: "none", role: "img", "aria-label": c.aria });
    if (s.bars) {
      s.bars.forEach(function (b) {
        var r = svgEl("rect", { "class": "dcc-bar", x: b.x, y: b.y, width: b.w, height: b.h }, b.title);
        if (b.current) r.setAttribute("data-current", "");
        svg.appendChild(r);
      });
      svg.appendChild(svgEl("line", { "class": "dcc-mean", x1: 0, x2: box.w, y1: s.mean, y2: s.mean }));
    } else {
      svg.appendChild(svgEl("polyline", { "class": "dcc-prior", points: s.prior }));
      svg.appendChild(svgEl("polyline", { "class": "dcc-line", points: s.current }));
      svg.appendChild(svgEl("line", { "class": "dcc-dot", x1: s.dot.x, x2: s.dot.x, y1: s.dot.y, y2: s.dot.y }));
    }
    return svg;
  }
  function renderCompare(hero, slot, c, onReadSpend) {
    var G = root.ShopperGlance || {};
    if (!c || !G.compareShapes) return;
    slot.hidden = false;
    if (!c.show) { slot.appendChild(figure("dash-compare-off", "Comparison hidden: " + c.reason)); return; }
    var diff = el("div", "dash-compare-diff");
    diff.setAttribute("data-v2-figure", "");
    diff.dataset.dir = c.diff > 0 ? "gain" : c.diff < 0 ? "loss" : "zero";
    diff.appendChild(el("span", "dcd-what", "Net profit change"));
    diff.appendChild(el("b", "dcd-amount", c.diffText));
    diff.appendChild(figure("dcd-vs", c.vsText.replace(/avg\.$/, "average")));
    if (c.daysText) diff.appendChild(figure("dcd-vs", c.daysText));
    hero.appendChild(diff);
    hero.appendChild(compareChart(G, c));
    var axis = el("div", "dash-compare-axis");
    axis.dataset.kind = c.kind;
    axis.setAttribute("aria-hidden", "true"); // the chart's own label says every date
    c.axis.forEach(function (t) { axis.appendChild(figure("", t)); });
    slot.appendChild(axis);
    slot.appendChild(el("p", "dash-compare-label", G.COMPARE_LABEL));
    var spend = el("p", "dash-compare-spend", c.spendText);
    spend.setAttribute("data-v2-figure", "");
    if (!c.spendKnown && onReadSpend) {
      var b = el("button", "dash-compare-read link-btn", "Read spend");
      b.type = "button";
      b.addEventListener("click", function (e) { e.stopPropagation(); onReadSpend(); }); // the card itself opens Cash Flow; the command shows its own progress
      spend.appendChild(b);
    }
    slot.appendChild(spend);
  }

  function cardNode(card, m, goTo, onReadSpend) {
    var art = el("article", "dash-perf-card" + (card.mtd ? " dash-perf-mtd" : ""));
    art.dataset.card = card.id;
    art.setAttribute("role", "button");
    art.setAttribute("tabindex", "0");
    art.setAttribute("aria-label", card.title + " - open Cash Flow");
    var go = function () { try { goTo(card.target || "cashflow"); } catch (e) { /* no tab */ } };
    art.addEventListener("click", function (e) { if (!e.defaultPrevented) go(); });
    art.addEventListener("keydown", function (e) {
      if (e.target !== art) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
    var hero = el("div", "dash-hero s-v2-hero");
    hero.setAttribute("data-face", card.mtd ? "mtd" : "profit");
    var head = el("div", "dash-hero-head");
    head.appendChild(el("span", "dash-hero-title s-v2-short-label", card.title));
    head.appendChild(figure("dash-hero-date", card.dateText));
    hero.appendChild(head);
    var row = el("div", "dash-hero-row");
    if (card.heroes) {
      // B-2860: Sales and Est. payout, equal size, Sales first: label left / amount right, one line each (the amount drops below its label only when a line cannot hold both)
      // R2: each figure reserves the width of every amount and label of its box (hidden copy via data-ghost, one line each), so the two figures of a box always take the same form
      var gNum = [], gLab = [];
      for (var g = 0; g < card.heroes.length; g++) { if (gNum.indexOf(card.heroes[g].whole) < 0) gNum.push(card.heroes[g].whole); if (gLab.indexOf(card.heroes[g].label) < 0) gLab.push(card.heroes[g].label); }
      gNum = gNum.join("\n"); gLab = gLab.join("\n");
      for (var h = 0; h < card.heroes.length; h++) {
        var hv = card.heroes[h];
        var fig = el("div", "dash-hero-fig");
        fig.setAttribute("data-fig", hv.key);
        var num = el("div", "dash-hero-num s-v2-number");
        num.setAttribute("data-v2-figure", "");
        num.setAttribute("data-ghost", gNum);
        num.appendChild(el("span", "dash-whole", hv.whole));
        if (hv.fraction) num.appendChild(el("span", "dash-frac s-v2-fraction", hv.fraction));
        var lab = el("span", "dash-hero-label", hv.label);
        lab.setAttribute("data-ghost", gLab);
        fig.appendChild(lab);
        fig.appendChild(num);
        row.appendChild(fig);
      }
    } else {
      var un = el("div", "dash-hero-num s-v2-number dash-unread"); // one dash, not two
      un.setAttribute("data-v2-figure", "");
      un.appendChild(el("span", "dash-whole", "-"));
      row.appendChild(un);
    }
    hero.appendChild(row);
    if (card.note) hero.appendChild(el("p", "dash-hero-note", card.note));
    art.appendChild(hero);
    var cmp = el("div", "dash-compare");
    cmp.hidden = true;
    if (card.heroes) renderCompare(hero, cmp, card.compare, onReadSpend); // B-2968 (an unread card already says why)
    art.appendChild(cmp);
    var mrow = el("div", "dash-margin-row");
    mrow.appendChild(el("span", "dash-margin-label", "Margin"));
    mrow.appendChild(paintMargin(m, card));
    art.appendChild(mrow);
    var rows = el("dl", "dash-rows");
    for (var i = 0; i < card.rows.length; i++) {
      var r = card.rows[i];
      var pair = el("div", "dash-row");
      pair.dataset.row = r.label;
      pair.appendChild(el("dt", "", r.label));
      var dd = el("dd", "");
      dd.appendChild(figure("dash-row-value", r.value));
      pair.appendChild(dd);
      rows.appendChild(pair);
    }
    art.appendChild(rows);
    return art;
  }

  // R2: metrics in pairs (reading order; B-2860: five - the last stands alone); a pair whose label + value do not fit its half (measured, not guessed) takes the full width.
  function fitCard(card) {
    if (!card.parentElement || card.parentElement.clientWidth <= 0) return; // the Dashboard tab is not showing: measured again when it is (ResizeObserver below)
    var wasHidden = card.hidden;
    if (wasHidden) card.hidden = false; // measured without painting
    var rows = Array.prototype.slice.call(card.querySelectorAll(".dash-row"));
    rows.forEach(function (r) { r.removeAttribute("data-wide"); });
    for (var p = 0; p < rows.length; p += 2) {
      var pair = rows.slice(p, p + 2);
      var bad = pair.some(function (r) { var a = r.querySelector("dt"), b = r.querySelector("dd"); return a.getBoundingClientRect().width + b.getBoundingClientRect().width + 9 > r.getBoundingClientRect().width; });
      if (bad) pair.forEach(function (r) { r.setAttribute("data-wide", ""); });
    }
    if (rows.length % 2 === 1) rows[rows.length - 1].setAttribute("data-wide", ""); // B-2860: five metrics - the last one stands alone on a full-width line
    if (wasHidden) card.hidden = true;
  }
  function fitAll() { var cs = document.querySelectorAll("#perfCardsPhone .dash-perf-card"); for (var i = 0; i < cs.length; i++) fitCard(cs[i]); }
  var fitQueued = false;
  function queueFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(function () { fitQueued = false; fitAll(); }); }
  if (typeof window !== "undefined") {
    window.addEventListener("resize", queueFit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(queueFit);
    new MutationObserver(queueFit).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  function render(host, cards, opts) {
    if (!host) return;
    opts = opts || {};
    var goTo = opts.goTo || (typeof root.glGo === "function" ? root.glGo : (typeof glGo === "function" ? glGo : function () {})); // eslint-disable-line no-undef
    if (meters && meters.dispose) { try { meters.dispose(); } catch (e) { /* already closed */ } }
    meters = root.ShopperMeter && root.ShopperMeter.makeMeters ? root.ShopperMeter.makeMeters() : null;
    host.textContent = "";
    if (!host.__fitRO && typeof ResizeObserver === "function") { host.__fitRO = new ResizeObserver(queueFit); host.__fitRO.observe(host); }
    var list = Array.isArray(cards) ? cards : [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c.mtd) { host.appendChild(cardNode(c, meters, goTo, opts.onReadSpend)); continue; }
      var toggle = el("button", "dash-mtd-toggle");
      toggle.type = "button";
      toggle.dataset.card = c.id;
      toggle.setAttribute("aria-expanded", String(mtdOpen));
      var body = cardNode(c, meters, goTo, opts.onReadSpend);
      body.hidden = !mtdOpen;
      body.classList.add("dash-mtd-body");
      toggle.appendChild(el("span", "dash-mtd-title s-v2-short-label", c.title));
      // B-2860: the folded line shows both headline numbers - two short lines, "Sales $..." and "Est. payout $..."
      var vals = el("span", "dash-mtd-values");
      if (c.heroes) {
        for (var q = 0; q < c.heroes.length; q++) {
          vals.appendChild(el("span", "dash-mtd-key", c.heroes[q].label));
          vals.appendChild(figure("dash-mtd-value", c.heroes[q].text));
        }
      } else {
        vals.setAttribute("data-unread", ""); // not read yet: one dash, not two
        vals.appendChild(figure("dash-mtd-value", "-"));
      }
      toggle.appendChild(vals);
      var caret = el("span", "dash-mtd-caret", "▾");
      caret.setAttribute("aria-hidden", "true");
      toggle.appendChild(caret);
      toggle.setAttribute("aria-label", c.title + (c.heroes ? ", " + c.heroes.map(function (x) { return x.label.toLowerCase() + " " + x.text; }).join(", ") : ""));
      toggle.addEventListener("click", function (ev) {
        ev.stopPropagation();
        mtdOpen = !mtdOpen;
        toggle.setAttribute("aria-expanded", String(mtdOpen));
        body.hidden = !mtdOpen;
        if (meters && meters.refresh) meters.refresh();
      });
      host.appendChild(toggle);
      host.appendChild(body);
    }
    fitAll();
    if (root.ShopperStarlight && root.ShopperStarlight.scan) root.ShopperStarlight.scan(host);
  }

  // Stock mix bar after a tile's .gl-split: div.gl-mix[role=img] > i[data-k] (flex-grow = share).
  function stockMix(node, mix) {
    if (!node || !Array.isArray(mix) || !mix.length) return null;
    var bar = el("div", "gl-mix");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", mix.map(function (m) { return m.label + " " + Math.round(m.share * 100) + "%"; }).join(", "));
    for (var i = 0; i < mix.length; i++) {
      var seg = document.createElement("i");
      seg.setAttribute("data-k", mix[i].key);
      seg.style.flexGrow = String(mix[i].share);
      bar.appendChild(seg);
    }
    node.appendChild(bar);
    return bar;
  }

  root.ShopperDashPerf = { render: render, stockMix: stockMix, icon: icon };
})();
