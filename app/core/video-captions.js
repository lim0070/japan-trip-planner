// Read captions without a provider. Playback positions are never itinerary times.
import winter from "./winter-transit-data.js";

const maxStops = 60;
const maxFrames = 12;
const maxDraftBytes = 1_500_000;
const evidenceWindow = 15;
const playback = /^\[?(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)(?:[.,](\d{1,3}))?\]?(?:\s+|$)/u;
const visitClock = /(?:\b(at|by|from|around|arrive|arriving)\s+|午前|午後)?\b([01]?\d|2[0-3])[:時]([0-5]\d)(?:分|\s*[ap]\.?m\.?|\s*JST)?/iu;
const clockBeforeName = new RegExp(visitClock.source + "(?:に|へ|から)?", visitClock.flags);
const dayHeading = /^(?:day\s*(\d{1,2})\b|(\d{1,2})日目)\s*[:·.、–—-]?\s*/iu;
const eastAsianPlace = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー々・A-Z0-9]{1,50}?(?:[駅站]前|バス停|駅|站|神社|大社|お寺|寺|公[園园]|美[術术][館馆]|水族[館馆]|[動动]物[園园]|展望台|天守閣|[温溫]泉|商店街|博物[館馆]|市[場场]|空港|[機机][場场]|ラーメン店|本店|支店|カフェ|旅[館馆]|ホテル|城|庭[園园]|朝市)(?!(?:前|下|上|口|公[園园])?[駅站])/gu;
// Common travel clauses before a name. Keep particles inside names such as 道の駅.
const eastAsianLead = /今日は|きょうは|今朝は|それから|続いて|つづいて|次は|まずは?|最後に|(?:電車|地下鉄|バス|新幹線|徒歩)で|に着いて|(?:で)?乗り換えて|(?:から)?出発して|(?:我哋|我們|我们)?(?:今天|今日|而家|現在|现在)(?:從|从|到|在|喺|去)?|(?:搭|坐|乘|乘坐)(?:電車|电车|地鐵|地铁|巴士|公交|新幹線|新干线)(?:去|到|往)?|(?:跟[住著着]|接[著着]|然[後后]|之[後后]|最後|最后)(?:再|就)?(?:去|到|往)?|前往|抵[達达]|參觀|参观|遊覽|游览|^\s*(?:從|从|喺|去|到|在|往)(?=\p{Script=Han})/gu;
const englishPlaceKind = "Station|Shrine|Temple|Park|Market|Gardens?|Castle|Museum|Tower|Observatory|Onsen|Aquarium|Airport|Mall|Outlets?|Hotel|Cafe|Café|Restaurant|Street|Ropeway|Beach|Bus Stop|Bridge|Palace|Zoo|Hall";
const englishPlace = new RegExp(String.raw`(?:[\p{Lu}\d][\p{L}\d'’-]*\s+){1,6}(?:${englishPlaceKind})\b`, "gu");
const spokenEnglishPlace = new RegExp(String.raw`\b(?:from|to|at|via|visit(?:ing|ed)?|left)\s+((?:(?!(?:the|a|an|to|at|from|via|our|this|by|and|then)\b)[\p{L}\d][\p{L}\d'’-]*\s+){1,5}?(?:${englishPlaceKind}))\b`, "giu");
const knownEnglishPlace = /\b(?:Tokyo Station|Ueno Station|Sens[oō]-?ji Temple)\b/giu;
const stopAliases = new Map();
for (const stop of winter.stops) {
  for (const alias of [stop.name, ...stop.aliases]) stopAliases.set(alias.normalize("NFKC").toLowerCase(), stop.id);
}
// Compare these exact variants without rewriting the name the traveler saw or heard.
for (const spellings of [
  ["東京駅", "東京站", "东京站", "Tokyo Station"],
  ["上野駅", "上野站", "Ueno Station"],
  ["浅草寺", "淺草寺", "Sensoji Temple", "Senso-ji Temple", "Sensō-ji Temple"],
]) {
  const id = stopAliases.get(spellings[0]) ?? spellings[0];
  for (const alias of spellings) stopAliases.set(alias.toLowerCase(), id);
}
function identity(name) {
  const key = name.normalize("NFKC").toLowerCase().trim();
  const station = key.replace(/^(\p{Script=Han}+)站$/u, "$1駅");
  return stopAliases.get(key) ?? stopAliases.get(station) ?? station.replace(/[\s'’・-]/gu, "");
}

function captionCues(input) {
  const cues = [];
  let seconds = null, day = 1;
  for (const raw of input.normalize("NFKC").split(/\r?\n/u)) {
    let line = raw.trim();
    if (!line || /^(?:WEBVTT|NOTE\b|Kind:|Language:|\d+$|\[music\]|♪)/iu.test(line)) continue;
    const mark = line.match(playback);
    if (mark && !/^\s*(?:[ap]\.?m\.?\b|JST\b)/iu.test(line.slice(mark[0].length))) {
      seconds = Number(mark[1] || 0) * 3600 + Number(mark[2]) * 60 + Number(mark[3]) + Number("0." + (mark[4] || "0"));
      line = line.slice(mark[0].length);
      if (line.startsWith("-->")) continue;
    }
    line = line.replace(/<[^>]{1,100}>/gu, "").replace(/&amp;/gu, "&").replace(/&nbsp;/gu, " ").trim();
    const header = line.match(dayHeading);
    if (header) {
      day = Number(header[1] ?? header[2]) || day;
      line = line.slice(header[0].length);
      cues.push({ day, seconds, text: "" });
    }
    // Long pasted paragraphs can have no line breaks. Keep individual
    // recognition passes bounded without throwing away the rest of the day.
    for (const text of line.match(/.{1,1200}/gu) ?? []) cues.push({ day, seconds, text });
  }
  return cues;
}

function clock(text) {
  const match = text.match(visitClock);
  if (!match) return "";
  let hour = Number(match[2]);
  if (/pm|p\.m|午後/iu.test(match[0]) && hour < 12) hour += 12;
  if (/am|a\.m|午前/iu.test(match[0]) && hour === 12) hour = 0;
  return String(hour).padStart(2, "0") + ":" + match[3];
}

function namesIn(text, visual) {
  const line = text.replace(clockBeforeName, " ").replace(/\s+/gu, " ").trim()
    .replace(/(?<=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]) (?=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}])/gu, "")
    .replace(/(?:下一站|下[個个]站)(?:是|到)?/gu, " ")
    .replace(/^(?:(?:first|then|next|finally)\b|stop\s*\d+|まずは?|続いて|次は|最後に)\s*[,.:、-]?\s*/iu, "")
    .replace(/^(?:at|from|to|visiting|visit|arriving at)\s+/iu, "");
  if (stopAliases.has(line.normalize("NFKC").toLowerCase())) return [line];
  const asian = [...line.matchAll(eastAsianPlace)].map(match => {
    const phrase = match[0];
    // Preserve the actual spelling. Only remove recognized surrounding words.
    const lead = [...phrase.matchAll(eastAsianLead)].at(-1);
    let start = lead ? lead.index + lead[0].length : 0;
    if (!lead && match.index > 0 && /[駅站寺]/u.test(line[match.index - 1]) &&
        /^(?:と|へ|に|や|を)(?=[\p{Script=Han}\p{Script=Katakana}])/u.test(phrase)) start = 1;
    return { index: match.index + start, name: phrase.slice(start) };
  }).filter(({name}) => name.length >= 2 && !/^(?:下一站|下個站|车站|車站|駅|お寺|ホテル|公園|公园)$/u.test(name));
  const names = [...line.matchAll(englishPlace)].map(match => ({ index: match.index, name: match[0] }));
  const contextualEnglish = [...line.matchAll(knownEnglishPlace)].map(match => ({index: match.index, name: match[0]}));
  for (const match of line.matchAll(spokenEnglishPlace)) {
    contextualEnglish.push({index: match.index + match[0].length - match[1].length, name: match[1]});
  }
  for (const candidate of contextualEnglish) {
    if (!names.some(({index,name}) => index <= candidate.index && index + name.length >= candidate.index + candidate.name.length)) names.push(candidate);
  }
  names.push(...asian);
  names.sort((a, b) => a.index - b.index);
  if (names.length) return names.map(({name}) => name);
  const named = line.match(/(?:^|\b)(?:stop(?:\s+is)?|visit(?:ing|ed)?|head(?:ing|ed)? to|arriv(?:e|ed|ing) (?:at|in)|start(?:ed|ing)? (?:at|in)|go(?:ing)? to|we(?:'re| are) at|breakfast at|lunch at|dinner at|place|location)\s*[:–—-]?\s+(.+)/iu);
  const title = (named?.[1] ?? line).split(/\s+(?:at|for|to|and|where|before|in|around|is|was)\s+|[.,!?。！？、]|\s+[—–-]\s+/iu)[0].trim();
  if (title.length < 2 || title.length > 80 || /^(?:intro|outro|welcome|subscribe|day|music|lunch|breakfast|dinner|next|the |our |a |this |we |i |that |my |you |and |it )/iu.test(title)) return [];
  const words = title.split(" ");
  const titleCase = !visual && words.length <= 5 && words.every(word => /^\p{Lu}[\p{L}\d'’-]*$/u.test(word));
  const japaneseTitle = /^[\p{Script=Han}\p{Script=Katakana}ー々・]{2,18}$/u.test(title);
  if (named || (title === line && (titleCase || japaneseTitle))) return [title];
  return [];
}

function extract(cues, visual = false, useVisitTimes = true) {
  const stops = [];
  for (const { text, day, seconds } of cues) {
    if (!text) continue;
    const address = text.match(/^(?:住所|address)\s*:\s*(.+)/iu);
    if (address) {
      if (stops.at(-1)?.day === day) stops.at(-1).address = address[1].slice(0, 400);
      continue;
    }
    for (const sentence of text.split(/(?<=[。！？!?])|\.\s+|(?:→|->|⇒|;|、次は)/u)) {
      const names = namesIn(sentence, visual);
      const stay = sentence.match(/(?:stay(?:ed)?(?: here)?(?: for)?|spent|spend|visit for|滞在)\s*(\d{1,3})\s*(minutes?|mins?|分|hours?|時間)/iu);
      const minutes = stay ? Number(stay[1]) * (/^h|時間/iu.test(stay[2]) ? 60 : 1) : 0;
      for (const name of names) {
        const prev = stops.at(-1);
        const time = useVisitTimes && names.length === 1 ? clock(sentence) : "";
        if (prev && identity(prev.name) === identity(name) && prev.day === day &&
            (prev.seconds === null || seconds === null || Math.abs(prev.seconds - seconds) <= evidenceWindow) &&
            (!time || !prev.time || time === prev.time)) {
          if (!prev.time) prev.time = time;
          continue;
        }
        const evidence = sentence.trim().slice(0, 300);
        stops.push({ name, address: "", day, seconds, time, duration: useVisitTimes && minutes > 0 && minutes <= 720 && names.length === 1 ? minutes : null,
          visual: visual ? evidence : "", speech: visual ? "" : evidence,
          visualSeconds: visual ? seconds : null, speechSeconds: visual ? null : seconds });
        if (stops.length >= maxStops) return stops;
      }
    }
  }
  return stops;
}

// Match evidence from the same playback window. Names from different frames
// remain separate suggestions when the location cannot be reconciled.
export function videoCandidates(transcript, frames = []) {
  return compareEvidence(captionCues(transcript), frames);
}

function compareEvidence(cues, frames, useVisitTimes = true) {
  const stops = extract(cues, false, useVisitTimes);
  const timed = useVisitTimes ? cues.filter(cue => cue.seconds !== null) : [];
  for (const frame of frames) {
    const day = timed.findLast(cue => cue.seconds <= frame.seconds)?.day ?? 1;
    const lines = frame.text.split(/\r?\n/u).map(text => ({text, seconds: frame.seconds, day}));
    for (const seen of extract(lines, true, useVisitTimes)) {
      const matches = stops.filter(stop => identity(stop.name) === identity(seen.name) && stop.day === day &&
        (stop.seconds === null || Math.abs(stop.seconds - frame.seconds) <= evidenceWindow));
      if (matches.length === 1) {
        const match = matches[0];
        if (!match.visual) {
          match.visual = seen.visual;
          match.visualSeconds = seen.visualSeconds;
        }
        if (match.seconds === null) match.seconds = frame.seconds;
        if (!match.time) match.time = seen.time;
      } else if (!matches.length && stops.length < maxStops) {
        stops.push(seen);
      }
    }
  }
  if (stops.every(stop => stop.seconds !== null)) stops.sort((a, b) => a.seconds - b.seconds);
  return stops.map(stop => {
    const flags = ["Confirm the place and branch."];
    if (!stop.visual) flags.push("Transcript only. The name may be misheard.");
    if (!stop.speech) flags.push("Frame text only. The name may be misread.");
    if (!stop.time) flags.push("Choose a start time.");
    if (!stop.duration) flags.push("45 min suggested.");
    return { ...stop, duration: stop.duration ?? 45, uncertainty: flags.join(" ") };
  });
}

export async function readVideoDraft(file, signal) {
  signal?.throwIfAborted();
  if (!file || file.size > maxDraftBytes) throw Error("Choose a Mac evidence JSON file up to 1.5 MB.");
  let draft;
  try {
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength > maxDraftBytes) throw Error();
    draft = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw Error("Open a readable UTF-8 JSON file from the Mac video tool.");
  }
  signal?.throwIfAborted();
  const invalid = () => { throw Error("This Mac evidence file has an unsupported or invalid v1 format."); };
  const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const keys = ["kind", "version", "videoId", "language", "durationSeconds", "speech", "frames", "warnings"];
  if (!isRecord(draft) || Object.keys(draft).some(key => !keys.includes(key))) invalid();
  const { kind, version, videoId, language, durationSeconds, speech, frames, warnings = [] } = draft;
  if (kind !== "japan-planner-video" || version !== 1 ||
      (videoId !== null && (typeof videoId !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(videoId))) ||
      !["auto", "yue", "zh", "en", "ja"].includes(language) ||
      !Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 7200 ||
      !Array.isArray(warnings) || warnings.some(warning => typeof warning !== "string")) invalid();
  for (const entries of [speech, frames]) {
    if (!Array.isArray(entries) || entries.length > 1200) invalid();
    let previous = 0;
    for (const entry of entries) {
      if (!isRecord(entry) || Object.keys(entry).some(key => key !== "seconds" && key !== "text") ||
          !Number.isFinite(entry.seconds) || entry.seconds < previous || entry.seconds > durationSeconds ||
          typeof entry.text !== "string" || [...entry.text].length >= 600) invalid();
      previous = entry.seconds;
    }
  }
  const cues = speech.flatMap(({ seconds, text }) =>
    (text.match(/[^\r\n]+/gu) ?? []).map(line => ({ seconds, text: line, day: 1 })));
  return { stops: compareEvidence(cues, frames, false), speech, frames, warnings };
}

// The published Apache-2.0 Tesseract core includes WebAssembly. Only these
// versioned, integrity-checked assets are fetched; frames stay on this device.
const assets = [
  ["tesseract.js-core@6.0.0/tesseract-core-lstm.wasm.js", "d1o1328q4QDgJglEPmvVyvzQeYPdYXVFTKSkMqdzBoc="],
  ["@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz", "RbTLNGckrBd08cNvQvGCuIe82yjr5j5v/5CsQfP8/5E="],
  ["@tesseract.js-data/jpn@1.0.0/4.0.0_best_int/jpn.traineddata.gz", "K2Pr+/FITeSgjOU7Ke+YocF2WKk8vTistmXX0xbQvog="],
];

// The dedicated worker needs only memory, decompression and messages.
// Shadow origin storage and networking before loading the pinned runtime.
function restrictWorker() {
  for (const name of ["indexedDB", "caches", "cookieStore", "XMLHttpRequest",
    "WebSocket", "EventSource", "BroadcastChannel", "Worker", "SharedWorker"]) {
    Object.defineProperty(self, name, { value: undefined, configurable: false });
  }
  // Emscripten loads its embedded WASM via a data URL.
  const read = self.fetch.bind(self);
  Object.defineProperty(self, "fetch", { value: async url => {
    if (typeof url !== "string" || !url.startsWith("data:application/octet-stream;base64,")) throw Error("Unexpected network request.");
    return read(url, { credentials: "omit" });
  } });
  Object.defineProperty(self, "importScripts", { value: () => { throw Error("Unexpected script request."); } });
}

function ocrWorker() {
  let core, api;
  self.onmessage = async ({data}) => {
    try {
      if (data.languages) {
        core = await self.TesseractCore({ printErr: () => {} });
        for (const [lang, bytes] of Object.entries(data.languages)) {
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
          core.FS.writeFile(lang + ".traineddata", new Uint8Array(await new Response(stream).arrayBuffer()));
        }
        api = new core.TessBaseAPI();
        if (api.Init(null, "eng+jpn", 1, null)) throw Error();
        api.SetVariable("tessedit_pageseg_mode", "11"); // Sparse signs and captions.
        self.postMessage({ text: "" });
      } else {
        core.FS.writeFile("/input", new Uint8Array(data));
        if (api.SetImageFile(1, 0)) throw Error();
        const text = api.GetUTF8Text();
        api.Clear();
        self.postMessage({ text });
      }
    } catch {
      self.postMessage({ error: "Could not read the frame locally." });
    }
  };
}

function waitFor(target, type, signal, start) {
  return new Promise((resolve, reject) => {
    function cleanup() {
      signal.removeEventListener("abort", fail);
      target.removeEventListener("error", fail);
      target.removeEventListener(type, done);
    }
    function fail() {
      cleanup();
      reject(signal.reason ?? Error("Cannot decode this video. Try an MP4 or WebM with a supported codec."));
    }
    function done(event) {
      cleanup();
      if (event.data?.error) reject(Error(event.data.error));
      else resolve(event.data?.text);
    }
    signal.throwIfAborted();
    signal.addEventListener("abort", fail, { once: true });
    target.addEventListener("error", fail, { once: true });
    target.addEventListener(type, done, { once: true });
    start();
  });
}

async function readFrames(file, transcript, signal, onProgress) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const source = URL.createObjectURL(file);
  let worker, workerURL;
  try {
    await waitFor(video, "loadeddata", signal, () => { video.src = source; });
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth) throw Error("This video needs a readable duration.");
    onProgress("Loading English and Japanese text recognition (9 MB)…");
    const [core, eng, jpn] = await Promise.all(assets.map(async ([path, checksum]) => {
      const response = await fetch("https://cdn.jsdelivr.net/npm/" + path, {
        signal, credentials: "omit", referrerPolicy: "no-referrer", integrity: "sha256-" + checksum,
      });
      if (!response.ok) throw Error("Unreadable OCR asset.");
      return response.arrayBuffer();
    })).catch(() => {
      signal.throwIfAborted();
      throw Error("Frame recognition is unavailable. Check your connection or remove the video to use captions only.");
    });
    workerURL = URL.createObjectURL(new Blob(["(", restrictWorker.toString(), ")();\n", core, "\n(", ocrWorker.toString(), ")();"], {type: "text/javascript"}));
    worker = new Worker(workerURL);
    const recognize = message => waitFor(worker, "message", signal, () => worker.postMessage(message));
    await recognize({languages:{eng,jpn}});
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1080 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");
    const count = Math.min(maxFrames, Math.max(1, Math.ceil(video.duration / 4)));
    const anchors = extract(captionCues(transcript)).filter(s => s.seconds !== null && s.seconds < video.duration);
    // One sample per interval keeps the end of the video represented even
    // when all the named caption cues occur near the beginning.
    const interval = video.duration / count;
    const frames = [];
    for (let i = 0; i < count; i++) {
      const anchor = anchors.find(stop => Math.floor(stop.seconds / interval) === i);
      const point = anchor ? Math.min(video.duration * 0.99, anchor.seconds + 0.35) : (i + 0.5) * interval;
      onProgress(`Reading frame ${i + 1} of ${count}…`);
      await waitFor(video, "seeked", signal, () => { video.currentTime = point; });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!image) throw Error("The browser could not capture this frame.");
      frames.push({ seconds: point, text: await recognize(await image.arrayBuffer()) });
    }
    return frames;
  } finally {
    worker?.terminate();
    if (workerURL) URL.revokeObjectURL(workerURL);
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(source);
  }
}

export async function analyzeLocalVideo({ file, transcript = "", signal, onProgress = () => {} }) {
  signal?.throwIfAborted();
  if (typeof transcript !== "string" || transcript.length > 250000) throw Error("Paste up to 250,000 transcript characters.");
  if (!file && !transcript.trim()) throw Error("Choose a video or paste a transcript.");
  if (!file) return videoCandidates(transcript);
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(Error("Frame reading timed out. Try a shorter video or use captions only.")), 90000);
  try {
    const frames = await readFrames(file, transcript, controller.signal, onProgress);
    return videoCandidates(transcript, frames);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
    controller.abort();
  }
}
