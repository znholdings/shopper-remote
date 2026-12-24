// remote/pending-lines.js - B-2739: the phone's Buy list taps that are on their way to the computer.
// Classic script (index.html loads it before app.js); exposes globalThis.ShopperPendingLines. Pure: no DOM, no network, no clock of its own
// (every time is passed in), so a test can drive it with a fake clock.
//
// WHY: the card paints Approve at once, but the next device_state the phone reads was published BEFORE the computer ran the tap - it said
// "not approved" and wiped the guess, then flipped back later. One entry per tapped line keeps the guess on top of every older state until the
// computer's own state agrees, the computer says it did not take it, or the grace windows below end.
//
// DISPLAY ONLY. Nothing here decides anything or writes to the relay; the computer's published state always wins once it disagrees past the
// grace window (see sweep).
(function (root) {
  "use strict";
  const DONE_GRACE_MS = 60 * 1000; // a command that says "done" while the state still disagrees: say so after this long (B-2984: "done" no longer waits for the upload)
  const SILENT_MS = 60 * 1000; // no answer at all after this long: the computer did not answer
  const entries = new Map(); // asin -> entry
  const seen = new WeakSet(); // payload items whose real values were already noted by applyTo

  const dec = (x) => (x == null ? null : x);

  // opts: { action, decision, conditional, qty, cmdId, target, at, before, title }
  //   decision === undefined -> no overlay (promote): the entry only follows the command to its outcome.
  //   before = the card's real values at the tap { decision, conditional, qty } (what to put back if the tap does not take).
  function add(asin, opts) {
    const o = opts || {};
    const key = String(asin);
    const prev = entries.get(key) || null;
    const e = {
      asin: key, action: String(o.action || ""), decision: o.decision, conditional: o.conditional, qty: o.qty,
      cmdId: o.cmdId == null ? null : String(o.cmdId), target: o.target == null ? "" : String(o.target),
      at: Number(o.at) || 0, title: String(o.title || ""),
      doneAt: 0, confirmed: false,
      // a tap that REPLACES an older one cannot be matched against an older (stale) state - it waits for its own "done"
      needsDone: !!prev,
      real: prev && prev.real ? prev.real : (o.before ? { decision: dec(o.before.decision), conditional: !!o.before.conditional, qty: o.before.qty == null ? null : o.before.qty } : null),
    };
    entries.set(key, e);
    return e;
  }

  function bind(entry, cmdId, target) {
    if (!entry || entries.get(entry.asin) !== entry) return false; // replaced by a newer tap meanwhile
    if (cmdId != null) entry.cmdId = String(cmdId);
    if (target != null) entry.target = String(target);
    return true;
  }

  function overlays(e) { return e.decision !== undefined; }

  function matches(e, item) {
    if (!overlays(e)) return false;
    if (dec(item.decision) !== dec(e.decision)) return false;
    if (e.action === "conditional") return !!item.conditional === !!e.conditional && (e.qty == null || Number(item.qty) === Number(e.qty));
    return true; // approve / unapprove / block / push: the decision is what the computer answers (it may add its own conditional / qty)
  }

  // payload = what poll() just read. Mutates it: the tapped lines show the guess + pendingLocal (the "saving" dot).
  function applyTo(payload) {
    const items = payload && payload.buylist && Array.isArray(payload.buylist.items) ? payload.buylist.items : null;
    if (!items) return 0;
    let n = 0;
    applyFlags(items);
    for (const [asin, e] of [...entries.entries()]) {
      if (!overlays(e)) continue;
      const item = items.find((x) => x && x.asin === asin);
      if (!item) { if (e.action === "block" || e.action === "push") entries.delete(asin); continue; } // the computer already took the line off the list: it agrees
      if (!seen.has(item)) { seen.add(item); e.real = { decision: dec(item.decision), conditional: !!item.conditional, qty: item.qty == null ? null : item.qty }; }
      if ((!e.needsDone || e.doneAt) && matches(e, item)) { entries.delete(asin); continue; }
      item.decision = e.decision;
      item.conditional = !!e.conditional;
      if (e.qty != null) item.qty = e.qty;
      if (!e.confirmed) item.pendingLocal = true;
      else delete item.pendingLocal;
      n++;
    }
    return n;
  }

  // The computer's answer for one command. -> null (not ours) or { kind: "failed"|"cleared"|"done", entry, reason }
  // ctx = { now, deviceId }
  function settle(cmdId, status, reason, ctx) {
    const c = ctx || {};
    let e = null;
    for (const x of entries.values()) if (cmdId != null && x.cmdId === String(cmdId)) e = x;
    if (!e) return null;
    if (status === "failed" || status === "rejected" || status === "error" || status === "cancelled") {
      entries.delete(e.asin);
      return { kind: "failed", entry: e, reason: String(reason || "") };
    }
    if (status !== "done") return null;
    // the command went to the OTHER computer: this phone's own state row never shows its result - done is all there is to wait for
    if ((e.target && c.deviceId && e.target !== String(c.deviceId)) || !overlays(e)) {
      entries.delete(e.asin);
      return { kind: "cleared", entry: e, reason: "" };
    }
    e.doneAt = Number(c.now) || 1;
    return { kind: "done", entry: e, reason: "" };
  }

  // B-2740: the computer answered with the line itself - that is the truth, no more guessing. The entry keeps covering older states
  // (no dot any more) until the published state agrees.
  function confirm(cmdId, line, ctx) {
    const c = ctx || {};
    let e = null;
    for (const x of entries.values()) if (cmdId != null && x.cmdId === String(cmdId)) e = x;
    if (!e || !line || typeof line !== "object") return null;
    if (e.target && c.deviceId && e.target !== String(c.deviceId)) return null; // ran on the OTHER computer: settle() clears it
    if (!overlays(e)) { entries.delete(e.asin); return e; } // promote: nothing was guessed
    {
      if ("decision" in line) e.decision = dec(line.decision);
      if ("conditional" in line) e.conditional = !!line.conditional;
      if (line.qty != null || line.finalQty != null) e.qty = line.finalQty != null ? line.finalQty : line.qty;
      e.action = e.action === "conditional" ? "conditional" : "line";
    }
    e.doneAt = Number(c.now) || 1;
    e.confirmed = true;
    return e;
  }

  // Entries that ran out of road. mismatch = removed. silent = kept, flagged `checking` (the caller decides: cancel it, wait on, or leave to the outcome): [{ kind: "mismatch"|"silent", entry }]. The caller puts the card back and says so.
  function sweep(now) {
    const out = [];
    const t = Number(now) || 0;
    for (const [asin, e] of [...entries.entries()]) {
      if (e.doneAt) {
        if (t - e.doneAt < DONE_GRACE_MS) continue;
        entries.delete(asin);
        if (!e.confirmed) out.push({ kind: "mismatch", entry: e }); // the computer answered the line itself: nothing to say
      } else if (t - e.at >= SILENT_MS && !e.checking) {
        // not removed here: the caller first tries to take the tap back (the row may still run) and calls clear() only when that took
        e.checking = true;
        out.push({ kind: "silent", entry: e });
      }
    }
    return out;
  }

  // B-2985: a tick (Prep Center, Hazmat) on its way to the computer. Kept apart from the entries above: a line can have an approve AND a tick under way.
  const flags = new Map(); // "field|asin" -> { asin, field, value, before, title, cmdId, target, at, doneAt }
  const FLAG_GRACE_MS = 90 * 1000; // "done" can come back while two uploads of the state (each up to a minute) are still ahead
  const FLAG_SILENT_MS = 5 * 60 * 1000; // the same 5 minutes after which the app stops waiting for any command
  function flag(asin, field, o) {
    const key = field + "|" + asin, prev = flags.get(key) || null;
    const e = { asin: String(asin), field: field, value: !!o.value, before: prev ? prev.before : !!o.before, title: String(o.title || ""), cmdId: null, target: "", at: Number(o.at) || 0, doneAt: 0, replaced: !!prev, agrees: false };
    flags.set(key, e);
    return e;
  }
  function flagBind(e, cmdId, target) { e.cmdId = cmdId == null ? null : String(cmdId); e.target = target == null ? "" : String(target); }
  function flagDrop(e) { const key = e.field + "|" + e.asin; if (flags.get(key) !== e) return false; flags.delete(key); return true; } // false = a newer tick took its place
  function applyFlags(items) {
    for (const e of [...flags.values()]) {
      const item = items.find((x) => x && x.asin === e.asin);
      if (!item) { if (e.doneAt) flagDrop(e); continue; }
      if (!seen.has(item)) e.agrees = !!item[e.field] === e.value;
      // a tick that replaced another one (on, then off) may agree with a state from before both: it stays on top for the whole grace time
      if (e.doneAt && !e.replaced && e.agrees) { flagDrop(e); continue; }
      item[e.field] = e.value;
    }
  }
  // -> null (not ours, or replaced by a newer tick) or the entry; a refused one is taken out, the caller puts the box back
  function flagSettle(cmdId, status, ctx) {
    const c = ctx || {};
    const e = [...flags.values()].find((x) => x.cmdId != null && x.cmdId === String(cmdId));
    if (!e) return null;
    if (status === "done") { e.doneAt = Number(c.now) || 1; if (e.target && c.deviceId && e.target !== String(c.deviceId)) flagDrop(e); }
    else flagDrop(e);
    return e;
  }
  function flagSweep(now) { // the ticks that ran out of road, taken out
    const out = [];
    for (const e of [...flags.values()]) if (e.doneAt ? now - e.doneAt >= FLAG_GRACE_MS : now - e.at >= FLAG_SILENT_MS) { flagDrop(e); if (!e.doneAt || !e.agrees) out.push(e); }
    return out;
  }

  function clear(asin) { const e = entries.get(String(asin)); entries.delete(String(asin)); return e || null; }
  function get(asin) { return entries.get(String(asin)) || null; }
  function size() { return entries.size; }
  function reset() { entries.clear(); flags.clear(); }

  root.ShopperPendingLines = Object.freeze({ add, bind, applyTo, settle, confirm, sweep, clear, get, size, reset, flag, flagBind, flagDrop, flagSettle, flagSweep, DONE_GRACE_MS, SILENT_MS });
})(typeof globalThis !== "undefined" ? globalThis : this);
