// remote/offline-words.js - B-2718: what the phone says when the Main computer has gone quiet, and which OTHER computer takes a
// read-only phone command instead. Classic script (index.html loads it before app.js). Pure: no DOM, no network.
// Names the Main by its own name and says since when ("Optiplex hasn't checked in since Wed 4:01 AM CT - nothing was sent.").
// FAILOVER_PHONE_COMMANDS is a copy of lib/job-failover.js (the PWA cannot import ../lib); test/v20261-b2718-offline-words.test.mjs pins the match.
(function (root) {
  "use strict";
  const FAILOVER_PHONE_COMMANDS = Object.freeze(["receiveTallySet", "houseExpirySet", "packOfSet", "listingSizeSet", "refreshAll", "dismissCheck", "dailyAction", "dashNotifAction", "investigationDismiss", "cashFlowPull", "booksPullNow", "disbursementReadNow", "autoPayoutNow", "autoPayoutSignInTest"]);
  // (kept for reference) the payout commands; a Payout copy is still never a phone target.
  const PAYOUT_COMMANDS = Object.freeze(["autoPayoutNow", "autoPayoutSignInTest"]);
  const STALE_MS = 10 * 60 * 1000;

  function whenCT(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    return new Date(t).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", hour: "numeric", minute: "2-digit" }) + " CT";
  }
  // tail: the site's own ending, e.g. "nothing was sent."
  function offlineWords(name, lastIso, tail) {
    const who = String(name || "").trim() || "The main computer";
    const when = whenCT(lastIso);
    return who + " hasn't checked in" + (when ? " since " + when : "") + " - " + (tail || "nothing was sent.");
  }
  // rows: registry values [{ id, name, role, payout, seenAt }] -> the id of a fresh computer other than the Main that may take `cmd`, or "".
  function failoverTarget(rows, cmd, mainId, now, staleMs) {
    if (!FAILOVER_PHONE_COMMANDS.includes(cmd)) return "";
    const limit = Number(staleMs) > 0 ? Number(staleMs) : STALE_MS;
    let pick = null;
    for (const v of Array.isArray(rows) ? rows : []) {
      if (!v || !v.id || String(v.id) === String(mainId || "")) continue;
      if (!(now - (Number(v.seenAt) || 0) <= limit)) continue;
      // a Payout copy answers no phone command (it gets payout work only through the shared hand-over): never a target
      if (v.payout === true) continue;
      if (!pick) pick = v;
    }
    return pick ? String(pick.id) : "";
  }
  root.ShopperOfflineWords = { FAILOVER_PHONE_COMMANDS, PAYOUT_COMMANDS, offlineWords, failoverTarget, STALE_MS,
    // the sentence for a view: the phone's live version when app.js is loaded, a plain one otherwise
    say: function (tail) {
      const R = root.ShopperRemote;
      return R && typeof R.offlineWords === "function" ? R.offlineWords(tail) : offlineWords("", "", tail);
    } };
})(typeof globalThis !== "undefined" ? globalThis : this);
