import * as M from "./core/model.js";
import { placeMatcher } from "./core/place-search.js";

export function createCityAreas({ getState, getTrip, getPlaces, sourceVersion, modal, close, setupForm, footer, commit, render, esc, toast }) {
  const selected = new Map();

  function section(trip) {
    const state = getState(), areas = M.tripAreas(state, trip);
    const city = areas.find(label => label === selected.get(trip.id)) || areas[0];
    const visits = city ? state.stops.filter(s => s.tripId === trip.id && s.cityArea && M.areaKey(s.cityArea) === M.areaKey(city)) : [];
    return `<section class="city-areas" aria-label="City areas">
      <div class="toolbar"><h2>City areas</h2><button type="button" data-action="add-city-area">Add area</button></div>
      ${!city ? '' : `<div class="actions"><label><span id="trip-city-label">Area</span><select id="trip-city-area" aria-labelledby="trip-city-label">${areas.map(label =>
        `<option ${city === label ? "selected" : ""}>${esc(label)}</option>`).join("")}</select></label>
        <button type="button" data-action="add-area-location">Add location</button></div>
        ${visits.length ? `<ul class="area-locations">${visits.map(stop => {
          const day = state.days.find(d => d.tripId === trip.id && d.stopIds.includes(stop.id));
          return `<li><span>${esc(M.name(M.visitPlace(stop)))}</span><button type="button" data-action="move" data-id="${esc(stop.id)}">${day ? esc(day.date.slice(5)) : "Choose day"}</button></li>`;
        }).join("")}</ul>` : `<p class="muted">Add your first location in ${esc(city)}. You can choose its day later.</p>`}`}</section>`;
  }

  function addArea() {
    const tripId = getTrip().id;
    modal("Add area", `<form><label>City or area name<input name="city" maxlength="100" required placeholder="e.g. Sendai or 仙台" autofocus></label>${footer("Add area")}</form>`, () => setupForm(async data => {
      const city = data.get("city").trim();
      if (!city) throw Error("Enter a city or area name.");
      if (M.tripAreas(getState(), getTrip()).some(value => M.areaKey(value) === M.areaKey(city))) throw Error("This city area is already in the trip.");
      const ok = await commit(state => M.addCityArea(state, state.trips.find(t => t.id === tripId), city));
      if (ok) { selected.set(tripId, city); close(); render(); }
    }));
  }

  function addLocation() {
    const state = getState(), trip = getTrip(), tripId = trip.id;
    const areas = M.tripAreas(state, trip), city = areas.includes(selected.get(tripId)) ? selected.get(tripId) : areas[0];
    if (!city) return addArea();
    const visits = state.stops.filter(stop => stop.tripId === tripId);
    const indexed = new Set(visits.map(stop => stop.placeSnapshot.key));
    const choices = visits.map(stop => {
      const day = state.days.find(d => d.stopIds.includes(stop.id));
      return { place:M.visitPlace(stop), stop, label:day ? day.date : "Unscheduled visit" };
    });
    for (const local of state.places) {
      if (!indexed.has(local.snapshot.key)) choices.push({ place:M.effective(local), local, label:"Saved spot" });
      indexed.add(local.snapshot.key);
    }
    for (const place of getPlaces()) {
      if (!indexed.has(place.key)) choices.push({ place, label:"Map catalogue" });
      indexed.add(place.key);
    }

    modal(`Add location to ${city}`, `<form>
      <label>Location name<input id="area-place-search" name="name" maxlength="180" placeholder="Search or enter a new place" autocomplete="off" required></label>
      <div id="area-matches" class="area-matches"></div>
      <label id="area-address-label">Address (optional)<input name="address" maxlength="500"></label>
      <label>Itinerary day<select name="day"><option value="">Choose day later</option>${trip.dayIds.map(id => {
        const d = state.days.find(item => item.id === id);
        return `<option value="${esc(id)}">${esc(d.date)}${d.label ? " · " + esc(d.label) : ""}</option>`;
      }).join("")}</select></label>
      ${footer("Add location")}</form>`, () => {
      const input = document.getElementById("area-place-search"), matches = document.getElementById("area-matches");
      const form = input.form, addressLabel = document.getElementById("area-address-label");
      let chosen = null;
      const paint = () => {
        chosen = null;
        addressLabel.hidden = false;
        form.elements.day.options[0].text = "Choose day later";
        const match = placeMatcher(input.value);
        const results = [];
        for (const row of choices) {
          if (!match && row.label === "Map catalogue") continue;
          const rank = match ? match(row.place) : 0;
          if (rank >= 0) results.push({row, rank});
        }
        results.sort((a,b) => a.rank - b.rank);
        matches.replaceChildren();
        for (const {row} of results.slice(0, 12)) {
          const button = document.createElement("button");
          button.type = "button";
          const address = row.place.address.ja || row.place.address.en || row.place.address.city || "";
          const already = row.stop?.cityArea && M.areaKey(row.stop.cityArea) === M.areaKey(city);
          button.textContent = [M.name(row.place), address, already ? "Already in this area" : row.label].filter(Boolean).join(" · ");
          button.disabled = Boolean(already);
          button.onclick = () => {
            chosen = row;
            input.value = M.name(row.place);
            addressLabel.hidden = true;
            matches.replaceChildren();
            if (row.stop) form.elements.day.options[0].text = "Keep current day";
          };
          matches.append(button);
        }
      };
      input.oninput = paint;
      paint();
      setupForm(async data => {
        const name = data.get("name").trim();
        if (!name) throw Error("Enter a location name.");
        if (!chosen) {
          const exact = choices.filter(row => M.areaKey(M.name(row.place)) === M.areaKey(name));
          const address = M.areaKey(data.get("address"));
          const matchesAddress = row => [row.place.address.ja, row.place.address.en]
            .some(value => value && M.areaKey(value) === address);
          if (exact.length && (!address || exact.some(matchesAddress))) throw Error("Choose the matching place above, or enter an address for a different location.");
        }
        const ok = await commit(next => {
          const t = next.trips.find(item => item.id === tripId);
          if (!t) throw Error("This trip is no longer available.");
          let local = null;
          if (!chosen?.stop) {
            const place = chosen?.place || M.manualPlace();
            if (!chosen) { place.names.en = name; place.address.ja = data.get("address").trim() || null; }
            local = chosen?.local ? next.places.find(item => item.id === chosen.local.id) : M.ensurePlace(next, place, chosen ? sourceVersion(place) : null);
          }
          M.addAreaLocation(next, t, city, local, data.get("day") || null, chosen?.stop?.id);
        });
        if (ok) close();
      });
    });
  }
  function fromMap(place) {
    const state = getState(), trip = getTrip();
    if (!trip || !place) return;
    const areas = M.tripAreas(state, trip);
    modal("Add to city area", `<form><p>${esc(M.name(place))} · ${esc(trip.name)}</p>
      <label>City area<select name="area">${areas.map(name => `<option ${selected.get(trip.id) === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>
      ${footer("Add to area")}</form>`, () => setupForm(async data => {
      const city = data.get("area");
      const ok = await commit(next => {
        const t = next.trips.find(row => row.id === trip.id);
        const visits = next.stops.filter(s => s.tripId === t.id && s.placeSnapshot.key === place.key);
        const existing = visits.find(s => s.cityArea && M.areaKey(s.cityArea) === M.areaKey(city));
        if (existing) return;
        const useExisting = visits.length === 1 && !visits[0].cityArea ? visits[0] : null;
        const local = M.ensurePlace(next, place, sourceVersion(place));
        M.addAreaLocation(next, t, city, local, null, useExisting?.id);
      });
      if (ok) { selected.set(trip.id, city); close(); toast("Saved in " + city); }
    }));
  }
  function wire() {
    const select = document.getElementById("trip-city-area");
    if (select) select.onchange = () => { selected.set(getTrip().id, select.value); render(); document.getElementById("trip-city-area")?.focus(); };
  }
  return { section, wire, addArea, addLocation, fromMap };
}
