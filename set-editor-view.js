// remote/set-editor-view.js - B-2512 (n1130): "Make an ASIN a set" on the phone (the laptop's Buy Queue card, buyqueue/set-editor.js).
// A full-height sheet: ASIN -> its stored set (or its Source Database link as part 1) -> 2 to 4 listing rows -> Save / Remove set / Cancel.
// The phone only gathers the rows and prints what the laptop says (commands multiSourceGet / multiSourceSave / multiSourceRemove ->
// background/multi-source-handlers.js): the laptop validates and saves the set, updates the ASIN's Source Database row and reads both back;
// the Ledger Order Lines it disagrees with are only listed. Opened from the Buy Queue tab's More menu and from a line's "Edit set".
// textContent only. Classic script; styles in set-editor-view.css.
(function (root) {
  "use strict";
  var doc = root.document;
  if (!doc) return;
  var MAX = 4;
  var OFFLINE = "The computer isn't connected - the set editor needs it.";
  var sheet = null, el = {}, seq = 0, busy = false, isSet = false;

  function mk(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
  function ensureCss() {
    if (doc.querySelector("link[data-sev-css]")) return;
    var l = doc.createElement("link");
    l.rel = "stylesheet"; l.href = "set-editor-view.css"; l.setAttribute("data-sev-css", "1");
    doc.head.appendChild(l);
  }
  function toast(t, bad) { try { if (typeof root.toast === "function") root.toast(t, !!bad); } catch (e) { /* no toast */ } }
  function label(o) { try { if (typeof root.REMOTE_LABELS !== "undefined") Object.assign(root.REMOTE_LABELS, o); } catch (e) { /* cosmetic */ } }
  label({ multiSourceGet: "Set editor: look up", multiSourceSave: "Set editor: save", multiSourceRemove: "Set editor: remove" });

  // One command through the quiet send (offline gate + 60 s take-back). -> { ok, result, reason }
  async function run(name, body) {
    var M = root.ShopperManualPrint;
    if (!M || typeof M.runCommand !== "function") return { ok: false, reason: OFFLINE };
    var out = await M.runCommand(name, body || {}, { followPick: true });
    var res = out && out.result && typeof out.result === "object" ? out.result : null;
    if (!out || out.status === "offline" || out.status === "not sent") return { ok: false, reason: OFFLINE };
    if (out.status === "timeout") return { ok: false, reason: "The computer did not answer in 3 minutes." };
    if (out.status !== "done") return { ok: false, reason: String(out.reason || (res && (res.reason || res.error)) || "The computer refused.").slice(0, 200), result: res };
    if (res && res.truncated) return { ok: false, reason: "The computer's answer was too long to show - check the laptop's Buy Queue page." };
    if (res && res.ok === false) return { ok: false, reason: String(res.reason || res.error || "The computer refused.").slice(0, 200), result: res };
    return { ok: true, result: res };
  }

  // B-2753 (n1211): the row builder takes its container, so the phone's Tracked Leads "Set listing" box uses the SAME rows (exposed as ShopperSetEditorPhone.rowsKit).
  function addRowTo(rowsEl, addBtn, url, pieces, pack) {
    if (!rowsEl || rowsEl.children.length >= MAX) return;
    var n = rowsEl.children.length + 1;
    var row = mk("div", "sev-row");
    row.appendChild(mk("div", "sev-row-head", "Listing " + n + (n === 1 ? " (becomes the Main source)" : "")));
    var u = mk("input", "sev-url"); u.type = "url"; u.setAttribute("inputmode", "url"); u.placeholder = "https://... (one listing of the set)"; u.value = url || ""; u.setAttribute("aria-label", "Listing " + n + " link"); u.autocapitalize = "off"; u.spellcheck = false;
    var nums = mk("div", "sev-nums");
    var l1 = mk("label", "sev-num", "Pieces per Amazon unit");
    var p = mk("input", "sev-pieces"); p.type = "number"; p.min = "1"; p.step = "1"; p.inputMode = "numeric"; p.value = String(pieces == null ? 1 : pieces); l1.appendChild(p);
    var l2 = mk("label", "sev-num", "Pack on the listing");
    var k = mk("input", "sev-pack"); k.type = "number"; k.min = "1"; k.step = "1"; k.inputMode = "numeric"; k.value = String(pack == null ? 1 : pack); l2.appendChild(k);
    nums.appendChild(l1); nums.appendChild(l2);
    row.appendChild(u); row.appendChild(nums);
    rowsEl.appendChild(row);
    if (addBtn) addBtn.hidden = rowsEl.children.length >= MAX;
  }
  function fillTo(rowsEl, addBtn, parts) {
    rowsEl.textContent = "";
    (parts || []).slice(0, MAX).forEach(function (p) { addRowTo(rowsEl, addBtn, p.url, p.pieces, p.packOnListing); });
    if (addBtn) addBtn.hidden = rowsEl.children.length >= MAX;
  }
  function readFrom(rowsEl) {
    return Array.prototype.map.call(rowsEl ? rowsEl.children : [], function (r) {
      var pk = parseInt(r.querySelector(".sev-pack").value, 10);
      return { url: r.querySelector(".sev-url").value.trim(), pieces: parseInt(r.querySelector(".sev-pieces").value, 10), packOnListing: Number.isInteger(pk) && pk >= 1 ? pk : 1 };
    });
  }
  // "" when the rows can be sent, else the words (the laptop checks again)
  function checkParts(parts) {
    var bad = !parts || parts.length < 2 || parts.some(function (p) { return !/^https:\/\//i.test(p.url) || !Number.isInteger(p.pieces) || p.pieces < 1; });
    return bad ? "A set needs at least 2 listings, each with an https link and a whole number of pieces (1 or more)." : "";
  }
  function addRow(url, pieces, pack) { addRowTo(el.rows, el.add, url, pieces, pack); }
  function fill(parts) { fillTo(el.rows, el.add, parts); }
  function readParts() { return readFrom(el.rows); }
  function say(t, bad) { el.state.textContent = t || ""; el.state.classList.toggle("sev-bad", !!bad); }
  function list(ul, items, cls) { ul.textContent = ""; items.forEach(function (t) { ul.appendChild(mk("li", cls || "", t)); }); ul.hidden = !items.length; }

  function build() {
    ensureCss();
    sheet = mk("div", "sev-root");
    sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", "Make an ASIN a set");
    sheet.hidden = true;
    sheet.appendChild(mk("div", "sev-scrim")).addEventListener("click", close);
    var box = mk("div", "sev-sheet");
    var head = mk("div", "sev-head");
    head.appendChild(mk("div", "sev-h", "Make an ASIN a set"));
    var x = mk("button", "ghost-btn sev-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", close);
    head.appendChild(x);
    box.appendChild(head);
    var body = mk("div", "sev-body");
    var lab = mk("label", "sev-asin", "ASIN");
    el.asin = mk("input", "sev-asin-in"); el.asin.type = "text"; el.asin.maxLength = 10; el.asin.placeholder = "B0XXXXXXXX"; el.asin.autocapitalize = "characters"; el.asin.spellcheck = false;
    lab.appendChild(el.asin);
    body.appendChild(lab);
    el.note = mk("p", "sev-note", "Type the ASIN. A stored set shows its listings; otherwise listing 1 is the Source Database link.");
    body.appendChild(el.note);
    el.rows = mk("div", "sev-rows");
    body.appendChild(el.rows);
    el.add = mk("button", "secondary-btn sev-add", "+ Add listing"); el.add.type = "button"; el.add.addEventListener("click", function () { addRow(); });
    body.appendChild(el.add);
    body.appendChild(mk("p", "sev-note", "One row per listing: its link, how many pieces of it make ONE Amazon unit, and the pack on that listing (1 unless it is itself a multi-pack). Listing 1 also becomes the ASIN's Main source on the Source Database."));
    el.state = mk("p", "sev-state"); el.state.setAttribute("role", "status");
    body.appendChild(el.state);
    el.result = mk("ul", "sev-list"); el.result.hidden = true;
    body.appendChild(el.result);
    el.findHead = mk("p", "sev-state"); el.findHead.hidden = true;
    body.appendChild(el.findHead);
    el.find = mk("ul", "sev-list"); el.find.hidden = true;
    body.appendChild(el.find);
    box.appendChild(body);
    var foot = mk("div", "sev-foot");
    el.save = mk("button", "primary-btn sev-save", "Save"); el.save.type = "button"; el.save.disabled = true; el.save.addEventListener("click", save);
    el.remove = mk("button", "secondary-btn danger-btn sev-remove", "Remove set"); el.remove.type = "button"; el.remove.hidden = true; el.remove.addEventListener("click", remove);
    var cancel = mk("button", "secondary-btn sev-cancel", "Cancel"); cancel.type = "button"; cancel.addEventListener("click", close);
    foot.appendChild(el.save); foot.appendChild(el.remove); foot.appendChild(cancel);
    box.appendChild(foot);
    sheet.appendChild(box);
    doc.body.appendChild(sheet);
    el.asin.addEventListener("input", function () {
      el.asin.value = el.asin.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
      if (/^[A-Z0-9]{10}$/.test(el.asin.value)) load(el.asin.value); else { el.save.disabled = true; el.remove.hidden = true; }
    });
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape" && sheet && !sheet.hidden) close(); });
  }

  async function load(asin) {
    var mine = ++seq;
    el.note.textContent = "Looking it up...";
    el.save.disabled = true;
    var r = await run("multiSourceGet", { asin: asin });
    if (mine !== seq) return;
    if (!r.ok) { el.note.textContent = r.reason; return; }
    var res = r.result || {};
    var p = res.prefill || res;
    fill(p.parts || []);
    isSet = p.source === "set";
    var title = p.sourceRow && p.sourceRow.title ? String(p.sourceRow.title).slice(0, 80) + " - " : "";
    el.note.textContent = title + (isSet ? "A set is stored for this ASIN - its listings are below. Change them and Save, or Remove set."
      : p.source === "source" ? "Not a set yet. Listing 1 is its Source Database link; fill in listing 2."
      : p.inSourceDatabase ? "Not a set yet, and its Source Database row has no link - fill in each listing."
      : "Not a set yet, and not on the Source Database - the set is saved and no row is added.");
    el.remove.hidden = !isSet;
    el.save.disabled = !!res.busy;
    say(res.busy ? "A Buy Queue run is buying this ASIN right now - Save is off until it has finished or stopped." : "", !!res.busy);
  }

  async function save() {
    if (busy) return;
    var asin = el.asin.value.trim().toUpperCase();
    var parts = readParts();
    var bad = checkParts(parts);
    if (!/^[A-Z0-9]{10}$/.test(asin)) { say("Type the 10-character ASIN.", true); return; }
    if (bad) { say(bad, true); return; }
    busy = true; el.save.disabled = true; say("Saving the set and the Source Database row...");
    var r = await run("multiSourceSave", { asin: asin, parts: parts });
    busy = false; el.save.disabled = false;
    if (!r.ok) { say(r.reason, true); return; }
    var res = r.result || {};
    say("Saved.");
    list(el.result, res.lines || [], "sev-good");
    var f = res.findings || {}, rows = Array.isArray(f.rows) ? f.rows : [];
    list(el.find, rows.map(function (x) { return "#" + x.orderNumber + (x.sheetRow ? " (row " + x.sheetRow + ")" : "") + " - cart " + x.cartQty + ", Items Per Unit " + x.itemsPerUnit + ", sellable " + x.sellable + (x.set ? ", " + x.set : "") + " - " + x.why; }));
    var total = Number(f.total) || 0;
    el.findHead.textContent = total ? total + " line" + (total === 1 ? "" : "s") + " on Ledger Order Lines to check on the record" + (total > rows.length ? " (first " + rows.length + " shown)" : "") + " - nothing was changed:" : "";
    el.findHead.hidden = !total;
    el.remove.hidden = false; isSet = true;
    toast("Set saved.");
  }

  async function remove() {
    if (busy) return;
    var asin = el.asin.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return;
    if (typeof root.inPageConfirm === "function" && !(await root.inPageConfirm(el.remove, "Remove the set for " + asin + "? The Source Database row stays as it is."))) return;
    busy = true; say("Removing...");
    var r = await run("multiSourceRemove", { asin: asin });
    busy = false;
    if (!r.ok) { say(r.reason, true); return; }
    var res = r.result || {};
    say(res.removed ? "Set removed." : "That ASIN was not a set.");
    list(el.result, res.lines || [], "sev-good");
    el.find.hidden = true; el.findHead.hidden = true; el.remove.hidden = true; isSet = false;
    toast("Set removed.");
    load(asin);
  }

  function open(asin) {
    if (!sheet) build();
    sheet.hidden = false;
    fill([{ url: "", pieces: 1, packOnListing: 1 }, { url: "", pieces: 1, packOnListing: 1 }]);
    el.save.disabled = true; el.remove.hidden = true; say(""); list(el.result, []); list(el.find, []); el.findHead.hidden = true;
    el.note.textContent = "Type the ASIN. A stored set shows its listings; otherwise listing 1 is the Source Database link.";
    var a = String(asin || "").trim().toUpperCase();
    el.asin.value = /^[A-Z0-9]{10}$/.test(a) ? a : "";
    if (el.asin.value) load(el.asin.value);
    try { (el.asin.value ? el.rows.querySelector(".sev-url") : el.asin).focus(); } catch (e) { /* focus is a convenience */ }
  }
  function close() { if (sheet) sheet.hidden = true; seq++; }

  // B-2753: the row kit for the Tracked Leads add box (the same rows, the same check; the styles load with the first use)
  var rowsKit = Object.freeze({ MAX: MAX, addRow: addRowTo, fill: fillTo, read: readFrom, check: checkParts, ensureCss: ensureCss });
  root.ShopperSetEditorPhone = Object.freeze({ open: open, close: close, rowsKit: rowsKit });
})(self);
