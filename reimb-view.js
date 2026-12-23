// remote/reimb-view.js - B-2748: the phone's Money > Reimbursements - what Amazon owes. The SAME page as the laptop's reimb/reimb.html:
// the band, the monthly bars, then the sections (Ready to file, Needs evidence, Waiting, Filed, Paid, Denied / missed, Not a claim) folding closed with
// their counts (B-2658). The list comes from Main's stored list (payload `reimb`, lib/reimb-store.js phoneView). Two commands only, both through Main:
// reimbRunNow (no payload) and reimbNotClaim ({ id, reason }). B-2749: + the switch "File claims automatically" (writes the shared Settings row and tells Main:
// reimbFileToggle { on }), "File now" on a ready claim (asks once more: reimbFileNow { id }) and "Test form" (read-only: reimbFileTest { id }). Main files - after
// the pre-file gate and the caps; the phone never touches Amazon. The filing line comes on the payload (reimb.file). textContent only.
// B-2836: a kind Shopper does not file has no File now or form buttons - its open card shows "File by hand" and sends reimbHandFiled { id, caseId } ("Mark filed").
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  var pane = doc.getElementById("reimbPane");
  if (!P || !pane) return;
  var U = P.ui;
  try { if (typeof REMOTE_LABELS !== "undefined") { REMOTE_LABELS.reimbRunNow = "Run the reimbursement finder"; REMOTE_LABELS.reimbNotClaim = "Mark a reimbursement Not a claim"; REMOTE_LABELS.reimbArrived = "All of an order arrived"; REMOTE_LABELS.reimbCasesCheck = "Check the reimbursement cases"; REMOTE_LABELS.reimbFileNow = "File a reimbursement claim"; REMOTE_LABELS.reimbFileTest = "Test the reimbursement claim form"; REMOTE_LABELS.reimbFileToggle = "File reimbursement claims automatically on / off"; REMOTE_LABELS.reimbGetReceipts = "Get the reimbursement receipts"; REMOTE_LABELS.reimbHandFiled = "Mark a reimbursement claim filed by hand"; } } catch (e) { /* labels are cosmetic */ }

  var SECTIONS = [["ready", "Ready to file"], ["needs_evidence", "Needs evidence"], ["paperwork_needed", "Paperwork to collect"], ["waiting", "Waiting for the window"], ["filed", "Filed"], ["paid", "Paid"], ["denied", "Denied / missed the deadline"], ["skipped_no_paperwork", "Skipped - no paperwork (under $50)"], ["skipped_small", "Too small to file (under $5)"], ["dismissed", "Not a claim"]];
  var FOLD_KEY = { ready: "ready", needs_evidence: "needs", paperwork_needed: "paperwork", skipped_no_paperwork: "skipped", skipped_small: "small", waiting: "waiting", filed: "filed", paid: "paid", denied: "denied", dismissed: "dismissed" };
  var REASONS = ["Not mine", "Amazon already paid it", "Amazon found it", "Other"];
  var data = null;
  var drawnKey = "";
  var openId = "";
  var SORT = root.ShopperReimbSort; // B-2903: the Ready to file sort (remote/reimb-sort.js = lib/reimb-sort.js)
  var readySort = SORT ? SORT.clean(null) : { by: "priority", dir: 1 }; // kept per phone in localStorage (Zach 12/20 Q11)
  try { if (SORT) readySort = SORT.clean(JSON.parse(root.localStorage.getItem(SORT.KEY))); } catch (e) { /* Priority */ }
  var V2 = root.document.documentElement.hasAttribute("data-v2"); // B-2977
  var want = null, wantAt = 0; // B-2749: a switch tap just made wins over an older payload for 2 minutes
  var FILE_KEY = "shopperReimbFileAuto";
  var CASE_STATE = { filed: "Waiting for Amazon", amazon_replied: "Amazon replied", answered: "Answered - waiting for Amazon", paid: "Paid", denied_final: "Denied - needs a new argument", needs_argument: "Denied - needs a new argument", credited: "Units credited to us" }; // B-2750; B-2826 // B-2750
  var OUTCOME = { filed: "Filed", unclear: "Submitted - case ID not read", stopped: "Stopped", ineligible: "Amazon says not eligible yet", tested: "Test form read", refused: "Not filed" }; // B-2779 review: + refused (a shipment claim waiting on the unmeasured page)

  function el(tag, cls, text) { return U.el(tag, cls, text); }
  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function money(n) {
    var v = Number(n);
    if (n == null || !isFinite(v)) return "$?";
    var a = Math.abs(v);
    return (v < 0 ? "-$" : "$") + (a < 100 ? a.toFixed(2) : group(Math.round(a)));
  }
  function when(ms) { try { return new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } }
  function dayShow(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); return m ? (+m[2]) + "/" + (+m[3]) : ""; }
  function chicagoToday() { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); } catch (e) { return ""; } }
  // days from today (the phone's own Central day) to a YYYY-MM-DD; null when none
  function daysTo(d) {
    var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chicagoToday());
    if (!a || !b) return null;
    return Math.round((Date.UTC(+a[1], +a[2] - 1, +a[3]) - Date.UTC(+b[1], +b[2] - 1, +b[3])) / 86400000);
  }
  function tick(v) { return v === 1 ? "✓" : v === 0 ? "✗" : "?"; }

  // ---- the band --------------------------------------------------------------------------------------------------------------------------------
  function tile(label, value, sub, cls) {
    var t = el("div", "rb-tile" + (cls ? " " + cls : ""));
    t.appendChild(el("span", "rb-tile-l", label));
    t.appendChild(el("b", "rb-tile-v", value));
    if (sub) t.appendChild(el("span", "rb-tile-s", sub));
    return t;
  }
  function band(b) {
    var g = el("div", "rb-band");
    g.setAttribute("aria-label", "Reimbursement summary");
    var rm = b.recovered.month, ry = b.recovered.year;
    g.appendChild(tile("Recovered", money((rm.auto || 0) + (rm.shopper || 0)), "this month · " + money((ry.auto || 0) + (ry.shopper || 0)) + " this year · Amazon alone " + money(ry.auto || 0) + ", Shopper " + money(ry.shopper || 0)));
    g.appendChild(tile("Owed & claimable", money(b.owed.value), b.owed.count + " claim" + (b.owed.count === 1 ? "" : "s") + (b.owed.unpriced ? " · " + b.owed.unpriced + " without a cost" : ""), "rb-tile-good"));
    if (b.paperwork && b.paperwork.count) g.appendChild(tile("Paperwork to collect", money(b.paperwork.value), b.paperwork.count + " claim" + (b.paperwork.count === 1 ? "" : "s") + " over $50 - no order on file", "rb-tile-red")); // B-2758
    g.appendChild(tile("Waiting for window", money(b.waiting.value), b.waiting.count + " claim" + (b.waiting.count === 1 ? "" : "s")));
    g.appendChild(tile("Filed / open", money(b.filed.value), b.filed.count + " claim" + (b.filed.count === 1 ? "" : "s")));
    g.appendChild(tile("Denied", money(b.denied.value), b.denied.count + " claim" + (b.denied.count === 1 ? "" : "s")));
    g.appendChild(tile("Expiring in 14 days", money(b.expiring.value), b.expiring.count + " claim" + (b.expiring.count === 1 ? "" : "s"), b.expiring.count ? "rb-tile-red" : ""));
    g.appendChild(tile("Lost to deadline", money(b.lost.value), "this year · " + b.lost.count + " claim" + (b.lost.count === 1 ? "" : "s"), b.lost.count ? "rb-tile-red" : ""));
    var cb = b.cases; // B-2750: success rate + dollars (report-confirmed only)
    if (cb) {
      g.appendChild(tile("Claims paid", cb.filed ? cb.paid + " of " + cb.filed : "none filed yet", cb.rate == null ? "the success rate shows once a claim is filed" : cb.rate + "% of filed claims paid", cb.rate != null && cb.rate >= 50 ? "rb-tile-good" : ""));
      g.appendChild(tile("Recovered of claimed", money(cb.recovered) + " of " + money(cb.claimed), cb.dollarRate == null ? "report-confirmed money only" : cb.dollarRate + "% of the dollars claimed"));
    }
    g.appendChild(tile("What GETIDA would have charged", money(b.getida.value), "25% of the " + money(b.getida.of) + " Shopper's own claims recovered this year"));
    if (V2) urgentFirst(g);
    return g;
  }
  // B-2977 (V2): what has a deadline or waits on someone comes first, what is already settled after it
  var BAND_FIRST = ["Expiring in 14 days", "Owed & claimable", "Paperwork to collect", "Filed / open", "Waiting for window", "Denied", "Lost to deadline"];
  function urgentFirst(g) {
    function place(t) { var i = BAND_FIRST.indexOf(t.firstChild.textContent); return i < 0 ? BAND_FIRST.length : i; }
    Array.prototype.slice.call(g.children).sort(function (a, b) { return place(a) - place(b); }).forEach(function (t) { g.appendChild(t); });
  }
  // monthly recovered $: Amazon auto-paid (grey-blue) vs Shopper's claims (green) - a table-labelled SVG
  function chart(rows) {
    var max = 0;
    rows.forEach(function (r) { max = Math.max(max, (r.auto || 0) + (r.shopper || 0)); });
    var wrap = el("div", "rb-chart");
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", "Recovered dollars per month: " + rows.map(function (r) { return r.label + " " + money((r.auto || 0) + (r.shopper || 0)); }).join(", "));
    if (!max) { wrap.appendChild(el("p", "muted small", "No reimbursements in the last 9 months yet.")); return wrap; }
    var NS = "http://www.w3.org/2000/svg";
    var svg = doc.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 300 96");
    svg.setAttribute("class", "rb-svg");
    var bw = 22, gap = 11, base = 76, top = 8;
    rows.forEach(function (r, i) {
      var x = 6 + i * (bw + gap), h1 = Math.round(((r.auto || 0) / max) * (base - top)), h2 = Math.round(((r.shopper || 0) / max) * (base - top));
      var a = doc.createElementNS(NS, "rect"); a.setAttribute("x", x); a.setAttribute("y", base - h1); a.setAttribute("width", bw); a.setAttribute("height", h1); a.setAttribute("class", "rb-bar-auto"); svg.appendChild(a);
      var s = doc.createElementNS(NS, "rect"); s.setAttribute("x", x); s.setAttribute("y", base - h1 - h2); s.setAttribute("width", bw); s.setAttribute("height", h2); s.setAttribute("class", "rb-bar-shop"); svg.appendChild(s);
      var t = doc.createElementNS(NS, "text"); t.setAttribute("x", x + bw / 2); t.setAttribute("y", 90); t.setAttribute("text-anchor", "middle"); t.setAttribute("class", "rb-axis"); t.textContent = r.label; svg.appendChild(t);
    });
    wrap.appendChild(svg);
    var lg = el("p", "rb-legend small");
    lg.appendChild(el("span", "rb-key rb-key-auto", "Amazon paid on its own"));
    lg.appendChild(el("span", "rb-key rb-key-shop", "Shopper's claims"));
    wrap.appendChild(lg);
    return wrap;
  }

  // ---- a claim row -----------------------------------------------------------------------------------------------------------------------------
  function dueChip(r) {
    var d = r.closes ? daysTo(r.closes) : null;
    if (r.status === "paid" || r.status === "dismissed" || d == null) return null;
    var cls = d < 0 ? "rb-chip rb-chip-red" : d <= 14 ? "rb-chip rb-chip-red" : "rb-chip";
    return el("span", cls, d < 0 ? "deadline passed " + dayShow(r.closes) : d === 0 ? "closes today" : "closes in " + d + " d (" + dayShow(r.closes) + ")");
  }
  function card(r) {
    var c = el("div", "rb-card rb-st-" + r.status);
    c.setAttribute("data-id", r.id);
    var top = el("button", "rb-top");
    top.type = "button";
    top.setAttribute("aria-expanded", openId === r.id ? "true" : "false");
    var l1 = el("span", "rb-l1");
    l1.appendChild(el("span", "rb-kind", r.kindWords));
    l1.appendChild(el("b", "rb-val", (r.value == null ? (r.partValue ? "≥ " + money(r.partValue) : "$ unknown") : money(r.value)) + (r.short && r.short.units ? " claimed (" + r.short.units + " short)" : ""))); // B-2897
    top.appendChild(l1);
    top.appendChild(el("span", "rb-title", r.title));
    top.appendChild(el("span", "rb-ref", (r.ref || "") + " · " + r.units + " unit" + (r.units === 1 ? "" : "s")));
    if (r.amazon) top.appendChild(el("span", "rb-amazon muted small", r.amazon.text)); // B-2783: Amazon's own numbers
    var chips = el("span", "rb-chips");
    var due = dueChip(r);
    if (r.urgent && due) chips.appendChild(el("span", "rb-chip rb-chip-red rb-urgent", "Urgent")); // B-2781
    if (due) chips.appendChild(due);
    if (r.proof === "amazon") chips.appendChild(el("span", "rb-chip rb-ck-ok rb-ck-amazon", "Amazon's records")); // B-2910 Part 0: the proof is Amazon's own reports - nothing to tick
    else if (r.checklist) {
      ["Ownership", "Delivery", "Name bridge"].forEach(function (n, i) {
        var v = r.checklist[i];
        chips.appendChild(el("span", "rb-chip rb-ck-" + (v === 1 ? "ok" : v === 0 ? "no" : "na"), tick(v) + " " + n));
      });
    }
    top.appendChild(chips);
    if ((r.status === "ready" || r.status === "needs_evidence") && r.fileable === false && !r.lapsed) top.appendChild(el("span", "rb-nofile muted small", handWords(r))); // B-2769; B-2836: Zach files it by hand (the open card shows how)
    if (r.note && (r.status === "ready" || r.status === "needs_evidence" || r.status === "skipped_small")) top.appendChild(el("span", "rb-kindnote muted small", r.note)); // B-2769
    if (r.leftAlone && !(r.case && r.case.did)) top.appendChild(el("span", "rb-kindnote muted small", r.reason)); // B-2943
    var cs = r.case; // B-2750: Amazon's last reply + what Shopper did, one line each, under the title
    if (cs) {
      var cl = el("span", "rb-case");
      cl.appendChild(el("span", "rb-chip rb-case-" + cs.state, CASE_STATE[cs.state] || cs.state));
      if (cs.reply && cs.reply.line) cl.appendChild(el("span", "rb-case-line", "Amazon: " + cs.reply.line));
      if (cs.did) cl.appendChild(el("span", "rb-case-line rb-case-did", "Shopper: " + cs.did));
      if (cs.why) cl.appendChild(el("span", "rb-case-line rb-case-why", cs.why)); // B-2826: Amazon's reason in plain words
      if (cs.kind === "denied" && !cs.stuck && cs.state === "amazon_replied") cl.appendChild(el("span", "rb-case-line rb-case-round", "Denied - round " + Math.max(1, cs.round) + (cs.nextTry ? ", next try " + dayShow(cs.nextTry) : "") + (cs.next ? ": " + cs.next : ""))); // B-2826
      else if (cs.round) cl.appendChild(el("span", "rb-case-line rb-case-round", cs.nextTry ? "Round " + cs.round + " - next try " + dayShow(cs.nextTry) : "Round " + cs.round)); // B-2782
      top.appendChild(cl);
    }
    top.addEventListener("click", function () { openId = openId === r.id ? "" : r.id; drawnKey = ""; draw(); });
    c.appendChild(top);
    if (openId === r.id) {
      var d = el("div", "rb-detail");
      d.appendChild(el("p", "rb-reason", r.reason || ""));
      if (r.amazon && r.amazon.at) d.appendChild(el("p", "muted small", "Amazon's reconcile numbers read " + when(r.amazon.at) + (r.amazon.eligible === false ? " - Amazon says not eligible yet" + (r.amazon.wait ? " (about " + r.amazon.wait + " more day" + (r.amazon.wait === 1 ? "" : "s") + ")" : "") : "") + "."));
      (r.amazon && r.amazon.lines || []).forEach(function (t) { d.appendChild(el("p", "muted small rb-amazon-line", t)); });
      if (r.amazonCaseId) d.appendChild(el("p", "muted small", "Amazon already has case " + r.amazonCaseId + " open for this shipment."));
      if (r.opens && r.status === "waiting") d.appendChild(el("p", "muted small", "Window opens " + dayShow(r.opens) + "."));
      (r.missing || []).forEach(function (m) { d.appendChild(el("p", "rb-missing small", "Missing: " + m.what + (m.where ? " - get it at " + m.where : ""))); });
      if (r.paid) d.appendChild(el("p", "muted small", "Amazon paid " + r.paid.units + " unit(s)" + (r.paid.amount ? " (" + money(r.paid.amount) + ")" : "") + (r.paid.at ? " on " + dayShow(r.paid.at) : "") + "."));
      paperworkLines(d, r); // B-2758
      proofLines(d, r);
      arriveRow(d, r); // B-2854
      handBlock(d, r); // B-2836
      fileRow(d, r); // B-2749
      if (r.status === "ready" || r.status === "needs_evidence" || r.status === "waiting" || r.status === "paperwork_needed" || r.status === "skipped_no_paperwork" || r.status === "skipped_small") {
        var sel = el("select", "rb-reason-pick");
        REASONS.forEach(function (x) { var o = el("option", "", x); o.value = x; sel.appendChild(o); });
        sel.setAttribute("aria-label", "Why it is not a claim");
        var nb = el("button", "mini-btn rb-notclaim", "Not a claim");
        nb.type = "button";
        nb.addEventListener("click", function () {
          U.send("reimbNotClaim", { id: r.id, reason: sel.value }, nb).then(function (res) { U.say(res, "Marked Not a claim - it leaves the list after Main saves it"); });
        });
        var row = el("div", "rb-actions");
        row.appendChild(sel); row.appendChild(nb);
        d.appendChild(row);
      }
      c.appendChild(d);
    }
    return c;
  }
  // ---- B-2758: paperwork to collect (the files themselves are added on the laptop page - the Optiplex keeps them) ----------------------------------------
  function paperworkLines(d, r) {
    var pw = r.paperwork;
    if (!pw) return;
    (pw.lines || []).forEach(function (l) { d.appendChild(el("p", "small rb-pw-line", (l.units || "") + " x " + (l.title || l.sku || "") + [l.asin && " ASIN " + l.asin, l.fnsku && " FNSKU " + l.fnsku].filter(Boolean).join(" ·"))); });
    d.appendChild(el("p", "small rb-pw-line", "Likely store: " + ((pw.stores || []).join(" / ") || "not in the Source Database") + (pw.from && pw.to ? ". Search " + dayShow(pw.from) + " to " + dayShow(pw.to) + "." : "")));
    if (r.status === "paperwork_needed") d.appendChild(el("p", "muted small", "Add the receipt files on the laptop page (Add receipt files) - the files are kept on the Optiplex."));
  }
  // Zach 12/11: the three proofs per order - the store's printable receipt, the order e-mail, the delivery confirmation (the files stay on Main)
  function proofLines(d, r) {
    if (r.packet && r.packet.orders) d.appendChild(el("p", "small rb-packet-line", "Packet: " + r.packet.pages + " page" + (r.packet.pages === 1 ? "" : "s") + ", " + r.packet.orders + " order" + (r.packet.orders === 1 ? "" : "s") + (r.packet.parts > 1 ? " in " + r.packet.parts + " parts" : ""))); // B-2788: no download here - the files stay on Main
    (r.proofs || []).forEach(function (p) {
      var yn = function (v) { return v === 1 ? "yes" : v === 0 ? "not yet" : "n/a"; };
      d.appendChild(el("p", "small rb-proof-line", (p.store || "Store") + " " + p.order + " - receipt: " + yn(p.receipt) + " · e-mail: " + yn(p.email) + " · delivery: " + yn(p.delivery) + (p.hand ? " · checked by hand" : "")));
    });
  }
  // B-2854: no e-mail of the store says how many arrived - one button per order, his word ("All 8 arrived"); Main keeps it and rebuilds the claim
  function arriveRow(d, r) {
    (r.arrive || []).forEach(function (a) {
      var row = el("div", "rb-actions rb-arrive-row");
      row.appendChild(el("p", "small rb-arrive-line", "The " + (a.store || "store") + " e-mail does not say how many of order " + a.order + " arrived." + (a.sheet ? " Your order sheet says " + a.n + "." : "")));
      var b = el("button", "mini-btn rb-arrive", "All " + a.n + " arrived");
      b.type = "button";
      b.addEventListener("click", function () {
        U.send("reimbArrived", { id: r.id, order: a.order }, b).then(function (res) { U.say(res, "Saved - Main adds it to the claim. Nothing is filed by this alone."); });
      });
      row.appendChild(b);
      d.appendChild(row);
    });
  }
  function receiptsLine(d) {
    var rc = d.receipts, pw = d.paperwork;
    if (!rc) return null;
    var bits = ["Receipts: " + rc.saved + " of " + rc.total + " saved as files."];
    if (pw) bits.push(pw.tabOk ? "The Paperwork to collect tab holds " + pw.rows + " row" + (pw.rows === 1 ? "" : "s") + "." : "The Paperwork to collect tab was not written" + (pw.tabWhy ? ": " + pw.tabWhy : "") + ".");
    return el("p", "muted small rb-receipts-line", bits.join(" "));
  }
  // ---- B-2749: filing ------------------------------------------------------------------------------------------------------------------------
  function fileOn() { var f = data && data.file; if (want != null && Date.now() - wantAt < 120000) return want; return !!(f && f.on === true); } // B-2854 review: not known = off
  function fileRow(d, r) {
    if (r.status !== "ready" && r.status !== "needs_evidence") return;
    if (r.leftAlone) return; // B-2943
    if (r.fileable === false) return; // B-2836: a kind Shopper does not file - no File now or form buttons (handBlock shows how to file it by hand)
    var row = el("div", "rb-actions rb-file-row");
    if (r.status === "ready") {
      var fb = el("button", "primary-btn mini-btn rb-file-now", "File now");
      fb.type = "button";
      fb.disabled = !fileOn();
      if (!fileOn()) fb.title = "Turn on File claims automatically first";
      fb.addEventListener("click", function () {
        U.confirmSend("File this claim with Amazon now? Main checks everything again first.", "reimbFileNow", { id: r.id }, fb, "Sent - Main files it after every check. You get a push if it stops.");
      });
      row.appendChild(fb);
    }
    var tb = el("button", "mini-btn rb-file-test", "Test form");
    tb.type = "button";
    tb.addEventListener("click", function () {
      U.send("reimbFileTest", { id: r.id }, tb).then(function (res) { U.say(res, "Sent - Main opens the form, reads it and files nothing."); });
    });
    row.appendChild(tb);
    d.appendChild(row);
  }
  // ---- B-2836: File by hand - a kind Shopper does not file. The measured tool, the ID it asks for, the proof packet (downloaded on the main computer) and "Mark filed"
  // (reimbHandFiled { id, caseId } - the case ID now or later). Main notes it and follows the case; Shopper never writes on that case. Nothing here goes to Amazon.
  var HAND_WORDS = "Shopper does not file this kind. You file it; Shopper follows the case.";
  // B-2933: a "paid too little" claim is filed by Shopper itself (switch on) - never "does not file this kind" for it (Zach would file it too); a claim the form can't take says why
  var DISPUTE_ON = "Shopper files this itself on Amazon's re-evaluation form. While it waits, File by hand + Mark filed stops Shopper filing it.";
  var DISPUTE_OFF = "Shopper files this kind itself on Amazon's re-evaluation form, but File claims automatically is off. File it by hand and press Mark filed, or turn the switch on.";
  function handWords(r) {
    var H = (data && data.hand) || {};
    if (r && r.autoFile) return fileOn() ? (H.disputeOn || DISPUTE_ON) : (H.disputeOff || DISPUTE_OFF);
    if (r && r.cantWhy) return "Shopper can't file this one on Amazon's form (" + String(r.cantWhy).replace(/[.\s]+$/, "") + "). You file it; Shopper follows the case.";
    return H.words || HAND_WORDS;
  }
  function copyId(text, btn, label) {
    function said(ok) { btn.textContent = ok ? "Copied" : "Select it and copy"; setTimeout(function () { btn.textContent = label || "Copy"; }, 1600); }
    function fallback() {
      var ok = false;
      try { var ta = el("textarea", "rb-copy-tmp"); ta.value = text; ta.setAttribute("readonly", ""); doc.body.appendChild(ta); ta.select(); ok = doc.execCommand("copy"); ta.remove(); } catch (e) { ok = false; }
      said(ok);
    }
    try { if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) { root.navigator.clipboard.writeText(text).then(function () { said(true); }, fallback); return; } } catch (e) { /* the fallback below */ }
    fallback();
  }
  function handBlock(d, r) {
    if (r.fileable !== false || r.leftAlone) return; // B-2943
    var open = (r.status === "ready" || r.status === "needs_evidence") && !r.lapsed;
    var later = r.status === "filed" && r.handFiled === true && !r.caseId; // filed by hand, the case ID comes now
    if (!open && !later) return;
    var H = (data && data.hand) || {};
    var path = (H.paths || {})[r.kind] || null;
    var box = el("div", "rb-hand");
    box.setAttribute("data-hand", r.kind);
    box.appendChild(el("p", "rb-hand-h", "File by hand"));
    if (open) {
      box.appendChild(el("p", "small rb-hand-words", handWords(r)));
      if (r.condUnknown) box.appendChild(el("p", "small rb-missing rb-hand-cond", H.cond || "First check Item condition on the portal row - no dispute for an unsellable unit"));
      if (r.portal) box.appendChild(el("p", "muted small rb-hand-portal", "Amazon's portal shows " + r.portal.eligible + " unit" + (r.portal.eligible === 1 ? "" : "s") + " open to claim for this product" + (r.portal.at ? " (read " + when(r.portal.at) + ")" : "") + "."));
      if (path) {
        var lp = el("div", "rb-actions rb-hand-tool");
        var a = el("a", "mini-btn rb-hand-link", path.link);
        a.href = path.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        lp.appendChild(a);
        if (path.warn) lp.appendChild(el("span", "small rb-hand-warn", path.warn));
        box.appendChild(lp);
      }
      if (r.handId) {
        var ip = el("div", "rb-actions rb-hand-id");
        ip.appendChild(el("span", "small", ((path && path.idLabel) || "ID") + ":"));
        ip.appendChild(el("b", "rb-hand-idv", r.handId));
        var cb = el("button", "mini-btn rb-hand-copy", "Copy");
        cb.type = "button";
        cb.addEventListener("click", function () { copyId(r.handId, cb); });
        ip.appendChild(cb);
        box.appendChild(ip);
      }
      if (r.handText) { // B-2910 Part 0: no packet - the case text, pasted in Seller Central (Get help > Contact us)
        var tp = el("div", "rb-actions rb-hand-case-text");
        tp.appendChild(el("span", "small", "Case text - Get help > Contact us, then paste it."));
        var tb = el("button", "mini-btn rb-hand-copy-text", "Copy case text");
        tb.type = "button";
        tb.addEventListener("click", function () { copyId(r.handText, tb, "Copy case text"); });
        tp.appendChild(tb);
        box.appendChild(tp);
      } else if (r.proof === "amazon") box.appendChild(el("p", "small rb-hand-case-text", "Case text on the laptop page (Money > Reimbursements) - Get help > Contact us, then paste it."));
      else box.appendChild(el("p", "small rb-hand-packet", (H.packet || "Attach the proof packet") + (r.packet && r.packet.pages ? " (" + r.packet.pages + " page" + (r.packet.pages === 1 ? "" : "s") + ")" : "") + " - " + (r.packet ? "download it on the main computer (Money > Reimbursements > Open pack > Download packet)." : "none built yet (it is built once the receipts are saved).")));
    } else box.appendChild(el("p", "small rb-hand-words", "Filed by hand - add the case ID when Amazon gives one. Shopper follows the case and never writes on it."));
    var mp = el("div", "rb-actions rb-hand-mark");
    var inp = el("input", "rb-hand-case");
    inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.maxLength = 12; inp.placeholder = "Case ID";
    inp.setAttribute("aria-label", "Amazon's case ID (9 to 12 digits)");
    var mb = el("button", "primary-btn mini-btn rb-hand-filed", open ? "Mark filed" : "Save case ID");
    mb.type = "button";
    var msg = el("p", "muted small rb-hand-msg", open ? "No case ID yet? Leave it empty and add it later." : "");
    mb.addEventListener("click", function () {
      var v = String(inp.value || "").trim();
      if (v && !/^\d{9,12}$/.test(v)) { msg.className = "small rb-missing rb-hand-msg"; msg.textContent = "A case ID is 9 to 12 digits - nothing saved."; return; }
      if (!open && !v) { msg.className = "small rb-missing rb-hand-msg"; msg.textContent = "Type the case ID - nothing saved."; return; }
      U.send("reimbHandFiled", { id: r.id, caseId: v }, mb).then(function (res) { U.say(res, "Sent - Main marks it filed by hand. Shopper follows the case and never writes on it."); });
    });
    mp.appendChild(inp); mp.appendChild(mb);
    box.appendChild(mp);
    box.appendChild(msg);
    d.appendChild(box);
  }
  async function setFile(on, box) {
    want = on; wantAt = Date.now();
    var saved = false;
    try { var V = root.ShopperSettingsView; if (V && V.writeValue) saved = !!(await V.writeValue(FILE_KEY, on)); } catch (e) { saved = false; }
    var r = await U.send("reimbFileToggle", { on: on }, box);
    if (!saved && !r.ok) { want = null; U.toast("Not saved - " + (r.reason || "the phone could not reach Shopper") + ". Try again.", true); }
    else U.toast(on ? "Filing on - the computers take it within a minute." : "Filing off - nothing is filed.", false);
    drawnKey = ""; draw();
  }
  var swapsNow = []; // B-2912: the repeat-swap pairs of the last drawn data
  function fileLine(f) {
    var wrap = el("div", "rb-file");
    var lab = el("label", "rb-file-switch");
    var box = doc.createElement("input");
    box.type = "checkbox"; box.setAttribute("role", "switch"); box.checked = fileOn(); box.className = "rb-file-auto";
    box.addEventListener("change", function () { setFile(!!box.checked, null); });
    lab.appendChild(box);
    lab.appendChild(el("span", "", "File claims automatically"));
    wrap.appendChild(lab);
    var bits = [];
    if (!fileOn()) bits.push("Off - nothing is filed.");
    else if (f) {
      bits.push(f.today + " of " + f.cap + " filed today.");
      if (f.pause) bits.push("Automatic filing paused until " + when(f.pause.until) + " after a stop.");
      else if (!f.canNow && f.why) bits.push("Next filing" + (f.nextAt ? " from " + when(f.nextAt) : "") + ": " + f.why + ".");
    }
    if (f && f.running) bits.push(f.running.test ? "Testing a form now." : "Filing now.");
    if (f && f.last) bits.push("Last: " + (f.last.outcome === "filed" ? "Filed - case " + f.last.caseId : (OUTCOME[f.last.outcome] || f.last.outcome) + " - " + f.last.why) + (f.last.test ? " (Test form)" : "") + ", " + when(f.last.at) + ".");
    wrap.appendChild(el("p", "muted small rb-file-line", bits.join(" ")));
    var sw = swapsNow && swapsNow.length ? swapsNow : []; // B-2912: the repeat-swap card, next to the "filed today" line
    for (var i = 0; i < sw.length; i++) wrap.appendChild(el("p", "small rb-swap-card", sw[i].words));
    return wrap;
  }
  // B-2750: when the cases were last read, how, whether the Support API role is on
  function casesLine(c) {
    var bits = [];
    if (c.running) bits.push("Main is reading them now.");
    else if (c.at) bits.push((c.via === "api" || c.via === "page" ? "Last read " + when(c.at) + " via " + (c.via === "api" ? "the Support API" : "the Case Log page") : "Last try " + when(c.at) + " - failed") + (c.read ? ", " + c.read + " case" + (c.read === 1 ? "" : "s") : "") + (c.acted ? ", " + c.acted + " answered" : "") + ".");
    else bits.push("Not read yet - Main reads them every 4 hours.");
    bits.push(c.role === "yes" ? "Support API role on." : c.role === "no" ? "Support API role not on yet - reading the Case Log page." : "");
    if (c.dayOne) bits.push("First read: " + c.dayOne.read + " cases, " + c.dayOne.matched + " matched.");
    (c.holds || []).forEach(function (h) { bits.push("Case " + h.caseId + " (" + h.ref + ") waits until " + when(h.until) + " - " + h.words + "."); }); // B-2941
    if (c.pause) bits.push("Off Seller Central's pages until " + when(c.pause.until) + ".");
    if (c.error && !c.running) bits.push("Problem: " + c.error);
    return el("p", "muted small rb-cases-line", "Cases: " + bits.filter(Boolean).join(" "));
  }
  function sortChips(shown, more) { // B-2903: Priority / Value / Units / Deadline above the Ready cards (screen only)
    var bar = el("div", "rb-sort");
    bar.setAttribute("data-rb-sort", "ready");
    SORT.CHOICES.forEach(function (c) {
      var on = readySort.by === c.by;
      var b = el("button", "mini-btn rb-sort-b" + (on ? " rb-sort-on" : ""), c.label + (on && (c.by !== "priority" || readySort.dir === -1) ? (readySort.dir === -1 ? " ↑" : " ↓") : ""));
      b.type = "button";
      b.setAttribute("data-sort", c.by);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.addEventListener("click", function () {
        readySort = SORT.press(readySort, c.by);
        try { root.localStorage.setItem(SORT.KEY, JSON.stringify(readySort)); } catch (e) { /* the choice just is not kept */ }
        draw(); // the draw memo (drawnKey) holds the sort choice, so this redraws
      });
      bar.appendChild(b);
    });
    if (more > 0) bar.appendChild(el("p", "muted small rb-sort-note", "sorted within these " + shown + " - the rest on the laptop page"));
    return bar;
  }
  function fold(key, title, rows, more) {
    var s = el("div", "section dash-sec rb-sec");
    s.setAttribute("data-rb", FOLD_KEY[key]);
    s.appendChild(el("h3", "", title));
    if (key === "ready" && SORT && rows.length) { s.appendChild(sortChips(rows.length, more)); rows = SORT.sortRows(rows, readySort.by, readySort.dir); }
    var lines = el("div", "lines rb-lines");
    if (!rows.length) lines.appendChild(el("p", "muted small", "Nothing here."));
    rows.forEach(function (r) { lines.appendChild(card(r)); });
    if (more > 0) lines.appendChild(el("p", "muted small", "and " + more + " more (on the laptop page)"));
    s.appendChild(lines);
    return s;
  }

  // ---- the pane --------------------------------------------------------------------------------------------------------------------------------
  function statusLine(d) {
    var run = d.run || {};
    if (run.state === "running") return "Running: " + (run.step || "starting") + (run.total ? " (" + (run.done || 0) + " of " + run.total + ")" : "");
    if (run.state === "error") return (run.error || "The last run failed") + "";
    return d.builtAt ? "As of " + when(d.builtAt) : "Not run yet";
  }
  function draw() {
    var key = JSON.stringify([data, openId, want, readySort]); // B-2903: the sort choice is part of what is drawn
    if (key === drawnKey) return;
    drawnKey = key;
    pane.textContent = "";
    var head = el("div", "rb-head");
    var rn = el("button", "primary-btn mini-btn rb-run", "Run now");
    rn.type = "button";
    rn.addEventListener("click", function () {
      U.send("reimbRunNow", {}, rn).then(function (r) { U.say(r, "Started - Main is reading Amazon. It shows here as it goes."); });
    });
    head.appendChild(rn);
    var ck = el("button", "mini-btn rb-cases-btn", data && data.cases && data.cases.running ? "Checking..." : "Check cases"); // B-2750
    ck.type = "button";
    ck.disabled = !data || !data.has || !!(data.cases && data.cases.running);
    ck.addEventListener("click", function () {
      U.send("reimbCasesCheck", {}, ck).then(function (r) { U.say(r, "Started - Main is reading the filed cases. It answers each at most once, and only with File claims automatically on."); });
    });
    head.appendChild(ck);
    var gr = el("button", "mini-btn rb-receipts-btn", "Get receipts"); // B-2758: Main looks up the missing receipt files (Gmail + the Walmart page)
    gr.type = "button";
    gr.disabled = !data || !data.has;
    gr.addEventListener("click", function () {
      U.send("reimbGetReceipts", {}, gr).then(function (r) { U.say(r, "Started - Main is getting the receipts. The count updates as it saves them."); });
    });
    head.appendChild(gr);
    var st = el("p", "muted small rb-status" + (data && data.run && data.run.state === "error" ? " rb-error" : ""), !data ? "Not read yet - press Run now (Main reads Amazon; the first time takes several minutes)." : !data.has ? "Not run yet - Main fills this in on its own after the update, or press Run now." : statusLine(data));
    head.appendChild(st);
    pane.appendChild(head);
    swapsNow = data && data.cases && Array.isArray(data.cases.swaps) ? data.cases.swaps : []; // B-2912
    if (data) pane.appendChild(fileLine(data.file || null)); // B-2749
    if (data && data.has && data.cases) pane.appendChild(casesLine(data.cases)); // B-2750
    if (data && data.has && data.receipts) pane.appendChild(receiptsLine(data)); // B-2758
    if (root.ShopperReimbCostLine) pane.appendChild(root.ShopperReimbCostLine(data && data.cost ? data.cost : null)); // B-2751: Amazon's cost line (remote/reimb-cost-view.js)
    if (root.ShopperReimbLook && data && data.look) pane.appendChild(root.ShopperReimbLook(data.look)); // B-2841: the second look at rows left out for the match (remote/reimb-look-view.js)
    if (!data || !data.has) return;
    if (data.run && data.run.state === "running") {
      var pr = el("div", "rb-progress");
      pr.setAttribute("role", "progressbar");
      pr.setAttribute("aria-valuemin", "0"); pr.setAttribute("aria-valuemax", String(data.run.total || 9)); pr.setAttribute("aria-valuenow", String(data.run.done || 0));
      var fill = el("span", "rb-progress-fill");
      fill.style.width = Math.min(100, Math.round(((data.run.done || 0) / (data.run.total || 9)) * 100)) + "%";
      pr.appendChild(fill);
      pane.appendChild(pr);
      if (data.run.log && data.run.log.length) pane.appendChild(el("p", "muted small", data.run.log[data.run.log.length - 1]));
    }
    Object.keys(data.sources || {}).forEach(function (k) {
      var s = data.sources[k];
      var label = k === "defects" ? "Amazon's reimbursement page" : k === "fees" ? "Amazon's fee preview (sizes and fees)" : k; // B-2836 review: plain words for the portal read
      if (s && s.error && s.stale && s.stale.at) pane.appendChild(el("p", "rb-source-err small", label + ": Amazon could not build the report - using the copy from " + new Date(s.stale.at).toLocaleDateString() + "; Run now tries again")); // B-2770
      else if (s && s.error) pane.appendChild(el("p", "rb-source-err small", "Could not read " + label + ": " + s.error + (s.fix ? " Fix: " + s.fix : "")));
    });
    pane.appendChild(band(data.band));
    pane.appendChild(chart(data.chart || []));
    SECTIONS.forEach(function (sx) { pane.appendChild(fold(sx[0], sx[1], (data.sections && data.sections[sx[0]]) || [], data.more ? data.more[sx[0]] : 0)); });
    if (V2) [".rb-cost", ".rb-chart"].forEach(function (q) { var n = pane.querySelector(":scope > " + q); if (n) pane.appendChild(n); }); // B-2977: the claims first, Amazon's cost and the chart after them
    if (data.unknownReasons && data.unknownReasons.length) pane.appendChild(el("p", "muted small", "Amazon reason codes Shopper does not know yet (listed, not guessed): " + data.unknownReasons.map(function (u) { return u.reason + " x" + u.rows; }).join(", ")));
  }

  root.ShopperReimbRedraw = function () { drawnKey = ""; draw(); }; // B-2751
  P.register("reimb", {
    pane: pane,
    shown: function () { drawnKey = ""; draw(); },
    left: function () { openId = ""; },
    render: function (p) {
      data = p && p.reimb && typeof p.reimb === "object" ? p.reimb : null;
      draw();
    }
  });
})(self);
