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
        if (o.work && self.ShopperWork && o.btn.parentNode) { // B-3037: a bar in place of the pill
          self.ShopperWork.show(o.btn.parentNode, { key: "ops:" + o.name, text: o.work });
        } else {
          pill = el("span", "ops-pill", "Working...");
          pill.setAttribute("role", "status");
          if (o.btn.parentNode) o.btn.parentNode.insertBefore(pill, o.btn.nextSibling);
        }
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
        if (o.work && self.ShopperWork) self.ShopperWork.clear("ops:" + o.name);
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
  // B-2821: the COGS card's rows (a 2-column grid of cost buttons, 44 px high; colours from the --s-* tokens, so Light / Dark / Retro follow)
  if (!document.getElementById("ops-cogs-css")) {
    const cs = document.createElement("style");
    cs.id = "ops-cogs-css";
    // (the retro theme sets a 36 px min-height and its own background / shadow on every button with !important at two classes of weight: these carry three)
    cs.textContent = ".ops-cogs-places{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:6px 0}" +
      ".ops-cogs .ops-cogs-places .ops-cogs-place{min-height:44px;box-sizing:border-box;padding:6px 8px;text-align:left;overflow-wrap:anywhere;line-height:1.2}" +
      ".ops-cogs-na{display:flex;align-items:center;border:1px dashed color-mix(in srgb,currentColor 30%,transparent);border-radius:8px;opacity:.75;font-size:13px}" +
      ".ops-cogs-na.ops-cogs-st-blank{border:2px solid var(--s-red,#c0392b);opacity:1}.ops-cogs-na.ops-cogs-st-mixed{border:2px solid var(--s-yellow,#b7791f);opacity:1}" +
      ".ops-cogs .ops-cogs-places .ops-cogs-st-differs{outline:2px solid var(--s-yellow,#b7791f);outline-offset:-2px}" +
      ".ops-cogs .ops-cogs-places .ops-cogs-on{outline:3px solid var(--s-green,#2e8b57);outline-offset:-3px;font-weight:700;background:color-mix(in srgb,var(--s-green,#2e8b57) 25%,var(--s-surface,transparent))!important}" +
      ".ops-cogs-on::before{content:'\\2713';margin-right:6px}" +
      ".ops-cogs .ops-cogs-customrow input.ops-in.ops-cogs-custom{width:100%;min-height:44px}.ops-cogs-customrow{margin:4px 0}.ops-cogs-title{font-weight:600;overflow-wrap:anywhere}" +
      ".ops-cogs .ops-cogs-apply,.ops-cogs .ops-cogs-run-card{width:100%;min-height:44px;margin-top:8px}.ops-cogs-blocked,.ops-cogs-cleared{margin:6px 0;padding:6px 8px;border-left:4px solid var(--s-yellow,#b7791f);background:color-mix(in srgb,var(--s-yellow,#b7791f) 14%,transparent);color:inherit;font-size:13px}";
    document.head.appendChild(cs);
  }
  const A = self.ShopperOpsAct || (self.ShopperOpsAct = makeAct());
  const { el, toast, btn, run, clip, arr, obj, editing } = A;

  Object.assign(typeof REMOTE_LABELS !== "undefined" ? REMOTE_LABELS : {}, {
    agedCheck: "Check aged inventory", cogsCheckRun: "Run COGS check", cogsCheckApply: "Apply COGS picks",
    pricingErrorsCheck: "Check pricing errors", pricingIssuesScan: "Scan pricing issues", pricingErrorsDismiss: "Dismiss pricing error", pricingFixStop: "Stop price fix", pricingFixDismiss: "Dismiss price fix", pricingFixCheck: "Check price fix", pricingFixRetry: "Try price fix again", pricingFixDelete: "Delete price-fix listing", listingsRemove: "Close & delete listings",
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
    const n = num(check.total) || arr(check.items).length; // B-2821: the check's own count (the list may be cut at 100)
    const d = el("details", "ops-card ops-checks-menu");
    d.open = menuOpen;
    const sum = el("summary", "ops-menu-sum", "⋯ Checks");
    if (n) sum.appendChild(el("span", "count", " · COGS: " + n + " to fix"));
    d.appendChild(sum);
    d.addEventListener("toggle", () => { menuOpen = d.open; });
    d.appendChild(checksRow());
    const top = el("div", "ops-row");
    const go = btn("Run COGS check", "ops-cogs-run");
    go.addEventListener("click", () => run({ name: "cogsCheckRun", payload: {}, btn: go, ok: "Checking COGS on the computer", work: "Checking COGS..." }));
    top.appendChild(go);
    d.appendChild(top);
    if (check.at) d.appendChild(el("p", "muted small", "Last check " + when(check.at) + (c.tolerance != null ? " · tolerance " + Number(c.tolerance) + "%" : "")));
    if (c.lastApply) d.appendChild(el("p", "muted small", "Last apply: " + when(typeof c.lastApply === "string" ? c.lastApply : c.lastApply.at || "") + (obj(c.lastApply).text ? " · " + clip(obj(c.lastApply).text, 200) : "")));
    const jl = cogsJobLine(c.job, { picksHere: cogsPicksHere(c.job), lastApply: c.lastApply && typeof c.lastApply === "object" ? c.lastApply : null });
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

  // B-2978: the verdict's buttons - the same list the computer's card draws.
  const FIX_CMDS = {
    check: { name: "pricingFixCheck", ok: "Checked" },
    retry: { name: "pricingFixRetry", ok: "Trying again", confirm: "Try this fix again? Seller Snap is read first, then the price is changed." },
    restore: { name: "pricingFixStop", ok: "Putting your old prices back", confirm: "Put your old prices back? The prices from before the fix go back." },
    stop: { name: "pricingFixStop", ok: "Fix stopped", confirm: "Stop this fix? Anything it changed in Seller Snap goes back." },
    cancelDelete: { name: "pricingFixStop", ok: "Delete cancelled" },
    delete: { name: "pricingFixDelete", ok: "Delete sent", confirm: "Delete this listing? This is permanent." },
    dismiss: { name: "pricingFixDismiss", ok: "Dismissed", remove: true },
  };
  function fixActions(line, r, actions) {
    const row = el("div", "ops-row ops-fix-actions");
    for (const a of arr(actions)) {
      if (a.id === "sellerCentral") {
        const link = el("a", "secondary-btn ops-btn", clip(a.label, 40));
        link.href = clip(a.url, 200); link.target = "_blank"; link.rel = "noopener noreferrer";
        if (/^https:\/\/sellercentral\.amazon\.com\//.test(link.href)) row.appendChild(link);
        continue;
      }
      const c = FIX_CMDS[a.id];
      if (!c) continue;
      const b = btn(clip(a.label, 40), "ops-fix-" + a.id);
      const note = a.title ? clip(a.title, 120) : ""; // B-3069: "Amazon already refuses $X; this puts back $Y."
      b.addEventListener("click", () => run({ name: c.name, payload: { sku: clip(r.sku, 60) }, confirm: note && c.confirm ? note + " " + c.confirm : c.confirm, btn: b, ok: c.ok, done: c.remove ? () => line.remove() : undefined }));
      if (note) { b.title = note; line.appendChild(el("div", "muted small ops-fix-note", note)); }
      row.appendChild(b);
    }
    if (row.childNodes.length) line.appendChild(row);
  }

  function fixesCard(fx) {
    const rows = arr(Array.isArray(fx) ? fx : obj(fx).rows).filter((r) => !(r && r.otherError === true && !(r.verdict && r.verdict.again))); // B-2764: an other-error stop shows under Listing problems; B-3069: flagged again = also here, with "Fix this one"
    if (!rows.length) return null;
    const card = el("section", "ops-card ops-pricing-fixes");
    card.appendChild(el("h3", "", "Price fixes (" + rows.length + ")"));
    for (const r of rows.slice(0, 20)) {
      const line = el("div", "ops-line ops-fix-row");
      line.appendChild(el("div", "", clip(r.title || r.asin || r.sku, 80)));
      if (r.verdict && r.verdict.word) { // B-2733: the same verdict as the desktop card
        const vd = el("div", "ops-fix-verdict ops-verdict-" + clip(r.verdict.tone, 10));
        vd.appendChild(el("strong", "ops-verdict-word", clip(r.verdict.word, 24)));
        vd.appendChild(document.createTextNode(" " + clip(r.verdict.why, 240)));
        line.appendChild(vd);
        line.appendChild(el("div", "small ops-fix-next", "What to do: " + clip(r.verdict.next, 200)));
      }
      if (r.lowerFloor != null && Number(r.lowerFloor) > 0 && self.ShopperPhoneFix && self.ShopperPhoneFix.plan) line.appendChild(lowerFloorRow(r)); // B-2763
      line.appendChild(el("div", "muted small", [clip(r.mode, 20), "start " + money(r.start), "target " + money(r.target), "floor " + money(r.floor), clip(r.state, 30)].join(" · ")));
      // B-2978: buttons come from the verdict. A computer on an older version sends none: Dismiss, or Stop on a running fix only.
      const acts = r.verdict && Array.isArray(r.verdict.actions) ? r.verdict.actions
        : r.canDismiss === true ? [{ id: "dismiss", label: "Dismiss" }]
        : ["arming", "checking", "repricing", "watching", "settled"].includes(r.state) ? [{ id: "stop", label: "Stop" }] : [];
      if (r.verdict && r.verdict.again && self.ShopperPhoneFix) line.appendChild(self.ShopperPhoneFix.build(clip(r.sku, 60))); // B-3069: "Fix this one" first
      fixActions(line, r, acts.map((x) => (x.id === "stop" ? { ...x, label: "Stop this fix" } : x)));
      card.appendChild(line);
    }
    return card;
  }

  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  // ---- B-2821 (v2.0.280): the COGS check card ----------------------------------------------------------------------------------------
  // Zach 10/24 (B-1482): four costs are shown, he TAPS the one to keep or types one, and a row nothing is tapped on is NOT changed. Nothing is
  // picked to start with; only tapped rows are sent; the computer works out the cost from its own stored list (the phone sends a place NAME, never a
  // figure - except a typed cost) and refuses a list that was changed since it was shown. The costs, places and colours come from the computer's own
  // code (remote/cogs-lib.js = lib/cogs-select.js + lib/cogs-mismatch.js). Without it the card shows the rows as text: no buttons, no Apply.
  const COGS_PLACES = ["sb", "rp", "ss", "sas", "shopper"];
  const COGS_LABEL = { sb: "Sellerboard", rp: "Replen Pulse", ss: "Seller Snap", sas: "SellerAmp", shopper: "Shopper" };
  const COGS_OWN = { sb: "Sellerboard's cost", rp: "Replen Pulse's cost", ss: "Seller Snap's cost", sas: "SellerAmp's cost", shopper: "Shopper's cost", custom: "typed cost" };
  const COGS_NA = { blank: "blank", none: "not listed", unread: "not read", mixed: "mixed" };
  const COGS_HOLD_MS = 2 * 60 * 1000; // after "started": Apply stays off until the phone data shows that job, or this long
  const COGS_OLD_MS = 24 * 3600 * 1000;
  const COGS_OLD_TEXT = "the check is over 24 hours old - press Check now, then apply";
  const COGS_BIG_TEXT = "more than 1000 - change that one on the computer"; // the phone's limit (the protocol allows 0..1000)
  // These live OUTSIDE the card: the card is rebuilt on every phone update (during an Apply: after every row).
  let cogsPicks = {}; // { ASIN: { pick: "sb"|"rp"|"ss"|"sas"|"shopper", cost } | { pick: "custom", text } }
  let cogsSent = null; // { jobId, asins } the last Apply this phone started (its picks are cleared when that job finishes)
  let cogsHold = null; // { jobId, until } Apply stays off until the phone data shows this job
  let cogsSending = false; // an Apply command is on its way: no second one, also from a card redrawn meanwhile
  let cogsCleared = ""; // "N picks cleared - the cost changed"
  let lastPages = null;
  let holdTimer = null;
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const C = () => self.ShopperCogs || null;

  function cogsCustomState(text) {
    const c = C();
    const p = c.parseCustomCost(text);
    if (!p.ok) return { bad: p.reason };
    if (p.empty) return { empty: true };
    if (p.value > 1000) return { bad: COGS_BIG_TEXT };
    return { ok: true, value: p.value };
  }
  // What a pick means for this row now -> { cost, label } | { bad } | null
  function cogsPickOf(row, p) {
    const c = C();
    if (!p) return null;
    if (p.pick === "custom") {
      const s = cogsCustomState(p.text);
      return s.ok ? { cost: s.value, label: COGS_OWN.custom } : s.bad ? { bad: s.bad } : null;
    }
    const cost = c.pickCostOf(row, p.pick);
    return cost == null ? null : { cost, label: COGS_OWN[p.pick] };
  }
  // "$9.00 -> Sellerboard, Replen Pulse, SellerAmp, Shopper's cost" - from targetsFor, the same function the computer uses
  function cogsTargetWords(row, cost) {
    const c = C();
    const names = c.targetsFor(row, cost).map((k) => (k === "shopper" ? "Shopper's cost" : COGS_LABEL[k]));
    const st = obj(row.states);
    let s = money(cost) + " -> " + names.join(", ");
    if (st.sas !== "cost" && st.sas !== "blank") s += " · SellerAmp was not read - not changed";
    if (st.rp === "none") s += " · not listed in Replen Pulse";
    return s;
  }

  // The words of the job line (also the Checks menu's). ctx.picksHere = the phone still holds the picks of this job.
  function cogsJobWords(job, ctx) {
    const j = obj(job);
    if (!j.status) return "";
    const x = obj(ctx);
    const name = clip(j.computer, 40);
    const on = name ? " on " + name : "";
    const prog = num(j.done) + " of " + num(j.total);
    if (j.status === "running") return "Apply running" + on + ", " + prog;
    if (j.status === "finished") {
      if (j.own === false) return "Apply finished" + on + " (" + num(j.total) + " rows gone through) - look there for anything not saved";
      const la = obj(x.lastApply);
      return la.text ? "Apply finished" + on + ": " + clip(la.text, 200) : "Apply finished" + on + " (" + num(j.total) + " rows gone through)";
    }
    if (j.next) return "Apply stopped" + on + " at " + prog + " - " + clip(j.next, 140);
    if (j.own === false) return "Apply stopped" + on + " at " + prog + " - finish it there, or run COGS check";
    return "Apply stopped" + on + " at " + prog + " - " + (x.picksHere ? "tap Apply picks again to finish the rest" : "run COGS check to see what is left");
  }
  function cogsJobLine(job, ctx) {
    const t = cogsJobWords(job, ctx);
    return t ? el("p", "small ops-cogs-job ops-cogs-job-" + clip(obj(job).status, 12), t) : null;
  }
  const cogsPicksHere = (job) => !!(cogsSent && cogsSent.jobId && cogsSent.jobId === obj(job).jobId && cogsSent.asins.some((a) => cogsPicks[a]));

  // The picks vs the list just drawn: a row gone, or a place that now shows another cost than the one he tapped, drops its pick.
  function cogsReconcile(items, job) {
    const j = obj(job);
    const byAsin = new Map(items.map((r) => [clip(r.asin, 12), r]));
    if (cogsSent && j.jobId && j.jobId === cogsSent.jobId && j.status === "finished") { // its rows were written: their picks are done, not "changed"
      for (const a of cogsSent.asins) delete cogsPicks[a];
      cogsSent = null;
      cogsHold = null;
    }
    if (cogsHold && j.jobId && j.jobId === cogsHold.jobId) cogsHold = null;
    let dropped = 0;
    for (const a of Object.keys(cogsPicks)) {
      const row = byAsin.get(a), p = cogsPicks[a];
      const sentNow = cogsSent && cogsSent.jobId === j.jobId && cogsSent.asins.includes(a);
      if (!row || (p.pick !== "custom" && C() && C().pickCostOf(row, p.pick) !== p.cost)) {
        delete cogsPicks[a];
        if (!sentNow) dropped++;
      }
    }
    if (dropped) cogsCleared = plural(dropped, "pick", "picks") + " cleared - the cost changed";
  }

  function cogsConfirmText(list) {
    const c = C();
    const n = list.length;
    const lines = list.slice(0, 8).map((x) => x.asin + " " + clip(x.title, 40) + " -> " + money(x.cost) + " (" + x.label + ")");
    if (n > 8) lines.push("+" + (n - 8) + " more");
    const cnt = { sb: 0, rp: 0, sas: 0, shopper: 0 };
    for (const x of list) for (const k of c.targetsFor(x.row, x.cost)) if (k in cnt) cnt[k]++;
    const all = [], some = [];
    for (const k of ["sb", "rp", "sas", "shopper"]) {
      const nm = k === "shopper" ? "Shopper's cost" : COGS_LABEL[k];
      if (cnt[k] === n) all.push(nm); else some.push(cnt[k] ? COGS_LABEL[k] + " on " + cnt[k] + " of " + n : COGS_LABEL[k] + " not changed");
    }
    const where = all.length > 1 ? all.slice(0, -1).join(", ") + " and " + all[all.length - 1] : all[0];
    return "Change " + plural(n, "cost", "costs") + "?\n" + lines.join("\n") + "\nEach is written to " + where + (some.length ? "; " + some.join(", ") : "") + ".\n" +
      "Seller Snap is not written - it copies Sellerboard within the hour. Sellerboard's \"forever\" cost may also restate past orders.";
  }

  function cogsCard(cogs) {
    if (!cogs) return null; // this update carries no COGS part (the computer could not read it just now): the picks wait
    const c = obj(cogs), check = obj(c.check), job = obj(c.job);
    const items = arr(check.items);
    const la = c.lastApply && typeof c.lastApply === "object" ? obj(c.lastApply) : null;
    const bad = arr(la && la.bad);
    const jobOpen = job.status === "running" || job.status === "stopped";
    cogsReconcile(items, job);
    if (!items.length && !bad.length && !jobOpen) return null; // nothing to fix (the Checks menu holds Run COGS check and the last-check line)
    const card = el("section", "ops-card ops-cogs");
    card.appendChild(el("h3", "", "COGS check"));
    const jobLine = cogsJobLine(job, { picksHere: cogsPicksHere(job), lastApply: la });
    if (jobLine) card.appendChild(jobLine);
    const old = !!(check.at && Date.now() - Number(check.at) > COGS_OLD_MS);
    const blocked = clip(c.blockedWhy, 200) || (old ? COGS_OLD_TEXT : "");
    if (blocked) {
      const w = el("p", "small ops-cogs-blocked", "Apply is off: " + blocked);
      w.setAttribute("role", "status");
      card.appendChild(w);
      const again = btn("Run COGS check", "ops-cogs-run-card");
      again.addEventListener("click", () => run({ name: "cogsCheckRun", payload: {}, btn: again, ok: "Checking COGS on the computer", work: "Checking COGS..." }));
      card.appendChild(again);
    }
    if (check.at) {
      const pa = obj(check.pulledAt);
      const read = [["Sellerboard", pa.sb], ["Replen Pulse", pa.rp], ["Seller Snap", pa.ss], ["SellerAmp", pa.sas]].map((p) => p[0] + " " + (p[1] ? when(p[1]) : "not read")).join(", ");
      card.appendChild(el("p", "muted small ops-cogs-age", "Checked " + when(check.at) + ". Read: " + read));
    }
    const total = num(check.total) || items.length;
    if (total > items.length) card.appendChild(el("p", "muted small ops-cogs-more", "Showing " + items.length + " of " + total + ". The rest come up once these are fixed and checked again, or use the computer."));
    const cleared = el("p", "small ops-cogs-cleared");
    cleared.setAttribute("role", "status");
    cleared.hidden = true;
    card.appendChild(cleared);
    const tol = Number(c.tolerance) >= 0 ? Number(c.tolerance) : 0;
    const lib = C();
    const refs = [];
    for (const r of items) {
      const asin = clip(r.asin, 12);
      const line = el("div", "ops-line ops-cogs-row");
      line.dataset.asin = asin;
      line.appendChild(el("div", "ops-cogs-title", clip(r.title || asin, 80)));
      line.appendChild(el("div", "muted small", [asin, r.diffPct == null ? "" : (r.diffPct > 0 ? "+" : "") + r.diffPct + "% off", r.orderCount ? plural(num(r.orderCount), "order", "orders") : ""].filter(Boolean).join(" · ")));
      if (!lib) { // no shared rules on this page: the figures as text only
        line.appendChild(el("div", "small", COGS_PLACES.map((k) => COGS_LABEL[k] + " " + money(r[k + "Cost"])).join(" · ")));
        card.appendChild(line);
        continue;
      }
      const cls = lib.classifyRowCosts(r, tol);
      const grid = el("div", "ops-cogs-places");
      const ref = { asin, row: r, btns: {}, input: null, target: null, err: null };
      for (const k of COGS_PLACES) {
        const cost = lib.pickCostOf(r, k);
        const st = cls[k] || "blank";
        if (cost == null) {
          const na = el("span", "ops-cogs-place ops-cogs-na ops-cogs-st-" + st, COGS_LABEL[k] + ": " + (COGS_NA[st] || "blank"));
          na.dataset.place = k;
          grid.appendChild(na);
          continue;
        }
        const b = btn(COGS_LABEL[k] + " " + money(cost), "ops-cogs-place ops-cogs-st-" + st);
        b.dataset.place = k;
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", () => {
          const cur = cogsPicks[asin];
          if (cur && cur.pick === k) delete cogsPicks[asin]; else cogsPicks[asin] = { pick: k, cost };
          cogsCleared = "";
          refresh();
        });
        ref.btns[k] = b;
        grid.appendChild(b);
      }
      line.appendChild(grid);
      const cw = el("div", "ops-cogs-customrow");
      const input = el("input", "ops-in ops-cogs-custom");
      input.type = "text";
      input.setAttribute("inputmode", "decimal");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("aria-label", "Custom cost for " + asin);
      input.placeholder = "Custom cost";
      input.addEventListener("input", () => {
        const t = input.value;
        if (!t.trim()) { if (cogsPicks[asin] && cogsPicks[asin].pick === "custom") delete cogsPicks[asin]; } else cogsPicks[asin] = { pick: "custom", text: t };
        cogsCleared = "";
        refresh();
      });
      cw.appendChild(input);
      ref.input = input;
      line.appendChild(cw);
      ref.target = el("div", "small ops-cogs-target");
      ref.err = el("div", "small error-text ops-cogs-err");
      line.append(ref.target, ref.err);
      refs.push(ref);
      card.appendChild(line);
    }
    for (const b of bad) card.appendChild(el("p", "small error-text ops-cogs-bad", clip(b.asin, 12) + " " + clip(b.title, 60) + (b.cost != null ? " (" + money(b.cost) + ")" : "") + ": " + clip(b.why, 300)));
    let apply = null;
    if (lib && items.length) {
      apply = btn("Apply picks", "ops-cogs-apply");
      card.appendChild(apply);
    }
    const holdOn = () => cogsSending || !!(cogsHold && Date.now() < cogsHold.until); // read at every repaint: a redraw can be held back by a focused box
    // The ONE place the card's picks are read: what is on screen, the Apply button, and the payload all come from here.
    function state() {
      const list = [];
      let badBox = false;
      for (const ref of refs) {
        const p = cogsPicks[ref.asin];
        const k = cogsPickOf(ref.row, p);
        if (k && k.bad) badBox = true;
        else if (k) list.push({ asin: ref.asin, title: ref.row.title, row: ref.row, pick: p.pick, cost: k.cost, label: k.label });
      }
      return { list, badBox };
    }
    function refresh() {
      for (const ref of refs) {
        const p = cogsPicks[ref.asin];
        const k = cogsPickOf(ref.row, p);
        for (const pl of Object.keys(ref.btns)) {
          const on = !!(p && p.pick === pl);
          ref.btns[pl].setAttribute("aria-pressed", on ? "true" : "false");
          ref.btns[pl].classList.toggle("ops-cogs-on", on);
        }
        const want = p && p.pick === "custom" ? p.text : ""; // a tap replaces a typed cost, typing replaces a tap
        if (ref.input.value !== want) ref.input.value = want;
        ref.target.textContent = k && k.cost != null ? cogsTargetWords(ref.row, k.cost) : "";
        ref.err.textContent = k && k.bad ? k.bad : "";
        ref.input.setAttribute("aria-invalid", k && k.bad ? "true" : "false");
      }
      const s = state();
      cleared.hidden = !cogsCleared;
      cleared.textContent = cogsCleared;
      if (apply) {
        apply.textContent = "Apply picks (" + s.list.length + ")";
        const why = !s.list.length ? "Tap a cost on a row first" : s.badBox ? "A typed cost needs fixing first" : job.status === "running" ? "An Apply is already running" : job.status === "stopped" && job.own === false ? "An Apply stopped on the other computer - finish it there, or run COGS check" : blocked ? blocked : holdOn() ? "The Apply just started - waiting for the computer" : "";
        apply.disabled = !!why;
        apply.title = why;
      }
    }
    if (apply) {
      apply.addEventListener("click", async () => {
        const s = state(); // built at the tap: the shown sig and ONLY the tapped rows
        if (apply.disabled || !s.list.length || s.badBox) return;
        const picks = {}, custom = {};
        for (const x of s.list) { picks[x.asin] = x.pick; if (x.pick === "custom") custom[x.asin] = Number(x.cost); }
        const payload = { sig: clip(check.sig, 120), confirmed: true, picks, custom };
        if (typeof inPageConfirm !== "function") { toast("Cannot ask you to confirm here - nothing was sent.", true); return; } // never send a cost change without the Yes
        if (!(await inPageConfirm(apply, cogsConfirmText(s.list), { yes: "Change " + plural(s.list.length, "cost", "costs"), no: "Cancel" }))) return;
        if (cogsSending) return;
        cogsSending = true;
        if (!apply.isConnected) redraw(); // the card was rebuilt under the open confirm: turn the new card's Apply off too
        let out = null;
        try { out = await run({ name: "cogsCheckApply", payload, btn: apply, ok: "Apply started on the computer - the count shows above", fail: "Not applied" }); } finally { cogsSending = false; }
        const res = obj(out && out.result);
        if (out && out.ok && res.ok !== false) {
          const asins = Object.keys(picks);
          if (res.started === true || res.jobId) {
            cogsSent = { jobId: clip(res.jobId, 40), asins };
            cogsHold = { jobId: clip(res.jobId, 40), until: Date.now() + COGS_HOLD_MS };
            clearTimeout(holdTimer);
            holdTimer = setTimeout(redraw, COGS_HOLD_MS + 50); // run() turned the button back on: repaint now, and again when the wait is over
          }
        }
        refresh(); // run() turned the button back on; the redraw below is held back while a box has the focus
        redraw();
      });
    }
    if (lib) refresh();
    return card;
  }

  function render(p) {
    const host = $("bmmActionsHost");
    if (!host) return;
    lastPages = p;
    const pages = obj(obj(p).pages);
    const s = JSON.stringify([pages.cogs || null, pages.pricingErrors || null, pages.pricingFixes || null, pages.listingProblems || null]);
    if (s === sig && host.childNodes.length) return;
    if (editing(host)) return;
    sig = s;
    host.textContent = "";
    curOpen = arr(obj(pages.pricingErrors).rows || pages.pricingErrors).map((x) => x && x.sku).filter(Boolean);
    for (const c of [checksMenu(pages.cogs), listingCard(pages.listingProblems), errorsCard(pages.pricingErrors), fixesCard(pages.pricingFixes), cogsCard(pages.cogs)]) if (c) host.appendChild(c);
  }

  function redraw() { sig = ""; if (lastPages) render(lastPages); } // B-2821: repaint from the newest phone data (run() turned its button back on; the hold ran out)

  self.ShopperPricingActions = Object.freeze({ render, checks, errorsCard, listingCard, fixesCard, cogsCard });
})();
