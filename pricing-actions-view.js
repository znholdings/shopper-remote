// remote/pricing-actions-view.js - v2.0.135 (B-1797, chunk P3): the Pricing buttons the phone could not send.
//   Check aged inventory, Check pricing errors (scan then check), COGS check run + per-row pick + Apply (confirm),
//   dismiss a pricing error, Stop a running price fix (confirm). Settings-set / tick-now stay off the phone.
// Host (index.html, builder C): #bmmActionsHost. app.js calls ShopperPricingActions.render(payload) with the whole
// projection; this reads payload.pages.{cogs,pricingErrors,pricingFixes}.
(function () {
  "use strict";
  // ---- shared by the four *-actions-view.js files (identical copy; the first one loaded wins) ----
  function makeAct() {
    const WAIT_MS = 3 * 60 * 1000;
    function el(tag, cls, text) {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = String(text);
      return n;
    }
    function toast(text, isError) {
      const t = document.getElementById("toast");
      if (!t) return;
      t.textContent = text;
      t.hidden = false;
      t.classList.toggle("error", !!isError);
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { t.hidden = true; }, 3500);
    }
    function btn(text, cls, onClick) {
      const b = el("button", "secondary-btn ops-btn" + (cls ? " " + cls : ""), text);
      b.type = "button";
      if (onClick) b.addEventListener("click", onClick);
      return b;
    }
    // The reason a finished command row failed, or "" when it worked.
    function failure(status, row) {
      const res = row && row.result && typeof row.result === "object" ? row.result : null;
      if (status !== "done") return (row && row.reason) || ("the computer said " + status);
      if (res && res.ok === false) return res.error || res.reason || res.message || "the computer said no";
      return "";
    }
    // One labelled button -> optional in-page confirm (inPageConfirm) -> one command -> toast. Never two sends for one tap.
    async function run(o) {
      if (o.btn && (o.btn.disabled || o.btn.dataset.busy)) return { ok: false, busy: true };
      if (o.confirm && !(await inPageConfirm(o.btn || null, o.confirm))) return { ok: false, cancelled: true };
      const R = self.ShopperRemote;
      if (!R) { toast("Not connected.", true); return { ok: false }; }
      let pill = null;
      if (o.btn) {
        o.btn.disabled = true;
        o.btn.dataset.busy = "1";
        pill = el("span", "ops-pill", "Working...");
        pill.setAttribute("role", "status");
        if (o.btn.parentNode) o.btn.parentNode.insertBefore(pill, o.btn.nextSibling);
      }
      let out = { ok: false };
      try {
        const id = await R.sendCommand(o.name, o.payload || {});
        if (!id) { toast("Not sent - check the connection.", true); return out; }
        const status = await Promise.race([R.waitFor(id), new Promise((r) => setTimeout(() => r("timeout"), WAIT_MS))]);
        const row = await R.readCommand(id).catch(() => null);
        const why = failure(status, row);
        const res = row && row.result && typeof row.result === "object" ? row.result : null;
        if (why) toast((o.fail || "Not done") + ": " + String(why).slice(0, 160), true);
        else if (res && res.note === "no direct response") toast("Started on the computer - watch the activity bar.");
        else toast(o.ok || "Done");
        out = { ok: !why, row, result: res, status };
        if (!why && typeof o.done === "function") o.done(res, row);
      } catch (e) {
        toast("Not sent: " + ((e && e.message) || "no connection"), true);
      } finally {
        if (pill) pill.remove();
        if (o.btn) { o.btn.disabled = false; delete o.btn.dataset.busy; }
      }
      return out;
    }
    const clip = (s, n) => String(s == null ? "" : s).slice(0, n);
    const arr = (v) => (Array.isArray(v) ? v : []);
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    // Don't redraw under a finger: a focused field or a running button holds the redraw.
    const editing = (host) => !!(host && (host.querySelector("[data-busy]") || (host.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName))));
    return { el, toast, btn, run, failure, clip, arr, obj, editing };
  }
  if (!document.getElementById("ops-act-css")) {
    const st = document.createElement("style");
    st.id = "ops-act-css";
    st.textContent = ".ops-card{margin:10px 0;padding:8px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px}.ops-card h3{margin:0 0 6px;font-size:15px}.ops-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}.ops-line{padding:6px 0;border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);overflow-wrap:anywhere}.ops-pill{font-size:12px;opacity:.8}.ops-btn{min-height:40px}.ops-in{min-height:36px;max-width:100%;box-sizing:border-box}";
    document.head.appendChild(st);
  }
  const A = self.ShopperOpsAct || (self.ShopperOpsAct = makeAct());
  const { el, toast, btn, run, clip, arr, obj, editing } = A;

  Object.assign(typeof REMOTE_LABELS !== "undefined" ? REMOTE_LABELS : {}, {
    agedCheck: "Check aged inventory", cogsCheckRun: "Run COGS check", cogsCheckApply: "Apply COGS picks",
    pricingErrorsCheck: "Check pricing errors", pricingIssuesScan: "Scan pricing issues", pricingErrorsDismiss: "Dismiss pricing error", pricingFixStop: "Stop price fix", pricingFixDismiss: "Dismiss price fix", listingsRemove: "Close & delete listings",
  });

  const $ = (id) => document.getElementById(id);
  let sig = "";
  const money = (v) => (Number.isFinite(Number(v)) && v !== "" && v != null ? "$" + Number(v).toFixed(2) : "-");

  let curOpen = []; // B-2345: SKUs with an open pricing error (set by render) - those cannot be closed & deleted
  let menuOpen = false; // B-2071 (v2.0.158): the Checks menu's open state (this phone, in memory)
  const when = (v) => (self.ShopperPlain ? self.ShopperPlain.when(v) : clip(v, 30)); // B-2073

  function checksRow() {
    const row = el("div", "ops-row");
    const aged = btn("Check aged inventory", "ops-aged");
    aged.addEventListener("click", () => run({ name: "agedCheck", payload: {}, btn: aged, ok: "Checking aged inventory on the computer" }));
    const errs = btn("Check pricing errors now", "ops-errs");
    // The desktop presses Scan, THEN Check (belowmin.js): one phone button sends both, in order.
    errs.addEventListener("click", async () => {
      const a = await run({ name: "pricingIssuesScan", payload: {}, btn: errs, ok: "Scanned" });
      if (a.ok) await run({ name: "pricingErrorsCheck", payload: {}, btn: errs, ok: "Checking pricing errors on the computer" });
    });
    row.append(aged, errs);
    return row;
  }
  function checks() {
    const card = el("section", "ops-card ops-pricing-checks");
    card.appendChild(el("h3", "", "Checks"));
    card.appendChild(checksRow());
    return card;
  }
  // B-2071 (v2.0.158): Check aged / Check pricing errors / Run COGS check and their last-run lines in ONE closed menu.
  function checksMenu(cogs) {
    const c = obj(cogs), check = obj(c.check);
    const n = arr(check.rows).length;
    const d = el("details", "ops-card ops-checks-menu");
    d.open = menuOpen;
    const sum = el("summary", "ops-menu-sum", "⋯ Checks");
    if (n) sum.appendChild(el("span", "count", " · COGS: " + n + " to fix"));
    d.appendChild(sum);
    d.addEventListener("toggle", () => { menuOpen = d.open; });
    d.appendChild(checksRow());
    const top = el("div", "ops-row");
    const go = btn("Run COGS check", "ops-cogs-run");
    go.addEventListener("click", () => run({ name: "cogsCheckRun", payload: {}, btn: go, ok: "Checking COGS on the computer" }));
    top.appendChild(go);
    d.appendChild(top);
    if (check.at) d.appendChild(el("p", "muted small", "Last check " + when(check.at) + (c.tolerance != null ? " · tolerance " + money(c.tolerance) : "")));
    if (c.lastApply) d.appendChild(el("p", "muted small", "Last apply: " + when(typeof c.lastApply === "string" ? c.lastApply : c.lastApply.at || "")));
    const jl = cogsJobLine(c.job);
    if (jl) d.appendChild(jl);
    return d;
  }

  function errorsCard(pe) {
    const rows = arr(Array.isArray(pe) ? pe : obj(pe).rows);
    if (!rows.length) return null;
    const card = el("section", "ops-card ops-pricing-errors");
    card.appendChild(el("h3", "", "Pricing errors (" + rows.length + ")"));
    for (const r of rows.slice(0, 30)) {
      const line = el("div", "ops-line ops-err-row");
      line.appendChild(el("div", "", clip(r.title || r.asin || r.sku, 80)));
      line.appendChild(el("div", "muted small", [clip(r.kind, 40), clip(r.sku, 40), clip(r.since, 30)].filter(Boolean).join(" · ")));
      const d = btn("Dismiss", "ops-err-dismiss");
      d.addEventListener("click", () => run({ name: "pricingErrorsDismiss", payload: { sku: clip(r.sku, 60) }, btn: d, ok: "Dismissed", done: () => line.remove() }));
      line.appendChild(d);
      card.appendChild(line);
    }
    return card;
  }

  // B-2217 (v2.0.178): Listing problems - the laptop Pricing page's section (lib/listing-problems-view.js), read-only here:
  // blocked first (Amazon says not buyable on Amazon.com), then errors on listings that still sell. Each row: product, ASIN / SKU,
  // units, the reason in words, Amazon's message in full, and "Fix in Seller Central". Dismiss / snooze is on the laptop.
  // B-2764: Restore min/max (the laptop reads Seller Snap first and writes only while it still shows the fix's figures) or Dismiss.
  function fixBtns(line, r, own) {
    const f = obj(r.fix);
    const sku = clip(r.sku, 60);
    if (f.restore) {
      const b = btn("Restore min/max", "ops-lp-restore");
      b.addEventListener("click", () => run({ name: "pricingFixStop", payload: { sku }, confirm: "Restore min/max? Your original min / max go back in Seller Snap.", btn: b, ok: "Restoring on the computer" }));
      line.appendChild(b);
    } else if (f.canDismiss === true) {
      const b = btn("Dismiss", "ops-lp-dismiss");
      b.addEventListener("click", () => run({ name: "pricingFixDismiss", payload: { sku }, btn: b, ok: "Dismissed", done: () => { if (own) line.remove(); else b.remove(); } }));
      line.appendChild(b);
    }
  }

  function listingCard(lp, ctx) {
    const p = obj(lp);
    const blocked = arr(p.blocked), errors = arr(p.errors);
    const priceFixed = arr(p.priceFixed).filter((r) => r && r.sku); // B-2764
    if (!blocked.length && !errors.length && !priceFixed.length) return null;
    const card = el("section", "ops-card ops-listing-problems");
    card.id = "lpPhone";
    const inStock = [...blocked, ...errors].filter((r) => r && r.counted).length + priceFixed.length; // the count the laptop tab and Do next show: listings WITH stock (a zero-stock row is listed, not counted) + B-2764's price-fixed rows
    card.appendChild(el("h3", "", "Listing problems (" + inStock + ")"));
    card.appendChild(el("p", "muted small", "Problems with the listing's details (not its price). Fix them in Seller Central."));
    // B-2345: Close & Delete Listing - a tick box + button per row, select all, one bulk button. Same words / checks as the laptop
    // (lib/listing-problems-remove.js through ShopperGlance). What each field proves to Main: shownSig = the request arrived intact (a hash of the
    // SKUs sent); shownAt = the read time of the list this card showed (B-2356) - Main refuses if its list was read again since; and Main checks
    // each SKU is still on its own list. Every delete keeps its live gates.
    const G = self.ShopperGlance || null;
    const openSkus = new Set(arr(obj(ctx).openSkus || curOpen));
    const picked = new Set();
    const itemOf = (r) => ({ sku: clip(r.sku, 80), asin: clip(r.asin, 10), title: clip(r.title, 120) });
    // B-2392: Main refuses a phone Close & Delete without the read time of the list the phone showed (B-2356) - a list with none is shown
    // with every box and button off and this reason, instead of a press that comes back "reload the phone page".
    const noReadAt = Number(p.at) > 0 ? "" : "no read time on this list yet - wait for Main's next read";
    const whyNot = (r) => noReadAt || (G ? G.lprWhy({ sku: r.sku, asin: r.asin, units: r.units }, { openSkus }) : "not ready");
    const shownRows = [...blocked, ...errors].slice(0, 60).filter((r) => r && r.sku);
    const sendRemove = async (rows, anchor) => {
      const items = rows.map(itemOf);
      const out = await run({ name: "listingsRemove", payload: { items, close: true, shownSig: G.lprSig(items.map((x) => x.sku)), shownAt: Number(p.at) || 0, confirmed: true }, btn: anchor, ok: "Started on the computer - the listing leaves this list when it is deleted", fail: "Not deleted" });
      if (out.ok) picked.clear();
    };
    const bar = el("div", "ops-row ops-lp-bulk");
    const all = el("label", "small");
    const allCb = el("input", "ops-lp-all"); allCb.type = "checkbox";
    all.append(allCb, document.createTextNode(" Select all shown"));
    const bulk = btn("Close & Delete 0 selected...", "ops-lp-bulk-go");
    const typedBox = el("div", "ops-card ops-lp-typed"); typedBox.hidden = true;
    const eligible = () => shownRows.filter((r) => !whyNot(r));
    const sync = () => {
      const able = eligible();
      allCb.checked = able.length > 0 && able.every((r) => picked.has(r.sku));
      allCb.disabled = !able.length;
      const sendable = shownRows.filter((r) => picked.has(r.sku) && !whyNot(r)).length; // B-2357: the count the tap really sends
      bulk.textContent = "Close & Delete " + sendable + " selected...";
      bulk.disabled = !sendable;
      for (const cb of card.querySelectorAll("input.ops-lp-cb")) cb.checked = picked.has(cb.dataset.sku);
    };
    allCb.addEventListener("change", () => { for (const r of eligible()) { if (allCb.checked) picked.add(r.sku); else picked.delete(r.sku); } sync(); });
    bulk.addEventListener("click", () => {
      const rows = shownRows.filter((r) => picked.has(r.sku) && !whyNot(r));
      if (!rows.length || !G) return;
      const words = G.lprConfirmWords(rows.map(itemOf));
      typedBox.textContent = "";
      typedBox.hidden = false;
      typedBox.appendChild(el("div", "", words.title));
      typedBox.appendChild(el("div", "muted small", words.body));
      for (const l of words.lines.slice(0, 50)) typedBox.appendChild(el("div", "small", l));
      const inp = el("input", "ops-in ops-lp-typed-in"); inp.type = "text"; inp.placeholder = "Type " + words.typed + " to continue"; inp.setAttribute("aria-label", "Type " + words.typed + " to continue");
      const go = btn(words.button, "ops-lp-typed-go"); go.disabled = true;
      const no = btn("Cancel", "ops-lp-typed-no");
      inp.addEventListener("input", () => { go.disabled = inp.value.trim() !== words.typed; });
      go.addEventListener("click", async () => { if (go.disabled) return; typedBox.hidden = true; await sendRemove(rows, bulk); });
      no.addEventListener("click", () => { typedBox.hidden = true; });
      typedBox.append(inp, go, no);
    });
    bar.append(all, bulk);
    card.appendChild(bar);
    if (noReadAt) card.appendChild(el("div", "muted small ops-lp-why", "Close & Delete is off: " + noReadAt + ".")); // B-2392: said once, not on every row
    card.appendChild(typedBox);
    const group = (rows, title) => {
      if (!rows.length) return;
      card.appendChild(el("h4", "ops-lp-h", title + " (" + rows.length + ")"));
      for (const r of rows.slice(0, 30)) {
        const line = el("div", "ops-line ops-lp-row");
        line.dataset.needsId = clip(r.id, 100);
        line.appendChild(el("div", "ops-lp-title", clip(r.title || r.asin || r.sku, 100)));
        const units = r.units == null ? "stock not known" : r.units > 0 ? r.units + " in stock" : "no stock";
        line.appendChild(el("div", "muted small", [clip(r.asin, 12), clip(r.sku, 40), units].filter(Boolean).join(" · ")));
        if (arr(r.reasons).length) line.appendChild(el("div", "ops-lp-reasons small", arr(r.reasons).map((x) => clip(x, 60)).join(" · ")));
        if (r.message) line.appendChild(el("div", "muted small ops-lp-msg", clip(r.message, 600)));
        if (/^https:\/\/sellercentral\.amazon\.com\//.test(String(r.url || ""))) {
          const a = el("a", "ops-lp-fix", "Fix in Seller Central");
          a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer";
          line.appendChild(a);
        }
        if (r.fix && r.fix.line) { line.appendChild(el("div", "small ops-lp-fixline", clip(r.fix.line, 120))); fixBtns(line, r); } // B-2764: Amazon's row for a SKU whose price fix stopped this way
        const why = whyNot(r);
        const del = btn("Close & Delete Listing", "ops-lp-del");
        del.disabled = !!why;
        if (why && why !== noReadAt) line.appendChild(el("div", "muted small ops-lp-why", "Cannot close & delete: " + clip(why, 80)));
        const cb = el("input", "ops-lp-cb"); cb.type = "checkbox"; cb.dataset.sku = clip(r.sku, 80); cb.disabled = !!why;
        cb.setAttribute("aria-label", "Select " + clip(r.title || r.sku, 60) + " for Close & Delete");
        cb.addEventListener("change", () => { if (cb.checked) picked.add(r.sku); else picked.delete(r.sku); sync(); });
        del.addEventListener("click", async () => {
          if (!G || del.disabled) return;
          const it = itemOf(r), w = G.lprConfirmWords([it]);
          if (!(await inPageConfirm(del, w.title + "\n" + w.lines[0] + "\n" + w.body, { yes: w.button }))) return;
          await sendRemove([r], del);
        });
        line.insertBefore(cb, line.firstChild);
        line.appendChild(del);
        card.appendChild(line);
      }
    };
    // B-2764: "Price fixed - another error left" first - Fix in Seller Central, Restore min/max (pricingFixStop) / Dismiss (pricingFixDismiss).
    if (priceFixed.length) {
      card.appendChild(el("h4", "ops-lp-h", "Price fixed - another error left (" + priceFixed.length + ")"));
      for (const r of priceFixed.slice(0, 20)) {
        const line = el("div", "ops-line ops-lp-row ops-lp-pricefixed");
        line.dataset.needsId = clip(r.id, 100);
        line.appendChild(el("div", "ops-lp-title", clip(r.title || r.asin || r.sku, 100)));
        const units = r.units == null ? "stock not known" : r.units > 0 ? r.units + " in stock" : "no stock";
        line.appendChild(el("div", "muted small", [clip(r.asin, 12), clip(r.sku, 40), units].filter(Boolean).join(" · ")));
        if (r.message) line.appendChild(el("div", "muted small ops-lp-msg", clip(r.message, 600)));
        if (r.fix && r.fix.words) line.appendChild(el("div", "small ops-lp-fixline", clip(r.fix.words, 300)));
        if (/^https:\/\/sellercentral\.amazon\.com\//.test(String(r.url || ""))) {
          const a = el("a", "ops-lp-fix", "Fix in Seller Central");
          a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer";
          line.appendChild(a);
        }
        fixBtns(line, r, true);
        card.appendChild(line);
      }
    }
    group(blocked, "Not buyable on Amazon.com");
    group(errors, "Errors to fix (still selling)");
    sync();
    if (p.otherCount > 0) card.appendChild(el("p", "muted small", p.otherCount + " more listing(s) have a problem only in another marketplace - not counted."));
    return card;
  }

  // B-2763: a HELD fix - "Lower floor $ [suggestion] [Plan with lower floor]". The tap only asks the laptop for the plan (the B-2326 custom-floor
  // flow: pricingFixPlan with customFloor); the plan, the break-even tick and "Approve and start" are drawn by remote/pricing-fix-view.js.
  const lowerTyped = {}; // sku:startedAt -> what was typed (kept across redraws)
  function lowerFloorRow(r) {
    const F = self.ShopperPhoneFix;
    const sku = clip(r.sku, 60);
    const tk = sku + ":" + (r.startedAt == null ? "" : r.startedAt);
    const wrap = el("div", "ops-fix-lower");
    const row = el("div", "ops-row");
    const lab = el("label", "small", "Lower floor $ ");
    const inp = el("input", "ops-in ops-fix-floor");
    inp.type = "number"; inp.step = "0.01"; inp.min = "0.01";
    inp.setAttribute("inputmode", "decimal");
    inp.setAttribute("aria-label", "Lower floor price in dollars");
    inp.value = lowerTyped[tk] != null ? lowerTyped[tk] : Number(r.lowerFloor).toFixed(2);
    lab.appendChild(inp);
    const go = btn("Plan with lower floor", "ops-fix-lower-go");
    go.disabled = !inp.value.trim();
    inp.addEventListener("input", () => { lowerTyped[tk] = inp.value; go.disabled = !inp.value.trim(); });
    go.addEventListener("click", () => { const v = inp.value.trim(); if (v && !(F.busy && F.busy())) F.plan(sku, Number(v), v); });
    row.append(lab, go);
    wrap.appendChild(row);
    wrap.appendChild(F.build(sku, { quiet: true }));
    return wrap;
  }

  function fixesCard(fx) {
    const rows = arr(Array.isArray(fx) ? fx : obj(fx).rows).filter((r) => !(r && r.otherError === true)); // B-2764: an other-error stop shows under Listing problems
    if (!rows.length) return null;
    const card = el("section", "ops-card ops-pricing-fixes");
    card.appendChild(el("h3", "", "Price fixes (" + rows.length + ")"));
    for (const r of rows.slice(0, 20)) {
      const line = el("div", "ops-line ops-fix-row");
      line.appendChild(el("div", "", clip(r.title || r.asin || r.sku, 80)));
      if (r.verdict && r.verdict.word) { // B-2733: the same verdict as the desktop card
        const vd = el("div", "ops-fix-verdict ops-verdict-" + clip(r.verdict.tone, 10));
        vd.appendChild(el("strong", "ops-verdict-word", clip(r.verdict.word, 12)));
        vd.appendChild(document.createTextNode(" " + clip(r.verdict.why, 240)));
        line.appendChild(vd);
        line.appendChild(el("div", "small ops-fix-next", "What to do: " + clip(r.verdict.next, 200)));
      }
      if (r.lowerFloor != null && Number(r.lowerFloor) > 0 && self.ShopperPhoneFix && self.ShopperPhoneFix.plan) line.appendChild(lowerFloorRow(r)); // B-2763
      line.appendChild(el("div", "muted small", [clip(r.mode, 20), "start " + money(r.start), "target " + money(r.target), "floor " + money(r.floor), clip(r.state, 30)].join(" · ")));
      if (r.canDismiss === true) { // B-2325: a finished fix that owes nothing - Dismiss hides its card (nothing changes in Seller Snap / Amazon)
        const d = btn("Dismiss", "ops-fix-dismiss");
        d.addEventListener("click", () => run({ name: "pricingFixDismiss", payload: { sku: clip(r.sku, 60) }, btn: d, ok: "Dismissed", done: () => line.remove() }));
        line.appendChild(d);
      } else {
        const s = btn("Stop this fix", "ops-fix-stop");
        s.addEventListener("click", () => run({ name: "pricingFixStop", payload: { sku: clip(r.sku, 60) }, confirm: "Stop this fix? Min/max go back to what they were.", btn: s, ok: "Fix stopped" }));
        line.appendChild(s);
      }
      card.appendChild(line);
    }
    return card;
  }

  // B-2800: a COGS Apply job's progress ("Apply running on <computer>, N of M") - from the shared progress row, so the phone shows the same line as the laptop
  function cogsJobLine(job) {
    const j = obj(job);
    if (!j.status) return null;
    const where = j.own === false && j.computer ? " on " + clip(j.computer, 40) : "";
    const t = j.status === "running" ? "Apply running" + where + ", " + num(j.done) + " of " + num(j.total)
      : j.status === "finished" ? "Apply finished" + where + ": " + num(j.done) + " of " + num(j.total) + " rows"
        : "Apply stopped" + where + " at " + num(j.done) + " of " + num(j.total) + " - " + (j.next ? clip(j.next, 140) : "tap Apply picks again to finish the rest");
    return el("p", "small ops-cogs-job ops-cogs-job-" + clip(j.status, 12), t);
  }
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

  function cogsCard(cogs) {
    const c = obj(cogs), check = obj(c.check);
    const rows = arr(check.rows);
    if (!rows.length) return null; // B-2071 (v2.0.158): no differences - Run COGS check and the last-check line live in the Checks menu
    const card = el("section", "ops-card ops-cogs");
    card.appendChild(el("h3", "", "COGS check"));
    const jobLine = cogsJobLine(c.job);
    if (jobLine) card.appendChild(jobLine);
    const running = obj(c.job).status === "running";
    const picks = {};
    for (const r of rows.slice(0, 40)) {
      const asin = clip(r.asin, 10);
      picks[asin] = r.pick === "sb" ? "sb" : "sheet";
      const line = el("div", "ops-line ops-cogs-row");
      line.dataset.asin = asin;
      line.appendChild(el("div", "", clip(r.title || asin, 80) + " (" + asin + ")"));
      line.appendChild(el("div", "muted small", "Sheet " + money(r.sheetCost) + " · Sellerboard " + money(r.sbCost) + " · diff " + money(r.diff)));
      const sel = el("select", "ops-in ops-cogs-pick");
      sel.setAttribute("aria-label", "Cost to keep for " + asin);
      for (const [v, t] of [["sheet", "Keep the sheet cost"], ["sb", "Keep Sellerboard's cost"]]) {
        const o = el("option", "", t); o.value = v; sel.appendChild(o);
      }
      sel.value = picks[asin];
      sel.addEventListener("change", () => { picks[asin] = sel.value; });
      line.appendChild(sel);
      card.appendChild(line);
    }
    const apply = btn("Apply picks", "ops-cogs-apply");
    apply.addEventListener("click", () => run({
      name: "cogsCheckApply", payload: { sig: clip(check.sig, 120), confirmed: true, picks: Object.assign({}, picks), custom: {} },
      confirm: "Write these " + Object.keys(picks).length + " cost pick(s) to Sellerboard?", btn: apply, ok: "Apply started on the computer - the count shows above",
    }));
    if (running) { apply.disabled = true; apply.title = "An Apply is already running"; } // B-2800: one Apply at a time (the computer refuses a second one too)
    card.appendChild(apply);
    return card;
  }

  function render(p) {
    const host = $("bmmActionsHost");
    if (!host) return;
    const pages = obj(obj(p).pages);
    const s = JSON.stringify([pages.cogs || null, pages.pricingErrors || null, pages.pricingFixes || null, pages.listingProblems || null]);
    if (s === sig && host.childNodes.length) return;
    if (editing(host)) return;
    sig = s;
    host.textContent = "";
    curOpen = arr(obj(pages.pricingErrors).rows || pages.pricingErrors).map((x) => x && x.sku).filter(Boolean);
    for (const c of [checksMenu(pages.cogs), listingCard(pages.listingProblems), errorsCard(pages.pricingErrors), fixesCard(pages.pricingFixes), cogsCard(pages.cogs)]) if (c) host.appendChild(c);
  }

  self.ShopperPricingActions = Object.freeze({ render, checks, errorsCard, listingCard, fixesCard, cogsCard });
})();
