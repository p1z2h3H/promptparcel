"use strict";
const zh = document.documentElement.lang === "zh-CN";
const tr = (en, cn) => (zh ? cn : en);
const target = document.querySelector("#result");
const tabs = [...document.querySelectorAll("button[data-budget]")];
let rows,
  sequence = 0,
  worker;
function el(tag, text, cls = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  return node;
}
function draw(plan) {
  target.replaceChildren();
  const { budget, groups, skipped } = plan;
  const label = el("div", "", "between");
  label.append(
    el(
      "b",
      groups.length +
        tr(
          groups.length === 1 ? " Markdown part" : " Markdown parts",
          " 份 Markdown",
        ),
    ),
    el(
      "span",
      groups.flatMap((g) => g.ids).length +
        tr(" files included", " 个文件已打包"),
      "label",
    ),
  );
  target.append(label);
  if (skipped.length) {
    const alert = el(
      "p",
      tr("Over budget · ", "单个文件超额 · ") +
        skipped
          .map((i) => rows[i].name + " (" + rows[i].tokens + ")")
          .join(", "),
    );
    alert.id = "skipped";
    target.append(alert);
  }
  for (const [i, g] of groups.entries()) {
    const part = el("div", "", "part");
    const head = el("div", "", "between");
    const title = tr("Part ", "第 ") + (i + 1) + tr("", " 份");
    head.append(el("b", title), el("strong", g.size + " / " + budget));
    const bar = document.createElement("progress");
    bar.setAttribute("aria-label", title + " · tokens");
    bar.max = budget;
    bar.value = g.size;
    part.append(
      head,
      bar,
      el("p", g.ids.map((id) => rows[id].name).join(" · ")),
    );
    target.append(part);
  }
}
function update() {
  if (location.hash === "#steps" && target.querySelector(".part")) return;
  const chosen =
    tabs.find((t) => t.dataset.budget === location.hash.slice(1)) ||
    tabs.find((t) => t.dataset.budget === "800");
  document.querySelector(".language").hash = chosen.dataset.budget;
  tabs.forEach((t) => t.setAttribute("aria-pressed", String(t === chosen)));
  if (rows)
    worker.postMessage({
      action: "plan",
      sequence: ++sequence,
      options: {
        budget: Number(chosen.dataset.budget),
        unit: "tokens",
        ids: rows.filter((r) => !r.status).map((r) => r.id),
        split: true,
      },
    });
}
function failed() {
  target.textContent = tr(
    "The local tokenizer could not start. Try the offline web ZIP.",
    "本地分词器无法启动。请尝试离线网页 ZIP。",
  );
}
tabs.forEach(
  (t) =>
    (t.onclick = () => {
      location.hash = t.dataset.budget;
    }),
);
window.addEventListener("hashchange", update);
try {
  worker = createParcelWorker();
  worker.onerror = failed;
  worker.onmessage = ({ data }) => {
    if (data.sequence !== sequence) return;
    if (data.kind === "ready") {
      rows = data.rows;
      update();
    } else if (data.kind === "plan") draw(data.plan);
    else if (data.kind === "error") failed();
  };
  worker.postMessage({
    action: "load",
    sequence,
    entries: Object.entries(window.exampleFiles).map(([name, text]) => ({
      name,
      file: new Blob([text]),
    })),
  });
} catch {
  failed();
}
