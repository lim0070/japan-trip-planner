import {analyzeYoutube, youtubeUrl} from "./core/youtube-analysis.js";
import {analyzeLocalVideo, readVideoDraft} from "./core/video-captions.js";
import {effective, name as placeName} from "./core/model.js";
import {placeMatcher} from "./core/place-search.js";

// Look up only on request, and keep each branch's stable identity and source.
export function videoBranches(api, query) {
  const term = query.trim();
  if (!term) return [];
  const match = placeMatcher(term);
  if (!match) return [];
  const hits = [], seen = new Set();
  function consider(place, saved, version) {
    if (!place || seen.has(place.key)) return;
    seen.add(place.key);
    const address = place.address?.ja || place.address?.en;
    if (!address || place.operatingStatus?.value === "closed") return;
    const rank = match(place);
    if (rank >= 0) hits.push({place, saved, version, address, rank});
  }
  for (const entry of api.getState().places || []) consider(effective(entry), true, entry.sourceRef?.datasetVersion);
  for (const place of api.getPlaces?.() || []) consider(place, false);
  return hits.sort((a,b)=>a.rank-b.rank || Number(b.saved)-Number(a.saved)).slice(0,8);
}

const byId = id => document.getElementById(id);
const stamp = seconds => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
const warningText = warnings => warnings.slice(0,5).map(warning => warning.trim().slice(0,300)).filter(Boolean).join(" ");
const evidenceText = entries => entries.map(({seconds,text}) => `[${stamp(seconds)}] ${text}`).join("\n");

// A playback position never sets the travel clock. Dates outside this trip
// have no default destination. The user must assign them or skip the row.
export function videoSchedule(api) {
  const {modal, getState, getDay, days, esc, dateTitle, plan, report, save, clock, timeMinute} = api;
  const base = getState(), dates = days(), selectedDay = getDay()?.id;
  const offset = Math.max(0, dates.findIndex(day => day.id === selectedDay));
  const controller = new AbortController();
  const dialog = byId("dialog");
  modal("Video to timetable", `<section id="yt-input">
    <div class="tt-choices"><button type="button" aria-pressed="true" id="yt-local">On device</button><button type="button" aria-pressed="false" id="yt-online">YouTube with Gemini</button></div>
    <form autocomplete="off">
      <fieldset id="yt-remote" hidden disabled>
        <label>Public YouTube link<input id="yt-link" inputmode="url" placeholder="https://youtu.be/…" required></label>
        <p>Gemini compares the scenes with speech and any captions you provide. Google receives the public link and captions and may use them to improve its products. Your trip stays here.</p>
        <label>Gemini key for this request<input type="password" id="yt-key" autocomplete="off" maxlength="256" required></label>
        <label class="check"><input type="checkbox" required id="yt-consent">I’m using a free-tier project with billing off.</label>
        <small>Planner can’t check billing. The key isn’t saved. Choose On device to read a file or captions without a key.</small>
      </fieldset>
      <fieldset id="yt-device">
        <label>Mac video draft (.json)<input id="yt-draft-file" type="file" accept=".json,application/json" aria-describedby="yt-draft-help"></label>
        <small id="yt-draft-help">Use Send to Japan Planner in Chrome or choose a saved draft to compare speech and signs. You choose which stops to add.</small>
        <p id="yt-draft-ready" role="status"></p>
        <button type="button" id="yt-clear-draft" hidden>Clear evidence file</button>
        <details id="yt-no-matches" hidden>
          <summary>Review captured evidence</summary>
          <p id="yt-capture-warning" class="tt-warning" hidden></p>
          <label>Speech<textarea id="yt-captured-speech" rows="4" readonly></textarea></label>
          <label>On-screen text<textarea id="yt-captured-frames" rows="4" readonly></textarea></label>
          <p>Copy the place names you recognize. Clear the evidence file, then paste corrected captions and retry.</p>
        </details>
        <details id="yt-file-box">
          <summary>Open a video file instead</summary>
          <label>Video on this device<input id="yt-file" type="file" accept="video/*"></label>
          <p>Your file stays here. Reading Japanese and English text from up to 12 frames loads a 9 MB recognition tool from jsDelivr. Add captions below for the spoken words.</p>
        </details>
      </fieldset>
      <details id="yt-caption-box"><summary>Transcript or captions</summary>
        <label>Paste text, SRT or WebVTT<textarea id="yt-text" rows="4" placeholder="00:14 We arrived at Sendai Station…"></textarea></label>
        <label>Or open a caption file<input id="yt-caption-file" type="file" accept=".srt,.txt,.vtt,text/plain,text/vtt"></label>
      </details>
      <p>Draft starts on <b>${dateTitle(dates[offset].date)}</b>. Review each stop before adding it.</p>
      <p class="tt-error" role="alert"></p>
      <div class="tt-actions"><span id="yt-progress" role="status"></span><button type="submit" id="yt-analyze" class="primary">Read on device</button></div>
    </form></section>`);
  const root = byId("yt-input"), form = root.querySelector("form"), key = byId("yt-key");
  const submit = byId("yt-analyze"), status = byId("yt-progress"), error = form.querySelector('[role="alert"]');
  const remote = byId("yt-remote"), device = byId("yt-device"), captions = byId("yt-text");
  const draftFile = byId("yt-draft-file"), clearDraft = byId("yt-clear-draft"), draftReady = byId("yt-draft-ready");
  const fallback = byId("yt-no-matches");
  const buttons = [byId("yt-online"),byId("yt-local")];
  const active = () => dialog.open && root.isConnected && !controller.signal.aborted;
  dialog.addEventListener("close", () => {
    controller.abort();
    form.reset();
    if (!dialog.open && (root.isConnected || byId("yt-review"))) dialog.querySelector("#dialog-body").replaceChildren();
  }, {once:true});
  function toggle(local) {
    key.value = "";
    byId("yt-consent").checked = false;
    remote.hidden = remote.disabled = local;
    device.hidden = device.disabled = !local;
    buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===Number(local))));
    error.textContent = "";
    submit.textContent = local ? "Read on device" : "Analyze video";
  }
  buttons.forEach((button,i)=>button.onclick=()=>toggle(i===1));
  draftFile.onchange = () => {
    const selected = Boolean(draftFile.files[0]);
    clearDraft.hidden = !selected;
    draftReady.textContent = selected ? "Evidence file ready. Clear it to use a video file or captions instead." : "";
    fallback.hidden = true;
    error.textContent = "";
  };
  clearDraft.onclick = () => {
    draftFile.value = "";
    clearDraft.hidden = true;
    draftReady.textContent = "";
    error.textContent = "";
    byId("yt-caption-box").open = true;
    captions.focus();
  };
  byId("yt-caption-file").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 1000000) throw Error("Choose a caption file under 1 MB.");
      captions.value = await file.text();
      error.textContent = "";
    } catch { error.textContent = "Use a readable caption file under 1 MB."; }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled || !active()) return;
    const local = remote.disabled;
    error.textContent = "";
    fallback.hidden = true;
    submit.disabled = true;
    buttons.forEach(b=>b.disabled=true);
    status.textContent = local ? "Reading places…" : "Checking video and speech…";
    try {
      const url = local ? null : youtubeUrl(byId("yt-link").value);
      const params = {transcript:captions.value, signal:controller.signal};
      if (!local && !byId("yt-consent").checked) throw Error("Use a free-tier project or choose On device.");
      const draft = local && draftFile.files[0];
      let pending;
      if (draft) pending = readVideoDraft(draft, controller.signal);
      else if (local) pending = analyzeLocalVideo({...params, file:byId("yt-file").files[0], onProgress:line=>status.textContent=line});
      else pending = analyzeYoutube({...params, url, apiKey:key.value});
      key.value = "";
      const read = await pending;
      if (!active()) return;
      const stops = draft ? read.stops : read;
      const warnings = draft ? warningText(read.warnings) : "";
      if (!stops.length) {
        if (draft) {
          byId("yt-captured-speech").value = evidenceText(read.speech) || "No speech captured.";
          byId("yt-captured-frames").value = evidenceText(read.frames) || "No on-screen text captured.";
          const captureWarning = byId("yt-capture-warning");
          captureWarning.textContent = warnings;
          captureWarning.hidden = !warnings;
          fallback.open = true;
          fallback.hidden = false;
          throw Error("No place names matched. Review the captured evidence, then try corrected captions.");
        }
        byId("yt-caption-box").open = true;
        throw Error("No named stops found. Review your captions, add place names and retry, or enter blocks by hand.");
      }
      if (base !== getState()) throw Error("The trip changed. Close and reopen the importer.");
      review(stops, {url, fromDraft:Boolean(draft), warnings, omitted:draft ? read.omitted : 0});
    } catch(e) {
      if (active()) error.textContent = e.message;
    } finally {
      key.value = "";
      buttons.forEach(b=>b.disabled=false);
      submit.disabled = false;
      status.textContent = "";
    }
  };

  function review(stops, {url, fromDraft, warnings, omitted}) {
    const cursor = new Map();
    const items = stops.map((stop,index)=>{
      const d = dates[offset + stop.day - 1];
      const suggested = cursor.get(stop.day) ?? d?.startMinute ?? 540;
      const start = stop.time || (suggested < 1440 ? clock(suggested) : "");
      const duration = stop.duration ?? 45;
      cursor.set(stop.day, (start ? timeMinute(start) : 1440) + duration + 30);
      const at = stop.seconds == null ? "" : stamp(stop.seconds);
      const link = url && (at ? url + "&t=" + stop.seconds + "s" : url);
      const visualTime = fromDraft && stop.visualSeconds != null ? " · " + stamp(stop.visualSeconds) : "";
      const speechTime = fromDraft && stop.speechSeconds != null ? " · " + stamp(stop.speechSeconds) : "";
      const hints = [fromDraft ? (!stop.speech ? "Sign only. Check the spelling and branch." :
        !stop.visual ? "Speech only. Check the spelling and branch." : "Confirm the exact branch before including.") : stop.uncertainty,
        !d ? "Choose a date within this trip." : "",
        !fromDraft && !stop.time && start ? "Start suggested." : "",
        !fromDraft && !stop.duration ? "45 min suggested." : ""].filter(Boolean).join(" ");
      return `<article data-candidate="${index}">
        <div class="yt-row"><label class="check"><input type="checkbox" name="include" ${url && d && !stop.uncertainty && start ? "checked":""}>Include stop ${index+1}</label>
        ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Video ${at} ↗</a>` : at ? `<span>Video ${at}</span>` : ""}</div>
        <div class="yt-evidence"><div><b>On screen${visualTime}</b> ${esc(stop.visual || "Unconfirmed")}</div>
        <div><b>Speech or captions${speechTime}</b> ${esc(stop.speech || "Unconfirmed")}</div></div>
        ${hints ? `<p class="tt-warning">${esc(hints)}</p>` : ""}
        <div class="tt-fields"><label>Place<input name="place" maxlength="250" value="${esc(stop.name)}"></label>
        <label>Address or branch<input name="address" maxlength="400" value="${esc(stop.address || "")}"></label></div>
        ${fromDraft ? '<button type="button" data-lookup>Find address</button><div data-branches aria-live="polite"></div>' : ""}
        <div class="tt-fields yt-timing"><label>Trip date<select name="date"><option value="">Choose date</option>
        ${dates.map(x=>`<option value="${x.id}" ${x===d?"selected":""}>${dateTitle(x.date)}</option>`).join("")}</select></label>
        <label>Start (JST)<input type="time" name="start" value="${start}"></label>
        <label>Minutes<input type="number" name="duration" min="1" max="1440" value="${duration}"></label></div>
        ${fromDraft ? '<button type="button" data-preview>Preview this stop</button><div data-preview-result aria-live="polite"></div>' : ""}
      </article>`;
    });
    modal("Review video stops", `<section id="yt-review">
      <p>${stops.length} possible ${stops.length===1?"stop":"stops"}. ${fromDraft ? "Compare signs and speech, then preview a stop on its own against your saved day. Video times are playback positions. Suggested times use 45-minute visits and 30-minute gaps before any route check." : "Confirm each branch. Suggested times allow 30 minutes between visits until you check transit."}</p>
      ${omitted ? `<p>Showing 60 candidates from across the clip, with priority for names supported by speech and signs. ${omitted} additional candidates were left out. Review a shorter section for more.</p>` : !fromDraft && stops.length>=(url ? 30 : 60) ? "<p>Review the rest of the video separately.</p>" : ""}
      ${warnings ? `<p class="tt-warning">${esc(warnings)}</p>` : ""}
      ${items.join("")}<div id="yt-result" aria-live="polite"></div><p class="tt-error" role="alert"></p>
      <div class="tt-actions"><button id="yt-check">Check transit</button><button class="primary" id="yt-save" disabled>Add blocks</button></div></section>`);
    const shell = byId("yt-review"), result = byId("yt-result"), apply = byId("yt-save");
    const message = shell.querySelector('[role="alert"]');
    dialog.scrollTop = 0;
    byId("dialog-title").focus();
    let pending = null;
    let shownPreview = null;
    function invalidate() {
      pending = null;
      apply.disabled = true;
      message.textContent = result.textContent = "";
    }
    const linked = new Map();
    shell.oninput = shell.onchange = event => {
      invalidate();
      const field = event?.target;
      if (field?.name !== "include") clearPreview();
      if (fromDraft && ["place","address"].includes(field?.name)) {
        const item=field.closest("[data-candidate]");
        if (linked.delete(item) && field.name==="place") item.querySelector('[name="address"]').value="";
        item.querySelector("[data-branches]").replaceChildren();
      }
    };
    function clearPreview() {
      if (shownPreview) shownPreview.textContent = "";
      shownPreview = null;
    }
    function readBlock(item) {
      const field = name => item.querySelector(`[name="${name}"]`);
      const stop = stops[item.dataset.candidate];
      const day = dates.find(d => d.id === field("date").value);
      if (!day) throw Error("Choose a trip date for " + stop.name + ".");
      const name = field("place").value.trim();
      if (!name) throw Error("Enter a place name.");
      let source = "Local video or captions";
      if (url) source = url + (stop.seconds == null ? "" : "&t=" + stop.seconds + "s");
      if (fromDraft) source = "Mac video evidence" + (stop.seconds == null ? "" : " · playback " + stamp(stop.seconds));
      const notes = [source,stop.uncertainty ? "Review · "+stop.uncertainty : ""].filter(Boolean).join("\n");
      const choice = linked.get(item);
      const destination = choice ? {place:choice.place,version:choice.version ?? api.sourceVersion(choice.place)} :
        {name, address:field("address").value};
      return {day, change:{...destination, start:timeMinute(field("start").value), duration:Number(field("duration").value), notes}};
    }
    function previewStop(item) {
      clearPreview();
      const box = item.querySelector("[data-preview-result]");
      shownPreview = box;
      try {
        if (base !== getState()) throw Error("The trip changed. Reopen this draft against the latest trip.");
        const {day,change} = readBlock(item);
        const proposal = plan(day,[change]);
        const index = proposal.rows.findIndex(row => row.id === proposal.ids[0]);
        const legs = [proposal.rows[index]?.leg, proposal.rows[index + 1]?.leg].filter(Boolean);
        const verdict = !proposal.canApply ? "Timing conflict" : legs.some(leg=>leg.status === "check") ? "Travel needs checking" :
          legs.length ? "Checked connections fit" : "No adjacent visits to check";
        box.innerHTML = `<p><strong>${verdict}</strong> · ${dateTitle(day.date)}</p><p>Checks this stop alone against the saved day. Estimated walks and uncovered routes need confirmation.</p>` +
          (legs.length || proposal.issues.length ? report(day,proposal,false,false) : "");
      } catch (e) { box.textContent = e.message; }
    }
    shell.onclick = event => {
      const preview = event.target.closest("[data-preview]");
      if (preview) { previewStop(preview.closest("[data-candidate]")); return; }
      const lookup = event.target.closest("[data-lookup]");
      if (!lookup) return;
      const item = lookup.closest("[data-candidate]"), box = item.querySelector("[data-branches]");
      const name = item.querySelector('[name="place"]'), address = item.querySelector('[name="address"]');
      const choices = videoBranches(api, name.value);
      box.replaceChildren();
      const info = document.createElement("p");
      info.textContent = choices.length ? "Choose the exact branch. Edit the name to narrow the list." :
        "No address found in saved places or loaded catalogues. Edit the place name or enter the address.";
      box.append(info);
      for (const choice of choices) {
        const label = placeName(choice.place), button = document.createElement("button");
        button.type = "button";
        button.textContent = label + " · " + choice.address + (choice.saved ? " · Saved" : "") +
          (choice.place.operatingStatus?.value==="relocated" ? " · May have moved" : "");
        button.onclick = () => {
          invalidate();
          clearPreview();
          linked.set(item,choice);
          name.value=label;
          address.value=choice.address;
          box.textContent="Linked to " + (choice.saved ? "your saved place." : "the place catalogue.");
          lookup.focus();
        };
        box.append(button);
      }
    };
    byId("yt-check").onclick = () => {
      invalidate();
      const groups = new Map();
      try {
        if (base !== getState()) throw Error("The trip changed. Reopen this draft against the latest trip.");
        for (const item of shell.querySelectorAll("[data-candidate]")) {
          if (!item.querySelector('[name="include"]').checked) continue;
          const {day,change} = readBlock(item);
          if (!groups.has(day.id)) groups.set(day.id,[]);
          groups.get(day.id).push(change);
        }
        if (!groups.size) throw Error("Select at least one stop to check.");
        let valid = true, missing = 0, total = 0;
        const reports = dates.filter(day=>groups.has(day.id)).map(day=>{
          const p = plan(day, groups.get(day.id));
          valid &&= p.canApply;
          missing += p.rows.filter(r=>r.leg?.status==="check").length;
          total += p.rows.filter(r=>r.leg).length;
          return `<h3>${dateTitle(day.date)}</h3>${report(day,p,true)}`;
        });
        const verdict = !valid ? "Adjust the conflicting times" : missing ? "Possible routes still need checking" :
          total ? "All checked connections fit" : "No connections to check";
        result.innerHTML = `<h3>${verdict}</h3><p>Includes existing visits. Connections between separate days are outside this check.</p>` + reports.join("");
        if (valid) {
          pending = groups;
          apply.disabled = false;
          apply.textContent = missing ? "Add with checks pending" : "Add blocks";
        }
        result.scrollIntoView({block:"start"});
      } catch (e) { message.textContent = e.message; }
    };
    apply.onclick = async () => {
      if (!pending || apply.disabled) return;
      apply.disabled = true;
      if (!await save(base,pending,pending.keys().next().value,message)) apply.disabled = false;
    };
  }
}
