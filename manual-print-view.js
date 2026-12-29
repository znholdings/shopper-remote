// remote/manual-print-view.js - B-1057 (v2.0.53). Manual Print on the phone.
//
// The laptop's Pipeline rows have a small printer (pipeline/pipeline.js
// addManualPrintButton -> pipeline/labels-popup.js manualPrint, B-938). The
// phone's Stock tab rows (House, Prep, In transit - the same Pipeline
// products) get the same printer, under the units, and the same form:
//   - "How many labels" - always asked, filled with the row's House units;
//   - "Best by" - only when ScanPower's listing needs one, the last date
//     printed for the ASIN filled in (typed MM/DD/YYYY, read with the
//     laptop's own normalizeExpiry - a half or passed date is never sent);
//   - which listing, when ScanPower has several;
//   - Print -> the laptop prints through the SAME SHOPPER_LABELS_PRINT the
//     laptop pop-up sends (manualPrint command, background/label-remote-
//     handlers.js) - the B-937 cap ask comes back here as Yes / Skip.
//   - the result line under the form ("Printed N label(s) for ... on ...").
//
// The laptop must be there. When it has gone quiet (no update for 3 min, the
// same rule as the "Laptop not heard from" banner) the form says "The laptop
// isn't connected - the print can't run now" and sends NOTHING. The laptop
// refuses a print older than 50 s (lib/remote-protocol.js maxAgeMs) and the
// phone takes back one still not picked up at 60 s (cancelled while still
// pending) - both say the same words. The laptop's limit is the shorter one, so
// a print the phone has called "not run" can never run after all. Nothing
// waits in the relay to print later.
//
// Classic script: sets self.ShopperManualPrint. Uses self.ShopperRemote
// (app.js), self.ShopperDateInput (date-input.js) and self.ShopperExpiry
// (expiry-lib.js) at call time. The pop-up reuses the Receive pop-up's
// rc-overlay / rc-card look (receive-count.css).
(function (root) {
  "use strict";

  // B-2718: the print runs on the PRINTING computer (B-1248) - say it by its real name when the phone knows it.
  const offlineText = () => { const lp = (typeof self !== "undefined" && self.ShopperRemote && self.ShopperRemote.printerName) ? self.ShopperRemote.printerName() : ""; return (lp || "The laptop") + " isn't connected - the print can't run now."; };
  const PICKUP_MS = 60 * 1000; // over the protocol's 50 s maxAgeMs (see the top)
  const ANSWER_MS = 3 * 60 * 1000;
  const POLL_EVERY_MS = 1500;
  const MAX_QTY = 999;
  // B-2874: the warning for a listing ScanPower has archived (it still prints). A copy of lib/label-listing-read.js
  // ARCHIVED_TEXT / archivedWarning (the phone has no lib/ imports; a test pins the copies together).
  const ARCHIVED_TEXT = "Archived in ScanPower - this listing may be inactive on Amazon. Check it before you send these in.";
  const archivedWarning = (why) => {
    const w = String(why == null ? "" : why).replace(/\s+/g, " ").trim().slice(0, 120).trim().replace(/[.\s]+$/, "");
    return ARCHIVED_TEXT + (w ? " Amazon's reason: " + w + "." : "");
  };
  const PRINTER_SVG = '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="1.5"/><path d="M7 14h10v7H7z"/>';

  // Tests swap the clock and the wait.
  const timing = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

  let cur = null; // the open form
  let barSeq = 0;
  let labelsPages = null; // v2.0.135 (B-1795): pages.labels = { batches: [{ batchId, batchName, rows: [{ msku, asin, title, needed, printed, lastAt }] }] }
  function setLabels(v) { labelsPages = v && typeof v === "object" ? v : null; }
  // The open batch row for a listing (match on MSKU, the ASIN as a fallback) -> { batchId, batchName, row } | null
  function batchFor(msku, asin) {
    const bs = labelsPages && Array.isArray(labelsPages.batches) ? labelsPages.batches : [];
    for (const b of bs) {
      const r = (Array.isArray(b.rows) ? b.rows : []).find((x) => x && msku && x.msku === msku) || null;
      if (r) return { batchId: String(b.batchId || ""), batchName: String(b.batchName || ""), row: r };
    }
    return null;
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const remote = () => root.ShopperRemote || null;
  // The laptop refused it as too old (lib/remote-protocol.js validateCommand):
  // it was not connected when the phone sent it.
  const tooLate = (o) => o.status === "rejected" && /was not connected/.test(String(o.reason || ""));
  function online(name, o) {
    const R = remote();
    // B-1936 (v2.0.147): the buy-line Preview is answered by the Main (or the computer picked in Run on) - not by the label printer.
    // B-1248 (v2.0.73): the computer that prints labels (the laptop, even as a Viewer).
    // B-1947 (v2.0.148): a command is checked against the computer it is SENT to - remote/app.js laptopOnline knows which: the
    // label printer for the label prints (B-1248), the Run-on pick for a buy-line command while the Main is silent, else the
    // Main. (Before, every quiet send but Preview asked about the label printer.)
    return !!(R && typeof R.laptopOnline === "function" && R.laptopOnline(name, !!(o && o.followPick)));
  }
  function todayIso() {
    return new Date(timing.now()).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  }
  function isoToUs(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? m[2] + "/" + m[3] + "/" + m[1] : "";
  }

  // The quantity box: the row's House units (whole, 1..999), else 1 - the laptop's rule.
  function defaultQty(house) {
    const n = Math.floor(Number(house));
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_QTY) : 1;
  }

  // B-1903 (v2.0.145): House / Prep / Both shelves chips. Same arithmetic as lib/label-qty-choices.js (the phone has no lib/ imports; a test pins the copies together).
  function shelfChoices(row) {
    const r = row || {};
    const cap = (x) => { const v = Math.floor(Number(x)); return Number.isFinite(v) ? Math.min(999, v) : 0; };
    return [
      { key: "house", label: "House", n: cap(r.house) },
      { key: "prep", label: "Prep", n: cap(r.prep) },
      { key: "both", label: "Both shelves", n: cap(Math.floor(Number(r.house) || 0) + Math.floor(Number(r.prep) || 0)) },
    ].filter((c) => c.n > 0);
  }

  // The Best-by box -> { iso, error }.
  function readDate(text) {
    const t = String(text == null ? "" : text).trim();
    if (!t) return { iso: "", error: "This product needs a Best-by date on its label - type the date." };
    const E = root.ShopperExpiry;
    if (E && E.normalizeExpiry) {
      const r = E.normalizeExpiry(t, { todayIso: todayIso() });
      return r.error ? { iso: "", error: r.error } : { iso: r.iso, error: "" };
    }
    const D = root.ShopperDateInput;
    const iso = D && D.readValue ? D.readValue(t) : "";
    return iso ? { iso, error: "" } : { iso: "", error: "Type the date as MM/DD/YYYY." };
  }

  // One command, then its answer from the command row.
  // -> { status: "done" | "failed" | "rejected" | "offline" | "not sent" | "timeout", reason, result }
  // The ONE offline gate: a laptop that has gone quiet gets nothing sent.
  async function runCommand(name, payload, o) {
    const R = remote();
    if (!R || !R.sendQuiet || !R.readCommand || !online(name, o)) return { status: "offline" };
    let id = null;
    try { id = await (o && o.followPick && typeof R.sendQuietFollow === "function" ? R.sendQuietFollow(name, payload) : R.sendQuiet(name, payload)); } catch (err) { id = null; }
    if (!id) return { status: "not sent" };
    if (o && typeof o.onSent === "function") { try { o.onSent(); } catch (err) { /* a label only */ } } // B-2529
    const start = timing.now();
    for (;;) {
      await timing.sleep(POLL_EVERY_MS);
      let row = null;
      try { row = await R.readCommand(id); } catch (err) { row = null; }
      const st = row && row.status;
      if (st === "done" || st === "failed" || st === "rejected") return { status: st, reason: row.reason || "", result: row.result || null };
      if (st === "cancelled") return { status: "offline" };
      const age = timing.now() - start;
      if ((!st || st === "pending") && age >= PICKUP_MS) {
        let took = false;
        try { took = await R.cancelPending(id, "the laptop did not pick it up within 60 s - not run"); } catch (err) { took = false; }
        if (took) return { status: "offline" };
      }
      if (age >= ANSWER_MS) return { status: "timeout" };
    }
  }

  // A print's outcome -> { text, tone: "ok" | "bad" | "" }.
  function printOutcome(out) {
    const o = out || {};
    const res = o.result && typeof o.result === "object" ? o.result : null;
    if (o.status === "offline" || tooLate(o)) return { text: offlineText(), tone: "bad" };
    if (o.status === "not sent") return { text: "The print did not reach the laptop, so nothing printed.", tone: "bad" };
    if (o.status === "timeout") return { text: "The laptop did not answer in 3 minutes - check its Last prints before printing again.", tone: "bad" };
    if (res && res.truncated) return { text: "The laptop answered, but its answer was too long to show - check the laptop's Last prints.", tone: "" };
    if (res && res.note === "no direct response") return { text: "Still printing - check Last prints", tone: "" }; // B-3054
    // Over the cap: the Yes / Skip box under it says it all (the laptop pop-up shows only the box).
    if (res && res.askPrompt && Array.isArray(res.askPrompt.items) && res.askPrompt.items.length) return { text: "", tone: "" };
    if (res && typeof res.line === "string" && res.line) {
      return { text: res.line, tone: Number(res.printedLabels) > 0 ? "ok" : res.askPrompt ? "" : "bad" };
    }
    if (o.status === "rejected") return { text: "Not printed: the laptop refused it" + (o.reason ? " - " + o.reason : "") + ".", tone: "bad" };
    if (o.status === "done") return { text: "Sent to the laptop's printer.", tone: "ok" };
    return { text: "Not printed: " + (o.reason || "the laptop said no") + ".", tone: "bad" };
  }

  // The listing read's outcome -> { facts } | { text } (why the form cannot print).
  function lookupOutcome(out) {
    const o = out || {};
    const res = o.result && typeof o.result === "object" ? o.result : null;
    if (o.status === "offline" || tooLate(o)) return { text: offlineText() };
    if (o.status === "not sent") return { text: "The request did not reach the laptop." };
    if (o.status === "timeout") return { text: "The laptop did not answer in 3 minutes." };
    if (o.status === "done" && res && res.ok) return { facts: res };
    if (res && res.error) return { text: "Could not read ScanPower: " + res.error + (res.loginRequired ? " - sign in at unity.scanpower.com on the laptop and try again." : "") };
    return { text: "Could not read ScanPower: " + (o.reason || "no answer") + "." };
  }

  function close() {
    const m = cur;
    if (!m) return; // B-2529: closes even while a print waits - its outcome comes as a toast
    m.overlay.remove();
    document.removeEventListener("keydown", m.onKey);
    cur = null;
  }

  // B-3053: the row's remembered listing -> the facts the form draws at once. The computer reads ScanPower again at Print.
  function rememberedFacts(row) {
    const lf = row && row.lf;
    if (!lf || !Array.isArray(lf.listings) || !lf.listings.length) return null;
    const listings = lf.listings.map((l) => ({ msku: l.msku, fnsku: l.fnsku, condition: l.condition || "New", expirationRequired: !!l.expirationRequired, archived: l.archived === true, archivedWhy: l.archivedWhy || "" }));
    const own = /^\d{4}-\d{2}-\d{2}$/.test(String(row.expires || "")) ? row.expires : "";
    const seed = own || lf.lastExpires || "";
    return { ok: true, asin: row.asin, title: "", listings, expirationRequired: listings.some((l) => l.expirationRequired), lastExpires: lf.lastExpires || "", seedExpires: seed, seedSource: own ? "pipeline" : seed ? "printed" : "", seedPast: !!seed && seed <= todayIso() };
  }
  const listingsKey = (facts) => JSON.stringify(((facts && facts.listings) || []).map((l) => [l.msku, l.fnsku, l.condition || "New", !!l.expirationRequired, l.archived === true]));

  // row = { asin, title, house, lf?, expires? }
  function open(row) {
    if (!row || !row.asin) return null;
    if (cur) { cur.busy = false; close(); }
    const overlay = el("div", "rc-overlay mp-overlay");
    const card = el("div", "rc-card mp-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "Manual Print");
    card.tabIndex = -1;
    const head = el("div", "rc-head");
    const heads = el("div", "rc-heads");
    const kicker = el("div", "mp-kicker", "Manual Print");
    const title = el("div", "rc-title mp-title", row.title || row.asin);
    const ids = el("div", "rc-asin mp-ids", row.asin);
    heads.append(kicker, title, ids);
    const x = el("button", "rc-x mp-x", "✕");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    head.append(heads, x);
    // B-1093 (v2.0.56): the labels that print count as printed in the open ScanPower batch (the laptop adds them).
    const note = el("div", "mp-note", "Prints this product's FNSKU labels on the laptop's label printer now. Nothing is added to any batch; when the product is in the open ScanPower batch, these labels count as printed there. The count starts at the house shelf; pick Prep or Both shelves to print for those units.");
    const status = el("div", "rc-msg mp-status");
    // B-2874: the picked listing is one ScanPower has archived (own line: the status line carries the Best-by words). Painted in paintGo.
    const archivedNote = el("div", "mp-archived mp-archived-form");
    archivedNote.hidden = true;
    const retry = el("button", "rc-btn mp-retry", "Try again");
    retry.type = "button";
    retry.hidden = true;
    const form = el("div", "mp-form");
    const qtyWrap = el("label", "mp-field");
    const qty = el("input", "rc-input mp-qty");
    qty.type = "number"; qty.min = "1"; qty.max = String(MAX_QTY); qty.step = "1";
    qty.setAttribute("inputmode", "numeric");
    const choices = shelfChoices(row);
    qty.value = String(defaultQty(row.house)); // house count, else 1; Prep / Both fill the box only when tapped
    qtyWrap.append(el("span", "mp-lab", "How many labels"), qty);
    const dateWrap = el("label", "mp-field mp-datewrap");
    const date = el("input", "rc-input mp-date");
    if (root.ShopperDateInput && root.ShopperDateInput.attach) root.ShopperDateInput.attach(date);
    else { date.type = "text"; date.setAttribute("inputmode", "numeric"); date.placeholder = "MM/DD/YYYY"; }
    dateWrap.append(el("span", "mp-lab", "Best by"), date);
    dateWrap.hidden = true;
    form.append(qtyWrap, dateWrap);
    let shelfKey = choices.some((c) => c.key === "house") ? "house" : null;
    const shelves = el("div", "mp-shelves");
    shelves.hidden = !choices.length;
    const chipBtns = [];
    const paintChips = () => { for (const [c, b] of chipBtns) b.setAttribute("aria-pressed", c.key === shelfKey ? "true" : "false"); };
    for (const c of choices) {
      const b = el("button", "rc-btn rc-quiet mp-shelf", c.label + " " + c.n);
      b.type = "button"; b.dataset.shelf = c.key;
      b.addEventListener("click", () => { shelfKey = c.key; qty.value = String(c.n); paintChips(); paintGo(); });
      chipBtns.push([c, b]); shelves.appendChild(b);
    }
    paintChips();
    const foot = el("div", "rc-foot mp-foot");
    const go = el("button", "rc-btn rc-primary mp-go", "Print");
    go.type = "button";
    go.disabled = true;
    const cancel = el("button", "rc-btn rc-quiet mp-close", "Close");
    cancel.type = "button";
    foot.append(go, cancel);
    const result = el("div", "rc-msg mp-result");
    // B-2874: the same warning again once the labels printed (the laptop's answer says it: res.archivedWarn); cleared when a new print starts.
    const archivedDone = el("div", "mp-archived mp-archived-result");
    archivedDone.hidden = true;
    const setDone = (text) => { archivedDone.textContent = text || ""; archivedDone.hidden = !text; };
    // v2.0.135 (B-1795): the printed ledger for this listing in the open ScanPower batch - Mark printed / Forget (own buttons; Forget asks first).
    const batchBox = el("div", "mp-batch");
    batchBox.hidden = true;
    card.append(head, note, status, archivedNote, retry, form, shelves, foot, result, archivedDone, batchBox);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    const m = { overlay, card, row, facts: null, busy: false, touched: false, pick: null, onKey: null, looked: null, barKey: "mp-print:" + ++barSeq }; // B-3037: one bar per card
    cur = m;
    const listing = () => {
      const ls = (m.facts && m.facts.listings) || [];
      return (m.pick && ls.find((l) => l.msku === m.pick.value)) || ls[0] || null;
    };
    const needsDate = () => { const l = listing(); return !!(l && l.expirationRequired); };
    const say = (box, text, tone) => { box.textContent = text || ""; box.className = box.className.replace(/\s*rc-msg-(ok|bad)/g, "") + (tone ? " rc-msg-" + tone : ""); };
    const paintBatch = () => {
      const A = root.ShopperOpsAct;
      const l = listing();
      const hit = l && A ? batchFor(l.msku, row.asin) : null;
      const key = hit ? JSON.stringify([hit.batchId, l.msku, hit.row]) : "";
      if (key === m.batchKey) return;
      m.batchKey = key;
      batchBox.textContent = "";
      batchBox.hidden = !hit;
      if (!hit) return;
      const r = hit.row;
      batchBox.appendChild(el("div", "mp-batch-line", "In batch " + (hit.batchName || hit.batchId) + ": " + Number(r.printed) + " of " + Number(r.needed) + " printed" + (r.lastAt ? " (last " + String(r.lastAt).slice(0, 30) + ")" : "") + "."));
      const rowEl = el("div", "rc-foot mp-batch-btns");
      const mark = A.btn("Mark printed", "rc-btn mp-mark");
      mark.addEventListener("click", () => {
        const q = Math.floor(Number(qty.value));
        if (!(Number.isFinite(q) && q >= 1 && q <= MAX_QTY)) { A.toast("Type how many labels (1 to " + MAX_QTY + ").", true); return; }
        A.run({ name: "labelsMarkPrinted", payload: { batchId: hit.batchId, batchName: hit.batchName, msku: l.msku, title: String(r.title || (m.facts && m.facts.title) || row.title || "").slice(0, 200), count: q }, btn: mark, ok: "Marked " + q + " printed" });
      });
      const forget = A.btn("Forget printed", "rc-btn rc-danger mp-forget");
      forget.addEventListener("click", () => A.run({ name: "labelsForget", payload: { batchId: hit.batchId, msku: l.msku }, confirm: "Forget the printed count for this listing in " + (hit.batchName || "the batch") + "?", btn: forget, ok: "Printed count forgotten" }));
      rowEl.append(mark, forget);
      batchBox.appendChild(rowEl);
    };
    const paintGo = () => {
      const q = Math.floor(Number(qty.value));
      const good = Number.isFinite(q) && q > 0 && q <= MAX_QTY;
      go.textContent = m.busy ? "Printing…" : good ? "Print " + q + " label(s)" : "Print";
      paintBatch();
      go.disabled = m.busy || !listing() || !good || (needsDate() && !date.value.trim());
      dateWrap.hidden = !needsDate();
      const shown = listing(); // B-2874: follows the listing picker
      const warn = shown && shown.archived === true ? archivedWarning(shown.archivedWhy) : "";
      archivedNote.textContent = warn;
      archivedNote.hidden = !warn;
    };

    const showFacts = (facts) => {
      const had = m.pick ? m.pick.value : "";
      m.pick = null;
      m.facts = facts;
      if (facts.title) title.textContent = facts.title;
      const ls = facts.listings || [];
      if (!ls.length) {
        say(status, facts.noListing ? "ScanPower has no listing for this ASIN - nothing to print." : "ScanPower's listing has no FNSKU - nothing to print.", "bad");
        paintGo();
        return;
      }
      if (ls.length > 1) {
        const pick = el("select", "mp-pick");
        pick.setAttribute("aria-label", "Which listing");
        for (const l of ls) {
          const o = el("option", "", l.fnsku + " · " + l.msku + (l.condition && l.condition !== "New" ? " · " + l.condition : ""));
          o.value = l.msku;
          pick.appendChild(o);
        }
        pick.addEventListener("change", paintGo);
        if (ls.some((l) => l.msku === had)) pick.value = had; // B-3053: his pick stays
        m.pick = pick;
        ids.textContent = (facts.asin || row.asin) + " · ";
        ids.appendChild(pick);
      } else {
        ids.textContent = (facts.asin || row.asin) + " · " + ls[0].fnsku + " · " + ls[0].msku;
      }
      // B-2127 (v2.0.166): the box starts as Pipeline's date; an older laptop (no seedExpires) falls back to the last printed.
      var newer = facts.seedExpires !== undefined;
      var seed = newer ? facts.seedExpires : facts.lastExpires;
      if (seed && !date.value) date.value = isoToUs(seed);
      var src = newer ? facts.seedSource : (facts.lastExpires ? "printed" : "");
      var base = "This product needs a Best-by date on its label";
      var words = !facts.expirationRequired ? "" : !newer ? base + (facts.lastExpires ? " (the last one printed is filled in)." : ".")
        : (facts.pipelineError && src === "printed") ? "Could not read the date from Pipeline - the last one printed is filled in, check it."
        : src === "pipeline" ? base + " (the date from Pipeline is filled in)."
        : src === "printed" ? base + " (no date on Pipeline yet - the last one printed is filled in)." : base + ".";
      if (newer && facts.expirationRequired && src && facts.seedPast) words += " That date has passed - check it.";
      say(status, words, "");
      paintGo();
    };

    const lookup = async () => {
      retry.hidden = true;
      if (!online()) { say(status, offlineText(), "bad"); retry.hidden = false; paintGo(); return; }
      if (!m.facts) say(status, "Asking the laptop for ScanPower's listing…", "");
      const out = await runCommand("manualPrintLookup", { asin: row.asin, title: row.title || "" });
      if (cur !== m) return;
      const got = lookupOutcome(out);
      if (got.facts && !m.facts) { showFacts(got.facts); return; }
      if (got.facts) { // B-3053: the form is already up from memory - change it only if the listing changed
        if (m.busy) return;
        if (listingsKey(got.facts) !== listingsKey(m.facts)) {
          const was = listing();
          showFacts(got.facts);
          if (was && !(got.facts.listings || []).some((l) => l.msku === was.msku) && (got.facts.listings || []).length) say(status, "ScanPower's listing changed - check it before you print.", "bad");
        } else if (!m.touched && !date.value && got.facts.seedExpires) { date.value = isoToUs(got.facts.seedExpires); paintGo(); }
        return;
      }
      if (m.facts) return; // B-3053: a failed read leaves the form usable
      say(status, got.text, "bad");
      retry.hidden = false;
      paintGo();
    };

    const showAsk = (prompt, answer, into) => {
      const picks = {};
      const box = el("div", "rc-ask mp-ask");
      box.appendChild(el("div", "rc-ask-text", (prompt.title || "Over the label cap") + " - " + (prompt.detail || "nothing has printed yet.")));
      for (const it of prompt.items || []) {
        box.appendChild(el("div", "rc-ask-text mp-ask-q", it.question || "Print " + it.total + " labels?"));
        const btns = el("div", "rc-ask-btns");
        for (const v of ["yes", "skip"]) {
          const b = el("button", "rc-btn" + (v === "yes" ? " rc-primary" : ""), (prompt.labels && prompt.labels[v]) || (v === "yes" ? "Yes" : "Skip"));
          b.type = "button";
          b.dataset.answer = v;
          b.dataset.fnsku = it.fnsku;
          b.addEventListener("click", () => {
            picks[it.fnsku] = v;
            for (const y of btns.querySelectorAll("button")) y.disabled = true;
            btns.appendChild(el("span", "mp-picked", v === "yes" ? "Will print." : "Skipped."));
            if ((prompt.items || []).every((z) => picks[z.fnsku])) {
              answer({
                approved: prompt.items.filter((z) => picks[z.fnsku] === "yes").map((z) => z.fnsku),
                declined: prompt.items.filter((z) => picks[z.fnsku] === "skip").map((z) => z.fnsku),
              });
            }
          });
          btns.appendChild(b);
        }
        box.appendChild(btns);
      }
      (into || result).appendChild(box);
    };

    // B-2686: roll short - Print anyway (this product, past the count) + New roll loaded (same confirm as the Stock tab).
    const rollButtons = (res, again, into) => {
      const fn = String(res.rollShortFnsku || "");
      const row = el("div", "rc-ask-btns mp-roll-btns");
      const pa = el("button", "rc-btn rc-primary mp-print-anyway", "Print anyway");
      pa.type = "button";
      pa.addEventListener("click", () => { pa.disabled = true; again(fn); });
      const nr = el("button", "rc-btn mp-new-roll", "New roll loaded");
      nr.type = "button";
      nr.addEventListener("click", async () => {
        const R = remote();
        if (!R || typeof R.newLabelRoll !== "function") return;
        nr.disabled = true;
        const words = await R.newLabelRoll(nr);
        if (words) nr.replaceWith(el("span", "mp-picked", words)); else nr.disabled = false;
      });
      row.append(pa, nr);
      into.appendChild(row);
    };
    // B-2529: the answer of a print the card was closed on: a toast, and a small card for a cap ask.
    const finishClosed = (out, payload) => {
      const R = remote();
      const shown = printOutcome(out);
      const res = out && out.result;
      if (res && res.askPrompt && Array.isArray(res.askPrompt.items) && res.askPrompt.items.length) {
        const ov = el("div", "rc-overlay mp-overlay mp-ask-overlay");
        const card2 = el("div", "rc-card mp-card");
        card2.setAttribute("role", "dialog");
        card2.setAttribute("aria-label", "Manual Print - over the label cap");
        card2.appendChild(el("div", "mp-kicker", "Manual Print"));
        card2.appendChild(el("div", "rc-title mp-title", payload.title || payload.asin));
        const box = el("div", "mp-ask-box");
        card2.appendChild(box);
        const closeAsk = el("button", "rc-btn mp-ask-close", "Close");
        closeAsk.type = "button";
        closeAsk.addEventListener("click", () => ov.remove());
        card2.appendChild(closeAsk);
        ov.appendChild(card2);
        showAsk(res.askPrompt, (a) => { ov.remove(); sendPrint({ ...payload, approved: a.approved || [], declined: a.declined || [] }, false); }, box);
        document.body.appendChild(ov);
        return;
      }
      if (res && res.rollShort && res.rollShortFnsku) {
        const ov = el("div", "rc-overlay mp-overlay mp-ask-overlay");
        const card2 = el("div", "rc-card mp-card");
        card2.setAttribute("role", "dialog");
        card2.setAttribute("aria-label", "Manual Print - label roll");
        card2.appendChild(el("div", "mp-kicker", "Manual Print"));
        card2.appendChild(el("div", "rc-title mp-title", payload.title || payload.asin));
        card2.appendChild(el("div", "rc-ask-text", shown.text));
        rollButtons(res, (fn) => { ov.remove(); sendPrint({ ...payload, rollAnyway: [fn] }, false); }, card2);
        const closeRoll = el("button", "rc-btn mp-ask-close", "Close");
        closeRoll.type = "button";
        closeRoll.addEventListener("click", () => ov.remove());
        card2.appendChild(closeRoll);
        ov.appendChild(card2);
        document.body.appendChild(ov);
        return;
      }
      // B-2874: the card is closed, so the archived warning rides the toast
      const warn = res && typeof res.archivedWarn === "string" ? res.archivedWarn : "";
      if (R && typeof R.toast === "function" && shown.text) R.toast(shown.text + (warn ? " " + warn : ""), shown.tone === "bad");
    };
    // One print: the laptop's print line takes it; the outcome lands in this card while open, else as a toast.
    // B-3037: a bar under the print's status words (say() rewrites the box, so it is drawn after each say).
    const printBar = (text) => { const W = root.ShopperWork; if (W) W.show(result, { key: m.barKey, text }); };
    const printerWords = () => { const R = remote(); const name = R && R.printerName ? R.printerName() : ""; return "Sent to the " + (name || "laptop") + ", waiting for the printer"; };
    const sendPrint = async (payload, own) => {
      const out = await runCommand("manualPrint", payload, { onSent: () => { if (own && cur === m) { say(result, "Sent to the laptop's print line", ""); printBar(printerWords()); } } });
      if (own) { m.busy = false; if (cur === m) paintGo(); }
      if (own && root.ShopperWork) root.ShopperWork.clear(m.barKey); // "no direct response" too: nobody knows if it printed, so no green
      if (cur !== m || !own) { finishClosed(out, payload); return; }
      const shown = printOutcome(out);
      say(result, shown.text, shown.tone);
      const res = out && out.result;
      if (shown.tone === "ok" && root.ShopperWork) { printBar("Printing..."); root.ShopperWork.done(m.barKey, "Done"); }
      setDone(res && typeof res.archivedWarn === "string" ? res.archivedWarn : ""); // B-2874
      if (res && res.askPrompt && Array.isArray(res.askPrompt.items) && res.askPrompt.items.length) {
        showAsk(res.askPrompt, (a) => doPrint(a));
      }
      if (res && res.rollShort && res.rollShortFnsku) {
        rollButtons(res, (fn) => doPrint({ approved: payload.approved || [], declined: payload.declined || [], rollAnyway: [fn] }), result);
      }
    };
    const doPrint = async (answers) => {
      if (m.busy) return;
      if (!answers && go.disabled) return;
      const l = listing();
      if (!l) return;
      const q = Math.floor(Number(qty.value));
      if (!(Number.isFinite(q) && q > 0 && q <= MAX_QTY)) { say(result, "Type how many labels to print (1 to " + MAX_QTY + ").", "bad"); return; }
      let iso = "";
      if (needsDate()) {
        const d = readDate(date.value);
        if (d.error) { say(result, d.error, "bad"); return; }
        iso = d.iso;
      }
      m.busy = true;
      paintGo();
      setDone(""); // B-2874: a new print starts - the last print's warning goes
      say(result, "Asking the laptop to print…", "");
      printBar("Sending to the printer...");
      const payload = { asin: row.asin, title: (m.facts && m.facts.title) || row.title || "", msku: l.msku, qty: q, expires: iso };
      if (answers) { payload.approved = answers.approved || []; payload.declined = answers.declined || []; if (answers.rollAnyway && answers.rollAnyway.length) payload.rollAnyway = answers.rollAnyway; }
      await sendPrint(payload, true);
    };

    m.onKey = (e) => {
      if (e.key === "Escape") { close(); return; }
      if (e.key === "Enter" && (e.target === qty || e.target === date)) { e.preventDefault(); doPrint(); }
    };
    document.addEventListener("keydown", m.onKey);
    qty.addEventListener("input", paintGo);
    date.addEventListener("input", () => { m.touched = true; paintGo(); });
    go.addEventListener("click", () => doPrint());
    cancel.addEventListener("click", close);
    x.addEventListener("click", close);
    retry.addEventListener("click", () => { m.looked = lookup(); });
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    paintGo();
    const known = rememberedFacts(row);
    if (known) showFacts(known);
    m.looked = lookup();
    return m;
  }

  // The small printer under a row's units.
  function button(r) {
    const b = el("button", "mp-row-btn");
    b.type = "button";
    b.dataset.asin = r.asin;
    b.title = "Manual Print";
    b.setAttribute("aria-label", "Manual Print - " + (r.title || r.asin));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = PRINTER_SVG;
    b.appendChild(svg);
    b.addEventListener("click", () => open({ asin: r.asin, title: r.title || "", house: r.house, prep: r.prep, lf: r.lf, expires: r.expires }));
    return b;
  }

  root.ShopperManualPrint = Object.freeze({
    button, open, close, setLabels, batchFor, defaultQty, shelfChoices, readDate, runCommand, printOutcome, lookupOutcome,
    offlineText, PICKUP_MS, ANSWER_MS, ARCHIVED_TEXT, archivedWarning, _timing: timing, _current: () => cur,
  });
})(typeof self !== "undefined" ? self : globalThis);
