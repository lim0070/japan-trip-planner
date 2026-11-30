import { ensurePlace, flag, manualPlace } from "./model.js";

// Retain branch names and street numbers. Ignore differences common to copied Japanese addresses.
const normalized = text => (text ?? "").normalize("NFKC").toLowerCase()
  .replace(/[‐‑‒–—−]/g, "-").replace(/\s+/g, "");
const keyFor = (name, address) => JSON.stringify([normalized(name), normalized(address)]);

function savedIndex(state) {
  const favourite = new Set(state.flags.filter(row => row.favourite).map(row => row.placeKey));
  const matches = new Map();
  for (const local of state.places) {
    // The original identity still matches after a traveler edits the displayed name or address.
    for (const place of [local.snapshot, { ...local.snapshot, ...local.overrides }]) {
      for (const name of [place.names.ja, place.names.en, place.names.romaji].filter(Boolean)) {
        const key = keyFor(name, place.address.ja || place.address.en);
        if (!matches.has(key) || favourite.has(place.key)) matches.set(key, local);
      }
    }
  }
  return { favourite, matches };
}

export function previewPastedSpots(state, places) {
  const { favourite, matches } = savedIndex(state);
  const seen = new Set();
  return places.map(place => {
    const key = keyFor(place.name, place.address);
    const local = matches.get(key);
    const saved = local && favourite.has(local.snapshot.key);
    const status = seen.has(key) ? "Repeated in this list" : saved ? "Already saved" : "";
    seen.add(key);
    return { place, local, status };
  });
}

function placeNotes(text) {
  // The planner stores review notes in fields of up to 2,000 UTF-16 code units.
  return text.split(/\n+/).filter(Boolean).flatMap(line => line.match(/[\s\S]{1,2000}/g));
}

export function savePastedSpots(state, places) {
  let added = 0;
  for (const { place, local, status } of previewPastedSpots(state, places)) {
    if (status) continue;
    const notes = placeNotes(place.notes);
    const links = place.sourceUrl ? [{ kind: "source", label: "Place source", url: place.sourceUrl }] : [];
    let saved = local;
    if (saved) {
      const current = { ...saved.snapshot, ...saved.overrides };
      if (links.length && !current.links.some(link => link.url === place.sourceUrl))
        saved.overrides.links = [...current.links, ...links];
      const newNotes = notes.filter(note => !current.reviewNotes.includes(note));
      if (newNotes.length) saved.overrides.reviewNotes = [...current.reviewNotes, ...newNotes];
    } else {
      const manual = manualPlace();
      manual.names[/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(place.name) ? "ja" : "en"] = place.name;
      manual.address.ja = place.address || null;
      manual.links = links;
      manual.reviewNotes = notes;
      saved = ensurePlace(state, manual);
    }
    flag(state, saved.snapshot.key, "favourite", true);
    added++;
  }
  return added;
}
