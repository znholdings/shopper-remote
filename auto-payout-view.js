// remote/auto-payout-view.js - B-2670: the "Automatic payout" lines on the phone's Disbursement card (Cash tab).
//
// Draws the copy Main put on the cash-flow model (model.autoPayout, lib/auto-payout.js phoneAutoPayout): the switch, where it runs (the Payout
// copy, B-2670 round 2), the Seller Central probe, the next check and the last result - the SAME words as lib/auto-payout.js autoPayoutLines
// (the render test compares the phone with the computers). The switch writes the shared Settings row directly (ShopperSettingsView.writeValue - the computers take it on their next minute, even
// with the Main off) and then tells the Main at once (autoPayoutToggle -> SHOPPER_AUTO_PAYOUT_SET). Turning it ON asks once more; OFF is one tap.
// Never calls Amazon. remote/disbursement-view.js mounts it right under the card's heading.
// Round 3 (v2.0.251): "Pull now" (asks once more) sends the phone command autoPayoutNow - the Main hands it to the Payout copy, which presses
// Seller Central's Request Payment (Standard Orders) once; one press per 24 h still applies there. Words = lib/auto-payout.js autoPayoutLines.
(function () {
  "use strict";
  const KEY = "shopperAutoPayout";
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const STYLE = ".apo-block{margin:4px 0 8px;padding:8px 10px;border:1px solid rgba(127,127,127,.35);border-radius:8px}" +
    ".apo-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px}.apo-status{font-weight:600}" +
    ".apo-btns{display:flex;flex-wrap:wrap;gap:6px}.apo-btns .s-btn{font-size:.85rem;padding:5px 12px}.apo-block p{margin:4px 0 0;overflow-wrap:anywhere}.apo-warn{color:#9a5b00}";
  const CONFIRM = "Turn on the automatic payout? Every night from 7 PM the Payout copy presses Request Payment on Seller Central (Standard Orders) once - never twice in 24 hours. On Sundays, right after the nightly payout, it also presses it once on Invoiced Orders."; // = cashflow/auto-payout-block.js APO_CONFIRM_TEXT
  const SETUP = "Runs on the Payout copy (second Chrome profile on the Optiplex)"; // lib/auto-payout.js AUTO_PAYOUT_SETUP_WORDS
  const NOTE = "Presses Request Payment on Seller Central's Standard Orders row once a night - never twice in 24 hours. Once a week (Sundays, right after the nightly payout) it also presses it on the Invoiced Orders row."; // AUTO_PAYOUT_PRESS_NOTE
  const PULL_ASK = "Pull the Standard Orders payout now? The Payout copy presses Request Payment on Seller Central once (never twice in 24 hours)."; // AUTO_PAYOUT_PULL_CONFIRM_TEXT
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  // Central time words, the same rule as lib/auto-payout.js whenText.
  function ct(ms) {
    const o = {};
    for (const p of new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms))) o[p.type] = p.value;
    return { day: o.year + "-" + o.month + "-" + o.day, hour: Number(o.hour) };
  }
  function whenText(ms, now) {
    const d = ct(ms).day, t = ct(now).day;
    const tm = new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
    const tomorrow = new Date(Date.parse(t + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
    if (d === t) return (ct(ms).hour >= 17 ? "Tonight " : "Today ") + tm;
    if (d === tomorrow) return "Tomorrow " + tm;
    return WD[new Date(d + "T12:00:00Z").getUTCDay()] + " " + Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + " " + tm;
  }
  // B-2712: stored / old texts always carry the date (lib/auto-payout.js absWhenText).
  function absWhen(ms) {
    const d = ct(ms).day;
    return WD[new Date(d + "T12:00:00Z").getUTCDay()] + " " + Number(d.slice(5, 7)) + "/" + Number(d.slice(8, 10)) + " " + new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
  }
  const SIGNIN_NOT_SAVED = "Sign-in: not saved - Shopper pushes you when Seller Central asks (save it in Settings on the Payout copy)"; // lib/auto-payout.js AUTO_PAYOUT_SIGNIN_NOT_SAVED
  function signInText(si) {
    if (!si || typeof si !== "object" || !si.saved) return SIGNIN_NOT_SAVED;
    const at = Number(si.lastAt);
    const part = si.lastAt != null && Number.isFinite(at) ? " \u00b7 last auto sign-in " + absWhen(at) + " - " + (si.lastOk ? "OK" : "failed: " + String(si.lastWhy || "").slice(0, 140)) : "";
    return "Sign-in: saved on the Payout copy" + part;
  }
  const ui = { testing: false, testNote: "", busy: false, confirm: false, pullAsk: false, pulling: false, warn: "", note: "", want: null, wantAt: 0, skipWant: null, skipAt: 0 };
  let last = { card: null, ap: null };

  function ensureStyle() {
    if (document.getElementById("apoStyle")) return;
    const s = el("style"); s.id = "apoStyle"; s.textContent = STYLE; document.head.append(s);
  }
  function remount() { if (last.card && last.card.isConnected) mount(last.card, last.ap); }

  async function setOn(on) {
    if (ui.busy) return;
    const V = self.ShopperSettingsView;
    const R = self.ShopperRemote;
    ui.busy = true; ui.confirm = false; ui.warn = ""; ui.note = "";
    remount();
    let saved = false;
    try {
      if (V && V.writeValue) {
        let cur = undefined;
        try { cur = V.readValue ? await V.readValue(KEY) : undefined; } catch (e) { cur = undefined; }
        const base = cur && typeof cur === "object" && !Array.isArray(cur) ? cur : {};
        const next = Object.assign({}, base, { on: on, startTime: base.startTime || "19:00", changedAt: Date.now() });
        delete next.skipNight; // B-2960: turning the switch off or on clears a skip
        saved = await V.writeValue(KEY, next);
      }
    } catch (e) { saved = false; }
    let sent = false;
    try { if (R && R.sendCommand && (!R.laptopOnline || R.laptopOnline())) sent = !!(await R.sendCommand("autoPayoutToggle", { on: on })); } catch (e) { sent = false; }
    ui.busy = false;
    if (!saved && !sent) ui.warn = "Not saved - the phone could not reach Shopper's store. Try again.";
    else {
      ui.want = on; ui.wantAt = Date.now();
      ui.skipWant = ""; ui.skipAt = Date.now(); // B-2960
      ui.note = on ? "On - the computers take it within a minute." : "Off - Shopper will not pull a payout" + (saved ? "." : " (sent to the main computer).");
    }
    remount();
  }

  // B-2960: "Skip tonight" / "Undo skip" (night null). The shared setting first (works with the Main off), then autoPayoutSkip.
  async function skipTonight(night) {
    if (ui.busy) return;
    const V = self.ShopperSettingsView;
    const R = self.ShopperRemote;
    ui.busy = true; ui.warn = ""; ui.note = "";
    remount();
    let saved = false;
    try {
      if (V && V.writeValue && V.readValue) {
        const cur = await V.readValue(KEY);
        // only onto a row that reads ON - a skip must never write the switch back on
        if (cur && typeof cur === "object" && cur.on === true) {
          const next = Object.assign({}, cur);
          if (night) next.skipNight = night; else delete next.skipNight;
          saved = await V.writeValue(KEY, next);
        }
      }
    } catch (e) { saved = false; }
    let sent = false;
    try { if (R && R.sendCommand && (!R.laptopOnline || R.laptopOnline())) sent = !!(await R.sendCommand("autoPayoutSkip", { night: night })); } catch (e) { sent = false; }
    ui.busy = false;
    if (!saved && !sent) ui.warn = "Not saved - the phone could not reach Shopper's store. Try again.";
    else { ui.skipWant = night || ""; ui.skipAt = Date.now(); }
    remount();
  }
  // lib/auto-payout.js autoPayoutLines' skip rules (the same words): -> { button, send, next, warn }
  function skipLines(d, on, now) {
    const out = { button: "", send: null, next: "", warn: "" };
    if (!on || !d || !d.payoutCopy) return out;
    const today = ct(now).day;
    const skipNight = ui.skipWant != null && now - ui.skipAt < 120000 ? ui.skipWant : String(d.skipNight || "");
    const night = d.night && typeof d.night === "object" ? d.night : null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(skipNight) && skipNight >= today) {
      let t = night && night.key === skipNight && Number(night.nextAt) > 0 ? Number(night.nextAt) : null;
      if (t == null && Number(d.nextAt) > 0 && ct(Number(d.nextAt)).day > skipNight) t = Number(d.nextAt);
      out.next = "Skipping tonight - next pull: " + (t != null ? absWhen(t) : "worked out on the Payout copy");
      out.button = "Undo skip";
    } else if (night && night.key === today) {
      out.button = "Skip tonight";
      out.send = night.key;
      if (night.at != null && Number(night.at) - now <= 10 * 60 * 1000) out.warn = "The pull is due now or within 10 minutes - a skip may not arrive in time.";
    }
    return out;
  }

  // Round 3: Pull now -> autoPayoutNow (the Main hands it to the Payout copy).
  async function pullNow() {
    if (ui.pulling) return;
    const R = self.ShopperRemote;
    ui.pulling = true; ui.pullAsk = false; ui.warn = ""; ui.note = "";
    remount();
    let sent = false;
    try { if (R && R.sendCommand && (!R.laptopOnline || R.laptopOnline())) sent = !!(await R.sendCommand("autoPayoutNow", {})); } catch (e) { sent = false; }
    ui.pulling = false;
    if (sent) { ui.note = "Sent - the Payout copy pulls within a minute and pushes the result."; ui.skipWant = null; } // B-2960: Pull now clears a skip
    else ui.warn = "Not sent - the main computer is not reachable. Try again.";
    remount();
  }

  function blockEl(ap) {
    const now = Date.now();
    const d = ap && typeof ap === "object" ? ap : null;
    // a tap just made wins over an older copy from Main for 2 minutes
    if (ui.want != null && d && Number(d.at) > ui.wantAt && d.on === ui.want) ui.want = null;
    const on = ui.want != null && now - ui.wantAt < 120000 ? ui.want : !!(d && d.on);
    const w = el("div", "apo-block");
    const row = el("div", "apo-row");
    row.append(el("span", "apo-status", on ? "Auto payout: on" : "Auto payout: off"));
    const btns = el("div", "apo-btns");
    if (ui.confirm) {
      const yes = el("button", "s-btn apo-yes", "Yes, turn on"); yes.type = "button"; yes.disabled = ui.busy;
      yes.addEventListener("click", () => setOn(true));
      const no = el("button", "s-btn apo-no", "Cancel"); no.type = "button";
      no.addEventListener("click", () => { ui.confirm = false; remount(); });
      btns.append(yes, no);
    } else {
      const b = el("button", "s-btn apo-toggle", ui.busy ? "Saving..." : on ? "Turn off" : "Turn on"); b.type = "button"; b.disabled = ui.busy;
      b.addEventListener("click", () => { if (on) setOn(false); else { ui.confirm = true; ui.pullAsk = false; ui.warn = ""; ui.note = ""; remount(); } });
      btns.append(b);
      if (d && d.payoutCopy) {
        if (ui.pullAsk) {
          const py = el("button", "s-btn apo-pull-yes", "Yes, pull now"); py.type = "button"; py.disabled = ui.pulling;
          py.addEventListener("click", () => pullNow());
          const pn = el("button", "s-btn apo-pull-no", "Cancel"); pn.type = "button";
          pn.addEventListener("click", () => { ui.pullAsk = false; remount(); });
          btns.append(py, pn);
        } else {
          const p = el("button", "s-btn apo-pull", ui.pulling ? "Sending..." : "Pull now"); p.type = "button"; p.disabled = ui.pulling;
          p.addEventListener("click", () => { ui.pullAsk = true; ui.warn = ""; ui.note = ""; remount(); });
          btns.append(p);
        }
      }
    }
    const sk = skipLines(d, on, now); // B-2960
    if (sk.button && !ui.confirm && !ui.pullAsk) {
      const s = el("button", "s-btn apo-skip", sk.button); s.type = "button"; s.disabled = ui.busy;
      s.addEventListener("click", () => skipTonight(sk.send));
      btns.append(s);
    }
    row.append(btns);
    w.append(row);
    if (ui.confirm) w.append(el("p", "cfm-note cfm-keep", CONFIRM));
    if (ui.pullAsk && !ui.confirm) w.append(el("p", "cfm-note cfm-keep apo-pull-ask", PULL_ASK));
    if (ui.warn) w.append(el("p", "cfm-note cfm-keep apo-warn", ui.warn));
    if (ui.note) w.append(el("p", "cfm-note cfm-keep", ui.note));
    const pc = d && d.payoutCopy && typeof d.payoutCopy === "object" ? d.payoutCopy : null;
    if (on) {
      let next = "";
      if (!pc) next = "Nothing runs until the Payout copy is set up";
      else if (d && Number.isFinite(Number(d.nextAt)) && Number(d.nextAt) > 0) next = (d.lastKind === "waiting" ? "Next check: " : "Next pull: ") + whenText(Number(d.nextAt), now) + (pc.name ? " (" + pc.name + ")" : ""); // B-2805: waiting on a greyed-out button = the next CHECK (lib/auto-payout.js autoPayoutLines)
      else next = "Next pull: worked out on the Payout copy";
      w.append(el("p", "cfm-note cfm-keep apo-next", sk.next || next));
      if (sk.warn) w.append(el("p", "cfm-note cfm-keep apo-warn apo-skip-warn", sk.warn));
    }
    if (d && d.lastText) w.append(el("p", "cfm-note cfm-keep apo-last", "Last: " + (d.lastAt != null && Number.isFinite(Number(d.lastAt)) ? absWhen(Number(d.lastAt)) + " - " : "") + d.lastText));
    if (on && d && d.invoiced && d.invoiced.line) w.append(el("p", "cfm-note cfm-keep apo-invoiced", d.invoiced.line)); // B-2807: worded by lib/auto-payout.js phoneAutoPayout (invoicedLines)
    if (on && d && d.invoiced && d.invoiced.last) w.append(el("p", "cfm-note cfm-keep apo-invoiced-last", d.invoiced.last));
    return w;
  }

  // B-2712: setup, probe, note, sign-in + Test sign-in - go into the card's closed Details (same words as autoPayoutLines).
  function detailEl(ap, on) {
    const d = ap && typeof ap === "object" ? ap : null;
    const w = el("div", "apo-det");
    const pc = d && d.payoutCopy && typeof d.payoutCopy === "object" ? d.payoutCopy : null;
    w.append(el("p", "cfm-note cfm-keep apo-setup", pc ? SETUP + " - " + (pc.name || "Payout copy") + (pc.online ? "" : ", not seen for a while") : SETUP + " - not set up yet"));
    w.append(el("p", "cfm-note cfm-keep apo-probe", (d && d.probeText) || "Probe: not run yet"));
    if (on) w.append(el("p", "cfm-note cfm-keep apo-note", NOTE));
    w.append(el("p", "cfm-note cfm-keep apo-signin", signInText(d && d.signIn)));
    if (pc) {
      const t = el("button", "s-btn apo-signin-test", ui.testing ? "Sending..." : "Test sign-in"); t.type = "button"; t.disabled = ui.testing;
      t.addEventListener("click", () => testSignIn());
      w.append(t);
    }
    if (ui.testNote) w.append(el("p", "cfm-note cfm-keep apo-signin-note", ui.testNote));
    return w;
  }
  async function testSignIn() {
    if (ui.testing) return;
    const R = self.ShopperRemote;
    ui.testing = true; ui.testNote = "";
    remount();
    let sent = false;
    try { if (R && R.sendCommand && (!R.laptopOnline || R.laptopOnline())) sent = !!(await R.sendCommand("autoPayoutSignInTest", {})); } catch (e) { sent = false; }
    ui.testing = false;
    ui.testNote = sent ? "Sent to the Payout copy - it tests on its next minute" : "Not sent - the main computer is not reachable. Try again.";
    remount();
  }

  // card = the Disbursement card (section.dsb-card); ap = model.autoPayout (may be null on an older Main).
  function mount(card, ap) {
    if (!card) return;
    ensureStyle();
    last = { card: card, ap: ap || null };
    const old = card.querySelector(".apo-block");
    const node = blockEl(ap || null);
    const oldDet = card.querySelector(".apo-det");
    if (oldDet) oldDet.remove();
    const host = card.querySelector(".dsb-details-body");
    const dd = detailEl(ap || null, !!(ui.want != null && Date.now() - ui.wantAt < 120000 ? ui.want : ap && ap.on));
    if (host) host.prepend(dd); else node.append(dd);
    if (old) { old.replaceWith(node); return; }
    const head = card.querySelector(".cfm-card-head");
    if (head && head.nextSibling) card.insertBefore(node, head.nextSibling);
    else card.append(node);
  }
  self.ShopperAutoPayoutView = { mount: mount };
})();
