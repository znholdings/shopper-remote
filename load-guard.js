// B-2806 (v2.0.279): the phone page notices a file that did not load.
//
// WHY: remote/index.html loads ~120 scripts and ~48 stylesheets one by one. When one fails (a bad connection, a saved old copy of the
// page) nothing said so: the page just had a hole in it (12/14: the Disbursement card without its status block, the sparklines black).
//
// THIS FILE IS THE SOURCE; ITS TEXT IS COPIED INLINE INTO remote/index.html <head>, before the first stylesheet (a separate file could
// itself be the one that fails). `node test/_load-guard-bundle.mjs --write` does the copy; test/v20279-b2806-load-guard.test.mjs fails if
// the two differ. Keep it plain ES5, no imports, no other file.
//
//   1. A capture-phase "error" listener records every same-origin <script src> / <link rel=stylesheet> that failed.
//   2. On window "load", if something failed (or the page's own data-build is not app.js's APP_BUILD): fetch fresh copies of the failed
//      files (cache "reload"; out of step = every file of the app is re-checked, since any of them can be the old one), then reload the
//      page ONCE. At most one automatic reload per 10 minutes (sessionStorage, read back after the write; any storage trouble = no
//      reload), never with no connection (a reload would swap the half-loaded app for the browser's error page), and never while a
//      command is in flight or a field has been typed in - asked again when the copies are in, since he can start using the page meanwhile.
//   3. Still failing: one bar at the top - "Part of the app didn't load" + Reload + the failed names in small print. A page that loads
//      complete has no bar.
// Nothing here is sent anywhere and nothing is stored beyond the one sessionStorage time stamp (display only, this phone only).
(function () {
  "use strict";
  var KEY = "shopperLoadGuardAt";
  var CAP_MS = 10 * 60 * 1000;
  var WAIT_MS = 4000; // the fresh-copy fetches get this long, then the reload goes ahead anyway (the stamp is already written)
  var failed = []; // [{ name, href }]
  var loaded = false;
  var typed = false;
  var tapped = false; // a real tap since the page finished loading: he is using it
  var bar = null;
  var G = window.ShopperLoadGuard = { failed: failed, state: "waiting", mismatch: "", names: function () { return failed.map(function (f) { return f.name; }); } };

  function record(el) {
    var href = "";
    var tag = el && el.tagName;
    if (tag === "SCRIPT") href = el.src || "";
    else if (tag === "LINK" && /(^|\s)stylesheet(\s|$)/i.test(el.getAttribute("rel") || "")) href = el.href || "";
    if (!href) return false;
    var u;
    try { u = new URL(href, location.href); } catch (e) { return false; }
    if (u.origin !== location.origin) return false; // only the app's own files
    for (var i = 0; i < failed.length; i++) if (failed[i].href === u.href) return true;
    failed.push({ name: u.pathname.split("/").pop() || u.pathname, href: u.href });
    return true;
  }

  window.addEventListener("error", function (e) {
    var t = e && e.target;
    if (!t || t === window || !t.tagName) return;
    if (record(t) && loaded) show(); // a late failure: the bar only, never a second reload
  }, true);
  // A typed-in field (a real keystroke, not a script) means a reload could lose his work.
  try { document.addEventListener("input", function (e) { if (e && e.isTrusted) typed = true; }, true); document.addEventListener("click", function (e) { if (loaded && e && e.isTrusted) tapped = true; }, true); } catch (e) { /* no document yet: never block */ }

  function mismatch() {
    try {
      var page = document.documentElement.getAttribute("data-build");
      var app = typeof APP_BUILD === "string" ? APP_BUILD : "";
      if (page && app && page !== app) return "page " + page + " / app " + app;
    } catch (e) { /* no stamp readable: no check */ }
    return "";
  }
  function busy() {
    if (typed) return true;
    try { if (typeof inFlight !== "undefined" && inFlight && inFlight.size > 0) return true; } catch (e) { return true; } // can't tell = don't reload
    return false;
  }
  function offline() { try { return navigator.onLine === false; } catch (e) { return false; } }
  // One automatic reload per CAP_MS. The stamp is written first and read back; if storage throws or drops the write, the answer is no.
  function mayReload() {
    try {
      var now = Date.now();
      var last = Number(sessionStorage.getItem(KEY) || 0);
      if (last && Math.abs(now - last) < CAP_MS) return false;
      sessionStorage.setItem(KEY, String(now));
      return sessionStorage.getItem(KEY) === String(now);
    } catch (e) { return false; }
  }
  function fresh(hrefs, then) {
    var done = false;
    function go() { if (done) return; done = true; then(); }
    var timer = setTimeout(go, WAIT_MS);
    try {
      if (typeof fetch !== "function") { clearTimeout(timer); go(); return; }
      var jobs = hrefs.map(function (h) { return fetch(h, { cache: own.indexOf(h) >= 0 ? "no-cache" : "reload" }).then(function (r) { return r.arrayBuffer(); }).catch(function () {}); }); // read to the end: a reload before that throws the new copy away
      Promise.all(jobs).then(function () { clearTimeout(timer); go(); }, function () { clearTimeout(timer); go(); });
    } catch (e) { clearTimeout(timer); go(); }
  }
  // Out of step: the old file can be the page, app.js or any other (GitHub Pages lets the phone keep each one 10 minutes, and a plain
  // reload reuses them). "no-cache" asks the server and gets a short "unchanged" for a current one.
  var own = [];
  function ownFiles() {
    own = [];
    var els = document.querySelectorAll("script[src], link[rel~=stylesheet]");
    for (var i = 0; i < els.length; i++) {
      var h = els[i].src || els[i].href || "";
      try { if (h && new URL(h).origin === location.origin && own.indexOf(h) < 0) own.push(h); } catch (e) { /* not a web address */ }
    }
    return own;
  }
  function hrefs(withPage) {
    var out = failed.map(function (f) { return f.href; });
    if (withPage) out.push(location.href.split("#")[0]);
    own = [];
    if (G.mismatch) ownFiles().forEach(function (h) { if (out.indexOf(h) < 0) out.push(h); });
    own = own.filter(function (h) { return !failed.some(function (f) { return f.href === h; }); });
    return out;
  }

  function show() {
    if (!document.body) return;
    G.state = "bar";
    var small = failed.length ? "Didn't load: " + G.names().slice(0, 6).join(", ") + (failed.length > 6 ? " and " + (failed.length - 6) + " more" : "") : "";
    if (G.mismatch) small += (small ? " · " : "") + "Out of step: " + G.mismatch;
    if (bar && bar.parentNode) { bar.lastChild.textContent = small; return; }
    bar = document.createElement("div");
    bar.id = "loadGuardBar";
    bar.setAttribute("role", "alert");
    // Inline styles on purpose: the stylesheet may be the very thing that failed.
    bar.style.cssText = "display:block;box-sizing:border-box;width:100%;padding:calc(env(safe-area-inset-top,0px) + 8px) 12px 8px;background:#fff3cd;color:#3b2f00;border-bottom:2px solid #c99a00;font:14px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;position:relative;z-index:2147483000";
    var row = document.createElement("div");
    row.style.cssText = "display:flex;align-items:center;gap:10px;justify-content:space-between";
    var msg = document.createElement("strong");
    msg.textContent = "Part of the app didn't load";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "secondary-btn"; // a level class for the button-level ratchet; the inline style below wins, so the bar looks the same with or without styles.css
    btn.textContent = "Reload";
    btn.style.cssText = "min-height:44px;min-width:88px;padding:0 16px;border:0;border-radius:8px;background:#3b2f00;color:#fff;font:600 15px system-ui,-apple-system,sans-serif;flex:none";
    btn.addEventListener("click", function () {
      btn.disabled = true;
      fresh(hrefs(true), function () { location.replace(location.pathname + "?r=" + Date.now()); }); // like the page's own Reload button: a new URL defeats the cache
    });
    row.appendChild(msg);
    row.appendChild(btn);
    var sm = document.createElement("div");
    sm.style.cssText = "font-size:12px;opacity:.85;margin-top:2px;word-break:break-word";
    sm.textContent = small;
    bar.appendChild(row);
    bar.appendChild(sm);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  function hide() { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); bar = null; }

  window.addEventListener("load", function () {
    loaded = true;
    G.mismatch = mismatch();
    if (!failed.length && !G.mismatch) { G.state = "ok"; hide(); return; }
    if (!busy() && !offline() && mayReload()) {
      G.state = "reloading";
      fresh(hrefs(!!G.mismatch), function () {
        if (busy() || tapped || offline()) { show(); return; } // up to 4 s went by: he typed, tapped or sent something, or the connection went
        location.reload();
      });
      return;
    }
    show();
  });
})();
