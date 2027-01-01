// remote/row-changes.js - B-3108 (v2.0.358): reads only the pieces of the computer's state row that changed (the computer's side: lib/payload-sigs.js).
// First the row's list of pieces (about 8 KB), then the pieces that differ, put into an untouched copy of the last state. The page always gets a fresh copy,
// exactly as after a whole read, so a tap's guess painted on the last one never stays. More than MAX_PARTS changed, or another set of pieces: the whole row.
(function (root) {
  "use strict";
  const MAX_PARTS = 12;
  const clone = typeof structuredClone === "function" ? (v) => structuredClone(v) : (v) => JSON.parse(JSON.stringify(v));
  let held = null; // { id, sigs, base }

  // A whole read came in: keep it. Without a list (an older computer) nothing is held and the page reads as before.
  function hold(id, payload) {
    const sigs = payload && payload.sigs;
    if (payload) delete payload.sigs;
    held = sigs && typeof sigs === "object" ? { id: String(id), sigs, base: clone(payload) } : null;
  }
  const ready = (id) => !!held && held.id === String(id);
  function setAt(base, path, value) {
    const keys = path.split(".");
    let o = base;
    for (const k of keys.slice(0, -1)) { if (!o[k] || typeof o[k] !== "object") return false; o = o[k]; }
    o[keys[keys.length - 1]] = value;
    return true;
  }
  // -> { inline: [[path, value]], ask: [path] } | null (read the whole row)
  function diff(old, now) {
    const names = Object.keys(now);
    if (names.length !== Object.keys(old).length) return null;
    const inline = [], ask = [];
    for (const p of names) {
      if (!Object.prototype.hasOwnProperty.call(old, p)) return null;
      if (old[p] === now[p]) continue;
      if (String(now[p])[0] === "=") inline.push([p, JSON.parse(now[p].slice(1))]); else ask.push(p);
    }
    return ask.length > MAX_PARTS ? null : { inline, ask };
  }
  // -> { same } | { row, payload } | { whole: true } (read it all) | null (no answer)
  async function read(sb, id, since) {
    const mine = held;
    const where = `device_state?device_id=eq.${encodeURIComponent(id)}`;
    const first = await sb(`${where}&select=sigs:payload->sigs,updated_at,device_name${since ? `&updated_at=neq.${encodeURIComponent(since)}` : ""}&limit=1`);
    if (!first.ok || !Array.isArray(first.json) || held !== mine) return null;
    const row = first.json[0];
    if (!row) return since ? { same: true } : null;
    const d = row.sigs && typeof row.sigs === "object" ? diff(mine.sigs, row.sigs) : null;
    if (!d) return { whole: true };
    const sigs = { ...mine.sigs };
    const base = d.inline.length || d.ask.length ? clone(mine.base) : mine.base;
    for (const [p, v] of d.inline) { if (!setAt(base, p, v)) return { whole: true }; sigs[p] = row.sigs[p]; }
    if (d.ask.length) {
      const cols = d.ask.map((p, i) => `p${i}:payload->${p.split(".").join("->")}`).join(",");
      const got = await sb(`${where}&select=${cols},sigs:payload->sigs&limit=1`);
      if (!got.ok || !Array.isArray(got.json) || held !== mine) return null;
      const r = got.json[0];
      if (!r || !r.sigs) return { whole: true };
      // The row may have been written again in between: each piece is filed under the list that came WITH it, and the next look catches the rest.
      for (let i = 0; i < d.ask.length; i++) {
        const p = d.ask[i];
        if (r.sigs[p] === undefined || r[`p${i}`] === undefined || !setAt(base, p, r[`p${i}`])) return { whole: true };
        sigs[p] = r.sigs[p];
      }
    }
    held = { id: mine.id, sigs, base };
    return { row, payload: clone(base) };
  }
  root.ShopperRowChanges = Object.freeze({ hold, ready, read, drop() { held = null; }, _diff: diff });
})(typeof globalThis !== "undefined" ? globalThis : this);
