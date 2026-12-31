"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

export type Cue = { start: number; end: number; lines: string[] };
export type MergedCue = { start: number; end: number; original?: Cue; translation?: Cue; paired: boolean };

type LoadedFile = { name: string; text: string; cues: Cue[] };
type OutFormat = "srt" | "vtt";
type LineOrder = "original-top" | "translation-top";
type PreviewSize = "small" | "medium" | "large";
type PreviewColor = "gold" | "white";

const SAMPLE_ORIGINAL = `1
00:00:00,500 --> 00:00:03,200
Good evening. The screening starts in five minutes.

2
00:00:03,400 --> 00:00:06,800
Please find your seat before the lights go down.

3
00:00:07,000 --> 00:00:10,400
This film is shown with two subtitle tracks.

4
00:00:10,700 --> 00:00:14,100
The second line carries the translation of each cue.`;

const SAMPLE_TRANSLATION = `1
00:00:00,600 --> 00:00:03,000
Bonsoir. La séance commence dans cinq minutes.

2
00:00:03,500 --> 00:00:06,700
Veuillez regagner votre place avant l'extinction des lumières.

3
00:00:07,100 --> 00:00:10,200
Ce film est projeté avec deux pistes de sous-titres.

4
00:00:10,800 --> 00:00:13,900
La deuxième ligne porte la traduction de chaque réplique.`;

function parseTime(value: string): number | null {
  const m = value.trim().match(/^(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return null;
  const ms = Number(m[4].padEnd(3, "0"));
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
}

function cleanLine(line: string): string {
  return line
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseSubtitles(raw: string): Cue[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^WEBVTT/i.test(lines[0])) continue;
    if (/^NOTE\b/i.test(lines[0]) || /^STYLE\b/i.test(lines[0]) || /^REGION\b/i.test(lines[0])) continue;
    const arrow = lines.findIndex((l) => l.includes("-->"));
    if (arrow === -1) continue;
    const parts = lines[arrow].split("-->");
    const start = parseTime((parts[0] ?? "").trim().split(/\s+/)[0] ?? "");
    const end = parseTime((parts[1] ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || !(end > start)) continue;
    const body = lines.slice(arrow + 1).map(cleanLine).filter(Boolean);
    if (!body.length) continue;
    cues.push({ start, end, lines: body });
  }
  cues.sort((a, b) => a.start - b.start);
  return cues;
}

function overlap(a: Cue, b: Cue): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

export function mergeCues(original: Cue[], translation: Cue[], offsetSec: number): MergedCue[] {
  const shifted: Cue[] = translation.map((cue) => {
    const start = Math.max(0, cue.start + offsetSec);
    const end = Math.max(start + 0.05, cue.end + offsetSec);
    return { start, end, lines: cue.lines };
  });
  const used = new Set<number>();
  const out: MergedCue[] = [];
  for (const orig of original) {
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < shifted.length; i += 1) {
      if (used.has(i)) continue;
      const score = overlap(orig, shifted[i]);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      used.add(best);
      const trans = shifted[best];
      out.push({
        start: Math.min(orig.start, trans.start),
        end: Math.max(orig.end, trans.end),
        original: orig,
        translation: trans,
        paired: true,
      });
    } else {
      out.push({ start: orig.start, end: orig.end, original: orig, paired: false });
    }
  }
  shifted.forEach((trans, i) => {
    if (!used.has(i)) out.push({ start: trans.start, end: trans.end, translation: trans, paired: false });
  });
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  return out;
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

export function formatTime(seconds: number, comma: boolean): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}${comma ? "," : "."}${pad(ms % 1000, 3)}`;
}

export function formatSubtitles(cues: MergedCue[], format: OutFormat, order: LineOrder): string {
  const comma = format === "srt";
  const blocks = cues.map((cue, index) => {
    const lines: string[] = [];
    const origin = cue.original?.lines ?? [];
    const trans = cue.translation?.lines ?? [];
    const merged = order === "translation-top" ? [...trans, ...origin] : [...origin, ...trans];
    lines.push(...merged);
    const stamp = `${formatTime(cue.start, comma)} --> ${formatTime(cue.end, comma)}`;
    return format === "srt" ? `${index + 1}\n${stamp}\n${lines.join("\n")}` : `${stamp}\n${lines.join("\n")}`;
  });
  return format === "srt" ? `${blocks.join("\n\n")}\n` : `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 48) || "subtitles";
}

function download(text: string, filename: string, mime: string) {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

type DropZoneProps = {
  field: string;
  title: string;
  hint: string;
  accept: string;
  file: LoadedFile | null;
  chooseLabel: string;
  replaceLabel: string;
  removeLabel: string;
  noCues: string;
  cuesWord: string;
  onFile: (file: File) => void;
  onClear: () => void;
  idPrefix: string;
};

function DropZone({ field, title, hint, accept, file, chooseLabel, replaceLabel, removeLabel, noCues, cuesWord, onFile, onClear, idPrefix }: DropZoneProps) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = `${idPrefix}-${field}`;
  const handleFiles = (list: FileList | null) => {
    const chosen = list && list[0];
    if (chosen) onFile(chosen);
  };
  return (
    <div
      className={`ds-drop${over ? " is-dragover" : ""}${file ? " has-file" : ""}`}
      data-field={field}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        handleFiles(event.dataTransfer?.files ?? null);
      }}
    >
      <span className="ds-drop-label" id={`${inputId}-label`}>{title}</span>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        name={field}
        data-field={field}
        data-tool-input={field}
        accept={accept}
        aria-labelledby={`${inputId}-label`}
        onChange={(event) => {
          handleFiles(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />
      {file ? (
        <>
          <div className="ds-file">
            <span className="ds-file-name">{file.name}</span>
            <span className="ds-file-meta">
              {file.cues.length > 0 ? `${file.cues.length} ${cuesWord}` : noCues}
            </span>
          </div>
          <div className="ds-actions">
            <button type="button" className="ds-choose" onClick={() => inputRef.current?.click()}>{replaceLabel}</button>
            <button type="button" className="ds-link" onClick={onClear} aria-label={`${removeLabel} ${title}`}>{removeLabel}</button>
          </div>
        </>
      ) : (
        <>
          <span className="ds-drop-hint">{hint}</span>
          <button type="button" className="ds-choose" onClick={() => inputRef.current?.click()}>{chooseLabel}</button>
        </>
      )}
    </div>
  );
}

export function MergeTool({ strings }: { strings: UiStrings }) {
  const t = useCallback((key: string) => strings[key] ?? key, [strings]);
  const [original, setOriginal] = useState<LoadedFile | null>(null);
  const [translation, setTranslation] = useState<LoadedFile | null>(null);
  const [video, setVideo] = useState<{ name: string; url: string } | null>(null);
  const [videoError, setVideoError] = useState(false);
  const [offset, setOffset] = useState("0");
  const [format, setFormat] = useState<OutFormat>("srt");
  const [order, setOrder] = useState<LineOrder>("original-top");
  const [previewSize, setPreviewSize] = useState<PreviewSize>("medium");
  const [previewColor, setPreviewColor] = useState<PreviewColor>("gold");
  const [state, setState] = useState<"idle" | "working" | "success" | "error">("idle");
  const [errorCode, setErrorCode] = useState<string>("");
  const [result, setResult] = useState<{ cues: MergedCue[]; text: string; format: OutFormat; base: string } | null>(null);
  const [sample, setSample] = useState(false);
  const [status, setStatus] = useState("");

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

  const videoInputRef = useRef<HTMLInputElement>(null);

  const loadText = async (file: File): Promise<LoadedFile | null> => {
    if (file.size > 12 * 1024 * 1024) return null;
    try {
      const text = await file.text();
      return { name: file.name, text, cues: parseSubtitles(text) };
    } catch {
      return null;
    }
  };

  const chooseOriginal = async (file: File) => {
    const loaded = await loadText(file);
    if (!loaded) {
      setStatus(t("errorFile"));
      return;
    }
    setOriginal(loaded);
    setResult(null);
    setState("idle");
    setErrorCode("");
    setSample(false);
    setStatus("");
  };

  const chooseTranslation = async (file: File) => {
    const loaded = await loadText(file);
    if (!loaded) {
      setStatus(t("errorFile"));
      return;
    }
    setTranslation(loaded);
    setResult(null);
    setState("idle");
    setErrorCode("");
    setSample(false);
    setStatus("");
  };

  const chooseVideo = (file: File | null) => {
    if (!file) return;
    if (video) URL.revokeObjectURL(video.url);
    setVideoError(false);
    setVideo({ name: file.name, url: URL.createObjectURL(file) });
    stopPlayback();
    setCurrentTime(0);
  };

  const stopPlayback = useCallback(() => {
    setPlaying(false);
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    const el = videoRef.current;
    if (el) el.pause();
  }, []);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (video) URL.revokeObjectURL(video.url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const useSample = () => {
    const originalSample = { name: "evening-screening.en.srt", text: SAMPLE_ORIGINAL, cues: parseSubtitles(SAMPLE_ORIGINAL) };
    const translationSample = { name: "evening-screening.fr.srt", text: SAMPLE_TRANSLATION, cues: parseSubtitles(SAMPLE_TRANSLATION) };
    setOriginal(originalSample);
    setTranslation(translationSample);
    setErrorCode("");
    setSample(true);
    stopPlayback();
    setCurrentTime(0);
    const offsetValue = Number(offset);
    const offsetSec = Number.isFinite(offsetValue) ? offsetValue : 0;
    const merged = mergeCues(originalSample.cues, translationSample.cues, offsetSec);
    const text = formatSubtitles(merged, format, order);
    setResult({ cues: merged, text, format, base: baseName(originalSample.name || "subtitles") });
    setState("success");
    setStatus(t("sampleNotice"));
  };

  const startOver = () => {
    setOriginal(null);
    setTranslation(null);
    if (video) URL.revokeObjectURL(video.url);
    setVideo(null);
    setResult(null);
    setState("idle");
    setErrorCode("");
    setSample(false);
    setStatus("");
    stopPlayback();
    setCurrentTime(0);
  };

  const ready = Boolean(original && translation);
  const readyLabel = !original ? t("needOriginal") : !translation ? t("needTranslation") : "";

  const runMerge = async () => {
    if (!ready || !original || !translation) {
      setState("error");
      setErrorCode(!original ? "missing_original" : "missing_translation");
      setStatus(!original ? t("needOriginal") : t("needTranslation"));
      return;
    }
    stopPlayback();
    setCurrentTime(0);
    setState("working");
    setErrorCode("");
    setStatus(t("working"));
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      if (!original.cues.length) {
        setState("error");
        setErrorCode("original_unreadable");
        setStatus(t("errorOriginal"));
        return;
      }
      if (!translation.cues.length) {
        setState("error");
        setErrorCode("translation_unreadable");
        setStatus(t("errorTranslation"));
        return;
      }
      const offsetValue = Number(offset);
      const offsetSec = Number.isFinite(offsetValue) ? offsetValue : 0;
      const merged = mergeCues(original.cues, translation.cues, offsetSec);
      const text = formatSubtitles(merged, format, order);
      setResult({ cues: merged, text, format, base: baseName(original.name || "subtitles") });
      setState("success");
      setStatus("");
    } catch {
      setState("error");
      setErrorCode("merge_failed");
      setStatus(t("errorParse"));
    }
  };

  const pairedCount = useMemo(() => (result ? result.cues.filter((c) => c.paired).length : 0), [result]);
  const unpairedCount = useMemo(() => (result ? result.cues.length - pairedCount : 0), [result]);
  const totalEnd = useMemo(() => (result ? Math.max(1, ...result.cues.map((c) => c.end)) : 1), [result]);

  const tick = useCallback((now: number) => {
    const el = videoRef.current;
    if (el && !el.paused && !el.ended) {
      setCurrentTime(el.currentTime);
    } else {
      const delta = (now - lastTickRef.current) / 1000;
      setCurrentTime((prev) => {
        const next = prev + delta;
        if (next >= totalEnd) {
          setPlaying(false);
          return totalEnd;
        }
        return next;
      });
    }
    lastTickRef.current = now;
    rafRef.current = requestAnimationFrame(tick);
  }, [totalEnd]);

  const play = () => {
    const el = videoRef.current;
    if (playing) {
      stopPlayback();
      return;
    }
    if (currentTime >= totalEnd - 0.05) setCurrentTime(0);
    setPlaying(true);
    lastTickRef.current = performance.now();
    if (el) {
      if (currentTime >= totalEnd - 0.05) el.currentTime = 0;
      const promise = el.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          setPlaying(false);
        });
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  const seek = (value: number) => {
    setCurrentTime(value);
    const el = videoRef.current;
    if (el) el.currentTime = value;
  };

  const currentCues = useMemo(() => {
    if (!result) return [];
    return result.cues.filter((cue) => currentTime >= cue.start && currentTime <= cue.end);
  }, [result, currentTime]);

  const statusText = status || (state === "success" ? "" : ready ? t("readyToMerge") : readyLabel || t("needBoth"));

  const downloadResult = (fmt: OutFormat) => {
    if (!result) return;
    const text = formatSubtitles(result.cues, fmt, order);
    download(text, `${result.base}.dual.${fmt}`, fmt === "srt" ? "application/x-subrip" : "text/vtt");
  };

  return (
    <section
      className="ss-tool ds-bench"
      id="tool"
      data-capability="merge-dual-subtitles"
      data-operation="merge"
      data-state={state}
      data-error={state === "error" ? errorCode : undefined}
      aria-label={t("toolLabel")}
    >
      <div className="ds-sample-row">
        <button type="button" className="ds-link" onClick={useSample} data-shipsite-sample>
          {t("trySample")}
        </button>
      </div>

      <div className="ds-inputs">
        <DropZone
          field="original"
          idPrefix="ds"
          title={t("dropOriginalTitle")}
          hint={t("dropOriginalHint")}
          accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
          file={original}
          chooseLabel={t("chooseFile")}
          replaceLabel={t("replaceFile")}
          removeLabel={t("removeFile")}
          noCues={t("noCues")}
          cuesWord={t("cuesReady")}
          onFile={chooseOriginal}
          onClear={() => { setOriginal(null); setResult(null); setState("idle"); }}
        />
        <DropZone
          field="translation"
          idPrefix="ds"
          title={t("dropTranslationTitle")}
          hint={t("dropTranslationHint")}
          accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
          file={translation}
          chooseLabel={t("chooseFile")}
          replaceLabel={t("replaceFile")}
          removeLabel={t("removeFile")}
          noCues={t("noCues")}
          cuesWord={t("cuesReady")}
          onFile={chooseTranslation}
          onClear={() => { setTranslation(null); setResult(null); setState("idle"); }}
        />
      </div>

      <div className="ds-actions">
        <button
          type="button"
          className="ss-primary ds-run"
          data-tool-action="start"
          aria-disabled={!ready || state === "working"}
          aria-busy={state === "working"}
          onClick={runMerge}
        >
          {state === "working" ? t("working") : ready ? t("startMerge") : t("startEmpty")}
        </button>
        {result || original || translation ? (
          <button type="button" className="ds-link" onClick={startOver} data-tool-action="reset">
            {t("startOver")}
          </button>
        ) : null}
      </div>

      <p className="ds-status" role="status" aria-live="polite" data-tone={state === "error" ? "error" : state === "success" ? "ok" : undefined}>
        {state === "working" ? t("working") : statusText}
      </p>

      {state === "working" ? (
        <div className="ds-progress" role="progressbar" aria-label={t("working")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={60}>
          <span />
        </div>
      ) : null}

      {result ? (
        <div className="ds-result" data-tool-output="" data-shipsite-sample={sample ? "true" : undefined}>
          <div className="ds-result-head">
            <h2>{t("resultTitle")}</h2>
            <span className="ds-counts">
              <strong>{pairedCount}</strong> {t("pairedLabel")} · <strong>{unpairedCount}</strong> {t("unpairedLabel")}
            </span>
          </div>

          <div className="ds-downloads">
            <button type="button" className="ss-primary" data-export="srt" onClick={() => downloadResult("srt")}>
              {t("downloadSrt")}
            </button>
            <button type="button" className="ss-secondary" data-export="vtt" onClick={() => downloadResult("vtt")}>
              {t("downloadVtt")}
            </button>
          </div>

          <div className="ds-timeline" data-timeline>
            <div className="ds-timeline-track">
              {result.cues.map((cue, index) => (
                <span
                  key={index}
                  className={`ds-timeline-cue${cue.paired ? "" : " is-unpaired"}`}
                  style={{
                    left: `${(cue.start / totalEnd) * 100}%`,
                    width: `${Math.max(0.8, ((cue.end - cue.start) / totalEnd) * 100)}%`,
                  }}
                />
              ))}
              <span
                className="ds-timeline-head"
                style={{ left: `${(Math.min(currentTime, totalEnd) / totalEnd) * 100}%` }}
              />
            </div>
            <div className="ds-timeline-ticks" aria-hidden="true">
              {(() => {
                const step = totalEnd > 900 ? 300 : totalEnd > 300 ? 60 : totalEnd > 60 ? 15 : 5;
                const ticks: number[] = [];
                for (let s = 0; s <= totalEnd; s += step) ticks.push(Math.round(s));
                return ticks.map((sec) => (
                  <span key={sec} style={{ left: `${(sec / totalEnd) * 100}%` }}>
                    {Math.floor(sec / 60)}:{pad(sec % 60)}
                  </span>
                ));
              })()}
            </div>
          </div>

          <div className="ds-player" data-player>
            {video ? (
              <video
                ref={videoRef}
                src={video.url}
                playsInline
                preload="metadata"
                onError={() => setVideoError(true)}
                onEnded={() => setPlaying(false)}
                onPause={() => setPlaying(false)}
                onPlay={() => setPlaying(true)}
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              />
            ) : null}
            {video && videoError ? <p className="ds-caption-empty">{t("errorVideo")}</p> : null}
            <div
              className={`ds-caption ds-preview-${previewSize} ds-tone-${previewColor}`}
              data-preview-size={previewSize}
              data-preview-color={previewColor}
              aria-live="off"
            >
              {currentCues.length ? (
                currentCues.map((cue, index) => (
                  <div key={index}>
                    <span className="tc mono">{formatTime(currentTime, false)}</span>
                    <div className="l1">{order === "translation-top" ? cue.translation?.lines.join(" ") ?? cue.original?.lines.join(" ") : cue.original?.lines.join(" ") ?? cue.translation?.lines.join(" ")}</div>
                    {cue.original && cue.translation ? (
                      <div className="l2">{order === "translation-top" ? cue.original.lines.join(" ") : cue.translation.lines.join(" ")}</div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="ds-caption-empty">{result ? t("captionEmpty") : t("previewEmpty")}</p>
              )}
            </div>
            <div className="ds-playbar">
              <button type="button" className="ss-secondary" data-play-toggle onClick={play} aria-label={playing ? t("pause") : t("play")}>
                {playing ? t("pause") : t("play")}
              </button>
              <input
                className="ds-scrub"
                type="range"
                min={0}
                max={Math.round(totalEnd * 10) / 10}
                step={0.1}
                value={Math.min(currentTime, totalEnd)}
                aria-label={t("previewTitle")}
                onChange={(event) => seek(Number(event.target.value))}
              />
              <span className="mono ds-file-meta">{formatTime(currentTime, false)} / {formatTime(totalEnd, false)}</span>
            </div>
          </div>

          <ul className="ds-cues" aria-label={t("resultTitle")}>
            {result.cues.slice(0, 80).map((cue, index) => {
              const isCurrent = currentTime >= cue.start && currentTime <= cue.end;
              return (
                <li key={index} className={`cue${isCurrent ? " is-current" : ""}${cue.paired ? "" : " is-unpaired"}`}>
                  <span className="tc">{formatTime(cue.start, false)}</span>
                  <div className="ds-merged-lines">
                    {order === "translation-top" ? (
                      <>
                        {cue.translation ? <span className="l2">{cue.translation.lines.join(" ")}</span> : null}
                        {cue.original ? <span className="l1">{cue.original.lines.join(" ")}</span> : null}
                      </>
                    ) : (
                      <>
                        {cue.original ? <span className="l1">{cue.original.lines.join(" ")}</span> : null}
                        {cue.translation ? <span className="l2">{cue.translation.lines.join(" ")}</span> : null}
                      </>
                    )}
                    {!cue.paired ? <span className="flag">{t("unpairedCue")}</span> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <details className="ds-options">
        <summary>{t("moreOptions")}</summary>
        <div className="ds-options-grid">
          <div className="ds-field">
            <label htmlFor="ds-offset">{t("offsetLabel")}</label>
            <input
              id="ds-offset"
              name="offset"
              type="number"
              step={0.05}
              value={offset}
              onChange={(event) => setOffset(event.target.value)}
            />
            <small>{t("offsetHint")}</small>
          </div>
          <div className="ds-field">
            <label htmlFor="ds-format">{t("formatLabel")}</label>
            <select id="ds-format" name="format" value={format} onChange={(event) => setFormat(event.target.value as OutFormat)}>
              <option value="srt">{t("formatSrt")}</option>
              <option value="vtt">{t("formatVtt")}</option>
            </select>
          </div>
          <div className="ds-field">
            <label htmlFor="ds-order">{t("orderLabel")}</label>
            <select id="ds-order" name="order" value={order} onChange={(event) => setOrder(event.target.value as LineOrder)}>
              <option value="original-top">{t("orderOriginalFirst")}</option>
              <option value="translation-top">{t("orderTranslationFirst")}</option>
            </select>
          </div>
          <div className="ds-field">
            <label htmlFor="ds-previewsize">{t("previewSizeLabel")}</label>
            <select
              id="ds-previewsize"
              name="previewsize"
              value={previewSize}
              onChange={(event) => setPreviewSize(event.target.value as PreviewSize)}
            >
              <option value="small">{t("previewSizeSmall")}</option>
              <option value="medium">{t("previewSizeMedium")}</option>
              <option value="large">{t("previewSizeLarge")}</option>
            </select>
          </div>
          <div className="ds-field">
            <label htmlFor="ds-previewcolor">{t("previewColorLabel")}</label>
            <select
              id="ds-previewcolor"
              name="previewcolor"
              value={previewColor}
              onChange={(event) => setPreviewColor(event.target.value as PreviewColor)}
            >
              <option value="gold">{t("previewColorGold")}</option>
              <option value="white">{t("previewColorWhite")}</option>
            </select>
          </div>
          <div className="ds-field">
            <label htmlFor="ds-video">{t("dropVideoTitle")}</label>
            <input
              ref={videoInputRef}
              id="ds-video"
              name="video"
              data-tool-input="video"
              type="file"
              accept="video/mp4,video/webm,video/ogg"
              onChange={(event) => {
                chooseVideo(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }}
            />
            <small>{video ? video.name : t("dropVideoHint")}</small>
          </div>
        </div>
      </details>
    </section>
  );
}

export default MergeTool;
