// remote/helper-view.js - B-2827 (Part B): Inventory > Prep helper on the phone - the same feature as the laptop page (helper/helper.js), same words, same rules.
// Data: payload.pages.helper (lib/remote-helper.js: the laptop's own SHOPPER_HELPER_GET, trimmed) and pages.helperShipments (units already in a ScanPower batch not shipped yet).
// Presses: helperSend / helperReturn / helperCancel / helperMarkPaid / helperFinish -> the SAME handlers as the laptop page (background/helper-handlers.js).
// Three sections folded closed with their counts (B-2658, remote/fold-targets.js): Out with the helper, Send a batch, Pay. Print: the sheet opens over the page and window.print() prints it.
// Rules kept (part A review): an id is made ONCE per form and reused until "done" (no answer = look first, never a new id); "pending" is a saved press, not an error;
// Mark back asks when the units came back; the House figure on a pick is the true House. DOM API only, textContent for every string.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var L = root.ShopperHelperLib;
  var doc = root.document;
  var pane = doc.getElementById("helperPane");
  if (!P || !L || !pane) return;
  var U = P.ui;
  try { if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { helperSend: "Prep Helper: send a batch", helperReturn: "Prep Helper: mark a batch back", helperCancel: "Prep Helper: cancel a batch", helperMarkPaid: "Prep Helper: mark paid", helperFinish: "Prep Helper: finish a saved press", helperAdd: "Prep Helper: add to a batch", helperPrepSet: "Prep Helper: save prep", helperReprep: "Prep Helper: print with today's prep", helperPickSet: "Prep Helper: good or not for him", helperDatesSet: "Prep Helper: transfer and return date", helperDraftSave: "Prep Helper: save a draft", helperDraftDelete: "Prep Helper: delete a draft", helperDraftSheet: "Prep Helper: the sheet of a draft", helperBagsSet: "Prep Helper: poly bag count", bagStockCount: "Poly bags: your count", bagStockTick: "Poly bags: Bagged tick", bagOrderYes: "Poly bags: fill the store's cart", bagOrderAnswer: "Poly bags: did you order", bagStockRefresh: "Poly bags: check bags" }); } catch (e) { /* labels are cosmetic */ }

  var data = null; // pages.helper (null = not sent yet)
  var ships = {}; // ASIN -> units in an unshipped ScanPower batch
  var sig = "";
  var typed = {}; // ASIN -> the text in its quantity box
  var search = "";
  var suggested = null; // B-2957: { notes: {ASIN: words}, suggest } after "Suggest a batch"
  var touched = new Set(); // B-3018: products whose number he changed himself
  var draft = null, draftKeep = [], draftSaving = false, printing = false; // B-3017: the open draft { id, addId, at }; its lines that are not in the House now
  function clearPicks() { typed = {}; f.bagBox.clear(); f.dates.set(null); suggested = null; touched = new Set(); draft = null; draftKeep = []; sendForm = null; addForm = null; f.suggestNote.hidden = true; }
  function pressBusy() { return sending || draftSaving || !!pressUnsure(); } // the form and its ids must stay as they are
  function formSig() { return JSON.stringify([draft && draft.id, target, typed]); } // a "Yes" counts only for the form it was asked about
  function H() { return root.ShopperHelperSend || {}; }
  function rowOf(a) { return shelfRows().filter(function (r) { return r.asin === a && L.pickMax(r) > 0; })[0] || null; }
  var sendForm = null; // { id, unsure } - made at the first press, kept until "done"
  var sending = false;
  var backForms = {}; // batchId -> { lines, day, answer, qText, returnId, unsure, error }
  var dateState = {}; // B-3035: batchId -> { p (the save running), failed (the refused return date), dates (saved here, until the computer's publish says the same), at }
  var pressing = {}; // B-3036: batch id -> { kind, id, units, at } - pressed here, no answer yet
  var watching = {}; // batch id -> the press the computer shows as not finished
  var finished = {}; // batch id -> { text } - the green bar, for a moment
  var slowTimer = null;
  var cancelForms = {}; // batchId -> { answer, qText, error } - a Cancel that must ask the House-count question (House was counted after the send)
  var target = ""; // "" = a new batch; else the id of an open batch the picks are ADDED to (B-2852)
  var addForm = null; // { id, batchId, unsure } - the add id, made once per form and kept until "done"
  var prepOpen = {}; // "shelf:ASIN" / "back:BATCHID:ASIN" -> true: the Edit prep panels that are open (B-2852)
  var hold = null; // a note shown at the top after a press
  var finishSent = false; // B-3094: was a second "finished" and broke the green bar above
  var f = {}; // the persistent nodes
  var redrawLater = false;

  function el(tag, cls, text) { return U.el(tag, cls, text); }
  function rate() { return data ? data.rate : 0.25; }
  function shelfRows() {
    return data && data.shelf ? data.shelf.rows.map(function (x) {
      return { asin: x.a, title: x.t, fullTitle: x.t, shortName: x.sn || "", displayName: x.n || x.sn || x.t, piecesPerUnit: x.pc || 1, house: x.h, helper: x.p, countedAt: x.c, countedUnits: x.u, prep: { onFile: x.f, words: x.w, prep: x.pp || [], polybag: x.pb || "", polybag2: x.pb2 || "", prepNotes: x.pn || "" } };
    }) : [];
  }
  // ---- Edit prep (B-2852): the SAME panel as the laptop page (lib/helper-prep-panel.js, wrapped into helper-lib.js) -> helperPrepSet -> SHOPPER_HELPER_PREP_SET ----
  function lineFor(asin, fb) {
    var r = shelfRows().filter(function (x) { return x.asin === asin; })[0];
    if (r) return r;
    fb = fb || {};
    var has = !!((fb.prep || []).length || fb.polybag || fb.prepNotes);
    return { asin: asin, title: fb.title || "", fullTitle: fb.title || "", shortName: "", displayName: fb.title || asin, piecesPerUnit: 1, prep: { onFile: has, prep: fb.prep || [], polybag: fb.polybag || "", prepNotes: fb.prepNotes || "" } };
  }
  function savePrep(fields, key) {
    return U.send("helperPrepSet", fields, null).then(function (res) {
      var r = res && res.result;
      if (res && res.ok && r && r.ok && r.product) {
        var p = r.product;
        delete prepOpen[key];
        flushRedraw();
        var row = data && data.shelf ? data.shelf.rows.filter(function (x) { return x.a === p.asin; })[0] : null;
        if (row) { // show it now; the computer's next publish says the same
          row.sn = p.shortName; row.n = p.shortName || row.n; row.pc = p.piecesPerUnit; row.pp = p.prep; row.pb = p.polybag; row.pb2 = p.polybag2 || ""; row.pn = p.prepNotes; row.f = !!p.onFile;
          row.w = [p.polybag ? "Poly bag " + p.polybag : "", p.prep.filter(function (y) { return y !== "polybag" && y !== "none"; }).join(", "), p.prepNotes].filter(Boolean).join(" - ");
        }
        drawRows(); if (data) drawOut();
        return { ok: true, product: p };
      }
      if (res && !res.ok && r) return { ok: false, error: res.reason || r.error || "Not saved." };
      if (r && r.ok === false) return { ok: false, error: r.error || "Not saved." };
      return { ok: false, error: "No answer yet - nothing is known to be saved. Press Save again." };
    });
  }
  function editPrepButton(key, repaint) {
    return U.btn(prepOpen[key] ? "Close prep" : "Edit prep", "secondary-btn hlp-editprep", function () { if (prepOpen[key]) delete prepOpen[key]; else prepOpen[key] = true; repaint(); flushRedraw(); });
  }
  function prepPanelFor(line, key, repaint) {
    return L.buildPrepPanel(doc, { line: line, idPrefix: "hpp-" + key.replace(/[^A-Za-z0-9]/g, ""), onSave: function (fields) { return savePrep(fields, key); }, onCancel: function () { delete prepOpen[key]; repaint(); flushRedraw(); } });
  }
  function openBatches() { return data ? data.open : []; }
  // The one question asked when House was counted after the send (Mark back and Cancel): Yes / No. Another question (other ticked lines) clears the answer.
  function askBox(key, state, onChange) {
    var box = doc.createElement("fieldset");
    box.className = "hlp-q";
    box.hidden = true;
    var legend = el("legend", "hlp-q-text", "");
    box.appendChild(legend);
    var radios = [];
    function opt(value, label) {
      var l = el("label", "hlp-q-opt", "");
      var r = doc.createElement("input");
      r.type = "radio"; r.name = "hlpq-" + key; r.value = value; r.required = true; r.checked = state.answer === value;
      r.addEventListener("change", function () { state.answer = value; onChange(); });
      radios.push(r);
      l.appendChild(r); l.appendChild(doc.createTextNode(" " + label));
      return l;
    }
    box.appendChild(opt("yes", "Yes")); box.appendChild(opt("no", "No"));
    return {
      node: box,
      show: function (q) {
        if (!q) { box.hidden = true; return; }
        if (state.qText !== q.text) { state.qText = q.text; state.answer = ""; radios.forEach(function (r) { r.checked = false; }); }
        legend.textContent = q.text;
        box.hidden = false;
      }
    };
  }
  // a Send / Add whose answer never came: nothing else may start until the page has looked (a new form would make a NEW id and the units could go twice)
  function pressUnsure() { return !!((addForm && addForm.unsure) || (sendForm && sendForm.unsure)); }
  // ---- Send to (B-2852): a new batch, or add the picks to a batch that is out ----
  function targetBatch() { return target ? openBatches().filter(function (b) { return b.id === target && b.state === "out"; })[0] || null : null; }
  function drawSendHead() {
    if (!f.targetSel) return;
    if (target && !targetBatch() && !(addForm && addForm.unsure)) target = ""; // that batch is not out any more
    var choices = L.targetChoices(openBatches());
    f.targetSel.textContent = "";
    choices.forEach(function (c) { var o = doc.createElement("option"); o.value = c.value; o.textContent = c.label; f.targetSel.appendChild(o); });
    f.targetSel.value = target || "new";
    f.targetSel.disabled = !!((sendForm && sendForm.unsure) || (addForm && addForm.unsure));
    var tb = targetBatch();
    f.targetField.hidden = choices.length < 2;
    f.targetNote.hidden = !tb;
    f.targetNote.textContent = tb ? "Adding to Batch #" + tb.no + ". The units leave the House now and go on that batch's sheet at its own rate of " + L.moneyText(tb.rate) + " a unit." : "";
    f.sendSec.setAttribute("data-target", target);
    f.sendBtn.textContent = tb ? "Add to Batch #" + tb.no : "Send";
  }
  function allBatchIds() { return (data ? data.open.concat(data.earlier) : []).map(function (b) { return b.id; }); }

  // ---- B-3036: show that a press is being worked on (the computer's press state + the shared work-bar.js) ----
  function pressKey(id) { return "hp-press:" + id; }
  /** What this batch's card shows: the press made here (step 1 at once) or what the computer says. null = nothing is being worked on. */
  function cardState(b) {
    if (!L.pressText) return null;
    var p = b.press || null, here = pressing[b.id];
    if (here && !(p && p.id === here.id)) p = { step: "saving", kind: here.kind, id: here.id, units: here.units, at: here.at, asins: [] };
    if (!p) return null;
    var o = { name: data.name, no: b.no };
    var slow = Date.now() - p.at > L.PRESS_SLOW_MS;
    return { step: p.step, kind: p.kind, id: p.id, at: p.at, units: p.units, pay: p.pay, asins: p.asins || [], slow: slow, text: L.pressText(p.step, p, { name: o.name, no: o.no, slow: slow }), slowText: L.pressText(p.step, p, { name: o.name, no: o.no, slow: true }) };
  }
  function markDone(id, text) {
    finished[id] = { text: text };
    delete watching[id];
    setTimeout(function () { delete finished[id]; if (root.ShopperWork) root.ShopperWork.clear(pressKey(id)); if (data && !editing()) drawOut(); }, 2600);
  }
  // a press the computer showed as not finished, and now does not: it is all in
  function watchPresses() {
    if (!data || !L.pressDoneText) return;
    data.open.concat(data.earlier || []).forEach(function (b) {
      var was = watching[b.id];
      if (b.press) { watching[b.id] = b.press; return; }
      if (!was) return;
      var text = L.pressDoneText(was, { no: b.no, name: data.name, pay: was.pay, left: Number(b.outUnits) || 0 });
      markDone(b.id, text);
      hold = { kind: "good", text: text, printId: "" };
    });
  }
  function startPress(id, press) { press.at = Date.now(); pressing[id] = press; drawOut(); }
  function endPress(id) { delete pressing[id]; if (root.ShopperWork) root.ShopperWork.clear(pressKey(id)); }
  function workBar(host, id, st) {
    var W = root.ShopperWork;
    if (!W) return;
    var d = finished[id];
    if (!st && !d) { W.clear(pressKey(id)); return; }
    W.show(host, st ? { key: pressKey(id), text: st.text, startedAt: st.at, slowMs: L.PRESS_SLOW_MS, slowText: st.slowText, cls: "sw-card" } : { key: pressKey(id), text: d.text, slowMs: 0, cls: "sw-card" });
    if (!st) W.done(pressKey(id), d.text);
  }

  // ---- the page frame (built once; only the bodies are redrawn) ----
  function build() {
    pane.textContent = "";
    f.status = el("p", "hlp-status muted small", "Reading...");
    f.note = el("div", "hlp-note", "");
    f.note.hidden = true;
    pane.appendChild(f.status);
    pane.appendChild(f.note);
    f.outSec = U.section("Out with the helper"); f.outSec.id = "helperOutSec";
    f.outBody = el("div", "hlp-body"); f.outSec.appendChild(f.outBody);
    f.bagSec = U.section("Poly bags he has"); f.bagSec.id = "helperBagSec"; // B-2969
    f.bagSec.appendChild(el("p", "muted small", "Bags left over after everything he has now. If he runs low, type his count."));
    f.bagBody = el("div", "hlp-body"); f.bagSec.appendChild(f.bagBody);
    f.sendSec = U.section("Send a batch"); f.sendSec.id = "helperSendSec";
    f.sendBody = el("div", "hlp-body"); f.sendSec.appendChild(f.sendBody);
    f.paySec = U.section("Pay"); f.paySec.id = "helperPaySec";
    f.payBody = el("div", "hlp-body"); f.paySec.appendChild(f.payBody);
    pane.appendChild(f.outSec); pane.appendChild(f.bagSec); pane.appendChild(f.sendSec); pane.appendChild(f.paySec);
    f.foot = el("p", "hlp-foot muted small", "");
    pane.appendChild(f.foot);
    // the Send list's search box + the totals bar are persistent nodes (typing in them must never be thrown away)
    f.search = U.input("search", { placeholder: "Search the House: name or ASIN", autocomplete: "off" });
    f.search.addEventListener("input", function () { search = f.search.value; drawRows(); });
    f.targetSel = U.select([["new", "New batch"]]);
    f.targetSel.setAttribute("aria-label", "Send to");
    f.targetSel.addEventListener("change", function () { target = f.targetSel.value === "new" ? "" : f.targetSel.value; addForm = null; drawSendHead(); drawBar(); });
    f.targetField = U.field("Send to", f.targetSel);
    f.targetNote = el("p", "hlp-addnote small", "");
    f.sendNote = el("p", "muted small", "Pick what he takes from the House. The units leave the House and show as Helper on the Pipeline until they are marked back. Press Send when the units leave the house.");
    f.suggestBtn = U.btn("Suggest a batch", "secondary-btn hlp-suggest", function () { suggest(); }); // B-2957
    f.suggestNote = el("p", "muted small hlp-suggest-note", "");
    f.suggestNote.hidden = true;
    f.rows = el("div", "hlp-rows");
    f.bagBox = L.buildBagBox(doc, { inputClass: "pg-input", onChange: function () { drawBar(); } });
    f.dates = L.buildDateBox(doc, { inputClass: "pg-input" }); // B-3021
    f.bar = el("div", "hlp-bar");
    f.barText = el("div", "hlp-bar-text", "Nothing picked.");
    f.sendBtn = U.btn("Send", "primary-btn", doSend);
    f.draftBtn = U.btn("Save draft", "secondary-btn hlp-draft", function () { saveDraft(); }); // B-3017
    f.drafts = L.buildDraftList(doc, { buttonClass: "secondary-btn", onOpen: function (d) { openDraft(d); }, onPrint: function (d) { return H().printDraft(d); }, onDelete: async function (d) { if (draft && draft.id === d.id && pressBusy()) return "Not now - its last press has no answer yet."; var e = await H().deleteDraft(d); if (!e && draft && draft.id === d.id) { clearPicks(); drawRows(); } return e; } });
    f.round = L.buildRoundBox(doc, { buttonClass: "secondary-btn", nameOf: function (a) { var r = rowOf(a); return r ? L.lineName(r) : ""; }, onAdd: function (a, to) { var r = rowOf(a); if (r && !sending) { typed[a] = String(Math.min(to, L.pickMax(r))); drawRows(); } } }); // B-3018
    f.printBtn = U.btn("Print sheet", "secondary-btn hlp-printdraft", function () { saveDraft(true); }); // B-3019
    f.clearBtn = U.btn("Clear picks", "secondary-btn", function () { if (pressBusy()) return; clearPicks(); drawRows(); });
    f.bar.appendChild(f.barText);
    var bb = el("div", "hlp-bar-btns"); bb.appendChild(f.clearBtn); bb.appendChild(f.draftBtn); bb.appendChild(f.printBtn); bb.appendChild(f.sendBtn); f.bar.appendChild(bb);
    f.sendBody.appendChild(f.drafts.node); f.sendBody.appendChild(f.targetField); f.sendBody.appendChild(f.targetNote); f.sendBody.appendChild(f.sendNote); f.sendBody.appendChild(f.search); f.sendBody.appendChild(f.suggestBtn); f.sendBody.appendChild(f.suggestNote); f.sendBody.appendChild(f.rows); f.sendBody.appendChild(f.round.node); f.sendBody.appendChild(f.bagBox.node); f.sendBody.appendChild(f.dates.node); f.sendBody.appendChild(f.bar);
  }

  function note(kind, text, printId) {
    hold = text ? { kind: kind, text: text, printId: printId || "" } : null;
    drawNote();
  }
  function drawNote() {
    f.note.textContent = "";
    var h = hold;
    if (!h && data && data.pending > 0 && !data.open.some(function (b) { return !!b.press; })) h = { kind: "info", text: data.pending + " press" + (data.pending === 1 ? " is" : "es are") + " still being written - the computer finishes them by itself." };
    if (!h && data && data.shelf && !data.shelf.known) h = { kind: "warn", text: "The computer has not read the Pipeline yet - the House shelf will appear after its next refresh." };
    f.note.hidden = !h;
    f.note.className = "hlp-note hlp-note-" + (h ? h.kind : "info");
    if (!h) return;
    f.note.appendChild(el("span", "", h.text));
    if (h.printId) {
      f.note.appendChild(doc.createTextNode(" "));
      f.note.appendChild(U.btn("Print the sheet", "link-btn linkish", function () { printBatch(h.printId); }));
    }
  }

  // ---- drawing ----
  function drawAll() {
    if (!data) {
      f.status.textContent = "The helper page loads from the computer...";
      f.outBody.textContent = ""; f.payBody.textContent = ""; f.rows.textContent = "";
      return;
    }
    var open = openBatches().filter(function (b) { return b.state === "out" || b.state === "sending"; });
    var ledger = data.shelf && data.shelf.known ? data.shelf.rows.reduce(function (t, x) { return t + (x.p || 0); }, 0) : null;
    var outUnits = open.reduce(function (t, b) { return t + b.outUnits; }, 0);
    var bits = open.length ? [open.length + " batch" + (open.length === 1 ? "" : "es") + " out - " + L.unitsText(ledger != null ? ledger : outUnits) + " units with " + data.name] : ["Nothing is out with " + data.name];
    if (data.owed.total > 0) bits.push(L.moneyText(data.owed.total) + " to pay");
    f.status.textContent = bits.join(" - ");
    f.foot.textContent = "Pay " + L.moneyText(data.rate) + " a unit (change it in Settings). A batch keeps the rate it was sent at.";
    drawNote();
    drawOut();
    drawBags();
    drawSendHead();
    drawRows();
    drawPay();
    resolveUnsure();
  }

  // a press with no answer: once the batch shows up in the data, the press WAS done
  function resolveUnsure() {
    if (sendForm && sendForm.unsure && allBatchIds().indexOf(sendForm.id) >= 0) {
      var b = (data.open.concat(data.earlier)).filter(function (x) { return x.id === sendForm.id; })[0];
      clearPicks();
      note("good", "Batch #" + b.no + " went through - " + L.unitsText(b.lines.reduce(function (t, l) { return t + l.units; }, 0)) + " units.", b.id);
      drawRows();
    }
    if (addForm && addForm.unsure) {
      var ab = data.open.filter(function (x) { return x.id === addForm.batchId; })[0];
      if (ab && (ab.addIds || []).indexOf(addForm.id) >= 0) { clearPicks(); note("good", "The add to Batch #" + ab.no + " went through.", ab.id); drawSendHead(); drawRows(); }
    }
    Object.keys(backForms).forEach(function (id) {
      var bf = backForms[id];
      var b = data.open.concat(data.earlier).filter(function (x) { return x.id === id; })[0];
      if (bf.unsure && b && (b.state === "back" || b.state === "canceled" || backGone(b, bf))) { delete backForms[id]; note("good", "Batch #" + b.no + ": the return went through.", ""); drawOut(); }
    });
  }
  function backGone(b, bf) { // the return shows as earned money or fewer units out than the form held
    var held = bf.lines.reduce(function (t, l) { return t + l.out; }, 0);
    return b.outUnits < held - 0.0005;
  }

  function drawOut() {
    f.outBody.textContent = "";
    var open = openBatches().filter(function (b) { return b.state === "out" || b.state === "sending" || !!cardState(b) || !!finished[b.id]; });
    var unborn = Object.keys(pressing).filter(function (id) { return pressing[id].kind === "send" && allBatchIds().indexOf(id) < 0; });
    if (!open.length && !unborn.length) f.outBody.appendChild(el("p", "muted small", "Nothing is out with the helper."));
    unborn.forEach(function (id) { // a Send from the press on, before its record is there
      var card = el("div", "hlp-batch hlp-busy");
      var head = el("div", "hlp-b-head");
      head.appendChild(el("b", "", "New batch"));
      card.appendChild(head);
      var p = pressing[id];
      if (L.pressText) workBar(head, id, { text: L.pressText("saving", p, { name: data.name }), slowText: L.pressText("saving", p, { slow: true }), at: p.at });
      f.outBody.appendChild(card);
    });
    open.forEach(function (b) { f.outBody.appendChild(batchCard(b)); });
    // the words change once at 3 minutes: draw once more then, so the buttons come back
    clearTimeout(slowTimer);
    var waits = open.map(cardState).filter(function (s) { return s && !s.slow; }).map(function (s) { return s.at + L.PRESS_SLOW_MS + 1000 - Date.now(); });
    if (waits.length) slowTimer = setTimeout(function () { if (!editing()) drawOut(); }, Math.max(1000, Math.min.apply(null, waits)));
    var earlier = (data.earlier || []).filter(function (b) { return !finished[b.id]; });
    if (earlier.length) {
      f.outBody.appendChild(el("h4", "hlp-sub", "Earlier batches"));
      earlier.forEach(function (b) {
        var row = el("div", "hlp-earlier");
        var total = b.lines.reduce(function (t, l) { return t + l.units; }, 0);
        row.appendChild(el("span", "hlp-earlier-t", "#" + b.no + " - sent " + L.dayText(b.sentAt) + " - " + L.unitsText(total) + " units - " + (b.state === "canceled" ? "canceled" : "all back")));
        row.appendChild(U.btn("Print sheet", "link-btn linkish", function () { printBatch(b.id); }));
        f.outBody.appendChild(row);
      });
    }
  }

  function batchCard(b) {
    var st = cardState(b); // B-3036
    var busy = !!st && (st.step === "saving" || !st.slow);
    var card = el("div", busy || finished[b.id] ? "hlp-batch hlp-busy" : "hlp-batch");
    card.style.setProperty("--sw-color", L.batchColourVar(b.no));
    card.setAttribute("data-id", b.id);
    card.style.borderLeftColor = L.batchColourVar(b.no); // B-2852: each batch keeps its own colour (the same on the Pipeline badges)
    var head = el("div", "hlp-b-head");
    head.appendChild(el("b", "", "Batch #" + b.no));
    var badge = el("span", "hlp-batch-badge", L.batchBadgeText(b));
    badge.style.color = L.batchColourVar(b.no);
    head.appendChild(badge);
    var total = b.lines.reduce(function (t, l) { return t + l.units; }, 0);
    card.style.setProperty("--hp-back", total > 0 ? String(Math.min(1, Math.max(0, 1 - (Number(b.outUnits) || 0) / total))) : "0"); // B-2977: the V2 progress bar
    head.appendChild(el("span", "muted small", "sent " + L.dayText(b.sentAt) + " - " + L.unitsText(b.outUnits) + " of " + L.unitsText(total) + " units still out"));
    if (b.state === "sending") head.appendChild(el("span", "hlp-chip hlp-chip-info", "Still being written"));
    var od = L.overdueText(b);
    if (od) head.appendChild(el("span", "hlp-chip hlp-chip-warn", od));
    if (b.changed) head.appendChild(el("span", "hlp-chip hlp-chip-warn hlp-changed", b.changed === "prep" ? "Prep changed since sent" : "Names changed since sent"));
    card.appendChild(head);
    workBar(head, b.id, st);
    if (b.added && b.added.units > 0) card.appendChild(el("div", "muted small hlp-added", L.unitsText(b.added.units) + " unit" + (b.added.units === 1 ? "" : "s") + " added since it was sent" + (b.added.at ? " (last " + L.dayText(b.added.at) + ")" : "") + "."));
    if (b.earned > 0) card.appendChild(el("div", "muted small", "Back so far: " + L.moneyText(b.earned) + " earned at " + L.moneyText(b.rate) + " a unit."));
    var dates = null;
    if (datesOn()) { // B-3021: saved as he picks one
      var st8 = dateState[b.id];
      if (st8 && st8.dates) { // B-3035: a publish older than the save must not put the old date back under Mark back
        if (Date.now() - st8.at > 5 * 60 * 1000 || (st8.dates.returnDate === b.returnDate && st8.dates.transferDate === b.transferDate)) st8.dates = null;
        else { b.transferDate = st8.dates.transferDate; b.returnDate = st8.dates.returnDate; }
      }
      dates = L.buildDateBox(doc, { inputClass: "pg-input", dates: b, onChange: function (d) {
        b.transferDate = d.transferDate; b.returnDate = d.returnDate; // the sheet printed from here has them at once
        dates.say("Saving...");
        var st = dateState[b.id] = { failed: null, dates: null, at: 0 };
        st.p = U.send("helperDatesSet", { batchId: b.id, transferDate: d.transferDate, returnDate: d.returnDate }, null).then(function (r) {
          var x = r && r.result, ok = !!(r && r.ok && x && x.ok);
          if (ok) { st.dates = d; st.at = Date.now(); } else st.failed = d.returnDate;
          dates.say(ok ? "Saved" : (x && x.error) || "No answer yet - pick the date again.");
        });
      } });
      card.appendChild(dates.node);
      dates.lock(busy);
    }
    var acts = el("div", "hlp-b-acts");
    var form = backForms[b.id];
    // no Close while a press has no answer: closing and opening again would make a NEW return id (it could count twice) - only Save again, which reuses the id
    if (b.state === "out" && !(form && form.unsure)) acts.appendChild(U.btn(form ? "Close" : "Mark back", form ? "secondary-btn" : "primary-btn", function () {
      if (backForms[b.id]) delete backForms[b.id]; else backForms[b.id] = { lines: L.returnForm(b.out), day: L.localDay(Date.now()), answer: "", qText: "", returnId: "", unsure: false, error: "" };
      drawOut();
    }));
    if (b.state === "out") acts.appendChild(U.btn("Add products", "secondary-btn hlp-addprod", function () {
      if (pressUnsure()) { note("warn", "The last press has no answer yet - look at the batch before pressing again. (A new press now could send the units twice.)"); return; }
      target = b.id; addForm = null; drawRows(); drawSendHead(); var sec = doc.getElementById("helperSendSec"); if (sec && sec.scrollIntoView) { try { sec.open = true; sec.scrollIntoView({ block: "start" }); } catch (e) { /* the page still shows the choice */ } } }));
    if (b.state === "out" && b.changed) acts.appendChild(U.btn("Print with today's prep", "secondary-btn hlp-reprep", function () {
      U.send("helperReprep", { batchId: b.id }, null).then(function (r) {
        var res = r && r.result;
        if (r.ok && res && res.ok !== false) note("good", "Batch #" + b.no + ": the sheet now has today's prep. Press Print sheet.", "");
        else note("warn", (r && r.reason) || (res && res.error) || "No answer yet - nothing is known to be changed.");
      });
    }));
    acts.appendChild(U.btn("Print sheet", "secondary-btn", function () { printBatch(b.id); }));
    if (b.state === "out" && !b.returns) {
      var cb = U.btn(cancelForms[b.id] ? "Close" : "Cancel batch", "link-btn linkish", function () {
        // House counted after the send: the units may be in that count twice - ask the one question, like Mark back (a panel, not the one-line confirm)
        if (L.countQuestion(b.out, shelfRows(), L.lastSentAt(b))) {
          if (cancelForms[b.id]) delete cancelForms[b.id]; else cancelForms[b.id] = { answer: "", qText: "", error: "" };
          drawOut();
          return;
        }
        var asked = typeof inPageConfirm === "function" ? inPageConfirm(cb, "Take the whole batch back? Nothing is paid.", { yes: "Yes, cancel it", no: "Not now" }) : Promise.resolve(false);
        Promise.resolve(asked).then(function (yes) {
          if (!yes) return;
          startPress(b.id, { kind: "cancel", id: "cancel", units: b.outUnits });
          U.send("helperCancel", { batchId: b.id }, cb).then(function (r) {
            endPress(b.id);
            drawOut();
            if (r.ok && r.result && r.result.batch) note(r.result.pending ? "info" : "good", r.result.pending ? L.pendingText(r.result) : "Batch #" + b.no + " canceled - the units are back in the House.");
            else if (!r.ok) U.say(r);
            else { // an answer that is not an answer (too long for the phone, or none): look at the batch before pressing again
              note("warn", "No answer yet - the phone cannot tell if the batch was canceled. Wait a minute and look at the batch before pressing again.");
              U.send("helperFinish", {}, null);
            }
          });
        });
      });
      acts.appendChild(cb);
    }
    if (busy) Array.prototype.forEach.call(acts.querySelectorAll("button"), function (x) { if (x.textContent !== "Print sheet") x.disabled = true; });
    card.appendChild(acts);
    // the product list closes while it is worked on; a refusal brings it back as he left it
    if (form && b.state === "out" && !busy) card.appendChild(backPanel(b, form, dates));
    if (cancelForms[b.id] && b.state === "out" && !b.returns && !busy) card.appendChild(cancelPanel(b, cancelForms[b.id]));
    return card;
  }

  function cancelPanel(b, form) {
    var panel = el("div", "hlp-back");
    var q = L.countQuestion(b.out, shelfRows(), L.lastSentAt(b));
    panel.appendChild(el("p", "muted small", "Take the whole batch back? Nothing is paid."));
    var err = el("div", "hlp-err");
    err.textContent = form.error || "";
    var yes = U.btn("Yes, cancel it", "primary-btn", async function () {
      var when = L.whenBack({ q: q, answer: form.answer, now: Date.now(), sentAt: L.lastSentAt(b), cancel: true });
      if (!when.ok) { err.textContent = when.error; return; }
      var payload = { batchId: b.id };
      if (when.at != null) payload.cameBackAt = when.at;
      err.textContent = "";
      startPress(b.id, { kind: "cancel", id: "cancel", units: b.outUnits });
      var res = await U.send("helperCancel", payload, yes);
      endPress(b.id);
      if (res.ok && res.result && res.result.batch) { delete cancelForms[b.id]; note(res.result.pending ? "info" : "good", res.result.pending ? L.pendingText(res.result) : "Batch #" + b.no + " canceled - the units are back in the House."); drawOut(); return; }
      if (!res.ok && res.result) { form.error = res.reason || "Not canceled."; drawOut(); return; } // a refusal: nothing was saved
      form.error = "No answer yet - look at the batch before pressing again.";
      drawOut();
      U.send("helperFinish", {}, null);
    });
    var ask = askBox("c-" + b.id, form, function () { yes.disabled = !!q && !form.answer; });
    ask.show(q);
    panel.appendChild(ask.node);
    yes.disabled = !!q && !form.answer;
    panel.appendChild(yes); panel.appendChild(err);
    return panel;
  }

  function backPanel(b, form, dates) {
    var panel = el("div", "hlp-back");
    panel.appendChild(el("p", "muted small", "Tick what came back. Type a smaller number if only some did; the rest stays out on this batch."));
    var list = el("div", "hlp-back-lines");
    var sum = el("div", "hlp-back-sum");
    var err = el("div", "hlp-err");
    var save = U.btn("Save - mark back", "primary-btn", doSave);
    // B-3035: the Return date decides (lib/helper-back-plan.js). A first Mark back uses the batch's own box (moved in here); a batch that came back in
    // part already starts at today in a box of its own. No date box (an older computer) = the day field and the House-count question, as before.
    var partial = b.returns > 0;
    var day = U.input("date", {});
    day.value = form.day; day.max = L.localDay(Date.now());
    day.addEventListener("change", function () { form.day = day.value; if (dates) recalc(); });
    var planLine = el("p", "hlp-plan");
    planLine.setAttribute("role", "status");
    function returnDate() { return partial ? day.value : dates.get().returnDate; }
    function planNow(lines) { return L.backPlan({ lines: lines, shelfRows: shelfRows(), returnDate: returnDate(), sentAt: L.lastSentAt(b), now: Date.now(), answer: form.answer }); }
    function recalc() {
      var r = L.returnLines(form.lines, b.rate);
      sum.textContent = r.units ? L.unitsText(r.units) + " units back - " + L.moneyText(r.pay) + " to pay" : "Nothing ticked.";
      if (dates) {
        ask.show(planNow(r.lines).question); // a new question clears the answer, so the plan is worked out again below
        var plan = planNow(r.lines);
        var refused = !plan.ok && !plan.question;
        planLine.textContent = refused ? plan.error : r.lines.length ? plan.words : "";
        planLine.classList.toggle("hlp-plan-bad", refused);
        save.disabled = !!form.busy || !r.lines.length || !plan.ok;
      } else {
        var q = L.countQuestion(r.lines, shelfRows(), L.lastSentAt(b));
        ask.show(q);
        dayField.hidden = !!q;
        form.q = q;
        save.disabled = !r.lines.length || (!!q && !form.answer);
      }
      Array.prototype.forEach.call(list.children, function (row) {
        var e = r.errors.filter(function (x) { return x.asin === row.getAttribute("data-asin"); })[0];
        row.classList.toggle("hlp-bad", !!e);
        row.querySelector(".hlp-line-err").textContent = e ? e.error : "";
      });
    }
    form.lines.forEach(function (ln) {
      var row = el("div", "hlp-back-line");
      row.setAttribute("data-asin", ln.asin);
      var top = el("div", "hlp-back-top");
      var cb = doc.createElement("input");
      cb.type = "checkbox"; cb.checked = ln.checked;
      cb.setAttribute("aria-label", (ln.title || ln.asin) + " came back");
      var name = el("div", "hlp-line-name");
      name.appendChild(el("b", "", ln.title || "Name not on file"));
      name.appendChild(el("span", "muted small", ln.asin));
      var qty = U.input("number", { min: "0", max: String(ln.out), step: "1", inputmode: "numeric" });
      qty.className = "pg-input hlp-qty"; qty.value = ln.text;
      qty.setAttribute("aria-label", "Units back for " + (ln.title || ln.asin));
      cb.addEventListener("change", function () { ln.checked = cb.checked; qty.disabled = !cb.checked; recalc(); });
      qty.addEventListener("input", function () { ln.text = qty.value; recalc(); });
      top.appendChild(cb); top.appendChild(name); top.appendChild(qty);
      row.appendChild(top);
      row.appendChild(el("div", "muted small hlp-of", "of " + L.unitsText(ln.out) + " out"));
      row.appendChild(el("div", "hlp-line-err small", ""));
      var pkey = "back:" + b.id + ":" + ln.asin;
      var pslot = el("div", "hlp-prepslot", "");
      function paintPrep() {
        pslot.textContent = "";
        pslot.appendChild(editPrepButton(pkey, paintPrep));
        if (prepOpen[pkey]) {
          var ol = (b.out || []).filter(function (x) { return x.asin === ln.asin; })[0] || {};
          pslot.appendChild(prepPanelFor(lineFor(ln.asin, { title: ln.title, prep: ol.prep, polybag: ol.polybag, prepNotes: ol.prepNotes }), pkey, paintPrep));
        }
      }
      paintPrep();
      row.appendChild(pslot);
      list.appendChild(row);
    });
    panel.appendChild(list);
    // when did they come back: the Return date (B-3035); with an older computer the day field, or the ONE question when House was counted after the send
    var dayField = U.field(dates ? "Return date" : "They came back on", day);
    if (!dates || partial) panel.appendChild(dayField);
    else {
      panel.appendChild(dates.node);
      ["input", "change"].forEach(function (t) { dates.node.addEventListener(t, function () { recalc(); }); });
    }
    if (dates) panel.appendChild(planLine);
    var ask = askBox("b-" + b.id, form, function () { recalc(); });
    panel.appendChild(ask.node);
    panel.appendChild(sum); panel.appendChild(save); panel.appendChild(err);
    err.textContent = form.error || "";
    async function doSave() {
      var r = L.returnLines(form.lines, b.rate);
      if (!r.ok) { err.textContent = r.errors.length ? "Fix the lines marked red." : "Tick at least one line."; return; }
      var st = dates && !partial ? dateState[b.id] : null;
      if (st && st.p) { // never a date whose own save is still running or was refused
        form.busy = true; save.disabled = true; err.textContent = "Saving the return date...";
        await st.p;
        form.busy = false;
        if (st.failed !== null && st.failed === dates.get().returnDate) { err.textContent = "The return date was not saved. Pick it again."; recalc(); return; }
        err.textContent = "";
      }
      var when = dates ? planNow(r.lines) : L.whenBack({ q: form.q, answer: form.answer, day: day.value, now: Date.now(), sentAt: L.lastSentAt(b) });
      if (!when.ok) { err.textContent = when.error; recalc(); return; }
      if (!form.returnId) form.returnId = L.newReturnId(); // made once per form, kept until "done"
      var payload = { batchId: b.id, returnId: form.returnId, lines: r.lines };
      if (when.at != null) payload.cameBackAt = when.at;
      err.textContent = "";
      startPress(b.id, { kind: "back", id: form.returnId, units: r.units });
      var res = await U.send("helperReturn", payload, save);
      endPress(b.id);
      if (res.ok && res.result && res.result.ret) { delete backForms[b.id]; if (!res.result.pending && L.pressDoneText) markDone(b.id, L.pressDoneText({ kind: "back", units: r.units }, { no: b.no, pay: r.pay, left: b.outUnits - r.units })); note(res.result.pending ? "info" : "good", res.result.pending ? L.pendingText(res.result) : "Batch #" + b.no + ": " + L.unitsText(r.units) + " units back - " + L.moneyText(r.pay) + " added to Pay."); drawOut(); return; }
      if (!res.ok && res.result) { form.error = res.reason || "Not saved."; drawOut(); return; } // a refusal: nothing was saved
      form.unsure = true; // no answer: look before anything else, never a new id
      form.error = "No answer yet - the phone cannot tell if it was saved. Press Save again in a minute; it will not count twice.";
      err.textContent = form.error;
      drawOut(); // the card is drawn again so Close / Mark back are gone (no new return id while this one is unanswered)
      U.send("helperFinish", {}, null);
      resolveUnsure();
    }
    recalc();
    return panel;
  }

  // ---- B-2957: Suggest a batch - the computer's own suggestion (in the last publish) fills the boxes; nothing goes until Send ----
  async function suggest() {
    var s = data && data.sug;
    function say(t) { f.suggestNote.textContent = t; f.suggestNote.hidden = !t; }
    if (!s) return say("The computer has not sent a suggestion yet.");
    if (!s.ok) return say(s.error || "Stock not read yet - press Refresh to try again");
    if (pressUnsure()) return note("warn", "The last press has no answer yet - look at the batch before pressing again.");
    if (Object.keys(typed).length) {
      var yes = typeof inPageConfirm === "function" ? await inPageConfirm(f.suggestBtn, "Replace the quantities you typed?", { yes: "Yes, replace them", no: "Keep mine" }) : false;
      if (!yes || pressBusy()) return;
    }
    if (sending || draftSaving) return;
    var byAsin = {};
    shelfRows().forEach(function (r) { byAsin[r.asin] = r; });
    clearPicks();
    var notes = {};
    (s.picks || []).forEach(function (p) {
      var r = byAsin[p.asin], n = r ? Math.min(p.units, L.pickMax(r)) : 0;
      if (!n) return;
      typed[p.asin] = String(n);
      if (p.note) notes[p.asin] = p.note;
    });
    suggested = { notes: notes, suggest: Array.isArray(s.options) ? { options: s.options, target: s.target, days: s.days } : null };
    search = ""; f.search.value = "";
    say(["Suggested: " + s.summary, s.arrivingText].filter(Boolean).join(". "));
    drawRows();
  }

  // ---- B-3017: drafts (the same commands as the Pipeline tab's dialog, remote/helper-send-view.js) ----
  async function saveDraft(print) { // print (B-3019): saved first, so the paper and the draft are the same; the picks stay
    if (sending || draftSaving || pressUnsure() || !Object.keys(typed).length) return;
    if (!draft) draft = { id: sendForm ? sendForm.id : L.newBatchId(), addId: addForm ? addForm.id : L.newAddId(), at: 0 }; // made once, kept for every save and for Send
    var lines = Object.keys(typed).map(function (a) { return { asin: a, units: String(typed[a]) }; });
    if (suggested) touched.forEach(function (a) { if (typed[a] == null && rowOf(a)) lines.push({ asin: a, units: "0" }); });
    draftKeep.forEach(function (l) { if (!lines.some(function (x) { return x.asin === l.asin; })) lines.push(l); });
    draftSaving = true; drawBar();
    var r = await H().sendDraft({ dates: f.dates.get(), id: draft.id, addId: draft.addId, target: target || "new", lines: lines, bagEdits: f.bagBox.edits(), suggested: !!(suggested && suggested.suggest), touched: Array.from(touched) }, draft.at);
    draftSaving = false;
    if (r.error) { note("warn", r.error); drawBar(); return; }
    if (print) {
      var d = draft;
      d.at = r.draft.at; printing = true; drawBar();
      var e = await H().printDraft(r.draft);
      printing = false;
      if (e) note("warn", "The draft is saved. " + e); else note("good", "Draft saved. Nothing leaves the House until you press Send.");
      drawBar();
      return;
    }
    clearPicks(); target = "";
    note("good", "Draft saved. Nothing leaves the House until you open it and press Send.");
    drawSendHead(); drawRows();
  }
  async function openDraft(d) {
    if (sending || draftSaving) return;
    if (pressUnsure()) return note("warn", "The last press has no answer yet - look at the batch before pressing again.");
    if (Object.keys(typed).length) {
      var yes = typeof inPageConfirm === "function" ? await inPageConfirm(f.suggestBtn, "Replace the quantities you typed with this draft?", { yes: "Yes, replace them", no: "Keep mine" }) : false;
      if (!yes || pressBusy()) return;
    }
    clearPicks();
    draft = { id: d.id, addId: d.addId, at: d.at };
    touched = new Set(d.touched || []);
    var gone = [];
    d.lines.forEach(function (l) { var r = rowOf(l.asin); if (!r) { draftKeep.push(l); gone.push(l.asin); } else if (l.units !== "" && l.units !== "0") typed[l.asin] = l.units; });
    var want = d.target === "new" ? "" : d.target;
    target = openBatches().some(function (b) { return b.id === want && b.state === "out"; }) ? want : "";
    f.bagBox.setEdits(d.bagEdits);
    f.dates.set(d.dates);
    suggested = d.suggested ? { notes: {}, suggest: H().suggestNow() } : null;
    search = ""; f.search.value = "";
    f.suggestNote.textContent = ["Draft - nothing leaves the House until you press Send.", want && !target ? "That batch is not out any more - pick where to send again." : "", gone.length ? "Left out - not in the House any more: " + gone.join(", ") + "." : ""].filter(Boolean).join(" ");
    f.suggestNote.hidden = false;
    drawSendHead(); drawRows();
  }

  // ---- send ----
  function visibleRows() {
    var rows = shelfRows().filter(function (r) { return L.pickMax(r) > 0; }).sort(function (a, b) { return String(a.title || a.asin).localeCompare(String(b.title || b.asin)); });
    return L.shelfMatches(rows, search);
  }
  function drawRows() {
    f.rows.textContent = "";
    if (!data) return;
    var rows = visibleRows();
    var all = shelfRows().filter(function (r) { return L.pickMax(r) > 0; });
    if (!rows.length) f.rows.appendChild(el("p", "muted small", !data.shelf || !data.shelf.known ? "The Pipeline has not been read yet." : !all.length ? "Nothing is in the House to send." : "Nothing matches that search."));
    rows.forEach(function (r) { f.rows.appendChild(shelfRow(r)); });
    if (data.shelf && data.shelf.more > 0) f.rows.appendChild(el("p", "muted small", data.shelf.more + " smaller product" + (data.shelf.more === 1 ? "" : "s") + " not shown here - send those from the computer."));
    if (data.shelf && data.shelf.factsError) f.rows.insertBefore(el("p", "muted small", "The Products tab could not be read just now - you can still send; lines print \"prep not on file\"."), f.rows.firstChild);
    drawBar();
  }
  function shelfRow(r) {
    var row = el("div", "hlp-row");
    row.setAttribute("data-asin", r.asin);
    var top = el("div", "hlp-row-top");
    var prod = el("div", "hlp-prod");
    prod.appendChild(el("b", "hlp-name", L.lineName(r) || "Name not on file"));
    if (r.fullTitle && r.fullTitle !== L.lineName(r)) prod.appendChild(el("span", "muted small hlp-fulltitle", r.fullTitle));
    prod.appendChild(el("span", "muted small", r.asin));
    var have = el("div", "hlp-have");
    have.appendChild(el("b", "", L.unitsText(L.pickMax(r))));
    have.appendChild(el("span", "muted small", data && data.open.some(function (b) { return b.press && b.press.step === "figures" && b.press.asins.indexOf(r.asin) >= 0 && Date.now() - b.press.at <= L.PRESS_SLOW_MS; }) ? "in House - updating" : "in House")); // B-3036
    top.appendChild(prod); top.appendChild(have);
    row.appendChild(top);
    if (r.helper > 0) row.appendChild(el("div", "muted small", L.unitsText(r.helper) + " with the helper"));
    if (r.prep.onFile) row.appendChild(el("div", "small hlp-prep", r.prep.words || "Prep on file"));
    else row.appendChild(el("div", "small hlp-chip hlp-chip-warn hlp-noprep", "No prep on file"));
    var pkey = "shelf:" + r.asin;
    row.appendChild(editPrepButton(pkey, drawRows));
    if (prepOpen[pkey]) row.appendChild(prepPanelFor(lineFor(r.asin), pkey, drawRows));
    if (suggested && suggested.notes[r.asin]) row.appendChild(el("div", "muted small hlp-suggest-line", suggested.notes[r.asin])); // B-2957
    var u = ships[r.asin] || 0;
    if (u > 0) row.appendChild(el("div", "small hlp-chip hlp-chip-info", L.unitsText(u) + " already in a ScanPower batch not shipped yet"));
    var pick = el("div", "hlp-pick");
    var qty = U.input("number", { min: "0", max: String(L.pickMax(r)), step: "1", inputmode: "numeric", placeholder: "0" });
    qty.className = "pg-input hlp-qty"; qty.value = typed[r.asin] || "";
    qty.setAttribute("aria-label", "Units to send: " + (L.lineName(r) || r.asin));
    var msg = el("span", "hlp-err small", "");
    function sync() {
      if (qty.value === "") delete typed[r.asin]; else typed[r.asin] = qty.value;
      touched.add(r.asin); // B-3018
      var p = L.pickUnits(qty.value, r);
      msg.textContent = p.ok ? "" : p.error;
      row.classList.toggle("hlp-bad", !p.ok); row.classList.toggle("hlp-picked", p.ok && p.units > 0);
      drawBar();
    }
    qty.addEventListener("input", sync);
    pick.appendChild(qty);
    pick.appendChild(U.btn("All", "secondary-btn hlp-all", function () { qty.value = String(L.pickMax(r)); sync(); }));
    pick.appendChild(msg);
    row.appendChild(pick);
    var p0 = L.pickUnits(qty.value, r);
    msg.textContent = p0.ok ? "" : p0.error; row.classList.toggle("hlp-bad", !p0.ok); // B-3017: a draft can hold more than is in the House now
    row.classList.toggle("hlp-picked", p0.ok && p0.units > 0);
    return row;
  }
  function totals() { var tb = targetBatch(); return L.pickTotals(typed, shelfRows(), tb ? tb.rate : rate()); }
  function datesOn() { return !!(data && data.sheetDates); } // B-3021: an older computer does not keep them
  function bagsNow(body) { if (data && data.bags) body.bagPacks = f.bagBox.packs(); return body; } // B-2969
  function drawBags() {
    f.bagSec.hidden = !data.bags || !Object.keys(data.bags).length; // an older computer sends none
    f.bagBody.textContent = "";
    f.bagBody.appendChild(L.buildBagCounts(doc, data.bags, { inputClass: "pg-input", buttonClass: "secondary-btn", dayText: L.dayText, onSet: function (size, n) {
      return U.send("helperBagsSet", { size: size, n: n }, null).then(function (r) { return r && r.ok ? { ok: true } : { ok: false, error: (r && r.result && r.result.error) || (r && r.reason) || "" }; });
    } }));
  }
  function drawBar() {
    var t = totals();
    f.bagBox.update({ picks: t.errors ? [] : t.picks, rows: shelfRows(), bags: data && data.bags, disabled: sending });
    f.barText.textContent = t.errors ? "Fix the lines marked red." : t.units ? L.unitsText(t.units) + " unit" + (t.units === 1 ? "" : "s") + " picked - " + t.picks.length + " product" + (t.picks.length === 1 ? "" : "s") + " - pay " + L.moneyText(t.pay) + (t.noPrep ? " - " + t.noPrep + " with no prep on file" : "") : "Nothing picked.";
    var known = H().drafts ? H().drafts() : null; // null = the computer needs the new version
    var pr = !!(H().canPrint && H().canPrint()); // B-3019
    f.drafts.update(known || [], pr);
    f.draftBtn.hidden = !known || !Object.keys(typed).length;
    f.draftBtn.disabled = sending || draftSaving || !!pressUnsure();
    f.draftBtn.textContent = draftSaving ? "Saving..." : "Save draft";
    f.dates.node.hidden = !datesOn() || !Object.keys(typed).length || !!target;
    f.dates.lock(sending || draftSaving);
    f.printBtn.hidden = f.draftBtn.hidden || !pr;
    f.printBtn.disabled = f.draftBtn.disabled || printing || !t.units || !!t.errors || f.bagBox.bad();
    f.printBtn.textContent = printing ? "Making it..." : "Print sheet";
    f.round.update({ suggest: suggested && suggested.suggest, units: new Map(t.picks.map(function (p) { return [p.asin, p.units]; })), touched: touched, show: !sending && !t.errors && !target && !pressUnsure() }); // B-3018
    f.sendBtn.disabled = sending || draftSaving || !t.units || !!t.errors || f.bagBox.bad();
    f.clearBtn.hidden = !Object.keys(typed).length && !draft;
  }
  function formMoved(was) { if (sending || draftSaving) return true; if (formSig() === was) return false; note("warn", "The picks changed - press Send again."); return true; }
  async function doSend() {
    var t = totals();
    if (!t.picks.length || t.errors || sending || draftSaving || f.bagBox.bad()) return;
    var tb = targetBatch();
    if (target && !tb) { // the batch is not out any more: never fall through to a NEW batch
      if (addForm && addForm.unsure) { resolveUnsure(); note("warn", "The last add has no answer yet - look at the batch before pressing again."); return; }
      target = ""; drawSendHead(); note("warn", "That batch is not out any more - pick a batch again."); return;
    }
    if (tb && sendForm && sendForm.unsure) { resolveUnsure(); note("warn", "The last Send has no answer yet - look at the Pipeline before pressing again."); return; }
    if (tb) return doAdd(tb, t);
    var was = formSig();
    var asked = typeof inPageConfirm === "function" ? inPageConfirm(f.sendBtn, "Send " + L.unitsText(t.units) + " units to " + (data ? data.name : "the helper") + "? They leave the House now." + (f.bagBox.text() ? " " + f.bagBox.text() : ""), { yes: "Yes, send it", no: "Not yet" }) : Promise.resolve(false);
    if (!(await asked) || formMoved(was)) return;
    if (!sendForm) sendForm = { id: draft ? draft.id : L.newBatchId(), unsure: false }; // made once per form, kept until "done"
    sending = true; drawBar();
    startPress(sendForm.id, { kind: "send", id: sendForm.id, units: t.units });
    var r = await U.send("helperSend", bagsNow(Object.assign({ batchId: sendForm.id, picks: t.picks }, datesOn() ? { dates: f.dates.get() } : {})), f.sendBtn);
    sending = false;
    endPress(sendForm.id); drawOut();
    if (r.ok && r.result && r.result.batch) { // only an answer that holds the batch is "done"; a too-long or empty answer is "no answer yet" (the form and its id stay)
      var b = r.result.batch;
      clearPicks();
      note(r.result.pending ? "info" : "good", r.result.pending ? L.pendingText(r.result) : "Batch #" + b.no + " sent - " + L.unitsText(b.lines.reduce(function (s, l) { return s + l.units; }, 0)) + " units.", r.result.pending ? "" : b.id);
      if (!r.result.pending) showSheet(b);
      drawRows();
      return;
    }
    if (!r.ok && r.result) { U.say(r); drawBar(); return; } // a refusal: nothing was saved, the same id stays
    sendForm.unsure = true; // no answer: look before anything else, never a new id
    note("warn", "No answer yet - the phone cannot tell if the batch went through. Wait a minute and open this page again before pressing Send; if it did go, it will not go twice.");
    U.send("helperFinish", {}, null);
    drawBar();
    resolveUnsure(); // the republished data may already hold the batch (it can arrive before the press's own answer is given up on)
  }

  async function doAdd(tb, t) {
    var was = formSig();
    var asked = typeof inPageConfirm === "function" ? inPageConfirm(f.sendBtn, "Add " + L.unitsText(t.units) + " units to Batch #" + tb.no + "? They leave the House now." + (f.bagBox.text() ? " " + f.bagBox.text() : ""), { yes: "Yes, add them", no: "Not yet" }) : Promise.resolve(false);
    if (!(await asked) || formMoved(was)) return;
    if (!addForm || addForm.batchId !== tb.id) addForm = { id: draft ? draft.addId : L.newAddId(), batchId: tb.id, unsure: false }; // made once per form, kept until "done"
    sending = true; drawBar();
    startPress(tb.id, { kind: "add", id: addForm.id, units: t.units });
    var r = await U.send("helperAdd", bagsNow({ batchId: tb.id, addId: addForm.id, picks: t.picks }), f.sendBtn);
    sending = false;
    endPress(tb.id); drawOut();
    if (r.ok && r.result && r.result.batch) {
      var b = r.result.batch;
      clearPicks(); target = "";
      note(r.result.pending ? "info" : "good", r.result.pending ? L.pendingText(r.result) : "Added " + L.unitsText(L.sentUnits(r.result, tb.id, t.units)) + " unit" + (t.units === 1 ? "" : "s") + " to Batch #" + (b.no || tb.no) + ". Print the sheet again.", r.result.pending ? "" : tb.id);
      drawSendHead(); drawRows();
      return;
    }
    if (!r.ok && r.result) { U.say(r); drawBar(); return; } // a refusal: nothing was saved, the same id stays
    addForm.unsure = true; // no answer: look before anything else, never a new id
    note("warn", "No answer yet - the phone cannot tell if the add went through. Wait a minute and open this page again before pressing again; if it did go, it will not go twice.");
    U.send("helperFinish", {}, null);
    drawSendHead(); drawBar();
    resolveUnsure();
  }

  // ---- pay ----
  function drawPay() {
    f.payBody.textContent = "";
    drawGustoPay(); // B-2972
    var owed = data.owed;
    if (!owed.items.length) { f.payBody.appendChild(el("p", "muted small", "Nothing to pay.")); return; }
    owed.items.forEach(function (it) {
      var row = el("div", "hlp-payrow");
      row.appendChild(el("span", "hlp-pay-t", "Batch #" + it.no + " - back " + L.dayText(it.at) + " - " + L.unitsText(it.units) + " units"));
      row.appendChild(el("b", "hlp-pay-m", L.moneyText(it.pay)));
      var btn = U.btn("Mark paid", "secondary-btn", function () { U.send("helperMarkPaid", { which: [{ batchId: it.batchId, returnId: it.returnId }] }, btn).then(function (r) { if (r.ok) note("good", "Marked paid. Paid on the record only - no money moves from here."); else U.say(r); }); });
      row.appendChild(btn);
      f.payBody.appendChild(row);
    });
    var all = U.btn("Mark all paid - " + L.moneyText(owed.total), "primary-btn", function () { U.send("helperMarkPaid", { which: "all" }, all).then(function (r) { if (r.ok) note("good", "Marked paid. Paid on the record only - no money moves from here."); else U.say(r); }); });
    f.payBody.appendChild(all);
  }

  // B-2972: the weekly Gusto payment, above the returns owed (remote/helper-pay-view.js)
  function drawGustoPay() {
    if (!root.ShopperHelperPay || !data.pay) return;
    var host = f.gustoPay || (f.gustoPay = el("div")); // one node, kept: a press's answer lands on the card that is showing
    f.payBody.appendChild(host);
    root.ShopperHelperPay.draw(host, data.pay, { btn: "secondary-btn", primary: "primary-btn", redraw: function () {}, press: function (name, payload) {
      return U.send("helperPay" + name.charAt(0).toUpperCase() + name.slice(1), payload, null).then(function (r) { return (r && r.result) || { ok: false }; });
    } });
  }

  // ---- the print sheet: opens over the page; window.print() prints only it ----
  function printBatch(id) {
    var b = (data ? data.open.concat(data.earlier) : []).filter(function (x) { return x.id === id; })[0];
    if (b) showSheet(b);
  }
  function showSheet(b) {
    var old = doc.querySelector(".hlp-sheet-overlay");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var ov = el("div", "hlp-sheet-overlay");
    var bar = el("div", "hlp-sheet-bar");
    var close = U.btn("Close", "secondary-btn", function () { doc.body.classList.remove("hlp-printing"); if (ov.parentNode) ov.parentNode.removeChild(ov); });
    var pr = U.btn("Print", "primary-btn", function () { doc.body.classList.add("hlp-printing"); try { root.print(); } catch (e) { /* the browser's own menu prints too */ } });
    bar.appendChild(close); bar.appendChild(pr);
    ov.appendChild(bar);
    ov.appendChild(L.buildSheet(doc, L.sheetModel(b, Date.now())));
    doc.body.appendChild(ov);
    doc.body.classList.add("hlp-printing");
  }

  root.ShopperHelperSheet = Object.freeze({ show: showSheet }); // B-3019: the Pipeline tab prints a draft with the same sheet

  // ---- data in ----
  function editing() { if (pane.querySelector(".hpp-panel")) return true; /* B-2852: an open Edit prep panel is never redrawn from under him */ var a = doc.activeElement; return !!(a && pane.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "checkbox"); }
  function render(p) {
    var d = U.pageData(p, "helper");
    var sh = U.pageData(p, "helperShipments");
    var s = JSON.stringify([d, sh]);
    if (s === sig) return;
    if (editing()) { redrawLater = true; return; } // never throw away what is being typed
    sig = s;
    data = d;
    ships = sh && sh.byAsin ? sh.byAsin : {};
    watchPresses(); // B-3036
    drawAll();
  }
  function flushRedraw() { if (redrawLater) setTimeout(function () { if (!editing()) { redrawLater = false; var p = root.lastPayload || (typeof lastPayload !== "undefined" ? lastPayload : null); if (p) { sig = ""; render(p); } } }, 50); }
  doc.addEventListener("focusout", flushRedraw);
  function shown() {
    if (!finishSent) { finishSent = true; U.send("helperFinish", {}, null); } // a press that stopped half way is finished from its record
    var p = root.lastPayload || (typeof lastPayload !== "undefined" ? lastPayload : null);
    if (p) { sig = ""; render(p); }
  }

  build();
  drawAll();
  P.register("helper", { pane: pane, render: render, shown: shown });
})(self);
