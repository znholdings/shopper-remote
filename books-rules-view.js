// remote/books-rules-view.js - B-1792 / B-1797 (v2.0.135): Books rules on the phone (the laptop's books/rules.html, Settings > Books).
// payload.pages.booksRules = { at, total, fields:[matchField], rules:[{key, account, count, note, ruleId, matchField, pattern, priority, active}], loans:[{id, label, removeText, tableRows, match, ...}], accounts:[[code, name]] }.
// What the phone can do (B-2546): ONE list of the rules - a tap on a line opens that rule's account picker and On / Off switch; "Save rule changes"
// sends the whole list (ShopperBooksActions.saveRules -> booksRulesSet, behind a confirm). Add a rule and the loans (Edit / Remove, each behind
// a confirm) are drawn once below by remote/books-actions-view.js. Learn from bench / Fill bench / Shadow import (files) stay on the computer.
// DOM API, textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  var pane = doc.getElementById("booksRulesPane");
  if (!P || !pane) return;
  var U = P.ui;
  if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { booksRulesAdd: "Books rules: add", booksRuleSave: "Books rules: save one", booksRulesSet: "Books rules: save", booksLoanSet: "Books loan: save", booksLoanRemove: "Books loan: remove" });
  var sig = "\u0000";
  var ruleQuery = ""; // the search box keeps its text across redraws (B-2074)
  var openIds = {}; // B-2573: ruleId -> true while that rule's editor is open; kept across redraws like ruleQuery, cleared when a Save lands
  var edits = {}; // B-2546: ruleId -> { only the fields the phone changed: account, active, matchField, pattern, priority, note } and not saved yet and not saved yet; kept across redraws like ruleQuery

  function accName(a) { return Array.isArray(a) ? String(a[1] || "") : String((a && a.name) || ""); }
  function accCode(a) { return Array.isArray(a) ? String(a[0]) : String((a && a.code) || ""); }

  var lastP = null;
  function render(p) {
    lastP = p;
    var d = U.pageData(p, "booksRules");
    var s = JSON.stringify(d);
    if (s === sig) return;
    sig = s;
    // Never redraw under a finger.
    var ae = doc.activeElement;
    if (ae && pane.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) { sig = "\u0000"; return; }
    pane.textContent = "";
    if (!d) {
      var w = U.section("Books rules");
      w.appendChild(U.el("p", "muted", "The rules load from the computer..."));
      pane.appendChild(w);
      return;
    }
    var rules = Array.isArray(d.rules) ? d.rules.slice(0, 200) : [];
    var rs = U.section("Rules");
    rs.firstChild.appendChild(doc.createTextNode(" "));
    rs.firstChild.appendChild(U.el("span", "count", rules.length));
    if (!rules.length) rs.appendChild(U.el("p", "muted small", "No rules yet."));
    // B-2074: one line per rule - "MERCHANT -> 6140 Software (9)"; a tap shows the note. A search above filters by key / account / note.
    var names = {};
    (Array.isArray(d.accounts) ? d.accounts : []).forEach(function (a) { names[accCode(a)] = accName(a); });
    var search = doc.createElement("input");
    search.type = "search";
    search.className = "pg-rule-search";
    search.placeholder = "Search rules";
    search.setAttribute("aria-label", "Search rules");
    search.value = ruleQuery;
    rs.appendChild(search);
    var items = [];
    var save = doc.createElement("button"); // B-2546: the one Save sits under the search box (69 rules is a long scroll)
    save.className = "secondary-btn pg-rules-save";
    if (rules.length) rs.appendChild(save);
    function ruleText(r, e) {
      var acc = e && e.account !== undefined ? e.account : r.account;
      var code = String(acc == null ? "" : acc).slice(0, 20);
      var first = String(names[code] || "").trim().split(/\s+/)[0] || "";
      var off = e && e.active !== undefined ? e.active === false : r.active === false;
      var key = e && e.pattern !== undefined && e.pattern !== String(r.pattern == null ? "" : r.pattern) ? e.pattern : r.key; // B-2548a: an edited pattern shows on the line
      return String(key).slice(0, 120) + " \u2192 " + code + (first ? " " + first : "") + (r.count ? " (" + r.count + ")" : "") + (off ? " \u00b7 off" : "");
    }
    // B-2548a: what a rule is today, in the shape the editor holds it (strings for the text boxes).
    function base(r) {
      return { account: String(r.account == null ? "" : r.account).slice(0, 20), active: r.active !== false, matchField: String(r.matchField || ""), pattern: String(r.pattern == null ? "" : r.pattern), priority: r.priority === "" || r.priority == null ? "" : String(r.priority), note: String(r.note == null ? "" : r.note) };
    }
    function changed(r) {
      var e = edits[r.ruleId];
      if (!e) return false;
      var b = base(r);
      return Object.keys(b).some(function (k) { return e[k] !== undefined && String(e[k]) !== String(b[k]); }) ;
    }
    function countChanged() { return rules.filter(function (r) { return r.ruleId && changed(r); }).length; }
    function drawSave() {
      var n = countChanged();
      save.textContent = "Save rule changes (" + n + ")";
      save.disabled = !n;
    }
    rules.forEach(function (r) {
      var code = String(r.account == null ? "" : r.account).slice(0, 20);
      var text = ruleText(r, null);
      var row = U.el("div", "line pg-rule", text);
      var note = r.note ? String(r.note).slice(0, 200) : "";
      if (note) row.title = note;
      var noteEl = null;
      var editEl = null;
      if (r.ruleId) {
        var id = String(r.ruleId);
        editEl = U.el("div", "pg-rule-edit");
        editEl.hidden = !openIds[id]; // B-2573: a redraw keeps the editor the finger opened
        var b0 = base(r);
        var cur = function () { return Object.assign({}, b0, edits[id] || {}); };
        var words = (root.ShopperBooksActions && root.ShopperBooksActions.matchWords) || {};
        var fld = function (caption, node) { var w = doc.createElement("label"); w.className = "pg-rule-fld"; var c = U.el("span", "muted small", caption); w.appendChild(c); w.appendChild(node); return w; };
        var accSel = doc.createElement("select");
        accSel.className = "pg-rule-acct";
        accSel.setAttribute("aria-label", "Account for " + String(r.key).slice(0, 40));
        var accList = (Array.isArray(d.accounts) ? d.accounts : []).map(function (a) { return [accCode(a), accCode(a) + " " + accName(a)]; });
        if (code && !accList.some(function (a) { return a[0] === code; })) accList.unshift([code, code]);
        accList.forEach(function (a) { var o = doc.createElement("option"); o.value = a[0]; o.textContent = a[1]; accSel.appendChild(o); });
        accSel.value = cur().account;
        var fieldList = (Array.isArray(d.fields) ? d.fields : []).map(String);
        if (b0.matchField && fieldList.indexOf(b0.matchField) < 0) fieldList.unshift(b0.matchField);
        var mfSel = doc.createElement("select");
        mfSel.className = "pg-rule-field";
        mfSel.setAttribute("aria-label", "Match on for " + String(r.key).slice(0, 40));
        fieldList.forEach(function (m) { var o = doc.createElement("option"); o.value = m; o.textContent = words[m] || m; mfSel.appendChild(o); });
        mfSel.value = cur().matchField;
        var patIn = doc.createElement("input");
        patIn.type = "text"; patIn.className = "pg-rule-pattern"; patIn.maxLength = 500;
        patIn.setAttribute("aria-label", "Pattern for " + String(r.key).slice(0, 40));
        patIn.value = cur().pattern;
        var priIn = doc.createElement("input");
        priIn.type = "text"; priIn.className = "pg-rule-priority"; priIn.setAttribute("inputmode", "numeric");
        priIn.setAttribute("aria-label", "Priority for " + String(r.key).slice(0, 40));
        priIn.value = cur().priority;
        var noteIn = doc.createElement("input");
        noteIn.type = "text"; noteIn.className = "pg-rule-notein"; noteIn.maxLength = 200;
        noteIn.setAttribute("aria-label", "Note for " + String(r.key).slice(0, 40));
        noteIn.value = cur().note;
        var onoff = doc.createElement("button");
        onoff.type = "button";
        onoff.className = "secondary-btn pg-rule-onoff";
        var drawOnOff = function () { var on = cur().active !== false; onoff.textContent = on ? "On" : "Off"; onoff.setAttribute("aria-pressed", on ? "true" : "false"); };
        drawOnOff();
        var touch = function (patch) {
          // Review fix: keep ONLY the fields the phone changed, against the rule as it is now (a laptop edit to another field must survive a phone Save).
          var e = Object.assign({}, edits[id], patch);
          Object.keys(e).forEach(function (k) { if (String(e[k]) === String(b0[k])) delete e[k]; });
          if (Object.keys(e).length) edits[id] = e; else delete edits[id];
          row.textContent = ruleText(r, edits[id] || null);
          drawOnOff();
          drawSave();
        };
        accSel.addEventListener("change", function () { touch({ account: accSel.value }); });
        mfSel.addEventListener("change", function () { touch({ matchField: mfSel.value }); });
        patIn.addEventListener("input", function () { touch({ pattern: patIn.value }); });
        priIn.addEventListener("input", function () { touch({ priority: priIn.value }); });
        noteIn.addEventListener("input", function () { touch({ note: noteIn.value }); });
        onoff.addEventListener("click", function () { touch({ active: cur().active === false }); });
        editEl.appendChild(fld("Account", accSel));
        editEl.appendChild(onoff);
        editEl.appendChild(fld("Match on", mfSel));
        editEl.appendChild(fld("Pattern", patIn));
        editEl.appendChild(fld("Priority (lower runs first)", priIn));
        editEl.appendChild(fld("Note", noteIn));
      }
      if (r.ruleId && edits[r.ruleId] && changed(r)) row.textContent = ruleText(r, edits[r.ruleId]);
      row.addEventListener("click", function () { if (editEl) { editEl.hidden = !editEl.hidden; if (editEl.hidden) delete openIds[r.ruleId]; else openIds[r.ruleId] = true; } else if (noteEl) noteEl.hidden = !noteEl.hidden; });
      if (!editEl && note) { noteEl = U.el("div", "muted small pg-rule-note", note); noteEl.hidden = true; }
      rs.appendChild(row);
      if (editEl) rs.appendChild(editEl);
      if (noteEl) rs.appendChild(noteEl);
      items.push({ id: r.ruleId ? String(r.ruleId) : "", row: row, editEl: editEl, noteEl: noteEl, hay: (text + " " + (names[code] || "") + " " + note).toLowerCase() });
    });
    function applyFilter() {
      ruleQuery = search.value;
      var q = ruleQuery.trim().toLowerCase();
      items.forEach(function (it) {
        var ed = it.id ? edits[it.id] : null; // B-2573: an edited pattern / note is searchable too
        var hay = ed ? it.hay + " " + String(ed.pattern == null ? "" : ed.pattern).toLowerCase() + " " + String(ed.note == null ? "" : ed.note).toLowerCase() : it.hay;
        var miss = !!q && hay.indexOf(q) < 0;
        it.row.classList.toggle("pg-rule-miss", miss);
        if (it.noteEl) it.noteEl.classList.toggle("pg-rule-miss", miss);
        if (it.editEl) it.editEl.classList.toggle("pg-rule-miss", miss);
      });
    }
    search.addEventListener("input", applyFilter);
    applyFilter();
    // B-2546: one Save for the whole list (the guard, the "every rule off" refusal and the confirm live in ShopperBooksActions.saveRules).
    save.type = "button";
    save.addEventListener("click", function () {
      var A = root.ShopperBooksActions;
      if (!A || !A.saveRules) { U.toast("Not ready - try again in a moment.", true); return; }
      var sent = JSON.parse(JSON.stringify(edits)); // B-2573: what this Save sends; an edit typed while it runs must survive
      Promise.resolve(A.saveRules(save, d, edits)).then(function (res) {
        if (res && res.ok) {
          Object.keys(edits).forEach(function (k) { if (JSON.stringify(edits[k]) === JSON.stringify(sent[k])) delete edits[k]; });
          openIds = {};
          sig = "\u0000"; if (lastP) render(lastP);
        }
      });
    });
    drawSave();
    pane.appendChild(rs);

    // Add a rule and the loans (drawn once): remote/books-actions-view.js (ShopperBooksActions.renderRules) draws into this host.
    var host = doc.createElement("div");
    host.id = "booksRulesActionsHost";
    pane.appendChild(host);
    if (root.ShopperBooksActions && root.ShopperBooksActions.renderRules && lastP) root.ShopperBooksActions.renderRules(host, lastP);
  }

  P.register("booksrules", { pane: pane, render: render });
  render(null);
})(self);
