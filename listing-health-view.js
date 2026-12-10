// remote/listing-health-view.js - B-1125 (v2.0.58): the phone Pricing tab's
// "Aged inventory" and "No sales" sections, compact.
//
// Data: p.belowMin.listingHealth from the laptop (lib/listing-health-store.js
// projectListingHealthForRemote - the 7-day candidates, stalest first, capped
// at 40; the totals per window from the laptop's full list; the aged rows
// capped at 40). The window filter and the words are lib/listing-health.js,
// the laptop page's own code (remote/belowmin-lib.js wraps it unchanged).
// The 7 / 14 / 30 choice is remembered on this phone (localStorage, same key
// name as the laptop's).
//
// B-1198 (v2.0.68): each row's Seller Snap block, like the laptop row
// (belowmin/pricing-row-view.js): min · max · listed · Buy Box · strategy,
// then Min / Max / strategy (+ "None (AI Default)", B-1200) and Send. Send =
// the remote command pricingRowSend -> the laptop's own
// SHOPPER_PRICING_ROW_SEND (lib/remote-protocol.js whitelist). The phone
// checks the typed values with the laptop's rule first (P.prValidate =
// lib/pricing-rows.js); the laptop checks again on a fresh Seller Snap read,
// with the below-cost floor (B-1202 - the row then offers "Send below cost"),
// and reads Seller Snap back. The answer: the command's reply, else (a reply
// past the laptop's 30 s) the laptop's recent sends by SKU, else the row's
// figures marked "sent" on the next payload. Typed values are kept per SKU
// and the list is never redrawn while a box has the focus.
(function () {
  "use strict";
  const P = self.ShopperPrice;
  const $ = (id) => document.getElementById(id);
  const SHOW_FIRST = 5;
  const KEY = (P && P.NO_SALES_WINDOW_KEY) || "shopperPricingNoSalesWindow";
  let data = null;
  let lastKey = "";
  let win = 30;
  try { win = P && P.lhNormalizeWindow ? P.lhNormalizeWindow(localStorage.getItem(KEY)) : 30; } catch (e) { /* default */ }
  let nsAll = false;
  let agedAll = false;
  let roffAll = false; // B-2215 (v2.0.178): the "Repricing off" list
  // B-1198: the laptop's recent sends (p.recent), typed values and each row's send, by SKU.
  let recent = null;
  const drafts = {};
  const editOpen = new Set(); // B-2071 (v2.0.158): Aged / No sales rows whose Edit is open (this phone, in memory)
  const sends = {};
  let sendingSku = null;
  const CLOCK_SLACK_MS = 2 * 60000; // phone vs laptop clocks, when matching a recent send to this tap
  const LOSS_WORDS = (P && P.LOSS_REFUSAL_WORDS) || "under cost";

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  const plural = (n, one) => `${n} ${n === 1 ? one : one + "s"}`;
  function ago(ms) {
    if (!ms) return "never";
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
  }
  function nameLine(r) {
    const d = el("div", "lhm-name");
    const a = el("a", "lhm-title", r.title || r.asin);
    a.href = `https://www.amazon.com/dp/${encodeURIComponent(r.asin || "")}`;
    a.target = "_blank";
    a.rel = "noopener";
    d.append(a);
    const ids = el("div", "muted small lhm-ids");
    ids.append(el("span", null, r.asin || ""));
    if (r.asin && P && P.makeCopyButton) ids.append(P.makeCopyButton(document, { value: r.asin, what: "ASIN", className: "s-plain-btn" }));
    d.append(ids);
    return d;
  }
  function more(all, n, toggle) {
    const b = el("button", "mini-btn lhm-more", all ? "Show fewer" : `Show all ${n}`);
    b.type = "button";
    b.addEventListener("click", toggle);
    return b;
  }

  // ---- B-1198 (v2.0.68): one row -> Seller Snap --------------------------
  const m2 = (v) => (v == null || !Number.isFinite(Number(v)) ? "-" : `$${Number(v).toFixed(2)}`);
  const label = (p) => (P && P.prPresetLabel ? P.prPresetLabel(p) : String(p));
  const underMin = (sp) => (typeof sp.listed === "number" && typeof sp.min === "number" && Math.round(sp.listed * 100) < Math.round(sp.min * 100) ? " (under min - not live)" : ""); // B-2706
  function ssNowText(sp) {
    const bits = [`min ${m2(sp.min)}`, `max ${m2(sp.max)}`, `listed ${m2(sp.listed)}${underMin(sp)}`, sp.bb == null ? "BB none" : `BB ${m2(sp.bb)}`];
    if (sp.preset) bits.push(label(sp.preset));
    if (sp.fromOverlay) bits.push(`sent ${ago(sp.at)}`);
    return bits.join(" · ");
  }
  function changeText(c) {
    if (!c) return "";
    return [c.newMin != null ? `min ${m2(c.newMin)}` : "", c.newMax != null ? `max ${m2(c.newMax)}` : "", c.preset ? `strategy ${label(c.preset)}` : ""].filter(Boolean).join(" ");
  }
  // The laptop's newest recent send for this SKU (since the tap, give or take the clocks).
  function recentFor(sku, sinceMs) {
    for (const h of Array.isArray(recent) ? recent : []) {
      if (h && h.sku === sku && (!sinceMs || Number(h.at) >= sinceMs - CLOCK_SLACK_MS)) return h;
    }
    return null;
  }
  // The row's line 3: { cls, text } or null.
  function statusFor(sp) {
    const s = sends[sp.sku];
    if (s) {
      if (s.phase === "invalid" || s.phase === "failed") return { cls: "warn-text", text: s.text };
      if (s.phase === "sending") return { cls: "muted", text: "Sent - the laptop is checking Seller Snap (up to a minute)" };
      const r = s.res || null;
      if (r && r.confirmed) return { cls: "is-good", text: `confirmed · ${changeText(r.change)}` };
      if (r && r.pending) return { cls: "muted", text: `sent - Seller Snap took it, not showing yet (${changeText(r.change)}) - checked again on the next read` };
      const h = recentFor(sp.sku, s.at);
      if (h) {
        const good = /^confirmed/.test(String(h.result || ""));
        const taken = /^sent - Seller Snap took it/.test(String(h.result || ""));
        return { cls: good ? "is-good" : taken ? "muted" : "warn-text", text: `${h.words || `min -> ${m2(h.newMin)}`}: ${h.result}` };
      }
      return { cls: "muted", text: "Sent - the laptop is still checking Seller Snap; its answer shows here when it is done" };
    }
    if (sp.fromOverlay) return { cls: sp.result === "confirmed" ? "is-good" : "muted", text: `sent ${ago(sp.at)}: ${sp.result === "confirmed" ? "confirmed" : "Seller Snap took it, not showing yet - checked again on the next read"}` };
    return null;
  }
  // fromTap: right after a Send tap the keyboard goes (iOS keeps the focus in
  // the box when a button is tapped) and the row's new state is drawn. Later
  // (the laptop's answer) a box with the focus is left alone - the next
  // payload draws it.
  const repaintHooks = []; // B-1410: other phone views that draw a row's Seller Snap block (the Min cards)
  function redraw(fromTap) {
    for (const f of repaintHooks) { try { f(); } catch (e) { /* fine */ } }
    const box = $("lhmBox");
    const a = document.activeElement;
    if (fromTap && box && a && box.contains(a) && typeof a.blur === "function") a.blur();
    lastKey = "";
    render(data);
  }
  function priceBox(cls, what, current, draft, disabled) {
    const i = el("input", `qty-input ${cls}`);
    i.type = "text";
    i.inputMode = "decimal";
    i.autocomplete = "off";
    i.placeholder = current == null ? what : Number(current).toFixed(2);
    i.setAttribute("aria-label", `${what} - blank keeps ${current == null ? "it" : m2(current)}`);
    if (draft != null) i.value = draft;
    i.disabled = disabled;
    return i;
  }
  async function sendRow(req) {
    const R = self.ShopperRemote;
    if (!R || !R.sendCommand || sendingSku) return;
    const at = Date.now();
    sendingSku = req.sku;
    sends[req.sku] = { phase: "sending", at };
    redraw(true);
    let id = null;
    // iOS: this runs straight from the tap (the relay POST is the first await).
    try { id = await R.sendCommand("pricingRowSend", req); } catch (e) { id = null; }
    if (!id) {
      sendingSku = null;
      sends[req.sku] = { phase: "failed", at, text: "Not sent - the phone could not reach the laptop's relay. Try again." };
      redraw(true);
      return;
    }
    let status = "done";
    try { if (R.waitFor) status = await R.waitFor(id); } catch (e) { status = "done"; }
    let row = null;
    try { if (R.readCommand) row = await R.readCommand(id); } catch (e) { row = null; }
    sendingSku = null;
    const res = row && row.result && typeof row.result === "object" ? row.result : null;
    if (status === "done") {
      sends[req.sku] = { phase: "answered", at, res };
      delete drafts[req.sku];
    } else if (status === "timeout") {
      sends[req.sku] = { phase: "failed", at, text: "No answer from the laptop in 5 minutes - check its Pricing page before sending again." };
    } else {
      const why = String((row && row.reason) || (res && res.error) || `not sent (${status})`);
      sends[req.sku] = { phase: "failed", at, text: why, lossAsk: why.includes(LOSS_WORDS) };
    }
    redraw();
  }
  // B-2110 (v2.0.162): an aged price step / restore - the laptop's words (step.text / step.button), one button, the answer.
  const agedSends = {};
  const agedTitles = {}; // B-2118: sku -> title, for an answer whose line left the page
  async function sendAged(p) {
    const R = self.ShopperRemote;
    if (!R || !R.sendCommand || sendingSku) return;
    const at = Date.now();
    sendingSku = p.sku;
    agedTitles[p.sku] = String(p.title || p.sku || "");
    agedSends[p.sku] = { phase: "sending", at };
    redraw(true);
    let id = null;
    try { id = await R.sendCommand("agedStepSend", { sku: p.sku, asin: p.asin, kind: p.kind, newMin: p.kind === "forget" ? null : p.newMin }); } catch (e) { id = null; }
    if (!id) { sendingSku = null; agedSends[p.sku] = { phase: "failed", at, text: "Not sent - the phone could not reach the laptop's relay. Try again." }; redraw(true); return; }
    let status = "done";
    try { if (R.waitFor) status = await R.waitFor(id); } catch (e) { status = "done"; }
    let row = null;
    try { if (R.readCommand) row = await R.readCommand(id); } catch (e) { row = null; }
    sendingSku = null;
    const res = row && row.result && typeof row.result === "object" ? row.result : null;
    if (status === "done" && res) {
      const m2 = (v) => (v == null ? "-" : "$" + Number(v).toFixed(2));
      const c = res.change || {};
      const text = res.ok ? (res.kind === "forget" ? "forgotten" : res.floored ? `sent ${m2(c.newMin)} (break-even floor; the 10% step would lose money)` : res.confirmed ? `confirmed - min ${m2(c.newMin)}` : `sent - Seller Snap took it, not showing yet (min ${m2(c.newMin)})`) : String(res.error || res.result || "not sent");
      agedSends[p.sku] = { phase: "answered", at, ok: !!res.ok, text };
    } else if (status === "timeout") agedSends[p.sku] = { phase: "failed", at, text: "No answer from the laptop in 5 minutes - check its Pricing page before sending again." };
    else agedSends[p.sku] = { phase: "failed", at, text: String((row && row.reason) || (res && res.error) || `not sent (${status})`) };
    redraw();
  }
  function agedStepBlock(p) {
    const box = el("div", "lhm-step");
    if (p.text) box.append(el("div", "small lhm-step-text", p.text));
    const sn = agedSends[p.sku];
    if (p.button && p.kind !== "wait") {
      const b = el("button", "mini-btn lhm-step-send", sendingSku === p.sku ? "Sending..." : p.button);
      b.type = "button";
      b.disabled = !!sendingSku;
      b.addEventListener("click", () => sendAged(p));
      box.append(b);
    }
    if (sn && sn.text) box.append(el("div", "small " + (sn.ok ? "is-good" : "warn-text"), sn.text));
    return box;
  }
  function ssBlock(r, presetsIn, opts) {
    const compact = !!(opts && opts.compact); // B-2071: Aged / No sales rows fold the editor behind Edit; the Min cards call with 2 arguments and stay as they were
    const box = el("div", "lhm-ss");
    const sp = r && r.sp;
    if (!sp || !sp.sku) {
      box.append(el("div", "muted small lhm-ss-now", "not in Seller Snap"));
      return box;
    }
    if (!compact) box.append(el("div", "muted small lhm-ss-now", ssNowText(sp)));
    if (!P || !P.prValidate) {
      if (compact) box.append(el("div", "muted small lhm-ss-now", ssNowText(sp)));
      return box;
    }
    const d = drafts[sp.sku] || {};
    let fold = box; // compact: the editor goes into this fold
    if (compact) {
      const sn = sends[sp.sku];
      const open = editOpen.has(sp.sku) || drafts[sp.sku] != null || !!(sn && (/^(sending|invalid|failed)$/.test(sn.phase) || sn.lossAsk));
      const eb = el("button", "mini-btn lhm-ss-editbtn", open ? "Close" : "Edit");
      eb.type = "button";
      eb.setAttribute("aria-expanded", String(open));
      eb.addEventListener("click", () => {
        if (open) { editOpen.delete(sp.sku); delete drafts[sp.sku]; } else editOpen.add(sp.sku);
        lastKey = ""; render(data);
      });
      box.append(eb);
      fold = el("div", "lhm-ss-fold");
      fold.hidden = !open;
      fold.append(el("div", "muted small lhm-ss-now", [`listed ${m2(sp.listed)}${underMin(sp)}`, sp.bb == null ? "BB none" : `BB ${m2(sp.bb)}`, sp.preset ? label(sp.preset) : ""].filter(Boolean).join(" \u00b7 ")));
      box.append(fold);
    }
    const busy = !!sendingSku;
    const keep = (patch) => { drafts[sp.sku] = { ...(drafts[sp.sku] || {}), ...patch }; };
    const edit = el("div", "lhm-ss-edit");
    const minI = priceBox("lhm-ss-min", "Min", sp.min, d.min, busy);
    const maxI = priceBox("lhm-ss-max", "Max", sp.max, d.max, busy);
    edit.append(minI, maxI);
    let sel = null;
    const presets = Array.isArray(presetsIn) ? presetsIn : data && Array.isArray(data.presets) ? data.presets : [];
    if (presets.length && P.prPickerChoices) {
      sel = el("select", "lhm-ss-preset");
      sel.setAttribute("aria-label", "Seller Snap strategy");
      const k = el("option", null, `keep ${sp.preset == null ? "current" : label(sp.preset)}`);
      k.value = "";
      sel.append(k);
      const choices = P.prPickerChoices(presets);
      for (const c of choices) {
        const o = el("option", null, c.label);
        o.value = c.value;
        sel.append(o);
      }
      sel.value = d.preset && choices.some((c) => c.value === d.preset) ? d.preset : "";
      sel.disabled = busy;
      edit.append(sel);
    }
    const btn = el("button", "mini-btn lhm-ss-send", sendingSku === sp.sku ? "Sending..." : "Send");
    btn.type = "button";
    btn.disabled = busy;
    edit.append(btn);
    fold.append(edit);
    const s = sends[sp.sku];
    let lossBox = null;
    if (d.allowLoss === true || (s && s.lossAsk)) {
      const lab = el("label", "radio-label lhm-ss-loss");
      lossBox = el("input", "lhm-ss-loss-box");
      lossBox.type = "checkbox";
      lossBox.checked = d.allowLoss === true;
      lossBox.disabled = busy;
      lab.append(lossBox, el("span", null, (P && P.LOSS_TICK_LABEL) || "Send below cost (I typed this on purpose)"));
      fold.append(lab);
      lossBox.addEventListener("change", () => keep({ allowLoss: lossBox.checked }));
    }
    const st = statusFor(sp);
    const out = el("div", "small lhm-ss-result" + (st ? ` ${st.cls}` : ""), st ? st.text : "");
    out.hidden = !st;
    box.append(out);
    minI.addEventListener("input", () => keep({ min: minI.value }));
    maxI.addEventListener("input", () => keep({ max: maxI.value }));
    if (sel) sel.addEventListener("change", () => keep({ preset: sel.value }));
    btn.addEventListener("click", () => {
      if (sendingSku) return;
      const req = { sku: sp.sku, asin: String(r.asin || ""), min: minI.value.trim(), max: maxI.value.trim(), preset: sel ? sel.value : "", allowLoss: !!(lossBox && lossBox.checked) };
      keep({ min: req.min, max: req.max, preset: req.preset });
      // The laptop's own rule, before anything leaves the phone.
      const v = P.prValidate({ min: req.min, max: req.max, preset: req.preset, cur: sp });
      if (!v.ok) {
        sends[sp.sku] = { phase: "invalid", at: Date.now(), text: v.errors.join(" ") };
        redraw(true);
        return;
      }
      sendRow(req);
    });
    return box;
  }

  function drawRestores(box, a) { // B-2110: prices to put back (the aged units are gone)
    for (const p of (Array.isArray(a.restores) ? a.restores : [])) {
      const rb = el("div", "lhm-row");
      rb.append(el("div", "lhm-name", String(p.title || p.sku || "")), agedStepBlock(p));
      box.append(rb);
    }
    // B-2118: an answered / failed send whose line is gone from the page stays visible
    const have = new Set((Array.isArray(a.restores) ? a.restores : []).map((p) => p.sku));
    const stepRows = new Set((a.rows || []).filter((r) => r.step).map((r) => r.sku));
    for (const sku of Object.keys(agedSends)) {
      const sn = agedSends[sku];
      if (!sn || !sn.text || (sn.phase !== "answered" && sn.phase !== "failed") || have.has(sku) || stepRows.has(sku)) continue;
      const rb = el("div", "lhm-row");
      rb.append(el("div", "lhm-name", agedTitles[sku] || sku), el("div", "small " + (sn.ok ? "is-good" : "warn-text"), sn.text));
      box.append(rb);
    }
  }
  // B-2215 (v2.0.178) / B-2702: listings with stock and Seller Snap repricing OFF (the laptop's daily check). Read only; nothing is drawn at 0.
  function drawRepricingOff(box, v) {
    const n = v ? Number(v.count) || 0 : 0;
    const unk = v ? Number(v.unknown) || 0 : 0;
    const tn = v ? Number(v.turnedOnCount) || 0 : 0; // B-2732: what Shopper turned on today
    if (!v || (n < 1 && unk < 1 && tn < 1)) return false;
    box.append(el("h3", "ai-h2", `Repricing off (${n})`));
    if (unk > 0) box.append(el("p", "muted small", `${unk} ${unk === 1 ? "listing" : "listings"} with stock could not be told (no repricing flag on the row)`));
    box.append(el("p", "muted small" + (v.ok ? "" : " warn-text"), `Stock anywhere (available, inbound, FC transfer, reserved) with Seller Snap repricing turned off · read ${ago(v.rowsAt || v.checkedAt)}${v.capped ? " (first 2,500 only)" : ""}${v.ok ? "" : ` · the latest check failed: ${v.error || "no answer"}`}`));
    const rows = Array.isArray(v.rows) ? v.rows : [];
    const list = el("div", "lhm-list");
    for (const r of roffAll ? rows : rows.slice(0, SHOW_FIRST)) {
      const row = el("div", "lhm-row");
      row.append(nameLine(r));
      const nums = el("div", "lhm-nums");
      const cell = (label, value) => { const c = el("div", "lhm-num"); c.append(el("div", "t-label", label), el("div", "lhm-v", value)); return c; };
      nums.append(cell("Stock", r.stage || String(r.qty)), cell("Min", m2(r.min)), cell("Max", m2(r.max)), cell("Listed", m2(r.listed)));
      row.append(nums);
      if (r.why) row.append(el("div", "small warn-text", r.why)); // B-2732: why Shopper left it off
      list.append(row);
    }
    box.append(list);
    if (tn > 0) { // B-2732: "Turned on today (N)" - Shopper turned these on and read each back from Seller Snap
      box.append(el("h4", "ai-h2", `Turned on today (${tn})`));
      const done = el("div", "lhm-list");
      for (const r of (Array.isArray(v.turnedOn) ? v.turnedOn : []).slice(0, 20)) {
        const row = el("div", "lhm-row");
        row.append(el("div", "lhm-name", `${r.asin || r.sku || ""} ${r.title || ""}`.trim()), el("div", "small is-good", r.stage ? `on - ${r.stage}` : "on"));
        done.append(row);
      }
      box.append(done);
    }
    if (rows.length > SHOW_FIRST) box.append(more(roffAll, rows.length, () => { roffAll = !roffAll; lastKey = ""; render(data); }));
    if (n > rows.length) box.append(el("p", "muted small", `${n - rows.length} more on the laptop's Pricing page.`));
    if (typeof v.listingsUrl === "string" && /^https:\/\//.test(v.listingsUrl)) { // the address rides in the payload (this file names no site)
      const a = el("a", "mini-btn lhm-more", "Open in Seller Snap");
      a.href = v.listingsUrl;
      a.target = "_blank";
      a.rel = "noopener";
      box.append(a);
    }
    return true;
  }

  function drawAged(box, a) {
    box.append(el("h3", "ai-h2", "Aged inventory"));
    const st = P.lhAgedStatus(a, Date.now());
    if ((st.bad || !st.known) || !self.ShopperInfoTip) box.append(el("p", "muted small" + (st.bad ? " warn-text" : ""), st.text));
    else self.ShopperInfoTip.add(box.lastElementChild, st.text, { id: "pr-aged" }); // B-2069 (v2.0.158): the plain status sits behind an ⓘ
    if (!st.known || !a || !a.summary) return;
    const tiles = el("div", "lhm-levels");
    for (const lv of P.AGED_LEVELS) {
      const s = a.summary[lv] || { skus: 0, units: 0, fee: null };
      const t = el("div", "lhm-level lhm-" + lv);
      t.append(el("div", "t-label", P.AGED_LEVEL_LABEL[lv]), el("div", "t-value", String(s.units)),
        el("div", "muted small", `units · ${plural(s.skus, "SKU")}${lv !== "old" && s.fee != null ? ` · ${P.lhMoney(s.fee)}` : ""}`));
      tiles.append(t);
    }
    box.append(tiles);
    const rows = a.rows || [];
    if (!rows.length) { box.append(el("p", "muted small", "Amazon's report shows no unit over 90 days old.")); drawRestores(box, a); return; } // B-2110
    const list = el("div", "lhm-list");
    for (const r of agedAll ? rows : rows.slice(0, SHOW_FIRST)) {
      const row = el("div", "lhm-row");
      row.append(nameLine(r));
      const line = el("div", "lhm-line");
      line.append(el("span", "s-pill lhm-pill-" + r.level, P.AGED_LEVEL_LABEL[r.level] || r.level), el("span", "muted small", " " + P.lhAgedLine(r)));
      row.append(line);
      if (r.step) row.append(agedStepBlock(r.step)); // B-2110
      else if (agedSends[r.sku] && agedSends[r.sku].text) row.append(el("div", "small " + (agedSends[r.sku].ok ? "is-good" : "warn-text"), agedSends[r.sku].text)); // B-2118
      if (P.lhAgedSelling) { // B-1499 (v2.0.104): is it selling? + the lowest FBA / FBM offers - all from stored data
        const sell = P.lhAgedSelling(r, data && data.base ? data.base.today : null);
        const sp = r.sp || null;
        const nums = el("div", "lhm-nums");
        const cell = (label, value, title) => { const c = el("div", "lhm-num"); const v = el("div", "lhm-v", value); if (title) v.title = title; c.append(el("div", "t-label", label), v); return c; };
        nums.append(
          cell("Sold 30d", sell.sold30 == null ? "-" : String(sell.sold30) + (sell.sold30From === "sellerboard" ? " (SB)" : "")),
          cell("Last sale", sell.sinceText, "Last sale of this ASIN"),
          cell("Available", r.avail == null ? "-" : String(r.avail)),
        );
        if (sp) nums.append(cell("Lowest FBA", P.lhMoney(sp.lowestFba)), cell("Lowest FBM", P.lhMoney(sp.lowestFbm)));
        row.append(nums);
        const cls = sell.state === "none" ? "lhm-verdict is-none" : sell.state === "slow" ? "lhm-verdict warn-text" : sell.state === "selling" ? "lhm-verdict is-good" : "lhm-verdict muted";
        row.append(el("div", cls, sell.verdict));
        if (sp && sp.lowestFba == null && sp.lowestFbm == null && P.lhOfferLine) { const note = P.lhOfferLine(sp); if (note) row.append(el("div", "muted small", note)); }
      }
      if ("sp" in r) row.append(ssBlock(r, undefined, { compact: true })); // B-1198 (v2.0.68); an older laptop sends no sp. B-2071: compact = Edit fold
      list.append(row);
    }
    box.append(list);
    drawRestores(box, a); // B-2110
    const total = Math.max(rows.length, a.total || 0);
    if (rows.length > SHOW_FIRST) box.append(more(agedAll, rows.length, () => { agedAll = !agedAll; lastKey = ""; render(data); }));
    if (total > rows.length) box.append(el("p", "muted small", `${total - rows.length} more on the laptop's Pricing page.`));
  }

  function drawNoSales(box, lh) {
    const head = el("div", "lhm-head");
    head.append(el("h3", "ai-h2", "No sales"));
    const chips = el("div", "ctm-chipset lhm-win");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "No sales in the last");
    for (const w of P.NO_SALES_WINDOWS) {
      const b = el("button", "ctm-seg s-plain-btn", `${w} days`);
      b.type = "button";
      b.dataset.window = String(w);
      b.setAttribute("aria-pressed", String(w === win));
      b.addEventListener("click", () => {
        win = P.lhNormalizeWindow(w);
        nsAll = false;
        try { localStorage.setItem(KEY, String(win)); } catch (e) { /* fine */ }
        lastKey = "";
        render(data);
      });
      chips.append(b);
    }
    head.append(chips);
    box.append(head);
    const base = lh.base;
    const ns = P.noSalesFor(base, win);
    const tot = (lh.totals && lh.totals[win]) || null;
    const total = tot && tot.known ? Math.max(tot.total, ns.total) : ns.total;
    if (!base.stock || !base.stock.source) { box.append(el("p", "muted small", "No stock figures on file yet.")); return; }
    if (!ns.known) { box.append(el("p", "muted small warn-text", ns.reason)); return; }
    box.append(el("p", "muted small", `${plural(total, "listing")} with stock, no sale in ${win} days${ns.through ? ` through ${ns.through}` : ""} · ${tot ? `${tot.units} units · ${P.lhMoney(tot.value)} at cost` : ""}${ns.warn ? " · " + ns.warn : ""}`));
    const srcText = `Stock ${ago(base.stock.at)} (${base.stock.source === "amazon" ? "Amazon" : "Replen Pulse"}) · sales: ${ns.sourceText}`;
    if (self.ShopperInfoTip) self.ShopperInfoTip.add(head.querySelector("h3"), srcText, { id: "pr-nosales-src" }); // B-2069 (v2.0.158)
    else box.append(el("p", "muted small lhm-src", srcText));
    if (!ns.rows.length) { box.append(el("p", "muted small", `Every listing with stock sold at least once in the last ${win} days${ns.through ? ` (through ${ns.through})` : ""}.`)); return; }
    const list = el("div", "lhm-list");
    for (const r of nsAll ? ns.rows : ns.rows.slice(0, SHOW_FIRST)) {
      const row = el("div", "lhm-row");
      row.append(nameLine(r));
      const nums = el("div", "lhm-nums");
      const cell = (label, value) => { const c = el("div", "lhm-num"); c.append(el("div", "t-label", label), el("div", "lhm-v", value)); return c; };
      nums.append(cell("Stock", String(r.avail)), cell("At cost", r.value == null ? "-" : P.lhMoney(r.value)), cell("Last sale", r.sinceText), cell("Price", P.lhPriceVsBb(r.my, r.bb)));
      row.append(nums);
      if (r.restock) row.append(el("div", "muted small", `Last restock ${P.lhShortDay(r.restock)}`));
      if ("sp" in r) row.append(ssBlock(r, undefined, { compact: true })); // B-1198 (v2.0.68); an older laptop sends no sp. B-2071: compact = Edit fold
      list.append(row);
    }
    box.append(list);
    if (ns.rows.length > SHOW_FIRST) box.append(more(nsAll, ns.rows.length, () => { nsAll = !nsAll; lastKey = ""; render(data); }));
    if (total > ns.rows.length) box.append(el("p", "muted small", `${total - ns.rows.length} more on the laptop's Pricing page.`));
  }

  // rec (B-1198): the laptop's recent sends; undefined = keep the last ones.
  function render(lh, rec) {
    data = lh || null;
    if (rec !== undefined) recent = Array.isArray(rec) ? rec : null;
    const box = $("lhmBox");
    if (!box || !P || !P.noSalesFor) return;
    // B-1198 (v2.0.68): never redraw under his thumb - while a box has the
    // focus the new payload waits for the next one (not on blur: a redraw
    // between the blur and the click would swallow the Send tap).
    const a = document.activeElement;
    if (a && box.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    const key = JSON.stringify([data && data.at, win, nsAll, agedAll, roffAll, recent && recent[0] ? recent[0].at : 0]);
    if (key === lastKey) return;
    lastKey = key;
    box.textContent = "";
    box.hidden = !data;
    if (!data) return;
    const roff = el("section", "lhm-card");
    roff.dataset.lhm = "roff"; // B-2658: the fold finds each section by this
    const roffShown = drawRepricingOff(roff, data.repricingOff); // B-2215
    const aged = el("section", "lhm-card");
    aged.dataset.lhm = "aged";
    drawAged(aged, data.aged);
    const ns = el("section", "lhm-card");
    ns.dataset.lhm = "nosales";
    if (data.base) drawNoSales(ns, data);
    if (roffShown) box.append(roff);
    box.append(aged, ns);
  }

  // B-1410 (v2.0.88): the Min cards draw the same Seller Snap block (ssBlock) and get redrawn after its sends.
  self.ShopperListingHealthView = { render, ssBlock: (r, presets) => ssBlock(r, presets), onRepaint: (f) => repaintHooks.push(f) };
})();
