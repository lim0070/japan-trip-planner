import {analyzeYoutube, youtubeUrl} from "./core/youtube-analysis.js";
import {analyzeLocalVideo} from "./core/video-captions.js";

const byId = id => document.getElementById(id);
const stamp = seconds => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");

// A playback position never sets the travel clock. Dates outside this trip
// have no default destination. The user must assign them or skip the row.
export function videoSchedule(api) {
  const {modal, getState, getDay, days, esc, dateTitle, plan, report, save, clock, timeMinute} = api;
  const base = getState(), dates = days(), offset = dates.indexOf(getDay());
  const controller = new AbortController();
  const dialog = byId("dialog");
  modal("Video to timetable", `<section id="yt-input">
    <div class="tt-choices"><button aria-pressed="true" id="yt-online">YouTube link</button><button aria-pressed="false" id="yt-local">Video file or captions</button></div>
    <form autocomplete="off">
      <fieldset id="yt-remote">
        <label>Public YouTube link<input id="yt-link" inputmode="url" placeholder="https://youtu.be/…" required></label>
        <p>Gemini compares the scenes with speech and any captions you provide. Google receives the public link and captions and may use them to improve its products. Your trip stays here.</p>
        <label>Gemini key for this request<input type="password" id="yt-key" autocomplete="off" maxlength="256" required></label>
        <label class="check"><input type="checkbox" required id="yt-consent">I’m using a free-tier project with billing off.</label>
        <small>Planner can’t check billing. The key isn’t saved. For a key-free option, choose Video file or captions.</small>
      </fieldset>
      <fieldset id="yt-device" hidden disabled>
        <label>Video on this device<input id="yt-file" type="file" accept="video/*"></label>
        <p>Your file stays here. Reading Japanese and English text from up to 12 frames loads a 9 MB recognition tool from jsDelivr. Add captions below for the spoken words.</p>
        <small>Captions alone work offline. Stops with only one source need review.</small>
      </fieldset>
      <details id="yt-caption-box"><summary>Transcript or captions</summary>
        <label>Paste text, SRT or WebVTT<textarea id="yt-text" rows="4" placeholder="00:14 We arrived at Sendai Station…"></textarea></label>
        <label>Or open a caption file<input id="yt-caption-file" type="file" accept=".srt,.txt,.vtt,text/plain,text/vtt"></label>
      </details>
      <p>Draft starts on <b>${dateTitle(dates[offset].date)}</b>. Review each stop before adding it.</p>
      <p class="tt-error" role="alert"></p>
      <div class="tt-actions"><span id="yt-progress" role="status"></span><button type="submit" id="yt-analyze" class="primary">Analyze video</button></div>
    </form></section>`);
  const root = byId("yt-input"), form = root.querySelector("form"), key = byId("yt-key");
  const submit = byId("yt-analyze"), status = byId("yt-progress"), error = form.querySelector('[role="alert"]');
  const remote = byId("yt-remote"), device = byId("yt-device"), captions = byId("yt-text");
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
    byId("yt-caption-box").open = local;
    error.textContent = "";
    submit.textContent = local ? "Read on device" : "Analyze video";
  }
  buttons.forEach((button,i)=>button.onclick=()=>toggle(i===1));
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
    submit.disabled = true;
    buttons.forEach(b=>b.disabled=true);
    status.textContent = local ? "Reading places…" : "Checking video and speech…";
    try {
      const url = local ? null : youtubeUrl(byId("yt-link").value);
      const params = {transcript:captions.value, signal:controller.signal};
      if (!local && !byId("yt-consent").checked) throw Error("Use a free-tier project or choose a video file.");
      const pending = local ?
        analyzeLocalVideo({...params, file:byId("yt-file").files[0], onProgress:line=>status.textContent=line}) :
        analyzeYoutube({...params, url, apiKey:key.value});
      key.value = "";
      const stops = await pending;
      if (!active()) return;
      if (!stops.length) throw Error("No named stops found. Add captions with place names or enter blocks by hand.");
      if (base !== getState()) throw Error("The trip changed. Close and reopen the importer.");
      review(stops, url);
    } catch(e) {
      if (active()) error.textContent = e.message;
    } finally {
      key.value = "";
      buttons.forEach(b=>b.disabled=false);
      submit.disabled = false;
      status.textContent = "";
    }
  };

  function review(stops, url) {
    const cursor = new Map();
    const items = stops.map((stop,index)=>{
      const d = dates[offset + stop.day - 1];
      const suggested = cursor.get(stop.day) ?? d?.startMinute ?? 540;
      const start = stop.time || (suggested < 1440 ? clock(suggested) : "");
      const duration = stop.duration ?? 45;
      cursor.set(stop.day, (start ? timeMinute(start) : 1440) + duration + 30);
      const at = stop.seconds == null ? "" : stamp(stop.seconds);
      const link = url && (at ? url + "&t=" + stop.seconds + "s" : url);
      const hints = [stop.uncertainty, !d ? "Choose a date within this trip." : "",
        !stop.time && start ? "Start suggested." : "", !stop.duration ? "45 min suggested." : ""].filter(Boolean).join(" ");
      return `<article data-candidate="${index}">
        <div class="yt-row"><label class="check"><input type="checkbox" name="include" ${d && !stop.uncertainty && start ? "checked":""}>Include stop ${index+1}</label>
        ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Video ${at} ↗</a>` : at ? `<span>Video ${at}</span>` : ""}</div>
        <div class="yt-evidence"><div><b>On screen</b> ${esc(stop.visual || "Unconfirmed")}</div>
        <div><b>Speech or captions</b> ${esc(stop.speech || "Unconfirmed")}</div></div>
        ${hints ? `<p class="tt-warning">${esc(hints)}</p>` : ""}
        <div class="tt-fields"><label>Place<input name="place" maxlength="250" value="${esc(stop.name)}"></label>
        <label>Address or branch<input name="address" maxlength="400" value="${esc(stop.address || "")}"></label></div>
        <div class="tt-fields yt-timing"><label>Trip date<select name="date"><option value="">Choose date</option>
        ${dates.map(x=>`<option value="${x.id}" ${x===d?"selected":""}>${dateTitle(x.date)}</option>`).join("")}</select></label>
        <label>Start (JST)<input type="time" name="start" value="${start}"></label>
        <label>Minutes<input type="number" name="duration" min="1" max="1440" value="${duration}"></label></div>
      </article>`;
    });
    modal("Review video stops", `<section id="yt-review">
      <p>${stops.length} possible ${stops.length===1?"stop":"stops"} · ${stops.length>=(url ? 30 : 60)?"Review the rest of the video separately. ":""}Confirm places and branches before including them. Suggested times allow 30 minutes between visits until you check transit.</p>
      ${items.join("")}<div id="yt-result" aria-live="polite"></div><p class="tt-error" role="alert"></p>
      <div class="tt-actions"><button id="yt-check">Check transit</button><button class="primary" id="yt-save" disabled>Add blocks</button></div></section>`);
    const shell = byId("yt-review"), result = byId("yt-result"), apply = byId("yt-save");
    const message = shell.querySelector('[role="alert"]');
    dialog.scrollTop = 0;
    let pending = null;
    function invalidate() {
      pending = null;
      apply.disabled = true;
      message.textContent = result.textContent = "";
    }
    shell.oninput = shell.onchange = invalidate;
    byId("yt-check").onclick = () => {
      invalidate();
      const groups = new Map();
      try {
        for (const item of shell.querySelectorAll("[data-candidate]")) {
          const field = n => item.querySelector('[name="'+n+'"]');
          if (!field("include").checked) continue;
          const stop = stops[item.dataset.candidate];
          const id = field("date").value;
          if (!id) throw Error("Choose a trip date for " + stop.name + ".");
          const name = field("place").value.trim();
          if (!name) throw Error("Enter a place name for each selected stop.");
          const source = url ? url + (stop.seconds == null ? "" : "&t=" + stop.seconds + "s") : "Local video or captions";
          const notes = [source,stop.uncertainty ? "Review · "+stop.uncertainty : ""].filter(Boolean).join("\n");
          if (!groups.has(id)) groups.set(id,[]);
          groups.get(id).push({name, address:field("address").value,
            start:timeMinute(field("start").value),duration:Number(field("duration").value),notes});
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
