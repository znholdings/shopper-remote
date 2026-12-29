// lib/work-bar.js - B-3036 / B-3037. Classic script, no imports.
// remote/work-bar.js is a byte-identical copy (the phone loads it).
//
// The one "work in progress" bar: a moving bar with its words, on the thing that
// was pressed. No percent is ever shown. Display only - it never decides whether
// a button may be pressed; the caller keeps its button off while the bar runs.
//
//   ShopperWork.show(host, { key, text, startedAt, slowMs, slowText, cls })
//       draws (or redraws) the bar for `key` at the end of `host`. The same key
//       keeps its startedAt, so a page redraw never restarts the clock. After
//       slowMs (3 minutes; 0 = never) the motion stops and slowText says so.
//   ShopperWork.done(key, text)    fills it green, then takes it away.
//   ShopperWork.fail(key, reason)  stops it and leaves the reason.
//   ShopperWork.clear(key)         takes it away with no claim either way.
(function (root) {
  "use strict";
  if (root.ShopperWork) return;

  var SLOW_MS = 3 * 60 * 1000;
  var DONE_LINGER_MS = 2500;
  var SLOW_TEXT = "Still working. This is taking longer than usual.";

  var bars = new Map(); // key -> { el, words, startedAt, opts, state, timer }

  function ms(v) {
    var n = typeof v === "number" ? v : Date.parse(v || "");
    return isFinite(n) && n > 0 ? n : 0;
  }
  function stopTimer(bar) {
    if (bar.timer) clearTimeout(bar.timer);
    bar.timer = null;
  }
  function paint(bar, state, text) {
    var el = bar.el;
    bar.state = state;
    el.className = "sw-work sw-" + state + (bar.opts.cls ? " " + bar.opts.cls : "");
    if (bar.words.textContent !== text) bar.words.textContent = text; // the same words are not read out again
  }
  function build() {
    var el = document.createElement("div");
    var track = document.createElement("div");
    track.className = "sw-track";
    track.setAttribute("aria-hidden", "true");
    var fill = document.createElement("div");
    fill.className = "sw-fill";
    track.appendChild(fill);
    var words = document.createElement("div");
    words.className = "sw-words";
    words.setAttribute("role", "status");
    el.appendChild(track);
    el.appendChild(words);
    return { el: el, words: words };
  }

  // Running, or "slow" once slowMs has gone by since startedAt.
  function tick(bar) {
    stopTimer(bar);
    var limit = bar.opts.slowMs == null ? SLOW_MS : bar.opts.slowMs;
    var left = limit > 0 && isFinite(limit) ? bar.startedAt + limit - Date.now() : Infinity;
    if (left <= 0) { paint(bar, "slow", bar.opts.slowText || SLOW_TEXT); return; }
    paint(bar, "run", bar.opts.text || "Working...");
    if (isFinite(left)) bar.timer = setTimeout(function () { tick(bar); }, left);
  }

  function show(host, opts) {
    var o = opts || {};
    var key = String(o.key || "");
    if (!host || !key) return null;
    var bar = bars.get(key);
    var running = !!bar && (bar.state === "run" || bar.state === "slow");
    if (!bar) {
      var made = build();
      bar = { el: made.el, words: made.words, startedAt: 0, opts: o, state: "", timer: null };
      bar.el.setAttribute("data-work-key", key);
      bars.set(key, bar);
    }
    bar.startedAt = ms(o.startedAt) || (running && bar.startedAt) || Date.now();
    bar.opts = o;
    if (bar.el.parentNode !== host) host.appendChild(bar.el);
    tick(bar);
    return bar.el;
  }

  function done(key, text) {
    var bar = bars.get(String(key || ""));
    if (!bar) return null;
    stopTimer(bar);
    paint(bar, "done", text || "Done");
    bar.timer = setTimeout(function () { clear(key); }, DONE_LINGER_MS);
    return bar.el;
  }

  function fail(key, reason) {
    var bar = bars.get(String(key || ""));
    if (!bar) return null;
    stopTimer(bar);
    paint(bar, "fail", reason || "That did not finish.");
    return bar.el;
  }

  function clear(key) {
    var bar = bars.get(String(key || ""));
    if (!bar) return;
    stopTimer(bar);
    if (bar.el.parentNode) bar.el.parentNode.removeChild(bar.el);
    bars.delete(String(key || ""));
  }

  root.ShopperWork = { show: show, done: done, fail: fail, clear: clear };
})(typeof globalThis !== "undefined" ? globalThis : this);
