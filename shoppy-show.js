// lib/shoppy-show.js - B-2980: the one Shoppy in the header. Transparent frames (icons/shoppy/<state>.webp, 80 ms each) straight over the page's own sky.
// DISPLAY ONLY: it is told what the page already knows, picks a state and plays its picture in the header's own <img>. It reads no queue, sends nothing.
//
// remote/shoppy-show.js is a byte copy (classic script: self.ShopperShoppy); lib/shoppy-queue-header.js (desktop) and remote/shoppy-queue-view.js (phone) feed it.
//
// Order (pick): a failed run / a question / a pause you made yourself ("paused") > running > the run's result > offline > a page job (search) > asleep > idle.
// Playful one-offs (react): bought / skip only while a run is really going on, wave / star only when nothing is. Anything from the queue cuts them short.
// Loops: idle, run, search, sleep. The rest plays once and holds its last frame. Reduced motion, a slow load or a missing file = that state's still.
(function (root) {
  "use strict";
  var FRAME_MS = 80;
  var FRAMES = { idle: 40, star: 26, wave: 24, search: 24, run: 20, bought: 20, wait: 26, paused: 24, skip: 20, fail: 24, done: 28, partial: 22, sleep: 36, offline: 18 };
  var LOOPS = { idle: 1, run: 1, sleep: 1, search: 1 };
  var SEEN_KEY = "shoppyFinishSeen"; // the last run whose result already played here (display memory, not data)
  var SLEEP_MS = 5 * 60 * 1000;
  var LOAD_MS = 400;

  // Pure. What a finished run amounts to. outcomes = lib/line-outcome.js's answer per line (the words the report uses), "not needed" lines left out by the feeders.
  // every line bought = done; some of it bought = partial; nothing bought: a real failure = fail, skipped / out of stock / held = skip; anything unknown = "" (no reaction)
  function resultOf(outcomes) {
    var n = {}, all = outcomes || [];
    all.forEach(function (k) { n[k] = (n[k] || 0) + 1; });
    if (n.success && n.success === all.length) return "done";
    if (n.success || n.partial) return "partial";
    if (n.failed) return "fail";
    return n.skipped || n.outOfStock || n.held ? "skip" : "";
  }
  function count(outcomes, kind) { return (outcomes || []).filter(function (k) { return k === kind; }).length; }

  // Pure. i = { visual (shoppyVisual's answer: run | pause | fail | finish | null), run, outcomes, prompt, runKey, offline, busy, asleep }
  function pick(i) {
    var v = i && i.visual, run = i && i.run, key = String(i && i.runKey || "");
    if (v === "fail") return { state: "fail", key: key };
    if (v === "pause") return { state: (i.prompt && i.prompt.kind !== "userPause") || !run || run.status !== "paused" ? "wait" : "paused", key: key };
    if (v === "run") return { state: "run", key: key };
    var end = v === "finish" ? resultOf(i.outcomes) : "";
    if (end) return { state: end, key: key, result: true };
    if (i && i.offline) return { state: "offline", key: "" };
    if (i && i.busy) return { state: "search", key: "" };
    return { state: i && i.asleep ? "sleep" : "idle", key: "" };
  }

  // img = the header's own Shoppy. o.file(state, still) -> address of the picture; o.reduced() -> reduced motion; o.onSrc(src) after every change.
  function create(img, o) {
    var doc = img.ownerDocument, win = doc.defaultView || root;
    var reduced = o.reduced || function () { return false; };
    var mem = o.store || null;
    var input = { visual: null }, cur = null, react = null, token = 0, endTimer = 0, loadTimer = 0, sleepTimer = 0;
    var blobs = {}, liveUrl = "", lastInput = Date.now(), asleep = false, tally = { key: null, bought: 0, skipped: 0 };

    function seen() { try { return mem ? mem.getItem(SEEN_KEY) || "" : ""; } catch (e) { return ""; } }
    function markSeen(k) { try { if (mem) mem.setItem(SEEN_KEY, k); } catch (e) { /* memory only */ } }
    function load(state) { // each picture is fetched once per page; every play gets its own address, so a one-off always starts at its first frame
      if (!blobs[state]) {
        blobs[state] = win.fetch(o.file(state, false)).then(function (r) { if (!r.ok) throw new Error("no picture"); return r.blob(); });
        blobs[state].catch(function () { delete blobs[state]; });
      }
      return blobs[state];
    }
    function setSrc(src) {
      var old = liveUrl;
      liveUrl = src.indexOf("blob:") === 0 ? src : "";
      if (img.getAttribute("src") !== src) img.setAttribute("src", src);
      if (o.onSrc) o.onSrc(src);
      if (old) win.setTimeout(function () { win.URL.revokeObjectURL(old); }, 3000);
    }
    function play(state, onEnd, still) {
      var mine = ++token;
      win.clearTimeout(endTimer); win.clearTimeout(loadTimer);
      img.setAttribute("data-shoppy", state);
      if (still) { setSrc(o.file(state, true)); return; }
      loadTimer = win.setTimeout(function () { if (mine === token) setSrc(o.file(state, true)); }, LOAD_MS);
      load(state).then(function (b) {
        if (mine !== token) return;
        win.clearTimeout(loadTimer);
        setSrc(win.URL.createObjectURL(b));
        if (!LOOPS[state] && onEnd) endTimer = win.setTimeout(function () { if (mine === token) onEnd(); }, FRAMES[state] * FRAME_MS);
      }).catch(function () {
        if (mine !== token) return;
        win.clearTimeout(loadTimer);
        setSrc(o.file(state, true));
        if (react) { react = null; draw(true); }
      });
    }
    function draw(force) {
      var want = pick(Object.assign({}, input, { asleep: asleep }));
      if (!force && cur && want.state === cur.state && want.key === cur.key) return; // counters and status words never restart him
      cur = want; react = null;
      var still = reduced() || (want.result && seen() === want.key);
      play(want.state, want.result ? function () { markSeen(want.key); } : null, still);
    }
    function playful(name) {
      var ok = name === "bought" || name === "skip" ? cur && cur.state === "run" : cur && (cur.state === "idle" || cur.state === "sleep");
      if (!ok || react || reduced()) return false;
      react = name;
      play(name, function () { react = null; draw(true); }, false);
      return true;
    }
    function set(next) {
      input = next || { visual: null };
      if (input.visual || input.busy) asleep = false;
      draw();
      var key = String(input.runKey || "");
      var b = count(input.outcomes, "success"), s = count(input.outcomes, "skipped");
      var same = tally.key === key && input.visual === "run", was = tally;
      tally = { key: key, bought: b, skipped: s };
      if (same && b > was.bought) playful("bought");
      else if (same && s > was.skipped) playful("skip");
    }
    // nobody touched the page for 5 minutes: he nods off; the next touch wakes him
    function nap() {
      var left = lastInput + SLEEP_MS - Date.now();
      if (left <= 0) { asleep = true; if (!react) draw(); return; }
      sleepTimer = win.setTimeout(nap, left + 20);
    }
    function touched() {
      lastInput = Date.now();
      if (!asleep) return;
      asleep = false; win.clearTimeout(sleepTimer); nap(); draw();
    }
    ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"].forEach(function (t) { doc.addEventListener(t, touched, { passive: true }); });
    // the connection can be the very thing that is gone: his "offline" picture is fetched ahead, and a picture that will not load falls back to the first one
    win.setTimeout(function () { load("offline").catch(function () { /* the still, then */ }); }, 2000);
    img.addEventListener("error", function () { var f = o.file("idle", true); if (img.getAttribute("src") !== f) setSrc(f); });
    img.addEventListener("click", function () { playful("star"); });
    nap();
    return { set: set, react: playful, redraw: function () { react = null; draw(true); }, state: function () { return react || (cur && cur.state) || ""; } };
  }

  root.ShopperShoppy = Object.freeze({ FRAMES: Object.freeze(FRAMES), LOOPS: Object.freeze(LOOPS), FRAME_MS: FRAME_MS, SEEN_KEY: SEEN_KEY, SLEEP_MS: SLEEP_MS, resultOf: resultOf, pick: pick, create: create });
})(typeof self !== "undefined" ? self : globalThis);
