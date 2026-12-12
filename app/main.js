import { createTimetablePanel } from "./timetable-panel.js";
import { airportTimetableCheck, optimizedTransit } from "./core/planner-timetable.js";
import { createTramTools } from "./hakodate-tram-tools.js";
import { applyTripUpdate, dayAfterTripUpdate, legacyCopyLink, previewTripUpdate, projectCopyUpdate, tripUpdateBase } from "./core/trip-update.js";
import { showTripUpdate } from "./trip-update-ui.js";
import { createOwnerTrips } from "./owner-trips.js";
import { createReelPanel } from "./reel-list-panel.js";
import { createNotesPanel } from "./notes-panel.js";
import { openPastePlaces } from "./paste-places-panel.js";
import { remapSpending } from "./core/spending-contract.js";
import { createSpendingPanel } from "./spending-panel.js";
import { createFitStopPanel } from "./fit-stop-panel.js";
import { createBranchFinder } from "./itinerary-branches.js";
import { openTripChecks } from "./trip-checks-panel.js";
import { readCheckDayHash } from "./core/trip-checks.js";
import { tramLine, tramTransfersUrl } from "./core/hakodate-tram.js";
import { timetableCheck } from "./core/timetable.js";
import { applyTimetableDay, timetableDay } from "./core/timetable-plan.js";
import { createPersonalGoogleMap, hasGoogleMapsKey, saveGoogleMapsKey } from "./personal-google-map.js";
import { mapAddressAliases, mapStations, stationPack } from "./core/map-stations.js";
import { googleMapSearch, photonPlaces } from "./core/map-lookup.js";
import { createDirectionsPanel } from "./directions-panel.js";
import { findDirectionStation, jorudanDirections, jorudanHome } from "./core/direction-search.js";
import { foodSymbolId, shopIcons, roundShopIcons } from "./map-symbols.js";
import { choiceLayers, choiceLabel, choiceOptions, choiceVisible, chooseAll, chooseOne, layerChoices } from "./core/layer-choices.js";
import { createCityAreas } from "./city-areas.js";
import { createCalendarTools } from "./calendar-tools.js";
import { createStationTools } from "./station-tools.js";
import { createTransitTools } from "./transit-tools.js";
import { createNowMode } from "./now-mode.js";
import { createTogether } from "./together.js";
import { createJapanDepth } from "./japan-depth.js";
import { createOfflineRegions } from "./offline-regions.js";
import { createDayTools } from "./day-tools.js";
import { createPhonePlan } from "./phone-plan.js";
import { createLocalPlanning } from "./local-planning.js";
import { aichiPdf } from "./storage/shopping-generation24.js";
import { noctySource } from "./storage/shopping-generation25.js";
import { formerGuCitation } from "./storage/shopping-generation27.js";
import { generation26Citations } from "./storage/shopping-generation26.js";
import { readBounded } from "./core/shopping-bundle.js";
import {
  shoppingPreferences,
  preserveSourceVersions,
  isOSM,
} from "./core/shopping-sources.js";
import {
  preflightFiles,
  completeOSMFiles,
  completeBackupFiles,
  selectionGroups,
  visitVersion,
} from "./core/source-exports.js";
import {
  aliasIndex,
  effectiveFlag,
  setBranchFlag,
} from "./core/shopping-aliases.js";
import { zipFiles } from "./core/zip.js";
import {
  combineLayers,
  brands,
  formats,
  badge,
  layerId,
  shoppingCategories,
  categoryFor,
  layerPreferences,
} from "./core/layers.js";
import * as M from "./core/model.js";
import { placeMatcher, RANK, matchingSearchAlias } from "./core/place-search.js";
import {
  daySnapshot, restoreDay, createRouteProvider, suggestDay, applyDayPlan,
  MAX_PLAN_STOPS, MAX_ROUTE_CHECKS, START_ANCHOR, END_ANCHOR,
} from "./core/day-plan.js";
import {
  validateState,
  parseJSON,
  validHours,
  validHoursCheck,
  validEntrance,
  canonical,
} from "./core/contracts.js";
import {
  backup as makeBackup,
  appVersion,
  previewImport,
  mergeImport,
} from "./core/merge.js";
import * as DB from "./storage/db.js";
const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
let state = M.blank(),
  feeds = {},
  config = {},
  activeTrip = null,
  activeDay = null,
  screen = "discover",
  map = null,
  markers = new Map(),
  selected = null,
  busy = false,
  pending = null,
  ready = false,
  dropAction = null;
let saveComplete;
let appUpdates;
const planUndo = new Map();
let discover = {
  source: "saunachelin",
  years: [],
  region: "",
  prefecture: "",
  listId: "",
  radius: 0,
  first: false,
  hof: false,
  multi: false,
  special: true,
  saved: false,
  visited: false,
  includeScheduled: false,
  originMode: "day",
  origin: null,
  originLabel: "",
  open: false,
};
let discoverPane = "places";
let directionsExpanded = false;
let controlsOpen = false;
let resultsOpen = false;
let inspectedPlace = null;
let inspectorShown = false;
let pinnedSavedPlace = null;
const collapsedPanels = new Set();
const compactMap = matchMedia("(max-width:760px)");
const tabTitles = { trips: "Trips", day: "Itinerary", timetable: "Timetable", discover: "Maps & shopping", spots: "Saved spots", notes: "Notes", spending: "Spending", settings: "Settings" };
let discoverBounds = [];
let fitDiscoverSearch = false;
let mapQuery = "", mapSearchTypos = false, mapSearchLocation = null;
let googleMap = null, beforeGooglePin = null;
const sourceLoad = {
  "shopping:osm": "loading",
  saunachelin: "loading",
  tabelog: "loading",
  shopping: "loading",
};
let shoppingPackages = shoppingPreferences(),
  sourceMatchCounts = {};
try {
  shoppingPackages = shoppingPreferences(
    JSON.parse(localStorage.getItem("japan-shopping-sources") || "{}"),
  );
} catch {}
const sourcePackageNotices = {},
  sourcePackageRoots = {};
let sourceLicenseTexts = {},
  shoppingAliases = new Map();
function backup(s, tripId = null, notes = [], spending = [], reelList = null) {
  const data = {
    ...makeBackup(s, tripId, shoppingAliases, notes, spending, reelList),
    dataLicenses: { ...(s.dataLicenses || {}), ...sourceLicenseTexts },
  };
  parseJSON(JSON.stringify(data)); // Keep exports within the unchanged reimport guard.
  return data;
}
async function fullBackup(s) {
  const [notes, spending, reels] = await Promise.all([DB.readNotes(),DB.spendingBackups(s.trips.map(trip=>trip.id)),DB.readReels()]);
  return backup(s,null,notes,spending,reels);
}

const layerChoiceKey = "japan-trip-layer-choices";
const choiceScrollObserver = new ResizeObserver(entries => {
  for (const { target } of entries) updateChoiceScrollbar(target);
});
let visibleChoices = layerChoices();
try {
  visibleChoices = layerChoices(JSON.parse(localStorage.getItem(layerChoiceKey)));
} catch {}
function saveLayerChoices() {
  try {
    localStorage.setItem(layerChoiceKey, JSON.stringify(visibleChoices));
  } catch {}
}
function updateLayerChoice(layer, selection) {
  visibleChoices[layer] = selection;
  saveLayerChoices();
  render();
}

const sourceFilters = {},
  selectedExport = new Map(),
  selectedOrigins = new Map();
let visibleLayers = layerPreferences();
try {
  visibleLayers = layerPreferences(
    JSON.parse(localStorage.getItem("japan-trip-layers") || "{}"),
  );
} catch {}
function saveLayers() {
  try {
    localStorage.setItem("japan-trip-layers", JSON.stringify(visibleLayers));
  } catch {}
}
function filterFor(ns) {
  return (
    sourceFilters[ns] || {
      ...discover,
      source: ns,
      years: [],
      region: "",
      prefecture: "",
      listId: "",
      hof: false,
      multi: false,
      first: false,
      includeClosed: false,
      shopCategories: [],
      formats: [],
    }
  );
}
function switchSource(ns) {
  sourceFilters[discover.source] = { ...discover };
  discover = { ...filterFor(ns), source: ns, open: discover.open };
}
const trip = () => state.trips.find((t) => t.id === activeTrip),
  day = () => state.days.find((d) => d.id === activeDay),
  allPlaces = () => Object.values(feeds).flatMap((f) => f.places);
const sourceVersion = (p) =>
  Object.values(feeds).find((f) => f.places.some((x) => x.key === p.key))
    ?.datasetVersion;
function toast(message) {
  $("toast").textContent = message;
  $("toast").style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($("toast").style.display = "none"), 5500);
}
function error(message) {
  $("error").hidden = false;
  $("error").replaceChildren(document.createTextNode(message + " "));
  if (pending) {
    const b = document.createElement("button");
    b.textContent = "Export unsaved recovery";
    b.onclick = async () => {
      try { download(await fullBackup(pending), "japan-unsaved-recovery.json"); }
      catch (err) { toast(err.message); }
    };
    $("error").append(b);
  }
  const reload = document.createElement("button");
  reload.textContent = "Reload saved state";
  reload.onclick = () => location.reload();
  $("error").append(reload);
}
function theme() {
  document.body.dataset.theme =
    state.settings.theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : state.settings.theme;
  document.documentElement.dataset.theme = document.body.dataset.theme;
}
async function commit(fn, { redraw = true, tripUpdateBases = [], notesToMerge = [], spendingToMerge = [], reelsToMerge = null, protectVisitPhotos = false } = {}) {
  if (busy) {
    toast("Please wait for the current save.");
    return false;
  }
  busy = true;
  let finishSave;
  let saved = false;
  saveComplete = new Promise(resolve => { finishSave = resolve; });
  try {
    const next = M.clone(state);
    await fn(next);
    next.dataLicenses = { ...(next.dataLicenses || {}), ...sourceLicenseTexts };
    next.sourceVersions = preserveSourceVersions(next.sourceVersions, feeds);
    M.reconcile(next);
    validateState(next);
    pending = next;
    await DB.save(next, tripUpdateBases, notesToMerge, spendingToMerge, reelsToMerge, protectVisitPhotos);
    state = next;
    pending = null;
    $("error").hidden = true;
    theme();
    if (redraw) render();
    saved = true;
    ownerTrips.changed();
    return true;
  } catch (e) {
    if (protectVisitPhotos) pending = null;
    error("Changes were not saved. " + e.message);
    if (protectVisitPhotos) throw e;
    return false;
  } finally {
    busy = false;
    finishSave(saved);
  }
}
function originFor(p, stop = null) {
  const packageId = isOSM(p)
    ? "osm"
    : p.key.startsWith("shopping:")
      ? "overture"
      : "other";
  const local = state.places.find((x) => x.snapshot.key === p.key);
  return {
    packageId,
    feedDatasetVersion: stop
      ? visitVersion(state, stop)
      : local?.sourceRef?.datasetVersion || sourceVersion(p) || null,
  };
}
function saveZip(files, name) {
  preflightFiles(files);
  const url = URL.createObjectURL(zipFiles(files));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function exportBackupZip(tripId = null) {
  try {
    const data = tripId ? backup(state, tripId) : await fullBackup(state);
    const files = await completeBackupFiles(data, DB.osmVersion);
    saveZip(files, "japan-backup-with-sources.zip");
    dayTools.recordExport(data, "japan-backup-with-sources.zip");
  } catch (e) {
    toast(e.message);
  }
}
async function exportOSMSource(exactVersion = null) {
  try {
    const version = exactVersion || feeds["shopping:osm"]?.datasetVersion;
    if (!version)
      throw Error("OpenStreetMap source is not loaded; reload online.");
    saveZip(
      await completeOSMFiles([version], DB.osmVersion),
      "japan-osm-source-and-notices.zip",
    );
  } catch (e) {
    toast(e.message);
  }
}
function download(value, filename) {
  const blob = new Blob([JSON.stringify(value)], {
      type: "application/json",
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  try {
    localStorage.setItem("japan-trip-last-export", M.now());
    dayTools.recordExport(value, filename);
  } catch {}
  toast("Export prepared. Save the file somewhere safe.");
}
function modal(title, body, setup) {
  $("dialog-body").innerHTML =
    `<div class="dialog-head"><h2 id="dialog-title" tabindex="-1">${esc(title)}</h2><button type="button" data-close aria-label="Close dialog">×</button></div>${body}`;
  $("dialog-body").querySelector("[data-close]").onclick = () => close();
  $("dialog").setAttribute("aria-labelledby", "dialog-title");
  if (!$("dialog").open) $("dialog").showModal();
  setup?.();
  if ($("dialog-body").querySelector(".plan-dialog")) $("dialog-title").focus();
}
function close() {
  $("dialog").close();
  dropAction = null;
}
function formError(e) {
  const target = $("form-error");
  if (target) target.textContent = e.message || e;
  else toast(e.message || e);
}
const footer = (label) =>
  `<p id="form-error" class="form-error" role="alert"></p><div class="dialog-footer"><button type="button" data-cancel>Cancel</button><button class="primary" type="submit">${label}</button></div>`;
function setupForm(handler) {
  $("dialog-body")
    .querySelector("[data-cancel]")
    ?.addEventListener("click", close);
  $("dialog-body")
    .querySelector("form")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await handler(new FormData(e.target));
      } catch (err) {
        formError(err);
      }
    });
}
const val = (f, k) => String(f.get(k) || "").trim();
function int(f, k, min = 0, max = 10080) {
  const raw = val(f, k),
    n = Number(raw);
  if (raw === "" || !Number.isInteger(n) || n < min || n > max)
    throw Error(`${k} must be a whole number between ${min} and ${max}.`);
  return n;
}
function timeMinute(s) {
  if (!/^\d\d:\d\d$/.test(s)) throw Error("Enter time as HH:mm.");
  const [h, m] = s.split(":").map(Number);
  if (h > 23 || m > 59) throw Error("Time must be between 00:00 and 23:59.");
  return h * 60 + m;
}
const hhmm = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
function pickContext() {
  if (!trip()) {
    activeTrip = state.trips[0]?.id || null;
  }
  if (!day() || day().tripId !== activeTrip)
    activeDay = trip()?.dayIds[0] || null;
  pref("japan-trip-context", JSON.stringify({ tripId: activeTrip, dayId: activeDay }));
}
function navigate(next) {
  collapsedPanels.delete(next === "directions" ? "discover" : next);
  if (location.hash !== "#" + next) location.hash = next;
  else render();
}
function openDay(id, stopId = null) {
  const chosen = state.days.find(item => item.id === id);
  if (!chosen) return;
  activeTrip = chosen.tripId;
  activeDay = chosen.id;
  selected = stopId;
  navigate("day");
  if (stopId) requestAnimationFrame(() =>
    document.querySelector(`[data-stop="${stopId}"]`)?.scrollIntoView({ block: "nearest" }));
}
const dayTools = createDayTools({
  state: () => state, day, trip, selectDay: openDay, addStop: addDialog,
  commit, modal, close, setupForm, footer, esc, copy, toast, render,
  spendingToday: (trip,date)=>spendingPanel.today(trip,date),
});
const spendingPanel=createSpendingPanel({ getState:()=>state,getTrip:trip,getDay:day,modal,close,esc,toast,
  selectTrip(id) {activeTrip=id;pickContext();render();},
});
const phonePlan = createPhonePlan({
  getState: () => state, getDay: day, commit, modal, footer, setupForm, close, esc, render, toast,
});
const localPlanning = createLocalPlanning({
  getState: () => state, getTrip: trip, getDay: day, openDay,
  commit, modal, close, setupForm, footer, esc, val, toast, findPlace,
  openSavedSearch(name) {
    pref("japan-spots-query", name);
    pref("japan-spots-visited", "false");
    navigate("spots");
  },
});
const cityAreas = createCityAreas({ getState: () => state, getTrip: trip, getPlaces: allPlaces, sourceVersion, modal, close, setupForm, footer, commit, render, esc, toast });
const calendar = createCalendarTools({ esc, modal, getDay: day, getState: () => state, render });
const nowMode = createNowMode({
  getState: () => state, getDay: day, selectDay: openDay, commit, modal, footer, setupForm, close, esc, phonePlan, showRainObservation: calendar.observationDialog,
});
const together = createTogether({
  getState: () => state, getDay: day, openDay, openAutoPlan: autoPlanDialog,
  commit, modal, close, setupForm, footer, esc, val, toast,
});
const findBranches = createBranchFinder({ getState: () => state, getTrip: trip, getDay: day, getCatalogue: allPlaces,
  getAliases: () => shoppingAliases, getReady: () => [sourceLoad.shopping,sourceLoad["shopping:osm"]].every(value => value === "ready"),
  modal, esc, showPlace: place => { close(); showPin(place.key); },
  fit: (place, dayId) => fitStopPanel.open(place, dayId),
});
const pastePlaces = () => openPastePlaces({ modal, esc, getState: () => state, commit });
const notesPanel = createNotesPanel({ esc, findBranches, pastePlaces });
const japanDepth = createJapanDepth({
  getState: () => state, getTrip: trip, getDay: day, commit, modal, close, setupForm,
  footer, esc, val, toast, findPlace, sourceVersion,
});
const stationTools = createStationTools({ esc, modal, toast, render, addPlace });
const transitTools = createTransitTools({
  getState: () => state, getDay: day, commit, modal, close, setupForm, footer, esc, val, stationTools,
});
const timetablePanel = createTimetablePanel({
  getState: () => state, getTrip: trip, getDay: day, getPlaces: allPlaces, sourceVersion,
  context: () => context(), wireContext, getRouter: () => tramTools.router(),
  commit, render, modal, close, esc, toast, hhmm, timeMinute, openDay,
  jorudanForPlaces, plannedTiming,
  focusDay(id, stopId = null) { activeDay = id; selected = stopId; render(); },
});
const tramTools = createTramTools({ esc, modal, footer, setupForm, render, toast });
const ownerTrips = createOwnerTrips({
  getState:()=>state,selectedTrip:trip,modal,esc,commit,checkRevision:DB.currentRevisionMatches,
  canPull:()=>ready && !pending && !busy && (!$("dialog").open || Boolean($("owner-panel"))),
  openTrip(id) { close();activeTrip=id;pickContext();navigate("day"); },
  exportLocal(data) { download(data,"japan-trip-before-sync.json"); },
});
const reelsPanel = createReelPanel({ esc, modal, close, addPlace, showPin, render, visible:() => screen === "spots" });
const fitStopPanel = createFitStopPanel({ getState: () => state, getDay: day, getPlaces: allPlaces,
  getRouter: () => tramTools.router(), modal, esc, timeMinute,
  jorudan: (from, to, date, minute, arriveBy = null) => {
    const station = place => Object.values(place?.names ?? {}).filter(Boolean).map(raw =>
      findDirectionStation(raw) || findDirectionStation(raw.split(" · ")[0].replace(/ Station$/i,"")))
      .find(Boolean)?.name ?? "";
    const timing = plannedTiming(date, arriveBy ?? minute ?? 0);
    return timing ? jorudanDirections(station(from), station(to), { ...timing, when:arriveBy===null ? "depart" : "arrive" }) : jorudanHome;
  },
});
const offlineRegions = createOfflineRegions({
  esc, render,
  base: new URL("../data/offline-map/2026-11-02/", location.href),
  fit: fitDiscovery,
  expectedManifestHash: "ae968e284ebd100d7cf3b0e8f0be31d16e2154bb89374df8252d4730656e1e19",
});
function syncPanel() {
  const picking = dropAction?.kind === "entrance";
  $("entrance-picker").hidden = !picking;
  $("map-stage").dataset.pickingEntrance = String(picking);
  const open = !picking && !collapsedPanels.has(screen) &&
    !(inspectorShown && compactMap.matches);
  $("content").hidden = !open;
  const toggle = $("panel-toggle");
  toggle.hidden = picking;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = (open ? "Hide " : "Show ") + tabTitles[screen];
}
let previousCheckHash;
function followTripCheck(hash) {
  previousCheckHash = null;
  navigate(hash.slice(1));
}
function useDayNavigation() {
  if (location.hash.startsWith("#day?")) history.replaceState(history.state, "", "#day");
}
function showTripChecks(chosen = trip()) {
  if (chosen) openTripChecks(state, chosen, { modal, close, esc, follow:followTripCheck });
}
function render() {
  if (!ready) return;
  ownerTrips.setupLink();
  reelsPanel.handoff(location.hash);
  if ($("discover-controls")) controlsOpen = $("discover-controls").open;
  if ($("filters")) discover.open = $("filters").open;
  if ($("map-results")) resultsOpen = $("map-results").open;
  const checkLink = readCheckDayHash(location.hash, state);
  const changedCheck = checkLink && location.hash !== previousCheckHash;
  previousCheckHash = location.hash;
  if (changedCheck) {
    activeTrip = checkLink.day.tripId;
    activeDay = checkLink.day.id;
    selected = checkLink.stopId;
    collapsedPanels.delete("day");
  }
  pickContext();
  const requested = checkLink ? "day" : location.hash.slice(1);
  if (requested !== "content") {
    const next = Object.hasOwn(tabTitles, requested) ? requested : "discover";
    const pane = requested === "directions" ? "directions" : "places";
    if (next !== screen || (next === "discover" && pane !== discoverPane)) {
      $("content").scrollTop = 0;
      dropAction = null;
      if (compactMap.matches) inspectorShown = false;
    }
    screen = next;
    discoverPane = pane;
  }
  $("content").dataset.view = screen;
  $("content").dataset.discoverPane = discoverPane;
  $("content").dataset.directionsExpanded = String(directionsExpanded);
  document.body.dataset.view = screen;
  syncPanel();
  $("map-stage").querySelector(".discover-fit").textContent =
    ["day", "timetable"].includes(screen) && day()?.stopIds.length ? "Fit day" : discoverPane === "directions" ? "Fit map" : "Fit results";
  for (const a of document.querySelectorAll("[data-tab]"))
    a.setAttribute("aria-current", a.dataset.tab === screen ? "page" : "false");
  document.querySelector('[data-tab][aria-current="page"]')?.scrollIntoView({block: "nearest", inline: "nearest"});
  ({ trips: renderTrips, day: renderDay, timetable: () => timetablePanel.render($("content")), discover: renderDiscover, spots: renderSpots,
    notes: () => notesPanel.render($("content")), spending:()=>spendingPanel.render($("content")), settings: renderSettings })[screen]();
  const matches = screen === "spots" && reelsPanel.active() ? reelsPanel.places() : screen === "discover" ? discoverMatches : matchDiscovery().rows;
  initMap(matches.map(({ p, cuisine }) => ({ p, id: p.key, cuisine })));
  renderPlaceInspector();
  if (changedCheck) requestAnimationFrame(() => {
    const { target, stopId } = checkLink;
    const element = target === "leg" ? document.querySelector(`[data-leg-to="${CSS.escape(stopId)}"]`) :
      target === "visit" ? document.querySelector(`[data-stop="${CSS.escape(stopId)}"]`) :
      target === "unassigned" ? $("unassigned-list") : target === "planning" ? $("day-planning") : $("content");
    if (element) {
      element.tabIndex = -1;
      element.focus({ preventScroll:true });
      element.scrollIntoView({ block:"nearest" });
    }
  });
}
function renderTrips() {
  $("content").innerHTML =
    `<section class="narrow"><div class="toolbar"><div><h1>Your Japan trips</h1>${ownerTrips.statusLine()}</div><div class="actions">${ownerTrips.signInButton()}<button data-action="open-today">Today</button><button class="primary" data-action="new-trip">New trip</button></div></div><section class="map-entry" aria-label="Sauna, food and shopping map"><h2>Sauna, food & shopping</h2><p>Show all three layers together. Find places, save them or add them to a trip.</p><div class="actions"><button class="primary" data-action="discover">Explore map</button><button data-action="discover-source" data-id="saunachelin">Browse saunas</button><button data-action="discover-source" data-id="tabelog">Browse food</button><button data-action="discover-source" data-id="shopping">Browse shopping</button></div>${originalApps()}</section>${state.trips.map((t) => `<article class="trip-row"><div><h2>${esc(t.name)}</h2><p class="muted">${esc(t.startDate)} – ${esc(t.endDate)} · Japan time</p><small>${t.dayIds.length} days · ${state.stops.filter((s) => s.tripId === t.id).length} visits${t.unassignedStopIds.length ? " · " + t.unassignedStopIds.length + " unassigned" : ""}</small>${calendar.tripSection(t)}</div><div class="actions"><button class="primary" data-action="open-trip" data-id="${t.id}">Open trip</button><button data-action="edit-trip" data-id="${t.id}">Edit dates</button><button data-action="trip-checks" data-id="${t.id}">Still to check</button>${localPlanning.tripButtons(t)}${together.tripButtons(t)}</div></article>`).join("") || '<div class="empty"><h2>Where will you go?</h2><p>Create a trip with your dates, then add places from Discover or your own notes.</p></div>'}<div class="section-divider"><h3>Try a sample week</h3><p class="muted">January 11–17, 2027: Tokyo, Sendai, Yamagata and Matsushima. These are list-only destination placeholders, not a verified route or winter travel advice. Hakodate is a later extension.</p><button data-action="sample">Create sample week</button></div><p class="attribution">Export a backup before travelling or clearing browser storage.</p></section>`;
}
function editTrip(existing) {
  $("dialog").dataset.trip = existing?.id || "";
  modal(
    existing ? "Edit trip" : "New trip",
    `<form><label>Trip name<input name="name" required maxlength="2000" value="${esc(existing?.name || "")}"></label><div class="grid2"><label>First day<input type="date" name="start" required value="${existing?.startDate || "2027-01-11"}"></label><label>Last day (inclusive)<input type="date" name="end" required value="${existing?.endDate || "2027-01-17"}"></label></div><label>Trip notes<textarea name="notes" maxlength="20000">${esc(existing?.notes || "")}</textarea></label>${existing ? '<label class="check"><input type="checkbox" name="shift">Shift existing days to the new dates in order</label><p class="muted">By default, visits keep their calendar dates. Visits on removed dates go to Unassigned. Nothing is silently deleted.</p>' : ""}${existing ? '<button type="button" id="delete-trip" class="danger">Delete trip</button>' : ""}${footer(existing ? "Preview changes" : "Create trip")}</form>`,
    () =>
      setupForm(async (f) => {
        const label = val(f, "name"),
          start = val(f, "start"),
          end = val(f, "end");
        if (
          !label ||
          start > end ||
          !Number.isFinite(Date.parse(start)) ||
          Date.parse(end) - Date.parse(start) > 365 * 86400000
        )
          throw Error(
            "Enter a name and an inclusive date range of 1–366 days.",
          );
        if (!existing) {
          const ok = await commit((s) => {
            const t = M.makeTrip(s, {
              name: label,
              startDate: start,
              endDate: end,
              notes: val(f, "notes"),
            });
            activeTrip = t.id;
            activeDay = t.dayIds[0];
          });
          if (ok) {
            close();
            navigate(screen === "timetable" ? "timetable" : "day");
          }
        } else {
          const shift = f.has("shift"),
            next = M.clone(state),
            t = next.trips.find((t) => t.id === existing.id);
          M.changeDates(next, t, start, end, shift);
          t.name = label;
          t.notes = val(f, "notes");
          const removed = state.days.filter(
            (d) => d.tripId === t.id && !t.dayIds.includes(d.id),
          );
          modal(
            "Confirm date changes",
            `<p>${shift ? "Shift days in their current order." : "Preserve calendar dates."} ${t.unassignedStopIds.length} visits will be in Unassigned.</p>${removed.map((d) => `<p>${d.date}: ${d.stopIds.length} visits moved to Unassigned.</p>`).join("")}<div class="actions"><button id="apply-dates" class="primary">Apply changes</button><button id="cancel-dates">Cancel</button></div>`,
            () => {
              $("cancel-dates").onclick = close;
              $("apply-dates").onclick = async () => {
                if (await commit((s) => Object.assign(s, next))) close();
              };
            },
          );
        }
      }),
  );
}
async function sample() {
  const ok = await commit((s) => {
    const t = M.makeTrip(s, {
      name: "Sample · January in Japan",
      startDate: "2027-01-11",
      endDate: "2027-01-17",
      notes:
        "Illustrative sample only. Check actual transport, operating hours and winter conditions. Hakodate is not included.",
    });
    const cities = [
      "Tokyo",
      "Tokyo",
      "Sendai",
      "Sendai",
      "Yamagata city",
      "Yamagata city",
      "Matsushima",
    ];
    for (let i = 0; i < 7; i++) {
      const p = M.manualPlace({
        names: {
          ja: null,
          en: cities[i] + " — sample destination",
          romaji: null,
          branchJa: null,
        },
        reviewNotes: [
          "List-only sample placeholder; no venue or route verification.",
        ],
      });
      M.addStop(
        s,
        s.days.find((d) => d.id === t.dayIds[i]),
        p,
      );
    }
    activeTrip = t.id;
    activeDay = t.dayIds[0];
  });
  if (ok) navigate("day");
}
const context = () =>
  `<label class="inline-field">Trip<select id="trip-select">${state.trips.map((t) => `<option value="${t.id}" ${t.id === activeTrip ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>`;
function dayPlanningHTML(rows, d) {
  const { outbound, inbound, finish, travel, estimates } = M.dayTravel(d, rows);
  const deadline = M.dayDeadline(d);
  const target = d.planEndAnchor ? "return-by" : "finish-by";
  const slack = finish === null || deadline === undefined ? "" :
    finish > deadline ? ` · ${finish - deadline} min over` :
      ` · ${deadline - finish} min before ${target}`;
  const summary = !rows.length && !inbound ? "No visits or travel legs" :
    `${rows.length} visits · ${travel === null ? "Some travel times unknown" : travel + " min travel"}${estimates ? " (includes estimates)" : ""} · ${finish === null ? "Arrival unknown" : (inbound ? "Arrive " : "Finish ") + M.timeLabel(d.date, finish)}${slack}`;
  const leg = (anchor, timing, label) => anchor ? `<p><strong>${label} ${esc(M.name(anchor.place))}</strong>${timing ? ` · ${timing.minutes === null ? "Travel time unknown" : timing.minutes + " min · " + routeNames[timing.kind]}` : ""}</p>${timing?.kind === "timetable" ? publicRouteHTML(anchor.routeCheck) : ""}` : "";
  const anchors = leg(d.planStartAnchor, outbound, "From") +
    leg(d.planEndAnchor, inbound, "To");
  const hasTram = rows.some(row => tramTools.isStop(M.visitDestination(row.stop)));
  return `<section class="day-planning${hasTram ? " has-tram" : ""}" aria-label="Day planning">
    <div><h2>Day planning</h2><p>${summary}</p>${anchors}</div>
    <div class="actions"><button data-action="auto-plan">Auto-plan day</button>${planUndo.get(d.id)?.applied === canonical(daySnapshot(state, d)) ? '<button data-action="undo-plan">Undo auto-plan</button>' : ""}</div>
  </section>`;
}

const routeNames = {
  timetable: "Published timetable",
  google: "Google Maps check",
  jorudan: "Jorudan + access",
  manual: "Manual minutes",
  estimate: "Rough estimate",
  same: "Same place",
};
const directionsPanel = createDirectionsPanel(esc);
function plannedTiming(date, minutes) {
  if (!Number.isInteger(minutes) || minutes < 0) return null;
  const timestamp = new Date(Date.parse(date + "T00:00:00Z") + minutes * 60000).toISOString();
  return { when: "depart", date: timestamp.slice(0, 10), time: timestamp.slice(11, 16) };
}
function jorudanForPlaces(from, to, timing) {
  const origin = from && findDirectionStation(M.name(from));
  const finish = to && findDirectionStation(M.name(to));
  return origin && finish && timing ? jorudanDirections(origin.name, finish.name, timing) : jorudanHome;
}
function plannerDirections({from = null, to = null, mode = "train", timing = null}) {
  if (inspectorShown) closePlaceInspector();
  const placePoint = place => place ? {label: M.name(place), query: M.placeRouteEndpoint(place)} : null;
  directionsPanel.prefill({mode, from: placePoint(from), to: placePoint(to), timing});
  navigate("directions");
  requestAnimationFrame(() => $("directions-from")?.focus({ preventScroll: true }));
}

function publicRouteHTML(check) {
  if (!check?.legs?.length) return "";
  const time = n => M.timeLabel(check.date, n);
  const walk = (minutes, label, source) => minutes
    ? `<small>${minutes} min ${label} · ${source && M.safeURL(source)
      ? `<a href="${esc(source)}" target="_blank" rel="noopener">Published walking reference</a>` : "walking estimate"}</small>` : "";
  return `<details class="timetable-evidence"><summary>Published timetable · ${check.legs.length} ride${check.legs.length === 1 ? "" : "s"}</summary>
    ${walk(check.access, "to boarding", check.accessSource)}
    <ol>${check.legs.map((leg, i) => `<li><strong>${esc(leg.service)}</strong> · ${esc(leg.from)} ${time(leg.depart)} → ${esc(leg.to)} ${leg.arrivalBound ? "by " : ""}${time(leg.arrive)}
      <small>${leg.transferWalk ? leg.transferWalk + " min transfer walk (estimate) · " : ""}${leg.wait} min wait
      ${leg.margin || leg.priorWait ? ` · ${leg.margin + leg.priorWait} min ${leg.marginSource ? `<a href="${esc(leg.marginSource)}" target="_blank" rel="noopener">operator transfer minimum</a>` : (i ? "transfer allowance" : "boarding or transfer allowance")}` : ""}
      ${leg.priorWait ? ` (${leg.priorWait} min already at the station)` : ""}</small>
      <small><a href="${esc(leg.source.url)}" target="_blank" rel="noopener">${esc(leg.source.publisher)} timetable</a> · ${check.date} JST
      ${leg.source.licenseUrl ? ` · <a href="${esc(leg.source.licenseUrl)}" target="_blank" rel="noopener">${esc(leg.source.license)}</a>` : ""}
      ${leg.arrivalBound ? " · Published alight-by bound" : ""}</small>
      ${leg.line === tramLine && leg.source.license === "CC BY 2.1 JP" && leg.to === "Yunokawa tram stop"
        ? "<small>Terminal arrival can vary by a few minutes. Check before making a tight connection.</small>" : ""}
      ${leg.source.note ? `<small>${esc(leg.source.note)}</small>` : ""}</li>`).join("")}</ol>
    ${walk(check.egress, "from arrival stop", check.egressSource)}
    <small>Scheduled service. Check winter disruption, boarding and reservations with the operator.</small>
  </details>`;
}

function autoPlanDialog() {
  const d = day();
  if (!d) return;
  if (d.stopIds.length > MAX_PLAN_STOPS) {
    modal("Auto-plan day", `<p>Auto-plan supports up to ${MAX_PLAN_STOPS} visits per day. Use the timeline to move visits to another day or plan this day manually.</p>`);
    return;
  }
  const snapshot = daySnapshot(state, d);
  const original = canonical(snapshot);
  const originalBackup = backup(state, d.tripId);
  const defaultMode = state.settings.defaultMode;
  const routeTimetable = tramTools.router();
  const stops = d.stopIds.map((id) => snapshot.stops.find((stop) => stop.id === id));
  const places = new Map(stops.map((stop) => [stop.id, M.visitDestination(stop)]));
  const names = (id) => esc(M.name(places.get(id)));
  const current = M.schedule(state, d);
  const existing = M.dayTravel(d, current);
  const { dayMinutes, lateFinishMinute } = trip().thresholds;
  const importedTiming = Boolean(Object.keys(d.planDepartures ?? {}).length || Object.keys(d.planVisitStarts ?? {}).length);
  const timetableOnly = importedTiming || (compactMap.matches && [...places.values()].some(place => tramTools.isStop(place)));
  const settings = {
    startMinute: d.startMinute,
    startAnchor: d.planStartAnchor ?? null,
    endAnchor: d.planEndAnchor ?? null,
    finishBy: d.planEndMinute ?? M.dayDeadline(d) ?? (importedTiming ? 1439 :
      Math.max(d.startMinute, Math.min(lateFinishMinute, d.startMinute + dayMinutes))),
    useTimetables: true, replaceManual: true,
    allowEstimates: d.planStartAnchor?.allowEstimates ?? d.planEndAnchor?.allowEstimates ?? true,
    constraints: Object.fromEntries(stops.map((stop) => [stop.id, {
      planLocked: !!stop.planLocked, fixedStartMinute: stop.fixedStartMinute,
    }])),
  };
  settings.initialFinishBy = settings.finishBy;
  const checks = [];
  if (d.planStartAnchor?.routeCheck && places.has(d.planStartAnchor.stopId))
    checks.push({ from: START_ANCHOR, to: d.planStartAnchor.stopId,
      mode: d.planStartAnchor.mode, ...d.planStartAnchor.routeCheck });
  if (d.planEndAnchor?.routeCheck && (places.has(d.planEndAnchor.stopId) ||
      (!stops.length && d.planStartAnchor && !d.planEndAnchor.stopId)))
    checks.push({ from: d.planEndAnchor.stopId ?? START_ANCHOR, to: END_ANCHOR,
      mode: d.planEndAnchor.mode, ...d.planEndAnchor.routeCheck });
  const stillCurrent = (s) => {
    const saved = s.days.find((item) => item.id === d.id);
    return saved && s.settings.defaultMode === defaultMode && canonical(daySnapshot(s, saved)) === original;
  };
  const readSettings = (f) => {
    settings.startMinute = timeMinute(val(f, "start"));
    settings.finishBy = timeMinute(val(f, "finish"));
    settings.allowEstimates = f.has("estimates");
    settings.useTimetables = f.has("use-timetables");
    settings.replaceManual = f.has("replace-manual");
    for (const stop of stops) {
      const raw = val(f, "fixed-" + stop.id);
      settings.constraints[stop.id] = {
        planLocked: f.has("lock-" + stop.id),
        fixedStartMinute: raw === "" ? undefined : timeMinute(raw),
      };
    }
  };
  function controls() {
    if (settings.startAnchor) places.set(START_ANCHOR, settings.startAnchor.place);
    else places.delete(START_ANCHOR);
    if (settings.endAnchor) places.set(END_ANCHOR, settings.endAnchor.place);
    else places.delete(END_ANCHOR);
    const anchorControl = (side, label) => `<div><p>${label}${settings[side + "Anchor"] ? " · " + esc(M.name(settings[side + "Anchor"].place)) : ""}</p><button type="button" id="plan-${side}-anchor">Choose ${label.toLowerCase()}</button></div>`;
    modal("Auto-plan day", `<form class="plan-dialog">
      <p>${d.date} · Japan time</p>
      <div class="plan-options">${anchorControl("start", "Departure place")}${anchorControl("end", "End place")}</div>
      <div class="plan-options"><label>Depart at<input type="time" name="start" required value="${hhmm(settings.startMinute)}"></label>
      <label>${settings.endAnchor ? "Return by" : "Finish by"}<input type="time" name="finish" required value="${hhmm(settings.finishBy)}"></label>
      <label class="check"><input type="checkbox" name="estimates" ${settings.allowEstimates ? "checked" : ""}>Allow rough estimates</label></div>
      ${timetableOnly ? "" : `<label class="check"><input type="checkbox" name="use-timetables" ${settings.useTimetables ? "checked" : ""}>Use published timetables in schedule suggestions</label>`}
      <label class="check"><input type="checkbox" name="replace-manual" ${settings.replaceManual ? "checked" : ""}>Use published times for transit legs with entered minutes</label>
      <p class="muted">${timetableOnly ? "Timetable review keeps your visit order and saved timing checkpoints." :
        "Timetable review keeps your visit order. To optimize the order, lock visits you want to keep in place and enter any booking times."}</p>
      <div class="plan-constraints">${stops.map(({ id, durationMinutes }, i) => {
        const constraint = settings.constraints[id];
        return `<div class="plan-constraint"><span>${i + 1}. ${names(id)} <small>${durationMinutes} min</small></span>
          <label class="check"><input name="lock-${id}" aria-label="Lock position ${i + 1}" type="checkbox" ${constraint.planLocked ? "checked" : ""}>Lock</label>
          <label><span>Booking</span><input name="fixed-${id}" aria-label="Booking time ${i + 1}" type="time" value="${constraint.fixedStartMinute === undefined ? "" : hhmm(constraint.fixedStartMinute)}"></label></div>`;
      }).join("")}</div>
      ${places.size > 1 && !timetableOnly ? `<details ${checks.length ? "open" : ""}><summary>Route checks${checks.length ? " (" + checks.length + ")" : ""}</summary>
        <p class="muted">Use these checks in Preview schedule. Look up a directed leg in Google Maps or Jorudan and enter the time you found. Add different departure times to compare them.</p>
        ${checks.length ? `<ul class="plan-check-list">${checks.map((c, i) => `<li><span>${names(c.from)} → ${names(c.to)} · ${hhmm(c.departMinute)} · ${c.minutes + c.access + c.egress} min · ${routeNames[c.provider]}</span><button type="button" data-remove-check="${i}" aria-label="Remove route check ${i + 1}">Remove</button></li>`).join("")}</ul>` : ""}
        <button type="button" id="plan-add-check" ${checks.length >= MAX_ROUTE_CHECKS ? "disabled" : ""}>Add route check</button></details>` : ""}
      <p id="form-error" class="form-error" role="alert"></p>
      <div class="dialog-footer"><button type="button" data-cancel>Cancel</button>
        ${timetableOnly ? "" : '<button type="submit">Preview schedule</button>'}
        <button class="primary" id="plan-timetable" type="${timetableOnly ? "submit" : "button"}">Preview timetables</button>
      </div></form>`, () => {
      const form = $("dialog-body").querySelector("form");
      const editChecks = (fn) => {
        try {
          readSettings(new FormData(form));
          fn();
        } catch (err) {
          formError(err);
        }
      };
      $("plan-start-anchor").onclick = () => editChecks(() => anchorForm("start"));
      $("plan-end-anchor").onclick = () => editChecks(() => anchorForm("end"));
      $("plan-add-check")?.addEventListener("click", () => editChecks(routeForm));
      form.querySelectorAll("[data-remove-check]").forEach((button) => {
        button.onclick = () => editChecks(() => {
          checks.splice(Number(button.dataset.removeCheck), 1);
          controls();
        });
      });
      const validateInputs = (f) => {
        if (!stillCurrent(state)) throw Error("The itinerary changed. Reopen Auto-plan day.");
        readSettings(f);
        if (settings.finishBy < settings.startMinute)
          throw Error(settings.endAnchor ? "Return-by time must be at or after departure." : "Finish-by time must be at or after departure.");
      };
      const timetablePreview = (f) => {
        validateInputs(f);
        previewTimetables(timetableDay(snapshot, settings, routeTimetable, defaultMode));
      };
      if (!timetableOnly) $("plan-timetable").onclick = () => {
        try { timetablePreview(new FormData(form)); } catch (err) { formError(err); }
      };
      setupForm((f) => {
        if (timetableOnly) return timetablePreview(f);
        validateInputs(f);
        const getRoutes = createRouteProvider(snapshot, checks, defaultMode, settings.allowEstimates,
          settings.useTimetables ? (from, to, date, ready, mode) => optimizedTransit(from, to, date, ready, mode, routeTimetable) : null);
        const suggestion = suggestDay(snapshot, { ...settings, getRoutes });
        if (!suggestion) throw Error(settings.endAnchor
          ? "Auto-plan found no schedule that meets the return-by time. Check travel times, hours, bookings and locks."
          : "No schedule found within these limits. Check route times, opening hours, bookings, locked positions and the finish-by time.");
        preview(suggestion);
      });
    });
  }
  function anchorForm(side) {
    const key = side + "Anchor";
    const anchor = settings[key];
    const p = anchor?.place;
    const end = side === "end";
    modal(end ? "Choose end place" : "Choose departure place", `<form class="plan-dialog">
      <label>Place<select name="choice" aria-label="Place">
        <option value="">No ${end ? "end" : "departure"} place</option>
        ${p ? `<option value="keep" selected>Keep ${esc(M.name(p))}</option>` : ""}
        ${end && settings.startAnchor ? '<option value="same">Same as departure place</option>' : ""}
        <option value="manual">Enter a place</option>
        ${state.places.map(saved => `<option value="${saved.id}">${esc(M.name(M.effective(saved)))}</option>`).join("")}
        ${tramTools.anchorOptions()}
      </select></label>
      <div id="anchor-manual" hidden>
        <label>Place name<input name="name" maxlength="250" value="${esc(p ? M.name(p) : "")}"></label>
        <label>Address (optional)<input name="address" maxlength="500" value="${esc(p?.address.ja ?? "")}"></label>
        <label>Coordinates or Google Maps link (optional)<input name="position" value="${p && M.located(p) ? p.location.lat + "," + p.location.lng : ""}"></label>
        <p class="muted">Coordinates enable rough travel estimates. An address can be used for a route you check yourself.</p>
      </div>
      <p id="form-error" class="form-error" role="alert"></p>
      <div class="dialog-footer"><button type="button" id="plan-anchor-back">Back</button><button type="submit" class="primary">Use this place</button></div>
    </form>`, () => {
      const form = $("dialog-body").querySelector("form");
      form.elements.choice.onchange = () => {
        const manual = form.elements.choice.value === "manual";
        $("anchor-manual").hidden = !manual;
        form.elements.name.required = manual;
      };
      $("plan-anchor-back").onclick = controls;
      setupForm(f => {
        const choice = val(f, "choice");
        let next = null;
        if (choice === "keep") next = anchor;
        else if (choice === "same") {
          const { place, sourceVersion } = settings.startAnchor;
          next = { place, sourceVersion };
        } else if (choice === "manual") {
          const name = val(f, "name"), position = val(f, "position");
          if (!name) throw Error("Enter a place name.");
          const coords = position && (M.parseCoordinates(position) || M.parseMapURL(position));
          if (position && !coords) throw Error("Enter valid latitude and longitude or a Google Maps coordinates link.");
          const place = M.manualPlace();
          place.names.en = name;
          place.address.ja = val(f, "address") || null;
          if (coords) Object.assign(place.location, coords, { availability: "located", method: "manual" });
          next = { place };
        } else if (choice.startsWith("tram:")) {
          next = { place: tramTools.anchorPlace(choice.slice(5)), mode: "train" };
        } else if (choice) {
          const saved = state.places.find(item => item.id === choice);
          if (!saved) throw Error("That saved place is unavailable.");
          next = { place: M.effective(saved), sourceVersion: saved.sourceRef?.datasetVersion };
        }
        if (canonical(next?.place ?? null) !== canonical(anchor?.place ?? null)) {
          const id = end ? END_ANCHOR : START_ANCHOR;
          for (let i = checks.length - 1; i >= 0; i--)
            if (checks[i].from === id || checks[i].to === id) checks.splice(i, 1);
        }
        settings[key] = next;
        controls();
      });
    });
  }
  function routeForm() {
    const ids = [...(settings.startAnchor ? [START_ANCHOR] : []), ...stops.map(stop => stop.id),
      ...(settings.endAnchor ? [END_ANCHOR] : [])];
    const options = (values) => values.map(id => `<option value="${id}">${names(id)}</option>`).join("");
    modal("Add a route check", `<form class="plan-dialog">
      <div class="plan-options"><label>From<select name="from">${options(ids.filter(id => id !== END_ANCHOR))}</select></label>
      <label>To<select name="to">${options(ids.filter(id => id !== START_ANCHOR))}</select></label>
      <label>Provider<select name="provider"><option value="google">Google Maps</option><option value="jorudan">Jorudan</option></select></label>
      <label>Travel mode<select name="mode">${["walk","train","drive"].map((mode) => `<option ${mode === defaultMode ? "selected" : ""}>${mode}</option>`).join("")}</select></label></div>
      <div class="plan-options"><label>Leave the first place at<input name="depart" type="time" required value="${hhmm(settings.startMinute)}"></label>
      <label><span id="plan-duration-label">Door-to-door minutes</span><input type="number" name="minutes" min="0" max="10080" step="1" required></label></div>
      <div class="plan-options" id="plan-station-fields" hidden>
        <label>To departure station (min)<input name="access" type="number" min="0" max="10080" step="1" placeholder="0 if none"></label>
        <label>From arrival station (min)<input name="egress" type="number" min="0" max="10080" step="1" placeholder="0 if none"></label>
      </div>
      <p id="plan-route-hint" class="muted"></p>
      <a id="plan-provider-link" class="button" target="_blank" rel="noopener"></a>
      <p id="form-error" class="form-error" role="alert"></p>
      <div class="dialog-footer"><button type="button" id="plan-route-back">Back</button><button class="primary" type="submit">Add to preview</button></div>
    </form>`, () => {
      const form = $("dialog-body").querySelector("form");
      if (form.elements.from.value === form.elements.to.value) form.elements.to.selectedIndex = 1;
      const refreshLink = () => {
        const isTrain = form.elements.provider.value === "jorudan";
        if (isTrain) form.elements.mode.value = "train";
        form.elements.mode.disabled = isTrain;
        $("plan-station-fields").hidden = !isTrain;
        form.elements.access.required = isTrain;
        form.elements.egress.required = isTrain;
        $("plan-duration-label").textContent = isTrain ? "Station-to-station minutes" : "Door-to-door minutes";
        const link = $("plan-provider-link");
        link.textContent = isTrain ? "Open Jorudan station search" : "Open Google Maps directions";
        const depart = form.elements.depart.value;
        const timing = depart ? plannedTiming(d.date, timeMinute(depart) + Number(form.elements.access.value || 0)) : null;
        link.href = isTrain ? jorudanForPlaces(places.get(form.elements.from.value),
          places.get(form.elements.to.value), timing) : M.directions(
          places.get(form.elements.from.value), places.get(form.elements.to.value),
          form.elements.mode.value);
        const start = form.elements.depart.value || "your departure time";
        $("plan-route-hint").textContent = isTrain
          ? `On ${d.date}, look up the first station at ${start} plus access time. Include any wait after reaching that station and all transfers in the station minutes.`
          : `Set ${d.date} at ${start} in Japan time in Google Maps. Enter the total duration, including transfers and walking for transit.`;
      };
      form.oninput = refreshLink;
      refreshLink();
      $("plan-route-back").onclick = controls;
      setupForm((f) => {
        const from = val(f, "from"), to = val(f, "to"), provider = val(f, "provider");
        if (from === to) throw Error("Choose two different places.");
        const mode = provider === "jorudan" ? "train" : val(f, "mode");
        const departMinute = timeMinute(val(f, "depart"));
        const minutes = int(f, "minutes");
        const access = provider === "jorudan" ? int(f, "access") : 0;
        const egress = provider === "jorudan" ? int(f, "egress") : 0;
        if (minutes + access + egress > 10080) throw Error("The total journey must be at most 10,080 minutes.");
        const duplicate = checks.findIndex((c) => c.from === from && c.to === to &&
          c.departMinute === departMinute && c.mode === mode && c.provider === provider);
        const check = { from, to, mode, provider, departMinute, minutes, access, egress,
          date: d.date, endpoints: M.routeEndpoints(places.get(from), places.get(to)) };
        if (duplicate < 0) checks.push(check);
        else checks[duplicate] = check;
        controls();
      });
    });
  }
  function previewTimetables(plan) {
    const time = n => n === null || n === undefined ? "Time unknown" : M.timeLabel(d.date, n);
    const matched = plan.rows.filter(row => row.evidence?.journey).length;
    const needsCheck = plan.rows.filter(row => !row.evidence?.journey && !row.evidence?.same &&
      (row.useTransit || airportTimetableCheck(row.from?.place, row.to.place))).length;
    const reason = {
      access: "Choose an exact station or boarding stop, or add coordinates for the walk.",
      time: "Set a departure time or resolve the preceding travel.",
      coverage: "The selected operator timetables lack coverage for this leg and date.",
      "no-service": "No catchable journey in the selected timetables before the recorded deadline.",
    };
    const routeReview = row => {
      if (!row.from) return "";
      const airport = airportTimetableCheck(row.from.place, row.to.place);
      const source = row.evidence?.journey;
      const train = row.useTransit || airport;
      const existing = row.entered ? routeNames[row.entered.kind] : row.usesRough ? "Rough estimate" :
        row.evidence?.same ? "Same station area" : "Travel time unknown";
      const hints = row.evidence?.hint ?? [];
      const departure = plannedTiming(d.date, row.ready);
      const jorudan = hints.every(Boolean) && hints.length === 2 && departure
        ? jorudanDirections(hints[0], hints[1], departure)
        : jorudanForPlaces(row.from.place, row.to.place, departure);
      const differs = source && row.entered?.kind === "manual" && row.entered.arrival !== source.arrival;
      const tram = row.evidence?.tramSchedule;
      const tramDetails = tram ? `<p class="attribution">${tram.imported ? "Device timetable" : "City timetable"} ·
        ${esc(tram.start)} to ${esc(tram.end)}. ${tram.imported ? "" : "Special-service dates may be excluded. "}
        <a href="${esc(tram.source.url)}" target="_blank" rel="noopener">Check Hakodate tram timetable</a>
        ${tram.locationSource ? ` · Stop reference points
        <a href="${esc(tram.locationSource.url)}" target="_blank" rel="noopener">MLIT N02-25</a> ·
        <a href="${esc(tram.locationSource.licenseUrl)}" target="_blank" rel="noopener">${esc(tram.locationSource.license)}</a>` : ""}
        ${source?.legs.filter(leg => leg.line === tramLine).length > 1 ? ` · <a href="${tramTransfersUrl}" target="_blank" rel="noopener">City transfer guidance</a>` : ""}</p>` : "";
      return `<p>${row.checked ? "Use published timing" : existing} · ${time(row.ready)} → ${time(row.arrival)}</p>
        ${row.conflict ? '<p class="danger">This arrival conflicts with a booking, opening hours or the time limit.</p>' : ""}
        ${row.onboard ? '<p class="muted">A recorded travel visit is kept. No additional ride was added.</p>' : ""}
        ${source ? `<p>Timetable option · Arrive ${time(source.arrival)}${row.entered && !row.checked ? " · existing timing kept" : ""}</p>
          ${publicRouteHTML(timetableCheck(source, M.routeEndpoints(row.from.place,row.to.place)))}
          ${row.laterTrams.length ? `<details><summary>Later tram departures</summary><ul>${row.laterTrams.map(option =>
            `<li><strong>Depart ${time(option.legs[0].depart)} · Arrive ${time(option.arrival)}</strong>
            ${publicRouteHTML(timetableCheck(option, M.routeEndpoints(row.from.place, row.to.place)))}</li>`).join("")}</ul></details>` : ""}
          ${differs ? `<p>Entered minutes give arrival ${time(row.entered.arrival)}. <a href="${esc(jorudan)}" target="_blank" rel="noopener">Check in Jorudan</a></p>` : ""}` : ""}
        ${!source && train && !row.evidence?.same ? `<p class="notice">${airport ? "Confirm the Narita boarding terminal, Haneda arrival terminal and service on your date." :
          reason[row.evidence?.reason] || "Confirm the actual service."}
          <a href="${esc(jorudan)}" target="_blank" rel="noopener">Check in Jorudan</a>
          ${airport ? ` · <a href="${esc(airport)}" target="_blank" rel="noopener">Airport bus timetable</a>` : ""}</p>` : ""}
        ${tramDetails}
        ${row.alternatives.map(({journey,reason,latest}) => `<div class="notice">
          <p>${reason === "earlier" ? `Alternative requires starting access by ${time(latest)} and confirming the inbound connection.` :
            `Next option reaches the destination by ${time(journey.arrival)}, after the saved time limit.`}</p>
          ${publicRouteHTML(timetableCheck(journey, M.routeEndpoints(row.from.place,row.to.place)))}</div>`).join("")}`;
    };
    modal("Compare timetable timings", `<div class="plan-dialog">
      <p>${d.date} · Japan time · ${matched} timetable option${matched === 1 ? "" : "s"} · ${needsCheck} transit check${needsCheck === 1 ? "" : "s"}</p>
      <p>Visit order and saved timing checkpoints are preserved. Walking estimates and allowances may need extra time in winter.</p>
      <p class="attribution">Station-area reference points © OpenStreetMap contributors · <a href="../data/stations/2026-11-01/station-pack-20261101.json" target="_blank" rel="noopener">ODbL station source</a></p>
      <ol class="timetable-review">${plan.rows.map(row => `<li>
        <strong>${row.from ? esc(M.name(row.from.place)) + " → " : ""}${esc(M.name(row.to.place))}</strong>
        ${routeReview(row)}${row.booking !== undefined ? `<small>Recorded start ${time(row.booking)}</small>` : ""}
      </li>`).join("")}</ol>
      <div class="dialog-footer"><button type="button" id="plan-back">Back</button>
        <button type="button" id="plan-export">Export original trip</button>
        ${plan.updates.length ? `<button class="primary" id="plan-apply-timetables">Apply ${plan.updates.length} timetable timing${plan.updates.length === 1 ? "" : "s"}</button>` : ""}</div>
    </div>`, () => {
      $("plan-back").onclick = controls;
      $("plan-export").onclick = () => download(originalBackup, "japan-trip-before-timetable-review.json");
      $("plan-apply-timetables")?.addEventListener("click", async () => {
        if (await commit(s => {
          if (!stillCurrent(s)) throw Error("The itinerary changed. Reopen Auto-plan day.");
          applyTimetableDay(s, s.days.find(item => item.id === d.id), plan);
        }, {redraw:false})) {
          planUndo.set(d.id, {snapshot, applied:canonical(daySnapshot(state, day()))});
          close();
          render();
          toast("Published timings applied.");
        }
      });
    });
  }
  function preview(plan) {
    const time = (n) => M.timeLabel(d.date, n);
    const timing = (start, finish) => start === null ? "Time unknown" : `${time(start)}–${time(finish)}`;
    const oldTravel = existing.travel === null ? "Travel time incomplete" : existing.travel + " min travel";
    const finishLabel = (finish, returns) => finish === null ? "Arrival unknown" :
      (returns ? "Arrive " : "Finish ") + time(finish);
    const routeText = (route, leave) => `Leave ${time(leave)} · ${route.minutes} min ${route.mode} · ${routeNames[route.kind]}`;
    modal("Compare day schedules", `<div class="plan-dialog">
      <div class="plan-comparison">
        <section><h3>Current</h3><p>${oldTravel} · ${finishLabel(existing.finish, existing.inbound)}</p>
        <ol>${current.map((r) => `<li><strong>${names(r.stop.id)}</strong><br>${timing(r.visitStart, r.departure)}${r.segment ? `<br><small>${r.travel === null ? "Unknown travel" : r.travel + " min travel"}</small>` : ""}${visitHoursHTML(places.get(r.stop.id), d.date, r)}</li>`).join("")}</ol></section>
        <section><h3>Suggested</h3><p>${plan.travel} min travel · ${plan.departure - settings.startMinute} min elapsed · ${finishLabel(plan.departure, plan.endLeg)} · ${settings.finishBy - plan.departure} min free</p>
        ${settings.startAnchor ? `<p>Depart ${names(START_ANCHOR)} at ${time(settings.startMinute)}</p>` : ""}
        <ol>${plan.rows.map((r, i) => `<li><strong>${names(r.stop.id)}</strong><br>${timing(r.start, r.departure)}
          ${r.route ? `<br><small>${routeText(r.route, r.leave)}${r.leave > (plan.rows[i - 1]?.departure ?? settings.startMinute) ? ` · Wait ${r.leave - (plan.rows[i - 1]?.departure ?? settings.startMinute)} min` : ""}</small>${publicRouteHTML(r.route.check)}` : ""}
          ${r.start > r.arrival ? `<br><small>Arrive ${time(r.arrival)} · Wait ${r.start - r.arrival} min before visit</small>` : ""}
          ${visitHoursHTML(places.get(r.stop.id), d.date, { ...r, visitStart: r.start })}</li>`).join("")}</ol>
        ${plan.endLeg ? `<p><strong>Arrive at ${names(END_ANCHOR)} at ${time(plan.endLeg.arrival)}</strong><br><small>${routeText(plan.endLeg.route, plan.endLeg.leave)}</small></p>${publicRouteHTML(plan.endLeg.route.check)}` : ""}
        ${!plan.rows.length && !plan.endLeg ? "<p>No visits or travel legs to time.</p>" : ""}</section>
      </div>
      <p class="muted">${plan.estimates ? `${plan.estimates} leg(s) use rough estimates. ` : ""}The search favors checked legs, then shorter travel. Confirm hours and time-sensitive routes before travel.</p>
      <p class="muted">Undo is available in this tab until you edit this day or reload. Export the original trip to keep a backup.</p>
      <div class="dialog-footer"><button id="plan-back">Back</button><button id="plan-export">Export original trip</button><button class="primary" id="plan-apply">Apply schedule</button></div>
    </div>`, () => {
      $("plan-back").onclick = controls;
      $("plan-export").onclick = () => download(originalBackup, "japan-trip-before-auto-plan.json");
      $("plan-apply").onclick = async () => {
        if (await commit((s) => {
          if (!stillCurrent(s)) throw Error("The itinerary changed. Reopen Auto-plan day.");
          applyDayPlan(s, d.id, settings.finishBy, plan);
        }, { redraw: false })) {
          planUndo.set(d.id, { snapshot, applied: canonical(daySnapshot(state, state.days.find((item) => item.id === d.id))) });
          close();
          render();
          toast("Suggested schedule applied.");
        }
      };
    });
  }
  controls();
}

async function undoDayPlan() {
  const d = day();
  const undo = planUndo.get(d.id);
  if (!undo) return;
  if (canonical(daySnapshot(state, d)) !== undo.applied) {
    planUndo.delete(d.id);
    render();
    toast("This day changed after auto-planning. Your edits were kept.");
    return;
  }
  if (await commit((s) => restoreDay(s, undo.snapshot), { redraw: false })) {
    planUndo.delete(d.id);
    render();
    toast("Original schedule restored.");
  }
}
function renderDay() {
  const t = trip(),
    d = day();
  if (!t || !d) {
    $("content").innerHTML =
      '<section class="narrow empty"><h1>Start with a trip</h1><p>Choose your dates, then build one day at a time.</p><button class="primary" data-action="new-trip">New trip</button></section>';
    return;
  }
  const rows = M.schedule(state, d),
    warnings = M.warnings(state, d, t);
  $("content").innerHTML =
    `<div class="toolbar"><div><h1>${esc(t.name)}</h1><small>All planning times are in Japan (Asia/Tokyo).</small></div><div class="actions">${context()}<button data-action="edit-trip" data-id="${t.id}">Trip details</button><button data-action="trip-checks">Still to check</button><button data-action="export-trip">Export trip</button><button data-action="export-trip-zip">Trip + offline source ZIP</button><button data-action="handoff-day">Day in Google Maps</button><button data-action="open-today">Today</button><button data-action="edit-day-label">Label day</button><button data-action="print-day">Printable day</button></div></div>${cityAreas.section(t)}${localPlanning.daySection(d)}<div class="date-strip" aria-label="Trip days">${t.dayIds
      .map((id, i) => {
        const date = state.days.find((d) => d.id === id);
        return `<button data-action="select-day" data-id="${id}" class="${id === activeDay ? "selected" : ""}">Day ${i + 1}<small>${date.date.slice(5)}${date.label ? " · " + esc(date.label) : ""}</small></button>`;
      })
      .join(
        "",
      )}</div><div class="toolbar"><label class="inline-field">Day starts<input id="day-start" type="time" value="${hhmm(d.startMinute)}"></label><div class="actions"><button class="primary" data-action="add">Add stop</button><button data-action="fit-stop">Can I fit this stop?</button>${nowMode.controls(d)}${phonePlan.controls(d)}</div></div>${calendar.daySection(d)}${transitTools.backupSection(d)}<div id="day-planning">${dayPlanningHTML(rows, d)}</div>${warnings.length ? `<ul class="warning-list">${warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}<section class="list-pane" aria-label="Day itinerary">${rows.map((row, i) => travelHTML(row, d) + visitHTML(row, d, i)).join("") || '<div class="empty"><h2>A day to make your own</h2><p>Add a place from the award maps, a saved spot or your own notes.</p><button data-action="guide-first-stop">Add the first stop</button></div>'}${
      t.unassignedStopIds.length
        ? `<div class="section-divider" id="unassigned-list"><h2>Unassigned visits</h2><p>Choose a day for these visits when you are ready.</p>${t.unassignedStopIds
            .map((id) => {
              const st = state.stops.find((x) => x.id === id);
              return `<p>${esc(M.name(M.visitPlace(st)))} <button data-action="move" data-id="${id}">Move to day</button></p>`;
            })
            .join("")}</div>`
        : ""
    }<details><summary>Planning assumptions and warnings</summary><p>Unverified travel uses rough estimates. Walk: 4 km/h × 1.25 detour. Drive: 35 km/h × 1.35 + 10 minutes. Train: 45 km/h × 1.3 + 20 minutes. Estimates round up to whole minutes. Verify intercity travel and access.</p><button data-action="thresholds">Edit this trip’s warning thresholds</button><p>Unknown travel leaves the arrival time open. A later recorded start can resume the timeline. Check venue operation before travel.</p></details><p class="map-note">Map lines show the order of stops. Gaps remain where a stop has no location.</p></section>`;
  wireContext();
  cityAreas.wire();
  $("day-start").onchange = async (e) => {
    try {
      const n = timeMinute(e.target.value);
      await commit((s) => (s.days.find((x) => x.id === d.id).startMinute = n));
    } catch (err) {
      toast(err.message);
    }
  };
  wireDrag();
}
function travelHTML(row, d) {
  const seg = row.segment;
  if (!seg) return "";
  const source = seg.routeCheck && !row.missed ? routeNames[seg.routeCheck.provider]
    : seg.manualMinutes !== null && !row.missed ? "Manual" : "Planning estimate";
  const stale =
    !seg.routeCheck && seg.manualMinutes !== null &&
    seg.overrideFingerprint !== seg.coordinateFingerprint;
  const from = M.visitDestination(state.stops.find(stop => stop.id === seg.fromStopId));
  const to = M.visitDestination(row.stop);
  const airportCheck = !seg.routeCheck && airportTimetableCheck(from, to);
  const timetableNeedsCheck = (seg.mode === "train" || airportCheck) && (!seg.routeCheck || row.missed);
  const checkLink = timetableNeedsCheck
    ? `<a href="${esc(jorudanForPlaces(from, to, plannedTiming(d.date, row.routeDeparture)))}" target="_blank" rel="noopener">Check in Jorudan</a>`
    : "";
  return `<div class="travel" data-leg-to="${esc(seg.toStopId)}"><div class="actions"><select aria-label="Travel mode" data-mode="${seg.toStopId}">${["walk", "train", "drive"].map((m) => `<option ${m === seg.mode ? "selected" : ""}>${m}</option>`).join("")}</select><strong>${row.travel === null ? "Travel time unknown" : row.travel + " min"}</strong><span>${source}</span>${row.routeWait ? `<span>Wait ${row.routeWait} min before departure</span>` : ""}</div>${row.missed ? '<p class="danger">Checked departure or place changed. Review the route.</p>' : ""}${stale ? '<p class="danger">Location changed — review this manual time.</p>' : ""}<div class="actions"><button data-action="travel" data-id="${seg.toStopId}">Set minutes</button>${seg.manualMinutes !== null ? `<button data-action="reset-travel" data-id="${seg.toStopId}">Reset to estimate</button>` : ""}<button data-action="directions" data-id="${seg.toStopId}">Directions</button>${checkLink}${airportCheck ? ` · <a href="${esc(airportCheck)}" target="_blank" rel="noopener">Confirm airport terminal and timetable</a>` : ""}</div>${row.missed ? "" : publicRouteHTML(seg.routeCheck)}${transitTools.legSection(row, d)}${japanDepth.legSection(seg, d)}</div>`;
}
function sourceAccessHTML(p, version) {
  if (p.key.startsWith("shopping:paseos:")) {
    const branch = p.links.find(link => link.kind === "official" &&
      M.safeURL(link.url) && new URL(link.url).hostname === "www.paseos.co.jp");
    return `<p class="source-access"><a href="${esc(branch?.url || "https://www.paseos.co.jp/shop/")}" target="_blank" rel="noopener">Official PASEOS ${branch ? "branch" : "directory"}</a></p>`;
  }
  if (!isOSM(p)) {
    const source = [aichiPdf, noctySource, ...generation26Citations, formerGuCitation].find(item => p.key === item.key &&
      p.provenance.some(entry => entry.field === item.field && entry.url === item.url &&
        (item.observedAt ? entry.observedAt === item.observedAt : entry.note?.startsWith(item.label))));
    if (!source) return "";
    const details = [
      source.printedPage ? "Printed page " + source.printedPage : "",
      source.section, source.documentDate,
      source.documentMonth === "2026-03" ? "March 2026 tenant reference" : "",
      source.attribution,
    ].filter(Boolean);
    return `<p class="source-access"><a href="${esc(source.href || source.url)}" target="_blank" rel="noopener">${esc(source.label)}</a> · opens in a new tab${details.length ? " · " + esc(details.join(" · ")) : ""}</p>`;
  }
  const offer = version
    ? { ...state.dataLicenses, ...sourceLicenseTexts }[
        "shopping:osm-" + version + "-SOURCE-DOWNLOAD.txt"
      ]
    : null;
  const url = offer?.match(
    /Complete selected derivative: (https?:\/\/\S+)/,
  )?.[1];
  return `<p class="source-access attribution" data-source-version="${esc(version || "unknown")}">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>${url && M.safeURL(url) ? ` · <a class="source-offer" href="${esc(url)}" target="_blank" rel="noopener">This version’s complete derivative</a>` : " · Exact historical source offer is unavailable; original snapshot retained."}${version ? ` <button data-action="export-osm-version" data-id="${esc(version)}">Source & notices for this version</button>` : ""}</p>`;
}
function visitHoursHTML(place, date, row, unverified = "Check hours") {
  const notice = M.visitHoursNotice(place, date, row);
  const text = notice === "Check hours" ? unverified : notice;
  if (!text) return "";
  return `<small class="visit-hours ${notice === "Check hours" ? "muted" : "visit-hours-warning"}">${esc(text)}</small>`;
}
function hoursCheckSummary(check, date) {
  if (!check) return "";
  if (check.date !== date)
    return `<small class="visit-hours muted">Previous hours check was for ${esc(check.date)}.</small>`;
  const summary = check.intervals === null ? "Hours still unknown" :
    check.intervals.length === 0 ? "Closed" : formatIntervals(check.intervals);
  const source = check.sourceUrl
    ? ` · <a href="${esc(check.sourceUrl)}" target="_blank" rel="noopener noreferrer">Hours source</a>` : "";
  return `<small class="visit-hours muted">${esc(summary)} · Checked ${esc(check.checkedAt)} for ${esc(date)}${source}</small>`;
}
function visitHTML(row, d, i) {
  const st = row.stop,
    p = M.visitPlace(st),
    current = allPlaces().find((x) => x.key === p.key),
    missing = !p.key.startsWith("manual:") && !current;
  return `<article class="visit ${selected === st.id ? "selected" : ""}" data-stop="${st.id}"><div class="visit-head"><span class="visit-number">${i + 1}</span><div class="visit-title"><h3><button class="name-button" data-action="edit-stop" data-id="${st.id}" lang="ja">${esc(M.name(p))}</button></h3><div class="time">${row.visitStart === null ? "Time unknown" : M.timeLabel(d.date, row.visitStart) + " – " + M.timeLabel(d.date, row.departure) + (row.arrival === null ? " · Travel unverified" : "")}</div><small>${st.cityArea ? esc(st.cityArea) + " · " : ""}${st.durationMinutes} min visit${st.planLocked ? " · Position locked for auto-plan" : ""}${st.fixedStartMinute !== undefined ? " · Booking " + hhmm(st.fixedStartMinute) : ""}${row.arrival !== null && row.visitStart > row.arrival ? " · Arrive " + M.timeLabel(d.date, row.arrival) : ""}</small>${visitHoursHTML(p, d.date, row, st.hoursCheck?.date === d.date ? "" : "Hours unverified")}${hoursCheckSummary(st.hoursCheck, d.date)}</div><button class="drag-handle" aria-label="Drag visit ${i + 1} to reorder" data-drag="${st.id}">⠿</button></div><p>${isOSM(p) ? "Address reference (may be partial): " : ""}${esc(p.address.ja || "Japanese address not supplied")}</p><div><span class="badge ${M.located(p) && p.location.confidence === "high" ? "" : "warn"}">${M.located(p) ? p.location.confidence + " confidence pin" : "Location unknown · list only"}</span><span class="badge">${esc(p.operatingStatus.value === "unknown" ? "Operating status unverified" : p.operatingStatus.value)}</span>${missing ? '<span class="badge warn">Not in current source</span>' : ""}</div>${p.operatingStatus.note ? `<p class="notice">${esc(p.operatingStatus.note)}</p>` : ""}${st.notes ? `<p>${esc(st.notes)}</p>` : ""}${foodNotice(p, current)}${entranceSummary(st)}${localPlanning.visitSection(st)}${japanDepth.visitSection(st,p)}${sourceAccessHTML(p, visitVersion(state, st))}<div class="actions"><button data-action="spending-expense" data-id="${esc(st.id)}">Add expense</button>${together.visitTools(st)}<button data-action="check-visit-hours" data-id="${st.id}">Check hours</button><button data-action="edit-entrance" data-id="${st.id}">${st.entrance ? "Review entrance" : "Confirm entrance"}</button><button data-action="japanese-address" data-id="${st.id}">Japanese address</button><button data-action="up" data-id="${st.id}" ${i === 0 ? "disabled" : ""}>Move up</button><button data-action="down" data-id="${st.id}" ${i === d.stopIds.length - 1 ? "disabled" : ""}>Move down</button><button data-action="move" data-id="${st.id}">Move to day</button><button data-action="save-visit" data-id="${st.id}">Save to Spots</button><button data-action="show-stop" data-id="${st.id}">Show pin</button><button data-action="remove-stop" data-id="${st.id}">Remove</button></div></article>`;
}
function wireContext() {
  $("trip-select")?.addEventListener("change", (e) => {
    useDayNavigation();
    activeTrip = e.target.value;
    activeDay = trip().dayIds[0];
    render();
  });
  document.querySelectorAll("[data-mode]").forEach(
    (el) =>
      (el.onchange = () =>
        commit((s) =>
          M.setMode(
            s,
            s.segments.find((x) => x.toStopId === el.dataset.mode),
            el.value,
          ),
        )),
  );
}
function wireDrag() {
  let drag = null;
  document.querySelectorAll("[data-drag]").forEach((el) => {
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      drag = { id: el.dataset.drag, pointer: e.pointerId, target: null };
      el.setPointerCapture(e.pointerId);
      el.closest(".visit").classList.add("dragging");
    };
    el.onpointermove = (e) => {
      if (!drag) return;
      document
        .querySelectorAll(".drop-target")
        .forEach((x) => x.classList.remove("drop-target"));
      const target = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest("[data-stop]");
      if (target) {
        drag.target = target.dataset.stop;
        target.classList.add("drop-target");
      }
      if (e.clientY > innerHeight - 100) window.scrollBy(0, 12);
      if (e.clientY < 100) window.scrollBy(0, -12);
    };
    el.onpointerup = async () => {
      if (!drag) return;
      const info = drag;
      drag = null;
      document
        .querySelectorAll(".dragging,.drop-target")
        .forEach((x) => x.classList.remove("dragging", "drop-target"));
      if (info.target && info.target !== info.id) {
        const index = day().stopIds.indexOf(info.target);
        if (await commit((s) => M.moveStop(s, info.id, activeDay, index)))
          toast("Visit moved to position " + (index + 1));
      }
    };
    el.onpointercancel = () => {
      drag = null;
      document
        .querySelectorAll(".dragging,.drop-target")
        .forEach((x) => x.classList.remove("dragging", "drop-target"));
    };
  });
}
function moveDialog(stopId) {
  const st = state.stops.find((x) => x.id === stopId),
    t = state.trips.find((t) => t.id === st.tripId);
  modal(
    "Move visit",
    `<form><label>Destination day<select name="day">${t.dayIds.map((id) => `<option value="${id}">${dayOption(id)}</option>`).join("")}<option value="">Unassigned</option></select></label><p>Moves this visit to the end of the selected day. Notes and duration stay with it.</p>${footer("Move visit")}</form>`,
    () =>
      setupForm(async (f) => {
        const id = val(f, "day");
        if (
          await commit((s) =>
            M.moveStop(
              s,
              stopId,
              id,
              s.days.find((d) => d.id === id)?.stopIds.length || 0,
            ),
          )
        )
          close();
      }),
  );
}
function travelDialog(toId) {
  const seg = state.segments.find((x) => x.toStopId === toId);
  modal(
    "Travel time",
    `<form><p>Enter your checked planning time. This overrides the estimate only for this pair of visits and mode.</p><label>Minutes<input type="number" name="minutes" min="0" max="10080" step="1" required value="${seg.manualMinutes ?? seg.estimatedMinutes ?? ""}"></label><p class="muted">Estimate: ${seg.estimatedMinutes === null ? "unknown" : seg.estimatedMinutes + " minutes"}. Zero means an explicit zero-minute journey.</p>${footer("Save travel time")}</form>`,
    () =>
      setupForm(async (f) => {
        const n = int(f, "minutes");
        if (
          await commit((s) => {
            const x = s.segments.find((x) => x.toStopId === toId);
            x.manualMinutes = n;
            x.overrideFingerprint = x.coordinateFingerprint;
            delete x.routeCheck;
          })
        )
          close();
      }),
  );
}
function navigationDialog(toId) {
  const seg = state.segments.find((x) => x.toStopId === toId),
    from = state.stops.find((x) => x.id === seg.fromStopId),
    to = state.stops.find((x) => x.id === toId),
    d = state.days.find((d) => d.stopIds.includes(toId)),
    rows = M.schedule(state, d),
    destination = rows.find((x) => x.stop.id === to.id),
    url = M.directions(M.visitDestination(from), M.visitDestination(to), seg.mode),
    time = M.timeLabel(d.date, destination.routeDeparture),
    timing = plannedTiming(d.date, destination.routeDeparture),
    start = M.visitDestination(from), finish = M.visitDestination(to);
  modal(
    "Check the journey",
    `<p>Google Maps opens ${seg.mode === "train" ? "transit (which may include buses)" : esc(seg.mode)} directions. Confirm the actual route and date there.</p><p>Planned departure: <strong>${d.date} ${esc(time)} Japan time</strong></p><div class="actions"><a class="button primary" href="${esc(url)}" target="_blank" rel="noopener">Open Google Maps</a>${seg.mode === "train" ? `<a class="button" href="${esc(jorudanForPlaces(start, finish, timing))}" target="_blank" rel="noopener">Jorudan station search</a>` : ""}<button id="planner-directions">${seg.mode === "train" ? "Train search in Planner" : "Directions in Planner"}</button><button id="copy-time">Copy Japan date/time</button></div>${seg.routeCheck && destination.missed ? '<p class="notice">The checked route needs review after a timing or location change.</p>' : ""}${seg.routeCheck && !destination.missed ? `<p>${routeNames[seg.routeCheck.provider]} · ${seg.routeCheck.minutes} min${seg.routeCheck.provider === "jorudan" ? ` station-to-station + ${seg.routeCheck.access} min to the station + ${seg.routeCheck.egress} min to the visit` : ""}</p>` : ""}<p class="muted">Set dates and times in Google Maps. Estimates do not establish winter feasibility or train availability.</p>`,
    () => {
      $("copy-time").onclick = () => copy(`${d.date} ${time} Asia/Tokyo`);
      $("planner-directions").onclick = () => {
        close();
        plannerDirections({from:start, to:finish, mode:seg.mode, timing});
      };
    },
  );
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    modal(
      "Copy this text",
      `<textarea readonly id="copy-text">${esc(text)}</textarea>`,
      () => {
        $("copy-text").select();
      },
    );
  }
}
function addDialog() {
  if (!day()) {
    toast("Create or choose a trip first.");
    navigate("trips");
    return;
  }
  modal(
    "Add a stop",
    `<div class="actions"><button id="add-discover" class="primary">From Discover</button><button id="add-saved">From Saved Spots</button><button id="add-manual">Manual entry / link</button><button id="add-search">Search for a place</button><button id="add-pin">Drop a map pin</button>${tramTools.available() ? '<button id="add-tram">Hakodate tram stop</button>' : ""}</div><p class="muted">Manual entries and saved places work offline. Unknown locations can be scheduled as list-only stops.</p>`,
    () => {
      $("add-discover").onclick = () => {
        close();
        navigate("discover");
      };
      $("add-saved").onclick = () => {
        close();
        navigate("spots");
      };
      $("add-manual").onclick = () => editor();
      if ($("add-tram")) $("add-tram").onclick = () => tramTools.chooseVisit(addTramVisit, day().stopIds.length > 0);
      $("add-search").onclick = () => searchDialog("stop");
      $("add-pin").onclick = () => {
        close();
        collapsedPanels.add(screen);
        syncPanel();
        dropAction = "stop";
        toast("Tap a location on the map.");
      };
    },
  );
}
async function addTramVisit(place, transit) {
  const target = day()?.id;
  if (!target) return;
  if (await commit(next => {
    const d = next.days.find(item => item.id === target);
    const previous = d.stopIds.at(-1);
    const stop = M.addStop(next, d, place);
    stop.durationMinutes = 0;
    if (previous && transit) {
      const leg = next.segments.find(item => item.fromStopId === previous && item.toStopId === stop.id);
      M.setMode(next, leg, "train");
    }
  })) close();
}
function recordedFoodStatus(p) {
  if (p?.key.startsWith("tabelog:") && ["closed", "relocated"].includes(p.operatingStatus.value))
    return p.operatingStatus.value;
  return "";
}

function foodNotice(p, current) {
  if (!p.key.startsWith("tabelog:")) return "";
  current ??= feeds.tabelog?.places.find(item => item.key === p.key);
  const status = recordedFoodStatus(current) || recordedFoodStatus(p);
  if (status === "closed")
    return '<p class="notice food-status">Recorded closed. Check the branch’s current status before planning a visit.</p>';
  if (status === "relocated")
    return '<p class="notice food-status">Recorded relocated. The map pin may show the former location. Verify the current address before visiting.</p>';
  return "";
}
function entranceSummary(stop) {
  const entrance = stop.entrance;
  if (!entrance) return "";
  const destination = new URLSearchParams({ api: "1", destination: entrance.lat + "," + entrance.lng });
  const source = entrance.sourceUrl
    ? ` · <a href="${esc(entrance.sourceUrl)}" target="_blank" rel="noopener noreferrer">Entrance source</a>` : "";
  return `<div class="notice visit-entrance"><strong>Confirmed entrance</strong>
    <div>${entrance.lat}, ${entrance.lng} · Checked ${esc(entrance.checkedAt)}${source}</div>
    ${entrance.note ? `<div>${esc(entrance.note)}</div>` : ""}
    <a href="https://www.google.com/maps/dir/?${esc(destination.toString())}" target="_blank" rel="noopener noreferrer">Entrance directions</a></div>`;
}

function editEntrance(stopId, draft) {
  const stop = state.stops.find(item => item.id === stopId);
  if (!stop) return;
  const place = M.visitPlace(stop);
  const saved = stop.entrance;
  const initial = draft || {
    position: saved ? saved.lat + "," + saved.lng : "",
    note: saved?.note || "",
    sourceUrl: saved?.sourceUrl || "",
    checkedAt: saved?.checkedAt || new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10),
  };
  const finish = () => {
    close();
    document.querySelector(`[data-action="edit-entrance"][data-id="${stopId}"]`)?.focus({ preventScroll: true });
  };
  modal(saved ? "Review entrance" : "Confirm entrance",
    `<form><p><strong>${esc(M.name(place))}</strong></p>${foodNotice(place)}
    <p class="muted">${M.located(place) ? `Place pin ${place.location.lat}, ${place.location.lng}.` : "The place has no pin yet."} Directions for this visit use the entrance you confirm.</p>
    <label>Entrance coordinates<input name="position" required placeholder="35.6812,139.7671" value="${esc(initial.position)}"></label>
    <button type="button" id="pick-entrance" ${map ? "" : "disabled"}>Choose on map</button>
    <label>Gate or floor (optional)<input name="note" maxlength="500" value="${esc(initial.note)}"></label>
    <label>Entrance source URL (optional)<input type="url" name="source" value="${esc(initial.sourceUrl)}"></label>
    <label>Confirmation date<input type="date" name="checked" required value="${esc(initial.checkedAt)}"></label>
    ${saved ? '<button type="button" id="clear-entrance">Clear entrance</button>' : ""}
    ${footer("Save entrance")}</form>`, () => {
      const read = form => ({ position: val(form, "position"), note: val(form, "note"),
        sourceUrl: val(form, "source"), checkedAt: val(form, "checked") });
      $("pick-entrance").onclick = () => {
        const form = $("dialog-body").querySelector("form");
        const values = read(new FormData(form));
        close();
        dropAction = { kind: "entrance", stopId, draft: values };
        inspectorShown = false;
        renderPlaceInspector();
        $("entrance-picker").querySelector("button").focus();
      };
      if (saved) $("clear-entrance").onclick = async () => {
        if (await commit(next => { delete next.stops.find(item => item.id === stopId).entrance; })) finish();
      };
      setupForm(async form => {
        const { position, ...values } = read(form);
        const point = M.parseCoordinates(position);
        if (!point) throw Error("Enter a latitude and longitude separated by a comma, or choose a map point.");
        const entrance = { ...point, ...values, sourceUrl: values.sourceUrl || null };
        if (!validEntrance(entrance)) throw Error("Enter a valid date and an optional HTTP(S) source URL.");
        if (await commit(next => { next.stops.find(item => item.id === stopId).entrance = entrance; })) finish();
      });
    },
  );
}
function finishEntrancePick(point = null) {
  const pick = dropAction;
  if (pick?.kind !== "entrance") return;
  dropAction = null;
  syncPanel();
  editEntrance(pick.stopId, point ? { ...pick.draft, position: point.lat + "," + point.lng } : pick.draft);
}
function dayOption(id) {
  const target = state.days.find(d => d.id === id);
  return esc(target.date + (target.label ? " · " + target.label : ""));
}
async function addPlace(p) {
  if (!state.trips.length) {
    toast("Create a trip before adding a visit.");
    navigate("trips");
    return;
  }
  modal(
    "Add to day",
    `<form><p lang="ja">${esc(M.name(p))}</p>${foodNotice(p)}<label>Trip and day<select name="destination">${state.trips.map((t) => `<optgroup label="${esc(t.name)}">${t.dayIds.map((id) => `<option value="${id}" ${id === activeDay ? "selected" : ""}>${dayOption(id)}</option>`).join("")}</optgroup>`).join("")}</select></label><p>A new visit has its own notes and duration, even if you already scheduled this place.</p>${footer("Add visit")}</form>`,
    () =>
      setupForm(async (f) => {
        const target = val(f, "destination");
        if (
          await commit((s) => {
            const d = s.days.find((d) => d.id === target);
            const added = M.addStop(s, d, p, sourceVersion(p));
            // Keep each visit's chosen branch snapshot even after a later reel correction.
            if (reelsPanel.findPlace(p.key)) {
              const local = s.places.find(place => place.id === added.placeId);
              added.placeSnapshot = { ...M.clone(p), ...M.clone(local.overrides) };
            }
            activeTrip = d.tripId;
            activeDay = d.id;
          })
        ) {
          close();
          toast("Added to " + day().date);
        }
      }),
  );
}
function formatIntervals(intervals) {
  if (intervals === null) return "unknown";
  if (!intervals.length) return "closed";
  return intervals.map(({ startMinute, endMinute }) =>
    hhmm(startMinute) + "-" + hhmm(endMinute % 1440) + (endMinute >= 1440 ? "+1" : ""),
  ).join(", ");
}
function hoursFields(hours) {
  const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const fmt = formatIntervals;
  return `<details><summary>Structured opening hours (optional)</summary><p>Enter intervals such as 11:00-14:00, 18:00-02:00+1. Use “closed” or “unknown”. Add the checked date to enable specific visit warnings. Add date exceptions for holiday hours or use “unknown” when they are unconfirmed.</p><label class="check"><input type="checkbox" name="useHours" ${hours ? "checked" : ""}>Use structured hours</label>${days.map((k) => `<div class="hours-row"><label for="hours-${k}">${k[0].toUpperCase() + k.slice(1)}</label><input id="hours-${k}" name="hours-${k}" value="${esc(fmt(hours?.weekly[k] ?? null))}"></div>`).join("")}<label>Date exceptions<textarea name="exceptions" placeholder="2027-01-12 = closed">${esc(
    Object.entries(hours?.exceptions || {})
      .map(([date, v]) => date + " = " + fmt(v))
      .join("\n"),
  )}</textarea></label><p class="muted">One date per line. A date exception replaces weekly hours and overnight hours carried into that date.</p><label>Checked date (optional)<input type="date" name="hoursChecked" value="${hours?.checkedAt || ""}"></label><label>Hours source URL (optional)<input name="hoursSource" type="url" value="${esc(hours?.sourceUrl || "")}"></label></details>`;
}
function parseIntervals(text) {
  text = text.trim().toLowerCase();
  if (!text || text === "unknown") return null;
  if (text === "closed") return [];
  return text
    .split(",")
    .map((s) => {
      const m = s.trim().match(/^(\d\d:\d\d)-(\d\d:\d\d)(\+1)?$/);
      if (!m)
        throw Error("Use opening intervals like 11:00-14:00 or 18:00-02:00+1.");
      return {
        startMinute: timeMinute(m[1]),
        endMinute: timeMinute(m[2]) + (m[3] ? 1440 : 0),
      };
    })
    .sort((a, b) => a.startMinute - b.startMinute);
}
function checkVisitHours(stopId) {
  const scheduled = day();
  if (!scheduled?.stopIds.includes(stopId)) return;
  const stop = state.stops.find(item => item.id === stopId);
  const place = M.visitPlace(stop);
  const date = scheduled.date;
  const saved = stop.hoursCheck?.date === date ? stop.hoursCheck : null;
  const rule = saved ? saved.intervals : M.hoursOnDate(place.hours, date);
  const query = [M.name(place), place.address.ja || place.address.en || place.address.city]
    .filter(Boolean).join(" ");
  const sourceUrl = saved ? saved.sourceUrl : place.hours?.sourceUrl;
  modal("Check hours",
    `<form><p><strong>${esc(M.name(place))}</strong><br><time datetime="${esc(date)}">${esc(date)}</time> · Japan time</p>
    <p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(query)}" target="_blank" rel="noopener noreferrer">Look up on Google Maps (opens in a new tab)</a></p>
    <label>Hours on this date<input name="visit-hours" required spellcheck="false" value="${esc(formatIntervals(rule))}" aria-describedby="visit-hours-help"></label>
    <p class="muted" id="visit-hours-help">Use <strong>unknown</strong>, <strong>closed</strong>, or times such as 11:00-14:00, 18:00-21:00. Add +1 to an overnight closing time, as in 18:00-02:00+1.</p>
    <label>Hours source URL (optional)<input type="url" name="hours-source" value="${esc(sourceUrl || "")}"></label>
    ${["closed", "relocated"].includes(place.operatingStatus.value) ? '<p class="notice">This place has a recorded closure or relocation. Review its operating status separately.</p>' : ""}
    <p class="muted">Saves a check for this visit and date. It is used in timing warnings and Auto-plan.</p>
    ${footer("Save hours")}</form>`,
    () => setupForm(async form => {
      const hoursCheck = {
        date,
        intervals: parseIntervals(val(form, "visit-hours")),
        checkedAt: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10),
        sourceUrl: val(form, "hours-source") || null,
      };
      if (!validHoursCheck(hoursCheck))
        throw Error("Use non-overlapping intervals with a closing time after opening, and a valid HTTP(S) source URL.");
      if (await commit(next => {
        const targetDay = next.days.find(item => item.id === scheduled.id);
        if (targetDay?.date !== date || !targetDay.stopIds.includes(stopId))
          throw Error("The scheduled date changed. Reopen Check hours for the new date.");
        next.stops.find(item => item.id === stopId).hoursCheck = hoursCheck;
      })) {
        close();
        document.querySelector(`[data-action="check-visit-hours"][data-id="${stopId}"]`)?.focus({ preventScroll: true });
      }
    }),
  );
}
function readHours(f) {
  if (!f.has("useHours")) return null;
  const weekly = Object.fromEntries(
      ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((k) => [
        k,
        parseIntervals(val(f, "hours-" + k)),
      ]),
    ),
    exceptions = {};
  for (const line of val(f, "exceptions")
    .split("\n")
    .filter((x) => x.trim())) {
    const m = line.match(/^\s*(\d{4}-\d\d-\d\d)\s*=\s*(.+)$/);
    if (!m)
      throw Error("Date exceptions use YYYY-MM-DD = closed (or intervals).");
    if (Object.hasOwn(exceptions, m[1]))
      throw Error("Duplicate exception date.");
    exceptions[m[1]] = parseIntervals(m[2]);
  }
  const h = {
    schemaVersion: 1,
    timeZone: "Asia/Tokyo",
    weekly,
    exceptions,
    checkedAt: val(f, "hoursChecked") || null,
    sourceUrl: val(f, "hoursSource") || null,
  };
  if (!validHours(h))
    throw Error(
      "Check hours: valid dates, non-overlapping intervals and end later than start are required.",
    );
  return h;
}
function editor({
  stopId = null,
  placeId = null,
  initial = null,
  resetPlace = false,
} = {}) {
  const st = state.stops.find((x) => x.id === stopId),
    lp = state.places.find((x) => x.id === placeId),
    p = st
      ? resetPlace
        ? st.placeSnapshot
        : M.visitPlace(st)
      : lp
        ? resetPlace
          ? lp.snapshot
          : M.effective(lp)
        : initial || M.manualPlace();
  modal(
    st ? "Edit this visit" : lp ? "Edit saved place" : "New manual place",
    `<form><p class="muted">${st ? "Edits apply only to this visit." : lp ? "Scheduled visits keep their own snapshots." : "No location is required. Names and translations remain as you enter them."}</p><label>Japanese name<input name="ja" value="${esc(p.names.ja)}"></label><div class="grid2"><label>English name (optional)<input name="en" value="${esc(p.names.en)}"></label><label>Romaji (optional)<input name="romaji" value="${esc(p.names.romaji)}"></label></div><label>Japanese address<textarea name="address">${esc(p.address.ja)}</textarea></label><label>Category<input name="category" value="${esc(p.category)}"></label><div class="grid2"><label>Latitude<input name="lat" type="number" step="any" min="-90" max="90" value="${p.location.lat ?? ""}"></label><label>Longitude<input name="lng" type="number" step="any" min="-180" max="180" value="${p.location.lng ?? ""}"></label></div><label>Paste coordinates or Google Maps link<input id="paste-location" placeholder="35.68,139.76 or full Google Maps URL"></label><button type="button" id="parse-location">Preview pasted location</button><p id="parse-result" class="muted"></p><label>Extra link (optional)<input type="url" name="extraLink" id="extra-link" placeholder="https://…"></label><label>Opening-hours text<textarea name="hoursText">${esc(p.hoursText)}</textarea></label>${hoursFields(p.hours)}${st || !lp ? `<div class="grid2"><label>Visit duration (minutes)<input type="number" min="0" max="10080" step="1" name="duration" value="${st?.durationMinutes ?? 60}"></label><label>Operating status<select name="status">${["unknown", "active", "closed", "relocated", "renamed"].map((v) => `<option ${p.operatingStatus.value === v ? "selected" : ""}>${v}</option>`).join("")}</select></label></div><label>Visit notes<textarea name="notes">${esc(st?.notes || "")}</textarea></label>${st ? `<details ${st.planLocked || st.fixedStartMinute !== undefined ? "open" : ""}><summary>Planning constraints</summary>
      <label>Booking time (Japan)<input type="time" name="booking" value="${st.fixedStartMinute === undefined ? "" : hhmm(st.fixedStartMinute)}"></label>
      <label class="check"><input type="checkbox" name="planLocked" ${st.planLocked ? "checked" : ""}>Lock position for auto-plan</label></details>` : ""}` : `<label>Operating status<select name="status">${["unknown", "active", "closed", "relocated", "renamed"].map((v) => `<option ${p.operatingStatus.value === v ? "selected" : ""}>${v}</option>`).join("")}</select></label>`}${st || lp ? '<button type="button" id="reset-fields">Reset place fields to saved snapshot</button>' : ""}<details><summary>Source and location notes</summary><p>${esc(p.reviewNotes.join(" · ") || "No additional source notes.")}</p>${p.provenance.map((e) => `<p>${esc(e.field)}: ${esc(e.note || e.sourceKind)}</p>`).join("")}<p>Coordinate confidence does not verify an entrance or operating status.</p></details>${footer(st || lp ? "Save changes" : "Add to selected day")}</form>`,
    () => {
      let reset = false;
      $("reset-fields")?.addEventListener("click", () => {
        editor({ stopId, placeId, resetPlace: true });
        toast("Snapshot fields restored in the editor. Save to apply.");
      });
      $("parse-location").onclick = () => {
        const raw = $("paste-location").value,
          point = M.parseCoordinates(raw) || M.parseMapURL(raw);
        if (point) {
          $("parse-result").innerHTML =
            `Coordinates: ${point.lat}, ${point.lng}. <button type="button" id="accept-point">Use these coordinates</button>`;
          $("accept-point").onclick = () => {
            const form = $("dialog-body").querySelector("form");
            form.elements.lat.value = point.lat;
            form.elements.lng.value = point.lng;
            $("parse-result").textContent =
              "Coordinates added. Confirm this is the intended place.";
          };
        } else if (M.safeURL(raw)) {
          $("extra-link").value = raw;
          $("parse-result").textContent =
            "Link retained. This format does not identify unambiguous place coordinates. Enter the address or pin manually.";
        } else
          $("parse-result").textContent =
            "Enter a valid coordinate pair or HTTP(S) link.";
      };
      setupForm(async (f) => {
        const lat = val(f, "lat"),
          lng = val(f, "lng");
        if (!!lat !== !!lng)
          throw Error("Enter both coordinates or leave both blank.");
        if (
          lat &&
          (!Number.isFinite(+lat) ||
            !Number.isFinite(+lng) ||
            Math.abs(+lat) > 90 ||
            Math.abs(+lng) > 180)
        )
          throw Error("Coordinates are out of range.");
        const updated = M.clone(p);
        updated.names = {
          ...p.names,
          ja: val(f, "ja") || null,
          en: val(f, "en") || null,
          romaji: val(f, "romaji") || null,
        };
        updated.address = { ...p.address, ja: val(f, "address") || null };
        updated.category = val(f, "category") || null;
        const changed =
          (lat === "" ? null : +lat) !== p.location.lat ||
          (lng === "" ? null : +lng) !== p.location.lng;
        if (changed)
          updated.location = {
            lat: lat === "" ? null : +lat,
            lng: lng === "" ? null : +lng,
            availability: lat ? "located" : "unknown",
            confidence: "unknown",
            method: "manual",
            provenance: [],
            verifiedAt: null,
          };
        updated.hoursText = val(f, "hoursText") || null;
        updated.hours = readHours(f);
        updated.operatingStatus = {
          ...p.operatingStatus,
          value: val(f, "status"),
        };
        const extra = val(f, "extraLink");
        if (extra) {
          if (!M.safeURL(extra))
            throw Error(
              "Use a safe HTTP(S) link without embedded credentials.",
            );
          updated.links.push({
            kind: "other",
            label: "Saved link",
            url: extra,
          });
        }
        const duration = lp ? null : int(f, "duration");
        const baseline = st?.placeSnapshot || lp?.snapshot || p;
        const overrides = Object.fromEntries(
          [
            "names",
            "address",
            "category",
            "location",
            "operatingStatus",
            "hoursText",
            "hours",
            "links",
            "reviewNotes",
          ]
            .filter(
              (k) => JSON.stringify(updated[k]) !== JSON.stringify(baseline[k]),
            )
            .map((k) => [k, updated[k]]),
        );
        if (
          await commit((s) => {
            if (st) {
              const target = s.stops.find((x) => x.id === st.id);
              target.placeOverrides = overrides;
              target.durationMinutes = duration;
              target.notes = val(f, "notes");
              const booking = val(f, "booking");
              if (booking) target.fixedStartMinute = timeMinute(booking);
              else delete target.fixedStartMinute;
              if (f.has("planLocked")) target.planLocked = true;
              else delete target.planLocked;
            } else if (lp) {
              const target = s.places.find((x) => x.id === lp.id);
              target.overrides = overrides;
              target.updatedAt = M.now();
            } else {
              const target = s.days.find((d) => d.id === activeDay);
              if (!target)
                throw Error("Choose a day before adding this place.");
              const added = M.addStop(s, target, updated);
              added.durationMinutes = duration;
              added.notes = val(f, "notes");
            }
          })
        )
          close();
      });
    },
  );
}
function origins() {
  if (discover.originMode === "custom")
    return discover.origin ? [discover.origin] : [];
  const ids =
    discover.originMode === "trip"
      ? state.days
          .filter((d) => d.tripId === activeTrip)
          .flatMap((d) => d.stopIds)
      : day()?.stopIds || [];
  return ids
    .map((id) => M.visitPlace(state.stops.find((x) => x.id === id)))
    .filter(M.located)
    .map((p) => p.location);
}
function savedSearchAliases() {
  return new Map(state.places.filter(place => place.searchAliases?.length)
    .map(place => [place.snapshot.key, place.searchAliases]));
}
function matchDiscovery() {
  const searchAliasesByKey = savedSearchAliases();
  const romajiByKey = new Map(state.places
    .filter(place => place.overrides.names?.romaji)
    .map(place => [place.snapshot.key, place.overrides.names.romaji]));
  const scheduled = new Set(state.stops
    .filter(stop => stop.tripId === activeTrip)
    .map(stop => stop.placeSnapshot.key));
  sourceFilters[discover.source] = { ...discover };
  return combineLayers(
    feeds,
    visibleLayers,
    Object.fromEntries(
      Object.keys(feeds).map((ns) => [
        ns,
        {
          ...filterFor(feeds[ns].source.namespace),
          q: mapQuery, allowTypos: mapSearchTypos, addressAliases: mapAddressAliases,
          packageVisibility: shoppingPackages,
          layerChoice: visibleChoices[layerId(feeds[ns].source.namespace)],
          romajiByKey, searchAliasesByKey,
          includeClosed: filterFor(feeds[ns].source.namespace).includeClosed ?? false,
          radius: discover.radius,
          originMode: discover.originMode,
          includeScheduled: discover.includeScheduled,
        },
      ]),
    ),
    origins(),
    scheduled,
    state.flags,
    shoppingAliases,
  );
}
let discoverMatches = [];
function discoverHeader() {
  return `<div class="discover-heading"><h1>Maps &amp; shopping</h1></div>
    <nav class="discover-subtabs" aria-label="Map tools">
      <a class="button" id="discover-places-tab" href="#discover" ${discoverPane === "places" ? 'aria-current="page"' : ""}>Places</a>
      <a class="button" id="discover-directions-tab" href="#directions" ${discoverPane === "directions" ? 'aria-current="page"' : ""}>Directions</a>
    </nav>`;
}
function renderDiscover() {
  if (discoverPane === "directions") {
    const prior = $("discover-rail");
    const focused = prior?.contains(document.activeElement) ? document.activeElement.id : null;
    const scroll = prior?.querySelector("#directions-form") ? prior.scrollTop : 0;
    const matches = matchDiscovery();
    discoverMatches = matches.rows;
    sourceMatchCounts = matches.sourceCounts;
    choiceScrollObserver.disconnect();
    $("content").innerHTML = `<section class="discover-rail" id="discover-rail" aria-label="Map tools">
      ${discoverHeader()}<button type="button" class="directions-expand" id="directions-expand"
        data-action="expand-directions" aria-expanded="${directionsExpanded}"
        aria-controls="discover-directions">${directionsExpanded ? "Reduce Directions" : "Expand Directions"}</button>${directionsPanel.html()}</section>`;
    const rail = $("discover-rail");
    directionsPanel.wire(rail);
    if (focused) $(focused)?.focus({preventScroll:true});
    rail.scrollTop = scroll;
    return;
  }
  const feed = feeds[discover.source] || {
    source: {
      namespace: discover.source,
      attribution: "Shopping feed not loaded yet",
    },
    places: [],
    lists: [],
    generatedAt: "not loaded",
  };
  if (!feed) {
    $("content").innerHTML =
      "<h1>Source unavailable</h1><p>Your itinerary and manual entries still work. Reload online to try the bundled source again.</p>";
    return;
  }
  const years = [
      ...new Set(
        feed.source.namespace === "saunachelin"
          ? feed.places
              .flatMap((p) => p.awards.map((a) => String(a.year)))
              .filter((y) => y !== "null")
          : feed.lists.map((l) => String(l.year)),
      ),
    ]
      .sort()
      .reverse(),
    options = Object.fromEntries(choiceLayers.map(layer => [layer, choiceOptions(feeds, layer)])),
    prefs = [
      ...new Set(feed.places.map((p) => p.address.prefecture).filter(Boolean)),
    ].sort(),
    regions =
      discover.source === "tabelog"
        ? [...new Set(feed.lists.map((l) => l.region))]
        : Object.keys(M.regions);
  const combined = matchDiscovery();
  sourceMatchCounts = combined.sourceCounts;
  discoverMatches = combined.rows;
  const result = combined;
  const stationMatches = mapStations(mapQuery);
  const sourceLabel = { saunachelin: "Saunas", tabelog: "Food", shopping: "Shopping" }[discover.source];
  const railHTML = `
      <section class="discover-rail" id="discover-rail" aria-label="Map controls">
        ${discoverHeader()}
        <form class="map-search" id="map-search-form" role="search" aria-label="Search the map">
          <label class="discover-search" for="local-search">Search places on the map</label>
          <div class="map-search-field">
            <input id="local-search" type="text" enterkeyhint="search" autocomplete="off" maxlength="160"
              value="${esc(mapQuery)}" placeholder="Name, city, station or address">
            ${mapQuery ? '<button id="map-search-clear" type="button" aria-label="Clear map search">×</button>' : ""}
          </div>
          <div class="map-search-actions">
            <button id="map-search-online" type="button" ${googleMap?.active() ? 'class="primary"' : ""}>${googleMap?.active() ? "Find with Google Maps" : "Search online in Japan"}</button>
            <a id="map-search-google" class="button" href="${esc(googleMapSearch(mapQuery))}" target="_blank" rel="noopener">Open in Google Maps ↗</a>
            <label class="check"><input type="checkbox" id="map-search-typos" ${mapSearchTypos ? "checked" : ""}>Show possible spelling matches</label>
          </div>
          ${mapSearchLocation ? `<div class="map-search-location"><span id="map-search-pin-label" tabindex="-1">${esc(mapSearchLocation.label)}</span>
            <button type="button" id="map-search-unpin">Clear location pin</button>
            ${mapSearchLocation.source === "google" ? '<small class="google-attribution" translate="no">Google Maps</small>' : ""}
            ${mapSearchLocation.source === "photon" ? '<small>Photon · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></small>' : ""}
            ${mapSearchLocation.source === "osm" ? `<small>© OpenStreetMap contributors · <a href="${stationPack}" target="_blank" rel="noopener">ODbL station source</a></small>` : ""}
            ${mapSearchLocation.source === "railway" ? '<small><a href="https://www.pref.yamagata.jp/020057/kurashi/kendo/kotsuseisaku/kokyokotsu_gtfs-jp.html" target="_blank" rel="noopener">Yamagata Prefecture · CC BY 4.0</a></small>' : ""}</div>` : ""}
          ${stationMatches.length ? `<div class="map-search-stations" aria-label="Matching station locations">
            ${stationMatches.map((station, i) => `<button type="button" data-map-search-station="${i}">${esc(station.label)}</button>`).join("")}
            <small class="muted">Station reference points · ${stationMatches.some(x => x.source === "osm")
              ? `© OpenStreetMap contributors (<a href="${stationPack}" target="_blank" rel="noopener">ODbL station source</a>)` : ""}
              ${stationMatches.some(x => x.source === "railway") ? ' <a href="https://www.pref.yamagata.jp/020057/kurashi/kendo/kotsuseisaku/kokyokotsu_gtfs-jp.html" target="_blank" rel="noopener">Yamagata Prefecture · CC BY 4.0</a>' : ""}</small>
          </div>` : ""}
        </form>
        ${layersHTML(combined.counts, options)}
        ${stationTools.layerSection()}
        ${calendar.layerSection()}
        ${discover.source === "tabelog" && visibleLayers.food ? `<label class="check"><input type="checkbox" data-filter="includeClosed" ${discover.includeClosed ? "checked" : ""}>Show closed Food places</label>` : ""}
        <details id="discover-controls" ${controlsOpen ? "open" : ""}><summary>Filters <span class="filter-source">· ${sourceLabel}</span></summary><div class="toolbar"><div class="source-tabs" role="group" aria-label="Choose filters to edit"><button data-action="source" data-id="saunachelin" aria-pressed="${discover.source === "saunachelin"}">Saunas</button><button data-action="source" data-id="tabelog" aria-pressed="${discover.source === "tabelog"}">Food awards</button><button data-action="source" data-id="shopping" aria-pressed="${discover.source === "shopping"}">Shopping</button></div></div><details id="filters" ${discover.open ? "open" : ""}><summary>Filters for ${esc(discover.source === "shopping" ? "Shopping" : discover.source === "tabelog" ? "Food" : "Saunas")}</summary>${discover.source === "shopping" ? shoppingFiltersHTML() : ""}<div class="grid2"><label>Distance from<select id="origin-mode"><option value="day" ${discover.originMode === "day" ? "selected" : ""}>Selected day’s stops</option><option value="trip" ${discover.originMode === "trip" ? "selected" : ""}>Whole trip’s stops</option><option value="custom" ${discover.originMode === "custom" ? "selected" : ""}>Chosen origin</option></select></label><label>Radius<select id="radius">${[1, 3, 5, 10, 20, 50, 100, 0].map((n) => `<option value="${n}" ${discover.radius === n ? "selected" : ""}>${n ? n + " km" : "All distances"}</option>`).join("")}</select></label></div><div class="actions"><button data-action="gps">Near me</button><button data-action="origin">Choose origin</button></div><p class="muted">${discover.originMode === "custom" ? esc(discover.originLabel || "No origin selected") : origins().length + " located scheduled stops"}. Approximate straight-line distance, not access or travel time.</p>${discover.source === "shopping" ? "" : "<p>Award years</p>" + chips("years", years, discover.years)}${discover.source === "tabelog" ? advancedCuisinesHTML(options.food) : ""}<div class="grid2"><label>Region<select id="region"><option value="">All</option>${regions.map((x) => `<option ${discover.region === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label><label>Prefecture<select id="prefecture"><option value="">All</option>${prefs.map((x) => `<option ${discover.prefecture === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></label></div>${discover.source === "tabelog" ? `<label>Award list<select id="list-filter"><option value="">All imported lists</option>${feed.lists.map((l) => `<option value="${esc(l.listId)}" ${discover.listId === l.listId ? "selected" : ""}>${esc(l.titleJa)}</option>`).join("")}</select></label>` : ""}<div class="grid2">${(discover.source ===
    "saunachelin"
      ? [
          ["hof", "Hall of Fame"],
          ["multi", "Multiple award years"],
          ["special", "Include special awards"],
        ]
      : discover.source === "tabelog"
        ? [["first", "First-time picks"]]
        : []
    )
      .concat([
        ["saved", "Saved only"],
        ["visited", "Visited only"],
        ["includeScheduled", "Include already scheduled"],
      ])
      .map(
        ([key, label]) =>
          `<label class="check"><input type="checkbox" data-filter="${key}" ${discover[key] ? "checked" : ""}>${label}</label>`,
      )
      .join(
        "",
      )}</div><div class="actions"><button data-action="reset-filters">Reset filters</button></div></details></details>
        <details id="map-results" ${resultsOpen ? "open" : ""}>
          <summary>Results <span>${(result.rows.length + result.unknown.length).toLocaleString()}</span></summary>
          <div class="discover-results">${feeds["shopping:osm"] && shoppingPackages.osm && visibleLayers.shopping ? `<p class="attribution">Shopping data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a> · <button data-action="export-osm-source">Complete source & notices</button></p>` : ""}<p class="muted">Showing up to 100 rows per section. All matching located pins appear on the map.</p><h2>${result.rows.length} ${discover.radius ? "nearby located matches" : "located matches"}</h2>${
      result.rows
        .slice(0, 100)
        .map(({ p, km, rank, cuisine }) => card(p, km, null, rank, mapQuery, cuisine))
        .join("") ||
      '<div class="empty"><h3>No matching places</h3><p>Try another spelling, enable more layers or use Search online in Japan.</p><button data-action="reset-filters">Reset filters</button></div>'
    }${
      result.unknown.length
        ? `<div class="section-divider"><h2>Location unknown (${result.unknown.length})</h2><p>These match the other filters. Their distance cannot be checked; they are not counted nearby.</p>${result.unknown
            .slice(0, 100)
            .map(({ p, rank, cuisine }) => card(p, null, null, rank, mapQuery, cuisine))
            .join("")}</div>`
        : ""
    }<p class="attribution">${Object.values(feeds)
      .filter((f) => visibleLayers[layerId(f.source.namespace)])
      .map((f) => esc(f.source.title + ": " + f.source.attribution) + "<br>")
      .join(
        "",
      )} Snapshot generated ${esc(feed.generatedAt)}. This is not a venue verification date. Shopping coverage may be incomplete; missing hours remain unknown.</p></div>
        </details>
        <details class="discover-sources"><summary>Trips &amp; sources</summary>
          ${state.trips.length ? context() : ""}
          ${!origins().length && discover.radius ? '<div class="notice">No located stops to measure from yet. Choose an origin, add a pin, or set All distances. Unknown locations stay in their own list.</div>' : ""}<p class="muted">${discover.source === "shopping" ? "Shopping source records may overlap and are not verified unique active stores. Hours references are unverified; structured hours remain unknown." : discover.source === "tabelog" ? "Food coverage follows imported lists. Hyakumeiten is unranked." : "Historical sauna awards do not establish current operation."}</p>
          ${originalApps()}
          <button data-action="export-selected">Google Maps · ${selectedExport.size} selected</button>
        </details>
      </section>`;
  if ($("discover-rail")?.querySelector(".discover-sources")) {
    const rail = $("discover-rail");
    const previousScroll = rail.scrollTop;
    const sourcesOpen = rail.querySelector(".discover-sources").open;
    const focused = rail.contains(document.activeElement) ? document.activeElement.dataset.layerFocus : null;
    const choiceViews = choiceLayers.map(layer => {
      const panel = rail.querySelector("#layer-choices-" + layer);
      return { layer, open: panel.open, scroll: panel.querySelector(".layer-choice-list")?.scrollTop || 0 };
    });
    rail.outerHTML = railHTML;
    const next = $("discover-rail");
    next.querySelector(".discover-sources").open = sourcesOpen;
    for (const { layer, open, scroll } of choiceViews) {
      const panel = next.querySelector("#layer-choices-" + layer);
      panel.open = open;
      const list = panel.querySelector(".layer-choice-list");
      if (list) list.scrollTop = scroll;
    }
    if (focused) next.querySelector(`[data-layer-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    next.scrollTop = previousScroll;
  } else $("content").innerHTML = railHTML;
  wireContext();
  $("discover-controls").querySelector("summary").onclick = (e) => {
    controlsOpen = !e.currentTarget.parentElement.open;
  };
  document.querySelectorAll("[data-layer]").forEach(
    (el) =>
      (el.onchange = () => {
        visibleLayers[el.dataset.layer] = el.checked;
        saveLayers();
        render();
      }),
  );
  document.querySelectorAll("[data-shopping-package]").forEach(
    (el) =>
      (el.onchange = () => {
        shoppingPackages[el.dataset.shoppingPackage] = el.checked;
        try {
          localStorage.setItem(
            "japan-shopping-sources",
            JSON.stringify(shoppingPackages),
          );
        } catch {}
        render();
      }),
  );
  if (document.querySelector("[data-shop-closed]"))
    document.querySelector("[data-shop-closed]").onchange = (e) => {
      discover.includeClosed = e.target.checked;
      render();
    };
  wireLayerChoiceScrollbars();
  document.querySelectorAll("[data-layer-choice]").forEach(el => {
    el.onchange = () => {
      const layer = el.dataset.layerChoice;
      updateLayerChoice(layer, chooseOne(visibleChoices[layer], el.value, el.checked));
    };
  });
  document.querySelectorAll("[data-layer-choice-bulk]").forEach(el => {
    el.onclick = () => updateLayerChoice(el.dataset.layerChoiceBulk, chooseAll(el.dataset.visible === "true"));
  });
  document.querySelectorAll("[data-shop-filter]:not([data-layer-choice])").forEach(
    (el) =>
      (el.onchange = () => {
        const k = el.dataset.shopFilter;
        discover[k] = el.checked
          ? [...(discover[k] || []), el.value]
          : (discover[k] || []).filter((v) => v !== el.value);
        render();
      }),
  );
  $("filters").ontoggle = (e) => {
    if (e.target.isConnected) discover.open = e.target.open;
  };
  const searchField = $("local-search");
  searchBox(searchField, 220, (value) => {
    mapQuery = value;
    fitDiscoverSearch = Boolean(value.trim()) && !googleMap?.active();
    $("map-search-google").href = googleMapSearch(value);
  }, () => {
    keepCaret(render)();
  });
  $("map-search-form").onsubmit = (e) => {
    e.preventDefault();
    if (composingSearch === searchField) return;
    fitDiscoverSearch = Boolean(mapQuery.trim());
    render();
    const results = $("map-results");
    results.open = true;
    results.querySelector("summary").focus();
  };
  $("map-search-typos").onchange = (e) => {
    mapSearchTypos = e.target.checked;
    fitDiscoverSearch = Boolean(mapQuery.trim());
    render();
    $("map-search-typos").focus({preventScroll:true});
  };
  $("map-search-online").onclick = () => mapLookupDialog(mapQuery, googleMap?.active() ? "google" : "photon");
  $("map-search-clear")?.addEventListener("click", () => {
    mapQuery = "";
    fitDiscoverSearch = false;
    render();
    $("local-search").focus({preventScroll:true});
  });
  $("map-search-unpin")?.addEventListener("click", () => {
    mapSearchLocation = null;
    render();
    $("local-search").focus({preventScroll:true});
  });
  for (const button of $("map-search-form").querySelectorAll("[data-map-search-station]"))
    button.onclick = () => showMapLocation(stationMatches[Number(button.dataset.mapSearchStation)]);
  for (const [el, key] of [
    ["origin-mode", "originMode"],
    ["region", "region"],
    ["prefecture", "prefecture"],
    ["list-filter", "listId"],
  ])
    $(el)?.addEventListener("change", (e) => {
      discover[key] = e.target.value;
      render();
    });
  $("radius").onchange = (e) => {
    discover.radius = +e.target.value;
    render();
  };
  document.querySelectorAll("[data-filter]").forEach(
    (el) =>
      (el.onchange = () => {
        discover[el.dataset.filter] = el.checked;
        render();
      }),
  );
  document.querySelectorAll("[data-chip]").forEach(
    (el) =>
      (el.onclick = () => {
        const k = el.dataset.chip,
          v = el.dataset.value;
        discover[k] =
          v === ""
            ? []
            : discover[k].includes(v)
              ? discover[k].filter((x) => x !== v)
              : [...discover[k], v];
        render();
      }),
  );
}
function chips(key, values, selected) {
  return `<div class="filter-chips"><button data-chip="${key}" data-value="" aria-pressed="${!selected.length}">All</button>${values.map((v) => `<button data-chip="${key}" data-value="${esc(v)}" aria-pressed="${selected.includes(v)}">${esc(v)}</button>`).join("")}</div>`;
}
function card(p, km = null, local = null, rank = null, query = "", cuisine = null) {
  const saved = local || state.places.find(item => item.snapshot.key === p.key);
  const manual = p.key.startsWith("manual:");
  const alternate = matchingSearchAlias(query, saved?.searchAliases || []);
  const matchText = rank === RANK.typo ? "Possible spelling match" :
    rank === RANK.longVowel ? "Long-vowel spelling match" : "";
  const f = effectiveFlag(state.flags, p.key, shoppingAliases),
    feed = Object.values(feeds).find((f) =>
      f.places.some((x) => x.key === p.key),
    ),
    lm = new Map((feed?.lists || []).map((l) => [l.listId, l]));
  return `<article class="place-card ${selected === p.key ? "selected" : ""}" data-place="${esc(p.key)}"><div class="place-meta"><h3 lang="ja"><span class="brand-symbol">${placeSymbol(p, cuisine)}</span> ${esc(M.name(p))}</h3>${km !== null ? `<span class="muted">${km.toFixed(1)} km</span>` : ""}</div>${matchText ? `<small class="muted">${matchText}</small>` : ""}${alternate ? `<small class="muted">Alternate name · ${esc(alternate)}</small>` : ""}${p.names.en && p.names.en !== p.names.ja ? `<p class="muted">${esc(p.names.en)}</p>` : ""}<div>${p.awards.map((a) => `<span class="badge">${a.year ?? "Year unknown"} ${a.type === "ranked" ? "No. " + a.rank : esc(a.title || a.type)}</span>`).join("")}${p.memberships
    .map((m) => {
      const l = lm.get(m.listId);
      return `<span class="badge">${esc(l ? l.category + " " + l.region + " " + l.year : m.listId)}${m.firstTimePick ? " · 初選出" : ""}</span>`;
    })
    .join(
      "",
    )}</div>${p.operatingStatus.note ? `<p class="notice">${esc(p.operatingStatus.note)}</p>` : ""}${foodNotice(p)}${p.operatingStatus.value === "closed" && !recordedFoodStatus(p) ? '<p class="notice">Recorded closed — check the source notice before planning a visit.</p>' : ""}<p>${isOSM(p) ? "Address reference (may be partial): " : ""}${esc(p.address.ja || p.address.city || "Japanese address not supplied")}</p>${p.shopping ? `<span class="badge">${isOSM(p) ? "OpenStreetMap · ODbL source" : p.key.startsWith("shopping:alltheplaces:") ? "AllThePlaces source" : p.key.startsWith("shopping:paseos:") ? "PASEOS official directory" : "Overture source"}</span>` : ""}${sourceAccessHTML(p, local ? local.sourceRef?.datasetVersion : feed?.datasetVersion)}<span class="badge warn">${M.located(p) ? p.location.confidence + " confidence pin · check entrance" : manual && p.address.ja ? "No map pin yet" : "Location unknown"}</span><span class="badge">${esc(p.operatingStatus.value === "unknown" ? "Operating status unverified" : p.operatingStatus.value)}</span>${p.hoursText ? `<p>Hours reference: ${esc(p.hoursText)}</p>` : ""}<p class="muted">${p.hours ? "Structured hours available; checked against scheduled visits." : "Hours not checked."}</p>${p.reviewNotes.length ? `<details><summary>Location and source notes</summary><p>${esc(p.reviewNotes.join(" · "))}</p></details>` : ""}<label class="check"><input type="checkbox" data-export-key="${esc(p.key)}" ${selectedExport.has(p.key) ? "checked" : ""}>Select for Google Maps</label><p class="muted">${p.shopping ? esc(shoppingCategories[categoryFor(p.shopping.brandId)] + " · " + (Object.hasOwn(brands, p.shopping.brandId) ? brands[p.shopping.brandId] : p.shopping.brandId) + " · " + (Object.hasOwn(formats, p.shopping.formatId) ? formats[p.shopping.formatId] : p.shopping.formatId)) : manual ? "Personal place" : p.key.startsWith("saunachelin:") ? "Sauna layer" : "Food layer"}</p>${shoppingAliases.has(p.key) ? '<p class="muted">Saved and visited flags apply to this confirmed branch group; your separate visits stay unchanged.</p>' : ""}<div class="actions"><button class="primary" data-action="add-place" data-id="${esc(p.key)}">Add to day</button>${trip()?.cityAreas?.length ? `<button type="button" data-action="map-add-to-area" data-id="${esc(p.key)}">Add to area</button>` : ""}<button data-action="fit-place" data-id="${esc(p.key)}">Can I fit this stop?</button><button data-action="save-place" data-id="${esc(p.key)}" aria-pressed="${!!f?.favourite}">${f?.favourite ? "★ Saved" : "☆ Save to Spots"}</button><button data-action="visited" data-id="${esc(p.key)}" aria-pressed="${!!f?.visited}">${f?.visited ? "✓ Visited" : "Visited"}</button>${M.located(p) ? `<button data-action="show-place" data-id="${esc(p.key)}">Show pin</button>` : ""}<button data-action="directions-to-place" data-id="${esc(p.key)}">Directions</button>${saved ? `<button data-action="edit-place" data-id="${saved.id}">Edit saved place</button><button data-action="apply-saved" data-id="${saved.id}">Apply to visits</button><button data-action="edit-place-setting" data-id="${saved.id}">${saved.setting ? esc(saved.setting === "indoor" ? "Indoor" : "Outdoor") + " · Edit" : "Indoor or outdoor"}</button>` : ""}</div>${japanDepth.placeSection(p, { compact: !local })}<details><summary>Source and navigation links</summary><div class="actions">${p.links.map((l) => (M.safeURL(l.url) ? `<a class="button" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>` : "")).join("")}<a class="button" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(M.name(p) + " " + (p.address.ja || p.address.city || ""))}" target="_blank" rel="noopener">Google Maps search</a></div>${p.links.some(link => link.kind === "standalone") ? "<p>Standalone links open the source map; they do not select this place automatically.</p>" : ""}</details></article>`;
}
function findPlace(key) {
  const local = state.places.find((x) => x.snapshot.key === key);
  return reelsPanel.findPlace(key) ?? (local ? M.effective(local) : allPlaces().find((x) => x.key === key));
}
// Saved Spots rows for a query, matched like Discover: every stored name,
// address part, Shopping brand and confirmed alias group, best match first.
function spotsResultsHTML(query, visited) {
  const flags = state.flags.filter((f) => (visited ? f.visited : f.favourite));
  let rows = flags.map((f) => ({
    flag: f,
    p: findPlace(f.placeKey),
    local: state.places.find((p) => p.snapshot.key === f.placeKey),
  }));
  const match = placeMatcher(query, {
    searchAliasesByKey: savedSearchAliases(),
    allowTypos: pref("japan-spots-typos") === "true",
    aliases: shoppingAliases,
    places: new Map(allPlaces().map((p) => [p.key, p])),
  });
  if (match)
    rows = rows
      .map((x) => ({ ...x, rank: match(x.p) }))
      .filter((x) => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank);
  return (
    rows
      .map(({ flag, p, local, rank }) =>
        p
          ? card(p, null, local, rank, query)
          : `<article class="place-card"><h3>Waiting for source match</h3><p>${esc(flag.placeKey)}</p><p class="muted">Flags retained. This ID is not in the current source snapshots.</p></article>`,
      )
      .join("") ||
    (match && flags.length
      ? '<div class="empty"><h2>No saved places match</h2><p>Try a stored name, brand, city or part of the address.</p></div>'
      : '<div class="empty"><h2>No saved places yet</h2><p>Use Save to Spots in Discover, or import saved flags from a standalone map.</p><button data-action="discover">Open Discover</button></div>')
  );
}
function refreshSpotsResults() {
  const box = $("spots-results");
  if (!box) return false;
  box.innerHTML = spotsResultsHTML(
    pref("japan-spots-query") || "",
    pref("japan-spots-visited") === "true",
  );
  return true;
}
function renderSpots() {
  if (reelsPanel.active()) return reelsPanel.draw($("content"));
  const query = pref("japan-spots-query") || "",
    visited = pref("japan-spots-visited") === "true";
  $("content").innerHTML =
    `<section class="narrow"><div class="toolbar"><div><h1>Saved Spots</h1><p class="muted">Your places, independent of any trip.</p></div><button type="button" id="paste-places">Paste places</button><button data-action="import">Import saved flags</button>${localPlanning.spotsButtons()}</div><section class="spot-lists"><h2>Lists</h2><button id="open-food-reels">Foods in Japan</button></section><label>Search saved places<input id="spots-search" type="search" value="${esc(query)}" placeholder="Name, brand, city or address"></label><label class="check"><input id="spots-visited" type="checkbox" ${visited ? "checked" : ""}>Show visited instead of favourites</label><label class="check"><input id="spots-typos" type="checkbox" ${pref("japan-spots-typos") === "true" ? "checked" : ""}>Show possible spelling matches</label><div id="spots-results">${spotsResultsHTML(query, visited)}</div></section>`;
  $("paste-places").onclick = pastePlaces;
  $("open-food-reels").onclick = () => reelsPanel.open();
  // Only the results are replaced while typing, so the input, its caret and
  // any Japanese composition are never touched.
  searchBox($("spots-search"), 250, (value) => pref("japan-spots-query", value), refreshSpotsResults);
  $("spots-typos").onchange = (e) => {
    pref("japan-spots-typos", String(e.target.checked));
    refreshSpotsResults();
  };
  $("spots-visited").onchange = (e) => {
    pref("japan-spots-visited", String(e.target.checked));
    render();
  };
}
function originDialog() {
  modal(
    "Choose a distance origin",
    `<div class="actions">${Object.keys(M.presets)
      .map((k) => `<button data-city="${k}">${k}</button>`)
      .join(
        "",
      )}</div><div class="section-divider actions"><button id="origin-search">Search for a place</button><button id="origin-pin">Drop a pin</button></div><form><label>Raw coordinates<input name="coordinates" placeholder="35.6812,139.7671"></label>${footer("Use coordinates")}</form>`,
    () => {
      document.querySelectorAll("[data-city]").forEach(
        (b) =>
          (b.onclick = () => {
            const [lat, lng] = M.presets[b.dataset.city];
            setOrigin({ lat, lng }, b.dataset.city);
            close();
          }),
      );
      $("origin-search").onclick = () => searchDialog("origin");
      $("origin-pin").onclick = () => {
        close();
        collapsedPanels.add(screen);
        syncPanel();
        dropAction = "origin";
        toast("Tap the map to set a distance origin.");
      };
      setupForm((f) => {
        const point = M.parseCoordinates(val(f, "coordinates"));
        if (!point) throw Error("Enter latitude,longitude.");
        setOrigin(point, "Chosen coordinates");
        close();
      });
    },
  );
}
function setOrigin(point, label) {
  discover.origin = point;
  discover.originMode = "custom";
  discover.originLabel = label;
  render();
  if (screen === "discover" && map)
    map.setView([point.lat, point.lng], 11, { animate: false });
}
function gps() {
  if (!navigator.geolocation) {
    toast("Location unavailable. Choose an origin instead.");
    return;
  }
  toast("Locating…");
  navigator.geolocation.getCurrentPosition(
    (p) => {
      setOrigin(
        { lat: p.coords.latitude, lng: p.coords.longitude },
        "Your location",
      );
      toast("Origin set. Location stays in this browser.");
    },
    () => {
      toast("Location denied or unavailable. Choose a city or coordinates.");
      originDialog();
    },
    { timeout: 12000, maximumAge: 60000 },
  );
}
// Search and reference pins never write to the trip or change the chosen origin.
function showMapLocation(place) {
  if (place.source === "google") {
    if (!googleMap?.active()) return;
    beforeGooglePin ??= { center: map.getCenter(), zoom: map.getZoom() };
  } else beforeGooglePin = null;
  mapSearchLocation = place;
  fitDiscoverSearch = false;
  if ($("dialog").open) close();
  if (!map) return;
  if (inspectedPlace) closePlaceInspector();
  render();
  fitDiscovery([[place.lat, place.lng]]);
  $("map-search-pin-label")?.focus({preventScroll:true});
}

function syncMapLocationPin() {
  const place = screen === "discover" && discoverPane === "places" ? mapSearchLocation : null;
  if ((map.locationPinReference || null) === place) return;
  map.locationPin?.remove();
  map.locationPin = null;
  map.locationPinReference = place;
  if (!place) return;
  map.locationPin = L.marker([place.lat, place.lng], {
    title: place.label, alt: place.label, zIndexOffset: 1200, keyboard: false, interactive: false,
    icon: L.divIcon({ className: "map-search-pin", html: '<span aria-hidden="true"></span>', iconSize: [28, 28] }),
  }).addTo(map);
}

const lookupCache = new Map();
let lookupStarted = 0;
function mapLookupDialog(initial, provider = "photon") {
  const useGoogle = provider === "google";
  modal(useGoogle ? "Find a location with Google Maps" : "Find a location in Japan", `
    <form id="location-lookup-form">
      <label>Public place name or address
        <input name="query" required minlength="2" maxlength="160" value="${esc(initial)}" autocomplete="off">
      </label>
      <p class="muted">${useGoogle ? "Google Maps searches for cities and addresses in Japan. For businesses and landmarks, use the Google Maps website below." : "Search sends your query to Photon. Use a public place or address."}</p>
      <div class="actions"><button class="primary" type="submit">Find on this map</button></div>
      <div id="map-lookup-status" role="status"></div>
      <div id="map-lookup-results" class="search-results"></div>
      ${useGoogle ? '<p class="google-attribution" translate="no">Google Maps</p>' : '<p class="attribution"><a href="https://github.com/komoot/photon#demo-server" target="_blank" rel="noopener">Photon</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · Approximate locations</p>'}
    </form>
    <details id="map-lookup-fallback">
      <summary>Use Google Maps or paste coordinates</summary>
      <p><a id="map-lookup-google" class="button" href="${googleMapSearch(initial)}" target="_blank" rel="noopener">Search in Google Maps ↗</a></p>
      <form id="map-coordinates-form">
        <label>Latitude, longitude
          <input name="point" required placeholder="35.68124, 139.7671" maxlength="300" autocomplete="off">
        </label>
        <button type="submit">Show coordinates on this map</button>
        <p id="map-coordinate-error" role="alert" class="form-error"></p>
      </form>
    </details>`, () => {
      const form = $("location-lookup-form"), status = $("map-lookup-status"), results = $("map-lookup-results");
      const fallback = $("map-lookup-fallback"), submit = form.querySelector("button");
      const input = form.elements.query;
      const google = $("map-lookup-google");
      function syncFallbackLink() {
        google.href = googleMapSearch(input.value);
        google.hidden = input.value.trim().length < 2;
      }
      syncFallbackLink();
      input.oninput = () => {
        syncFallbackLink();
        results.replaceChildren();
        status.textContent = "";
      };
      if (!navigator.onLine) fallback.open = true;
      form.onsubmit = async e => {
        e.preventDefault();
        if (submit.disabled) return;
        const query = input.value.trim();
        results.replaceChildren();
        const coordinates = M.parseCoordinates(query) || M.parseMapURL(query);
        if (coordinates) {
          showMapLocation({ ...coordinates, label: coordinates.lat + ", " + coordinates.lng });
          return;
        }
        if (query.length < 2) {
          status.textContent = "Enter at least two characters.";
          return;
        }
        const key = query.normalize("NFKC").toLowerCase();
        let rows = useGoogle ? null : lookupCache.get(key);
        if (!useGoogle && !rows && Date.now() - lookupStarted < 1100) {
          status.textContent = "Wait a moment before searching again.";
          return;
        }
        submit.disabled = true;
        status.textContent = "Looking up locations…";
        try {
          if (useGoogle) rows = await googleMap.search(query);
          else if (!rows) {
            if (!navigator.onLine || !config.mapLookupUrl)
              throw Error("Lookup unavailable");
            lookupStarted = Date.now();
            rows = await photonPlaces(config.mapLookupUrl, query);
            if (lookupCache.size >= 16) lookupCache.delete(lookupCache.keys().next().value);
            lookupCache.set(key, rows);
          }
          if (!$("dialog").open || !form.isConnected || input.value.trim() !== query) return;
          status.textContent = rows.length ? "Choose a location to pin to the map." :
            "No locations found. Try a Japanese name or address.";
          if (!rows.length) fallback.open = true;
          for (const row of rows) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = row.label;
            button.onclick = () => showMapLocation(row);
            results.append(button);
          }
        } catch {
          if (!$("dialog").open || !form.isConnected || input.value.trim() !== query) return;
          status.textContent = navigator.onLine ?
            (useGoogle ? "Google Maps lookup unavailable. Check that Geocoding API is enabled or use the link below." :
              "Online lookup unavailable. Try Google Maps or paste coordinates below.") :
            "You’re offline. Paste coordinates to show a location on this map.";
          fallback.open = true;
        } finally {
          submit.disabled = false;
        }
      };
      $("map-coordinates-form").onsubmit = e => {
        e.preventDefault();
        const raw = val(new FormData(e.target), "point");
        const position = M.parseCoordinates(raw) || M.parseMapURL(raw);
        if (!position) {
          $("map-coordinate-error").textContent = "Enter decimal latitude and longitude separated by a comma.";
          return;
        }
        showMapLocation({ ...position, label: position.lat + ", " + position.lng });
      };
      input.focus();
    });
}

function searchDialog(purpose) {
  modal(
    "Find a place",
    `<form><label>Place name or public address<input name="query" minlength="3" required placeholder="Japanese station or place name"></label><p class="muted">Explicit search using Nominatim. Do not submit confidential addresses. Use only one actively searching device. No autocomplete.</p><div class="actions"><button class="primary" type="submit">Search</button><button type="button" data-cancel>Cancel</button></div><p id="form-error" role="alert" class="form-error"></p><div id="search-results" class="search-results"></div><p class="attribution">© OpenStreetMap contributors · <a href="https://operations.osmfoundation.org/policies/nominatim/" target="_blank" rel="noopener">Nominatim usage policy</a></p></form>`,
    () =>
      setupForm(async (f) => {
        const query = val(f, "query");
        if (query.length < 3) throw Error("Enter at least three characters.");
        const key =
          "japan-trip-search:" + query.normalize("NFKC").toLowerCase();
        let rows;
        try {
          rows = JSON.parse(localStorage.getItem(key) || "null");
        } catch {}
        if (!rows) {
          if (!navigator.onLine)
            throw Error(
              "Search needs a connection. Use manual entry or cached results.",
            );
          const cfg = await loadConfig();
          if (
            !cfg.personalSingleDevice ||
            !cfg.nominatimUrl ||
            !M.safeURL(cfg.nominatimUrl)
          )
            throw Error("Remote search is disabled. Use manual entry.");
          if (!navigator.locks)
            throw Error(
              "This browser cannot coordinate search tabs. Use manual entry.",
            );
          rows = await navigator.locks.request(
            "japan-trip-search",
            async () => {
              const last = Number(
                  localStorage.getItem("japan-trip-search-last") || 0,
                ),
                wait = Math.max(0, 1100 - (Date.now() - last));
              if (wait) await new Promise((r) => setTimeout(r, wait));
              localStorage.setItem(
                "japan-trip-search-last",
                String(Date.now()),
              );
              const u = new URL(cfg.nominatimUrl);
              u.search = new URLSearchParams({
                q: query,
                format: "jsonv2",
                countrycodes: "jp",
                limit: "5",
              });
              const r = await fetch(u, {
                referrerPolicy: "strict-origin-when-cross-origin",
                signal: AbortSignal.timeout(10000),
              });
              if (!r.ok) throw Error("Search unavailable. Use manual entry.");
              const data = await r.json();
              if (!Array.isArray(data)) throw Error("Invalid search result.");
              return data
                .filter((x) => M.parseCoordinates(x.lat + "," + x.lon))
                .map((x) => ({
                  label: String(x.display_name).slice(0, 2000),
                  lat: +x.lat,
                  lng: +x.lon,
                }));
            },
          );
          try {
            localStorage.setItem(key, JSON.stringify(rows));
          } catch {}
        }
        const target = $("search-results");
        target.replaceChildren();
        if (!rows.length)
          target.textContent =
            "No results. Try a Japanese name or add the place manually.";
        for (const row of rows) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = row.label;
          b.onclick = () => {
            if (purpose === "origin") {
              setOrigin({ lat: row.lat, lng: row.lng }, query);
              close();
            } else
              editor({
                initial: M.manualPlace({
                  names: { ja: null, en: null, romaji: null, branchJa: null },
                  address: {
                    ja: null,
                    en: null,
                    prefecture: null,
                    city: null,
                    postalCode: null,
                  },
                  location: {
                    lat: row.lat,
                    lng: row.lng,
                    availability: "located",
                    confidence: "low",
                    method: "nominatim-user-search",
                    provenance: [
                      {
                        field: "coordinates",
                        sourceKind: "nominatim",
                        url: "https://nominatim.openstreetmap.org/",
                        observedAt: M.now(),
                        note: row.label,
                      },
                    ],
                    verifiedAt: null,
                  },
                  reviewNotes: [
                    row.label,
                    "Search result; confirm the name, address and entrance.",
                  ],
                }),
              });
          };
          target.append(b);
        }
      }),
  );
}
const mapArtwork = new URL("./icons/map/", import.meta.url);
let cuisineSource, cuisineByList;
function primaryCuisine(place) {
  if (!place.key.startsWith("tabelog:") || !feeds.tabelog) return null;
  if (cuisineSource !== feeds.tabelog) {
    cuisineSource = feeds.tabelog;
    cuisineByList = new Map(cuisineSource.lists.map(list => [list.listId, list.category]));
  }
  for (const { listId } of place.memberships) {
    if (cuisineByList.has(listId)) return cuisineByList.get(listId);
  }
  return null;
}
function choiceSymbol(layer, key, fallback = "") {
  if (layer === "food") {
    const id = foodSymbolId(key);
    return `<svg class="map-symbol cuisine-symbol" aria-hidden="true" focusable="false" viewBox="0 0 24 24" data-food-symbol="${esc(id)}">
      <use href="${esc(new URL("cuisine-icons.svg#" + id, mapArtwork).href)}"></use></svg>`;
  }
  const brandIcon = Object.hasOwn(shopIcons, key) && shopIcons[key];
  return brandIcon
    ? `<img class="map-symbol shop-symbol${brandIcon.wide ? " wide-shop-symbol" : ""}" data-brand-icon="${esc(key)}"
        data-brand-kind="${esc(brandIcon.kind)}" src="${esc(new URL(brandIcon.file, mapArtwork).href)}" alt="" draggable="false">`
    : `<span class="map-symbol shop-initial" aria-hidden="true">${esc(fallback || choiceLabel("shopping", key).slice(0, 2).toUpperCase())}</span>`;
}
function placeSymbol(place, cuisine) {
  if (place.shopping) return choiceSymbol("shopping", place.shopping.brandId, badge(place));
  if (place.key.startsWith("tabelog:")) return choiceSymbol("food", cuisine ?? primaryCuisine(place));
  return `<span aria-hidden="true">${esc(badge(place))}</span>`;
}
function pinSymbol(place, layer, cuisine) {
  if (layer === "saved") return "★";
  if (!place.shopping) return placeSymbol(place, cuisine);
  const brand = place.shopping.brandId;
  const icon = Object.hasOwn(roundShopIcons, brand) && roundShopIcons[brand];
  if (!icon) return `<span class="map-symbol shop-initial" aria-hidden="true">${esc(badge(place))}</span>`;
  return `<img class="map-symbol shop-pin-symbol" data-brand-icon="${esc(brand)}" data-brand-kind="${esc(icon.kind)}"
    src="${esc(new URL(icon.file, mapArtwork).href)}" alt="" draggable="false">`;
}
function placeMarker(p, cuisine = null) {
  const layer = layerId(p.key.split(":")[0]) || "saved";
  const foodStatus = recordedFoodStatus(p);
  const marker = L.marker([p.location.lat, p.location.lng], {
    autoPanOnFocus: false,
    bubblingMouseEvents: true,
    icon: L.divIcon({
      className: "discover-marker",
      html: `<div class="layer-pin layer-${layer}">${pinSymbol(p, layer, cuisine)}${foodStatus ? '<span class="pin-status" aria-hidden="true">!</span>' : ""}</div>`,
      iconSize: [44, 44],
    }),
  });
  marker.on("add", () => {
    const icon = marker.getElement();
    icon.setAttribute("aria-label", M.name(p) + (foodStatus ? " · recorded " + foodStatus : ""));
    const category = cuisine ?? primaryCuisine(p);
    if (category) icon.setAttribute("aria-description", choiceLabel("food", category));
    if (p.shopping) icon.setAttribute("aria-description", choiceLabel("shopping", p.shopping.brandId));
    markInspected(marker, inspectedPlace === p.key);
    icon.onkeydown = e => {
      if (dropAction || !["Enter", " "].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      inspectPlace(p.key, true);
    };
  });
  marker.on("click", e => { if (!dropAction) inspectPlace(p.key, e.originalEvent?.type === "keydown"); });
  return marker;
}

function markInspected(marker, checked) {
  const icon = marker?.getElement();
  if (icon) {
    icon.classList.toggle("inspected", checked);
    icon.setAttribute("aria-pressed", String(checked));
  }
  marker?.setZIndexOffset(checked ? 800 : 0);
  googleMap?.requestDraw();
}

function inspectPlace(id, keyboard = false) {
  if (pinnedSavedPlace && inspectedPlace !== id) {
    pinnedSavedPlace.remove();
    pinnedSavedPlace = null;
  }
  markInspected(markers.get(inspectedPlace), false);
  inspectedPlace = id;
  inspectorShown = true;
  markInspected(markers.get(id) || pinnedSavedPlace, true);
  renderPlaceInspector();
  if (keyboard) $("inspector-title")?.focus({ preventScroll: true });
}

function closePlaceInspector() {
  const marker = markers.get(inspectedPlace);
  pinnedSavedPlace?.remove();
  pinnedSavedPlace = null;
  markInspected(marker, false);
  inspectedPlace = null;
  inspectorShown = false;
  renderPlaceInspector();
  if (googleMap?.active()) googleMap.focusMarker(marker);
  else (marker?.getElement() || $("map")).focus({ preventScroll: true });
}

function renderPlaceInspector() {
  const inspector = $("place-inspector");
  if (!inspector) return;
  const p = inspectorShown && inspectedPlace && findPlace(inspectedPlace);
  inspector.hidden = !p;
  syncPanel();
  inspector.closest(".discover-stage").classList.toggle("has-inspector", !!p);
  if (!p) {
    inspector.replaceChildren();
    return;
  }
  const layer = layerId(p.key.split(":")[0]);
  const kind = { sauna: "Sauna", food: "Food awards", shopping: "Shopping" }[layer] || "Saved place";
  const saved = effectiveFlag(state.flags, p.key, shoppingAliases).favourite;
  const address = p.address.ja || p.address.en ||
    [p.address.prefecture, p.address.city].filter(Boolean).join(" ");
  const status = { active: "Recorded active", closed: "Recorded closed",
    relocated: "Recorded relocated", renamed: "Recorded renamed", unknown: "Operating status unverified" };
  const focused = inspector.contains(document.activeElement) ? document.activeElement : null;
  inspector.innerHTML = `
    <div class="inspector-top">
      <span class="inspector-kind">${placeSymbol(p, markers.get(p.key)?.cuisine)}${kind}</span>
      <button type="button" data-action="close-inspector" aria-label="Close place details">×</button>
    </div>
    <div class="inspector-body">
    <h2 id="inspector-title" tabindex="-1" lang="${p.names.ja ? "ja" : "en"}">${esc(M.name(p))}</h2>
    ${p.names.ja && p.names.en && p.names.en !== p.names.ja ? `<p class="inspector-alternate">${esc(p.names.en)}</p>` : ""}
    <p class="inspector-address">${esc(address || "Address unavailable")}</p>
    ${foodNotice(p)}
    <dl class="inspector-facts">
      <div><dt>Hours</dt><dd>${p.hoursText ? esc(p.hoursText) : p.hours ? "Structured hours recorded" : "Hours not checked"}</dd></div>
      <div><dt>Status</dt><dd>${esc(status[p.operatingStatus.value] || status.unknown)}</dd></div>
      <div><dt>Location</dt><dd>${M.located(p) ? p.location.confidence === "high" ? "High confidence pin" : "Approximate pin · check entrance" : "Location unknown"}</dd></div>
    </dl>
    ${japanDepth.placeSection(p, { compact: true })}
    </div>
    <div class="inspector-actions">
      <button type="button" class="primary" data-action="add-place" data-id="${esc(p.key)}">Add to day</button>${trip()?.cityAreas?.length ? `<button type="button" data-action="map-add-to-area" data-id="${esc(p.key)}">Add to area</button>` : ""}
      <button type="button" data-action="fit-place" data-id="${esc(p.key)}">Can I fit this stop?</button>
      <button type="button" data-action="save-place" data-id="${esc(p.key)}" aria-pressed="${saved}">${saved ? "★ Saved" : "☆ Save"}</button>
      <button type="button" data-action="directions-to-place" data-id="${esc(p.key)}">Directions</button>
      <button type="button" class="inspector-more" data-action="inspector-details" data-id="${esc(p.key)}">Full details</button>
    </div>`;
  markInspected(markers.get(p.key), true);
  if (focused?.id === "inspector-title") $("inspector-title").focus({ preventScroll: true });
  else if (focused?.dataset.action)
    inspector.querySelector(`[data-action="${focused.dataset.action}"]`)?.focus({ preventScroll: true });
}

function openInspectorDetails(id) {
  const p = findPlace(id);
  if (!p) return;
  modal("About this place", card(p, null, null, null, "", markers.get(p.key)?.cuisine), () => {
    const body = $("dialog-body");
    body.querySelector("[data-export-key]")?.closest("label")?.remove();
    body.querySelectorAll("[data-action]").forEach(button => {
      if (button.dataset.action === "export-osm-version")
        button.onclick = () => exportOSMSource(button.dataset.id).catch(err => toast(err.message));
      else if (button.dataset.action === "directions-to-place")
        button.onclick = () => { close(); plannerDirections({to:p}); };
      else if (button.dataset.action === "fit-place")
        button.onclick = () => fitStopPanel.open(p);
      else if (button.dataset.action.startsWith("japan-"))
        button.onclick = () => japanDepth.handle(button.dataset.action, button.dataset.id).catch(err => toast(err.message));
      else button.remove();
    });
    body.querySelectorAll("details").forEach(details => details.open = true);
  });
}

function fitDiscovery(bounds = ["day", "timetable"].includes(screen) && map?.dayBounds.length ? map.dayBounds : discoverBounds) {
  if (!map) return;
  const panel = $("content");
  const mobile = compactMap.matches;
  const panelWidth = !panel.hidden && !mobile ? panel.offsetWidth : 0;
  const panelHeight = !panel.hidden && mobile ? Math.min(panel.offsetHeight, map.getSize().y * 0.37) : 0;
  const inspectorWidth = !mobile && !$("place-inspector").hidden ? $("place-inspector").offsetWidth : 0;
  if (bounds.length) map.fitBounds(bounds, {
    paddingTopLeft: [28 + panelWidth, 65],
    paddingBottomRight: [28 + inspectorWidth, 96 + panelHeight],
    maxZoom: 13,
    animate: false,
  });
  else if (discover.origin) map.setView([discover.origin.lat, discover.origin.lng], 11, { animate: false });
  else map.setView([37.5, 138], 5, { animate: false });
}

function addBasemap() {
  if (!map) return;
  if (googleMap?.active()) {
    map.basemap?.remove();
    $("tile-status").hidden = true;
    return;
  }
  if (map.basemap) {
    if (!map.hasLayer(map.basemap)) map.basemap.addTo(map);
    return;
  }
  if (!config.tilesUrl) return;
  const tileLayer = L.tileLayer(config.tilesUrl, {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    keepBuffer: 0,
  });
  map.basemap = tileLayer;
  const container = map.getContainer();
  tileLayer.on("loading", () => {
    const status = $("tile-status");
    if (status && !googleMap?.active() && container === $("map")) status.hidden = true;
  });
  tileLayer.on("load", () => {
    const status = $("tile-status");
    if (!status || googleMap?.active() || container !== $("map")) return;
    const tiles = [...container.querySelectorAll(".leaflet-tile")];
    const missing = tiles.filter(tile => tile.complete && !tile.naturalWidth);
    status.hidden = !missing.length;
    status.textContent = missing.length === tiles.length ?
      "Map tiles unavailable. Place pins and results are still available." :
      "Some map tiles are unavailable.";
  });
  tileLayer.addTo(map);
}
function initMap(items) {
  if (!window.L) return;
  if (!map) {
    map = L.map("map", {
      maxZoom: 19,
      zoomControl: false,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    }).setView([37.5, 138], 5);
    L.control.zoom({ position: "topright" }).addTo(map);
    offlineRegions.attachMap(map);
    stationTools.attachMap(map);
    calendar.attachMap(map);
    map.on("click", (e) => {
      if (!dropAction) return;
      const purpose = dropAction;
      const point = {
        lat: +e.latlng.lat.toFixed(6),
        lng: +e.latlng.lng.toFixed(6),
      };
      if (purpose.kind === "entrance") {
        finishEntrancePick(point);
        return;
      }
      dropAction = null;
      if (purpose === "origin") setOrigin(point, "Dropped pin");
      else editor({
        initial: M.manualPlace({
          location: {
            ...point,
            availability: "located",
            confidence: "unknown",
            method: "user-pin",
            provenance: [],
            verifiedAt: null,
          },
        }),
      });
    });
    googleMap = createPersonalGoogleMap({ stage: $("map-stage"), leaf: map, leaflet: L,
      change: mode => {
        if (mode !== "active") {
          if (mapSearchLocation?.source === "google") mapSearchLocation = null;
          syncMapLocationPin();
          if (beforeGooglePin && mode !== "regional")
            map.setView(beforeGooglePin.center, beforeGooglePin.zoom, {animate:false});
          beforeGooglePin = null;
          if ($("location-lookup-form") && $("dialog-title").textContent.includes("Google Maps")) close();
        }
        const status = $("google-map-status");
        const message = googleMapStatus(mode);
        status.textContent = message;
        status.hidden = !message;
        $("google-map-zoom").hidden = mode !== "active";
        addBasemap();
        queueMicrotask(() => {
          if (composingSearch?.isConnected) pendingAfterComposition = keepCaret(render);
          else keepCaret(render)();
        });
      },
    });
    $("google-zoom-in").onclick = () => map.zoomIn();
    $("google-zoom-out").onclick = () => map.zoomOut();
    googleMap.refresh();
  }
  calendar.syncMap();
  addBasemap();
  const matching = fitDiscoverSearch && screen === "discover" && discoverPane === "places"
    ? items.map(({ p }) => [p.location.lat, p.location.lng]) : [];
  syncMapLocationPin();
  fitDiscoverSearch = false;
  const visits = (day()?.stopIds || []).map(id => state.stops.find(stop => stop.id === id));
  const places = items.map(({ p, id, cuisine }) =>
    [id, p.location.lat, p.location.lng, M.name(p), badge(p), recordedFoodStatus(p), cuisine]);
  const scheduled = visits.map(stop => {
    const p = M.visitDestination(stop);
    return [stop.id, p.location.lat, p.location.lng, M.name(p), isOSM(p), !!stop.entrance];
  });
  const placeSignature = JSON.stringify(places);
  const visitSignature = JSON.stringify(scheduled);
  const osmOnMap = items.some(({ p }) => isOSM(p)) || scheduled.some(row => row[4]);
  const attribution = 'Shopping data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>';
  if (osmOnMap && !map.hasShoppingAttribution) map.attributionControl.addAttribution(attribution);
  if (!osmOnMap && map.hasShoppingAttribution) map.attributionControl.removeAttribution(attribution);
  map.hasShoppingAttribution = osmOnMap;
  if (map.visitSignature !== visitSignature) {
    map.visitSignature = visitSignature;
    if (map.visitOverlay) map.removeLayer(map.visitOverlay);
    const overlay = map.visitOverlay = L.layerGroup().addTo(map);
    map.dayMarkers = new Map();
    map.dayBounds = [];
    const items = visits.map(stop => ({ p: M.visitDestination(stop), id: stop.id }));
    const groups = new Map();
    items.forEach(({ p, id }, i) => {
      if (!M.located(p)) return;
      const key = p.location.lat + "," + p.location.lng;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ p, id, n: i + 1 });
    });
    for (const group of groups.values()) {
      const point = [group[0].p.location.lat, group[0].p.location.lng];
      map.dayBounds.push(point);
      const marker = L.marker(point, {
        autoPanOnFocus: false,
        zIndexOffset: 1100,
        bubblingMouseEvents: true,
        icon: L.divIcon({
          className: "",
          html: `<div class="pin-number">${group.map((x) => x.n).join(", ")}</div>`,
          iconSize: [Math.max(44, group.length * 24), 44],
        }),
      }).addTo(overlay);
      group.forEach((x) => map.dayMarkers.set(x.id, marker));
      marker.getElement()?.setAttribute("aria-label", group.map(x => M.name(x.p) + (x.p.entranceConfirmed ? " · confirmed entrance" : "")).join(", "));
      marker.on("click", () => {
        if (dropAction) return;
        if (group.length === 1) selectVisit(group[0].id);
        else
          modal(
            "Choose a visit",
            `<div class="map-choice">${group.map((x) => `<button data-choose="${x.id}">${x.n}. ${esc(M.name(x.p))}</button>`).join("")}</div>`,
            () =>
              document.querySelectorAll("[data-choose]").forEach(
                (b) =>
                  (b.onclick = () => {
                    close();
                    selectVisit(b.dataset.choose);
                  }),
              ),
          );
      });
    }
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1].p,
        b = items[i].p;
      if (M.located(a) && M.located(b))
        L.polyline(
          [
            [a.location.lat, a.location.lng],
            [b.location.lat, b.location.lng],
          ],
          { color: "#246b72", weight: 2, dashArray: "5 7", interactive: false },
        ).addTo(overlay);
    }
  }
  if (map.placeSignature !== placeSignature) {
    if (pinnedSavedPlace && items.some(({ id }) => id === inspectedPlace)) {
      pinnedSavedPlace.remove();
      pinnedSavedPlace = null;
    }
    map.placeSignature = placeSignature;
    if (map.cluster) map.removeLayer(map.cluster);
    markers.clear();
    discoverBounds = [];
    const cluster = L.markerClusterGroup({
      animate: false,
      maxClusterRadius: 45,
      showCoverageOnHover: false,
    });
    for (const { p, id, cuisine } of items) {
      if (!M.located(p)) continue;
      const point = [p.location.lat, p.location.lng];
      discoverBounds.push(point);
      const marker = placeMarker(p, cuisine);
      marker.cuisine = cuisine;
      markers.set(id, marker);
      cluster.addLayer(marker);
    }
    cluster.addTo(map);
    map.cluster = cluster;
    if (screen === "discover" && inspectedPlace && !markers.has(inspectedPlace) && !pinnedSavedPlace) {
      inspectedPlace = null;
      inspectorShown = false;
    }
  }
  if (matching.length) fitDiscovery(matching);
  googleMap?.requestDraw();
}
function selectVisit(id) {
  selected = id;
  navigate("day");
  requestAnimationFrame(() => document
    .querySelector(`[data-stop="${id}"]`)
    ?.scrollIntoView({ block: "center", behavior: "auto" }));
}
function showPin(id) {
  const visit = map?.dayMarkers.get(id);
  if (visit) {
    fitDiscovery([visit.getLatLng()]);
    if (googleMap?.active()) googleMap.focusMarker(visit);
    else visit.getElement()?.focus({ preventScroll: true });
    selected = id;
    render();
    return;
  }
  const marker = markers.get(id);
  if (marker) {
    fitDiscovery([marker.getLatLng()]);
    map.cluster.zoomToShowLayer(marker, () => inspectPlace(id));
    return;
  }
  const place = findPlace(id);
  if (place && M.located(place)) {
    fitDiscovery([[place.location.lat, place.location.lng]]);
    pinnedSavedPlace?.remove();
    pinnedSavedPlace = null;
    inspectPlace(id);
    pinnedSavedPlace = placeMarker(place).addTo(map);
    return;
  }
  toast("This place has no pin in the current map.");
}
function renderSourceStatus() {
  return `${Object.entries({
      saunachelin: "Saunas", tabelog: "Food", shopping: "Shopping", "shopping:osm": "Shopping OSM",
    }).filter(([key]) => sourceLoad[key] !== "ready")
      .map(([key, label]) => `<p class="muted">${label} · ${{
        loading: "Loading…", cached: "Using cached data", unavailable: "Unavailable · reopen online to retry",
      }[sourceLoad[key]]}</p>`).join("")}${Object.values(
      feeds,
    )
      .map(
        (f) =>
          `<p><strong>${esc(f.source.title)}</strong><br>${f.places.length} entries · exported ${esc(f.generatedAt)}<br><small>${esc(f.datasetVersion)}</small></p>`,
      )
      .join(
        "",
      )}`;
}
function googleMapStatus(mode) {
  return {
    loading: "Loading Google Maps…",
    active: "Google Maps",
    offline: "Offline · Planner map",
    regional: "Downloaded regional map",
    unavailable: "Google Maps unavailable · Planner map",
  }[mode] || "";
}

function googleSettings(open) {
  const configured = hasGoogleMapsKey();
  return `<details id="google-map-settings" ${open ? "open" : ""}><summary>Google Maps</summary>
    <p>${configured ? (googleMapStatus(googleMap?.mode()) || "Enabled on this browser") : "Optional. Add a restricted browser key to use Google Maps online."}</p>
    <form id="google-key-form">
      <label>Google Maps browser API key<input type="password" name="browserKey" required maxlength="180" autocomplete="off" spellcheck="false"></label>
      <div class="actions"><button class="primary" type="submit">${configured ? "Replace key and reload" : "Enable Google Maps and reload"}</button>
        ${configured ? '<button type="button" id="remove-google-key">Remove key and reload</button>' : ""}</div>
      <p class="form-error" role="alert" id="google-key-error"></p>
    </form>
    <p>The key is stored on this browser. Google receives it, map requests and submitted addresses. Trip backups exclude the key and temporary Google results.</p>
    <p>Use a billing-enabled project with Maps JavaScript API and Geocoding API. Restrict the key to both APIs and to the website origin <code>https://lim0070.github.io/*</code>. Google may charge for map loads or lookups beyond your available usage allowance.</p>
    <p><a href="https://developers.google.com/maps/api-security-best-practices" target="_blank" rel="noopener">Key restrictions</a> ·
      <a href="https://developers.google.com/maps/billing-and-pricing/pricing" target="_blank" rel="noopener">Pricing</a></p>
    <p>Using Google Maps is subject to the
      <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">Google Maps terms</a> and
      <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google privacy policy</a>.</p>
  </details>`;
}

function renderSettings() {
  const googleSettingsOpen = $("google-map-settings")?.open;
  $("content").innerHTML =
    `<section class="narrow"><h1>Settings</h1><section aria-label="Owner account"><h2>Owner account</h2><p>Link a trip to edit its itinerary on your phone and PC.</p>${ownerTrips.signInButton()}${ownerTrips.statusLine()}</section><section class="app-version-panel" aria-label="Planner version">
      <p><strong>Planner ${esc(appVersion)}</strong></p><div class="actions">
      <button type="button" data-action="check-app-update" id="check-app-update">Check for update</button>
      <button type="button" data-action="update-open-notes" id="update-open-notes">Update and open Notes</button></div>
      <p class="muted" id="settings-update-status" role="status"></p></section><h2>Your notebook, backed up</h2><p>Local storage is not a backup. Export your trips, saved places, private reel lists, notes and spending before travelling, changing devices or clearing browser storage.</p><div class="actions"><button class="primary" data-action="export-all">Export full backup</button><button data-action="export-backup-zip">Backup + offline source ZIP</button><button data-action="import">Import / restore</button></div>${dayTools.recoveryHTML()}${offlineRegions.settingsHTML()}${stationTools.settingsSection()}${tramTools.settingsHTML()}${japanDepth.settingsSection()}${googleSettings(googleSettingsOpen)}<details open><summary>Preferences</summary><label>Colour theme<select id="setting-theme">${["system", "light", "dark"].map((v) => `<option ${state.settings.theme === v ? "selected" : ""}>${v}</option>`).join("")}</select></label><label>Default travel mode for new segments<select id="setting-mode">${["walk", "train", "drive"].map((v) => `<option ${state.settings.defaultMode === v ? "selected" : ""}>${v}</option>`).join("")}</select></label><p>Change day-length, late-finish and long-walk warnings from a trip’s Planning assumptions panel.</p></details><details><summary>Sources and updates</summary><div id="source-status">${renderSourceStatus()}</div><p>Snapshots are generated from the existing source pipelines. This planner never scrapes. Export time is not venue verification time. A changed feed never silently replaces your saved or scheduled place snapshots.</p><button data-action="refresh-preview">Review saved source changes</button></details><details><summary>Offline use and installation</summary><p>Open online, then in iPhone Safari choose Share → Add to Home Screen. The app and saved trips can work offline before optional sources finish downloading. Discover data is available offline after its first successful load on this device. Use Regional offline maps to download one of the available orientation maps. Earlier Shopping releases are available offline on devices that already retained them. A fresh device loads the current release. The standard street-map background needs a connection. Downloaded regional maps are available separately.</p><p>Browser storage can be evicted. Keep a JSON backup outside this browser. Physical iPhone installation and real GPS still need device verification.</p></details><details><summary>Search services and privacy</summary><p>Map search checks the enabled layers and downloaded data locally. If you submit an online lookup, Photon receives the query. The map search pin is temporary. <a href="https://github.com/komoot/photon#demo-server" target="_blank" rel="noopener">Photon service terms</a></p><p>Nominatim searches for manual stop and origin entry occur only when you submit. Cached results and manual entry remain available. Use the public search endpoint on only one actively searching device. Browser throttling cannot enforce the application-wide one-request-per-second limit across phones.</p><p>Do not submit confidential addresses. GPS is used locally. External direction links open a third-party map. Trips are stored on this device. A paired Foods in Japan list checks your private service when Planner opens.</p><a href="https://operations.osmfoundation.org/policies/nominatim/" target="_blank" rel="noopener">Nominatim policy</a><p><a href="https://operations.osmfoundation.org/policies/tiles/" target="_blank" rel="noopener">OpenStreetMap tile policy</a></p></details><details><summary>Saved flags from the standalone maps</summary><p>Open each standalone map on the browser where you saved places, choose Export saved / visited, then import that JSON here. Default merge keeps any true flag. Differing values are previewed; unknown IDs remain for later matching. There is no automatic cross-origin sync.</p><div class="actions"><a class="button" href="https://saunachelin-field-guide.wittycob1.chatgpt.site/app/" target="_blank" rel="noopener">Sauna map</a><a class="button" href="https://japan-food-award-map-lm.wittycob1.chatgpt.site/" target="_blank" rel="noopener">Food map</a></div></details><p class="attribution">旅のしおり · Japan Trip Planner ${esc(appVersion)}<br><a href="./icons/map/credits.html" target="_blank" rel="noopener">Map icon credits</a><br>Leaflet and MarkerCluster are bundled locally. © OpenStreetMap contributors. Award facts retain their original source links. Budget and fare estimates use the amounts you enter.</p></section>`;
  tramTools.wireSettings();
  appUpdates?.sync();
  $("google-key-form").onsubmit = event => {
    event.preventDefault();
    try {
      saveGoogleMapsKey(event.target.elements.browserKey.value);
      event.target.reset();
      location.reload();
    } catch (error) { $("google-key-error").textContent = error.message; }
  };
  $("remove-google-key")?.addEventListener("click", () => {
    try {
      saveGoogleMapsKey(null);
      location.reload();
    } catch (error) { $("google-key-error").textContent = error.message; }
  });
  $("setting-theme").onchange = (e) =>
    commit((s) => (s.settings.theme = e.target.value));
  $("setting-mode").onchange = (e) =>
    commit((s) => (s.settings.defaultMode = e.target.value));
}
function thresholds() {
  const t = trip();
  if (!t) return;
  const labels = {
    dayMinutes: "Excessive day length (minutes)",
    lateFinishMinute: "Late finish (Japan time)",
    longWalkMinutes: "Long walk (minutes)",
    longWalkKm: "Long walk (straight-line km)",
    longTrainKm: "Long train reminder (straight-line km)",
  };
  modal(
    "Trip warning thresholds",
    `<form>${Object.entries(labels)
      .map(
        ([k, label]) =>
          `<label>${label}<input name="${k}" type="${k === "lateFinishMinute" ? "time" : "number"}" ${k === "lateFinishMinute" ? "" : 'min="0.01" step="' + (k.endsWith("Km") ? "0.1" : "1") + '"'} value="${k === "lateFinishMinute" ? hhmm(t.thresholds[k]) : t.thresholds[k]}"></label>`,
      )
      .join(
        "",
      )}<p>These are planning hints, not promises of feasibility.</p>${footer("Save thresholds")}</form>`,
    () =>
      setupForm(async (f) => {
        const result = Object.fromEntries(
          Object.keys(labels).map((k) => [
            k,
            k === "lateFinishMinute" ? timeMinute(val(f, k)) : +val(f, k),
          ]),
        );
        if (
          await commit(
            (s) => (s.trips.find((x) => x.id === t.id).thresholds = result),
          )
        )
          close();
      }),
  );
}
const lastUpdatedTripKey = "japan-last-trip-update-context";
function importDialog(cachedData = null, offerUpdate = screen === "settings") {
  modal(
    "Import a backup or saved flags",
    `<p>Choose a versioned JSON file and review it before saving.</p><label>JSON file<input id="import-file" type="file" accept=".json,application/json"></label><p id="form-error" role="alert" class="form-error"></p><div id="import-preview"></div>`,
    () => {
      const input = $("import-file"), output = $("import-preview"), status = $("form-error");
      let generation = 0;
      const draw = async load => {
        const request = ++generation;
        const current = () => input.isConnected && $("dialog").open && request === generation;
        output.replaceChildren();
        status.textContent = "";
        try {
          const data = await load();
          if (!data) return;
          const preview = await previewImport(state, data);
          if (!current()) return;
          const sources = new Set((data.trips ?? []).map(trip => trip.id));
          const matches = new Map();
          if (offerUpdate && !preview.legacy) {
            const recorded = await Promise.all(state.trips.map(async saved => [saved, await DB.readTripUpdateBase(saved.id)]));
            if (!current()) return;
            for (const [saved, record] of recorded) {
              if (sources.has(saved.id)) matches.set(saved.id, {saved, record});
              else if (sources.has(record?.related?.sourceTripId)) matches.set(saved.id, {saved, record, related:true});
            }
          }
          const viewed = trip();
          const matchingOpen = matches.has(activeTrip);
          const possibleLink = offerUpdate && !preview.legacy && viewed && !matchingOpen &&
            data.trips.some(fileTrip => fileTrip.createdAt === viewed.createdAt);
          output.innerHTML = `<div class="notice">${esc(preview.message)}</div>
            ${preview.already ? `<p>This exact file was already imported.${matches.size ? " You can still review an update to a matching trip." : ""}</p>` : ""}
            ${preview.legacy ? '<label>For differing flags<select id="flag-policy"><option value="merge">Keep any true flag (recommended)</option><option value="local">Keep current values</option><option value="incoming">Use incoming values</option></select></label>' : ""}
            ${matches.size ? `<label><span id="import-target-label">Saved trip to update</span><select id="import-update-target" aria-labelledby="import-target-label">
              ${possibleLink ? '<option value="" selected>Choose a saved trip</option>' : ""}
              ${[...matches.values()].map(({saved, related}) =>
              `<option value="${esc(saved.id)}" ${saved.id === activeTrip ? "selected" : ""}>${esc(saved.name)} · ${esc(saved.startDate)} through ${esc(saved.endDate)}${related ? " · linked copy" : ""}</option>`).join("")}</select></label>
              ${!matchingOpen && viewed ? `<p class="notice">You last viewed ${esc(viewed.name)}. Review the destination above before updating.</p>` : ""}
              <p>An in-place update changes the selected saved trip. A regular import makes copies of differing matches.</p>` : ""}
            ${possibleLink ? `<p>To update ${esc(viewed.name)} from this file, verify its earlier import first.</p>` : ""}
            <div class="actions">${possibleLink ? '<button id="link-trip-update" class="primary">Verify the selected copy</button>' : ""}
            ${matches.size ? '<button id="review-trip-update" class="primary">Review trip update</button>' : ""}
            <button id="confirm-import" ${matches.size || possibleLink ? "" : 'class="primary"'}>${preview.already ? "Close" :
              preview.conflicts && offerUpdate ? "Import as copy" : "Confirm import"}</button></div>`;
          const back = () => importDialog(data, offerUpdate);
          if ($("link-trip-update")) $("link-trip-update").onclick = () => verifyCopyForUpdate(data, viewed, back);
          if ($("review-trip-update")) $("review-trip-update").onclick = () => {
            const tripId = $("import-update-target").value;
            try {
              if (pending) throw Error("Resolve the pending save error before updating a trip.");
              const target = matches.get(tripId);
              if (!target) throw Error("Choose the saved trip you want to review.");
              if (target.related) reviewLinkedCopy(data, tripId, target.record, back);
              else reviewTripUpdate(data, tripId, target.record?.trip ? target.record : null, back, target.record);
            } catch (err) {
              if (current()) status.textContent = err.message;
            }
          };
          $("confirm-import").onclick = async () => {
            if (preview.already) return close();
            const policy = $("flag-policy")?.value || "merge";
            const copies = new Map(), spendingToMerge = [];
            const tripUpdateBases = preview.legacy ? [] : data.trips
              .filter(trip => !state.trips.some(saved => saved.id === trip.id))
              .map(trip => [trip.id, tripUpdateBase(data, trip.id)]);
            if (await commit(s => {
              mergeImport(s, data, preview, policy, (copyId, link) => {
                copies.set(link.sourceTripId,{...link,id:copyId});
                const projected = projectCopyUpdate(data, copyId, link);
                tripUpdateBases.push([copyId, { related: {
                  ...projected.link, baseline:tripUpdateBase(projected.data, copyId),
                } }]);
              });
              spendingToMerge.push(...remapSpending(data.spending ?? [],copies));
            }, { tripUpdateBases, notesToMerge: data.notes ?? [], spendingToMerge, reelsToMerge:data.reelList })) {
              if (data.reelList) await reelsPanel.load();
              close();
              toast("Import saved. Existing edits preserved.");
            }
          };
        } catch (err) {
          if (current()) status.textContent = err.message;
        }
      };
      input.onchange = () => draw(async () => {
        const file = input.files[0];
        if (!file) return null;
        if (file.size > 20 * 1024 * 1024) throw Error("File exceeds 20 MiB.");
        return parseJSON(await file.text());
      });
      if (cachedData) void draw(() => cachedData);
    },
  );
}

function verifyCopyForUpdate(data, viewed, back) {
  modal("Verify the selected copy", `<form class="plan-dialog">
    <p><strong>Destination</strong> ${esc(viewed.name)} · ${esc(viewed.startDate)} through ${esc(viewed.endDate)}</p>
    <p>Choose the earlier JSON file you previously imported to create this copy. Planner checks its import history, trip identity and visit matches before showing the update.</p>
    <label>Earlier import file<input name="earlier" type="file" accept=".json,application/json" required></label>
    <div class="actions"><button id="trip-link-back" type="button">Back to import</button></div>
    ${footer("Verify and review update")}</form>`, () => {
    const editor = $("dialog-body").querySelector("form");
    $("trip-link-back").onclick = back;
    setupForm(async values => {
      const file = values.get("earlier");
      if (!file?.size || file.size > 20 * 1024 * 1024) throw Error("Choose a backup JSON file under 20 MiB.");
      const earlier = parseJSON(await file.text());
      const previous = await previewImport(state, earlier);
      if (!editor.isConnected || !$("dialog").open) return;
      if (previous.legacy || !previous.already)
        throw Error("This exact earlier file does not appear in this browser’s import history.");
      const sourceIds = new Set(earlier.trips.filter(trip => trip.createdAt === viewed.createdAt).map(trip => trip.id));
      const common = data.trips.filter(trip => sourceIds.has(trip.id));
      if (common.length !== 1) throw Error("The earlier file does not identify one matching source trip for this copy.");
      const link = legacyCopyLink(state, earlier, viewed.id, common[0].id);
      const projected = projectCopyUpdate(earlier, viewed.id, link);
      const old = await DB.readTripUpdateBase(viewed.id);
      if (editor.isConnected && $("dialog").open) reviewLinkedCopy(data, viewed.id, {
        ...old, related: { ...projected.link, baseline:tripUpdateBase(projected.data, viewed.id) },
      }, back);
    });
  });
}

function reviewLinkedCopy(data, copyId, record, back) {
  const projected = projectCopyUpdate(data, copyId, record.related);
  reviewTripUpdate(projected.data, copyId, record.related.baseline, back, record, projected.link);
}

function reviewTripUpdate(data, tripId, baseline, back, record, link = null) {
  const reviewed = state;
  const review = previewTripUpdate(reviewed, data, tripId, baseline, new Set(link?.protectedLocal));
  review.linkedCopy = !!link;
  const previousDay = activeTrip === tripId ? day() : null;
  showTripUpdate(review, {
    modal, esc, back,
    exportBefore: () => download(backup(reviewed, tripId), "japan-trip-before-update.json"),
    async apply(choices) {
      if (state !== reviewed) throw Error("This trip changed after you opened the preview. Go back and review it again.");
      if (pending) throw Error("Resolve the pending save error before updating a trip.");
      const latest = review.older ? baseline : tripUpdateBase(data, tripId);
      const stored = link ? { ...record, related:{ ...link, baseline:latest } } : { ...record, ...latest };
      const tripUpdateBases = [[tripId, stored]];
      if (!await commit(s => applyTripUpdate(s, data, review, choices), { redraw:false, tripUpdateBases })) return false;
      const selectedDay = dayAfterTripUpdate(state, tripId, previousDay);
      close();
      if (selectedDay) {
        try { localStorage.setItem(lastUpdatedTripKey, JSON.stringify({ tripId, dayId:selectedDay.id })); } catch {}
        openDay(selectedDay.id);
      }
      toast("Updated this trip" + (previousDay && selectedDay?.date !== previousDay.date ? " · opened the nearest saved date." : "."));
      return true;
    },
  });
}
function refreshPreview() {
  const changes = state.places
    .map((local) => ({
      local,
      current: allPlaces().find((p) => p.key === local.snapshot.key),
    }))
    .filter(
      (x) => x.current && canonical(x.current) !== canonical(x.local.snapshot),
    );
  modal(
    "Review source changes",
    `<p>${changes.length} saved place snapshots differ from the current feeds. Local field overrides and scheduled visits stay unchanged unless explicitly selected.</p>${
      changes
        .map(
          ({ local, current }) =>
            `<details><summary>${esc(M.name(current))}</summary><p>Changed fields: ${Object.keys(
              current,
            )
              .filter(
                (k) => canonical(current[k]) !== canonical(local.snapshot[k]),
              )
              .map(esc)
              .join(
                ", ",
              )}</p><label class="check"><input type="checkbox" data-refresh-place="${local.id}">Refresh saved snapshot (keep overrides)</label>${state.stops
              .filter((st) => st.placeId === local.id)
              .map(
                (st) =>
                  `<label class="check"><input type="checkbox" data-refresh-stop="${st.id}">Refresh visit: ${esc(state.days.find((d) => d.stopIds.includes(st.id))?.date || "Unassigned")} — ${esc(M.name(M.visitPlace(st)))}</label>`,
              )
              .join(
                "",
              )}<p>Coordinates: ${local.snapshot.location.lat ?? "unknown"}, ${local.snapshot.location.lng ?? "unknown"} → ${current.location.lat ?? "unknown"}, ${current.location.lng ?? "unknown"}</p><details><summary>Field differences</summary><pre>${esc(JSON.stringify({ before: local.snapshot, after: current }, null, 2))}</pre></details></details>`,
        )
        .join("") ||
      "<p>No saved source changes to apply. Missing source IDs remain preserved.</p>"
    }<button id="apply-refresh" class="primary" ${changes.length ? "" : "disabled"}>Apply selected changes</button>`,
    () => {
      $("apply-refresh").onclick = async () => {
        const places = [
            ...document.querySelectorAll("[data-refresh-place]:checked"),
          ].map((x) => x.dataset.refreshPlace),
          stops = [
            ...document.querySelectorAll("[data-refresh-stop]:checked"),
          ].map((x) => x.dataset.refreshStop);
        if (
          await commit((s) => {
            for (const { local, current } of changes) {
              if (places.includes(local.id)) {
                const l = s.places.find((x) => x.id === local.id);
                for (const st of s.stops.filter((st) => st.placeId === l.id)) {
                  if (
                    !Object.hasOwn(st, "sourceDatasetVersion") &&
                    canonical(st.placeSnapshot) === canonical(M.effective(l))
                  )
                    st.sourceDatasetVersion =
                      l.sourceRef?.datasetVersion || null;
                }
                l.snapshot = M.clone(current);
                l.sourceRef = {
                  key: current.key,
                  sourceId: current.sourceId,
                  datasetVersion: sourceVersion(current),
                };
                l.updatedAt = M.now();
              }
              for (const st of s.stops.filter(
                (x) => x.placeId === local.id && stops.includes(x.id),
              )) {
                st.placeSnapshot = M.clone(current);
                st.sourceDatasetVersion = sourceVersion(current);
              }
            }
          })
        ) {
          close();
          toast(
            "Selected snapshots updated. Check any stale travel overrides.",
          );
        }
      };
    },
  );
}
document.addEventListener("click", async (e) => {
  const button = e.target.closest("#content [data-action], #map-stage [data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (Object.hasOwn(dayTools.actions, action)) {
      await dayTools.actions[action](id);
      return;
    }
    if (Object.hasOwn(offlineRegions.actions, action)) {
      await offlineRegions.actions[action](id);
      return;
    }
    for (const feature of [stationTools, transitTools, calendar]) {
      if (Object.hasOwn(feature.actions, action)) {
        await feature.actions[action](id);
        return;
      }
    }
    if (await together.handle(action, id)) return;
    if (await japanDepth.handle(action, id)) return;
    if (await localPlanning.handle(action, id)) return;
    switch (action) {
      case "owner-account":
        ownerTrips.open();
        break;
      case "new-trip":
        editTrip();
        break;
      case "edit-trip":
        editTrip(state.trips.find((t) => t.id === id));
        break;
      case "open-trip":
        activeTrip = id;
        activeDay = trip().dayIds[0];
        navigate("day");
        break;
      case "trip-checks":
        showTripChecks(id ? state.trips.find(item => item.id === id) : trip());
        break;
      case "spending-expense":
        await spendingPanel.addExpense(id);
        break;
      case "check-app-update":
        if (appUpdates) await appUpdates.check();
        else toast("Update checks require service worker support in this browser.");
        break;
      case "update-open-notes":
        if (appUpdates) await appUpdates.openNotes();
        else navigate("notes");
        break;
      case "sample":
        await sample();
        break;
      case "select-day":
        useDayNavigation();
        activeDay = id;
        selected = null;
        render();
        break;
      case "add-city-area":
        cityAreas.addArea();
        break;
      case "add-area-location":
        cityAreas.addLocation();
        break;
      case "add":
        addDialog();
        break;
      case "fit-stop":
        fitStopPanel.choosePlace();
        break;
      case "edit-stop":
        editor({ stopId: id });
        break;
      case "now-mode":
        nowMode.open();
        break;
      case "edit-place-setting":
        nowMode.editSetting(id);
        break;
      case "check-visit-hours":
        checkVisitHours(id);
        break;
      case "edit-entrance":
        editEntrance(id);
        break;
      case "cancel-entrance-pin":
        finishEntrancePick();
        break;
      case "edit-place":
        editor({ placeId: id });
        break;
      case "apply-saved":
        applySavedDialog(id);
        break;
      case "save-visit": {
        const st = state.stops.find((x) => x.id === id),
          p = M.visitPlace(st);
        await commit((s) => {
          M.ensurePlace(s, p, sourceVersion(p));
          M.flag(s, p.key, "favourite", true);
        });
        toast("Place saved. Visit-specific edits remain on this visit.");
        break;
      }
      case "move":
        moveDialog(id);
        break;
      case "up":
      case "down": {
        const index = day().stopIds.indexOf(id) + (action === "up" ? -1 : 1);
        await commit((s) => M.moveStop(s, id, activeDay, index));
        break;
      }
      case "remove-stop":
        modal(
          "Remove this visit?",
          `<p>This removes the visit, its notes and any journal photos. Export the photos separately before deleting if you want to keep them.</p><button id="confirm-remove" class="danger">Remove visit</button>`,
          () => {
            $("confirm-remove").onclick = async () => {
              if (await commit((s) => M.removeStop(s, id))) close();
            };
          },
        );
        break;
      case "replan-remaining":
        phonePlan.open();
        break;
      case "undo-remaining":
        await phonePlan.undo();
        break;
      case "auto-plan":
        autoPlanDialog();
        break;
      case "undo-plan":
        await undoDayPlan();
        break;
      case "travel":
        travelDialog(id);
        break;
      case "reset-travel":
        await commit((s) => {
          const seg = s.segments.find((x) => x.toStopId === id);
          seg.manualMinutes = null;
          seg.overrideFingerprint = null;
          delete seg.routeCheck;
        });
        break;
      case "expand-directions":
        directionsExpanded = !directionsExpanded;
        render();
        break;
      case "directions-to-place": {
        const place = findPlace(id);
        if (place) plannerDirections({to:place});
        break;
      }
      case "directions":
        navigationDialog(id);
        break;
      case "show-all-layers":
        visibleLayers = layerPreferences();
        saveLayers();
        render();
        break;
      case "fit-discover":
        fitDiscovery();
        break;
      case "close-inspector":
        closePlaceInspector();
        break;
      case "inspector-details":
        openInspectorDetails(id);
        break;
      case "show-stop":
      case "show-place":
        showPin(id);
        break;
      case "handoff-day":
        selectedExport.clear();
        selectedOrigins.clear();
        for (const id of day()?.stopIds || []) {
          const st = state.stops.find((s) => s.id === id);
          selectedExport.set(id, M.visitPlace(st));
          selectedOrigins.set(id, originFor(M.visitPlace(st), st));
        }
        handoffDialog();
        break;
      case "export-selected":
        handoffDialog();
        break;
      case "export-osm-version":
        await exportOSMSource(id);
        break;
      case "export-osm-source":
        await exportOSMSource();
        break;
      case "export-backup-zip":
        await exportBackupZip();
        break;
      case "export-trip-zip":
        await exportBackupZip(activeTrip);
        break;
      case "export-trip":
        download(backup(state, activeTrip), "japan-trip.json");
        break;
      case "export-all":
        download(await fullBackup(state), "japan-trips-backup.json");
        break;
      case "import":
        importDialog();
        break;
      case "discover-source":
      case "source":
        switchSource(id);
        if (action === "discover-source") {
          visibleLayers[layerId(id)] = true;
          saveLayers();
          if (!origins().length) discover.radius = 0;
          navigate("discover");
        } else render();
        break;
      case "reset-filters": {
        const layer = layerId(discover.source);
        if (choiceLayers.includes(layer)) {
          visibleChoices[layer] = chooseAll(true);
          saveLayerChoices();
        }
        discover = {
          ...discover,
              formats: [],
          shopCategories: [],
          years: [],
              region: "",
          prefecture: "",
          listId: "",
          radius: 0,
          first: false,
          hof: false,
          multi: false,
          special: true,
          saved: false,
          visited: false,
          includeScheduled: false,
          includeClosed: false,
        };
        render();
        break;
      }
      case "origin":
        originDialog();
        break;
      case "gps":
        gps();
        break;
      case "map-add-to-area":
        cityAreas.fromMap(findPlace(id));
        break;
      case "add-place":
        await addPlace(findPlace(id));
        break;
      case "fit-place": {
        const place = findPlace(id);
        if (place) fitStopPanel.open(place);
        break;
      }
      case "save-place":
      case "visited": {
        const p = findPlace(id),
          field = action === "visited" ? "visited" : "favourite",
          value = !effectiveFlag(state.flags, id, shoppingAliases)[field];
        await commit((s) => {
          M.ensurePlace(s, p, sourceVersion(p));
          setBranchFlag(s, id, field, value, shoppingAliases);
        });
        toast(
          value ? "Saved in this browser" : "Flag removed; trip visits kept.",
        );
        break;
      }
      case "discover":
        navigate("discover");
        break;
      case "thresholds":
        thresholds();
        break;
      case "refresh-preview":
        refreshPreview();
        break;
    }
  } catch (err) {
    toast(err.message);
  }
});
$("panel-toggle").onclick = () => {
  if (inspectorShown && compactMap.matches) {
    closePlaceInspector();
    collapsedPanels.delete(screen);
    $("panel-toggle").focus();
  } else if (!collapsedPanels.delete(screen)) collapsedPanels.add(screen);
  syncPanel();
};
for (const link of document.querySelectorAll("[data-tab]")) {
  link.addEventListener("click", () => {
    collapsedPanels.delete(link.dataset.tab);
    if (link.dataset.tab === screen) {
      if (compactMap.matches) inspectorShown = false;
      renderPlaceInspector();
    }
  });
}
document.querySelector(".skip").addEventListener("click", e => {
  e.preventDefault();
  if (inspectorShown && compactMap.matches) closePlaceInspector();
  collapsedPanels.delete(screen);
  syncPanel();
  $("content").focus();
});
$("theme").onclick = () =>
  commit(
    (s) => (s.settings.theme = s.settings.theme === "dark" ? "light" : "dark"),
  );
window.addEventListener("hashchange", render);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && dropAction?.kind === "entrance") {
    e.preventDefault();
    finishEntrancePick();
  } else if (e.key === "Escape" && inspectorShown && !$("dialog").open) {
    e.preventDefault();
    closePlaceInspector();
  }
});
window.addEventListener("online", connection);
window.addEventListener("offline", connection);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);
compactMap.addEventListener("change", () => { if (ready) syncPanel(); });
function connection() {
  $("connection").textContent = navigator.onLine ? "" : "Offline";
  googleMap?.refresh();
}
connection();
window.addEventListener("beforeunload", (e) => {
  if (busy || pending || notesPanel.unloadRisk()) {
    e.preventDefault();
    e.returnValue = "";
  }
});
function unavailableUpdates() {
  appUpdates = { check() {}, openNotes:() => navigate("notes"), sync() {
    const check = $("check-app-update"), open = $("update-open-notes"), status = $("settings-update-status");
    if (check) check.disabled = true;
    if (open) open.textContent = "Open Notes";
    if (status) status.textContent = "Update checks are unavailable in this browser.";
  }};
  appUpdates.sync();
}
async function serviceWorker() {
  if (!("serviceWorker" in navigator)) { unavailableUpdates(); return; }
  const workers = navigator.serviceWorker;
  let startingController = workers.controller;
  try {
    const reg = await workers.register("sw.js");
    if (typeof reg?.update !== "function" || typeof reg.addEventListener !== "function") {
      unavailableUpdates();
      return;
    }
    const banner = $("update"), button = $("update-now"), status = $("update-status");
    let applying = false;
    let reloading = false;
    let checking = false;
    let settingStatus = "";
    let controllerChanged;
    const activated = () =>
      startingController && workers.controller && startingController !== workers.controller;
    const available = () => Boolean(activated() || (reg.waiting && workers.controller));
    const show = () => {
      banner.hidden = !applying && !available();
      button.disabled = applying;
      const checkButton = $("check-app-update"), notesButton = $("update-open-notes");
      if (checkButton) checkButton.disabled = applying || checking;
      if (notesButton) notesButton.disabled = applying || checking;
      const output = $("settings-update-status");
      if (output) output.textContent = settingStatus || (available() ? "An update is ready." : "");
    };
    const message = text => {
      settingStatus = text;
      status.textContent = text;
      show();
    };
    async function check() {
      if (checking || applying) return false;
      if (available()) { message("An update is ready."); return true; }
      if (!navigator.onLine) { message("Connect to the internet to check for an update."); return false; }
      checking = true;
      message("Checking for an update…");
      try {
        await reg.update();
        const worker = reg.installing;
        if (worker) {
          const state = await new Promise(resolve => {
            const done = () => {
              clearTimeout(timeout);
              worker.removeEventListener("statechange", changed);
              resolve(worker.state);
            };
            const changed = () => {
              if (["installed","activated","redundant"].includes(worker.state)) done();
            };
            const timeout = setTimeout(done, 22000);
            worker.addEventListener("statechange", changed);
            changed();
          });
          if (state === "redundant") throw Error("Update installation failed");
          if (!["installed","activated"].includes(state)) {
            message("The update is still installing. Try again shortly.");
            return false;
          }
        }
        message(available() ? "An update is ready." : `Planner ${appVersion} is up to date.`);
        return true;
      } catch {
        message("Could not check for an update. Reconnect and try again.");
        return false;
      } finally {
        checking = false;
        show();
      }
    }
    const saved = async () => {
      while (busy) {
        message("Finishing your save…");
        if (!await saveComplete) break;
      }
      if (pending || busy || !$("error").hidden) {
        message("Resolve the save error above before reloading.");
        return false;
      }
      if (notesPanel.unloadRisk()) {
        message("Finish saving your note before reloading.");
        return false;
      }
      if ($("dialog").open || dropAction) {
        message("Finish or close the current editor before reloading.");
        return false;
      }
      return true;
    };
    async function apply(target = null) {
      if (applying) return;
      applying = true;
      show();
      try {
        if (!await saved()) return;
        if (!activated()) {
          message("Preparing the update…");
          const waiting = reg.waiting;
          let timeout;
          const activation = new Promise(resolve => {
            controllerChanged = () => resolve(true);
            timeout = setTimeout(() => resolve(false), 8000);
          });
          let didActivate;
          try {
            // A different tab may activate this worker before our message arrives.
            if (waiting?.state === "installed") waiting.postMessage({ type: "ACTIVATE" });
            didActivate = activated() || await activation;
          } finally {
            clearTimeout(timeout);
            controllerChanged = null;
          }
          if (!didActivate) {
            message("The update is taking longer than expected. Try again.");
            return;
          }
        }
        if (!await saved()) return;
        message("Reloading…");
        if (target) history.replaceState(history.state, "", "#" + target);
        location.reload();
        reloading = true;
      } catch {
        message("Could not activate the update. Try again.");
      } finally {
        if (!reloading) applying = false;
        show();
      }
    }
    button.onclick = () => apply();
    appUpdates = { check, sync:show, async openNotes() {
      if (!available() && navigator.onLine && !await check()) return;
      if (available()) await apply("notes");
      else navigate("notes");
    }};
    workers.addEventListener("controllerchange", () => {
      if (!startingController) startingController = workers.controller;
      if (activated()) {
        controllerChanged?.();
        if (!applying && !checking) message("An update is ready.");
      }
      show();
    });
    const watchInstall = () => {
      const worker = reg.installing;
      const check = () => {
        if (available() && !applying && !checking) message("An update is ready.");
        else show();
        if (worker?.state === "redundant" && !reg.waiting)
          toast("Offline setup did not finish. Reopen online to retry.");
      };
      worker?.addEventListener("statechange", check);
      check();
    };
    watchInstall();
    reg.addEventListener("updatefound", watchInstall);
  } catch (e) {
    unavailableUpdates();
    toast("Offline shell setup failed. Local trips still save; retry online.");
  }
}
async function loadConfig() {
  const fetchConfig = (url, options) => fetch(url, { ...options, cache: "no-store" });
  const { text } = await readBounded("config.json", 16 * 1024, null, fetchConfig, 5000);
  const value = parseJSON(text);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid service configuration");
  return {
    tilesUrl: serviceUrl(value.tilesUrl),
    nominatimUrl: serviceUrl(value.nominatimUrl),
    mapLookupUrl: serviceUrl(value.mapLookupUrl),
    personalSingleDevice: value.personalSingleDevice === true,
  };
}

function serviceUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value, location.href);
    return ["https:", "http:"].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
}

// Search boxes: Japanese (IME) composition is never interrupted. While a
// composition is active nothing re-renders; the search runs once it ends.
let composingSearch = null,
  pendingAfterComposition = null;
function searchBox(input, delay, store, run) {
  if (!input) return;
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (composingSearch === input || !input.isConnected) return;
      run();
    }, delay);
  };
  input.addEventListener("compositionstart", () => {
    composingSearch = input;
    clearTimeout(timer);
  });
  input.addEventListener("compositionend", (e) => {
    if (composingSearch === input) composingSearch = null;
    store(e.target.value);
    const pending = pendingAfterComposition;
    pendingAfterComposition = null;
    if (pending) pending();
    else schedule();
  });
  input.addEventListener("input", (e) => {
    store(e.target.value);
    if (e.isComposing || composingSearch === input) {
      clearTimeout(timer);
      return;
    }
    schedule();
  });
}
// Re-render the screen and put focus, caret and selection back in the search
// box the user was typing in.
function keepCaret(fn) {
  return () => {
    const field = document.activeElement;
    if (!field?.matches?.("#local-search, #spots-search")) return fn();
    const start = field.selectionStart,
      end = field.selectionEnd,
      dir = field.selectionDirection || "none";
    fn();
    const input = $(field.id);
    if (!input) return;
    input.focus({ preventScroll: true });
    try {
      input.setSelectionRange(start, end, dir);
    } catch {}
  };
}

function refreshSourceView() {
  if (screen === "settings") {
    $("source-status").innerHTML = renderSourceStatus();
    return;
  }
  if (!["discover", "spots"].includes(screen)) return;
  // Saved Spots: a feed that finishes loading only changes the results.
  if (screen === "spots" && refreshSpotsResults()) return;
  if (composingSearch?.isConnected) {
    pendingAfterComposition = keepCaret(render);
    return;
  }
  keepCaret(render)();
}

async function refreshFeed(namespace, path) {
  const show = (feed, status) => {
    feeds[namespace] = feed;
    sourceLoad[namespace] = status;
    refreshSourceView();
  };
  try {
    const { value, error } = await DB.feed(namespace, path, cached => show(cached, "cached"));
    show(value, error ? "cached" : "ready");
  } catch {
    sourceLoad[namespace] = "unavailable";
    refreshSourceView();
  }
}

function refreshSources() {
  void refreshFeed("saunachelin", "../data/saunas.v1.json");
  void refreshFeed("tabelog", "../data/food.v1.json");
  void loadConfig().then(value => {
    config = value;
    addBasemap();
  }).catch(() => {});
  DB.shoppingCurrentSources((id, result) => {
    const key = id === "osm" ? "shopping:osm" : "shopping";
    if (result) {
      sourcePackageNotices[id] = result.notices;
      sourcePackageRoots[id] = result.offerRoot || null;
      sourceLicenseTexts = Object.assign(
        {},
        ...Object.values(sourcePackageNotices),
      );
      feeds[key] = result.feed;
      if (id === "overture") shoppingAliases = aliasIndex(result.aliases);
      sourceLoad[key] = result.error ? "cached" : "ready";
    } else sourceLoad[key] = "unavailable";
    refreshSourceView();
  }).catch(() => {
    for (const key of ["shopping", "shopping:osm"])
      if (sourceLoad[key] === "loading") sourceLoad[key] = "unavailable";
    refreshSourceView();
  });
}

try {
  await DB.open();
  state = await DB.load();
  await tramTools.load();
  try {
    const context = JSON.parse(pref("japan-trip-context") || localStorage.getItem(lastUpdatedTripKey));
    activeTrip = context?.tripId ?? null;
    activeDay = context?.dayId ?? null;
  } catch {}
  theme();
  ready = true;
  ownerTrips.start();
  render();
  void serviceWorker();
  void offlineRegions.load();
  void stationTools.loadCached();
  void reelsPanel.start();
  refreshSources();
} catch (e) {
  ready = true;
  $("content").innerHTML =
    '<section class="narrow"><h1>Storage could not open</h1><p>No existing data was overwritten. Reload, check browser storage permissions, or restore a backup in another browser.</p></section>';
  error(e.message);
}
function pref(key, value) {
  try {
    if (value !== undefined) sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
$("dialog").addEventListener("click", (e) => {
  if (e.target.id !== "delete-trip") return;
  const id = $("dialog").dataset.trip;
  modal(
    "Delete this trip?",
    `<p>This removes its days, visits, travel overrides and visit journal photos. Saved Spots stay. Export a trip backup and any photos separately before deleting.</p><div class="actions"><button id="delete-export">Export trip</button><button id="delete-confirm" class="danger">Delete trip permanently</button></div>`,
    () => {
      $("delete-export").onclick = () =>
        download(backup(state, id), "japan-trip-before-delete.json");
      $("delete-confirm").onclick = async () => {
        if (await commit((s) => M.removeTrip(s, id))) {
          close();
          navigate("trips");
        }
      };
    },
  );
});
function applySavedDialog(placeId) {
  const p = state.places.find((x) => x.id === placeId),
    visits = state.stops.filter((st) => st.placeId === placeId);
  modal(
    "Apply saved place to visits",
    `<p>Refresh the selected visit snapshots from <strong>${esc(M.name(M.effective(p)))}</strong>. Each visit keeps its own field overrides, notes and duration. Changed coordinates can make manual travel times stale.</p>${visits.map((st) => `<label class="check"><input type="checkbox" data-apply-visit="${st.id}">${esc(state.days.find((d) => d.stopIds.includes(st.id))?.date || "Unassigned")} · ${esc(M.name(M.visitPlace(st)))}</label>`).join("") || "<p>No visits use this saved place.</p>"}<button id="apply-saved" class="primary" ${visits.length ? "" : "disabled"}>Apply to selected visits</button>`,
    () => {
      $("apply-saved").onclick = async () => {
        const selected = [
          ...document.querySelectorAll("[data-apply-visit]:checked"),
        ].map((x) => x.dataset.applyVisit);
        if (
          await commit((s) => {
            for (const st of s.stops.filter((x) => selected.includes(x.id))) {
              st.placeSnapshot = M.effective(p);
              st.sourceDatasetVersion = p.sourceRef?.datasetVersion || null;
            }
          })
        ) {
          close();
          toast("Selected visits refreshed. Notes and overrides preserved.");
        }
      };
    },
  );
}

function originalApps() {
  return `<div class="original-apps" aria-label="Original standalone apps"><a href="https://saunachelin-field-guide.wittycob1.chatgpt.site/app/" target="_blank" rel="noopener">Open original sauna app</a><a href="https://japan-food-award-map-lm.wittycob1.chatgpt.site/app/" target="_blank" rel="noopener">Open original food app</a></div>`;
}

function layersHTML(counts, options) {
  const layers = [
    ["sauna", "saunachelin", "Saunas"],
    ["food", "tabelog", "Food"],
    ["shopping", "shopping", "Shopping"],
  ];
  return `<section class="layer-controls" aria-label="Visible map layers"><div class="toolbar"><h2>Map layers</h2><button data-action="show-all-layers">Show all three</button></div><span class="map-sr-only" id="layer-help">Checked layers appear together on the map and in results.</span><div class="layer-options">${layers
    .map(([id, ns, label]) => {
      const status = sourceLoad[ns],
        feed =
          id === "shopping"
            ? shoppingPlaces().length
              ? { places: shoppingPlaces() }
              : feeds.shopping
            : feeds[ns];
      const hasChoices = Object.hasOwn(options, id);
      const none = hasChoices && options[id].length && options[id].every(({ key }) => !choiceVisible(visibleChoices[id], key));
      const detail = !feed
        ? status === "loading"
          ? "Loading…"
          : "Unavailable — reload online"
        : !visibleLayers[id]
          ? `Off · ${feed.places.length.toLocaleString("en-US")} loaded`
          : `${counts[id]?.located || 0} map matches${none ? (id === "food" ? " · No cuisines selected" : " · No brands selected") : ""}${counts[id]?.unknown ? ` · ${counts[id].unknown} without pins` : ""}${id === "shopping" ? " · source records may overlap" : ""}${status === "cached" ? " · cached data" : ""}`;
      return `<label class="layer-option"><span class="check"><input type="checkbox" data-layer="${id}" data-layer-focus="master-${id}" aria-describedby="layer-help layer-status-${id}" ${visibleLayers[id] ? "checked" : ""}>${label}</span><small id="layer-status-${id}" role="status">${esc(detail)}</small></label>`;
    })
    .join(
      "",
    )}</div><div class="layer-choice-panels">${choiceLayers.map(layer => layerChecklistHTML(layer, options[layer])).join("")}</div></section>`;
}
function bulkChoiceHTML(layer, scope, visible) {
  const label = visible ? "Select all" : "Clear all";
  return `<button type="button" data-layer-choice-bulk="${layer}" data-visible="${visible}" data-layer-focus="${scope}-${layer}-${visible}">${label}</button>`;
}
function choiceInputHTML(layer, scope, key, label, extra = "") {
  return `<label class="check"><input type="checkbox" data-layer-choice="${layer}" value="${esc(key)}"
    data-layer-focus="${scope}-${layer}-${esc(key)}" ${extra} ${choiceVisible(visibleChoices[layer], key) ? "checked" : ""}>${choiceSymbol(layer, key)}<span>${esc(label)}</span></label>`;
}
function layerChecklistHTML(layer, options) {
  const title = layer === "food" ? "Food cuisines" : "Shopping brands";
  const chosen = options.filter(({key}) => choiceVisible(visibleChoices[layer], key)).length;
  return `<details class="layer-choice-panel" id="layer-choices-${layer}"><summary data-layer-focus="summary-${layer}">
    ${title}${options.length ? ` <span>${chosen} of ${options.length} selected</span>` : ""}</summary>
    ${options.length ? `<div class="actions">${bulkChoiceHTML(layer, "main", true)}${bulkChoiceHTML(layer, "main", false)}</div>
    <div class="layer-choice-viewport"><div class="layer-choice-list" id="layer-list-${layer}" role="group"
      aria-label="${title} checklist" tabindex="0" data-layer-focus="list-${layer}">
      ${options.map(({key, label}) => choiceInputHTML(layer, "main", key, label)).join("")}</div>
      <input type="range" class="layer-choice-scrollbar" aria-label="Scroll ${title}" aria-orientation="vertical"
        aria-controls="layer-list-${layer}" data-layer-focus="scrollbar-${layer}" min="0" max="0" value="0" hidden></div>` :
      '<p class="muted">Choices appear when the source loads.</p>'}</details>`;
}
function updateChoiceScrollbar(list) {
  const bar = list.nextElementSibling;
  const maximum = list.scrollHeight - list.clientHeight;
  const offset = Math.round(list.scrollTop);
  bar.hidden = maximum <= 0;
  bar.max = Math.max(0, maximum);
  bar.value = offset;
  bar.setAttribute("aria-valuetext", offset <= 0 ? "Start of list" :
    offset >= maximum ? "End of list" : Math.round(100 * offset / maximum) + "% scrolled");
}
function wireLayerChoiceScrollbars() {
  choiceScrollObserver.disconnect();
  for (const list of document.querySelectorAll(".layer-choice-list")) {
    const bar = list.nextElementSibling;
    list.addEventListener("scroll", () => updateChoiceScrollbar(list), { passive: true });
    bar.oninput = () => { list.scrollTop = Number(bar.value); };
    bar.onkeydown = (event) => {
      const deltas = { ArrowUp: -40, ArrowDown: 40, PageUp: -list.clientHeight, PageDown: list.clientHeight };
      if (!Object.hasOwn(deltas, event.key) && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      list.scrollTop = event.key === "Home" ? 0 : event.key === "End" ? Number(bar.max) :
        list.scrollTop + deltas[event.key];
      updateChoiceScrollbar(list);
    };
    choiceScrollObserver.observe(list);
    updateChoiceScrollbar(list);
  }
}
function advancedCuisinesHTML(options) {
  return options.length ? `<h3>Food categories</h3><div class="actions">${bulkChoiceHTML("food", "advanced", true)}${bulkChoiceHTML("food", "advanced", false)}</div>
    <div class="grid2">${options.map(({key, label}) => choiceInputHTML("food", "advanced", key, label)).join("")}</div>` : "";
}
function shoppingPlaces() {
  return Object.entries(feeds)
    .filter(
      ([key, f]) =>
        f.source.namespace === "shopping" &&
        shoppingPackages[key === "shopping:osm" ? "osm" : "overture"],
    )
    .flatMap(([, f]) => f.places);
}
function shoppingSourcesHTML() {
  return `<div class="shopping-source-controls"><h3>Shopping sources</h3><p class="notice">Source records can describe the same shop. Counts are not unique or verified active stores.</p>${[
    ["overture", "shopping", "Main shopping data"],
    ["osm", "shopping:osm", "OpenStreetMap · ODbL"],
  ]
    .map(
      ([id, key, label]) =>
        `<label class="check"><input type="checkbox" data-shopping-package="${id}" ${shoppingPackages[id] ? "checked" : ""}>${label} · ${feeds[key]?.places.length || 0} records</label><small>${sourceLoad[key] === "loading" ? "Loading…" : sourceLoad[key] === "unavailable" ? "Unavailable — reload online" : `${sourceMatchCounts[key]?.located || 0} matching pins${sourceLoad[key] === "cached" ? " · cached data" : ""}`}</small>`,
    )
    .join(
      "",
    )}<label class="check"><input type="checkbox" data-shop-closed ${discover.includeClosed ? "checked" : ""}>Include source-recorded closed places</label><p class="muted">Unknown operation stays included. Hours are unverified references; partial addresses and approximate centres need checking.</p>${feeds["shopping:osm"] ? '<button data-action="export-osm-source">Download complete OSM source & notices</button>' : ""}</div>`;
}
function shoppingFiltersHTML() {
  const ps = shoppingPlaces();
  const categoryPlaces = ps.filter(
    (p) =>
      !discover.shopCategories?.length ||
      discover.shopCategories.includes(categoryFor(p.shopping.brandId)),
  );
  const formatPlaces = categoryPlaces.filter(
    (p) =>
      choiceVisible(visibleChoices.shopping, p.shopping.brandId),
  );
  return `${shoppingSourcesHTML()}<h3>Shopping categories</h3><div class="grid2">${Object.entries(
    shoppingCategories,
  )
    .filter(
      ([id]) =>
        id !== "other-shopping" ||
        ps.some((p) => categoryFor(p.shopping.brandId) === id),
    )
    .map(
      ([id, label]) =>
        `<label class="check"><input type="checkbox" data-shop-filter="shopCategories" value="${id}" ${(discover.shopCategories || []).includes(id) ? "checked" : ""}>${esc(label)} (${ps.filter((p) => categoryFor(p.shopping.brandId) === id).length})</label>`,
    )
    .join(
      "",
    )}</div><h3>Brands and formats</h3>${shoppingCoverageHTML(ps)}<p>Brands share the map-layer selection. With no formats selected, all formats are included.</p>
    <div class="actions">${bulkChoiceHTML("shopping", "advanced", true)}${bulkChoiceHTML("shopping", "advanced", false)}</div><div class="grid2">${[
      ...new Set(categoryPlaces.map(p => p.shopping.brandId)),
    ].sort().map(key => choiceInputHTML("shopping", "advanced", key,
      (Object.hasOwn(brands, key) ? brands[key] : key) + " (" + ps.filter(p => p.shopping.brandId === key).length + ")",
      'data-shop-filter="brands"')).join("")}</div><div class="grid2">${[
    ...new Set([
      ...formatPlaces.map((p) => p.shopping.formatId),
      ...(discover.formats || []),
    ]),
  ]
    .sort()
    .map(
      (v) =>
        `<label class="check"><input type="checkbox" data-shop-filter="formats" value="${esc(v)}" ${(discover.formats || []).includes(v) ? "checked" : ""}>${esc(Object.hasOwn(formats, v) ? formats[v] : v)}</label>`,
    )
    .join(
      "",
    )}</div>${ps.length ? "" : "<p>Shopping data is being prepared. No nationwide completeness is claimed.</p>"}`;
}
document.addEventListener("change", (e) => {
  if (e.target.id === "station-picker") {
    stationTools.select(e.target.value);
    document.getElementById("station-picker")?.focus({ preventScroll: true });
    return;
  }
  const key = e.target.dataset.exportKey;
  if (!key) return;
  if (e.target.checked) {
    const p = findPlace(key);
    selectedExport.set(key, p);
    selectedOrigins.set(key, originFor(p));
  } else {
    selectedExport.delete(key);
    selectedOrigins.delete(key);
  }
  render();
});

async function handoffDialog() {
  const places = [...selectedExport].map(([key, p], i) => ({
    selectionId: key,
    placeKey: p.key,
    name: M.name(p),
    address: p.address.ja,
    location: {
      lat: p.location.lat,
      lng: p.location.lng,
      confidence: p.location.confidence,
    },
    googlePlaceId: null,
  }));
  if (!places.length) {
    toast("Select places from the results first.");
    return;
  }
  modal(
    "Selected places for Google Maps",
    `<p>${places.length} places, in selection order. No automatic day planning or timetable calculation.</p><ol>${places.map((p) => `<li>${esc(p.name)}</li>`).join("")}</ol><label>Travel mode<select id="handoff-mode"><option value="walk">Walk</option><option value="train">Train / transit</option><option value="drive">Drive</option></select></label><div id="handoff-links"></div><div id="handoff-files"></div><p>To save a Google Maps list, open each place and choose Save in Google Maps. CSV is for manual My Maps import on a computer; it does not create a route or insert into a saved list.</p><div class="actions"><button id="selection-json">Export all as JSON</button><button id="selection-copy">Copy all places</button><button id="selection-clear">Clear selection</button></div>`,
    () => {
      $("selection-json").onclick = () =>
        download(
          {
            schemaVersion: 1,
            mode: $("handoff-mode").value,
            places,
            sourcePackages: places.map((p) => ({
              selectionId: p.selectionId,
              ...selectedOrigins.get(p.selectionId),
            })),
            dataLicenses: {
              ...(state.dataLicenses || {}),
              ...sourceLicenseTexts,
            },
          },
          "japan-selected-places.json",
        );
      $("selection-copy").onclick = () =>
        copy(
          places
            .map((p, i) => `${i + 1}. ${p.name} ${p.address || ""}`)
            .join("\n"),
        );
      $("selection-clear").onclick = () => {
        selectedExport.clear();
        selectedOrigins.clear();
        close();
        render();
      };
      const update = async () => {
        try {
          const module = await import("./core/handoff.js");
          if (!$("handoff-mode") || !$("handoff-files")) return;
          const input = {
            schemaVersion: 1,
            mode: $("handoff-mode").value,
            places,
          };
          const files = module.buildSelectionFiles(input);
          $("handoff-files").replaceChildren();
          for (const warning of files.warnings) {
            const text = document.createElement("p");
            text.className = "notice";
            text.textContent = warning;
            $("handoff-files").append(text);
          }
          const button = document.createElement("button");
          button.textContent = "Download CSV + JSON + licences (ZIP)";
          button.onclick = async () => {
            try {
              const bundleFiles = [],
                groups = selectionGroups(input),
                allNotices = { ...state.dataLicenses, ...sourceLicenseTexts };
              for (const [id, rows] of Object.entries(groups)) {
                if (!rows.length) continue;
                const component = module.buildSelectionFiles({
                  ...input,
                  places: rows,
                });
                const notices = Object.fromEntries(
                  Object.entries(allNotices).filter(([key]) =>
                    id === "osm"
                      ? key.startsWith("shopping:osm-")
                      : id === "overture"
                        ? !key.startsWith("shopping:osm-")
                        : false,
                  ),
                );
                for (const f of component.files)
                  bundleFiles.push({
                    name: "selections/" + id + "/" + f.name,
                    content: f.name.endsWith(".json")
                      ? JSON.stringify({
                          ...JSON.parse(f.content),
                          dataLicenses: notices,
                          sourcePackages: rows.map((p) => ({
                            selectionId: p.selectionId,
                            ...selectedOrigins.get(p.selectionId),
                          })),
                        })
                      : f.content,
                  });
              }
              bundleFiles.push({
                name: "ordered-selections.json",
                content: JSON.stringify({
                  ...input,
                  sourcePackages: places.map((p) => ({
                    selectionId: p.selectionId,
                    ...selectedOrigins.get(p.selectionId),
                  })),
                }),
              });
              bundleFiles.push({
                name: "README.txt",
                content:
                  "Independent source-labelled selection components; user selection order is in ordered-selections.json. OSM data component remains under ODbL1.0; main shopping data uses its supplied component notices. User itinerary/notes are separate. Complete source resources in this ZIP cover OSM only; no AllThePlaces raw-input archive is included. Source records may overlap and are not a unique-store census.",
              });
              for (const [name, content] of Object.entries(allNotices))
                bundleFiles.push({
                  name: "licenses/" + name.replace(/[^a-zA-Z0-9_.-]/g, "_"),
                  content,
                });
              const versions = places
                .filter((p) => p.placeKey.startsWith("shopping:osm:"))
                .map(
                  (p) => selectedOrigins.get(p.selectionId)?.feedDatasetVersion,
                );
              if (versions.some((v) => !v))
                throw Error(
                  "Exact historical OSM source version is unknown; JSON preserves original records and offers.",
                );
              bundleFiles.push(
                ...(await completeOSMFiles(versions, DB.osmVersion)),
              );
              saveZip(bundleFiles, "japan-selected-places.zip");
            } catch (e) {
              toast(e.message);
            }
          };
          $("handoff-files").append(button);
          for (const file of files.files)
            for (const warning of file.warnings) {
              const p = document.createElement("p");
              p.className = "muted";
              p.textContent = warning;
              $("handoff-files").append(p);
            }
          const routePlaces = places.map(p => {
            const entrance = state.stops.find(stop => stop.id === p.selectionId)?.entrance;
            return entrance ? { ...p, confirmedEntrance: { lat: entrance.lat, lng: entrance.lng } } : p;
          });
          const result = module.buildHandoff({ ...input, places: routePlaces });
          $("handoff-links").innerHTML =
            `${result.warnings.map((w) => `<p class="notice">${esc(w)}</p>`).join("")}${result.links.map((l) => (M.safeURL(l.url) ? `<p><a class="button" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a><small> ${l.selectionIds.length} selections covered</small>${l.warnings.map((w) => `<p class="notice">${esc(w)}</p>`).join("")}</p>` : "")).join("")}${result.unhandledSelectionIds.length ? `<p class="notice">${result.unhandledSelectionIds.length} selections need manual review; JSON and copy retain all places.</p>` : ""}`;
        } catch {
          $("handoff-links").textContent =
            "Maps links could not be prepared. JSON and copy retain every selection; check the selected place details.";
        }
      };
      $("handoff-mode").onchange = update;
      update();
    },
  );
}

function shoppingCoverageHTML(ps) {
  return `<details><summary>Shopping coverage and source quality</summary><p>These are sourced snapshot records, not a complete national store directory. Zero means no records in this snapshot, not no shops in Japan. Hours text is reference information, not a current opening guarantee. This staged feed has unresolved nearby duplicate and provider-ID candidates; records are not verified unique active branches.</p><div class="actions"><a class="button" href="help/shopping-coverage.md" target="_blank" rel="noopener">Coverage and data quality</a><a class="button" href="${esc(sourcePackageRoots.overture ? new URL("licenses/README.txt", sourcePackageRoots.overture).href : "../data/shopping-LICENSES/README.txt")}" target="_blank" rel="noopener">Main shopping data notices</a>${sourcePackageRoots.osm ? `<a class="button" href="${esc(new URL("ODbL-1.0.txt", sourcePackageRoots.osm).href)}" target="_blank" rel="noopener">OpenStreetMap licence</a><button data-action="export-osm-source">Complete OSM source</button>` : ""}</div><table class="coverage-table"><thead><tr><th>Brand</th><th>Records</th><th>Pins</th><th>Hours text</th></tr></thead><tbody>${Object.entries(
    brands,
  )
    .map(([id, label]) => {
      const rows = ps.filter((p) => p.shopping.brandId === id);
      return `<tr><th>${esc(label)}</th><td>${rows.length}</td><td>${rows.filter(M.located).length}</td><td>${rows.filter((p) => p.hoursText).length}</td></tr>`;
    })
    .join(
      "",
    )}</tbody></table><p>${esc(feeds.shopping?.source.attribution || "Shopping source validation pending.")}</p></details>`;
}
