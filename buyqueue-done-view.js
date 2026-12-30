// remote/buyqueue-done-view.js - B-3074: a finished Buy Queue line on the phone, as a card (V2). Classic script, before app.js.
// Markup only: the words, numbers and buttons are the ones remote/app.js renderLines already has. A tap opens the details and the
// buttons; which lines are open is the V2 view's openRows set, so it outlives a redraw. remote/buy-shots-view.js puts the line's
// picture in .bqd-pic and its age in .bqd-age.
(function (root) {
  "use strict";
  const STORES = { walmart: "Walmart", samsclub: "Sam's Club", target: "Target", walgreens: "Walgreens", homedepot: "Home Depot", petsmart: "PetSmart", amazon: "Amazon" };
  const TONES = { success: "good", partial: "partial", outOfStock: "oos", failed: "bad", needsYou: "partial" };
  const usd = (n) => "$" + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  // o: { outcome, label, actions, syncHtml, error, stopReason, recording, openRows, sourceWord }
  function arrange(row, line, o) {
    const id = row.getAttribute("data-line-id") || "";
    row.classList.add("bqd", "bqd-" + (TONES[o.outcome] || "quiet"));
    const parts = String(o.label || "").split(" - ");
    const word = parts.shift();
    const bought = Number(line.boughtQty) || 0;
    const qty = Number(line.qty) || 0;
    const store = STORES[line.retailer] || line.retailer || "";

    const top = el("div", "bqd-top");
    const st = el("span", "bqd-st", [store, line.prepCenter ? "Prep center" : ""].filter(Boolean).join(" · "));
    if (line.vacChip) st.append(" ", el("span", "vac-chip", line.vacChip));
    top.append(st, el("span", "bqd-oc", word), el("span", "bqd-pic"));

    const tap = el("button", "bqd-tap");
    tap.type = "button";
    tap.append(el("span", "l-title", line.title || line.asin));

    const low = el("div", "bqd-low");
    const money = el("span", "bqd-money" + (Number(line.spentDollars) ? "" : " is-zero"));
    money.append(el("b", "bqd-usd", usd(line.spentDollars)), " ", el("span", "bqd-spent", "spent"));
    const meter = el("div", "bqd-m");
    const bar = el("div", "bqd-bar");
    const fill = el("i");
    fill.style.width = (qty > 0 ? Math.max(0, Math.min(100, (bought / qty) * 100)) : 0) + "%";
    bar.append(fill);
    meter.append(bar, el("span", "bqd-un" + (bought ? "" : " is-zero"), bought + "/" + qty + " units"));
    low.append(money, meter);

    const shown = [top, tap, low];
    for (const [cls, text] of [["bqd-why", cap(parts.join(" - "))], ["bqd-why", o.recording], ["bqd-why", line.setForm && line.setForm.waiting], ["bqd-why", o.stopReason], ["l-error", o.error]]) {
      if (text) shown.push(el("div", cls, text));
    }
    if (o.syncHtml) {
      const s = el("div", "bqd-sync");
      s.innerHTML = o.syncHtml; // app.js syncHtml: every value in it is escaped there
      shown.push(s);
    }
    // a failed Ordered update's retry stays beside its warning, no tap needed
    const retries = [...o.actions.querySelectorAll(".l-sync-retry")];
    if (retries.length) {
      const fix = el("div", "l-actions bqd-fix");
      fix.append(...retries);
      shown.push(fix);
    }
    row.prepend(...shown);

    const det = el("dl", "bqd-det");
    const fact = (name, value) => { if (value) det.append(el("dt", "", name), el("dd", "", value)); };
    fact("ASIN", line.asin);
    fact("Pack", line.multipackSize);
    fact("Order", line.orderNumber);
    fact("Sheet row", line.sheetRow);
    const ageName = el("dt", "", "Picture"), age = el("dd", "bqd-age");
    ageName.hidden = age.hidden = true;
    det.append(ageName, age);
    if (line.sourceUrl) {
      const a = el("a", "l-src", "Open at " + (store || "the store"));
      a.href = line.sourceUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      const dd = el("dd");
      dd.append(a);
      det.append(el("dt", "", "Source"), dd);
    }
    row.append(det);
    if (o.actions.children.length) row.append(o.actions);

    const open = () => !!(o.openRows && o.openRows.has(id));
    const paint = () => { row.classList.toggle("is-open", open()); tap.setAttribute("aria-expanded", String(open())); };
    row.addEventListener("click", (e) => {
      const t = e.target;
      if (!o.openRows || !t || !t.closest || t.closest("a, input, select, textarea, label, .bought-form")) return;
      const b = t.closest("button");
      if (b && b !== tap) return; // the picture and the line's buttons do their own thing
      if (o.openRows.has(id)) o.openRows.delete(id); else o.openRows.add(id);
      paint();
    });
    paint();
  }

  root.ShopperBuyQueueDone = Object.freeze({ arrange });
})(self);
