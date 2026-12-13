// remote/bank-chart-view.js - B-2717 idea 5: the phone's Virtual Bank 30-day balance line.
// The laptop works the series out (lib/bank-balance-days.js) and sends it in the dashboard payload (spend.bankDaily); this file only draws
// it with the laptop's chart code (self.ShopperChart = remote/cashflow-lib.js). Owns no numbers. drawTrendChart reads its host's width
// and bakes a 900 px fallback into a hidden container, so nothing is drawn until the Bank pane is on screen (shown() redraws).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let kept = null;
  let drawnKey = "";
  const visible = () => { const p = $("bankPane"); return !!(p && !p.hidden); };

  function usable(v) {
    return !!(v && Array.isArray(v.days) && Array.isArray(v.values) && v.days.length >= 2 && v.values.length === v.days.length && v.values.filter((x) => x != null).length >= 2);
  }
  // B-2717 review: the same rule as lib/bank-balance-days.js bankTickFormat (kept in step by test/v20272-b2717-bank-days) - fmtMoneyShort
  // when every tick gets its own label, else whole dollars with commas, or cents when the ticks are under a dollar apart.
  function tickFormat(ticks, short) {
    const t = (Array.isArray(ticks) ? ticks : []).map(Number).filter(Number.isFinite);
    if (typeof short === "function" && new Set(t.map(short)).size === t.length) return short;
    let step = Infinity;
    for (let i = 1; i < t.length; i++) step = Math.min(step, Math.abs(t[i] - t[i - 1]));
    const dp = step > 0 && step < 1 ? 2 : 0;
    return (v) => { const n = Number(v); return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }); };
  }
  function draw() {
    const host = $("bankChart");
    const C = self.ShopperChart;
    if (!host) return;
    if (!usable(kept) || !C || !C.drawTrendChart) { host.hidden = true; host.textContent = ""; drawnKey = ""; return; }
    host.hidden = false;
    if (!visible()) return; // wait for the pane (a hidden host is 0 px wide)
    const key = JSON.stringify([kept.days[0], kept.values, kept.ticks, host.clientWidth]);
    if (key === drawnKey && host.firstChild) return;
    drawnKey = key;
    C.drawTrendChart(host, {
      days: kept.days,
      lines: [{ values: kept.values, cls: "s-mark-1", label: "Balance" }],
      ticks: kept.ticks,
      yFormat: tickFormat(kept.ticks, C.fmtMoneyShort),
      height: 160,
      title: "Virtual Bank balance, last 30 days",
    });
  }
  function render(v) { kept = v || null; drawnKey = ""; draw(); }
  function shown() { drawnKey = ""; draw(); }

  let t = null; // a rotated phone: draw again at the new width
  window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(draw, 150); });

  self.ShopperBankChart = Object.freeze({ render, shown });
})();
