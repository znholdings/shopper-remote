// remote/title-links.js - B-2522: tap a product's title on the phone and its amazon.com/dp/<ASIN> listing opens.
// Phone parity with the laptop's lib/asin-links.js (B-702). One delegated click handler; each renderer only marks its
// title with the product's ASIN (data-asin) through ShopperTitleLinks.mark(). Only the title text links: the Receive /
// EXP / Claude chips beside it are separate elements with their own taps.
// Capture phase on purpose: the title may sit inside a row whose own tap toggles a panel (Products fold row, the
// arrival row's details), and a title tap must open Amazon and nothing else.
(function (root) {
  "use strict";
  const AMAZON_DP = "https://www.amazon.com/dp/";
  // Same 10-character check as lib/asin-links.js amazonUrlFor.
  function urlFor(asin) {
    const a = String(asin || "").trim().toUpperCase();
    return /^[0-9A-Z]{10}$/.test(a) ? AMAZON_DP + a : null;
  }
  // The element that was tapped, if it is a marked title: .inv-title / .inv-title-text with its own data-asin, or [data-asin-title].
  function titleOf(target) {
    if (!target || !target.closest) return null;
    return target.closest(".inv-title[data-asin], .inv-title-text[data-asin], [data-asin-title]");
  }
  function onClick(e) {
    const el = titleOf(e.target);
    if (!el) return;
    const url = urlFor(el.dataset.asinTitle || el.dataset.asin);
    if (!url) return; // no valid ASIN: no link, and the tap goes on to whatever it did before
    e.stopPropagation();
    e.preventDefault();
    root.open(url, "_blank", "noopener");
  }
  // Mark a title element with its product's ASIN. A bad ASIN leaves it unmarked (plain text).
  function mark(el, asin) {
    if (el && urlFor(asin)) {
      el.dataset.asin = String(asin).trim().toUpperCase();
      el.classList.add("inv-title-link");
    }
    return el;
  }
  root.document.addEventListener("click", onClick, true);
  root.ShopperTitleLinks = Object.freeze({ urlFor, mark, titleOf });
})(self);
