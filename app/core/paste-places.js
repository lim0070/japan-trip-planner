import { safeURL } from "./model.js";

const listNumber = /^\d+[.)、]\s*/u;
const bullet = /^[-*•]\s+/u;
const heading = /^(#{1,6})\s+/u;
const markdownLink = /\[([^\[\]\n]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/giu;
const addressLabel = /^(?:address|所在地|住所)\s*[:：]\s*/iu;
const sourceLabel = /^(?:source(?:\s+url)?|official\s+(?:site|website|link)|website|url|出典|公式サイト)\s*[:：]\s*/iu;
const sharedHeading = /^(?:about\b|shared notes?\b|general notes?\b|notes for all\b|caveats?\b|summary\b|まとめ|注意事項)/iu;

function safeUrl(value) {
  const url = safeURL(value);
  return url && url.length <= 2048 ? url : "";
}

function lineText(value) {
  return value.replace(markdownLink, "$1").replace(/\*\*|__|\x60/gu, "").replace(/^\*(.+)\*$/u, "$1").trim();
}

function linkIn(value) {
  const link = [...value.matchAll(markdownLink)][0];
  if (link) return safeUrl(link[2]);
  const bare = value.match(/https?:\/\/[^\s<>"'「」]+/iu);
  return bare ? safeUrl(bare[0].replace(/[.,;!?。]+$/u, "")) : "";
}

function placeTitle(raw) {
  const withoutPrefix = lineText(raw.replace(heading, "").replace(bullet, "")).replace(listNumber, "")
    .replace(/^(?:name|shop name|店名|名称)\s*[:：]\s*/iu, "");
  const text = withoutPrefix.replace(/\s+https?:\/\/\S+$/iu, "").trim();
  // Research headings often give the Japanese name followed by a translation.
  const [localName] = text.split(/\s+[—–]\s+/u);
  return /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(localName) ? localName : text;
}

function shortTitle(text) {
  return text.length > 0 && text.length <= 160 && !/[.!?。！？:]$/u.test(text)
    && !/^(?:https?:\/\/|[-•]\s|\w{1,15}[:：])/iu.test(text);
}

// The import is entirely local. Keep an absent address or link empty.
export function parsePastedPlaces(input) {
  if (typeof input !== "string") return [];
  const lines = input.replace(/:chatgpt-content-reference\{[^}\n]*\}/gu, "")
    .replace(/\r\n?/gu, "\n").split("\n").map(line => line.trim()).filter(Boolean);
  const places = [], shared = new Set();
  const simpleList = lines.length > 0 && lines.every(line =>
    bullet.test(line) && shortTitle(lineText(line.replace(bullet, ""))));
  let current = null, inShared = false, allShared = false;

  for (let index = 0; index < lines.length; index++) {
    const raw = lines[index], titleLine = raw.replace(heading, "");
    const content = lineText(titleLine.replace(bullet, ""));
    const next = lines[index + 1] ?? "";
    const nextContent = lineText(next.replace(bullet, ""));
    const numbered = listNumber.test(content);
    const level = raw.match(heading)?.[1].length ?? 0;

    if (!numbered && shortTitle(content) && sharedHeading.test(content)) {
      if (places.length) {
        inShared = true;
        allShared = /^(?:shared notes?|general notes?|notes for all|caveats?|注意事項)/iu.test(content);
        current = null;
      }
      continue;
    }
    if (numbered) inShared = false;
    if (inShared) {
      // Keep qualifications that apply across the list with each saved place.
      if (allShared || /unconfirmed|unverified|not (?:yet )?(?:confirmed|verified)|(?:haven[’']t|couldn[’']t) (?:verify|confirm|verified|confirmed)|may (?:vary|change)|can change|check (?:before|ahead)|subject to|未確認|要確認/iu.test(content))
        shared.add(content);
      continue;
    }

    const named = /^(?:name|shop name|店名|名称)\s*[:：]/iu.test(content);
    const nextIsPlace = listNumber.test(next.replace(heading, "").replace(bullet, "")) || /^#{3,6}\s/u.test(next);
    if (!numbered && !named && nextIsPlace &&
        (level || (shortTitle(content) && /\s[—–]\s/u.test(content)))) {
      current = null;
      continue;
    }
    const bareTitle = shortTitle(content) && (!current || current.address) && addressLabel.test(nextContent);
    const bilingualTitle = shortTitle(content) && /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}].*\s[—–]\s/u.test(content);
    if (numbered || named || simpleList || level >= 3 || bareTitle || bilingualTitle ||
        (level >= 1 && linkIn(titleLine))) {
      const name = placeTitle(titleLine);
      current = name ? { name, address: "", sourceUrl: linkIn(titleLine), notes: [] } : null;
      if (current) places.push(current);
      continue;
    }

    if (!current) continue;
    if (addressLabel.test(content)) {
      const address = content.replace(addressLabel, "");
      // Put directions ("— head to 2F", for example) in notes, outside Maps queries.
      const [street, ...directions] = address.split(/\s+[—–]\s+/u);
      current.address = street.trim();
      if (directions.length) current.notes.push(directions.join(" — "));
    } else if (sourceLabel.test(content) || /^https?:\/\/\S+$/iu.test(content) ||
               /^\[[^\]]+\]\(https?:\/\//iu.test(raw)) {
      const url = linkIn(raw);
      if (url && !current.sourceUrl) current.sourceUrl = url;
      else if (url && url !== current.sourceUrl) current.notes.push(url);
    } else if (content) {
      current.notes.push(content);
    }
  }
  return places.map(place => ({ ...place, notes: [...place.notes, ...shared].join("\n") }));
}

// A rendered chat usually carries links on the HTML clipboard but only names
// on the plain-text clipboard. Template content stays inert and is never mounted.
export function placesTextFromHtml(html) {
  if (!html || typeof document === "undefined") return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  const parts = [];
  function visit(node) {
    if (node.nodeType === 3) { parts.push(node.textContent.replace(/\s+/gu, " ")); return; }
    if (node.nodeType !== 1 || /^(?:SCRIPT|STYLE|TEMPLATE|IFRAME|NOSCRIPT|SVG|OBJECT)$/u.test(node.tagName) ||
        node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return;
    const tag = node.tagName;
    if (tag === "A") {
      const label = node.textContent.trim(), url = safeUrl(node.getAttribute("href"));
      parts.push(label && url ? `[${label}](${url})` : label);
      return;
    }
    if (tag === "BR") { parts.push("\n"); return; }
    const block = /^(?:H[1-6]|P|DIV|SECTION|ARTICLE|LI|UL|OL|BLOCKQUOTE|TR)$/u.test(tag);
    if (block) parts.push("\n");
    if (/^H[1-6]$/u.test(tag)) parts.push("#".repeat(Number(tag[1])) + " ");
    if (tag === "LI" && node.parentElement?.tagName === "OL") parts.push("1. ");
    for (const child of node.childNodes) visit(child);
    if (block) parts.push("\n");
  }
  for (const node of template.content.childNodes) visit(node);
  return parts.join("").replace(/^[ \t]+|[ \t]+$/gmu, "")
    .replace(/^1\.\n+(?:#{1,6}\s*)?/gmu, "1. ")
    .replace(/\n{3,}/gu, "\n\n").trim();
}
