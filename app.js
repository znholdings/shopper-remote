// Shopper Remote - the phone app (P-15, v2.93).
//
// ---------------------------------------------------------------------
// WHAT THIS IS
// ---------------------------------------------------------------------
// A mirror of the Buy Queue side pane, plus a start button. It renders
// what the laptop publishes to the relay and relays back what Zach taps.
//
// ⚠ It contains NO buy logic and it NEVER answers a prompt on his behalf.
// Every pause the laptop shows, this shows, and it waits either way. A
// missed notification results in a run that stays paused - which is the
// correct outcome - never in a run that proceeds because nobody replied.
//
// ⚠ Command names here must match lib/remote-protocol.js's whitelist
// exactly. Anything else is refused by the laptop, by design.
const CFG = window.SHOPPER_REMOTE_CONFIG || {};

// Bumped by hand with every PWA upload. If this does not match what you
// just deployed, the phone is serving a cached copy - see P-35.
const APP_BUILD = "v2.0.376";
const POLL_MS = 3000;

const $ = (id) => document.getElementById(id);
const els = {};
for (const id of [
  "app","deviceName","signOutBtn","liveBanner","signinView","signInBtn","signinError",
  "pickerView","deviceList","mainView","tabRun","tabBuylist","runPane","buylistPane",
  "promptCard","promptTitle","promptDetail","promptExpiry","promptFields","promptActions",
  "runStatus","currentStep","tSpent","tNeeded","tToday","tBought","tDefaultNote",
  "startRow","modeSelect","runOnSelect","runOnNote","startBtns","resumeSavedBtn","controlRow","pauseBtn","resumeBtn",
  "retryFailedBtn","rightItemBtn","finishNowBtn","abortBtn","targetDestRow","targetDestHouseBtn","targetDestPrepBtn","unstickNote",
  "lineCount","lines","log","approveAllBtn","blMatchLine","buylistMeta","buylistApproved",
  "buylistApprovedBar","buylistApprovedFill","buylistItems","toast","installHint",
  "progress","progressText","genCard","genStep","genLog","previewBtn","discardSavedBtn",
  "pushRow","pushBtn","refreshBtn","reloadBtn","buildStamp",
  // v2.98: P-63 (promptReason/promptDetails), P-53 (skipFailedBtn),
  // P-67 (densityRow), P-65 (report*), P-58 (soundBtn).
  "promptReason","promptSecondLook","promptDetails","skipFailedBtn",
  "densityRow","logSection","reportCard","reportUrgent","reportSummary","reportBuckets","soundBtn",
  // B-459 (v4.49): the read-only Inventory tab.
  "tabInventory","inventoryPane","invAsOf","invLiveSync","invHouse","invPrep","invTransit",
  "invArrivalsCount","invArrivals","invProductCount","invFilter","invRows",
  // B-465 (v4.50): tap a House / Prep / In transit tile for its products.
  "invBucketPanel","invBucketTitle","invBucketNote","invBucketTable",
  "invPickBar","invPickCount","invPickAll","invPickClear","invPickSend", // B-2852 Part F (phone): the House tick bar
  // B-875 (v2.0.25): set every House count from its Receive tally.
  "invReceiveAllBtn",
  "invFillHouseBtn",
  "invCountAnyBtn",
  // B-912 (v2.0.29): print the open batch's labels from the phone.
  "invPrintLabelsBtn","invPrintLabelsNote",
  // B-2526 (v2.0.227): New label roll.
  "invLabelRollBtn","invLabelRollNote",
  // B-490 (v4.56): the read-only Dashboard tab.
  "tabDashboard","dashboardPane","dashAsOf","dashTiles","dashDoNext","dashDoCount",
  "dashLastRun","dashLastHead","dashLastSub","dashNightly","dashChecks",
  // B-510/B-511 (v4.61): the read-only FBA tab (remote/fba-view.js draws it).
  "tabFba","fbaPane",
  // B-741 (v2.01): the Min tab (remote/belowmin-view.js draws it).
  "tabBelowMin","belowMinPane",
  // B-742 (v2.0.7): the Ship tab (remote/wizard-view.js draws it).
  "tabWizard","wizardPane","wizardHost",
  // B-765 (v2.0.8): the Cash tab (remote/cashflow-view.js draws it).
  "tabCashFlow","cashFlowPane",
  // B-1023 (v2.0.49): the Catalog tab (remote/catalog-view.js draws it).
  "tabCatalog","catalogPane",
  // B-1232 (v2.0.73): the Books tab (remote/books-view.js draws it).
  "tabBooks","booksPane",
  // B-1501 (v2.0.104): the Settings tab (remote/settings-view.js draws it).
  "tabSettings","settingsPane",
  // B-662 (v4.85): the Bank view, opened from the Bank balance tile.
  "bankPane","bankBack","bankBal","bankAsOf","bankCount","bankRows",
  // B-776 (v2.0.9): the report card's heading (it also shows the LAST run's report).
  "reportHead",
]) els[id] = $(id);

// --------------------------------------------------------------- state
let session = null;      // { access_token, refresh_token, expiresAt }
let deviceId = null;     // the laptop we are driving
let deviceName = "";
let lastPayload = null;
let pollTimer = null;
let omWhy = null, omFoldWired = false; // B-2085: Old Meat note fold on the phone
// B-464 (v4.50): when the laptop's row was last written (device_state.updated_at).
let lastUpdatedAt = null;
// B-465 (v4.50): which Inventory tile is open - "house" | "prep" | "transit" | null; default house (B-2510).
let invBucket = "house"; // B-2510: the Pipeline page opens on House

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

// B-2757: a long error (a refusal that says what to fix) stays 8 s, and a tap on the toast closes it at once.
const TOAST_MS = 3500;
const TOAST_LONG_ERROR_MS = 8000;
function toastMs(text, isError) {
  return isError && String(text || "").length > 80 ? TOAST_LONG_ERROR_MS : TOAST_MS;
}
function toast(text, isError) {
  els.toast.textContent = text;
  els.toast.hidden = false;
  els.toast.classList.toggle("error", !!isError);
  if (!els.toast._tapCloses) {
    els.toast._tapCloses = true;
    els.toast.addEventListener("click", () => { clearTimeout(toast._t); els.toast.hidden = true; });
  }
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { els.toast.hidden = true; }, toastMs(text, isError));
}

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const blMoney = (n) => "$" + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // B-2859 R3: the V2 Buylist look draws its amounts with thousands commas (V2 off keeps money())

// ---------------------------------------------------------------- auth
function readTokensFromHash() {
  if (!location.hash) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  const access_token = p.get("access_token");
  const refresh_token = p.get("refresh_token");
  if (!access_token || !refresh_token) return null;
  history.replaceState(null, "", location.pathname + location.search);
  return { access_token, refresh_token, expiresAt: Date.now() + (Number(p.get("expires_in")) || 3600) * 1000 };
}

function signIn() {
  const redirect = location.origin + location.pathname;
  location.href = `${CFG.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}`;
}

// B-3103: only the server saying "this sign-in is no longer good" signs the phone out. No signal, a timeout or a server error keeps the sign-in
// and the next look tries again. One renewal at a time (a renewal code works once).
let renewing = null;
async function token() {
  if (!session) return null;
  if (Date.now() < session.expiresAt - 60000) return session.access_token;
  if (!renewing) renewing = renewToken().finally(() => { renewing = null; });
  return renewing;
}
async function renewToken() {
  const mine = session;
  const resp = await fetch(`${CFG.url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CFG.anonKey },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  }).catch(() => null);
  if (session !== mine) return session ? session.access_token : null; // signed out, or in again, meanwhile
  const stillGood = () => (Date.now() < mine.expiresAt ? mine.access_token : null);
  if (!resp) return stillGood();
  if (!resp.ok) {
    if ([400, 401, 403].includes(resp.status)) { signOut(); return null; }
    return stillGood();
  }
  const j = await resp.json().catch(() => null);
  if (session !== mine) return session ? session.access_token : null;
  if (!j || !j.access_token) return stillGood();
  session = { access_token: j.access_token, refresh_token: j.refresh_token || session.refresh_token, expiresAt: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  store.set("shopper_session", session);
  return session.access_token;
}

function signOut() {
  stopPhoneLive(); // B-2740
  session = null;
  if (globalThis.ShopperRowChanges) globalThis.ShopperRowChanges.drop();
  store.del("shopper_session");
  store.del("shopper_device");
  render();
}

async function sb(path, { method = "GET", body, prefer, timeoutMs = 0 } = {}) { // B-2039: timeoutMs > 0 = give up after that long (reason "timed out")
  const t = await token();
  if (!t) return { ok: false, json: null, reason: session ? "no connection" : "signed out" };
  const headers = { apikey: CFG.anonKey, Authorization: `Bearer ${t}`, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  const ac = timeoutMs > 0 && typeof AbortController === "function" ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(`${CFG.url}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), ...(ac ? { signal: ac.signal } : {}) }).catch(() => null);
    if (!resp || !resp.ok) {
      // B-2804: status + the body's error code ride along (the bell tells "the table is not there yet" - 404 PGRST205 - from every other failure); reason is unchanged
      let code = "";
      if (resp && typeof resp.json === "function") { try { const j = await resp.json(); code = j && typeof j.code === "string" ? j.code : ""; } catch (e) { /* no body */ } }
      return { ok: false, json: null, reason: resp ? `HTTP ${resp.status}` : ac && ac.signal.aborted ? "timed out" : "network error", status: resp ? resp.status : 0, code };
    }
    const json = await resp.json().catch(() => null);
    if (ac && ac.signal.aborted) return { ok: false, json: null, reason: "timed out" };
    return { ok: true, json };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ------------------------------------------------------------ commands
//
// One function, one shape. `name` must be a key in the laptop's whitelist
// (lib/remote-protocol.js REMOTE_COMMANDS); anything else is refused
// there and reported back on the row.
//
// `signature` is sent as null and `role` as "active" because protocol v1
// reserves both. They exist so device-key signing can be added later
// without a schema migration - see the backlog's forward-compat notes.
// B-1248 (v2.0.73): label prints go to the computer that prints labels (the
// laptop, even as a Viewer). The Main names it in its payload (labelPrinter:
// deviceId + the command names that go there); everything else goes to the
// Main as before.
function commandTarget(name, payload, follow) {
  // B-1535: an explicit pick of the other computer while the paired Main is offline goes straight to that computer.
  const SP = globalThis.ShopperPhoneStartPicker;
  // B-1947 (v2.0.148): a buy-line command (arrows, Back to the ranked order, Remove / quantity, Skip today) goes where the Preview went.
  if (SP && follow === true && name !== "start") {
    const dev = SP.commandDevice("preview", { targetId: els.runOnSelect.value || null }, currentStartList(), deviceId);
    if (dev) return dev;
  }
  if (SP && (name === "start" || name === "preview")) {
    // B-1936: the Preview goes where the Run-on pick would send a Start (only while the paired Main is silent).
    const dev = SP.commandDevice(name, name === "preview" ? { targetId: els.runOnSelect.value || null } : payload, currentStartList(), deviceId);
    if (dev) return dev;
  }
  const lp = lastPayload && lastPayload.labelPrinter;
  if (lp && lp.deviceId && Array.isArray(lp.commands) && lp.commands.includes(name)) return String(lp.deviceId);
  // B-2718: a read-only command while the Main is quiet goes to the computer covering for it (it answers only commands addressed to itself).
  const fo = mainQuiet() ? failoverComputer(name) : "";
  if (fo) return fo;
  return deviceId;
}
// B-2427: commands whose issued_at is left to the relay (Supabase default now()) - see sendCommand.
const SERVER_STAMPED_COMMANDS = new Set(["amazonAssistBooked"]);
// B-3076: a Buy Queue button shows what is happening until the run shows it (remote/run-press.js, remote/run-press-bar.js). Display only.
const runPress = self.ShopperRunPressBar ? self.ShopperRunPressBar.create({
  payload: () => lastPayload,
  place: (press, host) => placeRunPress(press, host),
  read: () => poll(),
}) : null;
self.ShopperRunPressUI = runPress;
// Under the pressed button's row; when that row is gone (the run ended, the question closed) by the run's own row.
function placeRunPress(press, host) {
  const shownNow = (n) => !!n && n.getClientRects().length > 0;
  const put = (parent, after) => {
    if (after) { if (after.nextSibling !== host) after.after(host); } else if (host.parentNode !== parent) parent.appendChild(host);
  };
  if (press.place === "line") {
    const row = [...els.lines.querySelectorAll(".line[data-line-id]")].find((r) => r.getAttribute("data-line-id") === press.lineId);
    if (shownNow(row)) return put(row, null);
  }
  const anchor = press.place === "prompt" ? els.promptActions : press.place === "start" ? els.startRow : press.place === "resumeSaved" ? els.resumeSavedBtn.parentNode : null;
  if (anchor && shownNow(anchor)) return put(null, anchor);
  return els.controlRow.hidden ? put(null, els.controlRow) : put(els.controlRow, null);
}
async function sendCommand(name, payload = {}, opts = {}) {
  if (!deviceId) return;
  // B-843 (v2.0.22): `quiet` = a background sync (Receive counts) - no "Sent" toast, no progress pill,
  // no error toast; the caller retries on its own.
  const quiet = !!(opts && opts.quiet);
  // B-3076: a pressed run button. null = that command is already on its way: never send it twice.
  const press = opts && opts.press && runPress ? runPress.begin(name, payload, opts.press) : undefined;
  if (press === null) return null;
  const res = await sb("commands", { timeoutMs: Number(opts && opts.timeoutMs) || 0, // B-2039: only rcSync asks for one
    // ⚠ P-28 (v2.93): was `return=minimal`, which threw away the row id -
    // and with it any way to ever find out what happened to the command.
    method: "POST",
    prefer: "return=representation",
    body: [{
      v: 1,
      device_id: commandTarget(name, payload, !!(opts && opts.followPick)),
      name,
      payload,
      // B-2427: a command whose life is shorter than a phone clock's possible drift is stamped by the relay (the column's default, server time) - the phone's
      // own clock running > 2 min behind made every Amazon "I bought it" "too old" on arrival. Its freshness is also tied to the question (azaAskedAt).
      ...(SERVER_STAMPED_COMMANDS.has(name) ? {} : { issued_at: new Date().toISOString() }),
      status: "pending",
      signature: null,
      role: "active",
    }],
  });
  // B-2739: the Buy list's own caller says "Couldn't approve <line> - not sent" (it knows the line); and there is no "Sent" toast for it.
  if (!res.ok) { if (press) runPress.sendFailed(press, `Could not send: ${res.reason}`); else if (!quiet && name !== "buylistAction") toast(`Could not send: ${res.reason}`, true); return null; }
  const row = Array.isArray(res.json) ? res.json[0] : null;
  if (quiet) return row && row.id ? row.id : null;
  if (press) { if (row && row.id) runPress.sent(press, row.id); else runPress.sendFailed(press, "Could not send it to the computer."); }
  if (row && row.id && self.ShopperOwed) self.ShopperOwed.note(name, payload, row.id); // B-3037
  if (row && row.id) {
    inFlight.set(row.id, { name, at: Date.now(), targetId: payload && payload.targetId ? String(payload.targetId) : "" }); // B-1955: where a Start was asked to run
    if (name === "resumeSaved") inFlight.get(row.id).payload = payload; // B-2838 review H: a Resume's own payload, to send again after "Yes"
    renderInFlight();
  }
  if (!press && name !== "buylistAction" && name !== "buylistSetPrepCenter" && name !== "hazmatSet") toast("Sent"); // B-2739: Approve is already on the card (with its saving dot) - no toast on top
  // Poll straight away so the effect shows without waiting a full tick.
  setTimeout(poll, 400);
  // v4.74: the row id, so remote/parity.js can wait for the laptop's answer
  // before a second step (e.g. take leftovers off, THEN dismiss the card).
  return row && row.id ? row.id : null;
}

// v4.74: id -> resolve(status) for callers that wait (remote/parity.js).
const waiters = new Map();
function waitFor(id) {
  return new Promise((resolve) => {
    if (!id) { resolve("not sent"); return; }
    waiters.set(id, resolve);
    waitFast();
  });
}
// B-1321 (v2.0.79): while a button waits for the laptop's answer, its outcome is
// read every second (one small select) instead of on the 3 s tick, for up to 30 s
// after the last press - "Done" shows up to 2 s sooner. Then back to the tick.
const WAIT_FAST_MS = 1000;
const WAIT_FAST_FOR_MS = 30 * 1000;
let waitFastTimer = null;
let waitFastSince = 0;
function waitFast() {
  waitFastSince = Date.now();
  // Only alongside the page's own poll loop (signed in and polling) - never on its own.
  if (waitFastTimer || !pollTimer) return;
  waitFastTimer = setInterval(() => {
    // B-2740: a Buy list tap in flight is read every second too (nobody waitFor()s it, but its card is waiting on the answer)
    const blWaiting = [...inFlight.values()].some((c) => c.name === "buylistAction");
    if ((!waiters.size && !blWaiting) || Date.now() - waitFastSince > WAIT_FAST_FOR_MS) {
      clearInterval(waitFastTimer);
      waitFastTimer = null;
      return;
    }
    pollCommandOutcomes().catch(() => {});
  }, WAIT_FAST_MS);
}
function settleWaiter(id, status) {
  if (self.ShopperOwed) self.ShopperOwed.settled(id, status); // B-3037
  const w = waiters.get(id);
  if (w) { waiters.delete(id); w(status); }
}
// B-1058 / B-1059 (v2.0.53): commandRow (= readCommand below) - the laptop's reason when a command was refused (remote/claude-screens.js).
// B-1057 (v2.0.53): Manual Print (remote/manual-print-view.js) sends quietly and reads its own
// command row, says "the laptop isn't connected" instead of sending when the laptop has gone
// quiet, and takes back a print the laptop never picked up (status pending -> cancelled, only
// while it is still pending), so nothing waits in the relay to print later.
// B-1248 (v2.0.73): the printing computer checks in every minute and the Main
// relays it (its own 1-minute registry read + the 45 s publish), so 5 minutes
// of quiet means it is off. A print it does not pick up within 50 s is
// refused, never run late (lib/remote-protocol.js maxAgeMs), whatever this says.
const PRINTER_STALE_MS = 5 * 60 * 1000;
function mainQuiet() { return !deviceId || !lastUpdatedAt || !!laptopStaleness(lastUpdatedAt, Date.now()); }
function failoverComputer(name) {
  const OW = globalThis.ShopperOfflineWords;
  return OW ? OW.failoverTarget(phoneComputerRows, name, deviceId, Date.now(), LAPTOP_STALE_MS) : "";
}
// B-2718: "<Main's name> hasn't checked in since Wed 4:01 AM CT - <tail>" (the Main is named by its own registry row).
function offlineWords(tail) {
  const OW = globalThis.ShopperOfflineWords;
  const main = phoneComputerRows.find((v) => String(v.id) === String(deviceId)) || phoneComputerRows.find((v) => v.role !== "viewer" && v.payout !== true);
  return OW ? OW.offlineWords(main && main.name, lastUpdatedAt, tail) : "The main computer hasn't checked in - " + (tail || "nothing was sent.");
}
function printerName() { const lp = lastPayload && lastPayload.labelPrinter; return lp && lp.name ? String(lp.name) : ""; } // B-2718
function laptopOnline(name, follow) {
  // B-1936 (v2.0.147): a Preview addressed to the picked computer (the Main is silent, the pick is online) is up.
  if (name === "preview" && deviceId && commandTarget("preview", {}) !== deviceId) return true;
  // B-1947 (v2.0.148): ... and so is a buy-line command that follows the same pick.
  if (follow === true && deviceId && commandTarget("preview", {}) !== deviceId) return true;
  // B-1248 (v2.0.73): a label print is up when the PRINTING computer checked in lately.
  const lp = lastPayload && lastPayload.labelPrinter;
  if (name && lp && lp.deviceId && !lp.self && Array.isArray(lp.commands) && lp.commands.includes(name)) {
    return Number(lp.seenAt) > 0 && Date.now() - Number(lp.seenAt) <= PRINTER_STALE_MS;
  }
  if (!mainQuiet()) return true;
  // B-2718: the Main is quiet - a read-only command still goes when another computer is up to take it.
  return !!deviceId && !!name && !!failoverComputer(name);
}
async function readCommand(id) {
  if (!id) return null;
  const res = await sb(`commands?id=eq.${encodeURIComponent(id)}&select=status,reason,result`);
  return res.ok && Array.isArray(res.json) && res.json[0] ? res.json[0] : null;
}
async function cancelPending(id, reason) {
  if (!id) return false;
  const res = await sb(`commands?id=eq.${encodeURIComponent(id)}&status=eq.pending`, {
    method: "PATCH",
    prefer: "return=representation",
    body: { status: "cancelled", reason: String(reason || "taken back by the phone").slice(0, 500), updated_at: new Date().toISOString() },
  });
  return !!(res.ok && Array.isArray(res.json) && res.json.length === 1);
}
self.ShopperRemote = Object.freeze({ sendCommand: (name, payload) => sendCommand(name, payload), go: (t, o) => glGo(t, o), currentTab: () => currentTab, livePrompt: () => (lastPayload ? lastPayload.prompt || null : undefined), computerNames: () => Object.fromEntries(phoneComputerRows.map((v) => [String(v.id), String(v.name || "")])), /* B-2804: the bell */ switchTab: (w) => switchTab(w), toast: (t, bad) => toast(t, !!bad), sb: (p, o) => sb(p, o), waitFor, commandRow: readCommand, sendQuiet: (name, payload) => sendCommand(name, payload, { quiet: true }), newLabelRoll: (anchor) => labelNewRollConfirm(anchor), readCommand, cancelPending, laptopOnline, offlineWords, printerName, sendQuietFollow: (name, payload) => sendCommand(name, payload, { quiet: true, followPick: true }), followsPick: () => !!deviceId && commandTarget("preview", {}) !== deviceId, pickDevice: () => (deviceId && commandTarget("preview", {}) !== deviceId ? String(commandTarget("preview", {})) : "") }); // B-1947: sendQuietFollow / followsPick; B-1961: pickDevice

// ------------------------------------------------------- command outcomes
//
// P-28 (v2.93). THE BUG THIS CLOSES: the phone used to POST a command,
// toast "Sent", and never look at it again - poll() read device_state and
// nothing else. Meanwhile the laptop writes the real outcome onto that
// same row (remote-bridge.js markCommand() PATCHes status, a 500-char
// reason, and a truncated result) on EVERY path, refusals included.
//
// So a command rejected by the whitelist, stopped by the replay guard, or
// throwing inside its handler looked EXACTLY like one that worked: a
// cheerful "Sent" and then silence. The data was already in the database
// and already being written. Nobody read it.
//
// `inFlight` is also what drives the P-25 progress pill, so one select
// serves both: a command still `pending`/`running` IS the progress.
const inFlight = new Map(); // id -> { name, at }
const START_WAIT_MS = 2 * 60 * 1000; // B-1955 (v2.0.149): how long a sent Start holds the Start button
const COMMAND_TIMEOUT_MS = 5 * 60 * 1000;

const OUTCOME_LABEL = {
  done: (n) => `${n}: done`,
  error: (n, why) => `${n} failed - ${why || "no reason given"}`,
  rejected: (n, why) => `${n} refused - ${why || "not allowed"}`,
  // B-1569 (v2.0.115): the bridge writes "failed" for a refused command.
  failed: (n, why) => `${n} failed - ${why || "no reason given"}`,
};

// B-2838 review H: which flag answers which question of RESUME_SAVED (lib/remote-protocol.js checkStartPayload lets exactly these through).
const RESUME_ASK_FLAG = { unbooked: "goOnUnbooked", oldrun: "confirmedOldRun", finish: "confirmedFinish" };
async function askResumeAgain(pending, row) {
  const flag = RESUME_ASK_FLAG[row.result.ask];
  const text = String(row.result.reason || row.reason || "Resume anyway?").slice(0, 600);
  const still = () => { const r = lastPayload && lastPayload.run; return r ? [r.queueId, ["running", "paused", "collecting_urls", "aborting"].includes(r.status)] : null; };
  const yes = await inPageConfirmStill(els.resumeSavedBtn, text, still, null, () => toast("That changed while you were being asked - look again, then press again.", true));
  if (yes) sendCommand("resumeSaved", { ...(pending.payload || {}), [flag]: true }, { press: { at: "resumeSaved" } });
}

async function pollCommandOutcomes() {
  if (!inFlight.size) return;
  const ids = [...inFlight.keys()];
  const res = await sb(
    `commands?id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,name,status,reason,result`
  );
  if (!res.ok || !Array.isArray(res.json)) return;

  for (const row of res.json) {
    const pending = inFlight.get(row.id);
    if (!pending) continue;
    // B-3076: said = the bar by the pressed button is telling how this one went (a question back is not an ending).
    const asksBack = pending.name === "resumeSaved" && row.result && row.result.needsConfirm === true && RESUME_ASK_FLAG[row.result.ask];
    if (runPress && asksBack) runPress.drop(row.id);
    const said = !!(runPress && !asksBack && runPress.row(row));
    if (row.status === "pending" || row.status === "running") continue;

    inFlight.delete(row.id);
    readFresh(!BUYLIST_ONLY_COMMANDS.has(pending.name)); // B-2984: the next look reads the state again, whatever its stamp says
    settleWaiter(row.id, row.status);
    const label = (REMOTE_LABELS[pending.name] || pending.name);
    const fmt = OUTCOME_LABEL[row.status];
    if (pending.name === "buylistAction") { // B-2739: a Buy list tap is answered on its own card
      buylistOutcome(row, pending);
      if (row.status !== "done") continue;
    }
    if (pending.name === "buylistSetPrepCenter" || pending.name === "hazmatSet") { flagOutcome(row, pending); continue; } // B-2985
    if (row.status === "done") {
      // B-1569 (v2.0.115): an approve that was saved but could not resume the
      // run says so - otherwise the phone looked like nothing happened.
      if (row.result && row.result.resumed === false && !said) toast(`${label}: ${row.result.note || "approved, but the run is still paused - press Resume"}`, true);
      // A success is already visible in the state that came back with it -
      // saying so again for every tap would be noise. Stay quiet.
      // B-1535: ... except where a Start ran (or waits) on the other computer.
      const SP = globalThis.ShopperPhoneStartPicker;
      const hand = SP && (pending.name === "start" || pending.name === "resumeSaved") ? SP.handoverToast(row.result) : "";
      if (hand) toast(hand);
      // B-1955 (v2.0.149): a Start the computer has not confirmed is said, and one handed to the other computer is followed to
      // its real outcome (remote/start-watch.js).
      const SW = globalThis.ShopperStartWatch;
      if (SW && (pending.name === "start" || pending.name === "resumeSaved")) SW.afterDone({ label, result: row.result, targetId: pending.targetId || "", sentAt: pending.at, fromId: deviceId });
      // B-1999 (v2.0.151): a Pause / Abort that went on to the other computer says where it went (the computer's page says it too).
      if (!said && (pending.name === "pause" || pending.name === "abort") && row.result && row.result.sentToOther && row.result.reason) toast(`${label}: ${String(row.result.reason).slice(0, 300)}`);
    } else if (row.status !== "pending" && pending.name === "markNotBought" && ((row.result && row.result.settled === true) || /booked as bought, not failed \(B-2641\)\.$/.test(String(row.reason || "")))) {
      // B-2641: Not bought found the order's confirmation mail and booked the line - that is good news, not a failure
      toast(String((row.result && row.result.reason) || row.reason), true);
    } else if (pending.name === "resumeSaved" && row.result && row.result.needsConfirm === true && RESUME_ASK_FLAG[row.result.ask]) {
      // B-2838 review H: the computer asks a question first (an earlier buying day, a Finish now it remembers, orders it could not book) - the phone asks it
      // too and sends the SAME Resume again with the answer. "Cancel" sends nothing.
      askResumeAgain(pending, row).catch((err) => toast(`${label}: ${err && err.message ? err.message : err}`, true));
    } else if (fmt) {
      if (!said) toast(fmt(label, row.reason), true);
      if (pending.name === "start" && self.ShopperQueuePreview) self.ShopperQueuePreview.refresh({ tapped: true }); // B-1936: a refused Start re-reads the buy lines
    } else if (!said) {
      toast(`${label}: ${row.status}${row.reason ? ` - ${row.reason}` : ""}`, true);
    }
  }

  // A command the laptop never picked up (extension asleep, browser shut)
  // would otherwise spin the progress pill forever. Say so instead.
  const now = Date.now();
  for (const [id, c] of [...inFlight.entries()]) {
    if (now - c.at < COMMAND_TIMEOUT_MS) continue;
    inFlight.delete(id);
    settleWaiter(id, "timeout");
    if (!(runPress && runPress.timedOut(id))) toast(`${REMOTE_LABELS[c.name] || c.name}: no response from the laptop after 5 minutes.`, true);
  }
  renderInFlight();
}

// ---------------------------------------------- B-1535: the "Run on" picker
// The registry is read every 30 s (fresh online / offline for every computer, so a Main that went silent shows
// offline even though its last payload still says online); the Main's payload list is the fallback.
let phoneRegistry = null;
let phoneRegistryAt = 0;
let phoneComputerRows = []; // B-2718
let startBuilt = null;
async function refreshPhoneRegistry(now = 0) { // B-2965: now = give up after this many ms, and read it whatever its age -> true when it was read
  const SP = globalThis.ShopperPhoneStartPicker;
  if (!SP || !session || !deviceId || (!now && Date.now() - phoneRegistryAt < 30000)) return false;
  phoneRegistryAt = Date.now();
  const res = await sb("device_state?device_id=like.shared:computer:*&select=payload", now ? { timeoutMs: now } : {});
  if (res.ok && Array.isArray(res.json)) {
    // B-2718: every computer row, Payout copies too (the registry list above leaves them out) - who takes a command while the Main is quiet, and the Main's name.
    phoneComputerRows = res.json.map((r) => r && r.payload && r.payload.value).filter((v) => v && v.id);
    phoneRegistry = SP.fromRegistry(res.json, Date.now());
    fillRunOn(lastPayload && lastPayload.startTargets);
    return true;
  }
  return false;
}
// B-2965: the paired computer's state row, asked for now. -> { ok, stale }: ok only when THIS read brought a row for the computer still paired, no older
// than what is on screen. poll() keeps the last picture on a failed read, which is right for a screen and wrong for a check before a Start.
async function readStateNow(timeoutMs) {
  const id = deviceId;
  if (!session || !id) return { ok: false, stale: false };
  const res = await sb(`device_state?device_id=eq.${encodeURIComponent(id)}&select=payload,updated_at,device_name&limit=1`, { timeoutMs });
  const row = res.ok && Array.isArray(res.json) ? res.json[0] : null;
  if (!row || !row.payload || id !== deviceId || !(Date.parse(row.updated_at) >= (Date.parse(lastUpdatedAt || "") || 0))) return { ok: false, stale: false };
  lastPayload = row.payload;
  if (globalThis.ShopperPendingLines) globalThis.ShopperPendingLines.applyTo(lastPayload);
  deviceName = row.device_name || deviceName;
  lastUpdatedAt = row.updated_at;
  renderPayload();
  return { ok: true, stale: !!laptopStaleness(lastUpdatedAt, Date.now()) };
}
function currentStartList() {
  const SP = globalThis.ShopperPhoneStartPicker;
  return SP ? SP.pickList(phoneRegistry, lastPayload && lastPayload.startTargets, deviceId, Date.now()) : null;
}
function fillRunOn(payloadTargets) {
  const SP = globalThis.ShopperPhoneStartPicker;
  if (!SP || !els.runOnSelect) return;
  const list = SP.pickList(phoneRegistry, payloadTargets, deviceId, Date.now());
  const built = SP.build(list, els.runOnSelect.value, Date.now());
  startBuilt = built;
  const sig = built.options.map((o) => o.value + o.text).join("|");
  if (els.runOnSelect.dataset.sig !== sig) {
    els.runOnSelect.innerHTML = "";
    for (const o of built.options) {
      const el = document.createElement("option");
      el.value = o.value;
      el.textContent = o.text;
      els.runOnSelect.appendChild(el);
    }
    els.runOnSelect.dataset.sig = sig;
  }
  els.runOnSelect.value = built.value;
  els.runOnNote.textContent = built.note;
  els.runOnNote.hidden = !built.note;
  fillStartBtns(list);
}
// B-2324 (v2.0.203): the order approval is the shared setting shopperBuyApprovalMode (the Buylist's Buy card and the Buy Queue page use it too).
// Read at most once a minute while the Start card shows (the same shared row the Settings screen writes); a change here is saved to it.
// Nothing remembered = the select keeps its own choice. A slow answer changes nothing.
const APPROVAL_MODE_KEY = "shopperBuyApprovalMode";
let approvalModeAt = 0;
let approvalModeChangedAt = 0; // when the person last picked a mode here: a read that began before it is stale and is dropped
async function syncApprovalMode() {
  const V = self.ShopperSettingsView;
  if (!V || !V.readValue || Date.now() - approvalModeAt < 60000) return;
  approvalModeAt = Date.now();
  const began = approvalModeAt;
  try {
    const got = await Promise.race([V.readValue(APPROVAL_MODE_KEY), new Promise((res) => setTimeout(() => res(undefined), 1500))]);
    if (began <= approvalModeChangedAt) return; // the person picked a mode while this read was out
    if ((got === "auto" || got === "per-product" || got === "per-order") && document.activeElement !== els.modeSelect) els.modeSelect.value = got;
  } catch (e) { /* the select keeps its choice */ }
}
els.modeSelect.addEventListener("change", () => {
  approvalModeAt = approvalModeChangedAt = Math.max(Date.now(), approvalModeChangedAt + 1);
  const V = self.ShopperSettingsView;
  if (V && V.writeValue) {
    V.writeValue(APPROVAL_MODE_KEY, els.modeSelect.value).then((saved) => { if (saved === false) toast("The order approval was not saved for the other screens - it applies on this phone only.", true); }, () => toast("The order approval was not saved for the other screens - it applies on this phone only.", true));
  }
});
// B-2324 (v2.0.203): one "Start on <computer>" button per computer (Main first; an offline one is disabled) - the Buylist card's buttons.
// A button is the pick AND the press: phoneStart(id) below is the old Start handler with that computer as the target.
// B-2965 (V2 Stage 2): remote/buyqueue-v2-view.js while it is on (V2); null = everything below works as before.
// B-3075: the run row's Skip / Retry. Running: only the line being bought can be skipped. Paused on a failed buy: the same two
// answers as the "A buy failed" card (Skip = resume). Anything else: neither. Never another line.
// B-3092: the pause after a Claude recovery counts as a failed buy too.
function failedPause(p) {
  const q = p && p.run && p.run.status === "paused" ? p.prompt : null;
  return q && (q.kind === "failure" || q.kind === "recoveryReview") ? q : null;
}
function drawSkipRetry(p, run, status) {
  const skip = els.skipFailedBtn, retry = els.retryFailedBtn;
  const lines = p.lines || [];
  const byId = (id) => (id ? lines.find((l) => l.lineId === id) : null);
  const q = status === "paused" ? failedPause(p) : null;
  const cur = byId(run && run.currentLineId);
  let line = null;
  if (q) line = { lineId: q.lineId, asin: q.asin, mode: "resume", word: (q.labels && q.labels.resume) || "Skip failed buy", title: (byId(q.lineId) || {}).title };
  else if (status === "running" && cur && cur.status === "buying") line = { lineId: cur.lineId, asin: cur.asin, mode: "skipLine", word: "Skip this line", title: cur.title };
  const canRetry = !!q && (q.answers || []).includes("retryFailed");
  // B-3143: the third button of a wrong-item stop
  const right = els.rightItemBtn, ri = q && (q.answers || []).includes("rightItem") ? q.rightItem : null;
  if (right) {
    right.hidden = !ri;
    if (ri) Object.assign(right.dataset, { lineId: q.lineId || "", asin: q.asin || "", itemId: ri.itemId });
    else { delete right.dataset.lineId; delete right.dataset.asin; delete right.dataset.itemId; }
  }
  if (q && q.lineId) els.resumeBtn.hidden = true; // Skip is the same press
  retry.hidden = !canRetry;
  if (canRetry) retry.textContent = (q.labels && q.labels.retryFailed) || "Retry failed buy";
  skip.hidden = !line;
  if (!line) { delete skip.dataset.lineId; delete skip.dataset.asin; delete skip.dataset.mode; delete skip.dataset.press; skip.removeAttribute("aria-label"); return; }
  skip.dataset.press = line.mode === "resume" ? "resume" : `skipLine:${line.lineId || ""}`;
  skip.textContent = line.word;
  skip.dataset.lineId = line.lineId || "";
  skip.dataset.asin = line.asin || "";
  skip.dataset.mode = line.mode;
  skip.setAttribute("aria-label", `${line.word}: ${line.title || "this product"} (${line.asin || ""})`);
}
function bqV2() { const v = self.ShopperBuyQueueV2; return v && v.on() ? v : null; }
function fillStartBtns(list) {
  const SP = globalThis.ShopperPhoneStartPicker;
  const V = bqV2();
  if (V && els.startBtns) { V.fillStart(els.startBtns); return; } // B-2965: ONE "Review destinations"; the computer is the Run-on pick
  if (!SP || !els.startBtns || typeof SP.buttons !== "function") return;
  const set = SP.buttons(list, Date.now());
  const sig = JSON.stringify(set.buttons.map((b) => [b.id, b.label, b.online]));
  if (els.startBtns.dataset.sig === sig) return;
  els.startBtns.dataset.sig = sig;
  els.startBtns.textContent = "";
  for (const b of set.buttons) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "primary-btn big start-on-btn";
    el.textContent = b.label;
    el.dataset.computer = b.id;
    el.disabled = !b.online;
    if (!b.online && b.title) el.title = b.title;
    el.addEventListener("click", () => phoneStart(b.id || null));
    els.startBtns.appendChild(el);
  }
}
els.runOnSelect.addEventListener("change", () => fillRunOn(lastPayload && lastPayload.startTargets));

// ------------------------------------------------------------- polling
// B-2984: the computer's row is 1.9 MB. While the Buylist is open only the parts that page shows are read (about a tenth of it), the whole row once a minute,
// on every page change, after any other command's answer and when the run's state or a question changed. A row that has not been written since the last read
// comes back empty (updated_at=neq.), so an unchanged state costs next to nothing.
const BUYLIST_PARTS = ["buylist", "buylistGen", "day", "liveness", "run", "prompt", "activity"];
const WHOLE_READ_MS = 60 * 1000;
const BUYLIST_ONLY_COMMANDS = new Set(["buylistAction", "buylistSetPrepCenter", "buylistApproveAll", "hazmatSet", "recordDecision"]);
const readState = { device: "", whole: "", any: "", wholeAt: 0, asked: 0, shown: 0 }; // the stamps of the last whole read and of the last read of any kind
function readFresh(whole) { readState.any = readState.whole = ""; if (whole) readState.wholeAt = 0; }
const runSig = (p) => JSON.stringify([p && p.run ? p.run.status : null, (p && p.prompt) || null]);
async function readComputerRow() {
  if (readState.device !== String(deviceId)) { readState.device = String(deviceId); readFresh(true); }
  const RC = globalThis.ShopperRowChanges;
  if (RC && lastPayload && RC.ready(readState.device)) { // B-3108: only the pieces that changed
    const seq = ++readState.asked;
    const got = await RC.read(sb, readState.device, readState.whole);
    if (!got || readState.device !== String(deviceId) || seq < readState.shown) return null;
    if (!got.whole) {
      readState.shown = seq;
      if (got.same) return { same: true, part: false };
      readState.any = readState.whole = String(got.row.updated_at || "");
      return { row: got.row, part: false, payload: got.payload };
    }
    readFresh(true);
  }
  const part = currentTab === "buylist" && !!lastPayload && !!readState.wholeAt && Date.now() - readState.wholeAt < WHOLE_READ_MS;
  const since = part ? readState.any : readState.whole;
  const select = part ? BUYLIST_PARTS.map((k) => `${k}:payload->${k}`).join(",") : "payload";
  const asked = Date.now(), seq = ++readState.asked;
  const res = await sb(`device_state?device_id=eq.${encodeURIComponent(readState.device)}&select=${select},updated_at,device_name${since ? `&updated_at=neq.${encodeURIComponent(since)}` : ""}&limit=1`);
  if (!res.ok || !Array.isArray(res.json) || readState.device !== String(deviceId)) return null;
  if (seq < readState.shown) return null; // an older answer that came back late (by the order of asking: the stamp is the computer's own clock)
  readState.shown = seq;
  if (!part) readState.wholeAt = asked;
  const row = res.json[0];
  if (!row) return since ? { same: true, part } : null;
  readState.any = String(row.updated_at || "");
  if (!part) { readState.whole = readState.any; if (RC) RC.hold(readState.device, row.payload || null); return { row, part, payload: row.payload || null }; }
  const payload = { ...lastPayload };
  for (const k of BUYLIST_PARTS) payload[k] = row[k] === undefined ? null : row[k];
  if (runSig(payload) !== runSig(lastPayload)) readFresh(true); // the run moved on or asks something: everything is read at the next look
  return { row, part, payload };
}

async function poll() {
  lastPollAt = Date.now();
  refreshPhoneRegistry().catch(() => {});
  if (!session || !deviceId) return;
  const got = await readComputerRow();
  if (got && got.same) { if (lastPayload) { if (got.part) renderBuylistTab(); else renderPayload(); } }
  else if (got) {
    const res = { json: [got.row] };
    lastPayload = got.payload;
    // B-2739: this row was published BEFORE the computer ran a just-tapped line - keep the tapped guess on top of it (display only).
    if (globalThis.ShopperPendingLines) globalThis.ShopperPendingLines.applyTo(lastPayload);
    deviceName = res.json[0].device_name || deviceName;
    lastUpdatedAt = res.json[0].updated_at || lastUpdatedAt;
    if (got.part) renderBuylistTab(); else renderPayload();
    if (got.part && !readState.wholeAt) setTimeout(() => { poll().catch(() => {}); }, 0); // see readComputerRow: the run changed
  }
  // B-464: judged on EVERY tick, fetched or not, so a laptop that went
  // quiet cannot keep showing its last word ("Idle") forever.
  renderLiveness(lastPayload && lastPayload.liveness);
  if (self.ShopperShoppyView && lastPayload) self.ShopperShoppyView.update(lastPayload, !!laptopStaleness(lastUpdatedAt, Date.now())); // B-2965: also when nothing new came in
  // P-28. Same tick, so an outcome never lags the state it produced.
  followOther().catch(() => {}); // B-2965
  await pollCommandOutcomes().catch(() => {});
  sweepPendingLines(); // B-2739: taps that were never answered / never showed up in the computer's state
}

// B-2740: while the live link is up the page's own check slows to every 10 s (the link says when something changed); it stays the
// safety net, and goes back to 3 s the moment the link drops. If the link never opens, nothing here changes.
const LIVE_POLL_MS = 10 * 1000;
let lastPollAt = 0;
let phoneLive = null;
function startPhoneLive() {
  const RT = globalThis.ShopperRealtime;
  if (!RT || !session || !deviceId) return;
  if (phoneLive && phoneLive.deviceId() === String(deviceId)) return;
  stopPhoneLive();
  try {
    phoneLive = RT.createPhoneLive({
      url: CFG.url, anonKey: CFG.anonKey, deviceId, getToken: token,
      onState: () => { poll().catch(() => {}); }, // the computer wrote its state
      onCommand: (rec) => { if (inFlight.size && (!rec || !rec.id || inFlight.has(String(rec.id)))) pollCommandOutcomes().then(sweepPendingLines).catch(() => {}); }, // one of this phone's taps moved
    });
    phoneLive.start();
  } catch (e) { phoneLive = null; }
}
function stopPhoneLive() { if (phoneLive) { try { phoneLive.stop(); } catch (e) { /* ignore */ } phoneLive = null; } }

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  poll();
  pollTimer = setInterval(() => {
    if (phoneLive && phoneLive.isUp() && Date.now() - lastPollAt < LIVE_POLL_MS) return;
    poll();
  }, POLL_MS);
  startPhoneLive();
}

// Plain-language names for the whitelist keys, used in outcome toasts and
// the progress pill. Kept here rather than imported because this page is
// a plain script - the laptop's REMOTE_COMMANDS carries the same labels.
const REMOTE_LABELS = {
  cashPlanSet: "Save a Cash Flow plan", // B-3135
  monthlyGoalSet: "Save the month's goal", // B-3128
  start: "Start Buy Queue", preview: "Refresh preview", pause: "Pause", resume: "Resume",
  abort: "Abort queue", finishNow: "Finish queue now", retryFailed: "Retry failed buy",
  rightItem: "That's the right item",
  resumeSaved: "Resume saved queue", discardSaved: "Discard saved queue",
  retryLine: "Try again", skipLine: "Skip line", skipPlannedLine: "Skip planned line",
  markBought: "Mark as bought", markNotBought: "Mark not bought", addSourceUrl: "Add source URL",
  addManualLine: "Add ASIN to queue", generateBuylist: "Generate buylist",
  buylistAction: "Buylist action", buylistApproveAll: "Approve Adjusted", // B-1741 (v2.0.127)
  claudeScenarioAnswer: "Answer Claude's question", // B-1063 (v2.0.53)
  targetPlanChoice: "Target plan: roll in or keep separate", // B-1103 (v2.0.57)
  preview: "Refresh preview",
  buylistAddManual: "Add ASIN to buylist",
  boxesRead: "Read boxes", boxesAnswer: "Save answers", boxesUpload: "Upload boxes", boxesClear: "Start over", boxesRemove: "Remove box",
  // B-1089 (v2.0.55)
  boxesSend: "Send box words", boxesDupe: "Box said twice", boxesSwitch: "Switch back", boxesRestore: "Restore boxes", boxesReread: "Re-read all words",
  boxesTell: "Tell Claude", boxesNamesRemove: "Remove a name", boxesNamesLearn: "Learn names from past lists", // B-2743 / B-2744
  boxesUploadAnyway: "Upload boxes anyway", // B-1326 (v2.0.79)
  boxesUploadShort: "Upload boxes anyway (differs from the batch)", // B-1554 (v2.0.114)
  screenAsk: "Ask Claude", screenSummaryWrite: "Write the summary again",
  pricingRowSend: "Send a Pricing row", // B-1198 (v2.0.68)
  agedStepSend: "Send an aged price step", // B-2110
  pricingFixPlan: "Fix this one: show the plan", pricingFixApply: "Fix this one: approve and start", // B-1599 (v2.0.116)
  booksLineSet: "Book a Needs you line", // B-1232 (v2.0.73)
  booksLineClear: "Card line - nothing", booksReload: "Reload the Books", // B-1278 / B-1277 (v2.0.74)
  booksPullNow: "Pull and categorise the Books now", // B-1902 (v2.0.145)
  disbursementReadNow: "Read Amazon disbursement now", // B-2665
  fbaPlanCheckNow: "Check the shipment with Amazon again", // B-3049
  autoPayoutToggle: "Automatic Amazon payout on / off", // B-2670
  autoPayoutSkip: "Skip tonight's Amazon payout", // B-2960
  autoPayoutNow: "Pull the Amazon payout now", // B-2670 round 3
  booksReopen: "Reopen a Books month", // B-2169 (v2.0.172)
  // B-1426 / B-1429 (v2.0.92): packing data (remote/packing-view.js)
  packingSave: "Save packing data", packingCopyFind: "Find a product to copy packing data to", packingCopy: "Copy packing data to another ASIN", packingTraits: "Claude's packing traits", packingBoxSave: "Save a box", packingBoxesSeed: "Add box sizes", packingReplayBatch: "Replay a batch", packingReplayClear: "Clear the replay", packingReplayLast: "Read the last replay", packingReplayReload: "Reload the last replay",
  // B-1427 / B-1428 (v2.0.92): the planner
  packingPlan: "Make a packing plan", packingUseClaude: "Use the layout Claude found", packingApprove: "Approve the packing plan", packingReject: "Reject the packing plan", packingRuleConfirm: "Add the packing rule", packingRuleDelete: "Delete a packing rule", packingRealWeight: "Save a real box weight", packingDraft: "Send boxes to Box contents (draft)", packingPacked: "Mark a box packed", packingUnpack: "Unpack a box", packingReplanRest: "Re-plan the remaining boxes",
};

// P-25, half one: proof the tap landed. A command that is still pending or
// running IS the progress - no extra channel, no second poll loop.
function renderInFlight() {
  if (!els.progress) return;
  const names = [...inFlight.values()].map((c) => REMOTE_LABELS[c.name] || c.name);
  if (!names.length) { els.progress.hidden = true; return; }
  els.progress.hidden = false;
  els.progressText.textContent =
    names.length === 1 ? `${names[0]}...` : `${names.length} commands running...`;
}

// P-25, half two: what the laptop is actually DOING. `currentStep` and the
// log tail come off buylistState, which has carried them all along - see
// remote-protocol.js's buylistGen note for why the phone never saw them.
function renderBuylistGen(gen) {
  if (!els.genCard) return;
  const running = !!gen && gen.status === "running";
  els.genCard.hidden = !gen || (!running && !gen.error);
  if (!gen) return;
  if (gen.error) {
    els.genStep.textContent = `Generation failed: ${gen.error}`;
    els.genCard.classList.add("failed");
  } else {
    els.genCard.classList.remove("failed");
    const secs = gen.startedAt ? Math.round((Date.now() - gen.startedAt) / 1000) : null;
    els.genStep.textContent =
      (gen.currentStep || "Working...") + (secs != null ? ` · ${secs}s` : "");
  }
  els.genLog.textContent = (gen.log || []).join("\n");
  els.genLog.scrollTop = els.genLog.scrollHeight;
}

// ------------------------------------------------------------ rendering
function render() {
  const signedIn = !!session;
  els.signinView.hidden = signedIn;
  els.pickerView.hidden = !signedIn || !!deviceId;
  els.mainView.hidden = !signedIn || !deviceId;
  els.signOutBtn.hidden = !signedIn;
  els.deviceName.textContent = deviceId ? deviceName : "";
  if (signedIn && !deviceId) loadDevices();
  if (signedIn && deviceId) startPolling();
}

async function loadDevices() {
  const res = await sb("devices?select=device_id,device_name,last_seen,role&order=last_seen.desc");
  if (!res.ok) { els.deviceList.textContent = `Could not load devices: ${res.reason}`; return; }
  const rows = res.json || [];
  if (!rows.length) {
    els.deviceList.innerHTML = `<p class="muted">No computer has checked in yet. Open Shopper's Phone Remote page on the laptop, sign in there, and this list will fill in.</p>`;
    return;
  }
  els.deviceList.innerHTML = "";
  // B-2283 L6: computers seen in the last 24 h are listed; older ones sit under one closed "Not seen lately (N)" (still pickable).
  const staleRows = [];
  const freshRows = [];
  for (const d of rows) {
    const seenAge = Date.now() - Date.parse(d.last_seen || 0);
    (Number.isFinite(seenAge) && seenAge < DEVICE_STALE_MS ? freshRows : staleRows).push(d);
  }
  const drawDevice = (d, into) => {
    const age = Date.now() - Date.parse(d.last_seen || 0);
    const fresh = Number.isFinite(age) && age < 90000;
    const btn = document.createElement("button");
    btn.className = "device-btn";
    btn.innerHTML = `<span class="d-name">${escapeHtml(d.device_name || d.device_id)}</span>
      <span class="d-state ${fresh ? "good" : "bad"}">${fresh ? "online" : "not checked in recently"}</span>`;
    btn.addEventListener("click", () => {
      deviceId = d.device_id;
      deviceName = d.device_name || d.device_id;
      store.set("shopper_device", { deviceId, deviceName });
      render();
    });
    into.appendChild(btn);
  };
  for (const d of freshRows) drawDevice(d, els.deviceList);
  if (staleRows.length) {
    const det = document.createElement("details");
    det.className = "device-stale";
    det.open = !freshRows.length;
    const sum = document.createElement("summary");
    sum.textContent = "Not seen lately (" + staleRows.length + ")";
    det.appendChild(sum);
    const inner = document.createElement("div");
    inner.className = "device-list";
    for (const d of staleRows) drawDevice(d, inner);
    det.appendChild(inner);
    els.deviceList.appendChild(det);
  }
}
const DEVICE_STALE_MS = 24 * 3600 * 1000; // B-2283 L6

const plainNote = (s) => (self.ShopperPlain ? self.ShopperPlain.note(s) : String(s == null ? "" : s)); // B-2073 (v2.0.158)
function escapeHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// B-464 (v4.50). MEASURED 2026-09-22: Supabase showed the laptop's row last
// written 2026-09-20 20:24Z, and the phone still said "Idle" 32 hours later -
// the banner only ever repeated what the laptop last SAID. A live laptop
// rewrites its row at least every 45s (HEARTBEAT_MAX_INTERVAL_MS), so 3
// minutes without a write is four missed cycles: say so, on every tab.
// B-2068 (v2.0.158): Zach 11/12 - stale only after 10 min (was 3).
const LAPTOP_STALE_MS = 10 * 60 * 1000;

// B-544 (v4.68): Shopper's times are US Central (Pacific only for events at
// the prep center) - shown the same on the phone, not in the phone's own zone.
function centralText(value, opts) {
  const t = typeof value === "number" ? value : Date.parse(value || "");
  if (!Number.isFinite(t)) return "";
  const o = Object.assign({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, opts || {});
  o.timeZone = "America/Chicago";
  return new Date(t).toLocaleString("en-US", o) + " CT";
}

function laptopStaleness(updatedAtIso, nowMs) {
  const t = Date.parse(updatedAtIso || "");
  if (!Number.isFinite(t) || nowMs - t <= LAPTOP_STALE_MS) return "";
  // B-544 (v4.68): Central time, not the phone's own zone.
  const when = new Date(t).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
  const m = Math.round((nowMs - t) / 60000);
  const h = Math.round(m / 60);
  const ago = m < 60 ? m + " min ago" : h < 48 ? h + " h ago" : Math.round(h / 24) + " days ago";
  return (deviceName || "The computer") + " has not published since " + when + " (" + ago + ") - it reconnects by itself; what you see is its last update.";
}
// B-2068 (v2.0.158): the short form for the header chip ("Optiplex · 12 min ago"); "" when fresh. The full sentence goes behind the tap.
function laptopStaleShort(updatedAtIso, nowMs) {
  const t = Date.parse(updatedAtIso || "");
  if (!Number.isFinite(t) || nowMs - t <= LAPTOP_STALE_MS) return "";
  const m = Math.round((nowMs - t) / 60000), h = Math.round(m / 60);
  return (deviceName || "The computer") + " · " + (m < 60 ? m + " min ago" : h < 48 ? h + " h ago" : Math.round(h / 24) + " days ago");
}
// B-2285 item 4: the calm form for the header chip ("Optiplex · just now" / "Optiplex · 3 min ago") - only for a calm run state (finished / idle) away from the Buy Queue.
function laptopFreshShort(updatedAtIso, nowMs) {
  const t = Date.parse(updatedAtIso || "");
  const m = Number.isFinite(t) ? Math.max(0, Math.round((nowMs - t) / 60000)) : 0;
  return (deviceName || "The computer") + " \u00b7 " + (m < 1 ? "just now" : m + " min ago");
}

// The banner Zach asked for: "running" and "go to the machine" must never
// look the same.
function renderLiveness(live) {
  const b = els.liveBanner;
  const stale = laptopStaleness(lastUpdatedAt, Date.now());
  if (stale) {
    b.hidden = false;
    b.className = "live-banner tone-offline";
    b.textContent = laptopStaleShort(lastUpdatedAt, Date.now()) || stale;
    b.dataset.full = stale;
    return;
  }
  if (!live) { b.hidden = true; b.dataset.full = ""; return; }
  b.hidden = false;
  b.className = `live-banner tone-${live.status}`;
  const label = {
    running: "Running",
    waiting: "Waiting on you",
    paused: "Paused",
    stalled: "Needs you at the laptop",
    offline: "Laptop not responding",
    // B-775 (v2.0.9): a queue that ended is finished, not idle.
    finished: "Finished",
    idle: "Idle",
  }[live.status] || live.status;
  b.textContent = label; // B-2068: one word in the bar; the reason behind the tap
  b.dataset.full = live.reason ? `${label} - ${live.reason}` : "";
  // B-2285 item 4 (Q14): finished / idle away from the Buy Queue show the computer and how fresh it is; running / waiting / paused / stalled / offline keep their word on every page.
  // ...but not while a background job runs (or has stalled): the top bar's own word for it ("42%" / "WORKING") must stay on screen.
  const A = self.ShopperActivityView, act = lastPayload && lastPayload.activity;
  let busy = false;
  try { busy = !!(A && act && A.activityDisplay(act, Date.now()).mode === "run"); } catch (e) { busy = false; }
  if ((live.status === "finished" || live.status === "idle") && currentTab !== "run" && !busy) {
    b.className = "live-banner tone-fresh";
    b.textContent = laptopFreshShort(lastUpdatedAt, Date.now());
  }
}

// B-2984: what the open Buylist page shows, drawn from a part read (the same calls as in renderPayload below; the other pages wait for the whole read).
function renderBuylistTab() {
  const p = lastPayload;
  if (!p) return;
  renderLiveness(p.liveness);
  if (self.ShopperTopbar) self.ShopperTopbar.update(p.activity);
  if (self.ShopperShoppyView) self.ShopperShoppyView.update(p, !!laptopStaleness(lastUpdatedAt, Date.now()));
  els.tNeeded.textContent = money(p.day && p.day.neededToday);
  els.tToday.textContent = money(p.day && p.day.spentToday);
  if (self.ShopperBuyTabs) self.ShopperBuyTabs.render(p);
  maybePlaySounds(p);
  renderBuylistGen(p.buylistGen);
  if (!isBeingEdited(els.buylistItems)) renderBuylist(p.buylist);
  if (self.ShopperClaudeLearnView) self.ShopperClaudeLearnView.render(p.buylist);
  if (self.ShopperTargetPlansView) self.ShopperTargetPlansView.render(p.buylist);
  renderInFlight();
}

function renderPayload() {
  const p = lastPayload;
  if (!p) return;
  renderLiveness(p.liveness);
  // B-874 (v2.0.24): the top bar's status line / progress lane (payload.activity).
  if (self.ShopperTopbar) self.ShopperTopbar.update(p.activity);
  if (self.ShopperShoppyView) self.ShopperShoppyView.update(p, !!laptopStaleness(lastUpdatedAt, Date.now())); // B-2361 (v2.0.205): the queue Shoppy (display only)

  const run = p.run || null;
  const status = run ? run.status : "";
  els.runStatus.textContent = status || "idle";
  els.runStatus.className = `pill pill-${status || "idle"}`;
  els.currentStep.textContent = run ? run.currentStep || "" : "";

  els.tSpent.textContent = money(run && run.totalSpent);
  els.tNeeded.textContent = money(p.day && p.day.neededToday);
  // \u26a0\u26a0 P-246 (v3.60): WHERE TODAY'S SPENDING GOAL CAME FROM, MIRRORED
  // ONLY. The phone shows the sentence the desktop produced; it does not
  // compose its own, and it has no control that changes either the default
  // or the goal.
  if (els.tDefaultNote) {
    const note = (p.day && p.day.defaultNote) || "";
    els.tDefaultNote.textContent = note;
    // \u26a0 `el.hidden`, never a class - this app has no `.hidden` rule and
    // v2.94 pinned [hidden] as the last rule precisely so this works.
    els.tDefaultNote.hidden = !note;
    // B-2069 (v2.0.158): the goal's source sits behind an ⓘ by "Left today".
    if (self.ShopperInfoTip) { self.ShopperInfoTip.add(document.querySelector("#tDayLeftBox .t-label"), note, { id: "run-default" }); els.tDefaultNote.hidden = true; }
  }
  els.tToday.textContent = money(p.day && p.day.spentToday);
  els.tBought.textContent = String((run && run.linesBought) || 0);

  const live = status === "running" || status === "paused" || status === "collecting_urls" || status === "aborting";
  els.startRow.hidden = live;
  els.controlRow.hidden = !live;
  els.unstickNote.hidden = !(p.liveness && (p.liveness.status === "offline" || p.liveness.status === "stalled"));
  els.resumeSavedBtn.hidden = !(p.savedQueue && p.savedQueue.exists) || live;
  fillRunOn(p.startTargets);
  if (!live) syncApprovalMode();
  if (p.savedQueue && p.savedQueue.exists) {
    els.resumeSavedBtn.textContent = `Resume saved queue (${p.savedQueue.lineCount} lines)`;
  }
  els.pauseBtn.hidden = status !== "running";
  els.resumeBtn.hidden = status !== "paused";
  els.finishNowBtn.hidden = status !== "running";
  drawSkipRetry(p, run, status);

  els.discardSavedBtn.hidden = !(p.savedQueue && p.savedQueue.exists) || live;
  // B-1457 (v2.0.96): only while a Target line is still waiting to be ordered.
  els.targetDestRow.hidden = !(live && (p.lines || []).some((l) => l.retailer === "target" && TARGET_DEST_STATUSES_PHONE.has(l.status)));

  if (bqV2()) bqV2().drawPrompt(p.prompt, renderPrompt); // B-2965: the same question is not rebuilt under him
  else renderPrompt(p.prompt);
  // ⚠ P-36. Both of these rebuild their whole list from innerHTML = "",
  // four times a minute. Skipping the rebuild while the user is inside
  // that pane is what makes a quantity box typable at all - see
  // isBeingEdited() for the full reasoning.
  if (!isBeingEdited(els.lines)) renderLines(p.lines || [], p.lineCount || 0, p.truncated, p.progress);
  // B-1173 (v2.0.64): the newest buy-tab snapshot on each line (or the "Snapshots off" hint).
  if (runPress) setTimeout(() => runPress.sync(), 0); // B-3076: after this redraw, the pressed button is busy again
  if (self.ShopperBuyShotsPhone) { self.ShopperBuyShotsPhone.render(p, bsDeps()); bsAgeStart(); }
  // P-51: entries arrive pre-formatted as strings now (they were objects,
  // which join() turned into "[object Object]" for the whole log).
  els.log.textContent = (p.log || []).map(plainNote).join("\n"); // B-2073 (v2.0.158): no backlog codes on the phone
  renderReport(run);
  // B-774 / B-776 (v2.0.9): Right now, the money band, the outcome counts and
  // the end-of-queue report sheet (remote/run-view.js).
  if (self.ShopperRunViewPhone) self.ShopperRunViewPhone.render(p);
  if (bqV2()) bqV2().render(); // B-2965: after the run view, it only arranges what is drawn
  if (self.ShopperBuyTabs) self.ShopperBuyTabs.render(p); // B-2359 (v2.0.205): the Buy page tab bar on both tabs
  if (self.ShopperAmazonTrialPhone) self.ShopperAmazonTrialPhone.render(p.amazonTrial, { send: sendCommand }); // B-2752: the Amazon trial card
  maybePlaySounds(p);
  renderBuylistGen(p.buylistGen);
  if (!isBeingEdited(els.buylistItems)) renderBuylist(p.buylist);
  // B-1062 / B-1063 (v2.0.53): Claude's learning + line chips (remote/claude-learn-view.js).
  if (self.ShopperClaudeLearnView) self.ShopperClaudeLearnView.render(p.buylist);
  // B-1103 (v2.0.57): the open Target plans + roll in / keep separate (remote/target-plans-view.js).
  if (self.ShopperTargetPlansView) self.ShopperTargetPlansView.render(p.buylist);
  rcSyncApply(p.inventory);
  renderInventory(p.inventory);
  // B-510/B-511 (v4.61): the FBA tab.
  if (self.ShopperFbaView) self.ShopperFbaView.render(p.fba);
  if (self.ShopperBelowMinView) self.ShopperBelowMinView.render(p.belowMin);
  // B-833 (v2.0.18): Home reads the FBA alerts and the Below Min count, so it is drawn after them.
  renderDashboard(p.dashboard, p);
  paintBlMatch(p.dashboard); // B-2107
  // B-742 (v2.0.7): the Ship tab - every tap goes to the laptop as wizardAction.
  if (self.ShopperWizardView) {
    self.ShopperWizardView.render(els.wizardHost, p.wizard ? p.wizard.screen : null, {
      send: (action, payload) => sendCommand("wizardAction", { action, payload }),
      // B-1089 (v2.0.55): box words go through the phone's outbox (kept until the laptop has them).
      dictate: self.ShopperBoxOutbox ? self.ShopperBoxOutbox.dictateFor("phone-ship") : null,
    });
  }
  // B-3049: the Amazon shipment check (read only); the answer arrives with the state.
  // B-3061: a state with no fbaCheck at all comes from a main computer on a version without the check.
  const fbaMain = phoneComputerRows.find((v) => String(v.id) === String(deviceId));
  if (self.ShopperFbaCheck) self.ShopperFbaCheck.render(document.getElementById("fbaCheckHost"), p.fbaCheck === undefined ? { rows: [], oldMain: (fbaMain && fbaMain.name) || "main computer" } : p.fbaCheck, { check: async (ids) => ((await sendCommand("fbaPlanCheckNow", ids)) ? { ok: true } : { ok: false, error: "Could not send it to the computer." }) });
  // v2.0.119 (B-1606): a packing plan being made -> the open Plan tab's progress bar.
  if (self.ShopperPackingView && typeof self.ShopperPackingView.pushProgress === "function") self.ShopperPackingView.pushProgress(p.packingProgress || null);
  // B-765 (v2.0.8): the Cash tab.
  if (self.ShopperCashFlowView) self.ShopperCashFlowView.render(p.cashFlow);
  if (self.ShopperMarginView) self.ShopperMarginView.render(p.cashFlow); // B-2397 (v2.0.210)
  if (self.ShopperGoalView) self.ShopperGoalView.render(p); // B-2560 (v2.0.232)
  if (self.ShopperFixedView) self.ShopperFixedView.render(p); // B-2962 (V2)
  if (self.ShopperBigView) self.ShopperBigView.render(p); // B-3133
  // B-1058 / B-1059 (v2.0.53): Claude's box on the FBA and Cash tabs (remote/claude-screens.js).
  if (self.ShopperClaudeScreens) self.ShopperClaudeScreens.render(p, { offline: !!laptopStaleness(lastUpdatedAt, Date.now()) || !!(p.liveness && p.liveness.status === "offline"), offlineText: offlineWords("Claude can't be asked now.") });
  // B-1023 (v2.0.49): the Catalog tab.
  if (self.ShopperCatalogView) self.ShopperCatalogView.render(p.catalog);
  // B-1232 (v2.0.73): the Books tab.
  if (self.ShopperBooksView) self.ShopperBooksView.render(p.books, p.booksPull); // B-1902 (v2.0.145)
  // v4.74 (B-567 - B-574): refresh, Needs you, latest arrivals, goal.
  if (self.ShopperParity) self.ShopperParity.render(p);
  // B-1792 / B-1791 (v2.0.135): the new pages read p.pages; the drawer's group badges read the Needs-you counts.
  if (self.ShopperPhonePages) self.ShopperPhonePages.render(p);
  // B-1793..B-1798 (v2.0.135): the action views that take the whole projection (the buy ones read lastPayload on their own timer).
  for (const a of ["ShopperPipelineActions", "ShopperPricingActions", "ShopperBooksActions", "ShopperBooksMonth", "ShopperBooksJournal", "ShopperBooksClose", "ShopperSettingsActions"]) { // B-2547: the Books month picker, Journal and Close views
    if (self[a] && typeof self[a].render === "function") { try { self[a].render(p); } catch (e) { /* one view must not blank the poll */ } }
  }
  if (self.ShopperPhoneNavList) self.ShopperPhoneNavList.badges(p.dashboard && p.dashboard.extra && p.dashboard.extra.needsYou && p.dashboard.extra.needsYou.counts ? p.dashboard.extra.needsYou.counts.byGroup : null);
  // B-579 (v4.75): Box contents -> ScanPower (remote/boxes.js).
  if (self.ShopperBoxes) self.ShopperBoxes.render(p);
  // B-1073 (v2.0.55): Stock sections fold + jump row counts (remote/stock-sections.js).
  if (self.ShopperStockSections) self.ShopperStockSections.render(p);
  renderInFlight();
  // B-1074 (v2.0.55): back to where Zach had scrolled, once, now there is something to scroll.
  if (pendingScrollY != null) {
    const y = pendingScrollY;
    pendingScrollY = null;
    requestAnimationFrame(() => { try { window.scrollTo(0, y); } catch (e) { /* stays at the top */ } });
  }
}

// B-1089 (v2.0.55): the box-word outbox changed (saved, sent, confirmed) - redraw.
if (self.ShopperBoxOutbox) self.ShopperBoxOutbox.onChange(() => { try { renderPayload(); } catch { /* next poll draws it */ } });

// ------------------------------------------------------- P-36: don't
// destroy what the user is holding
//
// THE BUG THIS CLOSES. renderBuylist() and renderLines() both start with
// `innerHTML = ""`, so every row, every button and every <input> is
// destroyed and rebuilt on each 3-second poll. Zach: "every time I am
// trying to edit a text box it pulls me out of the text box every few
// seconds which makes it impossible to edit the box." It was not a
// flicker - it was a full DOM teardown, twenty times a minute.
//
// Four things went wrong at once and this fixes all of them:
//   - focus died with the element (and iOS dismissed the keyboard);
//   - a half-typed quantity reverted, because the rebuilt input takes its
//     value from the payload;
//   - the Details panel re-collapsed;
//   - scroll position could jump on a 51-row list.
//
// ⚠ The run pane matters MORE than the buylist here, and it is the half
// nobody had tried: openBoughtForm() collects an order number, a quantity
// and a dollar amount that flow straight into real spend totals, and that
// form lives inside els.lines. It was being wiped mid-entry too.
//
// The rule is deliberately narrow: only skip while focus is genuinely
// inside a field in THAT container. A tap on Approve does not suppress
// anything, the other pane keeps updating, and the moment he leaves the
// field the next tick renders normally. Nothing goes stale for longer
// than one interaction.
function isBeingEdited(container) {
  if (!container) return false;
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return false;
  return container.contains(el);
}

// Details panels are rebuilt with the rows, so which ones were open has
// to survive outside the DOM or they snap shut under the user.
const expandedAsins = new Set();
// B-1080 (v2.0.55): which Buylist line's More sheet is open (survives the rebuild).
let blSheetAsin = null;

// P-42 (2026-09-09): "It's still jittery and slow, although it is
// better." isBeingEdited() above only protects a field being actively
// typed in - it does nothing for "just looking/scrolling", and a full
// innerHTML teardown-and-rebuild (new <img> elements included) every
// 1.5-5s poll tick, even when NOTHING changed, is real, visible jank on
// top of that. Comparing a JSON fingerprint of what was last actually
// rendered is a correct, minimal guard: any real change - including the
// optimistic mutation buylistAction() makes directly to lastPayload.buylist
// before calling renderBuylist() - still serializes differently and still
// renders.
let lastRenderedLinesFp;
let lastRenderedBuylistFp;
let lastScorecardAt = 0; // B-2701
let lastTroubleAt = 0; // B-2871

// P-61 (v2.98): the line cards printed the raw status enum -
// "confirmed_bought", "needs_cap_approval", "skipped_manual_retailer".
//
// ⚠ HAND-SYNCED COPY. The source of truth is QUEUE_STATUS_LABELS in
// buyqueue/buyqueue.js. It cannot be imported: that file is part of the
// extension bundle, this one is a separately deployed PWA with no shared
// build step between them. Same hazard as the RETRYABLE_LINE_STATUSES
// duplication that B13 (v2.78) had to fix after the two copies drifted -
// if you add or rename a status there, change it here in the same edit.
const QUEUE_STATUS_LABELS = {
  pending: "Queued",
  pool: "In pool",
  buying: "Buying...",
  bought: "Bought",
  assumed_met: "Assumed met",
  confirmed_bought: "Bought (confirmed)",
  set_part_bought: "Set part bought", // B-2746
  needs_confirmation: "Needs confirmation",
  not_bought: "Not bought",
  partial: "Partial",
  failed: "Failed",
  out_of_stock: "Out of stock",
  needs_approval: "Needs price check",
  needs_cap_approval: "Needs cap approval",
  skipped_by_user: "Skipped",
  skipped_no_url: "No source URL",
  skipped_manual_retailer: "Manual buy (unsupported site)",
  skipped_no_cost: "No cost data",
  not_attempted: "Not attempted",
  not_needed: "Not needed",
  confirming: "Confirming...",
};

function statusLabel(status) {
  return QUEUE_STATUS_LABELS[status] || status || "";
}

// P-55 (v2.98), the phone half. line.error is now cleared at the start of
// every attempt on the laptop, but this is the belt to that fix's braces:
// an error message only belongs on a line that is actually STOPPED and
// waiting on a human. The desktop is far less exposed to a stale one -
// buyqueue.js only ever shows it as a hover tooltip on the status pill,
// while this page prints it in red under the card whenever it is truthy.
const ERROR_VISIBLE_STATUSES = new Set([
  "failed",
  "error",
  "needs_approval",
  "needs_cap_approval",
  "needs_confirmation",
  "skipped_no_url",
  "skipped_manual_retailer",
  "skipped_no_cost",
  "not_bought",
]);

// P-67 (v2.98): compact / normal / extended, persisted per phone. Drives a
// class on the Lines container that the CSS and the renderer both key off
// - "normal" is exactly what shipped before this, unchanged.
const DENSITIES = ["compact", "normal", "extended"];
let density = DENSITIES.includes(store.get("density")) ? store.get("density") : "normal";

function setDensity(next) {
  if (!DENSITIES.includes(next)) return;
  density = next;
  store.set("density", next);
  renderDensityButtons();
  // The fingerprint guard compares payload data only, so a density change
  // has to invalidate it by hand or the list would not re-render at all.
  lastRenderedLinesFp = undefined;
  if (lastPayload) renderLines(lastPayload.lines || [], lastPayload.lineCount || 0, lastPayload.truncated);
  if (lastPayload && self.ShopperBuyShotsPhone) self.ShopperBuyShotsPhone.render(lastPayload, bsDeps()); // B-1173
}

function renderDensityButtons() {
  if (!els.densityRow) return;
  for (const btn of els.densityRow.querySelectorAll(".density-btn")) {
    btn.classList.toggle("active", btn.dataset.density === density);
  }
}

// Formatters. `null` means "no value" and must render as the desktop's
// "-", never as 0 - see numOrNull() in remote-protocol.js.
function fmtQty(n) { return typeof n === "number" && Number.isFinite(n) ? String(n) : "-"; }
function fmtPct(n) { return typeof n === "number" && Number.isFinite(n) ? `${n.toFixed(1)}%` : "-"; }

// P-41 (2026-09-09): "I want confirmed, contingency, and old meat divided
// up into sections like the desktop." Mirrors buylist/buylist.js's own
// SECTION_META (title + order) rather than inventing a second copy of the
// section names - internal key "offbeat" / label "Old Meat" is
// intentional, see that file's own comment on the 2026 rename.
// B-1740 / B-1741 (v2.0.127): one ranked list - the adjusted list, then past 3x goal.
const BUYLIST_SECTIONS = [
  { key: "list", title: "Adjusted list (3\u00d7 today's goal)" }, // B-1770 (v2.0.133): one list; past-goal lines sit under a divider
  { key: "offbeat", title: "Old Meat" },
];

// Mirrors lib/buylist.js's lineCost() (qty * unitCost) using the fields
// already on this projected item - i.qty IS the desktop's BUY QTY field
// (see remote-protocol.js's own comment on the buylist.items projection) -
// so this deliberately does not also fall back through blendedQty the way
// the source-of-truth lineCost() does: that field is never sent to the
// phone, and this total should always agree with what "Buy qty" on each
// card already shows.
function lineCostPhone(i) {
  return i.qty != null && i.unitCost != null ? i.qty * i.unitCost : 0;
}

// P-54 (v2.98): the desktop's dual units/orders bars, for the line actually
// being bought. The laptop gates `progress` to the current line already
// (see projectProgress in lib/remote-protocol.js) - this only has to decide
// whether THIS card is that line, and render nothing at all otherwise.
function progressBarsHtml(l, progress) {
  if (!progress || progress.asin !== l.asin || l.status !== "buying") return "";
  const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
  // Same "~N" convention the desktop uses for a dollar-mode estimate.
  const plannedLabel = progress.ordersPlanned
    ? (progress.ordersPlannedEstimated ? `~${progress.ordersPlanned}` : String(progress.ordersPlanned))
    : "?";
  return (
    `<div class="l-progress">` +
    `<div class="l-progress-row"><span class="l-progress-label">Units</span>` +
    `<span class="l-progress-text">${progress.unitsOrdered} / ${progress.unitsTarget || "?"}</span></div>` +
    `<div class="line-progress-bar"><div class="line-progress-fill" style="width:${pct(
      progress.unitsOrdered,
      progress.unitsTarget
    )}%"></div></div>` +
    `<div class="l-progress-row"><span class="l-progress-label">Orders</span>` +
    `<span class="l-progress-text">${progress.ordersPlaced} / ${escapeHtml(plannedLabel)}</span></div>` +
    `<div class="line-progress-bar"><div class="line-progress-fill" style="width:${pct(
      progress.ordersPlaced,
      progress.ordersPlanned
    )}%"></div></div>` +
    `</div>`
  );
}

// P-51 (v2.98), replacing the "[object Object]" this space used to print.
// Only ever says something when there IS something to say: a sync that
// failed, or a Prep Center row that didn't land. A clean line renders
// nothing here at all, exactly like the desktop.
const RPSB_RETRY_STALE_MS = 200000; // = lib/rpsb-retry-outcome.js RPSB_RETRY_STALE_MS (B-1785)
function syncHtml(l) {
  const sync = l.sync;
  if (!sync) return "";
  const bits = [];
  for (const sys of sync.systems || []) {
    if (sys.ok) continue;
    bits.push(
      `<div class="l-sync-bad">${escapeHtml(sys.label)} "Ordered" update failed - ${escapeHtml(sys.reason)}</div>`
    );
    // B-1785 (v2.0.135): what the last "Try ... update again" did (line.rpsbRetry, summarised by the computer as sys.retry).
    const rt = sys.retry;
    if (rt && rt.kind) {
      if (rt.kind === "running") {
        if (Date.now() - rt.startedAt < RPSB_RETRY_STALE_MS) bits.push(`<div class="l-sync-warn">${escapeHtml(sys.label)} retry: Retrying…</div>`);
        else bits.push(`<div class="l-sync-warn">${escapeHtml(sys.label)} retry: no answer - the retry may have stopped; press again</div>`);
      } else if (rt.text) {
        bits.push(`<div class="l-sync-warn">${escapeHtml(sys.label)} retry: ${escapeHtml(rt.text)}</div>`);
      }
    }
  }
  const pc = sync.prepCenter;
  if (pc && !pc.ok) {
    bits.push(
      `<div class="l-sync-bad">Prep Center sheet: ${escapeHtml(pc.reason || "not written")}</div>`
    );
  } else if (pc && pc.skipped) {
    bits.push(`<div class="l-sync-warn">Prep Center sheet: ${escapeHtml(pc.reason || "skipped")}</div>`);
  }
  // In extended density, say so even when everything worked - that view's
  // whole job is "tell me everything about this line".
  if (!bits.length && density === "extended") {
    const okNames = (sync.systems || []).filter((x) => x.ok).map((x) => x.label);
    if (pc && pc.ok && !pc.skipped) okNames.push("Prep Center");
    if (okNames.length) bits.push(`<div class="l-meta">synced: ${escapeHtml(okNames.join(", "))}</div>`);
  }
  return bits.join("");
}

const RUN_OVER = new Set(["done", "aborted", "error"]);
function renderLines(lines, total, truncated, progress) {
  const run = (lastPayload && lastPayload.run) || null;
  const paused = failedPause(lastPayload); // B-3092
  const fp = JSON.stringify([lines, total, truncated, progress, density, run && run.status, run && run.currentLineId, run && run.retryLaterLineIds, paused && paused.lineId]);
  if (fp === lastRenderedLinesFp) return;
  lastRenderedLinesFp = fp;
  els.lineCount.textContent = truncated ? `${lines.length} of ${total}` : String(total);
  els.lines.className = `lines density-${density}`;
  els.lines.innerHTML = "";
  // B-772 / B-774 (v2.0.9): the list in the order the run takes it - Buying
  // now, Up next, Fallback pool, Done (remote/run-lib.js runListGroups, the
  // laptop's rule). While the queue runs, a line that has not started moves
  // up or down (reorderLine); buying and finished lines are locked.
  const RL = self.ShopperRunLib || null;
  const queueStatus = (run && run.status) || "";
  const canMove = !!(RL && RL.canReorderLive(queueStatus));
  const ordered = [];
  if (RL) {
    for (const g of RL.runListGroups(lines, { currentLineId: run && run.currentLineId, queueStatus })) {
      if (!g.lines.length) continue;
      ordered.push({ head: g, count: g.lines.length });
      g.lines.forEach((l, i) => ordered.push({ l, block: canMove ? g.reorder : null, index: i, n: g.lines.length, group: g.key }));
    }
  } else {
    for (const l of lines) ordered.push({ l, block: null });
  }
  for (const item of ordered) {
    if (item.head) {
      const h = document.createElement("div");
      h.className = `l-group l-group-${item.head.key}`;
      h.textContent = `${item.head.title} (${item.count})`;
      els.lines.appendChild(h);
      continue;
    }
    const l = item.l;
    const row = document.createElement("div");
    const outcome = RL ? RL.outcomeOf(l) : "";
    row.className = `line line-${l.status}${outcome ? ` oc-${outcome}` : ""}${l.prepCenter ? " dest-prep" : ""}`; // B-2196
    // B-1173 (v2.0.64): remote/buy-shots-view.js finds the line's snapshot slot by this.
    row.setAttribute("data-line-id", String(l.lineId || ""));
    // P-55: an error belongs on a line that is stopped and waiting on a
    // human, not on one that is mid-retry or already bought.
    const showError = !!l.error && ERROR_VISIBLE_STATUSES.has(l.status);
    // B-3074: a finished line is a card (V2) - the "Done" group during a run, every line once the run is over.
    const card = !!(bqV2() && self.ShopperBuyQueueDone && (item.group === "done" || RUN_OVER.has(queueStatus)) && l.status !== "buying");
    const label = RL ? RL.outcomeLabel(l, QUEUE_STATUS_LABELS, { retryLater: run && run.retryLaterLineIds }) : statusLabel(l.status);
    const head =
      `<div class="l-top"><span class="l-asin">${escapeHtml(l.asin)}</span>` +
      // P-61: a label, not the raw enum.
      `<span class="l-status">${escapeHtml(label)}</span></div>` +
      `<div class="l-title">${escapeHtml(l.title)}</div>` +
      // B-1887: what Mark as bought is doing right now (the Sheets write can be slow)
      (l.status === "confirming" && l.recordingStep
        ? `<div class="l-meta">Recording: ${escapeHtml(l.recordingStep.text)} ${l.recordingStep.startedAt ? ` (${Math.max(0, Math.round((Date.now() - l.recordingStep.startedAt) / 1000))}s)` : ""}</div>`
        : "");
    if (card) {
      // drawn below, once its buttons are made (remote/buyqueue-done-view.js)
    } else if (density === "compact") {
      // Status + title only, for scanning a long list - plus the error, if
      // this line is stopped, because a compact view that hides the one
      // thing needing attention is worse than no compact view.
      row.innerHTML = head + (showError ? `<div class="l-error">${escapeHtml(plainNote(l.error))}</div>` : "");
    } else {
      row.innerHTML =
        head +
        `<div class="l-meta">${l.boughtQty}/${l.qty} units · ${money(l.spentDollars)}` +
        // P-30: retailer was ALREADY in the payload and simply never printed.
        `${l.retailer ? ` · ${escapeHtml(l.retailer)}` : ""}` +
        `${l.multipackSize ? ` · pack of ${l.multipackSize}` : ""}` +
        `${l.prepCenter ? " · prep center" : ""}` +
        `${l.vacChip ? ` · <span class="vac-chip">${escapeHtml(l.vacChip)}</span>` : ""}` + // B-2179
        `${l.sheetRow ? ` · sheet ${escapeHtml(String(l.sheetRow))}` : ""}</div>` +
        progressBarsHtml(l, progress) +
        `${l.setForm && l.setForm.waiting ? `<div class="l-meta">${escapeHtml(l.setForm.waiting)}</div>` : ""}` + // B-2746
        `${l.orderNumber ? `<div class="l-meta">order ${escapeHtml(l.orderNumber)}</div>` : ""}` +
        syncHtml(l) +
        `${l.sourceUrl ? `<div class="l-meta"><a class="l-src" href="${escapeHtml(l.sourceUrl)}" target="_blank" rel="noopener noreferrer">source</a></div>` : ""}` +
        `${density === "extended" && l.stopReason ? `<div class="l-meta">${escapeHtml(plainNote(l.stopReason))}</div>` : ""}` +
        (showError ? `<div class="l-error">${escapeHtml(plainNote(l.error))}</div>` : "");
    }
    const actions = document.createElement("div");
    actions.className = "l-actions";
    // P-51: the retry the desktop has always offered for a failed RP/SB
    // "Ordered" write, now reachable from the phone. Same handler, same
    // params, and the same warning the desktop puts in its own tooltip.
    for (const sys of (l.sync && l.sync.systems) || []) {
      if (sys.ok) continue;
      const b = lineBtn(`Retry ${sys.label}`, "retrySync", { lineId: l.lineId, asin: l.asin, system: sys.system });
      // B-1785 (v2.0.135): a retry still running on the computer cannot be pressed again.
      if (sys.retry && sys.retry.kind === "running" && Date.now() - sys.retry.startedAt < RPSB_RETRY_STALE_MS) b.disabled = true;
      b.classList.add("l-sync-retry");
      b.title =
        `Retries the ${sys.label} "Ordered" write for this line's ${(l.sync && l.sync.qty) || 0} bought unit(s). ` +
        `If ${sys.label} recorded part of this before reporting failure, retrying could double it - check there first if a run ever looks off.`;
      actions.appendChild(b);
    }
    if (l.retryable) actions.appendChild(lineBtn("Try again", "retryLine", { lineId: l.lineId, asin: l.asin }));
    if (paused && paused.lineId && paused.lineId === l.lineId) actions.appendChild(pausedSkipBtn(l)); // B-3092
    if (l.status === "needs_confirmation") {
      // ⚠ "Bought" needs an order number, a real quantity and a real dollar
      // amount - the same three the laptop's own modal collects, and the
      // same three SHOPPER_BUY_QUEUE_MARK_BOUGHT reads (orderNumber /
      // actualQty / actualDollarAmount). Sending the tap alone would book
      // the purchase with nothing in it, and those numbers flow into
      // Spent-so-far and the Orders Placed sheet.
      //
      // A guard that cannot recover a required value must decline, not
      // guess - so this opens a small form instead of firing.
      const boughtBtn = document.createElement("button");
      boughtBtn.className = "mini-btn";
      boughtBtn.textContent = "Bought...";
      boughtBtn.addEventListener("click", () => openBoughtForm(row, l));
      actions.appendChild(boughtBtn);
      // B-2652: an outcome-unknown line's "Not bought" reads the confirmation mail first (up to a minute) - the phone says so before the command goes
      if (l.orderOutcomeUnknown) {
        const nb = document.createElement("button");
        nb.className = "mini-btn";
        nb.textContent = "Not bought";
        nb.addEventListener("click", () => { toast("Checking the confirmation mail first (up to a minute)…"); sendCommand("markNotBought", { lineId: l.lineId, asin: l.asin }); });
        actions.appendChild(nb);
      } else actions.appendChild(lineBtn("Not bought", "markNotBought", { lineId: l.lineId, asin: l.asin }));
    } else if (PHONE_MARKABLE_STATUSES.has(l.status) || (l.setForm && l.setForm.reopen)) { // B-2746: + a Bought set line a part is still short on
      // B-1038 (v2.0.51): a stopped line Zach finished by hand (the laptop's
      // "Mark as bought" - e.g. a Walmart line that placed 2 of 3 orders, or a
      // confirmation whose sheet write failed) - the same form, starting with
      // the units still to buy.
      const markBtn = document.createElement("button");
      markBtn.className = "mini-btn";
      markBtn.textContent = l.setForm && l.setForm.reopen && !PHONE_MARKABLE_STATUSES.has(l.status) ? "Add the other part..." : "Mark as bought...";
      markBtn.addEventListener("click", () => openBoughtForm(row, l));
      actions.appendChild(markBtn);
    }
    if ((l.status === "pending" || l.status === "pool") && l.retailer === "target" && ["running", "paused"].includes(queueStatus)) {
      // B-1458 (v2.0.96): its own labelled Cancel, with a confirm.
      const cb = document.createElement("button");
      cb.className = "mini-btn";
      cb.textContent = "Cancel item";
      cb.addEventListener("click", async () => {
        const lineStatusSig = () => { const now = ((lastPayload && lastPayload.lines) || []).find((x) => x.lineId === l.lineId); return now ? now.status : null; }; // B-2203
        if (await inPageConfirmStill(cb, `Cancel ${l.asin}? It will not be ordered; the rest of the run goes on.`, lineStatusSig, { drawn: l.status }, () => toast("That line changed while you were being asked - look again, then press again.", true))) sendCommand("cancelTargetItem", { lineId: l.lineId, asin: l.asin });
      });
      actions.appendChild(cb);
    } else if (l.status === "pending" || l.status === "pool") {
      actions.appendChild(lineBtn("Skip", "skipPlannedLine", { lineId: l.lineId, asin: l.asin }));
    }
    // B-772 (v2.0.9): up / down, the same move rule as the laptop's drag.
    if (item.block) {
      const move = (label, title, to, disabled) => {
        const b = lineBtn(label, "reorderLine", { block: item.block, lineIds: RL.moveLiveLine(lines, item.block, l.lineId, to) });
        b.classList.add("l-move");
        b.title = title;
        b.setAttribute("aria-label", title);
        b.disabled = !!disabled;
        actions.appendChild(b);
      };
      move("\u2191", "Move up one place", item.index - 1, item.index === 0);
      move("\u2193", "Move down one place", item.index + 1, item.index >= item.n - 1);
    }
    // P-29: the line actually being worked could not be skipped from the
    // phone at all - only planned ones. `skipLine` was in the whitelist
    // the whole time with nothing wired to it.
    // ⚠ "buying" is the real in-flight line status - confirmed against the
    // set actually compared in background.js/popup.js (buying, pending,
    // pool, failed, needs_approval, needs_cap_approval, needs_confirmation,
    // out_of_stock, skipped_by_user). An invented "in_progress" would have
    // meant a button that never appears - the silent-failure shape again.
    if (l.status === "buying") {
      actions.appendChild(lineBtn("Skip this line", "skipLine", { lineId: l.lineId, asin: l.asin }));
    }
    // P-29: fixing a missing Source Database URL needed the laptop, which
    // is precisely the thing he does not have when he is out.
    if (!l.sourceUrl) {
      const addSrc = document.createElement("button");
      addSrc.className = "mini-btn";
      addSrc.textContent = "Add source URL";
      addSrc.addEventListener("click", () => openSourceUrlForm(row, l));
      actions.appendChild(addSrc);
      // B-2049 (v2.0.158): the laptop doubted the last link - say why; "Use it anyway" sends that same link with override.
      if (l.addUrlDoubt && l.addUrlDoubt.url) {
        row.appendChild(Object.assign(document.createElement("div"), { className: "l-error", textContent: l.addUrlDoubt.why }));
        actions.appendChild(lineBtn("Use it anyway", "addSourceUrl", { lineId: l.lineId, asin: l.asin, url: l.addUrlDoubt.url, override: true }));
      }
    }
    if (card) {
      self.ShopperBuyQueueDone.arrange(row, l, {
        outcome, label, actions, openRows: bqV2().openRows,
        syncHtml: syncHtml(l),
        error: showError ? plainNote(l.error) : "",
        stopReason: density === "extended" && l.stopReason ? plainNote(l.stopReason) : "",
        recording: l.status === "confirming" && l.recordingStep ? `Recording: ${l.recordingStep.text}` : "",
      });
    } else if (actions.children.length) row.appendChild(actions);
    els.lines.appendChild(row);
  }
}

// The three fields SHOPPER_BUY_QUEUE_MARK_BOUGHT actually needs. Rendered
// inline under the line rather than as a modal - one hand, one thumb.
// B-1038 (v2.0.51): stopped lines that get "Mark as bought..." (the laptop
// shows it on every run line not already bought; a line still buying or not
// started yet is left to the laptop, which stops it first).
const PHONE_MARKABLE_STATUSES = new Set(["failed", "partial", "skipped_by_user", "out_of_stock", "not_attempted", "skipped_no_url", "needs_approval", "needs_cap_approval", "set_part_bought"]); // B-2746: + set_part_bought
// B-1038 (v2.0.51): it starts with the same numbers and title as the laptop's
// Mark as bought form (B-1025) - the units still to buy and a pro-rata amount
// when earlier orders exist (remote/mark-bought-lib.js = lib/mark-bought-prior.js).
function boughtFormStart(l) {
  const MBL = self.ShopperMarkBought || null;
  const d = MBL ? MBL.markBoughtDefaults(l) : null;
  const qty = d && Number(d.qty) > 0 ? Number(d.qty) : Number(l.qty) || 1;
  const amount = d ? d.amount : l.expectedCost;
  return {
    qty,
    amount: amount != null && Number.isFinite(Number(amount)) && Number(amount) > 0 ? Number(amount).toFixed(2) : "",
    title: MBL ? MBL.markBoughtTitle(l, d) : `Mark ${l.asin} as Bought`,
  };
}
function openBoughtForm(row, l) {
  if (row.querySelector(".bought-form")) return;
  const start = boughtFormStart(l);
  // B-2746: a SET line records one part - which part, its pieces, the set math under it (l.setForm comes from the laptop).
  const setView = l.setForm && Array.isArray(l.setForm.parts) && l.setForm.parts.length >= 2 ? l.setForm : null;
  const MBL = self.ShopperMarkBought || null;
  let setK = setView ? Number(setView.prePick) || 1 : 0;
  // a line marked bought WHOLE before parts were tracked: which part that mark was (pre-picked: the store Shopper can't buy)
  let wholeK = setView && setView.legacy && setView.carried > 0 ? Number(setView.wholePick) || setView.parts[setView.parts.length - 1].k : 0;
  const partShort = (k) => { const p = setView && setView.parts.find((x) => x.k === k); return p ? Math.max(0, setView.target - p.bought - (wholeK && p.k === wholeK ? setView.carried : 0)) * p.pieces : 0; };
  const form = document.createElement("div");
  form.className = "bought-form";
  form.innerHTML =
    `<div class="bf-title">${escapeHtml(start.title)}</div>` +
    (setView
      ? `<div class="bf-set" role="radiogroup" aria-label="Which part of the set">` +
        (wholeK ? `<label class="bf-set-whole">The earlier mark of ${setView.carried} was <select class="bf-whole">${setView.parts.map((p) => `<option value="${p.k}"${p.k === wholeK ? " selected" : ""}>${escapeHtml(MBL && MBL.partWord ? MBL.partWord(p) : `part ${p.k}`)}</option>`).join("")}</select></label>` : "") +
        `<div class="bf-set-q">Which part did you buy?</div>` +
        setView.parts.map((p) => `<label class="bf-set-choice"><input type="radio" name="bf-set-${escapeHtml(l.lineId)}" value="${p.k}"${p.k === setK ? " checked" : ""} /><span>${escapeHtml(MBL && MBL.partWord ? MBL.partWord(p).replace(/^part/, "Part") : `Part ${p.k}`)}<small>${p.pieces} piece(s) per set - ${p.bought} set(s)' worth on file</small></span></label>`).join("") +
        `</div>`
      : "") +
    `<input class="bf-order" placeholder="Order number" />` +
    `<input class="bf-qty" type="number" min="1" placeholder="${setView ? "Pieces" : "Qty"}" value="${setView ? partShort(setK) || "" : start.qty}" />` +
    `<input class="bf-amt" type="number" min="0" step="0.01" placeholder="Total $" value="${setView ? "" : start.amount}" />` +
    (setView ? `<ul class="bf-set-math" aria-live="polite"></ul>` : "");
  const drawSetMath = () => {
    if (!setView || !MBL || !MBL.setPartMath) return;
    const m = MBL.setPartMath(setView, setK, Number(form.querySelector(".bf-qty").value) || 0, wholeK || null);
    form.querySelector(".bf-set-math").innerHTML = m.lines.map((t) => `<li>${escapeHtml(t)}</li>`).join("");
  };
  if (setView) {
    for (const r of form.querySelectorAll(".bf-set-choice input")) {
      r.addEventListener("change", () => {
        setK = Number(r.value);
        const q = form.querySelector(".bf-qty");
        if (q.dataset.typed !== "1") q.value = partShort(setK) || "";
        drawSetMath();
      });
    }
    form.querySelector(".bf-qty").addEventListener("input", (e) => { e.target.dataset.typed = "1"; drawSetMath(); });
    const wsel = form.querySelector(".bf-whole");
    if (wsel) wsel.addEventListener("change", () => { wholeK = Number(wsel.value); const q = form.querySelector(".bf-qty"); if (q.dataset.typed !== "1") q.value = partShort(setK) || ""; drawSetMath(); });
    drawSetMath();
  }
  const confirm = document.createElement("button");
  confirm.className = "primary-btn mini-btn";
  confirm.textContent = "Confirm bought";
  confirm.addEventListener("click", () => {
    const qty = Number(form.querySelector(".bf-qty").value);
    const amt = Number(form.querySelector(".bf-amt").value);
    if (!(qty > 0) || !(amt >= 0) || Number.isNaN(amt) || (setView && form.querySelector(".bf-amt").value === "")) {
      toast("Quantity and total are required - they go straight into your spend totals.", true);
      return;
    }
    sendCommand("markBought", {
      lineId: l.lineId,
      asin: l.asin,
      orderNumber: form.querySelector(".bf-order").value.trim(),
      actualQty: qty,
      actualDollarAmount: amt,
      ...(setView ? { setPartK: setK } : {}), // B-2746: which part (actualQty = that part's pieces)
      ...(setView && wholeK ? { setWholeK: wholeK } : {}), // B-2746: which part an earlier whole mark was
    });
    form.remove();
  });
  const cancel = document.createElement("button");
  cancel.className = "mini-btn";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => form.remove());
  form.append(confirm, cancel);
  row.appendChild(form);
}

// P-29. `addSourceUrl` needs a URL, so it opens a field rather than
// firing - same principle as the Bought form: a command that cannot
// recover a required value must ask, not guess.
function openSourceUrlForm(row, l) {
  if (row.querySelector(".src-form")) return;
  const form = document.createElement("div");
  form.className = "bought-form src-form";
  form.innerHTML = `<input class="sf-url" type="url" inputmode="url" placeholder="https://business.walmart.com/ip/..." /><div class="l-meta">Sets (2+ listings) are entered on the laptop.</div>`; // B-1712
  const save = document.createElement("button");
  save.className = "primary-btn mini-btn";
  save.textContent = "Save URL";
  save.addEventListener("click", () => {
    const url = form.querySelector(".sf-url").value.trim();
    if (!/^https?:\/\//i.test(url)) {
      toast("That needs to be a full http(s) URL.", true);
      return;
    }
    // ⚠ The handler reads `msg.url`, NOT `msg.sourceUrl` - checked against
    // SHOPPER_BUY_QUEUE_ADD_SOURCE_URL rather than assumed. This very
    // build's first draft wrote sourceUrl and would have shipped a fourth
    // dead button.
    sendCommand("addSourceUrl", { lineId: l.lineId, asin: l.asin, url });
    form.remove();
  });
  const cancel = document.createElement("button");
  cancel.className = "mini-btn";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => form.remove());
  form.append(save, cancel);
  row.appendChild(form);
}

function lineBtn(label, name, payload) {
  const b = document.createElement("button");
  b.className = "mini-btn";
  b.textContent = label;
  // B-3076: Skip and Try again stay busy until the run shows it
  const follow = name === "skipLine" || name === "retryLine" || name === "skipPlannedLine";
  const opts = follow ? { press: { at: "line", role: name === "retryLine" ? "" : "skip" } } : undefined;
  if (follow) { b.dataset.press = `${name}:${(payload && payload.lineId) || ""}`; if (name !== "retryLine") b.dataset.pressRole = "skip"; }
  b.addEventListener("click", () => sendCommand(name, payload, opts));
  return b;
}

// B-3092: Skip on the line the pause is about - the same press as the run row's Skip.
function pausedSkipBtn(l) {
  const b = document.createElement("button");
  b.className = "mini-btn";
  b.textContent = "Skip";
  b.dataset.press = "resume";
  b.dataset.pressRole = "skip";
  b.addEventListener("click", () => {
    const q = failedPause(lastPayload);
    if (!q || q.lineId !== l.lineId) return toast("The run is no longer paused on this line.", true);
    sendCommand("resume", { lineId: l.lineId, asin: l.asin }, { press: { at: "line", role: "skip", ask: askNow() } });
  });
  return b;
}

// ------------------------------------------------- P-37: optimistic UI
//
// Even at the new cadence a tap costs a couple of seconds before the
// laptop's own state comes back, and a button that looks inert for two
// seconds gets pressed twice. So a buylist decision is applied to the
// local copy of the payload IMMEDIATELY and re-rendered, then overwritten
// by the real payload when it arrives.
//
// ⚠ This is a DISPLAY guess, never a decision. The laptop remains the
// only thing that decides anything: the guess is unconditionally replaced
// by the next published state, and if the command is refused, P-28's
// outcome poll toasts the reason and the next payload puts the row back
// the way it really is. Nothing here writes to the relay and nothing here
// can approve a line the laptop did not approve.
const OPTIMISTIC_DECISION = {
  approve: "approved",
  unapprove: null,
  block: "blocked",
  push: "pushed",
  // promote moves SECTION, not decision - left alone deliberately rather
  // than guessed at, since guessing the wrong field is this feature's
  // most repeated mistake.
};

// B-1080 (v2.0.55): `before` runs first (the More sheet closes BEFORE
// buylistAction re-draws the list, so the re-drawn card does not re-open it).
function optBtn(label, asin, action, before) {
  const b = document.createElement("button");
  b.className = "mini-btn";
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", () => { if (before) before(); buylistAction(asin, action); });
  return b;
}

// B-2739: Approve is instant and stays put. The tap paints at once and registers a pending entry (remote/pending-lines.js) that keeps the
// guess on top of every device_state published before the computer ran the tap, until the computer's own state agrees. A tap that does not
// take is said on the card's own words (buylistOutcome / sweepPendingLines below).
const BL_VERB = { approve: "approve", unapprove: "unapprove", conditional: "set the quantity of", block: "block", push: "push", promote: "promote" };
const BL_PAST = { approve: "approved", unapprove: "unapproved", conditional: "changed", block: "blocked", push: "pushed", promote: "promoted" };
function blShort(title, asin) {
  const t = String(title || "").replace(/\s+/g, " ").trim() || String(asin || "");
  return t.length > 40 ? t.slice(0, 39).trimEnd() + "\u2026" : t;
}
function mainComputerName() {
  const main = phoneComputerRows.find((v) => String(v.id) === String(deviceId)) || phoneComputerRows.find((v) => v.role !== "viewer" && v.payout !== true);
  return String((main && main.name) || "").trim() || "The main computer";
}
// Put the card back to what the computer last said (the guess is taken off), then read the real state at once.
function unpaintLine(e) {
  const item = lastPayload && lastPayload.buylist && Array.isArray(lastPayload.buylist.items) ? lastPayload.buylist.items.find((x) => x.asin === e.asin) : null;
  if (item) {
    if (e.real) { item.decision = e.real.decision; item.conditional = e.real.conditional; item.qty = e.real.qty; }
    delete item.pendingLocal;
    if (!isBeingEdited(els.buylistItems)) renderBuylist(lastPayload.buylist);
  }
  readFresh(false);
  poll().catch(() => {});
}
function buylistOutcome(row, pending) {
  const PL = globalThis.ShopperPendingLines;
  const L = pending.line || {};
  const ctx = { now: Date.now(), deviceId };
  if (row.status === "done") {
    // B-2740 (C): the computer's own answer carries the line - paint it now (before any new device_state), and the tap's entry stops guessing
    const line = row.result && typeof row.result === "object" ? row.result.line : null;
    if (line && typeof line === "object" && line.asin && PL && PL.confirm(row.id, line, ctx)) { paintAnswerLine(line); return; }
    const r = PL ? PL.settle(row.id, "done", null, ctx) : null;
    if (r && r.kind === "cleared" && r.entry.decision !== undefined) { // it ran on the OTHER computer: this card goes back to what this phone's own computer says
      unpaintLine(r.entry);
      const other = phoneComputerRows.find((v) => String(v.id) === String(r.entry.target));
      const short = blShort(r.entry.title, r.entry.asin);
      toast(`${BL_PAST[r.entry.action] ? BL_PAST[r.entry.action].charAt(0).toUpperCase() + BL_PAST[r.entry.action].slice(1) : "Done"} ${short} on ${(other && other.name) || "the other computer"} - shows here when ${mainComputerName()} is back`);
    }
    return;
  }
  const r = PL ? PL.settle(row.id, row.status, row.reason, ctx) : null;
  if (r) unpaintLine(r.entry);
  const verb = BL_VERB[L.action] || "change";
  toast(`Didn't take: ${verb.charAt(0).toUpperCase() + verb.slice(1)} ${blShort(L.title, L.asin)} - ${String(row.reason || (row.status === "cancelled" ? "it was cancelled" : "no reason given")).slice(0, 200)}`, true);
}
// B-2740 (C): write the computer's answer for one line into the shown list and redraw (no dot: this is no longer a guess).
function paintAnswerLine(line) {
  const items = lastPayload && lastPayload.buylist && Array.isArray(lastPayload.buylist.items) ? lastPayload.buylist.items : null;
  const item = items ? items.find((x) => x.asin === line.asin) : null;
  if (!item) return;
  item.decision = line.decision == null ? null : line.decision;
  item.conditional = !!line.conditional;
  if (line.qty != null && Number.isFinite(Number(line.qty))) item.qty = Number(line.qty);
  delete item.pendingLocal;
  if (!isBeingEdited(els.buylistItems)) renderBuylist(lastPayload.buylist);
}
// B-2739 review: 60 s without an answer. The row may STILL run later (up to the command's max age), so "not approved" is only said when the tap was
// taken back (atomic pending -> cancelled, the same call Manual Print uses). A command the computer already claimed ("running") is slow, not silent:
// it keeps waiting. Anything else is left to the outcome poll.
async function resolveSilentTap(e) {
  const PL = globalThis.ShopperPendingLines;
  try {
    if (!e.cmdId) { e.checking = false; e.at = Date.now(); return; } // the send has not come back yet: look again in 60 s
    const took = await cancelPending(e.cmdId, "the phone gave up waiting (nothing answered in 60 s)");
    if (PL.get(e.asin) !== e) return;
    if (took) {
      PL.clear(e.asin);
      inFlight.delete(e.cmdId); // no second "no response" toast at the 5-minute timeout for this tap
      settleWaiter(e.cmdId, "cancelled");
      renderInFlight();
      unpaintLine(e);
      const short = blShort(e.title, e.asin);
      toast(mainQuiet() ? offlineWords(`${short} not ${BL_PAST[e.action] || "changed"}.`) : `${mainComputerName()} didn't answer - ${short} not ${BL_PAST[e.action] || "changed"}.`, true);
      return;
    }
    const row = await readCommand(e.cmdId);
    if (PL.get(e.asin) !== e) return;
    e.checking = false;
    if (row && row.status && row.status !== "pending" && row.status !== "running") {
      // the computer DID answer (the outcome poll never saw it - e.g. the tap was already dropped from inFlight): settle it exactly as the poll would
      inFlight.delete(e.cmdId);
      settleWaiter(e.cmdId, row.status);
      renderInFlight();
      buylistOutcome({ ...row, id: e.cmdId }, { name: "buylistAction", line: { asin: e.asin, action: e.action, title: e.title } });
      return;
    }
    // slow (running), still pending, or the row could not be read (offline): look again later, never every poll. A row that cannot be read backs off 30 s, 60 s ... 4 min on top of the 60 s.
    if (row && row.status === "running") e.at = Date.now();
    else { e.misses = (e.misses || 0) + 1; e.at = Date.now() + Math.min(240000, 30000 * Math.pow(2, e.misses - 1)); }
  } catch (err) {
    e.checking = false;
    e.misses = (e.misses || 0) + 1;
    e.at = Date.now() + Math.min(240000, 30000 * Math.pow(2, e.misses - 1));
  }
}
function sweepPendingLines() {
  const PL = globalThis.ShopperPendingLines;
  if (!PL) return;
  for (const e of PL.flagSweep(Date.now())) {
    untickFlag(e);
    if (e.doneAt) toast(`Didn't take on the computer: ${BL_FLAG[e.field].name} on ${blShort(e.title, e.asin)}. Tap it again.`, true); // unanswered = the "no response" toast already said it
  }
  if (!PL.size()) return;
  for (const ev of PL.sweep(Date.now())) {
    const e = ev.entry;
    if (ev.kind === "silent") { resolveSilentTap(e); continue; }
    unpaintLine(e);
    const short = blShort(e.title, e.asin);
    toast(`Didn't take on the computer: ${BL_VERB[e.action] || "change"} ${short}. Press it again.`, true);
  }
}

async function buylistAction(asin, action, extra = {}) {
  if ((action === "approve" || action === "conditional") && self.ShopperAsinTroubleView && !(await self.ShopperAsinTroubleView.confirm(asin, lastPayload))) return; // B-2871: a red line asks twice ("Restock anyway")
  const PL = globalThis.ShopperPendingLines;
  let entry = null;
  let title = "";
  if (lastPayload && lastPayload.buylist && Array.isArray(lastPayload.buylist.items)) {
    const item = lastPayload.buylist.items.find((x) => x.asin === asin);
    if (item) {
      title = item.title || "";
      const before = { decision: item.decision, conditional: item.conditional, qty: item.qty };
      const has = Object.prototype.hasOwnProperty.call(OPTIMISTIC_DECISION, action);
      if (has) {
        item.decision = OPTIMISTIC_DECISION[action];
        item.conditional = false;
      }
      if (action === "conditional" && typeof extra.qty === "number") {
        item.decision = "approved";
        item.conditional = true;
        item.qty = extra.qty;
      }
      item.pendingLocal = true;
      if (PL) { // promote moves SECTION, not decision: no guess to keep (decision undefined) - the entry only follows the answer
        const guessed = has || (action === "conditional" && typeof extra.qty === "number");
        entry = PL.add(asin, { action, decision: guessed ? item.decision : undefined, conditional: item.conditional, qty: action === "conditional" ? extra.qty : undefined, at: Date.now(), before, title });
        if (!guessed) delete item.pendingLocal;
      }
      pressPaint(item);
    }
  }
  const target = commandTarget("buylistAction", { asin, action, ...extra });
  const id = await sendCommand("buylistAction", { asin, action, ...extra });
  if (!id) { // not sent: take the guess back off and say which line
    if (entry && PL && PL.get(asin) === entry) { PL.clear(asin); unpaintLine(entry); }
    toast(`Couldn't ${BL_VERB[action] || "change"} ${blShort(title, asin)} \u2014 not sent. Try again.`, true);
    return;
  }
  if (entry && PL) PL.bind(entry, id, target);
  const f = inFlight.get(id);
  if (f) f.line = { asin, action, title };
  waitFast(); // B-2740: its answer is read every second for the next 30 s
}

// P-49 (2026-09-09): "we need to be able to see and change that" (Prep
// Center). Same optimistic-update shape as buylistAction() above, but its
// own command - SHOPPER_BUYLIST_SET_PREP_CENTER is a dedicated message,
// not a SHOPPER_BUYLIST_ACTION case (see remote-protocol.js's comment on
// why: it doesn't touch budget allocation, just where the line ships).
// B-2985: the tick stays as tapped until the computer's own state agrees (remote/pending-lines.js), the way Approve does.
const BL_FLAG = { prepCenter: { cmd: "buylistSetPrepCenter", key: "prepCenter", name: "Prep Center" }, hazmat: { cmd: "hazmatSet", key: "on", name: "Hazmat" } };
const blFlagItem = (asin) => ((lastPayload && lastPayload.buylist && lastPayload.buylist.items) || []).find((x) => x.asin === asin) || null;
function untickFlag(e) {
  const item = blFlagItem(e.asin);
  if (item) item[e.field] = e.before;
  const box = els.buylistItems.querySelector(`.line[data-asin="${CSS.escape(e.asin)}"] ${e.field === "hazmat" ? ".bl-sheet-moves .pc-toggle" : ".bl-pc-toggle"} input`);
  if (box) { box.checked = !!e.before; box.parentElement.classList.toggle("is-on", box.checked); } // the browser ticked it itself: nothing else may differ for a redraw
  redrawBuylistSoon();
  readFresh(false);
}
async function buylistSetFlag(asin, field, value) {
  const PL = globalThis.ShopperPendingLines, F = BL_FLAG[field], item = blFlagItem(asin);
  const e = PL ? PL.flag(asin, field, { value, before: item ? item[field] : !value, title: item && item.title, at: Date.now() }) : null;
  if (item) { item[field] = value; redrawBuylistSoon(); }
  const payload = { asin, [F.key]: value };
  const target = commandTarget(F.cmd, payload);
  const id = await sendCommand(F.cmd, payload);
  if (!e) return;
  if (!id) { if (PL.flagDrop(e)) untickFlag(e); return; } // sendCommand said why
  PL.flagBind(e, id, target);
  const f = inFlight.get(id);
  if (f) f.line = { asin, action: field, title: item ? item.title : "" };
}
const buylistSetPrepCenter = (asin, on) => buylistSetFlag(asin, "prepCenter", on);
const buylistSetHazmat = (asin, on) => buylistSetFlag(asin, "hazmat", on); // B-2435
function flagOutcome(row, pending) {
  const PL = globalThis.ShopperPendingLines;
  const e = PL ? PL.flagSettle(row.id, row.status, { now: Date.now(), deviceId }) : null;
  if (row.status === "done") return;
  if (e) untickFlag(e);
  const L = pending.line || {};
  toast(`Didn't take: ${(BL_FLAG[L.action] || { name: "the tick" }).name} on ${blShort(L.title, L.asin)} - ${String(row.reason || "no reason given").slice(0, 200)}`, true);
}

// ⚠ The prompt renderer relays an answer. It never picks one, never
// pre-selects a destructive default, and never times anything out - the
// filler prompt's own 5-minute clock lives in the laptop's buy loop.
function renderPrompt(prompt) {
  // B-2892: the question kept over a restart closes at the end of its buying day (the same rule as the laptop's card, remote/run-lib.js)
  if (prompt && prompt.kind === "cutQuestion" && prompt.cutQuestion) {
    const RL = self.ShopperRunLib || null;
    const live = RL && RL.cutQuestionLive ? RL.cutQuestionLive({ kind: "cutQuestion", at: prompt.cutQuestion.at, until: prompt.cutQuestion.until }, Date.now()) : !(Number(prompt.cutQuestion.until) > 0) || Date.now() < Number(prompt.cutQuestion.until);
    if (!live) prompt = null;
  }
  if (!prompt) { els.promptCard.hidden = true; return; }
  // B-1137 (v2.0.60): the pack-rank editor stays as Zach left it while the same question is open.
  if (prompt.packRank && window.ShopperPackRankPhone && window.ShopperPackRankPhone.isOpen(els.promptFields, prompt.packRank)) return;
  // B-2395: the 20 s redraw must not wipe a half-typed Amazon order number / total (same question still open).
  if (prompt.amazonAssist && els.promptFields.dataset && els.promptFields.dataset.azaAskedAt === String(prompt.amazonAssist.askedAt)) {
    const typing = ["pAzaOrder", "pAzaTotal"].map((id) => document.getElementById(id)).filter(Boolean);
    if (typing.some((i) => i === document.activeElement || i.value)) return;
  }
  els.promptCard.hidden = false;
  els.promptTitle.textContent = prompt.title;
  // P-63 (v2.98): the reason gets its own emphasized line and the long
  // boilerplate goes behind "Details". Zach's own paused-run screenshot had
  // a paragraph of explanation at exactly the same visual weight as the
  // Resume / Retry / Abort buttons under it, so both were easy to skim past
  // on a phone. Nothing about detectPausePrompt() changes - this is purely
  // how the same text is laid out.
  const detail = prompt.detail || "";
  const reason = prompt.reason || shortReason(detail); // B-3092: the computer's own sentence first
  els.promptReason.textContent = reason;
  els.promptReason.hidden = !reason;
  // B-1557 (v2.0.114): the second look's own line (a buy-failure pause only).
  if (els.promptSecondLook) {
    els.promptSecondLook.textContent = prompt.secondLook || "";
    els.promptSecondLook.hidden = !prompt.secondLook;
  }
  els.promptDetail.textContent = detail;
  // No point offering "Details" when the details are just the reason again.
  els.promptDetails.hidden = !detail || detail === reason;
  els.promptDetails.open = false;
  els.promptExpiry.hidden = !prompt.expiresAt;
  if (prompt.expiresAt) {
    const secs = Math.max(0, Math.round((Date.parse(prompt.expiresAt) - Date.now()) / 1000));
    els.promptExpiry.textContent = `This one expires on its own in about ${secs}s - after that the line moves to the end of the queue.`;
  }
  els.promptFields.innerHTML = "";
  if (els.promptFields.dataset) delete els.promptFields.dataset.packRankAsk;
  if (els.promptFields.dataset) delete els.promptFields.dataset.azaAskedAt;
  els.promptActions.innerHTML = "";

  const field = (id, label, attrs = {}) => {
    const wrap = document.createElement("label");
    wrap.className = "p-field";
    const span = document.createElement("span");
    span.textContent = label;
    const input = document.createElement("input");
    input.id = id;
    Object.assign(input, attrs);
    wrap.append(span, input);
    els.promptFields.appendChild(wrap);
    return input;
  };

  // B-2653: an order-approval answer names the question it was drawn for (its askedAt) - the laptop refuses it for the line's next question.
  let getPayload = () => ({ asin: prompt.asin, lineId: prompt.lineId, ...(prompt.kind === "orderApproval" && Number(prompt.askedAt) > 0 ? { qAskedAt: prompt.askedAt } : {}) });
  // B-2892: an answer names the stopped run and the question it answers - nothing else (the laptop refuses any other question's answer)
  if (prompt.kind === "cutQuestion" && prompt.cutQuestion) getPayload = () => ({ queueId: prompt.cutQuestion.queueId, at: prompt.cutQuestion.at });
  let azaIn = null; // B-2395: the Amazon order-number box (set below when this is an Amazon question)
  let azaTotalIn = null; // B-2395: the optional "Total paid" box
  let azaErr = null; // B-2395: the box's error line

  if (prompt.kind === "sourceUrl") {
    const url = field("pUrl", "Source URL", { type: "url", placeholder: "https://business.walmart.com/ip/..." });
    const ipu = field("pIpu", "Pieces per Amazon unit", { type: "number", min: "1", value: "1" });
    // B-1712 (v2.0.128): a set is entered on the laptop only.
    els.promptFields.appendChild(Object.assign(document.createElement("div"), { className: "l-meta", textContent: "A set of 2+ listings is entered on the laptop (Buy Queue - Set form), not here." }));
    getPayload = () => ({ asin: prompt.asin, lineId: prompt.lineId, url: url.value.trim(), itemsPerUnit: Number(ipu.value) || 1 });
    // B-2045 (v2.0.155): the laptop doubted the last link - say why, put it back in the box, and offer "Use it anyway" (that link only).
    if (prompt.doubt) {
      els.promptFields.insertBefore(Object.assign(document.createElement("p"), { className: "prp-doubt", textContent: prompt.doubt }), els.promptFields.firstChild);
      if (prompt.doubtUrl) url.value = prompt.doubtUrl;
      if (prompt.doubtIpu) ipu.value = String(prompt.doubtIpu);
      const anyway = document.createElement("button");
      anyway.className = "secondary-btn";
      anyway.textContent = "Use it anyway";
      anyway.addEventListener("click", () => sendCommand("submitSourceUrl", { ...getPayload(), override: true }));
      els.promptActions.appendChild(anyway);
    }
  } else if (prompt.kind === "filler") {
    const fa = field("pFillerAsin", "Filler ASIN (optional)", { type: "text" });
    const fq = field("pFillerQty", "Qty", { type: "number", min: "1", value: "1" });
    const fu = field("pFillerUrl", "One-off Target URL", { type: "url", placeholder: "https://www.target.com/p/..." });
    // ⚠ The handler's `asin` here is the FILLER item's ASIN, not the paused
    // line's - sending the line's ASIN would pad the cart with another unit
    // of the thing being bought. Parameter names read out of background.js:
    // asin / qty / sourceUrl.
    getPayload = () => ({ asin: fa.value.trim(), qty: Number(fq.value) || 1, sourceUrl: fu.value.trim() });
  } else if (prompt.kind === "multipack") {
    const size = field("pPack", "Units per Walmart pack", { type: "number", min: "1", value: String(prompt.detectedSize || 1) });
    // ⚠ `confirmedSize` - the handler's own parameter name, read out of
    // background.js. A near-miss here (`size`) is a button that appears to
    // work and silently confirms nothing.
    getPayload = () => ({ asin: prompt.asin, lineId: prompt.lineId, confirmedSize: Number(size.value) || 1 });
  }

  // B-3143: what "That's the right item" would accept, in Walmart's own words
  if (prompt.rightItem) {
    const r = prompt.rightItem;
    els.promptFields.appendChild(Object.assign(document.createElement("div"), { className: "p-right-item", textContent: `Walmart's item in the cart: ${r.title || "(no title read)"} (item ${r.itemId}). Press "That's the right item" only if this is the product you want.` }));
  }

  // B-2395: an Amazon line Zach buys himself - open the product, type the order number (and, if he likes, what he paid) and "I bought it" books it.
  if (prompt.amazonAssist) {
    const aza = prompt.amazonAssist;
    if (els.promptFields.dataset) els.promptFields.dataset.azaAskedAt = String(aza.askedAt);
    if (aza.url) {
      const open = document.createElement("a");
      open.className = "primary-btn prp-aza-open";
      open.href = aza.url;
      open.target = "_blank";
      open.rel = "noopener";
      open.textContent = "Open on Amazon" + (aza.qty ? " - buy " + aza.qty : "");
      els.promptFields.appendChild(open);
    }
    azaIn = field("pAzaOrder", "Amazon order number", { type: "text", inputMode: "numeric", autocomplete: "off", placeholder: "112-1234567-1234567" });
    azaTotalIn = field("pAzaTotal", "Total paid (optional)", { type: "text", inputMode: "decimal", autocomplete: "off", placeholder: "48.17 - blank books $0.00" });
    azaErr = Object.assign(document.createElement("div"), { className: "l-meta prp-doubt" });
    azaErr.setAttribute("role", "alert");
    els.promptFields.appendChild(azaErr);
  }

  // B-1137 (v2.0.60): the Walmart pack rank - its editor (remote/pack-rank-view.js);
  // Save sends approveOrder with choice = the rank as JSON.
  if (prompt.packRank) {
    // Skip / Save name THIS rank question - the laptop refuses them for any other (review fix 1).
    getPayload = () => ({ asin: prompt.asin, lineId: prompt.lineId, rankAskedAt: prompt.packRank.askedAt });
  }
  if (prompt.packRank && window.ShopperPackRankPhone) {
    window.ShopperPackRankPhone.render(els.promptFields, prompt.packRank, (choice) => sendCommand("approveOrder", { ...getPayload(), approved: true, choice }));
  }

  // B-911 (v2.0.34): the pack choice (B-906) - one button per pack option, as
  // on the laptop's Buy Queue; each sends approveOrder with choice = the
  // option id. An option that cannot be bought is shown disabled.
  // B-3076: what a pressed answer tells the bar: the question it answers, and the button's own words
  const answerPress = (word) => ({ at: "prompt", word, role: /^skip/i.test(word) ? "skip" : "", ask: self.ShopperRunPress ? self.ShopperRunPress.askId(prompt) : "" });
  for (const c of Array.isArray(prompt.choices) ? prompt.choices : []) {
    const b = document.createElement("button");
    b.className = c.recommended ? "primary-btn" : "secondary-btn";
    b.textContent = c.label;
    b.disabled = c.enabled !== true;
    b.dataset.press = `approveOrder:${c.id || ""}`;
    b.addEventListener("click", () => sendCommand("approveOrder", { ...getPayload(), approved: true, choice: c.id }, { press: answerPress(c.label) }));
    els.promptActions.appendChild(b);
  }

  for (const name of prompt.answers || []) {
    const b = document.createElement("button");
    const destructive = name === "abort" || name === "skipSourceUrl" || name === "fillerSkip" || name === "multipackCancel" || name === "declineOrder" || name === "skipLine" || name === "cutSkip" || name === "cutAbort";
    b.className = destructive ? "secondary-btn" : "primary-btn";
    // B-774 (v2.0.9): a prompt may name its own answers ("Resume anyway",
    // "Skip failed buy") - the same words the laptop's buttons use.
    b.textContent = (prompt.labels && prompt.labels[name]) || ANSWER_LABELS[name] || name;
    // B-777 (v2.0.9): "Place order" sends approved: true (the laptop's own answer).
    if (name === "amazonAssistBooked" && azaIn) {
      b.dataset.press = name;
      // B-2395: the number is checked here (the same 3-7-7 rule as the laptop), a typed total must be dollars and cents, then Zach confirms - and only then is it sent.
      b.addEventListener("click", async () => {
        const N = window.ShopperAmazonOrderNumber;
        const say = (t) => { if (azaErr) azaErr.textContent = t || ""; };
        say("");
        if (!N) { say("The order-number check did not load - reload the page, then press again."); return; }
        const num = N.normalize(azaIn.value);
        if (!num) { say("That is not an Amazon order number - it looks like 112-1234567-1234567."); return; }
        const tot = N.checkTotal(azaTotalIn ? azaTotalIn.value : "", prompt.amazonAssist.capDollars);
        if (!tot.ok) { say(tot.reason); return; }
        const costWords = tot.total != null ? " for $" + tot.total.toFixed(2) : " at the checkout total the laptop read, or $0.00 if it did not read one (fix the cost on All Orders)";
        if (!(await inPageConfirm(b, "Book Amazon order " + num + " for " + prompt.asin + costWords + "? Shopper writes it to All Orders, the ledger and RP/SB. Only if you placed it on the ZN Holdings business account.", { yes: "Book it" }))) return;
        b.disabled = true;
        await sendCommand("amazonAssistBooked", { asin: prompt.asin, lineId: prompt.lineId, choice: num, azaAskedAt: prompt.amazonAssist.askedAt, ...(tot.total != null ? { total: tot.total.toFixed(2) } : {}) }, { press: answerPress(b.textContent) });
        b.disabled = false;
      });
    } else {
      const words = b.textContent;
      b.dataset.press = self.ShopperRunPress ? self.ShopperRunPress.keyOf(name, { lineId: prompt.lineId }) : name;
      if (/^skip/i.test(words)) b.dataset.pressRole = "skip";
      // B-3143: "That's the right item" names the item this card showed - the computer refuses any other
      const extra = name === "approveOrder" ? { approved: true } : name === "rightItem" && prompt.rightItem ? { itemId: prompt.rightItem.itemId } : {};
      b.addEventListener("click", () => sendCommand(name, { ...getPayload(), ...extra }, { press: answerPress(words) }));
    }
    els.promptActions.appendChild(b);
  }
}

// The one short sentence worth reading first. A pause detail is usually a
// long sentence with the actual cause quoted inside it ("Target cart purity
// check failed..."); when there is no quote, the first sentence is the
// closest thing to a headline. Falls back to a hard truncation rather than
// showing a paragraph in the emphasized slot.
function shortReason(detail) {
  if (!detail) return "";
  const quoted = detail.match(/["“]([^"”]{4,200})["”]/);
  if (quoted) return quoted[1];
  const firstSentence = (detail.match(/^[^.!?]*[.!?]/) || [])[0];
  if (firstSentence && firstSentence.trim().length <= 160) return firstSentence.trim();
  return detail.length > 160 ? `${detail.slice(0, 157)}...` : detail;
}

const ANSWER_LABELS = {
  submitSourceUrl: "Submit URL",
  skipSourceUrl: "Skip this line",
  fillerItem: "Add filler & continue",
  fillerSkip: "Skip this line",
  approvePrice: "Approve change",
  approveCap: "Approve & place order",
  approveOrder: "Place order",
  amazonAssistBooked: "I bought it",
  // B-774 (v2.0.9): the laptop's decline, and the failure pause's retry.
  declineOrder: "Skip this order",
  // B-904 (v2.0.28): the safety-cap prompt's skip (its own label wins).
  skipLine: "Skip this line",
  retryFailed: "Retry failed buy",
  rightItem: "That's the right item",
  multipackOk: "Yes, proceed",
  multipackCancel: "No, skip this buy",
  resume: "Resume (skip it)",
  abort: "Abort run",
  // B-2892: the question kept over a restart (the card's own labels win)
  cutApprove: "Approve and carry on",
  cutSkip: "Skip the line",
  cutAbort: "Abort",
};

// B-2107 (v2.0.162): the nightly buylist match line (same words as buylist-match.js matchLine; the phone has no import).
function paintBlMatch(d) {
  const el = els.blMatchLine;
  if (!el) return;
  const m = d && d.extra && d.extra.matchScore;
  const l = m && m.last && m.last.lines, dl = m && m.last && m.last.dollars;
  if (!l) { el.hidden = true; el.textContent = ""; return; }
  const p0 = (v) => (Number.isFinite(v) ? Math.round(v) + "%" : "-");
  const usd = (v) => "$" + Math.round(v || 0).toLocaleString("en-US");
  let s = `Match ${l.match}/${l.total} lines (${p0(l.pct)})`;
  if (dl && dl.total > 0) s += ` \u00b7 ${usd(dl.match)}/${usd(dl.total)} (${p0(dl.pct)})`;
  if (Number.isFinite(m.avg7Lines) && m.nights > 1) s += ` \u00b7 ${Math.min(m.nights, 7)}-list avg ${p0(m.avg7Lines)}` + (Number.isFinite(m.prev7Lines) ? ` (was ${p0(m.prev7Lines)})` : "");
  el.textContent = s;
  el.hidden = false;
}
function renderBuylist(bl) {
  if (!bl) {
    els.buylistMeta.textContent = "No buylist generated yet.";
    els.buylistApproved.textContent = "";
    if (blV2() && self.ShopperBuylistGoal) self.ShopperBuylistGoal.paint(null); // B-2859: no list, no goal card
    els.buylistItems.innerHTML = "";
    lastRenderedBuylistFp = undefined;
    return;
  }
  { const tv = self.ShopperAsinTroubleView; const at = tv ? tv.atOf(lastPayload) : 0; if (at !== lastTroubleAt) { lastTroubleAt = at; lastRenderedBuylistFp = undefined; } if (tv) tv.bar(els.buylistItems, lastPayload, (n) => sendCommand(n), (t) => toast(t)); } // B-2871: a new complaint verdict forces one redraw; the bar above the cards
  { const sc = scorecardOf(); const at = sc ? sc.at : 0; if (at !== lastScorecardAt) { lastScorecardAt = at; lastRenderedBuylistFp = undefined; } } // B-2701: the card's Top / Bottom pill follows the scorecard's own time (a new scorecard forces one redraw)
  const fp = JSON.stringify(bl);
  if (fp === lastRenderedBuylistFp) return;
  lastRenderedBuylistFp = fp;
  // B-2407 / B-2427: keep the reader's place across the rebuild (the page scrolls on the window; a tapped card keeps its spot) - taken BEFORE the meta line,
  // the Approved line and its bar above the list change, so their own height change is put back too.
  const keepPlace = window.ShopperKeepPlace ? window.ShopperKeepPlace.capture(els.buylistItems, ".line[data-asin]", "asin") : null;

  const metaText =
    `${bl.itemCount} line(s)${bl.truncated ? ` (showing first ${(bl.items || []).length})` : ""}` +
    `${bl.generatedAt ? ` · generated ${centralText(bl.generatedAt)}` : ""}` +
    `${bl.excludedCount ? ` · ${bl.excludedCount} other ASIN${bl.excludedCount === 1 ? "" : "s"} left out` : ""}`;
  if (els.buylistMeta.textContent !== metaText) els.buylistMeta.textContent = metaText;

  // P-43: "I need to know how much $ approved we have when I approve a buy
  // but we've lost that whole part of the desktop UI." Same math as the
  // desktop's computeApprovedTotals() (buylist.js) - sum of lineCost()
  // over every currently-approved item, all sections combined.
  // B-1103 (v2.0.57): + today's Target plan parts (a list line rolled into its
  // plan counted once) - the laptop works out the adjustment.
  const tpAdjust = bl.targetPlans && Number.isFinite(Number(bl.targetPlans.adjust)) ? Number(bl.targetPlans.adjust) : 0;
  const approvedItemsTotal = (bl.items || [])
    .filter((i) => i.decision === "approved")
    .reduce((sum, i) => sum + lineCostPhone(i), 0);
  const approvedTotal = approvedItemsTotal + tpAdjust;
  const tpToday = !!(bl.targetPlans && Number(bl.targetPlans.todayDollars) > 0);
  // B-2329: the line reads "Approved $X of $GOAL goal · $Y left" (or "goal met" / "over goal"); the bar fills against the goal itself.
  // The goal IS day.neededToday (background.js: `neededToday: spendBreakdown.spendTarget`) - already on the phone, no new field.
  const neededToday = Number(lastPayload && lastPayload.day && lastPayload.day.neededToday) || 0;
  const hasTarget = (bl.items || []).length > 0 && neededToday > 0;
  const tpNote = tpToday ? " (with today's Target plans)" : "";
  if (!(bl.items || []).length) els.buylistApproved.textContent = "";
  else if (!hasTarget) els.buylistApproved.textContent = `Approved: ${money(approvedTotal)}${tpNote}`;
  else {
    const leftCents = Math.round((neededToday - approvedTotal) * 100) / 100;
    const tail = leftCents > 0 ? `${money(leftCents)} left` : leftCents === 0 ? "goal met" : `${money(-leftCents)} over goal`;
    els.buylistApproved.textContent = `Approved ${money(approvedTotal)} of ${money(neededToday)} goal \u00b7 ${tail}${tpNote}`;
  }
  els.buylistApprovedBar.hidden = !hasTarget;
  if (blV2() && self.ShopperBuylistGoal) self.ShopperBuylistGoal.paint(blGoalArgs(bl, approvedTotal, neededToday, hasTarget, tpToday)); // B-2859: the goal card (V2 only; the old line + bar are hidden by buylist-v2.css)
  if (hasTarget) {
    const fillPct = Math.max(0, Math.min(100, (approvedTotal / neededToday) * 100));
    els.buylistApprovedFill.style.width = `${fillPct}%`;
    const overCents = Math.round((neededToday - approvedTotal) * 100) / 100;
    els.buylistApprovedFill.classList.toggle("pc-met", overCents === 0);
    els.buylistApprovedFill.classList.toggle("pc-over", overCents < 0);
  }

  const blCard = blV2() ? self.ShopperBlCard : null; // B-2859 (V2 Stage 2): the V2 card parts; null = today's card
  if (blCard) blCard.setContext({ sbPeriods: bl.sbPeriods });
  // B-2983: only what changed is drawn again (remote/buylist-patch.js). A card is rebuilt when its own line changed, or when something every card reads did
  // (the V2 switch, the Sellerboard dates, the scorecard, the complaint verdicts); every other card keeps its node, its open parts and a half-typed number.
  const patch = self.ShopperBuylistPatch;
  const shared = JSON.stringify([!!blCard, bl.sbPeriods || null, lastScorecardAt, lastTroubleAt]);
  const snap = blCard ? { before: (nodes) => blCard.snapshot(nodes) } : null; // the bars keep their placement across a redraw
  const made = [];
  const cardPlan = (i) => ({ key: `line:${i.asin || JSON.stringify(i)}`, sig: shared + JSON.stringify(i), make: () => { const c = buylistCard(i); c.setAttribute("data-sl-unit", ""); return c; } });
  const headPlan = (html, text) => ({
    key: "head", sig: `${!!blCard}|${html || text}`,
    make: () => {
      const head = document.createElement("h2");
      head.className = "section-head bl-section-head";
      if (html) head.innerHTML = html; else head.textContent = text;
      if (blCard) head.setAttribute("data-v2-figure", ""); // B-2859 A4: a heading with a live count and money takes the body face whole
      head.setAttribute("data-sl-unit", "");
      return head;
    },
  });
  // P-41: "I want confirmed, contingency, and old meat divided up into
  // sections like the desktop." Grouped in the desktop's own fixed order
  // (SECTION_META), each with a line count and $ total.
  const sections = [];
  for (const sec of BUYLIST_SECTIONS) {
    const items = (bl.items || []).filter((i) => (sec.key === "list" ? i.section !== "offbeat" : i.section === sec.key));
    if (!items.length) continue;
    const counted = sec.key === "list" ? items.filter((i) => !i.pastGoal) : items; // the header counts the adjusted list itself
    const total = counted.reduce((sum, i) => sum + lineCostPhone(i), 0);
    const kids = [headPlan(`${escapeHtml(sec.title)} <span class="count">${counted.length} line${counted.length === 1 ? "" : "s"} \u00b7 ${blCard ? blMoney(total) : money(total)}</span>`)];
    // P-45: Claude's plain-English read on the Old Meat pool - shown on the desktop (buylist.js's renderOldMeatAssessment()). Only ever set alongside the Old Meat section.
    if (sec.key === "offbeat" && bl.poolAssessment) kids.push({ key: "oldMeat", sig: bl.poolAssessment, make: () => oldMeatBox(bl.poolAssessment) });
    let dividerDone = sec.key !== "list";
    for (const i of items) {
      if (!dividerDone && i.pastGoal) {
        const mult = Number(bl.adjustedMultiple) > 0 ? Number(bl.adjustedMultiple) : 3;
        const words = `Past ${mult}\u00d7 goal from here - every other line, best rank first, at adjusted 0. Nothing below is bought unless you approve it. Rank 0 lines sit at the bottom.`;
        kids.push({ key: "divider", sig: words, make: () => { const d = document.createElement("div"); d.className = "list-divider"; d.textContent = words; return d; } });
        dividerDone = true;
      }
      kids.push(cardPlan(i));
    }
    sections.push({ key: sec.key, kids });
  }
  // A grouped view must never silently DROP a line. shapeBuylistItem() always sets one of the three keys above, so this should stay empty -
  // it exists so a future section value doesn't just vanish from the UI.
  // B-1770: the list section draws every non-Old-Meat line whatever its stored section word, so a list saved by an older version is already drawn above.
  const grouped = { has: (section) => section === "offbeat" || BUYLIST_SECTIONS.some((s) => s.key === "list") };
  const ungrouped = (bl.items || []).filter((i) => !grouped.has(i.section));
  if (ungrouped.length) sections.push({ key: "other", kids: [headPlan("", `Other (${ungrouped.length})`), ...ungrouped.map(cardPlan)] });
  // P-48: "a bold yellow line around each section... to make it more obvious." One wrapper per section so the border can go around the whole group, not just the heading.
  const wraps = new Map([...els.buylistItems.querySelectorAll(":scope > .bl-section")].map((w) => [w.dataset.section, w]));
  const top = patch.apply(els.buylistItems, sections.map((s) => ({ key: s.key, sig: "", make: () => { const w = document.createElement("div"); w.className = "bl-section"; w.dataset.section = s.key; wraps.set(s.key, w); return w; } })), snap);
  for (const s of sections) made.push(...patch.apply(wraps.get(s.key), s.kids, snap).made);
  if (blCard) { // B-2859: chips to two lines, Approve never clipped
    blCard.endSnapshot();
    if (top.first) blCard.fit(els.buylistItems); else blCard.fit(made.filter((n) => n.dataset.asin));
    blCard.watch(els.buylistItems);
  }
  if (self.ShopperStarlight && blV2() && top.first) self.ShopperStarlight.scan(els.buylistItems); // B-2859 A4: the tagged labels take the body face (a single redrawn card is judged by the helper itself: data-sl-unit)
  if (self.ShopperHelperSend && self.ShopperHelperSend.paintBuylistStars) self.ShopperHelperSend.paintBuylistStars(); // B-2957
  if (keepPlace) window.ShopperKeepPlace.restore(keepPlace, { focus: false }); // B-2407
}
// B-2085 (v2.0.161): first sentence + "more"; the open state is the shared fold buylist:oldMeatNote.
function oldMeatBox(text) {
  const box = document.createElement("div");
  box.className = "old-meat-box";
  const mm = /^(.*?[.!?])\s+([\s\S]+)$/.exec(text);
  const lead = document.createElement("span"); lead.textContent = "🥩 Old Meat pool: " + (mm ? mm[1] : text);
  if (mm && self.ShopperWhy) {
    const rest = document.createElement("div"); rest.textContent = mm[2];
    box.append(lead, rest); // wrap MOVES its nodes, so both must be in the box first
    const w = self.ShopperWhy.wrap([rest], { label: "more", headline: lead, id: "bl-oldmeat" });
    if (w) {
      w.open(!!(self.ShopperFold && self.ShopperFold.get("buylist:oldMeatNote", false)));
      w.button.addEventListener("click", () => { if (self.ShopperFold) self.ShopperFold.set("buylist:oldMeatNote", w.isOpen()); });
      omWhy = w;
      if (!omFoldWired && self.ShopperFold && typeof self.ShopperFold.onChange === "function") { omFoldWired = true; self.ShopperFold.onChange(() => { if (omWhy && omWhy.root.isConnected) omWhy.open(!!self.ShopperFold.get("buylist:oldMeatNote", false)); }); }
    }
  } else box.append(lead, mm ? " " + mm[2] : "");
  return box;
}
// B-2983: a press shows at once - the card's colour, its button word and the "saving" dot (about 10 ms); the whole card follows after the next frame.
const redrawBuylistSoon = self.ShopperBuylistPatch.later(() => { if (lastPayload && lastPayload.buylist && !isBeingEdited(els.buylistItems)) renderBuylist(lastPayload.buylist); });
function pressPaint(item) {
  const card = els.buylistItems.querySelector(`.line[data-asin="${CSS.escape(String(item.asin || ""))}"]`);
  if (card) {
    for (const c of [...card.classList]) if (/^bl-(approved|undecided|blocked|pushed)$/.test(c)) card.classList.remove(c);
    card.classList.add(`bl-${item.decision || "undecided"}`);
    const b = card.querySelector(".bl-approve-btn");
    if (b) b.textContent = item.decision === "approved" ? "Unapprove" : "Approve";
  }
  redrawBuylistSoon();
}
// B-2859: what the goal card draws, from the latest payload. approved = the approved lines + today's Target plans (the Approved line's own number).
function blGoalArgs(bl, approvedTotal, neededToday, hasTarget, tpToday) {
  const items = (bl && bl.items) || [];
  const sum = (f) => items.filter((i) => i.decision === "approved" && f(i)).reduce((t, i) => t + lineCostPhone(i), 0); // the laptop's computeApprovedTotals(), per section
  return {
    approved: approvedTotal, goal: neededToday, hasTarget: hasTarget, tpToday: tpToday,
    sections: { list: sum((i) => i.section !== "offbeat" && !i.pastGoal), past: sum((i) => i.section !== "offbeat" && !!i.pastGoal), oldMeat: sum((i) => i.section === "offbeat") },
    day: (lastPayload && lastPayload.day) || null, monthlyGoal: bl && bl.monthlyGoal != null ? bl.monthlyGoal : null, cushionLabel: (bl && bl.cushionLabel) || "",
  };
}
function blGoalNow() { // the 2-second tick (buylist-goal-view.js): the same args from the payload as it is now
  const bl = lastPayload && lastPayload.buylist;
  if (!bl) return null;
  const tpAdjust = bl.targetPlans && Number.isFinite(Number(bl.targetPlans.adjust)) ? Number(bl.targetPlans.adjust) : 0;
  const approved = (bl.items || []).filter((i) => i.decision === "approved").reduce((s, i) => s + lineCostPhone(i), 0) + tpAdjust;
  const needed = Number(lastPayload.day && lastPayload.day.neededToday) || 0;
  return blGoalArgs(bl, approved, needed, (bl.items || []).length > 0 && needed > 0, !!(bl.targetPlans && Number(bl.targetPlans.todayDollars) > 0));
}
if (self.ShopperBuylistGoal) self.ShopperBuylistGoal.bind(blGoalNow); // the day numbers move without the list changing
// B-2859 (V2 Stage 2): the V2 switch, read from the page (the one inline line in index.html), and the V2 card parts loaded.
function blV2() { return document.documentElement.hasAttribute("data-v2") && !!self.ShopperBlCard; }

// B-2436: "Kept from Thu 11/26 - stays until bought" (same words as lib/buylist-keep.js keptChipText; the phone has no imports)
function keptChipWords(keptFrom, keptReason, keptTry) {
  const n = Number(keptFrom);
  if (!(n > 0)) return "";
  if (keptReason === "new-sku-oos") { // B-2499: "Retry 3/7 - out of stock on 11/28 (new SKU)" (same words as lib/buylist-keep.js keptChipText)
    const md = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" }).format(new Date(n));
    const k = Math.floor(Number(keptTry) || 0);
    return `${k >= 1 ? `Retry ${Math.min(k, 7)}/7` : "Retry"} - out of stock on ${md} (new SKU)`;
  }
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short", month: "numeric", day: "numeric" }).format(new Date(n)).replace(",", "");
  return `Kept from ${day} - stays until bought`;
}
// B-2328: the "Tracked lead · est. ROI 34% · margin 15% · $3.12/unit at $19.97" chip words (same as lib/buylist-lead-fill.js leadChipText; the phone has no imports)
function leadChipWords(e) {
  if (!e || typeof e !== "object") return "";
  const n = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const parts = [];
  if (n(e.roi) != null) parts.push(`ROI ${Math.round(n(e.roi))}%`);
  if (n(e.margin) != null) parts.push(`margin ${Math.round(n(e.margin))}%`);
  if (n(e.profit) != null) parts.push(`$${n(e.profit).toFixed(2)}/unit${n(e.price) != null ? ` at $${n(e.price).toFixed(2)}` : ""}`);
  return parts.length ? `Tracked lead \u00b7 est. ${parts.join(" \u00b7 ")}` : "";
}

// The card builder - unchanged from the pre-P-41 renderBuylist() body
// except for the P-40 Prep Center badge. Returns the row; the caller
// appends it (grouped by section as of P-41).
// B-2701: the ASIN Scorecard the laptop sent with the Dashboard (null = none yet). Display only.
function scorecardOf() {
  const sp = lastPayload && lastPayload.dashboard && lastPayload.dashboard.spend;
  return sp && sp.asinScorecard && Array.isArray(sp.asinScorecard.best) ? sp.asinScorecard : null;
}
function buylistCard(i) {
  const V2 = blV2(); // B-2859 (V2 Stage 2): every change below is gated on it; V2 off = today's card
  const row = document.createElement("div");
  row.className = `line bl-${i.decision || "undecided"}`;
  if (i.hasConcern) row.classList.add("bl-warn"); // B-2132 (v2.0.167)
  if (i.hazmat) row.classList.add("bl-hazmat"); // B-2435: the yellow ring (an outline - keeps the green / amber side bar)
  row.dataset.asin = i.asin || ""; // B-1062 (v2.0.53): remote/claude-learn-view.js chips the card

  // P-26. The five fields Zach named as what decides an approve/reject
  // (answered 2026-09-09), plus the title and thumbnail he asked for.
  // Everything else lives behind the Details toggle - a phone card
  // cannot carry the desktop's twenty columns and should not try.
  const head = document.createElement("div");
  head.className = "bl-head";
  if (i.thumbnailUrl) {
    const img = document.createElement("img");
    img.className = "bl-thumb";
    img.loading = "lazy";
    img.alt = "";
    img.src = i.thumbnailUrl;
    // A dead image URL must not leave a broken-image glyph in the row.
    img.addEventListener("error", () => img.remove());
    head.appendChild(img);
  }
  const headText = document.createElement("div");
  headText.className = "bl-headtext";
  // B-2072 (v2.0.158): no "adjusted list" tag; only past 3x goal / Old Meat and the decision.
  // B-2166 (v2.0.172): an approved card carries a solid dark-green badge with the quantity ("Approved (qty N)" when conditional); the decision text is not repeated in .l-status.
  // B-2739: a tap on its way to the computer keeps the badge as it will be, with a small "saving" dot (no white / green swap)
  const savingDot = i.pendingLocal ? `<span class="bl-saving-dot" role="img" aria-label="Saving" title="Saving"></span>` : "";
  const okBadge = i.decision === "approved" ? `<span class="bl-ok-badge">${i.conditional ? `Approved (qty ${fmtQty(i.qty)})` : `Approved \u00b7 ${fmtQty(i.qty)}`}${savingDot}</span>` : savingDot;
  const statusText = [i.pastGoal ? "past 3\u00d7 goal" : i.section === "offbeat" ? "Old Meat" : "", (i.decision === "approved" ? "" : decisionSuffix(i)).replace(/^ \u00b7 /, "")].filter(Boolean).join(" \u00b7 ");
  headText.innerHTML =
    `<div class="l-top"><span class="l-asin">${escapeHtml(i.asin)}</span>` +
    `${statusText ? `<span class="l-status">${statusText}</span>` : ""}${okBadge}</div>` +
    `<div class="l-title">${escapeHtml(i.title)}</div>` +
    `${i.vacChip ? `<div class="l-meta vac-chip">${escapeHtml(i.vacChip)}</div>` : ""}` + // B-2179: Walmart vacation mode chip
    `${leadChipWords(i.leadEstimate) ? `<div class="bl-lead-chip">${escapeHtml(leadChipWords(i.leadEstimate))}</div>` : ""}` + // B-2328: a line sent from Tracked Leads
    `${keptChipWords(i.keptFrom, i.keptReason, i.keptTry) ? `<div class="bl-lead-chip bl-kept-chip">${escapeHtml(keptChipWords(i.keptFrom, i.keptReason, i.keptTry))}</div>` : ""}` + // B-2436: kept until bought
    `${i.hazmat ? `<div><span class="bl-hazmat-chip">\u26a0 HAZMAT</span></div>` : ""}`; // B-2435
  if (V2) { // B-2859 A2: VoC / flag strip / stuck / adjusted / concern chips under the title (display only; their details open in Why)
    const chips = self.ShopperBlCard.chipsRow(i);
    const t = headText.querySelector(".l-title");
    if (chips && t) t.after(chips);
  }
  { // B-2985 (Zach 12/23): the Prep Center box is on the card, first in the chips row, on every line (it was in the More sheet, with a badge up here)
    let chips = headText.querySelector(".bl-chips");
    if (!chips) { chips = document.createElement("div"); chips.className = "bl-chips"; headText.querySelector(".l-title").after(chips); }
    const cell = document.createElement("span");
    cell.className = "bl-pc-cell";
    if (chips.getAttribute("role") === "list") cell.setAttribute("role", "listitem");
    const pcLabel = document.createElement("label");
    pcLabel.className = `pc-toggle bl-pc-toggle${i.prepCenter ? " is-on" : ""}`;
    pcLabel.title = "Ship this item to the Prep Center warehouse instead of Home.";
    const pcCheckbox = document.createElement("input");
    pcCheckbox.type = "checkbox";
    pcCheckbox.checked = !!i.prepCenter;
    // blur: a box that keeps the cursor counts as being edited (isBeingEdited) and would hold back every redraw of the list
    pcCheckbox.addEventListener("change", () => { pcCheckbox.blur(); pcLabel.classList.toggle("is-on", pcCheckbox.checked); buylistSetPrepCenter(i.asin, pcCheckbox.checked); });
    pcLabel.append(pcCheckbox, document.createTextNode("Prep Center"));
    cell.appendChild(pcLabel);
    chips.prepend(cell);
  }
  { // B-2701: the small Top / Bottom #n pill sits INLINE in the top line, before the status / Approved badge (display only - no buy list logic reads it)
    const sb = self.ShopperAsinScorecardView ? self.ShopperAsinScorecardView.badge(i.asin, scorecardOf()) : null;
    const top = headText.querySelector(".l-top");
    if (sb && top) top.insertBefore(sb, top.querySelector(".l-status, .bl-ok-badge"));
  }
  if (self.ShopperAsinTroubleView) self.ShopperAsinTroubleView.decorate(row, headText, i.asin, lastPayload); // B-2871: red card + reason line, amber chip
  if ((i.leadEstimate || i.fromLead) && window.ShopperLeadRankPhone) headText.appendChild(window.ShopperLeadRankPhone.mark(i.asin)); // B-3004
  head.appendChild(headText);
  row.appendChild(head);

  const stats = V2 ? self.ShopperBlCard.pctBlock(i) : document.createElement("div"); // B-2859 A3: V2 = the three margin bars as one button (the dollars open under it)
  if (!V2) stats.className = "bl-stats";
  // B-1741 (v2.0.127): the adjusted quantity first (0 on a line past 3x goal).
  if (i.pastGoal) row.classList.add("bl-past-goal");
  if (!V2) stats.innerHTML =
    statCell("Buy qty", fmtQty(i.qty)) +
    (i.v3Cover != null ? statCell("Cover", fmtQty(i.v3Cover) + "d") : "") + // B-1717 (v2.0.126): Quantity v3 days of cover
    statCell("30d mgn", fmtPct(i.sb30MarginPct)) + // B-2106 (v2.0.164): Sellerboard's last 30 days (net profit / sales)
    statCell("60d mgn", fmtPct(i.sb60MarginPct)) + // B-2741 (Zach 12/10): 60-day margin on the card in place of 30d ROI
    statCell("RP mgn", fmtPct(i.rpMarginPct));
  if (i.usualText) { // B-2610: expected vs what this listing usually lands at (never a quantity)
    const usualEl = document.createElement("div");
    usualEl.className = i.usualUnder ? "bl-usual muted bl-loss" : "bl-usual muted";
    usualEl.textContent = i.usualText;
    row.appendChild(usualEl);
  }
  row.appendChild(stats);
  let ownEl = null; // B-2072 (v2.0.158): the Owned formula sits under More, not on the card
  if (i.v3Owned) { ownEl = document.createElement("div"); ownEl.className = "bl-owned muted"; ownEl.textContent = i.v3Owned; }
  if (i.v3LossPct != null) { const lo = document.createElement("div"); lo.className = "bl-owned bl-loss"; lo.textContent = "Amazon loss " + i.v3LossPct + "% of what it received (90 days) - check for a reimbursement"; row.appendChild(lo); } // B-1811
  else if (i.v3LossUnits != null) { const lo = document.createElement("div"); lo.className = "bl-owned bl-loss"; lo.textContent = "Amazon lost " + i.v3LossUnits + " units (90 days, older stock) - check for a reimbursement"; row.appendChild(lo); } // B-2058

  const more = document.createElement("div");
  more.className = "bl-more";
  more.innerHTML =
    statCell("Qty v3", fmtQty(i.recommendedQty)) + // B-1742 (B-2072: moved under More)
    statCell("Adjusted", i.adjustedQty != null ? fmtQty(i.adjustedQty) : "-") +
    statCell("SB rec", fmtQty(i.sbQty)) + statCell("RP rec", fmtQty(i.rpQtyRaw)) +
    (i.v3Ordered != null ? statCell("Ordered", fmtQty(i.v3Ordered)) : "") + // B-1806 (v2.0.137): Shopper's own ordered-not-delivered
    statCell("Rank", Number.isFinite(i.rank) ? String(Math.round(i.rank)) : "-") + // B-1740 (v2.0.127)
    statCell("Unit cost", i.unitCost != null ? (V2 ? blMoney(i.unitCost) : money(i.unitCost)) : "-") +
    statCell("30d ROI", fmtPct(i.sb30RoiPct)) + // B-2741: moved here from the card
    statCell("60d ROI", fmtPct(i.sb60RoiPct)) +
    statCell("RP ROI", fmtPct(i.rpRoiPct)) +
    statCell("SB vel", fmtQty(i.sbVelocity)) +
    statCell("RP vel", fmtQty(i.rpVelocity)) +
    statCell("RP inbound", fmtQty(i.rpInboundQty)) +
    statCell("RP total", fmtQty(i.rpTotalQuantity)) +
    statCell("Supplier", i.supplierNames ? (typeof ShopperStoreBadge !== "undefined" ? ShopperStoreBadge.badgeHtml(i.supplierNames) : escapeHtml(i.supplierNames)) : "-"); // B-2322: a store badge, the name stays in its tip
  if (V2) { // B-2859: the ROI cells get their bars; Source / SB Ordered / RP Ordered / Spend join the sheet (the four the card never had)
    for (const [label, key] of [["30d ROI", "r30"], ["60d ROI", "r60"], ["RP ROI", "rrp"]]) {
      const old = [...more.querySelectorAll(".bl-stat")].find((c) => c.firstChild && c.firstChild.textContent === label);
      if (old) old.replaceWith(self.ShopperBlCard.roiCell(i, key));
    }
    const qs = Array.isArray(i.qtySources) ? i.qtySources : [];
    const hasSb = qs.includes("sellerboard"), hasRp = qs.includes("replen_pulse");
    more.insertAdjacentHTML("beforeend",
      statCell("Source", hasSb && hasRp ? "Both" : hasSb ? "SB" : hasRp ? "RP" : "?") + // the desktop's own words (buylist.js row-badge)
      statCell("SB Ordered", fmtQty(i.sbAlreadyOrderedQty)) + statCell("RP Ordered", fmtQty(i.rpAlreadyOrderedQty)) +
      statCell("Spend", i.qty != null && i.unitCost != null ? blMoney(lineCostPhone(i)) : "-"));
  }

  // B-1080 (v2.0.55): the card keeps its number row, Approve and Qty. Promote /
  // Demote / Push / Block, Prep Center, the Details figures, "Why this Buy
  // Score" and Ding moved into ONE "More" sheet per line (one tap away). The
  // sheet lives inside the card, so P-36's isBeingEdited() guard still keeps
  // a half-typed Ding note alive, and which line's sheet is open is
  // remembered outside the DOM (blSheetAsin) so a 3-second rebuild re-opens it.
  const sheet = document.createElement("div");
  sheet.className = "report-sheet bl-sheet";
  sheet.hidden = blSheetAsin !== i.asin;
  const sheetBox = document.createElement("div");
  sheetBox.className = "report-sheet-box bl-sheet-box";
  sheetBox.setAttribute("role", "dialog");
  sheetBox.setAttribute("aria-modal", "true");
  sheetBox.setAttribute("aria-label", `More for ${i.title || i.asin}`);
  const sheetTitle = document.createElement("h2");
  sheetTitle.className = "report-sheet-title";
  sheetTitle.textContent = "More";
  const sheetSub = document.createElement("p");
  sheetSub.className = "report-sheet-summary";
  sheetSub.textContent = `${i.asin} · ${i.title || ""}`;
  sheetBox.append(sheetTitle, sheetSub);
  sheet.appendChild(sheetBox);
  const closeSheet = () => {
    sheet.hidden = true;
    if (blSheetAsin === i.asin) blSheetAsin = null;
  };
  // A tap on the dimmed backdrop (not the box) closes it.
  sheet.addEventListener("click", (e) => { if (e.target === sheet) closeSheet(); });
  const moreBtn = document.createElement("button");
  moreBtn.className = V2 ? "ghost-btn bl-more-btn" : "mini-btn bl-more-btn"; // B-2859: V2 draws it as the three dots (a quiet-level button: no pixel face in Retro)
  moreBtn.type = "button";
  moreBtn.textContent = "More";
  moreBtn.setAttribute("aria-haspopup", "dialog");
  moreBtn.addEventListener("click", () => {
    blSheetAsin = i.asin;
    sheet.hidden = false;
  });
  // P-36: the figures that used to hide behind "Details" - always shown in the sheet.
  more.hidden = false;

  const actions = document.createElement("div");
  actions.className = V2 ? "l-actions buy-controls" : "l-actions"; // B-2859: V2 = Rec. | Buy qty | Set | Why | Approve, each >= 44 px
  // The four list moves, in the sheet; a move closes it (the card re-draws in place).
  const moves = document.createElement("div");
  moves.className = "l-actions bl-sheet-moves";
  const sheetMove = (label, action) => optBtn(label, i.asin, action, closeSheet);
  // ⚠ `decision` is a STRING, not a boolean - see P-27. `!!i.approved`
  // was always false, so this toggle could never say "Unapprove".
  const isApproved = i.decision === "approved";
  const approveBtn = document.createElement("button");
  approveBtn.className = V2 ? "mini-btn primary-btn bl-approve-btn" : "mini-btn";
  approveBtn.textContent = isApproved ? "Unapprove" : "Approve";
  approveBtn.addEventListener("click", () =>
    buylistAction(i.asin, isApproved ? "unapprove" : "approve")
  );
  if (!V2) actions.appendChild(approveBtn);
  // ⚠⚠ P-31 (v2.93). The button that used to sit here sent
  // `action: "reject"`. SHOPPER_BUYLIST_ACTION's switch has NO "reject"
  // case - the real set, read off the switch, is:
  //
  //     approve · unapprove · conditional · promote · contingency ·
  //     block · push
  //
  // and anything else falls to `default:` which responds
  // { ok: false, reason: "Unknown action reject" }. So the phone's
  // Reject button never worked on any row, in any version, and P-28 is
  // exactly why nobody found out: the phone threw that refusal away and
  // toasted "Sent". Both halves of that failure are fixed in this build.
  //
  // The desktop has no Reject either - its legend is approve, conditional
  // approve, promote (up), demote to contingency (down), push (right),
  // block (no symbol). The phone now offers that same set and no
  // invented ones.
  if (i.section === "offbeat") { moves.appendChild(sheetMove("Promote", "promote")); moves.lastChild.dataset.menuKind = "action"; } // B-1770: only Old Meat is promoted
  moves.appendChild(sheetMove("Push", "push")); moves.lastChild.dataset.menuKind = "action";
  moves.appendChild(sheetMove("Block", "block")); moves.lastChild.dataset.menuKind = "danger"; moves.lastChild.classList.add("danger-btn"); // B-2280b: Block is last, behind a divider, red (no confirm today - none added)

  // B-2435: the hand toggle for the hazmat ring + the prep-center note (same list as the desktop's row menu).
  const hzLabel = document.createElement("label");
  hzLabel.className = "pc-toggle";
  hzLabel.title = "Dangerous goods: a yellow ring here, and a HAZMAT line first in the prep center's Client Notes on its next Prep Center order.";
  const hzCheckbox = document.createElement("input");
  hzCheckbox.type = "checkbox";
  hzCheckbox.checked = !!i.hazmat;
  hzCheckbox.addEventListener("change", () => { hzCheckbox.blur(); buylistSetHazmat(i.asin, hzCheckbox.checked); });
  hzLabel.append(hzCheckbox, document.createTextNode("Hazmat"));
  hzLabel.dataset.menuKind = "setting";
  moves.appendChild(hzLabel);
  if (window.ShopperMenuKinds) window.ShopperMenuKinds.group(moves); // B-2280b: Hazmat | Promote, Push | Block
  sheetBox.append(moves, more); if (ownEl) sheetBox.append(ownEl); // B-2072: the Owned formula under More
  if (V2) { const dl = document.createElement("div"); dl.className = "bl-pct-detail bl-pct-sheet"; dl.appendChild(self.ShopperBlCard.pctLines(i, "all")); sheetBox.append(dl); } // B-2859 A3: all six, always open
  if (i.v3Note) { const vn = document.createElement("div"); vn.className = "bl-owned muted"; vn.textContent = i.v3Note; sheetBox.append(vn); } // v2.0.172 B-2167/B-2168: why v3 shows this number

  const qty = document.createElement("input");
  qty.type = "number";
  qty.min = "1";
  qty.className = "qty-input";
  // ⚠ P-27: this used to be `String(i.qty || 1)` reading a field that did
  // not exist, so it showed 1 on EVERY row. Tapping Set qty on an
  // untouched 216-unit line silently proposed dropping it to 1.
  qty.value = String(i.qty != null ? i.qty : (i.recommendedQty != null ? i.recommendedQty : 1));
  const setQty = document.createElement("button");
  setQty.className = "mini-btn";
  // B-1080 (v2.0.55): "Set" beside the number box, so Approve, the box, Set
  // and More fit one row at 375 px (the name says what it sets).
  setQty.type = "button";
  setQty.textContent = "Set";
  setQty.setAttribute("aria-label", "Set qty");
  // "conditional" is the buylist's own quantity-adjust action - the real
  // one, read out of background.js. There is no separate set-quantity
  // message, and inventing one would mean writing buy logic here.
  setQty.addEventListener("click", () => buylistAction(i.asin, "conditional", { qty: Number(qty.value) || 1 }));
  if (V2) {
    // B-2859: Rec. (Quantity v3 + days of cover) | Buy qty | Set | Why | Approve; More moves to the card's head as the three dots
    const rec = document.createElement("div");
    rec.className = "bl-rec";
    rec.innerHTML = `<span class="bs-label">Rec.</span><span class="bs-value">${fmtQty(i.recommendedQty)}</span>${i.v3Cover != null ? `<span class="bl-rec-cover" title="Days of cover (Quantity v3)">${fmtQty(i.v3Cover)}d</span>` : ""}`;
    qty.setAttribute("aria-label", "Buy qty");
    setQty.classList.add("bl-set-btn");
    const whyId = "blwhy-" + (i.asin || "");
    const whyBtn = document.createElement("button");
    whyBtn.type = "button";
    whyBtn.className = "mini-btn bl-why-btn";
    whyBtn.textContent = "Why";
    const band = self.ShopperBlCard.whyBand(i, whyId);
    const openNow = self.ShopperBlCard.isWhyOpen(i.asin || "");
    band.hidden = !openNow;
    whyBtn.setAttribute("aria-expanded", String(openNow));
    whyBtn.setAttribute("aria-controls", whyId);
    whyBtn.addEventListener("click", () => { // memory-only open state (a redraw keeps it, a reload closes it)
      const on = band.hidden;
      band.hidden = !on;
      whyBtn.setAttribute("aria-expanded", String(on));
      self.ShopperBlCard.setWhyOpen(i.asin || "", on);
    });
    if (i.qtyWants) { const w = document.createElement("span"); w.className = "bl-rec-wants"; w.textContent = i.qtyWants; rec.appendChild(w); } // B-3071
    actions.append(rec, qty, setQty, whyBtn, approveBtn);
    head.appendChild(moreBtn); // the ⋯ at the card's top right (its text stays "More")
    row.appendChild(actions);
    row.appendChild(band);
  } else {
    actions.append(qty, setQty, moreBtn);
    row.appendChild(actions);
    if (i.qtyWants) { const w = document.createElement("div"); w.className = "bl-owned muted"; w.textContent = i.qtyWants; row.appendChild(w); } // B-3071
  }
  // v4.74 (B-572): Ding + "Why this Buy Score" (remote/parity.js) - into the sheet (B-1080).
  if (self.ShopperParity) self.ShopperParity.decorateBuylistCard(sheetBox, i);
  const done = document.createElement("button");
  done.className = "primary-btn bl-sheet-done";
  done.type = "button";
  done.textContent = "Done";
  done.addEventListener("click", closeSheet);
  sheetBox.appendChild(done);
  row.appendChild(sheet);
  return row;
}

// B-1080 (v2.0.55): Escape closes an open More sheet.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !blSheetAsin) return;
  blSheetAsin = null;
  for (const s of document.querySelectorAll(".bl-sheet")) s.hidden = true;
});

function statCell(label, value) {
  return `<div class="bl-stat"><span class="bs-label">${label}</span><span class="bs-value">${value}</span></div>`;
}

function decisionSuffix(i) {
  if (!i.decision) return "";
  if (i.decision === "approved") return i.conditional ? " · approved (adjusted)" : " · approved";
  return ` · ${escapeHtml(i.decision)}`;
}

// ------------------------------------------------------------ controls
els.signInBtn.addEventListener("click", signIn);
els.signOutBtn.addEventListener("click", signOut);
// v2.0.73 review (M3): the list signature this phone was shown - the laptop refuses a list that moved.
function phoneStart(pickId) {
  const pressMode = els.modeSelect.value; // B-2324 review: the mode at the tap - a synced change during the board must not change what is sent
  const SPk = globalThis.ShopperPhoneStartPicker;
  if (pickId && SPk) { // the pressed button is the pick: the Preview follows it (B-1936) and the offline check below reads it
    if (Array.prototype.some.call(els.runOnSelect.options, (o) => o.value === pickId)) els.runOnSelect.value = pickId;
    startBuilt = SPk.build(currentStartList(), pickId, Date.now());
  }
  const pick = pickId || els.runOnSelect.value || null;
  // B-1955 (v2.0.149): one Start at a time - the first is still waiting for the computer's answer (up to 100 s, lib/remote-start-answer.js).
  // Two minutes at most: after that a Start the computer never picked up no longer blocks a new one.
  if ([...inFlight.values()].some((c) => c.name === "start" && Date.now() - c.at < START_WAIT_MS)) { toast("Start was already sent - waiting for the computer's answer.", true); return; }
  // B-1535: an offline pick is refused here - never a silent run on the other computer.
  if (pick && startBuilt && !startBuilt.online) { toast(startBuilt.note || "That computer is offline.", true); return; }
  const V = bqV2(); // B-2965: another run, a Start not confirmed yet, or a list read for another computer: the board does not open
  if (V) { const why = V.blocked(); if (why) { toast(why, true); return; } }
  // B-1936 (v2.0.147): Start carries the signature of the buy lines on THIS screen; the computer refuses another list.
  const Q = self.ShopperQueuePreview;
  const sigs = Q && typeof Q.startSigs === "function" ? Q.startSigs() : null;
  if (sigs && sigs.busy) { toast("Saving your buy order on the computer - press Start again in a moment.", true); return; }
  if (sigs && sigs.fresh) { toast("The buy lines on this screen just changed - check them, then press Start.", true); return; } // B-1987 (v2.0.150)
  if (!sigs || !sigs.shownSig) { toast("The buy lines are not on this screen yet - tap Preview, check them, then press Start.", true); if (Q && typeof Q.refresh === "function") Q.refresh({ tapped: true }); return; }
  // B-2194 (v2.0.175): one extra confirmation - the House / Prep board (tap a tile to move it). Cancel = nothing sent. The moves ride in the Start.
  const RL = self.ShopperRunLib;
  const boardLines = Q && typeof Q.buyLines === "function" ? Q.buyLines() : [];
  const send = (destChanges) => sendCommand("start", { approvalMode: pressMode, listSig: sigs.listSig, shownSig: sigs.shownSig, ...(pick ? { targetId: pick } : {}), ...(destChanges && destChanges.length ? { destChanges } : {}) }, { press: { at: "start" } });
  if (!V && !boardLines.length) { send([]); return; }
  if (!RL || typeof RL.renderDestBoard !== "function") { toast("The House / Prep board did not load - reload the app, then press Start. Nothing was started.", true); return; }
  if (V) { V.openBoard({ lines: boardLines, sigs, mode: pressMode }); return; } // B-2965: named Start, facts, and a last check before it sends
  RL.renderDestBoard(document.body, boardLines, { touch: true, onApprove: (changes) => send(changes), onCancel: () => {} });
}
els.resumeSavedBtn.addEventListener("click", () => {
  const pick = els.runOnSelect.value || null;
  if (pick && startBuilt && !startBuilt.online) { toast(startBuilt.note || "That computer is offline.", true); return; }
  sendCommand("resumeSaved", pick ? { targetId: pick } : {}, { press: { at: "resumeSaved" } });
});
const askNow = () => (self.ShopperRunPress && lastPayload ? self.ShopperRunPress.askId(lastPayload.prompt) : ""); // B-3076
els.pauseBtn.addEventListener("click", () => sendCommand("pause", {}, { press: { at: "control" } }));
els.resumeBtn.addEventListener("click", () => sendCommand("resume", {}, { press: { at: "control" } }));
els.retryFailedBtn.addEventListener("click", () => sendCommand("retryFailed", {}, { press: { at: "control" } }));
els.rightItemBtn.addEventListener("click", () => { // B-3143: what was drawn on the button, checked again by the computer
  const { lineId, asin, itemId } = els.rightItemBtn.dataset;
  if (itemId) sendCommand("rightItem", { lineId, asin, itemId }, { press: { at: "control" } });
});
// B-3075: sends for the line the button was DRAWN for (drawSkipRetry), never another one found at the tap. The computer checks it again.
els.skipFailedBtn.addEventListener("click", () => {
  const { lineId, asin, mode } = els.skipFailedBtn.dataset;
  if (!mode || !lineId) return toast("No line to skip.", true);
  sendCommand(mode === "resume" ? "resume" : "skipLine", { asin, lineId }, { press: { at: "control", role: "skip", ask: mode === "resume" ? askNow() : "" } });
});
if (els.densityRow) {
  for (const btn of els.densityRow.querySelectorAll(".density-btn")) {
    btn.addEventListener("click", () => setDensity(btn.dataset.density));
  }
}
els.soundBtn.addEventListener("click", () => {
  // ⚠ primeAudio() MUST run synchronously inside this handler - iOS only
  // grants an AudioContext the right to make noise from a real gesture.
  if (!soundsOn) {
    if (!primeAudio()) return toast("This browser has no Web Audio support.", true);
    soundsOn = true;
    store.set("soundsOn", true);
    renderSoundButton();
    playSound("chunk-complete");
    toast("Sounds on.");
  } else {
    soundsOn = false;
    store.set("soundsOn", false);
    renderSoundButton();
    toast("Sounds off.");
  }
});
els.finishNowBtn.addEventListener("click", () => sendCommand("finishNow", {}, { press: { at: "control" } }));
// B-875 (v2.0.25): set every House count from its Receive tally.
els.invReceiveAllBtn.addEventListener("click", invOpenReceiveAll);
els.invFillHouseBtn.addEventListener("click", invOpenFillHouse);
els.invCountAnyBtn.addEventListener("click", invOpenCountAny);
// B-912 (v2.0.29): "Print FNSKU labels" - the laptop runs its follow-the-batch print and this
// waits for its answer (the command row's result) so the phone can say what printed.
// B-937 (v2.0.35): a product over the label cap is ASKED about before anything prints - the
// laptop answers with `askPrompt` (lib/remote-protocol.js labelCapPrompt): one "Print N labels
// for <title>?" per product with Yes / Skip; once each has an answer the same command goes again
// with approved / declined. Nothing is answered for Zach.
function invLabelCapAsk(note, prompt, onAnswered) {
  const picks = {};
  const box = invNode("div", "lbl-ask");
  box.appendChild(invNode("div", "muted", (prompt.title || "Over the label cap") + " - " + (prompt.detail || "nothing has printed yet.")));
  for (const it of prompt.items || []) {
    const row = invNode("div", "lbl-ask-row");
    row.appendChild(invNode("div", "lbl-ask-q", it.question || ("Print " + it.total + " labels?")));
    const btns = invNode("div", "lbl-ask-btns");
    const mk = (answer, cls) => {
      const x = invNode("button", cls, (prompt.labels && prompt.labels[answer]) || (answer === "yes" ? "Yes" : "Skip"));
      x.type = "button";
      x.dataset.fnsku = it.fnsku;
      x.dataset.answer = answer;
      x.addEventListener("click", () => {
        picks[it.fnsku] = answer;
        for (const y of btns.querySelectorAll("button")) y.disabled = true;
        row.appendChild(invNode("div", "muted", answer === "yes" ? "Will print." : "Skipped."));
        if ((prompt.items || []).every((z) => picks[z.fnsku])) {
          onAnswered({
            approved: prompt.items.filter((z) => picks[z.fnsku] === "yes").map((z) => z.fnsku),
            declined: prompt.items.filter((z) => picks[z.fnsku] === "skip").map((z) => z.fnsku),
          });
        }
      });
      btns.appendChild(x);
    };
    mk("yes", "primary-btn");
    mk("skip", "secondary-btn");
    row.appendChild(btns);
    box.appendChild(row);
  }
  note.appendChild(box);
}
function invLabelsText(status, r, res) {
  let text = status === "done" ? "Printed." : `Not printed (${status}).`;
  const where = res && res.batches && res.batches.length ? " - " + res.batches.map((x) => x.name || x.batchId).join(", ") : "";
  const labels = res && Number.isFinite(Number(res.printedLabels)) ? Number(res.printedLabels) : res && res.printed && res.printed.length ? res.printed.reduce((t, p) => t + (p.total || 0), 0) : 0;
  const products = res && Number.isFinite(Number(res.printedProducts)) ? Number(res.printedProducts) : res && res.printed ? res.printed.length : 0;
  if (res && res.truncated) text = "The laptop answered, but its answer was too long to show - check the laptop's Last prints.";
  else if (labels > 0) text = `Printed ${labels} label(s) for ${products} product(s)${where}.`;
  else if (res && res.askPrompt) text = "Nothing printed yet:";
  else if (res && res.nothing) text = "Nothing to print - everything in the open batch is printed already.";
  else if (res && res.error) text = `Not printed: ${res.error}`;
  else if (r && r.reason) text = `Not printed: ${r.reason}`;
  if (res && Number(res.declined) > 0) text += ` Skipped on your answer: ${res.declined}.`;
  if (res && res.held && res.held.length) text += " Held (over the cap - print from the laptop):"; // B-1500: the names are a list under it (invHeldList)
  // B-2526 (v2.0.227): what the printer reported while printing, and the roll count.
  if (res && Array.isArray(res.trouble) && res.trouble.length) text += ` \u26a0 The printer reported a problem (${res.trouble.join(" | ")}) - check the last label's number and reprint what is missing.`;
  if (res && res.recordWarn) text += " ⚠ " + res.recordWarn;
  if (res && res.roll && labels > 0) text += ` ${res.roll}.`;
  return text;
}
async function invPrintLabels(answers = null) {
  const b = els.invPrintLabelsBtn, note = els.invPrintLabelsNote;
  if (!b || (b.disabled && !answers)) return;
  b.disabled = true; note.hidden = false; note.textContent = "Asking the laptop to print\u2026";
  try {
    const id = await sendCommand("printLabels", answers ? { approved: answers.approved, declined: answers.declined, ...(answers.rollAnyway && answers.rollAnyway.length ? { rollAnyway: answers.rollAnyway } : {}) } : {});
    const status = await waitFor(id);
    let text = status === "done" ? "Printed." : `Not printed (${status}).`;
    let ask = null;
    let rollShort = null;
    let heldItems = [];
    if (id) {
      const row = await sb(`commands?id=eq.${encodeURIComponent(id)}&select=result,reason`);
      const r = row.ok && Array.isArray(row.json) && row.json[0] ? row.json[0] : null;
      const res = r && r.result;
      text = invLabelsText(status, r, res);
      heldItems = res && Array.isArray(res.held) ? res.held : [];
      ask = res && res.askPrompt && Array.isArray(res.askPrompt.items) && res.askPrompt.items.length ? res.askPrompt : null;
      rollShort = res && res.rollShort && res.rollShortFnsku ? String(res.rollShortFnsku) : null; // B-2686
    }
    note.textContent = text;
    if (heldItems.length) { // B-1500 (v2.0.104): one line per held product, not a comma wall
      const ul = invNode("ul", "dash-ex");
      for (const h of heldItems.slice(0, 10)) ul.appendChild(invNode("li", null, (h.title || h.fnsku) + " x" + h.total));
      if (heldItems.length > 10) ul.appendChild(invNode("li", null, "+" + (heldItems.length - 10) + " more"));
      note.appendChild(ul);
    }
    if (ask) invLabelCapAsk(note, ask, (a) => invPrintLabels(a));
    // B-2686: the roll is short - Print anyway (this product, past the count) or New roll loaded (same confirm as the Stock tab button).
    if (rollShort) {
      const row = invNode("div", "dash-ex");
      const pa = invNode("button", "primary-btn", "Print anyway");
      pa.type = "button"; pa.dataset.rollAnyway = rollShort;
      pa.addEventListener("click", () => { pa.disabled = true; invPrintLabels({ ...(answers || {}), rollAnyway: [rollShort] }); });
      const nr = invNode("button", "secondary-btn", "New roll loaded");
      nr.type = "button"; nr.dataset.newRoll = "1";
      nr.addEventListener("click", async () => { const r = await labelNewRollConfirm(nr); if (r) { nr.replaceWith(invNode("span", null, r)); } });
      row.append(pa, nr);
      note.appendChild(row);
    }
  } catch (err) {
    note.textContent = `Not printed: ${err.message}`;
  } finally {
    b.disabled = false;
  }
}
if (els.invPrintLabelsBtn) els.invPrintLabelsBtn.addEventListener("click", () => invPrintLabels());
// B-2526 (v2.0.227): New label roll - the printing computer's roll counter starts again at a full roll.
async function invNewLabelRoll() {
  const b = els.invLabelRollBtn, note = els.invLabelRollNote;
  if (!b || b.disabled) return;
  if (!(await inPageConfirm(b, "Start the label roll count again at a full roll? Press this right after you load a new roll.", { yes: "New roll", no: "Cancel" }))) return;
  b.disabled = true; note.hidden = false; note.textContent = "Telling the laptop\u2026";
  try {
    const id = await sendCommand("labelsNewRoll");
    const status = await waitFor(id);
    let text = status === "done" ? "New roll set." : `Not set (${status}).`;
    if (id) {
      const row = await sb(`commands?id=eq.${encodeURIComponent(id)}&select=result,reason`);
      const r = row.ok && Array.isArray(row.json) && row.json[0] ? row.json[0] : null;
      const res = r && r.result;
      if (res && res.ok && res.rollWords) text = `New roll set - ${res.rollWords}.`;
      else if (res && res.error) text = `Not set: ${res.error}`;
      else if (r && r.reason) text = `Not set: ${r.reason}`;
    }
    note.textContent = text;
  } catch (err) {
    note.textContent = `Not set: ${err.message}`;
  } finally {
    b.disabled = false;
  }
}
if (els.invLabelRollBtn) els.invLabelRollBtn.addEventListener("click", () => invNewLabelRoll());
// B-2686: New roll from a roll-short card (Print labels note, Manual Print card). Same confirm + command as the button above.
// Returns the words to show, or "" when Zach cancelled.
async function labelNewRollConfirm(anchor) {
  if (!(await inPageConfirm(anchor, "Start the label roll count again at a full roll? Press this right after you load a new roll.", { yes: "New roll", no: "Cancel" }))) return "";
  try {
    const id = await sendCommand("labelsNewRoll");
    const status = await waitFor(id);
    if (id) {
      const row = await sb(`commands?id=eq.${encodeURIComponent(id)}&select=result,reason`);
      const r = row.ok && Array.isArray(row.json) && row.json[0] ? row.json[0] : null;
      const res = r && r.result;
      if (res && res.ok && res.rollWords) return `New roll set - ${res.rollWords}. Press Print again.`;
      if (res && res.error) return `Not set: ${res.error}`;
      if (r && r.reason) return `Not set: ${r.reason}`;
    }
    return status === "done" ? "New roll set. Press Print again." : `Not set (${status}).`;
  } catch (err) { return `Not set: ${err.message}`; }
}
// B-1457 / B-1458 (v2.0.96): the statuses a Target line can still be switched / cancelled in.
const TARGET_DEST_STATUSES_PHONE = new Set(["pending", "pool", "partial", "failed", "out_of_stock", "not_attempted"]);
// B-2203 (v2.0.176): the values a confirm card acts on, read again after Yes (inPageConfirmStill) - a redraw while the card was open
// (the run ended, the queue changed, the saved queue was resumed) refuses with a toast instead of acting on the old picture.
const movedToast = () => toast("That changed while you were being asked - look again, then press again.", true);
const liveRunSig = () => { const r = lastPayload && lastPayload.run; return r ? [r.queueId, r.startedAt, ["running", "paused", "collecting_urls", "aborting"].includes(r.status)] : null; };
const targetWaitingSig = () => { const p = lastPayload; return [liveRunSig(), !!(p && (p.lines || []).some((l) => l.retailer === "target" && TARGET_DEST_STATUSES_PHONE.has(l.status)))]; };
const savedQueueSig = () => { const q = lastPayload && lastPayload.savedQueue; return q ? [!!q.exists, q.savedAt || null, q.lineCount || 0] : null; };
els.targetDestHouseBtn.addEventListener("click", async () => {
  if (await inPageConfirmStill(els.targetDestHouseBtn, "Target orders still to come will ship to the HOUSE. Orders already placed keep where they went. Shopper picks the saved house address at Target checkout. Switch?", targetWaitingSig, null, movedToast)) sendCommand("targetDestHouse");
});
els.targetDestPrepBtn.addEventListener("click", async () => {
  if (await inPageConfirmStill(els.targetDestPrepBtn, "Target orders still to come will ship to the PREP CENTER. Orders already placed keep where they went. Shopper picks the saved prep center address at Target checkout. Switch?", targetWaitingSig, null, movedToast)) sendCommand("targetDestPrep");
});
els.abortBtn.addEventListener("click", async () => {
  if (await inPageConfirmStill(els.abortBtn, "Abort the run? Whatever is mid-purchase is interrupted.", liveRunSig, null, movedToast)) sendCommand("abort", {}, { press: { at: "control" } });
});
// B-2359 / B-2360 (v2.0.205): Generate and "Add an ASIN" are the Buy page tab bar's (remote/buy-tabs-view.js) - one place each.
// B-1741 (v2.0.127): Approve Adjusted - every undecided line in the adjusted list, after a confirm.
els.approveAllBtn.textContent = "Approve Adjusted";
els.approveAllBtn.addEventListener("click", async () => {
  const items = (lastPayload && lastPayload.buylist && lastPayload.buylist.items) || [];
  const redOut = self.ShopperAsinTroubleView ? self.ShopperAsinTroubleView.keep(items.filter((i) => i.section !== "offbeat" && !i.decision && !i.pastGoal && Number(i.adjustedQty) > 0), lastPayload) : null; // B-2871: red lines stay out
  const inList = redOut ? redOut.keep : items.filter((i) => i.section !== "offbeat" && !i.decision && !i.pastGoal && Number(i.adjustedQty) > 0);
  const redWords = redOut && redOut.words ? ` ${redOut.words}.` : "";
  if (!inList.length) { toast(redWords ? `Nothing approved:${redWords}` : "Nothing in this list has an adjusted quantity - generate a new list first."); return; }
  const n = inList.length;
  const costed = inList.every((i) => i.unitCost != null);
  const dollars = inList.reduce((sum, i) => sum + (Number(i.adjustedQty) > 0 && i.unitCost != null ? i.adjustedQty * i.unitCost : 0), 0);
  const bl = (lastPayload && lastPayload.buylist) || {};
  const goal = Number(bl.listGoal) || Number(lastPayload && lastPayload.day && lastPayload.day.neededToday) || 0;
  const mult = Number(bl.adjustedMultiple) || 3;
  const goalText = goal > 0 ? ` ${money(goal)}` : "";
  const msg = (costed ? `Approve ${n} line${n === 1 ? "" : "s"}, ${money(dollars)} total (${mult}\u00d7 today's goal${goalText})?` : `Approve ${n} line${n === 1 ? "" : "s"} in the adjusted list?`) + redWords;
  // B-2203: the count and dollars in the question are re-read after Yes - a list that changed while it was open is not approved on the old numbers.
  const approveSig = () => { const its = ((lastPayload && lastPayload.buylist && lastPayload.buylist.items) || []).filter((i) => i.section !== "offbeat" && !i.decision && !i.pastGoal && Number(i.adjustedQty) > 0 && !(self.ShopperAsinTroubleView && self.ShopperAsinTroubleView.isRed(i.asin, lastPayload))); return [its.length, its.reduce((t, i) => t + Number(i.adjustedQty) * (i.unitCost != null ? Number(i.unitCost) : 0), 0)]; };
  if (!(await inPageConfirmStill(els.approveAllBtn, msg, approveSig, null, movedToast))) return;
  sendCommand("buylistApproveAll");
});

// P-29. Four commands the laptop has always accepted with nothing on the
// phone to send them.
//
// `preview` matters most: the deploy README's own acceptance checklist
// says "a preview refresh arrives", and until now that step could not be
// performed from the phone at all.
els.previewBtn.addEventListener("click", () => { if (self.ShopperQueuePreview) self.ShopperQueuePreview.refresh({ tapped: true }); else sendCommand("preview"); }); // B-1927

// Destructive, so it confirms - same treatment as Abort.
els.discardSavedBtn.addEventListener("click", async () => {
  if (await inPageConfirmStill(els.discardSavedBtn, "Discard the saved queue? It cannot be brought back.", savedQueueSig, null, movedToast)) sendCommand("discardSaved");
});

// P-34: the ONLY place permission is ever requested, and it is a tap.
els.pushBtn.addEventListener("click", () => setupPush((msg, bad) => toast(msg, !!bad)));

// P-35. Two different jobs that are easy to confuse:
//   Refresh    - ask the relay for state again, right now.
//   Reload app - throw away the CACHED app.js / styles.css / config.js and
//                fetch them fresh. This is the one that matters after a
//                deploy: a Home Screen app has no address bar and no
//                reload button, so without this the only way to pick up a
//                new build is deleting the icon and re-adding it.
els.refreshBtn.addEventListener("click", async () => {
  els.refreshBtn.disabled = true;
  try {
    await poll();
    toast("Refreshed");
  } finally {
    els.refreshBtn.disabled = false;
  }
});

els.reloadBtn.addEventListener("click", () => {
  // A query string is what actually defeats the cache here; reload(true)
  // is non-standard and ignored by WebKit.
  const base = location.href.split("?")[0].split("#")[0];
  location.replace(base + "?r=" + Date.now());
});

els.tabDashboard.addEventListener("click", () => switchTab("dashboard"));
els.tabRun.addEventListener("click", () => switchTab("run"));
els.tabBuylist.addEventListener("click", () => switchTab("buylist"));
els.tabInventory.addEventListener("click", () => switchTab("inventory"));
els.tabFba.addEventListener("click", () => switchTab("fba"));
els.tabBelowMin.addEventListener("click", () => switchTab("belowmin"));
els.tabWizard.addEventListener("click", () => switchTab("wizard"));
els.tabCashFlow.addEventListener("click", () => switchTab("cashflow"));
els.tabCatalog.addEventListener("click", () => switchTab("catalog"));
els.tabBooks.addEventListener("click", () => switchTab("books"));
els.tabSettings.addEventListener("click", () => switchTab("settings"));
if (self.ShopperBooksView) self.ShopperBooksView.wire();
if (self.ShopperBelowMinView) self.ShopperBelowMinView.wire();
if (self.ShopperCashFlowView) self.ShopperCashFlowView.wire();
if (self.ShopperMarginView) self.ShopperMarginView.wire(); // B-2397 (v2.0.210)
if (self.ShopperCatalogView) self.ShopperCatalogView.wire();
// B-663 (v4.85): the arrivals line opens the Arrivals boxes on the Inventory tab.
function openArrivals() {
  switchTab("inventory");
  if (els.invArrivals && els.invArrivals.scrollIntoView) els.invArrivals.scrollIntoView({ block: "start" });
}
// B-662 (v4.85): the Bank view's way back.
els.bankBack.addEventListener("click", () => switchTab("dashboard"));
els.invFilter.addEventListener("input", () => renderInventory(lastPayload && lastPayload.inventory));
// B-465: a tile opens its bucket's table; the same tile closes it.
for (const tile of document.querySelectorAll(".inv-total[data-bucket]")) {
  const toggle = () => {
    invBucket = invBucket === tile.dataset.bucket ? null : tile.dataset.bucket;
    renderInventory(lastPayload && lastPayload.inventory);
  };
  tile.addEventListener("click", toggle);
  tile.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
}

// P-65 (v2.98): the end-of-queue report, phone-shaped. The desktop's own
// renderReport() is a dense <table> that does not fit here, so this mirrors
// its CONTENT model (urgent items first and loud, then the money summary,
// then one stacked section per outcome bucket) rather than its markup.
const REPORT_BUCKET_LABELS = {
  bought: "Bought",
  partial: "Partial",
  failed: "Failed",
  needsApproval: "Needs price check",
  // B-774 (v2.0.9): a safety cap never approved had no section.
  needsCapApproval: "Needs cap approval",
  outOfStock: "Out of stock",
  skippedNoUrl: "No source URL",
  skippedManualRetailer: "Manual buy (unsupported site)",
  skippedNoCost: "No cost data",
  notAttempted: "Not attempted",
  held: "Held - nothing ordered", // B-2276
  notNeeded: "Not needed",
  needsConfirmation: "Needs confirmation",
  notBought: "Not bought",
  skippedByUser: "Skipped by you",
};

function renderReport(run) {
  // B-776 (v2.0.9): once the queue is cleared on the laptop, the Run tab
  // keeps showing the LAST finished run's report (storage
  // shopperBuyQueueLastReport, projected as lastReport).
  const lr = (lastPayload && lastPayload.lastReport) || null;
  const own = run && run.report;
  const report = own || (lr && lr.report) || null;
  if (!report) {
    els.reportCard.hidden = true;
    return;
  }
  els.reportCard.hidden = false;
  if (els.reportHead) {
    els.reportHead.textContent = own ? "Run report" : `Last run report${lr && lr.finishedAt ? " · " + centralText(lr.finishedAt) : ""}`;
  }
  const parts = reportParts(report);
  els.reportUrgent.hidden = !parts.urgentCount;
  els.reportUrgent.innerHTML = parts.urgent;
  els.reportSummary.innerHTML = parts.summary;
  els.reportBuckets.innerHTML = parts.buckets;
}

// The report as three HTML strings (escaped), shared by the Run tab's card
// and the report sheet (remote/run-view.js).
function reportParts(report) {

  // The two lists that exist precisely because they are easy to miss - see
  // buildBuyQueueReport's own comment quoting Zach on reporting these
  // "boldly". Never truncated, never collapsed.
  const urgent = report.urgentTodo || [];
  const urgentHtml = urgent.length
    ? `<h3 class="report-urgent-head">Urgent - needs you (${urgent.length})</h3>` +
      urgent.map((t) => `<div class="report-urgent-item">${escapeHtml(plainNote(t.text))}</div>`).join("")
    : "";

  const v = report.verification || {};
  const pcv = report.prepCenterVerification;
  const checks = [];
  for (const key of ["replenPulse", "sellerboard"]) {
    const c = v[key];
    if (!c) continue;
    checks.push(
      `${escapeHtml(c.label)}: ${c.checked} checked, ${c.matched} matched${Number(c.shipped) > 0 ? ` (${Number(c.shipped)} lowered by shipments)` : ""}, ${c.fixed} fixed, ${c.stillWrong} still wrong` // B-2894
    );
  }
  if (pcv) {
    checks.push(
      `${escapeHtml(pcv.label)}: ${pcv.checked} checked, ${pcv.present} on the sheet, ${pcv.fixed} written by the re-check, ${pcv.missing} missing`
    );
  }

  const summaryHtml =
    `<div class="report-money">` +
    `<span>Spent <strong>${money(report.totalSpent)}</strong></span>` +
    `<span>Target ${money(report.spendTarget)}</span>` +
    `${report.shortfall > 0 ? `<span class="report-short">Short ${money(report.shortfall)}</span>` : ""}` +
    `</div>` +
    (checks.length ? `<div class="report-checks">${checks.map((c) => `<div>${c}</div>`).join("")}</div>` : "") +
    ((report.manualTodo || []).length
      ? `<details class="report-manual"><summary>To do by hand (${report.manualTodo.length})</summary>` +
        report.manualTodo.map((t) => `<div class="report-manual-item">${escapeHtml(plainNote(t))}</div>`).join("") +
        `</details>`
      : "");

  const buckets = report.buckets || {};
  const RL = self.ShopperRunLib || null;
  const bucketsHtml = Object.keys(REPORT_BUCKET_LABELS)
    .filter((k) => buckets[k])
    .map((k) => {
      const b = buckets[k];
      const rows = b.lines
        .map(
          (l) =>
            `<div class="report-line"><span class="report-line-asin">${escapeHtml(l.asin)}</span>` +
            `<span class="report-line-title">${escapeHtml(l.title)}</span>` +
            `<span class="report-line-qty">${l.boughtQty}/${l.qty} · ${money(l.spentDollars)}${RL && (l.endedOutOfStock || l.limitReached || l.recoveryDefect) ? ` · ${escapeHtml(RL.outcomeLabel(l, QUEUE_STATUS_LABELS))}` : ""}</span>` +
            `${l.stopReason || l.error ? `<span class="report-line-note">${escapeHtml(plainNote(l.stopReason || l.error))}</span>` : ""}</div>`
        )
        .join("");
      return (
        `<details class="report-bucket"><summary>${escapeHtml(REPORT_BUCKET_LABELS[k])} (${b.count})</summary>` +
        rows +
        (b.truncated ? `<div class="muted small">Showing ${b.lines.length} of ${b.count}.</div>` : "") +
        `</details>`
      );
    })
    .join("");
  return { urgent: urgentHtml, urgentCount: urgent.length, summary: summaryHtml, buckets: bucketsHtml };
}

// ------------------------------------------------------------- P-58
// Sounds, the phone's own implementation.
//
// The extension's four sounds cannot be reused as a mechanism: an MV3
// service worker cannot play audio at all, so background.js drives a hidden
// chrome.offscreen document, and chrome.offscreen does not exist in a
// browser or an installed PWA. The four .wav files themselves are also not
// worth shipping here - they are synthesized tones already (see the
// backlog's own note about swapping in real ones), so the same tones are
// generated with Web Audio instead: no binary assets to deploy, nothing to
// fetch, and it works with the app offline.
//
// ⚠ iOS is the real constraint, and it is the same shape as P-34's
// notification bug: Safari blocks audio that is not the direct result of a
// user gesture, silently. An AudioContext created and resumed inside a real
// tap keeps working afterwards, so the "Sounds: on" button is not a
// preference toggle with a side effect - the tap IS what makes sound
// possible at all. Kept off by default for that reason: a switch he has to
// press once, in the app, is honest; a setting that silently does nothing
// is the failure this pattern already produced once.
let audioCtx = null;
let soundsOn = !!store.get("soundsOn");
const SOUND_SPECS = {
  "order-placed": [[880, 0.09], [1320, 0.13]],
  "chunk-complete": [[660, 0.08], [990, 0.11]],
  "queue-finished": [[523, 0.12], [659, 0.12], [784, 0.22]],
  alert: [[440, 0.16], [330, 0.24]],
};

function primeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return true;
}

function playSound(kind) {
  if (!soundsOn || !audioCtx || audioCtx.state !== "running") return;
  const spec = SOUND_SPECS[kind];
  if (!spec) return;
  let at = audioCtx.currentTime + 0.01;
  for (const [freq, dur] of spec) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, at);
    // Ramped, not switched: a bare start/stop on a sine is an audible click.
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.22, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.02);
    at += dur;
  }
}

function renderSoundButton() {
  if (!els.soundBtn) return;
  const lab = els.soundBtn.querySelector(".pn-flabel"); // B-2659: the drawer footer button is an icon + a short label
  if (lab) lab.textContent = soundsOn ? "Sound on" : "Sound off";
  else els.soundBtn.textContent = soundsOn ? "Sounds: on" : "Sounds: off";
  els.soundBtn.classList.toggle("active", soundsOn);
}

// The phone has poll-based state and no event stream, so a sound has to be
// driven by DIFFING one payload against the last - never by "the payload
// says bought", which would fire on every tick for the rest of the run.
// Deliberately silent on the very first payload after opening the app: the
// whole run's history arrives at once there, and replaying it as a burst of
// sounds would be noise, not information.
let prevSoundState = null;

function soundStateOf(p) {
  const run = p.run || null;
  const lines = {};
  for (const l of p.lines || []) lines[l.lineId] = l.status;
  return {
    status: (run && run.status) || "",
    totalSpent: (run && run.totalSpent) || 0,
    promptKind: p.prompt ? p.prompt.kind : null,
    lines,
  };
}

const SOUND_DONE_STATUSES = new Set(["bought", "confirmed_bought", "partial", "assumed_met"]);
const SOUND_END_STATUSES = new Set(["done", "aborted", "error"]);

function maybePlaySounds(p) {
  const next = soundStateOf(p);
  const prev = prevSoundState;
  prevSoundState = next;
  if (!prev || !soundsOn) return;

  // A run that just ended outranks everything else that happened on the
  // same tick - one sound per tick, the most important one.
  if (SOUND_END_STATUSES.has(next.status) && !SOUND_END_STATUSES.has(prev.status)) {
    playSound("queue-finished");
    return;
  }
  // A prompt that has just appeared is the one thing that actually needs
  // him; same transition-only rule the push notification uses.
  if (next.promptKind && next.promptKind !== prev.promptKind) {
    playSound("alert");
    return;
  }
  const finished = Object.keys(next.lines).some(
    (id) => SOUND_DONE_STATUSES.has(next.lines[id]) && !SOUND_DONE_STATUSES.has(prev.lines[id] || "")
  );
  if (finished) {
    playSound("chunk-complete");
    return;
  }
  if (next.totalSpent > prev.totalSpent) playSound("order-placed");
}

// B-1233 (v2.0.73): the bottom tab bar is gone (the phone's navigation is the
// sidebar in remote/phone-nav.js), and with it the measure of that bar's height
// the Pricing tab's Send bar sat on.

// B-1074 (v2.0.55): the phone opens on the tab Zach was on last (and, within
// 30 minutes, where he had scrolled to) - remembered on THIS phone only
// (localStorage through store, which is try/catch'd: private mode = default tab).
const LAST_VIEW_KEY = "shopperLastView";
const LAST_VIEW_TABS = ["dashboard", "run", "buylist", "inventory", "helper", "bags", "fba", "wizard", "belowmin", "catalog", "cashflow", "books", "settings", "daily", "manualbuy", "blacklist", "booksrules", "runstatus", "runreviews", "competitors", "leads", "asinscore", "reimb", "notifs"]; // B-2701: + ASIN Scorecard. B-2103: + Tracked Leads. B-2043: + Competitor ASINs. B-1792 (v2.0.135): + the pages the phone gained (bank stays out: it maps to Home) /* B-2804: + the bell's Notifications page (notifs). */
const LAST_VIEW_SCROLL_MS = 30 * 60000;
const FRESH_OPEN_MS = 15 * 60000; // B-3073 (Zach 12/29): away this long = a fresh open (Pipeline)
let currentTab = "run";
let pendingScrollY = null;
function rememberView() {
  store.set(LAST_VIEW_KEY, { tab: currentTab, y: Math.max(0, Math.round(window.scrollY || 0)), at: Date.now() });
}
function restoreLastView(now = Date.now(), v = store.get(LAST_VIEW_KEY)) {
  if (!v || typeof v !== "object" || !LAST_VIEW_TABS.includes(v.tab)) return null;
  if (v.tab === "notifs") { let seen = ""; try { seen = localStorage.getItem("shopperBellSeen") || ""; } catch (e) { /* none */ } if (seen !== "1") return null; } // B-2804: this phone never saw the bell's table (it is not there yet) = no way into its page
  const y = Number(v.y) || 0;
  const fresh = Number(v.at) > 0 && now - Number(v.at) < LAST_VIEW_SCROLL_MS;
  switchTab(v.tab);
  // The pane is empty until the first payload lands; renderPayload() scrolls then.
  pendingScrollY = fresh && y > 0 ? y : null;
  return v.tab;
}
let rememberTimer = 0;
window.addEventListener("scroll", () => {
  clearTimeout(rememberTimer);
  rememberTimer = setTimeout(rememberView, 400);
}, { passive: true });
window.addEventListener("pagehide", rememberView);
document.addEventListener("visibilitychange", () => { if (document.hidden) rememberView(); });

function switchTab(which) {
  // B-1074: the Bank view belongs to Home (no tab button of its own).
  const was = currentTab; // B-2285 item 1
  currentTab = which === "bank" ? "dashboard" : which;
  if (which === "inventory" && was !== "inventory" && !invBucket) { invBucket = "house"; renderInventory(lastPayload && lastPayload.inventory); } // B-2510: entering Pipeline after closing the tile reopens House (and draws it)
  rememberView();
  // B-874 (v2.0.24): the top bar names the tab ("SHOPPER Run").
  if (self.ShopperTopbar) self.ShopperTopbar.tab(which);
  els.runPane.hidden = which !== "run";
  els.buylistPane.hidden = which !== "buylist";
  els.inventoryPane.hidden = which !== "inventory";
  els.dashboardPane.hidden = which !== "dashboard";
  els.fbaPane.hidden = which !== "fba";
  els.belowMinPane.hidden = which !== "belowmin";
  els.wizardPane.hidden = which !== "wizard";
  els.tabWizard.classList.toggle("active", which === "wizard");
  // B-765 (v2.0.8): the Cash tab; its charts are drawn at the pane's real width.
  els.cashFlowPane.hidden = which !== "cashflow";
  els.tabCashFlow.classList.toggle("active", which === "cashflow");
  if (which === "cashflow" && self.ShopperCashFlowView) self.ShopperCashFlowView.shown();
  if (which === "cashflow" && self.ShopperMarginView) self.ShopperMarginView.shown(); // B-2397 (v2.0.210)
  if (which === "cashflow" && self.ShopperGoalView) self.ShopperGoalView.shown(); // B-2560 (v2.0.232)
  if (which === "cashflow" && self.ShopperFixedView) self.ShopperFixedView.shown(); // B-2962 (V2)
  // B-1023 (v2.0.49): the Catalog tab.
  els.catalogPane.hidden = which !== "catalog";
  els.tabCatalog.classList.toggle("active", which === "catalog");
  // B-1232 (v2.0.73): the Books tab.
  els.booksPane.hidden = which !== "books";
  els.tabBooks.classList.toggle("active", which === "books");
  if (which === "books" && self.ShopperBooksView) self.ShopperBooksView.shown();
  // B-1501 (v2.0.104): the Settings tab.
  els.settingsPane.hidden = which !== "settings";
  els.tabSettings.classList.toggle("active", which === "settings");
  if (which === "settings" && self.ShopperSettingsView) self.ShopperSettingsView.shown();
  if (which === "settings" && self.ShopperPushSubsView) { try { self.ShopperPushSubsView.shown(); } catch (e) { /* B-2924: one card must not break Settings */ } }
  // B-662 (v4.85): the Bank view is part of the Dashboard (no tab button of its own).
  els.bankPane.hidden = which !== "bank";
  if (which === "bank" && self.ShopperBankChart) { try { self.ShopperBankChart.shown(); } catch (e) { /* B-2717 */ } }
  if (which === "bank") scrollAppTop();
  els.tabFba.classList.toggle("active", which === "fba");
  els.tabBelowMin.classList.toggle("active", which === "belowmin");
  // The chart is drawn at the pane's real width, which is 0 while hidden.
  if (which === "fba" && self.ShopperFbaView) self.ShopperFbaView.shown();
  els.tabDashboard.classList.toggle("active", which === "dashboard" || which === "bank");
  els.tabRun.classList.toggle("active", which === "run");
  els.tabBuylist.classList.toggle("active", which === "buylist");
  els.tabInventory.classList.toggle("active", which === "inventory");
  // B-1792 (v2.0.135): the new panes (remote/pages-view.js) and the generated drawer's marked row (remote/phone-nav-list.js).
  if (self.ShopperPhonePages) self.ShopperPhonePages.switched(which);
  if (self.ShopperPhoneNavList) self.ShopperPhoneNavList.setActive(which);
  // B-2285 items 1 + 4: a real page change opens at the top (so the header and its menu button stay on screen); the header follows the page at once.
  if (currentTab !== was && which !== "bank") scrollAppTop();
  if (currentTab !== was && was === "buylist" && session && deviceId && lastPayload) { readFresh(true); poll().catch(() => {}); } // B-2984: the other pages were last read up to a minute ago
  renderLiveness(lastPayload && lastPayload.liveness);
}

// ------------------------------------------------ B-459: Inventory (read-only)
//
// Every figure is what the laptop's pipeline last STORED (lib/remote-
// inventory.js projects it; nothing here adds, merges or re-dates). Built
// with textContent only. Rebuilt only when the projection or the filter
// changes, so the 3-second poll never fights the filter box.
let lastInventoryKey = "";

// B-2802: the small copy button beside an ASIN (lib/copy-button.js - the phone copy bundled in catalog-lib.js / belowmin-lib.js, no third copy).
// A sibling of / next to the ASIN text, never part of it. null when there is no ASIN or the helper is not loaded.
function invCopyAsin(asin) {
  const a = String(asin == null ? "" : asin).trim();
  const lib = self.ShopperCatalog || self.ShopperPrice;
  if (!a || !lib || typeof lib.makeCopyButton !== "function") return null;
  return lib.makeCopyButton(document, { value: a, what: "ASIN", className: "s-plain-btn" });
}
function invNode(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

// B-2522: a product title that opens the product's Amazon listing when tapped (remote/title-links.js).
function invTitleNode(tag, cls, r) {
  const n = invNode(tag, cls, r.title || r.asin);
  if (self.ShopperTitleLinks) self.ShopperTitleLinks.mark(n, r.asin);
  // B-2666: the listing photo leads the title (a fragment: both land in the row's own flex line / table cell).
  if (!self.ShopperRowThumbs) return n;
  const f = document.createDocumentFragment();
  f.appendChild(self.ShopperRowThumbs.node(r.th, r.asin));
  f.appendChild(n);
  return f;
}

// B-2678: the table cells' title + photo as two parts (the cell lays them out as photo | column, never a float).
function invTitleParts(tag, cls, r) {
  const title = invNode(tag, cls, r.title || r.asin);
  if (self.ShopperTitleLinks) self.ShopperTitleLinks.mark(title, r.asin);
  return { thumb: self.ShopperRowThumbs ? self.ShopperRowThumbs.node(r.th, r.asin) : null, title };
}


// B-645 (v4.84): partial units as a fraction ("1,060 1/3"). A copy of
// lib/unit-fraction.js formatUnitsFraction (this page is a classic script);
// test/v484-build.test.mjs runs both over the same values.
function shopperUnitsFraction(v) {
  const x = Number(v);
  if (!Number.isFinite(x)) return "0";
  const sign = x < 0 ? "-" : "";
  const a = Math.abs(x);
  let whole = Math.floor(a + 1e-9);
  const frac = a - whole;
  if (frac < 0.0005) return sign + whole.toLocaleString("en-US");
  if (1 - frac < 0.0005) return sign + (whole + 1).toLocaleString("en-US");
  let best = null;
  for (const d of [2, 3, 4, 5, 6, 8, 10, 12]) {
    const num = Math.round(frac * d);
    if (num <= 0 || num >= d) continue;
    const err = Math.abs(frac - num / d);
    if (!best || err < best.err - 1e-9) best = { num, d, err };
  }
  if (!best) {
    whole = Math.round(a);
    return (whole === 0 ? "" : sign) + whole.toLocaleString("en-US");
  }
  const gcd = (p, q) => (q ? gcd(q, p % q) : p);
  const g = gcd(best.num, best.d);
  const f = `${best.num / g}/${best.d / g}`;
  return sign + (whole ? `${whole.toLocaleString("en-US")} ${f}` : f);
}
self.shopperUnitsFraction = shopperUnitsFraction;

function invUnits(v) {
  return shopperUnitsFraction(Number(v) || 0);
}

function invDay(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T12:00:00");
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function invAgo(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "never";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  return h < 48 ? h + " h ago" : Math.round(h / 24) + " days ago";
}

function invArrivalBox(title, box, tone, kind) {
  const wrap = invNode("div", "inv-box" + (tone ? " inv-box-" + tone : ""));
  const head = invNode("div", "inv-box-head");
  head.appendChild(invNode("b", null, title));
  head.appendChild(invNode("span", "count", box.rowCount + " product(s) · " + invUnits(box.units) + "u"));
  wrap.appendChild(head);
  if (box.why && self.ShopperInfoTip) self.ShopperInfoTip.add(head.querySelector("b"), box.why, { id: "arr-why:" + title }); // B-2069 (v2.0.158)
  else if (box.why) wrap.appendChild(invNode("div", "muted inv-box-why", box.why)); // B-1817
  if (!box.rows.length) {
    wrap.appendChild(invNode("div", "muted", "Nothing."));
    return wrap;
  }
  for (const r of box.rows) {
    const row = invNode("div", "line inv-arrival" + (r.destination === "prep" ? " dest-prep" : r.destination === "house" ? " dest-house" : "")); // B-801 (v2.0.10)
    const top = invNode("div", "inv-row-top");
    top.appendChild(invTitleNode("span", "inv-title", r));
    row.appendChild(top);
    // B-2691: line 2 = the facts that matter - units, where, carrier, how much of the chunk is delivered (Receive lives under the ▾).
    const facts = invNode("div", "arr-facts");
    facts.appendChild(invNode("b", "inv-units", invUnits(r.units) + "u" + (r.itemsOpen != null && Math.abs(r.units - Math.round(r.units)) > 0.0005 ? " (" + invUnits(r.itemsOpen) + " items)" : ""))); // B-1820
    const whereWord = r.destination === "prep" ? "to Prep" : r.destination === "house" ? "to House" : "";
    if (whereWord) facts.appendChild(invNode("span", "arr-where", whereWord));
    if (r.carrier && r.carrier !== "not shipped yet" && self.ShopperCarrierLogos) facts.appendChild(self.ShopperCarrierLogos.node(r.carrier, { height: 18 }));
    else facts.appendChild(invNode("span", "muted", r.carrier || "carrier not read yet"));
    if (kind !== "setwait") {
      const dv = Number(r.delivered) || 0;
      facts.appendChild(invNode("span", dv > 0 ? "arr-delivered" : "arr-delivered muted", dv > 0 ? invUnits(dv) + " of " + invUnits(dv + (Number(r.units) || 0)) + " delivered" : "none delivered yet"));
    }
    if (r.daysLate > 0) facts.appendChild(invNode("span", "arr-late", r.daysLate + "d late"));
    row.appendChild(facts);
    const bits = [r.asin, r.retailer, whereWord];
    if (r.date) bits.push((r.isGuess ? "~" : "") + invDay(r.date));
    row.appendChild(invNode("div", "l-meta", bits.filter(Boolean).join(" · ")));
    // v4.74 (B-569): last update, and "It arrived" + date (every row since B-691).
    if (self.ShopperParity) self.ShopperParity.decorateArrival(row, r, kind || "");
    wrap.appendChild(row);
  }
  if (box.rowCount > box.rows.length) wrap.appendChild(invNode("div", "muted", "+" + (box.rowCount - box.rows.length) + " more on the laptop"));
  return wrap;
}

// B-2852 (Part H, phone): the Prep Helper tile - third, always shown. The figure, "No batches out", one badge per batch out (remote/helper-send-view.js).
function invPaintHelperTile(inv) {
  const S = self.ShopperHelperSend;
  if (S) { S.paintTile(inv, invUnits); return; }
  const fig = document.getElementById("invHelper");
  if (fig) fig.textContent = inv && inv.available ? invUnits(Number(inv.totals && inv.totals.helper) || 0) : "-";
}

// B-2879: today's units still arriving, per carrier, under the House and Prep figures (and one muted line on In transit when some have no destination).
// inv.dueToday = arrivalsTodayByDest from the computer (lib/arrivals-today-by-dest.js). Missing (the computer is on an older version) = nothing shown.
function invPaintDueToday(inv) {
  const d = inv && inv.available ? inv.dueToday : null;
  const L = self.ShopperCarrierLogos;
  const txt = (cls, t, title) => { const s = invNode("span", cls, t); if (title) s.title = title; return s; };
  const paint = (id, dest) => {
    const box = document.getElementById(id);
    if (!box) return;
    box.textContent = "";
    box.title = "";
    if (!d || typeof d !== "object") return;
    if (d.known === false) { box.appendChild(txt("inv-today-empty", "Arriving today: not known")); return; }
    const list = dest && Array.isArray(dest.byCarrier) ? dest.byCarrier : [];
    if (!list.length) { box.appendChild(txt("inv-today-empty", "None left today", "Nothing more arriving today")); return; }
    box.title = "Still arriving today";
    box.appendChild(self.ShopperPipeV2 ? self.ShopperPipeV2.head(invUnits(dest.units) + " due today") : txt("inv-today-label", "Arriving today", "Still arriving today")); // B-2958
    let shown = list, more = null;
    if (list.length > 4) { // the 3 largest NAMED carriers, then one "+N more" line (N = named carriers left; the unnamed words are summed into the units)
      const named = list.filter((c) => c.carrier !== "" && c.carrier !== "not shipped yet");
      shown = named.slice(0, 3);
      const rest = list.filter((c) => shown.indexOf(c) < 0);
      const restUnits = invUnits(rest.reduce((s, c) => s + (Number(c.units) || 0), 0));
      const moreNamed = named.length - shown.length;
      more = moreNamed > 0 ? "+" + moreNamed + " more carriers, " + restUnits + " units" : "+" + restUnits + " units, carrier not known yet";
    }
    if (L && L.unitsRow) box.appendChild(L.unitsRow(shown, { fmt: invUnits, wide: 10, square: 14 }));
    else box.appendChild(txt("inv-today-words", shown.map((c) => (c.carrier || "carrier not read yet") + " " + invUnits(c.units)).join(" \u00b7 ")));
    if (more) box.appendChild(txt("inv-today-more", more));
  };
  paint("invHouseToday", d && d.house);
  paint("invPrepToday", d && d.prep);
  const t = document.getElementById("invTransitToday");
  if (t) {
    const u = d && d.known !== false ? Number(d.noDestination) || 0 : 0;
    t.hidden = !(u > 0.0005);
    t.textContent = u > 0.0005 ? invUnits(u) + " arriving today, destination unknown" : "";
  }
}

function renderInventory(inv) {
  if (self.ShopperOwed) Promise.resolve().then(() => self.ShopperOwed.paint(inv)); // B-3037: after the rows are drawn (also when nothing changed)
  // v4.74: rows now carry inputs (count, expiry, It arrived date) - never
  // rebuild under a finger that is typing (P-36's rule).
  if (isBeingEdited(els.inventoryPane)) return;
  // B-1339 (v2.0.79): FNSKU / older order numbers per product reach the Stock search.
  if (self.ShopperStockSearch && self.ShopperStockSearch.setFind) self.ShopperStockSearch.setFind(inv && inv.find);
  if (self.ShopperPipeV2) self.ShopperPipeV2.paint(inv, lastPayload && lastPayload.dashboard, invUnits); // B-2958: before the "nothing changed" return - the values and Needs you come from the dashboard part
  const filter = (els.invFilter.value || "").trim().toLowerCase();
  const key = JSON.stringify(inv || null, (k, v) => (k === "liveSync" ? undefined : v)) + "|" + JSON.stringify((lastPayload && lastPayload.houseExpiry) || null) + "|" + filter + "|" + invBucket;
  if (key === lastInventoryKey) return;
  lastInventoryKey = key;
  els.invArrivals.textContent = "";
  els.invRows.textContent = "";
  if (!inv || !inv.available) {
    els.invAsOf.textContent = inv
      ? "Nothing on file yet - run a refresh on the laptop's Inventory Pipeline page."
      : "Waiting for the laptop to send inventory (needs Shopper v4.49 on the laptop).";
    els.invHouse.textContent = els.invPrep.textContent = els.invTransit.textContent = "-";
    invPaintHelperTile(null); // B-2852
    invPaintDueToday(null); // B-2879
    els.invArrivalsCount.textContent = els.invProductCount.textContent = "";
    renderInvBucket(null);
    return;
  }
  const invAsOfText = "As of the laptop's last pipeline refresh, " + invAgo(inv.generatedAt) + " (" + new Date(inv.generatedAt).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT).";
  // B-1088 (v2.0.55): one "Updated N min ago" line; the sentence behind its ⓘ (remote/updated-line.js).
  if (self.ShopperUpdated) self.ShopperUpdated.set(els.invAsOf, { at: inv.generatedAt, detail: invAsOfText });
  else els.invAsOf.textContent = invAsOfText;
  els.invHouse.textContent = invUnits(inv.totals.house);
  els.invPrep.textContent = invUnits(inv.totals.prep);
  els.invTransit.textContent = invUnits(inv.totals.inTransit);
  invPaintHelperTile(inv); // B-2827 / B-2852: the Prep Helper tile - third, always shown, one badge per batch out
  invPaintDueToday(inv); // B-2879
  if (self.ShopperPipeV2) self.ShopperPipeV2.figureSize(); // B-2958
  renderInvBucket(inv);

  const a = inv.arrivals;
  if (!a) {
    els.invArrivalsCount.textContent = "";
    els.invArrivals.appendChild(invNode("div", "muted", "The arrivals report was not built on the last refresh."));
  } else {
    const c = a.counts;
    // B-1073 (v2.0.55): the heading shows how many rows (the section folds to it); the "~" note moved under it.
    els.invArrivalsCount.textContent = String((c.overdue || 0) + (c.today || 0) + (c.tomorrow || 0) + (c.later || 0) + (c.undated || 0) + (c.setWait || 0) + (c.setPart || 0));
    if (self.ShopperInfoTip) self.ShopperInfoTip.add(els.invArrivalsCount.parentNode, c.guessed ? "~ = estimated from past lead time" : "", { id: "arr-guess" }); // B-2069 (v2.0.158)
    else if (c.guessed) els.invArrivals.appendChild(invNode("p", "muted small", "~ = estimated from past lead time"));
    if (a.overdue.rowCount) els.invArrivals.appendChild(invArrivalBox("Overdue", a.overdue, "bad", "overdue"));
    els.invArrivals.appendChild(invArrivalBox("Today", a.today, "good"));
    els.invArrivals.appendChild(invArrivalBox("Tomorrow", a.tomorrow));
    for (const b of a.later) els.invArrivals.appendChild(invArrivalBox(invDay(b.day), b));
    if (a.laterDayCount > a.later.length) els.invArrivals.appendChild(invNode("div", "muted", "+" + (a.laterDayCount - a.later.length) + " more day(s) on the laptop"));
    if (a.undated.rowCount) els.invArrivals.appendChild(invArrivalBox("No date yet", a.undated));
    if (a.setWait && a.setWait.rowCount) els.invArrivals.appendChild(invArrivalBox("Here - waiting for the other set part", a.setWait, null, "setwait")); // B-2514
    if (a.setPart && a.setPart.rowCount) els.invArrivals.appendChild(invArrivalBox("Other set parts - mark when they arrive", a.setPart, null, "setpart")); // B-2623
  }

  // B-1309 (v2.0.78): the same words as the Stock tab's search (remote/stock-search.js) - every word, any order.
  const ss = self.ShopperStockSearch;
  const words = ss ? ss.tokens(filter) : [];
  const rows = inv.rows.filter((r) => !filter || (ss ? ss.matches(r.asin + " " + (r.title || "") + " " + ((inv.find && inv.find[String(r.asin).toUpperCase()]) || ""), words) : r.asin.toLowerCase().includes(filter) || (r.title || "").toLowerCase().includes(filter)));
  els.invProductCount.textContent = "(" + (filter ? rows.length + " of " : "") + inv.productCount + ")";
  // With the search module every product is drawn and it hides the misses as he types
  // (so the "N of M" beside the box stays the same before and after a redraw).
  for (const r of ss ? inv.rows : rows) {
    // B-1076 (v2.0.55): one line per product; its controls open on a tap (remote/stock-sections.js).
    if (self.ShopperStockSections) {
      els.invRows.appendChild(self.ShopperStockSections.productRow(r, { units: invUnits, receiveButton: invReceiveButton, packingButton: invPackingButton, shadeLabels: inv.shadeLabels }));
      continue;
    }
    const row = invNode("div", "line inv-product");
    const top = invNode("div", "inv-row-top");
    top.appendChild(invTitleNode("span", "inv-title", r));
    row.appendChild(top);
    const nums = invNode("div", "inv-nums");
    nums.appendChild(invNode("span", "inv-n inv-house" + (r.house < 0 ? " inv-neg" : ""), "House " + invUnits(r.house)));
    nums.appendChild(invNode("span", "inv-n inv-prep" + (r.prep < 0 ? " inv-neg" : ""), "Prep " + invUnits(r.prep)));
    nums.appendChild(invNode("span", "inv-n inv-transit", "Transit " + invUnits(r.inTransit)));
    row.appendChild(nums);
    const meta = invNode("div", "l-meta", r.asin);
    { const cb = invCopyAsin(r.asin); if (cb) meta.appendChild(cb); } // B-2802
    row.appendChild(meta);
    // v4.74 (B-570/B-571): pencil count + house expiry date.
    if (self.ShopperParity) self.ShopperParity.decorateProduct(row, r);
    els.invRows.appendChild(row);
  }
  if (inv.rowsTruncated) els.invRows.appendChild(invNode("div", "muted", "Showing the " + inv.rows.length + " largest - the rest are on the laptop."));
}

// B-465 (v4.50). One bucket's products, largest first. Read-only, from the
// rows the laptop already sent - nothing is fetched or re-added here.
const INV_BUCKETS = {
  house: { field: "house", label: "House" },
  prep: { field: "prep", label: "Prep" },
  helper: { field: "helper", label: "Prep Helper" }, // B-2827 (B-2852: the tile and the list carry the page's name)
  transit: { field: "inTransit", label: "In transit" },
};

function invBucketRows(rows, bucket) {
  const b = INV_BUCKETS[bucket];
  if (!b) return [];
  return (rows || [])
    .filter((r) => Number(r[b.field]) !== 0 && Number.isFinite(Number(r[b.field])))
    .sort((x, y) => Number(y[b.field]) - Number(x[b.field]));
}

// B-840 (v2.0.21): "Receive" - count a delivery a chunk at a time (remote/receive-count.js).
// The tally lives on this phone only. Nothing is sent until Zach answers "Yes, set it";
// then it goes as the SAME setCount command the pencil uses (the laptop owns the rule).
function invReceiveError(status) {
  if (status === "not sent") return "The command did not reach the laptop, so nothing was saved.";
  if (status === "timeout") return "The laptop did not answer, so nothing is confirmed. Check the Pipeline page before you try again.";
  if (status === "rejected") return "The laptop refused it, so nothing was saved.";
  if (status === "error") return "The laptop could not save it.";
  return "The laptop answered \"" + status + "\", so nothing was saved.";
}

// B-843 (v2.0.22): the tally follows Zach between the phone and the laptop. A tally edited here is sent
// to the laptop (the quiet command receiveTallySet, newest edit per product wins); what the laptop holds
// arrives in every inventory payload (inventory.receiveTallies) and is merged in. Without the laptop the
// tally still works on its own, as before.
// B-2003 (v2.0.151): every edit also says what it was made ON, so the laptop lays only the CHANGE over what it holds
// now (lib/receive-phone-rebase.js) - a tap on an out-of-date copy no longer brings back a cleared count or takes away
// the other computer's add. `chain` per product, newest first: the lists this phone sent that the laptop has not
// answered for yet, then the last list the laptop is known to hold (a payload's entry, or a sent list it has reached).
// The laptop takes the newest one it has reached as the base. `unsent` = an edit whose command never left the phone
// (no signal): it goes again, made on the same chain, before a payload's newer clear can drop it here (B-2015).
// `had` = the products this phone held a count for when it started (or has counted since): a count this phone starts
// from nothing, before it has heard from the laptop, is made on "nothing" - the laptop adds it to what it holds.
// B-2032 (v2.0.152): a command whose POST got no answer may still have landed (the row was saved, the answer was lost on
// the way back). Sent again on its old bases, the laptop would lay its taps over a list that already has them - counted
// twice. So such a command is IN DOUBT (`doubt`, per product: its random tag `sid` + what was sent) until this phone has
// asked the commands table whether the row is there (rcSyncAsk, at the next payload - the network works then): there
// and not refused = it was sent (its list heads the chain, as for an answered command); not there, or refused = it never
// ran (it goes again on its old bases, as before). Until then nothing more goes out, and no payload is merged in while
// an edit is waiting, out or in doubt (`held` = the newest one, merged once they are answered - the chain must take the
// sent list before it takes the laptop's entry, and an edit goes on the bases it was made on). No answer to the question RC_SYNC_ASK_MAX times = as v2.0.151 (never ran).
const rcSync = { started: false, pending: new Map(), timer: null, lastSent: new Map(), chain: new Map(), unsent: new Map(), had: new Set(), sending: 0, doubt: new Map(), held: null, asking: false, asks: 0 };
const RC_SYNC_BULK_MAX = 100;
const RC_SYNC_CHAIN_MAX = 8;
const RC_SYNC_ASK_MAX = 3;
const RC_SYNC_TIMEOUT_MS = 20000; // B-2039: a send / question that never answers ends here (send = in doubt, question = failed)
const rcSyncSid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); // B-2032: the command's tag
const rcSyncTrim = (c) => (c.length > RC_SYNC_CHAIN_MAX ? c.slice(0, RC_SYNC_CHAIN_MAX - 1).concat(c[c.length - 1]) : c); // the known end stays
function rcSyncSend(e, bases) {
  if (!bases && !rcSync.chain.has(e.asin) && !rcSync.had.has(e.asin) && !rcSync.pending.has(e.asin)) bases = [{ chunks: [], at: 0 }];
  if (e.chunks && e.chunks.length) rcSync.had.add(e.asin);
  if (bases) e = { ...e, bases };
  rcSync.pending.set(e.asin, e);
  clearTimeout(rcSync.timer);
  rcSync.timer = setTimeout(rcSyncFlush, 600);
}
function rcSyncFlush() {
  rcSync.timer = null;
  if (rcSync.sending > 0) { rcSync.timer = setTimeout(rcSyncFlush, 600); return; } // B-2003: one command out at a time - the next one's bases need this one's list at the head of the chain
  if (rcSync.doubt.size) return; // B-2032: nothing goes out until this phone knows whether the lost one landed (rcSyncAsk re-arms)
  const edits = [...rcSync.pending.values()];
  rcSync.pending.clear();
  const at = Date.now();
  const one = (e) => {
    const o = { asin: e.asin, chunks: e.chunks, updatedAt: e.updatedAt };
    const bases = e.bases || rcSync.chain.get(e.asin) || rcSync.unsent.get(e.asin); // B-2003: none known (a reload) = the whole list, as before
    if (bases && bases.length) o.bases = rcSyncTrim(bases);
    return o;
  };
  for (const e of edits) rcSync.lastSent.set(e.asin, { at, updatedAt: e.updatedAt });
  for (let i = 0; i < edits.length; i += RC_SYNC_BULK_MAX) {
    const part = edits.slice(i, i + RC_SYNC_BULK_MAX).map(one);
    // one edit keeps the old shape (an older laptop build understands it); several ride as `edits` (B-1921)
    const sid = rcSyncSid();
    rcSync.sending++;
    // B-2032: null = no answer (the row may still have landed: in doubt); undefined = never left (no laptop paired)
    sendCommand("receiveTallySet", part.length === 1 ? { ...part[0], sid } : { edits: part, sid }, { quiet: true, timeoutMs: RC_SYNC_TIMEOUT_MS }).then((id) => (id ? rcSyncSent(part, true) : id === null ? rcSyncDoubt(part, sid) : rcSyncSent(part, false))).catch(() => {}).finally(() => { rcSync.sending--; rcSyncLetHeld(); });
  }
}
// B-2003: a command left the phone (its list heads the chain) or did not (it goes again before the next payload is merged)
function rcSyncSent(part, left) {
  for (const o of part) {
    if (!left) { if (!rcSync.unsent.has(o.asin)) rcSync.unsent.set(o.asin, o.bases || null); continue; } // the OLDEST edit that never left: what it was made on
    rcSync.unsent.delete(o.asin);
    if (!o.bases) continue; // sent without a base: the chain starts at the next payload
    rcSync.chain.set(o.asin, rcSyncTrim([{ chunks: o.chunks.slice(), at: o.updatedAt }, ...(rcSync.chain.get(o.asin) || o.bases)]));
  }
}
// B-2032: a command that got no answer - in doubt until rcSyncAsk knows
function rcSyncDoubt(part, sid) {
  for (const o of part) rcSync.doubt.set(o.asin, { sid, o });
}
// B-2032: a payload that waited: in doubt, ask first; edits made before it go first (on the bases they were made on);
// then, with no command out, it is merged in
function rcSyncLetHeld() {
  if (!rcSync.held || rcSync.sending > 0) return;
  if (rcSync.doubt.size) { rcSyncAsk(); return; }
  if (rcSync.pending.size) { clearTimeout(rcSync.timer); rcSyncFlush(); return; }
  const h = rcSync.held;
  rcSync.held = null;
  rcSyncApply(h);
}
// B-2032: is the command whose answer was lost in the commands table? (by its tag; one question per command)
async function rcSyncAsk() {
  if (rcSync.asking || !rcSync.doubt.size) return;
  rcSync.asking = true;
  try {
    for (const sid of new Set([...rcSync.doubt.values()].map((d) => d.sid))) {
      let res = null;
      try { res = await sb(`commands?name=eq.receiveTallySet&payload->>sid=eq.${encodeURIComponent(sid)}&select=status&limit=1`, { timeoutMs: RC_SYNC_TIMEOUT_MS }); } catch (e) { res = null; }
      const rows = res && res.ok && Array.isArray(res.json) ? res.json : null;
      if (!rows && ++rcSync.asks < RC_SYNC_ASK_MAX) break; // no answer: asked again at the next payload
      const st = rows && rows[0] ? String(rows[0].status || "") : "";
      const part = [...rcSync.doubt.values()].filter((d) => d.sid === sid).map((d) => d.o);
      for (const o of part) rcSync.doubt.delete(o.asin);
      rcSyncSent(part, st === "pending" || st === "running" || st === "done"); // refused, failed, not there (or never known) = never ran
    }
  } finally {
    rcSync.asking = false;
  }
  if (rcSync.doubt.size) return;
  rcSync.asks = 0;
  rcSyncLetHeld(); // asked only with a payload waiting: the edits made meanwhile go first, then it is merged in
}
// B-2003: after a payload was merged in. The laptop's entry per product ({chunks, at}: a count, or a clear = no chunks).
function rcSyncNoteLaptop(rt, RC) {
  const tallies = (rt && rt.tallies) || {};
  const clears = (rt && rt.clears) || {};
  const mine = RC.exportSync();
  for (const k of new Set([...Object.keys(tallies), ...Object.keys(clears)])) {
    const t = tallies[k];
    const c = Number(clears[k]) || 0;
    const e = t && Array.isArray(t.chunks) && Number(t.updatedAt) >= c ? { chunks: t.chunks.slice(), at: Number(t.updatedAt) } : { chunks: [], at: c };
    if (!Number.isFinite(e.at)) continue;
    const m = mine.tallies[k];
    const same = m ? m.chunks.length === e.chunks.length && m.chunks.every((n, i) => n === e.chunks[i]) : !e.chunks.length;
    const chain = rcSync.chain.get(k) || [];
    if (same || !chain.length) { rcSync.chain.set(k, [e]); continue; } // this phone shows what the laptop holds
    const reached = chain.findIndex((x) => e.at >= x.at); // the newest list the laptop has got to
    const keep = reached < 0 ? chain : chain.slice(0, reached + 1);
    rcSync.chain.set(k, rcSyncTrim(keep));
  }
}
function rcSyncStart() {
  if (rcSync.started || !self.ShopperReceive || !self.ShopperReceive.onStoreChange) return;
  rcSync.started = true;
  try { for (const k of Object.keys(self.ShopperReceive.exportSync().tallies || {})) rcSync.had.add(k); } catch (e) { /* no copy yet */ }
  self.ShopperReceive.onStoreChange(rcSyncSend);
  // B-933 (v2.0.35): the x on a "Counted N" chip clears that tally - the Receive labels follow.
  if (self.ShopperReceive.onBadgeClear) self.ShopperReceive.onBadgeClear(() => invRefreshReceiveButtons());
}
// B-1419 (v2.0.91): "Synced 12 s ago" - when the laptop last exchanged the shared copy with the other computer.
let rcLive = null;
function rcLiveWords(st, now) {
  if (!st || !st.at) return "";
  const s = Math.max(0, Math.round((now - st.at) / 1000));
  const age = s < 5 ? "just now" : s < 90 ? s + " s ago" : s < 5400 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago";
  return st.ok === false ? "Not syncing with the other computer - last synced " + age : "Synced" + (st.withName ? " with " + st.withName : "") + " " + age;
}
function rcLivePaint() {
  if (!els.invLiveSync) return;
  // B-1528 (v2.0.108): "... - 34 counts in progress" (what this phone holds on screen), to compare with the laptop's line.
  const RC = self.ShopperReceive;
  const n = RC && RC.countInProgress ? RC.countInProgress() : null;
  const words = rcLiveWords(rcLive, Date.now());
  const extra = n == null ? "" : n + (n === 1 ? " count" : " counts") + " in progress";
  els.invLiveSync.textContent = words && extra ? words + " \u00b7 " + extra : (words || extra);
}
let rcLiveTimer = null;
// B-1642: the buy-tab pictures' age words (computer quiet / "Last picture - N min ago") recount every 5 s.
function bsDeps() {
  const stale = !!laptopStaleness(lastUpdatedAt, Date.now());
  const t = Date.parse(lastUpdatedAt || "");
  return { stale, deviceName, computer: deviceId, staleMin: Number.isFinite(t) ? Math.max(1, Math.round((Date.now() - t) / 60000)) : 0, follow: otherBuy };
}
// B-2967: another computer's buy, read as two rows in ONE request: its busy:buy row (is it buying, was it heard from) and the small note it leaves for this viewer
// (watch:buy, lib/buy-watch-row.js: the line now and that line's newest snapshot). Read-only, with this phone's own sign-in.
//   -> { state: "live" | "ended" | "quiet" | "none" | "failed", payload: { run, lines, buyShots } }      none = that computer left no note (an older Shopper)
const WATCH_ID = /^[A-Za-z0-9_-]{1,80}$/;
function buyWatchOf(rows, id, now) {
  const val = (key) => { const r = (rows || []).find((x) => x && x.device_id === key + id); return (r && r.payload && r.payload.value) || null; };
  const b = val("shared:busy:buy:"), w = val("shared:watch:buy:");
  if (!b || !(b.running || b.held)) return { state: "ended", payload: { run: { queueId: w ? w.queueId : "", status: "done" }, lines: [], buyShots: null } };
  if (now - (Number(b.heartbeatAt) || 0) > LAPTOP_STALE_MS) return { state: "quiet", payload: null };
  if (!w || !w.queueId || (w.setUp && b.runId && w.setUp !== b.runId)) return { state: "none", payload: null }; // no note, or the note of an earlier queue
  if (!BUY_LIVE.includes(w.status)) return { state: "ended", payload: { run: { queueId: w.queueId, status: w.status || "done" }, lines: [], buyShots: null } };
  return { state: "live", payload: { run: { queueId: w.queueId, status: w.status, currentLineId: w.lineId || "" }, lines: w.lineId ? [{ lineId: w.lineId, title: w.title || "" }] : [], buyShots: w.buyShots || null } };
}
async function readBuyOf(id) {
  if (!WATCH_ID.test(String(id || ""))) return { state: "failed", payload: null };
  const keys = ["shared:busy:buy:" + id, "shared:watch:buy:" + id].map((k) => `"${k}"`).join(",");
  const res = await sb(`device_state?device_id=in.${encodeURIComponent(`(${keys})`)}&select=device_id,payload&limit=2`, { timeoutMs: 8000 });
  const got = res.ok && Array.isArray(res.json) ? buyWatchOf(res.json, id, Date.now()) : { state: "failed", payload: null };
  if (got.state !== "none") return got;
  // no note: a computer standing in for a silent Main publishes its whole state, as before
  const full = await sb(`device_state?device_id=eq.${encodeURIComponent(id)}&select=updated_at,run:payload->run,lines:payload->lines,buyShots:payload->buyShots&limit=1`, { timeoutMs: 8000 });
  const row = full.ok && Array.isArray(full.json) ? full.json[0] : null;
  if (!full.ok) return { state: "failed", payload: null };
  if (!row || !row.run || !BUY_LIVE.includes(row.run.status) || laptopStaleness(row.updated_at, Date.now())) return got;
  return { state: "live", payload: { run: row.run, lines: Array.isArray(row.lines) ? row.lines : [], buyShots: row.buyShots || null } };
}
// B-2965: the open snapshot viewer can follow a buy on the OTHER computer. Read-only, the same signed-in read as this phone's own computer, on the page's own poll
// (no timer of its own), and only while the viewer is open, visible and live (Pin, hidden or closed = no read). This phone's computer comes first; a computer
// once followed is kept until its run ends. deviceId, the Run-on pick and every command are untouched.
let otherBuy = null; // { payload: { run, lines, buyShots }, computer, deviceName, stale, staleMin } | null
let otherBuySeq = 0;
const BUY_LIVE = ["running", "paused", "collecting_urls", "aborting"];
async function followOther() {
  const V = self.ShopperBuyShotsPhone;
  const drop = () => { otherBuySeq++; if (otherBuy) { otherBuy = null; return true; } return false; };
  if (!V || !V.wantsRun || !session || !deviceId) { drop(); return; }
  if (!V.isOpen()) { drop(); return; } // closed: forget it, the next opening starts from what is true then
  if (!V.wantsRun()) return; // pinned or hidden: nothing is read; what is shown stays
  const own = lastPayload && lastPayload.run && BUY_LIVE.includes(lastPayload.run.status) && !laptopStaleness(lastUpdatedAt, Date.now());
  // opened for one named computer's run: only that computer is read, and only that run counts
  const only = typeof V.only === "function" ? V.only() : null;
  if (own && !otherBuy && !only) return;
  const mine = ++otherBuySeq, me = deviceId;
  let list = (phoneRegistry || []).filter((c) => c.id !== me && c.online);
  if (otherBuy) list = list.filter((c) => c.id === otherBuy.computer).concat(own ? [] : list.filter((c) => c.id !== otherBuy.computer));
  if (only) list = [{ id: only.id, name: only.name }];
  let found = null;
  for (const c of list.slice(0, 3)) {
    const got = await readBuyOf(c.id).catch(() => ({ state: "failed", payload: null }));
    if (mine !== otherBuySeq || me !== deviceId || !V.wantsRun()) return; // asked for another screen by now
    if (only) {
      if ((V.only() || {}).id !== only.id || (V.only() || {}).runId !== only.runId) return;
      if (got.state === "failed" && otherBuy && !otherBuy.lost && Date.now() - otherBuy.at < 30000) return; // one missed read keeps what is shown
      const p = got.payload, lost = !p; // not read, quiet, or it left no note: said so, never another run in its place
      const right = !!p && (!only.runId || String((p.run && p.run.queueId) || "") === only.runId);
      found = { payload: right ? p : { run: lost ? null : { status: "done" }, lines: [], buyShots: null }, computer: c.id, deviceName: c.name, stale: false, staleMin: 0, lost, at: Date.now() };
      break;
    }
    if (got.state === "failed") { if (otherBuy && c.id === otherBuy.computer) return; continue; } // a missed read keeps what is shown
    if (got.state !== "live") continue;
    found = { payload: got.payload, computer: c.id, deviceName: c.name, stale: false, staleMin: 0 };
    break;
  }
  if (!found && !otherBuy) return;
  otherBuy = found;
  if (lastPayload) V.render(lastPayload, bsDeps());
}
let bsAgeTimer = null;
function bsAgeStart() {
  if (!bsAgeTimer && typeof setInterval === "function") {
    bsAgeTimer = setInterval(() => { if (lastPayload && self.ShopperBuyShotsPhone && !document.hidden) self.ShopperBuyShotsPhone.render(lastPayload, bsDeps()); }, 5000);
  }
}
function rcSyncApply(inv) {
  rcLive = (inv && inv.liveSync) || rcLive;
  rcLivePaint();
  if (!rcLiveTimer && typeof setInterval === "function") rcLiveTimer = setInterval(rcLivePaint, 5000); // the "Synced Xs ago" counts up between payloads
  const RC = self.ShopperReceive;
  if (!RC || !RC.applyRemote) return;
  rcSyncStart();
  if (!inv || !inv.receiveTallies) { rcLivePaint(); return; }
  // B-2032: an edit not yet sent, a command out or in doubt: this payload waits (the newest one) - merged once they are answered
  if (rcSync.sending > 0 || rcSync.doubt.size || rcSync.pending.size) { rcSync.held = inv; rcSyncLetHeld(); return; }
  // B-2003: an edit that never left this phone, as this phone holds it BEFORE the payload is merged in
  const again = [];
  if (rcSync.unsent.size) {
    const mine = RC.exportSync();
    for (const [asin, bases] of rcSync.unsent) {
      const t = mine.tallies[asin];
      const c = Number(mine.clears[asin]) || 0;
      if (t) again.push([{ asin, chunks: t.chunks.slice(), updatedAt: t.updatedAt }, bases]);
      else if (c) again.push([{ asin, chunks: [], updatedAt: c }, bases]);
    }
    rcSync.unsent.clear();
  }
  const changed = RC.applyRemote(inv.receiveTallies);
  rcSyncNoteLaptop(inv.receiveTallies, RC);
  for (const [e, bases] of again) rcSyncSend(e, bases);
  if (changed.length) invRefreshReceiveButtons();
  invPaintReceiveAll(inv);
  rcLivePaint();
  // Anything counted here that the laptop does not have yet (a command that never arrived) goes again,
  // at most every 30 s per product.
  for (const e of RC.diffNewer(inv.receiveTallies)) {
    if (rcSync.pending.has(e.asin)) continue;
    const s = rcSync.lastSent.get(e.asin);
    if (s && s.updatedAt === e.updatedAt && Date.now() - s.at < 30000) continue;
    rcSyncSend(e);
  }
}

// The row buttons show the tally in progress ("Receive · 36"). The count rides in a no-wrap span so a
// narrow button breaks between "Receive" and "· 36", never after the dot.
function invSetReceiveLabel(b, asin) {
  const label = self.ShopperReceive.buttonLabel(asin);
  const at = label.indexOf(" ");
  b.textContent = at < 0 ? label : label.slice(0, at + 1);
  if (at >= 0) b.appendChild(invNode("span", "rc-tally", label.slice(at + 1)));
}

// The pop-up calls this on every change of a tally.
function invRefreshReceiveButtons() {
  if (!self.ShopperReceive) return;
  // B-1789 (v2.0.134): the chips are the Receive buttons - repaint them in the House list and the open Products rows.
  self.ShopperReceive.paintBadges(els.invBucketTable);
  self.ShopperReceive.paintBadges(els.invRows);
  invPaintReceiveAll(lastPayload && lastPayload.inventory);
}

// B-1912 (v2.0.146): the count stays on the row after "Yes, set it". Until the next payload brings the new House
// figure, show it on this phone's copy so the chip reads green "Counted 8", not "8 of 5".
function invNoteHouse(asin, units) {
  const inv = lastPayload && lastPayload.inventory;
  for (const row of (inv && inv.rows) || []) if (row && row.asin === asin) row.house = units;
  for (const root of [els.invBucketTable, els.invRows]) {
    if (!root) continue;
    for (const b of root.querySelectorAll(".rc-badge")) {
      if (b.dataset.asin !== asin) continue;
      b.dataset.house = String(units);
      b.dataset.houseText = invUnits(units);
    }
  }
}

// B-2040 (v2.0.154): the last Packs / Pieces choice is the shared setting shopperReceiveCountMode (the Settings row both computers use).
// Read when the pop-up opens (a slow answer falls back to this phone's last copy); a change is saved to the row and kept here.
const RECEIVE_MODE_KEY = "shopperReceiveCountMode";
async function invReceiveMode() {
  let mode = null;
  try { mode = localStorage.getItem(RECEIVE_MODE_KEY); } catch (e) { /* no copy */ }
  const V = self.ShopperSettingsView;
  if (V && V.readValue) {
    try {
      const got = await Promise.race([V.readValue(RECEIVE_MODE_KEY), new Promise((res) => setTimeout(() => res(undefined), 1500))]);
      if (got === "packs" || got === "pieces") mode = got;
    } catch (e) { /* keep the copy */ }
  }
  return mode === "pieces" ? "pieces" : "packs";
}
function invRememberReceiveMode(m) {
  try { localStorage.setItem(RECEIVE_MODE_KEY, m); } catch (e) { /* the shared row still gets it */ }
  const V = self.ShopperSettingsView;
  if (V && V.writeValue) V.writeValue(RECEIVE_MODE_KEY, m).catch(() => {});
}

async function invOpenReceive(r) {
  if (!self.ShopperReceive) return;
  rcSyncStart();
  const packOf = Number(r.packOf) > 1 ? Number(r.packOf) : 0;
  const mode = packOf ? await invReceiveMode() : "packs";
  self.ShopperReceive.open({
    packOf,
    mode,
    onModeChange: invRememberReceiveMode,
    asin: r.asin,
    asinCopy: invCopyAsin, // B-2802: the copy button beside the ASIN in the pop-up header
    title: r.title || r.asin,
    expected: r.house,
    expectedText: invUnits(r.house),
    format: invUnits,
    where: "House",
    onChange: invRefreshReceiveButtons,
    // B-2491: "Investigate" - the case goes to the laptop, which sends it to a Claude routine; the session link comes back in the result.
    packText: typeof r.packText === "string" ? r.packText : "", // the Pipeline's Pack Of cell text, so an unknown pack goes as "?", never 1
    onInvestigate: invInvestigate,
    onConfirm: async (units) => {
      const id = await sendCommand("setCount", { asin: r.asin, destination: "house", units, note: "Receive count from the phone" });
      const status = id ? await waitFor(id) : "not sent";
      if (status === "done") invNoteHouse(r.asin, units); // B-1912
      return { ok: status === "done", error: status === "done" ? "" : invReceiveError(status) };
    },
  });
}

// B-1789 (v2.0.134, phone parity): no Receive button - the "Not counted yet" / "Counted N" chip IS the Receive
// button (as on the laptop Pipeline). data-count-any: a negative House row gets the chip too. The x inside a
// "Counted N" chip still clears (it stops its own click).
function invReceiveButton(r) {
  const badge = invNode("span", "rc-badge");
  badge.dataset.asin = r.asin;
  if (r.house != null && r.house !== "") { badge.dataset.house = String(r.house); badge.dataset.houseText = invUnits(r.house); }
  const b = badge;
  b.classList.add("rc-chip-btn");
  b.dataset.countAny = "1";
  b.hidden = true;
  b.setAttribute("role", "button");
  b.tabIndex = 0;
  b.setAttribute("aria-label", "Receive count for " + (r.title || r.asin));
  b.style.cursor = "pointer";
  b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); invOpenReceive(r); });
  b.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === b) { e.preventDefault(); e.stopPropagation(); invOpenReceive(r); }
  });
  self.ShopperReceive.paintBadges(b);
  return b;
}

// B-1515 (v2.0.107): the entered / missing / estimate-only state on every Packing button (icon + text), from ONE
// packingStatuses call per render for all ASINs shown (same words as the laptop Pipeline: lib/packing-dialog.js
// packingButtonState). Laptop offline or the call fails -> no badge, no error.
const INV_PK_STATES = {
  ok: { cls: "inv-pk-ok", badge: "\u2713", word: "entered" },
  estimated: { cls: "inv-pk-est", badge: "~", word: "estimate only" },
  partial: { cls: "inv-pk-miss", badge: "", word: "missing" },
  missing: { cls: "inv-pk-miss", badge: "", word: "missing" },
};
const invPkCache = {};
let invPkScheduled = false;
function invPkPaint(btn) {
  const asin = String(btn.dataset.asin || "").toUpperCase();
  const st = INV_PK_STATES[invPkCache[asin]];
  btn.classList.remove("inv-pk-ok", "inv-pk-est", "inv-pk-miss");
  for (const old of btn.querySelectorAll(".inv-pk-badge")) old.remove();
  const name = btn.dataset.pkTitle || asin;
  btn.title = "Packing data - size, weight, prep" + (st ? " (" + st.word + ")" : "");
  btn.setAttribute("aria-label", "Packing data for " + name + (st ? " - " + st.word : ""));
  if (!st) return;
  btn.classList.add(st.cls);
  const badge = invNode("span", "inv-pk-badge", st.badge);
  badge.setAttribute("aria-hidden", "true");
  btn.appendChild(badge);
}
function invPkPaintAll() {
  for (const b of document.querySelectorAll(".inv-pk-btn, .inv-packing-btn")) invPkPaint(b);
}
async function invPkRefresh() {
  const PV = self.ShopperPackingView;
  const asins = [...new Set([...document.querySelectorAll(".inv-pk-btn, .inv-packing-btn")].map((b) => String(b.dataset.asin || "").toUpperCase()).filter(Boolean))];
  if (!asins.length || !PV || typeof PV.api !== "function") return;
  try {
    const r = await PV.api("packingStatuses", { asins });
    if (r && r.ok && r.statuses && typeof r.statuses === "object") {
      for (const a of Object.keys(r.statuses)) invPkCache[String(a).toUpperCase()] = r.statuses[a];
      invPkPaintAll();
    }
  } catch (err) { /* offline: buttons stay as they are, no badge, no error */ }
}
// Called by each render; the microtask lets renderInventory finish drawing every row first, so one call covers them all.
function invPkSchedule() {
  if (invPkScheduled) return;
  invPkScheduled = true;
  Promise.resolve().then(() => { invPkScheduled = false; return invPkRefresh(); });
}

// B-1512 (v2.0.106): "Packing" on each Products row - the one-product packing form in the phone's packing sheet.
function invPackingButton(r) {
  const b = invNode("button", "secondary-btn rc-row-btn inv-packing-btn", "Packing");
  b.type = "button";
  b.dataset.asin = r.asin;
  b.title = "Packing data - size, weight, prep";
  b.setAttribute("aria-label", "Packing data for " + (r.title || r.asin));
  b.dataset.pkTitle = r.title || r.asin;
  b.addEventListener("click", () => { if (self.ShopperPackingView && self.ShopperPackingView.openProduct) self.ShopperPackingView.openProduct({ asin: r.asin, title: r.title || "", onSaved: invPkRefresh }); });
  invPkPaint(b);
  return b;
}

// B-1515 (v2.0.107): the Packing icon button beside the printer on every Stock bucket row (House, Prep,
// In transit) - same size as the printer, a box icon; opens the same one-product packing sheet as the
// text "Packing" button. Works with or without ShopperManualPrint.
function invPackingIconButton(r) {
  const b = invNode("button", "inv-pk-btn");
  b.type = "button";
  b.dataset.asin = r.asin;
  b.title = "Packing data - size, weight, prep";
  b.setAttribute("aria-label", "Packing data for " + (r.title || r.asin));
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ["M3 8l9-5 9 5v8l-9 5-9-5z", "M3 8l9 5 9-5", "M12 13v8"]) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  b.appendChild(svg);
  b.dataset.pkTitle = r.title || r.asin;
  b.addEventListener("click", () => { if (self.ShopperPackingView && self.ShopperPackingView.openProduct) self.ShopperPackingView.openProduct({ asin: r.asin, title: r.title || "", onSaved: invPkRefresh }); });
  invPkPaint(b);
  return b;
}

function renderInvBucket(inv) {
  for (const t of document.querySelectorAll(".inv-total[data-bucket]")) {
    const on = !!(inv && inv.available) && t.dataset.bucket === invBucket;
    t.classList.toggle("inv-total-on", on);
    t.setAttribute("aria-pressed", on ? "true" : "false");
  }
  els.invBucketTable.textContent = "";
  invPaintReceiveAll(inv);
  const b = INV_BUCKETS[invBucket];
  const HS = self.ShopperHelperSend; // B-2852: tick House products to send to the Prep Helper
  if (HS) HS.paintBar(false);
  if (HS && HS.paintSuggest) HS.paintSuggest(!!(invBucket === "helper" && b && inv && inv.available)); // B-2957
  if (!b || !inv || !inv.available) { els.invBucketPanel.hidden = true; return; }
  els.invBucketPanel.hidden = false;
  const rows = invBucketRows(inv.rows, invBucket);
  els.invBucketTitle.textContent = b.label + " - " + rows.length + " product(s)";
  if (self.ShopperPipeV2) self.ShopperPipeV2.bucketHead(els.invBucketTitle, invBucket); // B-2961: same words, the name and the count in their own spans (Retro look)
  els.invBucketNote.textContent = inv.rowsTruncated
    ? "Only the " + inv.rows.length + " largest products reach the phone; the total above counts them all."
    : "";
  els.invBucketNote.hidden = !inv.rowsTruncated;
  if (!rows.length) {
    els.invBucketTable.appendChild(invNode("caption", "muted", "Nothing here."));
    return;
  }
  const head = invNode("tr");
  const withPick = invBucket === "house" && !!HS; // B-2852: a tick beside each House product's photo / name (no extra column: the name keeps its width)
  if (withPick) HS.keepOnly(rows);
  head.appendChild(invNode("th", null, "Product"));
  head.appendChild(invNode("th", null, "ASIN"));
  head.appendChild(invNode("th", "inv-num", "Units"));
  const thead = invNode("thead");
  thead.appendChild(head);
  const tbody = invNode("tbody");
  // B-840: only the House list gets a Receive button, under each product's ASIN.
  const withReceive = invBucket === "house" && !!self.ShopperReceive;
  for (const r of rows) {
    const tr = invNode("tr");
    tr.dataset.asin = String(r.asin || "").toUpperCase();
    // B-2522: only the title text links - it is its own span, so the chips appended to this cell keep their own taps.
    const cell = invNode("td", "inv-title");
    if (self.ShopperPipeV2) self.ShopperPipeV2.bucketRow(tr, cell, r, invBucket, inv.shadeLabels); // B-2958: the row's colour + its status for screen readers
    // B-2678: photo | column (flex), so the title, chips and expiry never wrap back under the photo. Everything below goes into the column.
    const parts = invTitleParts("span", "inv-title-text", r);
    const titleWrap = invNode("div", "inv-title-wrap");
    const titleCell = invNode("div", "inv-title-body");
    if (parts.thumb) titleWrap.appendChild(parts.thumb);
    titleCell.appendChild(parts.title);
    if (HS && HS.starNode) titleCell.appendChild(HS.starNode(r.asin, r.title || r.asin)); // B-2957
    if (withPick) titleCell.insertBefore(HS.pickCell(r), titleCell.firstChild); // B-2852: the tick floats in the name, so a long name keeps its width below it
    titleWrap.appendChild(titleCell);
    cell.appendChild(titleWrap);
    // B-844 (v2.0.22): a count in progress shows as a clear pill on the product's own line.
    // B-1789 (v2.0.134): that pill is now also the Receive button (no separate button under the ASIN).
    if (withReceive) titleCell.appendChild(invReceiveButton(r));
    // B-1056 (v2.0.52): the expiry date under the title (remote/house-expiry-view.js) - the laptop's
    // House on hand "Expires" date; tap to add / change, saved with houseExpirySet.
    if (invBucket === "house" && Number(r.house) > 0 && self.ShopperHouseExpiry) {
      self.ShopperHouseExpiry.decorate(titleCell, r, (lastPayload && lastPayload.houseExpiry) || {});
    }
    // B-2491: Claude's answer to an Investigate on this product, newest first - one small chip; tap for the finding.
    // B-2852: the Prep Helper list says which batch holds each product ("#1 · 30", in the batch's colour).
    if (invBucket === "helper" && HS) { const hc = HS.chips(r.asin); if (hc) titleCell.appendChild(hc); }
    if (r.investigation && self.ShopperReceive && self.ShopperReceive.claudeChip) {
      const claudeChip = self.ShopperReceive.claudeChip(r.investigation, { onDismiss: () => { try { if (self.ShopperRemote) self.ShopperRemote.sendCommand("investigationDismiss", { asin: r.asin }); } catch (e) { /* the chip is already hidden here */ } } }); // B-2525
      if (claudeChip) titleCell.appendChild(claudeChip);
    }
    tr.appendChild(cell);
    const asinCell = invNode("td", "inv-asin", r.asin);
    { const cb = invCopyAsin(r.asin); if (cb) asinCell.appendChild(cb); } // B-2802: the copy button right after the ASIN text (before the Pack Of bubble)
    // B-2488: the laptop's Pack Of value as a small bubble under the ASIN (same value, never assumed 1).
    if (typeof r.packText === "string" && r.packText) {
      let bubble;
      if (self.ShopperPackOfEdit) bubble = self.ShopperPackOfEdit.bubble(r); // B-2680: tap to change the Pack Of
      else {
        bubble = invNode("span", "inv-pack-bubble", "Pack " + r.packText);
        bubble.title = r.packText === "?" ? "Pack count unknown - the Amazon title does not say" : "Pack Of " + r.packText + " (same as the laptop Pipeline)";
      }
      asinCell.appendChild(bubble);
    }
    // B-2682: the Amazon size chip (pack x count / size from the full title) right under the Pack bubble, in its own warm colour.
    const sizeChip = self.ShopperPackOfEdit ? self.ShopperPackOfEdit.sizeChip(r) : null;
    if (sizeChip) asinCell.appendChild(sizeChip);
    tr.appendChild(asinCell);
    const numCell = invNode("td", "inv-num" + (Number(r[b.field]) < 0 ? " inv-neg" : ""), invUnits(r[b.field]));
    // B-1057 (v2.0.53): Manual Print - the laptop Pipeline row's printer, under the units (remote/manual-print-view.js).
    // B-1515 (v2.0.107): the printer and the Packing icon side by side in one small group.
    const tools = invNode("span", "inv-row-tools");
    const houseDate = lastPayload && lastPayload.houseExpiry && lastPayload.houseExpiry[r.asin]; // B-3053: the Best-by box starts from the row's own date
    if (self.ShopperManualPrint) tools.appendChild(self.ShopperManualPrint.button({ ...r, expires: (houseDate && houseDate.expires) || "" }));
    tools.appendChild(invPackingIconButton(r));
    numCell.appendChild(tools);
    tr.appendChild(numCell);
    tbody.appendChild(tr);
  }
  els.invBucketTable.appendChild(thead);
  els.invBucketTable.appendChild(tbody);
  if (self.ShopperPipeV2) self.ShopperPipeV2.arrange(els.invBucketTable); // B-2961: Retro only - Tab order = the row as seen
  if (withPick) HS.paintBar(true);
  invPkSchedule();
}

// B-2491: Investigate from the phone. Waits up to 75 s (the laptop's long dispatcher gives the call to Claude 40 s: lib/remote-long-dispatch.js); a tap the laptop never picked up is taken back.
async function invInvestigate(info) {
  const id = await sendCommand("investigate", { asin: info.asin, title: info.title, shelf: info.where, counted: info.counted, countedPieces: info.countedPieces, expected: info.expected, packOf: info.packOf });
  if (!id) return { ok: false, error: "The command did not reach the laptop, so nothing was sent." };
  const status = await Promise.race([waitFor(id), new Promise((res) => setTimeout(() => res("timeout"), 75000))]);
  if (status === "timeout") {
    const taken = await cancelPending(id, "Investigate: the laptop did not pick it up").catch(() => false);
    return { ok: false, error: taken ? "The laptop did not answer, so nothing was sent." : "The laptop did not answer in time - it may still have been sent. Check the Investigations tab before you try again." };
  }
  const row = await readCommand(id).catch(() => null);
  const res = row && row.result && typeof row.result === "object" ? row.result : null;
  // "no direct response" = the laptop's 30 s dispatcher gave up waiting: no link, no row - unknown, never "Claude is on it".
  if (status === "done" && res && res.note === "no direct response" && !res.sessionUrl && !res.row) return { ok: false, error: "Not sure it was sent - check the Investigations tab before trying again." };
  if (status === "done" && res && res.ok !== false) return { ok: true, duplicate: !!res.duplicate, minutesAgo: res.minutesAgo, sessionUrl: res.sessionUrl };
  if (res && res.waiting && res.error) return { ok: false, waiting: true, error: res.error }; // B-2801: the laptop keeps the case and retries by itself
  return { ok: false, error: (res && res.error) || (row && row.reason) || invReceiveError(status) };
}

// B-875 (v2.0.25): every product on the House list with a Receive tally -> its House count, in one
// go. Zach: the same as "Make this the House count" -> "Yes, set it" for each - the SAME setCount
// command the single confirm sends, one product at a time; the pop-up (receive-count.js openSetAll)
// shows the list first and clears each tally only after the laptop said done.
function invReceiveAllRows(inv) {
  return invBucketRows(inv && inv.rows, "house").map((r) => ({ asin: r.asin, title: r.title || r.asin, house: r.house, packOf: r.packOf }));
}

function invPaintReceiveAll(inv) {
  invPaintCountAny(inv);
  invPaintFillHouse(inv);
  const b = els.invReceiveAllBtn;
  if (!b) return;
  const RC = self.ShopperReceive;
  const on = invBucket === "house" && !!(inv && inv.available) && !!(RC && RC.planSetAll && RC.openSetAll);
  const count = on ? RC.planSetAll(invReceiveAllRows(inv)).changes.length : 0;
  b.hidden = !count;
  b.textContent = "Set " + count + " House count" + (count === 1 ? "" : "s") + " from Receive";
}

function invOpenReceiveAll() {
  const RC = self.ShopperReceive;
  const inv = lastPayload && lastPayload.inventory;
  if (!RC || !RC.openSetAll || !inv) return;
  rcSyncStart();
  RC.openSetAll({
    rows: invReceiveAllRows(inv),
    format: invUnits,
    where: "House",
    write: async (asin, units) => {
      const id = await sendCommand("setCount", { asin, destination: "house", units, note: "Receive count from the phone" });
      const status = id ? await waitFor(id) : "not sent";
      if (status === "done") invNoteHouse(asin, units); // B-1912
      return { ok: status === "done", error: status === "done" ? "" : invReceiveError(status) };
    },
    onDone: () => {
      invRefreshReceiveButtons();
      invPaintReceiveAll(lastPayload && lastPayload.inventory);
    },
  });
}

// B-1921 (v2.0.146): every House row's Receive count = its House number (receive-count.js openFillHouse).
// Tallies only - no setCount; the edits go to the laptop as ONE receiveTallySet (rcSyncFlush).
function invPaintFillHouse(inv) {
  const b = els.invFillHouseBtn;
  if (!b) return;
  const RC = self.ShopperReceive;
  const on = invBucket === "house" && !!(inv && inv.available) && !!(RC && RC.planFillHouse && RC.openFillHouse);
  const p = on ? RC.planFillHouse(invReceiveAllRows(inv)) : null;
  const count = p ? p.set.length + p.replace.length : 0;
  const blocked = p && p.noRoom ? p.noRoom.length : 0; // B-1940: stays visible so the card can say why nothing is set
  b.hidden = !count && !blocked;
  b.textContent = count ? "Set " + count + " Receive count" + (count === 1 ? "" : "s") + " to House on hand" : "Set Receive counts to House on hand";
}
function invOpenFillHouse() {
  const RC = self.ShopperReceive;
  const inv = lastPayload && lastPayload.inventory;
  if (!RC || !RC.openFillHouse || !inv) return;
  rcSyncStart();
  // Opus review: a function, so Yes re-plans from the newest payload (one may arrive while the card is open).
  RC.openFillHouse({ rows: () => invReceiveAllRows((lastPayload && lastPayload.inventory) || inv), format: invUnits, where: "House", onDone: () => invRefreshReceiveButtons() });
}

// B-2130 (v2.0.167): "Count a product not listed" on the House list (remote/count-any.js). The search runs on the laptop
// (packingCopyFind, read-only); picking a product opens the usual Receive pop-up, whose count is the same setCount.
function invPaintCountAny(inv) {
  const b = els.invCountAnyBtn;
  if (!b) return;
  b.hidden = !(invBucket === "house" && !!(inv && inv.available) && !!self.ShopperCountAny && !!self.ShopperReceive);
}
function invOpenCountAny() {
  const CA = self.ShopperCountAny;
  const inv = lastPayload && lastPayload.inventory;
  if (!CA || !self.ShopperReceive || !inv) return;
  rcSyncStart();
  const rows = () => ((lastPayload && lastPayload.inventory && lastPayload.inventory.rows) || []).map((r) => ({ asin: r.asin, title: r.title || "", house: r.house }));
  CA.open({
    rows,
    visible: () => invBucketRows((lastPayload && lastPayload.inventory && lastPayload.inventory.rows) || [], "house"),
    tallies: () => self.ShopperReceive.exportSync().tallies,
    search: async (q) => {
      const M = self.ShopperManualPrint;
      if (!M || typeof M.runCommand !== "function") return { ok: false, error: offlineWords("try again when it is back.") };
      const out = await M.runCommand("packingCopyFind", { q });
      if (out && out.status === "done" && out.result && typeof out.result === "object") return out.result;
      if (out && out.status === "done") return { ok: false, error: "The laptop gave no answer." };
      return { ok: false, error: offlineWords("try again when it is back.") };
    },
    format: invUnits,
    openCount: (it) => {
      const row = ((lastPayload && lastPayload.inventory && lastPayload.inventory.rows) || []).find((r) => String(r.asin).toUpperCase() === it.asin);
      invOpenReceive(row || { asin: it.asin, title: it.title || it.asin, house: 0, packOf: 0 });
    },
  });
}

// ------------------------------------------------------------ push (iOS)
//
// On iPhone this does nothing at all until the app is on the Home Screen -
// Safari itself refuses. That is why the hint below is shown rather than
// silently failing: a prompt he never sees is a run that sits paused.
// ⚠⚠ P-34. THIS COULD NEVER HAVE WORKED, AND IT FAILED IN SILENCE.
//
// The v2.92/v2.93 version of this function was called once, from page
// init, right after render(). Inside it sat:
//
//     if (Notification.permission === "default")
//       await Notification.requestPermission();
//
// WebKit requires TRANSIENT USER ACTIVATION for requestPermission(). With
// no activation iOS Safari rejects the call silently - no prompt, no
// error, no rejected promise worth catching. Zach added the app to his
// Home Screen, signed in, and was simply never asked. There was nothing
// to see, which is why it took a code read to find.
//
// So permission is now only ever requested from a real tap, and every
// outcome says what happened. `report` is the callback the button passes
// in; the init path calls this with no reporter, purely to re-attach an
// EXISTING subscription, and never asks for anything.
async function setupPush(report) {
  const say = typeof report === "function" ? report : () => {};
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  els.installHint.hidden = standalone;

  // Every one of these used to be a bare `return`. Each is now a sentence.
  if (!standalone) {
    say("Add this to your Home Screen first - Safari refuses notifications in a browser tab.", true);
    return;
  }
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    say("This iOS version does not support web push. iOS 16.4 or newer is required.", true);
    return;
  }
  if (!CFG.vapidPublicKey || CFG.vapidPublicKey.startsWith("YOUR-")) {
    say("Push is not configured - config.js has no VAPID key.", true);
    return;
  }
  if (Notification.permission === "denied") {
    // iOS REMEMBERS this, and re-asking does nothing at all. Say where to
    // undo it rather than looping on a call that cannot succeed.
    say("Notifications are blocked. Turn them on in iOS Settings > Notifications > Shopper.", true);
    return;
  }

  try {
    const reg = await navigator.serviceWorker.register("sw.js");

    if (Notification.permission === "default") {
      // ⚠ Must be inside the tap. Do not hoist, defer, or await anything
      // slow before this line - the activation is spent quickly.
      const result = await Notification.requestPermission();
      if (result !== "granted") {
        say("Notifications were not allowed.", true);
        return;
      }
    }

    const sub =
      (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(CFG.vapidPublicKey),
      }));

    // B-2924: the subscription is saved tagged with THIS phone's own id + browser text, and this phone's older rows are deleted (newest wins) - one push per
    // phone (remote/push-subs-lib.js). Works before the database has the tag columns: the plain row is saved then.
    const PS = self.ShopperPushSubsLib;
    const res = PS
      ? await PS.saveSub({ rest: sb, endpoint: sub.endpoint, subscription: sub.toJSON(), phoneId: PS.ensurePhoneId(store), ua: (navigator && navigator.userAgent) || "" })
      : await sb("push_subs?on_conflict=endpoint", {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: [{ endpoint: sub.endpoint, subscription: sub.toJSON(), updated_at: new Date().toISOString() }],
      });
    if (!res.ok) {
      say("Could not save the subscription: " + res.reason, true);
      return;
    }
    say("Notifications are on.");
    renderPushButton();
  } catch (err) {
    // Still never allowed to break the app - but no longer allowed to be
    // invisible either.
    say("Could not turn on notifications: " + (err && err.message ? err.message : String(err)), true);
  }
}

// Shown until permission is actually granted, so the state is legible
// rather than inferred from an absence of notifications.
// P-35. Several hours went today on symptoms whose only cause was "the
// phone is running an older copy than you think". This makes that a
// glance instead of a database query: the app version plus the first few
// characters of the VAPID key, which is what actually differs between a
// current and a stale config.js.
function renderBuildStamp() {
  if (!els.buildStamp) return;
  const key = (CFG.vapidPublicKey || "").slice(0, 6) || "none";
  els.buildStamp.textContent = APP_BUILD + " · key " + key;
}

function renderPushButton() {
  if (!els.pushRow) return;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const granted = typeof Notification !== "undefined" && Notification.permission === "granted";
  els.pushRow.hidden = !standalone || granted;
}


function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// B-3026 / B-3073: a tapped notification opens its own page (sw.js leaves a note); else a reload, or the last page when it is under 15 minutes
// old (a phone closes a web app in the background within minutes); else Pipeline. ?open=run = the Buy Queue question, where the answer card is.
function openFirstView() {
  const saved = store.get(LAST_VIEW_KEY); // read before any switchTab() overwrites it
  const q = new URLSearchParams(location.search);
  const open = q.get("open");
  if (open) {
    q.delete("open");
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
  }
  const nav = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  const at = Number(q.get("r")); // the Reload buttons (here and load-guard.js): an older ?r= left in the address is a fresh open
  const reload = (nav && nav.type === "reload") || (at > 0 && Date.now() - at < 60000);
  const recent = !!saved && Number(saved.at) > 0 && Date.now() - Number(saved.at) < FRESH_OPEN_MS;
  if (open === "run") switchTab("run");
  else if (!(reload || recent) || !restoreLastView(Date.now(), saved)) switchTab("inventory");
  takeOpenNote();
}

// B-3073: the note a tapped notification leaves (sw.js): Cache Storage, and a message to a window already open. A tap only opens a page.
const OPEN_NOTE_CACHE = "shopper-note";
const OPEN_NOTE_URL = "open-note.json";
const OPEN_NOTE_MAX_AGE_MS = 2 * 60000;
const OUTSIDE_TARGETS = ["voc", "health", "walmartSignIn", "samsSignIn", "amazonSignIn"]; // a phone blocks a new window that no tap inside the page asked for
const pageLoaded = new Promise((resolve) => { if (document.readyState === "complete") resolve(); else window.addEventListener("load", () => resolve(), { once: true }); }); // push-actions-lib.js loads after this file
let openNoteSeen = 0; // the note's own time: it arrives twice (message + saved copy) and acts once
let openNoteActedAt = 0;
// -> true when there was a note to act on
async function takeOpenNote(sent) {
  try {
    await pageLoaded;
    let note = sent || null;
    let removed = false;
    if (self.caches) {
      const cache = await caches.open(OPEN_NOTE_CACHE);
      if (!note) { const hit = await cache.match(OPEN_NOTE_URL); note = hit ? await hit.json() : null; }
      if (note) removed = await cache.delete(OPEN_NOTE_URL); // removed first, so it acts once
    }
    if (!note || (!sent && !removed)) return false;
    if (!(Date.now() - Number(note.at) < OPEN_NOTE_MAX_AGE_MS)) return false;
    if (Number(note.at) === openNoteSeen) return true;
    openNoteSeen = Number(note.at);
    openNoteActedAt = Date.now();
    openNotePage(note);
    return true;
  } catch (e) {
    return false;
  }
}
// The page = the bell's own rules (push-actions-lib.js), as notifs-view.js act() opens it.
function openNotePage(note) {
  const P = self.ShopperPushActions;
  const a = P ? P.pushActionFor({ tag: note.tag, title: note.title, body: note.body }) : null;
  const target = a ? a.target : "";
  if (target && !OUTSIDE_TARGETS.includes(target)) { glGo(target, a.family === "pf-hold" && a.asin ? { focus: a.asin } : undefined); return; }
  let seen = ""; try { seen = localStorage.getItem("shopperBellSeen") || ""; } catch (e) { /* none */ }
  switchTab(seen === "1" ? "notifs" : "inventory");
}

// B-3073: true while moving him would lose something: a sheet is open, a field holds typing, or something is still being sent.
const typedFields = new Set();
document.addEventListener("input", (e) => { const t = e.target; if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName) && !/^(search|checkbox|radio|range)$/.test(t.type)) typedFields.add(t); }, true);
function holdingHim() {
  const shown = (el) => el.isConnected && el.getClientRects().length > 0;
  for (const el of typedFields) if (!el.isConnected) typedFields.delete(el);
  if ([...typedFields].some((el) => shown(el) && String(el.value).trim() !== "")) return true;
  if ([...document.querySelectorAll(".report-sheet, dialog[open], [aria-modal='true']")].some(shown)) return true;
  if ([...inFlight.values()].some((c) => Date.now() - c.at < COMMAND_TIMEOUT_MS)) return true;
  return rcSync.sending > 0 || rcSync.pending.size > 0;
}
let hiddenAt = 0;
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  const noted = await takeOpenNote();
  if (noted || Date.now() - openNoteActedAt < 10000) return; // the message may have taken the note a moment ago
  if (away >= FRESH_OPEN_MS && !holdingHim()) switchTab("inventory");
});
if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.shopperNote) takeOpenNote(e.data.shopperNote); });
  pageLoaded.then(() => { if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages(); });
}

// ------------------------------------------------------------ boot
(function boot() {
  if (!CFG.url || CFG.url.includes("YOUR-PROJECT")) {
    els.signinError.hidden = false;
    els.signinError.textContent = "This app has not been configured yet - config.js still has placeholder values.";
  }
  const fromHash = readTokensFromHash();
  session = fromHash || store.get("shopper_session");
  if (fromHash) store.set("shopper_session", session);
  const dev = store.get("shopper_device");
  if (dev) { deviceId = dev.deviceId; deviceName = dev.deviceName; }
  render();
  // No reporter: this re-attaches an EXISTING subscription and must never
  // ask for permission (P-34 - it cannot succeed here anyway).
  setupPush();
  renderPushButton();
  renderBuildStamp();
  // v2.98: both read persisted state, so they have to paint once at boot -
  // the poll-driven renderers never touch either control.
  renderDensityButtons();
  renderSoundButton();
  openFirstView(); // B-3026
  // A phone that has been in a pocket for an hour must not show an hour-old
  // screen as if it were live.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();

// ------------------------------------------------ B-490: Dashboard (read-only)
//
// A mirror of the laptop's Dashboard as it last built it (lib/remote-
// dashboard.js projects the SAME snapshot the desktop page renders; nothing
// here recomputes a figure). textContent only. Rebuilt only when the
// projection changes, so the 3-second poll costs nothing on a quiet day.
let lastDashboardKey = "";
let lastGlInput = null; // B-1500: the input buildDoNext was last given (glRow draws its detail rows from it)

function dashMoney(v) {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  return "$" + Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dashMoneyShort(v) {
  if (v == null || !Number.isFinite(Number(v))) return "";
  return "$" + Math.round(Number(v)).toLocaleString();
}

function dashAgoMs(ms) {
  if (!ms) return "never";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  return h < 48 ? h + " h ago" : Math.round(h / 24) + " days ago";
}

// B-795 (v2.0.9): a Dashboard pipeline tile opens the matching view on the
// Inventory tab - House / Prep / In transit open that tile's product table,
// On hand the totals, Products the product list.
function openInventoryView(bucket, anchor) {
  invBucket = bucket || "house"; // B-2510
  switchTab("inventory");
  renderInventory(lastPayload && lastPayload.inventory);
  // B-1073 (v2.0.55): Products may be folded on the Stock tab - open it first.
  if (anchor === "products" && self.ShopperStockSections) self.ShopperStockSections.open("products");
  // B-1309 (v2.0.78): the search box moved above the lists - Products lands on its own heading.
  const target = anchor === "products" ? document.getElementById("invProductsSection") || els.invFilter : bucket ? els.invBucketPanel : els.inventoryPane;
  if (target && !target.hidden && target.scrollIntoView) target.scrollIntoView({ block: "start" });
  else scrollAppTop();
}

// B-796 (v2.0.9) / B-798 (v2.0.10): the page scrolls again (B-798 undid
// B-796's #app scroller); resetting both stays harmless.
function scrollAppTop() {
  window.scrollTo(0, 0);
  if (els.app) els.app.scrollTop = 0;
}

// B-662 (v4.85): the Bank view. Read-only; textContent only.
function renderBank(sp) {
  try { if (self.ShopperUnderwaterView) self.ShopperUnderwaterView.render(sp && Array.isArray(sp.underwater) ? sp.underwater : null); } catch (e) { /* the Underwater list (B-2700) is a nicety; the Bank view still draws */ }
  els.bankBal.textContent = dashMoney(sp && sp.bankBalance);
  els.bankAsOf.textContent = sp && sp.bankAsOf ? "read " + invAgo(new Date(sp.bankAsOf).toISOString()) : "";
  const bankHead = document.getElementById("bankHead"); // B-2717 review: the heading row lives inside #bankRows (one grid - see styles.css)
  els.bankRows.textContent = "";
  if (bankHead) els.bankRows.appendChild(bankHead);
  try { if (self.ShopperBankChart) self.ShopperBankChart.render(sp && sp.bankDaily); } catch (e) { /* B-2717: the chart is a nicety */ }
  const rows = sp && Array.isArray(sp.bankRecent) ? sp.bankRecent : null;
  if (!rows) {
    els.bankCount.textContent = "";
    if (bankHead) bankHead.hidden = true; // B-2717
    els.bankRows.appendChild(invNode("div", "muted", "Not read yet - refresh the Dashboard on the laptop."));
    return;
  }
  els.bankCount.textContent = "(" + rows.length + ")";
  if (bankHead) bankHead.hidden = !rows.length; // B-2717
  if (!rows.length) els.bankRows.appendChild(invNode("div", "muted", "No transactions on the Bank tab."));
  for (const r of rows) {
    // B-2717: four cells (date | item | change | balance), the same columns as the heading row above the list.
    const row = invNode("div", "line bank-row");
    row.appendChild(invNode("span", "bank-date", r.date || ""));
    const item = invNode("div", "bank-item");
    item.appendChild(invNode("span", "bank-what", r.title || r.asin || r.flag || "Entry"));
    const meta = [r.units != null ? r.units + "u" : "", plainNote(r.flag)].filter(Boolean).join(" · ");
    if (meta) item.appendChild(invNode("div", "l-meta", meta));
    row.appendChild(item);
    row.appendChild(invNode("b", "bank-amt", r.totalDollars == null ? "-" : (r.totalDollars < 0 ? "-" : "") + dashMoney(Math.abs(r.totalDollars))));
    row.appendChild(invNode("span", "bank-bal", r.runningBalance == null ? "-" : dashMoney(r.runningBalance)));
    els.bankRows.appendChild(row);
  }
}

// B-833 (v2.0.18): Home = "Glance + To-do" - the laptop Dashboard's layout. The
// tiles and the Do next list come from self.ShopperGlance (remote/dash-lib.js =
// lib/dashboard-todo.js, the SAME code the laptop runs); every button jumps to
// this app's own tabs. Nothing here works out a figure.
let glOpen = new Set(); // Do next rows opened in place (read-only on the phone)

function glGo(target, opts) {
  const go = {
    buylist: () => switchTab("buylist"),
    buyqueue: () => switchTab("run"),
    pipeline: () => openInventoryView(null),
    pipelineAll: () => { switchTab("inventory"); invBucket = null; renderInventory(lastPayload && lastPayload.inventory); }, // B-2510: the Stock at cost tile = the whole pipeline (the laptop links it with #all), no tile selected
    arrivals: () => openArrivals(),
    belowmin: () => switchTab("belowmin"),
    helper: () => switchTab("helper"), // B-2973
    bags: () => switchTab("bags"), // B-3020
    listingproblems: () => switchTab("belowmin"), // B-2217 (v2.0.178): the Pricing tab's Listing problems group sits at the top
    runreviews: () => switchTab("runreviews"), // B-1792: its own page now
    daily: () => switchTab("daily"),
    blacklist: () => switchTab("blacklist"),
    manualbuy: () => switchTab("manualbuy"),
    runstatus: () => switchTab("runstatus"),
    booksrules: () => switchTab("booksrules"),
    fba: () => switchTab("fba"),
    wizard: () => switchTab("wizard"),
    cashflow: () => switchTab("cashflow"),
    catalog: () => switchTab("catalog"),
    books: () => switchTab("books"),
    bank: () => switchTab("bank"),
    plaid: () => switchTab("bank"),
    accounts: () => switchTab("settings"), // B-1773
    setup: () => switchTab("settings"),
    // B-941 (v2.0.35): Seller Central's Voice of the Customer page.
    voc: () => window.open("https://sellercentral.amazon.com/voice-of-the-customer", "_blank", "noopener"),
    // B-1101 (v2.0.57): Seller Central's Account Health page.
    health: () => window.open("https://sellercentral.amazon.com/performance/account/health", "_blank", "noopener"),
    // B-2804: the bell's places (remote/notifs-view.js). An outside page opens inside the tap, so iOS lets it.
    disbursement: () => { switchTab("cashflow"); setTimeout(() => { const c = document.querySelector("#cfmBody .dsb-card"); if (c && c.scrollIntoView) c.scrollIntoView({ block: "start" }); }, 350); },
    reimb: () => switchTab("reimb"),
    competitors: () => switchTab("competitors"),
    endofrun: () => { switchTab("run"); setTimeout(() => { const c = els.reportCard; if (c && !c.hidden && c.scrollIntoView) c.scrollIntoView({ block: "start" }); }, 250); },
    walmartSignIn: () => window.open("https://www.walmart.com/orders", "_blank", "noopener"),
    samsSignIn: () => window.open("https://www.samsclub.com/orders", "_blank", "noopener"),
    amazonSignIn: () => window.open("https://www.amazon.com/gp/css/order-history", "_blank", "noopener"),
    // B-1319 (v2.0.78): the phone never writes to ScanPower - it shows the House list; the
    // row's detail says to press Update ScanPower batch on the laptop.
    updatebatch: () => openInventoryView("house"),
  }[target];
  if (go) go();
  // B-2804: { focus: "<asin>" } - the Pricing card for that ASIN is scrolled to once it is drawn (best effort, 5 s)
  if (go && opts && opts.focus) {
    let n = 0;
    const t = setInterval(() => {
      n++;
      const e = [...document.querySelectorAll("[data-needs-id]")].find((x) => x.dataset.needsId === opts.focus);
      if (e) { clearInterval(t); try { e.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (err) { e.scrollIntoView(); } e.classList.add("needs-focus"); setTimeout(() => e.classList.remove("needs-focus"), 3000); }
      else if (n >= 12) clearInterval(t);
    }, 400);
  }
}
// B-1773: the notification targets that have a phone page (the rest: the row is Mark done / Dismiss only).
const GL_NOTIF_GO = ["voc", "pipeline", "arrivals", "buyqueue", "runreviews", "wizard", "accounts", "setup", "plaid"];
const glGoHas = (target) => GL_NOTIF_GO.indexOf(target) >= 0;

function glTap(node, fn) {
  node.classList.add("dash-tap");
  node.setAttribute("role", "button");
  node.setAttribute("tabindex", "0");
  node.addEventListener("click", fn);
  node.addEventListener("keydown", (e) => {
    // B-1083: only a key on the card itself (not on something inside it).
    if (e.target !== node) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  });
  return node;
}

function glTile(t) {
  const n = invNode("div", "dash-tile gl-tile gl-tone-" + (t.tone || "flat") + (t.id === "stock" || t.id === "plaid" || t.id === "disburse" ? " wide" : "") + (t.id === "sustain" ? " wide" : ""));
  n.dataset.tile = t.id;
  n.appendChild(invNode("span", "t-label", t.label));
  if (t.id === "disburse") { // B-2761: tonight's payout big + the next nights as bars; the tile opens the Cash tab
    const box = invNode("div", "gl-dsb");
    if (self.ShopperDsbMini) self.ShopperDsbMini.render(box, t.mini);
    n.appendChild(box);
    return glTap(n, () => glGo(t.target));
  }
  // B-944 (v2.0.36): the Bank Balances box - its three rows instead of one big number.
  if (!(Array.isArray(t.rows) && t.value === "") && !(t.value == null && document.documentElement.hasAttribute("data-v2"))) n.appendChild(invNode("b", "gl-num", t.value)); // B-2845: V2 only - the "Buying pace" card has no number
  if (Array.isArray(t.rows)) {
    const list = invNode("div", "gl-bank-rows");
    for (const r of t.rows) {
      const row = invNode("div", r.connected ? "gl-bank-row" : "gl-bank-row gl-bank-off");
      row.dataset.bank = r.key;
      row.appendChild(invNode("span", "gl-bank-label", r.label));
      row.appendChild(invNode("span", "gl-bank-value", r.value));
      list.appendChild(row);
    }
    n.appendChild(list);
  }
  if (t.sub) n.appendChild(invNode("span", "dash-money gl-sub", t.sub));
  // v2.0.139 (B-1821/1826/1827/1830): the Sustainable Spend tile's extra lines (verdict headline, break-even, worth, as-of).
  if (Array.isArray(t.lines)) for (const l of t.lines) n.appendChild(invNode("span", "dash-money gl-line2", l));
  if (t.split) {
    const row = invNode("div", "gl-split");
    for (const s of t.split) {
      const item = invNode("span", "gl-split-item");
      item.appendChild(invNode("span", "gl-split-label", s.label));
      item.appendChild(invNode("span", "gl-split-value", s.value));
      row.appendChild(item);
    }
    n.appendChild(row);
  }
  // B-1479 (v2.0.99): what is missing.
  if (Array.isArray(t.missing) && t.missing.length) n.appendChild(invNode("span", "sustain-missing", "Missing: " + t.missing.join("; ")));
  return glTap(n, () => glGo(t.id === "stock" ? "pipelineAll" : t.target));
}

// B-1256 (v2.0.73): Zach - "way too much on the Do Next list": each card is ONE
// short line with its count; the detail (ASIN lists, titles, reasons) opens in
// place from the small "Details" button (the card itself still goes to its tab).
const GL_COUNT_HIDDEN = ["ownerDraw"];
function glRow(r) {
  const row = invNode("div", "line gl-row gl-sev-" + r.severity);
  row.dataset.row = r.id;
  const notif = r.kind === "notif" && r.notifs && r.notifs[0] ? r.notifs[0] : null; // B-1773: one notification = one row
  const top = invNode("div", "gl-row-top");
  if (document.documentElement.hasAttribute("data-v2") && self.ShopperDashPerf) top.appendChild(self.ShopperDashPerf.icon(self.ShopperGlance.doNextIconOf(r), r.severity)); // B-2845 (V2 Stage 2): the row's icon, tinted by severity
  top.appendChild(invNode("span", "gl-rank", r.rank));
  const main = invNode("div", "gl-main");
  const head = invNode("div", "gl-line");
  head.appendChild(invNode("b", "gl-title", r.short || r.title));
  if (GL_COUNT_HIDDEN.indexOf(r.id) < 0 && Number(r.count) > 0 && !self.ShopperGlance.countInSentence(r.count, r.short || r.title)) head.appendChild(invNode("span", "gl-cnt", r.count)); // B-2279 (v2.0.196): chip only when the sentence lacks the number
  main.appendChild(head);
  if (notif && self.ShopperNotifActions) main.appendChild(self.ShopperNotifActions.build(notif, () => { lastDashboardKey = ""; if (lastPayload) renderDashboard(lastPayload.dashboard, lastPayload); })); // B-1773: Mark done / Dismiss on the row
  top.appendChild(main);
  row.appendChild(top);
  const body = invNode("div", "gl-expand");
  body.hidden = !glOpen.has(r.id);
  const hasMore = !!(r.detail || (r.notifs && r.notifs.length) || (r.short && r.short !== r.title));
  const fill = () => {
    body.textContent = "";
    if (r.short && r.short !== r.title) body.appendChild(invNode("div", "gl-full", r.title));
    // B-1500 (v2.0.104): one row per item (remote/do-next-rows-view.js) instead of one wall of text; the text stays as the fallback.
    const DR = self.ShopperDoNextRows, GG = self.ShopperGlance;
    const dRows = Array.isArray(r.detailRows) ? r.detailRows : [];
    if (dRows.length) body.appendChild(DR.node(dRows, { max: r.id === "pricing" ? 5 : undefined, moreWhere: r.go && r.go.label, footer: r.detailFooter || "", more: r.detailMore || 0, rowExtra: (r.id === "pricingErrors" || r.id === "pricing") && self.ShopperPhoneFix ? (x) => (x.sku ? self.ShopperPhoneFix.build(x.sku) : null) : null })); // B-1599 (v2.0.116): Fix this one on a pricing-error row
    else if (r.detail) body.appendChild(invNode("div", "l-meta", r.detail));
    if (r.id === "pricing" && dRows.length + (Number(r.detailMore) || 0) > 5 && r.go && r.go.target) { // B-2283 L13: the rest is one tap away
      const openP = invNode("button", "link-btn linkish dnr-open", "Open Pricing \u2192");
      openP.type = "button";
      openP.addEventListener("click", (ev) => { ev.stopPropagation(); glGo(r.go.target); });
      body.appendChild(openP);
    }
    if (notif) {
      if (notif.examples && notif.examples.length) {
        const ul = invNode("ul", "dash-ex");
        for (const e of notif.examples) ul.appendChild(invNode("li", null, e));
        if (notif.count > notif.examples.length) ul.appendChild(invNode("li", null, "+" + (notif.count - notif.examples.length) + " more"));
        body.appendChild(ul);
      }
    } else for (const n of r.notifs || []) {
      const c = invNode("div", "line dash-notif sev-" + n.severity);
      const t = invNode("div", "inv-row-top");
      t.appendChild(invNode("span", "dash-sev", n.severity));
      t.appendChild(invNode("span", "inv-title", n.title));
      c.appendChild(t);
      if (n.detail) c.appendChild(invNode("div", "l-meta", n.detail));
      if (n.examples && n.examples.length) {
        const ul = invNode("ul", "dash-ex");
        for (const e of n.examples) ul.appendChild(invNode("li", null, e));
        if (n.count > n.examples.length) ul.appendChild(invNode("li", null, "+" + (n.count - n.examples.length) + " more"));
        c.appendChild(ul);
      }
      // B-1287 (v2.0.75): Mark done / Dismiss / Undo here too (remote/notif-actions.js -> dashNotifAction).
      c.dataset.id = n.id || "";
      if (self.ShopperNotifActions) c.appendChild(self.ShopperNotifActions.build(n, fill));
      body.appendChild(c);
    }
    if (!notif && r.notifs && r.notifs.length && !self.ShopperNotifActions) body.appendChild(invNode("div", "muted small", "Mark done / Dismiss are on the laptop."));
  };
  if (!body.hidden) fill();
  // B-1083 (v2.0.55): the whole card is the button - a "›" at its right edge
  // instead of a full-width button under it. Same targets as before (the
  // label, e.g. "Pricing" / "Old run reviews", is the card's accessible name);
  // "expand" rows open in place, and a tap inside the opened part does not
  // fold them again.
  const gusto = notif && /^https:\/\/(?:[a-z0-9-]+\.)*gusto\.com\//i.test(notif.openUrl || "") ? notif.openUrl : ""; // B-3089: the payment's own page
  const canGo = !notif || !!gusto || (!!r.go.label && glGoHas(r.go.target)); // B-1773: a notification with no phone page just opens its details
  const label = gusto ? "Open Gusto" : r.go.target === "runreviews" ? "Open Old run reviews" : self.ShopperGlance.doNextVerb(r); // B-2279 (v2.0.196): the same words as the laptop; B-2283 L3 / Q16: the phone's own Old run reviews page
  const openState = () => {
    row.classList.toggle("gl-open", !body.hidden);
    for (const x of [row, more]) if (x && x.hasAttribute("aria-expanded")) x.setAttribute("aria-expanded", String(!body.hidden));
    if (more) more.textContent = body.hidden ? "Details \u25BE" : "Details \u25B4"; // B-2285 item 8
  };
  const flip = () => {
    if (glOpen.has(r.id)) glOpen.delete(r.id); else glOpen.add(r.id);
    body.hidden = !glOpen.has(r.id);
    if (!body.hidden) fill();
    openState();
  };
  // B-1256: the detail's own small button (not on an "expand" card - the card opens it).
  let more = null;
  if (hasMore && r.go.target !== "expand") {
    more = invNode("button", "gl-more gl-more-link", "Details \u25BE"); // B-2285 item 8 (Q15): the word shows
    more.type = "button";
    more.setAttribute("aria-label", "Details");
    more.title = "Details";
    more.setAttribute("aria-expanded", String(!body.hidden));
    more.addEventListener("click", (e) => { e.stopPropagation(); flip(); });
    top.appendChild(more);
  }
  const chev = invNode("span", "gl-chev", "\u203A");
  chev.setAttribute("aria-hidden", "true");
  if (canGo) top.appendChild(chev);
  row.classList.add("gl-tap");
  row.setAttribute("aria-label", (r.short || r.title) + " - " + (canGo ? label : "details"));
  if (r.go.target === "expand") row.setAttribute("aria-expanded", String(!body.hidden));
  openState();
  const act = () => {
    if (!canGo) return flip();
    if (gusto) { window.open(gusto, "_blank", "noopener"); return; }
    if (r.go.target !== "expand") return glGo(r.go.target);
    flip();
  };
  glTap(row, (e) => {
    if (e && e.target && body.contains(e.target)) return;
    act();
  });
  row.appendChild(body);
  return row;
}

// B-2233: the named kinds of "N things waiting on your answer" count only when they add up to the phone's own total - same rule as
// dashboard/do-next-input.js needsKindsFor (B-2229). Otherwise [] -> The Daily keeps the old fixed line, never wrong words.
function kindsAddUp(kinds, total) {
  if (!Array.isArray(kinds) || !kinds.length) return [];
  const sum = kinds.reduce((a, k) => a + (Number(k && k.n) || 0), 0);
  return sum === Number(total) ? kinds : [];
}

function renderDashboard(d, p) {
  const G = self.ShopperGlance;
  if (!d || !G) {
    lastDashboardKey = "";
    if (self.ShopperDailyView) self.ShopperDailyView.update(null); // B-1257: nothing to step through yet
    for (const k of ["dashTiles", "dashDoNext"]) els[k].textContent = "";
    els.dashAsOf.textContent = "Waiting for the laptop to send its Dashboard (needs Shopper v4.56 on the laptop, and the Dashboard opened there once).";
    els.dashDoCount.textContent = els.dashNightly.textContent = "";
    els.dashLastHead.textContent = "-";
    els.dashLastSub.textContent = "";
    return;
  }
  const fba = self.ShopperFbaView && self.ShopperFbaView.glance ? self.ShopperFbaView.glance() : { ok: false, empty: true, alerts: [], tiles: [] };
  const arrCounts = p && p.inventory && p.inventory.arrivals ? p.inventory.arrivals.counts : null;
  const bm = p && p.belowMin && p.belowMin.count != null ? Number(p.belowMin.count) : null;
  const ex = d.extra || {};
  const money = d.pipeline.money || null;
  const tiles = G.buildTiles({
    spend: d.spend,
    bank: d.spend.bankBalance,
    bankAsOf: d.spend.bankAsOf, // B-1854: "as of" under the Virtual Bank figure
    plaid: ex.plaid || null,
    disburseMini: ex.disburse && ex.disburse.mini ? ex.disburse.mini : null, // B-2761: the small Disbursement card (replaces the Bank Balances tile)
    now: Date.now(),
    stranded: ex.stranded || null,
    cash: ex.cash || null,
    sustain: ex.sustain || null, // B-1479
    stock: {
      house: money ? money.house : null,
      helper: money ? money.helper : null, // B-2827
      prep: money ? money.prep : null,
      inTransit: money ? money.inTransit : null,
      fba: fba.ok && !fba.empty ? G.fbaStockValue(fba.tiles) : null,
    },
  });
  const glInput = {
    loaded: true,
    notifications: d.notifications,
    notificationCount: d.openCount,
    nextRun: d.nextRun,
    nightlyReady: !!(ex.nightly && ex.nightly.readyAt),
    needsYou: d.pipeline.available ? d.pipeline.needsYou : 0,
    needsKinds: kindsAddUp(ex.needsKinds, d.pipeline.available ? d.pipeline.needsYou : 0), // B-2233
    arrivalsToday: d.pipeline.available ? d.pipeline.arrivalsToday : 0,
    overdue: arrCounts ? arrCounts.overdue : 0,
    belowMin: Number.isFinite(bm) ? bm : null,
    runReviews: d.runReviews,
    fbaAlerts: fba.alerts,
    stranded: ex.stranded || null,
    // B-941 (v2.0.35): listings at Poor / Very poor CX Health.
    voc: ex.voc || null,
    // B-971 (v2.0.39): a background check that failed or went quiet.
    bgChecks: ex.bgChecks || null,
    // B-1101 (v2.0.57): a new Policy Compliance violation.
    accountHealth: ex.accountHealth || null,
    // B-1125 (v2.0.58): units paying (or about to pay) the aged-inventory surcharge.
    agedInventory: ex.agedInventory || null,
    // B-1257 (v2.0.73): the Min tab's listings - The Daily's "new since your last review".
    belowMinItems: p && p.belowMin && Array.isArray(p.belowMin.rows) ? p.belowMin.rows : null,
    trouble: ex.trouble || null, // B-2871: listings with a complaint problem (red on the buy list)
    // B-1319 (v2.0.78): house arrivals for the open ScanPower batch (the laptop adds them).
    batchOffer: ex.batchOffer || null,
    // B-1369 (v2.0.82): the COGS check's own row.
    cogsCheck: ex.cogsCheck || null,
    // B-2215 (v2.0.178): in-stock listings with Seller Snap repricing off.
    repricingOff: ex.repricingOff || null,
    // B-862 (v2.0.23): listings deactivated for a pricing error.
    pricingErrors: ex.pricingErrors || null,
    now: Date.now(),
  };
  lastGlInput = glInput;
  // B-1632 (v2.0.120): a row whose every item he snoozed / dismissed (on the laptop) is not listed (until the PWA push, the phone shows it).
  const allRows = G.buildDoNext(glInput); // The Daily's own steps (remote/daily-view.js); Do next below is Main's list (B-1776)
  // B-1257 (v2.0.73): The Daily (remote/daily-view.js) - a step ignored there
  // (on this phone or the laptop) is off Do next until its time is up.
  const DV = self.ShopperDailyView;
  const dvOut = DV ? DV.update({
    rows: allRows,
    daily: ex.daily || null,
    dailyRows: Array.isArray(ex.dailyRows) ? ex.dailyRows : null, // B-2299: Main's step rows (null = an older laptop: the phone's own list)
    go: glGo,
    rerender: () => { lastDashboardKey = ""; if (lastPayload) renderDashboard(lastPayload.dashboard, lastPayload); },
    overviewInput: {
      cash: ex.cash || null,
      now: Date.now(),
      fbaTiles: fba.ok && !fba.empty ? fba.tiles : null,
      house: d.pipeline.available ? d.pipeline.house : null,
      helper: d.pipeline.available && d.pipeline.helper > 0 ? d.pipeline.helper : null, // B-2827
      prep: d.pipeline.available ? d.pipeline.prep : null,
      aged: ex.agedInventory || null,
      plaid: ex.plaid || null,
      virtualBank: d.spend.bankBalance,
      payoutNext30: ex.cash && ex.cash.payoutNext30 ? ex.cash.payoutNext30 : null,
      matchScore: ex.matchScore || null, // B-2107
      payoutNext: ex.payoutNext || null, // B-1268 (v2.0.74): Amazon's open settlement
      disburse: ex.disburse || null, // B-2657: "Disburse tonight: $X" (Main's disbursement forecast)
      arrivalsToday: d.pipeline.available ? d.pipeline.arrivalsToday : null,
      overdue: arrCounts ? arrCounts.overdue : null,
    },
  }) : null;
  // B-1759 (v2.0.130): quiet VoC / Account Health ids leave Do next only; The Daily (above) keeps the full set.
  const dn = ex.doNext && Array.isArray(ex.doNext.rows) ? ex.doNext : null; // B-1776 (v2.0.133): the ONE Do next list, built on the main computer
  // An "Ignore for" just pressed in The Daily on this phone shows at once; Main's next list already leaves it out.
  const dvKeep = dvOut && Array.isArray(dvOut.rows) ? new Set(dvOut.rows.map((r) => r.id)) : null;
  const dvStep = new Set(allRows.map((r) => r.id));
  const dvOff = (id) => !!dvKeep && dvStep.has(id) && !dvKeep.has(id);
  const rows = dn ? dn.rows.filter((r) => !(dvOff(r.id) || (r.id === "pricing" && Array.isArray(r.parts) && r.parts.length && r.parts.every((x) => dvOff(x.id))))) : [];
  const V2 = document.documentElement.hasAttribute("data-v2"); // B-2845 (V2 Stage 2): every change below is gated on it; V2 off = today's Dashboard
  const key = JSON.stringify([tiles, V2 ? (ex.cash ? [ex.cash.through, ex.cash.days] /* B-2968: the days themselves - a rebuild can add only their spend */ : null) : 0, rows.map((r) => [r.id, r.title, r.detail, r.severity, r.go.label, (r.notifs || []).map((n) => n.key)]), d.lastRun, ex.nightly, d.remoteBuiltAt, d.stale, d.spend.bankRecent, d.spend.bankDaily, (d.spend.underwater || []).map((u) => [u.asin, u.avg30, u.avg90, u.sourceDb, u.sbNow, u.bankEffect, u.margin30, u.margin90]) /* B-2700 */, ex.bgChecks || null, ex.accountHealth || null, d.resolvedHand || null, ex.voc || null, ex.agedInventory || null, dn ? dn.at : null]);
  if (key === lastDashboardKey) return;
  lastDashboardKey = key;
  for (const k of ["dashTiles", "dashDoNext"]) els[k].textContent = "";
  const nyLine = ex.needsYou && ex.needsYou.at && ex.needsYou.counts ? " " + ex.needsYou.counts.total + " to do" + (ex.needsYou.counts.items > 0 ? " (" + ex.needsYou.counts.items + (ex.needsYou.counts.items === 1 ? " item" : " items") + ")" : "") + " (Optiplex, " + dashAgoMs(ex.needsYou.at) + ")." : ""; // B-1653; B-2283 L2: tasks, with the items beside
  const dashAsOfText = "Figures from the laptop's last Dashboard refresh, " + dashAgoMs(d.remoteBuiltAt) + "." + nyLine +
    (d.stale ? " Refresh on the laptop for live figures." : "") + " Read-only.";
  // B-1088 (v2.0.55): one "Updated N min ago" line (stale figures still say so); the sentence behind its ⓘ.
  if (self.ShopperUpdated) self.ShopperUpdated.set(els.dashAsOf, { at: d.remoteBuiltAt, warn: d.stale ? "refresh on the laptop" : "", detail: dashAsOfText });
  else els.dashAsOf.textContent = dashAsOfText;

  if (!V2 || !self.ShopperDashPerf) for (const t of tiles) els.dashTiles.appendChild(glTile(t));
  else {
    // B-2845: Yesterday / This Month move into the performance block; Sustainable spend splits into a headline tile + the "Buying pace" card; Stock gets its mix bar.
    for (const t of tiles) {
      if (t.id === "sbYesterday" || t.id === "sbMonth") continue;
      if (t.id === "sustain") {
        els.dashTiles.appendChild(glTile({ id: "sustainHead", label: t.label, value: t.value, sub: t.sub, tone: t.tone, target: t.target }));
        els.dashTiles.appendChild(glTile({ ...t, label: "Buying pace", value: null, sub: "", split: [...G.buyingPaceRows(ex.sustain || null), ...(t.split || [])] }));
        continue;
      }
      const node = glTile(t);
      if (t.id === "stock") self.ShopperDashPerf.stockMix(node, G.stockMix({ house: money ? money.house : null, prep: money ? money.prep : null, inTransit: money ? money.inTransit : null, fba: fba.ok && !fba.empty ? G.fbaStockValue(fba.tiles) : null }));
      els.dashTiles.appendChild(node);
    }
    const perfSec = document.getElementById("perfSectionPhone");
    if (perfSec) {
      perfSec.hidden = false;
      const daily = document.getElementById("dashDailyBtn"), headRow = perfSec.querySelector(".dash-perf-head");
      if (daily && headRow && daily.parentNode !== headRow) { // once: The Daily moves to the performance head (same node, id and handler)
        const launch = daily.parentNode;
        headRow.appendChild(daily);
        daily.className = "link-btn dash-daily-link daily-open-btn";
        if (launch && launch.classList && launch.classList.contains("daily-launch") && !launch.children.length) launch.hidden = true;
      }
      self.ShopperDashPerf.render(document.getElementById("perfCardsPhone"), G.perfCards(ex.cash || null, Date.now()), { goTo: glGo, onReadSpend: () => sendCommand("cashFlowRefresh", {}) });
    }
  }
  if (V2 && self.ShopperStarlight && self.ShopperStarlight.scan) self.ShopperStarlight.scan(els.dashTiles); // B-2845
  renderBank(d.spend);

  els.dashDoCount.textContent = V2 ? rows.length + " open" : "(" + rows.length + ")";
  if (!dn) {
    els.dashDoCount.textContent = "";
    els.dashDoNext.appendChild(invNode("div", "muted", "Do next comes from the main computer - it needs Shopper v2.0.133 there."));
  } else if (!rows.length) {
    const unknown = !d.nextRun || d.nextRun.state === "unknown";
    els.dashDoNext.appendChild(invNode("div", "muted", unknown ? "Nothing flagged - but today's spend figures are not loaded (refresh the Dashboard on the laptop)." : "All caught up. Nothing needs you right now."));
  }
  if (!V2) for (const r of rows) els.dashDoNext.appendChild(glRow(r));
  else for (const run of G.doNextAreaRuns(rows)) { // B-2845: a small label before each run of rows of the same area (order unchanged)
    const lab = invNode("div", "gl-area s-v2-short-label", run.label);
    lab.setAttribute("role", "presentation");
    lab.dataset.area = run.area;
    els.dashDoNext.appendChild(lab);
    for (const r of run.rows) els.dashDoNext.appendChild(glRow(r));
  }
  if (dn && dn.more > 0) els.dashDoNext.appendChild(invNode("div", "muted small", "+" + dn.more + " more on the laptop's Dashboard."));
  // B-1347 (v2.0.82): closed "check by hand" items, with Undo.
  if (self.ShopperNotifActions && self.ShopperNotifActions.buildResolved) {
    const closed = self.ShopperNotifActions.buildResolved(d.resolvedHand, () => { lastDashboardKey = ""; if (lastPayload) renderDashboard(lastPayload.dashboard, lastPayload); });
    if (closed) els.dashDoNext.appendChild(closed);
  }
  if (V2 && self.ShopperStarlight && self.ShopperStarlight.scan) self.ShopperStarlight.scan(els.dashDoNext); // B-2845: the area labels and the count are re-judged after every redraw

  // status: last run (tap = its report) + the nightly buy list
  const last = d.lastRun;
  if (!last.available) {
    els.dashLastHead.textContent = "No run yet";
    els.dashLastSub.textContent = "";
  } else {
    els.dashLastHead.textContent = last.status + (last.totalSpent != null ? " · " + dashMoneyShort(last.totalSpent) : "");
    els.dashLastSub.textContent =
      last.bought + " bought · " + last.failed + " failed" +
      (last.finishedAt ? " · " + centralText(last.finishedAt) : "");
  }
  const nt = ex.nightly;
  els.dashNightly.textContent = !nt ? "" : nt.enabled && nt.nextAt ? "Next nightly buy list: " + centralText(nt.nextAt) : "Nightly buy list: off";
  // B-971 (v2.0.39): "Voice of the Customer: read 2h ago - 0 Poor / 1 Fair".
  if (els.dashChecks) {
    els.dashChecks.textContent = "";
    if (ex.bgChecks && G.bgCheckLines) {
      for (const c of G.bgCheckLines(ex.bgChecks, Date.now())) els.dashChecks.appendChild(invNode("div", c.failed || c.stale ? "warn-text" : "", c.line));
    }
    // B-1101 (v2.0.57): the Account Health rating line (shared words, lib/dashboard-todo.js).
    const hl = ex.accountHealth && G.accountHealthLine ? G.accountHealthLine(ex.accountHealth, Date.now()) : null;
    if (hl) els.dashChecks.appendChild(invNode("div", hl.bad ? "warn-text" : "", hl.text));
  }
}
