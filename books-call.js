// remote/books-call.js - B-2547 (phone Books parity, part 1): ONE helper the new Books views use to ask the Main computer something and read
// the answer back (the same send -> waitFor -> readCommand the pick flow uses). Never throws. Resolves
//   { ok:true, result }  or  { ok:false, why }   - `why` is the Main computer's own reason ("ok:false" is shown on the phone, never swallowed).
(function () {
  "use strict";
  const WAIT_MS = 90 * 1000;
  async function call(name, payload, opts) {
    const R = self.ShopperRemote;
    if (!R || !R.sendCommand) return { ok: false, why: "Not connected." };
    if (R.laptopOnline && !R.laptopOnline()) return { ok: false, why: (self.ShopperOfflineWords ? self.ShopperOfflineWords.say("nothing was sent.") : "The main computer hasn't checked in - nothing was sent.") };
    let id = null;
    try { id = await R.sendCommand(name, payload || {}); } catch (e) { id = null; }
    if (!id) return { ok: false, why: "Not sent - the phone could not reach the laptop's relay. Try again." };
    let status = "done";
    try {
      if (R.waitFor) status = await Promise.race([R.waitFor(id), new Promise((r) => setTimeout(() => r("timeout"), (opts && opts.waitMs) || WAIT_MS))]);
    } catch (e) { status = "done"; }
    let row = null;
    try { if (R.readCommand) row = await R.readCommand(id); } catch (e) { row = null; }
    const res = row && row.result && typeof row.result === "object" ? row.result : null;
    if (status === "timeout") return { ok: false, why: "No answer from the laptop yet - try again in a moment." };
    if (status !== "done") return { ok: false, why: String((res && (res.error || res.reason)) || (row && row.reason) || status).slice(0, 300) };
    if (res && res.ok === false) return { ok: false, why: String(res.error || res.reason || "the laptop said no").slice(0, 300), result: res };
    if (res && res.truncated) return { ok: false, why: "The laptop's answer was too big to send - narrow it down and try again." };
    return { ok: true, result: res || {} };
  }
  self.ShopperBooksCall = Object.freeze({ call });
})();
