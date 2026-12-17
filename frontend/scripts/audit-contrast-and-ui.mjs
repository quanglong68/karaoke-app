#!/usr/bin/env node
/**
 * Karaoke Battle Automated WCAG 2.1 Contrast, Overflow & Clipping Auditor
 *
 * Usage:
 *   node scripts/audit-contrast-and-ui.mjs --url https://karaoke.adapt.id.vn
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";

const args = process.argv.slice(2);
function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx === -1) return fallback;
  return args[idx + 1] ?? true;
}
const hasFlag = (flag) => args.includes(flag);

const BASE_URL = (getArg("--url", "https://karaoke.adapt.id.vn")).replace(/\/+$/, "");
const OUT_FILE = getArg("--out", null);
const FAIL_ON_VIOLATION = !hasFlag("--no-fail");

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Could not find Chrome/Chromium binary.");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.seq = 0;
    this.pending = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", (err) => reject(err));
      ws.addEventListener("message", (evt) => {
        const msg = JSON.parse(String(evt.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        }
      });
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const out = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.text || JSON.stringify(out.exceptionDetails));
    }
    return out.result?.value;
  }
  close() {
    try { this.ws?.close(); } catch {}
  }
}

const AUDIT_JS = `(() => {
  const BASE_BG = [245, 236, 217];
  function parseRgba(str) {
    if (!str || str === 'transparent') return [0, 0, 0, 0];
    const m = str.match(/rgba?\\(\\s*([\\d.]+)\\s*,\\s*([\\d.]+)\\s*,\\s*([\\d.]+)(?:\\s*,\\s*([\\d.]+))?\\s*\\)/i);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }
  function blend(top, bottom) {
    const a = top[3];
    if (a >= 0.999) return [top[0], top[1], top[2], 1];
    if (a <= 0.001) return bottom;
    return [top[0]*a + bottom[0]*(1-a), top[1]*a + bottom[1]*(1-a), top[2]*a + bottom[2]*(1-a), 1];
  }
  function luminance([r, g, b]) {
    const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrast(fg, bg) {
    const l1 = luminance(fg), l2 = luminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    const layers = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      const op = Number(cs.opacity);
      const bg = parseRgba(cs.backgroundColor);
      if (bg && bg[3] > 0.01) {
        layers.push([bg[0], bg[1], bg[2], bg[3] * op]);
        if (bg[3] * op >= 0.99) break;
      }
      cur = cur.parentElement;
    }
    let acc = [BASE_BG[0], BASE_BG[1], BASE_BG[2], 1];
    for (let i = layers.length - 1; i >= 0; i--) acc = blend(layers[i], acc);
    return acc;
  }
  function isHidden(el) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.01) return true;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return true;
    let p = el.parentElement;
    while (p && p.nodeType === 1) {
      const pcs = getComputedStyle(p);
      if (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) <= 0.01) return true;
      p = p.parentElement;
    }
    return false;
  }
  function desc(el) {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).slice(0,4).map(c=>'.'+c).join('') : '';
    return el.tagName.toLowerCase() + (el.id ? '#'+el.id : '') + cls;
  }
  const contrastIssues = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const hasTxt = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
    if (!hasTxt || ['SCRIPT','STYLE','NOSCRIPT','SVG','OPTION'].includes(el.tagName) || el.closest('svg') || isHidden(el)) continue;
    const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    if (!text || !/[0-9A-Za-zÀ-ỹ]/u.test(text)) continue;
    const cs = getComputedStyle(el);
    const rawFg = parseRgba(cs.color);
    if (!rawFg) continue;
    const bg = effectiveBg(el);
    const fg = blend([rawFg[0], rawFg[1], rawFg[2], rawFg[3]], bg);
    const ratio = contrast(fg, bg);
    const fs = parseFloat(cs.fontSize) || 14;
    const fw = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
    const isDisabled = Boolean(el.closest('button:disabled, input:disabled, [aria-disabled="true"]'));
    const req = isDisabled ? 2.6 : (isLarge ? 3.0 : 4.5);
    if (ratio < req) {
      const k = desc(el) + '|' + text.slice(0, 35);
      if (seen.has(k)) continue;
      seen.add(k);
      contrastIssues.push({ selector: desc(el), text: text.slice(0, 80), ratio: Number(ratio.toFixed(2)), required: req, fg: 'rgb('+fg.slice(0,3).map(Math.round).join(',')+')', bg: 'rgb('+bg.slice(0,3).map(Math.round).join(',')+')' });
    }
  }
  const clippedControls = [];
  for (const c of document.querySelectorAll('button, a, [role="tab"], input:not([type="hidden"])')) {
    if (isHidden(c)) continue;
    const r = c.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    let inScroll = false, p = c.parentElement;
    while (p && p !== document.body) {
      const ov = getComputedStyle(p).overflowX;
      if (ov === 'auto' || ov === 'scroll') { inScroll = true; break; }
      p = p.parentElement;
    }
    if (inScroll) continue;
    if (r.right > window.innerWidth + 3 || r.left < -3) {
      clippedControls.push({ selector: desc(c), text: (c.innerText || c.getAttribute('aria-label') || '').trim().slice(0,50), left: Math.round(r.left), right: Math.round(r.right), innerWidth: window.innerWidth });
    }
  }
  return {
    url: location.href,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    contrastIssues,
    clippedControls,
  };
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const chrome = spawn(
    findChrome(),
    ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${await (async () => { globalThis._p = await getFreePort(); return globalThis._p; })()}`, `--user-data-dir=${(globalThis._d = fs.mkdtempSync(path.join(os.tmpdir(), "kb-audit-")))}`, "about:blank"],
    { stdio: "ignore" },
  );
  let client;
  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const tabs = await (await fetch(`http://127.0.0.1:${globalThis._p}/json/list`)).json();
        const page = tabs.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(250);
    }
    if (!wsUrl) throw new Error("CDP timeout");
    client = new CdpClient(wsUrl);
    await client.connect();
    await client.send("Page.enable");
    await client.send("Runtime.enable");

    const vps = [
      { id: "desktop-1366", width: 1366, height: 768, mobile: false },
      { id: "mobile-390", width: 390, height: 844, mobile: true },
      { id: "mobile-320", width: 320, height: 568, mobile: true },
    ];
    const findings = [];
    for (const vp of vps) {
      await client.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile });
      // 1. Auth gate
      await client.send("Page.navigate", { url: `${BASE_URL}/` });
      await sleep(1200);
      await client.eval(`localStorage.clear()`);
      await client.send("Page.navigate", { url: `${BASE_URL}/` });
      await sleep(1200);
      findings.push({ screen: "AuthGate", viewport: vp.id, ...(await client.eval(AUDIT_JS)) });

      // 2. Guest Lobby
      await client.eval(`(() => { localStorage.setItem("userName", "QAAuditor"); localStorage.setItem("kb_guest_mode", "1"); })()`);
      await client.send("Page.navigate", { url: `${BASE_URL}/` });
      await sleep(1200);
      findings.push({ screen: "GuestLobby", viewport: vp.id, ...(await client.eval(AUDIT_JS)) });

      // 3. Open Solo modal
      await client.eval(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('Thử thách Solo')); if (b) b.click(); })()`);
      await sleep(700);
      findings.push({ screen: "SoloModal", viewport: vp.id, ...(await client.eval(AUDIT_JS)) });

      // 4. 404 page
      await client.send("Page.navigate", { url: `${BASE_URL}/khong-ton-tai-audit` });
      await sleep(1000);
      findings.push({ screen: "NotFound404", viewport: vp.id, ...(await client.eval(AUDIT_JS)) });
    }

    if (OUT_FILE) fs.writeFileSync(OUT_FILE, JSON.stringify(findings, null, 2), "utf8");
    let totalContrast = 0, totalOverflow = 0, totalClipped = 0;
    for (const f of findings) {
      totalContrast += f.contrastIssues.length;
      if (f.overflowX) totalOverflow++;
      totalClipped += f.clippedControls.length;
      if (f.contrastIssues.length || f.overflowX || f.clippedControls.length) {
        console.log(`[${f.screen} | ${f.viewport}] contrast=${f.contrastIssues.length} overflow=${f.overflowX} (${f.scrollWidth}/${f.innerWidth}) clipped=${f.clippedControls.length}`);
        for (const c of f.contrastIssues) console.log(`  CONTRAST ratio=${c.ratio}/${c.required} fg=${c.fg} bg=${c.bg} | ${c.selector} | "${c.text}"`);
        for (const cl of f.clippedControls) console.log(`  CLIP: ${cl.selector} "${cl.text}" [${cl.left}..${cl.right}/${cl.innerWidth}]`);
      }
    }
    console.log(`\n=== KARAOKE AUDIT SUMMARY === contrast=${totalContrast} overflow=${totalOverflow} clipped=${totalClipped}`);
    if (FAIL_ON_VIOLATION && (totalContrast > 0 || totalOverflow > 0 || totalClipped > 0)) process.exitCode = 1;
  } finally {
    client?.close();
    try { chrome.kill("SIGKILL"); } catch {}
    try { fs.rmSync(globalThis._d, { recursive: true, force: true }); } catch {}
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
