import * as M from "./model.js";
import { validateState } from "./contracts.js";
import { timetableCheck, travelVisit } from "./timetable.js";
import { winterRouter } from "./planner-timetable.js";

const locked = (day, stop) => Boolean(stop.planLocked || stop.fixedStartMinute !== undefined ||
  day.finishedStopIds?.includes(stop.id));
const requested = (day, stop) => stop.fixedStartMinute ?? day.planVisitStarts?.[stop.id];
const byPair = (from, to) => JSON.stringify([from, to]);
const key = segment => byPair(segment.fromStopId, segment.toStopId);

function newPlace(change) {
  if (change.place) return change.place;
  if (typeof change.name !== "string" || !change.name.trim()) throw new Error("Enter a place name.");
  const place = M.manualPlace();
  place.names.en = change.name.trim();
  place.address.ja = change.address?.trim() || null;
  return place;
}

// Insert just the changed visits. An untimed stop, a repeated place and a
// completed visit all keep their own identity and relative order.
function arrange(state, day, changes, before) {
  const baseline = new Map(before.map(row => [row.stop.id, row]));
  const starts = new Map(before.map(row => [row.stop.id, requested(day, row.stop) ?? row.visitStart]));
  const edits = new Set();
  for (const change of changes) {
    if (!Number.isInteger(change.start) || change.start < 0 || change.start > 1439 ||
        !Number.isInteger(change.duration) || change.duration < 1 || change.duration > 1440)
      throw new Error("Choose a time and a duration of 1–1,440 minutes.");
    let stop;
    if (change.id != null) {
      stop = baseline.get(change.id)?.stop;
      if (!stop || edits.has(change.id)) throw new Error("Invalid or duplicate block on this day.");
      if (locked(day, stop)) throw new Error("This visit is fixed, locked or finished.");
    } else {
      stop = M.addStop(state, day, newPlace(change), change.version);
    }
    stop.durationMinutes = change.duration;
    if (change.notes !== undefined) stop.notes = change.notes;
    edits.add(stop.id);
    starts.set(stop.id, change.start);
    (day.planVisitStarts ??= {})[stop.id] = change.start;
  }
  const order = day.stopIds.filter(id => !edits.has(id));
  for (const id of [...edits].sort((a, b) => starts.get(a) - starts.get(b))) {
    const index = order.findIndex(other => starts.get(other) != null && starts.get(other) > starts.get(id));
    order.splice(index < 0 ? order.length : index, 0, id);
  }
  const first = starts.get(order[0]);
  if (first != null && !day.planStartAnchor) day.startMinute = Math.min(day.startMinute, first);
  day.stopIds = order;
  M.reconcile(state);
  return edits;
}

function describe(check, ready) {
  const time = minute => M.timeLabel(check.date, minute);
  const parts = [];
  if (check.departMinute > ready) parts.push("Wait " + (check.departMinute - ready) + " min");
  if (check.access) parts.push("Walk ~" + check.access + " min");
  if (check.legs) {
    for (const [index, ride] of check.legs.entries()) {
      if (ride.transferWalk) parts.push("Walk " + ride.transferWalk + " min");
      if (index) parts.push("Transfer at " + ride.from + " (" + ride.wait + " min)");
      else if (ride.wait) parts.push("Wait " + ride.wait + " min");
      const service = ride.service === ride.line ? "" : " (" + ride.service + ")";
      parts.push(ride.line + " " + time(ride.depart) + "–" + time(ride.arrive) + service);
    }
  } else {
    parts.push((check.provider === "jorudan" ? "Jorudan" : "Google Maps") + " " +
      time(check.departMinute + check.access) + "–" + time(check.departMinute + check.access + check.minutes));
  }
  if (check.egress) parts.push("Walk ~" + check.egress + " min");
  return parts.join(" · ");
}

function assess(from, to, day, segment, ready, target, router, options, attach) {
  const leg = { from, to, ready, arrival: null, status: "check" };
  const unknown = text => ({ leg: { ...leg, text }, incoming: null });
  if (ready == null || ready > 1439) return unknown("Check the departure time and route.");
  const endpoints = M.routeEndpoints(from, to);
  const report = segment.transitEvidence;
  if (report?.status === "suspended" && report.travelDate === day.date && report.endpoints === endpoints)
    return unknown("Service marked suspended. Check the operator and an alternative route.");
  let check = segment.routeCheck;
  if (check && !M.checkedRouteApplies(check, day.date, ready, endpoints)) {
    if (check.date === day.date && check.endpoints === endpoints)
      return { leg: { ...leg, status: "missed", text: "Missed the saved " +
        M.timeLabel(day.date, check.departMinute) + " departure." }, incoming: null };
    return unknown("Saved route has changed. Check the date and stops.");
  }
  if (segment.mode !== "train") {
    const walk = segment.mode === "walk";
    const minutes = segment.manualMinutes ?? segment.estimatedMinutes;
    return unknown((walk ? "Walk" : "Drive") + (minutes == null ? "" : " ~" + minutes + " min") +
      " · Check public transport.");
  }
  if (!check && segment.manualMinutes !== null)
    return unknown(segment.manualMinutes + " min entered · Check public transport.");
  if (!check && (travelVisit(from) || travelVisit(to)))
    return unknown("Ride already listed. Check the connection.");

  let journey;
  if (!check) {
    // Ask through the end of the day to distinguish a known late arrival
    // from a gap in timetable coverage.
    const result = router?.(from, to, day.date, ready, 1439, options);
    journey = result?.journey;
    if (!journey) {
      if (result?.same || M.sameRoutingPlace(from, to)) return unknown("Check the walk or platform change.");
      if (result?.reason === "coverage") return unknown("Outside timetable coverage. Check Jorudan.");
      return unknown("No confirmed timetable. Check Jorudan and walking time.");
    }
    check = timetableCheck(journey, endpoints);
  }
  leg.arrival = check.departMinute + check.access + check.minutes + check.egress;
  const late = target != null && leg.arrival > target;
  const estimatedWalk = (check.access && !check.accessSource) || (check.egress && !check.egressSource);
  leg.status = late ? "missed" : estimatedWalk ? "check" : "fits";
  leg.text = describe(check, ready) + (late ? " · " + (leg.arrival - target) + " min late" :
    estimatedWalk ? " · Confirm walking time." : "");
  const ride = check.legs?.[0];
  if (ride) leg.ride = ride.line+" · "+M.timeLabel(day.date,ride.depart)+"–"+M.timeLabel(day.date,ride.arrive);
  const source = ride?.source?.url;
  if (source) leg.source = source;
  if (journey && attach && !late) {
    segment.routeCheck = check;
    segment.manualMinutes = leg.arrival - check.departMinute;
    segment.overrideFingerprint = segment.coordinateFingerprint;
  }
  const last = check.legs?.at(-1);
  const incoming = last && !check.egress && !late
    ? { to: last.to, line: last.line, at: last.arrive, platform: journey?.platform } : null;
  return { leg, incoming };
}

function moveFromDay(state, day, changes) {
  const move = changes.find(change => change.fromDayId != null && change.fromDayId !== day.id);
  if (!move) return null;
  if (changes.length !== 1) throw new Error("Move one visit between days at a time.");
  const source = state.days.find(item => item.id === move.fromDayId && item.tripId === day.tripId);
  const stop = state.stops.find(item => item.id === move.id);
  if (!source?.stopIds.includes(move.id) || !stop) throw new Error("Choose a visit in this trip.");
  if (locked(source, stop)) throw new Error("This visit is fixed, locked or finished.");
  M.moveStop(state, stop.id, day.id, day.stopIds.length);
  return source;
}

function protectOrder(oldDay, day, issues) {
  const finished = oldDay.stopIds.findLastIndex(id => oldDay.finishedStopIds?.includes(id));
  if (oldDay.stopIds.slice(0, finished + 1).some((id, i) => day.stopIds[i] !== id))
    issues.push("Keep finished visits in their original order.");
  for (const id of Object.keys(oldDay.planDepartures ?? {})) {
    const prefix = oldDay.stopIds.slice(0, oldDay.stopIds.indexOf(id) + 1);
    if (!day.planDepartures?.[id] || prefix.some((stop, index) => day.stopIds[index] !== stop))
      issues.push("Keep the stops leading to the scheduled departure.");
  }
  if ((oldDay.planStartAnchor?.routeCheck && oldDay.stopIds[0] !== day.stopIds[0]) ||
      (oldDay.planEndAnchor?.routeCheck && oldDay.stopIds.at(-1) !== day.stopIds.at(-1)))
    issues.push("Keep the endpoints of the checked hotel journey.");
}

function evaluate(state, day, retained, edits, router, previousStarts, sourceDay = false) {
  const issues = [], rows = [];
  let schedule = M.schedule(state, day), incoming = null;
  for (let i = 0; i < schedule.length; i++) {
    const { stop, segment } = schedule[i];
    const name = M.name(M.visitPlace(stop));
    const previous = rows.at(-1);
    let target = requested(day, stop);
    const messages = [];
    let leg = null;
    if (previous) {
      const checkpoint = day.planDepartures?.[previous.id];
      const ready = checkpoint ? Math.max(previous.end ?? 0, checkpoint.departMinute) : previous.end;
      const attach = !retained.has(key(segment)) || edits.has(previous.id) || edits.has(stop.id);
      const hadCheck = !!segment.routeCheck;
      const assessment = assess(M.visitDestination(schedule[i - 1].stop), M.visitDestination(stop),
        day, segment, ready, target, router, { atStopSince: previous.start, incoming }, attach);
      leg = assessment.leg;
      incoming = assessment.incoming;
      // A new leg with neither a timetable nor coordinates would otherwise
      // erase the former start of the next flexible visit from the grid.
      const former = previousStarts?.get(stop.id);
      const retainTime = attach && target == null && former != null && former < 1440 &&
        schedule[i].arrival == null && !segment.routeCheck;
      if (retainTime) {
        target = former;
        (day.planVisitStarts ??= {})[stop.id] = former;
      }
      if (retainTime || (!hadCheck && segment.routeCheck)) schedule = M.schedule(state, day);
      if (leg.status === "missed") messages.push("The scheduled connection does not fit.");
      if (sourceDay && !retained.has(key(segment)) && leg.status === "check")
        messages.push("Check the new connection on the original day before moving this visit.");
      if (target != null && previous.end != null && previous.end > target)
        messages.push("Overlaps " + previous.name + ".");
      if (checkpoint && target != null && target < checkpoint.departMinute)
        messages.push("Starts before the scheduled departure.");
      if (target != null && schedule[i].arrival > target && leg.status === "check") {
        if (segment.manualMinutes !== null) messages.push("The entered travel time exceeds the gap.");
        else leg.text += " Estimated arrival " + M.timeLabel(day.date, schedule[i].arrival) + ".";
      }
    }
    const start = target ?? schedule[i].visitStart;
    const end = start == null ? null : start + stop.durationMinutes;
    if (edits.has(stop.id) && end > 1440) messages.push("Ends after midnight.");
    if (schedule[i].timingConflict && !schedule[i].missed && !messages.length)
      messages.push("Check the day deadline and opening hours.");
    if (schedule[i].outbound?.stale || (schedule[i].outbound && target != null && schedule[i].arrival > target))
      messages.push("Check travel from the starting point.");
    const issue = messages.join(" ") || null;
    if (issue) issues.push(name + " — " + issue);
    rows.push({ id: stop.id, name, start, end, duration: stop.durationMinutes, locked: locked(day, stop), issue, leg });
  }
  const travel = M.dayTravel(day, schedule);
  const deadline = M.dayDeadline(day);
  if (travel.inbound?.stale) issues.push("Check the changed return journey.");
  if (deadline != null && travel.finish != null && travel.finish > deadline)
    issues.push("The day finishes after the return deadline.");
  return { rows, issues };
}

// All changes run in a detached candidate. Browsing an unchanged day only
// needs that day's working set, and never rewrites an existing route.
export function blockPlan(original, dayId, changes = [], router = winterRouter) {
  if (!Array.isArray(changes)) throw new Error("Expected a list of blocks.");
  const oldDay = original.days.find(item => item.id === dayId);
  if (!oldDay || new Set(oldDay.stopIds).size !== oldDay.stopIds.length) throw new Error("Invalid timetable day.");
  const active = new Set(oldDay.stopIds);
  const state = changes.length ? M.clone(original) : {
    ...original,
    days: original.days.map(item => item.id === dayId ? M.clone(item) : item),
    stops: original.stops.map(item => active.has(item.id) ? M.clone(item) : item),
    segments: original.segments.map(item => active.has(item.fromStopId) ? M.clone(item) : item),
  };
  const day = state.days.find(item => item.id === dayId);
  const retained = new Set(original.segments.map(key));
  const startsFor = d => new Map(M.schedule(original, d).map(row => [row.stop.id, row.visitStart]));
  const source = moveFromDay(state, day, changes);
  const edits = changes.length ? arrange(state, day, changes, M.schedule(state, day)) : new Set();
  if (changes.length) {
    for (const segment of state.segments)
      if (!retained.has(key(segment))) segment.mode = "train";
    M.reconcile(state);
  }
  const { rows, issues } = evaluate(state, day, retained, edits, router, changes.length ? startsFor(oldDay) : null);
  if (changes.length) {
    protectOrder(oldDay, day, issues);
    const after = new Set(state.segments.map(key));
    if (original.segments.some(segment => !after.has(key(segment)) &&
        (segment.manualMinutes !== null || segment.railFare || segment.transitEvidence || segment.routeCheck)))
      issues.push("This change would remove a saved journey. Review it in Itinerary first.");
    if (source) {
      const prior = original.days.find(item => item.id === source.id);
      protectOrder(prior, source, issues);
      const leaving = evaluate(state, source, retained, edits, router, startsFor(prior), true);
      issues.push(...leaving.issues.map(text => source.date + " — " + text));
    }
    validateState(state);
  }
  return { state, rows, issues, ids: [...edits], canApply: issues.length === 0 };
}

export function applyBlockPlan(state, dayId, changes, router = winterRouter) {
  const plan = blockPlan(state, dayId, changes, router);
  if (!plan.canApply) throw new Error(plan.issues.join(" "));
  Object.assign(state, plan.state);
  return plan.ids;
}
