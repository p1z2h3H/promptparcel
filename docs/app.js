"use strict";
const $ = (id) => document.getElementById(id);
const number = (n) => n.toLocaleString("en-US");
const labels = [...document.querySelectorAll("[data-t]")].map((el) => [
  el,
  el.textContent,
]);
let zh = new URLSearchParams(location.search).get("lang") === "zh";
const tr = (en, cn) => (zh ? cn : en);
const chinese = {
  saveMd: "保存 .md",
  privacy: "本地运行",
  guide: "使用指南",
  heading: "为下一次提问打包代码",
  sub: "选择文件、设置预算，按完整文件分成多份 Markdown。",
  add: "添加文件",
  open: "打开文件夹",
  source: "源文件",
  demo: "示例",
  clear: "清空",
  order: "导入顺序",
  small: "从小到大",
  big: "从大到小",
  name: "按名称",
  drop: "支持拖入文件",
  budget: "每份预算",
  tokens: "Token",
  bytes: "字节",
  split: "自动分包",
  preview: "预览",
  zip: "导出 ZIP",
  copy: "复制本份",
  review: "分享前请逐份检查内容，敏感信息过滤可能遗漏。",
  licenses: "第三方许可",
  terminal: "Python 命令行 ↗",
};
const reason = (code) =>
  ({
    blocked: tr("Excluded by name", "按名称排除"),
    ignored: ".gitignore",
    duplicate: tr("Duplicate path", "重复路径"),
    previous: tr("Prior export", "上次导出"),
    "invalid-utf8": tr("Invalid UTF-8", "非 UTF-8"),
    binary: tr("Binary", "二进制"),
    unreadable: tr("Unreadable", "无法读取"),
    "too-large": tr("Over 1 MB", "超过 1 MB"),
    "total-size-cap": tr("Import cap", "超出导入限制"),
    "sensitive-pattern": tr("Key pattern", "疑似密钥"),
    over: tr("Over budget", "超过预算"),
    ignoreError: tr(
      "Cannot read the ignore rules. Select files individually.",
      "无法读取忽略规则，请单独选择文件。",
    ),
    tooMany: tr(
      "Too many entries. Choose a smaller folder.",
      "文件过多，请选更小的目录。",
    ),
    invalid: tr(
      "Enter a whole number from 1 to 100,000,000.",
      "请输入 1 到 100,000,000 之间的整数。",
    ),
    verification: tr(
      "Final size check failed. Export stopped.",
      "最终计数校验失败，已暂停导出。",
    ),
    failed: tr(
      "Processing failed. Try opening fewer files in a recent browser.",
      "处理失败，请使用新版浏览器并尝试减少文件数。",
    ),
    offline: tr(
      "The counting engine could not start. Open the extracted web folder, or use the hosted page.",
      "无法启动计数引擎。请完整解压网页包，或打开在线页面。",
    ),
  })[code] || code;
const types = {
  ts: ["TS", "TypeScript"],
  js: ["JS", "JavaScript"],
  py: ["PY", "Python"],
  json: ["{}", "JSON"],
  css: ["#", "CSS"],
  md: ["MD", "Markdown"],
  other: ["‹›", "Other"],
};
function typeFor(name) {
  const ext = name.split(".").pop().toLowerCase();
  if (["ts", "tsx", "mts", "cts"].includes(ext)) return "ts";
  if (["js", "jsx", "cjs", "mjs"].includes(ext)) return "js";
  if (["mdx", "markdown"].includes(ext)) return "md";
  return Object.hasOwn(types, ext) ? ext : "other";
}
function el(tag, content, cls) {
  const n = document.createElement(tag);
  n.textContent = content;
  if (cls) n.className = cls;
  return n;
}
function icon(name) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(n.namespaceURI, "use");
  use.setAttribute("href", "#i-" + name);
  n.append(use);
  return n;
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 3300);
}
function dialog(title, elements, wide = false) {
  $("dialogTitle").textContent = title;
  $("dialogContent").replaceChildren(...elements);
  $("dialog").classList.toggle("wide", wide);
  $("dialog").showModal();
  $("dialogContent").scrollTop = 0;
}
function showGuide() {
  const sections = zh
    ? [
        [
          "1. 导入",
          "示例项目会在首次导入时被替换。「打开文件夹」会更换整个项目，「添加文件」会追加。支持 UTF-8 文本。不会上传、存储或执行项目内容。",
        ],
        [
          "2. 按顺序选择文件",
          "勾选要打包的文件，用图钉让重点文件优先。排序会改变打包顺序，搜索只筛选列表。点击已选数量可切换到只看当前分包。",
        ],
        [
          "3. 设置每份预算",
          "Token 采用 o200k_base 普通文本计数，包含 Markdown 标题和围栏，不含聊天模板或模型输出。使用其他模型请留余量。关闭分包时，仅保留能放进第一份的文件。单个文件超出预算时整份跳过。",
        ],
        [
          "4. 检查再导出",
          "切换预览查看每一份。复制当前分包、下载 .md 或导出带清单的 ZIP。系统剪贴板可能转换换行符，严格字节预算请使用文件下载。",
        ],
        [
          "过滤和限制",
          "工具使用常见敏感文件名和密钥样式过滤，并读取所选范围内的 .gitignore。规则可能遗漏，分享前须自行检查内容。每个文件最多 1 MB，合计最多 12 MB 或 3000 个文本文件。只接受最多 60000 个条目。清空即可释放工作区。",
        ],
      ]
    : [
        [
          "1. Bring your own files",
          "Open a folder to replace the workspace, or add individual UTF-8 files. The first import replaces the sample. The app never uploads, persists or executes imported code.",
        ],
        [
          "2. Pick a priority",
          "Check files to include them. Pin key files to pack them first. Sorting changes the packing order. Search only filters the list. Click the selection count to see just the current part.",
        ],
        [
          "3. Set the cap per part",
          "o200k_base counts ordinary text including Markdown framing. Allow space for chat templates and output, especially for a different tokenizer. With splitting off, files that do not fit the remaining space are skipped. Oversized files are never cut in half.",
        ],
        [
          "4. Review and export",
          "Preview each part. Copy it, download one .md or export every part and a manifest as ZIP. Clipboard newline conversion depends on the OS. Use the file download for strict byte limits.",
        ],
        [
          "Filters and limits",
          "Common sensitive filenames, key patterns and imported .gitignore files are checked locally. Filters can miss secrets. Review before sharing. Up to 1 MB per file, 12 MB or 3,000 readable text files overall, and 60,000 input entries. Clear resets the workspace.",
        ],
      ];
  dialog(
    tr("Quick guide", "使用指南"),
    sections.flatMap(([title, text]) => [el("h3", title), el("p", text)]),
  );
}

let engine,
  rows = [],
  entries = [],
  summary = {},
  project = "",
  demo = false,
  pick = new Set(),
  pinned = new Set();
let plan,
  preview = "",
  index = 0,
  seq = 0,
  loading = false,
  problem = "",
  filtering = false,
  pageSize = 150;
let timer,
  mode = "tokens",
  busy = false;
const caps = { tokens: 800, bytes: 3200 };
function setLang() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  for (const [n, en] of labels) n.textContent = zh ? chinese[n.dataset.t] : en;
  $("language").textContent = tr("中文", "English");
  $("query").placeholder = tr("Filter by name or path", "搜索文件名或路径");
  for (const [id, en, cn] of [
    ["help", "Quick guide", "使用指南"],
    ["sort", "Packing order", "打包顺序"],
    ["all", "Select filtered files", "勾选筛选出的文件"],
    ["fileFilter", "Toggle current part only", "只看当前分包或显示全部"],
    ["cap", "Limit per part", "每份预算"],
    ["unit", "Budget unit", "计量单位"],
    ["expand", "Full preview", "完整预览"],
    ["prev", "Previous part", "上一份"],
    ["next", "Next part", "下一份"],
    ["query", "Filter files", "搜索文件"],
    ["close", "Close", "关闭"],
  ])
    $(id).title = $(id).ariaLabel = tr(en, cn);
  draw();
}
function stop() {
  clearTimeout(timer);
  if (engine) engine.terminate();
  engine = undefined;
  seq++;
  plan = undefined;
  index = 0;
  preview = "";
  rows = [];
  summary = {};
  entries = [];
  project = "";
  demo = false;
  pinned.clear();
  pick.clear();
  filtering = false;
  problem = "";
  busy = false;
  loading = false;
  $("query").value = "";
  $("list").scrollTop = 0;
  pageSize = 150;
  $("text").replaceChildren();
  $("dialogContent").replaceChildren();
  $("files").value = $("folder").value = "";
}
function fail(code) {
  plan = undefined;
  preview = "";
  index = 0;
  loading = false;
  busy = false;
  problem = code;
  draw();
}
function load(data, title, isDemo = false, preserve = false) {
  const previous = new Map();
  if (preserve)
    for (const row of rows) {
      if (!row.status)
        previous.set(row.name, {
          on: pick.has(row.id),
          pin: pinned.has(row.id),
        });
    }
  stop();
  demo = isDemo;
  entries = data;
  project = title;
  loading = true;
  draw();
  try {
    engine = createParcelWorker();
    const current = engine;
    engine.onerror = (event) => {
      if (current !== engine) return;
      event.preventDefault();
      fail("offline");
    };
    engine.onmessage = ({ data }) => {
      if (current !== engine || data.sequence !== seq) return;
      switch (data.kind) {
        case "progress":
          $("text").textContent =
            tr("Reading ", "读取中 ") + data.done + " / " + data.count;
          break;
        case "ready":
          rows = data.rows;
          summary = data.summary;
          pick = new Set(
            rows
              .filter((r) => !r.status && previous.get(r.name)?.on !== false)
              .map((r) => r.id),
          );
          pinned = new Set(
            rows
              .filter((r) => !r.status && previous.get(r.name)?.pin)
              .map((r) => r.id),
          );
          loading = false;
          replan();
          break;
        case "plan":
          plan = data.plan;
          preview = data.preview;
          index = 0;
          busy = false;
          draw();
          break;
        case "preview":
          preview = data.preview;
          index = data.index;
          busy = false;
          draw();
          break;
        case "zip":
          save("promptparcel.zip", data.bytes, "application/zip");
          busy = false;
          draw();
          break;
        case "error":
          fail(data.code);
          break;
      }
    };
    engine.postMessage({ action: "load", sequence: seq, entries });
  } catch {
    fail("offline");
  }
}
function sample() {
  mode = $("unit").value = "tokens";
  caps.tokens = 800;
  $("cap").value = 800;
  $("split").checked = true;
  $("sort").value = "default";
  load(
    Object.entries(window.exampleFiles).map(([name, text]) => ({
      name,
      file: new Blob([text]),
    })),
    "trail-kit",
    true,
  );
}
function ordered() {
  const by = $("sort").value;
  return [...rows].sort((a, b) => {
    if (pinned.has(a.id) !== pinned.has(b.id)) return pinned.has(a.id) ? -1 : 1;
    if (Boolean(a.status) !== Boolean(b.status)) return a.status ? 1 : -1;
    if (by === "name") return a.name.localeCompare(b.name, "en");
    if (by === "small") return a[mode] - b[mode];
    if (by === "big") return b[mode] - a[mode];
    return a.id - b.id;
  });
}
function filtered() {
  const match = $("query").value.toLowerCase();
  const visible = filtering ? new Set(plan?.groups[index]?.ids) : null;
  return ordered().filter(
    (row) =>
      (!visible || visible.has(row.id)) &&
      row.name.toLowerCase().includes(match),
  );
}
function replan() {
  clearTimeout(timer);
  if (loading) return;
  if (!engine) {
    draw();
    return;
  }
  const budget = $("cap").valueAsNumber;
  seq++;
  if (!Number.isInteger(budget) || budget < 1 || budget > 100000000) {
    fail("invalid");
    return;
  }
  problem = "";
  busy = true;
  caps[mode] = budget;
  disableActions();
  const ids = ordered()
    .map((r) => r.id)
    .filter((id) => pick.has(id));
  engine.postMessage({
    action: "plan",
    sequence: seq,
    options: { ids, budget, unit: mode, split: $("split").checked },
  });
}
function disableActions() {
  for (const key of ["prev", "next", "copy", "md", "zip", "expand"])
    $(key).disabled = true;
}
function showIndex(n) {
  if (busy || !plan?.groups[n]) return;
  busy = true;
  seq++;
  disableActions();
  engine.postMessage({ action: "preview", sequence: seq, index: n });
}
function drawFiles() {
  const restoreId = $("list").contains(document.activeElement) ? document.activeElement.id : "";
  const list = $("list"),
    scroll = list.scrollTop;
  const files = filtered();
  const ready = files.filter((f) => !f.status);
  const count = ready.filter((f) => pick.has(f.id)).length;
  $("project").hidden = !project;
  $("project").textContent = demo
    ? tr("Demo · ", "示例 · ") + project
    : project;
  $("project").title = project;
  $("all").disabled = !ready.length;
  $("all").checked = count > 0 && count === ready.length;
  $("all").indeterminate = count > 0 && count < ready.length;
  $("selected").textContent = filtering
    ? tr("Current part", "当前分包")
    : tr(
        count + " of " + ready.length + " selected",
        "已选 " + count + " / " + ready.length,
      );
  $("fileFilter").disabled = !plan?.groups.length && !filtering;
  $("fileFilter").ariaLabel = $("selected").textContent + " · " + $("fileFilter").title;
  $("fileFilter").setAttribute("aria-pressed", String(filtering));
  $("metric").textContent =
    mode === "tokens" ? tr("Tokens", "Token") : tr("Bytes", "字节");
  const over = new Set(plan?.skipped || []);
  const fragment = document.createDocumentFragment();
  for (const file of files.slice(0, pageSize)) {
    const { id, name, status } = file,
      enabled = pick.has(id);
    const row = el(
      "div",
      "",
      "file" + (enabled ? "" : " off") + (status ? " skipped" : ""),
    );
    const box = el("input", "");
    box.type = "checkbox";
    box.id = "file-" + id;
    box.checked = enabled;
    box.disabled = !!status;
    box.onchange = () => {
      if (box.checked) pick.add(id);
      else {
        pick.delete(id);
        pinned.delete(id);
      }
      replan();
    };
    const label = el("label", "");
    label.htmlFor = box.id;
    label.title = name;
    const type = typeFor(name);
    const text = el("span", "", "filename");
    const cut = name.lastIndexOf("/") + 1;
    text.append(
      el("span", name.slice(0, cut)),
      document.createTextNode(name.slice(cut)),
    );
    label.append(el("span", types[type][0], "tag " + type), text);
    const note = status || (over.has(id) ? "over" : "");
    const cost = el(
      "span",
      note ? reason(note) : number(file[mode]),
      note ? "badge" : "cost",
    );
    cost.title = note
      ? reason(note) + " · " + number(file[mode])
      : number(file.tokens) + " tokens / " + number(file.bytes) + " bytes";
    const pin = el("button", "", pinned.has(id) ? "active" : "");
    pin.disabled = !!status;
    pin.id = "pin-" + id;
    pin.title = pin.ariaLabel =
      (pinned.has(id)
        ? tr("Unpin ", "取消置顶 ")
        : tr("Pack first: ", "优先打包 ")) + name;
    pin.setAttribute("aria-pressed", String(pinned.has(id)));
    if (!status) pin.append(icon("pin"));
    pin.onclick = () => {
      if (pinned.has(id)) pinned.delete(id);
      else {
        pinned.add(id);
        pick.add(id);
      }
      list.scrollTop = 0;
      replan();
    };
    row.append(box, label, cost, pin);
    fragment.append(row);
  }
  if (files.length > pageSize) {
    const more = el("button", tr("Show more", "显示更多"), "more");
    more.onclick = () => {
      pageSize += 150;
      drawFiles();
    };
    fragment.append(more);
  }
  if (!files.length)
    fragment.append(
      el(
        "p",
        loading
          ? tr("Reading locally…", "正在本地读取…")
          : !entries.length
            ? tr(
                "Open a folder, add files or try the demo.",
                "选择文件夹、添加文件或载入示例。",
              )
            : tr("No matching files", "无匹配文件"),
        "empty",
      ),
    );
  list.replaceChildren(fragment);
  if (restoreId) $(restoreId)?.focus({preventScroll: true});
  list.scrollTop = scroll;
  const excluded =
    Object.values(summary).reduce((a, b) => a + b, 0) +
    (plan?.skipped.length || 0);
  $("excluded").disabled = !excluded;
  $("excluded").textContent = excluded
    ? tr(
        excluded + " excluded · View details",
        "已排除 " + excluded + " 个 · 查看详情",
      )
    : tr("No exclusions", "无自动排除项");
}
function exclusions() {
  const parts = [];
  const skipped = new Set(plan?.skipped || []);
  const groups = { ...summary, over: skipped.size };
  for (const [status, count] of Object.entries(groups)) {
    if (!count) continue;
    parts.push(el("h3", reason(status) + " · " + count));
    const names = rows.filter((r) =>
      status === "over" ? skipped.has(r.id) : r.status === status,
    );
    for (const row of names.slice(0, 100))
      parts.push(
        el(
          "p",
          row.name + (status === "over" ? " (" + number(row[mode]) + ")" : ""),
        ),
      );
    if (names.length < count || names.length > 100)
      parts.push(
        el(
          "p",
          tr(
            "Showing a subset. Generated directories are grouped.",
            "仅列出部分路径，生成目录合并计数。",
          ),
        ),
      );
  }
  dialog(tr("Excluded files", "已排除文件"), parts);
}
function drawMeter() {
  const current = plan?.groups[index],
    size = current?.size || 0;
  const cap = plan?.budget ?? $("cap").valueAsNumber;
  $("used").textContent = number(size);
  $("ratio").textContent =
    Number.isFinite(cap) && cap > 0
      ? "/ " +
        number(cap) +
        " " +
        (mode === "tokens" ? tr("tokens", "Token") : tr("bytes", "字节"))
      : "";
  $("available").textContent = current
    ? tr(number(cap - size) + " left", "剩余 " + number(cap - size))
    : "";
  $("counter").textContent = mode === "tokens" ? "o200k_base" : "UTF-8";
  const map = new Map();
  $("bar").replaceChildren();
  $("legend").replaceChildren();
  for (const id of current?.ids || []) {
    const row = rows[id],
      kind = typeFor(row.name);
    const bar = el("span", "", kind);
    bar.style.width = (100 * row[mode]) / cap + "%";
    bar.title = row.name + " · " + number(row[mode]);
    $("bar").append(bar);
    map.set(kind, (map.get(kind) || 0) + row[mode]);
  }
  for (const [type, count] of map) {
    $("legend").append(
      el(
        "span",
        (type === "other" ? tr("Other", "其他") : types[type][1]) +
          " " +
          number(count),
        type,
      ),
    );
  }
  if (!map.size)
    $("legend").textContent = tr("No files in this part", "本份暂无文件");
}
function renderText() {
  const pre = $("text");
  pre.replaceChildren();
  pre.scrollTop = pre.scrollLeft = 0;
  if (!preview) {
    pre.textContent = loading
      ? tr("Counting locally…", "正在本地计数…")
      : tr("Select files to preview Markdown.", "勾选文件后可预览 Markdown。");
    return;
  }
  // Only color a bounded prefix. User text is never inserted as HTML.
  const snippet = preview.slice(0, 24000);
  const re =
    /^## .*$|"(?:[^"\n\\]|\\.)*"|'(?:[^'\n\\]|\\.)*'|\b(?:import|type|return|export|const|let|from|function|def|class|var|for|if|else|async|await)\b/gm;
  const frag = document.createDocumentFragment();
  let start = 0;
  for (const match of snippet.matchAll(re)) {
    if (start < match.index)
      frag.append(document.createTextNode(preview.slice(start, match.index)));
    const s = match[0];
    frag.append(
      s.startsWith("## ")
        ? el("b", s)
        : el("span", s, /^["']/.test(s) ? "string" : "syntax"),
    );
    start = match.index + s.length;
  }
  frag.append(document.createTextNode(preview.slice(start)));
  pre.append(frag);
}
function draw() {
  drawFiles();
  drawMeter();
  renderText();
  disableActions();
  const n = plan?.groups.length || 0;
  $("part").textContent = n
    ? tr(
        "Part " + (index + 1) + " / " + n,
        "第 " + (index + 1) + " / " + n + " 份",
      )
    : "—";
  if (!busy && n) {
    $("prev").disabled = index === 0;
    $("next").disabled = index >= n - 1;
    for (const key of ["copy", "md", "zip", "expand"]) $(key).disabled = false;
  }
  const omitted = plan?.skipped.length || 0;
  $("notice").hidden = !problem && !omitted;
  $("notice").textContent = problem
    ? reason(problem)
    : tr(
        omitted + " over budget. Raise the limit or change the selection.",
        omitted + " 个文件超出预算，请提高上限或调整选择。",
      );
}
function save(name, body, mime = "text/markdown;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function addEntries(list, folderName = "") {
  if (!list.length) return;
  if (folderName)
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const keep = !demo && !folderName;
  load(
    keep ? [...entries, ...list] : list,
    folderName || (keep && project) || tr("My files", "我的文件"),
    false,
    keep,
  );
}
function importFiles(e) {
  const files = [...e.target.files];
  e.target.value = "";
  const dir = e.target === $("folder");
  if (!files.length) return;
  const root = dir ? files[0].webkitRelativePath.split("/")[0] : "";
  addEntries(
    files.map((file) => ({
      file,
      name: dir ? file.webkitRelativePath.slice(root.length + 1) : file.name,
    })),
    root,
  );
}
async function dropped(event) {
  event.preventDefault();
  $("drag").hidden = true;
  const items = [...event.dataTransfer.items];
  const roots = items.map((x) => x.webkitGetAsEntry?.()).filter(Boolean);
  if (!roots.length) {
    addEntries(
      [...event.dataTransfer.files].map((file) => ({ file, name: file.name })),
    );
    return;
  }
  const list = [],
    folder = roots.length === 1 && roots[0].isDirectory ? roots[0].name : "";
  async function walk(entry) {
    if (entry.isFile) {
      const file = await new Promise((ok, fail) => entry.file(ok, fail));
      list.push({
        file,
        name: entry.fullPath.slice(folder ? folder.length + 2 : 1),
      });
      if (list.length > 60000) throw Error("tooMany");
      return;
    }
    const reader = entry.createReader();
    while (true) {
      const batch = await new Promise((ok, fail) =>
        reader.readEntries(ok, fail),
      );
      if (!batch.length) break;
      for (const child of batch) await walk(child);
    }
  }
  try {
    for (const root of roots) await walk(root);
    addEntries(list, folder);
  } catch (e) {
    toast(reason(e.message === "tooMany" ? "tooMany" : "failed"));
  }
}

$("files").onchange = $("folder").onchange = importFiles;
$("open").onclick = () =>
  ("webkitdirectory" in $("folder") ? $("folder") : $("files")).click();
$("add").onclick = () => $("files").click();
$("help").onclick = showGuide;
$("close").onclick = () => $("dialog").close();
$("excluded").onclick = exclusions;
$("reset").onclick = sample;
$("language").onclick = () => {
  zh = !zh;
  setLang();
};
$("clear").onclick = () => {
  stop();
  draw();
};
$("all").onchange = () => {
  for (const r of filtered()) {
    if (r.status) continue;
    if ($("all").checked) pick.add(r.id);
    else {
      pick.delete(r.id);
      pinned.delete(r.id);
    }
  }
  replan();
};
$("fileFilter").onclick = () => {
  filtering = !filtering;
  $("list").scrollTop = 0;
  drawFiles();
};
$("query").oninput = () => {
  $("list").scrollTop = 0;
  pageSize = 150;
  drawFiles();
};
$("sort").onchange = () => {
  $("list").scrollTop = 0;
  replan();
};
$("cap").oninput = () => {
  seq += Number(!loading);
  clearTimeout(timer);
  busy = true;
  disableActions();
  timer = setTimeout(replan, 140);
};
$("unit").onchange = () => {
  mode = $("unit").value;
  $("cap").value = caps[mode];
  replan();
};
$("split").onchange = replan;
$("prev").onclick = () => showIndex(index - 1);
$("next").onclick = () => showIndex(index + 1);
$("expand").onclick = () =>
  dialog($("part").textContent, [el("pre", preview)], true);
$("md").onclick = () =>
  save("part-" + String(index + 1).padStart(3, "0") + ".md", preview);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(preview);
    toast(tr("Markdown copied", "已复制 Markdown"));
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("text"));
    const selected = window.getSelection();
    selected.removeAllRanges();
    selected.addRange(range);
    toast(
      tr(
        "Press Ctrl/Cmd + C to copy the selection",
        "按 Ctrl / Cmd + C 复制已选内容",
      ),
    );
  }
};
$("zip").onclick = () => {
  busy = true;
  disableActions();
  engine.postMessage({ action: "zip", sequence: ++seq });
};
document.ondragover = (e) => {
  e.preventDefault();
  if (e.dataTransfer.types.includes("Files")) $("drag").hidden = false;
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) $("drag").hidden = true;
};
document.ondrop = dropped;
setLang();
sample();
