// remote/fold-targets.js - B-2057 / B-2070 (v2.0.158): the registry of the phone's folds. Each target finds a section / block a view draws and hands
// it to ShopperFold (remote/fold-shared.js). One MutationObserver on <body>, coalesced to one microtask, re-runs every target (each is idempotent), so a
// view's redraw is folded again before the next paint. Everything starts CLOSED. The views themselves are not edited.
(function (root) {
  "use strict";

  const F = root.ShopperFold;
  if (!F) return;

  const $ = (sel, from) => (from || document).querySelector(sel);
  const $$ = (sel, from) => Array.prototype.slice.call((from || document).querySelectorAll(sel));
  const count = (host, sel) => { const n = host ? host.querySelectorAll(sel).length : 0; return n ? n : null; };
  // the child of hostSel matching childSel whose first heading's text matches re
  function byHead(hostSel, childSel, re) {
    const host = $(hostSel);
    if (!host) return null;
    return $$(childSel, host).find((c) => {
      if (c.parentNode !== host) return false;
      const h = Array.prototype.find.call(c.children, (x) => x.tagName === "H3");
      return !!h && re.test(String(h.textContent || "").trim());
    }) || null;
  }
  const sec = (el, key, cnt) => { if (el) F.section(el, { key, count: cnt == null ? null : cnt }); };

  // Every key a fold uses on the phone (the tests read this list).
  const SECTION_KEYS = ["arrivals:shipments", "arrivals:unmatched", "arrivals:edits", "arrivals:removals", "buylist:carryover", "run:clientNotes", "run:waiting", "blacklist:add", "books:forClaude", "settings:buying", "settings:pricing", "settings:pipeline", "settings:receive", "settings:labels", "settings:books", "settings:appearance",
    // B-2658: the long multi-section pages fold into sections (Pricing, Cash Flow, FBA, Books, Bank, Leads)
    "pricing:listingProblems", "pricing:errors", "pricing:fixes", "pricing:cogs", "pricing:repricingOff", "pricing:aged", "pricing:noSales", "pricing:belowMin", "pricing:recent",
    "cash:daily", "cash:projection", "cash:stock", "cash:payouts", "cash:buying", "cash:trends", "cash:disbursement",
    "fba:now", "fba:split", "fba:stranded", "fba:lead", "fba:overTime",
    "books:needs", "books:gusto", "books:glance", "books:journal", "books:entries", "books:checkcard", "books:switches", "books:comingup",
    "rules:add", "rules:addFull", "rules:loans",
    "bank:recent", "bank:manual", "bank:underwater", "leads:listing", "leads:source", "leads:pricing", "asinscore:best", "asinscore:worst", "helper:out", "helper:send", "helper:pay" /* B-2827 */,
    "reimb:ready", "reimb:needs", "reimb:paperwork", "reimb:waiting", "reimb:filed", "reimb:paid", "reimb:denied", "reimb:skipped", "reimb:dismissed"]; // B-2748: Money > Reimbursements
  // Folds whose keys are built from the view's own card id / title (the Margin / Goal / Books-actions cards): "<prefix>:<slug>" - not listed above.
  const DYNAMIC_PREFIXES = ["margin:", "goal:", "books:", "fixed:" /* B-2962 */];
  const GROUP_KEYS = ["run:reportDetail", "dashboard:checks", "dashboard:sustainWhy", "cash:claudeMore", "cash:dsbDetails", "fba:claudeMore", "cash:claudeAnswers", "fba:claudeAnswers"];

  const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 3).map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join("");
  // B-2658: a card whose h3 sits in a head ROW (cash / margin / goal cards, FBA Right now, No sales): fold it by that row.
  const secRow = (el, key, rowSel, cnt) => { if (el) F.section(el, { key, count: cnt == null ? null : cnt, head: el.querySelector(":scope > " + rowSel) || undefined }); };
  const lastClass = (el, skip) => Array.prototype.find.call(Array.prototype.slice.call(el.classList).reverse(), (c) => c !== skip && c !== "s55-sec" && c !== "s55-closed");

  function decorateB2658() {
    let el;
    // Pricing: the Checks-menu cards stay as they are; the problem lists fold. A title that already says "(n)" gets no second count.
    sec($("#bmmActionsHost > section.ops-listing-problems"), "pricing:listingProblems", null);
    sec($("#bmmActionsHost > section.ops-pricing-errors"), "pricing:errors", null);
    sec($("#bmmActionsHost > section.ops-pricing-fixes"), "pricing:fixes", null);
    el = $("#bmmActionsHost > section.ops-cogs"); sec(el, "pricing:cogs", count(el, ".ops-cogs-row"));
    el = $("#lhmBox > section[data-lhm=roff]"); sec(el, "pricing:repricingOff", null);
    el = $("#lhmBox > section[data-lhm=aged]"); sec(el, "pricing:aged", count(el, ".lhm-row"));
    el = $("#lhmBox > section[data-lhm=nosales]"); secRow(el, "pricing:noSales", ".lhm-head", count(el, ".lhm-row"));
    el = $("#bmmBody > section[data-bmm=below]"); sec(el, "pricing:belowMin", count(el, ".bmm-card"));
    sec($("#bmmBody > section[data-bmm=recent]"), "pricing:recent", count($("#bmmBody > section[data-bmm=recent]"), "li"));
    // Cash Flow (Cash / Margin / Goal): every card folds by its head row; the tiles and Claude's summary stay out.
    $$("#cfmBody > section.cfm-card[data-cfm-key]").forEach((c) => secRow(c, c.dataset.cfmKey, ".cfm-card-head", null));
    $$("#cashFlowPane section.dsb-card").forEach((c) => secRow(c, "cash:disbursement", ".cfm-card-head", null)); // the Disbursement card (B-2657), if drawn
    $$("#cfmMarginHost > section.cfm-card").forEach((c) => secRow(c, "margin:" + (c.dataset.card || c.id || slug(((c.querySelector("h3") || {}).firstChild || {}).textContent)), ".cfm-card-head", null));
    $$("#cfmGoalHost > section.cfm-card").forEach((c) => secRow(c, "goal:" + (c.dataset.q || slug(((c.querySelector("h3") || {}).firstChild || {}).textContent)), ".cfm-card-head", null));
    $$("#cfmFixedHost > section.cfm-card[data-fixed]").forEach((c) => secRow(c, "fixed:" + c.dataset.fixed, ".cfm-card-head", null)); // B-2962 (V2)
    // FBA Inventory (no desktop twin folds these, so the keys are the phone's own)
    el = $("#fbaNowSec"); secRow(el, "fba:now", ".fba-head-row", null);
    sec($("#fbaSplitSec"), "fba:split", null);
    el = $("#fbaStrandedSec"); sec(el, "fba:stranded", count(el, ".fba-row"));
    sec($("#fbaLeadSec"), "fba:lead", null);
    el = $("#fbaOverTimeH"); sec(el && el.parentNode, "fba:overTime", null);
    // Books
    sec($("#bkmNeedsCard"), "books:needs", count($("#bkmNeedsCard"), "#bkmNeeds > li"));
    ["#bkmMonthHost", "#bkmJournalHost", "#bkmCloseHost", "#bkmActionsHost"].forEach((h) => {
      $$(h + " > section.ops-card").forEach((c) => { const n = lastClass(c, "ops-card"); if (n) sec(c, "books:" + n.replace(/^(bkm|ops)-/, ""), null); });
    });
    // Books rules pane (4 headed sections with the rules list): Add a rule / with all fields / Loans
    [["ops-rule-add", "rules:add"], ["ops-rule-full", "rules:addFull"], ["ops-loans", "rules:loans"]].forEach((p) => sec($("#booksRulesActionsHost > section." + p[0]), p[1], null));
    // Bank: the balance card stays open (not a fold)
    el = $("#bankRows"); sec(el && el.parentNode, "bank:recent", null);
    sec($("#bankActionsHost"), "bank:manual", null);
    sec($("#bankUnderwaterSec"), "bank:underwater", null); // B-2700: the Underwater ASINs (the h3 carries its own count)
    el = $("#helperOutSec"); sec(el, "helper:out", count(el, ".hlp-batch")); // B-2827: Prep helper
    sec($("#helperBagSec"), "helper:bags", null); // B-2969
    el = $("#helperSendSec"); sec(el, "helper:send", count(el, ".hlp-row"));
    el = $("#helperPaySec"); sec(el, "helper:pay", count(el, ".hlp-payrow"));
    el = $("#asinScorePane > div[data-asc=best]"); sec(el, "asinscore:best", count(el, ".asp-card")); // B-2701: the ASIN Scorecard (Best 15 / Worst 15)
    el = $("#asinScorePane > div[data-asc=worst]"); sec(el, "asinscore:worst", count(el, ".asp-card"));
    el = $("#asinScorePane > div[data-asc=early]"); sec(el, "asinscore:early", count(el, ".asp-card")); // B-2808: Too early to judge
    el = $("#asinScorePane > div[data-asc=off]"); sec(el, "asinscore:off", count(el, ".asp-card")); // B-2708: Not buying now
    ["ready", "needs", "paperwork", "waiting", "filed", "paid", "denied", "skipped", "small", "dismissed"].forEach((k) => { el = $("#reimbPane > div[data-rb=" + k + "]"); sec(el, "reimb:" + k, count(el, ".rb-card")); }); // B-2748: Money > Reimbursements
    // Tracked Leads: the sections inside each lead card
    $$("#leadsPane section.pg-ld-sec").forEach((c) => { const h = c.querySelector(":scope > h3"); const t = h && h.firstChild ? String(h.firstChild.textContent).trim() : ""; sec(c, "leads:" + ({ "Amazon Listing": "listing", "Retailer Source": "source", Pricing: "pricing" }[t] || slug(t)), null); });
  }

  function decorateAll() {
    let el;
    try { decorateB2658(); } catch (e) { /* a view that is not there yet */ }
    el = $("#shipmentsHost > section.ops-card"); sec(el, "arrivals:shipments", count(el, ".ops-ship-row"));
    sec($("#unmatchedHost > section.ops-card"), "arrivals:unmatched", null);
    el = $("#editsHost > section.ops-card"); sec(el, "arrivals:edits", count(el, ".ops-edit-row"));
    el = $("#fbaStockHost > section.fs-card"); sec(el, "arrivals:removals", count(el, ".fs-line"));
    sec($("#carryOverHost > section.co-card"), "buylist:carryover", null);
    sec(byHead("#waitingHost", ".wax-box", /^Client notes/), "run:clientNotes", null);
    sec(byHead("#waitingHost", ".wax-box", /^Waiting on RP/), "run:waiting", null);
    sec(byHead("#blacklistPane", ".pg-sec", /Add to the Blacklist/), "blacklist:add", null);
    sec($("#bkmForClaudeCard"), "books:forClaude", null);
    // B-2285 item 2a: the Settings group cards (each count = its rows)
    $$("#stgBody > section.stg-card[data-gid]").forEach((c) => { sec(c, "settings:" + c.dataset.gid, count(c, ".stg-row")); });

    // Groups: a button + the elements hidden while closed (urgent + summary of the report stay visible).
    el = $("#reportBuckets");
    if (el && el.children.length) F.group("run:reportDetail", "Details", [el]);
    el = $("#dashChecks");
    if (el && el.children.length) {
      const warn = $$(".warn-text", el).length;
      F.group("dashboard:checks", "Checks" + (warn ? " · " + warn + " need a look" : ""), [el]);
    }
    const why = $$('[data-tile="sustain"] .gl-line2');
    if (why.length) F.group("dashboard:sustainWhy", "Why", why);
    el = $("section.dsb-card > .dsb-details-body"); // B-2712: the Disbursement card's Details (closed by default, remembered per viewer)
    if (el && el.children.length) F.group("cash:dsbDetails", "Details", [el]);
    [["cash", "#cfmClaude"], ["fba", "#fbaClaude"]].forEach((p) => {
      const more = $(p[1] + " .csx-bullets");
      if (more) F.group(p[0] + ":claudeMore", "Read more", [more]);
      const ans = $(p[1] + " .csx-answers");
      if (ans && ans.children.length) F.group(p[0] + ":claudeAnswers", "Last answer", [ans]);
    });
  }

  // Charts drawn inside a closed fold are measured at width 0; on OPEN the owning view redraws at the real width (the views' own draw / shown()).
  const CHART_SEL = ".cfm-chart, #fbaTrend";
  const wasOpen = new Set();
  function redrawOnOpen() {
    const opened = [];
    $$(".s55-sec[data-sfold]").forEach((c) => {
      const open = !c.classList.contains("s55-closed");
      const k = c.dataset.sfold;
      if (open && !wasOpen.has(k) && c.querySelector(CHART_SEL)) opened.push(k);
      if (open) wasOpen.add(k); else wasOpen.delete(k);
    });
    if (!opened.length) return;
    const R = root;
    if (opened.some((k) => /^(cash|margin|goal):/.test(k))) ["ShopperCashFlowView", "ShopperMarginView", "ShopperGoalView"].forEach((n) => { try { if (R[n] && R[n].shown) R[n].shown(); } catch (e) { /* one chart never breaks the page */ } });
    if (opened.indexOf("fba:overTime") >= 0) try { if (R.ShopperFbaView && R.ShopperFbaView.shown) R.ShopperFbaView.shown(); } catch (e) { /* fine */ }
  }
  if (typeof F.onChange === "function") F.onChange(() => { setTimeout(() => { try { decorateAll(); redrawOnOpen(); } catch (e) { /* fine */ } }, 0); });

  let queued = false;
  function again() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => { queued = false; try { decorateAll(); } catch (e) { /* a view that is not there yet */ } });
  }
  function start() {
    if (typeof MutationObserver === "function" && document.body) new MutationObserver(again).observe(document.body, { childList: true, subtree: true });
    decorateAll();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  root.ShopperFoldTargets = Object.freeze({ SECTION_KEYS, GROUP_KEYS, DYNAMIC_PREFIXES, decorateAll });
})(typeof self !== "undefined" ? self : globalThis);
