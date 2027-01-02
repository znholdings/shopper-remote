// lib/run-press.js - B-3076. Classic script, no imports, no DOM. remote/run-press.js is a byte-identical copy.
// What a pressed Buy Queue button is doing, judged from the run itself and the computer's answer. A "done" answer only means
// the computer ACCEPTED the press; Pause, Skip, Finish now and Abort act later, at a safe point.
//   press = { name, role, label, at, lineId, queueId, commandId, answer, acceptedAt, fromStatus, fromLineStatus, ask, word, localOnly }
//   answer = null | { status, reason, result }   (the command row, or the laptop page's own reply)
//   pressState(press, { run, lines, prompt }, now) -> { state: sending | working | done | refused | silent, text }
(function (root) {
  "use strict";
  const PICKUP_MS = 20 * 1000;
  const SLOW_MS = 60 * 1000;
  const LIMIT_MS = 5 * 60 * 1000;
  const LIVE = new Set(["running", "paused", "collecting_urls", "aborting"]);
  const ACCEPTED = new Set(["running", "done"]);
  const LINE_NAMES = new Set(["skipLine", "retryLine", "skipPlannedLine"]);

  const askId = (q) => (q ? [q.kind, q.lineId, q.asin, q.askedAt].join("|") : "");
  function keyOf(name, payload) {
    const p = payload || {};
    if (LINE_NAMES.has(name)) return name + ":" + (p.lineId || "");
    return name === "approveOrder" ? name + ":" + (p.choice || "") : name;
  }
  const isSkip = (press) => press.role === "skip" || press.name === "skipLine" || press.name === "skipPlannedLine";
  // B-3143: "That's the right item" is a Retry press too.
  const isRetry = (press) => press.name === "retryFailed" || press.name === "retryLine" || press.name === "rightItem";
  // the words on the pressed button
  function busyWord(press) {
    if (isSkip(press)) return "Skipping...";
    if (press.name === "pause") return "Pausing...";
    if (press.name === "rightItem") return "Saving...";
    if (isRetry(press)) return "Retrying...";
    if (press.name === "resume" || press.name === "resumeSaved") return "Resuming...";
    if (press.name === "finishNow") return "Finishing...";
    if (press.name === "abort") return "Aborting...";
    if (/^place order/i.test(press.word || "")) return "Approving...";
    return "Working...";
  }
  function waitingFor(press) {
    if (isSkip(press)) return "Skipping " + (press.label || "this line") + ". Stops at the next safe point.";
    if (press.name === "pause") return "Pausing at the next safe point.";
    if (press.name === "finishNow") return "Finishing. The order in progress ends first.";
    if (press.name === "abort") return "Stopping the run.";
    if (press.name === "start") return "Starting the run.";
    if (press.name === "resume" || press.name === "resumeSaved") return "Resuming the run.";
    if (press.name === "rightItem") return "Saving that item, then trying the line again.";
    if (isRetry(press)) return "Trying that line again.";
    return "Waiting for the computer to act on it.";
  }
  const sentOn = (answer) => String((answer && answer.result && answer.result.sentToOther) || "");

  // The run shows it happened -> the result words; "" = not yet.
  function happened(press, payload, accepted) {
    const p = payload || {};
    const run = p.run || null;
    const status = run ? run.status : "";
    const live = LIVE.has(status);
    const line = press.lineId ? (p.lines || []).find((l) => l.lineId === press.lineId) : null;
    const ended = LIVE.has(press.fromStatus) && !live;
    const n = press.name;
    if (n === "start" || n === "resumeSaved") return live && status !== "aborting" ? (n === "start" ? "Started" : "Resumed") : "";
    if (n === "abort") return live ? "" : "Stopped";
    if (n === "finishNow") return live ? "" : "Finished";
    if (ended && accepted) return "The run has ended";
    if (n === "pause") return status === "paused" ? "Paused" : ended ? "The run has ended" : "";
    if (press.ask) { // an answer to a question
      const gone = askId(p.prompt) !== press.ask;
      if (!gone && !(press.fromStatus !== "running" && status === "running")) return "";
      return isSkip(press) ? "Skipped" : isRetry(press) ? "Running again" : n === "resume" ? "Resumed" : "Done";
    }
    if (n === "skipPlannedLine") return accepted && line && line.status !== "pending" && line.status !== "pool" ? "Skipped" : "";
    if (n === "skipLine") {
      if (line && line.status === "skipped_by_user") return "Skipped";
      // before the computer answers, a line that moved on may be a refused Skip: wait for the answer
      return accepted && run && (run.currentLineId !== press.lineId || (line && line.status !== "buying")) ? "Skipped" : "";
    }
    if (n === "retryLine") {
      if (line && press.fromLineStatus && line.status !== press.fromLineStatus) return "Trying again";
      return accepted && press.fromStatus === "running" ? "Queued to try again" : "";
    }
    if (n === "resume" || n === "retryFailed" || n === "rightItem") return status === "running" ? (isSkip(press) ? "Skipped" : n === "resume" ? "Resumed" : "Running again") : "";
    return accepted ? "Done" : "";
  }

  function pressState(press, payload, now) {
    const a = press.answer || null;
    const status = a ? String(a.status || "") : "";
    if (status && status !== "pending" && !ACCEPTED.has(status)) return { state: "refused", text: String(a.reason || "The computer refused it.") };
    if (status === "done" && a.result && a.result.resumed === false) return { state: "refused", text: String(a.result.note || "Approved, but the run is still paused. Press Resume.") };
    const accepted = ACCEPTED.has(status);
    const word = happened(press, payload, accepted);
    if (word) return { state: "done", text: word };
    const other = sentOn(a);
    if (press.localOnly && other && status === "done") return { state: "done", text: "Sent on to " + other };
    if (now - press.at >= LIMIT_MS) return { state: "silent", text: accepted ? "Still not done after 5 minutes. Check the run." : "No response from the laptop after 5 minutes." };
    if (!accepted) return { state: "sending", text: now - press.at >= PICKUP_MS ? "The computer has not picked this up yet." : "Sending to the computer..." };
    const words = now - (press.acceptedAt || press.at) >= SLOW_MS ? "Still working. The computer is finishing its current step." : waitingFor(press);
    return { state: "working", text: (other ? "Sent on to " + other + ". " : "") + words };
  }

  root.ShopperRunPress = Object.freeze({ pressState, keyOf, askId, busyWord, isSkip, isRetry, LIVE });
})(typeof globalThis !== "undefined" ? globalThis : this);
