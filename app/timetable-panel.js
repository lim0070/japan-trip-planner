import * as M from "./core/model.js";
import { blockPlan, applyBlockPlan } from "./core/time-blocks.js";
import { mapStations } from "./core/map-stations.js";
import winter from "./core/winter-transit-data.js";
import { placeMatcher } from "./core/place-search.js";
import { googleDirectionLink, jorudanHome } from "./core/direction-search.js";
import { videoSchedule } from "./video-schedule.js";

const dateTitle = iso => new Date(iso + "T00:00Z").toLocaleDateString("en", {
  timeZone:"UTC", weekday:"short", month:"short", day:"numeric"
});
const labels = { fits: "Fits", missed: "Too late", check: "Check route" };
const pxPerHour = 100;
const clock = min => min == null ? "Time open" : String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
const range = row => row.start == null ? "Needs a time" : clock(row.start) + "–" + clock(row.end);

export function createTimetablePanel(api) {
  const {getState, getDay, getTrip, getRouter, esc, context, wireContext, modal, close, commit,
    toast, openDay, focusDay, getPlaces, sourceVersion, plannedTiming, jorudanForPlaces, timeMinute} = api;
  let mode = "multi", scroll, drag, firstColumn;
  const wide = matchMedia("(min-width: 1000px)");
  wide.addEventListener("change", () => { if (document.body.dataset.view === "timetable") api.render(); });
  const days = () => {
    const index = new Map(getState().days.map(d => [d.id,d]));
    return getTrip().dayIds.map(id => index.get(id));
  };
  const plan = (day, changes = []) => blockPlan(getState(), day.id, changes, getRouter());
  function summary(p) {
    const total = p.rows.filter(r => r.leg).length;
    const fits = p.rows.filter(r => r.leg?.status === "fits").length;
    if (p.issues.length) return "Timing conflict";
    if (!total) return "Check transit";
    return fits === total ? total + (total === 1 ? " leg fits" : " legs fit") : (total - fits) + " to check";
  }
  function report(d, p, full = false, links = true) {
    const html = p.rows.map((r,i) => {
      const l = r.leg;
      if (!l || (!full && !p.ids.includes(r.id) && !p.ids.includes(p.rows[i - 1].id))) return "";
      const j = links && jorudanForPlaces(l.from, l.to, plannedTiming(d.date, l.ready));
      const maps = links && googleDirectionLink(M.placeRouteEndpoint(l.from), M.placeRouteEndpoint(l.to), "train");
      return `<li class="tt-leg" data-status="${l.status}">
        <strong>${labels[l.status]}</strong> ${esc(p.rows[i-1].name)} → ${esc(r.name)}
        <div>${esc(l.text)}</div>
        ${links ? `<div class="tt-links">${l.source && /^https:\/\//.test(l.source) ? `<a href="${esc(l.source)}" target="_blank" rel="noopener noreferrer">Timetable source</a>` : ""}
        ${j !== jorudanHome ? `<a href="${esc(j)}" target="_blank" rel="noopener noreferrer">Check Jorudan</a>` : ""}
        <a href="${esc(maps)}" target="_blank" rel="noopener noreferrer">Google Maps transit</a></div>` : ""}</li>`;
    }).join("");
    return `<div class="tt-report">${p.issues.map(x=>`<p class="tt-error">${esc(x)}</p>`).join("")}
      ${html ? `<ul>${html}</ul>` : '<p class="muted">Add a second place to check public transport.</p>'}</div>`;
  }
  function showTransit(d, p) {
    modal("Public transport · " + dateTitle(d.date),
      `<p>Connections between stops use scheduled services and saved checks. Confirm any unverified legs, walks and service changes before travel.</p>
       ${report(d,p,true)}<div class="tt-actions"><button id="tt-itinerary">Open itinerary</button></div>`,
      () => document.querySelector("#tt-itinerary").onclick = () => { close(); openDay(d.id); });
  }
  async function save(original, groups, chosen, element) {
    if (getState() !== original) {
      element.textContent = "The trip changed during review. Reopen this draft against the latest trip.";
      return false;
    }
    let id;
    const ok = await commit(s => {
      for (const [dayId, changes] of groups) {
        const ids = applyBlockPlan(s, dayId, changes, getRouter());
        if (chosen === dayId) id = ids[0];
      }
    }, {redraw:false});
    if (!ok) {
      element.textContent = document.querySelector("#error")?.textContent || "Save failed. Retry when the current save finishes.";
      return false;
    }
    scroll = null;
    close();
    focusDay(chosen, id);
    const count = [...groups.values()].reduce((n,v)=>n+v.length,0);
    toast(count === 1 ? "Block saved to your itinerary." : count + " blocks added to your itinerary.");
    return true;
  }
  function suggestions(query) {
    const rank = placeMatcher(query.trim());
    if (!rank) return [];
    const hits = [], seen = new Set();
    const stations = mapStations(query).map(item=>({name:item.label.split(" · ")[0],item}));
    const term = query.toLowerCase().trim();
    for (const stop of winter.stops) {
      if (term.length > 1 && [stop.name,...stop.aliases].some(n=>n.toLowerCase().startsWith(term))
        && !stations.some(s=>s.name===stop.name)) stations.push({name:stop.name});
    }
    for (const {name,item} of stations) {
      const place = M.manualPlace();
      place.names.en = name;
      if (item) {
        Object.assign(place.location,{lat:item.lat,lng:item.lng,availability:"located",confidence:"low"});
        place.reviewNotes = [item.label+" · Station area only · "+(item.source==="osm" ? "© OpenStreetMap contributors, ODbL 1.0" : "Yamagata Prefecture, CC BY 4.0")];
      }
      hits.push({place,station:true,n:0});
    }
    function consider(place, saved, version) {
      if (seen.has(place.key)) return;
      seen.add(place.key);
      const n = rank(place);
      if (n !== -1) hits.push({place, saved, n, version});
    }
    getState().places.forEach(entry => consider(M.effective(entry), true, entry.sourceRef?.datasetVersion));
    for (const place of getPlaces()) consider(place, false);
    return hits.sort((a,b)=>a.n-b.n || Number(b.saved)-Number(a.saved)).slice(0,8);
  }
  function edit(d, row = null, proposed = null, origin = d) {
    const original = getState();
    const stop = original.stops.find(s=>s.id === row?.id);
    const start = proposed ?? row?.start ?? d.startMinute;
    if (row?.locked) { openDay(origin.id,row.id); return; }
    modal(row ? "Edit block" : "Add block", `<form id="tt-edit">
      <label class="tt-date-line">Day · Japan time<select name="date">${days().map(x=>`<option value="${x.id}" ${x===d?"selected":""}>${dateTitle(x.date)}</option>`).join("")}</select></label>
      ${row ? `<h3>${esc(row.name)}</h3>` :
        `<label>Place<input id="tt-name" name="place" autocomplete="off" required maxlength="250" placeholder="Search saved places or type a new name"></label>
         <div id="tt-matches"></div><label>Address or branch (optional)<input name="address" maxlength="400"></label>`}
      <div class="tt-fields"><label>Start time<input type="time" name="start" value="${clock(start)}" required></label>
        <label>Minutes here<input type="number" name="duration" min="1" max="1440" value="${row?.duration ?? 60}" required></label></div>
      <label>Notes<textarea name="notes" maxlength="20000" rows="2">${esc(stop?.notes ?? "")}</textarea></label>
      <div id="tt-preview" aria-live="polite"></div><p class="tt-error" role="alert"></p>
      <div class="tt-actions">${row ? '<button type="button" id="tt-details">Visit details</button>' : ""}
        <button class="primary" type="submit">Save block</button></div></form>`, () => {
      const form = document.getElementById("tt-edit"), f = form.elements;
      const preview = form.querySelector("#tt-preview"), matches = form.querySelector("#tt-matches");
      const submit = form.querySelector('[type="submit"]'), error = form.querySelector('[role="alert"]');
      let picked, timer;
      const destination = () => days().find(x=>x.id === f.date.value);
      const change = () => ({
        ...(row ? {id:row.id, ...(origin.id !== destination().id ? {fromDayId: origin.id} : {})} : picked ?
          {place:picked.place, version:picked.version ?? sourceVersion(picked.place)} :
          {name:f.place.value,address:f.address.value}),
        start: timeMinute(f.start.value), duration:Number(f.duration.value), notes:f.notes.value
      });
      function refresh() {
        submit.disabled = true;
        error.textContent = preview.textContent = "";
        if (!form.checkValidity() || (!row && !f.place.value.trim())) return;
        try {
          const p = plan(destination(),[change()]);
          const target = p.rows.find(x=>x.id === p.ids[0]);
          preview.innerHTML = `<strong>${range(target)} · ${esc(target.name)}</strong>` + report(destination(),p);
          submit.disabled = !p.canApply;
        } catch(e) { error.textContent = e.message; }
      }
      function suggest() {
        const choices = suggestions(f.place.value);
        matches.replaceChildren();
        if (!choices.length) {
          if (f.place.value.trim()) matches.textContent = "Save as a new place with this name.";
          return;
        }
        for (const choice of choices) {
          const b = document.createElement("button"), p = choice.place;
          b.type = "button";
          b.innerHTML = `<strong>${esc(M.name(p))}</strong><small>${choice.station ? "Transit stop · " : choice.saved ? "Saved · " : ""}${esc(p.address.ja || p.address.en || p.names.en || "")}</small>`;
          b.onclick = () => {
            picked = choice;
            f.place.value = M.name(p);
            f.address.value = p.address.ja || p.address.en || "";
            f.address.readOnly = true;
            matches.textContent = choice.station ? "Transit stop selected." : "Linked to " + (choice.saved ? "your saved place." : "the place catalogue.");
            refresh();
            f.start.focus();
          };
          matches.append(b);
        }
      }
      if (row) form.querySelector("#tt-details").onclick = () => { close(); openDay(origin.id,row.id); };
      form.oninput = e => {
        if (e.target === f.place) {
          if (picked) { f.address.readOnly = false; f.address.value = ""; }
          picked = null;
          clearTimeout(timer);
          matches.replaceChildren();
          timer = setTimeout(()=> { if (form.isConnected && !picked && document.activeElement === f.place) suggest(); },200);
        }
        if (e.target !== f.notes) refresh();
      };
      form.onchange = e => { if (e.target === f.date) refresh(); };
      form.onsubmit = async e => {
        e.preventDefault();
        refresh();
        if (submit.disabled) return;
        submit.disabled = true;
        if (!await save(original,new Map([[destination().id,[change()]]]),destination().id,error)) submit.disabled = false;
      };
      refresh();
      (row ? f.start : f.place).focus();
    });
  }
  function column(d, p, selected) {
    const slots = Array.from({length:48},(_,i)=>`<button class="tt-slot" type="button" data-slot="${30*i}" aria-label="Add at ${clock(i*30)} on ${dateTitle(d.date)}" tabindex="-1"></button>`).join("");
    let lastEnd = -1;
    const cards = p.rows.map((r,i)=>{
      if (r.start == null || r.start >= 1440) return "";
      const y = r.start * pxPerHour / 60, h = Math.max(25, r.duration * pxPerHour / 60 - 4);
      const narrow = h < 47 || y < lastEnd;
      const indent = y < lastEnd ? "30%" : "0px";
      lastEnd = y+h;
      const accent = r.issue ? "danger" : ["water","plum","gold","moss"][i%4];
      const before = p.rows[i-1];
      const gap = r.start != null && before?.end != null ? r.start-before.end : 0;
      const route = r.leg && gap >= 23 && before.duration >= 15 ?
        `<button class="tt-connection" data-leg="${i}" data-kind="${r.leg.status}" style="top:${(before.end + gap/2)*pxPerHour/60-14}px"
        title="${esc(r.leg.text)}">${esc(r.leg.ride || (r.leg.status==="missed" ? "Too late" : "Check transit"))}</button>` : "";
      return route + `<button class="tt-block${narrow ? " tt-short" : ""}" data-row="${i}" data-accent="${accent}"
        style="top:${y+2}px;height:${h}px;--offset:${indent}" draggable="${!r.locked}"
        title="${esc(range(r)+" · "+r.name+(r.issue ? " · "+r.issue : ""))}">
        <span>${range(r)}${r.locked ? " · Fixed" : ""}</span><b>${esc(r.name)}</b>
        ${h > 73 && r.leg ? `<small>${labels[r.leg.status]}</small>` : ""}</button>`;
    }).join("");
    return `<div class="tt-col ${selected ? "tt-current" : ""}" data-day="${d.id}">${slots}${cards}
      ${!p.rows.length ? '<span class="tt-hint" style="top:'+ (d.startMinute/60*pxPerHour + 6)+'px">＋ Add a place</span>' : ""}</div>`;
  }
  function render(root) {
    const d = getDay();
    drag = null;
    if (!d) {
      root.innerHTML = '<section class="empty"><h1>Timetable</h1><p>Choose your travel dates to start adding places as blocks.</p><button data-action="new-trip" class="primary">New trip</button></section>';
      return;
    }
    const list = days(), index = list.indexOf(d);
    const multi = mode === "multi" && wide.matches && list.length > 1;
    const prior = list.findIndex(x=>x.id === firstColumn);
    const inView = prior >= 0 && index >= prior && index < prior+3;
    const begin = multi ? Math.min(inView ? prior : index,Math.max(0,list.length-3)) : index;
    if (multi) firstColumn = list[begin].id;
    const shown = list.slice(begin,begin+(multi ? 3 : 1)), plans = shown.map(date=>plan(date));
    const current = plans[shown.indexOf(d)];
    const openRows = current.rows.filter(r=>r.start == null || r.start >= 1440);
    const starting = current.rows.find(r=>r.start != null)?.start ?? d.startMinute;
    const initial = scroll?.id === d.id ? scroll.top : Math.max(0,(starting/60-0.8)*pxPerHour);
    const key = document.createElement("section");
    key.className = "tt-panel";
    key.innerHTML = `<div class="tt-heading"><h1>Timetable</h1>${context()}</div>
      <div class="tt-actions tt-tools">
        <button id="tt-add" class="primary">＋ Add block</button>
        <button id="tt-video"><svg width="19" height="16" aria-hidden="true" viewBox="0 0 20 16"><rect x="0" y="1" width="20" height="14" rx="4" fill="currentColor"/><path fill="var(--panel)" d="M8 5v6l5-3Z"/></svg>YouTube</button>
        <button id="tt-transit" aria-label="Check transit · ${summary(current)}">${summary(current)}</button>
      </div>
      <div class="tt-switch"><button aria-label="Previous day" ${index===0?"disabled":""}>‹</button>
        <select aria-label="Active day" id="tt-day">${list.map((day,n)=>`<option value="${day.id}" ${day===d?"selected":""}>Day ${n+1} · ${dateTitle(day.date)}${day.label ? " · "+esc(day.label) : ""}</option>`).join("")}</select>
        <button aria-label="Next day" ${index===list.length-1?"disabled":""}>›</button>
        ${list.length>1?`<button id="tt-mode">${multi?"1 day":"3 days"}</button>`:""}</div>
      ${openRows.length ? `<div class="tt-open">Needs a time ${openRows.map((r,i)=>`<button data-open="${i}">${esc(r.name)}</button>`).join("")}</div>`:""}
      <div class="tt-grid" style="--count:${shown.length};--hour:${pxPerHour}px">
        <div class="tt-head"><span>JST</span>${shown.map((day,i)=>`<button data-date="${day.id}" aria-pressed="${day===d}">${dateTitle(day.date)}<small>${plans[i].rows.length} ${plans[i].rows.length===1?"stop":"stops"}</small></button>`).join("")}</div>
        <div class="tt-scroll" tabindex="0" role="region" aria-label="Timetable hours">
          <div class="tt-axis">${Array.from({length:24},(_,i)=>`<span>${clock(i*60)}</span>`).join("")}</div>
          ${shown.map((day,i)=>column(day,plans[i],day===d)).join("")}
        </div>
      </div>
      <div class="tt-foot"><span>Japan time · ${multi?"Drag a block or click a slot":"Select a time to add a place"}</span><a href="#day">Itinerary ↗</a></div>`;
    root.replaceChildren(key);
    wireContext();
    const el = s => key.querySelector(s);
    const pane = el(".tt-scroll");
    pane.scrollTop = initial;
    el(".tt-grid").style.setProperty("--scrollbar", (pane.offsetWidth-pane.clientWidth)+"px");
    pane.onscroll = () => { if (key.isConnected) scroll = {id:d.id,top:pane.scrollTop}; };
    el("#tt-day").onchange = e => focusDay(e.target.value);
    el('[aria-label="Previous day"]').onclick = () => focusDay(list[index-1].id);
    el('[aria-label="Next day"]').onclick = () => focusDay(list[index+1].id);
    if (el("#tt-mode")) el("#tt-mode").onclick = () => { mode = multi ? "single" : "multi"; api.render(); };
    el("#tt-add").onclick = () => edit(d,null,Math.min(1380,(current.rows.at(-1)?.end ?? (d.startMinute-30))+30));
    el("#tt-transit").onclick = () => showTransit(d,current);
    el("#tt-video").onclick = () => videoSchedule({...api,days,plan,report,save,dateTitle,clock});
    for (const head of key.querySelectorAll("[data-date]")) head.onclick = () => focusDay(head.dataset.date);
    for (const item of key.querySelectorAll("[data-open]")) item.onclick = () => edit(d,openRows[item.dataset.open]);
    key.querySelectorAll(".tt-col").forEach((col,i)=>{
      const date = shown[i], rows = plans[i].rows;
      col.onclick = e => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.leg != null) showTransit(date,plans[i]);
        else if (b.dataset.row != null) edit(date,rows[b.dataset.row]);
        else edit(date,null,Number(b.dataset.slot));
      };
      col.ondragstart = e => {
        const b = e.target.closest("[data-row]");
        if (!b || rows[b.dataset.row].locked) return e.preventDefault();
        drag = {row:rows[b.dataset.row], date, offset:e.clientY-b.getBoundingClientRect().top};
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain","Move time block");
      };
      const dropTime = e => Math.max(0,Math.min(1425,Math.round((e.clientY-col.getBoundingClientRect().top-drag.offset)*4/pxPerHour)*15));
      col.ondragover = e => {
        if (!drag) return;
        e.preventDefault();
        const minute = dropTime(e);
        col.dataset.drop = clock(minute);
        col.style.setProperty("--drop",minute*pxPerHour/60+"px");
      };
      col.ondragleave = e => { if (!col.contains(e.relatedTarget)) delete col.dataset.drop; };
      col.ondrop = e => {
        if (!drag) return;
        e.preventDefault();
        delete col.dataset.drop;
        edit(date,drag.row,dropTime(e),drag.date);
        drag = null;
      };
      col.ondragend = () => { drag=null; key.querySelectorAll("[data-drop]").forEach(c=>delete c.dataset.drop); };
    });
  }
  return {render};
}
