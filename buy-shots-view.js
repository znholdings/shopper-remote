// remote/buy-shots-view.js - B-1173 (v2.0.64): the buy-tab snapshot on each
// Buy Queue line. The laptop publishes, per line, the object path of the
// newest picture in the PRIVATE "buy-shots" bucket (payload.buyShots); this
// file asks Supabase Storage for short-lived signed URLs (signed-in session,
// one request for every path that needs one) and shows a thumbnail; a tap
// opens the full picture. Nothing here is a public URL.
//
// Loads pictures only while the app is open and visible, and - with "Wi-Fi
// only on the phone" on - not when the browser says it is on cellular. Most
// phones (Safari) do not say; then it loads.
//
// Loaded after app.js and uses its globals (token(), CFG) at call time.
// textContent only; the full view closes with the `hidden` attribute.
// B-1250 (v2.0.73) -> B-2965: the full view FOLLOWS THE BUY - each newer picture replaces the one on screen, loaded first, and it moves
// to the next line by itself (see "the full view" below).
(function () {
  "use strict";
  const BUCKET = "buy-shots";
  const SIGN_SECONDS = 300;
  const RESIGN_BEFORE_MS = 30000;
  const CACHE_MAX = 200;
  const KIND_LABELS = { product: "Product page", cart: "Cart", placed: "Order placed", verified: "Verified", timed: "Live" };

  const cache = new Map(); // path -> { url, exp }
  let signing = null;
  let lastPayload = null;
  let lastDeps = {};
  // A sign request that failed waits this long before the next try (not every 3 s poll).
  const SIGN_RETRY_MS = 30000;
  let signBlockedUntil = 0;

  // ------------------------------------------------------------ pure rules
  function connectionType(nav) {
    const c = nav && (nav.connection || nav.mozConnection || nav.webkitConnection);
    return c && typeof c.type === "string" && c.type ? c.type : "unknown";
  }
  function onCellular(nav) {
    return connectionType(nav) === "cellular";
  }
  // hidden -> never; Wi-Fi only + the browser SAYS cellular -> no; unknown -> load.
  function shouldLoad({ wifiOnly, hidden, nav } = {}) {
    if (hidden) return false;
    if (wifiOnly && onCellular(nav)) return false;
    return true;
  }
  function absoluteSignedUrl(base, signedURL) {
    const s = String(signedURL || "");
    if (!s) return "";
    if (/^https:\/\//.test(s)) return s;
    return String(base || "").replace(/\/+$/, "") + "/storage/v1" + (s.charAt(0) === "/" ? "" : "/") + s;
  }
  function signRequest({ url, anonKey, token, paths }) {
    return {
      url: String(url || "").replace(/\/+$/, "") + "/storage/v1/object/sign/" + BUCKET,
      init: {
        method: "POST",
        headers: { apikey: String(anonKey || ""), Authorization: "Bearer " + String(token || ""), "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: SIGN_SECONDS, paths }),
      },
    };
  }
  function needsSign(path, nowMs) {
    const c = cache.get(path);
    return !c || c.exp - RESIGN_BEFORE_MS <= nowMs;
  }
  // B-1642: a picture older than a minute says so ("Last picture - 7 min ago"), and when the
  // computer has not published for a while says that too - never a live-looking time.
  function caption(e, deps) {
    let kind = KIND_LABELS[e && e.kind] || "Snapshot";
    const at = Number(e && e.at);
    if (!at) return kind;
    const d = new Date(at);
    const nowMs = deps && deps.now != null ? Number(deps.now) : Date.now();
    const age = nowMs - at;
    let text;
    if (age > 60000) {
      const m = Math.max(1, Math.round(age / 60000));
      const ago = m < 60 ? m + " min ago" : Math.round(m / 60) + " h ago";
      text = "Last picture · " + ago;
    } else {
      text = kind + " · " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
    }
    if (deps && deps.stale) {
      text += " - no update for " + (deps.staleMin || Math.max(1, Math.round(age / 60000))) + " min, waiting for " + (deps.deviceName || "the computer") + " to reconnect";
    }
    return text;
  }

  // ------------------------------------------------------------ signing
  async function signPaths(paths, deps = {}) {
    const cfg = deps.cfg || self.SHOPPER_REMOTE_CONFIG || {};
    const getToken = deps.getToken || (typeof token === "function" ? token : null); // eslint-disable-line no-undef
    const f = deps.fetchImpl || (typeof fetch === "function" ? fetch : null);
    const nowMs = deps.now ? deps.now() : Date.now();
    if (!paths.length || !getToken || !f || !cfg.url) return 0;
    const t = await getToken();
    if (!t) return 0;
    const req = signRequest({ url: cfg.url, anonKey: cfg.anonKey, token: t, paths });
    const resp = await f(req.url, req.init).catch(() => null);
    if (!resp || !resp.ok) return 0;
    const list = await resp.json().catch(() => null);
    let n = 0;
    for (const r of Array.isArray(list) ? list : []) {
      const signed = r && (r.signedURL || r.signedUrl);
      if (!r || r.error || !signed || !r.path) continue;
      cache.set(r.path, { url: absoluteSignedUrl(cfg.url, signed), exp: nowMs + SIGN_SECONDS * 1000 });
      n++;
    }
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return n;
  }

  // ------------------------------------------------------------ drawing
  function hintEl(doc) {
    let h = doc.getElementById("buyShotsHint");
    if (h) return h;
    const lines = doc.getElementById("lines");
    if (!lines || !lines.parentNode) return null;
    h = doc.createElement("p");
    h.id = "buyShotsHint";
    h.className = "bs-hint";
    h.hidden = true;
    lines.parentNode.insertBefore(h, lines);
    return h;
  }

  // ------------------------------------------------------------ the full view
  // B-2965 (V2 Buy Queue): the open viewer FOLLOWS THE BUY - when the run moves to the next line it moves with it, without closing.
  //   live   = the line being bought now, in the run and on the computer the phone is following. A line change says "waiting" until that
  //            line's own picture is loaded. The picture must carry this computer, this run and this line in its path, so a picture that
  //            arrives late (another line, run or computer) is never drawn.
  //   pinned = one picture held on purpose (Pin, or a tap on a line that is not being bought). It never moves; "Go live" returns to the buy.
  // Display only: nothing here asks for a picture, changes how often one is taken, or touches the buy.
  const LIVE_RUN = new Set(["running", "paused", "collecting_urls", "aborting"]);
  const seg = (v) => String(v == null ? "" : v).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80) || "_"; // = lib/buy-shots.js pathSegment
  let view = null; // { mode, lineId, runId, computer, shown: path | "", want: path | "", old: path | "" }
  let signSeq = 0; // one answer per request: an answer for an older run / computer / session draws nothing
  const lastPathOf = new Map(); // run + line -> its newest path while it was NOT the line being bought

  // What the viewer follows: this phone's own computer, or - only while deps.follow is handed in (remote/app.js followOther: the viewer is open, visible and live and
  // the OTHER computer is the one buying) - that computer's run. A read-only view of it: pairing, commands and the lines below never change.
  // view.only = { id, runId, name }: opened for one named computer's run ("Watch the buy on ..."): nothing else is ever shown in it, also before its first read.
  function source() {
    const d = lastDeps || {};
    if (view && view.only && !(d.follow && d.follow.computer === view.only.id)) return { p: null, deps: { ...d, computer: view.only.id, deviceName: view.only.name, stale: false, opening: true } };
    return d.follow && d.follow.payload ? { p: d.follow.payload, deps: { ...d, ...d.follow } } : { p: lastPayload, deps: d };
  }
  function wantsRun() {
    const f = typeof document !== "undefined" && document.getElementById("buyShotsFull");
    return !!(f && !f.hidden && view && view.mode === "live" && !document.hidden);
  }
  const only = () => (isOpen() && view && view.only) || null;
  function isOpen() { const f = document.getElementById("buyShotsFull"); return !!(f && !f.hidden); }
  // The line being bought and its newest picture, or why there is none. Pure.
  function liveFrame(p, deps = {}) {
    const run = (p && p.run) || null;
    const bs = (p && p.buyShots) || null;
    if (!run) return { state: "none", lineId: "", runId: "", entry: null };
    const runId = String(run.queueId || "");
    const lineId = String(run.currentLineId || "");
    const out = { state: LIVE_RUN.has(run.status) ? "live" : "ended", status: run.status || "", lineId, runId, entry: null };
    const e = bs && bs.mode !== "off" && String(bs.runId || "") === runId && lineId && bs.lines ? bs.lines[lineId] : null;
    if (!e || typeof e.path !== "string") return out;
    const part = e.path.split("/");
    if (part.length !== 4 || part[1] !== seg(runId) || part[2] !== seg(lineId)) return out;
    if (deps.computer && part[0] !== seg(deps.computer)) return out;
    out.entry = e;
    return out;
  }
  function lineName(p, lineId) {
    const l = ((p && p.lines) || []).find((x) => x && x.lineId === lineId);
    return String((l && (l.title || l.asin)) || (p && p.run && p.run.currentLineId === lineId && p.run.currentAsin) || "").slice(0, 90);
  }
  // Remember what each line had before its turn: a retried line's old picture is not its fresh one.
  function noteLines(p) {
    const run = p && p.run;
    const bs = p && p.buyShots;
    const now = run ? String(run.queueId || "") + "|" + String(run.currentLineId || "") : "";
    if (bs && bs.lines) for (const id of Object.keys(bs.lines)) {
      const key = String(bs.runId || "") + "|" + id;
      if (key !== now) lastPathOf.set(key, bs.lines[id].path);
    }
    while (lastPathOf.size > CACHE_MAX) lastPathOf.delete(lastPathOf.keys().next().value);
  }

  function closeFull(doc) {
    const f = doc.getElementById("buyShotsFull");
    view = null;
    if (!f) return;
    f.hidden = true;
    f.querySelector("img").removeAttribute("src");
    if (f._back && f._back.isConnected) { try { f._back.focus({ preventScroll: true }); } catch (e) { /* no focus to give back */ } }
    f._back = null;
  }
  function fullEl(doc) {
    let f = doc.getElementById("buyShotsFull");
    if (f) return f;
    f = doc.createElement("div");
    f.id = "buyShotsFull";
    f.className = "bs-full";
    f.hidden = true;
    f.setAttribute("role", "dialog");
    f.setAttribute("aria-modal", "true");
    f.setAttribute("aria-label", "Buy tab snapshot");
    const mk = (tag, cls, text) => { const n = doc.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
    const bar = mk("div", "bs-bar");
    const state = mk("span", "bs-state");
    state.setAttribute("role", "status");
    const pin = mk("button", "bs-btn bs-pin", "Pin");
    const close = mk("button", "bs-btn bs-close", "Close");
    pin.type = close.type = "button";
    bar.append(state, pin, close);
    const name = mk("div", "bs-name");
    const img = mk("img", "bs-pic");
    img.alt = "Buy tab snapshot";
    const cap = mk("div", "bs-cap");
    f.append(bar, name, img, cap);
    pin.addEventListener("click", () => {
      if (!view) return;
      if (view.mode === "live") { if (!view.shown) return; view.mode = "pinned"; view.want = ""; }
      else view = { mode: "live", lineId: "", runId: "", computer: "", shown: "", want: "", old: "", only: view.only || null };
      paintFull(doc);
      if (lastPayload) render(lastPayload, lastDeps);
    });
    close.addEventListener("click", () => closeFull(doc));
    img.addEventListener("click", () => closeFull(doc)); // a tap on the picture closes it, as before
    f.addEventListener("keydown", (e) => { if (e.key === "Escape") closeFull(doc); });
    doc.body.appendChild(f);
    return f;
  }

  // words: what the bar and the caption say now.
  function paintFull(doc, words = {}) {
    const f = doc.getElementById("buyShotsFull");
    if (!f || !view) return;
    const pinned = view.mode === "pinned";
    f.setAttribute("data-mode", view.mode);
    f.classList.toggle("is-waiting", !pinned && !view.shown);
    const st = f.querySelector(".bs-state");
    const stText = (pinned ? "Pinned" : words.waiting ? "Waiting" : words.ended ? "Buy ended" : "Live") + (view.where ? " \u00b7 " + view.where : "");
    if (st.textContent !== stText) st.textContent = stText;
    const pin = f.querySelector(".bs-pin");
    pin.textContent = pinned ? "Go live" : "Pin";
    pin.disabled = !pinned && !view.shown;
    if (words.name != null) f.querySelector(".bs-name").textContent = words.name;
    if (words.cap != null) f.querySelector(".bs-cap").textContent = words.cap;
  }

  // A tapped thumbnail: the line being bought opens live, any other line opens pinned on that picture.
  function openFull(doc, url, text, lineId, path) {
    const f = fullEl(doc);
    const src = source();
    const lf = liveFrame(src.p, src.deps);
    const isLive = lf.state === "live" && !!lineId && lf.lineId === lineId;
    view = { mode: isLive ? "live" : "pinned", lineId: lineId || "", runId: lf.runId, computer: String((lastDeps && lastDeps.computer) || ""), shown: path || "", want: "", old: "" };
    if (path) newest.set(frameKey(path), Math.max(frameAt(path), newest.get(frameKey(path)) || 0));
    f.querySelector("img").src = url;
    f._back = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    f.hidden = false;
    paintFull(doc, { name: lineName(lastPayload, lineId), cap: text });
    try { f.querySelector(".bs-close").focus({ preventScroll: true }); } catch (e) { /* no focus */ }
  }

  // The "Watch" link: open on the buy itself, with or without a picture yet.
  function openLive(doc, target) {
    doc = doc || document;
    const f = fullEl(doc);
    view = { mode: "live", lineId: "", runId: "", computer: "", shown: "", want: "", old: "", only: target && target.id ? { id: String(target.id), runId: String(target.runId || ""), name: String(target.name || "") } : null };
    f.querySelector("img").removeAttribute("src");
    f._back = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    f.hidden = false;
    paintFull(doc);
    if (lastPayload) render(lastPayload, lastDeps);
    try { f.querySelector(".bs-close").focus({ preventScroll: true }); } catch (e) { /* no focus */ }
  }

  // Move the open live view to what the run is doing now. Returns a path that still needs a signed link, or "".
  const wifiRule = (p) => !!((p && p.buyShots && p.buyShots.wifiOnly) || (lastPayload && lastPayload.buyShots && lastPayload.buyShots.wifiOnly));
  function followFull(doc) {
    const { p, deps } = source();
    const held = wifiRule(p) && onCellular(deps.nav || (typeof navigator !== "undefined" ? navigator : null));
    const f = doc.getElementById("buyShotsFull");
    if (!f || f.hidden || !view || view.mode !== "live") return "";
    if (deps.opening) { view.where = deps.deviceName || ""; paintFull(doc, { waiting: true, name: "", cap: "Looking for the buy on " + (deps.deviceName || "the computer") + "..." }); return ""; }
    const lf = liveFrame(p, deps);
    const computer = String(deps.computer || "");
    const where = deps.deviceName || "the computer";
    view.where = deps.deviceName || "";
    if (lf.state !== "live") {
      view.want = "";
      paintFull(doc, { ended: !deps.lost, waiting: !!deps.lost, cap: (deps.lost ? "The buy on " + where + " cannot be read just now." : lf.status === "done" ? "The Buy Queue finished." : "No buy is running on " + where + ".") + (view.shown ? " This is the last picture." : "") });
      return "";
    }
    if (view.lineId !== lf.lineId || view.runId !== lf.runId || view.computer !== computer) { // the buy moved on
      view = { mode: "live", lineId: lf.lineId, runId: lf.runId, computer, shown: "", want: "", where: deps.deviceName || "", only: view.only || null, old: lastPathOf.get(lf.runId + "|" + lf.lineId) || "" };
      f.querySelector("img").removeAttribute("src"); // the last line's picture never stands under this line's name
    }
    const name = lineName(p, lf.lineId);
    const e = lf.entry && lf.entry.path !== view.old && !isOlder(lf.entry.path) ? lf.entry : null;
    const words = () => ({ name, waiting: !view.shown, cap: view.shown && (e || view.entry) ? caption(e || view.entry, { now: deps.now ? deps.now() : Date.now(), stale: deps.stale, staleMin: deps.staleMin, deviceName: deps.deviceName }) : waitingWords(p, lf, held, where, deps) });
    if (!e || held) { paintFull(doc, words()); return ""; }
    if (e.path === view.shown) { paintFull(doc, words()); return ""; }
    const nowMs = deps.now ? deps.now() : Date.now();
    if (needsSign(e.path, nowMs)) { paintFull(doc, view.shown ? {} : words()); return e.path; }
    if (view.want === e.path) return "";
    view.want = e.path;
    const mine = view;
    const url = cache.get(e.path).url;
    const show = () => {
      if (view !== mine || view.mode !== "live" || view.want !== e.path || f.hidden) return; // late: the view moved on, was pinned or closed
      if (!stillWanted(e.path)) { view.want = ""; return; }
      view.shown = e.path;
      view.entry = e;
      newest.set(frameKey(e.path), frameAt(e.path));
      while (newest.size > CACHE_MAX) newest.delete(newest.keys().next().value);
      view.want = "";
      f.querySelector("img").src = url;
      paintFull(doc, words());
    };
    if (!view.shown) paintFull(doc, words());
    const Img = doc.defaultView && doc.defaultView.Image;
    if (typeof Img !== "function") { show(); return ""; }
    const pre = new Img();
    pre.onload = show;
    pre.onerror = () => { cache.delete(e.path); if (view === mine && view.want === e.path) view.want = ""; }; // an expired link: asked for again on the next poll
    pre.src = url;
    return "";
  }
  // Freshness is kept per computer + run + line, by the time in the picture's own path: an older picture never replaces a newer one, also after the view was closed.
  const newest = new Map();
  const frameKey = (path) => String(path).split("/").slice(0, 3).join("/");
  const frameAt = (path) => Number((/^(\d+)-/.exec(String(path).split("/")[3] || "") || [])[1]) || 0;
  const isOlder = (path) => frameAt(path) < (newest.get(frameKey(path)) || 0);
  // Asked again when a picture has finished loading: the screen, the settings, the connection and the buy may have changed since it was asked for.
  function stillWanted(path) {
    const { p, deps } = source();
    const doc = deps.doc || document;
    const nav = deps.nav || (typeof navigator !== "undefined" ? navigator : null);
    const bs = p && p.buyShots;
    if (!bs || bs.mode === "off") return false;
    if (!shouldLoad({ wifiOnly: wifiRule(p), hidden: deps.hidden != null ? deps.hidden : !!doc.hidden, nav })) return false;
    const lf = liveFrame(p, deps);
    return lf.state === "live" && !!lf.entry && lf.entry.path === path && !isOlder(path);
  }
  // Why the line being bought has no picture yet, in plain words.
  function waitingWords(p, lf, held, where, deps) {
    const bs = p && p.buyShots;
    if (!bs || bs.mode === "off") return "Snapshots are off - turn them on in Settings \u2192 Phone Remote.";
    if (held) return "Paused on cellular (Wi-Fi only).";
    if (!lf.lineId) return "Between lines - waiting for the next one.";
    if (deps.stale) return "Waiting for " + where + " to reconnect.";
    if (freshSkip(bs, deps)) return "No picture yet: " + bs.skip.why + " on " + where + ".";
    return "Waiting for this line's first picture.";
  }

  function clearThumbs(doc) {
    for (const n of doc.querySelectorAll("#lines .bs-shot")) n.remove();
    for (const row of doc.querySelectorAll("#lines .line.bqd")) cardAge(row, "");
  }

  // B-3074: a finished line's card says the picture's age with its details ("" = no picture, nothing said).
  function cardAge(row, text) {
    const age = row.querySelector(".bqd-age");
    if (!age) return;
    age.textContent = String(text || "").replace(/^Last picture \u00b7 /, "");
    age.hidden = age.previousElementSibling.hidden = !text;
  }

  // B-1641: the newest skip is under 2 min old and no picture is newer than it.
  function freshSkip(bs, deps) {
    const sk = bs && bs.skip;
    if (!sk || !sk.at) return false;
    const nowMs = deps && deps.now ? deps.now() : Date.now();
    if (nowMs - sk.at > 120000) return false;
    for (const id of Object.keys((bs && bs.lines) || {})) if (Number(bs.lines[id].at) >= sk.at) return false;
    return true;
  }

  function render(p, deps = {}) {
    const doc = deps.doc || document;
    const nav = deps.nav || (typeof navigator !== "undefined" ? navigator : null);
    lastPayload = p || null;
    lastDeps = deps;
    noteLines(p);
    if (deps.follow && deps.follow.payload) noteLines(deps.follow.payload);
    const bs = p && p.buyShots ? p.buyShots : null;
    const hint = hintEl(doc);
    const mode = bs ? bs.mode : "off";
    const hasRun = !!(p && p.run);
    const cellularBlocked = !!(bs && bs.wifiOnly && onCellular(nav));
    if (hint) {
      if (hasRun && mode === "off") {
        hint.textContent = "Snapshots off - turn them on in Settings → Phone Remote on either computer (one shared setting).";
        hint.hidden = false;
      } else if (hasRun && mode !== "off" && freshSkip(bs, deps)) {
        hint.textContent = "No fresh picture: " + bs.skip.why + " on " + (deps.deviceName || "the computer") + " - bring the buy tab to the front there.";
        hint.hidden = false;
      } else if (hasRun && cellularBlocked) {
        hint.textContent = "Snapshots paused on cellular (Wi-Fi only).";
        hint.hidden = false;
      } else {
        hint.hidden = true;
      }
    }
    if (mode === "off" || !bs || !bs.lines) {
      clearThumbs(doc);
      const off = followFull(doc);
      if (off) signSoon([off], deps);
      return { shown: 0, toSign: 0 };
    }
    const hidden = deps.hidden != null ? deps.hidden : !!doc.hidden;
    if (!shouldLoad({ wifiOnly: !!bs.wifiOnly, hidden, nav })) {
      if (!hidden) followFull(doc);
      return { shown: 0, toSign: 0, held: true };
    }
    const nowMs = deps.now ? deps.now() : Date.now();
    const toSign = [];
    let shown = 0;
    for (const row of doc.querySelectorAll("#lines .line[data-line-id]")) {
      const e = bs.lines[row.getAttribute("data-line-id")];
      let btn = row.querySelector(".bs-shot");
      if (!e || !e.path) {
        if (btn) btn.remove();
        cardAge(row, "");
        continue;
      }
      if (needsSign(e.path, nowMs)) {
        toSign.push(e.path);
        continue;
      }
      const url = cache.get(e.path).url;
      if (!btn) {
        btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "bs-shot";
        const img = doc.createElement("img");
        img.alt = "Buy tab snapshot";
        img.loading = "lazy";
        img.decoding = "async";
        const cap = doc.createElement("span");
        cap.className = "bs-cap";
        btn.appendChild(img);
        btn.appendChild(cap);
        btn.addEventListener("click", () => openFull(doc, btn.getAttribute("data-url"), btn.getAttribute("data-cap"), row.getAttribute("data-line-id"), btn.getAttribute("data-path")));
        const slot = row.querySelector(".bqd-pic"); // B-3074: a card has its own place for it
        const top = row.querySelector(".l-title") || row.querySelector(".l-top");
        if (slot) slot.appendChild(btn);
        else if (top && top.nextSibling) row.insertBefore(btn, top.nextSibling);
        else row.appendChild(btn);
      }
      if (btn.getAttribute("data-path") !== e.path) {
        btn.setAttribute("data-path", e.path);
        btn.querySelector("img").src = url;
      }
      const text = caption(e, { now: nowMs, stale: deps.stale, staleMin: deps.staleMin, deviceName: deps.deviceName });
      btn.setAttribute("data-url", url);
      btn.setAttribute("data-cap", text);
      btn.querySelector(".bs-cap").textContent = text;
      cardAge(row, text);
      shown++;
    }
    const wanted = followFull(doc); // B-2965: the open viewer, whether or not its line is in the list below
    if (wanted) toSign.unshift(wanted);
    signSoon(toSign, deps);
    return { shown, toSign: toSign.length };
  }
  function signSoon(toSign, deps) {
    const nowMs = deps.now ? deps.now() : Date.now();
    if (toSign.length && !signing && nowMs >= signBlockedUntil) {
      const mine = ++signSeq;
      signing = signPaths([...new Set(toSign)], deps)
        .catch(() => 0)
        .then((n) => {
          if (mine !== signSeq) return;
          signing = null;
          if (!n) signBlockedUntil = (deps.now ? deps.now() : Date.now()) + SIGN_RETRY_MS;
          else if (lastPayload) render(lastPayload, lastDeps); // what is on screen NOW, never the screen this was asked for
        });
    }
  }

  self.ShopperBuyShotsPhone = { render, shouldLoad, onCellular, connectionType, absoluteSignedUrl, signRequest, signPaths, caption, openFull, openLive, liveFrame, wantsRun, isOpen, only, _view: () => view, _cache: cache, _signing: () => signing, _reset: () => { cache.clear(); newest.clear(); signSeq++; signing = null; signBlockedUntil = 0; lastPayload = null; } };
})();
