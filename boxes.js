// remote/boxes.js - B-579 (v4.75). Box contents -> ScanPower, on the phone's
// Inventory tab. Zach dictates into the text box (the keyboard's microphone),
// taps Read boxes, checks the boxes the laptop worked out, answers any
// question, taps Upload. ⚠ Owns no rules: the laptop reads the words, works
// out every number, and refuses what it must (lib/box-contents.js,
// background/box-contents-handlers.js). What is drawn here is what the laptop
// published (payload.boxes). Built with textContent only (no innerHTML).
//
// B-711 (v4.95): box contents in steps. The box list lives on the laptop,
// not in this text box: each read ADDS the boxes just said. Every saved box
// has a Remove button; upload stays its own confirmed tap.
// B-712 (v4.96): before the batch reaches ScanPower's Pack step the laptop
// keeps the WORDS (payload.boxes.pending, phase "waiting"); each saved
// message shows with its own Remove, and Re-check reads them once at Pack.
// B-895 (v2.0.28): boxes already in ScanPower (payload.boxes.prior) show
// first - new boxes go after them, and adding on is the default. "Replace
// them instead" is a choice (boxesAnswer {mode}); when the laptop can't
// read those boxes one by one the only choices are Stop (default) or Replace.
// B-896 (v2.0.28): "the rest of 3 Flintstones listings (48 + 48 + 36)"
// shows above the listings it expanded to (box.groups, line.g).
// B-1089 (v2.0.55): the words can never be lost. Read puts them in the
// phone's outbox FIRST (remote/box-outbox.js - saved on the phone, checked)
// and only then empties the text box; they show as "Unsent on this phone"
// until the laptop lists them as stored, and are sent again until it does.
// The text box is never rewritten by the laptop any more (no clear-on-read,
// no put-back): words a read did not turn into boxes stay on the laptop
// (shown below, with Remove). Read is never locked while the laptop works -
// the words queue. "Saved on laptop: N boxes from M messages", "Box C said
// twice - Keep both / Replace", parked lists (Switch back), the archive
// (Restore, 14 days) and Re-read all words are drawn here too. The unsent
// count also goes in #boxesHeaderBadge (the section's header shows it).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const R = () => self.ShopperRemote || { sendCommand: async () => null, waitFor: async () => "unknown" };
  const OB = () => self.ShopperBoxOutbox || null;
  const DRAFT_KEY = "shopperBoxesText";
  // v2.0.54's "words of the read in flight" marker - read once, then dropped (B-1089).
  const SENT_KEY = "shopperBoxesSent";
  // Same as textHash in lib/box-contents-steps.js (test v495 checks parity).
  function textHash(s) {
    const t = String(s == null ? "" : s).trim();
    let h = 5381;
    for (let k = 0; k < t.length; k++) h = ((h * 33) ^ t.charCodeAt(k)) >>> 0;
    return h.toString(16);
  }

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function btn(label, cls, onClick) {
    const b = node("button", cls || "secondary-btn", label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function clear(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }
  function lsGet(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
  function hhmm(ms) {
    try { return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); } catch { return ""; }
  }

  let built = false;
  let ta, readBtn, batchSel, statusEl, clearBtn, badge, outEl, savedEl, noteEl, moreEl, workEl;
  let last = null;
  const picks = {};

  // ---- B-3047: a moving bar while a press is being worked on (work-bar.js). Display only - no press is ever held back by it
  // except the buttons of the card being saved. -----------------------------------------------------------------------------
  const WORK_SLOW_MS = 6 * 60 * 1000; // a long list is read in parts, and a cut-off answer is read twice
  const QUICK_MAX_MS = 3 * 60 * 1000;
  let pressed = null; // { at, id, upd, kind } a read / upload tap the computer has not started
  let running = null; // { phase, tell } what the record was last doing
  let uploadAt = 0;
  const quick = {}; // card key -> { at, id, upd } a short answer waiting for the computer
  const bar = () => self.ShopperWork || null;
  const markNow = () => ({ at: Date.now(), id: String((last && last.id) || ""), upd: Number(last && last.updatedAt) || 0 });
  const answered = (b, m) => !!b && ((Number(b.updatedAt) || 0) > m.upd || String(b.id || "") !== m.id);
  // sent = sendCommand's promise; refused() when the command never went or came back refused.
  function watchSent(sent, refused) {
    Promise.resolve(sent).then((id) => {
      if (!id) { refused(); return; }
      if (R().waitFor) Promise.resolve(R().waitFor(id)).then((st) => { if (st === "failed" || st === "rejected" || st === "cancelled" || st === "not sent") refused(); });
    }, refused);
  }
  function pressWork(kind, name, payload) {
    const mine = (pressed = { ...markNow(), kind });
    if (kind === "upload") uploadAt = mine.at;
    drawWork(last);
    const sent = R().sendCommand(name, payload);
    watchSent(sent, () => { if (pressed !== mine) return; pressed = null; if (bar()) bar().clear("boxes"); });
    return sent;
  }
  function drawQuick(host, key) {
    const m = quick[key];
    if (!m || !bar() || !host) return;
    bar().show(host, { key: "boxes:" + key, text: "Saving...", startedAt: m.at });
    for (const x of host.querySelectorAll ? host.querySelectorAll("button") : []) x.disabled = true;
  }
  function dropQuick(key) { delete quick[key]; if (bar()) bar().clear("boxes:" + key); }
  function pressQuick(host, key, name, payload) {
    const mine = (quick[key] = markNow());
    drawQuick(host, key);
    watchSent(R().sendCommand(name, payload), () => { if (quick[key] !== mine) return; dropQuick(key); if (last) render({ boxes: last }); });
  }
  function drawWork(b) {
    for (const key of Object.keys(quick)) if (answered(b, quick[key]) || Date.now() - quick[key].at > QUICK_MAX_MS) dropQuick(key);
    if (clearBtn) clearBtn.disabled = !!quick.clear;
    drawQuick(workEl, "clear");
    if (pressed && answered(b, pressed)) pressed = null;
    const W = bar();
    if (!W || !workEl) return;
    const phase = b ? b.phase : "idle";
    if (phase === "reading" || phase === "uploading") {
      if (!running || running.phase !== phase) running = { phase, tell: !!b.tell, at: Date.now() };
      const born = /^bx_(\d+)$/.exec(String(b.id || ""));
      W.show(workEl, { key: "boxes", text: workingWords(b), startedAt: phase === "uploading" ? uploadAt || running.at : born ? Number(born[1]) : running.at, slowMs: WORK_SLOW_MS });
      return;
    }
    if (pressed) { W.show(workEl, { key: "boxes", text: "Sent. Waiting for the computer...", startedAt: pressed.at, slowMs: WORK_SLOW_MS }); return; }
    if (!running) return;
    if ((phase === "review" || phase === "done") && (b.result ? b.result.ok : phase === "review")) W.done("boxes", running.phase === "uploading" ? "Uploaded and checked" : running.tell ? "Fixed" : "Boxes read");
    else W.clear("boxes"); // failed, or a read-back that differs: the red text below says why
    running = null;
    uploadAt = 0;
  }
  const workingWords = (b) => (b.phase === "reading" ? (b.tell ? "Claude is fixing it… " : "Reading boxes… ") : "Uploading… ") + (b.step || "");

  function build() {
    const sec = $("boxesSection");
    if (!sec || built) return !!sec;
    built = true;
    const h = node("h3", null, "Box contents → ScanPower");
    // B-1089: the unsent count, for the section header (Builder A's collapsible header reads it).
    badge = node("span", "bx-badge", "");
    badge.id = "boxesHeaderBadge";
    setBadge("");
    h.appendChild(node("span", null, " "));
    h.appendChild(badge);
    sec.appendChild(h);
    sec.appendChild(node("p", "muted small", "Say each box: letter, size (U-Haul Large, or 19 by 17 by 14), weight, and what's in it. Tap the keyboard's microphone to dictate."));
    ta = node("textarea", "bx-text");
    ta.id = "boxesText";
    ta.rows = 7;
    ta.placeholder = "Box A is a U-Haul large, 46 lbs. It has 24 Kotex regular 50-count and 22 Crest Pro-Health Smooth. Box B ...";
    ta.value = lsGet(DRAFT_KEY);
    ta.addEventListener("input", () => { lsSet(DRAFT_KEY, ta.value); readLabel(); });
    sec.appendChild(ta);
    const row = node("div", "bx-row");
    batchSel = node("select", "bx-batch");
    batchSel.setAttribute("aria-label", "ScanPower batch");
    batchSel.addEventListener("change", () => {
      const s = last && (last.saved || last.pending);
      if (!s || !last.batch || !batchSel.value || batchSel.value === last.batch.id) return;
      // B-1089: nothing is dropped any more - the list is parked (Switch back below).
      say("The next read starts a list for that batch. What is saved for " + last.batch.name + " (" + s.text + ") is parked, not dropped - Switch back any time.");
    });
    readBtn = btn("Read boxes", "primary-btn", async () => {
      const text = ta.value.trim();
      // B-711: no words + saved boxes = re-check them against ScanPower.
      if (!text && !(last && (last.saved || last.pending))) return;
      if (!text) {
        pressWork("read", "boxesRead", { text: "", batchId: batchSel.value || "" });
        return;
      }
      const ob = OB();
      if (!ob) {
        // No outbox (an old page): send, and keep the words in the text box.
        await pressWork("read", "boxesRead", { text, batchId: batchSel.value || "" });
        return;
      }
      // B-1089: into the phone's outbox FIRST (saved + checked), then sent.
      const r = ob.add(text, { source: "phone-stock", batchId: batchSel.value || "" });
      if (!r.ok) { say(r.error); return; }
      ta.value = "";
      lsSet(DRAFT_KEY, "");
      say("");
      readLabel();
      renderOutbox();
    });
    clearBtn = btn("Start over", "ghost-btn", async () => {
      const n = OB() ? OB().unsent("phone-stock").length : 0;
      if (!(await confirmStill(null, "Clear the text and every saved box? The list goes to the archive - Restore brings it back for 14 days." + (n ? " " + n + " unsent message(s) on this phone still go to the laptop." : "")))) return;
      ta.value = "";
      lsSet(DRAFT_KEY, "");
      lsSet(SENT_KEY, "");
      clearBtn.disabled = true;
      pressQuick(workEl, "clear", "boxesClear", {});
    });
    row.appendChild(batchSel);
    row.appendChild(readBtn);
    row.appendChild(clearBtn);
    sec.appendChild(row);
    noteEl = node("p", "muted bx-note", "");
    noteEl.hidden = true;
    sec.appendChild(noteEl);
    workEl = node("div", "bx-work"); // B-3047: outside statusEl, which is emptied on every poll
    sec.appendChild(workEl);
    outEl = node("div", "bx-outbox");
    sec.appendChild(outEl);
    savedEl = node("div", "bx-durable");
    sec.appendChild(savedEl);
    statusEl = node("div", "bx-status");
    sec.appendChild(statusEl);
    moreEl = node("div", "bx-more");
    sec.appendChild(moreEl);
    return true;
  }

  // #boxesHeaderBadge: text + data-badge (the section header shows either).
  function setBadge(t) {
    if (!badge) return;
    badge.textContent = t;
    if (badge.dataset) badge.dataset.badge = t;
    else badge.setAttribute("data-badge", t);
    badge.hidden = !t;
  }

  function say(text) {
    if (!noteEl) return;
    noteEl.textContent = text || "";
    noteEl.hidden = !text;
  }

  // B-2203 (v2.0.176): what a confirm card acts on, read when it opens and again after Yes. A redraw under the card (the laptop answered,
  // a read finished, a box was added) refuses with a toast - Yes never acts on the picture the button was drawn from.
  function stillSig(src) {
    const b = src || last || {};
    const d = b.draft || {};
    return [b.id || null, b.batch ? b.batch.id : null, (b.durable && [b.durable.boxes, b.durable.messages]) || null, (d.boxes || []).length, (b.archive || []).map((x) => x.aid), (b.parked || []).map((x) => x.pid), (b.dupes || []).map((x) => x.letter), b.pending ? (b.pending.texts || []).length : null, b.prior ? [b.prior.count, b.prior.units] : null, b.mode || null];
  }
  // drawn = the list the button was drawn from (a redraw can be skipped while editing, so the card compares against THAT, not against what is current when it opens); null = the current list.
  async function confirmStill(drawn, text) {
    const msg = "That changed while you were being asked - look at the list again, then press again.";
    if (typeof self.inPageConfirmStill !== "function") return inPageConfirm(null, text); // an old shell without the helper: the plain card
    return self.inPageConfirmStill(null, text, stillSig, drawn ? { drawn: stillSig(drawn) } : null, () => { say(msg); if (typeof toast === "function") toast(msg, true); });
  }

  function readLabel() {
    if (!readBtn) return;
    const saved = !!(last && (last.saved || last.pending));
    readBtn.textContent = !saved ? "Read boxes" : ta.value.trim() ? "Add boxes" : "Re-check with ScanPower";
  }

  // B-1089: v2.0.54 kept the words in the text box until the laptop reported
  // them read (readHash) and put a failed read's words back. Now the text box
  // is only ever changed by his own tap. This runs once for a phone updated
  // mid-shipment: words v2.0.54 sent and the laptop has read leave the text
  // box; anything else stays in it.
  function syncText(b) {
    const sent = lsGet(SENT_KEY).trim();
    if (!sent || !b) return;
    if (b.readHash && b.readHash === textHash(sent)) {
      const cur = ta.value.trim();
      if (cur.startsWith(sent)) ta.value = cur.slice(sent.length).trim();
      lsSet(DRAFT_KEY, ta.value);
    } else if (b.phase === "reading") return; // that read is still going - look again next time
    lsSet(SENT_KEY, "");
  }

  // B-1089: "Unsent on this phone: N (sending…)" + the words, and the badge.
  function renderOutbox() {
    if (!outEl) return;
    const ob = OB();
    const list = ob ? ob.unsent("phone-stock") : [];
    const all = ob ? ob.unsent() : [];
    clear(outEl);
    setBadge(all.length ? all.length + " unsent" : "");
    if (!list.length) { outEl.hidden = true; return; }
    outEl.hidden = false;
    const online = !(R().laptopOnline && !R().laptopOnline());
    outEl.appendChild(node("p", "bx-unsent", "Unsent on this phone: " + list.length + (online ? " (sending…)" : " (" + (self.ShopperOfflineWords ? self.ShopperOfflineWords.say("they go as soon as it is back") : "the main computer hasn't checked in - they go as soon as it is back") + ")")));
    for (const e of list) {
      const card = node("div", "line bx-unsent-msg");
      card.appendChild(node("div", "l-meta", e.words.length > 400 ? e.words.slice(0, 400) + "…" : e.words));
      const bits = [hhmm(e.at)];
      if (e.sends > 1) bits.push("tried " + e.sends + " times");
      if (e.lastError) bits.push(e.lastError);
      if (e.laptopSaid) bits.push("laptop: " + e.laptopSaid);
      card.appendChild(node("div", "l-meta bx-unsent-meta", bits.filter(Boolean).join(" · ")));
      outEl.appendChild(card);
    }
  }

  // v2.0.55 review: this phone's unsent messages for the list's batch (or for
  // whatever batch the laptop has - "Newest batch").
  function unsentFor(b) {
    const ob = OB();
    if (!ob) return [];
    const bid = b && b.batch ? String(b.batch.id) : "";
    return ob.unsent().filter((e) => !e.batchId || !bid || String(e.batchId) === bid);
  }

  // B-1089: "Saved on laptop: N boxes from M messages · last HH:MM".
  function renderSaved(b) {
    if (!savedEl) return;
    clear(savedEl);
    const d = b && b.durable;
    if (b && b.corrupt) savedEl.appendChild(node("p", "warn-text", "The saved box list could not be read on the laptop (" + b.corrupt.why + "). A copy was kept, and every message is in the journal - tap Re-read all words below."));
    if (!d || (!d.boxes && !d.messages && !d.queued)) return;
    if (d.boxes || d.messages) savedEl.appendChild(node("p", "bx-saved-line", "Saved on laptop: " + d.boxes + " box" + (d.boxes === 1 ? "" : "es") + " from " + d.messages + " message" + (d.messages === 1 ? "" : "s") + (d.lastAt ? " · last " + hhmm(d.lastAt) : "")));
    if (d.queued) savedEl.appendChild(node("p", "muted bx-queued", d.queued + " more message" + (d.queued === 1 ? "" : "s") + " saved - read when this one finishes."));
  }

  // B-1089: parked lists (Switch back), the archive (Restore), Re-read all words.
  function renderMore(b) {
    if (!moreEl) return;
    clear(moreEl);
    const parked = (b && b.parked) || [];
    const arch = (b && b.archive) || [];
    const canReread = !!(b && ((b.durable && b.durable.messages) || b.pending || b.corrupt));
    if (!parked.length && !arch.length && !canReread) return;
    const det = node("details", "bx-more-box");
    if (parked.length || (b && b.corrupt)) det.open = true;
    det.appendChild(node("summary", null, ["Parked lists: " + parked.length, "Archive: " + arch.length, "Re-read all words"].join(" · ")));
    for (const x of parked) {
      const card = node("div", "line bx-parked");
      card.appendChild(node("div", "l-meta", x.text));
      card.appendChild(node("div", "l-meta bx-unsent-meta", "Parked " + hhmm(x.at) + " - " + x.why));
      card.appendChild(btn("Switch back", "ghost-btn bx-switch", () => pressQuick(card, "switch:" + x.pid, "boxesSwitch", { pid: x.pid })));
      drawQuick(card, "switch:" + x.pid);
      det.appendChild(card);
    }
    for (const x of arch) {
      const card = node("div", "line bx-archived");
      card.appendChild(node("div", "l-meta", x.text));
      card.appendChild(node("div", "l-meta bx-unsent-meta", hhmm(x.at) + " - " + x.why));
      card.appendChild(btn("Restore", "ghost-btn bx-restore", async () => {
        if (!(await confirmStill(b, "Restore " + x.text + "? What is saved now goes to the archive first."))) return;
        pressQuick(card, "restore:" + x.aid, "boxesRestore", { aid: x.aid });
      }));
      drawQuick(card, "restore:" + x.aid);
      det.appendChild(card);
    }
    if (canReread) {
      det.appendChild(node("p", "muted small", "Re-read all words: Claude reads every message saved for this batch again and rebuilds the list (the list now goes to the archive)."));
      det.appendChild(btn("Re-read all words", "ghost-btn bx-reread", async () => {
        if (!(await confirmStill(b, "Read every saved message for " + (b.batch ? b.batch.name : "this batch") + " again with Claude and rebuild the box list? The list now goes to the archive first."))) return;
        pressWork("read", "boxesReread", { batchId: b.batch ? b.batch.id : "" });
      }));
    }
    moreEl.appendChild(det);
  }

  function fillBatches(b) {
    const list = (b && b.batches) || [];
    const keep = batchSel.value;
    while (batchSel.firstChild) batchSel.removeChild(batchSel.firstChild);
    const o0 = node("option", null, b && b.batch && (b.saved || b.pending) ? b.batch.name + (b.saved ? " (saved boxes)" : " (saved words)") : "Newest house batch");
    o0.value = "";
    batchSel.appendChild(o0);
    for (const x of list) {
      // B-1320: open house batches only; one not at Pack yet keeps the words.
      const o = node("option", null, x.name + " (" + x.id + ")" + (x.step != null && Number(x.step) < 3 ? " - not at Pack yet" : ""));
      o.value = x.id;
      batchSel.appendChild(o);
    }
    batchSel.value = list.some((x) => x.id === keep) ? keep : "";
  }

  function editing() {
    const a = document.activeElement;
    return !!(statusEl && a && statusEl.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName));
  }

  // B-2886: the label that tells look-alikes apart (the laptop works it out); the cut title is the fallback, the full title is on tap / hover
  function skuName(b, i) {
    const s = (b.skus || []).find((x) => x.i === i);
    return s ? s.l || s.t : "#" + i;
  }
  function skuFull(b, i) {
    const s = (b.skus || []).find((x) => x.i === i);
    return s ? s.ft || s.t : "";
  }

  // B-711: the saved box list. Remove only while the draft is up for review.
  function renderCards(b, box, withRemove) {
    const d = b.draft;
    // B-2884: placed and expected do not match -> the line is red and says what is wrong (the numbers stay)
    if (b.saved) box.appendChild(node("p", b.saved.bad ? "bx-saved bx-saved-bad" : "bx-saved", b.saved.bad && b.saved.words ? b.saved.words : b.saved.text));
    renderNotInBatch(b, box);
    const list = node("div", "lines");
    for (const x of d.boxes) {
      const card = node("div", "line bx-box");
      card.appendChild(node("div", "bx-box-title", (x.letter || "#") + " → B" + x.num + " · " + (x.size || "?") + (x.L ? " (" + x.L + "×" + x.W + "×" + x.H + ")" : "") + " · " + (x.weight == null ? "?" : x.weight) + " lb"));
      if (!x.lines.length) card.appendChild(node("div", "l-meta", "no units"));
      const shown = {};
      for (const l of x.lines) {
        if (l.g != null && x.groups && x.groups[l.g] && !shown[l.g]) { shown[l.g] = true; card.appendChild(node("div", "l-meta bx-group", x.groups[l.g])); }
        const ln = node("div", l.g != null ? "l-meta bx-group-line bx-line" : "l-meta bx-line", l.q + " × " + skuName(b, l.i) + (l.r ? " (the rest)" : ""));
        ln.title = skuFull(b, l.i);
        // the FNSKU tail ("…YXIB") never splits from its dots across two lines
        const tail = /^(.*?)(…[A-Za-z0-9]{2,8})$/.exec(ln.textContent);
        if (tail) { ln.textContent = tail[1]; ln.appendChild(node("span", "bx-tail", tail[2])); }
        // B-2886: "?" = Claude picked this look-alike by the words alone - one tap switches the line to the other one (no card, no block)
        if (withRemove && l.u && l.a != null && x.key) {
          const chip = btn("?", "ghost-btn bx-look", () => { chip.disabled = true; sendAnswers(b, { ["swap:" + x.key + ":" + l.k]: String(l.a) }, card, "swap:" + x.key); });
          chip.setAttribute("aria-label", "Not sure this is the right one - switch this line to " + skuName(b, l.a));
          chip.title = "Not sure this is the right one - tap to switch to " + skuName(b, l.a);
          ln.appendChild(chip);
        }
        card.appendChild(ln);
      }
      if (withRemove && x.key) {
        const rm = btn("Remove", "danger-btn bx-remove", async () => {
          if (!(await confirmStill(b, "Remove box " + x.key + " from the saved boxes?"))) return;
          rm.disabled = true;
          pressQuick(card, "remove:" + x.key, "boxesRemove", { id: b.id, key: x.key });
        });
        card.appendChild(rm);
        drawQuick(card, "remove:" + x.key);
        drawQuick(card, "swap:" + x.key);
      }
      list.appendChild(card);
    }
    box.appendChild(list);
  }

  // B-712: words kept until the batch reaches the Pack step (B-1089: and
  // words a read did not turn into boxes).
  function renderPending(b, box, withRemove) {
    const pd = b.pending;
    box.appendChild(node("p", "bx-saved", b.phase === "waiting" ? pd.text : "Saved on the laptop, not turned into boxes yet: " + pd.texts.length + " message" + (pd.texts.length === 1 ? "" : "s")));
    const list = node("div", "lines");
    pd.texts.forEach((t, n) => {
      const card = node("div", "line bx-box");
      card.appendChild(node("div", "l-meta", t));
      if (withRemove) {
        const rm = btn("Remove", "danger-btn bx-remove", async () => {
          if (!(await confirmStill(b, "Remove this saved message?"))) return;
          rm.disabled = true;
          pressQuick(card, "remove:w" + n, "boxesRemove", { id: b.id, key: "w" + n });
        });
        card.appendChild(rm);
        drawQuick(card, "remove:w" + n);
      }
      list.appendChild(card);
    });
    box.appendChild(list);
  }

  // B-1089: a letter said again in a later read is kept twice - he picks.
  function renderDupes(b, box) {
    for (const x of b.dupes || []) {
      const wrap = node("div", "bx-dupe");
      wrap.appendChild(node("p", "warn-text", "⚠ Box " + x.letter + " said twice - both are kept. Keep both (the later one becomes a new box) or Replace (keep the one said last)?"));
      const row = node("div", "bx-row");
      row.appendChild(btn("Keep both", "ghost-btn bx-dupe-both", () => pressQuick(wrap, "dupe:" + x.letter, "boxesDupe", { id: b.id, letter: x.letter, choice: "both" })));
      row.appendChild(btn("Replace", "ghost-btn bx-dupe-replace", async () => {
        if (!(await confirmStill(b, "Keep only the box " + x.letter + " said last? The earlier one goes to the archive."))) return;
        pressQuick(wrap, "dupe:" + x.letter, "boxesDupe", { id: b.id, letter: x.letter, choice: "replace" });
      }));
      wrap.appendChild(row);
      drawQuick(wrap, "dupe:" + x.letter);
      box.appendChild(wrap);
    }
  }

  // B-895: the boxes already in ScanPower, and the Replace choice.
  function renderPrior(b, box) {
    const host = node("div", "bx-mode-box"); // B-3047: the add on / replace bar sits here
    box.appendChild(host);
    fillPrior(b, host);
    drawQuick(host, "mode");
  }
  function fillPrior(b, box) {
    const pr = b.prior;
    if (b.mode === "replace") {
      if (b.existing && b.existing.units > 0) box.appendChild(node("p", "warn-text bx-prior", "Replace chosen: uploading replaces the " + b.existing.units + " units in " + b.existing.boxes + " box(es) ScanPower has now."));
      if (pr && pr.known) box.appendChild(btn("Keep them - add on instead", "ghost-btn bx-mode", () => pressQuick(box, "mode", "boxesAnswer", { id: b.id, answers: {}, mode: "append" })));
      return;
    }
    if (!pr) return;
    box.appendChild(node("p", pr.known ? "bx-saved bx-prior" : "warn-text bx-prior", pr.text));
    if (pr.known) {
      if (pr.boxes && pr.boxes.length) {
        const det = node("details", "bx-prior-list");
        det.appendChild(node("summary", null, "The " + pr.count + " box" + (pr.count === 1 ? "" : "es") + " already in ScanPower"));
        for (const x of pr.boxes) det.appendChild(node("div", "l-meta", (x.letter || "#") + " → B" + x.num + " · " + (x.size || "?") + " · " + (x.weight == null ? "?" : x.weight) + " lb · " + x.lines.map((l) => l.q + " × " + skuName(b, l.i)).join(", ")));
        box.appendChild(det);
      }
      box.appendChild(btn("Replace them instead", "ghost-btn bx-mode", async () => {
        if (!(await confirmStill(b, "Replace the " + pr.count + " box(es) (" + pr.units + " units) ScanPower has now with only the new boxes?"))) return;
        pressQuick(box, "mode", "boxesAnswer", { id: b.id, answers: {}, mode: "replace" });
      }));
      return;
    }
    // Contents not known box by box: Stop (default) or Replace.
    box.appendChild(node("p", "warn-text", "Shopper can't read what is in each of those boxes, so adding on would wipe them. Stop here (nothing is sent), or replace them with only the new boxes."));
    const row = node("div", "bx-row");
    const note = node("p", "muted bx-stop-note");
    row.appendChild(btn("Stop - keep ScanPower's boxes", "primary-btn bx-stop", () => { note.textContent = "Stopped - nothing was sent. ScanPower keeps its " + pr.count + " box(es)."; }));
    row.appendChild(btn("Replace them", "ghost-btn bx-mode", async () => {
      if (!(await confirmStill(b, "Replace the " + pr.count + " box(es) (" + pr.units + " units) ScanPower has now with only the new boxes?"))) return;
      pressQuick(box, "mode", "boxesAnswer", { id: b.id, answers: {}, mode: "replace" });
    }));
    box.appendChild(row);
    box.appendChild(note);
  }

  // B-1554 (v2.0.114): the final check (boxed + planned = the batch, per product) and the "Plan the rest" boxes waiting to land.
  // Same fields the laptop draws (b.final / b.staged from lib/box-contents-final.js). shortAsk = the differences the phone showed
  // after the Upload press; the second press (Upload anyway) sends exactly those (shortSig).
  let shortAsk = "";
  let checkShown = false;
  function renderStaged(b, box) {
    if (b && b.staged && b.staged.text) box.appendChild(node("p", "muted bx-staged", b.staged.text));
  }
  function renderFinalRows(f, box, cls) {
    box.appendChild(node("p", cls, f.ok ? "✓ " + f.words : "⚠ " + f.words));
    for (const t of f.rows || []) box.appendChild(node("p", "warn-text bx-final-row", "• " + t));
  }
  function renderCheck(b, box) {
    const f = b.final;
    if (!f) return;
    box.appendChild(btn("Check boxed vs batch", "ghost-btn bx-check", () => { checkShown = !checkShown; render({ boxes: last }); }));
    if (checkShown) renderFinalRows(f, box, f.ok ? "bx-ok bx-final" : "warn-text bx-final");
  }

  // ---- B-2743: fix cards, Accept all, Tell Claude, Details ----------------------------------------------------------------------
  const tellText = {}; // what is typed in a card's Tell Claude box (a redraw keeps it)
  const tellOpen = {};
  // B-2882: the Tell Claude that was just sent { at: phone clock, id, upd: the laptop's updatedAt then, key, text } - null once its answer is in
  let tellSent = null;
  const TELL_START_MS = 3 * 60 * 1000; // the laptop has not started Claude after this long
  const TELL_LONG_MS = 4 * 60 * 1000; // Claude is reading past this long
  // The note "Claude is fixing it…" (set on Send) must not outlive the read: it goes when the laptop's state moves on (a newer record that is
  // not still reading), and a Send the laptop never started says so after 3 minutes.
  function tellWatch(b) {
    if (!tellSent) return;
    const t = tellSent;
    if (!b) return;
    const upd = Number(b.updatedAt) || 0;
    const age = Date.now() - t.at;
    // Every read the laptop starts is a NEW record (new id, newer updatedAt). The read the tell started = a record in the reading phase that is a
    // Tell Claude and is newer than what was on screen at Send (or has another id). From then on the working line shows the step, and only a
    // very long read is said out loud. It ends when the laptop's record leaves the reading phase.
    if (b.phase === "reading" && b.tell && (upd > t.upd || b.id !== t.id)) t.started = true;
    if (t.started && b.phase === "reading") {
      say(age > TELL_LONG_MS ? "Claude is taking long - still working" + (b.step ? " (step: " + b.step + ")" : "") + "." : "");
      return;
    }
    if (upd > t.upd && b.phase !== "reading") { tellSent = null; say(""); return; } // the answer is in
    if (t.started) return; // started, then the record went away (idle / failed read comes with a newer updatedAt above)
    if (age > TELL_START_MS && b.id === t.id && upd <= t.upd) {
      say("The laptop didn't start Claude - tap Send again.");
      pressed = null;
      if (bar()) bar().fail("boxes", "The laptop didn't start Claude - tap Send again.");
      tellText[t.key] = t.text; // his words come back into the box
      tellOpen[t.key] = true;
      tellSent = null;
    }
  }
  function sendAnswers(b, answers, host, key) {
    if (!Object.keys(answers).length) return;
    const payload = { id: b.id, answers };
    if (host) pressQuick(host, key, "boxesAnswer", payload); else R().sendCommand("boxesAnswer", payload);
  }
  // one Tell Claude box: a text box (the keyboard's microphone dictates into it) + Send. key = the card it belongs to ("" = the bottom one).
  function tellBox(b, key, label) {
    const wrap = node("div", "bx-tell");
    const ta2 = node("textarea", "bx-tell-text");
    ta2.rows = 2;
    ta2.setAttribute("aria-label", "Tell Claude what is wrong");
    ta2.placeholder = "Say or type what is wrong, e.g. \"the 42 in G are the wrapped liners\". Tap the keyboard's microphone to dictate.";
    ta2.value = tellText[key] || "";
    ta2.addEventListener("input", () => { tellText[key] = ta2.value; });
    const go2 = btn(label || "Send to Claude", "primary-btn bx-tell-send", () => {
      const text = ta2.value.trim();
      if (!text) { say("Type what is wrong first, then tap " + (label || "Send to Claude") + "."); return; }
      go2.disabled = true;
      tellText[key] = "";
      tellOpen[key] = false;
      say("Claude is fixing it…");
      // B-2882: remember what was sent, so the note goes away when the laptop's answer arrives (render -> tellWatch) and a retry gets the words back
      tellSent = { at: Date.now(), id: b.id, upd: Number(b.updatedAt) || 0, key, text };
      pressWork("tell", "boxesTell", { id: b.id, text, source: "phone-stock" });
      const mine = tellSent;
      setTimeout(() => { if (tellSent === mine && last) render({ boxes: last }); }, TELL_START_MS + 500);
    });
    wrap.appendChild(ta2);
    wrap.appendChild(go2);
    return wrap;
  }
  function renderFixCards(b, box) {
    const d = b.draft;
    const cards = [...(d.questions || []), ...(d.fixes || [])];
    if (!cards.length) return;
    const qs = node("div", "bx-questions bx-fixes");
    qs.appendChild(node("h4", null, cards.length + " thing" + (cards.length === 1 ? "" : "s") + " to look at"));
    const allPicked = cards.every((q) => q.pick);
    if (allPicked) {
      qs.appendChild(node("p", "muted small", "Each one has Shopper's best guess picked."));
      const acc = btn("Accept all suggestions", "primary-btn bx-accept-all", async () => {
        const answers = {};
        for (const q of cards) answers[q.id] = q.pick;
        // a pick that puts units in a box adds to what ScanPower is told - say so first
        // the amount rides at the end of the pick ("box:G:8"): how many units go into boxes that were not said for them
        let adds = 0;
        for (const q of cards) { const m = /^box:.+:(\d+)$/.exec(String(q.pick)); if (m) adds += Number(m[1]); }
        if (adds && !(await confirmStill(b, "Accept all " + cards.length + " suggestions? " + adds + " unit" + (adds === 1 ? "" : "s") + " go into boxes that were not said for them."))) return;
        acc.disabled = true;
        sendAnswers(b, answers, qs, "all");
      });
      qs.appendChild(acc);
    }
    for (const q of cards) {
      const fix = q.kind === "short" || q.kind === "over" || q.kind === "noqty" || q.kind === "variant" || q.kind === "claim" || q.kind === "hold" || q.kind === "tell-ask";
      const card = node("div", "line bx-fix bx-fix-" + q.kind);
      // B-3047: an option on "Claude asks" starts a read (the top bar); every other answer is a quick save on its card.
      const answer = (v) => { if (q.kind === "tell-ask") pressWork("tell", "boxesAnswer", { id: b.id, answers: { [q.id]: v } }); else sendAnswers(b, { [q.id]: v }, card, q.id); };
      card.appendChild(node("div", "bx-fix-text", q.text));
      if (fix || (q.options && q.pick)) {
        const opts = q.options || [];
        const boxOpts = opts.filter((o) => String(o.value).indexOf("box:") === 0);
        const row = node("div", "bx-row bx-fix-row");
        for (const o of opts) {
          if (boxOpts.indexOf(o) >= 0) continue;
          const isPick = String(o.value) === String(q.pick);
          row.appendChild(btn((isPick ? "✓ " : "") + o.label, (isPick ? "primary-btn" : "ghost-btn") + " bx-fix-opt" + (isPick ? " bx-pick" : ""), async () => {
            // B-2885: shipping without units that are in the boxes only releases the block - say so first
            if (q.kind === "hold" && !(await confirmStill(b, "Ship without these? Take them out of the boxes before you seal them - ScanPower will not know they are there."))) return;
            answer(o.value);
          }));
        }
        if (boxOpts.length) {
          const sel = node("select", "bx-pick bx-fix-box");
          sel.setAttribute("aria-label", "Put them in a box");
          const o0 = node("option", null, "Put them in box…");
          o0.value = "";
          sel.appendChild(o0);
          for (const o of boxOpts) { const op = node("option", null, o.label); op.value = o.value; sel.appendChild(op); }
          if (String(q.pick).indexOf("box:") === 0) sel.value = q.pick;
          sel.addEventListener("change", () => { picks[q.id] = sel.value; });
          const use = btn(String(q.pick).indexOf("box:") === 0 ? "✓ Use this box" : "Use this box", (String(q.pick).indexOf("box:") === 0 ? "primary-btn bx-pick" : "ghost-btn") + " bx-fix-use", () => {
            const v = sel.value || (String(q.pick).indexOf("box:") === 0 ? q.pick : "");
            if (!v) { say("Pick a box first."); return; }
            answer(v);
          });
          row.appendChild(sel);
          row.appendChild(use);
        }
        if (q.number) {
          const num = node("input", "bx-fix-num");
          num.type = "number";
          num.inputMode = "numeric";
          num.min = "1";
          num.placeholder = "How many";
          num.setAttribute("aria-label", "How many");
          num.value = picks[q.id] && /^\d+$/.test(picks[q.id]) ? picks[q.id] : "";
          num.addEventListener("input", () => { picks[q.id] = num.value; });
          row.appendChild(num);
          row.appendChild(btn("Use this number", "ghost-btn bx-fix-opt", () => { if (num.value) answer(num.value); }));
        }
        card.appendChild(row);
      } else {
        // size / weight / which product with no best guess: the plain pick list (a pick is saved with "Save answers")
        let input;
        if (q.options) {
          input = node("select", "bx-pick");
          const o0 = node("option", null, "Pick one…");
          o0.value = "";
          input.appendChild(o0);
          for (const o of q.options) { const op = node("option", null, o.label); op.value = o.value; input.appendChild(op); }
        } else {
          input = node("input", null);
          input.type = "number";
          input.inputMode = "decimal";
        }
        input.value = picks[q.id] || q.pick || "";
        input.addEventListener("change", () => { picks[q.id] = input.value; });
        card.appendChild(input);
        card.appendChild(btn("Save answer", "secondary-btn", () => { const v = picks[q.id] || input.value; if (v) answer(v); }));
      }
      const open = !!tellOpen[q.id];
      const tb = btn("Tell Claude", "ghost-btn bx-tell-open", () => { tellOpen[q.id] = !tellOpen[q.id]; render({ boxes: last }); });
      card.appendChild(tb);
      if (open) card.appendChild(tellBox(b, q.id, "Send to Claude"));
      drawQuick(card, q.id);
      qs.appendChild(card);
    }
    const tellAll = node("div", "bx-tell-all");
    tellAll.appendChild(node("h4", null, "Tell Claude what's wrong"));
    tellAll.appendChild(tellBox(b, "", "Tell Claude"));
    qs.appendChild(tellAll);
    drawQuick(qs, "all");
    box.appendChild(qs);
  }
  const RECHECK = /^Box \S+: Claude re-checked/;
  // The raw problem list (nothing removed): what Shopper found, the notes, and what Claude re-checked - closed until opened.
  function renderDetails(b, box) {
    const d = b.draft;
    // a problem with no card, and what Claude re-checked, are shown above the fold - the fold keeps the rest
    const cardRaw = new Set(d.cardBlocking || []);
    const lines = [...d.blocking.filter((t) => cardRaw.has(t)).map((t) => "⛔ " + t), ...d.flags.filter((t) => !RECHECK.test(t)).map((t) => "⚠ " + t), ...(d.notes || []).map((t) => "Note: " + t)];
    if (!lines.length) return;
    const det = node("details", "bx-details");
    det.appendChild(node("summary", null, "Details (" + lines.length + ")"));
    for (const t of lines) det.appendChild(node("p", t.indexOf("⛔") === 0 ? "error-text" : "warn-text", t));
    box.appendChild(det);
  }

  // B-2882 / B-2886: at the TOP of the review - what Claude answered the Tell Claude (its own sentence), then "Claude heard:" (the boxes this read
  // touched, in the labels that tell look-alikes apart; OK closes it, and so does the next read)
  let readBackOk = "";
  function renderTop(b, box) {
    if (b.tellNote) box.appendChild(node("p", "bx-tell-note bx-tell-top", "Claude: " + b.tellNote));
    const rb = b.readBack;
    if (rb && rb.lines && rb.lines.length && readBackOk !== b.id + ":" + rb.at) {
      const wrap = node("div", "bx-heard");
      wrap.appendChild(node("div", "bx-heard-head", "Claude heard:"));
      for (const t of rb.lines) wrap.appendChild(node("div", "l-meta bx-heard-line", t));
      wrap.appendChild(btn("OK", "ghost-btn bx-heard-ok", () => { readBackOk = b.id + ":" + rb.at; render({ boxes: last }); }));
      box.appendChild(wrap);
    }
  }
  // B-2885: units that are in the boxes but not on this pack list (above the box list)
  function renderNotInBatch(b, box) {
    const list = (b.draft && b.draft.notInBatch) || [];
    if (!list.length) return;
    const wrap = node("div", "bx-notin");
    wrap.appendChild(node("h4", null, "Not on this pack list"));
    for (const n of list) wrap.appendChild(node("p", n.released ? "muted bx-notin-line" : "warn-text bx-notin-line", (n.released ? "Shipping without: " : "") + (n.qty ? n.qty + " × " : "") + n.what + " - box" + (n.boxes.length === 1 ? " " : "es ") + n.boxes.join(", ")));
    box.appendChild(wrap);
  }

  function renderDraft(b, box) {
    const d = b.draft;
    box.appendChild(node("div", "bx-head", (b.batch ? b.batch.name : "?") + " · Pack group " + (b.packGroup || "?")));
    // B-1089: an upload whose read-back differs stays here (not done).
    if (b.result && b.result.ok === false) {
      box.appendChild(node("p", "error-text", "Uploaded, but ScanPower's pack list differs from the plan:"));
      for (const t of b.result.problems || []) box.appendChild(node("p", "error-text", "• " + t));
      box.appendChild(node("p", "muted", "The box list is kept. Check it in ScanPower; to send it again, tap Re-check with ScanPower and choose Replace."));
    }
    renderPrior(b, box);
    renderStaged(b, box);
    renderDupes(b, box);
    renderCards(b, box, true);
    renderCheck(b, box);
    if (b.pending) renderPending(b, box, true);

    // B-2743: every leftover problem is ONE card with Shopper's best guess pre-picked; the raw list sits in a closed Details fold.
    for (const t of d.flags) if (RECHECK.test(t)) box.appendChild(node("p", "warn-text bx-rechecked", "⚠ " + t)); // what Claude changed is never hidden
    renderFixCards(b, box);
    const cardRaw = new Set(d.cardBlocking || []);
    for (const t of d.blocking) if (!cardRaw.has(t)) box.appendChild(node("p", "error-text", "⛔ " + t)); // a problem with no card stays on show
    renderDetails(b, box);
    const placed = d.totals.reduce((s, t) => s + t.placed, 0);
    const expected = d.totals.reduce((s, t) => s + t.expected, 0);
    // B-895: counts run across every box - the ones already in ScanPower too.
    const mode = b.mode === "replace" ? "replace" : "append";
    const kept = mode === "append" && b.prior && b.prior.known ? b.prior.count : 0;
    const total = kept + d.boxes.length;
    box.appendChild(node("p", "muted bx-placed", placed + " of " + expected + " units placed · " + total + " boxes" + (kept ? " (" + kept + " in ScanPower + " + d.boxes.length + " new)" : "")));
    // B-2743: shorts answered "not shipping" are an Upload line, not a problem
    for (const f of d.fewer || []) box.appendChild(node("p", "muted bx-fewer", f.text));

    // v2.0.55 review (B-1089): words this phone has not got to the laptop yet
    // (for this batch) go first - Upload waits for them, and says so.
    const unsentHere = unsentFor(b);
    const queuedThere = b.durable ? (typeof b.durable.queuedHere === "number" ? b.durable.queuedHere : b.durable.queued || 0) : 0;
    if (d.canUpload && (unsentHere.length || queuedThere) && !b.pending) {
      box.appendChild(node("p", "warn-text bx-upload-wait", unsentHere.length
        ? unsentHere.length + " message" + (unsentHere.length === 1 ? " is" : "s are") + " still on this phone, not on the laptop yet - " + (unsentHere.length === 1 ? "it goes" : "they go") + " first, then you can upload."
        : queuedThere + " message" + (queuedThere === 1 ? " is" : "s are") + " saved on the laptop but not read yet - " + (queuedThere === 1 ? "it is" : "they are") + " read first, then you can upload."));
    } else if (d.canUpload && !b.pending) {
      const replacing = mode === "replace" && b.existing && b.existing.units > 0;
      const label = replacing
        ? "I'm done — replace ScanPower's boxes with these " + d.boxes.length
        : "I'm done — upload " + (kept ? total + " boxes (" + kept + " kept + " + d.boxes.length + " new)" : d.boxes.length + " boxes") + " to ScanPower";
      const fin = b.final && b.final.ok === false ? b.final : null;
      if (fin && shortAsk && shortAsk === fin.sig) {
        // second step: the differences, and its own two buttons
        const pan = node("div", "bx-short");
        pan.appendChild(node("p", "warn-text", "Boxed + planned does not equal the batch - nothing has been sent to ScanPower."));
        for (const t of fin.rows || []) pan.appendChild(node("p", "warn-text bx-final-row", "• " + t));
        const row2 = node("div", "bx-row");
        row2.appendChild(btn("Fix first", "ghost-btn bx-short-fix", () => { shortAsk = ""; render({ boxes: last }); }));
        const anyShort = btn("Upload anyway", "secondary-btn bx-short-go", () => {
          const late2 = unsentFor(b);
          if (late2.length) { say(late2.length + " message(s) on this phone are not on the laptop yet - they go first, then upload."); return; }
          anyShort.disabled = true;
          const sig = shortAsk;
          shortAsk = "";
          pressWork("upload", "boxesUploadShort", { id: b.id, mode, shortSig: sig });
        });
        row2.appendChild(anyShort);
        pan.appendChild(row2);
        box.appendChild(pan);
        return;
      }
      const go = btn(label, "primary-btn bx-upload", async () => {
        if (fin) { shortAsk = fin.sig; render({ boxes: last }); return; }
        const where = b.batch ? b.batch.name : "ScanPower";
        const ask = replacing
          ? "Replace ScanPower's " + b.existing.boxes + " box(es) (" + b.existing.units + " units) in " + where + " with these " + d.boxes.length + " boxes?"
          : kept
            ? "Upload " + total + " boxes to " + where + "? The " + kept + " already in ScanPower stay as they are; " + d.boxes.length + " new go after them (" + placed + " units placed in all)."
            : "Upload " + d.boxes.length + " boxes (" + placed + " units) to " + where + "?";
        if (!(await confirmStill(b, ask))) return;
        // Typed and Read since this was drawn: those go first.
        const late = unsentFor(b);
        if (late.length) { say(late.length + " message(s) on this phone are not on the laptop yet - they go first, then upload."); return; }
        go.disabled = true;
        pressWork("upload", "boxesUpload", { id: b.id, mode });
      });
      box.appendChild(go);
    } else if (d.canUpload && b.pending) {
      box.appendChild(node("p", "muted", "Some saved words are not turned into boxes yet - tap Re-check with ScanPower, or remove them, then it can upload."));
    } else if (!d.appendBlocked || d.questions.length || d.blocking.length) {
      box.appendChild(node("p", "muted", "Answer the questions or fix the text, then it can upload."));
    }
    // B-1326 (v2.0.79): Upload anyway - the boxes go up as read despite the
    // warnings above (Zach fixes the rest in ScanPower). Two presses: this
    // button, then OK on the list of what it passes over.
    if (!d.canUpload && d.canUploadAnyway && d.anyway && !b.pending) {
      if (unsentHere.length || queuedThere) {
        box.appendChild(node("p", "warn-text bx-upload-wait", (unsentHere.length || queuedThere) + " message(s) are not read on the laptop yet - they go first, then Upload anyway."));
      } else {
        const a = d.anyway;
        box.appendChild(node("p", "muted bx-anyway-note", "Or Upload anyway: the boxes go up as read (" + a.units + " units) and you fix the rest in ScanPower on the computer."));
        const any = btn("Upload anyway", "secondary-btn bx-anyway", async () => {
          const where = b.batch ? b.batch.name : "ScanPower";
          const lines = ["Upload anyway to " + where + "?", "The boxes go up as read (" + a.units + " units). Fix the rest in ScanPower.", "", "Passed over:"].concat((a.warnings || []).map((t) => "• " + t));
          if ((a.trims || []).length) lines.push("", "ScanPower takes only what is expected:", ...(a.trims || []).map((t) => "• " + t));
          if ((a.empty || []).length) lines.push("", ...(a.empty || []).map((t) => "• " + t));
          // Review fix: a boxed-vs-batch difference is shown here too, and answered by this same press.
          const fin = b.final && b.final.ok === false ? b.final : null;
          if (fin) lines.push("", "Boxed + planned does not equal the batch:", ...(fin.rows || []).map((t) => "• " + t));
          if (!(await confirmStill(b, lines.join("\n")))) return;
          const late = unsentFor(b);
          if (late.length) { say(late.length + " message(s) on this phone are not on the laptop yet - they go first, then Upload anyway."); return; }
          any.disabled = true;
          pressWork("upload", "boxesUploadAnyway", fin ? { id: b.id, mode, warnSig: a.sig, shortOk: true, shortSig: fin.sig } : { id: b.id, mode, warnSig: a.sig });
        });
        box.appendChild(any);
      }
    }
  }

  function render(p) {
    // B-2744: Settings -> "Names Shopper learned" (remote/box-names-view.js) rides the same poll - it must draw even when this page has nothing to show.
    if (self.ShopperBoxNames) { try { self.ShopperBoxNames.render(p); } catch (e) { /* one card must not blank the boxes */ } }
    if (!build()) return;
    const b = p ? p.boxes : null;
    last = b;
    // B-1089: messages the laptop lists as stored leave the phone's outbox.
    if (OB() && b && Array.isArray(b.stored)) OB().confirm(b.stored);
    fillBatches(b);
    tellWatch(b); // B-2882: the note set on Send goes when the laptop's answer is in
    renderOutbox();
    renderSaved(b);
    renderMore(b);
    syncText(b);
    readLabel();
    drawWork(b); // B-3047: before the editing() return, so the bar moves while he types
    if (editing()) return;
    while (statusEl.firstChild) statusEl.removeChild(statusEl.firstChild);
    const phase = b ? b.phase : "idle";
    // B-1089: Read is never locked while the laptop works - the words queue.
    readBtn.disabled = false;
    if (b && phase !== "review") renderStaged(b, statusEl);
    if (!b || phase === "idle") return;
    if (phase === "reading" || phase === "uploading") {
      if (!bar()) statusEl.appendChild(node("p", "bx-working", workingWords(b)));
      if (b.pending) renderPending(b, statusEl, false);
      return;
    }
    if (phase === "waiting" && b.pending) {
      renderPending(b, statusEl, true);
      if (b.draft && b.draft.boxes && b.draft.boxes.length) renderCards(b, statusEl, false);
      statusEl.appendChild(node("p", "muted", (b.batch ? b.batch.name : "The batch") + " is not at ScanPower's Pack step yet, so the boxes can't be matched to products. Keep adding boxes. When it reaches Pack, empty the text box and tap Re-check with ScanPower."));
      // B-1325 (v2.0.79): what ScanPower (or its page) said, in plain words.
      if (b.waitWhy) statusEl.appendChild(node("p", "muted bx-wait-why", b.waitWhy));
      return;
    }
    if (phase === "failed") {
      statusEl.appendChild(node("p", "error-text", b.error || "It stopped."));
      if (b.pending) renderPending(b, statusEl, true);
      renderDupes(b, statusEl);
      // B-711: the saved boxes are still saved - show them.
      if (b.draft && b.draft.boxes && b.draft.boxes.length) {
        renderCards(b, statusEl, false);
        statusEl.appendChild(node("p", "muted", "Your saved boxes are kept. Add more, or tap Re-check with ScanPower (empty text box) to get back to the upload."));
      }
      return;
    }
    if (phase === "done" && b.result) {
      const r = b.result;
      statusEl.appendChild(node("p", r.ok ? "bx-ok" : "error-text", r.ok
        ? "✓ Uploaded and checked: ScanPower shows " + r.boxes + " boxes, " + r.units + " units, every box as planned. Confirm and continue in ScanPower when ready."
        : "Uploaded, but ScanPower's pack list differs from the plan:"));
      for (const t of r.problems || []) statusEl.appendChild(node("p", "error-text", "• " + t));
      return;
    }
    if (phase === "review" && b.draft) { renderTop(b, statusEl); renderDraft(b, statusEl); }
  }

  self.ShopperBoxes = Object.freeze({ render });
})();
