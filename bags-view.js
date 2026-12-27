// remote/bags-view.js - B-3020: Inventory > Poly bags on the phone - the same page as the laptop's bags/bags.html, drawn by the same lib/bag-stock-view.js.
// Data: payload.pages.bagStock (the laptop's SHOPPER_BAG_STOCK_GET, trimmed). "Fill in" opens the packing form sheet (remote/packing-view.js openProduct).
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages, V = root.ShopperBagView, doc = root.document;
  var pane = doc.getElementById("bagsPane");
  if (!P || !V || !pane) return;
  var U = P.ui;
  var CMD = { count: "bagStockCount", tick: "bagStockTick", refresh: "bagStockRefresh", orderYes: "bagOrderYes", orderAnswer: "bagOrderAnswer", prep: "helperPrepSet" };
  var wait = U.el("p", "muted small", "Waiting for the computer...");
  var host = U.el("div", "bsk-page");
  pane.appendChild(wait);
  pane.appendChild(U.el("p", "muted small", "Your own bags, by size. The bags the helper has are on Prep Helper."));
  pane.appendChild(host);
  var view = V.mount(doc, host, {
    card: true, ticks: true, fillInline: false, inputClass: "pg-input", buttonClass: "secondary-btn",
    send: function (action, payload) {
      return U.send(CMD[action], payload, null).then(function (r) { return r && r.ok ? { ok: true } : { ok: false, error: (r && r.result && r.result.error) || (r && r.reason) || "" }; });
    },
    fill: function (p, o) {
      var K = root.ShopperPackingView;
      if (!K || !K.openProduct) return;
      K.openProduct({ asin: p.asin, title: p.title || "", onSaved: function () { o.saved(false); }, onNext: o.next ? function () { o.saved(true); } : null });
    }
  });
  function render(p) {
    var d = U.pageData(p, "bagStock");
    if (d) wait.hidden = true;
    view.update(d);
  }
  P.register("bags", { pane: pane, render: render });
})(self);
