// lib/fba-plan-check-view.js - B-3049. Classic script, no imports: the "Amazon shipment check" card on the Ship page.
// remote/fba-plan-check-view.js is a byte-identical copy (the phone loads it). Draws what lib/fba-plan-check.js checksView() says; textContent only.
//   ShopperFbaCheck.render(host, view, { check: async ({ batchId, planId }) => ({ ok, error? }) })
(function (root) {
  "use strict";
  if (root.ShopperFbaCheck) return;
  var BUSY_MS = 4 * 60 * 1000;
  var open = {}; // row id -> true
  var asked = {}; // row id -> when Check again was pressed
  var said = {}; // row id -> why it could not
  var last = null;
  var older = false; // B-3061: "Show older" pressed
  var SHOWN = 3;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function when(ms) { return ms ? new Date(ms).toLocaleString("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  function busy(r) {
    var t = Date.now();
    if (asked[r.id] && (r.at > asked[r.id] || t - asked[r.id] > BUSY_MS)) delete asked[r.id];
    return !!asked[r.id] || (r.busyAt > 0 && t - r.busyAt < BUSY_MS);
  }
  function draw() { if (last) render(last.host, last.view, last.opts); }

  function detail(r, opts, reading) {
    var box = el("div", "fpc-detail");
    var group = "";
    r.lines.forEach(function (l) {
      if (l.g !== group) { group = l.g; box.appendChild(el("div", "fpc-group", group)); }
      var row = el("div", "fpc-line " + (l.ok === true ? "fpc-ok" : l.ok === false ? "fpc-bad" : "fpc-info"));
      row.appendChild(el("span", "fpc-mark", l.ok === true ? "✓" : l.ok === false ? "✕" : "•"));
      row.appendChild(el("span", "", l.t));
      box.appendChild(row);
    });
    if (r.error && r.state === "watching") box.appendChild(el("div", "fpc-line fpc-info", "Last read stopped early: " + r.error + ". Shopper tries again by itself."));
    var foot = el("div", "fpc-foot");
    var b = el("button", "s-btn s-btn-sm secondary-btn", reading ? "Reading" : "Check again");
    b.type = "button";
    b.disabled = reading;
    b.addEventListener("click", function () {
      asked[r.id] = Date.now();
      delete said[r.id];
      draw();
      var id = r.id.split("|");
      Promise.resolve(opts.check({ batchId: id[0], planId: id[1] || "" })).then(function (res) {
        if (res && res.ok === false) { delete asked[r.id]; said[r.id] = res.error || "That did not work."; draw(); }
      }, function () { delete asked[r.id]; said[r.id] = "That did not work."; draw(); });
    });
    foot.appendChild(b);
    if (r.at) foot.appendChild(el("span", "fpc-when", "Read " + when(r.at) + " CT"));
    box.appendChild(foot);
    if (said[r.id]) box.appendChild(el("div", "fpc-line fpc-bad", said[r.id]));
    return box;
  }

  function render(host, view, opts) {
    if (!host) return;
    last = { host: host, view: view, opts: opts };
    var rows = (view && view.rows) || [];
    // B-3061: with nothing checked the card still shows and says why. view.oldMain = the main computer's name when it runs a version without the check.
    var oldMain = view ? view.oldMain : "";
    host.hidden = !view;
    var sig = JSON.stringify([!!view, rows, oldMain, older, open, asked, said, rows.map(busy)]);
    if (host.__fpcSig === sig) return;
    host.__fpcSig = sig;
    host.textContent = "";
    if (!view) return;
    host.classList.add("fpc");
    host.appendChild(el("h2", "fpc-title", "Amazon shipment check"));
    host.appendChild(el("p", "fpc-sub", "Shopper reads each house shipment from Amazon and compares it with ScanPower. It only reads."));
    if (!rows.length) {
      host.appendChild(el("p", "fpc-empty", oldMain ? "The " + oldMain + " has not updated yet." : "No house shipment checked yet. It starts when box contents are uploaded."));
      return;
    }
    (older ? rows : rows.slice(0, SHOWN)).forEach(function (r) {
      var reading = busy(r);
      var item = el("div", "fpc-item");
      var head = el("button", "fpc-head");
      head.type = "button";
      head.setAttribute("aria-expanded", open[r.id] ? "true" : "false");
      head.appendChild(el("span", "fpc-name", r.name));
      head.appendChild(el("span", "fpc-state fpc-s-" + r.state, r.words));
      head.appendChild(el("span", "fpc-caret", open[r.id] ? "▴" : "▾"));
      head.addEventListener("click", function () { if (open[r.id]) delete open[r.id]; else open[r.id] = true; draw(); });
      item.appendChild(head);
      if (root.ShopperWork) {
        if (reading) root.ShopperWork.show(item, { key: "fpc:" + r.id, text: "Reading Amazon", startedAt: asked[r.id] || r.busyAt, slowMs: 0 });
        else root.ShopperWork.clear("fpc:" + r.id);
      }
      if (open[r.id]) item.appendChild(detail(r, opts, reading));
      host.appendChild(item);
    });
    if (rows.length > SHOWN) {
      var more = el("button", "s-btn s-btn-sm secondary-btn fpc-older", older ? "Hide older" : "Show older");
      more.type = "button";
      more.addEventListener("click", function () { older = !older; draw(); });
      host.appendChild(more);
    }
  }
  root.ShopperFbaCheck = { render: render };
})(typeof self !== "undefined" ? self : this);
