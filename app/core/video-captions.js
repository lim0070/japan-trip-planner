// Read captions without a provider. Playback positions are never itinerary times.
import winter from "./winter-transit-data.js";
import {shortlist} from "./video-places.js";

const maxStops = 60;
const maxFrames = 12;
const maxDraftBytes = 1_500_000;
const evidenceWindow = 15;
const playback = /^\[?(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)(?:[.,](\d{1,3}))?\]?(?:\s+|$)/u;
const visitClock = /(?:\b(at|by|from|around|arrive|arriving)\s+|午前|午後)?\b([01]?\d|2[0-3])[:時]([0-5]\d)(?:分|\s*[ap]\.?m\.?|\s*JST)?/iu;
const clockBeforeName = new RegExp(visitClock.source + "(?:に|へ|から)?", visitClock.flags);
const dayHeading = /^(?:day\s*(\d{1,2})\b|(\d{1,2})日目)\s*[:·.、–—-]?\s*/iu;
const eastAsianPlaceKind = "[駅站]前|バス停|駅|站|神社|大社|お寺|寺|公[園园]|美[術术][館馆]|水族[館馆]|[動动]物[園园]|展望台|天守閣|[温溫]泉|商店街|博物[館馆]|市[場场]|空港|[機机][場场]|ラーメン店|本店|支店|カフェ|旅[館馆]|ホテル|城|庭[園园]|朝市";
const eastAsianPlace = new RegExp(String.raw`[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー々・A-Z0-9]{1,50}?(?:${eastAsianPlaceKind})(?!(?:前|下|上|口|公[園园])?[駅站])`, "gu");
// Common travel clauses before a name. Keep particles inside names such as 道の駅.
const eastAsianLead = /今日は|きょうは|今朝は|それから|続いて|つづいて|次は|まずは?|最後に|(?:電車|地下鉄|バス|新幹線|徒歩)で|に着いて|(?:で)?乗り換えて|(?:から)?出発して|(?:我哋|我們|我们)?(?:今天|今日|而家|現在|现在)(?:從|从|到|在|喺|去)?|(?:搭|坐|乘|乘坐)(?:電車|电车|地鐵|地铁|巴士|公交|新幹線|新干线)(?:去|到|往)?|(?:跟[住著着]|接[著着]|然[後后]|之[後后]|最後|最后)(?:再|就)?(?:去|到|往)?|前往|抵[達达]|參觀|参观|遊覽|游览|^\s*(?:從|从|喺|去|到|在|往)(?=\p{Script=Han})/gu;
const englishPlaceKind = "Station|Shrine|Temple|Park|Market|Gardens?|Castle|Museum|Tower|Observatory|Onsen|Aquarium|Airport|Mall|Outlets?|Hotel|Cafe|Café|Restaurant|Street|Ropeway|Beach|Bus Stop|Bridge|Palace|Zoo|Hall";
const englishPlace = new RegExp(String.raw`(?:[\p{Lu}\d][\p{L}\d'’-]*\s+){1,6}(?:${englishPlaceKind})\b`, "gu");
const spokenEnglishPlace = new RegExp(String.raw`\b(?:from|to|at|via|visit(?:ing|ed)?|left)\s+((?:(?!(?:the|a|an|to|at|from|via|our|this|by|and|then)\b)[\p{L}\d][\p{L}\d'’-]*\s+){1,5}?(?:${englishPlaceKind}))\b`, "giu");
const knownEnglishPlace = /\b(?:Tokyo Station|Ueno Station|Sens[oō]-?ji Temple)\b/giu;
const placeEnding = new RegExp(String.raw`(?:${eastAsianPlaceKind}|\b(?:${englishPlaceKind}))$`, "iu");
const splitSentences = /(?<=[。！？!?])|\.\s+|(?:→|->|⇒|;|、次は)/u;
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

function namesIn(text, visual, draft = false) {
  const line = text.replace(clockBeforeName, " ").replace(/\s+/gu, " ").trim()
    .replace(/(?<=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]) (?=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}])/gu, "")
    .replace(/(?:下一站|下[個个]站)(?:是|到)?/gu, " ")
    .replace(/^(?:(?:first|then|next|finally)\b|stop\s*\d+|まずは?|続いて|次は|最後に)\s*[,.:、-]?\s*/iu, "")
    .replace(/^(?:at|from|to|visiting|visit|arriving at)\s+/iu, "");
  if (stopAliases.has(line.normalize("NFKC").toLowerCase())) return [line];
  const asian = [...line.matchAll(eastAsianPlace)].flatMap(match => {
    const phrase = match[0];
    const next = line[match.index + phrase.length] ?? "";
    if (draft && ((phrase.endsWith("城") && /[市區区鎮镇]/u.test(next)) ||
        (phrase.endsWith("站") && /[台務务長长點点房口]/u.test(next)))) return [];
    // Preserve the actual spelling. Only remove recognized surrounding words.
    const lead = [...phrase.matchAll(eastAsianLead)].at(-1);
    let start = lead ? lead.index + lead[0].length : 0;
    if (!lead && match.index > 0 && /[駅站寺]/u.test(line[match.index - 1]) &&
        /^(?:と|へ|に|や|を)(?=[\p{Script=Han}\p{Script=Katakana}])/u.test(phrase)) start = 1;
    return [{ index: match.index + start, name: phrase.slice(start) }];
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
  const titleCase = (!visual || draft) && words.length <= 5 && words.every(word => /^\p{Lu}[\p{L}\d'’-]*$/u.test(word));
  const japaneseTitle = /^[\p{Script=Han}\p{Script=Katakana}ー々・]{2,18}$/u.test(title);
  if (named || (title === line && (titleCase || japaneseTitle))) return [title];
  return [];
}

function extract(cues, visual = false) {
  const stops = [];
  for (const { text, day, seconds } of cues) {
    if (!text) continue;
    const address = text.match(/^(?:住所|address)\s*:\s*(.+)/iu);
    if (address) {
      if (stops.at(-1)?.day === day) stops.at(-1).address = address[1].slice(0, 400);
      continue;
    }
    for (const sentence of text.split(splitSentences)) {
      const names = namesIn(sentence, visual);
      const stay = sentence.match(/(?:stay(?:ed)?(?: here)?(?: for)?|spent|spend|visit for|滞在)\s*(\d{1,3})\s*(minutes?|mins?|分|hours?|時間)/iu);
      const minutes = stay ? Number(stay[1]) * (/^h|時間/iu.test(stay[2]) ? 60 : 1) : 0;
      for (const name of names) {
        const prev = stops.at(-1);
        const time = names.length === 1 ? clock(sentence) : "";
        if (prev && identity(prev.name) === identity(name) && prev.day === day &&
            (prev.seconds === null || seconds === null || Math.abs(prev.seconds - seconds) <= evidenceWindow) &&
            (!time || !prev.time || time === prev.time)) {
          if (!prev.time) prev.time = time;
          continue;
        }
        const evidence = sentence.trim().slice(0, 300);
        stops.push({ name, address: "", day, seconds, time, duration: minutes > 0 && minutes <= 720 && names.length === 1 ? minutes : null,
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
  const cues = captionCues(transcript);
  const stops = extract(cues);
  const timed = cues.filter(cue => cue.seconds !== null);
  for (const frame of frames) {
    const day = timed.findLast(cue => cue.seconds <= frame.seconds)?.day ?? 1;
    const lines = frame.text.split(/\r?\n/u).map(text => ({text, seconds: frame.seconds, day}));
    for (const seen of extract(lines, true)) {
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
  return stops.map(reviewStop);
}

function reviewStop(stop) {
  const flags = ["Confirm the place and branch."];
  if (!stop.visual) flags.push("Transcript only. The name may be misheard.");
  if (!stop.speech) flags.push("Frame text only. The name may be misread.");
  if (!stop.time) flags.push("Choose a start time.");
  if (!stop.duration) flags.push("45 min suggested.");
  return { ...stop, duration: stop.duration ?? 45, uncertainty: flags.join(" ") };
}

const explicitPlace = /^place[ \t]*[:：][ \t]*([\s\S]*)$/iu;
const recommendations = /^(?:up next|recommended(?:\s+videos?|\s+for you)?|related videos?|suggested videos?|more videos?)\b|^(?:推薦(?:影片|視頻|视频)|[为為]你推薦|[为為]你推荐|相關影片|相关视频|接[下著着][來来]播放|即將播放|おすすめ|関連動画|次の動画)/iu;
const playerText = /^(?:(?:play|pause|mute|unmute|subtitles|captions|settings|chapters|share|subscribe|comments|autoplay|fullscreen|watch later)\s*(?:[:：·|（(]|$)|\d[\d,.\s]*\s*(?:views?\b|likes?\b|[次人](?:[觀观]看|播放)|回視聴)|[\d:]+\s*\/\s*[\d:]+$|(?:播放|暫停|暂停|字幕|自動播放|自动播放|稍[後后][觀观]看|訂[閱阅]|订阅|全螢幕|全屏|チャンネル登録|共有|再生|一時停止|全画面)\s*(?:[:：·|（(]|$))/iu;
const trainChatter = /^(?:the (?:next|last) stop is|next stop\s*[:：]|the train is (?:now )?(?:approaching|arriving|delayed)|doors? (?:open|close)|請(?:小心|勿|在|注意)|请(?:小心|勿|在|注意)|(?:本站|下一站|下[個个]站)(?:係|是|[为為]|將|将|即|到|[:：])|(?:本次|本班)?(?:列[車车]|[電电][車车]|車|车)(?:即將|即将|將會|将会|正在|已[經经]|到站|延[誤误]|停[駛驶])|(?:次は|まもなく)\s*.+(?:駅です|に到着)|列車はまもなく)/iu;
const sentenceFragment = /(?:我哋|我們|我们|你哋|佢[哋係]|唔[知係使]|喺度|[呢嗰][個个度間间]|[這这那][個个裡里邊边間间]|可以|其[實实]|就快|等陣|一[陣阵]|好多|要搭|返去|行[過过]去|係咪|原[來来]|有冇|有沒有|有没有|算係|出[發发]點|(?:即將|即将|即刻).{0,3}到|嘅(?:[車车]?站|寺|店)|(?:^|\s)(?:you|we|they|just|actually|maybe|minutes?)\b)/iu;
const genericPlace = /^(?:(?:本|新|同一|另一|[這这那每][個个]?|前[面方]|[後后]面|附近|普通|地[鐵铁]|高[鐵铁]|[火電电][車车]|[起終终][點点]|[總总]|[转轉换換]乘|[轉转][車车]|公[車车]|公交|巴士|下一|下[個个]|[到進进出落過过上入]|[上下落][車车]|抵[達达])[車车]?[站駅]|[車车]站|[站駅]前|附近的?.+|我的.+|hotel|airport|station|bus stop|park|temple|[測测][試试]|景[點点])$/iu;
const visitCue = /\b(?:arriv(?:e|ed) at|return(?:ed)? to|came back to|visit(?:ed)?|stopped at|we left)\b|(?:返到|再次(?:到|去)|重返|到[達达]|[參参][觀观]|に戻|に着[いく]|へ行|から出発)/iu;

function selectDraftStops(speech, frames, duration) {
  const entries = [
    ...speech.map(cue => ({...cue, channel:"speech"})),
    ...frames.map(cue => ({...cue, channel:"visual"})),
  ].sort((a,b) => a.seconds - b.seconds);
  const scenes = [], latest = new Map();
  for (const { seconds, text, channel } of entries) {
    const visual = channel === "visual";
    const timeKey = visual ? "visualSeconds" : "speechSeconds";
    let recommendationsTail = false;
    for (const raw of text.split(/\r?\n/u)) {
      const line = raw.trim();
      const label = line.match(explicitPlace);
      const explicit = Boolean(label);
      const supplied = label?.[1].trim();
      if (explicit && (!supplied || supplied.length > 250 || !/[\p{L}\p{N}]/u.test(supplied) ||
          /[\p{Cc}\p{Zl}\p{Zp}]|^(?:[a-z][a-z0-9+.-]*:\/\/|(?:javascript|data):)/iu.test(supplied))) continue;
      // An explicit annotation can follow OCR noise from the same frame.
      if (visual && recommendations.test(line)) recommendationsTail = true;
      if (!explicit && (!line || recommendationsTail || playerText.test(line))) continue;
      for (const part of explicit ? [line] : line.split(splitSentences)) {
        if (!explicit && trainChatter.test(part.trim())) continue;
        for (const name of explicit ? [supplied] : namesIn(part, visual, true)) {
          const known = stopAliases.has(name.normalize("NFKC").toLowerCase());
          if (!explicit && !known && (genericPlace.test(name) || sentenceFragment.test(name) || recommendations.test(name) || playerText.test(name))) continue;
          const key = identity(name);
          let scene = latest.get(key);
          if (!scene || seconds - scene.first > evidenceWindow) {
            scene = { key, first:seconds, name, speech:"", visual:"", speechSeconds:null, visualSeconds:null,
              repeatedSign:false, named:false, visit:false, explicitChannel:null };
            scenes.push(scene);
            latest.set(key, scene);
          }
          scene.named ||= explicit || known || placeEnding.test(name);
          scene.visit ||= !visual && visitCue.test(part);
          if (visual && scene.visualSeconds !== null && seconds - scene.visualSeconds >= 1) scene.repeatedSign = true;
          if (explicit && (!scene.explicitChannel || (scene.explicitChannel === "visual" && !visual))) {
            scene.name = name;
            scene.explicitChannel = channel;
          }
          if (!scene[channel] || (explicit && !explicitPlace.test(scene[channel]))) {
            scene[channel] = part.trim().slice(0,300);
            scene[timeKey] = seconds;
            if (!visual && !scene.explicitChannel) scene.name = name;
          }
        }
      }
    }
  }

  // Balance the review limit across the whole clip. Each time window gives
  // its first slots to corroborated names, then legible signs, then speech.
  const windowCount = Math.max(1, Math.min(12, Math.ceil(duration / 120)));
  const buckets = Array.from({length:windowCount}, () => []);
  const series = new Map();
  for (const [order, scene] of scenes.entries()) {
    const both = Boolean(scene.visual && scene.speech);
    if (!scene.named && !both && !scene.repeatedSign) continue;
    const seconds = scene.speechSeconds ?? scene.visualSeconds;
    const bucket = duration ? Math.min(windowCount - 1, Math.floor(seconds * windowCount / duration)) : 0;
    const score = scene.explicitChannel ? 5 : both ? 4 : scene.visual ? (scene.named ? 3 : 2) : 1;
    const use = series.get(scene.key) ?? [];
    use.push({scene,seconds,score,order,bucket});
    series.set(scene.key,use);
  }
  let eligible = 0;
  for (const uses of series.values()) {
    // A weak title recurring across the clip is likely fixed player text.
    // Keep independently evidenced returns, or one named occurrence for review.
    const persistent = uses.length >= 4 && new Set(uses.map(use => use.bucket)).size >= 4;
    let retained = uses;
    if (persistent) {
      retained = uses.filter(({scene}) => scene.explicitChannel || scene.visit ||
        (scene.visual && scene.speech && scene.visual !== scene.speech));
      if (!retained.length) retained = uses.filter(({scene}) => scene.named).sort((a,b) => b.score - a.score).slice(0,1);
    }
    for (const use of retained) {
      buckets[use.bucket].push(use);
      eligible++;
    }
  }
  for (const bucket of buckets) bucket.sort((a,b) => b.score - a.score || a.seconds - b.seconds || a.order - b.order);
  const selected = [];
  // Explicit Mac annotations get room before the raw guesses fill the review.
  for (const explicit of [true,false]) {
    if (selected.length === maxStops) break;
    const windows = buckets.map(bucket => bucket.filter(({scene}) => Boolean(scene.explicitChannel) === explicit));
    const target = Math.min(maxStops, selected.length + windows.reduce((sum, window) => sum + window.length, 0));
    for (let index = 0; selected.length < target; index++) {
      for (const window of windows) {
        if (window[index]) selected.push(window[index]);
        if (selected.length === target) break;
      }
    }
  }
  const stops = selected.sort((a,b) => a.seconds - b.seconds || a.order - b.order).map(({scene, seconds}) => reviewStop({
    name:scene.name, address:"", day:1, seconds, time:"", duration:null,
    visual:scene.visual, speech:scene.speech, visualSeconds:scene.visualSeconds, speechSeconds:scene.speechSeconds,
  }));
  return {stops, omitted:eligible - selected.length};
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
  // Older full-tab captures may include a recommendation rail repeated over
  // unrelated scenes. Prefer the extension's stricter, full-clip shortlist
  // when persistent overlays are present. Never replace explicit annotations.
  if (frames.length>=30 && durationSeconds>60 &&
      ![...speech,...frames].some(row=>/(?:^|\n)\s*Place\s*[:：]/iu.test(row.text))) {
    const counts=new Map();
    for(const frame of frames){
      for(const text of new Set(frame.text.split(/\r?\n/u).map(s=>s.trim()).filter(s=>s.length>=4))){
        counts.set(text,(counts.get(text)||0)+1);
      }
    }
    const persistent=new Set([...counts].filter(([,n])=>n>=Math.max(10,frames.length*.14)).map(([name])=>name));
    if(persistent.size) {
      const cleaned=frames.map(({text,seconds})=>({seconds,text:text.split(/\r?\n/u)
        .filter(t=>!persistent.has(t.trim())).join("\n")}));
      const picks=shortlist({...draft,frames:cleaned});
      const visits=picks.filter(p=>!p.optional);
      if (picks.length) {
        const stops=(visits.length?visits:picks).map(p=>reviewStop({
          day:1, name:p.name, seconds:p.at, address:"", time:"",duration:null,
          visual:p.frame?.quote||"",visualSeconds:p.frame?.at??null,
          speech:p.disagree?"":p.speech?.quote||"",speechSeconds:p.disagree?null:p.speech?.at??null
        }));
        const notes=[...warnings,"Repeated background text was filtered. Check the original for missing stops and stations."];
        for(const p of visits.filter(p=>p.disagree).slice(0,5))
          notes.push("Confirm the spelling of "+p.name+". Speech suggests "+p.speech.name+".");
        return {stops,omitted:0,speech,frames,warnings:notes};
      }
    }
  }
  return { ...selectDraftStops(speech, frames, durationSeconds), speech, frames, warnings };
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
