import { prepare, makePlan, content, archive } from "./core.js";

let rows = [],
  plan,
  cache = new Map();
self.onmessage = async ({ data }) => {
  const { action, sequence } = data;
  const send = (kind, payload, transfers = []) =>
    self.postMessage({ kind, sequence, ...payload }, transfers);
  try {
    if (action === "load") {
      const result = await prepare(data.entries, (done, count) =>
        send("progress", { done, count }),
      );
      rows = result.rows;
      cache = new Map();
      send("ready", {
        rows: rows.map(({ block, ...meta }) => meta),
        summary: result.summary,
        count: result.count,
      });
    } else if (action === "plan") {
      plan = makePlan(rows, data.options, cache);
      send("plan", {
        plan,
        preview: plan.groups.length ? content(rows, plan.groups[0]) : "",
      });
    } else if (action === "preview") {
      send("preview", {
        index: data.index,
        preview: content(rows, plan.groups[data.index]),
      });
    } else if (action === "zip") {
      const bytes = archive(rows, plan);
      send("zip", { bytes }, [bytes.buffer]);
    }
  } catch (e) {
    const expected = ["ignoreError", "tooMany", "invalid", "verification"];
    send("error", {
      code: expected.includes(e.message) ? e.message : "failed",
    });
  }
};
