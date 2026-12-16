// lib/v2-meter.js - B-2796 (V2 Stage 1, V-0 5.6 / 13). Classic script (self.ShopperMeter); remote/v2-meter.js is a byte copy.
//   const m = ShopperMeter.makeMeters();  m.paint(el, points, cap, formatted);  m.refresh();  m.remove(el);  m.dispose();
// layout() and the observer / placement logic are the reference meter.mjs, unchanged. The one addition is acceptance check 2:
// layout() answers "plain" for a loss, a zero, a missing value AND a cramped positive, so placement can never say which one a cell is.
// paint() therefore sets AND clears the value state itself, synchronously, from the raw number, on every call, whatever the placement:
//   finite < 0 -> data-sign="neg" (signed text, no fill)    0 -> data-sign="zero" (no fill)    > 0 -> data-sign="pos"
//   not finite -> data-missing (text "—", no data-sign)     value > cap -> data-over (only the fill is capped; the text stays exact)
// Works on ONE meter outside a table. Meter text is the formatted text, always body face (CSS).
(function () {
  "use strict";
  var root = typeof self !== "undefined" ? self : globalThis;

  /* Presentation only. Inputs are percentage points or units, never fractions. */
  function layout(value, cap, width, labelWidth) {
    var valid = Number.isFinite(value) && Number.isFinite(cap) && cap > 0;
    var ratio = valid ? Math.max(0, Math.min(value / cap, 1)) : 0;
    var fill = ratio * width;
    var place = !valid || value <= 0 || !(width > 0) ? "plain"
      : fill >= labelWidth + 12 ? "inside"
      : width - fill >= labelWidth + 10 ? "outside" : "plain";
    return { place: place, ratio: ratio };
  }

  /* One observer per mounted table. Bind this to the existing formatted text span.
     paint(meter, 32, 50, "32%")  or  paint(meter, 7, 150, "7%").
     Preserve the existing parent tooltip, aria name, click and keyboard handlers. */
  function makeMeters() {
    var items = new Map();
    var dirty = new Set();
    var frame = 0, closed = false;
    function flush() {
      frame = 0;
      var writes = [];
      dirty.forEach(function (el) {
        var item = items.get(el);
        if (!item || !el.isConnected) return;
        var labelWidth = item.span.getBoundingClientRect().width;
        var r = layout(item.value, item.cap, el.clientWidth, labelWidth);
        writes.push([el, r.place, r.ratio, labelWidth]);
      });
      dirty.clear();
      writes.forEach(function (w) {
        var el = w[0];
        el.dataset.place = w[1];
        el.style.setProperty("--extent", (w[2] * 100) + "%");
        el.style.setProperty("--label-size", Math.ceil(w[3]) + "px");
      });
    }
    function queue(el) {
      if (closed || !items.has(el)) return;
      dirty.add(el);
      if (!frame) frame = requestAnimationFrame(flush);
    }
    function refresh() { items.forEach(function (_, el) { queue(el); }); }
    var observer = new ResizeObserver(function (entries) {
      entries.forEach(function (e) { queue(items.has(e.target) ? e.target : e.target.parentElement); });
    });
    if (root.document && root.document.fonts && root.document.fonts.ready) root.document.fonts.ready.then(refresh);
    function remove(el) {
      var old = items.get(el);
      if (old) { observer.unobserve(el); observer.unobserve(old.span); }
      dirty["delete"](el); items["delete"](el);
    }
    // Acceptance check 2: the state comes from the raw number, set and cleared here, independent of placement.
    function setState(el, value, cap) {
      var finite = Number.isFinite(value);
      if (!finite) { el.setAttribute("data-missing", ""); el.removeAttribute("data-sign"); }
      else { el.removeAttribute("data-missing"); el.setAttribute("data-sign", value < 0 ? "neg" : value === 0 ? "zero" : "pos"); }
      if (finite && Number.isFinite(cap) && cap > 0 && value > cap) el.setAttribute("data-over", ""); else el.removeAttribute("data-over");
      // The fill is correct at once, not one frame later: a loss, a zero and a missing value never show a fill.
      var ratio = finite && Number.isFinite(cap) && cap > 0 ? Math.max(0, Math.min(value / cap, 1)) : 0;
      el.style.setProperty("--extent", (ratio * 100) + "%");
    }
    function paint(el, value, cap, formatted) {
      if (closed) throw new Error("Meter table was disposed");
      var span = el.querySelector(":scope > span");
      if (!span) throw new Error("Meter requires a direct span for live text");
      if (!items.get(el) || items.get(el).span !== span) { remove(el); observer.observe(el); observer.observe(span); }
      items.set(el, { value: value, cap: cap, span: span });
      span.textContent = Number.isFinite(value) ? String(formatted == null ? value : formatted) : "—";
      setState(el, value, cap);
      queue(el);
    }
    function dispose() {
      closed = true; observer.disconnect(); items.clear(); dirty.clear();
      if (frame) cancelAnimationFrame(frame);
    }
    return { paint: paint, refresh: refresh, remove: remove, dispose: dispose };
  }

  root.ShopperMeter = { layout: layout, makeMeters: makeMeters };
})();
