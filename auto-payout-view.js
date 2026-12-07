// remote/auto-payout-view.js - B-2670: the "Automatic payout" lines on the phone's Disbursement card (Cash tab).
//
// Draws the copy Main put on the cash-flow model (model.autoPayout, lib/auto-payout.js phoneAutoPayout): the switch, where it runs (the Payout
// copy, B-2670 round 2), the Seller Central probe, the next check and the last result - the SAME words as lib/auto-payout.js autoPayoutLines
// (the render test compares the phone with the computers). The switch writes the shared Settings row directly (ShopperSettingsView.writeValue - the computers take it on their next minute, even
// with the Main off) and then tells the Main at once (autoPayoutToggle -> SHOPPER_AUTO_PAYOUT_SET). Turning it ON asks once more; OFF is one tap.
// Never calls Amazon. remote/disbursement-view.js mounts it right under the card's heading.
(function () {
  "use strict";
  const KEY = "shopperAutoPayout";
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const STYLE = ".apo-block{margin:4px 0 8px;padding:8px 10px;border:1px solid rgba(127,127,127,.35);border-radius:8px}" +
    ".apo-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px}.apo-status{font-weight:600}" +
    ".apo-btns{display:flex;flex-wrap:wrap;gap:6px}.apo-btns .s-btn{font-size:.85rem;padding:5px 12px}.apo-block p{margin:4px 0 0;overflow-wrap:anywhere}.apo-warn{color:#9a5b00}";
  const CONFIRM = "Turn on the automatic payout? Every night from 7 PM the Payout copy checks Seller Central. It does not press Disburse yet - that part is built after the Seller Central probe.";
  const SETUP = "Runs on the Payout copy (second Chrome profile on the Optiplex)"; // lib/auto-payout.js AUTO_PAYOUT_SETUP_WORDS
  const NOTE = "Shopper does not press Disburse yet - that part is built after the Seller Central probe.";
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
  const ui = { busy: false, confirm: false, warn: "", note: "", want: null, wantAt: 0 };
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
        saved = await V.writeValue(KEY, Object.assign({}, base, { on: on, startTime: base.startTime || "19:00", changedAt: Date.now() }));
      }
    } catch (e) { saved = false; }
    let sent = false;
    try { if (R && R.sendCommand && (!R.laptopOnline || R.laptopOnline())) sent = !!(await R.sendCommand("autoPayoutToggle", { on: on })); } catch (e) { sent = false; }
    ui.busy = false;
    if (!saved && !sent) ui.warn = "Not saved - the phone could not reach Shopper's store. Try again.";
    else {
      ui.want = on; ui.wantAt = Date.now();
      ui.note = on ? "On - the computers take it within a minute." : "Off - Shopper will not pull a payout" + (saved ? "." : " (sent to the main computer).");
    }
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
    row.append(el("span", "apo-status", on ? "Automatic payout: on" : "Automatic payout: off"));
    const btns = el("div", "apo-btns");
    if (ui.confirm) {
      const yes = el("button", "s-btn apo-yes", "Yes, turn on"); yes.type = "button"; yes.disabled = ui.busy;
      yes.addEventListener("click", () => setOn(true));
      const no = el("button", "s-btn apo-no", "Cancel"); no.type = "button";
      no.addEventListener("click", () => { ui.confirm = false; remount(); });
      btns.append(yes, no);
    } else {
      const b = el("button", "s-btn apo-toggle", ui.busy ? "Saving..." : on ? "Turn off" : "Turn on"); b.type = "button"; b.disabled = ui.busy;
      b.addEventListener("click", () => { if (on) setOn(false); else { ui.confirm = true; ui.warn = ""; ui.note = ""; remount(); } });
      btns.append(b);
    }
    row.append(btns);
    w.append(row);
    if (ui.confirm) w.append(el("p", "cfm-note cfm-keep", CONFIRM));
    if (ui.warn) w.append(el("p", "cfm-note cfm-keep apo-warn", ui.warn));
    if (ui.note) w.append(el("p", "cfm-note cfm-keep", ui.note));
    const pc = d && d.payoutCopy && typeof d.payoutCopy === "object" ? d.payoutCopy : null;
    w.append(el("p", "cfm-note cfm-keep apo-setup", pc ? SETUP + " - " + (pc.name || "Payout copy") + (pc.online ? "" : ", not seen for a while") : SETUP + " - not set up yet"));
    w.append(el("p", "cfm-note cfm-keep apo-probe", (d && d.probeText) || "Probe: not run yet"));
    if (on) {
      let next = "";
      if (!pc) next = "Nothing runs until the Payout copy is set up";
      else if (d && Number.isFinite(Number(d.nextAt)) && Number(d.nextAt) > 0) next = "Next check: " + whenText(Number(d.nextAt), now) + (pc.name ? " (" + pc.name + ")" : "");
      else next = "Next check: worked out on the Payout copy";
      w.append(el("p", "cfm-note cfm-keep apo-next", next));
      w.append(el("p", "cfm-note cfm-keep apo-note", NOTE));
    }
    if (d && d.lastText) w.append(el("p", "cfm-note cfm-keep apo-last", "Last: " + d.lastText));
    return w;
  }

  // card = the Disbursement card (section.dsb-card); ap = model.autoPayout (may be null on an older Main).
  function mount(card, ap) {
    if (!card) return;
    ensureStyle();
    last = { card: card, ap: ap || null };
    const old = card.querySelector(".apo-block");
    const node = blockEl(ap || null);
    if (old) { old.replaceWith(node); return; }
    const head = card.querySelector(".cfm-card-head");
    if (head && head.nextSibling) card.insertBefore(node, head.nextSibling);
    else card.append(node);
  }
  self.ShopperAutoPayoutView = { mount: mount };
})();
