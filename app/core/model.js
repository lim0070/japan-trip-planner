import { choiceVisible } from "./layer-choices.js";
import { categoryFor } from "./shopping-catalog.js";
import { placeMatcher } from "./place-search.js";
export const clone = (x) => structuredClone(x);
export const id = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const defaults = {
  dayMinutes: 720,
  lateFinishMinute: 1320,
  longWalkMinutes: 45,
  longWalkKm: 3,
  longTrainKm: 100,
};
export const blank = () => ({
  schemaVersion: 1,
  trips: [],
  days: [],
  stops: [],
  segments: [],
  places: [],
  flags: [],
  settings: {
    theme: "system",
    defaultMode: "walk",
    thresholds: { ...defaults },
  },
  sourceVersions: {},
  imports: {},
});
export const name = (p) =>
  p.names.ja || p.names.en || p.names.romaji || p.address.ja || "Unnamed place";
export const effective = (p) => ({
  ...clone(p.snapshot),
  ...clone(p.overrides),
});
export const visitPlace = (s) => ({
  ...clone(s.placeSnapshot),
  ...clone(s.placeOverrides),
});
export function visitDestination(stop) {
  const place = visitPlace(stop);
  if (!stop.entrance) return place;
  const { lat, lng } = stop.entrance;
  return { ...place, entranceConfirmed: true,
    location: { ...place.location, lat, lng, availability: "located" } };
}
export const located = (p) =>
  p.location.lat !== null && p.location.lng !== null;
export const dates = (a, b) => {
  const out = [];
  for (
    let t = Date.parse(a + "T00:00:00Z"), end = Date.parse(b + "T00:00:00Z");
    t <= end;
    t += 86400000
  )
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};
export function makeTrip(s, { name: label, startDate, endDate, notes = "" }) {
  const stamp = now(),
    trip = {
      schemaVersion: 1,
      id: id(),
      name: label,
      startDate,
      endDate,
      timeZone: "Asia/Tokyo",
      notes,
      dayIds: [],
      unassignedStopIds: [],
      thresholds: { ...s.settings.thresholds },
      createdAt: stamp,
      updatedAt: stamp,
    };
  for (const date of dates(startDate, endDate)) {
    const day = {
      schemaVersion: 1,
      id: id(),
      tripId: trip.id,
      date,
      startMinute: 540,
      stopIds: [],
    };
    s.days.push(day);
    trip.dayIds.push(day.id);
  }
  s.trips.push(trip);
  return trip;
}
export function changeDates(s, trip, start, end, shift = false) {
  const old = s.days.filter((d) => d.tripId === trip.id),
    keep = [];
  for (const [i, date] of dates(start, end).entries()) {
    let d = shift ? old[i] : old.find((x) => x.date === date);
    if (!d) {
      d = {
        schemaVersion: 1,
        id: id(),
        tripId: trip.id,
        date,
        startMinute: 540,
        stopIds: [],
      };
      s.days.push(d);
    }
    if (d.date !== date) {
      delete d.planDepartures;
      delete d.planVisitStarts;
      delete d.finishedStopIds;
    }
    d.date = date;
    keep.push(d.id);
  }
  for (const d of old.filter((d) => !keep.includes(d.id)))
    trip.unassignedStopIds.push(...d.stopIds);
  s.days = s.days.filter((d) => d.tripId !== trip.id || keep.includes(d.id));
  trip.dayIds = keep;
  trip.startDate = start;
  trip.endDate = end;
  trip.updatedAt = now();
  reconcile(s);
}
export function manualPlace(fields = {}) {
  const k = id();
  return {
    schemaVersion: 1,
    key: "manual:" + k,
    sourceId: k,
    names: { ja: null, en: null, romaji: null, branchJa: null },
    address: {
      ja: null,
      en: null,
      prefecture: null,
      city: null,
      postalCode: null,
    },
    category: null,
    location: {
      lat: null,
      lng: null,
      availability: "unknown",
      confidence: "unknown",
      method: null,
      provenance: [],
      verifiedAt: null,
    },
    operatingStatus: { value: "unknown", checkedAt: null, note: null },
    hoursText: null,
    hours: null,
    links: [],
    awards: [],
    memberships: [],
    hallOfFame: null,
    reviewNotes: [],
    provenance: [],
    ...fields,
  };
}
export function ensurePlace(s, p, version = null) {
  let local = s.places.find((l) => l.snapshot.key === p.key);
  if (!local) {
    const stamp = now();
    local = {
      schemaVersion: 1,
      id: p.key.startsWith("manual:") ? p.sourceId : id(),
      sourceRef: p.key.startsWith("manual:")
        ? null
        : {
            key: p.key,
            sourceId: p.sourceId,
            datasetVersion: version || "unknown",
          },
      snapshot: clone(p),
      overrides: {},
      createdAt: stamp,
      updatedAt: stamp,
    };
    s.places.push(local);
  }
  return local;
}
export function flag(s, key, field, value) {
  let f = s.flags.find((f) => f.placeKey === key);
  if (!f) {
    f = {
      schemaVersion: 1,
      placeKey: key,
      favourite: false,
      visited: false,
      updatedAt: null,
    };
    s.flags.push(f);
  }
  f[field] = value;
  f.updatedAt = now();
}
export function addStop(s, day, p, version) {
  return addSavedStop(s, day, ensurePlace(s, p, version));
}
export function addSavedStop(s, day, local) {
  return addVisitToList(s, day.tripId, day.stopIds, local);
}
function addVisitToList(s, tripId, ids, local) {
  const stop = {
    schemaVersion: 1,
    id: id(),
    tripId,
    placeId: local.id,
    placeSnapshot: effective(local),
    sourceDatasetVersion: local.sourceRef?.datasetVersion || null,
    placeOverrides: {},
    notes: "",
    durationMinutes: 60,
  };
  s.stops.push(stop);
  ids.push(stop.id);
  reconcile(s);
  return stop;
}
export const areaKey = value => value.trim().normalize("NFKC").toLowerCase();
export function tripAreas(state, trip) {
  const names = new Map();
  // A partial trip update may keep a visit's area while choosing another city list.
  for (const label of [...(trip.cityAreas || []), ...state.stops
    .filter(stop => stop.tripId === trip.id && stop.cityArea).map(stop => stop.cityArea)]) {
    if (!names.has(areaKey(label))) names.set(areaKey(label), label);
  }
  return [...names.values()];
}
export function addCityArea(state, trip, value) {
  const label = value.trim();
  if (!label || label.length > 100) throw Error("Enter a city or area name of up to 100 characters.");
  const areas = tripAreas(state, trip);
  if (areas.some(area => areaKey(area) === areaKey(label))) throw Error("This city area is already in the trip.");
  if (areas.length >= 366) throw Error("This trip already has 366 city areas.");
  trip.cityAreas = [...areas, label];
  trip.updatedAt = now();
}
export function addAreaLocation(state, trip, area, local, dayId = null, existingId = null) {
  const city = tripAreas(state, trip).find(value => areaKey(value) === areaKey(area));
  if (!city) throw Error("Choose a city area in this trip.");
  const day = dayId ? state.days.find(value => value.id === dayId && value.tripId === trip.id) : null;
  if (dayId && !day) throw Error("Choose a day in this trip.");
  let stop;
  if (existingId) {
    stop = state.stops.find(value => value.id === existingId && value.tripId === trip.id);
    if (!stop) throw Error("This visit is no longer in the trip.");
    if (day && !day.stopIds.includes(stop.id)) moveStop(state, stop.id, day.id, day.stopIds.length);
  } else {
    if (state.stops.some(value => value.tripId === trip.id && value.cityArea && areaKey(value.cityArea) === areaKey(city)
        && value.placeSnapshot.key === local.snapshot.key)) throw Error("This place is already in the area.");
    stop = addVisitToList(state, trip.id, day ? day.stopIds : trip.unassignedStopIds, local);
  }
  stop.cityArea = city;
  trip.updatedAt = now();
  return stop;
}
function keepDepartureCheckpoints(day, previousOrder) {
  if (!day.planDepartures) return;
  for (const id of Object.keys(day.planDepartures)) {
    const i = day.stopIds.indexOf(id);
    if (i < 0 || !day.stopIds.slice(0, i + 1).every((stop, index) => stop === previousOrder[index]))
      delete day.planDepartures[id];
  }
}
export function moveStop(s, stopId, toDayId, index) {
  const stop = s.stops.find((x) => x.id === stopId),
    trip = s.trips.find((t) => t.id === stop.tripId);
  const previous = new Map(s.days.filter(d => d.planDepartures).map(d => [d, d.stopIds]));
  for (const d of s.days) d.stopIds = d.stopIds.filter((x) => x !== stopId);
  trip.unassignedStopIds = trip.unassignedStopIds.filter((x) => x !== stopId);
  const to = s.days.find((d) => d.id === toDayId);
  if (to)
    to.stopIds.splice(
      Math.max(0, Math.min(index, to.stopIds.length)),
      0,
      stopId,
    );
  else trip.unassignedStopIds.push(stopId);
  for (const [d, order] of previous) keepDepartureCheckpoints(d, order);
  reconcile(s);
}
export function removeStop(s, stopId) {
  s.stops = s.stops.filter((x) => x.id !== stopId);
  for (const d of s.days) {
    const previous = d.stopIds;
    d.stopIds = previous.filter((x) => x !== stopId);
    keepDepartureCheckpoints(d, previous);
  }
  for (const t of s.trips)
    t.unassignedStopIds = t.unassignedStopIds.filter((x) => x !== stopId);
  reconcile(s);
}
export function removeTrip(s, tripId) {
  s.trips = s.trips.filter((t) => t.id !== tripId);
  s.days = s.days.filter((d) => d.tripId !== tripId);
  s.stops = s.stops.filter((x) => x.tripId !== tripId);
  s.segments = s.segments.filter((x) => x.tripId !== tripId);
}
export function distance(a, b) {
  const r = Math.PI / 180,
    h =
      Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
      Math.cos(a.lat * r) *
        Math.cos(b.lat * r) *
        Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return (
    6371 *
    2 *
    Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)))
  );
}
export const fingerprint = (a, b) => JSON.stringify([a.location, b.location]);
export const routeEndpoints = (a, b) =>
  JSON.stringify([a, b].map((p) => [name(p), p.address.ja, p.location.lat, p.location.lng]));
export function estimate(a, b, mode) {
  if (!located(a) || !located(b)) return null;
  const km = distance(a.location, b.location),
    [detour, speed, allowance] = {
      walk: [1.25, 4, 0],
      train: [1.3, 45, 20],
      drive: [1.35, 35, 10],
    }[mode];
  const minutes = Math.ceil(((km * detour) / speed) * 60 + allowance);
  return minutes > 10080 ? null : minutes;
}
export const segmentKey = (x) =>
  [x.tripId, x.fromStopId, x.toStopId, x.mode].join("|");
export function reconcile(s) {
  const active = [];
  for (const d of s.days) {
    const scheduled = new Set(d.stopIds);
    if (d.finishedStopIds) {
      d.finishedStopIds = d.finishedStopIds.filter(id => scheduled.has(id));
      if (!d.finishedStopIds.length) delete d.finishedStopIds;
    }
    if (d.planVisitStarts) {
      for (const id of Object.keys(d.planVisitStarts))
        if (!scheduled.has(id)) delete d.planVisitStarts[id];
      if (!Object.keys(d.planVisitStarts).length) delete d.planVisitStarts;
    }
    if (d.planDepartures) {
      const checkpointIds = new Set(d.stopIds.slice(0, -1));
      for (const id of Object.keys(d.planDepartures))
        if (!checkpointIds.has(id)) delete d.planDepartures[id];
      if (!Object.keys(d.planDepartures).length) delete d.planDepartures;
    }
    for (let i = 1; i < d.stopIds.length; i++) {
      const from = s.stops.find((x) => x.id === d.stopIds[i - 1]),
        to = s.stops.find((x) => x.id === d.stopIds[i]);
      if (!from || !to) continue;
      const a = visitDestination(from),
        b = visitDestination(to);
      let seg = s.segments.find(
        (x) =>
          x.tripId === d.tripId &&
          x.fromStopId === from.id &&
          x.toStopId === to.id,
      );
      if (!seg)
        seg = {
          schemaVersion: 1,
          tripId: d.tripId,
          fromStopId: from.id,
          toStopId: to.id,
          mode: s.settings.defaultMode,
          estimatedMinutes: null,
          manualMinutes: null,
          estimateModel: "rough-v1",
          coordinateFingerprint: "",
          overrideFingerprint: null,
        };
      seg.estimatedMinutes = estimate(a, b, seg.mode);
      seg.coordinateFingerprint = fingerprint(a, b);
      active.push(seg);
    }
  }
  s.segments = active;
}
export function setMode(s, seg, mode) {
  seg.mode = mode;
  seg.manualMinutes = null;
  seg.overrideFingerprint = null;
  delete seg.routeCheck;
  reconcile(s);
}
export function checkedRouteApplies(check, date, minute, endpoints) {
  return minute !== null && check.date === date &&
    check.departMinute >= minute && check.endpoints === endpoints;
}
export function sameRoutingPlace(a, b) {
  return a.key === b.key && routeEndpoints(a, a) === routeEndpoints(b, b);
}

export function anchorLeg(anchor, from, to, day, minute, stopId) {
  if (minute === null) return { leave: null, arrival: null, minutes: null, kind: null };
  const check = anchor.routeCheck;
  const checked = anchor.stopId === stopId &&
    checkedRouteApplies(check || {}, day.date, minute, routeEndpoints(from, to));
  const same = sameRoutingPlace(from, to);
  const leave = checked ? check.departMinute : minute;
  const minutes = checked ? check.minutes + check.access + check.egress
    : same ? 0 : anchor.allowEstimates === false ? null : estimate(from, to, anchor.mode);
  return {
    leave, minutes,
    arrival: minutes === null ? null : leave + minutes,
    kind: checked ? check.provider : same ? "same" : minutes === null ? null : "estimate",
    stale: !!check && !checked,
  };
}

export function dayTravel(day, rows) {
  const last = rows.at(-1);
  const start = day.planStartAnchor, end = day.planEndAnchor;
  const inbound = end && (last || start)
    ? anchorLeg(end, last ? visitDestination(last.stop) : start.place, end.place,
        day, last ? last.departure : day.startMinute, last?.stop.id)
    : null;
  const outbound = rows[0]?.outbound || null;
  const finish = inbound ? inbound.arrival : last ? last.departure : day.startMinute;
  const travel = [...rows.map(row => row.travel), ...(inbound ? [inbound.minutes] : [])];
  return {
    outbound, inbound, finish,
    travel: travel.includes(null) ? null : travel.reduce((sum, minutes) => sum + minutes, 0),
    estimates: outbound?.kind === "estimate" || inbound?.kind === "estimate" ||
      rows.some(row => row.segment && (row.segment.manualMinutes === null || row.missed)),
  };
}

export function dayDeadline(day) {
  const last = day.stopIds.slice(0, -1).findLast(id =>
    Object.hasOwn(day.planDepartures || {}, id));
  return last ? day.planDepartures[last].finishBy : day.planEndMinute;
}

export function schedule(s, day) {
  let minute = day.startMinute;
  let finishBy = day.planEndMinute;
  return day.stopIds.map((stopId, i) => {
    const previousId = day.stopIds[i - 1];
    if (i > 0 && day.planDepartures && Object.hasOwn(day.planDepartures, previousId)) {
      const checkpoint = day.planDepartures[previousId];
      minute = Math.max(minute ?? 0, checkpoint.departMinute);
      finishBy = checkpoint.finishBy;
    }
    const stop = s.stops.find((x) => x.id === stopId),
      segment = i
        ? s.segments.find(
            (x) => x.fromStopId === day.stopIds[i - 1] && x.toStopId === stopId,
          )
        : null;
    const check = segment?.routeCheck;
    const missed = check && !checkedRouteApplies(
      check, day.date, minute,
      routeEndpoints(visitDestination(s.stops.find((x) => x.id === segment.fromStopId)), visitDestination(stop)),
    );
    const outbound = i === 0 && day.planStartAnchor
      ? anchorLeg(day.planStartAnchor, day.planStartAnchor.place, visitDestination(stop), day, minute, stop.id)
      : null;
    const travel = segment
      ? (missed ? segment.estimatedMinutes : (segment.manualMinutes ?? segment.estimatedMinutes))
      : outbound ? outbound.minutes : 0;
    const routeWait = outbound ? outbound.leave - minute : check && !missed ? check.departMinute - minute : 0;
    if (minute !== null) minute += routeWait;
    const routeDeparture = minute;
    minute = minute === null || travel === null ? null : minute + travel;
    const arrival = minute;
    const retained = day.planVisitStarts?.[stopId];
    const timingStop = retained !== undefined && stop.fixedStartMinute === undefined
      ? { ...stop, fixedStartMinute: retained } : stop;
    const start = arrival === null ? (timingStop.fixedStartMinute ?? null) : (
      finishBy === undefined ? Math.max(arrival, timingStop.fixedStartMinute ?? arrival)
        : planningStart(timingStop, visitPlace(stop), day.date, arrival, finishBy)
    );
    // Keep displaying the computed itinerary if later edits introduce conflicts.
    const visitStart = start ?? arrival;
    minute = visitStart === null ? null : visitStart + stop.durationMinutes;
    return { stop, segment, travel, arrival, visitStart, departure: minute, outbound,
      routeWait, routeDeparture, missed, timingConflict: start === null && arrival !== null };
  });
}
export function timeLabel(date, minutes) {
  if (minutes === null) return "Time unknown";
  const stamp = new Date(Date.parse(date + "T00:00:00Z") + minutes * 60000);
  return (
    (stamp.toISOString().slice(0, 10) !== date
      ? stamp.toISOString().slice(5, 10) + " "
      : "") + stamp.toISOString().slice(11, 16)
  );
}
const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function hoursOnDate(hours, date) {
  if (!hours) return null;
  const weekday = weekdays[new Date(date + "T00:00:00Z").getUTCDay()];
  return Object.hasOwn(hours.exceptions, date) ? hours.exceptions[date] : hours.weekly[weekday];
}

function visitScheduleHours(stop, hours, date) {
  const check = stop?.hoursCheck;
  if (!check || check.date !== date) return hours;
  const base = hours?.checkedAt ? hours : {
    weekly: Object.fromEntries(weekdays.map(day => [day, null])),
    exceptions: {},
  };
  return {
    ...base,
    checkedAt: check.checkedAt,
    exceptions: { ...base.exceptions, [date]: check.intervals },
  };
}

function hoursSpans(hours, date, start, end) {
  const base = Date.parse(date + "T00:00:00Z");
  let spans = [],
    unknown = [];
  for (
    let offset = Math.floor(start / 1440) - 1;
    offset <= Math.floor(end / 1440);
    offset++
  ) {
    const dt = new Date(base + offset * 86400000),
      key = dt.toISOString().slice(0, 10),
      exception = Object.hasOwn(hours.exceptions, key),
      rule = exception
        ? hours.exceptions[key]
        : hours.weekly[weekdays[dt.getUTCDay()]];
    // A dated rule replaces the whole date, including any previous-day spill.
    if (exception) {
      const midnight = offset * 1440;
      spans = spans.map(([a, b]) => [a, Math.min(b, midnight)])
        .filter(([a, b]) => a < b);
    }
    if (rule === null) unknown.push([offset * 1440, (offset + 1) * 1440]);
    else
      for (const r of rule)
        spans.push([
          offset * 1440 + r.startMinute,
          offset * 1440 + r.endMinute,
        ]);
  }
  return { spans, unknown };
}
export function hoursResult(hours, date, start, end) {
  if (!hours || start === null || end === null) return "Hours not checked";
  const { spans, unknown } = hoursSpans(hours, date, start, end);
  const target = end === start ? end + 0.001 : end;
  const covers = (ranges) => {
    let at = start;
    for (const [a, b] of ranges.sort((x, y) => x[0] - y[0])) {
      if (b <= at) continue;
      if (a > at) return false;
      at = Math.max(at, b);
      if (at >= target) return true;
    }
    return false;
  };
  if (covers([...spans])) return "Within recorded hours · confirm";
  if (covers([...spans, ...unknown])) return "Hours not checked";
  return "Outside recorded hours";
}
const NEAR_CLOSING_MINUTES = 30;

export function visitHoursNotice(place, date, { stop, arrival, visitStart, departure }) {
  const hours = visitScheduleHours(stop, place.hours, date);
  const { operatingStatus } = place;
  const check = "Check hours";
  if (!hours?.checkedAt || !Number.isInteger(arrival) ||
      ["closed", "relocated"].includes(operatingStatus.value)) return check;

  const target = departure ?? visitStart ?? arrival;
  // Include the following date so that midnight rules and continuous hours
  // can qualify the closing boundary of an overnight interval.
  const { spans, unknown } = hoursSpans(hours, date, arrival, target + 1440);
  const ranges = [];
  for (const [open, close] of spans.sort((a, b) => a[0] - b[0])) {
    const last = ranges.at(-1);
    if (last && open <= last[1]) last[1] = Math.max(last[1], close);
    else ranges.push([open, close]);
  }
  const isUnknown = (minute) => unknown.some(([start, end]) => start <= minute && minute < end);
  const slotAt = (minute) => ranges.find(([open, close]) => open <= minute && minute < close);
  const label = (minute) => timeLabel(date, minute);
  const arrivalSlot = slotAt(arrival);
  let arrivalNotice;
  if (!arrivalSlot) {
    if (isUnknown(arrival)) return check;
    const midnight = Math.floor(arrival / 1440) * 1440;
    const next = ranges.find(([open]) => arrival < open && open < midnight + 1440);
    const previous = ranges.findLast(([, close]) => midnight < close && close <= arrival);
    if (previous) {
      arrivalNotice = `Arrive at or after closing at ${label(previous[1])}`;
      if (next) arrivalNotice += ` · reopens at ${label(next[0])}`;
    } else if (next) arrivalNotice = `Arrive before opening at ${label(next[0])}`;
    else arrivalNotice = "Closed on the visit date";
  }

  if (Number.isInteger(visitStart) && Number.isInteger(departure)) {
    const slot = slotAt(visitStart);
    if (!slot && isUnknown(visitStart)) return check;
    if (slot && departure > slot[1]) {
      if (isUnknown(slot[1])) return check;
      const remaining = slot[1] - visitStart;
      const overrun = `Visit ends after closing at ${label(slot[1])} · ${remaining} min of ${departure - visitStart} available`;
      return arrivalNotice ? arrivalNotice + ". " + overrun : overrun;
    }
    if (!slot && arrivalSlot) {
      const close = arrivalSlot[1];
      if (visitStart >= close && !isUnknown(close))
        return `Visit starts at or after closing at ${label(close)}`;
    }
  }
  if (arrivalNotice) return arrivalNotice;
  const close = arrivalSlot[1];
  if (close - arrival <= NEAR_CLOSING_MINUTES)
    return isUnknown(close) ? check : `Arrive ${close - arrival} min before closing at ${label(close)}`;
  return null;
}
export function planningStart(stop, place, date, arrival, finishBy) {
  const fixed = stop.fixedStartMinute;
  const earliest = fixed ?? arrival;
  const latest = finishBy - stop.durationMinutes;
  if (earliest < arrival || earliest > latest ||
      ["closed", "relocated"].includes(place.operatingStatus.value)) return null;
  const hours = visitScheduleHours(stop, place.hours, date);
  if (!hours?.checkedAt) return earliest;
  const candidates = fixed !== undefined ? [fixed] : [
    earliest,
    ...hoursSpans(hours, date, earliest, finishBy).spans
      .map(([start]) => start)
      .filter((start) => start > earliest && start <= latest)
      .sort((a, b) => a - b),
  ];
  return candidates.find((start) =>
    hoursResult(hours, date, start, start + stop.durationMinutes) !== "Outside recorded hours",
  ) ?? null;
}
export function warnings(s, day, trip) {
  const rows = schedule(s, day),
    out = [];
  const summary = dayTravel(day, rows);
  if (summary.outbound?.stale || summary.inbound?.stale)
    out.push("A checked hotel leg needs review after a timing or place change.");
  if (!rows.length && !summary.inbound) return out;
  const end = summary.finish;
  if (end === null) out.push(day.planEndAnchor
    ? "Return time unknown. Check the travel legs in Auto-plan."
    : "Finish unknown — enter missing travel times.");
  else {
    if (end - day.startMinute > trip.thresholds.dayMinutes)
      out.push("Long day — review the planned duration.");
    if (end > trip.thresholds.lateFinishMinute)
      out.push("Late finish in Japan time.");
    const deadline = dayDeadline(day);
    if (deadline !== undefined && end > deadline)
      out.push(day.planEndAnchor ? "Return is after your return-by time." : "The itinerary exceeds your finish-by time.");
    const next = s.days.find(
      (d) =>
        d.tripId === trip.id &&
        d.date ===
          new Date(Date.parse(day.date + "T00:00:00Z") + 86400000)
            .toISOString()
            .slice(0, 10),
    );
    if (next && end > 1440 + next.startMinute)
      out.push("This day overlaps the next day’s start.");
  }
  for (const row of rows) {
    const p = visitPlace(row.stop);
    const missedBooking = row.arrival !== null && row.stop.fixedStartMinute !== undefined &&
      row.arrival > row.stop.fixedStartMinute;
    const notice = row.timingConflict ? visitHoursNotice(p, day.date, row) : null;
    if (missedBooking || (row.timingConflict && (!notice || notice === "Check hours")))
      out.push("Review the timing for " + name(p) + ".");
    if (row.missed) out.push("A checked route needs review after a timing or location change.");
    if (!row.segment) continue;
    const a = visitDestination(s.stops.find((x) => x.id === row.segment.fromStopId)),
      b = visitDestination(row.stop),
      km = located(a) && located(b) ? distance(a.location, b.location) : null;
    if (
      row.segment.mode === "walk" &&
      ((row.travel ?? 0) > trip.thresholds.longWalkMinutes ||
        (km ?? 0) > trip.thresholds.longWalkKm)
    )
      out.push("Long walk — verify access and conditions.");
    if (
      row.segment.mode === "train" &&
      ((km ?? 0) >= trip.thresholds.longTrainKm || (row.travel ?? 0) >= 120)
    )
      out.push(
        "Verify intercity journey in a timetable — no Shinkansen or winter feasibility assumed.",
      );
  }
  return [...new Set(out)];
}
export function nearby(p, origins) {
  return located(p) && origins.length
    ? Math.min(...origins.map((o) => distance(o, p.location)))
    : null;
}
export function filterPlaces(
  feed,
  f,
  origins,
  scheduled = new Set(),
  flags = [],
  search = {},
) {
  const lm = new Map(feed.lists.map((l) => [l.listId, l])),
    saved = new Map(flags.map((x) => [x.placeKey, x])),
    match = placeMatcher(f.q, { ...search, allowTypos: f.allowTypos === true, romajiByKey: f.romajiByKey, searchAliasesByKey: f.searchAliasesByKey, addressAliases: f.addressAliases }),
    ranks = new Map(),
    cuisines = new Map();
  let rows = feed.places
    .filter((p) => {
      if (!f.includeScheduled && scheduled.has(p.key)) return false;
      if (f.saved && !saved.get(p.key)?.favourite) return false;
      if (f.visited && !saved.get(p.key)?.visited) return false;
      if (f.prefecture && p.address.prefecture !== f.prefecture) return false;
      if (
        f.region &&
        feed.source.namespace === "saunachelin" &&
        !(regions[f.region] || []).includes(p.address.prefecture)
      )
        return false;
      if (match) {
        const rank = match(p);
        if (rank < 0) return false;
        ranks.set(p, rank);
      }
      if (feed.source.namespace === "shopping") {
        if (f.includeClosed === false && p.operatingStatus.value === "closed")
          return false;
        return (
          (!f.shopCategories?.length ||
            f.shopCategories.includes(categoryFor(p.shopping.brandId))) &&
          choiceVisible(f.layerChoice, p.shopping.brandId) &&
          (!f.brands?.length || f.brands.includes(p.shopping.brandId)) &&
          (!f.formats?.length || f.formats.includes(p.shopping.formatId))
        );
      }
      if (feed.source.namespace === "tabelog") {
        if (f.includeClosed !== true && p.operatingStatus.value === "closed") return false;
        const membership = p.memberships.find((m) => {
          const l = lm.get(m.listId);
          return (
            l && choiceVisible(f.layerChoice, l.category) &&
            (!f.categories?.length || f.categories.includes(l.category)) &&
            (!f.years.length || f.years.includes(String(l.year))) &&
            (!f.region || l.region === f.region) &&
            (!f.listId || l.listId === f.listId) &&
            (!f.first || m.firstTimePick)
          );
        });
        if (!membership) return false;
        cuisines.set(p, lm.get(membership.listId).category);
        return true;
      }
      return (
        (!f.hof || p.hallOfFame) &&
        (!f.multi ||
          new Set(
            p.awards
              .filter((a) => a.type !== "hall_of_fame")
              .map((a) => a.year),
          ).size > 1) &&
        p.awards.some(
          (a) =>
            (!f.years.length || f.years.includes(String(a.year))) &&
            (a.type === "ranked" ||
              (f.special && a.type === "special") ||
              (f.hof && a.type === "hall_of_fame")),
        )
      );
    })
    .map(p => {
      const row = { p, km: nearby(p, origins) };
      if (match) row.rank = ranks.get(p);
      if (cuisines.has(p)) row.cuisine = cuisines.get(p);
      return row;
    });
  const byRank = (a, b) => (a.rank ?? 0) - (b.rank ?? 0);
  const unknown = rows.filter((x) => !located(x.p));
  if (match) unknown.sort(byRank);
  rows = rows
    .filter(
      (x) => located(x.p) && (!f.radius || (x.km !== null && x.km <= f.radius)),
    )
    .sort(
      (a, b) =>
        byRank(a, b) ||
        (a.km ?? Infinity) - (b.km ?? Infinity) ||
        name(a.p).localeCompare(name(b.p), "ja"),
    );
  return { rows, unknown };
}
export const regions = {
  Hokkaido: ["Hokkaido"],
  Tohoku: ["Aomori", "Iwate", "Miyagi", "Akita", "Yamagata", "Fukushima"],
  Kanto: [
    "Ibaraki",
    "Tochigi",
    "Gunma",
    "Saitama",
    "Chiba",
    "Tokyo",
    "Kanagawa",
  ],
  Chubu: [
    "Niigata",
    "Toyama",
    "Ishikawa",
    "Fukui",
    "Yamanashi",
    "Nagano",
    "Gifu",
    "Shizuoka",
    "Aichi",
  ],
  Kansai: ["Mie", "Shiga", "Kyoto", "Osaka", "Hyogo", "Nara", "Wakayama"],
  Chugoku: ["Tottori", "Shimane", "Okayama", "Hiroshima", "Yamaguchi"],
  Shikoku: ["Tokushima", "Kagawa", "Ehime", "Kochi"],
  Kyushu: [
    "Fukuoka",
    "Saga",
    "Nagasaki",
    "Kumamoto",
    "Oita",
    "Miyazaki",
    "Kagoshima",
    "Okinawa",
  ],
};
export const presets = {
  Tokyo: [35.6812, 139.7671],
  Sendai: [38.2602, 140.8824],
  Yamagata: [38.2486, 140.3273],
  Matsushima: [38.3682, 141.0615],
  Hakodate: [41.7739, 140.7264],
};
export function safeURL(s) {
  try {
    const u = new URL(s);
    return ["https:", "http:"].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      s.length <= 2048
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export const placeRouteEndpoint = (p) =>
  !p.entranceConfirmed && p.address.ja && (p.location.confidence !== "high" || !located(p))
    ? name(p) + " " + p.address.ja
    : located(p)
      ? p.location.lat + "," + p.location.lng
      : name(p) + " " + (p.address.ja || p.address.city || "");
export function directions(a, b, mode) {
  return (
    "https://www.google.com/maps/dir/?" +
    new URLSearchParams({
      api: "1",
      origin: placeRouteEndpoint(a),
      destination: placeRouteEndpoint(b),
      travelmode: { walk: "walking", train: "transit", drive: "driving" }[mode],
    })
  );
}
export function parseCoordinates(raw) {
  const match = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const [lat, lng] = match.slice(1).map(Number);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
export function parseMapURL(raw) {
  const safe = safeURL(raw);
  if (!safe) return null;
  const u = new URL(safe);
  return ["www.google.com", "maps.google.com", "www.google.co.jp"].includes(
    u.hostname,
  ) &&
    u.pathname === "/maps/search/" &&
    u.searchParams.get("api") === "1" &&
    !u.searchParams.has("query_place_id")
    ? parseCoordinates(u.searchParams.get("query") || "")
    : null;
}
