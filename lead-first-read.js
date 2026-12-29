// lib/lead-first-read.js - B-3055: has a newly added Tracked Lead been looked up yet, and the progress bar on its card.
// Classic script, no imports. remote/lead-first-read.js is a byte-identical copy (the phone loads it).
// Display only. The bar follows the lead's own data (addedAt / firstTriedAt / factsAt), never the button that added it,
// so a reload or the other computer shows it again with the same clock.
(function (root) {
  "use strict";
  if (root.ShopperLeadFirstRead) return;

  var WORDS = Object.freeze({
    run: "Looking up this lead...",
    done: "Looked up",
    fail: "Could not look this up yet. Shopper tries again within the hour.",
    slow: "Still waiting on the main computer. It may be off or busy with other leads.",
    blank: "reading..."
  });
  var SLOW_MS = 5 * 60 * 1000;
  var shown = new Set(); // ASINs that have a bar up (page memory)

  // "reading" | "failed" | "none". row = a lib/leads-view.js row; archived = it is drawn on the Archived tab.
  function firstReadState(row, now, archived) {
    var added = Number(row && row.addedAt) || 0;
    if (!row || !added || row.factsAt || row.blocked || archived) return "none";
    var tried = Number(row.firstTriedAt) || 0;
    return tried ? "failed" : "reading";
  }
  // a lead still inside the 5 minutes the page looks faster for
  function firstReadFresh(row, now) {
    return firstReadState(row, now) === "reading" && (Number(now) || Date.now()) - Number(row.addedAt) < SLOW_MS;
  }
  // "not read yet" / "... not read yet" / "gating unknown" while the first read is on its way
  function blankWords(row, words, archived) {
    return words && /not read yet$|^gating unknown$/.test(words) && firstReadState(row, Date.now(), archived) === "reading" ? WORDS.blank : words;
  }
  // draws (or ends) the bar of one card inside `host`; true when host has something in it
  function firstReadBar(host, row, archived) {
    var W = root.ShopperWork;
    if (!W || !row || !row.asin) return false;
    var key = "lead:" + row.asin, state = firstReadState(row, Date.now(), archived);
    if (state === "none") {
      if (!shown.has(row.asin)) return false;
      shown.delete(row.asin);
      if (!row.factsAt || archived || row.blocked) { W.clear(key); return false; }
      W.show(host, { key: key, text: WORDS.done, slowMs: 0 });
      W.done(key, WORDS.done);
      return true;
    }
    shown.add(row.asin);
    W.show(host, { key: key, text: WORDS.run, startedAt: row.addedAt, slowMs: SLOW_MS, slowText: WORDS.slow });
    if (state === "failed") W.fail(key, WORDS.fail);
    return true;
  }
  // bars of leads that are gone (untracked, or moved off the list) are taken away
  function firstReadPrune(rows) {
    var here = new Set((rows || []).map(function (r) { return r && r.asin; }));
    Array.from(shown).forEach(function (asin) {
      if (here.has(asin)) return;
      shown.delete(asin);
      if (root.ShopperWork) root.ShopperWork.clear("lead:" + asin);
    });
  }

  root.ShopperLeadFirstRead = { WORDS: WORDS, SLOW_MS: SLOW_MS, firstReadState: firstReadState, firstReadFresh: firstReadFresh, blankWords: blankWords, firstReadBar: firstReadBar, firstReadPrune: firstReadPrune };
})(typeof globalThis !== "undefined" ? globalThis : this);
