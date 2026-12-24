// lib/buylist-patch.js - B-2983: the Buylist redraws only the line that changed (laptop table and phone cards).
// Classic script (self.ShopperBuylistPatch); remote/buylist-patch.js is a byte copy (the phone publishes top-level remote/ files only). DOM only.
//
// apply(parent, plan, opts) makes parent's children match the plan, in order, touching as little as possible:
//   plan    [{ key, sig, make() }]  key = the line's name under this parent; sig = a string of everything make() reads; make() builds the node
//   opts    { before(oldNodes) }    called once, before anything changes, with the nodes about to be replaced or removed
//   -> { made: [nodes built now], removed: n, first: true when the parent was empty or not drawn by this helper }
// A line whose sig is the same keeps its own node (a half-typed quantity, an open sheet and its focus stay). A child this helper did not add is left alone.
// forget(parent, key) makes the next apply() rebuild that line (used when a press was refused); forget(parent) = every line.
(function (root) {
  "use strict";
  var drawn = new WeakMap(); // parent -> Map key -> { node, sig }

  function apply(parent, plan, opts) {
    var prev = drawn.get(parent);
    if (prev && prev.size) { // the parent was emptied by someone else: start over
      var alive = false;
      prev.forEach(function (e) { if (!alive && e.node.parentNode === parent) alive = true; });
      if (!alive) prev = null;
    }
    var first = !prev;
    if (first) { prev = new Map(); parent.textContent = ""; }
    var next = new Map(), old = [], build = [], i;
    for (i = 0; i < plan.length; i++) {
      var p = plan[i], key = p.key;
      for (var n = 2; next.has(key); n++) key = p.key + "#" + n; // the same product twice on the list: both lines are drawn
      var was = prev.get(key);
      if (was && was.sig === p.sig && was.node.parentNode === parent) { next.set(key, was); continue; }
      var entry = { node: null, sig: p.sig };
      next.set(key, entry);
      build.push({ p: p, entry: entry, was: was && was.node.parentNode === parent ? was.node : null });
      if (was) old.push(was.node);
    }
    var gone = [];
    prev.forEach(function (e, k) { if (!next.has(k)) { gone.push(e.node); old.push(e.node); } });
    if (opts && opts.before && old.length) opts.before(old);
    for (i = 0; i < gone.length; i++) if (gone[i].parentNode === parent) parent.removeChild(gone[i]);
    var made = [];
    for (i = 0; i < build.length; i++) {
      var b = build[i];
      b.entry.node = b.p.make();
      made.push(b.entry.node);
      if (b.was) parent.replaceChild(b.entry.node, b.was); // same place: nothing else moves
    }
    // order: walk the children once; only a new or moved line is inserted
    var cur = parent.firstChild, mine = new Set();
    next.forEach(function (e) { mine.add(e.node); });
    next.forEach(function (e) {
      while (cur && !mine.has(cur)) cur = cur.nextSibling;
      if (e.node === cur) cur = cur.nextSibling;
      else parent.insertBefore(e.node, cur);
    });
    drawn.set(parent, next);
    return { made: made, removed: gone.length, first: first };
  }
  function forget(parent, key) {
    var m = drawn.get(parent);
    if (!m) return;
    if (key === undefined) m.forEach(function (e) { e.sig = null; });
    else if (m.has(key)) m.get(key).sig = null;
  }
  // The press shows first (a class and a word: about 10 ms), the full line after the next frame. One pending redraw at a time; a hidden page has no frames, so a timer backs it up.
  function later(fn) {
    var timer = 0, armed = false;
    function go() { if (!armed) return; armed = false; root.clearTimeout(timer); fn(); }
    return function () {
      if (armed) return;
      armed = true;
      timer = root.setTimeout(go, 150);
      if (root.requestAnimationFrame) root.requestAnimationFrame(function () { root.setTimeout(go, 0); });
    };
  }
  root.ShopperBuylistPatch = Object.freeze({ apply: apply, forget: forget, later: later });
})(typeof self !== "undefined" ? self : globalThis);
