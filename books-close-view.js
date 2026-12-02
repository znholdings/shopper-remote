// remote/books-close-view.js - B-2547 (phone Books parity, part 1): the Close tab's extras on the phone.
//   - "Check again": booksReconcileCheck = the Close page's reconcile with write:false (nothing is saved), answered by the same handler
//     (SHOPPER_BOOKS_RECONCILE). Shows the readiness / blocker line (books/close.js renderHead's own words, built on Main) and the per-account
//     reconciliation table (Books, bank at month end, difference, tied / explained / off, note).
//   - "Closes by itself" and "Audit before every close" switches. The desktop writes two stored settings (books/close-auto.js); the phone
//     writes the same two shared settings the Settings tab does (ShopperSettingsView.writeValue - the shared row, both computers take it
//     within a minute). The words under them are books/close-auto-view.js's statusText / nextDueText, built on Main (books.switches).
//   - B-2548c: "Coming up" (read-only): the owner-draws line, then tax dates / 1099 (books.comingUp, books.ownerDraw - built on Main from the Books glance).
// Draws into #bkmCloseHost; app.js calls render(payload).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const AUTO_KEY = "shopperBooksAutoCloseOn";
  const AUDIT_KEY = "shopperBooksAuditBeforeClose";
  const S = { month: "", busy: false, res: null, err: "", sw: {}, swNote: {}, swBusy: "" };
  let data = null;
  let lastPayload = null;
  let sig = "";

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function money(cents) {
    if (cents == null) return "not known";
    const c = Math.round(Number(cents) || 0);
    const abs = (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (c < 0 ? "-$" : "$") + abs;
  }
  function mlabel(m) {
    const x = /^(\d{4})-(\d{2})$/.exec(String(m || ""));
    return x ? MONTHS[Number(x[2]) - 1] + " " + x[1] : String(m || "");
  }
  const monthsOf = (b) => [...new Set([].concat(b.monthsClosed || [], b.monthsOpen || []).filter(Boolean))].sort().reverse();
  function defaultMonth(b) {
    const list = monthsOf(b);
    const open = (b.monthsOpen || []).slice().sort().reverse();
    const prev = list.find((m) => m < (b.month || "9999")) || "";
    return open.includes(prev) ? prev : open[0] || list[0] || "";
  }

  async function check() {
    const C = self.ShopperBooksCall;
    if (!C || S.busy || !S.month) return;
    S.busy = true;
    S.err = "";
    const asked = S.month;
    paint();
    const res = await C.call("booksReconcileCheck", { month: asked });
    S.busy = false;
    if (res.ok && res.result && res.result.ok !== false) S.res = res.result;
    else { S.res = null; S.err = "Not checked: " + (res.why || (res.result && res.result.error) || "no answer"); }
    paint();
  }

  function table(r) {
    const box = el("div", "bkm-recon");
    for (const row of r.rows) {
      const li = el("div", "bkm-recon-row");
      li.dataset.code = row.code;
      li.dataset.status = row.status;
      const head = el("div", "bkm-top");
      head.append(el("span", "bkm-what", row.name + (row.name !== row.code ? " (" + row.code + ")" : "")), el("span", "s-pill bkm-recon-pill bkm-pill-" + row.status, row.status));
      li.append(head);
      const nums = el("div", "bkm-recon-nums muted small");
      for (const [l, v] of [["Books", row.book], ["Bank at month end", row.statement], ["Difference", row.diff]]) {
        const it = el("span", "bkm-recon-num");
        it.append(el("span", "", l + " "), el("b", "", money(v)));
        nums.append(it);
      }
      li.append(nums);
      if (row.note) li.append(el("div", "bkm-why muted small", row.note));
      box.append(li);
    }
    return box;
  }

  function checkCard() {
    const c = el("section", "ops-card bkm-checkcard");
    c.id = "bkmCheckCard";
    c.append(el("h3", "", "Close - check a month"));
    const row = el("div", "bkm-pick");
    const sel = el("select", "bkm-select");
    sel.id = "bkmCheckMonth";
    sel.setAttribute("aria-label", "Month to check");
    for (const m of monthsOf(data)) { const o = el("option", "", mlabel(m) + ((data.monthsClosed || []).includes(m) ? " (closed)" : "")); o.value = m; sel.append(o); }
    sel.value = S.month;
    sel.disabled = S.busy;
    sel.addEventListener("change", () => { S.month = sel.value; S.res = null; S.err = ""; paint(); });
    const go = el("button", "primary-btn bkm-book", S.busy ? "Checking..." : "Check again");
    go.type = "button";
    go.id = "bkmCheckGo";
    go.disabled = S.busy || !S.month;
    go.addEventListener("click", check);
    row.append(sel, go);
    c.append(row);
    c.append(el("p", "muted small bkm-intro", "Reads the bank and the Books again. Nothing is saved or closed - closing stays on the laptop's Close tab."));
    if (S.err) { const e = el("div", "bkm-note bkm-note-failed", S.err); e.setAttribute("role", "status"); c.append(e); }
    const r = S.res;
    if (r && r.month === S.month) {
      const line = el("div", "bkm-ready bkm-ready-" + (r.ready ? "good" : "warn"), mlabel(r.month) + (r.closed ? " is " : r.hashWarning ? ": " : " is open. ") + r.line);
      line.id = "bkmReadyLine";
      line.setAttribute("role", "status");
      c.append(line);
      if (r.rows.length) c.append(table(r));
      else c.append(el("p", "muted small", "No accounts to reconcile for this month."));
    }
    return c;
  }

  // ---- the two switches ----
  const swValue = (key) => (key in S.sw ? S.sw[key] : key === AUTO_KEY ? !data.switches || data.switches.autoOn !== false : !data.switches || data.switches.auditBefore !== false);
  async function setSwitch(key, val) {
    const V = self.ShopperSettingsView;
    if (!V || !V.writeValue || S.swBusy) return;
    S.swBusy = key;
    S.sw[key] = val;
    S.swNote[key] = { text: "Saving...", bad: false };
    paint();
    let ok = false;
    try { ok = await V.writeValue(key, val); } catch (e) { ok = false; }
    S.swBusy = "";
    if (ok) S.swNote[key] = { text: "Saved - both computers take it within a minute.", bad: false };
    else { delete S.sw[key]; S.swNote[key] = { text: "Not saved - the shared settings could not be written (open Shopper on a computer first).", bad: true }; }
    paint();
  }
  function switchRow(key, label, hint) {
    const row = el("div", "bkm-switch");
    const lab = el("label", "bkm-switch-lab");
    const cb = el("input", "stg-switch");
    cb.type = "checkbox";
    cb.setAttribute("role", "switch");
    cb.id = key === AUTO_KEY ? "bkmAutoOn" : "bkmAuditBefore";
    cb.checked = swValue(key);
    cb.setAttribute("aria-checked", cb.checked ? "true" : "false");
    cb.disabled = !!S.swBusy;
    cb.addEventListener("change", () => setSwitch(key, cb.checked));
    lab.append(cb, el("span", "bkm-switch-text", label));
    row.append(lab, el("div", "muted small bkm-switch-hint", hint));
    const n = S.swNote[key];
    if (n) { const x = el("div", "bkm-note bkm-note-" + (n.bad ? "failed" : "done"), n.text); x.setAttribute("role", "status"); row.append(x); }
    return row;
  }
  function switchCard() {
    const c = el("section", "ops-card bkm-switches");
    c.id = "bkmSwitchCard";
    c.append(el("h3", "", "Closes by itself"));
    const sw = data.switches && typeof data.switches === "object" ? data.switches : {};
    if (sw.status) c.append(el("p", "muted small bkm-intro", sw.status));
    if (sw.next) c.append(el("p", "muted small", sw.next));
    c.append(switchRow(AUTO_KEY, "Close months by themselves", "A month closes on its own once every account is tied and the audit is clean."));
    c.append(switchRow(AUDIT_KEY, "Three-model audit before every close", "The audit runs first; a close with findings asks \"Close anyway?\"."));
    return c;
  }

  // ---- B-2548c: Coming up (read-only) - the owner-draws line, then the Close tab's list; both are worked out on Main (lib/book-coming-up.js, lib/owner-draw-line.js) ----
  function comingUpCard() {
    const c = el("section", "ops-card bkm-comingup");
    c.id = "bkmComingUpCard";
    c.append(el("h3", "", "Coming up"));
    if (data.ownerDraw) c.append(el("p", "bkm-owner-draw", String(data.ownerDraw).slice(0, 300)));
    const list = Array.isArray(data.comingUp) ? data.comingUp.slice(0, 10) : [];
    if (list.length) {
      const ul = el("ul", "bkm-next");
      for (const t of list) ul.append(el("li", "", String(t).slice(0, 300)));
      c.append(ul);
    } else c.append(el("p", "muted small bkm-next-empty", "No tax date in the next 30 days."));
    return c;
  }

  function paint() {
    const host = $("bkmCloseHost");
    if (!host) return;
    host.textContent = "";
    if (!data) return;
    host.append(checkCard(), comingUpCard(), switchCard());
  }
  function render(p) {
    lastPayload = p;
    const b = p && p.books && typeof p.books === "object" ? p.books : null;
    data = b && b.workbook ? b : null;
    const host = $("bkmCloseHost");
    if (!host) return;
    if (!data) { host.textContent = ""; sig = ""; return; }
    if (!S.month || !monthsOf(data).includes(S.month)) S.month = defaultMonth(data);
    // the stored switch value caught up with what was tapped: drop the override
    for (const k of Object.keys(S.sw)) { const real = k === AUTO_KEY ? !data.switches || data.switches.autoOn !== false : !data.switches || data.switches.auditBefore !== false; if (real === S.sw[k] && !S.swBusy) delete S.sw[k]; }
    const s = JSON.stringify([data.monthsOpen, data.monthsClosed, data.switches, data.month, data.comingUp, data.ownerDraw]);
    if (s === sig && host.childNodes.length) return;
    if (host.contains(document.activeElement) && document.activeElement.tagName === "SELECT" && host.childNodes.length) return;
    sig = s;
    paint();
  }
  self.ShopperBooksClose = Object.freeze({ render });
})();
