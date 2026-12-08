// remote/books-month-view.js - B-2547 (phone Books parity, part 1): the month picker and what depends on it.
//   - Month picker (#bkmMonthBar): P&L tiles, Cash and cards, Debits / credits and Journal lines read the PICKED month. The current month is
//     the published `books` row (nothing sent); another month asks Main (booksMonth = the Books page's own Journal read for that month,
//     answered by the same handler, thinned on Main - lib/books-phone-month.js) and waits for the answer like the pick flow.
//   - "Only <month>" switch: Needs you and COGS - no order found list just that month's lines (off = every month, as on the laptop).
//   - Waiting on Gusto (books.view.gusto, every month's, not counted) and "Booked by Claude - glance" (the picked month's lines Claude
//     booked); a change = booksLineSet with remember:true, as books/books-auto.js changeClaudeLine does.
// Draws into #bkmMonthBar and #bkmMonthHost; remote/books-view.js reads effective() / onlyMonth(); app.js calls render(payload).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const S = { picked: "", cache: {}, fetching: "", err: "", only: false, notes: {}, sending: "", sig: "" };
  let data = null;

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
  const monthsOf = (b) => [...new Set([].concat(b.monthsClosed || [], b.monthsOpen || [], b.month || []).filter(Boolean))].sort().reverse();

  // What the tiles show: { month, other, loading, error, pl, cash, view }. A month not read yet has no figures (null), never zeros.
  function effective(b) {
    const cur = b && b.month ? b.month : "";
    const month = S.picked && S.picked !== cur ? S.picked : cur;
    if (!b || month === cur) return { month: cur, other: false, loading: false, error: "", pl: b ? b.pl : null, cash: b ? b.cash : [], view: b ? b.view : null };
    const c = S.cache[month];
    return { month, other: true, loading: S.fetching === month, error: S.err, pl: c ? c.pl : null, cash: c ? c.cash : null, view: c ? c.view : null };
  }
  function onlyMonth() { return S.only && data && data.month ? effective(data).month : ""; }

  function redrawAll() {
    S.sig = "";
    if (self.ShopperBooksView && self.ShopperBooksView.redraw) self.ShopperBooksView.redraw();
    if (self.ShopperBooksActions && self.ShopperBooksActions.redraw) self.ShopperBooksActions.redraw();
    render(lastPayload);
  }
  let lastPayload = null;

  async function fetchMonth(month) {
    const C = self.ShopperBooksCall;
    if (!C || S.fetching === month) return;
    S.fetching = month;
    S.err = "";
    redrawAll();
    const res = await C.call("booksMonth", { month });
    if (S.fetching === month) S.fetching = "";
    if (res.ok && res.result && res.result.ok !== false) S.cache[month] = { ...res.result, dataAt: Number(data && data.at) || 0 };
    else S.err = "Could not read " + mlabel(month) + ": " + (res.why || (res.result && res.result.error) || "no answer");
    redrawAll();
  }
  function pick(month) {
    S.picked = month && data && month !== data.month ? month : "";
    S.err = "";
    if (S.picked) { const c = S.cache[S.picked]; if (!c || c.dataAt !== (Number(data.at) || 0)) fetchMonth(S.picked); }
    redrawAll();
  }

  function drawBar(b) {
    const host = $("bkmMonthBar");
    if (!host) return;
    const eff = effective(b);
    const key = JSON.stringify(["bar", monthsOf(b), eff.month, eff.loading, eff.error, S.only, (b.needs || []).length, eff.other ? (S.cache[eff.month] || {}).needsInMonth : null]);
    if (host.dataset.key === key && host.childNodes.length) return;
    if (host.contains(document.activeElement) && document.activeElement.tagName === "SELECT" && host.childNodes.length) return; // not under a finger
    host.dataset.key = key;
    host.textContent = "";
    const label = el("label", "bkm-month-pick");
    label.append(el("span", "bkm-month-lab", "Month"));
    const sel = el("select", "bkm-select bkm-month-sel");
    sel.id = "bkmMonthSel";
    sel.setAttribute("aria-label", "Month to show");
    for (const m of monthsOf(b)) { const o = el("option", "", mlabel(m) + (m === b.month ? " (this month)" : "")); o.value = m; sel.append(o); }
    sel.value = eff.month;
    sel.addEventListener("change", () => pick(sel.value));
    label.append(sel);
    host.append(label);
    const inMonth = eff.other ? (S.cache[eff.month] ? Number(S.cache[eff.month].needsInMonth) || 0 : null) : (b.needs || []).filter((r) => r.month === eff.month).length;
    let line = "";
    if (eff.loading) line = "Reading " + mlabel(eff.month) + " from the Books...";
    else if (eff.error) line = eff.error;
    else if (inMonth != null) line = inMonth + " Needs-you line" + (inMonth === 1 ? "" : "s") + " in " + mlabel(eff.month) + ".";
    const note = el("div", "bkm-month-note muted small", line);
    note.setAttribute("role", "status");
    if (eff.error) note.dataset.phase = "failed";
    host.append(note);
    const only = el("label", "bkm-month-only radio-label");
    const cb = el("input");
    cb.type = "checkbox";
    cb.id = "bkmMonthOnly";
    cb.checked = S.only;
    cb.addEventListener("change", () => { S.only = cb.checked; redrawAll(); });
    only.append(cb, el("span", "", "Only " + mlabel(eff.month) + " in Needs you and COGS"));
    host.append(only);
  }

  // ---- the two new tiles (books-view.js appends them after the P&L tile) ----
  function tiles(b) {
    const eff = effective(b);
    const v = eff.view;
    if (!v) return [{ id: "balance", label: "Debits / credits", value: "-", sub: eff.loading ? "reading " + mlabel(eff.month) + "..." : "" }, { id: "lines", label: "Journal lines", value: "-", sub: "" }];
    const bal = v.debit === v.credit;
    return [
      { id: "balance", label: "Debits / credits", value: bal ? "Balanced" : "OFF", cls: bal ? "bk-ok" : "bk-bad", sub: money(v.debit) + " each side" + (v.off ? " - the books are off by " + money(Math.abs(v.off)) : "") },
      { id: "lines", label: "Journal lines", value: String(v.lines || 0), sub: (v.entries || 0) + " entries" },
    ];
  }

  // ---- Waiting on Gusto ----
  function gustoCard(b) {
    const v = b.view;
    const list = v && Array.isArray(v.gusto) ? v.gusto : [];
    if (!list.length) return null;
    const c = el("section", "ops-card bkm-gusto");
    c.id = "bkmGustoCard";
    c.append(el("h3", "", "Waiting on Gusto (" + (v.gustoTotal || list.length) + ")"));
    c.append(el("p", "muted small bkm-intro", "Not questions and not counted - 2200 is already right. Each books itself when its payroll arrives."));
    const ul = el("ul", "bkm-needs");
    for (const w of list) {
      const li = el("li", "bkm-row");
      li.dataset.kind = "gusto-wait";
      const top = el("div", "bkm-top");
      top.append(el("span", "bkm-amt " + (w.cents < 0 ? "bkm-out" : "bkm-in"), money(w.cents)), el("span", "bkm-date", w.date));
      if (w.month && w.month !== b.month) top.append(el("span", "bkm-month", mlabel(w.month)));
      li.append(top, el("div", "bkm-what", w.text + " (" + (w.account || "2200") + ")" + (w.days != null ? " - " + w.days + " day" + (w.days === 1 ? "" : "s") + " so far" : "")));
      ul.append(li);
    }
    c.append(ul);
    if ((v.gustoTotal || 0) > list.length) c.append(el("p", "muted small", "Showing " + list.length + " of " + v.gustoTotal + "."));
    return c;
  }

  // ---- Booked by Claude - glance ----
  const picked = {};
  function glanceNote(line) { const n = S.notes[line.entryId]; return n && Date.now() - n.at < 3 * 60 * 1000 ? n : null; }
  // B-2652 (Zach 12/07, answer A): the same words as the laptop (books/books-pick-note.js movedWords / otherRuleWords).
  function rememberWords(r, code) {
    const k = Number(r.otherRule) || 0, mv = Number(r.moved) || 0;
    return (k > 0 ? ", " + k + " by another rule" : "") + (mv > 0 ? "; " + mv + " earlier line" + (mv === 1 ? "" : "s") + " moved to " + code + " too - pick any back if it was different" : "");
  }
  async function changeLine(line, code, eff) {
    const C = self.ShopperBooksCall;
    if (!C || S.sending) return;
    S.sending = line.entryId;
    S.notes[line.entryId] = { phase: "sending", text: "Moving it to " + code + "...", at: Date.now() };
    redrawAll();
    const res = await C.call("booksLineSet", { lineId: line.lineId, entryId: line.entryId, sourceTab: "Bank Lines", month: eff.month, account: code, remember: true });
    S.sending = "";
    if (res.ok) {
      const r = res.result && res.result.remembered;
      const said = r && r.ruleId ? " Remembered: always book \"" + r.key + "\" to " + code + " - " + (r.applied || 0) + " more line(s) re-booked" + rememberWords(r, code) + "." + (r.warning ? " Note: " + r.warning + "." : "")
        : r && (r.skipped || r.error) ? " Not remembered: " + String(r.skipped || r.error).replace(/^not remembered:\s*/i, "") + "." : "";
      S.notes[line.entryId] = { phase: "done", text: "Moved to " + code + "." + said, at: Date.now() };
      delete picked[line.entryId];
      delete S.cache[eff.month];
    } else S.notes[line.entryId] = { phase: "failed", text: "Not changed: " + res.why, at: Date.now() };
    redrawAll();
  }
  function glanceCard(b, eff) {
    const v = eff.view;
    const list = v && Array.isArray(v.claude) ? v.claude : [];
    if (!list.length) return null;
    const locked = !!v.locked;
    const c = el("section", "ops-card bkm-glance");
    c.id = "bkmGlanceCard";
    c.append(el("h3", "", "Booked by Claude - glance (" + (v.claudeTotal || list.length) + " in " + mlabel(eff.month) + ")"));
    c.append(el("p", "muted small bkm-intro", locked ? mlabel(eff.month) + " is closed - these lines are locked." : "Lines Claude booked when it was 85% sure. Changing one moves it and remembers the merchant."));
    const ul = el("ul", "bkm-needs");
    for (const l of list) {
      const li = el("li", "bkm-row");
      li.dataset.entry = l.entryId;
      const top = el("div", "bkm-top");
      top.append(el("span", "bkm-amt " + (l.cents < 0 ? "bkm-out" : "bkm-in"), money(l.cents)), el("span", "bkm-date", l.date));
      li.append(top, el("div", "bkm-what", l.text));
      const box = el("div", "bkm-pick");
      const sel = el("select", "bkm-select");
      sel.setAttribute("aria-label", "Account for " + l.text);
      for (const a of b.accounts || []) { const o = el("option", "", a[0] + " " + a[1]); o.value = String(a[0]); sel.append(o); }
      if (![...sel.options].some((o) => o.value === l.account)) { const o = el("option", "", l.account + " (as booked)"); o.value = l.account; sel.append(o); }
      sel.value = picked[l.entryId] || l.account;
      sel.disabled = locked || !!S.sending;
      const go = el("button", "primary-btn bkm-book", "Change it");
      go.type = "button";
      go.disabled = locked || !!S.sending || sel.value === l.account;
      sel.addEventListener("change", () => { picked[l.entryId] = sel.value; go.disabled = sel.value === l.account || !!S.sending; });
      go.addEventListener("click", () => { if (sel.value !== l.account) changeLine(l, sel.value, eff); });
      box.append(sel, go);
      li.append(box);
      const n = glanceNote(l);
      if (n) li.append(el("div", "bkm-note bkm-note-" + n.phase, n.text));
      ul.append(li);
    }
    c.append(ul);
    if ((v.claudeTotal || 0) > list.length) c.append(el("p", "muted small", "Showing " + list.length + " of " + v.claudeTotal + "."));
    return c;
  }

  function render(p) {
    lastPayload = p;
    const b = p && p.books && typeof p.books === "object" ? p.books : null;
    data = b && b.workbook ? b : null;
    const bar = $("bkmMonthBar");
    const host = $("bkmMonthHost");
    if (!data) { if (bar) bar.textContent = ""; if (bar) bar.dataset.key = ""; if (host) host.textContent = ""; S.sig = ""; return; }
    // a newer read of the Books: another month's copy is read again (once per read), the current month is the row itself
    if (S.picked && S.picked !== data.month) { const c = S.cache[S.picked]; if (S.picked && !S.fetching && (!c || c.dataAt !== (Number(data.at) || 0)) && !S.err) fetchMonth(S.picked); }
    if (S.picked === data.month) S.picked = "";
    drawBar(data);
    if (!host) return;
    const eff = effective(data);
    const sig = JSON.stringify([data.at, data.view, eff.month, eff.view, S.sending, Object.keys(S.notes).map((k) => S.notes[k].text), data.accounts && data.accounts.length]);
    if (sig === S.sig && host.childNodes.length) return;
    if (host.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) && host.childNodes.length) return;
    S.sig = sig;
    host.textContent = "";
    for (const c of [gustoCard(data), glanceCard(data, eff)]) if (c) host.append(c);
  }

  self.ShopperBooksMonth = Object.freeze({ render, effective, onlyMonth, tiles, pick, mlabel });
})();
