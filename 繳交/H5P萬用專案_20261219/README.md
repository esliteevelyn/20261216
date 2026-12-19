---
title: H5P × p5.js 萬用專案：任何 H5P 題型都能接　作業筆記

---


# H5P × p5.js 萬用專案：任何 H5P 題型都能接　作業筆記

:::info
🌐 **作品網站（可直接執行）**：https://esliteevelyn.github.io/20261216/
📦 **程式碼壓縮檔下載**：https://esliteevelyn.github.io/20261216/%E7%B9%B3%E4%BA%A4/H5P%E8%90%AC%E7%94%A8%E5%B0%88%E6%A1%88_20261219/H5P%E8%90%AC%E7%94%A8%E5%B0%88%E6%A1%88_20261219_%E7%A8%8B%E5%BC%8F%E7%A2%BC.zip
💻 **GitHub 原始碼**：https://github.com/esliteevelyn/20261216
📝 **HackMD 筆記**：https://hackmd.io/@EvelynLumo/rkdTIM4b7x
:::

## 詢問AI_1

> 需求卡｜結果：成功｜2026/12/19 21:55:54

:::success
```tex!
【角色】你是熟悉 p5.js、H5P 與 h5p-standalone 的網頁工程師，請用國中老師聽得懂的說法解釋你改了什麼
【本專案需求書】
1. 放入我的 H5P，請 AI 補齊函數庫：我從 Lumi（或 H5P 網站）匯出了一個「（填題型，例如：拖放題）」的 .h5p，請帶我把它放進 h5p/main，並依照檢查報告補齊缺少的函數庫
2. H5P → p5.js（依我的題型串接）：H5P 換頁／作答時，p5.js 畫面跟著改變：換到第幾頁就畫第幾段的動畫，答對答錯有不同效果
3. p5.js → H5P（按 p5.js 控制 H5P）：p5.js 上的頁籤或按鈕可以控制 H5P：跳頁、重新作答、顯示答案
4. 作答紀錄、總分與 CSV：作答紀錄放在下方，同一題只算最後一次，最後顯示總分，可以匯出 CSV
5. 修正：H5P 沒出現或出現錯誤訊息：H5P 沒有出現（或出現錯誤），請依照我貼上的錯誤訊息找出原因並修正

【回覆方式】
請提供修改後「完整」的檔案內容（不要只給片段），並註明檔名；最後用繁體中文三行以內說明你改了什麼。
```
:::

## 詢問後_程式碼_1
::::spoiler 按下顯示_程式碼_1
:::info
**bridge.js**
```javascript=
/* =========================================================
   bridge.js：任何 H5P 題型 ⇄ p5.js 的橋樑
   ---------------------------------------------------------
   index.html 載入 H5P 後會呼叫 H5PBridge.attach()，
   之後 p5.js 只要用下面這些，不需要知道是哪一種題型：

   事件（H5P → p5.js）
     H5PBridge.on("ready",    info)   載入完成 info = { library, title, kind, pages }
     H5PBridge.on("page",     p)      換頁／換章節／影片到下一段／分支換節點
                                      p = { index, total, label }
     H5PBridge.on("answer",   r)      某一題作答 r = { question, response, correct, score, max, type, id }
     H5PBridge.on("xapi",     st)     原始 xAPI（想自己處理的時候用）
     H5PBridge.on("time",     t)      只有互動影片：t = { now, duration }（每 0.25 秒）

   方法（p5.js → H5P）
     H5PBridge.goTo(i)        跳到第 i 頁／章節／書籤／節點（0 開始）
     H5PBridge.reset()        重新作答
     H5PBridge.showSolutions() 顯示答案
     H5PBridge.score()        { score, max }（同一題只算最後一次）
     H5PBridge.records        作答紀錄陣列
     H5PBridge.toCSV()        作答紀錄轉 CSV 文字
   ========================================================= */
const H5PBridge = (() => {
  const handlers = {};
  let H5P = null, inst = null, kind = "other", lib = "", pages = [], stages = [];
  const records = [];
  const latest = new Map();            // subContentId → 最後一次作答
  let pageIndex = -1;

  const on = (name, fn) => (handlers[name] ||= []).push(fn);
  const emit = (name, data) => (handlers[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });
  const strip = html => (html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const pick = obj => (obj ? obj["zh-hant"] || obj["zh-TW"] || obj["en-US"] || Object.values(obj)[0] : "");

  // 這些題型是「容器」：它們自己發出的 answered/completed 不算一題
  const CONTAINERS = ["H5P.CoursePresentation", "H5P.InteractiveBook", "H5P.InteractiveVideo", "H5P.QuestionSet",
    "H5P.BranchingScenario", "H5P.Column", "H5P.SingleChoiceSet", "H5P.GameMap"];
  const libOf = st => {
    const c = st.context && st.context.contextActivities && st.context.contextActivities.category;
    const id = c && c[0] && c[0].id || "";
    return (/library\/(H5P\.[\w.]+)-/.exec(id) || [])[1] || "";
  };

  function setPage(i) {
    if (i === pageIndex || i == null || i < 0) return;
    pageIndex = i;
    emit("page", { index: i, total: pages.length, label: pages[i] || `第 ${i + 1} 頁` });
  }

  /* ---------- index.html 載入完成後呼叫 ---------- */
  function attach(innerH5P, instance, library, title = "") {
    H5P = innerH5P; inst = instance; lib = library;
    kind = { "H5P.CoursePresentation": "cp", "H5P.InteractiveBook": "ib", "H5P.InteractiveVideo": "iv",
             "H5P.BranchingScenario": "bs", "H5P.QuestionSet": "qs", "H5P.GameMap": "gm" }[lib] || "other";
    const p = inst.params || inst.options || {};

    /* ① 各題型的「頁」是什麼 */
    if (kind === "cp") {
      pages = (inst.slides || p.presentation && p.presentation.slides || []).map((s, i) =>
        strip(s.keywords && s.keywords[0] && s.keywords[0].main) || (i === (inst.slides || []).length - 1 && inst.showSummarySlide !== false ? "總結" : `投影片 ${i + 1}`));
      inst.on("changedSlide", e => setPage(e.data));
      setPage(inst.getCurrentSlideIndex ? inst.getCurrentSlideIndex() : 0);
    } else if (kind === "ib") {
      pages = (p.chapters || []).map((c, i) => (c.metadata && c.metadata.title) || `章節 ${i + 1}`);
      setInterval(() => setPage(inst.getActiveChapter()), 200);   // 互動書換章後才更新編號，用輪詢最穩
    } else if (kind === "iv") {
      const bm = ((p.assets || p.interactiveVideo && p.interactiveVideo.assets || {}).bookmarks || [])
        .slice().sort((a, b) => a.time - b.time);
      pages = bm.map(b => strip(b.label));
      inst._bridgeBookmarks = bm;
      setInterval(() => {
        const v = inst.video;
        if (!v || !v.getCurrentTime) return;
        const now = v.getCurrentTime() || 0, duration = v.getDuration ? v.getDuration() || 0 : 0;
        emit("time", { now, duration });
        let i = -1; bm.forEach((b, k) => { if (now >= b.time) i = k; });
        if (i >= 0) setPage(i);
      }, 250);
    } else if (kind === "bs") {
      const nodes = p.content || (p.branchingScenario && p.branchingScenario.content) || [];
      pages = nodes.map((n, i) => {
        const q = n.type && n.type.params && n.type.params.branchingQuestion;   // 選擇題節點：用題目文字
        return q ? "❓" + strip(q.question) : (n.type && n.type.metadata && n.type.metadata.title) || `節點 ${i}`;
      });
      inst.on("navigated", e => { const id = e.data && e.data.nextContentId; if (id >= 0) setPage(id); });
      inst.on("restarted", () => { pageIndex = -1; setPage(0); });
      setPage(0);
    } else if (kind === "qs") {
      // 題組的設定和「目前第幾題」都沒有公開，改看 iframe 裡的畫面
      const doc = H5P.jQuery ? H5P.jQuery("body")[0].ownerDocument : null;
      inst._bridgeDoc = doc;
      pages = doc ? [...doc.querySelectorAll(".questionset .question-container")].map((q, i) => `第 ${i + 1} 題`) : [];     // iframe 裡的 document
      setInterval(() => {
        if (!doc) return;
        const qs = [...doc.querySelectorAll(".questionset .question-container")];
        const i = qs.findIndex(el => el.offsetParent !== null);
        if (i >= 0) setPage(i);
      }, 200);
    } else if (kind === "gm") {
      const elements = p.gamemapSteps && p.gamemapSteps.gamemap && p.gamemapSteps.gamemap.elements || [];
      stages = elements.filter(e => e.type === "stage").map((e, i) => ({
        id: String(e.id),
        label: e.label || `關卡 ${i + 1}`,
        x: Number(e.telemetry && e.telemetry.x) || 0,
        y: Number(e.telemetry && e.telemetry.y) || 0,
        neighbors: Array.isArray(e.neighbors) ? e.neighbors.map(String) : [],
        canBeStartStage: !!e.canBeStartStage
      }));
      pages = stages.map(s => s.label);
      inst._bridgeStages = stages;
      const doc = H5P.jQuery ? H5P.jQuery("body")[0].ownerDocument : null;
      inst._bridgeDoc = doc;
      if (doc) {
        const syncStage = event => {
          const button = event.target.closest && event.target.closest("[id^='stage-button-']");
          if (!button) return;
          const id = button.id.slice("stage-button-".length);
          const i = stages.findIndex(s => s.id === id);
          if (i >= 0) setPage(i);
        };
        doc.addEventListener("focusin", syncStage);
        doc.addEventListener("click", syncStage);
      }
      const start = stages.findIndex(s => s.canBeStartStage);
      if (start >= 0) setPage(start);
    }

    /* ② 作答：所有題型都用 xAPI */
    H5P.externalDispatcher.on("xAPI", e => {
      const st = e.data.statement;
      emit("xapi", st);
      const verb = st.verb.id.split("/").pop();
      if (verb !== "answered") return;
      const from = libOf(st);
      if (CONTAINERS.includes(from)) return;                      // 容器的總結不算一題
      const def = st.object && st.object.definition || {};
      const s = st.result && st.result.score || {};
      const ext = st.object.definition && st.object.definition.extensions || {};
      const id = ext["http://h5p.org/x-api/h5p-subContentId"] || st.object.id;
      const r = {
        time: new Date().toLocaleTimeString("zh-TW", { hour12: false }),
        page: pageIndex + 1,
        question: strip(pick(def.description)) || strip(pick(def.name)) || from,
        response: st.result && st.result.response || "",
        correct: st.result && st.result.success != null ? !!st.result.success : s.max > 0 && s.raw === s.max,
        score: s.raw || 0, max: s.max || 0,
        type: def.interactionType || from, id
      };
      records.push(r);
      latest.set(id, r);
      emit("answer", r);
    });

    emit("ready", { library: lib, kind, title, pages, stages });
  }

  /* ---------- p5.js → H5P ---------- */
  function goTo(i) {
    if (!inst) return;
    if (kind === "cp") inst.jumpToSlide(i);
    else if (kind === "ib") inst.trigger("newChapter", {
      h5pbookid: inst.contentId,
      chapter: "h5p-interactive-book-chapter-" + inst.params.chapters[i].subContentId, section: 0 });
    else if (kind === "iv") { const b = inst._bridgeBookmarks[i]; if (b) { inst.video.seek(b.time); inst.video.play(); } }
    else if (kind === "bs") inst.trigger("navigated", { nextContentId: i });
    else if (kind === "qs") {
      // 題組：按下方的進度點最穩；沒有進度點就用 moveQuestion（往前／往後幾題）
      const dot = inst._bridgeDoc && inst._bridgeDoc.querySelectorAll(".progress-dot")[i];
      if (dot) dot.click(); else inst.moveQuestion(i - Math.max(pageIndex, 0));
    }
    else if (kind === "gm") {
      const stage = stages[i];
      const button = stage && inst._bridgeDoc && inst._bridgeDoc.getElementById(`stage-button-${stage.id}`);
      if (button) button.click();
      else console.warn("找不到這個 Game Map 關卡：", i);
    }
    else console.warn("這個題型沒有『頁』可以跳：", lib);
  }
  function reset() {
    if (!inst) return;
    records.length = 0; latest.clear();
    if (kind === "bs") inst.trigger("restarted");
    else if (inst.resetTask) inst.resetTask();
    emit("page", { index: Math.max(pageIndex, 0), total: pages.length, label: pages[pageIndex] || "" });
  }
  const showSolutions = () => inst && inst.showSolutions && inst.showSolutions();
  function score() {
    // 有些題型（互動書、簡報）自己會算總分；沒有就用作答紀錄加總
    let sc = 0, mx = 0;
    latest.forEach(r => { sc += r.score; mx += r.max; });
    if (inst && inst.getMaxScore && inst.getScore) {
      try { const m = inst.getMaxScore(), g = inst.getScore(); if (m && typeof g === "number") { mx = m; sc = g; } } catch (e) {}
    }
    return { score: sc, max: mx };
  }
  function toCSV() {
    const head = ["時間", "頁", "題目", "作答", "對錯", "得分", "滿分", "題型"];
    const q = v => `"${String(v).replace(/"/g, '""')}"`;
    return "﻿" + [head, ...records.map(r => [r.time, r.page, r.question, r.response, r.correct ? "對" : "錯", r.score, r.max, r.type])]
      .map(row => row.map(q).join(",")).join("\n");
  }

  return {
    on, attach, goTo, reset, showSolutions, score, toCSV, records,
    get kind() { return kind; }, get library() { return lib; }, get pages() { return pages; },
    get page() { return pageIndex; }, get instance() { return inst; }
  };
})();
```
:::
:::info
**index.html**
```html=
<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>H5P × p5.js 萬用專案</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1 id="page-title">H5P × p5.js 萬用專案</h1>
    <!-- 切換內容：網址加 ?c=examples/branching 也可以 -->
    <label class="switch">內容
      <select id="content-select">
        <option value="main">我的內容（h5p/main）</option>
        <option value="examples/video">範例：互動影片</option>
        <option value="examples/presentation">範例：互動簡報</option>
        <option value="examples/book">範例：互動書</option>
        <option value="examples/branching">範例：分支情境</option>
        <option value="examples/quiz">範例：題組（多題測驗）</option>
        <option value="examples/game-map">範例：Game Map（地圖闖關）</option>
      </select>
    </label>
  </header>

  <main>
    <!-- 左：H5P（iframe 會放在這裡） -->
    <section id="h5p-area">
      <div id="h5p-container"></div>
    </section>

    <!-- 右：p5.js 畫布 -->
    <section id="p5-area">
      <div id="p5-holder"></div>
    </section>

    <!-- 下：作答紀錄 -->
    <section id="log-area">
      <div class="log-head">
        <h2>作答紀錄</h2>
        <button id="btn-csv" type="button">匯出 CSV</button>
      </div>
      <table id="log"><thead><tr><th>時間</th><th>頁</th><th>題目</th><th>作答</th><th>對錯</th><th>得分</th></tr></thead><tbody></tbody></table>
    </section>

    <!-- 檢查報告：有問題時才會出現 -->
    <section id="check-area" hidden>
      <h2>H5P 載入檢查</h2>
      <pre id="check-report"></pre>
      <button id="btn-copy" type="button">複製報告給 AI</button>
    </section>
  </main>

  <script src="h5p-player/main.bundle.js"></script>
  <script src="h5p-check.js"></script>
  <script src="bridge.js"></script>
  <script src="lib/p5.min.js"></script>
  <script src="sketch.js"></script>
  <script>
  /* =========================================================
     H5P 載入（老師已寫好；換內容只要改 H5P_CONTENT 或用上面的選單）
     ========================================================= */
  const H5P_ROOT = "h5p";
  const LIBRARIES = H5P_ROOT + "/libraries";          // ★ 所有內容共用同一個函數庫資料夾
  const Standalone = window.H5PStandalone;            // ★ 先存起來：載入後全域變數會被換掉

  const params = new URLSearchParams(location.search);
  const H5P_CONTENT = params.get("c") || "main";
  const select = document.getElementById("content-select");
  select.value = H5P_CONTENT;
  if (select.value !== H5P_CONTENT) select.add(new Option(H5P_CONTENT, H5P_CONTENT, true, true));
  select.onchange = () => { location.search = "?c=" + encodeURIComponent(select.value); };

  function showCheck(text) {
    document.getElementById("check-area").hidden = false;
    document.getElementById("check-report").textContent = text;
  }
  document.getElementById("btn-copy").onclick = () =>
    navigator.clipboard.writeText(document.getElementById("check-report").textContent);

  async function loadH5P() {
    const path = `${H5P_ROOT}/${H5P_CONTENT}`;
    // ① 先檢查：缺函數庫、h5p.json 沒列齊、影片找不到，都在這裡說清楚
    const check = await H5PCheck.run(path, LIBRARIES);
    if (!check.ok) { showCheck(check.report); if (!check.h5p) return; }
    else if (check.warnings.length) showCheck(check.report);
    document.getElementById("page-title").textContent = check.h5p.title;

    // ② 載入（h5p-standalone 3.x）
    const el = document.getElementById("h5p-container");
    try {
      await new Standalone.H5P(el, {
        h5pJsonPath: new URL(path, location.href).href,   // ★ 用完整網址：影片才不會變成 http://主機h5p/...（少一個 /）
        librariesPath: LIBRARIES,                        // ★ 一定要寫，否則會去 path 底下找 → 404
        frameJs: "h5p-player/frame.bundle.js",
        frameCss: "h5p-player/styles/h5p.css",
        customCss: "h5p-fix.css"                         // ★ 改 iframe 裡的樣式只能用這個
      });
    } catch (e) {
      showCheck(check.report + "\n❌ H5P 載入失敗：" + e.message);
      return;
    }
    // ③ 等 iframe 裡的 H5P 真的建好
    const iframe = el.querySelector("iframe");
    const inner = await new Promise((resolve, reject) => {
      const t0 = Date.now();
      const t = setInterval(() => {
        const w = iframe && iframe.contentWindow;
        if (w && w.H5P && w.H5P.instances && w.H5P.instances.length) { clearInterval(t); resolve(w.H5P); }
        else if (Date.now() - t0 > 15000) { clearInterval(t); reject(new Error("15 秒內沒有建立題目，請按 F12 看 Console 的錯誤")); }
      }, 50);
    }).catch(e => { showCheck(check.report + "\n❌ " + e.message); });
    if (!inner) return;
    // ④ 交給 bridge.js
    H5PBridge.attach(inner, inner.instances[0], check.h5p.mainLibrary, check.h5p.title);
  }
  loadH5P();

  /* 作答紀錄表格與 CSV（學習4 可以請 AI 改） */
  H5PBridge.on("answer", r => {
    const tr = document.createElement("tr");
    tr.className = r.correct ? "ok" : "ng";
    [r.time, r.page, r.question, r.response, r.correct ? "✔" : "✘", `${r.score}/${r.max}`].forEach(v => {
      const td = document.createElement("td"); td.textContent = v; tr.appendChild(td);
    });
    document.querySelector("#log tbody").prepend(tr);
  });
  document.getElementById("btn-csv").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([H5PBridge.toCSV()], { type: "text/csv" }));
    a.download = "作答紀錄.csv"; a.click();
  };
  </script>
</body>
</html>
```
:::
:::info
**sketch.js**
```javascript=
/* =========================================================
   sketch.js：p5.js 起始畫面（任何 H5P 題型都能用）
   ---------------------------------------------------------
   已經會：
     - 顯示題型與分頁（頁籤點一下 → H5P 跳過去）
     - 互動影片顯示時間軸
     - 每作答一題就跳出一顆球（綠＝對、紅＝錯）
     - 右上角顯示得分圓環
     - 下方兩個按鈕：重新作答、顯示答案
   學習2～4 請 AI 依你的題型改寫這個檔案
   ========================================================= */
const KIND_NAME = { cp: "互動簡報", ib: "互動書", iv: "互動影片", bs: "分支情境", qs: "題組", gm: "Game Map", other: "其他題型" };
let info = { kind: "", library: "等待 H5P 載入…", title: "", pages: [] };
let page = { index: -1, total: 0, label: "" };
let time = null;
let balls = [];
let mapStages = [], mapNodes = [], canvasHeight = 420;
const pageResult = {};          // 第幾頁 → 'ok' / 'ng'
let tabs = [], buttons = [];

function setup() {
  const holder = document.getElementById("p5-holder");
  createCanvas(holder.clientWidth || 400, 420).parent(holder);
  textFont("sans-serif");

  H5PBridge.on("ready", d => {
    info = d;
    mapStages = d.stages || [];
    canvasHeight = d.kind === "gm" ? 470 : 420;
    resizeCanvas(holder.clientWidth || 400, canvasHeight);
  });
  H5PBridge.on("page", p => { page = p; });
  H5PBridge.on("time", t => { time = t; });
  H5PBridge.on("answer", r => {
    if (page.index >= 0) pageResult[page.index] = r.correct ? "ok" : "ng";
    balls.push({ x: random(40, width - 40), y: 120, vy: random(-3, -1), r: 22, ok: r.correct, label: r.correct ? "✔" : "✘" });
    if (balls.length > 30) balls.shift();
  });
}

function windowResized() {
  const holder = document.getElementById("p5-holder");
  resizeCanvas(holder.clientWidth || 400, canvasHeight);
}

function draw() {
  background(250, 251, 255);
  drawHeader();
  if (info.kind === "gm") drawGameMap();
  else drawTabs();
  if (info.kind === "iv") drawTimeline();
  if (info.kind !== "gm") drawBalls();
  drawScore();
  drawButtons();
}

function drawHeader() {
  noStroke(); fill(31, 59, 87); rect(0, 0, width, 54);
  fill(255); textSize(16); textAlign(LEFT, CENTER);
  text(KIND_NAME[info.kind] ? `${KIND_NAME[info.kind]}（${info.library}）` : info.library, 14, 18);
  fill(190, 210, 230); textSize(13);
  text(page.index >= 0 ? `目前：${page.label}` : "還沒有分頁資訊", 14, 38);
}

function drawTabs() {
  tabs = [];
  const n = info.pages.length;
  if (!n) return;
  const w = min(120, (width - 20) / n - 6);
  info.pages.forEach((label, i) => {
    const x = 10 + i * (w + 6), y = 64, h = 34;
    const cur = i === page.index;
    stroke(cur ? color(31, 59, 87) : 200); strokeWeight(cur ? 2 : 1);
    fill(pageResult[i] === "ok" ? color(214, 245, 226) : pageResult[i] === "ng" ? color(255, 224, 228) : cur ? color(232, 240, 250) : 255);
    rect(x, y, w, h, 6);
    noStroke(); fill(40); textSize(12); textAlign(CENTER, CENTER);
    text(fitText(label, w), x + w / 2, y + h / 2);
    tabs.push({ x, y, w, h, i });
  });
}

function drawGameMap() {
  mapNodes = [];
  if (!mapStages.length) return;

  const left = 24, top = 96, mapWidth = width - 48, mapHeight = 250;
  mapNodes = mapStages.map((stage, i) => ({
    i,
    x: left + constrain(stage.x, 0, 100) / 100 * mapWidth,
    y: top + constrain(stage.y, 0, 100) / 100 * mapHeight
  }));

  noStroke(); fill(70); textSize(12); textAlign(LEFT, CENTER);
  const score = H5PBridge.score();
  text(`地圖關卡　得分 ${score.score}/${score.max}`, 14, 72);

  stroke(190); strokeWeight(3);
  mapStages.forEach((stage, i) => {
    const from = mapNodes[i];
    stage.neighbors.forEach(value => {
      const j = Number(value), to = mapNodes[j];
      if (to && j > i) line(from.x, from.y, to.x, to.y);
    });
  });

  mapNodes.forEach((node, i) => {
    const current = i === page.index;
    const result = pageResult[i];
    stroke(current ? color(31, 59, 87) : 255);
    strokeWeight(current ? 3 : 1);
    fill(result === "ok" ? color(46, 170, 100) : result === "ng" ? color(230, 70, 90) : current ? color(79, 150, 210) : color(235));
    circle(node.x, node.y, 32);
    noStroke(); fill(result || current ? 255 : 70);
    textSize(12); textAlign(CENTER, CENTER); text(i + 1, node.x, node.y);
  });

  noStroke(); fill(70); textSize(12); textAlign(LEFT, CENTER);
  const label = page.index >= 0 ? mapStages[page.index].label : "點選地圖上的圓點開始";
  text(fitText(label, width - 28), 14, 374);
}

function drawTimeline() {
  if (!time || !time.duration) return;
  const x = 14, y = 110, w = width - 28;
  noStroke(); fill(225); rect(x, y, w, 8, 4);
  fill(79, 209, 197); rect(x, y, w * time.now / time.duration, 8, 4);
  fill(90); textSize(11); textAlign(RIGHT, TOP);
  text(`${time.now.toFixed(1)} / ${time.duration.toFixed(0)} 秒`, x + w, y + 12);
}

function drawBalls() {
  for (const b of balls) {
    b.vy += 0.25; b.y += b.vy;
    const floor = height - 70;
    if (b.y > floor - b.r) { b.y = floor - b.r; b.vy *= -0.55; }
    noStroke(); fill(b.ok ? color(46, 170, 100) : color(230, 70, 90));
    circle(b.x, b.y, b.r * 2);
    fill(255); textSize(16); textAlign(CENTER, CENTER); text(b.label, b.x, b.y + 1);
  }
}

function drawScore() {
  const s = H5PBridge.score();
  if (info.kind === "gm") return;
  const cx = width - 60, cy = 190, d = 80;
  noFill(); stroke(230); strokeWeight(10); circle(cx, cy, d);
  if (s.max) { stroke(255, 176, 32); arc(cx, cy, d, d, -HALF_PI, -HALF_PI + TWO_PI * s.score / s.max); }
  noStroke(); fill(40); textAlign(CENTER, CENTER); textSize(18);
  text(`${s.score}/${s.max}`, cx, cy);
  textSize(11); fill(110); text("得分", cx, cy + d / 2 + 14);
}

function drawButtons() {
  buttons = [
    { label: "重新作答", fn: () => { H5PBridge.reset(); balls = []; for (const k in pageResult) delete pageResult[k]; } },
    { label: "顯示答案", fn: () => H5PBridge.showSolutions() }
  ];
  buttons.forEach((b, i) => {
    b.x = 14 + i * 110; b.y = height - 50; b.w = 100; b.h = 36;
    const hover = mouseX > b.x && mouseX < b.x + b.w && mouseY > b.y && mouseY < b.y + b.h;
    noStroke(); fill(hover ? color(45, 85, 125) : color(31, 59, 87)); rect(b.x, b.y, b.w, b.h, 8);
    fill(255); textSize(14); textAlign(CENTER, CENTER); text(b.label, b.x + b.w / 2, b.y + b.h / 2);
  });
}

function mousePressed() {
  if (info.kind === "gm") {
    for (const node of mapNodes) {
      if (dist(mouseX, mouseY, node.x, node.y) < 20) return H5PBridge.goTo(node.i);
    }
  }
  for (const t of tabs) if (inside(t)) return H5PBridge.goTo(t.i);
  for (const b of buttons) if (inside(b)) return b.fn();
}
const inside = r => mouseX > r.x && mouseX < r.x + r.w && mouseY > r.y && mouseY < r.y + r.h;

function fitText(s, w) {
  s = String(s || "");
  if (textWidth(s) <= w - 10) return s;
  while (s.length > 1 && textWidth(s + "…") > w - 10) s = s.slice(0, -1);
  return s + "…";
}
```
:::
::::

![貼圖_1]()

---


## 作業檢核清單

> 完成 2 / 10 項（打包時間：2026/12/19 22:37:52）

- [x] 有詢問 AI 的筆記紀錄（1 段）
- [ ] 驗收條件全部通過（0 / 5）
- [ ] 筆記有網頁截圖（0 張）
- [x] 反思三題都寫了（3 / 3）
- [ ] h5p/main 是我自己的內容（不是範例）　*自行勾選*
- [ ] node tools/h5p.mjs check 全部通過　*自行勾選*
- [ ] 影片、圖片都放在 h5p/main/content 裡（沒有外部網址）　*自行勾選*
- [ ] 雙向串接都正常　*自行勾選*
- [ ] 總分正確、CSV 不亂碼　*自行勾選*
- [ ] 手機寬度不會左右捲動　*自行勾選*
