// remote/asin-trouble-view.js - B-2871: the complaint early warning on the phone's buy list.
//
// The same verdict the laptop shows (payload.pages.asinTrouble, lib/remote-pages.js: { at, byAsin: { ASIN: { level, line, since } } }):
//   decorate()  a red card = the whole card tinted red + one reason line under the title; amber = a small chip
//   confirm()   approving a red line asks a second time ("Restock anyway") - the phone's own in-page card, never a browser dialog
//   keep()      Approve Adjusted leaves the red lines out and says how many
//   bar()       "3 listings with a complaint problem" + Check complaints now (command asinTroubleCheck, no payload)
// DISPLAY + ASK ONLY: nothing here changes a score, a rank or a quantity. Text nodes only.
(function (root) {
  "use strict";
  var doc = root.document;
  try { if (typeof REMOTE_LABELS !== "undefined") REMOTE_LABELS.asinTroubleCheck = "Check complaints now"; } catch (e) { /* labels are cosmetic */ }

  function storeOf(payload) {
    var p = payload && payload.pages && payload.pages.asinTrouble;
    return p && p.byAsin && typeof p.byAsin === "object" ? p : null;
  }
  function of(asin, payload) {
    var s = storeOf(payload);
    var v = s ? s.byAsin[String(asin || "").toUpperCase()] : null;
    return v && (v.level === "red" || v.level === "amber") ? v : null;
  }
  function isRed(asin, payload) { var v = of(asin, payload); return !!v && v.level === "red"; }
  function atOf(payload) { var s = storeOf(payload); return s ? Number(s.at) || 0 : 0; }

  // row = the card; headText = the block holding .l-top and .l-title
  function decorate(row, headText, asin, payload) {
    try {
      var v = of(asin, payload);
      if (!v || !row || !headText) return null;
      var chip = doc.createElement("span");
      chip.className = "atr-chip atr-" + v.level;
      chip.textContent = v.level === "red" ? "Complaints" : "Watch";
      chip.title = v.line || "";
      var top = headText.querySelector(".l-top");
      if (top) top.insertBefore(chip, top.querySelector(".l-status, .bl-ok-badge"));
      if (v.level === "red") {
        row.classList.add("atr-card-red");
        row.dataset.trouble = "red";
        var line = doc.createElement("div");
        line.className = "atr-line";
        line.textContent = v.line || "Complaint problem";
        var title = headText.querySelector(".l-title");
        if (title && title.parentNode) title.parentNode.insertBefore(line, title.nextSibling); else headText.appendChild(line);
      }
      return v.level;
    } catch (e) { return null; }
  }

  // -> Promise<boolean>: true = go on (not red, or "Restock anyway")
  function confirm(asin, payload, anchor) {
    var v = of(asin, payload);
    if (!v || v.level !== "red") return Promise.resolve(true);
    if (typeof root.inPageConfirm !== "function") return Promise.resolve(false); // no way to ask = not approved
    return root.inPageConfirm(anchor || null, String(asin).toUpperCase() + ": " + (v.line || "complaint problem") + ". Restock anyway?", { yes: "Restock anyway", no: "Leave it" });
  }

  // Approve Adjusted: -> { keep, out, words }
  function keep(items, payload) {
    var k = [], out = [];
    (items || []).forEach(function (i) { (i && isRed(i.asin, payload) ? out : k).push(i); });
    var n = out.length;
    return { keep: k, out: out, words: n ? n + " red line" + (n === 1 ? "" : "s") + " left out (complaint problem) - approve " + (n === 1 ? "it" : "each") + " by itself" : "" };
  }

  // B-3037: the work bar while "Check complaints now" runs. pages.asinTrouble.check is the computer's record; `press` is this phone's own mark until it shows.
  var LIMIT = 20 * 60 * 1000;
  var press = null, timer = null;
  function checkState(s) {
    var c = (s && s.check) || null;
    var started = c ? Number(c.startedAt) || 0 : 0;
    var open = started > (c ? Number(c.endedAt) || 0 : 0);
    var from = press && !open && started === press.before ? press.at : open ? started : 0;
    if (press && from !== press.at) press = null;
    if (from) return { state: Date.now() - from < LIMIT ? "running" : "stale", at: from };
    return { state: c && c.ok === false ? "failed" : "idle", at: 0, error: c ? String(c.error || "") : "" };
  }
  function paintCheck(el, s) {
    var W = root.ShopperWork, st = checkState(s);
    var b = el.querySelector(".atr-bar-btn");
    if (b) b.disabled = st.state === "running";
    if (!W) return;
    clearTimeout(timer);
    if (st.state === "running") {
      W.show(el, { key: "atr-check", text: "Checking complaints...", startedAt: st.at, slowMs: 10 * 60 * 1000, slowText: "Still checking the complaints." });
      timer = setTimeout(function () { paintCheck(el, s); }, Math.max(1000, st.at + LIMIT - Date.now()));
    } else W.clear("atr-check");
  }

  // The bar above the cards (made once, refreshed in place). list = the cards' element; send(name) = the phone's command sender.
  function bar(list, payload, send, say) {
    try {
      if (!list || !list.parentNode) return null;
      var s = storeOf(payload);
      var old = doc.getElementById("atrBar");
      var reds = s ? Object.keys(s.byAsin).filter(function (a) { return s.byAsin[a].level === "red"; }) : [];
      var words = !s ? "Complaint check: not read yet" : reds.length ? reds.length + " listing" + (reds.length === 1 ? "" : "s") + " with a complaint problem" : "No listing with a complaint problem";
      var st = checkState(s);
      if (st.state === "stale") words += " \u00b7 The check did not finish";
      else if (st.state === "failed") words += " \u00b7 The last check did not finish" + (st.error ? ": " + st.error : "");
      if (old && old.dataset.words === words + (typeof send === "function" ? "+" : "")) { paintCheck(old, s); return old; } // B-2983: nothing new to say
      var el = doc.createElement("div");
      el.id = "atrBar";
      el.dataset.words = words + (typeof send === "function" ? "+" : "");
      el.className = reds.length ? "atr-bar atr-bar-red" : "atr-bar";
      var t = doc.createElement("span");
      t.className = "atr-bar-text";
      t.textContent = words;
      el.appendChild(t);
      if (typeof send === "function") {
        var b = doc.createElement("button");
        b.type = "button";
        b.className = "mini-btn atr-bar-btn";
        b.textContent = "Check complaints now";
        b.addEventListener("click", function () {
          var mine = press = { at: Date.now(), before: s && s.check ? Number(s.check.startedAt) || 0 : 0 };
          paintCheck(el, s); // B-3037
          Promise.resolve(send("asinTroubleCheck")).then(function (id) {
            if (id === null || id === undefined) { if (press === mine) press = null; paintCheck(el, s); return; } // not sent: the sender said why
            if (typeof say === "function") say("Asked the computer to check - the red cards update when it is done (a few minutes)");
          }, function () { if (press === mine) press = null; paintCheck(el, s); });
        });
        el.appendChild(b);
      }
      if (old) old.parentNode.replaceChild(el, old); else list.parentNode.insertBefore(el, list);
      paintCheck(el, s);
      return el;
    } catch (e) { return null; }
  }

  root.ShopperAsinTroubleView = { of: of, isRed: isRed, atOf: atOf, decorate: decorate, confirm: confirm, keep: keep, bar: bar };
})(typeof self !== "undefined" ? self : this);
