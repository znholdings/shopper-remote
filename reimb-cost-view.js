// remote/reimb-cost-view.js - B-2751: the phone's "Amazon's cost" line on Money > Reimbursements - the SAME words as the laptop page (lib/reimb-cost.js builds them on Main
// and they ride on the payload as reimb.cost): the counts, last synced, "Sync costs now" (reimbCostSync, no payload - Main reads Sellerboard and Amazon's page itself) and the
// switch "Keep Amazon's cost in sync" (writes the shared Settings row and tells Main: reimbCostToggle { on }). The phone never touches Amazon. textContent only.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  if (!P) return;
  var U = P.ui;
  var COST_KEY = "shopperReimbCostAuto";
  var want = null, wantAt = 0; // a switch tap just made wins over an older payload for 2 minutes
  try { if (typeof REMOTE_LABELS !== "undefined") { REMOTE_LABELS.reimbCostSync = "Sync Amazon's costs"; REMOTE_LABELS.reimbCostToggle = "Keep Amazon's cost in sync on / off"; } } catch (e) { /* labels are cosmetic */ }

  function on(c) { if (want != null && Date.now() - wantAt < 120000) return want; return c ? c.on !== false : true; }
  function again() { try { if (root.ShopperReimbRedraw) root.ShopperReimbRedraw(); } catch (e) { /* the next payload redraws */ } }
  async function setOn(value, box, c) {
    want = value; wantAt = Date.now();
    var saved = false;
    try { var V = root.ShopperSettingsView; if (V && V.writeValue) saved = !!(await V.writeValue(COST_KEY, value)); } catch (e) { saved = false; }
    var r = await U.send("reimbCostToggle", { on: value }, box);
    if (!saved && !r.ok) { want = null; U.toast("Not saved - " + (r.reason || "the phone could not reach Shopper") + ". Try again.", true); }
    else U.toast(value ? "Keep Amazon's cost in sync: on - the computers take it within a minute." : "Keep Amazon's cost in sync: off - nothing is uploaded.", false);
    again();
  }
  // cost = the payload's reimb.cost (lib/reimb-cost.js costSummary) or null (nothing read yet / an older Main)
  root.ShopperReimbCostLine = function (cost) {
    var wrap = U.el("div", "rb-cost");
    wrap.setAttribute("aria-label", "Amazon's cost");
    wrap.appendChild(U.el("p", "rb-cost-line", cost && cost.line ? cost.line : "Amazon's cost: not read yet - Main reads it by itself soon, or press Sync costs now."));
    var row = U.el("div", "rb-cost-row");
    var lab = U.el("label", "rb-cost-switch");
    var box = root.document.createElement("input");
    box.type = "checkbox"; box.setAttribute("role", "switch"); box.checked = on(cost); box.className = "rb-cost-auto";
    box.addEventListener("change", function () { setOn(!!box.checked, null, cost); });
    lab.appendChild(box);
    lab.appendChild(U.el("span", "", "Keep Amazon's cost in sync"));
    row.appendChild(lab);
    var sb = U.el("button", "primary-btn mini-btn rb-cost-sync", cost && cost.running ? "Syncing..." : "Sync costs now");
    sb.type = "button";
    sb.disabled = !!(cost && cost.running);
    sb.addEventListener("click", function () {
      U.send("reimbCostSync", {}, sb).then(function (res) { U.say(res, "Sent - Main reads Sellerboard and Amazon's cost page itself. You get a push if it stops."); });
    });
    row.appendChild(sb);
    wrap.appendChild(row);
    if (cost && cost.more) wrap.appendChild(U.el("p", "muted small rb-cost-more", cost.more));
    ((cost && cost.rejected) || []).forEach(function (r) { wrap.appendChild(U.el("p", "muted small rb-cost-rej", (r.title || r.asin) + ": " + r.words)); });
    return wrap;
  };
})(self);
