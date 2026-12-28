// remote/disbursement-mini-view.js - B-2761: the small "Disbursement" card on the phone Home (replaces the Bank Balances tile).
// Draws the `mini` Main built (lib/disbursement-mini.js dsbMini, 7 bars) and carried on the Home data (extra.disburse.mini). Display only; the one button is "Read now" in the empty state.
// Same classes / look as lib/disbursement-mini-view.js. self.ShopperDsbMini.render(box, mini). Read now = remote/disbursement-view.js's readNow (one flow for both cards).
(function () {
  "use strict";
  const STYLE = ".dsm{display:flex;flex-direction:column;gap:4px;min-width:0}.dsm-label{font-size:.85rem;color:var(--s-text-muted)}" +
    ".dsm-amt{font-size:1.9rem;font-weight:800;line-height:1.05;color:var(--s-accent,var(--s-violet));font-variant-numeric:tabular-nums;letter-spacing:-.015em;overflow-wrap:anywhere;white-space:normal}" +
    ".dsm-amt-off{font-size:1.2rem;font-weight:700;color:var(--s-text-muted);letter-spacing:0}.dsm-read{align-self:flex-start;font-size:.8rem;padding:4px 10px}.dsm-read:disabled{opacity:.6}" +
    ".dsm-phone{container-type:inline-size}.dsm-bars{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;margin:6px 0 2px}.dsm-col{min-width:0;display:flex;flex-direction:column;align-items:center}" +
    // B-3016: the whole-dollar amount under each bar, flat; turned only where the seven columns are too narrow for it (five figures need more room)
    ".dsm-band{display:flex;justify-content:center;align-items:flex-start;margin-top:4px}.dsm-phone .dsm-val{font:500 11px/12px var(--s-font)!important;font-variant-numeric:tabular-nums;letter-spacing:0!important;white-space:nowrap;color:var(--s-text-muted)}" +
    "@container (max-width:276px){.dsm-bars .dsm-band{height:44px}.dsm-bars .dsm-val{writing-mode:vertical-rl;transform:rotate(180deg)}}" +
    "@container (max-width:318px){.dsm-bars.dsm-long .dsm-band{height:44px}.dsm-bars.dsm-long .dsm-val{writing-mode:vertical-rl;transform:rotate(180deg)}}" +
    ".dsm-area{width:100%;height:56px;display:flex;align-items:flex-end;justify-content:center}.dsm-bar{display:flex;flex-direction:column;width:100%;max-width:32px;min-height:2px;border-radius:5px 5px 2px 2px;overflow:hidden}.dsm-bar i{display:block;min-height:0}" +
    ".dsm-solid{background:linear-gradient(to bottom,var(--s-accent,var(--s-violet)),color-mix(in srgb,var(--s-accent,var(--s-violet)) 80%,var(--s-surface)))}.dsm-est{background:repeating-linear-gradient(45deg,color-mix(in srgb,var(--s-accent,var(--s-violet)) 45%,transparent) 0 3px,transparent 3px 6px)}" +
    ".dsm-col:not(.dsm-tonight) .dsm-bar{opacity:.8}.dsm-day{margin-top:3px;font-size:10px;line-height:14px;color:var(--s-text-muted);white-space:nowrap}" +
    ".dsm-pill{font-size:9px;font-weight:700;letter-spacing:0;line-height:1;padding:2px 4px;border-radius:999px;color:var(--s-accent,var(--s-violet));border:1px solid var(--s-accent,var(--s-violet))}" +
    ".dsm-status{margin:2px 0 0;font-size:.8rem;color:var(--s-text-muted);overflow-wrap:anywhere}.dsm-warn{color:var(--s-yellow-ink,var(--s-orange-ink));font-weight:700}" +
    ":root .dsm-phone .dsm-day.dsm-pill.dsm-pill{font:700 9px/1 var(--s-font)!important;letter-spacing:0!important;text-transform:none!important;padding:2px 4px!important}" +
    ":root[data-theme=retro] .dsm-bar,:root[data-theme=retro] .dsm-pill{border-radius:0}";
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  function ensureStyle() {
    if (document.getElementById("dsmStyle")) return;
    const s = el("style"); s.id = "dsmStyle"; s.textContent = STYLE; document.head.append(s);
  }
  let last = { box: null, mini: null };
  let subscribed = false;
  function render(box, mini) {
    if (!box) return;
    ensureStyle();
    last = { box, mini };
    const V = self.ShopperDisbursementView;
    if (V && V.onChange && !subscribed) { subscribed = true; V.onChange(() => { if (last.box && last.box.isConnected) render(last.box, last.mini); }); }
    const m = mini || { known: false, bars: [], tonightText: "Not read yet", readAt: null };
    const p = !m.known && V && V.pendingFor ? V.pendingFor(m.readAt) : { reading: false, warn: "" }; // only the empty card asks (it must not end the Cash card's own Read now state)
    box.textContent = "";
    box.classList.add("dsm", "dsm-phone");
    if (m.known && m.labelText) box.append(el("div", "dsm-label", m.labelText));
    box.append(el("div", m.known ? "dsm-amt" : "dsm-amt dsm-amt-off", m.tonightText));
    if (!m.known && V && V.readNow && self.ShopperRemote && self.ShopperRemote.sendCommand) {
      const b = el("button", "dsm-read s-btn", p.reading ? "Reading Amazon..." : "Read now");
      b.type = "button"; b.disabled = p.reading;
      b.addEventListener("click", (e) => { e.stopPropagation(); V.readNow(m.readAt || 0); });
      b.addEventListener("keydown", (e) => e.stopPropagation());
      box.append(b);
    }
    if (!m.known && p.warn) box.append(el("p", "dsm-status dsm-warn", p.warn));
    if (m.known && Array.isArray(m.bars) && m.bars.length) {
      const max = Math.max(1, ...m.bars.map((b) => Math.max(0, b.cents || 0)));
      const chart = el("div", "dsm-bars");
      chart.setAttribute("role", "img");
      chart.setAttribute("aria-label", "Disbursement: tonight and the next " + (m.bars.length - 1) + " nights");
      m.bars.forEach((b) => {
        const col = el("div", "dsm-col" + (b.isTonight ? " dsm-tonight" : ""));
        col.title = b.tip || "";
        const bar = el("div", "dsm-bar");
        bar.style.height = Math.max(0, Math.round((Math.max(0, b.cents || 0) / max) * 100)) + "%";
        if (b.rest) { const e = el("i", "dsm-est"); e.style.flexGrow = String(b.rest); bar.append(e); }
        if (b.solid) { const s = el("i", "dsm-solid"); s.style.flexGrow = String(b.solid); bar.append(s); }
        const area = el("div", "dsm-area"); area.append(bar);
        const amt = b.unknown ? "-" : (b.cents < 0 ? "-$" : "$") + Math.round(Math.abs(b.cents || 0) / 100).toLocaleString("en-US"); // unknown first: it carries 0 cents too
        if (amt.length >= 7) chart.classList.add("dsm-long");
        const band = el("div", "dsm-band"); band.append(el("span", "dsm-val", amt));
        col.append(area, band, el("span", b.isTonight ? "dsm-day dsm-pill" : "dsm-day", b.isTonight ? b.pill || "Tonight" : String(b.label || "").slice(0, 1)));
        chart.append(col);
      });
      box.append(chart);
    }
    if (m.known && m.statusText) box.append(el("p", m.warn ? "dsm-status dsm-warn" : "dsm-status", m.statusText));
  }
  self.ShopperDsbMini = { render };
})();
