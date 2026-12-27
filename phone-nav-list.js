// remote/phone-nav-list.js - B-1791 (v2.0.135): the phone drawer is built from the laptop's NAV.
//
// remote/nav-lib.js (GENERATED from lib/sidenav.js by test/_phone-nav-bundle.mjs) carries the NAV groups, their pages, the group
// icons and ALSO_CURRENT. This file draws them into #phoneNav .pn-list: the groups (a one-page group is a single row) with a badge each, every page in the laptop's
// order and with the laptop's name (no alias words), then the three ALSO_CURRENT pages under Buy.
//
// PHONE_TABS below is the ONE place a laptop page is wired to a phone tab. A page that is not in it still shows (as "On the
// computer only"), so a new laptop page can never be silently missing from the phone's drawer.
//
// Loaded BEFORE app.js (app.js collects the tab buttons by id). Classic script, DOM API only (the icon svg goes through DOMParser).
// Opening / closing the drawer stays in phone-nav.js (it closes on a tap of any .tab).
(function (root) {
  "use strict";
  var SPEC = root.ShopperNavSpec;
  var doc = root.document;
  var list = doc && doc.querySelector("#phoneNav .pn-list");
  if (!SPEC || !list) return;

  // key: the NAV page id; for the Settings children (they share id "setup") "setup#<hash>" or "path:<path>"; ALSO_CURRENT: "path:<path>".
  // tab: the phone tab name switchTab() takes. id: the button id. legacy: app.js (or packing-view.js) already wires that button's click.
  // post: what to do after the switch ("daily" opens The Daily, "endofrun" opens the report, "settings" jumps to a card).
  var PHONE_TABS = {
    dashboard: { tab: "dashboard", id: "tabDashboard", legacy: true },
    daily: { tab: "daily", id: "tabDaily" },
    competitors: { tab: "competitors", id: "tabCompetitors" }, // B-2043 (v2.0.154)
    leads: { tab: "leads", id: "tabLeads" }, // B-2103 (v2.0.162)
    buylist: { tab: "buylist", id: "tabBuylist", legacy: true },
    buyqueue: { tab: "run", id: "tabRun", legacy: true },
    manualbuy: { tab: "manualbuy", id: "tabManualBuy" },
    blacklist: { tab: "blacklist", id: "tabBlacklist" },
    pipeline: { tab: "inventory", id: "tabInventory", legacy: true },
    wizard: { tab: "wizard", id: "tabWizard", legacy: true },
    packing: { tab: "", id: "tabPacking", legacy: true },
    helper: { tab: "helper", id: "tabHelper" }, // B-2827: Inventory > Prep helper
    bags: { tab: "bags", id: "tabBags" }, // B-3020: Inventory > Poly bags
    catalog: { tab: "catalog", id: "tabCatalog", legacy: true },
    fba: { tab: "fba", id: "tabFba", legacy: true },
    belowmin: { tab: "belowmin", id: "tabBelowMin", legacy: true },
    bank: { tab: "bank", id: "tabBank" },
    books: { tab: "books", id: "tabBooks", legacy: true },
    cashflow: { tab: "cashflow", id: "tabCashFlow", legacy: true },
    asinscore: { tab: "asinscore", id: "tabAsinScore" }, // B-2701: Money > ASIN Scorecard
    reimb: { tab: "reimb", id: "tabReimb" }, // B-2748: Money > Reimbursements
    "setup#accounts": { tab: "settings", id: "tabSettings", legacy: true, post: "settings", hash: "accounts", label: "Computer settings" }, // B-2285 item 2b: ONE drawer row for the computer-level pages
    "setup#buying": { tab: "settings", id: "tabSettings_buying", post: "settings", hash: "buying" },
    "setup#pipeline": { tab: "settings", id: "tabSettings_pipeline", post: "settings", hash: "pipeline" },
    "setup#phone": { tab: "settings", id: "tabSettings_phone", post: "settings", hash: "phone", merged: true },
    "setup#labels": { tab: "settings", id: "tabSettings_labels", post: "settings", hash: "labels" },
    "setup#data": { tab: "settings", id: "tabSettings_data", post: "settings", hash: "data", merged: true },
    "path:books/rules.html": { tab: "booksrules", id: "tabBooksRules" },
    "path:setup/shipping.html": { desktop: true },
    "path:amazon/settings.html": { desktop: true },
    "path:status/status.html": { tab: "runstatus", id: "tabRunStatus", also: true },
    "path:runreviews/runreviews.html": { tab: "runreviews", id: "tabRunReviews", also: true },
    "path:buyqueue/endofrun.html": { tab: "run", id: "tabEndOfRun", also: true, post: "endofrun" }
  };

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function icon(name) {
    var wrap = el("span", "pn-gicon");
    try {
      // B-2659: the svg text has no xmlns, so XML parsing made a null-namespace <svg> that the HTML page draws as an unknown, zero-size element - add it.
      var raw = String(SPEC.icon(name, 20)).replace(/^<svg\s/, '<svg xmlns="http://www.w3.org/2000/svg" ');
      var d = new DOMParser().parseFromString(raw, "image/svg+xml");
      if (d && d.documentElement && d.documentElement.nodeName === "svg") wrap.appendChild(doc.importNode(d.documentElement, true));
    } catch (e) { /* no icon is fine */ }
    return wrap;
  }
  function keyOf(item) {
    if (item.id === "setup") return item.hash ? "setup#" + item.hash : "path:" + item.path;
    return item.id;
  }
  function entryOf(key) { return PHONE_TABS[key] || { desktop: true }; }
  function switchTo(tab) { if (typeof root.switchTab === "function") root.switchTab(tab); }

  function post(entry) {
    if (entry.post === "settings") {
      var S = root.ShopperSettingsView;
      if (S && S.jump) S.jump(entry.hash);
    } else if (entry.post === "endofrun") {
      var p = root.lastPayload || (typeof lastPayload !== "undefined" ? lastPayload : null);
      var V = root.ShopperRunViewPhone;
      if (V && V.openReportSheet && p && ((p.run && p.run.report) || p.lastReport)) V.openReportSheet();
    }
  }

  function pageRow(item, key) {
    var entry = entryOf(key);
    var b = el("button", "tab pn-sub");
    b.type = "button";
    if (entry.id) b.id = entry.id;
    b.setAttribute("data-nav-key", key);
    if (entry.tab) b.setAttribute("data-tab", entry.tab);
    if (entry.hash) b.setAttribute("data-hash", entry.hash);
    if (entry.also) b.setAttribute("data-also", "1");
    b.appendChild(el("span", "tab-label", entry.label || item.label));
    // app.js (and packing-view.js) already wire the legacy buttons' own switch; the others, and any follow-up step, are wired here.
    if (!entry.legacy || entry.post) {
      b.addEventListener("click", function () {
        if (entry.tab) switchTo(entry.tab);
        post(entry);
      });
    }
    return b;
  }

  function build() {
    list.textContent = "";
    var seen = Object.create(null);
    SPEC.NAV.forEach(function (g) {
      var grp = el("div", "pn-group" + (g.single ? " pn-single" : "")); // B-2659: groups start closed; setActive opens the current page's group
      grp.setAttribute("data-nav-group", g.group);
      grp.setAttribute("data-nav-badge", g.badge != null ? g.badge : g.group);
      if (g.single) {
        // B-2126 (v2.0.166): one page, one row - the icon, the page button (still the .tab app.js wires) and the count.
        var only = g.items[0];
        var row = pageRow(only, keyOf(only));
        row.classList.remove("pn-sub");
        seen[keyOf(only)] = true;
        row.insertBefore(icon(g.icon), row.firstChild);
        row.appendChild(el("span", "pn-badge"));
        grp.appendChild(row);
        list.appendChild(grp);
        return;
      }
      var head = el("button", "pn-group-head");
      head.type = "button";
      head.setAttribute("aria-expanded", "false");
      head.appendChild(icon(g.icon));
      head.appendChild(el("span", "pn-group-label", g.label));
      head.appendChild(el("span", "pn-badge"));
      head.appendChild(el("span", "pn-chev"));
      head.addEventListener("click", function () { setOpenGroup(grp, !grp.classList.contains("is-open")); });
      var items = el("div", "pn-items");
      var computerOnly = [];
      grp.appendChild(head);
      grp.appendChild(items);
      g.items.forEach(function (item) {
        var key = keyOf(item);
        seen[key] = true;
        if (entryOf(key).merged) return; // B-2285 item 2b: reachable through the one "Computer settings" row
        if (entryOf(key).desktop) { computerOnly.push(item.label); return; } // B-2659: listed in the one "On the computer only" row below
        items.appendChild(pageRow(item, key));
      });
      if (g.group === "buy") {
        Object.keys(SPEC.ALSO_CURRENT).forEach(function (path) {
          var info = SPEC.ALSO_CURRENT[path];
          if (info.group !== g.group) return;
          var key = "path:" + path;
          var label = { "status/status.html": "Run status", "runreviews/runreviews.html": "Old run reviews", "buyqueue/endofrun.html": "End-of-run report" }[path] || path;
          items.appendChild(pageRow({ label: label, path: path }, key));
        });
      }
      if (computerOnly.length) items.appendChild(computerRow(computerOnly));
      list.appendChild(grp);
    });
    var run = list.querySelector("#tabRun");
    if (run) run.classList.add("active");
    resync();
  }

  // B-2659: group fold state lives in memory only (no stored key). setOpenGroup flips one group; resync() = "only the current page's group open".
  function setOpenGroup(grp, open) {
    grp.classList.toggle("is-open", open);
    var h = grp.querySelector(".pn-group-head");
    if (h) h.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function groupOfTab(t) { return t && t.closest ? t.closest(".pn-group") : null; }
  function resync() {
    var cur = groupOfTab(list.querySelector(".tab.active"));
    var groups = list.querySelectorAll(".pn-group");
    for (var i = 0; i < groups.length; i++) setOpenGroup(groups[i], groups[i] === cur);
  }

  // B-2659: ONE row (not a .tab - phone-nav.js closes the drawer on any .tab tap) that opens a small sheet naming the laptop-only pages.
  function computerRow(names) {
    var b = el("button", "pn-comp-row");
    b.type = "button";
    b.appendChild(el("span", "pn-comp-label", "On the computer only"));
    b.addEventListener("click", function () {
      if (doc.querySelector(".pn-comp-sheet")) return;
      var sheet = el("div", "pn-comp-sheet");
      sheet.setAttribute("role", "dialog");
      var scrim = el("div", "pn-comp-scrim");
      var card = el("div", "pn-comp-card");
      card.appendChild(el("div", "pn-comp-names", names.join(" \u00b7 ")));
      card.appendChild(el("div", "pn-comp-note", "Open these on the computer."));
      var ok = el("button", "pn-comp-ok", "OK");
      ok.type = "button";
      var shut = function () { if (sheet.parentNode) sheet.parentNode.removeChild(sheet); };
      ok.addEventListener("click", shut);
      scrim.addEventListener("click", shut);
      card.appendChild(ok);
      sheet.appendChild(scrim);
      sheet.appendChild(card);
      doc.body.appendChild(sheet);
    });
    return b;
  }

  function setActive(which) {
    var all = list.querySelectorAll(".tab");
    var done = false;
    for (var i = 0; i < all.length; i++) {
      var t = all[i];
      var on = !done && !t.hasAttribute("data-also") && t.getAttribute("data-tab") === which;
      if (on) done = true;
      t.classList.toggle("active", on);
    }
    // B-2659: open the group holding the page (a group Zach opened stays open); with the drawer shut, only that group is open.
    var cur = groupOfTab(list.querySelector(".tab.active"));
    if (!cur) { for (var j = 0; j < all.length; j++) if (all[j].getAttribute("data-tab") === which) { cur = groupOfTab(all[j]); break; } }
    if (!doc.body.classList.contains("pn-open")) resync();
    if (cur) setOpenGroup(cur, true);
  }

  function badges(byGroup) {
    var heads = list.querySelectorAll(".pn-group");
    for (var i = 0; i < heads.length; i++) {
      var g = heads[i].hasAttribute("data-nav-badge") ? heads[i].getAttribute("data-nav-badge") : heads[i].getAttribute("data-nav-group"); // B-2126: "" = this group shows no count
      var n = byGroup && typeof byGroup === "object" ? (g ? Math.max(0, Math.floor(Number(byGroup[g]) || 0)) : 0) : 0;
      var b = heads[i].querySelector(".pn-badge");
      if (b) {
        b.textContent = n > 0 ? (n > 99 ? "99+" : String(n)) : "";
        b.title = n > 0 ? n + " task" + (n === 1 ? "" : "s") + " to do on these pages (one task can hold several items)" : ""; // B-2283 L2: the same words as the laptop sidebar
      }
    }
  }

  function entries() {
    var out = [];
    SPEC.NAV.forEach(function (g) {
      g.items.forEach(function (i) { out.push({ group: g.group, label: i.label, key: keyOf(i) }); });
      if (g.group === "buy") Object.keys(SPEC.ALSO_CURRENT).forEach(function (p) { out.push({ group: g.group, label: p, key: "path:" + p, also: true }); });
    });
    return out;
  }

  build();
  root.ShopperPhoneNavList = Object.freeze({ build: build, resync: resync, setActive: setActive, badges: badges, PHONE_TABS: PHONE_TABS, entries: entries });
})(self);
