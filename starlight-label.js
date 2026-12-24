// lib/starlight-label.js - B-2796 (V2 Stage 1, V-0 5.5 + appendix G, after Codex's S6 ruling).
// Classic script (self.ShopperStarlight); remote/starlight-label.js is a byte copy (the phone publishes top-level remote/ files only).
//   ShopperStarlight.GLYPHS      the characters the Shopper Starlight font draws (upper case; lower case maps to the same glyphs)
//   ShopperStarlight.canUse(t)   true when the WHOLE label text may stay in the pixel face (glyphs, and no money / percent / ID / measured shape)
//   ShopperStarlight.scan(root)  Retro + data-v2 only: a short pixel label that cannot or does not fit takes the body face by getting ONE class, .s-sl-body
//   ShopperStarlight.start(doc)  idempotent; waits for the font; re-runs (at most once per 300 ms) on mutations, theme change and width change
// S6: a digit alone never sends a label to the body face ("30 days" may stay pixel). Live numbers are tagged by the PAGE with data-v2-figure
// (on the label, an ancestor, or a non-badge descendant); text never decides "live" on its own. Badges and icons are not part of the judged text.
// scan() writes ONLY the class: no text, no aria-label, no title is touched, so accessible names are unchanged.
(function () {
  "use strict";
  var root = typeof self !== "undefined" ? self : globalThis;

  var GLYPHS = " !$%&+,-./0123456789:>?ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  var BADGES = ".s-nav-badge, .pn-badge, .s-v2-badge, .pp-tab-count, .dash-count, .count-tag, .s-pill, :is(h1, h2, h3, h4, summary, button, [role=tab]) > .count";
  var ICONS = "svg, img, [aria-hidden=\"true\"], .s-tb-caret, .s-icon, .pn-chev, .pn-gicon";
  var CARETS = /[\u25B4\u25B2\u25BE\u25BC\u25B8\u25B6\u25C2\u25C0\u24D8]/g;  // a disclosure triangle (Columns ▾) or an info button's ⓘ (B-2977) is an icon, not part of the label
  // A label is the WHOLE element a piece of pixel text belongs to: the nearest of these (when it is in the pixel face too), else the text's own element.
  var CANDIDATES = "h1, h2, h3, h4, button, a, label, summary, [role=tab], .s-tab, .s-pagetab, .pp-tab, .cfm-tab, .s-nav-label, .s-nav-sublink, .s-nav-word, .s-tb-title, .s-tb-context, .s-v2-short-label, .pn-group-label, .pn-flabel, .pn-drawer .tab-label";
  var STRIP = "[role=tablist], .s-pagetabs, .pp-tabs, .cfm-tabs, .buy-tabbar";
  // One face per button row: the controls a row is made of, and the containers that are a row by name (else: the nearest ancestor, up to 3 levels, that holds another control).
  var CONTROLS = "button, summary, [role=tab], [role=button], .s-btn, .s-tab, .s-pagetab, .pp-tab, .cfm-tab";
  var ROWS = STRIP + ", [role=toolbar], .s-tb-actions, .s-pagebar";
  var MARK = "s-sl-body";
  var UNIT = "data-sl-unit"; // B-2983: a page marks a self-contained piece (one Buylist line, the goal card, the toast): a change inside it re-judges that piece only, not the whole page
  var FACE = /^\s*["']?Shopper Starlight/i;
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, TEXTAREA: 1, OPTION: 1, SELECT: 1 };

  // Appendix G rules 2-4 (rule 1 is the glyph test).
  var REJECT = [
    /[$%]/,                                                        // money, percentage
    /\bB0[0-9A-Z]{8}\b/, /\b\d{9}[\dX]\b/, /\bX0[0-9A-Z]{8}\b/,    // ASIN, book ASIN, FNSKU
    /\b\d{3}-\d{7}-\d{7}\b/, /\b1Z[0-9A-Z]{16}\b/,                 // Amazon order, UPS
    /\bFBA[0-9A-Z]{6,}\b/, /\d{5,}/,                               // FBA shipment, any 5+ digit run
    /\b(?=[0-9A-Z]*\d)(?=[0-9A-Z]*[A-Z])[0-9A-Z]{6,}\b/,           // mixed SKU-like token
    /\d\.\d/, /\d,\d{3}/, /\d\s*\/\s*\d/, /\d:\d{2}/                // decimal, thousands, ratio / date, time
  ];

  function canUse(text) {
    var t = String(text == null ? "" : text).replace(/\s+/g, " ").trim().toUpperCase();
    for (var i = 0; i < t.length; i++) if (GLYPHS.indexOf(t.charAt(i)) < 0) return false;
    for (var j = 0; j < REJECT.length; j++) if (REJECT[j].test(t)) return false;
    return true;
  }

  // The text the decision uses: the label's text without its badges, icons and disclosure carets.
  function labelText(el) {
    var c = el.cloneNode(true);
    var drop = c.querySelectorAll(BADGES + ", " + ICONS);
    for (var i = 0; i < drop.length; i++) if (drop[i].parentNode) drop[i].parentNode.removeChild(drop[i]);
    var t = String(c.textContent || "").replace(CARETS, " ");
    // B-2977: in a page title the "·" of "Settings · Buying" only separates two names (like the path's "›"), so it does not decide the face
    return el.nodeName === "H1" ? t.replace(/\u00B7/g, " ") : t;
  }

  function inBadge(node, label) {
    for (var n = node; n && n !== label; n = n.parentNode) if (n.nodeType === 1 && n.matches(BADGES)) return true;
    return false;
  }
  // [data-v2-figure] on the label, on an ancestor, or on a non-badge descendant.
  function tagged(el) {
    if (el.closest("[data-v2-figure]")) return true;
    var inner = el.querySelectorAll("[data-v2-figure]");
    for (var i = 0; i < inner.length; i++) if (!inBadge(inner[i], el)) return true;
    return false;
  }

  function lineHeightOf(cs) {
    var lh = parseFloat(cs.lineHeight);
    return lh > 0 ? lh : (parseFloat(cs.fontSize) || 16) * 1.25;
  }
  // Fit: scrollWidth > clientWidth + 1, or more than two lines. Inline labels are measured against their nearest block ancestor.
  function misfits(el, cs) {
    if (cs.display === "inline") {
      var rects = el.getClientRects();
      if (rects.length > 2) return true;
      var p = el.parentElement;
      while (p && root.getComputedStyle(p).display === "inline") p = p.parentElement;
      if (!p || !rects.length) return false;
      if (p.clientWidth <= 0) return false;
      for (var i = 0; i < rects.length; i++) if (rects[i].width > p.clientWidth + 1) return true;
      return false;
    }
    if (el.scrollWidth > el.clientWidth + 1) {
      // a decorative layer (the Retro stepped button's ink step sits 2 px outside the box) also widens scrollWidth: the TEXT must overflow too
      var rg = el.ownerDocument.createRange(); rg.selectNodeContents(el);
      var avail = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      if (rg.getBoundingClientRect().width > avail + 1) return true;
    }
    var h = el.getBoundingClientRect().height;
    return h > 0 && Math.round(h / lineHeightOf(cs)) > 2;
  }

  function retroOn(doc) {
    var h = doc.documentElement;
    return !!h && h.hasAttribute("data-v2") && h.getAttribute("data-theme") === "retro";
  }

  // The row a control belongs to: a named row, else the nearest ancestor (3 levels at most) that holds another visible control.
  function rowOf(ctl) {
    var named = ctl.parentElement && ctl.parentElement.closest(ROWS);
    if (named) return named;
    var g = ctl.parentElement;
    for (var i = 0; g && i < 3; i++, g = g.parentElement) {
      if (g.nodeName === "BODY") return null;
      var n = 0, all = g.querySelectorAll(CONTROLS);
      for (var k = 0; k < all.length && n < 2; k++) if (all[k].getClientRects().length) n++;   // a closed menu's hidden items do not make a row
      if (n > 1) return g;
    }
    return null;
  }
  // Peers: labels of the same kind (tag + class list) side by side and on screen - the card titles of one row of cards, the folds of one page.
  function peerKey(el) { return el.nodeName + "." + String(el.className || "").trim().split(/\s+/).sort().join("."); }
  // memo (one per scan): ancestor -> key -> its visible labels of that kind, so a long list of failing peers costs one pass per ancestor
  function peersOf(el, key, memo) {
    var g = el.parentElement;
    for (var i = 0; g && i < 4; i++, g = g.parentElement) {
      if (g.nodeName === "BODY") return [];
      var byKey = memo.get(g);
      if (!byKey) { byKey = new Map(); memo.set(g, byKey); }
      var list = byKey.get(key);
      if (!list) {
        list = [];
        var kids = g.getElementsByTagName(el.nodeName);
        for (var k = 0; k < kids.length; k++) if (peerKey(kids[k]) === key && kids[k].getClientRects().length) list.push(kids[k]);
        byKey.set(key, list);
      }
      if (list.length > 1 || (list.length === 1 && list[0] !== el)) return list;
    }
    return [];
  }

  // Every element with its own visible text whose computed face is Shopper Starlight -> its whole label. One pass over the text nodes.
  function pixelLabels(scope, win) {
    var doc = scope.ownerDocument || scope, seen = new Set(), labels = [], has = new Set(), faceOf = new Map();
    function pixel(el) {
      if (phoneTitle(el)) return false;          // B-2796 r8 (R8-5): the phone page-name title's face is decided by CSS from main's data-fit step (v2-phone.css), never by this scan
      if (!faceOf.has(el)) faceOf.set(el, FACE.test(win.getComputedStyle(el).fontFamily));
      return faceOf.get(el);
    }
    var walk = doc.createTreeWalker(scope, 4 /* NodeFilter.SHOW_TEXT */, null);
    for (var n = walk.nextNode(); n; n = walk.nextNode()) {
      var p = n.parentElement;
      if (!p || SKIP[p.nodeName] || p.namespaceURI !== "http://www.w3.org/1999/xhtml" || !/\S/.test(n.nodeValue) || seen.has(p)) continue;
      seen.add(p);
      if (!pixel(p)) continue;
      var lab = p.closest(CANDIDATES);
      if (!lab || !pixel(lab)) lab = p;
      if (!has.has(lab)) { has.add(lab); labels.push(lab); }
    }
    return { labels: labels, pixel: pixel };
  }

  function scan(scope) {
    var node = scope || root.document;
    var doc = node.nodeType === 9 ? node : node.ownerDocument;
    if (!doc || !doc.defaultView || !doc.body) return;
    var win = doc.defaultView;
    var top = node.nodeType === 9 ? doc.body : node;
    if (top.nodeType === 1 && top !== doc.body) top = top.closest(ROWS) || top;      // a redrawn tab is judged with its whole strip / row
    var marked = Array.prototype.slice.call(top.querySelectorAll("." + MARK));
    if (top.classList.contains(MARK)) marked.push(top);
    // Batch: clear every mark, one reflow, read everything, then write everything.
    marked.forEach(function (el) { el.classList.remove(MARK); });
    if (!retroOn(doc)) return;                 // Light / Dark / switch off: no mark is left behind
    var found = pixelLabels(top, win), pixel = found.pixel;
    var fail = new Set(), rows = new Map(), peers = new Map(), ctlOf = new Map(), ctlFail = new Set(), changed = false;
    function drop(el) {                        // el's whole label goes to the body face (and its control counts as a body-face control)
      if (fail.has(el)) return;
      fail.add(el); changed = true;
      var c = ctlOf.get(el) || el.closest(CONTROLS);
      if (c) ctlFail.add(c);
    }
    found.labels.forEach(function (el) {
      var text = labelText(el);
      if (!/\S/.test(text)) return;            // a caret or icon alone: nothing to judge
      // a closed menu / dialog is judged on its text now (it is re-judged with its fit when it opens); rows and peers are what is on screen
      var shown = el.getClientRects().length > 0;
      if (shown) {
        var ctl = el.closest(CONTROLS);
        var row = ctl ? (ctl.closest(STRIP) || rowOf(ctl)) : null;
        if (row) { ctlOf.set(el, ctl); if (!rows.has(row)) rows.set(row, []); rows.get(row).push(el); }
        var k = peerKey(el); if (!peers.has(k)) peers.set(k, []); peers.get(k).push(el);
      }
      if (tagged(el) || !canUse(text) || (shown && misfits(el, win.getComputedStyle(el)))) drop(el);
    });
    // One face per strip / button row. A named row (tab strip, toolbar, the band) is one group; any other row is the controls beside each other
    // (same line on screen). A failing label, or a control drawn in the body face, in the group sends every pixel label of it to the body face.
    var pixCtl = new Set(); ctlOf.forEach(function (c) { pixCtl.add(c); });
    var rowCtls = new Map();
    rows.forEach(function (list, row) {
      var ctls = [];
      Array.prototype.forEach.call(row.querySelectorAll(CONTROLS), function (c) {
        if (c.closest(BADGES) || (c.parentElement && c.parentElement.closest(CONTROLS) && !pixCtl.has(c))) return;
        if (!c.getClientRects().length) return;
        if (pixCtl.has(c)) ctls.push({ c: c, r: c.getBoundingClientRect(), body: false });
        else if (labelText(c).replace(/\s+/g, "").length >= 3) ctls.push({ c: c, r: c.getBoundingClientRect(), body: true }); // "i", "?", "..." icon buttons are not a face
      });
      rowCtls.set(row, ctls);
    });
    // Rows and peers feed each other (a title sent to the body face can change its row), so repeat until nothing changes (3 rounds at most).
    for (var round = 0; round < 3; round++) {
      changed = false;
      rows.forEach(function (list, row) {
        var named = row.matches(ROWS), ctls = rowCtls.get(row), any = false;
        list.forEach(function (el) {
          var me = ctlOf.get(el).getBoundingClientRect();
          if (ctls.some(function (o) { return (o.body || ctlFail.has(o.c)) && (named || (o.r.top < me.bottom - 4 && o.r.bottom > me.top + 4)); })) { drop(el); any = true; }
        });
        if (named && any) Array.prototype.forEach.call(row.querySelectorAll(CANDIDATES), function (el) { if (pixel(el)) drop(el); }); // tabs outside the scanned scope
      });
      // Peers (same tag + classes, side by side): one failing card / tile title sends its whole set of titles to the body face.
      var memo = new Map(), done = new Set();
      peers.forEach(function (list, key) {
        list.forEach(function (el) {
          if (!fail.has(el)) return;
          var set = peersOf(el, key, memo);
          if (done.has(set)) return;           // this set of peers was already sent whole
          done.add(set);
          set.forEach(function (p) { if (pixel(p)) drop(p); });
        });
      });
      if (!changed) break;
    }
    // B-2983: one redrawn line is judged alone; its label still follows the lines beside it (their labels of the same kind already in the body face)
    if (top.hasAttribute(UNIT)) {
      var outMemo = new Map();
      peers.forEach(function (list, key) {
        list.forEach(function (el) {
          if (!fail.has(el) && peersOf(el, key, outMemo).some(function (p) { return !top.contains(p) && p.classList.contains(MARK); })) drop(el);
        });
      });
    }
    fail.forEach(function (el) { el.classList.add(MARK); });
  }

  function phoneTitle(el) { var t = el && el.closest ? el.closest(".s-tb-title") : null; return !!(t && t.querySelector("#tbPage")); }

  var running = typeof WeakMap === "function" ? new WeakMap() : null;
  function start(doc) {
    doc = doc || root.document;
    if (!doc || !doc.documentElement || !running) return null;
    if (running.has(doc)) return running.get(doc);
    if (!doc.documentElement.hasAttribute("data-v2")) return null;   // the switch is off: no observer, no body attribute - the page is as before
    var win = doc.defaultView, timer = 0, stopped = false, mo = null, last = -1e9;
    var whole = false, units = new Set(); // what the next scan has to judge: the page, or only these pieces
    function onResize() { later(); }
    function now() { return win.performance && win.performance.now ? win.performance.now() : Date.now(); }
    function run() {
      timer = 0; last = now();
      var some = whole || !units.size || units.size > 6 ? null : Array.from(units);
      whole = false; units.clear();
      if (stopped) return;
      try { if (some) some.forEach(function (u) { if (u.isConnected) scan(u); }); else scan(doc); } catch (e) { /* a failed scan leaves the pixel face as drawn */ }
    }
    // The pieces a set of changes is inside of; false = something outside every piece changed (judge the page). A change that is no longer on the page is skipped.
    function note(records) {
      if (!records || !records.length) return false;
      for (var i = 0; i < records.length; i++) {
        var t = records[i].target, el = t.nodeType === 1 ? t : t.parentElement;
        if (!el || !el.isConnected) continue;
        var up = records[i].type === "attributes" ? el.parentElement : el;
        if (up && up.closest("[hidden]")) continue; // drawn where nobody sees it (another tab, a closed sheet): judged when that opens
        var u = el.closest("[" + UNIT + "]");
        if (u) { units.add(u); continue; }
        if (records[i].type !== "childList") return false;
        var add = records[i].addedNodes, gone = records[i].removedNodes;
        for (var j = 0; j < add.length + gone.length; j++) {
          var n = j < add.length ? add[j] : gone[j - add.length];
          if (n.nodeType !== 1 || !n.hasAttribute(UNIT)) return false;
          if (n.isConnected) units.add(n);
        }
      }
      return true;
    }
    // Text ticks: at most one scan per 300 ms (a page that changes text every 100 ms still gets a scan every 300 ms, coalesced).
    // New elements: the scan runs at once in the mutation callback (50 ms apart at least), before the next frame - so a page that draws and then
    // restores a scroll spot in its next frame (the phone, B-1074) restores it on the final layout, not 30 px off.
    function later(records) {
      if (stopped) return;
      if (!note(records)) whole = true;
      else if (!whole && !units.size) return; // nothing on screen changed
      var drawn = false;                       // the page drew new elements (not a text tick): 50 ms is enough of a gap
      if (records && records.length) for (var i = 0; i < records.length && !drawn; i++) {
        var add = records[i].addedNodes;
        for (var j = 0; add && j < add.length; j++) if (add[j].nodeType === 1) { drawn = true; break; }
        if (records[i].attributeName === "hidden" && !records[i].target.hidden) drawn = true; // something opened: judged before it is seen
      }
      var wait = (drawn ? 50 : 300) - (now() - last);
      if (wait <= 0) { if (timer) win.clearTimeout(timer); run(); }
      else if (!timer) timer = win.setTimeout(run, wait);
    }
    // R4-5: settled() resolves once the helper has judged everything drawn so far: it takes the mutation records still waiting in the observer, lets a
    // scan that was coalesced into a timer run, and waits for the font gate. A test (or a capture) that reads "which labels got the body face" awaits it
    // instead of guessing a delay.
    var gate = false;
    function settled() {
      return new Promise(function (resolve) {
        var polls = 0;
        (function check() {
          if (stopped) return resolve();
          if (mo) { var recs = mo.takeRecords(); if (recs && recs.length) later(recs); }
          if (gate && !timer) return resolve();
          if (++polls > 500) return resolve();          // 10 s: never hang a caller
          win.setTimeout(check, 20);
        })();
      });
    }
    var ctl = {
      settled: settled,
      scan: function () { whole = true; run(); },
      stop: function () { stopped = true; if (timer) win.clearTimeout(timer); if (mo) mo.disconnect(); win.removeEventListener("resize", onResize); try { doc.fonts.removeEventListener("loadingdone", onResize); } catch (e) { /* no font set */ } running["delete"](doc); if (doc.body) doc.body.removeAttribute("data-starlight"); }
    };
    running.set(doc, ctl);
    if (doc.body) doc.body.setAttribute("data-starlight", "1");
    if (typeof win.MutationObserver === "function") {
      mo = new win.MutationObserver(later);
      mo.observe(doc.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-v2-figure", "data-theme", "data-v2", "hidden", "open"] }); // a menu / dialog that opens is re-judged with its fit
    }
    win.addEventListener("resize", onResize);
    var ready = function () { gate = true; whole = true; if (!stopped) run(); };
    try {
      if (doc.fonts && doc.fonts.load) doc.fonts.load("16px \"Shopper Starlight\"").then(ready, ready);
      else ready();
      if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener("loadingdone", onResize);
    } catch (e) { ready(); }
    return ctl;
  }

  function settled(doc) { doc = doc || root.document; var c = running && doc && running.get(doc); return c ? c.settled() : Promise.resolve(); }
  root.ShopperStarlight = { GLYPHS: GLYPHS, canUse: canUse, scan: scan, start: start, settled: settled };

  // Auto-start wherever data-v2 is present (phone, popup, every desktop page).
  try {
    var d = root.document;
    if (d && d.documentElement) {
      var auto = function () { if (d.documentElement.hasAttribute("data-v2")) start(d); };
      if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", auto); else auto();
    }
  } catch (e) { /* no document (a worker): nothing to do */ }
})();
