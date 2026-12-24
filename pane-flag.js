// remote/pane-flag.js - B-2983: <body data-pane-on> while a V2 page is open (every page but the Daily one, which has no V2 look).
// v2-retro-controls.css reads it for the pop-ups drawn straight under <body>. Runs in the same moment a page opens or closes, before the next frame.
(function () {
  "use strict";
  var panes = document.querySelectorAll("[id$='Pane']:not(#dailyPane)");
  function set() {
    var on = Array.prototype.some.call(panes, function (p) { return !p.hidden; });
    if (document.body.hasAttribute("data-pane-on") !== on) document.body.toggleAttribute("data-pane-on", on);
  }
  set();
  if (typeof MutationObserver !== "function") return;
  var mo = new MutationObserver(set);
  Array.prototype.forEach.call(panes, function (p) { mo.observe(p, { attributes: true, attributeFilter: ["hidden"] }); });
})();
