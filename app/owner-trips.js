import { canonical, digest, guardTree, validateBackup } from "./core/contracts.js";
import { appVersion } from "./core/merge.js";
import { blank } from "./core/model.js";
import { privateOrigin } from "./reel-connection.js";

const sessionKey = "japan-planner-owner-session";
const serviceKey = "japan-planner-owner-address";
const bodyLimit = 20 * 1024 * 1024 + 1024;
const validRevision = value => Number.isSafeInteger(value) && value > 0;
const validSession = value => value && /^[A-Za-z0-9_-]{43}$/.test(value.token) &&
  Date.parse(value.expiresAt) > Date.now() && privateOrigin(value.origin) === value.origin;
function read(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
function getSession() {
  try { const s = read(localStorage, sessionKey); return validSession(s) ? s : null; } catch { return null; }
}
function linkKey(origin, id) { return "japan-owner-trip:" + origin + "/" + id; }

// Visit snapshots own the itinerary. Saved-spot records let a newly joined device
// resolve place IDs; existing global saved spots belong to that device.
export function ownerBackup(state, tripId) {
  const trip = state.trips.find(row => row.id === tripId);
  if (!trip) throw Error("This trip is no longer on this device.");
  const stops = state.stops.filter(row => row.tripId === tripId);
  const places = new Set(stops.map(row => row.placeId));
  return structuredClone({
    kind:"trip", schemaVersion:1, exportId:crypto.randomUUID(), exportedAt:new Date().toISOString(), appVersion,
    trips:[trip], days:state.days.filter(row => row.tripId === tripId), stops,
    segments:state.segments.filter(row => row.tripId === tripId), places:state.places.filter(row => places.has(row.id)),
    flags:[], settings:blank().settings, sourceVersions:state.sourceVersions, dataLicenses:state.dataLicenses ?? {},
  });
}
export function ownerFingerprint(backup) {
  const ordered = (items, key) => [...items].sort((a,b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  return digest([backup.trips, ordered(backup.days,x=>x.id), ordered(backup.stops,x=>x.id),
    ordered(backup.segments,x=>JSON.stringify([x.fromStopId,x.toStopId]))]);
}
export function receiveOwnerTrip(state, id, data) {
  validateBackup(data);
  if (data.kind !== "trip" || data.trips[0].id !== id) throw Error("The account returned a different trip.");
  const placeIds = new Set(data.stops.map(stop => stop.placeId));
  for (const p of data.places) {
    if (!placeIds.has(p.id)) continue;
    const existing = state.places.find(x=>x.id===p.id);
    if (!existing) state.places.push(structuredClone(p));
    else if (existing.snapshot.key !== p.snapshot.key)
      throw Error("A saved place ID already belongs to a different place on this device. Your trips are still separate.");
  }
  for (const collection of ["days","stops","segments"]) {
    const other = state[collection].filter(x=>x.tripId!==id);
    const used = new Set(other.map(x=>x.id).filter(Boolean));
    if (data[collection].some(x=>x.tripId!==id || used.has(x.id)))
      throw Error("This itinerary contains an ID used by a different local trip.");
    state[collection] = other.concat(structuredClone(data[collection]));
  }
  const i = state.trips.findIndex(x=>x.id===id);
  if (i<0) state.trips.push(structuredClone(data.trips[0]));
  else state.trips[i] = structuredClone(data.trips[0]);
  state.dataLicenses = {...data.dataLicenses,...state.dataLicenses};
  state.sourceVersions = {...data.sourceVersions,...state.sourceVersions};
}

export function createOwnerTrips({getState, selectedTrip, modal, esc, commit, checkRevision, canPull, openTrip, exportLocal}) {
  let account = getSession(), links = new Map(), catalogue = null, pending = null;
  let worker = Promise.resolve(), timeout = null, status = "", conflict = null;
  let suggestedOrigin = "";
  function linked(id) {return links.get(id);}
  function restoreLinks() {
    links = new Map();
    if (!account) return;
    for (const t of getState().trips) {
      const item = read(localStorage,linkKey(account.origin,t.id));
      if (validRevision(item?.revision) && /^sha256:[a-f0-9]{64}$/.test(item.hash)) links.set(t.id,item);
    }
  }
  function remember(id, revision, hash) {
    if (!validRevision(revision)) throw Error("Invalid account trip revision.");
    const next = {revision,hash};
    localStorage.setItem(linkKey(account.origin,id),JSON.stringify(next));
    links.set(id,next);
  }
  function report(message) {
    status = message;
    for (const el of document.querySelectorAll("[data-owner-status]")) el.textContent = message;
  }
  const signInButton = () => '<button type="button" data-action="owner-account">Owner account</button>';
  function clearPending() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
  }
  function signedOut(message) {
    clearPending();
    if (getSession()?.token===account?.token) localStorage.removeItem(sessionKey);
    account=null; links.clear(); catalogue=null; conflict=null;
    report(message);
  }
  async function request(path, {method="GET", data, missing=false}={}) {
    const auth=account;
    if (!auth || getSession()?.token!==auth.token) throw Error("Sign in to your owner account again.");
    const body = data===undefined ? undefined : JSON.stringify(data);
    if (body && new Blob([body]).size>bodyLimit) throw Error("This itinerary is larger than the 20 MiB account limit.");
    let response;
    try {
      response = await fetch(auth.origin+"/api/planner/owner/"+path,{
        method,body,mode:"cors",credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
        headers:{Authorization:"Bearer "+auth.token,...(body ? {"Content-Type":"application/json"} : {})},
        signal:AbortSignal.timeout(20000),
      });
    } catch { throw Error("Cannot reach your private account. Connect Tailscale and try Sync now. Edits are saved on this device."); }
    if (account!==auth || getSession()?.token!==auth.token) throw Error("This owner session ended.");
    if (response.status===401) { signedOut("Your session expired. Sign in again to sync."); throw Error(status); }
    if (response.status===403) throw Error("Access denied. Use the owner's Tailscale account on this device.");
    if (response.status===404 && missing) return null;
    if (response.status===409) {const err=Error("Another device saved a newer revision. Check the account copy before syncing.");err.conflict=true;throw err;}
    if (!response.ok) throw Error("Account request failed (HTTP "+response.status+"). Your device copy is safe.");
    if (Number(response.headers.get("content-length"))>bodyLimit) throw Error("The account response is too large.");
    const reader=response.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
    let bytes=0, text="";
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        bytes+=value.byteLength;
        if (bytes>bodyLimit) throw Error("The account response is too large.");
        text+=decoder.decode(value,{stream:true});
      }
      const output=JSON.parse(text+decoder.decode());
      guardTree(output);
      if (account!==auth || getSession()?.token!==auth.token) throw Error("This owner session ended.");
      return output;
    } finally { await reader.cancel().catch(()=>{}); }
  }
  const path=id=>"trips/"+encodeURIComponent(id);
  async function getRemote(id) {
    const row=await request(path(id),{missing:true});
    if (!row) return null;
    if (!validRevision(row.revision) || row.id!==id || row.backup?.kind!=="trip" || row.backup.trips?.[0]?.id!==id)
      throw Error("The account returned an invalid trip.");
    validateBackup(row.backup);
    return row;
  }
  async function list() {
    const res=await request("trips");
    if (!Array.isArray(res.trips) || !res.trips.every(t=>t && typeof t.id==="string" && /^[a-z0-9][a-z0-9_.:-]{0,199}$/i.test(t.id) && typeof t.name==="string" && validRevision(t.revision)))
      throw Error("The account trip list could not be read.");
    catalogue=res.trips;
  }
  async function push(id, data, base, hash) {
    const row=await request(path(id),{method:"PUT",data:{backup:data,baseRevision:base}});
    if (row.id!==id || !validRevision(row.revision)) throw Error("The account did not confirm this save.");
    remember(id,row.revision,hash);
    report("Saved to your owner account.");
  }
  async function pull(remote, expected) {
    const id=remote.id, auth=account;
    if (!canPull()) throw Error("Finish the open edit, then choose Sync now.");
    const revisionInDialog=await ownerFingerprint(remote.backup);
    const ok=await commit(async s=>{
      const current=s.trips.some(t=>t.id===id) ? await ownerFingerprint(ownerBackup(s,id)) : null;
      if (current!==expected || account!==auth || getSession()?.token!==auth?.token)
        throw Error("The device trip or the owner session changed. Review the trip again.");
      receiveOwnerTrip(s,id,remote.backup);
    }, {protectVisitPhotos:true});
    if (!ok) throw Error("Could not apply the account trip. Check the save message before retrying.");
    remember(id,remote.revision,revisionInDialog);
    report("Account trip saved on this device.");
  }
  async function sync(id, allowNew=false, open=false, index=null) {
    if (!/^[a-z0-9][a-z0-9_.:-]{0,199}$/i.test(id)) throw Error("Invalid trip ID.");
    if (!await checkRevision()) throw Error("Another tab changed this notebook. Reload this tab before syncing.");
    const exists=getState().trips.some(t=>t.id===id);
    const base=linked(id);
    if (!allowNew && (!base || !exists)) return;
    if (base && canonical(read(localStorage,linkKey(account.origin,id)))!==canonical(base))
      throw Error("Another tab synced this trip. Reload this tab before syncing again.");
    const data=exists ? ownerBackup(getState(),id) : null;
    const hash=data ? await ownerFingerprint(data) : null;
    if (base && data && index?.find(row=>row.id===id)?.revision===base.revision) {
      if (hash!==base.hash) await push(id,data,base.revision,hash);
      else report("This device is up to date.");
      return;
    }
    const remote=await getRemote(id);
    if (!remote && !data) throw Error("This trip could not be found.");
    if (!remote && base) throw Error("The linked trip is missing from the account. Your local itinerary is available.");
    const remoteHash=remote ? await ownerFingerprint(remote.backup) : null;
    if (remote && hash===remoteHash) {
      remember(id,remote.revision,hash); report("This device is up to date.");
    } else if (!remote || (base && base.revision===remote.revision)) {
      await push(id,data,remote?.revision??0,hash);
    } else if (!exists || (base && base.hash===hash)) {
      await pull(remote,hash);
    } else {
      conflict={id,remote,local:data,hash};
      report("Edits on both devices need review. Open Owner account to choose a version.");
      return;
    }
    if (conflict?.id===id) conflict=null;
    if (open) openTrip(id);
  }
  function enqueue(fn) {
    worker=worker.then(fn).catch(e=>{ report(e.message); if(e.conflict) schedule(200); });
    return worker;
  }
  function schedule(ms=800) {
    clearTimeout(timeout);
    if (!account || !navigator.onLine) return;
    timeout=setTimeout(()=>enqueue(async()=>{
      if (!account || !links.size || !canPull()) return;
      await list();
      for (const id of links.keys()) {
        if (conflict?.id!==id) await sync(id,false,false,catalogue);
      }
    }),ms);
  }
  function failTask(fn) {return enqueue(async()=>{await fn(); if(document.getElementById("owner-panel")) draw();});}
  function signin(input) {
    const origin=privateOrigin(input);
    const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,"0")).join("");
    clearPending();
    const popup=window.open(origin+"/planner/owner#"+nonce,"_blank","popup");
    if (!popup) throw Error("Allow the private sign-in window for this site, then try again.");
    localStorage.setItem(serviceKey,origin);
    pending={origin,nonce,popup,timer:setTimeout(()=>{clearPending();report("Sign-in timed out. Open the private sign-in again.");},180000)};
    report("Approve sign-in in the private window.");
  }
  window.addEventListener("message",event=>{
    const m=event.data, p=pending;
    if (!p || event.source!==p.popup || event.origin!==p.origin || m?.type!=="japan-planner-owner-session" || m.nonce!==p.nonce) return;
    clearPending();
    const value={origin:p.origin,token:m.token,expiresAt:m.expiresAt};
    if (!validSession(value)) {report("The private service returned an invalid session.");return;}
    try {
      localStorage.setItem(sessionKey,JSON.stringify(value));
      account=value; restoreLinks(); report("Signed in to your owner account.");
      event.source.postMessage({type:"japan-planner-owner-session-ack",nonce:p.nonce},p.origin);
      if (document.getElementById("owner-panel")) draw();
      void failTask(list); schedule();
    } catch (e) {report(e.message);}
  });
  function listen(id,fn) {
    const button=document.getElementById(id); if(button)button.onclick=fn;
  }
  function statusLine(){return '<p data-owner-status role="status">'+esc(status)+'</p>';}
  function draw() {
    const chosen=selectedTrip()?.id;
    const priorSelected=document.getElementById("owner-local-trip")?.value;
    let address="";
    try {address=suggestedOrigin||localStorage.getItem(serviceKey)||read(localStorage,"japan-private-reel-pair")?.origin||"";} catch {}
    const trips=getState().trips;
    const localChoice=trips.some(t=>t.id===priorSelected) ? priorSelected : chosen;
    modal("Owner account",'<div id="owner-panel">'+(account ? `
      <p>Signed in on this browser · ${esc(account.origin)}</p>
      <label>Trip on this device<select id="owner-local-trip">${trips.map(t=>`<option value="${esc(t.id)}" ${t.id===localChoice?"selected":""}>${esc(t.name)}${linked(t.id)?" · linked":""}</option>`).join("")}</select></label>
      <div class="actions"><button type="button" id="owner-enable" ${trips.length?"":"disabled"}>Sync this trip</button><button type="button" id="owner-refresh">Sync now</button></div>
      <p class="muted">Linked itineraries sync after an edit and when you return online. The itinerary includes budget entries saved in the trip. Personal Notes, the separate Spending ledger, and photos stay on this device.</p>
      <h3>Trips in your account</h3>${catalogue?.length?catalogue.map(t=>`<p><strong>${esc(t.name)}</strong> · revision ${t.revision} <button data-owner-open="${esc(t.id)}">Open on this device</button></p>`).join(""):catalogue ? "<p>Your account has no trips yet.</p>" : "<p>Fetching your account trips…</p>"}
      ${conflict?'<button type="button" id="owner-conflict">Review conflict</button>':""}
      <button type="button" id="owner-signout">Sign out</button>` : `<p>Sign in with the same Tailscale owner on your phone and PC.</p>
      <form id="owner-signin"><label>Private service address<input type="url" required name="service" value="${esc(address)}" placeholder="https://your-service.ts.net"></label><button type="submit" class="primary">Sign in</button></form>`)+statusLine()+"</div>");
    const form=document.getElementById("owner-signin");
    if(form)form.onsubmit=e=>{e.preventDefault();try{signin(form.elements.service.value.trim());}catch(err){report(err.message);}};
    listen("owner-enable",()=>{
      const id=document.getElementById("owner-local-trip").value;
      if(linked(id)) {void failTask(()=>sync(id));return;}
      const t=getState().trips.find(x=>x.id===id); if (!t) return;
      modal("Sync this trip?",`<div id="owner-panel"><p>Save <strong>${esc(t.name)}</strong> and its itinerary to your private owner account at ${esc(account.origin)}? Later edits to the itinerary, including its trip budget entries, sync on both devices. Personal Notes, the separate Spending ledger, and photos stay on this device.</p><div class="actions"><button id="owner-back">Back</button><button id="owner-confirm" class="primary">Start syncing</button></div>${statusLine()}</div>`);
      listen("owner-back",draw);listen("owner-confirm",()=>void failTask(async()=>{await sync(id,true);await list();}));
    });
    document.querySelectorAll("[data-owner-open]").forEach(b=>b.onclick=()=>void failTask(async()=>{await sync(b.dataset.ownerOpen,true,true);}));
    listen("owner-refresh",()=>void failTask(async()=>{await list();for(const id of links.keys())await sync(id);}));
    listen("owner-conflict",showConflict);
    listen("owner-signout",()=>void failTask(async()=>{
      try {await request("logout",{method:"POST",data:{}});signedOut("Signed out. The downloaded itinerary remains on this device.");}
      catch(e){signedOut("Signed out on this device. The private service could not confirm session revocation.");}
    }));
  }
  function showConflict() {
    const c=conflict;
    if (!c) return draw();
    const summary=b=>esc(b.trips[0].name)+" · "+esc(b.trips[0].startDate)+" through "+esc(b.trips[0].endDate)+" · "+b.stops.length+" visits";
    modal("Review conflict",`<div id="owner-panel"><p><strong>This device</strong> · ${summary(c.local)}</p><p><strong>Account revision ${c.remote.revision}</strong> · ${summary(c.remote.backup)}</p><p>Choose which whole itinerary to keep on both devices. You can export your local version first.</p>
      <details><summary>Compare itinerary records</summary><h3>This device</h3><pre>${esc(JSON.stringify(c.local.trips.concat(c.local.days,c.local.stops,c.local.segments),null,2))}</pre><h3>Account</h3><pre>${esc(JSON.stringify(c.remote.backup.trips.concat(c.remote.backup.days,c.remote.backup.stops,c.remote.backup.segments),null,2))}</pre></details>
      <div class="actions"><button id="owner-local-export">Export device trip</button><button id="owner-keep">Keep device version</button><button id="owner-use">Use account version</button><button id="owner-back">Decide later</button></div>${statusLine()}</div>`);
    listen("owner-local-export",()=>exportLocal(c.local));listen("owner-back",draw);
    for (const [button,keep] of [["owner-keep",true],["owner-use",false]]) listen(button,()=>void failTask(async()=>{
      const fresh=await getRemote(c.id);
      if (!fresh || fresh.revision!==c.remote.revision || await ownerFingerprint(ownerBackup(getState(),c.id))!==c.hash) {
        conflict=null; await sync(c.id,true); throw Error("A version changed during review. Reopen Owner account to review the latest copies.");
      }
      if (!await checkRevision()) throw Error("Another tab changed the device trip. Reload and review again.");
      if (keep) await push(c.id,c.local,c.remote.revision,c.hash);
      else await pull(fresh,c.hash);
      conflict=null;await list();
    }));
  }
  function open() {
    draw(); if (account) void failTask(list);
  }
  window.addEventListener("storage",event=>{
    if (event.key===sessionKey || event.key===null) {
      account=getSession(); conflict=null; catalogue=null; restoreLinks();
      if(document.getElementById("owner-panel")) {
        draw(); if (account) void failTask(list);
      }
      schedule();
    }
  });
  window.addEventListener("online",()=>schedule());
  window.addEventListener("focus",()=>schedule());
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule();});
  function setupLink() {
    if (!location.hash.startsWith("#settings?")) return;
    const address=new URLSearchParams(location.hash.split("?",2)[1]).get("owner");
    if (!address) return;
    try { suggestedOrigin=privateOrigin(address); } catch { return; }
    history.replaceState(history.state,"","#settings");
    if (!account) queueMicrotask(open);
  }
  return {open, signInButton, statusLine, setupLink, changed:schedule,
    start(){
      restoreLinks(); schedule();
      setInterval(()=>{ if (!document.hidden && account && links.size) schedule(); },60000);
    },
  };
}
