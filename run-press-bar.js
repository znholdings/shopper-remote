// lib/run-press-bar.js - B-3076. Classic script after work-bar.js and run-press.js. remote/run-press-bar.js is a byte-identical copy.
// Draws what lib/run-press.js says: the pressed button off with its busy word, and one ShopperWork bar (key "run-press") for the
// latest press. A button is any element with data-press (keyOf). Display only: it sends nothing. begin() returning null means
// that command is already on its way, so the caller must not send it again.
(function (root) {
  "use strict";
  const KEY = "run-press";
  // o: { payload: () => ({ run, lines, prompt }), place: (press, host), read: () => Promise }
  function create(o) {
    const P = root.ShopperRunPress;
    const W = root.ShopperWork;
    if (!P || !W) return null;
    const presses = new Map(); // key -> press still open
    const told = new Set(); // command ids whose end the bar has said
    let shown = null; // the press the bar belongs to
    let failed = ""; // the run as it was when the bar turned red
    let host = null;
    let timer = null;
    let reading = false;

    const state = () => o.payload() || {};
    const sig = (p) => JSON.stringify([p.run && p.run.queueId, p.run && p.run.status, p.run && p.run.currentLineId, P.askId(p.prompt)]);

    function paint() {
      const open = [...presses.values()];
      for (const b of document.querySelectorAll("[data-press]")) {
        const key = b.dataset.press;
        const own = presses.get(key);
        // Retry and Skip answer the same failed line: one of them holds the other. Abort is never held by another press.
        const retrying = (n) => n === "retryFailed" || n === "rightItem"; // B-3143
        // Retry and "That's the right item" also hold each other: both run the same line.
        const blocked = !own && ((retrying(key) && open.some((x) => P.isSkip(x) || retrying(x.name))) || ((b.dataset.pressRole === "skip") && open.some((x) => retrying(x.name))));
        if (own || blocked) {
          if (!b.dataset.pressHeld) { b.dataset.pressHeld = "1"; b.dataset.pressWas = b.disabled ? "1" : ""; }
          b.disabled = true;
          if (own && (b.dataset.pressRole || "") === (own.role || "")) {
            const word = P.busyWord(own);
            if (b.textContent !== word) { b.dataset.pressText = b.textContent; b.dataset.pressWord = word; b.textContent = word; }
          }
        } else if (b.dataset.pressHeld) {
          b.disabled = b.dataset.pressWas === "1";
          if (b.textContent === b.dataset.pressWord) b.textContent = b.dataset.pressText;
          delete b.dataset.pressHeld; delete b.dataset.pressWas; delete b.dataset.pressText; delete b.dataset.pressWord;
        }
      }
    }

    function forget(press) {
      if (presses.get(press.key) === press) presses.delete(press.key);
      if (shown === press) { shown = null; W.clear(KEY); }
    }

    function sync() {
      const p = state();
      const now = Date.now();
      for (const press of [...presses.values()]) {
        if (press.queueId && p.run && p.run.queueId && p.run.queueId !== press.queueId) { forget(press); continue; }
        const s = P.pressState(press, p, now);
        const over = s.state === "done" || s.state === "refused" || s.state === "silent";
        if (over) presses.delete(press.key);
        if (press !== shown) continue;
        if (!host) { host = document.createElement("div"); host.className = "run-press"; host.style.cssText = "flex:1 0 100%;width:100%;grid-column:1/-1"; }
        o.place(press, host);
        if (!over) { W.show(host, { key: KEY, text: s.text, slowMs: 0 }); continue; }
        if (press.commandId && s.state !== "done") told.add(press.commandId);
        if (!host.firstChild) W.show(host, { key: KEY, text: s.text, slowMs: 0 });
        if (s.state === "done") W.done(KEY, s.text);
        else { W.fail(KEY, s.text); failed = sig(p); }
        press.over = true;
      }
      // the red bar stays until the next press or until the run moves on
      if (failed && sig(p) !== failed) { failed = ""; shown = null; W.clear(KEY); }
      if (shown && shown.over && host && host.firstChild) o.place(shown, host);
      if (host && !host.firstChild && host.parentNode) host.parentNode.removeChild(host);
      paint();
      const busy = presses.size > 0 || !!failed || !!(host && host.firstChild);
      if (busy && !timer) timer = setInterval(tick, 1000);
      if (!busy && timer) { clearInterval(timer); timer = null; }
    }
    function tick() {
      // the run is read every second for the first 30 s of a press
      if (o.read && !reading && [...presses.values()].some((x) => Date.now() - x.at < 30 * 1000)) {
        reading = true;
        Promise.resolve(o.read()).catch(() => {}).then(() => { reading = false; sync(); });
      }
      sync();
    }

    // meta: { at, role, ask (the question answered), word (the button's words), localOnly }
    function begin(name, payload, meta) {
      const m = meta || {};
      const pl = payload || {};
      const key = P.keyOf(name, pl);
      // a Start has its own one-at-a-time rule (app.js / the V2 view), which gives up sooner
      if (name !== "start") {
        if (presses.has(key)) return null;
        const open = [...presses.values()];
        const retrying = (n) => n === "retryFailed" || n === "rightItem"; // B-3143
        if ((retrying(name) && open.some((x) => P.isSkip(x) || retrying(x.name))) || (m.role === "skip" && open.some((x) => retrying(x.name)))) return null;
      }
      const p = state();
      const run = p.run || null;
      const lineId = pl.lineId || (m.role === "skip" && run ? run.currentLineId : "") || "";
      const line = lineId ? (p.lines || []).find((l) => l.lineId === lineId) : null;
      const press = {
        key, name, role: m.role || "", at: Date.now(), lineId,
        label: line ? (line.title || "this line") + (line.asin ? " (" + line.asin + ")" : "") : "",
        queueId: name === "start" || name === "resumeSaved" ? null : (run && run.queueId) || null,
        fromStatus: run ? run.status : "", fromLineStatus: line ? line.status : "",
        ask: m.ask || "", word: m.word || "", localOnly: !!m.localOnly, place: m.at || "control", commandId: "", answer: null, acceptedAt: 0,
      };
      W.clear(KEY);
      failed = "";
      presses.set(key, press);
      shown = press;
      sync();
      return press;
    }
    function answer(press, a) {
      press.answer = a;
      if (a && (a.status === "running" || a.status === "done") && !press.acceptedAt) press.acceptedAt = Date.now();
    }
    const byId = (id) => [...presses.values()].find((x) => x.commandId && x.commandId === id);
    return Object.freeze({
      begin,
      sync,
      paint,
      sent(press, id) { press.commandId = id || ""; },
      sendFailed(press, reason) { answer(press, { status: "failed", reason }); sync(); },
      reply(press, res) { // the laptop page's own message reply
        answer(press, res && res.ok ? { status: "done", result: { sentToOther: res.sentToOther || "" } } : { status: "failed", reason: (res && res.reason) || "Unknown error" });
        sync();
      },
      // a command row as read -> true when the bar is saying how it went (the caller then adds no toast of its own)
      row(row) {
        const press = byId(row.id);
        if (!press) return told.has(row.id);
        answer(press, { status: row.status, reason: row.reason, result: row.result });
        const mine = press === shown;
        sync();
        return mine;
      },
      // the 5 minute limit of the command itself
      timedOut(id) {
        const press = byId(id);
        if (press) { press.at = 0; const mine = press === shown; sync(); return mine; }
        return told.has(id);
      },
      drop(id) { const press = byId(id); if (press) { forget(press); sync(); } },
      // remote/start-watch.js judges a Start handed to the other computer; the bar only says it
      verdict(v) {
        const press = shown && !shown.over && (shown.name === "start" || shown.name === "resumeSaved") ? shown : null;
        if (!press || !v || !v.text) return false;
        if (v.bad) answer(press, { status: "failed", reason: v.text });
        sync();
        if (!v.bad && !press.over) { presses.delete(press.key); press.over = true; W.done(KEY, v.text); sync(); }
        return true;
      },
    });
  }
  root.ShopperRunPressBar = Object.freeze({ create });
})(typeof globalThis !== "undefined" ? globalThis : this);
