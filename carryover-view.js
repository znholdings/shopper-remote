// remote/carryover-view.js - B-1803 (v2.0.137): the Buylist's carry-over panel ("Not fully bought - last 3 days") on the phone.
// Host: #carryOverHost (remote/index.html, under the Buylist actions). Data: payload.pages.carryOver (lib/remote-pages.js part
// `carryOver`, the same buildCarryOver the laptop panel uses). Buttons: Ignore / Undo ignore (carryOverDecide), Add remaining N /
// Today's N / Custom (carryOverApply - the laptop's own two paths), Check stock (carryOverStockCheck - opens the retailer pages on the
// computer, read-only; refused while the Buy Queue runs). Text nodes only.
(function () {
  "use strict";
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const say = (t, bad) => { try { if (typeof toast === "function") toast(t, !!bad); } catch (e) { /* no toast */ } };
  const pl = () => { try { return typeof lastPayload !== "undefined" ? lastPayload : null; } catch (e) { return null; } };
  const pg = () => { const p = pl(); return p && p.pages && typeof p.pages === "object" ? p.pages : {}; };
  try { if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { carryOverDecide: "Carry-over: ignore / undo", carryOverApply: "Carry-over: add to today's list", carryOverStockCheck: "Carry-over: check stock", carryOverFinish: "Carry-over: finish yesterday's orders", buylistBringBack: "Buylist: bring back today's list" }); } catch (e) { /* cosmetic */ }

  async function act(name, body, o) {
    o = o || {};
    if (o.confirm && !(await inPageConfirm(o.btn || null, o.confirm))) return null;
    const R = self.ShopperRemote;
    if (!R) { say("Not connected.", true); return null; }
    const btn = o.btn;
    const was = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Working..."; }
    try {
      const id = await R.sendCommand(name, body || {});
      if (!id) return null;
      const status = await R.waitFor(id);
      let row = null;
      try { row = await R.commandRow(id); } catch (e) { row = null; }
      const res = row && row.result && typeof row.result === "object" ? row.result : null;
      if (status !== "done") { say(((row && row.reason) || "Not done (" + status + ").").slice(0, 200), true); return { ok: false, result: res }; }
      if (res && res.ok === false) { say(String(res.reason || "The computer refused.").slice(0, 200), true); return { ok: false, result: res }; }
      return { ok: true, result: res };
    } catch (e) {
      say("Not sent: " + ((e && e.message) || "no connection"), true);
      return null;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = was; }
    }
  }
  const dayWords = (iso) => { const d = new Date(String(iso) + "T12:00:00"); return Number.isNaN(d.getTime()) ? String(iso || "yesterday") : d.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" }).replace(",", ""); }; // "Tue 11/17" (B-2193)
  const btnOf = (text, cls, fn) => { const b = el("button", cls || "mini-btn", text); b.type = "button"; b.addEventListener("click", () => fn(b)); return b; };
  function stockWords(s) {
    if (!s) return "";
    if (s.state === "in") return "In stock" + (s.maxQty ? " · max " + s.maxQty : "") + (s.onlyLeft ? " · only " + s.onlyLeft + " left" : "");
    if (s.state === "out") return "Out of stock (" + s.reason + ")";
    if (s.state === "skipped") return "Not checked: " + s.reason;
    return "Unknown: " + (s.reason || "no answer");
  }
  async function apply(line, choice, qty, btn) {
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n < 1) { say("Enter a quantity of 1 or more.", true); return; }
    const body = { key: line.key, asin: line.asin, fromDay: line.day, choice, qty: n };
    const TV = self.ShopperAsinTroubleView; // B-2871: a red line carried from a past night keeps its red - it asks twice here too (the laptop's carry-over does)
    if (TV && !(await TV.confirm(line.asin, pl(), btn))) return;
    let r = await act("carryOverApply", body, { btn });
    if (r && !r.ok && r.result && r.result.needsOverride && await inPageConfirm(btn, "That is above the normal guard rail. Add " + n + " anyway?")) r = await act("carryOverApply", { ...body, override: true }, { btn });
    if (r && r.ok) say("Sent " + n + " of " + line.asin + " to today's list.");
  }
  const noteOpen = new Set(), moreOpen = new Set(); // B-2072 (v2.0.158): which notes / "more choices" are open (this phone, in memory)
  function lineCard(line, day) {
    line = { ...line, day: day.day };
    const d = line.decision;
    const card = el("div", "line co-line" + (d && d.choice === "ignore" ? " co-ignored" : d ? " co-applied" : ""));
    card.appendChild(el("b", "", line.title || line.asin));
    const facts = [line.asin, line.bought + "/" + line.target + " bought", "short " + line.shortfall];
    if (line.remaining !== line.shortfall) facts.push(line.remaining + " still needed");
    card.appendChild(el("div", "small", facts.join(" · ")));
    const flags = [];
    if (line.stockFlag) flags.push(line.stockFlag === "limitReached" ? "Limit reached" : "Out of stock");
    if (line.repeatDays >= 2) flags.push("Missed " + line.repeatDays + " days running");
    flags.push(line.onToday ? "Today's list: " + (line.todayQty == null ? "?" : line.todayQty) : "Not on today's list");
    const sw = stockWords(line.stock);
    if (sw) flags.push(sw);
    if (d && d.choice !== "ignore") flags.push("Sent " + d.qty + " to today's list");
    card.appendChild(el("div", "muted small", flags.join(" · ")));
    if (line.note) {
      // B-2277 (v2.0.196): ONE plain reason on one line (worked out on the computer: the engine's own first sentence, no backlog codes); "Why" opens the whole text (B-2072's in-memory open set). B-2073: no backlog codes.
      const full = self.ShopperPlain ? self.ShopperPlain.note(line.note) : line.note;
      const rr = el("div", "co-reasonrow");
      rr.appendChild(el("div", "muted small co-reason", line.reason || full));
      const why = el("div", "muted small co-why", full);
      why.hidden = !noteOpen.has(line.key);
      const wb = btnOf(why.hidden ? "Why \u25be" : "Why \u25b4", "s-btn-quiet co-why-btn", () => {
        why.hidden = !why.hidden;
        if (why.hidden) noteOpen.delete(line.key); else noteOpen.add(line.key);
        wb.setAttribute("aria-expanded", String(!why.hidden));
        wb.textContent = why.hidden ? "Why \u25be" : "Why \u25b4";
      });
      wb.setAttribute("aria-expanded", String(!why.hidden));
      rr.appendChild(wb);
      card.appendChild(rr);
      card.appendChild(why);
    }
    const acts = el("div", "co-actions");
    if (d && d.choice === "ignore") {
      acts.appendChild(btnOf("Undo ignore", "mini-btn", (b) => act("carryOverDecide", { key: line.key, asin: line.asin, fromDay: day.day, choice: "undo" }, { btn: b })));
    } else {
      acts.appendChild(btnOf("Ignore", "mini-btn", (b) => act("carryOverDecide", { key: line.key, asin: line.asin, fromDay: day.day, choice: "ignore" }, { btn: b })));
      const addRem = btnOf(line.stockCap && line.remainingPick < line.remaining ? "Add remaining " + line.remainingPick + " (stock cap)" : "Add remaining " + line.remainingPick, "mini-btn primary-btn", (b) => apply(line, "remaining", line.remainingPick, b));
      addRem.setAttribute("data-v2-figure", ""); // B-2859 A4: a live number in the label (inert with V2 off)
      acts.appendChild(addRem);
      // B-2072 (v2.0.158): Today's / Qty / Custom sit behind a ⋯ (payloads unchanged).
      const more = btnOf("⋯", "mini-btn co-more", () => {
        const on = extra.hidden; extra.hidden = !on;
        if (on) moreOpen.add(line.key); else moreOpen.delete(line.key);
        more.setAttribute("aria-expanded", String(on));
      });
      more.setAttribute("aria-label", "More choices");
      more.setAttribute("aria-expanded", String(moreOpen.has(line.key)));
      acts.appendChild(more);
      const extra = el("div", "co-extra");
      extra.hidden = !moreOpen.has(line.key);
      if (line.onToday && line.todayQty > 0) extra.appendChild(btnOf("Today's " + line.todayQty, "mini-btn", (b) => apply(line, "today", line.todayQty, b)));
      const custom = el("input", "co-custom");
      custom.type = "number"; custom.min = "1"; custom.placeholder = "Qty"; custom.inputMode = "numeric";
      extra.appendChild(custom);
      extra.appendChild(btnOf("Custom", "mini-btn", (b) => apply(line, "custom", custom.value, b)));
      acts.appendChild(extra);
    }
    card.appendChild(acts);
    return card;
  }
  // B-2189: "Finish <day>'s orders" - preview, an in-page confirm card (no browser confirm on the phone), then the add. Nothing is bought.
  let finishAsk = null; // { text, notes } while the confirm is open
  async function finishPress(b) {
    const r = await act("carryOverFinish", { preview: true }, { btn: b });
    const pv = r && r.ok ? r.result : null;
    if (!pv) return;
    if (!pv.lines || !pv.lines.length) { say("Nothing left to finish.", true); return; }
    // B-2193 (v2.0.175): Finish REPLACES the buylist with yesterday's leftovers; today's list is set aside (Bring back puts it back).
    const money = pv.spend > 0 ? pv.spend : pv.cost;
    // B-2871: red lines (complaint problem) are left out by the computer, never approved - the count leaves them out and says so (the laptop's words)
    const TV = self.ShopperAsinTroubleView;
    const red = TV ? pv.lines.filter((l) => TV.isRed(l.asin, pl())) : [];
    const keep = pv.lines.filter((l) => red.indexOf(l) < 0);
    const units = red.length ? keep.reduce((t, l) => t + (Number(l.qty) || 0), 0) : pv.units;
    const rn = red.length;
    const redWords = rn ? " " + rn + " red line" + (rn === 1 ? "" : "s") + " (complaint problem) stay" + (rn === 1 ? "s" : "") + " out - add " + (rn === 1 ? "it" : "each") + " from the carry-over list; it asks twice." : "";
    finishAsk = { text: "Replace the buylist with " + keep.length + " line(s) / " + units + " unit(s)" + (money > 0 && !rn ? " (~$" + Math.round(money) + (Number(pv.costUnknown) > 0 ? " + " + Math.floor(Number(pv.costUnknown)) + " line" + (Math.floor(Number(pv.costUnknown)) === 1 ? "" : "s") + " with no price" : "") + ")" : "") + " left from " + pv.label + "?" + (pv.willSetAside ? " Today's list is set aside (Bring back today's list puts it back)." : "") + redWords, notes: [] };
    drawn = ""; draw();
  }
  async function finishGo(b) {
    finishAsk = null;
    const r = await act("carryOverFinish", {}, { btn: b });
    drawn = ""; draw();
    if (r && r.ok && r.result) say("Buylist is now " + r.result.added + " \u00b7 " + r.result.units + " unit(s)" + (r.result.skipped && r.result.skipped.length ? " \u00b7 skipped " + r.result.skipped.length : "") + (r.result.redWords ? " \u00b7 " + r.result.redWords : "") + "."); // B-2871: the red lines left for you
  }
  let drawn = "";
  function draw() {
    const host = document.getElementById("carryOverHost");
    if (!host) return;
    const a = document.activeElement;
    if (a && host.contains(a) && a.tagName === "INPUT") return; // never redraw under a typed quantity
    const data = pg().carryOver || null;
    const key = JSON.stringify(data) + "|" + (finishAsk ? finishAsk.text : "");
    if (key === drawn) return;
    drawn = key;
    host.textContent = "";
    const days = data && Array.isArray(data.days) ? data.days : [];
    const count = days.reduce((t, d) => t + (d.lines || []).length, 0);
    const setAside = data && data.setAside ? data.setAside : null; // B-2193
    const finishList = data && data.finishList ? data.finishList : null;
    host.hidden = count === 0 && !setAside && !finishList;
    if (host.hidden) return;
    const sec = el("section", "card co-card");
    const head = el("h3", "", "Not fully bought - last 3 days");
    const cnt = el("span", "count", " " + count);
    cnt.setAttribute("data-v2-figure", ""); // B-2859 A4
    head.appendChild(cnt);
    sec.appendChild(head);
    if (finishList) sec.appendChild(el("div", "co-banner", "Finishing " + dayWords(finishList.day) + "'s orders - Generate makes today's list")); // B-2193
    if (setAside && (finishList || !data.hasList)) sec.appendChild(btnOf("Bring back today's list (" + setAside.lines + " lines)", "mini-btn", async (b) => { const r = await act("buylistBringBack", {}, { btn: b }); if (r && r.ok) say("Today's list is back."); }));
    if (!data.hasList && !finishList) sec.appendChild(el("p", "muted small", "Generate or restore today's buylist first - the buttons add to it."));
    const fin = data.finish && data.finish.lines > 0 ? data.finish : null;
    if (fin) {
      sec.appendChild(btnOf("Finish " + fin.label + "'s orders (" + fin.lines + " lines)", "mini-btn primary-btn", (b) => finishPress(b)));
      if (finishAsk) {
        const cf = el("div", "co-confirm");
        cf.appendChild(el("div", "", finishAsk.text));
        for (const n of finishAsk.notes.slice(0, 8)) cf.appendChild(el("div", "muted small", n));
        cf.appendChild(btnOf("Replace the list", "mini-btn primary-btn", (b) => finishGo(b)));
        cf.appendChild(btnOf("Cancel", "mini-btn", () => { finishAsk = null; drawn = ""; draw(); }));
        sec.appendChild(cf);
      }
    }
    sec.appendChild(btnOf("Check stock", "mini-btn", async (b) => {
      const items = [];
      for (const d of days) for (const l of d.lines || []) if (l.sourceUrl && !(l.decision && l.decision.choice === "ignore")) items.push({ asin: l.asin, sourceUrl: l.sourceUrl });
      if (!items.length) { say("No line has a store link to check.", true); return; }
      const r = await act("carryOverStockCheck", { items: items.slice(0, 40) }, { btn: b, confirm: "Check stock for " + Math.min(items.length, 40) + " product(s)? The computer opens each store page (read only)." });
      if (r && r.ok) say("Stock checked" + (r.result && r.result.checked != null ? ": " + r.result.checked + " product(s)" : "") + ".");
    }));
    for (const d of days) {
      sec.appendChild(el("div", "co-day-head small", d.label + " · " + d.lines.length + " line(s)"));
      for (const l of d.lines) sec.appendChild(lineCard(l, d));
    }
    host.appendChild(sec);
  }
  function start() { draw(); setInterval(draw, 2000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  self.ShopperCarryOver = Object.freeze({ draw });
})();
