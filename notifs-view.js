// remote/notifs-view.js - B-2804 (v2.0.279): the phone's notification list - every push sent to the phone, with its action one tap away.
// The bell in the top bar (#bellBtn) opens it (switchTab("notifs")); tapping the bell again goes back to the tab he came from.
//
// Rows come from Supabase push_history (a copy of every push_outbox row kept 90 days; remote/deploy/b2804-push-history.sql). The rules (what needs him,
// which button, still needed or not) are remote/push-actions-lib.js = lib/push-actions.js, the same file the computers' bell panel reads.
// Two groups: "Needs you" and "Everything else" (days as small separators). A tap opens the exact spot (ShopperRemote.go -> glGo) and then marks the
// card Done (Undo brings it back). A tap NEVER buys, files, pulls or sends anything. Done / Undo write handled_at on the row, so the phone, the
// laptop and the Optiplex read the same marks. Titles and bodies by textContent only.
//
// Reads: on open, on coming back to the app (while open), and by the page's Refresh button. The badge count reads on boot, on coming back and every
// 5 minutes - never on the 3 s poll. Read failure = the error + "press Refresh to try again". An empty table says so and is not an error.
//
// The bell waits for its table (the migration may be applied after the release): #bellBtn starts hidden and shows when a read of push_history has
// worked once (a light "seen" memory in localStorage lets the next open show it at once). ONLY "the table is not there" (HTTP 404 PGRST205 /
// code 42P01 - A.pushTableMissing) keeps it hidden - with no error text anywhere; asked again on each app open and at the 5-minute badge read,
// never faster. Every other failure keeps the bell, with its honest error - but when the last answer this phone got was "not there yet" (remembered
// as "0"), a failed read changes nothing: the bell stays hidden until a read works. Once the table exists the bell appears by itself, no new release.
(function (root) {
  "use strict";
  var P = root.ShopperPhonePages;
  var doc = root.document;
  var pane = doc.getElementById("notifsPane");
  var bell = doc.getElementById("bellBtn");
  var A = root.ShopperPushActions;
  if (!P || !pane || !A) return;
  var U = P.ui;
  var FIELDS = "id,device_id,title,body,tag,created_at,sent_at,last_error,handled_at,seen_at";
  var WINDOW_ROWS = 200; // one read: the newest 200 rows (about 2 weeks at ~80 a week) - the list and the badge use the same window
  var PAGE = 50; // "Everything else" shows 50 at a time
  var BADGE_EVERY_MS = 5 * 60 * 1000;

  var rows = []; // newest first, as read (+ the handled marks this phone just made)
  var loaded = false;
  var loading = false;
  var error = "";
  var readAt = 0;
  var shownRest = PAGE;
  var more = false; // the last read came back full: older rows exist beyond the window
  var cameFrom = "run";
  var badgeBooted = false;
  var livePrompt;
  var lastBadge = -1;
  var SEEN_KEY = "shopperBellSeen";
  var missing = false; // the last answer said "the table is not there yet" (a failed read after it does not change that)
  var lastAsk = 0;

  function R() { return root.ShopperRemote || null; }
  function el(tag, cls, text) { return U.el(tag, cls, text); }
  function names() { var r = R(); try { return r && r.computerNames ? r.computerNames() : {}; } catch (e) { return {}; } }
  function live() { var r = R(); try { return r && r.livePrompt ? r.livePrompt() : livePrompt; } catch (e) { return undefined; } }
  function isOpen() { var r = R(); return !!(r && r.currentTab && r.currentTab() === "notifs"); }

  // ---------------------------------------------------------------- the bell (it waits for its table)
  function seenBefore() { try { return root.localStorage.getItem(SEEN_KEY) === "1"; } catch (e) { return false; } }
  function missingBefore() { try { return root.localStorage.getItem(SEEN_KEY) === "0"; } catch (e) { return false; } }
  function remember(on) { try { root.localStorage.setItem(SEEN_KEY, on ? "1" : "0"); } catch (e) { /* private mode: the first answer decides */ } }
  function showBell() { if (bell) bell.hidden = false; }
  function hideBell() {
    if (bell) bell.hidden = true;
    var R_ = R();
    if (isOpen() && R_ && R_.switchTab) R_.switchTab(cameFrom && cameFrom !== "notifs" ? cameFrom : "run"); // never leave him on a page nothing can reach
  }
  // One answer from a read of push_history: the table is missing (hide, forget, say nothing) / worked (show, remember) / failed another way (show; the error is the caller's - unless the last answer was "missing": still hidden).
  function judge(r) {
    lastAsk = Date.now();
    if (A.pushTableMissing(r)) { missing = true; rows = []; loaded = false; error = ""; remember(false); hideBell(); return "missing"; }
    if (r && r.ok) { missing = false; remember(true); showBell(); return "ok"; }
    if (missing || missingBefore()) missing = true; else showBell();
    return "error";
  }
  if (bell && seenBefore()) bell.hidden = false; // this phone has seen the table: no wait

  function drawBadge(n) {
    if (!bell) return;
    lastBadge = n;
    var b = bell.querySelector(".bell-badge");
    if (!b) { b = doc.createElement("span"); b.className = "bell-badge"; b.setAttribute("aria-hidden", "true"); bell.appendChild(b); }
    b.hidden = !(n > 0);
    b.textContent = n > 9 ? "9+" : String(n > 0 ? n : "");
    bell.setAttribute("aria-label", n > 0 ? "Notifications, " + n + " need you" : "Notifications");
  }
  function ctx() { return { rows: rows, livePrompt: live(), names: names(), now: Date.now() }; }
  function count() { return A.needsCount(rows, live()); }

  async function read(limitRows, before) {
    var R_ = R();
    if (!R_ || !R_.sb) return { ok: false, reason: "The phone is not ready yet." };
    var path = "push_history?select=" + FIELDS + "&order=created_at.desc&limit=" + limitRows + (before ? "&created_at=lt." + encodeURIComponent(before) : "");
    var res = await R_.sb(path);
    if (!res || !res.ok || !Array.isArray(res.json)) return { ok: false, reason: String((res && res.reason) || "no answer"), status: res && res.status, code: res && res.code };
    return { ok: true, rows: res.json };
  }

  // The badge: a quiet read of the same window (nothing drawn; a failure leaves the last number alone).
  async function badgeRead() {
    if (loading) return;
    var r = await read(WINDOW_ROWS).catch(function () { return { ok: false }; });
    if (judge(r) !== "ok") return; // missing: hidden, nothing said; another failure: the bell shows, the last number stays
    rows = r.rows; loaded = true; error = ""; readAt = Date.now(); more = r.rows.length >= WINDOW_ROWS;
    drawBadge(count());
    if (isOpen()) draw();
  }

  async function load() {
    if (loading) return;
    loading = true; error = "";
    draw();
    var r = await read(WINDOW_ROWS).catch(function (e) { return { ok: false, reason: String(e && e.message || e) }; });
    loading = false;
    var j = judge(r);
    if (j === "missing") return; // the bell is gone and he was sent back; no error text
    if (r.ok) { rows = r.rows; loaded = true; readAt = Date.now(); shownRest = PAGE; more = r.rows.length >= WINDOW_ROWS; drawBadge(count()); }
    else { error = r.reason; }
    draw();
  }

  async function loadOlder() {
    if (loading || !rows.length) return;
    loading = true; draw();
    var r = await read(WINDOW_ROWS, rows[rows.length - 1].created_at).catch(function (e) { return { ok: false, reason: String(e && e.message || e) }; });
    loading = false;
    if (judge(r) === "missing") return;
    if (r.ok) {
      var have = {}; rows.forEach(function (x) { have[x.id] = 1; });
      rows = rows.concat(r.rows.filter(function (x) { return !have[x.id]; }));
      more = r.rows.length >= WINDOW_ROWS;
      shownRest += PAGE;
      drawBadge(count());
    } else { error = r.reason; }
    draw();
  }

  // ---------------------------------------------------------------- Done / Undo
  async function mark(ids, on) {
    var R_ = R();
    if (!R_ || !R_.sb || !ids.length) return false;
    var at = on ? new Date().toISOString() : null;
    var prev = {};
    rows.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { prev[x.id] = x.handled_at || null; x.handled_at = at; } });
    drawBadge(count()); draw();
    var res = await R_.sb("push_history?id=in.(" + ids.join(",") + ")", { method: "PATCH", body: { handled_at: at }, prefer: "return=minimal" });
    if (!res || !res.ok) {
      rows.forEach(function (x) { if (x.id in prev) x.handled_at = prev[x.id]; });
      drawBadge(count()); draw();
      if (R_.toast) R_.toast("Couldn't save that - " + ((res && res.reason) || "no answer") + ". Press Refresh.", true);
      return false;
    }
    return true;
  }

  // The tap: open the exact spot FIRST (inside the tap - iOS only lets an outside link open from a real tap), then save Done.
  function act(card, viaUrl) {
    var R_ = R();
    var a = card.action;
    if (!a) return;
    try {
      if (viaUrl && a.url) root.open(a.url, "_blank", "noopener");
      else if (R_ && R_.go && a.target) R_.go(a.target, a.family === "pf-hold" && a.asin ? { focus: a.asin } : undefined);
    } catch (e) { /* the page just does not open */ }
    if (card.state === "needs") mark([card.id], true);
  }

  // ---------------------------------------------------------------- drawing
  function button(label, cls, fn) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", function (e) { e.stopPropagation(); fn(e); });
    return b;
  }
  function cardNode(card) {
    var c = el("div", "nf-card nf-" + card.state);
    c.setAttribute("data-id", card.id);
    var top = el("div", "nf-top");
    top.appendChild(el("b", "nf-title", card.title));
    top.appendChild(el("span", "nf-time", card.time));
    c.appendChild(top);
    var meta = [card.computer].filter(Boolean).join(" · ");
    if (meta) c.appendChild(el("div", "nf-meta", meta));
    if (card.body) c.appendChild(el("p", "nf-body", card.body));
    if (card.notDelivered) c.appendChild(el("p", "nf-bad", card.notDelivered));
    if (card.note) c.appendChild(el("span", "nf-note nf-note-" + card.state, card.note));
    var btns = el("div", "nf-btns");
    if (card.action && card.action.target) btns.appendChild(button(card.action.label, "primary-btn nf-go", function () { act(card, false); }));
    if (card.action && card.action.url) btns.appendChild(button(card.action.target ? "Seller Central" : card.action.label, "secondary-btn nf-sc", function () { act(card, true); }));
    if (card.state === "needs") btns.appendChild(button("Done", "secondary-btn nf-done", function () { mark([card.id], true); }));
    if (card.handled) btns.appendChild(button("Undo", "secondary-btn nf-undo", function () { mark([card.id], false); }));
    if (btns.childNodes.length) c.appendChild(btns);
    if (card.action && card.state === "needs" && (card.action.target || card.action.url)) {
      c.classList.add("nf-tap");
      c.addEventListener("click", function () { act(card, !card.action.target); });
    }
    return c;
  }

  function sectionHead(title, n, extra) {
    var h = el("div", "nf-sh");
    h.appendChild(el("h3", "nf-h", title));
    h.appendChild(el("span", "nf-count", String(n)));
    if (extra) h.appendChild(extra);
    return h;
  }

  function draw() {
    pane.textContent = "";
    var head = el("div", "nf-head");
    head.appendChild(el("h2", "nf-pagetitle", "Notifications"));
    var rf = button(loading ? "Reading..." : "Refresh", "secondary-btn nf-refresh", function () { load(); });
    rf.disabled = loading;
    head.appendChild(rf);
    pane.appendChild(head);
    pane.appendChild(el("p", "muted small nf-asof", readAt ? "Read " + new Date(readAt).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }) + " CT - every push sent to your phone" : "Every push sent to your phone"));
    if (error) {
      pane.appendChild(el("p", "nf-error", "Couldn't read the notifications: " + error + ". Press Refresh to try again."));
      if (!loaded) return;
    }
    if (!loaded) { pane.appendChild(el("p", "muted", loading ? "Reading..." : "Opening...")); return; }
    if (!rows.length) { pane.appendChild(el("p", "muted nf-empty", "Nothing here yet - every push sent to your phone shows up here.")); return; }

    var model = A.buildNotifList(rows, ctx());
    var needsSec = el("section", "nf-sec nf-sec-needs");
    var all = model.needs.length ? button("Mark all done", "secondary-btn nf-all", function () { mark(model.needs.slice(0, 100).map(function (c) { return c.id; }), true); }) : null;
    needsSec.appendChild(sectionHead("Needs you", model.needs.length, all));
    if (!model.needs.length) needsSec.appendChild(el("p", "muted nf-none", "Nothing needs you."));
    var lastDay = "";
    model.needs.forEach(function (c) {
      if (c.day !== lastDay) { lastDay = c.day; needsSec.appendChild(el("div", "nf-day", c.dayLabel)); }
      needsSec.appendChild(cardNode(c));
    });
    pane.appendChild(needsSec);

    var restSec = el("section", "nf-sec nf-sec-rest");
    restSec.appendChild(sectionHead("Everything else", model.rest.length));
    lastDay = "";
    model.rest.slice(0, shownRest).forEach(function (c) {
      if (c.day !== lastDay) { lastDay = c.day; restSec.appendChild(el("div", "nf-day", c.dayLabel)); }
      restSec.appendChild(cardNode(c));
    });
    if (model.rest.length > shownRest) restSec.appendChild(button("Show older", "secondary-btn nf-older", function () { shownRest += PAGE; draw(); }));
    else if (more) restSec.appendChild(button(loading ? "Reading..." : "Show older", "secondary-btn nf-older", loadOlder));
    pane.appendChild(restSec);
  }

  // ---------------------------------------------------------------- the bell button, coming back, the 5-minute badge
  if (bell) {
    bell.addEventListener("click", function () {
      var R_ = R();
      if (!R_ || !R_.switchTab) return;
      if (isOpen()) R_.switchTab(cameFrom && cameFrom !== "notifs" ? cameFrom : "run");
      else { cameFrom = R_.currentTab ? R_.currentTab() : "run"; R_.switchTab("notifs"); }
    });
  }
  doc.addEventListener("visibilitychange", function () {
    if (doc.hidden || !badgeBooted) return;
    if (missing && Date.now() - lastAsk < BADGE_EVERY_MS) return; // a missing table is asked again each app open and every 5 minutes, never faster
    if (isOpen()) load(); else badgeRead();
  });
  setInterval(function () { if (badgeBooted && !doc.hidden) badgeRead(); }, BADGE_EVERY_MS);

  P.register("notifs", {
    pane: pane,
    // each payload (every poll): only remembers the open question - no network here. The first one means the phone is signed in: read the badge once.
    render: function (p) {
      var was = livePrompt && livePrompt.kind;
      livePrompt = p ? (p.prompt || null) : undefined;
      var now = livePrompt && livePrompt.kind;
      if (!badgeBooted) { badgeBooted = true; badgeRead(); }
      else if (was !== now) { if (loaded) drawBadge(count()); if (isOpen() && loaded) draw(); } // the open question changed: "Already answered" may now apply
    },
    shown: function () { if (!loaded || Date.now() - readAt > 2000) load(); else draw(); },
  });
  root.ShopperNotifs = Object.freeze({ load: load, badge: badgeRead, count: count, draw: draw, rows: function () { return rows.slice(); } });
})(self);
