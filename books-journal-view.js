// remote/books-journal-view.js - B-2547 (phone Books parity, part 1): the Journal on the phone, and the posted one-off entries (with Void).
//   Journal: the picked month's lines (the month picker, remote/books-month-view.js), search, "Show voided", 50 lines a page. ONE page at a
//     time: the phone asks Main (booksJournalPage = the Books page's own SHOPPER_BOOKS_JOURNAL_GET; search = lib/journal-paging.js
//     journalSearchHit and paging = pageOf, run on Main) and draws what comes back - the lines are integer cents, nothing is worked out here.
//   Posted one-off entries: booksEntryList (= SHOPPER_BOOKS_ENTRY_GET). Void (booksEntryVoidPhone = SHOPPER_BOOKS_ENTRY_VOID, the desktop's own
//     Void) asks first, in the page, naming the entry; only a one-off entry ("Manual", not voided) has the button. Main refuses the rest.
// Draws into #bkmJournalHost; app.js calls render(payload).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const J = { month: "", open: false, q: "", showVoided: false, page: 1, res: null, busy: false, err: "", seq: 0 };
  const E = { res: null, busy: false, err: "", note: null };
  let data = null;
  let lastPayload = null;
  let timer = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function money(cents) {
    const c = Math.round(Number(cents) || 0);
    const abs = (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (c < 0 ? "-$" : "$") + abs;
  }
  function mlabel(m) {
    const x = /^(\d{4})-(\d{2})$/.exec(String(m || ""));
    return x ? MONTHS[Number(x[2]) - 1] + " " + x[1] : String(m || "");
  }
  const pickedMonth = () => (self.ShopperBooksMonth && data ? self.ShopperBooksMonth.effective(data).month : data ? data.month : "");
  const hostEl = () => $("bkmJournalHost");

  // ---- Journal ----
  async function loadPage(page) {
    const C = self.ShopperBooksCall;
    if (!C || !J.month) return;
    const seq = ++J.seq;
    J.busy = true;
    J.err = "";
    J.page = page;
    paint(true);
    const payload = { month: J.month, showVoided: !!J.showVoided, page: Math.max(1, page | 0) };
    if (J.q.trim()) payload.q = J.q.trim().slice(0, 80);
    const res = await C.call("booksJournalPage", payload);
    if (seq !== J.seq) return; // a newer ask (typing on) owns the screen
    J.busy = false;
    if (res.ok && res.result && res.result.ok !== false) { J.res = res.result; J.page = res.result.page || page; }
    else J.err = "Not read: " + (res.why || (res.result && res.result.error) || "no answer");
    paint(true);
  }
  function openJournal() { J.open = true; J.month = pickedMonth(); loadPage(1); }

  function lineRow(l, locked) {
    const li = el("li", "bkm-row bkm-jrow" + (l.voided ? " bkm-voided" : ""));
    li.dataset.entry = l.entryId;
    const top = el("div", "bkm-top");
    const side = l.debit ? ["Dr", l.debit] : ["Cr", l.credit];
    top.append(el("span", "bkm-amt", money(side[1]) + " " + side[0]), el("span", "bkm-date", l.date));
    if (l.voided) top.append(el("span", "bkm-month", "voided"));
    li.append(top, el("div", "bkm-what", l.account + (l.accountName ? " " + l.accountName : "")));
    if (l.memo) li.append(el("div", "bkm-why muted small", l.memo));
    const bits = [l.sourceTab, l.basis && l.basis !== l.sourceTab ? l.basis : "", l.entryId].filter(Boolean).join(" · ");
    if (bits) li.append(el("div", "bkm-src muted small", bits));
    if (l.sourceTab === "Manual" && !l.voided && !/#void:/.test(l.sourceLineId) && !locked) li.append(voidButton({ entryId: l.entryId, date: l.date, memo: l.memo, cents: side[1] }, () => { loadPage(J.page); readEntries(); }));
    return li;
  }

  function journalCard() {
    const c = el("section", "ops-card bkm-journal");
    c.id = "bkmJournalCard";
    c.append(el("h3", "", "Journal - " + mlabel(J.open ? J.month : pickedMonth())));
    if (!J.open) {
      c.append(el("p", "muted small bkm-intro", "Every line of the month, with search. It is read from the Books when you ask."));
      const go = el("button", "secondary-btn bkm-btn", "Show the Journal");
      go.type = "button";
      go.id = "bkmJournalOpen";
      go.addEventListener("click", openJournal);
      c.append(go);
      return c;
    }
    const bar = el("div", "bkm-jbar");
    const q = el("input", "ops-in bkm-jsearch");
    q.type = "search";
    q.id = "bkmJournalQ";
    q.placeholder = "Search memo, account, amount";
    q.setAttribute("aria-label", "Search the Journal");
    q.maxLength = 80;
    q.value = J.q;
    q.addEventListener("input", () => { J.q = q.value; clearTimeout(timer); timer = setTimeout(() => loadPage(1), 500); });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(timer); loadPage(1); } });
    const sv = el("label", "bkm-jvoided radio-label");
    const cb = el("input");
    cb.type = "checkbox";
    cb.id = "bkmJournalVoided";
    cb.checked = J.showVoided;
    cb.addEventListener("change", () => { J.showVoided = cb.checked; loadPage(1); });
    sv.append(cb, el("span", "", "Show voided"));
    bar.append(q, sv);
    c.append(bar);
    const r = J.res;
    const status = el("div", "bkm-jstatus muted small", J.busy ? "Reading..." : J.err ? J.err : r ? (r.locked ? mlabel(r.month) + " is closed - lines are locked. " : "") + r.label + (r.hiddenVoided && !J.showVoided ? " · " + r.hiddenVoided + " voided hidden" : "") + (r.truncated ? " · the Books lists the first " + r.totalLines + " only" : "") : "");
    status.setAttribute("role", "status");
    if (J.err) status.dataset.phase = "failed";
    c.append(status);
    if (r && r.rows && r.rows.length) {
      const ul = el("ul", "bkm-needs bkm-jlines");
      for (const l of r.rows) ul.append(lineRow(l, !!r.locked));
      c.append(ul);
    } else if (r && !J.busy && !J.err) c.append(el("p", "muted small", J.q.trim() ? "No lines match the search." : "No lines this month."));
    if (r && r.pages > 1) {
      const pg = el("div", "bkm-jpager");
      const prev = el("button", "secondary-btn bkm-btn", "Previous");
      prev.type = "button";
      prev.id = "bkmJournalPrev";
      prev.disabled = J.busy || r.page <= 1;
      prev.addEventListener("click", () => loadPage(r.page - 1));
      const next = el("button", "secondary-btn bkm-btn", "Next");
      next.type = "button";
      next.id = "bkmJournalNext";
      next.disabled = J.busy || r.page >= r.pages;
      next.addEventListener("click", () => loadPage(r.page + 1));
      pg.append(prev, el("span", "muted small bkm-jpage", "Page " + r.page + " of " + r.pages), next);
      c.append(pg);
    }
    return c;
  }

  // ---- Void ----
  function voidButton(e, after) {
    const b = el("button", "danger-btn bkm-btn bkm-void", "Void");
    b.type = "button";
    b.addEventListener("click", async () => {
      const A = self.ShopperOpsAct;
      if (!A) return;
      const out = await A.run({
        name: "booksEntryVoidPhone", payload: { entryId: e.entryId }, btn: b, ok: "Voided " + e.entryId, fail: "Not voided",
        confirm: "Void the one-off entry " + e.entryId + " (" + (e.date || "") + " · " + money(e.cents) + (e.memo ? " · " + e.memo.slice(0, 60) : "") + ")? A reversing entry is booked - this cannot be taken back.",
      });
      if (out && out.cancelled) return;
      if (out && out.ok) {
        const res = out.result || {};
        E.note = { ok: true, text: "Voided " + e.entryId + " - the reversing entry " + (res.voidEntryId || "") + " is dated " + (res.postedOn || "today") + "." + (res.bankLineId ? " Its bank line is unbooked again." : "") };
      } else if (out && !out.busy) {
        E.note = { ok: false, text: "Not voided: " + String((out.row && out.row.result && (out.row.result.error || out.row.result.reason)) || (out.row && out.row.reason) || out.status || "no answer").slice(0, 200) };
      }
      paint(true);
      if (out && out.ok && typeof after === "function") after();
    });
    return b;
  }

  // ---- Posted one-off entries ----
  async function readEntries() {
    const C = self.ShopperBooksCall;
    if (!C) return;
    E.busy = true;
    E.err = "";
    paint(true);
    const res = await C.call("booksEntryList", {});
    E.busy = false;
    if (res.ok && res.result && res.result.ok !== false) E.res = res.result;
    else E.err = "Not read: " + (res.why || (res.result && res.result.error) || "no answer");
    paint(true);
  }
  function entriesCard() {
    const c = el("section", "ops-card bkm-entries");
    c.id = "bkmEntriesCard";
    c.append(el("h3", "", "Posted one-off entries" + (E.res ? " (" + E.res.total + ")" : "")));
    const go = el("button", "secondary-btn bkm-btn", E.res ? "Read again" : "Show the list");
    go.type = "button";
    go.id = "bkmEntriesRead";
    go.disabled = E.busy;
    go.addEventListener("click", readEntries);
    c.append(go);
    if (E.busy || E.err) { const s = el("div", "bkm-jstatus muted small", E.busy ? "Reading..." : E.err); s.setAttribute("role", "status"); if (E.err) s.dataset.phase = "failed"; c.append(s); }
    if (E.note) { const n = el("div", "bkm-note bkm-note-" + (E.note.ok ? "done" : "failed"), E.note.text); n.setAttribute("role", "status"); c.append(n); }
    const list = E.res ? E.res.entries : [];
    if (E.res && !list.length) c.append(el("p", "muted small", "No one-off entries posted yet."));
    const ul = el("ul", "bkm-needs bkm-elist");
    for (const e of list) {
      const li = el("li", "bkm-row" + (e.voided ? " bkm-voided" : ""));
      li.dataset.entry = e.entryId;
      const top = el("div", "bkm-top");
      top.append(el("span", "bkm-amt", money(e.totalCents)), el("span", "bkm-date", e.date));
      li.append(top, el("div", "bkm-what", e.memo || e.entryId));
      li.append(el("div", "bkm-src muted small", e.entryId + ": " + e.lines.map((l) => (l.debit ? "Dr " : "Cr ") + l.account + (l.name ? " " + l.name : "") + " " + money(l.debit || l.credit)).join(" · ") + (e.bankLineId ? " · books bank line " + e.bankLineId : "")));
      if (e.voided) li.append(el("div", "muted small", "voided " + e.voidDate + " (" + e.voidEntryId + ")"));
      else li.append(voidButton({ entryId: e.entryId, date: e.date, memo: e.memo, cents: e.totalCents }, () => { readEntries(); if (J.open) loadPage(J.page); }));
      ul.append(li);
    }
    if (list.length) c.append(ul);
    if (E.res && E.res.total > list.length) c.append(el("p", "muted small", "Showing the newest " + list.length + " of " + E.res.total + "."));
    return c;
  }

  let sig = "";
  function paint(force) {
    const host = hostEl();
    if (!host) return;
    if (!force && host.contains(document.activeElement) && document.activeElement.tagName === "INPUT" && host.childNodes.length) return;
    const typing = host.contains(document.activeElement) && document.activeElement.id === "bkmJournalQ";
    const had = typing ? document.activeElement.selectionStart : null;
    host.textContent = "";
    host.append(journalCard(), entriesCard());
    if (typing) { const q = $("bkmJournalQ"); if (q) { q.focus(); try { q.setSelectionRange(had, had); } catch (e) { /* fine */ } } }
  }
  function render(p) {
    lastPayload = p;
    const b = p && p.books && typeof p.books === "object" ? p.books : null;
    data = b && b.workbook ? b : null;
    const host = hostEl();
    if (!host) return;
    if (!data) { host.textContent = ""; sig = ""; return; }
    const m = pickedMonth();
    // another month picked: the open Journal follows it (page 1), the closed one just renames itself
    if (J.open && J.month !== m && !J.busy) { J.month = m; J.q = ""; loadPage(1); return; }
    const s = JSON.stringify([m, J.open]);
    if (s === sig && host.childNodes.length) return;
    sig = s;
    paint(false);
  }
  self.ShopperBooksJournal = Object.freeze({ render, redraw() { sig = ""; if (lastPayload) render(lastPayload); } });
})();
