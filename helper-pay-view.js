// lib/helper-pay-view.js - B-2972 part C: the weekly Gusto payment on the Prep helper page, desktop AND phone (remote/helper-pay-view.js is a
// byte copy). Classic script. draw(host, pay, o): pay = SHOPPER_HELPER_GET's `pay`; o = { press(name, payload) -> Promise<{ ok, error,
// needsConfirm, cents }>, btn, primary, redraw() }. DOM API only, textContent for every string.
(function (root) {
  "use strict";
  var ui = { busy: false, msg: "", over: null, drop: "", loaded: false };
  var OPEN = ["preparing", "waiting", "submitted", "unclear"];
  var WORDS = { preparing: "being prepared", waiting: "waiting for you to submit it in Gusto", submitted: "submitted - Gusto has not finished it. Shopper marks it paid by itself", unclear: "unclear - look in Gusto before anything else", paid: "paid", canceled: "not sent" };
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function money(c) { return "$" + (Math.abs(c || 0) / 100).toFixed(2); }
  function day(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? Number(m[2]) + "/" + Number(m[3]) : ""; }

  try { if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, { helperPayRefresh: "Prep Helper pay: read Gusto", helperPayPick: "Prep Helper pay: pick him", helperPayPrepare: "Prep Helper pay: prepare now", helperPayConfirm: "Prep Helper pay: answer", helperPayDrop: "Prep Helper pay: not in Gusto" }); } catch (e) { /* labels are cosmetic */ }

  function draw(host, pay, o) {
    if (!host) return;
    var doc = host.ownerDocument;
    function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }
    function redraw() { draw(host, pay, o); }
    function press(name, payload) {
      ui.busy = true; ui.msg = ""; ui.drop = ""; redraw();
      return Promise.resolve(o.press(name, payload || {})).then(function (r) {
        ui.busy = false;
        ui.over = r && r.needsConfirm ? r.cents : null;
        ui.msg = r && r.ok ? r.words || "" : (r && r.error) || "No answer yet - press Refresh in a minute.";
        redraw(); o.redraw();
      }, function () { ui.busy = false; ui.msg = "No answer yet - press Refresh in a minute."; redraw(); });
    }
    function button(label, fn, primary) { var b = el("button", primary ? o.primary : o.btn, label); b.type = "button"; b.disabled = ui.busy; b.addEventListener("click", fn); return b; }
    function row() { var r = el("div"); r.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0"; for (var i = 0; i < arguments.length; i++) if (arguments[i]) r.appendChild(arguments[i]); return r; }
    function text(t) { var p = el("p", "", t); p.style.margin = "6px 0"; return p; }
    function link(url) { if (!/^https:\/\//.test(url || "")) return null; var a = el("a", "", "Open Gusto"); a.href = url; a.target = "_blank"; a.rel = "noopener"; return a; }

    host.textContent = "";
    if (!pay) return;
    var box = el("div");
    box.style.cssText = "border-bottom:1px solid rgba(128,128,128,.35);padding-bottom:10px;margin-bottom:12px;overflow-wrap:anywhere";
    host.appendChild(box);
    var head = el("strong", "", "Weekly Gusto payment");
    box.appendChild(head);
    var runs = pay.runs || [];
    var open = runs.filter(function (r) { return OPEN.indexOf(r.state) >= 0; });
    if (pay.problem) box.appendChild(text(pay.problem));

    if (pay.main) {
      if (!pay.contractorId || !(pay.contractorName)) {
        box.appendChild(text("Pick the Prep Helper from Gusto's contractor list."));
        var sel = el("select");
        sel.setAttribute("aria-label", "The Prep Helper in Gusto");
        (pay.contractors || []).forEach(function (c) { var opt = el("option", "", c.name); opt.value = c.id; sel.appendChild(opt); });
        box.appendChild((pay.contractors || []).length ? row(sel, button("This is him", function () { press("pick", { contractorId: sel.value }); }, true), button("Refresh", function () { press("refresh"); }))
          : row(button("Refresh", function () { press("refresh"); })));
      }
    } else box.appendChild(text("Only the main computer talks to Gusto: prepare and refresh there or on the phone."));

    if (pay.contractorId) {
      open.forEach(function (r) {
        box.appendChild(text(money(r.cents) + " for " + r.units + " units (" + r.id + ") - " + WORDS[r.state] + "."));
        if (r.submit) box.appendChild(text(r.submit + ". After that, press nothing: Shopper marks it paid by itself."));
        if (r.why) box.appendChild(text(r.why));
        var acts = pay.main && r.state !== "preparing" ? [
          r.askSubmitted ? button("It was submitted", function () { press("confirm", { runId: r.id }); }) : null,
          ui.drop === r.id ? button("Yes, it is not in Gusto", function () { press("drop", { runId: r.id }); }) : button("It is not in Gusto", function () { ui.drop = r.id; redraw(); }),
        ] : [];
        box.appendChild(row.apply(null, [link(r.link)].concat(acts)));
      });
      var p = pay.plan; // B-3089: { prepare, pay, by } in words; an older main computer sends none
      if (!open.length && p) box.appendChild(text(pay.cents > 0
        ? money(pay.cents) + " for " + pay.units + " units is prepared " + p.prepare + " at 7 PM Central. Submit it in Gusto by " + p.by + " and it is paid " + p.pay + "."
        : "Nothing to prepare. " + (pay.contractorName || "") + " is picked; the next look is " + p.prepare + " at 7 PM Central, for pay on " + p.pay + "."));
      else if (!open.length) box.appendChild(text(pay.cents > 0
        ? money(pay.cents) + " for " + pay.units + " units is prepared " + DAYS[pay.day] + " 7 PM Central (" + day(pay.weekDate) + "), for you to submit in Gusto."
        : "Nothing to prepare. " + (pay.contractorName || "") + " is picked; the next look is " + DAYS[pay.day] + " 7 PM Central."));
      var c = pay.candidate;
      if (c && pay.main) {
        var nos = (c.items || []).map(function (i) { return "#" + i.no; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).join(", ");
        box.appendChild(text("Gusto shows " + money(c.cents) + " paid to him on " + (day(c.date) || "an unknown day") + ". Was that for batch " + nos + "?"));
        box.appendChild(row(button("Yes, mark it paid", function () { press("confirm", { paymentId: c.paymentId }); }, true), button("No, something else", function () { press("confirm", { paymentId: c.paymentId, no: true }); })));
      }
      if (pay.main) box.appendChild(row(
        !open.length && pay.cents > 0 ? (ui.over ? button("Yes, prepare " + money(ui.over), function () { press("prepare", { overOk: true, cents: ui.over }); }, true) : button("Prepare now", function () { press("prepare"); }, true)) : null,
        button("Refresh", function () { press("refresh"); })));
    }
    if (ui.busy) box.appendChild(text("Working..."));
    if (ui.msg) box.appendChild(text(ui.msg));
    var past = runs.filter(function (r) { return OPEN.indexOf(r.state) < 0; });
    if (past.length) {
      var d = el("details");
      d.appendChild(el("summary", "", "Past payments (" + past.length + ")"));
      past.forEach(function (r) { d.appendChild(text(money(r.cents) + " - " + (r.state === "paid" ? "paid " + day(r.paidAt) : WORDS[r.state]) + " - " + r.id)); });
      box.appendChild(d);
    }
    box.appendChild(el("small", "", "Shopper only leaves a draft in Gusto. You submit the money."));

    // on load: the contractor list and his payments, once, when the last read is old
    if (pay.main && !ui.loaded && Date.now() - (pay.readAt || 0) > 10 * 60 * 1000) { ui.loaded = true; press("refresh"); }
  }
  root.ShopperHelperPay = { draw: draw };
})(typeof window !== "undefined" ? window : globalThis);
