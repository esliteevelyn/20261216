/* =========================================================
   h5p-check.js：在瀏覽器裡檢查 H5P 內容缺什麼（老師提供，不要改）
   ---------------------------------------------------------
   H5PCheck.run(內容資料夾, 函數庫資料夾) → { ok, problems[], libs[], report }
   - 檢查 h5p.json、content/content.json 讀不讀得到
   - 內容用到的每個 "library": "X a.b" 是否都列在 h5p.json
   - 每個函數庫（含它需要的函數庫）在 libraries 裡找不找得到
   - 影片、圖片檔案是否存在；外部網址提醒
   report 是一段文字，可以整段複製給 AI
   ========================================================= */
const H5PCheck = (() => {
  const folderOf = d => `${d.machineName}-${d.majorVersion}.${d.minorVersion}`;
  const parseLib = s => { const m = /^([\w.]+) (\d+)\.(\d+)$/.exec(s); return m && { machineName: m[1], majorVersion: +m[2], minorVersion: +m[3] }; };

  // 讀 JSON；拿到 HTML（404 頁面）時說清楚
  async function getJSON(url) {
    let res;
    try { res = await fetch(url, { cache: "no-store" }); }
    catch (e) { return { error: "讀不到（請用 Live Server 開啟，不能直接點兩下開 index.html）" }; }
    const text = await res.text();
    if (!res.ok || text.trim().startsWith("<")) return { error: `找不到（HTTP ${res.status}）` };
    try { return { data: JSON.parse(text.replace(/^﻿/, "")) }; }
    catch (e) { return { error: "JSON 格式錯誤：" + e.message }; }
  }
  async function exists(url) {
    try { const r = await fetch(url, { method: "HEAD", cache: "no-store" }); return r.ok; } catch { return false; }
  }
  function walk(o, fn) {
    if (Array.isArray(o)) o.forEach(v => walk(v, fn));
    else if (o && typeof o === "object") { fn(o); Object.values(o).forEach(v => walk(v, fn)); }
  }

  async function run(contentPath, librariesPath) {
    const problems = [], warnings = [], libs = [];
    const hj = await getJSON(`${contentPath}/h5p.json`);
    if (hj.error) problems.push(`${contentPath}/h5p.json ${hj.error}`);
    const cj = await getJSON(`${contentPath}/content/content.json`);
    if (cj.error) problems.push(`${contentPath}/content/content.json ${cj.error}`);
    if (hj.error || cj.error) return finish();
    const h5p = hj.data, content = cj.data;

    const listed = new Map((h5p.preloadedDependencies || []).map(d => [folderOf(d), d]));
    const used = new Map();
    walk(content, o => { if (typeof o.library === "string") { const d = parseLib(o.library); if (d) used.set(folderOf(d), d); } });
    const unlisted = [...used.keys()].filter(k => !listed.has(k));
    if (unlisted.length) problems.push(`h5p.json 沒有列出內容用到的函數庫：${unlisted.join("、")}（會出現 Unable to find constructor）`);

    // 遞迴檢查每個函數庫
    const seen = new Set(), queue = [...listed.values(), ...used.values()];
    while (queue.length) {
      const d = queue.shift(), k = folderOf(d);
      if (seen.has(k)) continue;
      seen.add(k);
      const lj = await getJSON(`${librariesPath}/${k}/library.json`);
      if (lj.error) { problems.push(`${librariesPath}/${k} ${lj.error}（缺少這個函數庫，或資料夾版本號不同）`); continue; }
      libs.push(k);
      (lj.data.preloadedDependencies || []).forEach(x => queue.push(x));
    }
    // 檔案
    const files = new Set();
    walk(content, o => { if (typeof o.path === "string" && o.mime) files.add(o.path); });
    for (const f of files) {
      if (/^https?:\/\//.test(f)) warnings.push(`外部網址 ${f}：網址失效或被擋就不會顯示，建議下載放進 ${contentPath}/content/`);
      else if (!(await exists(`${contentPath}/content/${f}`))) problems.push(`找不到檔案 ${contentPath}/content/${f}`);
    }
    return finish(h5p);

    function finish(h) {
      const lines = [
        "【H5P 檢查報告】",
        `內容資料夾：${contentPath}　函數庫資料夾：${librariesPath}`,
        h ? `標題：${h.title}　題型（mainLibrary）：${h.mainLibrary}` : "",
        h ? `h5p.json 列出：${(h.preloadedDependencies || []).map(folderOf).join("、")}` : "",
        `找到的函數庫：${libs.join("、") || "（無）"}`,
        ...problems.map(p => "❌ " + p),
        ...warnings.map(w => "⚠️ " + w),
        problems.length ? "" : "✅ 沒有發現缺少的函數庫"
      ].filter(Boolean);
      return { ok: problems.length === 0, problems, warnings, libs, h5p: h, report: lines.join("\n") };
    }
  }
  return { run };
})();
