// remote/fba-view.js - B-510/B-511 (v4.61): the phone's FBA tab and its
// Dashboard card.
//
// ⚠ Owns no rules. Every calculation and every mark is the laptop's own
// lib/amzinv*.js / lib/fba-card.js code, bundled into fba-lib.js
// (self.ShopperFBA). This file wires the controls and draws - the same job
// amazon/inventory.js and dashboard/fba-card.js do on the laptop.
//
// Read-only: no command, no write, no Amazon pull. The range / $-Units /
// style / series controls start on the laptop's Chart settings and are then
// remembered on THIS phone only (localStorage) - a tap here never changes
// what the laptop shows.
(function () {
  "use strict";
  const F = self.ShopperFBA;
  const $ = (id) => document.getElementById(id);
  // B-605 / B-607 (v4.78): a new key, so every phone starts once on the new
  // defaults (30d, non-overlapping series) instead of an older saved pick.
  const VIEW_KEY = "shopperFbaPhoneView2";
  // B-1231 (v2.0.70): = lib/amzinv.js normalizeSettings' seriesVersion. A
  // series list this phone saved before it is dropped ONCE (the phone then
  // follows the laptop's list - the Full stack); a test holds the two equal.
  const PHONE_SERIES_VERSION = 6;
  const SPARK_W = 300, SPARK_H = 56;
  const NS = "http://www.w3.org/2000/svg";

  let data = null;          // the projection (payload.fba)
  let points = [];          // decoded + merged
  let lastKey = "";         // fingerprint of the projection last drawn
  // B-515 (v4.63): `trendlines` null = follow the laptop's setting.
  // B-1064 (v2.0.54): `seriesOpen` = the Series checklist is showing (this visit only).
  const view = { days: null, custom: null, customOpen: false, measure: null, style: null, table: false, moreChips: false, seriesOpen: false, trendSeries: null, trendlines: null, notes: false };

  function loadView() {
    try {
      const raw = JSON.parse(localStorage.getItem(VIEW_KEY) || "null");
      if (raw && typeof raw === "object") {
        for (const k of ["days", "measure", "style", "trendSeries"]) if (raw[k] != null) view[k] = raw[k];
        if (!(Number(raw.seriesVersion) >= PHONE_SERIES_VERSION)) view.trendSeries = null;
        view.table = !!raw.table;
        view.notes = !!raw.notes;
        if (typeof raw.trendlines === "boolean") view.trendlines = raw.trendlines;
      }
    } catch (_e) { /* private mode: the laptop's settings are used */ }
  }
  function saveView() {
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify({ days: view.days, measure: view.measure, style: view.style, trendSeries: view.trendSeries, seriesVersion: PHONE_SERIES_VERSION, table: view.table, trendlines: view.trendlines, notes: view.notes }));
    } catch (_e) { /* the page still draws */ }
  }
  loadView();

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function agoText(ms) {
    if (!ms) return "never";
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    return h < 48 ? h + " h ago" : Math.round(h / 24) + " days ago";
  }

  // The laptop's Chart settings, with this phone's own choices on top.
  function settings() {
    const s = (data && data.settings) || F.normalizeSettings(null);
    return F.normalizeSettings(Object.assign({}, s, view.trendSeries ? { trendSeries: view.trendSeries } : {}));
  }
  function measure() { return view.measure === "units" || view.measure === "value" ? view.measure : settings().measure; }
  function style() { return ["columns", "lines", "area"].includes(view.style) ? view.style : settings().style; }
  function trendlines() { return typeof view.trendlines === "boolean" ? view.trendlines : settings().showTrendlines !== false; }
  function days() {
    const s = settings();
    return s.presets.includes(view.days) ? view.days : s.defaultRange;
  }

  function setData(fba) {
    data = fba || null;
    points = data && data.available
      ? F.mergeFbaPoints(F.decodeFbaPoints(data.daily, data.keys), F.decodeFbaPoints(data.hourly, data.keys))
      : [];
  }

  // ------------------------------------------------------------ FBA tab
  function banner(host, text, kind) {
    const d = node("div", "ai-banner ai-banner-" + (kind || "info"));
    d.append(node("span", "ai-banner-icon", kind === "warn" ? "⚠" : kind === "error" ? "✖" : "ℹ"), node("span", null, text));
    host.append(d);
  }

  function renderBanners() {
    const host = $("fbaBanners");
    host.textContent = "";
    if (!data) return;
    if (!data.available) { banner(host, "Could not read the FBA history on the laptop: " + (data.loadError || "unknown error"), "error"); return; }
    if (data.connected === false) banner(host, "Amazon is not connected - paste the SP-API keys on the laptop's Settings page.", "warn");
    if (data.error) banner(host, "Last Amazon pull failed: " + data.error + " The figures below are from the last good pull.", "error");
    if (data.historyError) banner(host, "The last history row was NOT saved: " + data.historyError, "error");
    const s = settings();
    const dip = F.dipSignal(points, s.dip);
    if (self.ShopperInfoTip) self.ShopperInfoTip.add($("fbaOverTimeH"), dip.state === "warming" ? "Supply-squeeze warning starts once " + dip.need + " days of history exist (" + dip.have + " so far)." : "", { id: "fba-squeeze", label: "Supply-squeeze warning" });
    for (const a of F.fbaAlerts(points, s, { shipmentStalls: data.stall })) banner(host, a.text, "warn");
  }

  // B-2717: the always-visible line on an empty Right now card (the note above hides with Details off). The Refresh button asks the laptop
  // to read Amazon (the "spapiPull" command, the same one as Settings > Pull Amazon data); the figures show when the laptop answers.
  function nowEmpty(show) {
    let line = $("fbaNowEmpty");
    if (!line) {
      if (!show) return;
      line = node("p", "ai-note fba-now-empty");
      line.id = "fbaNowEmpty";
      const note = $("fbaNowNote");
      if (note && note.parentNode) note.parentNode.insertBefore(line, note.nextSibling); else return;
    }
    line.hidden = !show;
    if (!show || line.querySelector("[data-busy]")) return; // a pull is running: keep its button
    line.textContent = "";
    if (data && data.connected === false) { line.textContent = F.NOW_NOT_CONNECTED_TEXT; return; }
    line.append(document.createTextNode(F.NOW_NOT_READ_TEXT + " - "));
    const A = self.ShopperSettingsActions;
    if (A && A.spapiPullButton) line.append(A.spapiPullButton("Refresh"));
  }

  function renderNow() {
    const bars = $("fbaBars");
    bars.textContent = "";
    // B-566 (v4.74): one full stack (same lib code as the laptop page).
    const p = F.withLiveParts(points.length ? points[points.length - 1] : null, data.ordered);
    const nowSec = $("fbaNowSec");
    if (nowSec) nowSec.hidden = false; // B-2717: never a title-only card - an empty one says "Not read yet - Refresh"
    if (!p) { $("fbaNowNote").textContent = data.noHistorySheet ? F.NO_HISTORY_SHEET_NOTE : "No history rows yet - the first one is written by the laptop's next Amazon pull."; nowEmpty(true); return; }
    nowEmpty(false);
    const s = settings();
    const u = F.barSegments(p, "units", s.splitInboundInBars);
    const v = F.barSegments(p, "value", s.splitInboundInBars);
    bars.append(
      F.drawStackedBar(document, { title: "Units", segments: u.segments, total: u.total, measure: "units", amazonTotal: u.allInventory ? u.amazonTotal : null, researchingOutside: u.researchingOutside }),
      F.drawStackedBar(document, { title: "$ at cost", segments: v.segments, total: v.total, measure: "value", amazonTotal: v.allInventory ? v.amazonTotal : null, researchingOutside: v.researchingOutside }),
      nowTable(u, v)
    );
    const ord = F.orderedNote(data.ordered);
    $("fbaNowNote").textContent = "Amazon's own count at " + F.fmtCT(p.t) + ", valued at the cost in effect then." +
      (ord ? " " + ord : "");
    // B-2562: no-cost units / old costs are a warning, shown with Details off too.
    const warn = F.nowWarnText({ unpricedUnits: p.unpricedUnits, costsAsOf: data.costsAsOf, now: Date.now(), fmtCT: F.fmtCT, ordered: data.ordered });
    $("fbaNowWarn").textContent = warn;
    $("fbaNowWarn").hidden = !warn;
  }

  // B-2555: the sections the desktop had and the phone lacked (selling vs slow,
  // stranded, lead time, FC ranking). Text nodes only; every figure comes from the payload.
  const daysTxt = (d) => (d == null ? "not measured" : (Math.round(d * 10) / 10) + " d");
  function row(a, b, cls) {
    const r = node("div", "fba-row" + (cls ? " " + cls : ""));
    r.append(node("span", null, a), node("span", null, b));
    return r;
  }
  function renderSections() {
    const sv = F.availableSplitView(data.availableSplit || null);
    const splitSec = $("fbaSplitSec");
    if (splitSec) {
      splitSec.hidden = false;
      const host = $("fbaSplit"); host.textContent = "";
      for (const t of sv.tiles) { const b = node("div", "fba-split-tile"); b.append(node("b", null, t.label + ": " + t.value), node("span", null, t.sub)); host.append(b); }
      $("fbaSplitNote").textContent = sv.note;
    }
    const g = data.stranded || null, items = Array.isArray(data.strandedItems) ? data.strandedItems : [];
    const stSec = $("fbaStrandedSec");
    if (stSec) {
      stSec.hidden = !(g && g.known);
      const list = $("fbaStrandedList"); list.textContent = "";
      if (g && g.known) {
        $("fbaStrandedNote").textContent = F.fmt(Number(g.units) || 0, "units") + " unit(s) on " + (Number(g.skus) || items.length) + " SKU(s) Amazon holds but cannot sell - as of " + F.fmtCT(g.at) + "." + (g.error ? " Last read failed: " + g.error : "");
        for (const it of items) list.append(row(it.title || it.asin || it.sku || "", String(it.units), ""), ...(it.reason ? [node("div", "fba-row-sub", (it.asin || it.sku || "") + " · " + it.reason)] : []));
      }
    }
    const L = data.lead || null, fc = data.fcTop || null;
    const leadSec = $("fbaLeadSec");
    if (leadSec) {
      leadSec.hidden = !(L || fc || data.fcWarn); // B-2562
      const body = $("fbaLeadBody"); body.textContent = "";
      if (L) {
        for (const [name, gr] of [["House", L.house], ["Prep center", L.prep], ["Both", L.overall]]) {
          if (!gr) continue;
          body.append(row(name + " (" + (gr.n || 0) + " orders)", daysTxt(gr.days)));
          const lg = gr.legs || {};
          const legs = [["Placed → delivered", lg.placedToDelivered], ["Delivered → shipped", lg.deliveredToShipped], ["Shipped → received", lg.shippedToAvailable], ["FC transfer", lg.receivedToAvailable]].filter((x) => x[1]);
          if (legs.length) body.append(node("div", "fba-row-sub", legs.map((x) => x[0] + " " + daysTxt(x[1].days) + (x[1].measured ? "" : " (default)")).join(" · ")));
        }
      }
      const fl = $("fbaFcList"); fl.textContent = "";
      if (fc && fc.rows && fc.rows.length) {
        fl.append(node("div", "fba-row-sub", "Fulfillment centers, best score first"));
        for (const r of fc.rows) fl.append(row(r.fc, (r.score == null ? "no score" : "score " + r.score) + " · " + r.shipments + " ship."));
      }
      $("fbaFcNote").textContent = fc ? fc.scored + " of " + fc.total + " FC(s) scored" + (fc.rows.length < fc.total ? "; the top " + fc.rows.length + " are listed." : ".") : "";
      $("fbaFcWarn").textContent = data.fcWarn || ""; // B-2562
      $("fbaFcWarn").hidden = !data.fcWarn;
    }
  }

  // B-603 (v4.78): one small table (status · units · $ · share) in place of
  // the two wrapped legends under the bars (hidden on the phone by CSS).
  function nowTable(u, v) {
    const t = node("table", "fba-now-table");
    const hr = node("tr");
    for (const h of ["", "Units", "$", "% of $"]) hr.append(node("th", h ? "ai-num" : null, h));
    const thead = node("thead"); thead.append(hr);
    const tbody = node("tbody");
    for (const s of u.segments) {
      const sv = v.segments.find((x) => x.key === s.key) || { v: 0, pct: 0 };
      if (!(s.v > 0) && !(sv.v > 0)) continue;
      const tr = node("tr");
      const lab = node("td", "fba-now-label");
      const sw = node("span", "ai-swatch" + (s.dash ? " ai-swatch-sub" : ""));
      sw.style.background = s.color;
      lab.append(sw, document.createTextNode(s.label));
      tr.append(lab, node("td", "ai-num", F.fmt(s.v, "units")), node("td", "ai-num", F.fmt(sv.v, "value")), node("td", "ai-num", Math.round(sv.pct || 0) + "%"));
      tbody.append(tr);
    }
    const tot = node("tr", "fba-now-total");
    tot.append(node("td", null, u.totalLabel || (u.allInventory ? "All inventory" : "Amazon Total")), node("td", "ai-num", F.fmt(u.total, "units")), node("td", "ai-num", F.fmt(v.total, "value")), node("td", "ai-num", ""));
    tbody.append(tot);
    t.append(thead, tbody);
    return t;
  }

  function segBtn(label, on, onClick) {
    const b = node("button", "ai-seg-btn" + (on ? " is-on" : ""), label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function renderControls() {
    const s = settings();
    const ranges = $("fbaRanges");
    ranges.textContent = "";
    for (const d of s.presets) {
      ranges.append(segBtn(F.rangeLabel(d), !view.custom && days() === d, () => { view.days = d; view.custom = null; view.customOpen = false; saveView(); draw(); }));
    }
    const m = measure(), st = style();
    const mm = $("fbaMeasure"); mm.textContent = "";
    mm.append(
      segBtn("$", m === "value", () => { view.measure = "value"; saveView(); draw(); }),
      segBtn("Units", m === "units", () => { view.measure = "units"; saveView(); draw(); })
    );
    const ss = $("fbaStyle"); ss.textContent = "";
    ss.append(
      segBtn("Columns", st === "columns", () => { view.style = "columns"; saveView(); draw(); }),
      segBtn("Lines", st === "lines", () => { view.style = "lines"; saveView(); draw(); }),
      segBtn("Area", st === "area", () => { view.style = "area"; saveView(); draw(); })
    );
    $("fbaCustomToggle").classList.toggle("is-on", !!view.custom || view.customOpen);
    $("fbaCustomToggle").setAttribute("aria-expanded", view.customOpen ? "true" : "false");
    $("fbaCustom").hidden = !view.customOpen;
    $("fbaTableToggle").classList.toggle("is-on", view.table);
    // B-603 (v4.78): the explanatory text sits behind "Details".
    $("fbaPane").classList.toggle("fba-notes-on", view.notes);
    const nt = $("fbaNotesToggle");
    if (nt) { nt.classList.toggle("is-on", view.notes); nt.setAttribute("aria-expanded", view.notes ? "true" : "false"); }
    const tl = $("fbaTrendlinesToggle");
    if (tl) {
      tl.hidden = st === "lines";
      tl.classList.toggle("is-on", trendlines());
      tl.setAttribute("aria-pressed", trendlines() ? "true" : "false");
    }
    // B-1231 (v2.0.70): the whole pipeline in one stack (the laptop's button, same list).
    const fs = $("fbaFullStack");
    if (fs) {
      const on = F.sameSeries(settings().trendSeries, F.FULL_STACK_SERIES);
      fs.classList.toggle("is-on", on);
      fs.setAttribute("aria-pressed", on ? "true" : "false");
      fs.onclick = () => {
        view.trendSeries = F.FULL_STACK_SERIES.slice();
        if (style() === "lines") view.style = "columns";
        saveView();
        draw();
      };
    }
  }

  // B-1064 (v2.0.54): Zach - the series chips were ~14 huge Retro blocks,
  // one per line, filling the phone. Now ONE "Series · N on" button opens a
  // compact checklist (one short row per series, the defaults + the ones
  // switched on, "Show all" for the rest). Same on/off list as before
  // (view.trendSeries, remembered on this phone), same "More" grouping
  // (lib/amzinv-chips.js chipGroups). The laptop page is not touched.
  function renderChips() {
    const host = $("fbaChips");
    host.textContent = "";
    const s = settings();
    const on = new Set(s.trendSeries);
    const tog = $("fbaSeriesToggle");
    if (tog) {
      tog.textContent = "Series \u00b7 " + on.size + " on";
      tog.classList.toggle("is-on", view.seriesOpen);
      tog.classList.toggle("is-active", view.seriesOpen); // Retro's "on" look (retro-core.css section 6)
      tog.setAttribute("aria-expanded", view.seriesOpen ? "true" : "false");
    }
    host.hidden = !view.seriesOpen;
    if (!view.seriesOpen) return;
    const g = F.chipGroups(F.SERIES.map(([k]) => F.SERIES_BY_KEY[k]), on, view.moreChips);
    for (const key of g.shown) {
      const ser = F.SERIES_BY_KEY[key];
      const b = node("button", "fba-ser");
      b.type = "button";
      b.dataset.key = key;
      b.setAttribute("aria-pressed", on.has(key) ? "true" : "false");
      if (F.chipHover && F.chipHover(key)) b.title = F.chipHover(key);
      const sw = node("span", "ai-swatch" + (ser.dash ? " ai-swatch-sub" : ""));
      sw.style.background = ser.color;
      b.append(node("span", "fba-ser-box"), sw, node("span", "fba-ser-name", ser.label));
      b.addEventListener("click", () => {
        view.trendSeries = on.has(key) ? s.trendSeries.filter((k) => k !== key) : s.trendSeries.concat([key]);
        saveView();
        draw();
      });
      host.append(b);
    }
    if (g.hiddenCount || view.moreChips) {
      const more = node("button", "fba-ser fba-ser-more", view.moreChips ? "Fewer" : "Show all (" + g.hiddenCount + " more)");
      more.type = "button";
      more.setAttribute("aria-expanded", view.moreChips ? "true" : "false");
      more.addEventListener("click", () => { view.moreChips = !view.moreChips; renderChips(); });
      host.append(more);
    }
  }

  function currentSlice() {
    const now = Date.now();
    if (view.custom) return F.sliceRange(points, { now, from: view.custom.from, to: view.custom.to });
    return F.sliceRange(points, { days: days(), now });
  }

  function renderTrend() {
    const trend = $("fbaTrend"), table = $("fbaTable");
    trend.textContent = "";
    table.textContent = "";
    const sl = currentSlice();
    const s = settings();
    const m = measure(), st = style();
    const compare = s.showCompare ? F.previousPeriod(points, Number.isFinite(sl.hi) ? sl : { ...sl, hi: Date.now() }) : null; // B-2556 7
    const markers = s.showMarkers
      ? F.shipmentMarkers((data && data.batches) || [], { lo: Number.isFinite(sl.lo) ? sl.lo : -Infinity, hi: Number.isFinite(sl.hi) ? sl.hi : Infinity })
      : [];
    const dip = F.dipSignal(points, s.dip);
    const bands = dip.bands && !sl.hourly ? dip.bands.filter((t) => (!Number.isFinite(sl.lo) || t >= sl.lo) && (!Number.isFinite(sl.hi) || t <= sl.hi)) : [];
    // Drawn at the box's real width (a phone is ~350px) and a shorter height.
    const width = Math.max(320, Math.min(1000, trend.clientWidth || 360));
    const height = 240;
    const hi = Number.isFinite(sl.hi) ? sl.hi : Date.now();
    if (st === "columns") {
      trend.append(F.drawColumnsTrend(document, {
        points: sl.points, keys: s.trendSeries, measure: m, splitInbound: s.splitInboundInBars,
        markers, bands, hourly: sl.hourly, lo: sl.lo, hi, width, height, showLines: trendlines(),
      }));
    } else {
      trend.append(F.drawTrend(document, {
        points: sl.points, keys: s.trendSeries, measure: m, style: st,
        compare, markers, bands, hourly: sl.hourly, lo: sl.lo, hi, width, height, showLines: trendlines(),
      }));
    }
    if (s.showCompare && !compare && st === "lines") trend.append(node("p", "ai-note", "Previous period: history does not reach back that far yet."));
    if (view.custom && sl.hourly && sl.points.length && sl.points[sl.points.length - 1].t < points[points.length - 1].t - 3 * 86400000) {
      trend.append(node("p", "ai-note", "The phone keeps hourly rows for the last 3 days only - older days show one point each. The laptop page has every hour."));
    }
    table.hidden = !view.table;
    if (view.table) table.append(F.drawTable(document, { points: sl.points, keys: s.trendSeries, measure: m, hourly: sl.hourly }));
  }

  function renderHead() {
    const asOf = $("fbaAsOf");
    if (!data) {
      asOf.textContent = "Waiting for the laptop to send its FBA history (needs Shopper v4.61 on the laptop and Amazon connected there).";
      return;
    }
    if (!data.available) { asOf.textContent = "Read-only."; return; }
    // B-603 (v4.78): one short line; the row count moved behind Details.
    const asOfText = (data.pulledAt ? "As of " + F.fmtCT(data.pulledAt) : "No Amazon pull yet") + " · sent " + agoText(data.builtAt);
    // B-1088 (v2.0.55): "Updated N min ago" (the Amazon pull's age); the rest behind its ⓘ (remote/updated-line.js).
    if (self.ShopperUpdated && data.pulledAt) self.ShopperUpdated.set(asOf, { at: data.pulledAt, detail: asOfText + " · " + data.rowCount + " hourly row(s) on file. Read-only." });
    else asOf.textContent = asOfText;
    asOf.title = data.rowCount + " hourly row(s) on file. Read-only.";
    const link = $("fbaWorkbook");
    if (data.historyUrl) { link.href = data.historyUrl; link.hidden = false; } else link.hidden = true;
  }

  // v2.0.135 (B-1798): the "Refresh lead time" button, drawn by remote/settings-actions-view.js (this file sends nothing itself).
  function ensureLeadTime() {
    const A = self.ShopperSettingsActions;
    const ref = $("fbaRefresh");
    if (!A || !A.leadTimeButton || !ref || !ref.parentNode || $("fbaLeadTime")) return;
    const w = document.createElement("div");
    w.id = "fbaLeadTime";
    w.className = "ops-row";
    w.appendChild(A.leadTimeButton());
    ref.parentNode.insertBefore(w, ref.nextSibling);
  }

  function draw() {
    if (!F) return;
    ensureLeadTime();
    renderHead();
    const has = !!(data && data.available);
    $("fbaBody").hidden = !has;
    renderBanners();
    if (!has) return;
    renderNow();
    renderSections(); // B-2555
    renderControls();
    renderChips();
    renderTrend();
  }

  // ------------------------------------------------------ Dashboard card
  // B-833 (v2.0.18): the Home tab no longer draws the FBA tiles and trend (they
  // are on this tab); it reads two things off the same model - the FBA alerts
  // (a Do next row) and the tiles ($ at Amazon for the Stock tile).
  // -> { ok, empty, alerts: [{ kind, text }], tiles }
  function glance() {
    if (!data || !data.available) return { ok: false, empty: true, alerts: [], tiles: [] };
    const model = F.fbaCardModel({ points, pulledAt: data.pulledAt, settings: data.settings, ordered: data.ordered || null, shipmentStalls: data.stall });
    const alerts = [];
    if (data.error) alerts.push({ kind: "pull", text: "Last Amazon pull failed: " + data.error + " The figures are from the last good pull." });
    if (model.empty) return { ok: true, empty: true, alerts, tiles: [] };
    return { ok: true, empty: false, alerts: alerts.concat(model.alerts), tiles: model.tiles };
  }

  // ------------------------------------------------------------ wiring
  function wire() {
    const on = (id, fn) => { const e = $(id); if (e) e.addEventListener("click", fn); };
    on("fbaCustomToggle", () => {
      view.customOpen = !view.customOpen;
      if (!view.customOpen && view.custom) view.custom = null;
      draw();
    });
    on("fbaTableToggle", () => { view.table = !view.table; saveView(); draw(); });
    on("fbaSeriesToggle", () => { view.seriesOpen = !view.seriesOpen; renderChips(); });
    on("fbaNotesToggle", () => { view.notes = !view.notes; saveView(); draw(); });
    on("fbaTrendlinesToggle", () => { view.trendlines = !trendlines(); saveView(); draw(); });
    on("fbaApplyCustom", () => {
      const fv = $("fbaFrom").value, tv = $("fbaTo").value;
      // v4.68: the dates picked are Central days.
      const f = fv ? F.centralDayStart(fv) : null;
      const t = tv ? F.centralDayEnd(tv) : null;
      if (f == null && t == null) return;
      if (f != null && t != null && f > t) { banner($("fbaBanners"), "From is after To - nothing changed.", "error"); return; }
      view.custom = { from: f, to: t };
      draw();
    });
    // Redraw on a WIDTH change only (a phone turned sideways). A browser's
    // toolbar sliding away changes the height and fires resize too - a
    // redraw then would wipe the read-out under the reader's finger.
    let resizeTimer = null;
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth === lastWidth) return;
        lastWidth = window.innerWidth;
        if (!$("fbaPane").hidden) draw();
      }, 200);
    });
  }

  // Called by app.js on every poll. Redraws only when the laptop sent
  // something new, so a tooltip or an open date picker is never torn down
  // by the 3-second poll.
  function render(fba) {
    const key = JSON.stringify(fba || null);
    if (key === lastKey) return;
    lastKey = key;
    setData(fba);
    draw();
  }

  // Called when the FBA tab is opened: the chart is drawn at the pane's
  // real width, which is 0 while the pane is hidden.
  function shown() { draw(); }

  if (!F) {
    self.ShopperFbaView = { render() {}, shown() {}, glance: () => ({ ok: false, empty: true, alerts: [], tiles: [] }), missing: true };
    return;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
  self.ShopperFbaView = { render, shown, glance };
})();
