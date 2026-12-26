// remote/queue-actions-view.js - B-1794 (v2.0.135): the Buy Queue buttons the phone could not send:
// Clear a finished queue (own labelled button + confirm), the pre-run buy order (up / down / back to
// ranked - B-1927 moved those to queue-preview-view.js), the pack-rank check ("needs a rank" -> the editor) and Recovery "forget what it learned".
// Host: #queueActionsHost. Data: payload.run, payload.lines, payload.buylist.generatedAt. Text nodes only.
(function () {
  "use strict";
  // ---- shared tiny kit (same text in every *-actions-view.js; see test v20135-phone-buy-actions) ----
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; };
  const say = (t, bad) => { try { if (typeof toast === "function") toast(t, !!bad); } catch (e) { /* no toast */ } };
  const pl = () => { try { return typeof lastPayload !== "undefined" ? lastPayload : null; } catch (e) { return null; } };
  const pg = () => { const p = pl(); return p && p.pages && typeof p.pages === "object" ? p.pages : {}; };
  const labels = (o) => { try { if (typeof REMOTE_LABELS !== "undefined") Object.assign(REMOTE_LABELS, o); } catch (e) { /* labels are cosmetic */ } };
  // One command; waits for the laptop's answer; a refusal or {ok:false} toasts its reason. -> { ok, result } | null
  async function act(name, body, o) {
    o = o || {};
    if (o.confirm && !(await inPageConfirm(o.btn || null, o.confirm))) return null;
    const R = self.ShopperRemote;
    if (!R) { say("Not connected.", true); return null; }
    const btn = o.btn;
    const was = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.classList.add("is-busy"); btn.textContent = "Working..."; }
    try {
      const id = await R.sendCommand(name, body || {});
      if (!id) return null;
      const status = await R.waitFor(id);
      let row = null;
      try { row = await R.commandRow(id); } catch (e) { row = null; }
      const res = row && row.result && typeof row.result === "object" ? row.result : null;
      if (status !== "done") { say(((row && row.reason) || "Not done (" + status + ").").slice(0, 200), true); return { ok: false, result: res }; }
      if (res && res.ok === false) { say(String(res.reason || res.error || "The computer refused.").slice(0, 200), true); return { ok: false, result: res }; }
      if (res && res.note === "no direct response") say("Started on the computer - watch the activity bar.");
      return { ok: true, result: res };
    } catch (e) {
      say("Not sent: " + ((e && e.message) || "no connection"), true);
      return null;
    } finally {
      if (btn) { btn.disabled = false; btn.classList.remove("is-busy"); btn.textContent = was; }
    }
  }
  const btnOf = (text, cls, fn) => { const b = el("button", cls || "mini-btn", text); b.type = "button"; b.addEventListener("click", () => fn(b)); return b; };
  const typing = (host) => { const a = document.activeElement; return !!(a && host && host.contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA")); };
  labels({
    queueClear: "Clear the finished queue", queueClearStale: "Clear a stale finished queue", queueSetOrder: "Set the buy order",
    queueResetOrder: "Back to the ranked order", packRankQuestion: "Pack rank question", packRankSave: "Save the pack rank",
    packRankStatus: "Pack rank check", recoveryClearLearned: "Forget what Recovery learned",
  });
  const FINISHED = new Set(["done", "aborted", "error"]);
  const BUYABLE = new Set(["walmart", "samsclub", "homedepot", "target", "amazon", "petsmart", "walgreens"]); // lib/retailers.js
  let host = null, drawnKey = "", staleSent = false, rankState = null, rankOpen = null, autoSig = null;

  // B-1927 (v2.0.146): the idle payload has no lines (run: null); the approved lines are the ones Main answered to "Preview"
  // (remote/queue-preview-view.js), which also owns the up / down order buttons now.
  function previewLines(p) {
    const Q = self.ShopperQueuePreview;
    const lines = Q && typeof Q.buyLines === "function" ? Q.buyLines() : [];
    // B-2375: every store Shopper buys from asks for a pack rank; a line already on a store Shopper does not buy from (a manual store) never does.
    return lines.filter((l) => l && l.asin && (!l.retailer || BUYABLE.has(String(l.retailer).toLowerCase())));
  }
  // Sorted, so moving a line up or down (same lines, new order) does not count as another line set and re-run the check.
  const lineSig = (lines) => lines.map((l) => l.asin).sort().join(",");
  // b = the pressed button, or null for B-2330's automatic check (no button to grey out, and a miss is silent - the button is still there).
  async function checkRanks(lines, b) {
    const M = self.ShopperManualPrint;
    if (!M || !M.runCommand) { if (b) say("Not connected.", true); return; }
    const asins = [...new Set(lines.map((l) => l.asin))].slice(0, 200);
    const sig = lineSig(lines);
    let was = "";
    if (b) { b.disabled = true; was = b.textContent; b.textContent = "Checking..."; }
    const out = await M.runCommand("packRankStatus", { asins });
    if (b) { b.disabled = false; b.textContent = was; }
    const r = out && out.result;
    if (!out || out.status !== "done" || !r || r.ok === false) { if (b) say(((r && (r.reason || r.error)) || (out && out.reason) || "Could not check the pack rank.").toString().slice(0, 200), true); return; }
    const unranked = [].concat(r.unranked || r.needsRank || []).map((x) => (typeof x === "string" ? x : x && x.asin)).filter(Boolean);
    rankState = { unranked, ranked: [].concat(r.ranked || []).length, at: Date.now(), sig };
    drawnKey = "";
    draw();
  }
  // B-2330: "N products need a pack rank - Rank" right under the Start buttons; Rank scrolls to the per-line Rank buttons below.
  function startLine(on) {
    let line = document.getElementById("packRankPhoneLine");
    if (!on) { if (line) line.hidden = true; return; }
    const row = document.getElementById("startBtns");
    if (!row || !row.parentNode) return;
    const n = rankState.unranked.length;
    if (!line) {
      line = el("p", "pr-start-line");
      line.id = "packRankPhoneLine";
      row.parentNode.insertBefore(line, row.nextSibling);
    }
    if (line.dataset.n !== String(n)) {
      line.dataset.n = String(n);
      line.textContent = "";
      line.appendChild(el("span", "pr-start-text", n + " product" + (n === 1 ? "" : "s") + " need" + (n === 1 ? "s" : "") + " a pack rank \u00b7"));
      line.appendChild(btnOf("Rank", "mini-btn", () => { try { host && host.scrollIntoView({ block: "start" }); } catch (e) { /* the buttons are just below */ } }));
    }
    line.hidden = false;
  }
  async function openRank(line, slot, b) {
    const M = self.ShopperManualPrint;
    const per = Number(line.itemsPerUnit) > 0 ? Number(line.itemsPerUnit) : 1;
    const unit = Number(line.expectedCost) > 0 && Number(line.qty) > 0 ? Number(line.expectedCost) / Number(line.qty) : 0;
    b.disabled = true;
    const out = await M.runCommand("packRankQuestion", { asin: line.asin, url: line.sourceUrl || "", title: String(line.title || "").slice(0, 200), itemsPerUnit: per, unitCost: unit, retailer: String(line.retailer || "").toLowerCase() });
    b.disabled = false;
    const q = out && out.result;
    if (!out || out.status !== "done" || !q || q.ok === false || !q.token) { say(((q && (q.reason || q.error)) || "No pack-rank question for that line.").toString().slice(0, 200), true); return; }
    rankOpen = line.asin;
    slot.textContent = "";
    if (!self.ShopperPackRankPhone) { say("The pack-rank editor is not loaded.", true); return; }
    self.ShopperPackRankPhone.render(slot, q.question || q, async (choice) => {
      const r = await act("packRankSave", { token: q.token, choice });
      if (r && r.ok) { say("Pack rank saved."); slot.textContent = ""; rankOpen = null; rankState = null; autoSig = null; drawnKey = ""; draw(); }
    });
  }

  function draw() {
    host = host || document.getElementById("queueActionsHost");
    if (!host) return;
    const p = pl() || {};
    const run = p.run || null;
    const lines = previewLines(p);
    const sig = lineSig(lines);
    if (rankState && rankState.sig !== sig) rankState = null; // an answer for another line set is no answer
    const key = JSON.stringify([run && [run.status, run.startedAt], lines.map((l) => l.asin), rankState]);
    if (key === drawnKey || typing(host) || rankOpen) return;
    drawnKey = key;
    host.textContent = "";
    const box = el("div", "qax-box");
    const finished = !!(run && FINISHED.has(run.status));
    // B-2330: one automatic pack-rank check per line set (never on a timer); a save re-arms it.
    if (!run && lines.length && !rankState && autoSig !== sig) { autoSig = sig; checkRanks(lines, null); }
    startLine(!run && !!(rankState && rankState.unranked.length));
    if (finished) {
      if (!staleSent) {
        const gen = p.buylist && p.buylist.generatedAt, started = run.startedAt;
        if (gen && started && new Date(gen).getTime() > new Date(started).getTime()) { staleSent = true; act("queueClearStale", {}); }
      }
    }
    if (!run && lines.length) {
      box.appendChild(btnOf("Check pack ranks", "secondary-btn", (b) => checkRanks(lines, b)));
    }
    if (rankState) {
      box.appendChild(el("p", "muted small", rankState.unranked.length ? rankState.unranked.length + " need a rank:" : "Every line has a pack rank."));
      rankState.unranked.forEach((asin) => {
        const line = lines.find((l) => l.asin === asin) || { asin };
        const r = el("div", "qax-rank");
        const head = el("div", "l-actions");
        head.appendChild(el("span", "qax-name", (line.title || asin).slice(0, 60)));
        const slot = el("div", "qax-rank-slot");
        head.appendChild(btnOf("Rank it", "mini-btn", (b) => openRank(line, slot, b)));
        r.appendChild(head); r.appendChild(slot);
        box.appendChild(r);
      });
    }
    // B-2074: a rarely wanted, destructive button lives behind a menu (same command, same confirm).
    const more = el("details", "sfold-more");
    const moreSum = el("summary", "", "More ▾"); // B-2285 item 9: a word, not a stray "…"
    moreSum.setAttribute("aria-label", "More");
    more.appendChild(moreSum);
    // B-2512 (n1130): the set editor - an ASIN that already has a Source Database link made a set of 2 to 4 listings (remote/set-editor-view.js).
    more.appendChild(btnOf("Make an ASIN a set", "secondary-btn", () => { if (self.ShopperSetEditorPhone) self.ShopperSetEditorPhone.open(""); else say("The set editor is not loaded.", true); }));
    more.appendChild(btnOf("Forget what Recovery learned", "secondary-btn danger-btn", (b) => act("recoveryClearLearned", {}, { btn: b, confirm: "Forget everything Recovery has learned? It will learn again from the next run." })));
    box.appendChild(more);
    // B-2285 item 9: "Clear finished queue" is destructive and apart - its own row at the END of the box, with a rule above (same command, same confirm).
    if (finished) {
      const clearRow = el("div", "qax-clear-row");
      clearRow.appendChild(btnOf("Clear finished queue", "danger-btn qax-clear", (b) => act("queueClear", {}, { btn: b, confirm: "Clear the finished queue? The report stays in Last run." })));
      box.appendChild(clearRow);
    }
    // the card only when the box holds a button of its own; a box with just the More menu is no empty card
    if (finished || (!run && lines.length) || rankState) { box.classList.add("section"); host.appendChild(box); }
    else host.appendChild(more);
  }
  function start() { draw(); setInterval(draw, 2000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  self.ShopperQueueActions = Object.freeze({ draw });
})();
