// remote/relay-realtime.js - B-2740 (v2.0.265): the phone hears "the computer wrote its state / finished your tap" the moment it happens,
// instead of on its next 3 s check. Classic script; exposes globalThis.ShopperRealtime. The text between the "core" markers is the same
// as lib/relay-realtime.js (the extension's copy) - test/v20265-b2740-relay-speed.test.mjs fails when they differ.
// The phone keeps its own polling (slower while this link is up); if the socket cannot open, nothing changes for the user.
(function (root) {
  "use strict";
// <core> - the shared Phoenix-channel client. The SAME text sits in lib/relay-realtime.js and remote/relay-realtime.js
// (test/v20265-b2740-relay-speed.test.mjs pins that the two copies match). No vendor library; never throws; never blocks.
//
// Supabase Realtime speaks the Phoenix channel protocol over one WebSocket (vsn 1.0.0 = plain JSON objects):
//   join   { topic, event: "phx_join", payload: { config: { postgres_changes: [...] }, access_token }, ref }
//   beat   { topic: "phoenix", event: "heartbeat", payload: {}, ref }          every heartbeatMs (25 s)
//   token  { topic, event: "access_token", payload: { access_token }, ref }    when the session token was renewed
//   change { event: "postgres_changes", payload: { data: { type, table, record, old_record } } }
// Every failure ends the same way: the socket is dropped, the state says "down" with the reason, and a new try is made after
// 1 s, 2 s, 4 s ... 30 s. Nothing here ever stops the caller's own polling - the socket only makes it quicker.
function createRealtimeClient(opts) {
  const o = opts || {};
  const WS = o.WebSocketImpl || (typeof WebSocket !== "undefined" ? WebSocket : null);
  const setT = o.setTimer || ((f, ms) => setTimeout(f, ms));
  const clearT = o.clearTimer || ((t) => clearTimeout(t));
  const heartbeatMs = Number(o.heartbeatMs) > 0 ? Number(o.heartbeatMs) : 25000;
  const backoffMin = Number(o.backoffMinMs) > 0 ? Number(o.backoffMinMs) : 1000;
  const backoffMax = Number(o.backoffMaxMs) > 0 ? Number(o.backoffMaxMs) : 30000;
  const topic = String(o.topic || "realtime:public:commands");
  const changes = Array.isArray(o.changes) ? o.changes : [];
  let ws = null, running = false, state = "off", lastError = "", ref = 0, joinRef = "", gen = 0;
  let beatTimer = null, beatPending = false, retryTimer = null, wait = backoffMin, sentToken = "";
  let joined = false, sysOk = false, upFor = 0;

  function setState(s, err) { state = s; if (err !== undefined) lastError = err; if (typeof o.onStatus === "function") { try { o.onStatus({ state, error: lastError }); } catch (e) { /* a status listener never breaks the client */ } } }
  function socketUrl() {
    const base = String(o.url || "").replace(/\/+$/, "").replace(/^http/i, "ws");
    return base + "/realtime/v1/websocket?apikey=" + encodeURIComponent(String(o.anonKey || "")) + "&vsn=1.0.0";
  }
  function send(t, event, payload) {
    if (!ws) return false;
    try { ws.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref), join_ref: joinRef })); return true; } catch (e) { return false; }
  }
  // "up" (and the short retry wait) is earned only when the relay has really subscribed: it answers the join with ok FIRST and says "Unable to
  // subscribe ..." (a table missing from the publication) AFTER, so the join reply alone proves nothing. Seen: the system ok message, or the
  // link staying joined for 60 s with no error.
  function markUp() { wait = backoffMin; setState("up", ""); }
  function drop() {
    joined = false; sysOk = false; upFor = 0;
    if (beatTimer) { clearT(beatTimer); beatTimer = null; }
    beatPending = false;
    const s = ws; ws = null;
    if (s) { try { s.onopen = s.onmessage = s.onerror = s.onclose = null; } catch (e) { /* ignore */ } try { s.close(); } catch (e) { /* ignore */ } }
  }
  function retryLater() {
    if (!running || retryTimer) return;
    const ms = wait;
    wait = Math.min(backoffMax, wait * 2);
    retryTimer = setT(() => { retryTimer = null; connect(); }, ms);
  }
  function fail(myGen, why) {
    if (myGen !== gen) return;
    gen++;
    drop();
    setState(running ? "down" : "off", String(why || "closed").slice(0, 200));
    retryLater();
  }
  function beat(myGen) {
    if (myGen !== gen || !ws) return;
    if (beatPending) { fail(myGen, "the relay stopped answering"); return; }
    beatPending = true;
    upFor += heartbeatMs;
    if (joined && state !== "up" && upFor >= 60000) markUp();
    if (!send("phoenix", "heartbeat", {})) { fail(myGen, "could not send"); return; }
    // the sign-in renews about once an hour: the new token is handed to the channel so the relay keeps allowing the rows
    Promise.resolve().then(() => (typeof o.getToken === "function" ? o.getToken() : null)).then((t) => {
      if (myGen === gen && t && t !== sentToken) { if (send(topic, "access_token", { access_token: t })) sentToken = t; }
    }).catch(() => {});
    beatTimer = setT(() => beat(myGen), heartbeatMs);
  }
  function onMessage(myGen, raw) {
    if (myGen !== gen) return;
    let m = null;
    try { m = JSON.parse(typeof raw === "string" ? raw : String(raw)); } catch (e) { return; }
    if (!m || typeof m !== "object") return;
    if (m.event === "phx_reply") {
      if (m.topic === "phoenix") { beatPending = false; return; }
      if (m.topic === topic && String(m.ref) === joinRef) {
        const p = m.payload || {};
        if (p.status !== "ok") { fail(myGen, "the relay refused the live link: " + String((p.response && (p.response.reason || p.response.message)) || p.status || "no reason")); return; }
        const got = p.response && Array.isArray(p.response.postgres_changes) ? p.response.postgres_changes.length : changes.length;
        if (got < changes.length) { fail(myGen, "the relay did not accept the change filter"); return; }
        joined = true;
        if (sysOk) markUp();
        beatTimer = setT(() => beat(myGen), heartbeatMs);
      }
      return;
    }
    if (m.event === "system" && m.payload && m.payload.status === "ok") { sysOk = true; if (joined) markUp(); return; }
    if (m.event === "system" && m.payload && m.payload.status === "error") { fail(myGen, String(m.payload.message || "the relay could not subscribe")); return; }
    if (m.event === "phx_error" || m.event === "phx_close") { fail(myGen, "the channel closed"); return; }
    if (m.event === "postgres_changes" && m.payload && m.payload.data) {
      const d = m.payload.data;
      if (typeof o.onChange === "function") { try { o.onChange({ type: String(d.type || ""), table: String(d.table || ""), record: d.record || null, old: d.old_record || null }); } catch (e) { /* a listener never breaks the socket */ } }
    }
  }
  async function connect() {
    if (!running || ws) return;
    const myGen = ++gen;
    setState("connecting");
    let token = null;
    try { token = typeof o.getToken === "function" ? await o.getToken() : null; } catch (e) { token = null; }
    if (!running || myGen !== gen) return;
    if (!token) { fail(myGen, "not signed in to the relay"); return; }
    if (!WS) { fail(myGen, "this page has no WebSocket"); return; }
    let sock = null;
    try { sock = new WS(socketUrl()); } catch (e) { fail(myGen, "could not open: " + String((e && e.message) || e).slice(0, 120)); return; }
    ws = sock;
    sock.onopen = () => {
      if (myGen !== gen) return;
      joinRef = String(ref + 1);
      sentToken = token;
      const cfg = { broadcast: { ack: false, self: false }, presence: { key: "" }, postgres_changes: changes.map((c) => ({ event: c.event, schema: "public", table: c.table, filter: c.filter })) };
      if (!send(topic, "phx_join", { config: cfg, access_token: token })) fail(myGen, "could not send");
    };
    sock.onmessage = (ev) => onMessage(myGen, ev && ev.data);
    sock.onerror = () => { if (myGen === gen) lastError = "socket error"; };
    sock.onclose = (ev) => fail(myGen, "the connection closed" + (ev && ev.code ? " (" + ev.code + ")" : ""));
  }
  return {
    start() { if (running) return; running = true; wait = backoffMin; connect(); },
    stop() { running = false; gen++; if (retryTimer) { clearT(retryTimer); retryTimer = null; } drop(); setState("off", ""); },
    isUp() { return state === "up"; },
    status() { return { state, error: lastError }; },
  };
}
// </core>

  // live = { url, anonKey, deviceId, getToken, onState(), onCommand(record) }: device_state UPDATE and commands UPDATE of THIS computer.
  // Each kind is debounced (150 ms) so a burst of writes is one read.
  function createPhoneLive(live) {
    const L = live || {};
    const debounceMs = Number(L.debounceMs) >= 0 ? Number(L.debounceMs) : 150;
    const setT = L.setTimer || ((f, ms) => setTimeout(f, ms));
    const timers = {};
    const later = (key, fn) => { if (timers[key]) return; timers[key] = setT(() => { timers[key] = null; try { fn(); } catch (e) { /* ignore */ } }, debounceMs); };
    let client = null;
    return {
      start() {
        if (client) return;
        const id = String(L.deviceId || "");
        client = createRealtimeClient({
          url: L.url, anonKey: L.anonKey, getToken: L.getToken, topic: "realtime:public:device_state",
          WebSocketImpl: L.WebSocketImpl, setTimer: L.setTimer, clearTimer: L.clearTimer, heartbeatMs: L.heartbeatMs, backoffMinMs: L.backoffMinMs, backoffMaxMs: L.backoffMaxMs, onStatus: L.onStatus,
          changes: [{ event: "UPDATE", table: "device_state", filter: "device_id=eq." + id }, { event: "UPDATE", table: "commands", filter: "device_id=eq." + id }],
          onChange: (c) => {
            if (c.table === "device_state" && typeof L.onState === "function") later("state", () => L.onState(c));
            else if (c.table === "commands" && typeof L.onCommand === "function") later("cmd", () => L.onCommand(c.record));
          },
        });
        client.start();
      },
      stop() { if (client) { client.stop(); client = null; } },
      isUp() { return !!client && client.isUp(); },
      status() { return client ? client.status() : { state: "off", error: "" }; },
      deviceId() { return String(L.deviceId || ""); },
    };
  }
  root.ShopperRealtime = Object.freeze({ createRealtimeClient, createPhoneLive });
})(typeof globalThis !== "undefined" ? globalThis : this);
