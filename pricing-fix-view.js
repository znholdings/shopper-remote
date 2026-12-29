// remote/pricing-fix-view.js - B-1599 (v2.0.116): "Fix this one" on the phone, for a pricing-error row in Do next.
// Two taps, never one: "Fix this one" only ASKS for the plan (the laptop reads Seller Snap and Amazon, nothing is changed),
// then "Approve and start" sends the plan that was shown (+ the Delete box) and the laptop re-checks it before it starts.
// Commands: pricingFixPlan / pricingFixApply (lib/remote-protocol.js) -> the laptop's SHOPPER_PRICING_FIX_START. Stop / Restore stay on the laptop.
// B-2326: when the laptop says "No lower target known" (noLower) the card offers "Your floor $" + "Plan with my floor" (pricingFixPlan with
// customFloor); Approve then carries the same customFloor, and allowLoss when the floor is under break-even and the tick is checked.
// Sets self.ShopperPhoneFix = { build(sku) } -> a node. DOM by createElement / textContent only.
(function (root) {
  "use strict";
  const states = new Map(); // sku -> { phase: "reading"|"plan"|"starting"|"started"|"failed", plan, words, note, text, del }
  // sku -> every live node for that SKU (the lists are redrawn by the pages; the state survives). B-2763 review: Home's Do next row and the
  // Pricing tab's held-fix row can both hold a box for one SKU - each answer is drawn into EVERY box still on the page (a gone one is dropped),
  // never only into the newest (which may be the hidden tab's).
  const boxes = new Map();
  const quiet = new WeakSet(); // B-2763: boxes built for the Price fixes card's "Lower floor $" row - no "Fix this one" button of their own

  function mk(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  const busy = () => [...states.values()].some((s) => s.phase === "reading" || s.phase === "starting");

  // B-3037: the bar under the words while a press is out. One key per box (a SKU can be on two lists).
  let barSeq = 0;
  const barKeys = new WeakMap();
  const barsBySku = new Map(); // sku -> Set of keys
  function workBar(sku, box, text, startedAt) {
    const W = root.ShopperWork;
    if (!W) return;
    if (!barKeys.has(box)) barKeys.set(box, `fix:${sku}:${++barSeq}`);
    const key = barKeys.get(box);
    if (!barsBySku.has(sku)) barsBySku.set(sku, new Set());
    barsBySku.get(sku).add(key);
    W.show(box, { key, text, startedAt });
  }
  function dropBars(sku) {
    for (const key of barsBySku.get(sku) || []) if (root.ShopperWork) root.ShopperWork.clear(key);
    barsBySku.delete(sku);
  }

  async function ask(name, payload) {
    const R = root.ShopperRemote;
    if (!R || !R.sendCommand) return { ok: false, text: "The phone is not connected to the laptop." };
    let id = null;
    try { id = await R.sendCommand(name, payload); } catch (e) { id = null; }
    if (!id) return { ok: false, text: "Not sent - the phone could not reach the laptop's relay. Try again." };
    let status = "done";
    try { if (R.waitFor) status = await R.waitFor(id); } catch (e) { status = "done"; }
    let row = null;
    try { if (R.readCommand) row = await R.readCommand(id); } catch (e) { row = null; }
    const res = row && row.result && typeof row.result === "object" ? row.result : null;
    if (status === "timeout") return { ok: false, text: "No answer from the laptop in 5 minutes - check its Pricing page before trying again." };
    if (status !== "done") return { ok: false, res, text: String((row && row.reason) || (res && (res.reason || res.error)) || `not done (${status})`) };
    return { ok: true, res };
  }

  function draw(sku) {
    const set = boxes.get(sku);
    if (!set) return;
    for (const box of [...set]) {
      if (box.isConnected === false) { set.delete(box); continue; } // left the page (its list was redrawn) - draw() runs only after a tap, never between build and append
      drawOne(sku, box);
    }
    if (!set.size) boxes.delete(sku);
  }

  function drawOne(sku, box) {
    const st = states.get(sku) || null;
    box.textContent = "";
    if (!st || (st.phase !== "reading" && st.phase !== "starting")) dropBars(sku);
    const off = busy();
    if (!st || st.phase === "failed" || st.phase === "started") {
      if (st && st.text) box.append(mk("div", "dnr-fix-note" + (st.phase === "failed" ? " dnr-fix-bad" : ""), st.text));
      if (st && st.phase === "started") return;
      if (quiet.has(box)) return; // B-2763: the held fix's own "Lower floor $" row is the way to try again
      if (st && st.phase === "failed" && st.noLower) {
        const row = mk("div", "dnr-fix-bar");
        const lab = mk("label", "dnr-fix-note", "Your floor $ ");
        const inp = document.createElement("input");
        inp.type = "number";
        inp.step = "0.01";
        inp.min = "0.01";
        inp.className = "dnr-fix-floor";
        inp.setAttribute("inputmode", "decimal");
        inp.setAttribute("aria-label", "Your floor price in dollars");
        inp.value = st.typed || "";
        lab.append(inp);
        const pb = mk("button", "mini-btn dnr-fix-floor-go", "Plan with my floor");
        pb.type = "button";
        pb.disabled = off || !inp.value.trim();
        inp.addEventListener("input", () => { st.typed = inp.value; pb.disabled = busy() || !inp.value.trim(); });
        pb.addEventListener("click", () => { const v = inp.value.trim(); if (v) plan(sku, Number(v), v); });
        row.append(lab, pb);
        box.append(row);
      }
      const b = mk("button", "mini-btn dnr-fix-btn", "Fix this one");
      b.type = "button";
      b.disabled = off;
      b.addEventListener("click", () => plan(sku));
      box.append(b);
      return;
    }
    if (st.phase === "reading") { box.append(mk("div", "dnr-fix-note", "Asking the laptop to read Seller Snap and Amazon (nothing is changed yet)...")); workBar(sku, box, "Planning the fix...", st.at); return; }
    if (st.phase === "starting") { box.append(mk("div", "dnr-fix-note", "Approved - the laptop is starting the fix (up to a minute)...")); workBar(sku, box, "Starting the fix...", st.at); return; }
    // phase "plan": the plan, the Delete box, Approve / Cancel
    box.append(mk("div", "dnr-fix-head", "Fix this one - the plan"));
    if (st.note) box.append(mk("div", "dnr-fix-note dnr-fix-bad", st.note));
    box.append(mk("div", "dnr-fix-plan", st.words || "The laptop sent no words for this plan."));
    const lossLimit = st.plan.customFloor === true && st.plan.belowBreakEven === true;
    let lossBox = null;
    if (lossLimit) {
      box.append(mk("div", "dnr-fix-note dnr-fix-bad", (st.plan.breakEven == null
        ? `No price up to $${Number(st.plan.breakEvenNone).toFixed(2)} breaks even - this sells at a loss`
        : `Your floor $${Number(st.plan.floor).toFixed(2)} is under break-even $${Number(st.plan.breakEven).toFixed(2)} - steps below $${Number(st.plan.breakEven).toFixed(2)} sell at a loss`)));
      const ll = mk("label", "dnr-fix-del");
      lossBox = document.createElement("input");
      lossBox.type = "checkbox";
      lossBox.checked = !!st.allowLoss;
      lossBox.addEventListener("change", () => { st.allowLoss = lossBox.checked; if (goBtn) goBtn.disabled = !lossBox.checked; });
      ll.append(lossBox, mk("span", null, " Allow steps below break-even"));
      box.append(ll);
    } else if (st.plan.customFloor === true && st.plan.costKnown === false) {
      box.append(mk("div", "dnr-fix-note", "No cost on file - break-even unknown"));
    }
    let goBtn = null;
    const noStock = Number(st.plan.stock) === 0;
    const lab = mk("label", "dnr-fix-del");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !!st.del && noStock;
    cb.disabled = !noStock;
    lab.append(cb, mk("span", null, noStock
      ? " Delete this listing once the error is resolved (Amazon's stock, orders and stranded list are checked again first)"
      : " Delete this listing once the error is resolved - not offered: this SKU has stock at Amazon"));
    box.append(lab);
    // B-2855: why it is ticked (only while it is). The delete itself happens only after the error is cleared and settled.
    const tickWhy = st.plan.preDelete === true && st.plan.preDeleteWhy ? `Ticked for you: ${String(st.plan.preDeleteWhy).slice(0, 80)}` : "";
    const tickNote = mk("div", "dnr-fix-note dnr-fix-ticked", tickWhy);
    tickNote.hidden = !(tickWhy && cb.checked);
    cb.addEventListener("change", () => { plan(sku, st.customFloor, undefined, cb.checked); }); // B-3022: the tick changes the price plan
    if (tickWhy) box.append(tickNote);
    const bar = mk("div", "dnr-fix-bar");
    const go = mk("button", "mini-btn dnr-fix-go", "Approve and start");
    go.type = "button";
    goBtn = go;
    go.disabled = lossLimit && !(lossBox && lossBox.checked);
    const no = mk("button", "mini-btn", "Cancel");
    no.type = "button";
    go.addEventListener("click", () => approve(sku, cb.checked && noStock, lossBox ? lossBox.checked : false));
    no.addEventListener("click", () => { states.delete(sku); draw(sku); });
    bar.append(go, no);
    box.append(bar);
  }

  async function plan(sku, customFloor, typed, del) {
    if (busy()) return;
    const cf = Number.isFinite(customFloor) ? customFloor : null;
    states.set(sku, { phase: "reading", at: Date.now() });
    for (const k of boxes.keys()) draw(k);
    const chosen = typeof del === "boolean";
    const r = await ask("pricingFixPlan", { sku, ...(cf == null ? {} : { customFloor: cf }), ...(chosen ? { deleteWhenActive: del } : {}) });
    const res = r.ok ? r.res || {} : {};
    if (r.ok && res.plan && typeof res.plan === "object") states.set(sku, { phase: "plan", plan: res.plan, words: String(res.words || ""), customFloor: cf, del: chosen ? del : res.plan.preDelete === true, delChosen: chosen }); // B-2855: a plainly dead listing arrives with the delete ticked
    else states.set(sku, { phase: "failed", text: `Not started: ${r.ok ? res.reason || "the laptop gave no plan" : r.text}`, noLower: r.ok && res.noLower === true, typed: cf == null ? "" : String(typed == null ? cf : typed) });
    for (const k of boxes.keys()) draw(k);
  }

  async function approve(sku, del, allowLoss) {
    const cur = states.get(sku);
    if (!cur || cur.phase !== "plan" || busy()) return;
    const p = cur.plan;
    states.set(sku, { ...cur, phase: "starting", at: Date.now() });
    for (const k of boxes.keys()) draw(k);
    // Only the figures the laptop compares after it plans again.
    const confirm = { mode: p.mode, start: p.start, target: p.target, floor: p.floor, stepCents: p.stepCents };
    const cfPayload = Number.isFinite(cur.customFloor) ? { customFloor: cur.customFloor, ...(p.belowBreakEven === true && allowLoss === true ? { allowLoss: true } : {}) } : {};
    const r = await ask("pricingFixApply", { sku, confirm, deleteWhenActive: del === true, ...cfPayload });
    const res = r.res || {};
    if (r.ok && res.ok !== false) states.set(sku, { phase: "started", text: `Started${del ? " (the listing is deleted once the error is resolved)" : ""} - the laptop is changing the price now. Watch it on the laptop's Pricing page.` });
    else if (res.changed && res.plan) states.set(sku, { phase: "plan", plan: res.plan, words: String(res.words || ""), del: cur.delChosen ? del : res.plan.preDelete === true, delChosen: !!cur.delChosen, customFloor: cur.customFloor, note: res.reason || "The figures changed since you looked - check the new plan." });
    else states.set(sku, { phase: "failed", text: /took too long/i.test(String(res.error || res.reason || r.text || "")) ? "No answer yet. It may still start: look at the Pricing page before you try again." : `Not started: ${r.ok ? res.reason || "no answer" : r.text}`, noLower: r.ok && res.noLower === true, typed: Number.isFinite(cur.customFloor) ? String(cur.customFloor) : "" });
    for (const k of boxes.keys()) draw(k);
  }

  // opts.quiet (B-2763): only the plan / answer is drawn - no "Fix this one" button (the Price fixes card's held row has its own floor box).
  function build(sku, opts) {
    const box = mk("div", "dnr-fix");
    if (opts && opts.quiet) quiet.add(box);
    if (!boxes.has(sku)) boxes.set(sku, new Set());
    boxes.get(sku).add(box);
    drawOne(sku, box);
    return box;
  }

  // B-2763: plan(sku, customFloor, typed) is the B-2326 custom-floor plan (pricingFixPlan with customFloor) - the held fix's "Plan with lower floor".
  root.ShopperPhoneFix = Object.freeze({ build, plan, busy });
})(self);
