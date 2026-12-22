// remote/parity.js - v4.74 (B-567 - B-574, Zach's phone-parity picks).
//
// The laptop controls Zach picked for the phone. ⚠ Owns no rules: every
// button sends a whitelisted command (lib/remote-protocol.js) that runs the
// laptop's OWN handler - the same message the laptop's button sends - and
// the laptop decides and refuses. What is drawn here is what the laptop
// published. Built with textContent only (no innerHTML).
//
//   B-567 Inventory: Quick / Full refresh + "As of" + the chain's status
//   B-568 Inventory: Needs you cards with their answer buttons
//   B-569 Inventory: Latest arrivals (time dropdown), last update, It arrived
//   B-570 Inventory: pencil edit of one product's house / prep count
//   B-571 Inventory: house expiry date per product (saved to All Orders)
//   B-572 Buylist: Ding (Light / Medium / Heavy + note) and the score reason
//   B-573 Run: daily spending goal + goal-stop mode
//   B-574 FBA: refresh (the one Quick / Full chain, B-576)
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = () => self.ShopperRemote || { sendCommand: async () => null, waitFor: async () => "unknown" };

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function btn(label, cls, onClick) {
    const b = node("button", cls || "secondary-btn", label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  // B-645 (v4.84): the same fraction the rest of the phone shows (app.js).
  function units(v) {
    const n = Number(v) || 0;
    return typeof self.shopperUnitsFraction === "function" ? self.shopperUnitsFraction(n) : (Math.round(n * 1000) / 1000).toLocaleString();
  }
  // B-2211 (b): the last payload drawn - a confirm's answer is checked against it (inPageConfirmStill), so Yes never acts on an old picture.
  let lastP = null;
  const MOVED = "That changed while you were being asked - look again, then press again.";
  // drawn = what the button was drawn from; readNow() = what is true when Yes lands. Moved -> nothing is sent, a toast says so.
  function askStill(anchor, text, readNow, drawn) {
    if (typeof self.inPageConfirmStill !== "function") return inPageConfirm(anchor, text); // an old shell without the helper: the plain card
    return self.inPageConfirmStill(anchor, text, readNow, { drawn }, () => { if (typeof toast === "function") toast(MOVED, true); });
  }
  const needsList = (name) => ((lastP && lastP.needs && lastP.needs[name]) || []);
  const frozenUnits = (f) => { const x = needsList("frozen").find((y) => y.orderNumber === f.orderNumber && y.asin === f.asin); return x ? x.units : null; };
  const openUnits = (o) => { const x = needsList("overdue").find((y) => y.orderNumber === o.orderNumber && y.asin === o.asin); return x ? x.open : null; };
  const countNow = (asin, dest) => { const x = ((lastP && lastP.inventory && lastP.inventory.rows) || []).find((y) => y.asin === asin); return x ? (dest === "prep" ? x.prep : x.house) : null; };
  function editing(container) {
    const a = document.activeElement;
    return !!(container && a && a !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && container.contains(a));
  }

  // ---- time: noon on a picked day, where the order LANDS ---------------
  // Same rule as the laptop's wallInputToIso(`${day}T12:00`, destination):
  // Central for the house, Pacific for the prep centre.
  const ZONE = { house: "America/Chicago", prep: "America/Los_Angeles" };
  function zoneParts(ms, zone) {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const o = {};
    for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
    return o;
  }
  function todayFor(dest) {
    const p = zoneParts(Date.now(), ZONE[dest] || ZONE.house);
    return `${p.year}-${p.month}-${p.day}`;
  }
  function noonIso(day, dest) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || "");
    if (!m) return "";
    const want = Date.UTC(+m[1], +m[2] - 1, +m[3], 12, 0);
    let t = want;
    for (let i = 0; i < 3; i++) {
      const p = zoneParts(t, ZONE[dest] || ZONE.house);
      const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
      t += want - seen;
    }
    return new Date(t).toISOString();
  }
  function ctText(ms) {
    if (!ms) return "";
    return new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
  }

  // Send, then (optionally) wait for the laptop's answer. `after` runs only
  // when the laptop said done - a refused first step never fires the second.
  // B-1321 (v2.0.79): through remote/press-feedback.js (= lib/press-feedback.js): "Sent to
  // the laptop…" at once (the press goes through the Main computer), then "Done - drops off"
  // (the card greyed, struck and gone a moment later) when the laptop says done, or the
  // laptop's plain reason beside the button. `opts.drop` - the card goes (default: no).
  async function run(name, payload, button, after, opts) {
    const P = self.ShopperPress;
    if (P && button && !(opts && opts.plain)) {
      let status = "not sent";
      const res = await P.press(button, {
        sending: P.SENT,
        drop: opts ? !!opts.drop : !!(DEFAULT_DROP[name] && DEFAULT_DROP[name](payload || {})),
        row: opts && opts.row,
        // a Needs you card that goes takes one off the "Needs you N" heading too
        counts: button.closest && button.closest("#needsSection") && document.querySelector("#needsSection h3 .count") ? [document.querySelector("#needsSection h3 .count")] : [],
        run: async () => {
          const id = await R().sendCommand(name, payload);
          status = id ? await R().waitFor(id) : "not sent";
          let reason = "";
          let result = null;
          if (status !== "done" && id && typeof R().readCommand === "function") {
            try { const row = await R().readCommand(id); reason = (row && row.reason) || ""; result = (row && row.result) || null; } catch (e) { /* the status says enough */ }
          }
          return P.phoneAnswer(status, reason, result);
        },
      });
      if (!res) return "busy";
      if (status === "done" && after) await after();
      return status;
    }
    if (button) { button.disabled = true; button.dataset.label = button.dataset.label || button.textContent; button.textContent = "Sending…"; }
    const id = await R().sendCommand(name, payload);
    const status = id ? await R().waitFor(id) : "not sent";
    if (button) { button.disabled = false; button.textContent = button.dataset.label; }
    if (status === "done" && after) await after();
    return status;
  }
  const DROP = { drop: true }; // B-1321: the card / row goes once the laptop says done
  // ... and with no opts given: "It arrived" on a check card goes when all of it arrived.
  const DEFAULT_DROP = { onTheWayArrived: (p) => p.quantity == null };

  // ---- B-567: refresh bar ------------------------------------------------
  function refreshBar(host, p, where) {
    host.textContent = "";
    const rec = p.refresh || null;
    const running = !!(rec && rec.running);
    const row = node("div", "controls parity-refresh");
    const q = btn(running && rec.mode === "quick" ? "Refreshing…" : "Quick refresh", "secondary-btn", () => run("refreshAll", { mode: "quick" }, q, null, { plain: true }));
    const f = btn(running && rec.mode === "full" ? "Refreshing…" : "Full refresh", "primary-btn", () => run("refreshAll", { mode: "full" }, f, null, { plain: true }));
    q.title = "About 20 seconds: everything except reading email.";
    f.title = "About 2.5 minutes: everything, email included.";
    q.disabled = f.disabled = running;
    row.append(q, f);
    host.append(row);
    let line = "";
    if (rec) {
      const label = rec.mode === "quick" ? "Quick refresh" : "Full refresh";
      if (rec.running) line = `${label} running${rec.phase ? " - " + rec.phase : ""}… (started ${ctText(rec.startedAt)})`;
      else if (rec.finishedAt) line = `${label} finished ${ctText(rec.finishedAt)}${rec.notes && rec.notes.length ? " (" + rec.notes.join("; ") + ")" : ""}.` + (rec.problems && rec.problems.length ? " ⚠ " + rec.problems.join("; ") + "." : "");
    }
    // B-1088 (v2.0.55): a finished refresh with no problem is a timestamp - it goes behind the
    // tab's ⓘ with the explainer (remote/updated-line.js); running or a problem stays in sight.
    const quiet = !!(rec && !rec.running && !(rec.problems && rec.problems.length));
    if (line) host.append(node("p", "muted small" + (quiet ? " upd-more" : ""), line));
    if (where === "fba") host.append(node("p", "muted small upd-more", "The same Quick / Full refresh as the laptop's Dashboard, Pipeline and FBA pages."));
    if (self.ShopperUpdated) self.ShopperUpdated.sync(host);
  }

  // ---- B-568: Needs you ---------------------------------------------------
  function needCard(title, meta, body) {
    const c = node("div", "line need-card");
    const top = node("div", "inv-row-top");
    top.append(node("b", "inv-title", title));
    c.append(top);
    if (meta) c.append(node("div", "l-meta", meta));
    if (body) c.append(node("div", "need-body", body));
    return c;
  }
  function actions() { return node("div", "controls need-actions"); }

  // ---- B-951 (v2.0.37): "It arrived" takes a quantity ----------------------
  // The laptop's own rule (lib/arrived-quantity.js readArrivedQuantity, kept
  // identical - test v2037-a): blank / not a number / 0 / negative refused;
  // the open units or more = all of it (null - nothing extra is sent, the
  // laptop books every order as before); a fraction below that refused; else
  // whole units. The laptop checks it again and spills it oldest order first.
  function r3(v) { return Math.round((Number(v) || 0) * 1000) / 1000; }
  function readQty(raw, open) {
    const total = r3(open);
    if (raw === null || raw === undefined) return { ok: true, quantity: null, capped: false };
    const range = total >= 1 ? "1 to " + r3(total) : String(r3(total));
    if (typeof raw !== "number" && typeof raw !== "string") return { ok: false, error: "Type how many arrived (" + range + ")." };
    const text = String(raw).trim();
    if (text === "") return { ok: false, error: "Type how many arrived (" + range + ")." };
    const q = Number(text);
    if (!Number.isFinite(q)) return { ok: false, error: "\"" + text.slice(0, 20) + "\" is not a number - type how many arrived (" + range + ")." };
    if (q <= 0) return { ok: false, error: r3(q) + " books nothing - type how many arrived (" + range + ")." };
    if (q >= total - 0.0005) return { ok: true, quantity: null, capped: q > total + 0.0005 };
    if (Math.abs(q - Math.round(q)) > 1e-9) return { ok: false, error: "Whole units only - type 1 to " + Math.floor(total) + ", or " + r3(total) + " for all of it." };
    return { ok: true, quantity: Math.round(q), capped: false };
  }
  function sumUnits(orders) { return r3((orders || []).reduce((t, o) => t + (Number(o && o.units) || 0), 0)); }
  // The box: prefilled with the open units, "of N" beside it, a refusal line under the buttons.
  function qtyBox(open) {
    const wrap = node("span", "need-qty");
    const input = node("input", "need-input need-num need-qty-input");
    input.type = "number";
    input.min = "1";
    input.max = String(r3(open));
    input.step = "any";
    input.inputMode = "numeric";
    input.value = String(r3(open));
    input.title = "Units that arrived - leave " + r3(open) + " for all of it";
    wrap.append(input, node("span", "muted small", "of " + units(open)));
    const bad = node("div", "error-text small", "");
    bad.hidden = true;
    input.addEventListener("input", () => { bad.hidden = true; });
    // -> { ok, quantity } or shows why and returns null
    function pick() {
      const p = readQty(input.value, open);
      if (p.ok) return p;
      bad.textContent = p.error;
      bad.hidden = false;
      input.focus && input.focus();
      return null;
    }
    return { wrap, input, bad, pick };
  }

  // B-1994 (v2.0.151): nothing is asked - Shopper works these out; the phone lists them with no buttons.
  function workingOut(host, needs) {
    const list = (needs && needs.splitsWaiting) || [];
    if (!list.length) return;
    host.append(node("h4", null, "Shopper is working these out"));
    let n = 0;
    for (const w of list) {
      const c = needCard(w.title, "", ""); // B-2069 (v2.0.158): the explanation sits behind an ⓘ by the title
      if (self.ShopperInfoTip) self.ShopperInfoTip.add(c.querySelector(".inv-title"), w.line, { id: "split:" + (++n) + ":" + w.title });
      if (w.names) c.append(node("div", "muted small", w.names));
      host.append(c);
    }
  }

  function renderNeeds(host, needs) {
    host.textContent = "";
    const head = node("h3", null, "Needs you ");
    head.append(node("span", "count s-v2-badge", needs ? String(needs.total) : "-"));
    host.append(head);
    if (!needs) { host.append(node("p", "muted", "Waiting for the laptop to send these (needs Shopper v4.74 on the laptop).")); return; }
    if (!needs.total) { host.append(node("p", "muted", "Nothing is waiting on you.")); workingOut(host, needs); return; }

    for (const f of needs.frozen) {
      const c = needCard(f.title || f.asin, `${f.retailer || "order"} #${f.orderNumber} · ${units(f.units)} units`, "Shopper placed this order, and there is no row for it on All Orders any more. Nothing about it moves until you pick.");
      const a = actions();
      const fix = node("input", "need-input");
      fix.placeholder = "Corrected order number";
      a.append(
        btn("Restore the row", "primary-btn", (e) => run("orderRestore", { orderNumber: f.orderNumber, asin: f.asin }, e.target, null, DROP)),
        fix,
        btn("Repair", "secondary-btn", (e) => { if (fix.value.trim()) run("orderRepair", { orderNumber: f.orderNumber, asin: f.asin, newOrderNumber: fix.value.trim() }, e.target, null, DROP); }),
        btn("Cancel this order", "danger-btn", async (e) => { const t = e.target; const drawnUnits = f.units; if (await askStill(t, `Cancel order ${f.orderNumber} (${units(f.units)} units)?`, () => frozenUnits(f), drawnUnits)) run("orderCancel", { orderNumber: f.orderNumber, asin: f.asin, units: f.units }, e.target, null, DROP); })
      );
      c.append(a);
      host.append(c);
    }

    for (const o of needs.overdue) {
      const c = needCard(o.title || o.asin, `${o.retailer || "order"} #${o.orderNumber} · to ${o.destination === "prep" ? "Prep" : "the House"} · ${o.ageDays} days ago`,
        `${units(o.open)} of ${units(o.ordered)} units still open. ` +
          (o.late && o.late.daysLate
            ? `Due ${o.late.date} - ${o.late.daysLate} day(s) ago.`
            : o.emails ? `${o.emails} delivery email(s) landed.` : "No delivery email has ever landed.") +
          (o.says ? ` ${o.says}` : "") + (o.waitingFor ? ` Waiting for: ${o.waitingFor}.` : ""));
      const a = actions();
      const day = node("input", "need-input");
      day.type = "date";
      day.value = todayFor(o.destination);
      // B-951 (v2.0.37): how many arrived (default the open units = all of it).
      const qb = qtyBox(o.open);
      a.append(
        qb.wrap,
        btn("It arrived", "primary-btn", (e) => {
          const p = qb.pick();
          if (!p) return;
          run("arrivedQty", { asin: o.asin, destination: o.destination === "prep" ? "prep" : "house", orders: [{ orderNumber: o.orderNumber, units: o.open }], ...(p.quantity == null ? {} : { quantity: p.quantity }), at: noonIso(day.value, o.destination) || new Date().toISOString(), section: "Phone › Needs you" }, e.target, null, { drop: p.quantity == null });
        }),
        day,
        btn("It never arrived", "danger-btn", async (e) => { const t = e.target; const drawnOpen = o.open; if (await askStill(t, `Mark ${units(o.open)} units of order ${o.orderNumber} as never arrived?`, () => openUnits(o), drawnOpen)) run("orderNeverArrived", { orderNumber: o.orderNumber, asin: o.asin, units: o.open }, e.target, null, DROP); }),
        btn("Keep waiting", "secondary-btn", (e) => run("orderKeepWaiting", { key: o.key }, e.target, null, DROP))
      );
      c.append(a, qb.bad);
      host.append(c);
    }

    for (const s of needs.stayed) {
      const c = needCard(`${s.batch} · ${s.location}`, s.at ? `went out ${ctText(Date.parse(s.at) || s.at)}` : "",
        `${s.rows.length} product(s) still read above zero on the ${s.location} shelf when this shipment went out. Answer for each product.`);
      // B-1251 (v2.0.73): one answer PER PRODUCT - the laptop card's own two messages, for that product only.
      for (const r of s.rows) {
        const row = node("div", "need-stayed-row");
        row.append(node("div", "l-meta", `${r.title || r.asin}: shipped ${units(r.shipped)} · left ${units(r.left)} · now ${units(r.now)}`));
        if (r.id) {
          const a = actions();
          const gone = () => { row.hidden = true; };
          a.append(
            btn("Stayed", "secondary-btn", async (e) => { if (await run("dismissCheck", { id: r.id }, e.target) === "done") gone(); }),
            btn("Didn't stay", "primary-btn", (e) => run("setPartialCounts", {
              destination: s.location,
              entries: [{ asin: r.asin, units: r.takeOffTo }],
              excludeBatchIds: s.batchId ? [String(s.batchId)] : [],
              note: `Nothing stayed behind from ${s.batch}: ${r.title || r.asin} (B-539 / B-1251, from the phone)`,
            }, e.target, async () => { if (await run("dismissCheck", { id: r.id }) === "done") gone(); }))
          );
          row.append(a);
        }
        c.append(row);
      }
      host.append(c);
    }

    workingOut(host, needs);

    for (const k of needs.checks) {
      const c = needCard(k.title, "", k.body);
      const a = actions();
      // B-942 (v2.0.36): B-935's "did these arrive?" - the laptop books them and the card drops off.
      // B-951 (v2.0.37): how many arrived; all of it sends the card's answer as before.
      const kq = k.arrived ? qtyBox(sumUnits(k.arrived.orders)) : null;
      if (k.arrived) a.append(kq.wrap, btn("It arrived", "primary-btn", (e) => { const p = kq.pick(); if (p) run("onTheWayArrived", p.quantity == null ? k.arrived : { ...k.arrived, quantity: p.quantity }, e.target); }));
      a.append(btn(k.button || "Dismiss", "secondary-btn", (e) => run("dismissCheck", { id: k.id }, e.target, null, DROP)));
      c.append(a);
      if (kq) c.append(kq.bad);
      host.append(c);
    }
    if (needs.shipmentsOnLaptop) host.append(node("p", "muted small", `${needs.shipmentsOnLaptop} shipment question(s) - answer those on the laptop.`));
  }

  // ---- B-569: Latest arrivals ------------------------------------------------
  // B-968 (v2.0.39, Zach): opens at 2 hours, like the laptop's Pipeline (B-750);
  // a pick is remembered on this phone under the laptop page's key name.
  const LATEST_HOURS_KEY = "shopperArrivalsLatestHours";
  const LATEST_HOURS_CHOICES = [2, 8, 12, 24, 48];
  let latestHours = 2;
  try {
    const saved = Number(localStorage.getItem(LATEST_HOURS_KEY));
    if (LATEST_HOURS_CHOICES.includes(saved)) latestHours = saved;
  } catch (e) { /* storage off: 2 hours */ }
  function renderLatest(host, inv) {
    host.textContent = "";
    const head = node("h3", null, "Latest arrivals ");
    const sel = node("select", "need-input");
    for (const h of LATEST_HOURS_CHOICES) {
      const o = node("option", null, `${h} hours`);
      o.value = String(h);
      if (h === latestHours) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener("change", () => {
      latestHours = Number(sel.value) || 2;
      try { localStorage.setItem(LATEST_HOURS_KEY, String(latestHours)); } catch (e) { /* per-phone nicety */ }
      renderLatest(host, inv);
    });
    head.append(sel);
    host.append(head);
    const all = (inv && inv.arrivals && inv.arrivals.latest) || [];
    const floor = Date.now() - latestHours * 3600000;
    // B-976 (v2.0.40): a delivery booked late is listed by when it was booked.
    const rows = all.filter((r) => Number(r.listedAtMs || r.occurredAtMs) >= floor);
    if (!rows.length) { host.append(node("p", "muted", all.length ? `Nothing in the last ${latestHours} hour(s).` : "Nothing.")); return; }
    const total = rows.reduce((t, r) => t + (Number(r.units) || 0), 0);
    host.append(node("p", "muted small", `${units(total)} units · ${rows.length} delivery event(s) in the last ${latestHours} hour(s)`));
    for (const r of rows) {
      const row = node("div", "line inv-arrival");
      const top = node("div", "inv-row-top");
      if (self.ShopperRowThumbs) top.append(self.ShopperRowThumbs.node(r.th)); // B-2666
      // B-2699: a set part k > 1 delivery shows its own units and the part (same words as the laptop's Latest Arrivals table).
      const ub = node("b", "inv-units", r.setPart ? units(r.partUnits) + "u \u00B7 part " + r.setPart.k + "/" + r.setPart.n : r.units == null ? "-" : units(r.units) + "u");
      if (r.setPart) ub.title = "Set part - counted with part 1";
      top.append(node("span", "inv-title", r.title || r.asin), ub);
      row.append(top);
      const late = Number(r.bookedAtMs) - Number(r.occurredAtMs) > 3600000 ? `booked ${ctText(r.bookedAtMs)}` : "";
      const lm = node("div", "l-meta", [r.asin, r.retailer, r.destination].filter(Boolean).join(" · ") + " · "); // B-2691: the carrier is a logo pill
      if (r.carrier && self.ShopperCarrierLogos) lm.append(self.ShopperCarrierLogos.node(r.carrier, { height: 16 }));
      else lm.append(r.carrier || "carrier not read yet");
      lm.append(" · " + [ctText(r.occurredAtMs), late].filter(Boolean).join(" · "));
      row.append(lm);
      host.append(row);
    }
  }

  // Called by app.js for every arrival row it draws (B-569).
  // B-1077 (v2.0.55): one line per row - title · units · "It arrived" · ▾. The
  // details (the meta line, last update) and the quantity + date boxes sit
  // under ▾ ("Different amount"), closed. The boxes keep their defaults while
  // closed (the open units, today) - so "It arrived" on its own sends exactly
  // what it sent before (all of it, today); closing ▾ puts the defaults back.
  function decorateArrival(rowEl, r, kind) {
    const top = rowEl.querySelector ? rowEl.querySelector(".inv-row-top") : null;
    const more = node("div", "s55-arr-more");
    more.hidden = true;
    const diff = node("div", "s55-arr-diff");
    const info = node("div", "s55-arr-info");
    more.append(diff, info);
    // app.js's meta line goes under ▾ with the last update.
    if (rowEl.querySelectorAll) for (const m of rowEl.querySelectorAll(":scope > .l-meta")) info.append(m);
    if (r.lastUpdate) info.append(node("div", "l-meta", `Last update: ${r.lastUpdate.text}${r.lastUpdate.atMs ? " (" + ctText(r.lastUpdate.atMs) + ")" : ""}`));
    else info.append(node("div", "l-meta muted", "No tracking email yet"));
    // B-1997 (v2.0.151): what the mails and the card charge show for this overdue row (the laptop's own sentence).
    if (r.says) info.append(node("div", "l-meta", r.says));
    if (r.waitingFor) info.append(node("div", "l-meta muted", `Waiting for: ${r.waitingFor}`));
    // B-2514: a delivered set part waiting for the other part - no Receive button (it would book part 1 a second time).
    if (kind === "setwait") { rowEl.append(more); if (top) top.append(arrToggle(rowEl, more, null)); return; }
    // B-691 (v4.93): "It arrived" + date on EVERY arrival row (Today,
    // Tomorrow, each later day, No date) - was Overdue only. Same command
    // (orderArrived) and the same orders-to-close the laptop published.
    const a = actions();
    if (!r.closeOrders || !r.closeOrders.length) {
      a.append(node("span", "muted small", "Refresh to mark this arrived (several orders behind it)."));
      rowEl.append(a, more);
      if (top) top.append(arrToggle(rowEl, more, null));
      return;
    }
    const dest = r.destination === "prep" ? "prep" : "house";
    const day = node("input", "need-input");
    day.type = "date";
    day.value = todayFor(dest);
    // B-951 (v2.0.37): how many arrived (default the row's open units = all of
    // it). ONE arrivedQty command for every order behind the row - the laptop
    // books a part quantity oldest order first and the row keeps the rest.
    const qb = qtyBox(sumUnits(r.closeOrders));
    // B-2333 (16): the button says what it books ("Receive 12 units") and follows the box; the command below is unchanged.
    const openUnits = sumUnits(r.closeOrders);
    const recvLabel = () => {
      const p = readQty(qb.input.value, openUnits);
      if (!p.ok) return "Receive";
      const q = p.quantity == null ? openUnits : p.quantity;
      return "Receive " + units(q) + " unit" + (q === 1 ? "" : "s");
    };
    const b = btn(recvLabel(), "primary-btn", async () => {
      if (!day.value) return;
      const p = qb.pick();
      if (!p) { openMore(true); return; }
      const where = kind === "overdue" ? "Overdue" : kind === "setpart" ? "Set part" : "Upcoming";
      await run("arrivedQty", { asin: r.asin, destination: dest, orders: r.closeOrders.map((o) => ({ orderNumber: o.orderNumber, units: o.units })), ...(p.quantity == null ? {} : { quantity: p.quantity }), at: noonIso(day.value, dest), note: "Marked arrived from the phone's Arrivals › " + where, section: "Phone › " + where }, b, null, { drop: p.quantity == null, row: rowEl });
    });
    qb.input.addEventListener("input", () => { if (!b.disabled) { delete b.dataset.pressLabel; b.textContent = recvLabel(); } });
    const label = node("span", "s55-diff-label muted small", "Receive:");
    a.append(label, qb.wrap, day, b); // B-2691: Receive under the ▾
    diff.append(a, qb.bad);
    const reset = () => {
      qb.input.value = String(r3(sumUnits(r.closeOrders)));
      if (!b.disabled) { delete b.dataset.pressLabel; b.textContent = recvLabel(); }
      qb.bad.hidden = true;
      day.value = todayFor(dest);
    };
    const tog = arrToggle(rowEl, more, reset);
    const openMore = tog.__open;
    // B-2691: only the ▾ on the top line; Receive sits under it with the amount + date.
    if (top) top.append(tog);
    else rowEl.append(tog);
    rowEl.append(more);
  }
  // The ▾ on an arrival row: opens the details + "Different amount" boxes; closing puts the defaults back.
  function arrToggle(rowEl, more, reset) {
    const t = node("button", "s55-arr-toggle", "▾");
    t.type = "button";
    t.title = "Different amount or date, and details";
    const set = (on) => {
      more.hidden = !on;
      t.textContent = on ? "▴" : "▾";
      if (t.setAttribute) { t.setAttribute("aria-expanded", String(on)); t.setAttribute("aria-label", on ? "Close: back to all of it, today" : "Different amount or date, and details"); }
      if (rowEl.classList) rowEl.classList.toggle("s55-open", on);
      if (!on && reset) reset();
    };
    t.__open = set;
    t.addEventListener("click", () => set(more.hidden));
    const title = rowEl.querySelector ? rowEl.querySelector(".inv-row-top .inv-title") : null;
    if (title) title.addEventListener("click", () => set(more.hidden));
    set(false);
    return t;
  }

  // ---- B-570 / B-571: product row pencil + expiry ------------------------------
  let expiry = {};
  function decorateProduct(rowEl, r) {
    const a = actions();
    const pencil = btn("✎ Count", "secondary-btn", () => {
      if (rowEl.querySelector(".parity-edit")) return;
      const box = node("div", "parity-edit controls");
      const where = node("select", "need-input");
      for (const [v, t] of [["house", `House (now ${units(r.house)})`], ["prep", `Prep (now ${units(r.prep)})`]]) { const o = node("option", null, t); o.value = v; where.append(o); }
      const num = node("input", "need-input need-num");
      num.type = "number";
      num.step = "any";
      num.placeholder = "units on the shelf";
      const note = node("input", "need-input");
      note.placeholder = "Note (optional)";
      const save = btn("Save", "primary-btn", async () => {
        if (num.value === "") return;
        const now = where.value === "prep" ? r.prep : r.house;
        const dest = where.value;
        if (!(await askStill(null, `Set ${dest === "prep" ? "Prep" : "House"} for ${r.title || r.asin} from ${units(now)} to ${units(num.value)}? Only this product changes.`, () => countNow(r.asin, dest), now))) return; // B-2211 (b): the count moved while asked -> nothing sent
        // B-1321 (v2.0.79): "Done - saved" stays readable for a moment before the box closes.
        run("setCount", { asin: r.asin, destination: where.value, units: Number(num.value) || 0, note: note.value || "Set from the phone" }, save, async () => setTimeout(() => box.remove(), (self.ShopperPress && self.ShopperPress.LINGER_MS) || 0));
      });
      box.append(where, num, note, save, btn("Cancel", "secondary-btn", () => box.remove()));
      if (Number(r.helper) > 0) box.prepend(node("div", "muted small", `${units(r.helper)} with the helper - do not count them.`)); // B-2827
      rowEl.append(box);
      num.focus();
    });
    a.append(pencil);
    if (Number(r.house) > 0) {
      // B-683 (v4.93): a typed MM/DD/YYYY box (numeric keypad, slashes put
      // in automatically) instead of the iOS calendar wheel. Still sends
      // YYYY-MM-DD; empty clears, as before; anything else half-typed or
      // impossible is refused here and never sent.
      const DI = self.ShopperDateInput;
      const d = node("input", "need-input date-typed");
      if (DI) DI.attach(d); else d.type = "date";
      d.value = DI ? DI.isoToTyped(expiry[r.asin] || "") : (expiry[r.asin] || "");
      d.title = "Expiry date - saved to All Orders, same cell as the laptop's Expires column";
      const bad = node("span", "error-text small", "Use MM/DD/YYYY");
      bad.hidden = true;
      d.addEventListener("input", () => { bad.hidden = true; });
      const save = btn("Save expiry", "secondary-btn", () => {
        const expires = DI ? DI.readValue(d.value) : (d.value || "");
        if (expires === null) {
          bad.hidden = false;
          d.setAttribute("aria-invalid", "true");
          d.focus();
          return;
        }
        run("houseExpirySet", { asin: r.asin, expires }, save);
      });
      a.append(node("span", "muted small", "Expires"), d, save, bad);
    }
    rowEl.append(a);
  }

  // ---- B-572: buylist ding + score reason -----------------------------------------
  const DING = [["light", "Light (-15%)"], ["medium", "Medium (-35%)"], ["heavy", "Heavy (-60%)"]];
  function decorateBuylistCard(cardEl, i) {
    if (i.scoreReason) {
      const d = node("details", "parity-why");
      d.append(node("summary", null, "Why this Buy Score"));
      d.append(node("pre", "parity-why-text", i.scoreReason));
      cardEl.append(d);
    }
    const a = actions();
    if (i.ding) {
      const label = (DING.find((x) => x[0] === i.ding.level) || [null, i.ding.level])[1];
      a.append(node("span", "l-meta", `Dinged ${label}: ${i.ding.note}`), btn("Remove ding", "danger-btn", (e) => run("dingRemove", { asin: i.asin }, e.target)));
    } else {
      a.append(btn("Ding…", "secondary-btn", () => {
        if (cardEl.querySelector(".parity-ding")) return;
        const box = node("div", "parity-ding controls");
        const lvl = node("select", "need-input");
        for (const [v, t] of DING) { const o = node("option", null, t); o.value = v; lvl.append(o); }
        const note = node("input", "need-input");
        note.placeholder = "Why (required)";
        const save = btn("Save ding", "primary-btn", () => {
          if (!note.value.trim()) { note.focus(); return; }
          run("dingSet", { asin: i.asin, level: lvl.value, note: note.value.trim(), title: i.title || "" }, save, async () => box.remove());
        });
        box.append(lvl, note, save, btn("Cancel", "secondary-btn", () => box.remove()));
        cardEl.append(box);
      }));
    }
    cardEl.append(a);
  }

  // ---- B-573: goal + stop mode -----------------------------------------------------
  // B-1082 (v2.0.55): folded to one line - "Goal $1,500 · stop after order ·
  // Edit" - with the same form under Edit. Open / shut survives a re-draw;
  // a saved goal folds it again.
  let goalOpen = false;
  const GOAL_MODE_SHORT = { asap: "stop after order", finishLine: "finish the line" };
  function goalSummaryText(s) {
    const n = Math.round(Number(s && s.goal) || 0);
    return `Goal $${n.toLocaleString("en-US")} · ${GOAL_MODE_SHORT[s && s.goalStopMode] || GOAL_MODE_SHORT.asap}`;
  }
  function renderGoal(host, p) {
    if (editing(host)) return;
    host.textContent = "";
    const s = p.spendSettings;
    if (!s) { host.append(node("p", "muted small", "Spending goal: waiting for the laptop (needs Shopper v4.74).")); return; }
    const fold = node("details", "goal-fold");
    fold.open = goalOpen;
    fold.addEventListener("toggle", () => { goalOpen = fold.open; });
    const sum = node("summary", "goal-sum");
    sum.append(node("span", "goal-sum-text", goalSummaryText(s)), node("span", "goal-edit", "Edit"));
    fold.append(sum);
    const row = node("div", "controls");
    const goal = node("input", "need-input need-num");
    goal.type = "number";
    goal.min = "0";
    goal.max = "20000";
    goal.step = "1";
    goal.value = String(s.goal || 0);
    const mode = node("select", "need-input");
    for (const [v, t] of [["asap", "Stop after the order it is placing"], ["finishLine", "Finish the current line"]]) { const o = node("option", null, t); o.value = v; if (v === s.goalStopMode) o.selected = true; mode.append(o); }
    const save = btn("Save goal", "primary-btn", () => run("spendSettingsSet", { goal: Number(goal.value) || 0, goalStopMode: mode.value }, save, async () => {
      goalOpen = false;
      const f = host.querySelector("details.goal-fold");
      if (f) f.open = false;
    }));
    row.append(node("span", "t-label", "Daily goal $"), goal, node("span", "t-label", "When met"), mode, save);
    fold.append(row);
    if (s.goalSetAt) fold.append(node("p", "muted small", `Goal set ${ctText(s.goalSetAt)}.`));
    host.append(fold);
  }

  function render(p) {
    if (!p) return;
    lastP = p;
    expiry = p.houseExpiry || {};
    const inv = p.inventory;
    const rkey = JSON.stringify(p.refresh || null);
    for (const [id, where] of [["invRefresh", "inventory"], ["fbaRefresh", "fba"]]) {
      const host = $(id);
      if (host && host.dataset.key !== rkey) { host.dataset.key = rkey; refreshBar(host, p, where); }
    }
    const needs = $("needsSection");
    if (needs && !editing(needs)) {
      const key = JSON.stringify(p.needs || null);
      if (needs.dataset.key !== key) { needs.dataset.key = key; renderNeeds(needs, p.needs); }
    }
    const latest = $("latestSection");
    if (latest && !editing(latest)) {
      const key = JSON.stringify((inv && inv.arrivals && inv.arrivals.latest) || null) + "|" + latestHours;
      if (latest.dataset.key !== key) { latest.dataset.key = key; renderLatest(latest, inv); }
    }
    const goal = $("goalBox");
    if (goal) {
      const key = JSON.stringify(p.spendSettings || null);
      if (goal.dataset.key !== key) { goal.dataset.key = key; renderGoal(goal, p); }
    }
  }

  self.ShopperParity = Object.freeze({ render, decorateArrival, decorateProduct, decorateBuylistCard, noonIso, todayFor, arrivedQuantity: readQty });
})();
