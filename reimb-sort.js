// lib/reimb-sort.js - B-2903. The screen-only sort of the Reimbursements "Ready to file" list (laptop page + phone). A CLASSIC script (the phone and the page
// cannot import ES modules). remote/reimb-sort.js is a BYTE COPY of this file (the phone publishes only top-level remote/ files); test v20313-b2903 pins them equal.
// The stored list, the filer's order and the phone payload are never touched: this only orders what is drawn.
//   ShopperReimbSort.CHOICES                 [{ by, label }] in the order the buttons show: Priority, Value, Units, Deadline
//   ShopperReimbSort.KEY                     the name the choice is kept under (chrome.storage.local on the laptop, localStorage on the phone) - per computer / phone
//   ShopperReimbSort.clean(v)                -> { by, dir } from anything stored; unknown / bad -> Priority (given order), dir 1
//   ShopperReimbSort.press(cur, by)          -> the choice after a press: the same one again flips (dir -1), another starts at dir 1
//   ShopperReimbSort.sortRows(rows, by, dir) -> a NEW array. priority = the given order; value / units high to low; deadline soonest first (no date last, either way);
//                                               dir -1 flips; ties keep the given order (stable); the rows are not mutated.
(function (root) {
  "use strict";
  var CHOICES = [{ by: "priority", label: "Priority" }, { by: "value", label: "Value" }, { by: "units", label: "Units" }, { by: "deadline", label: "Deadline" }];
  var KEY = "shopperReimbReadySort";
  function known(by) { for (var i = 0; i < CHOICES.length; i++) if (CHOICES[i].by === by) return true; return false; }
  function clean(v) {
    var o = v && typeof v === "object" ? v : null;
    if (!o || !known(o.by) || o.by === "priority" && o.dir !== -1) return { by: "priority", dir: 1 };
    return { by: o.by, dir: o.dir === -1 ? -1 : 1 };
  }
  function press(cur, by) {
    var c = clean(cur);
    if (!known(by)) return c;
    return c.by === by ? { by: by, dir: c.dir === -1 ? 1 : -1 } : { by: by, dir: 1 };
  }
  function num(x) { var n = Number(x); return isFinite(n) ? n : 0; }
  function valueOf(r) { return r.value == null ? num(r.partValue) : num(r.value); }
  function dayOf(r) { var s = String((r && r.closes) || ""); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""; }
  function sortRows(rows, by, dir) {
    var list = Array.isArray(rows) ? rows.slice() : [];
    var d = dir === -1 ? -1 : 1;
    if (!known(by)) by = "priority";
    var tagged = list.map(function (r, i) { return { r: r, i: i }; });
    tagged.sort(function (a, b) {
      var c = 0;
      if (by === "value") c = valueOf(b.r) - valueOf(a.r);
      else if (by === "units") c = num(b.r.units) - num(a.r.units);
      else if (by === "deadline") {
        var x = dayOf(a.r), y = dayOf(b.r);
        if (x && y) c = x < y ? -1 : x > y ? 1 : 0;
        else if (x || y) return x ? -1 : 1; // no date is last, flipped or not
      }
      if (c) return c * d;
      return by === "priority" && d === -1 ? b.i - a.i : a.i - b.i; // ties: the given order (priority flipped = the given order reversed)
    });
    return tagged.map(function (t) { return t.r; });
  }
  root.ShopperReimbSort = { CHOICES: CHOICES, KEY: KEY, clean: clean, press: press, sortRows: sortRows };
})(typeof globalThis !== "undefined" ? globalThis : this);
