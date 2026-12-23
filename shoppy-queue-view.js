// remote/shoppy-queue-view.js - B-2361 (v2.0.205), B-2980: what the phone's header Shoppy is told. The phone twin of lib/shoppy-queue-header.js:
// PRESENTATION ONLY (sends nothing, writes no queue data). It reads the payload the app already has (p.run + p.prompt + p.lines) through self.ShoppyQueueState
// and self.ShopperRunLib.outcomeOf (= lib/line-outcome.js) and
// hands it to self.ShopperShoppy (shoppy-show.js), which plays the state in the header's own <img>. Nothing in the header moves and there is no second picture.
// app.js calls update(payload, stale) with every payload; topbar-view.js tab() calls tab(which).
(function (root) {
  "use strict";
  var Q = root.ShoppyQueueState, S = root.ShopperShoppy;
  var SHOW_ON = { run: 1, buylist: 1 };
  var ENDED_MS = 10 * 60 * 1000;
  var current = "run";
  var last = null;
  var stale = false; // B-2965: the computer has gone quiet - no moving Shoppy for a buy nobody can confirm
  var show = null, waved = false;

  function build(bar) {
    var img = bar.querySelector(".s-tb-shoppy");
    if (!img) return false;
    var mql = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : null, mem = null;
    try { mem = root.localStorage; } catch (e) { /* memory only */ }
    show = S.create(img, {
      file: function (state, still) { return "shoppy-" + state + (still ? "-still" : "") + ".webp"; },
      reduced: function () { return !!(mql && mql.matches); },
      store: mem,
      onSrc: function (src) { var s = document.querySelector("#pnSlim .pn-slim-shoppy"); if (s) s.src = src; }, // the thin bar's copy (only one of the two is on screen)
    });
    try {
      if (mql && mql.addEventListener) mql.addEventListener("change", function () { show.redraw(); });
      root.addEventListener("online", redraw);
      root.addEventListener("offline", redraw);
      new MutationObserver(redraw).observe(bar, { attributes: true, attributeFilter: ["data-state"] });
    } catch (e) { /* the payload still drives him */ }
    return true;
  }

  function redraw() {
    var bar = document.getElementById("topBar");
    if (!bar || !Q || !S || (!show && !build(bar))) return;
    var run = last && last.run || null, prompt = last && last.prompt || null;
    var v = run && !stale ? Q.shoppyVisual({ run: run, prompt: prompt }) : { visual: null, runKey: "" };
    // every page shows a buy that is going on; a finished / failed one leaves the other pages after 10 min (the Buy pages keep it)
    if (!SHOW_ON[current] && (v.visual === "finish" || v.visual === "fail") && !(Date.now() - Number(run.finishedAt || 0) < ENDED_MS)) v = { visual: null, runKey: v.runKey };
    var RL = root.ShopperRunLib, lines = RL && last && Array.isArray(last.lines) ? last.lines : []; // the lines sit beside the run in the payload
    var outcomes = lines.filter(function (l) { return l && l.status !== "not_needed"; }).map(function (l) { return RL.outcomeOf(l); });
    show.set({ visual: v.visual, runKey: v.runKey, run: run, outcomes: outcomes, prompt: prompt, offline: stale || root.navigator.onLine === false, busy: !stale && bar.getAttribute("data-state") === "run" });
    if (last && !waved) { waved = true; show.react("wave"); } // once each time the app is opened
  }

  root.ShopperShoppyView = Object.freeze({
    update: function (p, isStale) { last = p || null; stale = !!isStale; redraw(); },
    tab: function (which) { current = which; redraw(); },
    state: function () { return show ? show.state() : ""; },
  });
})(self);
