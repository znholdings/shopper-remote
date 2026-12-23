// remote/stock-v2-view.js - B-2977 step 3: the phone's Inventory Analysis in V2 has the laptop's order (amazon/inventory-v2.js): stock now, selling vs slow, the chart, then the rest.
// Moves the pane's own sections once, before fba-view.js draws. V2 off: nothing moves.
(function () {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2")) return;
  var $ = function (id) { return document.getElementById(id); };
  var split = $("fbaSplitSec"), head = $("fbaOverTimeH"), claude = $("fbaClaude"), body = $("fbaBody");
  if (!split || !head || !claude || !body) return;
  split.after(head.parentNode);
  body.after(claude);
})();
