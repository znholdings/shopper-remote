// remote/books-actions-view.js - v2.0.135 (B-1797, chunk P3): the Books buttons the phone could not send.
//   Ask (booksAsk), audit run + findings + decide, Close a month, COGS confirm / unconfirm, one-off entry (B-2548b: N lines, Templates, bank-line picker), account map,
//   Rebuild / Check / Put back (each behind a confirm), Drive export. Books rules (add / set / loans): renderRules(host, payload),
//   exported for the page shell (remote/books-rules-view.js, builder C). saveRules(btn, br, edits): the rules list's one Save (B-2546).
// Host (index.html, builder C): #bkmActionsHost; app.js calls ShopperBooksActions.render(payload) with the whole projection
// (payload.books = months, payload.pages.{booksAsk,booksAudit,booksRules,booksAccountMap,booksRebuild}).
// Never on the phone: file uploads (learn / fill bench / shadow import / CSV), passwords, keys.
(function () {
  "use strict";
  // ---- shared by the four *-actions-view.js files (identical copy; the first one loaded wins) ----
  function makeAct() {
    const WAIT_MS = 3 * 60 * 1000;
    function el(tag, cls, text) {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = String(text);
      return n;
    }
    function toast(text, isError) {
      const t = document.getElementById("toast");
      if (!t) return;
      t.textContent = text;
      t.hidden = false;
      t.classList.toggle("error", !!isError);
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { t.hidden = true; }, 3500);
    }
    function btn(text, cls, onClick) {
      const b = el("button", "secondary-btn ops-btn" + (cls ? " " + cls : ""), text);
      b.type = "button";
      if (onClick) b.addEventListener("click", onClick);
      return b;
    }
    // The reason a finished command row failed, or "" when it worked.
    function failure(status, row) {
      const res = row && row.result && typeof row.result === "object" ? row.result : null;
      if (status !== "done") return (row && row.reason) || ("the computer said " + status);
      if (res && res.ok === false) return res.error || res.reason || res.message || "the computer said no";
      return "";
    }
    // One labelled button -> optional in-page confirm (inPageConfirm) -> one command -> toast. Never two sends for one tap.
    async function run(o) {
      if (o.btn && (o.btn.disabled || o.btn.dataset.busy)) return { ok: false, busy: true };
      if (o.confirm && !(await inPageConfirm(o.btn || null, o.confirm))) return { ok: false, cancelled: true };
      const R = self.ShopperRemote;
      if (!R) { toast("Not connected.", true); return { ok: false }; }
      let pill = null;
      if (o.btn) {
        o.btn.disabled = true;
        o.btn.dataset.busy = "1";
        pill = el("span", "ops-pill", "Working...");
        pill.setAttribute("role", "status");
        if (o.btn.parentNode) o.btn.parentNode.insertBefore(pill, o.btn.nextSibling);
      }
      let out = { ok: false };
      try {
        const id = await R.sendCommand(o.name, o.payload || {});
        if (!id) { toast("Not sent - check the connection.", true); return out; }
        const status = await Promise.race([R.waitFor(id), new Promise((r) => setTimeout(() => r("timeout"), WAIT_MS))]);
        const row = await R.readCommand(id).catch(() => null);
        const why = failure(status, row);
        const res = row && row.result && typeof row.result === "object" ? row.result : null;
        if (why) toast((o.fail || "Not done") + ": " + String(why).slice(0, 160), true);
        else if (res && res.note === "no direct response") toast("Started on the computer - watch the activity bar.");
        else toast(o.ok || "Done");
        out = { ok: !why, row, result: res, status };
        if (!why && typeof o.done === "function") o.done(res, row);
      } catch (e) {
        toast("Not sent: " + ((e && e.message) || "no connection"), true);
      } finally {
        if (pill) pill.remove();
        if (o.btn) { o.btn.disabled = false; delete o.btn.dataset.busy; }
      }
      return out;
    }
    const clip = (s, n) => String(s == null ? "" : s).slice(0, n);
    const arr = (v) => (Array.isArray(v) ? v : []);
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    // Don't redraw under a finger: a focused field or a running button holds the redraw.
    const editing = (host) => !!(host && (host.querySelector("[data-busy]") || (host.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName))));
    return { el, toast, btn, run, failure, clip, arr, obj, editing };
  }
  if (!document.getElementById("ops-act-css")) {
    const st = document.createElement("style");
    st.id = "ops-act-css";
    st.textContent = ".ops-card{margin:10px 0;padding:8px;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:8px}.ops-card h3{margin:0 0 6px;font-size:15px}.ops-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}.ops-line{padding:6px 0;border-top:1px solid color-mix(in srgb,currentColor 15%,transparent);overflow-wrap:anywhere}.ops-pill{font-size:12px;opacity:.8}.ops-btn{min-height:40px}.ops-in{min-height:36px;max-width:100%;box-sizing:border-box}";
    document.head.appendChild(st);
  }
  const A = self.ShopperOpsAct || (self.ShopperOpsAct = makeAct());
  const { el, toast, btn, run, clip, arr, obj, editing } = A;

  Object.assign(typeof REMOTE_LABELS !== "undefined" ? REMOTE_LABELS : {}, {
    booksAsk: "Ask about Books", booksAuditRun: "Run Books audit", booksAuditDecide: "Decide audit finding", booksClose: "Close month", booksReopen: "Reopen month",
    booksMailFind: "Find the order in Gmail", booksCardProof: "Find the card (Gmail)", booksDupeVoid: "Void duplicate card line", booksCardPayBook: "Book card payment", booksWalmartScReadNow: "Read Walmart Seller Center", booksCardGoneVoid: "Void card line (not on Plaid)", booksCogsConfirm: "Confirm COGS", booksCogsUnconfirm: "Unconfirm COGS", booksEntryPost: "Post entry", booksAccountMapSet: "Map account",
    booksRebuildCheck: "Check rebuild", booksRebuildPreview: "Preview rebuild", booksRebuild: "Clean rebuild", booksRebuildPutBack: "Put Books back", booksExportDrive: "Save tax package to Drive", booksExportMonthDrive: "Save month files to Drive",
    booksRulesAdd: "Add rule", booksRuleSave: "Save rule", booksRulesSet: "Save rules", booksLoanSet: "Save loan", booksLoanRemove: "Remove loan",
  });

  const $ = (id) => document.getElementById(id);
  const DECISIONS = ["accepted", "rejected", "needs-you"];
  const CLOSE_TOO_LONG = "The answer was too long for the phone - close this month on the computer";
  const ID_RE = /^[A-Za-z0-9._:-]{1,120}$/;
  let sig = "";
  let entryFormId = "";
  let lastCheck = "";
  let lastPreview = null; // Opus review (v2.0.135): the phone's own preview (booksRebuildPreview) - the token the Rebuild sends
  function newFormId() {
    let tail = "";
    for (let i = 0; i < 8; i++) tail += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)];
    return "je-" + Date.now().toString(36) + "-" + tail;
  }
  function card(title, cls) {
    const c = el("section", "ops-card " + (cls || ""));
    c.appendChild(el("h3", "", title));
    return c;
  }
  function field(label, node) {
    const w = el("label", "ops-row");
    w.append(el("span", "muted small", label), node);
    return w;
  }
  function input(type, ph, label, extra) {
    const i = el("input", "ops-in");
    i.type = type;
    if (ph) i.placeholder = ph;
    i.setAttribute("aria-label", label);
    if (extra) for (const k of Object.keys(extra)) i.setAttribute(k, extra[k]);
    return i;
  }
  function select(opts, label) {
    const s = el("select", "ops-in");
    s.setAttribute("aria-label", label);
    for (const o of opts) {
      const v = Array.isArray(o) ? o[0] : o;
      const x = el("option", "", Array.isArray(o) ? o[1] : o);
      x.value = v;
      s.appendChild(x);
    }
    return s;
  }
  // B-2548a: the match-field words, the same as the laptop's Books > Rules (books/rules.js MATCH_FIELDS); the ids come from Main (booksRules.fields).
  const MATCH_WORDS = Object.freeze({ merchant: "Merchant", raw: "Bank text", amount: "Amount", account: "Card / bank", vendor: "Merchant (exact)" });
  const accountsOf = (pages) => arr(obj(pages.booksRules).accounts).slice(0, 60).map((a) => (Array.isArray(a) ? [clip(a[0], 20), clip(a[0], 20) + " " + clip(a[1], 80)] : [clip(a.code, 20), clip(a.code, 20) + " " + clip(a.name, 80)])); // B-2545: 40 -> 80
  // B-2540: "Dec 2026" for a month key (the Audit and Close pickers, their messages).
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mlabel = (m) => { const x = /^(\d{4})-(\d{2})$/.exec(String(m || "")); return x && Number(x[2]) >= 1 && Number(x[2]) <= 12 ? MON[Number(x[2]) - 1] + " " + x[1] : String(m || ""); };
  const monthsOf = (books, pages) => {
    const b = obj(books);
    const set = new Set([...arr(b.monthsOpen), ...arr(b.monthsClosed).slice(-2), ...Object.keys(obj(pages.booksAudit))]);
    return [...set].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().reverse();
  };

  // ---- Ask ----
  function askCard(ba) {
    const a = obj(ba);
    const c = card("Ask about the books", "ops-ask");
    const answers = obj(a.answers);
    // B-2542: [id, title] pairs from Main (lib/remote-pages.js booksAsk), default "books-overview"; never a made-up "books" section.
    const sections = (Array.isArray(a.sections) ? a.sections : []).filter((x) => Array.isArray(x) && x[0]).map((x) => [clip(x[0], 60), clip(x[1] || x[0], 80)]);
    if (!sections.length) sections.push(["books-overview", "Books - this month at a glance"]);
    const sec = select(sections, "Section");
    if (sections.some((x) => x[0] === "books-overview")) sec.value = "books-overview";
    const q = el("textarea", "ops-in ops-ask-q");
    q.rows = 2; q.maxLength = 500; q.placeholder = "Ask a question about this month's books";
    q.setAttribute("aria-label", "Question");
    const go = btn("Ask", "ops-ask-go");
    go.addEventListener("click", () => {
      const text = q.value.trim();
      if (!text) { toast("Type a question first.", true); return; }
      run({ name: "booksAsk", payload: { section: sec.value, question: text.slice(0, 500) }, btn: go, ok: "Asked - the answer shows below when it lands", done: () => { q.value = ""; } });
    });
    c.append(sec, q, go);
    if (a.left != null) c.appendChild(el("p", "muted small", clip(a.left, 6) + " question(s) left today" + (a.cap != null ? " of " + clip(a.cap, 6) : "") + "."));
    const box = el("div", "ops-ask-answers");
    const draw = () => {
      box.textContent = "";
      // B-2525: only today's answers (Central day they were asked) and a Clear button.
      const ctDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Number(ms)));
      const today = a.day || ctDay(Date.now());
      const shown = arr(answers[sec.value]).filter((x) => x && Number(x.at) > 0 && ctDay(x.at) === today).slice(-3).reverse();
      if (shown.length) {
        const clr = btn("\u00d7 Clear", "ops-ask-clear");
        clr.setAttribute("aria-label", "Clear the answers");
        clr.addEventListener("click", () => run({ name: "booksAskClear", payload: { section: sec.value }, btn: clr, ok: "Cleared", done: () => { answers[sec.value] = []; draw(); } }));
        box.appendChild(clr);
      }
      for (const x of shown) {
        const line = el("div", "ops-line");
        line.appendChild(el("div", "muted small", clip(x.question || x.q, 200)));
        // B-2542: same words as the laptop (lib/books-ask-view.js): looking / not answered / the text.
        const word = x && x.status === "thinking" ? "Claude is looking..." : x && x.status === "failed" ? "Not answered: " + clip(x.error || "no reason given", 200) : clip((x && (x.text || x.answer)) || (typeof x === "string" ? x : ""), 1500);
        line.appendChild(el("div", "", word));
        box.appendChild(line);
      }
    };
    sec.addEventListener("change", draw);
    draw();
    c.appendChild(box);
    return c;
  }

  // ---- audit ----
  function auditCard(books, pages) {
    const months = monthsOf(books, pages);
    const c = card("Books audit", "ops-audit");
    c.id = "bkmAuditCard"; // B-2543: the Audit tile scrolls here
    if (!months.length) { c.appendChild(el("p", "muted small", "No month to audit yet.")); return c; }
    const sel = select(months.map((m) => [m, mlabel(m)]), "Month"); // B-2540: "Dec 2026", value "2026-12"
    // B-3082: two ways to check a month: overnight for about $1, or now for about $4
    const tonightB = btn("Check tonight (about $1)", "ops-audit-tonight");
    tonightB.addEventListener("click", () => run({ name: "booksAuditRun", payload: { month: sel.value, when: "night" }, btn: tonightB, ok: "Sent. The answers come overnight" }));
    const runB = btn("Check now (about $4)", "ops-audit-run");
    runB.addEventListener("click", () => run({ name: "booksAuditRun", payload: { month: sel.value }, confirm: "Check " + mlabel(sel.value) + " now with the three models? About $4.", btn: runB, ok: "Audit started on the computer" }));
    const top = el("div", "ops-row");
    // v2.0.144 (B-1893): send only the models whose last run failed (nothing is billed for a try that got no reply).
    const retryB = btn("Retry failed", "ops-audit-retry");
    retryB.hidden = true;
    retryB.addEventListener("click", () => {
      const failed = arr(obj(obj(pages.booksAudit)[sel.value]).failed).filter((m) => typeof m === "string").slice(0, 3);
      if (failed.length) run({ name: "booksAuditRun", payload: { month: sel.value, models: failed }, confirm: "Send " + failed.join(", ") + " again for " + mlabel(sel.value) + "? It calls the audit models.", btn: retryB, ok: "Retry started on the computer" });
    });
    // B-2543: open on the newest month that has an undecided finding (the newest month alone is often empty while older months hold them).
    const openMonth = months.find((m) => Number(obj(obj(pages.booksAudit)[m]).open) > 0);
    if (openMonth) sel.value = openMonth;
    top.append(sel, tonightB, runB, retryB);
    c.appendChild(top);
    const box = el("div", "ops-audit-findings");
    const draw = () => {
      box.textContent = "";
      const st = obj(obj(pages.booksAudit)[sel.value]);
      retryB.hidden = !arr(st.failed).length || !!st.running;
      tonightB.disabled = !!st.running || !!st.night;
      if (st.night) box.appendChild(el("p", "muted small", clip(st.night, 200)));
      if (st.running) box.appendChild(el("p", "muted small", "Audit running on the computer..."));
      const fs = arr(st.findings).slice(0, 30);
      if (!fs.length) { box.appendChild(el("p", "muted small", "No findings for " + mlabel(sel.value) + ".")); return; }
      for (const f of fs) {
        const line = el("div", "ops-line ops-finding");
        line.dataset.finding = clip(f.findingId, 120);
        // B-2543: kind - severity, the finding, what it proposes (the projection's fields; text = the model's finding).
        line.appendChild(el("div", "", clip(f.kind, 30) + (f.kind && f.severity ? " \u00b7 " : "") + clip(f.severity, 20)));
        line.appendChild(el("div", "", clip(f.text || f.title || f.detail, 400)));
        if (f.proposed) line.appendChild(el("div", "muted small", "Proposed: " + clip(f.proposed, 300)));
        // B-2849 A6: a remark the books already answer says how (it stays in the list; B1: it holds the month only while the answered-remarks switch is off)
        if (obj(f.answered).words) line.appendChild(el("div", "muted small ops-answered", "Already answered " + (f.answered.by === "you" ? "by you" : f.answered.by === "decision" ? "by a standing decision" : "by the books") + ": " + clip(f.answered.words, 260)));
        const row = el("div", "ops-row");
        for (const d of DECISIONS) {
          const b = btn(d === "needs-you" ? "Needs me" : d[0].toUpperCase() + d.slice(1), "ops-decide" + (f.decision === d ? " is-on" : ""));
          b.dataset.decision = d;
          b.setAttribute("aria-pressed", f.decision === d ? "true" : "false");
          b.addEventListener("click", () => run({ name: "booksAuditDecide", payload: { findingId: clip(f.findingId, 120), decision: d }, btn: b, ok: "Saved: " + d,
            // B-2543: Accept on a categorisation that names an account also moves the line (as books/audit.js decide(): the reply's lineSet -> booksLineSet).
            done: (res) => {
              f.decision = d; draw();
              const ls = obj(obj(res).lineSet);
              if (d === "accepted" && ls.lineId && /^\d{3,5}$/.test(String(ls.account || ""))) run({ name: "booksLineSet", payload: { lineId: clip(ls.lineId, 120), account: String(ls.account) }, ok: "Line " + clip(ls.lineId, 40) + " moved to " + ls.account, fail: "The line was NOT moved - set it on the Books page" });
            } }));
          row.appendChild(b);
        }
        line.appendChild(row);
        box.appendChild(line);
      }
    };
    sel.addEventListener("change", draw);
    draw();
    c.appendChild(box);
    return c;
  }

  // ---- close ----
  // B-3045: one press. The card lists the open notes before it (books.closeNotes) and sends their keys; the laptop asks again only for
  // something that was not on the screen ("Close anyway"). A computer not updated yet sends no closeNotes: the old two sends are used.
  let pageAsk = null; // { month, notes:[{key,text}], choose, why, choices } - the answer to this page's press
  let pressed = null; // { month, at, askAt } - "just pressed", until the laptop publishes the step (3 minutes at most)
  const sentSeen = new Map(); // month -> the keys this page last sent
  const DISMISS_KEY = "shopperBooksCloseAskDismissed";
  const dismissedAt = () => { try { return Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch (e) { return 0; } };
  const STEP_WORDS = { checking: "Checking the books...", auditing: "Checking {m} with the three models...", writing: "Closing {m}..." };
  // B-3081: = lib/book-close-onestep.js stepWords / stepLive (this page loads no modules)
  const MODEL_NAMES = { claude: "Claude", openai: "OpenAI", gemini: "Gemini" };
  let answered = null; // { month, at } - the answer to this page's press; a step from before it is over
  let stepTimer = null;
  function auditTail(ask) {
    const out = arr(ask.waitFor).map((m) => MODEL_NAMES[m]).filter(Boolean);
    const min = Number(ask.since) > 0 ? Math.floor((Date.now() - Number(ask.since)) / 60000) : 0;
    const time = min >= 1 ? min + " minute" + (min === 1 ? "" : "s") + " so far" : "";
    const names = out.length > 1 ? out.slice(0, -1).join(", ") + " and " + out[out.length - 1] : out[0] || "";
    return names ? " Waiting for " + names + (time ? ", " + time : "") + "." : time ? " " + time + "." : "";
  }
  let lastPayload = null;
  function redrawNow() { sig = ""; if (lastPayload) render(lastPayload); }
  // what is being done for `month` right now -> the words, or ""
  function closingWords(month, ask) {
    const over = answered && answered.month === month && ask && Number(ask.at) <= answered.at + 60 * 1000;
    const step = ask && ask.month === month && !over && Date.now() - Number(ask.at) < 10 * 60 * 1000 ? STEP_WORDS[ask.state] : "";
    if (step) return step.replace("{m}", mlabel(month)) + (ask.state === "auditing" ? auditTail(ask) : "");
    if (pressed && pressed.month === month) {
      if (Date.now() - pressed.at < 3 * 60 * 1000 && (ask ? ask.at : 0) === pressed.askAt) return "Waiting for the computer...";
      pressed = null;
    }
    return "";
  }
  // B-2833 (v2.0.288): the "Ready to close" card on Needs you picks the month here (it only moves the card - the close is still its own press).
  let closePick = "";
  function focusClose(month) {
    if (!/^\d{4}-\d{2}$/.test(String(month || ""))) return;
    closePick = month;
    if (self.ShopperFold && self.ShopperFold.set) { try { self.ShopperFold.set("books:close", true); } catch (e) { /* the card is drawn; it may stay folded */ } } // the card starts folded on the phone - open it (fold-targets.js key books:close)
    redrawNow();
    const c = document.querySelector(".ops-close");
    if (c && c.scrollIntoView) { try { c.scrollIntoView({ block: "center" }); } catch (e) { /* the card is drawn */ } }
  }
  function closeCard(books) {
    const open = arr(obj(books).monthsOpen).filter((m) => /^\d{4}-\d{2}$/.test(m));
    if (!open.length) return null;
    const c = card("Close a month", "ops-close");
    const sel = select(open.map((m) => [m, mlabel(m)]), "Month to close"); // B-2540
    if (closePick && open.includes(closePick)) sel.value = closePick;
    if (pageAsk && open.includes(pageAsk.month)) sel.value = pageAsk.month;
    const month = sel.value;
    const onePress = obj(books).closeNotes !== undefined; // the computer knows the one-press close
    const cn = obj(books).closeNotes && books.closeNotes.month === month ? books.closeNotes : null;
    const ca = obj(books).closeAsk && books.closeAsk.month === month ? books.closeAsk : null;
    const fresh = ca && Number(ca.at) > dismissedAt();
    // B-3082: "choose" = nothing has checked these books; Close never starts a check, he picks when
    const kept = fresh && ca.state === "ask" ? { month, notes: arr(ca.notes), more: Number(ca.more) || 0, choices: arr(ca.choices) } : fresh && ca.state === "choose" ? { month, notes: [], choose: true, why: ca.why, choices: arr(ca.choices) } : null;
    const mine = pageAsk && pageAsk.month === month ? pageAsk : kept;
    const ask = mine && mine.choose && cn && cn.night ? null : mine; // the question is over once a night check is out
    const busy = ask ? "" : closingWords(month, ca);
    const b = btn("Close " + mlabel(month), "ops-close-go");
    b.disabled = !!ask || !!busy;
    sel.addEventListener("change", () => { closePick = sel.value; redrawNow(); }); // a month change redraws (the notes belong to one month)
    const drawn = []; // the keys of the lines this card shows
    const line = (host, x) => { host.appendChild(el("div", "muted small", x.text)); if (x.key) drawn.push(x.key); };
    async function send(seen, anyway, button, check) {
      if (seen.length > 100) { toast("Too many notes for the phone - close this month on the computer", true); return; }
      if (check === "now" && !(await inPageConfirm(button, "Check " + mlabel(month) + " now with the three models? About $4."))) return;
      pressed = { month, at: Date.now(), askAt: ca ? ca.at : 0 };
      sentSeen.set(month, seen);
      pageAsk = null;
      const host = el("div", "ops-close-work");
      r.after(host);
      const doing = check === "tonight" ? "Sending " + mlabel(month) + " for the night check..." : check === "now" ? "Checking " + mlabel(month) + "..." : "Closing " + mlabel(month) + "...";
      host.appendChild(el("div", "muted small", doing));
      const key = "books-close-" + month;
      if (window.ShopperWork) window.ShopperWork.show(host, { key, text: doing, startedAt: pressed.at, slowMs: 16 * 60 * 1000 });
      const payload = onePress ? { month, oneStep: true, seen, seenFrom: (cn && cn.day) || "", ...(anyway ? { closeAnyway: true } : {}), ...(check ? { check } : {}) } : { month, ...(anyway ? { closeAnyway: true } : {}) };
      const out = await run({ name: "booksClose", payload, btn: button, ok: check === "tonight" ? "Sent to the computer" : check ? "Checking on the computer" : "Closing on the computer" });
      const res = obj(out && out.result);
      if (res.truncated === true) toast(CLOSE_TOO_LONG, true); // B-3024: never silence
      if (!(out && out.ok && res.note === "no direct response")) {
        pressed = null;
        if (out && out.row && res.state !== "working") answered = { month, at: Date.now() };
      }
      const found = arr(res.findings).length ? arr(res.findings) : arr(res.auditFindings);
      if (out && !out.ok && res.state === "choose") {
        pageAsk = { month, notes: [], choose: true, why: clip(res.error, 200), choices: arr(res.choices) };
        if (window.ShopperWork) window.ShopperWork.fail(key, "Not checked yet.");
      } else if (out && !out.ok && res.state === "night") {
        toast("Sent. The answers come overnight");
        if (window.ShopperWork) window.ShopperWork.done(key, mlabel(month) + " is being checked overnight.");
      } else if (out && !out.ok && found.length) {
        pageAsk = { month, notes: found.map((f) => ({ key: obj(f).key || "", text: clip(typeof f === "string" ? f : obj(f).text || "", 200) })), choices: arr(res.choices) };
        if (window.ShopperWork) window.ShopperWork.fail(key, "Not closed yet - see what is new.");
      } else if (window.ShopperWork) {
        if (out && out.ok && !pressed) window.ShopperWork.done(key, mlabel(month) + " closed.");
        else if (out && !out.ok) window.ShopperWork.fail(key, "Not closed.");
      }
      redrawNow();
    }
    const r = el("div", "ops-row");
    r.append(sel, b);
    // B-3082: a press on Close that says when to check the month first
    const checkButtons = (choices) => [["tonight", "Check tonight (about $1)"], ["now", "Check now (about $4)"]].filter(([k]) => choices.includes(k)).map(([k, text]) => {
      const cb = btn(text, "ops-close-check");
      cb.addEventListener("click", () => send([...new Set(drawn)], false, cb, k));
      return cb;
    });
    c.appendChild(r);
    const box = el("div", "ops-line ops-close-gate");
    box.setAttribute("role", "status");
    if (ask) {
      box.appendChild(el("div", "", ask.choose ? clip(ask.why || "Not checked yet.", 200) : ask.notes.some((x) => /^say\|night\|/.test(x.key || "")) ? "Not closed yet. Before you close it:" : "Not closed yet. This was not on the screen when you pressed:"));
      for (const x of ask.notes) line(box, x);
      if (ask.more > 0) line(box, { text: ask.more + (ask.more === 1 ? " more note is" : " more notes are") + " not shown." });
      const before = sentSeen.get(month);
      if (before) drawn.push(...before);
      else if (cn) { // the page was reloaded since: list the rest again
        const had = new Set(drawn);
        for (const x of arr(cn.says).concat(arr(cn.notes))) if (!had.has(x.key)) line(box, x);
      }
      const row = el("div", "ops-row");
      const go = btn("Close anyway", "ops-close-anyway", () => send([...new Set(drawn)], true, go));
      const no = btn("Not now", "ops-close-cancel", () => {
        pageAsk = null;
        try { localStorage.setItem(DISMISS_KEY, String(Math.max(Date.now(), ca ? Number(ca.at) || 0 : 0))); } catch (e) { /* it shows again after a reload */ }
        redrawNow();
      });
      row.append(...checkButtons(arr(ask.choices)), ...(ask.choose ? [] : [go]), no);
      box.appendChild(row);
    } else if (cn) {
      box.appendChild(el("div", "", cn.head));
      for (const x of arr(cn.says)) line(box, x);
      for (const x of arr(cn.notes)) line(box, x);
      if (cn.state === "none" && !busy) { const row = el("div", "ops-row"); row.append(...checkButtons(["tonight", "now"])); box.appendChild(row); } // B-3082
      if (cn.count > arr(cn.notes).length) box.appendChild(el("div", "muted small", cn.count + " in all, " + arr(cn.notes).length + " shown here - Close lists the rest."));
      if (ca && ca.state === "stopped" && ca.why) box.appendChild(el("div", "muted small", "Last press: " + ca.why));
    } else if (ca && ca.state === "stopped" && ca.why) box.appendChild(el("div", "muted small", "Last press: " + ca.why));
    if (busy) {
      const host = el("div", "ops-close-work");
      host.appendChild(el("div", "muted small", busy));
      r.after(host);
      if (window.ShopperWork) window.ShopperWork.show(host, { key: "books-close-" + month, text: busy, startedAt: ca && (ca.since || ca.at) ? Number(ca.since || ca.at) : Date.now(), slowMs: 16 * 60 * 1000 });
      if (stepTimer) clearTimeout(stepTimer);
      stepTimer = setTimeout(redrawNow, 30 * 1000); // B-3081: the minutes move, and a step nobody renews goes away by itself
    }
    b.addEventListener("click", () => send([...new Set(drawn)], false, b));
    if (box.childNodes.length) c.appendChild(box);
    return c;
  }

  // ---- B-1839 (v2.0.139): find the missing order in Gmail ----
  // Up to 10 no-order COGS charges; sends their ids only. Reads Gmail on the laptop, writes nothing.
  const money = (c) => (Number(c) < 0 ? "-" : "") + "$" + (Math.abs(Number(c) || 0) / 100).toFixed(2);
  // B-2544: ONE "COGS - no order found" card (replaces the dead confirm card and the ids-only "Find the order in Gmail" card).
  // books.cogsNoOrder = lib/books-phone.js projectCogsNoOrder (every open month, oldest first, at most 50, bank sign); books.cogsNoOrderTotal = { count, cents }.
  // Each row: an account picker (booksLineSet, sourceTab "Bank Lines" - as the laptop's COGS card), Confirm (booksCogsConfirm { lines: [{ entryId, lineId }] }
  // - the shape background/books-cogs-handlers.js bccItems reads) and, for the whole list, Find in Gmail (booksMailFind, ids only - reads Gmail, books nothing).
  function cogsCard(books, pages) {
    const onlyM = self.ShopperBooksMonth && self.ShopperBooksMonth.onlyMonth ? self.ShopperBooksMonth.onlyMonth() : ""; // B-2547: the month picker's "Only <month>"
    const all = arr(obj(books).cogsNoOrder).filter((r) => r && ID_RE.test(clip(r.lineId, 120)) && ID_RE.test(clip(r.entryId, 120))).slice(0, 50);
    const rows = onlyM ? all.filter((r) => String(r.month || r.date || "").slice(0, 7) === onlyM) : all;
    if (!rows.length) return null;
    const tot = onlyM ? { count: rows.length, cents: rows.reduce((t, r) => t + (Number(r.cents) || 0), 0) } : obj(obj(books).cogsNoOrderTotal);
    const accts = accountsOf(pages);
    const c = card("COGS - no order found", "ops-bcogs");
    const count = Number(tot.count) || rows.length;
    const cents = tot.cents != null ? Number(tot.cents) : rows.reduce((t, r) => t + (Number(r.cents) || 0), 0);
    c.appendChild(el("div", "muted small", count + " charge" + (count === 1 ? "" : "s") + " \u00b7 " + money(cents) + (count > rows.length ? " \u00b7 showing the oldest " + rows.length : "") + ". Move one to its account, or Confirm it when it is right as booked."));
    for (const r of rows) {
      const line = el("div", "ops-line ops-bcogs-row");
      line.dataset.entry = clip(r.entryId, 120);
      line.appendChild(el("div", "", clip(r.date, 10) + " \u00b7 " + money(r.cents) + " \u00b7 " + clip(r.text, 90)));
      line.appendChild(el("div", "muted small", clip(r.reason || "No Shopper order matched this charge.", 200)));
      const row = el("div", "ops-row");
      const pick = select([["", "Move to account..."], ...accts], "Account for " + clip(r.text, 40));
      pick.classList.add("ops-bcogs-pick");
      pick.addEventListener("change", () => {
        if (!pick.value) return;
        const month = /^\d{4}-\d{2}$/.test(String(r.month || r.date || "").slice(0, 7)) ? String(r.month || r.date).slice(0, 7) : undefined;
        run({ name: "booksLineSet", payload: Object.assign({ lineId: clip(r.lineId, 120), entryId: clip(r.entryId, 120), sourceTab: "Bank Lines", account: pick.value }, month ? { month } : {}), ok: "Moved to " + pick.value, fail: "Not moved" });
      });
      const ok = btn("Confirm", "ops-bcogs-do");
      ok.addEventListener("click", () => run({ name: "booksCogsConfirm", payload: { lines: [{ entryId: clip(r.entryId, 120), lineId: clip(r.lineId, 120) }] }, btn: ok, ok: "Confirmed", done: () => { line.remove(); } }));
      row.append(pick, ok);
      line.appendChild(row);
      c.appendChild(line);
    }
    const out = el("div", "ops-bfind-out");
    const b = btn("Find in Gmail (first " + Math.min(rows.length, 10) + ")", "ops-bfind-do");
    b.addEventListener("click", () => run({
      name: "booksMailFind", payload: { lineIds: rows.slice(0, 10).map((r) => clip(r.lineId, 120)) }, btn: b, ok: "Searched Gmail",
      done: (res) => {
        out.textContent = "";
        const list = arr(obj(res).results);
        if (!list.length) { out.appendChild(el("div", "ops-line", "Nothing came back.")); return; }
        for (const x of list) {
          const line = el("div", "ops-line ops-bfind-row");
          line.appendChild(el("div", "", clip(x.date, 10) + " " + money(x.cents) + (x.retailer ? " - " + clip(x.retailer, 20) : "")));
          const cands = arr(x.candidates);
          // review: a reply shortened for the relay keeps only how many were found (x.found) - never "none found" then.
          if (!cands.length && Number(x.found) > 0) line.appendChild(el("div", "muted small", Number(x.found) + " order number(s) found - the list is on the laptop's Books page (too long for the phone)."));
          else if (!cands.length) line.appendChild(el("div", "muted small", clip(x.note || (arr(x.searches).some((s) => s && s.ok === false) ? "A Gmail search failed." : "No order mail found."), 100)));
          for (const cd of cands) line.appendChild(el("div", "small", "Order " + clip(cd.orderNumber, 40) + (cd.known === false ? " - NOT on the ledger" : cd.known ? " - already on the ledger" : "") + (cd.subject ? " - " + clip(cd.subject, 60) : "")));
          out.appendChild(line);
        }
        if (obj(res).capped) out.appendChild(el("div", "muted small", "Only the first 10 charges were searched."));
      },
    }));
    c.append(b, out);
    return c;
  }

  // ---- one-off entry (B-2548b) ----
  // N lines (account, side, amount), Templates from MANUAL_PRESETS (the laptop's own pre-fills), a bank-line picker (Main's unbooked list,
  // read by booksEntryList), live totals from checkManualForm (remote/books-lib.js = lib/book-manual-form.js, the check Main runs again before it posts).
  // The form lives in `ent` so a redraw of the page (a new payload) does not wipe what was typed.
  const TEMPLATES = [["kapitus-refinance", "Kapitus refinance"], ["kapitus-adjustment", "430.83 adjustment"]];
  const blankLine = (side) => ({ account: "", side: side || "debit", amount: "" });
  const ent = { lines: [blankLine("debit"), blankLine("credit")], memo: "", date: "", bankId: "", needsBank: false, hint: "", data: null, err: "", loading: false, live: null }; // live = the CURRENT card's redraw hooks (a page redraw builds a new card; a late answer must draw that one, not the detached old one)
  function entryReset() {
    ent.lines = [blankLine("debit"), blankLine("credit")]; ent.memo = ""; ent.date = ""; ent.bankId = ""; ent.needsBank = false; ent.hint = "";
  }
  function entryCard(pages) {
    const c = card("One-off journal entry", "ops-entry");
    const L = self.ShopperBooksLib, D = self.ShopperDateInput;
    if (!L || !D || !D.readValue) { c.appendChild(el("p", "muted small", "The entry form did not load - reload the page.")); return c; }
    if (!entryFormId) entryFormId = newFormId();
    const accts = accountsOf(pages);
    const chartKnown = accts.length > 0 && accts.length < 60; // 60 = accountsOf's cap: a longer chart was cut, so the phone cannot say "not in the chart"
    const bankOf = () => (ent.bankId && ent.data ? arr(ent.data.bankLines).find((b) => b.lineId === ent.bankId) || null : null);
    const dateIso = () => D.readValue(ent.date) || "";
    const formOf = () => ({ date: dateIso(), memo: ent.memo, lines: ent.lines.map((l) => ({ account: l.account, side: l.side, amount: l.amount })) });
    const checkOf = () => L.checkManualForm(formOf(), { accounts: chartKnown ? accts.map((a) => ({ code: a[0], active: true })) : undefined, bankLine: bankOf() });

    const date = input("text", "MM/DD/YYYY", "Entry date");
    D.attach(date);
    date.value = ent.date;
    date.addEventListener("input", () => { ent.date = date.value; refresh(); });
    const memo = input("text", "Memo", "Memo", { maxlength: String(L.MANUAL_MEMO_MAX) });
    memo.value = ent.memo;
    memo.addEventListener("input", () => { ent.memo = memo.value; refresh(); });

    // templates (they only FILL the form - the bank line is picked and Post pressed by hand)
    const tpl = el("div", "ops-row ops-entry-tpl");
    tpl.appendChild(el("span", "muted small", "Templates"));
    for (const [key, text] of TEMPLATES) {
      const p = L.MANUAL_PRESETS[key];
      if (!p) continue;
      const b = btn(text, "ops-entry-tpl-" + key);
      b.addEventListener("click", () => {
        ent.date = D.isoToTyped(p.date); ent.memo = p.memo.slice(0, L.MANUAL_MEMO_MAX);
        ent.lines = p.lines.map((l) => ({ account: l.account, side: l.side, amount: l.amount }));
        ent.bankId = "";
        entryFormId = newFormId(); // a template replaces the form: it is a different entry, so a different form id (the same id would be answered "already posted")
        ent.needsBank = !!p.bankHint;
        ent.hint = p.bankHint ? "Pick the Kapitus deposit ($" + L.centsText(p.bankHint.amountCents) + " into " + p.bankHint.accountCode + " on " + p.date + ") under Bank line, then Post." + (ent.data ? "" : " Press Load bank lines first.") : "This one books no bank line - check it and Post.";
        date.value = ent.date; memo.value = ent.memo;
        drawLines(); drawBank(); refresh();
      });
      tpl.appendChild(b);
    }
    const clear = btn("Clear", "ops-entry-clear");
    clear.addEventListener("click", () => { entryReset(); entryFormId = newFormId(); date.value = ""; memo.value = ""; drawLines(); drawBank(); refresh(); });
    tpl.appendChild(clear);

    // lines
    const box = el("div", "ops-entry-lines");
    const addLine = btn("Add line", "ops-entry-add");
    addLine.addEventListener("click", () => { if (ent.lines.length < L.MANUAL_MAX_LINES) { ent.lines.push(blankLine(ent.lines.length % 2 ? "credit" : "debit")); drawLines(); refresh(); } });
    function drawLines() {
      box.textContent = "";
      ent.lines.forEach((line, i) => {
        const row = el("div", "ops-entry-line");
        let acct;
        if (accts.length) {
          const opts = [["", "Pick an account"], ...accts];
          if (line.account && !accts.some((a) => a[0] === line.account)) opts.push([line.account, line.account + " (not in the list)"]);
          acct = select(opts, "Account for line " + (i + 1));
          acct.value = line.account;
        } else {
          acct = input("text", "Account code", "Account for line " + (i + 1), { maxlength: "20" });
          acct.value = line.account;
        }
        acct.classList.add("ops-entry-acct");
        acct.addEventListener(accts.length ? "change" : "input", () => { line.account = acct.value.trim(); refresh(); });
        const side = select([["debit", "Debit"], ["credit", "Credit"]], "Debit or credit, line " + (i + 1));
        side.classList.add("ops-entry-side");
        side.value = line.side;
        side.addEventListener("change", () => { line.side = side.value; refresh(); });
        const amt = input("text", "0.00", "Amount, line " + (i + 1), { inputmode: "decimal", autocomplete: "off" });
        amt.classList.add("ops-entry-amt");
        amt.value = line.amount;
        amt.addEventListener("input", () => { line.amount = amt.value; refresh(); });
        const rm = btn("Remove", "ops-entry-rm");
        rm.setAttribute("aria-label", "Remove line " + (i + 1));
        rm.disabled = ent.lines.length <= 2;
        rm.addEventListener("click", () => { ent.lines.splice(i, 1); drawLines(); refresh(); });
        row.append(acct, side, amt, rm);
        box.appendChild(row);
      });
      addLine.disabled = ent.lines.length >= L.MANUAL_MAX_LINES;
    }

    // bank line (Main's unbooked lines, worded by Main with bankLineLabel)
    const bank = select([["", "No bank line"]], "Bank line");
    bank.classList.add("ops-entry-bank");
    const loadBank = btn("Load bank lines", "ops-entry-bank-load");
    const bankNote = el("div", "muted small ops-entry-bank-note");
    bankNote.setAttribute("role", "status");
    function drawBank() {
      bank.textContent = "";
      const none = el("option", "", ent.data ? "No bank line" : "No bank line (press Load bank lines)");
      none.value = "";
      bank.appendChild(none);
      for (const b of ent.data ? arr(ent.data.bankLines) : []) { const o = el("option", "", b.label); o.value = b.lineId; bank.appendChild(o); }
      if (ent.bankId && !arr(ent.data && ent.data.bankLines).some((b) => b.lineId === ent.bankId)) ent.bankId = "";
      bank.value = ent.bankId;
      loadBank.textContent = ent.data ? "Reload bank lines" : "Load bank lines";
      const n = ent.data ? arr(ent.data.bankLines).length : 0;
      bankNote.textContent = ent.loading ? "Reading the bank lines..." : ent.err ? ent.err : ent.data ? (n ? "Newest " + n + " bank lines " + (ent.data.cut ? "shown (more are on the laptop)." : "not yet on the books.") : "No unbooked bank lines.") : "";
    }
    bank.addEventListener("change", () => { ent.bankId = bank.value; ent.hint = ""; refresh(); });
    async function readBank() {
      const C = self.ShopperBooksCall;
      if (!C) { ent.err = "Not connected."; drawBank(); return; }
      ent.loading = true; ent.err = ""; loadBank.disabled = true; drawBank();
      const res = await C.call("booksEntryList", {});
      ent.loading = false; loadBank.disabled = false;
      const live = ent.live || { drawBank, refresh };
      const r = obj(res.result);
      if (res.ok && r.ok !== false) ent.data = { today: clip(r.today, 10), closed: arr(r.closed).map((m) => clip(m, 7)), bankLines: arr(r.bankLines).slice(0, 60).map((b) => ({ lineId: clip(b.lineId, 120), date: clip(b.date, 10), amountCents: Math.round(Number(b.amountCents) || 0), accountCode: clip(b.accountCode, 8), label: clip(b.label, 140) })), cut: r.bankLinesCut === true };
      else ent.err = "Not read: " + clip(res.why || r.error || "no answer", 160);
      live.drawBank(); live.refresh();
    }
    loadBank.addEventListener("click", readBank);

    // live totals + what still stops Post
    const totals = el("div", "small ops-entry-totals");
    totals.setAttribute("role", "status");
    const errs = el("ul", "small ops-entry-errs");
    const go = btn("Post entry", "ops-entry-go");
    function refresh() {
      const f = formOf();
      const blank = !ent.lines.some((l) => l.account || String(l.amount).trim());
      const r = checkOf();
      const diff = r.debit - r.credit;
      totals.textContent = "Debits $" + L.centsText(r.debit) + " · Credits $" + L.centsText(r.credit) + (r.debit || r.credit ? (diff ? " · off by $" + L.centsText(Math.abs(diff)) : " · balanced") : "");
      errs.textContent = "";
      const notes = [];
      if (!blank) for (const e of r.errors.slice(0, 4)) notes.push([e, true]);
      if (f.date && ent.data && arr(ent.data.closed).includes(f.date.slice(0, 7))) notes.push([f.date.slice(0, 7) + " is closed - Post books this entry today (" + ent.data.today + ") with the month named, as every late entry is.", false]);
      if (ent.hint) notes.push([ent.hint, false]);
      for (const [t, isErr] of notes) errs.appendChild(el("li", isErr ? "ops-entry-err" : "muted", t));
      go.disabled = !r.ok || (ent.needsBank && !bankOf());
      return r;
    }
    go.addEventListener("click", () => {
      const r = refresh();
      if (!r.ok) { toast(r.errors[0] || "Check the entry.", true); return; }
      if (ent.needsBank && !bankOf()) { toast("Pick the bank line this entry is for.", true); return; }
      const form = formOf();
      form.lines = form.lines.filter((l) => l.account || String(l.amount).trim());
      form.memo = form.memo.trim();
      const b = bankOf();
      run({
        name: "booksEntryPost", payload: { formId: entryFormId, form, bankLineId: b ? clip(b.lineId, 120) : "" },
        confirm: "Post a journal entry of $" + L.centsText(r.debit) + " (" + r.lines.length + " lines) dated " + form.date + (b ? ", booking bank line " + clip(b.lineId, 60) : "") + "?", btn: go, ok: "Entry posted",
        done: (res) => {
          const live = ent.live || { drawLines, drawBank, refresh, clearInputs: () => { date.value = ""; memo.value = ""; } };
          if (res && res.already) {
            // Main already had a post under this form id (an earlier try that timed out): nothing was posted now. Keep the form, with a NEW id.
            entryFormId = newFormId();
            toast("Already posted as " + clip(res.entryId, 80) + " - this form was not posted again", true);
            return;
          }
          const had = !!ent.data;
          entryFormId = newFormId(); entryReset(); live.clearInputs(); live.drawLines(); live.drawBank(); live.refresh();
          if (had) readBank();
        },
      }).then(() => { (ent.live || { refresh }).refresh(); }); // run() re-enables Post when it ends: re-check the form so Post is never live on an empty one
    });

    c.append(tpl, field("Date", date), field("Memo", memo), box, addLine, totals, errs, field("Bank line", bank), loadBank, bankNote, go);
    ent.live = { drawLines, drawBank, refresh, clearInputs: () => { date.value = ""; memo.value = ""; } };
    drawLines(); drawBank(); refresh();
    return c;
  }

  // ---- account map ----
  function mapCard(am) {
    const rows = arr(Array.isArray(am) ? am : obj(am).rows).slice(0, 30);
    if (!rows.length) return null;
    const choices = Array.isArray(am) ? [] : arr(obj(am).choices).filter((c) => c && c.code).slice(0, 20);
    const c = card("Unmapped bank accounts", "ops-map");
    for (const r of rows) {
      const line = el("div", "ops-line ops-map-row");
      line.appendChild(el("div", "", clip(r.name || r.accountId, 80) + (r.mask ? " ..." + clip(r.mask, 8) : "") + (r.institution ? " · " + clip(r.institution, 40) : "")));
      // B-2564: the same choices the laptop offers (incl. "Personal - never book"); a text box only when Main sent none
      const code = choices.length
        ? select([["", "Pick a Books account..."], ...choices.map((c) => [clip(c.code, 20), clip(c.label || c.code, 60)])], "Books account for " + clip(r.name || r.accountId, 40))
        : input("text", "Books account code", "Books account for " + clip(r.name || r.accountId, 40), { maxlength: "20" });
      if (r.code) code.value = clip(r.code, 20);
      const b = btn("Save", "ops-map-save");
      b.addEventListener("click", () => {
        if (!code.value.trim()) { toast(choices.length ? "Pick the Books account." : "Type the Books account code.", true); return; }
        run({ name: "booksAccountMapSet", payload: { accountId: clip(r.accountId, 120), code: code.value.trim().slice(0, 20), mask: clip(r.mask, 20), name: clip(r.name, 120), institution: clip(r.institution, 120) }, btn: b, ok: "Account mapped" });
      });
      const row = el("div", "ops-row");
      row.append(code, b);
      line.appendChild(row);
      c.appendChild(line);
    }
    return c;
  }

  // ---- rebuild / check / put back ----
  function rebuildCard(rb) {
    const r = obj(rb);
    const c = card("Clean rebuild", "ops-rebuild");
    c.appendChild(el("p", "muted small", "Rewrites a year of the Journal. Each button asks first."));
    const status = el("p", "small ops-rebuild-status", lastCheck || (r.pending ? "A rebuild is pending a check (backup " + clip(obj(r.pending).backup, 60) + ")." : ""));
    const row = el("div", "ops-row");
    const check = btn("Check", "ops-rb-check");
    check.addEventListener("click", () => run({
      name: "booksRebuildCheck", payload: {}, confirm: "Check the Journal against the last rebuild's backup?", btn: check, ok: "Checked",
      done: (res) => { lastCheck = clip(obj(res).text || obj(res).state || "Checked.", 300); status.textContent = lastCheck; },
    }));
    const prev = btn("Preview", "ops-rb-preview");
    prev.addEventListener("click", () => run({
      name: "booksRebuildPreview", payload: {}, btn: prev, ok: "Preview ready",
      done: (res) => {
        const x = obj(res);
        lastPreview = x.token ? { year: x.year, token: String(x.token), months: arr(x.months).map(String) } : null;
        status.textContent = lastPreview ? (lastPreview.months.length ? "Preview: " + lastPreview.months.join(", ") + " would be cleaned." : "Preview: nothing to clean.") : "No preview came back.";
      },
    }));
    const go = btn("Rebuild", "ops-rb-go");
    go.addEventListener("click", () => {
      const pv = obj(lastPreview || r.preview);
      const months = arr(pv.months).map((m) => clip(m, 7)).slice(0, 12);
      if (!pv.token || !months.length) { toast("Press Preview first - the rebuild runs only on what a preview showed.", true); return; }
      run({
        name: "booksRebuild", payload: { year: Number(pv.year) || new Date().getFullYear(), token: String(pv.token), months },
        confirm: "Clean-rebuild " + months.join(", ") + "? It rewrites the Journal (a backup tab is kept).", btn: go, ok: "Rebuild started on the computer",
      });
    });
    const back = btn("Put back", "ops-rb-back");
    back.addEventListener("click", () => run({
      name: "booksRebuildPutBack", payload: {}, confirm: "Put the Journal back from the rebuild's backup tab? Entries made since are lost.", btn: back, ok: "Put-back started on the computer",
    }));
    row.append(check, prev, go, back);
    c.append(row, status);
    return c;
  }

  // ---- export ----
  // B-2548d: the four month files (nothing saves until a button is pressed, behind a confirm). They land in the year's "months" folder on Drive, with no tax README.
  const MONTH_FILES = Object.freeze([["gl", "General ledger"], ["tb", "Trial balance"], ["pl", "Profit & loss"], ["bs", "Balance sheet"]]);
  function exportCard(books) {
    const c = card("Year-end tax package", "ops-export");
    const y = new Date().getFullYear();
    const sel = select([String(y), String(y - 1)], "Year");
    const b = btn("Save tax package to Drive", "ops-export-go");
    b.addEventListener("click", () => run({ name: "booksExportDrive", payload: { year: Number(sel.value) }, btn: b, ok: "Saving the tax package to Drive on the computer" }));
    const r = el("div", "ops-row");
    r.append(sel, b);
    c.append(r, el("p", "muted small", "The CSV download is on the computer."));
    const bk = obj(books);
    const months = [...new Set([...arr(bk.monthsOpen), ...arr(bk.monthsClosed)])].filter((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)).sort().reverse().slice(0, 24);
    if (months.length) {
      const head = el("h4", "ops-export-month-head", "One month's files");
      head.style.cssText = "margin:10px 0 4px;font-size:14px";
      const msel = select(months.map((m) => [m, mlabel(m)]), "Month to save");
      msel.classList.add("ops-export-month");
      const mr = el("div", "ops-row");
      mr.append(msel);
      const status = el("p", "muted small ops-export-month-status", "");
      status.setAttribute("role", "status");
      const br = el("div", "ops-row");
      for (const [kind, word] of MONTH_FILES) {
        const mb = btn(word, "ops-export-month-go ops-export-" + kind);
        mb.addEventListener("click", () => run({
          name: "booksExportMonthDrive", payload: { month: msel.value, kinds: [kind] },
          confirm: "Save the " + word.toLowerCase() + " for " + mlabel(msel.value) + " to Drive (folder 'Shopper Books " + msel.value.slice(0, 4) + " \u2014 months')?", btn: mb, ok: "Saving " + word.toLowerCase() + " to Drive on the computer",
          // the closed-month check (the Journal changed after the close) used to ride in the year-end README; a month has no README, so it shows here, loudly
          done: (res) => {
            const r = obj(res);
            const warn = clip(r.hashWarning, 400);
            status.textContent = (warn ? warn + " " : "") + "Saved " + word.toLowerCase() + " for " + mlabel(r.from ? String(r.from).slice(0, 7) : msel.value) + " to Drive.";
            status.classList.toggle("ops-export-warn", !!warn);
            if (warn) toast(warn, true);
          },
        }));
        br.append(mb);
      }
      c.append(head, mr, br, status, el("p", "muted small", "Saved in a separate months folder, no tax notes."));
    }
    return c;
  }

  // B-2546: the ONE "Save rule changes" (the button sits under the search box in books-rules-view.js, which keeps `edits` = { ruleId: { account, active, matchField, pattern, priority, note } }; B-2548a).
  // Opus review (v2.0.135): SHOPPER_BOOKS_RULES_SET switches off every rule missing from its list and needs each rule's own columns -
  // so every rule is sent whole (a switched-off one as active:false), and never from a cut / column-less list.
  function saveRules(btn, br, edits) {
    br = obj(br);
    edits = obj(edits);
    const rules = arr(br.rules).slice(0, 200);
    if (Number(br.total) > rules.length || rules.some((r) => !r.ruleId || !r.matchField || !r.pattern)) { toast("Change the whole rules list on the computer (Books > Rules) - the phone's copy is not complete.", true); return Promise.resolve({ ok: false }); }
    if (!Object.keys(edits).length) { toast("Nothing changed yet.", true); return Promise.resolve({ ok: false }); }
    const fields = arr(br.fields).map(String);
    const bad = [];
    const out = rules.map((r) => {
      const e = edits[r.ruleId];
      const pick = (k, d) => (e && e[k] !== undefined ? e[k] : d);
      const rule = { ruleId: clip(r.ruleId, 80), matchField: clip(pick("matchField", r.matchField), 40), pattern: String(pick("pattern", r.pattern)).slice(0, 500), account: clip((e && e.account) || r.account, 120), priority: r.priority === "" || r.priority == null ? "" : Number(r.priority), active: e && e.active !== undefined ? e.active !== false : r.active !== false, note: String(pick("note", r.note == null ? "" : r.note)).slice(0, 200) };
      if (e) {
        // B-2548a: an edited rule is checked here the way Main checks it, because Main writes rule by rule and a refusal half way would leave the list half saved.
        rule.pattern = rule.pattern.trim();
        const pr = pick("priority", rule.priority);
        rule.priority = pr === "" || pr == null || String(pr).trim() === "" ? "" : Number(pr);
        const rx = /^\/(.+)\/([a-z]*)$/.exec(rule.pattern);
        let rxBad = false;
        if (rx) { try { new RegExp(rx[1], rx[2]); } catch (err) { rxBad = true; } }
        if (!rule.pattern) bad.push("a rule needs a pattern");
        else if (rxBad) bad.push("\"" + clip(rule.pattern, 40) + "\" is not a valid /regular expression/");
        if (fields.length && !fields.includes(rule.matchField)) bad.push("pick what to match on for \"" + clip(rule.pattern, 40) + "\"");
        if (rule.priority !== "" && !Number.isFinite(rule.priority)) bad.push("priority must be a number for \"" + clip(rule.pattern, 40) + "\"");
      }
      return rule;
    });
    if (bad.length) { toast("Not saved: " + bad[0] + ".", true); return Promise.resolve({ ok: false }); }
    if (!out.some((o) => o.active)) { toast("That would switch every rule off.", true); return Promise.resolve({ ok: false }); }
    // B-2573: baseIds = every rule id in this copy (on or off) - Main refuses the Save if the tab has a rule this copy never saw.
    return run({ name: "booksRulesSet", payload: { rules: out.slice(0, 200), baseIds: rules.map((r) => clip(r.ruleId, 80)) }, confirm: "Replace the Rules tab with these " + out.length + " rule(s)? Rules you switched off go inactive.", btn, ok: "Rules saved" });
  }

  // ---- Books rules page (shell: books-rules-view.js) ----
  function renderRules(host, payload) {
    if (!host) return;
    const br = obj(obj(obj(payload).pages).booksRules);
    const s = JSON.stringify(br);
    if (host.dataset.sig === s && host.childNodes.length) return;
    if (editing(host)) return;
    host.dataset.sig = s;
    host.textContent = "";
    const accts = accountsOf({ booksRules: br });
    const add = card("Add a rule", "ops-rule-add");
    const key = input("text", "Vendor / match text", "Rule match text", { maxlength: "120" });
    const acct = accts.length ? select(accts, "Rule account") : input("text", "Account code", "Rule account", { maxlength: "120" });
    const addB = btn("Add rule", "ops-rule-add-go");
    addB.addEventListener("click", () => {
      if (!key.value.trim() || !acct.value.trim()) { toast("Fill the match text and the account.", true); return; }
      const k = key.value.trim().toUpperCase().slice(0, 120), a = acct.value.trim().slice(0, 120);
      run({ name: "booksRulesAdd", payload: { rules: [{ key: k, account: a, count: 1 }] }, confirm: "Add a rule: always book \"" + k + "\" to account " + a + "? It is written to the Rules tab.", btn: addB, ok: "Rule added", done: () => { key.value = ""; } }); // B-2546: the confirm the dead doAdd carried
    });
    add.append(field("Match", key), field("Account", acct), addB);
    host.appendChild(add);
    // B-2548a: the full "Add a rule" - the desktop's own fields (match on, pattern, account, priority, note), one rule, behind a confirm (booksRuleSave).
    // The quick Add above stays (a merchant text + an account, booked as a vendor rule).
    const full = card("Add a rule with all fields", "ops-rule-full");
    const ids = arr(br.fields).length ? arr(br.fields).map(String) : Object.keys(MATCH_WORDS);
    const fMatch = select(ids.map((f) => [f, MATCH_WORDS[f] || f]), "Match on");
    const fPat = input("text", "Text, or /regular expression/", "Pattern", { maxlength: "500" });
    const fAcct = accts.length ? select(accts, "New rule account") : input("text", "Account code", "New rule account", { maxlength: "20" });
    const fPri = input("text", "100", "Priority", { inputmode: "numeric" });
    fPri.value = "100";
    const fNote = input("text", "Note (optional)", "New rule note", { maxlength: "200" });
    const fB = btn("Add this rule", "ops-rule-full-go");
    fB.addEventListener("click", () => {
      const pattern = fPat.value.trim().slice(0, 500), code = fAcct.value.trim().slice(0, 20), pr = fPri.value.trim();
      if (!pattern) { toast("Type the text to match.", true); return; }
      if (!code) { toast("Pick the account.", true); return; }
      const rx = /^\/(.+)\/([a-z]*)$/.exec(pattern);
      if (rx) { try { new RegExp(rx[1], rx[2]); } catch (e) { toast("That is not a valid /regular expression/.", true); return; } }
      if (pr !== "" && !Number.isFinite(Number(pr))) { toast("Priority must be a number (lower runs first).", true); return; }
      const rule = { matchField: fMatch.value, pattern, accountCode: code, priority: pr === "" ? "" : Number(pr), active: true, note: fNote.value.trim().slice(0, 200) };
      run({ name: "booksRuleSave", payload: { rule }, confirm: "Add a rule: when " + (MATCH_WORDS[rule.matchField] || rule.matchField) + " matches \"" + clip(pattern, 60) + "\", book it to account " + code + "? It is written to the Rules tab.", btn: fB, ok: "Rule added", done: () => { fPat.value = ""; fNote.value = ""; } });
    });
    full.append(field("Match on", fMatch), field("Pattern", fPat), field("Account", fAcct), field("Priority", fPri), field("Note", fNote), fB);
    host.appendChild(full);
    // loans
    const loans = arr(br.loans).slice(0, 20);
    const lc = card("Loans", "ops-loans");
    const form = { id: "", tableRows: 0 }; // B-2548a: tableRows = how many payments the loan being edited has on file (the table stays on Main)
    const lender = input("text", "Lender", "Lender", { maxlength: "60" });
    const start = input("text", "MM/DD/YYYY", "Loan start date");
    if (self.ShopperDateInput && self.ShopperDateInput.attach) self.ShopperDateInput.attach(start);
    const principal = input("text", "Starting balance", "Principal", { inputmode: "decimal" });
    const rate = input("text", "Annual rate % (or leave empty)", "Rate", { inputmode: "decimal" });
    const pay = input("text", "Payment", "Payment", { inputmode: "decimal" });
    const freq = select(["weekly", "biweekly", "monthly", "daily"], "Frequency");
    const term = input("text", "Term (payments)", "Term", { inputmode: "numeric" });
    const account = accts.length ? select(accts, "Loan account") : input("text", "Loan account", "Loan account");
    if (accts.some((o) => o[0] === "2100") || !accts.length) account.value = "2100"; // B-2564 4a: a new loan starts on 2100 (Edit still sets loan.account)
    const note = input("text", "Note", "Note", { maxlength: "200" });
    const match = input("text", "Bank text to match (default: the lender)", "Loan match text", { maxlength: "120" }); // B-2548a
    const table = el("textarea", "ops-in ops-loan-table"); // B-2548a: "date, payment, interest, principal, balance" per line - Main parses it (lib/book-loans.js parseScheduleTable)
    table.rows = 4;
    table.setAttribute("aria-label", "Loan schedule table (paste)");
    table.setAttribute("spellcheck", "false");
    table.placeholder = "date, payment, interest, principal, balance - one payment per line";
    const tableNote = el("div", "muted small ops-loan-table-note", "");
    if (!loans.length) lc.appendChild(el("p", "muted small", "No loans."));
    for (const loan of loans) {
      const line = el("div", "ops-line ops-loan-row");
      line.appendChild(el("div", "", loan.label ? clip(loan.label, 160) : clip(loan.name || loan.lender || loan.id, 80) + " · " + clip(loan.account, 20))); // B-2546: "Kapitus from 01/01/2026 · balance $30,082.00 · 2100" (built on Main)
      if (Number(loan.tableRows) > 0) line.appendChild(el("div", "muted small", Number(loan.tableRows) + "-payment schedule on file"));
      const row = el("div", "ops-row");
      const edit = btn("Edit", "ops-loan-edit");
      edit.addEventListener("click", () => {
        form.id = clip(loan.id, 120);
        lender.value = clip(loan.lender || loan.name, 60);
        const D = self.ShopperDateInput;
        start.value = D && D.isoToTyped ? D.isoToTyped(clip(loan.start, 10)) : clip(loan.start, 10);
        principal.value = loan.principal != null ? String(Number(loan.principal) / 100) : "";
        rate.value = loan.ratePct != null ? String(loan.ratePct) : "";
        pay.value = loan.payment != null ? String(Number(loan.payment) / 100) : "";
        if (loan.frequency) freq.value = loan.frequency;
        term.value = loan.term != null ? String(loan.term) : "";
        if (loan.account) account.value = clip(loan.account, 20);
        note.value = clip(loan.note, 200);
        match.value = clip(loan.match, 120);
        table.value = "";
        form.tableRows = Math.max(0, Math.floor(Number(loan.tableRows) || 0));
        tableNote.textContent = form.tableRows ? form.tableRows + "-payment schedule on file - leave the box empty to keep it, or paste a new one to replace it." : "";
        lender.focus();
      });
      const rm = btn("Remove", "danger-btn ops-loan-rm");
      rm.addEventListener("click", () => run({ name: "booksLoanRemove", payload: { id: clip(loan.id, 120) }, confirm: loan.removeText ? clip(loan.removeText, 200) : "Remove this loan from Books?", btn: rm, ok: "Loan removed" }));
      row.append(edit, rm);
      line.appendChild(row);
      lc.appendChild(line);
    }
    lc.append(field("Lender", lender), field("Start", start), field("Principal", principal), field("Rate %", rate), field("Payment", pay), field("Frequency", freq), field("Term", term), field("Account", account), field("Note", note), field("Match", match), field("Schedule table (paste)", table), tableNote);
    const saveL = btn("Save loan", "ops-loan-save");
    saveL.addEventListener("click", () => {
      const D = self.ShopperDateInput;
      const iso = D && D.readValue ? D.readValue(start.value) : "";
      if (!iso) { toast("Type the start date as MM/DD/YYYY.", true); return; }
      if (!(Number(principal.value) > 0)) { toast("Type the starting balance.", true); return; }
      const loan = { lender: lender.value.trim() || "Kapitus", start: iso, principal: principal.value.trim(), ratePct: rate.value.trim(), payment: pay.value.trim(), frequency: freq.value, term: term.value.trim(), account: account.value.trim(), note: note.value.trim(), match: match.value.trim() };
      if (table.value.trim()) loan.tableText = table.value;
      else if (form.id) loan.keepTable = true; // B-2548a: Main copies the stored table back, and only when the same loan has one (background/books-handlers.js) - sent for every Edit, since this copy may be minutes old and a table pasted on the laptop since would show tableRows 0
      if (form.id) loan.id = form.id;
      run({ name: "booksLoanSet", payload: { loan }, confirm: "Save the " + clip(loan.lender, 60) + " loan from " + clip(start.value, 12) + " (balance $" + clip(loan.principal, 20) + ", account " + clip(loan.account, 20) + ")? The next daily pull splits its payments by it.", btn: saveL, ok: "Loan saved" }); // B-2573: asks first
    });
    lc.appendChild(saveL);
    host.appendChild(lc);
  }

  function redraw() { sig = ""; if (lastPayload) render(lastPayload); } // B-2547: the month picker changed what the COGS card lists
  function render(p) {
    lastPayload = p;
    const payload = obj(p), pages = obj(payload.pages), books = obj(payload.books);
    const rulesHost = $("booksRulesActionsHost");
    if (rulesHost) renderRules(rulesHost, payload);
    const host = $("bkmActionsHost");
    if (!host) return;
    const s = JSON.stringify([self.ShopperBooksMonth && self.ShopperBooksMonth.onlyMonth ? self.ShopperBooksMonth.onlyMonth() : "", books.monthsOpen, books.monthsClosed, pages.booksAsk, pages.booksAudit, books.cogsNoOrder, books.cogsNoOrderTotal, pages.booksAccountMap, pages.booksRebuild, accountsOf(pages), books.closeNotes, books.closeAsk, pageAsk, pressed, closePick]);
    if (s === sig && host.childNodes.length) return;
    if (editing(host)) return;
    sig = s;
    host.textContent = "";
    for (const c of [askCard(pages.booksAsk), auditCard(books, pages), closeCard(books), cogsCard(books, pages), entryCard(pages), mapCard(pages.booksAccountMap), rebuildCard(pages.booksRebuild), exportCard(books)]) if (c) host.appendChild(c);
  }

  self.ShopperBooksActions = Object.freeze({ render, redraw, focusClose, renderRules, saveRules, matchWords: MATCH_WORDS, askCard, auditCard, closeCard, cogsCard, entryCard, mapCard, rebuildCard, exportCard });
})();
