#!/usr/bin/env node
/* =========================================================
   tools/h5p.mjs：H5P 函數庫小幫手（不用安裝任何套件，Node 18 以上即可）
   ---------------------------------------------------------
   node tools/h5p.mjs check  [內容資料夾]        檢查缺哪些函數庫、h5p.json 有沒有列齊
   node tools/h5p.mjs fix    [內容資料夾]        自動把用到的函數庫補進 h5p.json
   node tools/h5p.mjs import 檔案.h5p [內容資料夾]  拆開 .h5p：內容放進資料夾，函數庫放進 h5p/libraries
   node tools/h5p.mjs list                       列出 h5p/libraries 已經有的函數庫
   內容資料夾預設是 h5p/main
   ========================================================= */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIBS = path.join(ROOT, "h5p", "libraries");
const DEFAULT_DIR = path.join(ROOT, "h5p", "main");
const readJSON = f => JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, ""));
const writeJSON = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + "\n");
const folderOf = d => `${d.machineName}-${d.majorVersion}.${d.minorVersion}`;
const parseLib = s => { const m = /^([\w.]+) (\d+)\.(\d+)$/.exec(s); return m && { machineName: m[1], majorVersion: +m[2], minorVersion: +m[3] }; };

/* ---------- 讀 h5p/libraries 有哪些 ---------- */
function installed() {
  if (!fs.existsSync(LIBS)) return [];
  return fs.readdirSync(LIBS).filter(n => fs.existsSync(path.join(LIBS, n, "library.json")));
}

/* ---------- 找出 content.json 裡用到的所有 "library": "X a.b" ---------- */
function contentLibs(obj, set = new Map()) {
  if (Array.isArray(obj)) obj.forEach(o => contentLibs(o, set));
  else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      if (k === "library" && typeof v === "string") { const d = parseLib(v); if (d) set.set(folderOf(d), d); }
      else contentLibs(v, set);
    }
  }
  return set;
}
/* ---------- 找出 content.json 裡用到的檔案（影片、圖片、聲音） ---------- */
function contentFiles(obj, out = []) {
  if (Array.isArray(obj)) obj.forEach(o => contentFiles(o, out));
  else if (obj && typeof obj === "object") {
    if (typeof obj.path === "string" && (obj.mime || /\.\w{2,4}(#tmp)?$/.test(obj.path))) out.push(obj.path);
    Object.values(obj).forEach(v => contentFiles(v, out));
  }
  return out;
}

/* ---------- 主要檢查 ---------- */
function analyze(dir) {
  const r = { dir, errors: [], warnings: [], missing: [], unlisted: [], mismatch: [], ok: [] };
  const hp = path.join(dir, "h5p.json"), cp = path.join(dir, "content", "content.json");
  if (!fs.existsSync(hp)) { r.errors.push(`找不到 ${rel(hp)}（內容資料夾裡要有 h5p.json）`); return r; }
  if (!fs.existsSync(cp)) { r.errors.push(`找不到 ${rel(cp)}（內容要放在 content/content.json）`); return r; }
  const h5p = readJSON(hp), content = readJSON(cp);
  r.h5p = h5p; r.content = content;
  r.title = h5p.title; r.mainLibrary = h5p.mainLibrary;
  const have = new Set(installed());
  const listed = new Map((h5p.preloadedDependencies || []).map(d => [folderOf(d), d]));
  const used = contentLibs(content);
  const main = (h5p.preloadedDependencies || []).find(d => d.machineName === h5p.mainLibrary);
  if (!main) r.errors.push(`h5p.json 的 preloadedDependencies 沒有列出主程式 ${h5p.mainLibrary}`);

  // 1) 內容用到、但 h5p.json 沒列的 → 會出現 Unable to find constructor
  for (const [k, d] of used) if (!listed.has(k)) r.unlisted.push(d);

  // 2) 遞迴找出全部需要的函數庫
  const need = new Map(), queue = [...listed.values(), ...used.values()];
  while (queue.length) {
    const d = queue.shift(), k = folderOf(d);
    if (need.has(k)) continue;
    need.set(k, d);
    const lj = path.join(LIBS, k, "library.json");
    if (!fs.existsSync(lj)) continue;
    const lib = readJSON(lj);
    for (const dd of lib.preloadedDependencies || []) queue.push(dd);
  }
  for (const [k, d] of need) {
    if (have.has(k)) { r.ok.push(k); continue; }
    const same = [...have].filter(n => n.startsWith(d.machineName + "-" + d.majorVersion + "."));
    if (same.length) r.mismatch.push({ need: k, have: same, dep: d });
    else r.missing.push(k);
  }
  // 3) 影片、圖片等檔案
  for (const f of new Set(contentFiles(content))) {
    if (/^https?:\/\//.test(f)) r.warnings.push(`外部網址：${f}（網址失效或被擋就不會顯示，建議下載放進 content/ 資料夾）`);
    else if (!fs.existsSync(path.join(dir, "content", f.replace(/#tmp$/, "")))) r.errors.push(`找不到檔案 content/${f}`);
  }
  return r;
}
const rel = p => path.relative(ROOT, p).split(path.sep).join("/");

function report(r) {
  console.log(`\n📦 內容資料夾：${rel(r.dir)}`);
  if (r.title) console.log(`   標題：${r.title}　題型：${r.mainLibrary}`);
  r.errors.forEach(e => console.log("❌ " + e));
  if (r.unlisted.length) {
    console.log(`❌ 內容用到但 h5p.json 沒列（會出現 Unable to find constructor）：`);
    r.unlisted.forEach(d => console.log("   - " + folderOf(d)));
    console.log("   → 執行 node tools/h5p.mjs fix 自動補上");
  }
  if (r.mismatch.length) {
    console.log(`⚠️ 版本不同（資料夾名稱要和 h5p.json 寫的版本一模一樣）：`);
    r.mismatch.forEach(m => console.log(`   - 需要 ${m.need}，但 libraries 裡是 ${m.have.join("、")}`));
    console.log("   → 執行 fix 會改成使用已有的較新版本（同一個主版本號，通常相容）");
  }
  if (r.missing.length) {
    console.log(`❌ h5p/libraries 缺少函數庫（會出現 404 或 Unexpected token '<'）：`);
    r.missing.forEach(k => console.log("   - " + k));
    console.log("   → 用 Lumi 或 H5P 網站把含有這個題型的內容「匯出 .h5p」，再執行 node tools/h5p.mjs import 檔案.h5p");
  }
  r.warnings.forEach(w => console.log("⚠️ " + w));
  const bad = r.errors.length + r.unlisted.length + r.missing.length + r.mismatch.length;
  console.log(bad ? `\n共 ${bad} 個問題需要處理。` : `\n✅ 全部通過：共需要 ${r.ok.length} 個函數庫，都已經在 h5p/libraries。`);
  return bad;
}

function fix(dir) {
  const r = analyze(dir);
  if (r.errors.length && !r.h5p) return report(r);
  const h5p = r.h5p;
  let changed = 0;
  // 版本不同：改用已有的版本（同主版本、選最新的次版本）
  const remap = {};
  for (const m of r.mismatch) {
    const best = m.have.sort((a, b) => +b.split(".").pop() - +a.split(".").pop())[0];
    remap[`${m.dep.machineName} ${m.dep.majorVersion}.${m.dep.minorVersion}`] = `${m.dep.machineName} ${best.split("-").pop()}`;
  }
  if (Object.keys(remap).length) {
    let text = fs.readFileSync(path.join(dir, "content", "content.json"), "utf8");
    for (const [a, b] of Object.entries(remap)) { text = text.split(`"${a}"`).join(`"${b}"`); console.log(`🔧 內容裡的 ${a} 改成 ${b}`); }
    fs.writeFileSync(path.join(dir, "content", "content.json"), text);
    for (const d of h5p.preloadedDependencies) {
      const key = `${d.machineName} ${d.majorVersion}.${d.minorVersion}`;
      if (remap[key]) { const v = remap[key].split(" ")[1].split("."); d.majorVersion = +v[0]; d.minorVersion = +v[1]; changed++; }
    }
    writeJSON(path.join(dir, "h5p.json"), h5p);
    changed++;
  }
  // 內容用到的全部列進 h5p.json
  const again = analyze(dir);
  const listedNow = new Set(h5p.preloadedDependencies.map(folderOf));
  for (const d of again.unlisted) {
    if (listedNow.has(folderOf(d))) continue;
    h5p.preloadedDependencies.push({ machineName: d.machineName, majorVersion: d.majorVersion, minorVersion: d.minorVersion });
    console.log(`🔧 h5p.json 補上 ${folderOf(d)}`);
    changed++;
  }
  if (changed) writeJSON(path.join(dir, "h5p.json"), h5p);
  else console.log("h5p.json 不需要修改。");
  return report(analyze(dir));
}

/* ---------- 簡單的 zip 解壓（.h5p 就是 zip） ---------- */
function unzip(file) {
  const buf = fs.readFileSync(file);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("這不是 zip / .h5p 檔");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString("utf8").replace(/\\/g, "/");
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.slice(start, start + csize);
    entries.push({ name, data: () => (method === 8 ? zlib.inflateRawSync(raw) : raw) });
  }
  return entries;
}

function importH5P(file, dir) {
  if (!file || !fs.existsSync(file)) { console.log("❌ 找不到檔案：" + file); return 1; }
  const entries = unzip(file);
  if (!entries.some(e => e.name === "h5p.json")) { console.log("❌ 這個檔案裡沒有 h5p.json，不是 H5P 匯出檔"); return 1; }
  const have = new Set(installed());
  const added = new Set(), skipped = new Set();
  // 先清掉舊內容（只清 h5p.json 和 content/）
  fs.rmSync(path.join(dir, "content"), { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const e of entries) {
    const top = e.name.split("/")[0];
    let dest;
    if (e.name === "h5p.json" || top === "content") dest = path.join(dir, e.name);
    else if (/^[\w.]+-\d+\.\d+$/.test(top)) {
      if (have.has(top)) { skipped.add(top); continue; }
      added.add(top);
      dest = path.join(LIBS, e.name);
    } else continue;
    if (!path.resolve(dest).startsWith(ROOT)) continue;      // 安全：不寫到專案外面
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.data());
  }
  console.log(`📥 已匯入 ${path.basename(file)} → ${rel(dir)}`);
  if (added.size) console.log(`➕ 新增函數庫 ${added.size} 個：${[...added].join("、")}`);
  if (skipped.size) console.log(`↩️ 已經有、略過 ${skipped.size} 個`);
  return fix(dir);
}

/* ---------- 指令 ---------- */
const [cmd, a, b] = process.argv.slice(2);
const dirArg = x => (x ? path.resolve(x) : DEFAULT_DIR);
let code = 0;
if (cmd === "check") code = report(analyze(dirArg(a)));
else if (cmd === "fix") code = fix(dirArg(a));
else if (cmd === "import") code = importH5P(a, dirArg(b));
else if (cmd === "list") {
  for (const n of installed().sort()) {
    const j = readJSON(path.join(LIBS, n, "library.json"));
    console.log(`${n.padEnd(34)} ${j.title || ""}${j.runnable ? "（可單獨當題型）" : ""}`);
  }
} else {
  console.log("用法：node tools/h5p.mjs check|fix|list  或  node tools/h5p.mjs import 檔案.h5p [內容資料夾]");
}
process.exitCode = code ? 1 : 0;
