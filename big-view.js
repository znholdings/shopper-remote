// remote/big-view.js - B-3133 to B-3136: the phone's Big picture (with What if and Plans inside), first in the Cash tab. The laptop words it (p.dashboard.extra.sustainBig) and
// the laptop's own view file draws it (lib/big-picture-view.js, built into cashflow-lib.js). A save is one cashPlanSet command; it never touches the goal.
// V2 off, or a laptop on an older version: the button stays hidden.
(function () {
  "use strict";
  if (!document.documentElement.hasAttribute("data-v2") || !self.ShopperChart || !self.ShopperChart.mountBigPicture) return;
  const pane = document.getElementById("cashFlowPane"), strip = document.getElementById("cfmMode");
  if (!pane || !strip) return;
  const btn = document.createElement("button"), host = document.createElement("div");
  btn.type = "button"; btn.className = "cfm-tab"; btn.textContent = "Big picture"; btn.dataset.mode = "big"; btn.hidden = true; btn.setAttribute("aria-pressed", "false");
  strip.prepend(btn);
  host.id = "cfmBigHost"; host.className = "mgm-host"; strip.after(host);
  async function send(payload) {
    const R = self.ShopperRemote, id = await R.sendCommand("cashPlanSet", payload);
    if (!id) return { ok: false, error: "it could not be sent" };
    const status = await R.waitFor(id), row = await R.commandRow(id);
    if (status === "done") return { ok: true, note: (row && row.result && row.result.note) || "Saved.", big: row && row.result && row.result.big };
    return { ok: false, error: status === "timeout" ? "no answer from the laptop yet" : (row && row.reason) || "the laptop refused it" };
  }
  const view = self.ShopperChart.mountBigPicture(host, { send, storage: localStorage });
  function render(p) {
    const ex = p && p.dashboard && p.dashboard.extra, block = ex && ex.sustainBig && typeof ex.sustainBig === "object" ? ex.sustainBig : null;
    btn.hidden = !block && pane.dataset.cfmMode !== "big";
    view.draw(block, "The laptop has not worked this out yet.");
  }
  self.ShopperBigView = { render };
})();
