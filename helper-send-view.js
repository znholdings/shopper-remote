// remote/helper-send-view.js - B-2852 (Part F + H on the phone): the Pipeline tab's "Prep Helper" tile and "Send to Prep Helper".
//   - the tile (third, always shown): the figure, "No batches out" / "N batches out", one badge per batch out in its colour (inventory.helperBatches from
//     lib/remote-inventory.js), "updating..." when the badges and the figure do not add up;
//   - the House list: a tick on every product that has a whole unit in the House, a bar (N selected - Select all - Clear - Send to Prep Helper);
//   - the dialog (a full-width sheet): "Send to" a new batch or a batch that is out, a line per ticked product (short name in bold, the title small, the House count,
//     a quantity that starts at the whole House count, the prep words or a "No prep on file" pill, Edit prep), the totals, Send / Cancel.
// It runs the SAME commands as the Prep Helper page (helperSend for a new batch, helperAdd for a batch that is out, helperPrepSet for Edit prep -> the laptop's own
// handlers), with the words and arithmetic of lib/helper-send-model.js through ShopperHelperLib (remote/helper-lib.js, read at call time - a missing function turns
// the Send button off, it never throws). Rules kept (the Prep Helper page keeps the same): ONE form id per dialog (batchId / addId) reused on every retry; a PENDING
// answer is a SAVED press and is never sent again; no answer = quantities and target stay as sent, the same ids go again; a value that cannot be read is never guessed.
// Classic script, DOM API only, textContent for every string.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  if (!P || !doc) return;
  var U = P.ui;
  var NEEDED = ["makeForm", "dialogLines", "startTyped", "targetChoices", "dialogTotals", "totalsText", "buildMessage", "classify", "lineName", "pickUnits", "pickMax", "unitsText", "moneyText", "dayText", "pendingText"];

  var data = null; // pages.helper (null = not sent yet)
  var ships = {}; // ASIN -> units in a ScanPower batch not shipped yet
  var picked = new Set(); // the ticked ASINs (upper case)
  var dlg = null; // the open dialog, if any

  function lib() { return root.ShopperHelperLib || null; }
  function missing() { var L = lib(); if (!L) return NEEDED.slice(); return NEEDED.filter(function (n) { return typeof L[n] !== "function"; }); }
  function ready() { return !missing().length; }
  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, text) { return U.el(tag, cls, text); }
  function up(s) { return String(s == null ? "" : s).trim().toUpperCase(); }

  // ---- data in ---------------------------------------------------------------------------------------------------------------------
  function render(p) {
    var d = U.pageData(p, "helper");
    var sh = U.pageData(p, "helperShipments");
    data = d;
    ships = sh && sh.byAsin ? sh.byAsin : {};
    if (dlg) dlg.refresh();
    paintDrafts();
    repaintStars();
  }
  P.register("helperpick", { render: render });

  // ---- B-2957: the star (computed on the computer), its choices, and Suggest a batch ----------------------------------------------------
  function sug() {
    var p = root.lastPayload || (typeof lastPayload !== "undefined" ? lastPayload : null); // eslint-disable-line no-undef
    var d = (p && U.pageData(p, "helper")) || data;
    return d && d.sug && d.sug.ok ? d.sug : null;
  }
  var mine = {}; // ASIN -> the answer just pressed here, until the computer's next publish says the same
  function answerOf(a) { var s = sug(); var theirs = (s && s.answers && s.answers[a]) || ""; if (mine[a] === theirs) delete mine[a]; return mine[a] == null ? theirs : mine[a]; }
  function paintStar(btn) {
    var a = btn.getAttribute("data-helper-star");
    var s = sug();
    var st = s && s.stars && s.stars[a];
    btn.hidden = !st;
    btn.textContent = st ? (st[0] === "s" ? "\u2605" : "\u2606") + (st[1] ? "?" : "") : "";
    if (st) btn.setAttribute("aria-label", "Prep Helper: " + st[2]);
    if (st && doc.documentElement.hasAttribute("data-v2")) { btn.setAttribute("data-star", st[0] === "s" ? "full" : "open"); btn.setAttribute("data-ask", st[1] ? "?" : ""); } // B-2961: which star the Retro look draws
  }
  function starNode(asin, name) {
    var a = up(asin);
    var b = doc.createElement("button");
    b.type = "button";
    b.className = "inv-helper-star";
    b.setAttribute("data-helper-star", a);
    b.addEventListener("click", function (e) { e.stopPropagation(); openPick(a, name); });
    b.addEventListener("keydown", function (e) { e.stopPropagation(); });
    paintStar(b);
    return b;
  }
  function openPick(asin, name) {
    var a = up(asin);
    var opener = doc.activeElement;
    var over = el("div", "hpk-overlay");
    var sheet = el("section", "hpk-sheet");
    sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", "Prep Helper: " + (name || a));
    var s = sug();
    var st = s && s.stars && s.stars[a];
    sheet.appendChild(el("h3", "hpk-title", name || a));
    sheet.appendChild(el("p", "muted small", st ? st[2] : "Say if this product is good for him."));
    function close() { if (over.parentNode) over.parentNode.removeChild(over); try { if (opener && opener.focus) opener.focus(); } catch (e) { /* none */ } }
    [["always", "Good for the helper"], ["never", "Not for the helper"], ["", "Let Shopper decide"]].forEach(function (c) {
      var on = answerOf(a) === c[0];
      var btn = U.btn((on ? "\u2713 " : "") + c[1], "secondary-btn", function () {
        U.send("helperPickSet", { asin: a, v: c[0] }, btn).then(function (r) {
          if (r && r.ok) { mine[a] = c[0]; close(); U.toast("Saved."); } else U.say(r);
        });
      });
      btn.setAttribute("aria-pressed", String(on));
      sheet.appendChild(btn);
    });
    sheet.appendChild(U.btn("Close", "secondary-btn", close));
    over.appendChild(sheet);
    over.addEventListener("click", function (e) { if (e.target === over) close(); });
    doc.body.appendChild(over);
  }
  function repaintStars() {
    Array.prototype.forEach.call(doc.querySelectorAll("[data-helper-star]"), paintStar);
    paintBuylistStars();
  }
  function paintBuylistStars() {
    var box = $("buylistItems");
    if (!box) return;
    var s = sug();
    var line = $("blHelperShort");
    if (!line) { line = el("p", "muted small"); line.id = "blHelperShort"; line.setAttribute("data-sl-unit", ""); box.parentNode.insertBefore(line, box); }
    var short = (s && s.shortText) || ""; // B-2983: written only when it changed (a write re-judges the page's labels)
    if (line.textContent !== short) line.textContent = short;
    if (line.hidden !== !short) line.hidden = !short;
    Array.prototype.forEach.call(box.querySelectorAll(".line[data-asin]"), function (row) {
      var old = row.querySelector(".bl-helper-star");
      var st = s && s.buylist && s.buylist[up(row.getAttribute("data-asin"))];
      if (!old && !st) return;
      if (old && st && old.getAttribute("aria-label") === st[1] && old.textContent === (st[0] ? "\u2605? " : "\u2605 ")) return;
      if (old) old.parentNode.removeChild(old);
      var title = st && row.querySelector(".l-title");
      if (!title) return;
      var star = el("span", "bl-helper-star", st[0] ? "\u2605? " : "\u2605 ");
      star.setAttribute("role", "img");
      star.setAttribute("aria-label", st[1]);
      title.insertBefore(star, title.firstChild);
    });
  }
  // The Prep Helper list's button (show = that list is on screen)
  function paintSuggest(show) {
    var table = $("invBucketTable");
    var box = $("invSuggest");
    if (!box) {
      if (!show || !table) return;
      box = el("div", "inv-suggest");
      box.id = "invSuggest";
      var note = el("p", "muted small");
      note.setAttribute("role", "status");
      box.appendChild(U.btn("Suggest a batch", "secondary-btn", function () {
        var p = root.lastPayload || (typeof lastPayload !== "undefined" ? lastPayload : null); // eslint-disable-line no-undef
        var d = (p && U.pageData(p, "helper")) || data;
        var s = d && d.sug;
        if (!s) { note.textContent = "The computer has not sent a suggestion yet."; return; }
        if (!s.ok) { note.textContent = s.error || "Stock not read yet - press Refresh to try again"; return; }
        var words = [s.summary, s.arrivingText].filter(Boolean).join(". ");
        note.textContent = words;
        if (!s.picks.length) return;
        var units = new Map(), notes = new Map();
        s.picks.forEach(function (x) { units.set(x.asin, x.units); notes.set(x.asin, x.note); });
        open(s.picks.map(function (x) { return x.asin; }), { startUnits: units, notes: notes, footNote: words, suggest: suggestNow() });
      }));
      box.appendChild(note);
      table.parentNode.insertBefore(box, table);
    }
    box.hidden = !show;
    paintDrafts();
  }

  // ---- the tile -------------------------------------------------------------------------------------------------------------------------
  function paintTile(inv, fmt) {
    var fig = $("invHelper"), sub = $("invHelperSub"), badges = $("invHelperBadges");
    if (!fig) return;
    if (badges) badges.textContent = "";
    if (!inv || !inv.available) { fig.textContent = "-"; if (sub) sub.textContent = ""; return; }
    var total = Number(inv.totals && inv.totals.helper) || 0; // the laptop leaves the figure out when nothing is out
    var bs = Array.isArray(inv.helperBatches) ? inv.helperBatches : [];
    fig.textContent = fmt ? fmt(total) : String(total);
    if (sub) sub.textContent = bs.length ? bs.length + " batch" + (bs.length === 1 ? "" : "es") + " out" : (total > 0 ? "" : "No batches out");
    var sum = 0;
    bs.forEach(function (b) {
      sum += Number(b && b.units) || 0;
      var tint = Number(b && b.tint);
      var n = el("span", "inv-hbadge" + (b && b.overdue ? " is-overdue" : ""));
      n.setAttribute("data-tint", String(tint >= 1 && tint <= 6 ? Math.floor(tint) : 1));
      n.setAttribute("data-no", String(Number(b && b.no) || 0));
      n.appendChild(el("i", "inv-hdot"));
      n.appendChild(el("span", "inv-hbadge-text", b && b.text ? b.text : ""));
      if (b && b.overdue) n.title = "Out 7 days or more - ask when it is coming back.";
      if (badges) badges.appendChild(n);
    });
    if (badges && (bs.length ? Math.abs(sum - total) > 0.5 : total > 0)) badges.appendChild(el("span", "inv-hupdating", "updating..."));
  }

  // ---- the House list: a tick per product -------------------------------------------------------------------------------------------
  function eligible(r) { return Math.floor((Number(r && r.house) || 0) + 0.01) >= 1; }
  function pickCell(r) {
    var td = el("span", "inv-pick");
    var cb = doc.createElement("input");
    cb.type = "checkbox";
    cb.className = "inv-pick-box";
    var a = up(r && r.asin);
    cb.setAttribute("data-asin", a);
    cb.setAttribute("aria-label", "Pick " + (r && r.title ? r.title : a) + " for the Prep Helper");
    if (!eligible(r)) { cb.disabled = true; cb.title = "Nothing in the House to send."; }
    else {
      cb.checked = picked.has(a);
      cb.addEventListener("change", function () { if (cb.checked) picked.add(a); else picked["delete"](a); paintBar(true); });
    }
    td.appendChild(cb);
    return td;
  }
  function keepOnly(rows) { // ticks for products that left the House list are dropped
    var ok = new Set();
    (rows || []).forEach(function (r) { if (eligible(r)) ok.add(up(r.asin)); });
    Array.from(picked).forEach(function (a) { if (!ok.has(a)) picked["delete"](a); });
  }
  // show = the House list is on screen
  function paintBar(show) {
    var bar = $("invPickBar");
    if (!bar) return;
    bar.hidden = !show;
    if (!show) return;
    $("invPickCount").textContent = picked.size + " selected";
    var send = $("invPickSend");
    var miss = missing();
    send.disabled = !picked.size || !!miss.length;
    send.title = miss.length ? "Send to Prep Helper is not ready on this phone yet - reload the page." : "";
    var clear = $("invPickClear");
    clear.disabled = !picked.size;
  }
  function boxes() { return Array.prototype.slice.call(doc.querySelectorAll("#invBucketTable input.inv-pick-box")); }
  function syncBoxes() { boxes().forEach(function (cb) { cb.checked = picked.has(cb.getAttribute("data-asin")) && !cb.disabled; }); }
  function selectAll() {
    boxes().forEach(function (cb) {
      var tr = cb.closest("tr");
      if (cb.disabled || (tr && tr.classList.contains("inv-search-miss"))) return; // hidden by the search = not picked
      picked.add(cb.getAttribute("data-asin"));
    });
    syncBoxes(); paintBar(true);
  }
  function clearAll() { picked.clear(); syncBoxes(); paintBar(true); }

  // ---- chips on the Prep Helper list (which batch holds a product) ------------------------------------------------------------------
  function chips(asin) {
    var a = up(asin);
    if (!a || !data || !Array.isArray(data.open)) return null;
    var hits = [];
    data.open.forEach(function (b) {
      if (!b || (b.state !== "out" && b.state !== "sending")) return;
      var l = (b.out || []).filter(function (x) { return up(x && x.asin) === a && Number(x.units) > 0; })[0];
      if (l) hits.push({ no: Number(b.no) || 0, units: Number(l.units) });
    });
    if (!hits.length) return null;
    hits.sort(function (x, y) { return x.no - y.no; });
    var box = el("span", "inv-hchips");
    hits.slice(0, 3).forEach(function (h) {
      var c = el("span", "inv-hbadge inv-hchip");
      c.setAttribute("data-tint", String(((Math.max(1, h.no) - 1) % 6) + 1));
      c.setAttribute("data-no", String(h.no));
      c.appendChild(el("i", "inv-hdot"));
      c.appendChild(el("span", "inv-hbadge-text", "#" + h.no + " · " + (root.ShopperHelperLib && root.ShopperHelperLib.unitsText ? root.ShopperHelperLib.unitsText(h.units) : h.units)));
      box.appendChild(c);
    });
    return box;
  }

  // ---- the dialog ---------------------------------------------------------------------------------------------------------------------
  function shelfRows() {
    return data && data.shelf && Array.isArray(data.shelf.rows) ? data.shelf.rows.map(function (x) {
      var hasPrepFields = Array.isArray(x.pp);
      return {
        asin: x.a, title: x.t, fullTitle: x.t, shortName: x.sn || "", displayName: x.n || x.sn || x.t, piecesPerUnit: x.pc || 1, house: x.h, helper: x.p, countedAt: x.c, countedUnits: x.u,
        canEditPrep: hasPrepFields, // an older laptop does not send the prep fields: saving from them would blank what is on file
        prep: { onFile: x.f, words: x.w, prep: x.pp || [], polybag: x.pb || "", prepNotes: x.pn || "" }
      };
    }) : [];
  }
  function openBatches() { return data && Array.isArray(data.open) ? data.open : []; }

  // ---- B-3017: the saved drafts. null = this computer's version does not know drafts yet ----
  function drafts() {
    if (!data || !Array.isArray(data.drafts)) return null;
    var L = lib();
    if (!L || typeof L.openDrafts !== "function") return null;
    var m = {}; data.drafts.forEach(function (d) { m[d.id] = d; });
    return L.openDrafts(m, openBatches().concat(data.earlier || []));
  }
  function suggestNow() { var s = sug(); return s && Array.isArray(s.options) ? { options: s.options, target: s.target, days: s.days } : null; }
  function putDraft(d, id) { // shown at once; the computer's next publish says the same
    if (!data || !Array.isArray(data.drafts)) return;
    data.drafts = data.drafts.filter(function (x) { return x.id !== id; });
    if (d) data.drafts.unshift(d);
    paintDrafts();
  }
  function draftError(r, words) { return (r && r.result && r.result.error) || (r && !r.ok && (r.status === "rejected" || r.status === "not sent") && r.reason) || words; }
  async function sendDraft(d, openedAt) {
    var r = await U.send("helperDraftSave", { draft: d, openedAt: openedAt || 0 }, null);
    var res = r && r.result;
    if (r && r.ok && res && res.ok && res.draft) { putDraft(res.draft, res.draft.id); return { draft: res.draft }; }
    return { error: draftError(r, "No answer yet - nothing is known to be saved. Press Save draft again.") };
  }
  async function deleteDraft(d) {
    var r = await U.send("helperDraftDelete", { id: d.id }, null);
    if (r && r.ok && r.result && r.result.ok) { putDraft(null, d.id); return ""; }
    return draftError(r, "No answer yet - press Delete again.");
  }
  // B-3019: the sheet of a saved draft, made on the computer (the one Send would make), shown in the phone's own sheet. -> "" or what went wrong
  function canPrint() { return !!(data && data.draftSheet && root.ShopperHelperSheet); }
  async function printDraft(d) {
    var r = await U.send("helperDraftSheet", { id: d.id }, null);
    if (r && r.ok && r.result && r.result.ok && r.result.batch) { root.ShopperHelperSheet.show(r.result.batch); return ""; }
    return draftError(r, "No answer yet - press Print sheet again.");
  }
  var draftList = null;
  function paintDrafts() {
    var L = lib();
    if (!draftList && $("invSuggest") && L && typeof L.buildDraftList === "function") {
      draftList = L.buildDraftList(doc, { buttonClass: "secondary-btn", onOpen: function (d) { open([], { draft: d }); }, onDelete: deleteDraft, onPrint: printDraft });
      $("invSuggest").appendChild(draftList.node);
    }
    if (draftList) draftList.update(drafts() || [], canPrint());
  }

  function open(asins, extra) {
    if (dlg) return;
    var miss = missing();
    if (miss.length) { U.toast("Send to Prep Helper is not ready on this phone yet - reload the page.", true); return; }
    dlg = makeDialog(asins || Array.from(picked), extra || {});
  }

  function makeDialog(asins, extra) {
    var L = lib();
    var draft = extra.draft || null; // B-3017: a saved draft - its lines, bags, "Send to" and its OWN two ids (so it can only go out once)
    var form = draft ? { batchId: draft.id, addId: draft.addId } : L.makeForm(); // ONE id per dialog, reused on every retry
    var order = (draft ? draft.lines.map(function (l) { return l.asin; }) : asins).map(up); // the products on it
    var sug0 = extra.suggest || (draft && draft.suggested ? suggestNow() : null); // B-3018
    var suggested = !!(extra.suggest || (draft && draft.suggested));
    var touched = new Set((draft && draft.touched) || []); // products he changed or took off himself: never offered again
    var openedAt = draft ? draft.at : 0, savedSig = null, saving = false, asking = false;
    var opener = doc.activeElement;
    var lines = [], gone = [];
    var typed = new Map();
    var target = draft ? draft.target : "new";
    if (draft) draft.lines.forEach(function (l) { typed.set(up(l.asin), l.units); });
    var editing = new Set();
    var snapshot = null; // { target, picks, units } - what the first press sent; a retry sends exactly this
    var busy = false, closed = false, result = null, note = "", prepNote = {};
    var toSig = "", loaded = false;
    var dropped = ""; // "that batch is not out any more" after a republish

    var over = el("div", "hpk-overlay");
    var sheet = el("section", "hpk-sheet");
    sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-labelledby", "hpkTitle");
    var head = el("div", "hpk-head");
    var title = el("h3", "hpk-title", "Send to Prep Helper"); title.id = "hpkTitle";
    head.appendChild(title);
    head.appendChild(el("p", "hpk-sub muted small", draft ? "Draft - nothing leaves the House until you press Send." : "They leave the House when you press Send."));
    var toSel = U.select([["new", "New batch"]]);
    toSel.id = "hpkTarget";
    var toField = U.field("Send to", toSel);
    var status = el("p", "hpk-status muted small", "");
    var list = el("div", "hpk-list");
    var resultBox = el("div", "hpk-result"); resultBox.hidden = true;
    var msg = el("p", "hpk-msg small", ""); msg.setAttribute("role", "alert");
    var workHost = el("div", "hpk-work"); // B-3036: the work bar while the press is out
    var foot = el("div", "hpk-foot");
    var totalsEl = el("p", "hpk-totals small", "");
    var btns = el("div", "hpk-btns");
    var sendBtn = U.btn("Send", "primary-btn hpk-send", function () { press(); });
    var cancelBtn = U.btn("Cancel", "secondary-btn hpk-cancel", function () { close(); });
    var canDraft = drafts() !== null; // an older computer sends no drafts and does not know the command
    var draftBtn = U.btn("Save draft", "secondary-btn hpk-draft", function () { saveDraft(); });
    var printing = false;
    var printBtn = U.btn("Print sheet", "secondary-btn hpk-printdraft", function () { saveDraft(true); }); // B-3019
    btns.appendChild(cancelBtn); btns.appendChild(draftBtn); btns.appendChild(printBtn); btns.appendChild(sendBtn);
    var askBox = el("div", "hpk-ask"); askBox.hidden = true;
    askBox.appendChild(el("p", "", "Save the changes?"));
    askBox.appendChild(U.btn("Save draft", "primary-btn", function () { saveDraft(); }));
    askBox.appendChild(U.btn("Don't save", "secondary-btn", function () { savedSig = null; close(); }));
    askBox.appendChild(U.btn("Keep editing", "secondary-btn", function () { asking = false; paintTotals(); }));
    var addSel = U.select([["", "Add a product..."]]); addSel.classList.add("hpk-add"); addSel.setAttribute("aria-label", "Add a product");
    var roundBox = typeof L.buildRoundBox === "function" ? L.buildRoundBox(doc, { buttonClass: "secondary-btn", nameOf: function (a) { var r = rowOf(a); return r ? L.lineName(r) : ""; }, onAdd: function (a, to) { putLine(a, to); } }) : null; // B-3018
    foot.appendChild(totalsEl); foot.appendChild(btns);
    sheet.appendChild(head); sheet.appendChild(toField); sheet.appendChild(status); sheet.appendChild(list);
    if (extra.footNote) sheet.appendChild(el("p", "muted small hpk-suggest", extra.footNote)); // B-2957
    var bagBox = L.buildBagBox(doc, { inputClass: "pg-input", onChange: function () { paintTotals(); } }); // B-2969: the poly bags to hand over
    var hasDates = !!(data && data.sheetDates && typeof L.buildDateBox === "function"); // B-3021: an older computer does not keep them
    var dateBox = hasDates ? L.buildDateBox(doc, { inputClass: "pg-input", dates: draft && draft.dates, onChange: function () { paintTotals(); } }) : null;
    if (roundBox) sheet.appendChild(roundBox.node);
    sheet.appendChild(addSel);
    sheet.appendChild(bagBox.node);
    if (dateBox) sheet.appendChild(dateBox.node);
    sheet.appendChild(resultBox); sheet.appendChild(msg); sheet.appendChild(workHost); sheet.appendChild(foot); sheet.appendChild(askBox);
    over.appendChild(sheet);

    function locked() { return !!snapshot && !result; }
    function choices() { return L.targetChoices(openBatches()); }
    function choice() { var c = choices().filter(function (x) { return x.value === target; })[0]; return c || choices()[0]; }
    function rate() { return data ? Number(data.rate) || 0 : 0; }
    function totals() { return L.dialogTotals(typed, lines, { rate: rate(), choice: choice() }); }

    function paintTarget() {
      var cs = choices();
      if (data && !cs.some(function (c) { return c.value === target; })) { // the batch is not out any more (it came back or was cancelled)
        if (locked()) { /* the press already left for it: keep it as sent, a look comes first */ } else { if (target !== "new") dropped = "That batch is not out any more - pick where to send again."; target = "new"; }
      }
      var sig = JSON.stringify(cs.map(function (c) { return [c.value, c.label]; })) + "|" + locked();
      if (sig !== toSig) { // rebuilt only when the choices change - a republish must not close a menu that is open
        toSig = sig;
        toSel.textContent = "";
        cs.forEach(function (c) { var o = doc.createElement("option"); o.value = c.value; o.textContent = c.label; toSel.appendChild(o); });
        if (locked() && !cs.some(function (c) { return c.value === target; })) { var o2 = doc.createElement("option"); o2.value = target; o2.textContent = "That batch"; toSel.appendChild(o2); }
      }
      toSel.value = target;
      toSel.disabled = busy || locked() || !!result;
      toField.hidden = cs.length < 2 && !locked();
      var c0 = choice();
      title.textContent = target === "new" ? "Send to Prep Helper" : "Adding to " + String(c0.label).replace(/ \(.*/, "");
    }
    function paintTotals() {
      var t = totals();
      if (!locked()) bagBox.update({ picks: result || t.errors ? [] : t.picks, rows: lines, bags: data && data.bags });
      Array.prototype.forEach.call(bagBox.node.querySelectorAll("input"), function (i) { i.disabled = busy || locked(); });
      if (result) bagBox.node.hidden = true;
      totalsEl.textContent = result ? "" : L.totalsText(t);
      sendBtn.hidden = !!result;
      if (roundBox) roundBox.update({ suggest: sug0, units: new Map(t.picks.map(function (p) { return [up(p.asin), p.units]; })), touched: touched, show: !busy && !saving && !locked() && !result && !t.errors && target === "new" });
      paintAdd();
      draftBtn.hidden = !!result || !canDraft;
      draftBtn.disabled = busy || saving || locked() || !data || !data.shelf || !order.length;
      draftBtn.textContent = saving ? "Saving..." : "Save draft";
      if (dateBox) { dateBox.node.hidden = target !== "new" || !!result; dateBox.lock(busy || saving || locked()); }
      printBtn.hidden = draftBtn.hidden || !canPrint();
      printBtn.disabled = draftBtn.disabled || printing || !t.units || !!t.errors || bagBox.bad();
      printBtn.textContent = printing ? "Making it..." : "Print sheet";
      askBox.hidden = !asking;
      foot.hidden = asking;
      sendBtn.disabled = busy || saving || !!result || !t.units || !!t.errors || !data || bagBox.bad();
      sendBtn.textContent = busy ? "Sending..." : locked() ? "Send again" : (target !== "new" ? "Add to " + String(choice().label).replace(/ \(.*/, "") : "Send");
      cancelBtn.textContent = result ? "Close" : "Cancel";
      cancelBtn.disabled = busy || saving;
      msg.textContent = result ? "" : (note || dropped);
      msg.hidden = !msg.textContent;
      var W = root.ShopperWork;
      if (W && busy && snapshot && L.pressText) { // B-3036
        var p = { kind: snapshot.target === "new" ? "send" : "add", units: snapshot.units };
        var who = { name: (data && data.name) || "Helper" };
        W.show(workHost, { key: "hp-send-dialog", text: L.pressText("saving", p, who), slowText: L.pressText("saving", p, { slow: true }) });
      } else if (W) W.clear("hp-send-dialog");
      paintTarget();
    }
    function rowOf(a) { return shelfRows().filter(function (r) { return up(r.asin) === a && L.pickMax(r) > 0; })[0] || null; }
    var addSig = "";
    function paintAdd() {
      var off = result || locked() || busy ? [] : shelfRows().filter(function (r) { return L.pickMax(r) > 0 && order.indexOf(up(r.asin)) < 0; }).sort(function (a, b) { return L.lineName(a).localeCompare(L.lineName(b)); });
      addSel.hidden = !off.length;
      var s = off.map(function (r) { return r.asin; }).join();
      if (s === addSig) return;
      addSig = s;
      addSel.textContent = "";
      [["", "Add a product..."]].concat(off.map(function (r) { return [up(r.asin), L.lineName(r) + " - " + L.unitsText(L.pickMax(r)) + " in House"]; })).forEach(function (x) { var o = doc.createElement("option"); o.value = x[0]; o.textContent = x[1]; addSel.appendChild(o); });
      addSel.value = "";
    }
    function putLine(a, units) {
      var r = rowOf(a);
      if (!r || busy || saving || locked() || result) return;
      if (order.indexOf(a) < 0) { order.push(a); lines.push(r); }
      typed.set(a, String(Math.min(units, L.pickMax(r))));
      paintLines();
    }
    function dropLine(a) {
      order = order.filter(function (x) { return x !== a; });
      lines = lines.filter(function (r) { return up(r.asin) !== a; });
      typed["delete"](a); editing["delete"](a); touched.add(a);
      paintLines();
    }
    // ---- the draft (B-3017): what he typed, nothing else ----
    function draftNow() { return Object.assign(dateBox ? { dates: dateBox.get() } : {}, { id: form.batchId, addId: form.addId, target: target, lines: order.map(function (a) { return { asin: a, units: String(typed.get(a) == null ? "" : typed.get(a)) }; }), bagEdits: bagBox.edits(), suggested: suggested, touched: Array.from(touched) }); }
    async function saveDraft(print) { // print (B-3019): saved first, so the paper and the draft are the same; the window stays open
      if (busy || saving || locked() || result) return;
      saving = true; asking = false; note = ""; paintLines();
      var r = await sendDraft(draftNow(), openedAt);
      saving = false;
      if (r.error) { note = r.error; paintLines(); return; }
      savedSig = null;
      if (print) {
        openedAt = r.draft.at; savedSig = JSON.stringify(draftNow());
        head.lastChild.textContent = "Draft - nothing leaves the House until you press Send.";
        printing = true; paintLines();
        var e = await printDraft(r.draft);
        printing = false;
        if (closed) return;
        note = e; paintTotals();
        return;
      }
      picked.clear(); syncBoxes();
      close();
      U.toast("Draft saved.");
    }
    function paintStatus() {
      var s = !data ? "The laptop has not sent the Prep Helper list yet." : !data.shelf ? "The laptop has not sent the House list for the Prep Helper yet." : data.shelf && !data.shelf.known ? "The Pipeline has not been read yet - run a refresh on the laptop first." : gone.length ? "Left out - not on the phone's House list any more: " + gone.join(", ") + "." : "";
      status.textContent = s;
      status.hidden = !s;
    }
    function lineNode(r) {
      var a = up(r.asin);
      var row = el("div", "hpk-line");
      row.setAttribute("data-asin", a);
      var prod = el("div", "hpk-prod");
      prod.appendChild(el("span", "hpk-name", L.lineName(r)));
      var full = String(r.fullTitle || r.title || "").trim();
      if (full && full !== L.lineName(r)) prod.appendChild(el("span", "hpk-fulltitle muted small", full));
      prod.appendChild(el("span", "hpk-asin muted small", a));
      var prepLine = el("div", "hpk-prep small");
      if (r.prep && r.prep.onFile) prepLine.appendChild(el("span", "hpk-prep-words", (L.prepWords ? L.prepWords(r.prep) : "") || r.prep.words || "Prep on file"));
      else prepLine.appendChild(el("span", "hlp-chip hlp-chip-warn hpk-noprep", "No prep on file"));
      if (r.canEditPrep && typeof L.buildPrepPanel === "function") {
        var edit = U.btn(editing.has(a) ? "Close prep" : "Edit prep", "secondary-btn hpk-edit", function () { if (editing.has(a)) editing.delete(a); else editing.add(a); paintLines(); });
        edit.disabled = busy || !!result;
        prepLine.appendChild(edit);
      }
      prod.appendChild(prepLine);
      if (extra.notes && extra.notes.get(a)) prod.appendChild(el("span", "muted small hpk-why", extra.notes.get(a))); // B-2957
      var u = Number(ships[a]) || 0;
      if (u > 0) prod.appendChild(el("span", "hlp-chip hlp-chip-info hpk-inbatch small", L.unitsText(u) + " already in a ScanPower batch not shipped yet"));
      row.appendChild(prod);
      var have = el("div", "hpk-have");
      have.appendChild(el("b", "hpk-have-n", L.unitsText(L.pickMax(r))));
      have.appendChild(el("span", "hpk-have-l muted small", "in House"));
      row.appendChild(have);
      var pick = el("div", "hpk-pick");
      var qty = U.input("number", { min: "0", max: String(L.pickMax(r)), step: "1", inputmode: "numeric" });
      qty.className = "pg-input hpk-qty";
      qty.value = typed.has(a) ? typed.get(a) : "";
      qty.disabled = busy || saving || locked() || !!result;
      qty.setAttribute("aria-label", "Units to send: " + L.lineName(r));
      var err = el("span", "hpk-err small", "");
      err.setAttribute("role", "alert");
      function check() { var p = L.pickUnits(qty.value, r); err.textContent = p.ok ? "" : p.error; row.classList.toggle("hpk-bad", !p.ok); }
      qty.addEventListener("input", function () { typed.set(a, qty.value); touched.add(a); check(); paintTotals(); });
      check();
      var x = U.btn("\u00d7", "secondary-btn hpk-x", function () { dropLine(a); });
      x.setAttribute("aria-label", "Take off: " + L.lineName(r));
      x.disabled = busy || saving || locked() || !!result;
      var qrow = el("div", "hpk-qrow"); qrow.appendChild(qty); qrow.appendChild(x);
      pick.appendChild(qrow); pick.appendChild(err);
      row.appendChild(pick);
      if (editing.has(a) && r.canEditPrep && typeof L.buildPrepPanel === "function") {
        var host = el("div", "hpk-panel");
        host.appendChild(L.buildPrepPanel(doc, { line: r, idPrefix: "hpk-" + a, onSave: function (fields) { return savePrep(r, fields); }, onCancel: function () { editing.delete(a); paintLines(); } }));
        row.appendChild(host);
      }
      return row;
    }
    function paintLines() {
      list.textContent = "";
      if (data && data.shelf && !lines.length) list.appendChild(el("p", "muted", gone.length ? "Nothing ticked is on the phone's House list any more." : "Nothing to send."));
      lines.forEach(function (r) { list.appendChild(lineNode(r)); });
      paintStatus();
      paintTotals();
    }
    function paintResult() {
      resultBox.textContent = "";
      resultBox.hidden = !result;
      if (!result) return;
      list.hidden = true; toField.hidden = true; head.lastChild.hidden = true;
      resultBox.className = "hpk-result hpk-" + result.kind;
      resultBox.appendChild(el("p", "", result.text));
      if (result.kind === "done" && typeof switchTab === "function") { // eslint-disable-line no-undef
        resultBox.appendChild(U.btn("Open Prep Helper page", "secondary-btn hpk-gohelper", function () { close(); try { switchTab("helper"); } catch (e) { /* the tab bar still opens it */ } })); // eslint-disable-line no-undef
      }
    }

    // Edit prep: the SAME command as the Prep Helper page (helperPrepSet). The panel shows the error itself and stays open on a failure.
    function savePrep(r, fields) {
      return U.send("helperPrepSet", fields, null).then(function (res) {
        var out = res && res.result;
        if (res && res.ok && out && out.ok && out.product) {
          var p = out.product;
          r.prep = { onFile: p.onFile != null ? !!p.onFile : true, prep: Array.isArray(p.prep) ? p.prep : fields.prep, polybag: p.polybag != null ? p.polybag : fields.polybag, prepNotes: p.prepNotes != null ? p.prepNotes : fields.prepNotes, words: "" };
          if (p.shortName != null) { r.shortName = p.shortName; if (p.shortName) r.displayName = p.shortName; }
          if (p.piecesPerUnit != null) r.piecesPerUnit = p.piecesPerUnit;
          var row = data && data.shelf ? data.shelf.rows.filter(function (x) { return up(x.a) === up(r.asin); })[0] : null;
          if (row) { row.sn = p.shortName; row.n = p.shortName || row.n; row.pc = p.piecesPerUnit; row.pp = p.prep; row.pb = p.polybag; row.pn = p.prepNotes; row.f = true; }
          editing["delete"](up(r.asin));
          paintLines();
          return { ok: true, product: p };
        }
        if (res && !res.ok && out) return { ok: false, error: res.reason || out.error || "Not saved." };
        if (out && out.ok === false) return { ok: false, error: out.error || "Not saved." };
        return { ok: false, error: "No answer yet - nothing is known to be saved. Press Save again." };
      });
    }

    // How an answer reads. done / pending (SAVED: never sent again) / refused (nothing saved) / unknown (no answer: the same ids again).
    function kindOf(r) {
      if (r && r.ok && r.result && r.result.batch) return r.result.pending ? "pending" : "done"; // only an answer that holds the batch is "done"
      if (r && !r.ok && r.result) return "refused";
      if (r && !r.ok && (r.status === "rejected" || r.status === "not sent")) return "refused"; // it never ran on the laptop
      return "unknown";
    }
    async function press() {
      if (busy || saving || result) return;
      if (!snapshot) {
        var t = totals();
        if (!t.picks.length || t.errors || bagBox.bad()) return;
        snapshot = { target: target, picks: t.picks, units: t.units, bagPacks: data && data.bags ? bagBox.packs() : null }; // a retry sends exactly this, with the same ids
      }
      busy = true; note = ""; dropped = ""; paintLines();
      var m = L.buildMessage(form, snapshot.target, snapshot.picks, snapshot.bagPacks);
      var add = m.type === "SHOPPER_HELPER_ADD";
      var body = add ? { batchId: m.batchId, addId: m.addId, picks: m.picks } : { batchId: m.batchId, picks: m.picks };
      if (m.bagPacks) body.bagPacks = m.bagPacks; // B-2969
      if (dateBox && !add) body.dates = dateBox.get();
      var r = await U.send(add ? "helperAdd" : "helperSend", body, null);
      busy = false;
      if (closed) return;
      var kind = kindOf(r);
      if (kind === "refused") {
        note = (r.result && (r.result.error || r.result.reason)) || r.reason || "Not sent.";
        snapshot = null; paintLines(); return; // nothing was saved: change it and press again (the same ids)
      }
      if (kind === "unknown") {
        note = "No answer yet - the phone cannot tell if it went through. Wait a minute, then press Send again; if it did go, it will not go twice.";
        U.send("helperFinish", {}, null);
        paintLines(); return; // locked to what was sent
      }
      finish(kind, r.result);
    }
    // the sent press is on the record (done or pending)
    function finish(kind, res) {
      var b = res && res.batch;
      var sent = typeof L.sentUnits === "function" ? L.sentUnits(res, snapshot.target, snapshot.units) : snapshot.units;
      var units = L.unitsText(sent);
      var s = sent === 1 ? "" : "s";
      var text;
      if (kind === "pending") text = L.pendingText(res);
      else if (snapshot.target === "new") text = "Batch #" + ((b && b.no) || "?") + " sent - " + units + " unit" + s + ". Open the Prep Helper page to print the sheet.";
      else text = "Added " + units + " unit" + s + " to Batch #" + ((b && b.no) || "?") + ". Open the Prep Helper page to print the sheet again.";
      result = { kind: kind, text: text };
      picked.clear(); syncBoxes(); paintBar(true);
      paintLines(); paintResult();
    }
    // a republish may show the press that had no answer
    function refresh() {
      if (closed) return;
      if (locked() && !busy) {
        var hit = null;
        if (snapshot.target === "new") hit = openBatches().concat(data && data.earlier ? data.earlier : []).filter(function (x) { return x && x.id === form.batchId; })[0];
        else { var tb = openBatches().filter(function (x) { return x.id === snapshot.target; })[0]; if (tb && (tb.addIds || []).indexOf(form.addId) >= 0) hit = tb; }
        if (hit) { finish(hit.state === "sending" ? "pending" : "done", { batch: hit, pending: hit.state === "sending" }); return; }
      }
      if (!result) { if (!lines.length && data && data.shelf) load(); else { paintStatus(); paintTotals(); } } // the lines stay: a number being typed is never thrown away
    }
    function load() {
      if (!data || !data.shelf) { paintLines(); return; }
      var d = L.dialogLines(order, shelfRows());
      lines = d.lines; gone = d.gone;
      var start = L.startTyped(lines);
      if (extra.startUnits) lines.forEach(function (r) { var k = up(r.asin); if (extra.startUnits.has(k)) start.set(k, String(Math.min(extra.startUnits.get(k), L.pickMax(r)))); }); // B-2957
      start.forEach(function (v, k) { if (!typed.has(k)) typed.set(k, v); });
      if (draft && !loaded) bagBox.setEdits(draft.bagEdits);
      paintLines();
      if (draft && !loaded) savedSig = JSON.stringify(draftNow());
      loaded = true;
    }
    function close() {
      if (closed || busy || saving) return;
      if (savedSig && !result && !locked() && JSON.stringify(draftNow()) !== savedSig) { asking = true; paintTotals(); return; }
      closed = true;
      doc.removeEventListener("keydown", onKey, true);
      if (over.parentNode) over.parentNode.removeChild(over);
      dlg = null;
      try { if (opener && opener.focus) opener.focus(); } catch (e) { /* none */ }
      paintBar(!$("invBucketPanel").hidden && !!doc.querySelector("#invBucketTable input.inv-pick-box"));
    }
    function onKey(e) { if (e.key === "Escape") { e.stopPropagation(); close(); } }

    toSel.addEventListener("change", function () { if (locked() || result) { toSel.value = target; return; } target = toSel.value; note = ""; dropped = ""; paintTotals(); });
    addSel.addEventListener("change", function () { var a = addSel.value; var r = a && rowOf(a); if (r) putLine(a, L.pickMax(r)); });
    over.addEventListener("click", function (e) { if (e.target === over) close(); });
    doc.addEventListener("keydown", onKey, true);
    doc.body.appendChild(over);
    load();
    try { var first = sheet.querySelector(".hpk-qty") || sendBtn; first.focus(); } catch (e2) { /* none */ }
    return { close: close, refresh: refresh, form: form, root: over };
  }

  root.ShopperHelperSend = Object.freeze({
    paintTile: paintTile, pickCell: pickCell, keepOnly: keepOnly, paintBar: paintBar, selectAll: selectAll, clearAll: clearAll, chips: chips, open: open,
    picked: function () { return Array.from(picked); }, ready: ready, missing: missing,
    starNode: starNode, openPick: openPick, sendDraft: sendDraft, deleteDraft: deleteDraft, printDraft: printDraft, canPrint: canPrint, drafts: drafts, suggestNow: suggestNow, // B-3017: the Prep Helper page uses the same
    paintSuggest: paintSuggest, paintBuylistStars: paintBuylistStars
  });
  var all = $("invPickAll"), clr = $("invPickClear"), snd = $("invPickSend");
  if (all) all.addEventListener("click", selectAll);
  if (clr) clr.addEventListener("click", clearAll);
  if (snd) snd.addEventListener("click", function () { open(); });
})(self);
