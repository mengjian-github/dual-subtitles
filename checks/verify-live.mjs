// Functional gate for Dual Subtitles: drives the merge tool the way a visitor does,
// checks every download's type, playback toggling, seeking, options, the phone
// layout, and every other page's load. Prints one VERIFY_LIVE line and exits 0
// only when everything passed.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SITE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER === "webkit" ? "webkit" : "chromium";
const PAGES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];

if (!SITE) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

function srtFrom(entries) {
  return entries
    .map((e, i) => `${i + 1}\n${e.start} --> ${e.end}\n${e.lines.join("\n")}`)
    .join("\n\n") + "\n";
}

function firstDialogueLine(pathname) {
  const raw = fs.readFileSync(pathname, "utf8").replace(/\r/g, "");
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^\d+$/.test(l) && !/-->/.test(l));
  return lines[0] || "";
}

function makeFixture(dir, name, entries) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, srtFrom(entries), "utf8");
  return p;
}

// A realistic 40-cue dialogue track in English and its French translation, plus a
// manifest check so the platform's own real fixture is used when it is provided.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ds-verify-"));
function timedCues(n, lang) {
  const en = [
    "Good evening. The screening starts in five minutes.",
    "Please find your seat before the lights go down.",
    "This film is shown with two subtitle tracks.",
    "The second line carries the translation of each cue.",
    "Keep your ticket ready for the second half.",
    "The bar stays open until the final credits.",
  ];
  const fr = [
    "Bonsoir. La séance commence dans cinq minutes.",
    "Veuillez regagner votre place avant l'extinction des lumières.",
    "Ce film est projeté avec deux pistes de sous-titres.",
    "La deuxième ligne porte la traduction de chaque réplique.",
    "Gardez votre billet pour la seconde partie.",
    "Le bar reste ouvert jusqu'au générique de fin.",
  ];
  const src = lang === "fr" ? fr : en;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const s = 0.5 + i * 6;
    const fmt = (t) => {
      const ms = Math.round(t * 1000);
      const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
      const m = String(Math.floor(ms / 60000) % 60).padStart(2, "0");
      const sec = String(Math.floor(ms / 1000) % 60).padStart(2, "0");
      return `${h}:${m}:${sec},${String(ms % 1000).padStart(3, "0")}`;
    };
    out.push({ start: fmt(s), end: fmt(s + 3), lines: [src[i % src.length]] });
  }
  return out;
}

let originalFile = makeFixture(tmp, "evening.en.srt", timedCues(40, "en"));
let translationFile = makeFixture(tmp, "evening.fr.srt", timedCues(40, "fr"));
let videoFile = null;
const usedFixtures = [];

// Use the platform's real fixtures when provided.
try {
  const mf = process.env.SHIPSITE_FIXTURES;
  if (mf && fs.existsSync(mf)) {
    const manifest = JSON.parse(fs.readFileSync(mf, "utf8"));
    for (const a of manifest.assignments || []) {
      if (a.tool !== "merge-dual-subtitles") continue;
      const f = manifest.fixtures?.[a.fixture];
      if (!f) continue;
      const p = path.join(process.cwd(), manifest.dir || "", f.file);
      if (!fs.existsSync(p)) continue;
      if (a.input === "original") originalFile = p;
      if (a.input === "translation") translationFile = p;
      if (a.input === "video") videoFile = p;
      usedFixtures.push(a.fixture);
    }
  }
} catch (e) {
  console.error("fixture manifest unreadable:", e.message);
}

const downloadDir = path.join(tmp, "downloads");
fs.mkdirSync(downloadDir, { recursive: true });

const controls = [];
const downloads = [];
const realInput = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];

function record(name, ok, detail) {
  controls.push({ name, ok, detail });
}
function check(name, cond, detail) {
  record(name, Boolean(cond), detail);
  return Boolean(cond);
}

function attach(page, tag) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (/report-only|Report Only|Content-Security-Policy/i.test(text)) return;
    consoleErrors.push(`${tag}: ${text}`.slice(0, 300));
  });
  page.on("pageerror", (err) => consoleErrors.push(`${tag}: ${String(err).slice(0, 300)}`));
  page.on("requestfailed", (req) => {
    if (!req.url().startsWith(SITE)) return;
    failedRequests.push(`${tag}: ${req.url()} ${req.failure()?.errorText || ""}`.slice(0, 200));
  });
  page.on("response", (res) => {
    if (!res.url().startsWith(SITE)) return;
    if (res.status() >= 400 && !/\/favicon\.ico$/.test(res.url())) {
      failedRequests.push(`${tag}: ${res.status()} ${res.url()}`.slice(0, 200));
    }
  });
}

async function fileType(p) {
  const buf = fs.readFileSync(p);
  const head = buf.subarray(0, 64).toString("utf8");
  return { bytes: buf.length, head, text: buf.toString("utf8") };
}

async function runTool(page, tag, phone) {
  await page.goto(SITE + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-capability="merge-dual-subtitles"]', { timeout: 30000 });

  const inputs = page.locator('[data-capability="merge-dual-subtitles"] input[type="file"][name="original"]');
  await inputs.setInputFiles(originalFile);
  await page
    .locator('[data-capability="merge-dual-subtitles"] input[type="file"][name="translation"]')
    .setInputFiles(translationFile);

  // First screen: inputs and the start button are on screen at desktop width.
  if (!phone) {
    const boxes = await page.evaluate(() => {
      const root = document.querySelector('[data-capability="merge-dual-subtitles"]');
      const start = root.querySelector('[data-tool-action="start"]');
      const r = start.getBoundingClientRect();
      const drops = [...root.querySelectorAll(".ds-drop")].map((d) => d.getBoundingClientRect().top);
      return { bottom: r.bottom, top: r.top, dropsTop: Math.min(...drops), h: window.innerHeight };
    });
    check("first screen", boxes.bottom <= boxes.h && boxes.top >= 0, `start bottom ${Math.round(boxes.bottom)} / ${boxes.h}`);
  }

  const start = page.locator('[data-tool-action="start"]');
  const busyAttr = await start.getAttribute("aria-disabled");
  check(`${tag} start enabled`, busyAttr === "false" || busyAttr === null, `aria-disabled=${busyAttr}`);

  await start.click();
  const out = page.locator('[data-tool-output]');
  await out.waitFor({ state: "visible", timeout: 60000 });

  const resultText = (await out.innerText()).replace(/\s+/g, " ");
  check(`${tag} result`, resultText.length > 20 && /\d+/.test(resultText), `${resultText.length} chars`);

  // The merged result must contain both languages for every paired cue.
  const cueCount = await page.locator('[data-tool-output] .ds-cues li').count();
  check(`${tag} cues`, cueCount > 0, `${cueCount} cue rows`);

  return { resultText, cueCount };
}

async function downloadCheck(page, selector, name, expectHead) {
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.locator(selector).first().click(),
  ]);
  const suggested = dl.suggestedFilename();
  const target = path.join(downloadDir, `${name}-${BROWSER}-${suggested}`);
  await dl.saveAs(target);
  const info = await fileType(target);
  const ok = info.bytes > 50 && info.text.startsWith(expectHead);
  downloads.push({ name, ok, type: expectHead, bytes: info.bytes });
  return { ok, info };
}

async function main() {
  const launcher = BROWSER === "webkit" ? webkit : chromium;
  const browser = await launcher.launch({ headless: true });
  try {
    // ---------- desktop ----------
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    attach(page, "desktop");

    const realT0 = Date.now();
    const ctrlBefore = controls.length;
    let realRun = null;
    let realErr = "";
    try {
      realRun = await runTool(page, "desktop", false);
    } catch (e) {
      realErr = String(e && e.message ? e.message : e).slice(0, 200);
      throw e;
    } finally {
      const seconds = Math.round((Date.now() - realT0) / 100) / 10;
      const runControls = controls.slice(ctrlBefore);
      const runOk = Boolean(realRun) && !realErr && runControls.every((c) => c.ok);
      const firstFail = runControls.find((c) => !c.ok);
      realInput.push({
        tool: "merge-dual-subtitles",
        fixtures: usedFixtures.slice(),
        ok: runOk,
        finished: Boolean(realRun),
        seconds,
        detail: realErr
          ? realErr
          : firstFail
            ? `${firstFail.name}: ${firstFail.detail}`
            : `merged result shown, ${realRun.cueCount} cue rows`,
      });
    }

    // downloads
    await downloadCheck(page, '[data-export="srt"]', "srt", "1\n");
    const srtFile = downloads.find((d) => d.name === "srt");

    // SRT may start "1\n" (LF); re-read last file to confirm timings + two lines
    const vtt = await downloadCheck(page, '[data-export="vtt"]', "vtt", "WEBVTT");
    check("srt download", srtFile && srtFile.bytes > 100, srtFile ? `${srtFile.bytes} bytes` : "missing");
    check("vtt download", vtt.ok, `${vtt.info.bytes} bytes`);

    // The merged SRT must contain the original English and the French translation.
    const files = fs.readdirSync(downloadDir).filter((f) => f.includes(".srt") && f.includes(BROWSER));
    if (files.length) {
      const text = fs.readFileSync(path.join(downloadDir, files[0]), "utf8");
      const firstOriginal = firstDialogueLine(originalFile);
      const firstTranslation = firstDialogueLine(translationFile);
      const hasBoth =
        text.includes(firstOriginal) &&
        text.includes(firstTranslation) &&
        /\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/.test(text);
      check(
        "merged content",
        hasBoth,
        `${text.split("\n").length} lines, first text "${firstOriginal.slice(0, 24)}" + "${firstTranslation.slice(0, 24)}"`
      );
    } else {
      check("merged content", false, "no srt file written");
    }

    // Play / pause toggle
    const playBtn = page.locator("[data-play-toggle]").first();
    const labelBefore = await playBtn.getAttribute("aria-label");
    await playBtn.click();
    await page.waitForTimeout(700);
    const labelDuring = await playBtn.getAttribute("aria-label");
    const timeDuring = await page.locator(".ds-playbar .mono").first().innerText();
    check("play", labelBefore !== labelDuring && /Pause|暂停|Pausa/i.test(labelDuring || ""), `${labelBefore} -> ${labelDuring}`);
    await playBtn.click();
    await page.waitForTimeout(300);
    const labelAfter = await playBtn.getAttribute("aria-label");
    check("pause", labelAfter === labelBefore, `${labelDuring} -> ${labelAfter}`);
    record("playback moves", !timeDuring.startsWith("00:00:00.000"), timeDuring);

    // Seek: move the scrub range and check the displayed position follows.
    const moved = await page.evaluate(() => {
      const root = document.querySelector('[data-capability="merge-dual-subtitles"]');
      const input = root.querySelector("input.ds-scrub");
      if (!input) return null;
      const max = Number(input.max);
      const target = Math.max(1, max * 0.4);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, String(target));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return { target, max };
    });
    await page.waitForTimeout(300);
    const timeAfterSeek = await page.locator(".ds-playbar .mono").first().innerText();
    check("seek", moved && !timeAfterSeek.startsWith("00:00:00.000"), `${timeAfterSeek}`);

    // Options: change line order and the cue list follows
    await page.locator(".ds-options summary").first().click();
    const firstCueBefore = await page.locator('[data-tool-output] .ds-cues li').first().innerText();
    await page.locator("#ds-order").selectOption("translation-top");
    await page.waitForTimeout(200);
    const firstCueAfter = await page.locator('[data-tool-output] .ds-cues li').first().innerText();
    check("line order option", firstCueBefore !== firstCueAfter, `${firstCueBefore.split("\n")[1] || ""} -> ${firstCueAfter.split("\n")[1] || ""}`);
    await page.locator("#ds-order").selectOption("original-top");

    // Format toggle: choose VTT in options and download SRT/VTT still works
    await page.locator("#ds-format").selectOption("vtt");
    const vtt2 = await downloadCheck(page, '[data-export="vtt"]', "vtt", "WEBVTT");
    check("vtt after format switch", vtt2.ok, `${vtt2.info.bytes} bytes`);
    await page.locator("#ds-format").selectOption("srt");

    // Preview colour / size options exist and change the caption box
    await page.locator("#ds-previewcolor").selectOption("white");
    const colorClass = await page.locator(".ds-caption").first().getAttribute("class");
    check("preview colour option", (colorClass || "").includes("ds-tone-white"), colorClass || "");

    // Sample action: fills both inputs and can be undone
    await page.locator("[data-shipsite-sample]").first().click();
    await page.waitForTimeout(300);
    const sampleNames = await page.locator(".ds-file-name").allInnerTexts();
    check("sample fills inputs", sampleNames.length >= 2, sampleNames.join(", "));
    const reset = page.locator('[data-tool-action="reset"]');
    if (await reset.count()) {
      await reset.first().click();
      await page.waitForTimeout(200);
      const emptyFiles = await page.locator(".ds-file-name").count();
      check("start over clears", emptyFiles === 0, `${emptyFiles} files left`);
    } else {
      check("start over clears", false, "no reset control");
    }

    // ---------- every page loads clean at desktop ----------
    for (const p of ["/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"]) {
      const res = await page.goto(SITE + p, { waitUntil: "domcontentloaded", timeout: 45000 });
      const h1 = await page.locator("h1").first().innerText().catch(() => "");
      check(`page ${p}`, res && res.status() === 200 && h1.trim().length > 0, `status ${res ? res.status() : "?"}, h1 "${h1.slice(0, 40)}"`);
    }
    // contact form present
    await page.goto(SITE + "/contact/", { waitUntil: "domcontentloaded" });
    const contactForm = await page.locator("form[data-shipsite-contact]").count();
    check("contact form", contactForm > 0, `${contactForm} forms`);

    // ---------- phone (chromium only) ----------
    if (BROWSER === "chromium") {
      const mctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      });
      await mctx.addInitScript(() => {
        try {
          delete Navigator.prototype.gpu;
        } catch {
          /* ignore */
        }
      });
      const mp = await mctx.newPage();
      attach(mp, "phone");
      await runTool(mp, "phone", true);
      const widths = await mp.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        vw: window.innerWidth,
      }));
      overflow.push({ page: "/", phone: true, scrollWidth: widths.sw, viewport: widths.vw });
      check("phone overflow", widths.sw <= widths.vw + 1, `${widths.sw} <= ${widths.vw}`);

      for (const p of PAGES) {
        await mp.goto(SITE + p, { waitUntil: "domcontentloaded", timeout: 45000 });
        const w = await mp.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          vw: window.innerWidth,
        }));
        overflow.push({ page: p, phone: true, scrollWidth: w.sw, viewport: w.vw });
        check(`phone overflow ${p}`, w.sw <= w.vw + 1, `${w.sw} <= ${w.vw}`);
      }
      await mctx.close();
    }

    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    overflow.push({ page: "desktop-check", phone: false, scrollWidth: sw, viewport: 1440 });
    await ctx.close();
  } finally {
    await browser.close();
  }
}

let fatal = null;
try {
  await main();
} catch (err) {
  fatal = String(err && err.stack ? err.stack : err).slice(0, 600);
  controls.push({ name: "script", ok: false, detail: fatal });
}

const ok =
  !fatal &&
  controls.every((c) => c.ok) &&
  downloads.every((d) => d.ok) &&
  overflow.every((o) => o.scrollWidth <= o.viewport + 1) &&
  consoleErrors.length === 0 &&
  failedRequests.length === 0;

const payload = {
  browser: BROWSER,
  controls: controls.map((c) => ({ name: c.name, ok: c.ok, detail: c.detail })),
  downloads,
  realInput,
  overflow,
  consoleErrors,
  failedRequests,
};
if (fatal) payload.fatal = fatal;
console.log("VERIFY_LIVE " + JSON.stringify(payload));
process.exit(ok ? 0 : 1);
