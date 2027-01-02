// remote/disbursement-view.js - B-2657: the phone's "Disbursement" card (top of the Cash tab) and the two renames.
// Draws the copy Main stored on the cash-flow model (model.disbursement, lib/disbursement-view.js phoneDisbursement). Never reads Amazon.
// Loaded before cashflow-view.js is used; cashflow-view.js calls ShopperDisbursementView.mount(body, model) after it lays the tab out.
(function () {
  "use strict";
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const PART_LABEL = { released: "Held by Amazon (maturity date, timed by Shopper's release rule)", placeholder: "Held by Amazon (not delivered yet, timed by Shopper's release rule)", split: "Shopper's estimate", charges: "fees (typical per night, measured)", refunds: "refunds", saleDayEst: "Shopper's estimate (sales not on Amazon's list yet)", inbound: "inbound shipping / placement fees (from your shipments)" };
  const money = (c) => (c < 0 ? "-$" : "$") + Math.round(Math.abs(c) / 100).toLocaleString("en-US");
  const short = (c) => (Math.abs(c) >= 100000 ? (c < 0 ? "-$" : "$") + (Math.abs(c) / 100000).toFixed(1).replace(/\.0$/, "") + "k" : money(c));
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const wd = (d) => WD[new Date(d + "T12:00:00Z").getUTCDay()];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  // B-2714: the same executive bars as the laptop's Cash Flow page (cashflow/disbursement.css): slim rounded columns, a gradient on the money Amazon holds,
  // a quiet hatch for the estimate, a "Tonight" pill, and every 2nd amount / day label hidden (first and last kept) so labels never touch at 390 px.
  const STYLE = ".dsb-big{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:2px 0 4px}.dsb-label{opacity:.75;font-size:.9rem}.dsb-value{font-size:1.7rem;line-height:1.1}" +
    ".dsb-bars{display:flex;align-items:flex-end;gap:3px;height:176px;margin:12px 0 4px}.dsb-col{position:relative;flex:1 1 0;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;text-align:center}" +
    ".dsb-bar{display:flex;flex-direction:column;flex:none;min-height:2px;width:100%;max-width:56px;height:calc(var(--p,1)*(100% - 44px)) !important;border-radius:6px 6px 2px 2px;overflow:hidden;margin-top:2px}.dsb-bar i{display:block;min-height:0}" +
    ".dsb-solid,.dsb-key-solid{background:linear-gradient(to bottom,var(--s-accent,var(--s-violet)),color-mix(in srgb,var(--s-accent,var(--s-violet)) 80%,var(--s-surface)))}.dsb-est,.dsb-key-est{background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--s-accent,var(--s-violet)) 45%,transparent) 0 3px,transparent 3px 6px)}" +
    ".dsb-read-now{font-size:.8rem;padding:4px 10px}.dsb-read-now:disabled{opacity:.6}.dsb-card .cfm-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px}" +
    ".dsb-key-solid,.dsb-key-est{display:inline-block;width:11px;height:11px;margin-right:5px;vertical-align:-1px;border-radius:3px}" +
    ".dsb-amt,.dsb-day{flex:none;font-size:11px;line-height:16px;height:16px;white-space:nowrap;font-variant-numeric:tabular-nums}.dsb-amt{font-weight:600}.dsb-day{opacity:.7;margin-top:2px}" +
    ".dsb-bars .dsb-col:nth-child(even):not(:last-child) :is(.dsb-amt,.dsb-day),.dsb-bars .dsb-col:nth-last-child(2):not(:first-child) :is(.dsb-amt,.dsb-day){visibility:hidden}" +
    ".dsb-tonight{position:absolute;left:0;bottom:calc(var(--p,1)*(100% - 44px) + 38px);z-index:1;font-size:9px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;line-height:1;padding:3px 6px;border-radius:999px;color:var(--s-accent,var(--s-violet));background:var(--s-surface);border:1px solid var(--s-accent,var(--s-violet));white-space:nowrap}" +
    ":root[data-theme=retro] .dsb-bar,:root[data-theme=retro] .dsb-tonight{border-radius:0}.dsb-warn{color:var(--s-yellow-ink)}";
  function ensureStyle() {
    if (document.getElementById("dsbStyle")) return;
    const s = el("style"); s.id = "dsbStyle"; s.textContent = STYLE; document.head.append(s);
  }
  // B-2665: "Read now" - asks the Main computer (R.sendCommand "disbursementReadNow"); "Reading Amazon..." until the model's disbursement.readAt changes, 2 min at most.
  const READ_NOW_WAIT_MS = 2 * 60 * 1000;
  let pending = null; // { base, at, warn, timer }
  let last = { body: null, m: null };
  const readAtOf = (d) => (d && Number.isFinite(Number(d.readAt)) ? Number(d.readAt) : 0);
  const subs = []; // B-2761: the Home's small card follows the same Read now state
  function remount() { if (last.body) mount(last.body, last.m); subs.forEach((f) => { try { f(); } catch (e) { /* display only */ } }); }
  // B-2761: what the Read now button should say for a card whose stored read is `readAt` (the new read landing ends it).
  function pendingFor(readAt) {
    if (pending && (Number.isFinite(Number(readAt)) ? Number(readAt) : 0) !== pending.base) { clearTimeout(pending.timer); pending = null; }
    return { reading: !!(pending && !pending.warn), warn: pending ? pending.warn : "" };
  }
  const baseOf = (b) => (b != null && Number.isFinite(Number(b)) ? Number(b) : readAtOf(last.m && last.m.disbursement));
  async function readNow(baseReadAt) {
    const R = self.ShopperRemote;
    if (!R || !R.sendCommand || (pending && !pending.warn)) return;
    if (R.laptopOnline && !R.laptopOnline()) { pending = { base: baseOf(baseReadAt), at: Date.now(), warn: (self.ShopperOfflineWords ? self.ShopperOfflineWords.say("nothing was sent.") : "The main computer hasn't checked in - nothing was sent.") }; remount(); return; }
    pending = { base: baseOf(baseReadAt), at: Date.now(), warn: "", timer: null };
    const mine = pending;
    remount();
    mine.timer = setTimeout(() => { if (pending === mine) { mine.warn = "No answer from the main computer yet"; mine.timer = null; remount(); } }, READ_NOW_WAIT_MS);
    let id = null;
    try { id = await R.sendCommand("disbursementReadNow", {}); } catch (e) { id = null; }
    if (pending !== mine) return;
    if (!id) { clearTimeout(mine.timer); mine.warn = "Not sent - the phone could not reach the laptop's relay. Try again."; remount(); return; }
    let status = "done";
    try { if (R.waitFor) status = await R.waitFor(id); } catch (e) { status = "done"; }
    let row = null;
    try { if (R.readCommand) row = await R.readCommand(id); } catch (e) { row = null; }
    const res = row && row.result && typeof row.result === "object" ? row.result : null;
    if (pending !== mine) return;
    if (status !== "timeout" && (status !== "done" || (res && res.ok === false))) { clearTimeout(mine.timer); mine.warn = String((res && res.error) || (row && row.reason) || status).slice(0, 160); remount(); }
  }
  function cardEl(d) {
    const c = el("section", "cfm-card dsb-card");
    const h = el("div", "cfm-card-head");
    h.append(el("h3", "cfm-h", "Disbursement"));
    if (pending && readAtOf(d) !== pending.base) { clearTimeout(pending.timer); pending = null; } // the new read landed
    if (self.ShopperRemote && self.ShopperRemote.sendCommand) {
      const reading = !!(pending && !pending.warn);
      const b = el("button", "dsb-read-now s-btn", reading ? "Reading Amazon..." : "Read now");
      b.type = "button"; b.disabled = reading;
      b.addEventListener("click", () => { readNow(); });
      h.append(b);
    }
    c.append(h);
    if (self.ShopperWork) { // B-3037
      if (pending && !pending.warn) self.ShopperWork.show(c, { key: "dsb-read", text: "Reading Amazon...", startedAt: pending.at });
      else self.ShopperWork.clear("dsb-read");
    }
    if (pending && pending.warn) c.append(el("p", "cfm-note cfm-keep dsb-warn", pending.warn));
    if (!d) { c.append(el("div", "dsb-details-body")); c.append(el("p", "cfm-note cfm-keep", "Not read yet - press Read now, or Shopper reads it on the main computer every hour 3 - 10 PM (every 10 minutes around your request).")); return c; }
    const w = d.words || {};
    const big = el("div", "dsb-big");
    big.append(el("span", "dsb-label", w.labelText || "Tonight after 7 PM"), el("b", "dsb-value", w.tonightText || (d.tonight.cents == null ? "Not read" : money(d.tonight.cents))));
    c.append(big);
    const det = el("div", "dsb-details-body"); // B-2712: folded under one "Details" button (remote/fold-targets.js, key cash:dsbDetails); closed by default, remembered per viewer
    if (w.subText) det.append(el("p", "cfm-note cfm-keep", w.subText));
    for (const line of w.detailLines || []) det.append(el("p", "cfm-note cfm-keep dsb-detail", line));
    if (w.notReadText) c.append(el("p", "cfm-note cfm-keep dsb-warn", w.notReadText));
    // B-2722: tonight's own bar first (Main computes d.tonightBar - one definition); an older Main copy without it draws no tonight bar and NO pill
    const nights = [...(d.tonightBar ? [d.tonightBar] : []), ...(d.nights || []).filter((n) => !d.tonightBar || n.day > d.tonightBar.day)].slice(0, 14); // review: never two columns with one date (quick read after midnight)
    const max = Math.max(1, ...nights.map((n) => Math.max(0, n.cents || 0)));
    const chart = el("div", "dsb-bars");
    chart.setAttribute("role", "img");
    chart.setAttribute("aria-label", "Disbursement: tonight and the next 13 nights");
    nights.forEach((n) => {
      const col = el("div", "dsb-col");
      col.dataset.day = n.day; // B-3152
      const cents = n.cents == null ? 0 : n.cents;
      col.style.setProperty("--p", String(Math.max(0, cents) / max)); // B-2714: the bar's share of the column (CSS leaves room for the two labels)
      // review: solid = Amazon-dated (Main's amazonCents: exact times + the placeholder's own night); older copies: exact releases only. Same rule as lib/disbursement-view.js dsbBarParts.
      const total = Math.max(0, Math.round(Number(cents) || 0));
      const am = Number.isFinite(Number(n.amazonCents)) ? Number(n.amazonCents) : Number(n.parts && n.parts.released) || 0;
      const solid = n.isTonight ? n.solid : Math.min(total, Math.max(0, Math.round(am))), rest = n.isTonight ? n.rest : total - solid;
      const bar = el("div", "dsb-bar");
      if (rest) { const e = el("i", "dsb-est"); e.style.flexGrow = String(rest); bar.append(e); }
      if (solid) { const s = el("i", "dsb-solid"); s.style.flexGrow = String(solid); bar.append(s); }
      bar.style.height = Math.round((Math.max(0, cents) / max) * 100) + "%";
      const first = n.unknown ? `${wd(n.day)} ${md(n.day)}: not read` : `${wd(n.day)} ${md(n.day)}: ${money(cents)}`;
      col.title = [first].concat(n.isTonight ? (n.tip || []).map((p) => `${p[0]}: ${money(p[1])}`) : Object.entries(n.parts || {}).filter((p) => p[1]).map((p) => `${PART_LABEL[p[0]] || p[0]}: ${money(p[1])}`)).join("\n");
      if (n.isTonight) col.append(el("span", "dsb-tonight", n.pill || "Tonight")); // B-2714 / B-2722: only tonight's own column
      col.append(el("span", "dsb-amt", n.unknown ? "—" : short(cents).replace("$", "")), bar, // no "$" on the bar labels: "$3.2k" clipped at 390 px (B-2657 review)
        el("span", "dsb-day", md(n.day)));
      chart.append(col);
    });
    c.append(chart);
    const lg = el("div", "s-legend");
    const a = el("span"); a.append(el("i", "dsb-key-solid"), document.createTextNode("Held by Amazon (timing by Shopper's rule)"));
    const b = el("span"); b.append(el("i", "dsb-key-est"), document.createTextNode("Shopper's estimate"));
    lg.append(a, b);
    c.append(lg);
    det.append(el("p", "cfm-note cfm-keep", [w.lastRequestText, w.accuracyText, w.basisText].filter(Boolean).join(" · ")));
    if (w.aheadText) det.append(el("p", "cfm-note cfm-keep dsb-ahead", w.aheadText)); // B-2725: under the accuracy line (Main computes the words)
    c.append(det);
    return c;
  }
  // body = #cfmBody (already laid out); m = the cash-flow model. Puts the card first and renames the two payout labels.
  function mount(body, m) {
    if (!body) return;
    ensureStyle();
    last = { body, m };
    const old = body.querySelector(".dsb-card");
    if (old) old.remove();
    body.insertBefore(cardEl(m && m.disbursement), body.firstChild);
    if (self.ShopperAutoPayoutView) self.ShopperAutoPayoutView.mount(body.querySelector(".dsb-card"), m && m.autoPayout); // B-2670: the automatic payout switch
    if (self.ShopperCashFlowView && self.ShopperCashFlowView.nights) self.ShopperCashFlowView.nights(body.querySelector(".dsb-card .dsb-bars"), m && m.disbursement); // B-3152: V2, one date across the charts
    for (const b of body.querySelectorAll(".cfm-tabs button")) if (b.textContent === "Est. payout") b.textContent = "Est. payout (sale day)";
    for (const h of body.querySelectorAll(".cfm-h")) if (h.textContent === "Payouts: 7 / 14 / 30 days") h.textContent = "Estimated payouts: 7 / 14 / 30 days";
  }
  self.ShopperDisbursementView = { mount, readNow, pendingFor, onChange: (f) => { subs.push(f); } };
})();
