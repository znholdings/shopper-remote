// remote/shoppy-queue-state.js - B-2361 (v2.0.205): classic-script copy of lib/shoppy-queue-state.js (self.ShoppyQueueState), kept equal by
// test/b2361-shoppy-state.test.mjs. What the buy run means for the header's Shoppy (shoppy-show.js plays it). Pure.
(function (root) {
  "use strict";
  var LIVE = ["running", "paused", "collecting_urls"];
  function shoppyVisual(input) {
    var o = input || {};
    var run = o.run, prompt = o.prompt;
    if (!run || typeof run !== "object") return { visual: null, runKey: "" };
    var status = String(run.status || "");
    var runKey = String(run.queueId || run.startedAt || "");
    if (status === "error") return { visual: "fail", runKey: runKey };
    if (status === "done") return { visual: "finish", runKey: runKey };
    if (LIVE.indexOf(status) >= 0) {
      var waiting = status !== "running" || !!prompt;
      return { visual: waiting ? "pause" : "run", runKey: runKey };
    }
    return { visual: null, runKey: runKey };
  }
  root.ShoppyQueueState = Object.freeze({ shoppyVisual: shoppyVisual });
})(self);
