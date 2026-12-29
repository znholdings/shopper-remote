// remote/owed-view.js - B-3037 (place 1). The phone's bar on a product's Pipeline row while a press is saved and the figures are still being rebuilt.
// The computer publishes inventory.owed (the ASINs still owed, lib/remote-inventory.js). From the tap until that arrives the phone keeps its own
// "just pressed" mark, 3 minutes at most. A computer that does not send `owed` = no bar, as before. Display only. textContent only.
(function (root) {
  "use strict";
  var MARK_MS = 3 * 60 * 1000;
  var PRESSES = { setCount: 1, setPartialCounts: 1, arrivedQty: 1, orderArrived: 1, onTheWayArrived: 1, orderNeverArrived: 1, orderCancel: 1, orderRestore: 1, orderRepair: 1, orderKeepWaiting: 1 };
  var TEXT = "Saved. Updating the numbers...";
  var SLOW = "Saved. The numbers update at the next refresh.";
  var marks = {}; // ASIN -> { at, id (the command row) }
  var owed = {}; // ASIN -> when this phone first saw it owed
  var keys = [];
  var newComputer = false;
  var timer = null;

  function asinsOf(name, payload) {
    var p = payload || {};
    if (name === "orderKeepWaiting") return String(p.key || "").toUpperCase().match(/B0[A-Z0-9]{8}/g) || [];
    var list = name === "setPartialCounts" ? (p.entries || []).map(function (e) { return e && e.asin; }) : [p.asin];
    return list.map(function (a) { return String(a || "").toUpperCase(); }).filter(function (a) { return /^[A-Z0-9]{10}$/.test(a); });
  }
  function draw() {
    var W = root.ShopperWork, doc = root.document;
    if (!W || !doc) return;
    var next = [], n = 0, now = Date.now(), soonest = 0;
    Object.keys(marks).forEach(function (a) { if (now - marks[a].at >= MARK_MS) delete marks[a]; });
    var rows = doc.querySelectorAll("#invBucketTable tr[data-asin], #invRows > [data-asin]");
    Array.prototype.forEach.call(rows, function (row) {
      var a = String(row.getAttribute("data-asin") || "").toUpperCase();
      var at = owed[a] || (marks[a] && marks[a].at);
      if (!at) return;
      var host = row.tagName === "TR" ? row.querySelector("td.inv-num") || row.lastElementChild : row;
      if (!host) return;
      var key = "owed:" + a + ":" + n++;
      W.show(host, { key: key, text: TEXT, slowText: SLOW, startedAt: at, cls: "sw-row" });
      next.push(key);
    });
    keys.forEach(function (k) { if (next.indexOf(k) < 0) W.clear(k); });
    keys = next;
    Object.keys(marks).forEach(function (a) { var t = marks[a].at + MARK_MS; if (!soonest || t < soonest) soonest = t; });
    clearTimeout(timer);
    if (soonest) timer = setTimeout(draw, Math.max(1000, soonest - now));
  }
  /** After the inventory is drawn: take the computer's list. */
  function paint(inv) {
    if (inv && Array.isArray(inv.owed)) {
      newComputer = true;
      var built = Date.parse(inv.generatedAt) || 0, next = {};
      inv.owed.forEach(function (a) { a = String(a).toUpperCase(); next[a] = owed[a] || (marks[a] && marks[a].at) || Date.now(); delete marks[a]; });
      Object.keys(marks).forEach(function (a) { if (built > marks[a].at) delete marks[a]; }); // rebuilt since the tap and nothing owed: it is in
      owed = next;
    }
    draw();
  }
  /** A command went out: mark its products at once. */
  function note(name, payload, id) {
    if (!newComputer || !PRESSES[name]) return;
    asinsOf(name, payload).forEach(function (a) { marks[a] = { at: Date.now(), id: id }; });
    draw();
  }
  /** The computer's answer to a command: a refusal takes its mark away. No answer ("timeout") is still working, not done. */
  function settled(id, status) {
    if (status === "done" || status === "timeout") return;
    var had = false;
    Object.keys(marks).forEach(function (a) { if (marks[a].id === id) { delete marks[a]; had = true; } });
    if (had) draw();
  }
  root.ShopperOwed = Object.freeze({ paint: paint, note: note, settled: settled });
})(self);
