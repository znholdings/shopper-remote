// remote/buyqueue-v2-view.js - B-2965 (V2 Stage 2, Buy Queue, phone). Classic script, after app.js, run-view.js, buy-shots-view.js and queue-preview-view.js.
// V2 off: returns at once (self.ShopperBuyQueueV2 stays undefined; remote/app.js then does exactly what it did).
// V2 on: the Buy Queue screen's EXISTING nodes (same ids, same listeners) are put in the redesign's order and one of three views shows
// (#runPane[data-bq-view], remote/buyqueue-v2.css): "live" (a run is on), "preview" (the next buy) or "results" (the last run). It also owns
//   - the one "Review destinations" button and the board behind it, whose last button is "Start on <computer>";
//   - the check right before that Start is sent, and what the screen says until the computer confirms it.
// It changes no rule: the Start goes through app.js sendCommand with the same payload as before. Text nodes only.
// Any error puts the page back as it was (fail()).
(function () {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2")) return;
  const $ = (id) => document.getElementById(id);
  function node(tag, cls, text, id) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); if (id) n.id = id; return n; }
  function figure(n) { n.setAttribute("data-v2-figure", ""); return n; } // a live figure = the body face
  function put(n, text) { const t = String(text == null ? "" : text); if (n.textContent !== t) n.textContent = t; }
  function btn(text, cls, fn) { const b = node("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }

  const usd = (n) => (Number(n) < 0 ? "-$" : "$") + Math.abs(Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const LIVE = new Set(["running", "paused", "collecting_urls", "aborting"]);
  const FINISHED = new Set(["done", "aborted", "error"]);
  const FRESH_MS = 30 * 1000; // a list read longer ago than this is read again before Start
  const NO_RECEIPT_MS = 20 * 1000; // the send had no receipt: long enough for a run that did start to show here
  const READ_MS = 8 * 1000; // one read of the check before a Start
  const OTHERS_MS = 15 * 1000; // how often the open preview looks whether another computer buys
  const REREAD_MAX_MS = 200 * 1000; // the list read gives up by itself after 3 minutes
  const MODE_WORDS = { auto: "Auto - place every order", "per-product": "Per product - approve once each", "per-order": "Per order - ask every time" };
  const MODE_SAID = { auto: "Auto places every order without asking.", "per-product": "Asks once for each product.", "per-order": "Asks before every order." };
  const STOP_WORDS = { asap: "Stop after the order it is placing", finishLine: "Finish the current line" };

  const view = { key: null, picked: false, name: "preview" };
  let dead = false;
  let built = null; // { pane, order, startKids, mine }
  let meters = null;
  let startBtn = null;
  let buylistBtn = null; // in its place while there is nothing to buy
  let board = null; // { shown, ctl } while the House / Prep board is open
  let go = null; // the Start this phone sent: { phase: sending | sent | unsure | started | failed, at, hold, text }
  let others = { at: 0, tried: 0, list: [] }; // the computers whose Buy Queue holds lines now, as last read
  let askedPick = null; // the computer the list was last asked for by itself

  // ---------------------------------------------------------------- reads
  const Q = () => self.ShopperQueuePreview || null;
  const listState = () => { const q = Q(); return (q && q._state) || {}; };
  const pickNow = () => String(els.runOnSelect.value || "");
  const pickId = (v) => String(v || deviceId || ""); // no pick = the paired computer answers
  const isLive = (p) => !!(p && p.run && LIVE.has(p.run.status));
  function computerName(v) {
    const list = currentStartList();
    const id = String(v || (list && list.defaultId) || "");
    const c = list && list.computers.find((x) => x.id === id);
    return (c && c.name) || deviceName || "the main computer";
  }
  // The lines on screen were read for another computer than the one picked.
  function otherList() { const st = listState(); return !!st.res && pickId(st.listFor) !== pickId(pickNow()); }
  // Nothing to buy in any group (Shopper's own lines, the ones to buy elsewhere, the sets) - the same three the computer's own page counts. No House / Prep choice is not "empty".
  function countOf(res) { return res && res.counts ? (res.counts.buy || 0) + (res.counts.elsewhere || 0) + (res.counts.sets || 0) : res && Array.isArray(res.lines) ? res.lines.length : 0; }
  function emptyList() { const st = listState(); return !!st.res && !st.loading && !st.failed && !otherList() && countOf(st.res) === 0; }
  const EMPTY_SAID = "No approved lines to buy. Approve lines on the Buylist, then tap Refresh.";

  // The rows the computers themselves check before a Start (busy:buy, lib/buy-pause.js otherQueueRefusal), read with this phone's own sign-in. Read-only.
  // A queue that holds lines counts for 7 days however quiet its computer is; a single buy for 10 minutes - the same limits.
  function holdsOf(rows, now) {
    const out = [];
    for (const r of rows) {
      const v = r && r.payload && r.payload.value, id = String((r && r.device_id) || "").replace(/^shared:busy:buy:/, "");
      if (!v || !id || !(v.running || v.held)) continue;
      const age = now - (Number(v.heartbeatAt) || 0), queue = v.queueHeld === undefined ? true : !!v.queueHeld;
      if (age >= (queue ? 7 * 24 * 60 : 10) * 60 * 1000) continue;
      const word = v.paused || v.restart ? "paused" : "running";
      out.push({ id, now: !v.restart && age < 10 * 60 * 1000, name: String(v.computerName || "another computer").slice(0, 60), word, key: [id, v.runId || v.since || "", word].join("|") });
    }
    return out.sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  async function readOthers() {
    others.tried = Date.now();
    const res = await sb("device_state?device_id=like.shared:busy:buy:*&select=device_id,payload", { timeoutMs: READ_MS });
    if (!res.ok || !Array.isArray(res.json)) return false;
    const list = holdsOf(res.json, Date.now());
    for (const o of list) { const was = others.list.find((x) => x.key === o.key); if (was) { o.seen = was.seen; o.runId = was.runId; } } // the same run: known until the next look
    others = { at: Date.now(), tried: others.tried, list };
    return true;
  }
  // The open screen's look at the other computers, then one redraw. A buy there can be followed when that computer left its note for this
  // viewer and its snapshots are on: asked in the same round, before anything is drawn. A failed look takes the Watch button away.
  async function lookAtOthers() {
    const ok = await readOthers().catch(() => false);
    const o = ok ? others.list.find((x) => x.now && x.id !== deviceId) : null;
    const got = o ? await readBuyOf(o.id).catch(() => null) : null; // B-2967: the note that computer leaves for the viewer
    const p = got && got.state === "live" ? got.payload : null;
    const seen = !!(p && p.buyShots && p.buyShots.mode && p.buyShots.mode !== "off");
    for (const x of others.list) { x.seen = !!o && x.key === o.key && seen; x.runId = x.seen ? String(p.run.queueId || "") : ""; }
    render();
  }
  // a buy on another computer that is on, and that this phone could read at its last look
  const watchable = () => (Date.now() - others.at < 3 * OTHERS_MS ? others.list.find((o) => o.id !== deviceId && o.now && o.seen) : null) || null;
  const targetId = () => { const l = currentStartList(); return String(pickNow() || (l && l.defaultId) || deviceId || ""); };
  // The picked computer itself: only a queue it reports as going on now (a computer never refuses itself over an old row, or over a saved queue Resume would continue).
  // The paired computer says it in its own state (isLive).
  const onTarget = () => others.list.find((o) => o.id === targetId() && o.id !== deviceId && o.now) || null;
  const elsewhere = () => others.list.filter((o) => o.id !== targetId());
  const targetSaid = (o) => "A Buy Queue is already " + o.word + " on " + o.name + ".";

  const held = () => !!go && Date.now() - go.at < go.hold;
  const ms = (v) => (typeof v === "number" ? v : Date.parse(v || "")) || 0;

  // ---------------------------------------------------------------- layout
  function stat(labelId, label, numId, subId) {
    const s = node("div", "bqp-stat");
    s.append(figure(node("span", "bqp-label", label, labelId)), figure(node("b", "bqp-num", "-", numId)), figure(node("span", "bqp-sub", "", subId)));
    return s;
  }
  function meter(id, cls) { const m = node("div", "s-v2-meter " + (cls || ""), null, id); m.append(node("span")); return m; }

  function build() {
    const pane = $("runPane"), startRow = $("startRow");
    const one = (sel) => { const n = pane.querySelector(":scope > " + sel); if (!n) throw new Error("missing " + sel); return n; };
    const before = { pane, order: [...pane.childNodes], startKids: [...startRow.childNodes], mine: [], previewText: els.previewBtn.textContent };
    const mine = (n) => { before.mine.push(n); return n; };

    const recover = mine(node("section", "section bqp-card bqp-recover", null, "bqpRecover"));
    const change = btn("Change computer", "mini-btn", () => { show("preview"); els.runOnSelect.focus(); });
    const recRow = node("div", "bqp-row");
    recover.append(figure(node("p", "bqp-say", "", "bqpRecoverSaid")), recRow);

    const ask = mine(node("section", "section bqp-card bqp-ask", null, "bqpAsk"));
    ask.append(figure(node("p", "bqp-say", "", "bqpAskSaid")), btn("Show them", "secondary-btn", () => show("results", true)));

    const tabs = mine(node("div", "bqp-tabs", null, "bqpTabs"));
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "Next buy or last run");
    const tNext = btn("Next preview", "secondary-btn bqp-tab", () => show("preview"));
    const tPast = btn("Results", "secondary-btn bqp-tab", () => show("results"));
    tNext.id = "bqpTabNext"; tPast.id = "bqpTabPast";
    tabs.append(tNext, tPast);

    const setup = mine(node("section", "section bqp-card", null, "bqpSetup"));
    setup.setAttribute("aria-label", "Next buy");
    const stats = node("div", "bqp-stats");
    stats.append(stat("bqpPlanLabel", "Preview", "bqpPlan", "bqpLeft"), stat("bqpTargetLabel", "Run target", "bqpTarget", "bqpRule"));
    const split = node("div", "bqp-split", null, "bqpSplit");
    split.append(figure(node("span", "bqp-sub", "", "bqpSplitText")), figure(node("span", "bqp-sub", "", "bqpGoal")));
    setup.append(stats, split);

    const result = mine(node("section", "section bqp-card", null, "bqpResult"));
    const rRow = node("div", "bqp-row");
    const open = btn("Open report", "secondary-btn", openReport);
    open.id = "bqpOpenReport";
    rRow.append(open, btn("Review next preview", "primary-btn", () => show("preview", true)));
    result.append(node("h2", "bqp-title", "", "bqpResultTitle"), figure(node("p", "bqp-sub", "", "bqpResultWhen")), rRow);

    const watch = mine(btn("Watch", "secondary-btn bqp-watch", () => {
      const S = self.ShopperBuyShotsPhone;
      if (S && typeof S.openLive === "function") S.openLive(document);
    }));
    watch.id = "bqpWatch";
    watch.hidden = true;
    // the other computer may be the one buying: the viewer looks there by itself once it is open (remote/app.js followOther, read-only)
    const watchOther = mine(btn("", "ghost-btn bqp-watch-other", () => {
      const S = self.ShopperBuyShotsPhone, o = watchable();
      if (!o || !S || typeof S.openLive !== "function") { render(); return; }
      S.openLive(document, { id: o.id, runId: o.runId, name: o.name }); // that computer, that run, nothing else
      followOther().catch(() => {});
    }));
    watchOther.id = "bqpWatchOther";
    watchOther.hidden = true;
    const modeSaid = mine(node("p", "bqp-sub", "", "bqpModeSaid"));
    const said = mine(figure(node("p", "bqp-said", "", "bqpSaid")));
    said.setAttribute("role", "status");
    const runMeter = mine(meter("bqpRunMeter")), lineMeter = mine(meter("bqpLineMeter", "roi"));
    const rule = mine(node("span", "t-sub", "", "bqpRunRule"));

    // everything above is made before the first node moves
    const order = [one("#buyTabsHostRun"), one("#promptCard"), recover, ask, tabs, setup, result, one(".money-band"), one("#tDefaultNote"), one("#runHero"), one("#controlRow"), one(".statline"),
      one("#queuePreviewHost"), one("h2.section-head"), one("#lines"), one("#targetDestRow"), one("#goalBox"), one("#reportCard"), one("#queueActionsHost"), one("#amazonTrialHost"),
      one("#waitingHost"), one("#unstickNote"), one("#logSection")];
    built = before;
    for (const n of order) pane.append(n);
    setup.append(startRow);
    recRow.append(els.resumeSavedBtn, change, els.discardSavedBtn);
    $("startBtns").before(modeSaid);
    startRow.append(said);
    setup.append(watchOther);
    els.previewBtn.textContent = "Refresh";
    $("tRunLeftBox").append(rule);
    $("tRunLeftBox").after(runMeter);
    // during a run the day's figures wait behind one button (Results shows them all)
    const band = pane.querySelector(".money-band");
    const day = btn("Today and limits", "ghost-btn bqp-day", () => { const on = band.classList.toggle("is-open"); day.setAttribute("aria-expanded", String(on)); });
    day.setAttribute("aria-expanded", "false");
    mine(day);
    runMeter.after(day);
    for (const id of ["tToday", "tDayLeftBox", "tCap", "tBought"]) $(id).closest(".total").classList.add("bqp-minor");
    pane.querySelector(".rh-head").append(watch);
    const now = pane.querySelector(".rh-eyebrow");
    now.after($("rhStage")); // the step of the buy is the card's first words
    $("rhMeta").after(lineMeter);
    $("promptTitle").setAttribute("aria-live", "polite");
    meters = self.ShopperMeter ? self.ShopperMeter.makeMeters() : null;
    els.runOnSelect.addEventListener("change", onPick);
    els.modeSelect.addEventListener("change", render);
  }

  function fail(err) {
    if (dead) return;
    dead = true;
    try { console.warn("[Shopper] Buy Queue V2 view off", err); } catch (e) { /* no console */ }
    try {
      if (built) {
        for (const n of built.startKids) $("startRow").append(n);
        for (const n of built.order) built.pane.append(n);
        for (const n of built.mine) n.remove();
        els.previewBtn.textContent = built.previewText;
        delete built.pane.dataset.bqView;
        $("rhMeta").after($("rhStage"));
        foldRows(false);
      }
      lastRenderedLinesFp = undefined; // the list draws its own headings again
      delete els.startBtns.dataset.sig;
      fillRunOn(lastPayload && lastPayload.startTargets);
    } catch (e) { /* the old page is what is left */ }
  }

  // ---------------------------------------------------------------- views
  function show(name, top) {
    view.name = name;
    view.picked = true;
    render();
    if (top) {
      const t = $(name === "results" ? "bqpTabPast" : "bqpTabNext");
      try { t.focus({ preventScroll: true }); t.scrollIntoView({ block: "start" }); } catch (e) { /* no scroll */ }
    }
  }
  // Which view a screen with no run opens on: the finished run until there is a newer list; a run that was cut off keeps its choices in front.
  function firstView(p) {
    const run = p.run;
    if (!run || !FINISHED.has(run.status)) return "preview";
    const newer = !!(p.buylist && ms(p.buylist.generatedAt) && ms(run.startedAt) && ms(p.buylist.generatedAt) > ms(run.startedAt));
    if (run.status !== "done" && (p.prompt || (p.savedQueue && p.savedQueue.exists))) return "results";
    return newer ? "preview" : "results";
  }
  function pickView(p) {
    const run = p.run;
    const key = run ? [run.queueId, run.startedAt, LIVE.has(run.status) ? "live" : run.status].join("|") : "none";
    const seen = !built.pane.hidden && !document.hidden;
    if (key !== view.key) { view.key = key; view.picked = false; view.name = firstView(p); }
    else if (!view.picked && !seen) view.name = firstView(p); // never flipped under his eyes: a newer list waits behind its tab
  }

  // "$2,433.40" -> the cents smaller, same text. app.js / run-view.js write the whole text again with every payload.
  function cents(n) {
    if (!n) return;
    const t = n.textContent;
    n.style.setProperty("--bqp-len", String(Math.max(4, t.length)));
    if (n.firstElementChild) return;
    const m = /^(.*\d)(\.\d\d)$/.exec(t);
    if (!m) return;
    n.textContent = m[1].replace(/\d{4,}/, (d) => Number(d).toLocaleString("en-US"));
    n.append(node("span", "s-v2-fraction", m[2]));
  }
  // the small amounts: "$2433.40" -> "$2,433.40" (a plain text node only)
  function commas(n) { if (n && !n.firstElementChild) put(n, n.textContent.replace(/\$(\d{4,})/g, (m, d) => "$" + Number(d).toLocaleString("en-US"))); }
  function setMoney(n, text) { put(n, text); cents(n); }
  function paint(m, value, cap, text) {
    m.hidden = !(cap > 0) || !meters;
    if (m.hidden) return;
    const key = [value, cap, text].join("|");
    if (m.dataset.key === key) return;
    m.dataset.key = key;
    meters.paint(m, value, cap, text);
  }

  function drawPreview(p) {
    const st = listState(), res = st.res;
    const lines = res && Array.isArray(res.lines) ? res.lines : [];
    const t = (res && res.totals) || {};
    const count = countOf(res);
    put($("bqpPlanLabel"), res ? "Preview · " + count + (count === 1 ? " line" : " lines") : "Preview");
    setMoney($("bqpPlan"), res ? usd((t.buy || 0) + (t.elsewhere || 0) + (t.sets || 0)) : "-");
    const out = res && res.boughtToday ? res.boughtToday : {};
    const bits = [];
    if (out.skipped) bits.push(out.skipped + " left out, bought today");
    if (out.reduced) bits.push(out.reduced + " cut to what is still missing");
    put($("bqpLeft"), bits.join(" · "));
    setMoney($("bqpTarget"), !res ? "-" : res.spendTarget == null ? "None" : usd(res.spendTarget));
    const s = p.spendSettings;
    put($("bqpRule"), s ? STOP_WORDS[s.goalStopMode] || STOP_WORDS.asap : "");
    if (self.ShopperInfoTip) self.ShopperInfoTip.add($("bqpTargetLabel"), res ? plainNote(res.spendTargetNote || "") : "", { id: "bqp-target", label: "Why this run target" });
    put($("bqpGoal"), s ? "Daily goal " + (s.goal > 0 ? usd(s.goal) : "not set") : "");
    const buy = lines.filter((l) => l.g === "buy"), prep = buy.filter((l) => l.prepCenter).length;
    put($("bqpSplitText"), res && !res.truncated ? "House " + (buy.length - prep) + " · Prep " + prep : "");
    put($("bqpModeSaid"), MODE_SAID[els.modeSelect.value] || "");
    let said = go ? go.text : "";
    if (!held() && otherList()) said = st.loading ? "Reading the list for " + computerName(pickNow()) + "..." : "The list below was not read for " + computerName(pickNow()) + ". Tap Refresh.";
    else if (!held() && onTarget()) said = targetSaid(onTarget()) + " Start is off until it ends.";
    else if (!held() && emptyList()) said = EMPTY_SAID;
    else if (!said && elsewhere().length) said = elsewhere().map((o) => o.name + ": a Buy Queue is " + o.word + ".").join(" ");
    put($("bqpSaid"), said);
    $("bqpSaid").hidden = !said;
    built.pane.classList.toggle("bqp-other-list", otherList());
  }

  function drawStart() {
    if (!startBtn) return;
    const off = held() || !!(startBuilt && !startBuilt.online) || (otherList() && !!listState().loading) || !!onTarget();
    if (startBtn.disabled !== off) startBtn.disabled = off;
    put(startBtn, held() ? (go.phase === "started" ? "Started" : "Start sent - checking") : "Review destinations");
    startBtn.hidden = !held() && !onTarget() && emptyList();
    buylistBtn.hidden = !startBtn.hidden;
  }

  function drawPast(p, live) {
    const run = p.run, lr = p.lastReport || null;
    const past = !live && ((run && FINISHED.has(run.status)) || (lr && lr.report));
    const word = !run ? "Last run" : run.status === "done" ? "Results" : "Stopped run";
    $("bqpTabs").hidden = !past;
    if (!past) view.name = "preview";
    put($("bqpTabPast"), word);
    $("bqpTabNext").setAttribute("aria-pressed", String(view.name === "preview"));
    $("bqpTabPast").setAttribute("aria-pressed", String(view.name === "results"));
    const status = run ? run.status : (lr && lr.status) || "";
    put($("bqpResultTitle"), status === "aborted" ? "Run aborted" : status === "error" ? "Run stopped early" : run ? "Run finished" : "Last run");
    const at = run ? run.finishedAt : lr && lr.finishedAt;
    put($("bqpResultWhen"), [at ? centralText(at) : "", run && run.status !== "done" ? plainNote(run.currentStep || "") : ""].filter(Boolean).join(" · ")); // why it stopped, in front
    $("bqpOpenReport").hidden = !((run && run.report) || (lr && lr.report));

    const saved = !live && !!(p.savedQueue && p.savedQueue.exists);
    $("bqpRecover").hidden = !saved;
    if (saved) put($("bqpRecoverSaid"), startBuilt && startBuilt.note ? startBuilt.note : "A cut-off run is saved. Resume runs it on " + computerName(pickNow()) + ".");
    const open = live ? 0 : (p.lines || []).filter((l) => l.status === "needs_confirmation").length;
    $("bqpAsk").hidden = !open;
    if (open) put($("bqpAskSaid"), open === 1 ? "1 line of the last run still needs an answer: did it go through?" : open + " lines of the last run still need an answer: did they go through?");
  }

  function openReport() {
    const p = lastPayload || {}, lr = p.lastReport || null, RV = self.ShopperRunViewPhone;
    const same = lr && (!p.run || !p.run.report || Math.abs(ms(lr.finishedAt) - ms(p.run.finishedAt)) < 60000);
    if (same && RV && RV.openReportSheet(lr)) return;
    $("reportCard").scrollIntoView({ block: "start" });
  }

  function drawRun(p, live) {
    const run = p.run || {};
    for (const id of ["tSpent", "tRunLeft"]) cents($(id));
    const over = run.spendTarget > 0 ? Math.round((run.totalSpent - run.spendTarget) * 100) / 100 : 0;
    if (over > 0) put($("tRunTarget"), "of " + usd(run.spendTarget) + " · over by " + usd(over));
    for (const id of ["tRunTarget", "tToday", "tLeftToday", "tNeeded", "tCap"]) commas($(id));
    paint($("bqpRunMeter"), Number(run.totalSpent) || 0, Number(run.spendTarget) || 0, Math.round(((Number(run.totalSpent) || 0) / (run.spendTarget || 1)) * 100) + "%");
    put($("bqpRunRule"), live && p.spendSettings ? STOP_WORDS[p.spendSettings.goalStopMode] || STOP_WORDS.asap : "");
    const lines = p.lines || [];
    const l = live ? lines.find((x) => x.lineId === run.currentLineId) || lines.find((x) => x.asin === run.currentAsin) : null;
    paint($("bqpLineMeter"), l ? Number(l.boughtQty) || 0 : 0, l ? Number(l.qty) || 0 : 0, l ? (Number(l.boughtQty) || 0) + " of " + l.qty + " units" : "");
    const S = self.ShopperBuyShotsPhone;
    $("bqpWatch").hidden = !(live && S && typeof S.openLive === "function" && p.buyShots && p.buyShots.mode !== "off");
    const other = live ? null : watchable();
    $("bqpWatchOther").hidden = !(other && S && typeof S.openLive === "function");
    if (other) put($("bqpWatchOther"), "Watch the buy on " + other.name);
    // one place for the status: the run's own words, unless the buy card already says them
    const step = String(els.currentStep.textContent || "").trim(), stage = String($("rhStage").textContent || "").trim();
    built.pane.toggleAttribute("data-bq-said", live && run.status === "running" && (!step || stage.toLowerCase().includes(step.toLowerCase())));
    const add = built.pane.querySelector(".buy-add-btn");
    if (add && add.textContent !== "+ ASIN") { add.textContent = "+ ASIN"; add.setAttribute("aria-label", "Add ASIN"); }
    if (run.status === "done") shortFirst(lines);
  }

  // A finished run: the lines that are short or need him first, the bought ones after. Only on a list app.js has just drawn (a form open in it is left alone).
  function shortFirst(lines) {
    const host = els.lines;
    if (host.querySelector(".bqp-lines-head") || isBeingEdited(host) || !host.querySelector(".line")) return;
    const full = new Set(lines.filter((l) => { const RL = self.ShopperRunLib; return RL && RL.outcomeOf(l) === "success"; }).map((l) => String(l.lineId || "")));
    const rows = [...host.querySelectorAll(":scope > .line")];
    const isFull = (r) => full.has(r.getAttribute("data-line-id"));
    const parts = [["Short or not bought", rows.filter((r) => !isFull(r))], ["Bought", rows.filter(isFull)]];
    for (const h of host.querySelectorAll(":scope > .l-group")) h.remove();
    for (const [title, list] of parts) {
      if (!list.length) continue;
      host.append(figure(node("div", "l-group bqp-lines-head", title + " (" + list.length + ")")), ...list);
    }
  }

  // During a run a line is two short rows; its buttons open with "..." (a line that waits for an answer keeps them open). Which ones are open outlives a redraw.
  const openRows = new Set();
  function foldRows(live) {
    for (const row of els.lines.querySelectorAll(":scope > .line")) {
      if (row.classList.contains("bqd")) continue; // B-3074: a finished line's card opens by a tap on it (buyqueue-done-view.js)
      const acts = row.querySelector(":scope > .l-actions"), id = row.getAttribute("data-line-id") || "";
      let more = row.querySelector(":scope > .bqp-more");
      const fold = live && !!acts && acts.childElementCount > 0 && !row.classList.contains("oc-needsYou");
      if (!fold) { if (more) more.remove(); row.classList.remove("bqp-fold", "is-open"); continue; }
      const paintRow = () => { const on = openRows.has(id); row.classList.toggle("is-open", on); more.setAttribute("aria-expanded", String(on)); };
      if (!more) {
        more = btn("\u22ef", "mini-btn bqp-more", () => { if (openRows.has(id)) openRows.delete(id); else openRows.add(id); paintRow(); });
        more.setAttribute("aria-label", "Buttons for " + ((row.querySelector(".l-title") || {}).textContent || "this line"));
        row.classList.add("bqp-fold");
        acts.before(more);
      }
      if (row.classList.contains("is-open") !== openRows.has(id)) paintRow();
    }
  }

  let drawing = false;
  function render() {
    if (dead || drawing || !built) return;
    const p = typeof lastPayload !== "undefined" ? lastPayload : null;
    if (!p) return;
    drawing = true;
    try {
      const live = isLive(p);
      if (live && go && go.phase !== "sending") go = null;
      pickView(p);
      drawPast(p, live);
      built.pane.dataset.bqView = live ? "live" : view.name;
      built.pane.dataset.bqRun = p.run ? "1" : "0";
      drawPreview(p);
      drawStart();
      drawRun(p, live);
      foldRows(live);
      followPick(live);
      if (!live && !built.pane.hidden && !document.hidden && session && deviceId && Date.now() - others.tried > OTHERS_MS) lookAtOthers().catch(() => {});
    } catch (e) { drawing = false; fail(e); return; }
    drawing = false;
  }

  // ---------------------------------------------------------------- the one computer
  function onPick() {
    if (dead) return;
    if (go && !held()) go = null;
    askedPick = pickId(pickNow());
    if (Q()) Q().refresh({ tapped: true });
    render();
  }
  // The pick moved without a tap (a computer left the list): its list is read once by itself.
  function followPick(live) {
    if (live || built.pane.hidden || document.hidden || !otherList() || listState().loading) return;
    const id = pickId(pickNow());
    if (askedPick === id) return;
    askedPick = id;
    setTimeout(() => { if (!dead && Q()) Q().refresh({ tapped: true }); }, 0);
  }

  // The one button of #startBtns (app.js fillStartBtns).
  function fillStart(host) {
    if (startBtn && startBtn.parentNode === host && host.childNodes.length === 2) { drawStart(); return; }
    host.textContent = "";
    host.dataset.sig = "v2";
    startBtn = btn("Review destinations", "primary-btn big start-on-btn", () => phoneStart(null));
    buylistBtn = btn("Go to Buylist", "primary-btn big start-on-btn", () => switchTab("buylist"));
    host.append(startBtn, buylistBtn);
    drawStart();
  }

  // Why the board may not open / the Start may not go: "" = it may.
  function blocked() {
    if (board) return "The destinations are open already.";
    return stopReason() || (otherList() ? readOther() : "");
  }
  function stopReason() {
    if (held() || [...inFlight.values()].some((c) => c.name === "start" && Date.now() - c.at < START_WAIT_MS)) return "Start was already sent - it is not confirmed yet.";
    if (isLive(lastPayload)) return "A Buy Queue is running already. Nothing was started.";
    if (onTarget()) return targetSaid(onTarget()) + " Nothing was started.";
    if (emptyList()) return EMPTY_SAID;
    return "";
  }
  function readOther() {
    if (Q()) Q().refresh({ tapped: true });
    return "The list for " + computerName(pickNow()) + " is not on this screen yet - check it, then press again.";
  }

  // ---------------------------------------------------------------- the board
  // What the board shows; the Start carries exactly this.
  function snapshot(sigs, mode) {
    const res = listState().res || {}, s = (lastPayload && lastPayload.spendSettings) || {}, t = res.totals || {};
    const lines = Array.isArray(res.lines) ? res.lines : [];
    return {
      listSig: sigs.listSig, shownSig: sigs.shownSig, mode, pick: pickNow(), name: computerName(pickNow()),
      target: res.spendTarget == null ? null : Number(res.spendTarget), goal: Number(s.goal) || 0, stop: STOP_WORDS[s.goalStopMode] || STOP_WORDS.asap,
      total: (t.buy || 0) + (t.elsewhere || 0) + (t.sets || 0),
      others: elsewhere(),
      lines: JSON.stringify(lines.map((l) => [l.g, l.asin, l.qty, l.unitCost, !!l.prepCenter, l.plan || ""])),
    };
  }
  const targetWords = (s) => (s.target == null ? "None" : usd(s.target));
  const facts = (s) => [["Computer", s.name], ["Order approval", MODE_WORDS[s.mode] || s.mode], ["Run target", targetWords(s)], ["When it is met", s.stop], ["Lines", usd(s.total)], ...s.others.map((o) => ["Other computer", o.name + ": Buy Queue " + o.word + ". Shopper refuses a second one until it ends."])];
  const startLabel = (s) => "Start on " + s.name;

  function changesOf(a, b) {
    const out = [];
    if (pickId(a.pick) !== pickId(b.pick)) out.push("The computer is now " + b.name + ".");
    const keys = (s) => s.others.map((o) => o.key).join(",");
    if (keys(a) !== keys(b)) out.push(b.others.length ? b.others.map((o) => "A Buy Queue is " + o.word + " on " + o.name + ".").join(" ") : "The Buy Queue on " + a.others.map((o) => o.name).join(", ") + " is over.");
    if (a.mode !== b.mode) out.push("Order approval is now: " + (MODE_WORDS[b.mode] || b.mode) + ".");
    if (a.lines !== b.lines || a.total !== b.total) out.push("The buy lines changed.");
    else if (a.listSig !== b.listSig || a.shownSig !== b.shownSig) out.push("The buy list was saved again; the lines are the same.");
    if (a.target !== b.target) out.push("The run target is now " + targetWords(b) + " (was " + targetWords(a) + ").");
    if (a.stop !== b.stop) out.push("The stop rule is now: " + b.stop + ".");
    if (a.goal !== b.goal && a.target === b.target) out.push("The daily goal is now " + usd(b.goal) + ".");
    return out;
  }

  const sleep = (n) => new Promise((r) => setTimeout(r, n));
  async function readList() {
    const q = Q(), end = Date.now() + REREAD_MAX_MS;
    await q.refresh({ tapped: true });
    while (listState().loading && Date.now() < end) await sleep(250);
  }
  // What is true right now, or why it is not known. Each read has to answer: a timeout, a failure, no row, an old row, another computer or a closed board = no Start.
  async function freshNow(mine, id, pick) {
    const no = (said) => said + " Nothing was sent.";
    const [row, read, list] = await Promise.all([readStateNow(READ_MS), readOthers(), refreshPhoneRegistry(READ_MS)].map((x) => Promise.resolve(x).catch(() => false)));
    if (board !== mine) return no("The destinations were closed.");
    if (id !== deviceId || pick !== pickId(pickNow())) return no("The computer changed while it was checked. Look again, then press Start.");
    const name = computerName(pickNow());
    if (!read || !list) return no("Could not check the computers just now. Press Start to try again.");
    const viaPick = commandTarget("start", { targetId: pickNow() || null }) !== deviceId; // the paired computer is quiet: the pick itself is asked (its list is read again below)
    if (!viaPick && (!row || !row.ok)) return no("Could not check " + (deviceName || name) + " just now. Press Start to try again.");
    if (!viaPick && row.stale) return no((deviceName || name) + " has not reported lately.");
    const why = stopReason();
    if (why) return /Nothing was/.test(why) ? why : no(why);
    if (startBuilt && !startBuilt.online) return no(startBuilt.note || "That computer is offline.");
    return "";
  }
  // Asked at the press of "Start on ...", before anything is sent. Read-only: the state row, and the same Preview the screen uses.
  async function recheck() {
    const mine = board, no = (said) => ({ ok: false, said });
    if (!mine) return no("The destinations were closed. Nothing was sent.");
    const id = deviceId, pick = pickId(pickNow());
    let why = await freshNow(mine, id, pick);
    if (why) return no(why);
    const st = listState(), p = lastPayload || {}, r = st.res || {}, s = p.spendSettings || {};
    const old = commandTarget("start", { targetId: pickNow() || null }) !== deviceId || !st.res || st.loading || st.failed || otherList() || Date.now() - st.loadedAt > FRESH_MS || (p.buylistSig && p.buylistSig !== r.listSig)
      || (typeof p.buyOrderAt === "number" && p.buyOrderAt !== r.orderAt) || (typeof p.targetPlansAt === "number" && p.targetPlansAt > r.plansAt)
      || (Number(s.goal) || 0) !== mine.shown.goal || (STOP_WORDS[s.goalStopMode] || STOP_WORDS.asap) !== mine.shown.stop;
    if (old) {
      await readList();
      if (st.loading || st.failed || otherList()) return no("Could not read the list from " + computerName(pickNow()) + (st.failed && st.msg ? ": " + st.msg : ".") + " Nothing was sent.");
      why = await freshNow(mine, id, pick); // the list can take minutes
      if (why) return no(why);
    }
    let sigs = Q().startSigs();
    for (let i = 0; i < 14 && sigs && (sigs.busy || sigs.fresh); i++) { await sleep(250); sigs = Q().startSigs(); }
    if (sigs && (sigs.busy || sigs.fresh)) return no("The buy order is still being saved. Nothing was sent - press again in a moment.");
    if (emptyList()) return no(EMPTY_SAID + " Nothing was sent.");
    if (!sigs || !sigs.shownSig) return no("There are no buy lines to start now. Nothing was sent.");
    const next = snapshot(sigs, els.modeSelect.value), diff = changesOf(mine.shown, next);
    mine.shown = next; // what the board shows from here on
    if (!diff.length) return { ok: true };
    return { ok: false, said: diff.join(" ") + " Nothing was sent - look again, then press Start.", lines: Q().buyLines(), facts: facts(next), approveLabel: startLabel(next) };
  }

  // app.js phoneStart, after its own checks (one Start at a time, offline, the lines on this screen).
  function openBoard(o) {
    if (board) return;
    const mine = { shown: snapshot(o.sigs, o.mode), ctl: null };
    board = mine;
    try {
      mine.ctl = self.ShopperRunLib.renderDestBoard(document.body, o.lines, {
        touch: true, title: "Review destinations", approveLabel: startLabel(mine.shown), facts: facts(mine.shown),
        emptyNote: "No line here needs a House or Prep choice.", recheck,
        onApprove: (changes) => { board = null; send(mine.shown, changes); },
        onCancel: () => { board = null; },
      });
    } catch (e) { board = null; throw e; }
    if (!mine.ctl) board = null;
  }

  async function send(s, destChanges) {
    const mine = { phase: "sending", at: Date.now(), hold: START_WAIT_MS, text: "Sending the Start to " + s.name + "..." };
    go = mine;
    render();
    const say = (phase, hold, text) => { if (go !== mine) return; Object.assign(mine, { phase, hold, text }); render(); };
    let id = null;
    try {
      id = await sendCommand("start", { approvalMode: s.mode, listSig: s.listSig, shownSig: s.shownSig, ...(s.pick ? { targetId: s.pick } : {}), ...(destChanges && destChanges.length ? { destChanges } : {}) }, { press: { at: "start" } });
    } catch (e) { id = null; }
    if (!id) { mine.at = Date.now(); say("unsure", NO_RECEIPT_MS, "No receipt for the Start. Look for a running buy before you press again."); return; }
    say("sent", START_WAIT_MS, "Start sent to " + s.name + ". Not confirmed yet - checking.");
    const R = self.ShopperRemote;
    const status = await R.waitFor(id);
    let row = null;
    try { row = await R.commandRow(id); } catch (e) { row = null; }
    const r = (row && row.result) || {};
    if (status === "done" && (r.note === "no direct response" || (r.pending && r.started !== true))) {
      mine.at = Date.now();
      say("unsure", START_WAIT_MS, "Not confirmed yet - checking on " + (r.pendingOn || s.name) + ". Look for the run before you press again.");
    } else if (status === "done") say("started", START_WAIT_MS, "Started on " + (r.handedTo || s.name) + ".");
    else if (status === "timeout") say("unsure", 0, "No answer from " + s.name + " after 5 minutes. Look for a running buy before you press again.");
    else say("failed", 0, "Not started: " + plainNote((row && row.reason) || "the computer refused it."));
  }

  // ---------------------------------------------------------------- the question
  // app.js rebuilt the question's boxes with every payload, so half-typed text was lost. The same question now stays as it is;
  // a changed one is drawn again with what he typed put back.
  let asked = { json: "", id: "", start: {} };
  const own = (q) => !!(q && (q.packRank || q.amazonAssist || q.kind === "cutQuestion")); // these keep or close themselves in renderPrompt
  function drawPrompt(q, paintIt) {
    if (dead || !q) { asked = { json: "", id: "", start: {} }; paintIt(q); return; }
    const json = JSON.stringify(q), id = JSON.stringify([q.kind, q.asin, q.lineId, q.askedAt, q.doubt, q.doubtUrl]);
    if (json === asked.json && !own(q) && !els.promptCard.hidden) {
      if (q.expiresAt) els.promptExpiry.textContent = `This one expires on its own in about ${Math.max(0, Math.round((Date.parse(q.expiresAt) - Date.now()) / 1000))}s - after that the line moves to the end of the queue.`;
      return;
    }
    const same = id === asked.id, open = els.promptDetails.open, at = document.activeElement;
    const typed = same ? [...els.promptFields.querySelectorAll("input[id]")].filter((i) => i === at || i.value !== asked.start[i.id]).map((i) => [i.id, i.value, i === at]) : [];
    paintIt(q);
    const start = {};
    for (const i of els.promptFields.querySelectorAll("input[id]")) start[i.id] = i.value;
    asked = { json, id, start };
    if (!same) return;
    els.promptDetails.open = open && !els.promptDetails.hidden;
    for (const [k, v, focused] of typed) {
      const i = $(k);
      if (!i || i.value === v) { if (i && focused && i !== document.activeElement) i.focus({ preventScroll: true }); continue; }
      i.value = v;
      if (focused) i.focus({ preventScroll: true });
    }
  }

  try { build(); } catch (e) { fail(e); }
  if (dead) return;
  self.ShopperBuyQueueV2 = Object.freeze({ on: () => !dead, render, fillStart, blocked, openBoard, drawPrompt, openRows });
  fillRunOn(typeof lastPayload !== "undefined" && lastPayload ? lastPayload.startTargets : null);
  render();
  setInterval(() => { if (!built.pane.hidden && !document.hidden) render(); }, 2000); // a held Start lets go, the list state moves
})();
