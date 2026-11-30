import { parsePastedPlaces, placesTextFromHtml } from "./core/paste-places.js";
import { previewPastedSpots, savePastedSpots } from "./core/pasted-spots.js";

export function openPastePlaces({ modal, esc, getState, commit }) {
  modal("Paste places", `<section class="paste-places">
    <label for="paste-place-list">Place list</label>
    <textarea id="paste-place-list" rows="7" dir="auto" placeholder="Paste a list of places and their addresses"></textarea>
    <button type="button" data-preview>Preview places</button>
    <p role="status" aria-live="polite"></p>
    <ul class="paste-preview"></ul>
    <div class="dialog-footer"><button type="button" class="primary" data-save hidden>Save selected</button></div>
  </section>`, () => {
    const panel = document.querySelector("#dialog-body .paste-places");
    const input = panel.querySelector("textarea"), preview = panel.querySelector("[data-preview]");
    const list = panel.querySelector("ul"), save = panel.querySelector("[data-save]");
    const status = panel.querySelector("[role=status]");
    let rows = [];
    const choices = () => [...list.querySelectorAll("input:checked")];
    function drawRows(places, selectAvailable = true) {
      rows = previewPastedSpots(getState(), places);
      list.innerHTML = rows.map(({ place, status }, index) => `<li>
        <label class="check"><input type="checkbox" value="${index}" ${status ? "disabled" : selectAvailable ? "checked" : ""}><strong>${esc(place.name)}</strong></label>
        ${status ? `<span class="muted">${status}</span>` : ""}
        ${place.address ? `<p dir="auto">${esc(place.address)}</p>` : ""}
        ${place.notes || place.sourceUrl ? `<details><summary>Place details</summary>
          ${place.notes ? `<p class="paste-details" dir="auto">${esc(place.notes)}</p>` : ""}
          ${place.sourceUrl ? `<a href="${esc(place.sourceUrl)}" target="_blank" rel="noopener noreferrer">Place source</a>` : ""}
        </details>` : ""}
      </li>`).join("");
      save.hidden = !rows.length;
      save.disabled = !choices().length;
    }
    function showCounts() {
      const selected = choices().length;
      const saved = rows.filter(row => row.status === "Already saved").length;
      const repeats = rows.filter(row => row.status === "Repeated in this list").length;
      save.disabled = selected === 0;
      status.textContent = `${selected} of ${rows.length} selected for Saved Spots.` +
        (saved ? ` ${saved} already saved.` : "") + (repeats ? ` ${repeats} repeated in this list.` : "");
    }
    input.oninput = () => { drawRows([]); status.textContent = ""; };
    input.onpaste = event => {
      const html = event.clipboardData?.getData("text/html");
      if (!html) return;
      const text = placesTextFromHtml(html);
      if (!text || !parsePastedPlaces(text).length) return;
      event.preventDefault();
      input.setRangeText(text, input.selectionStart, input.selectionEnd, "end");
      input.oninput();
    };
    preview.onclick = () => {
      drawRows(parsePastedPlaces(input.value));
      if (rows.length) showCounts();
      else status.textContent = "No places found. Paste a list with a place name and address for each entry.";
    };
    list.onchange = showCounts;
    save.onclick = async () => {
      const selected = choices().map(control => rows[Number(control.value)].place);
      if (!selected.length || save.disabled) return;
      const places = rows.map(row => row.place);
      const alreadySaved = rows.filter(row => row.status === "Already saved").length;
      save.disabled = preview.disabled = input.disabled = true;
      list.querySelectorAll("input").forEach(control => { control.disabled = true; });
      let added = 0;
      const ok = await commit(state => { added = savePastedSpots(state, selected); });
      if (!panel.isConnected) return;
      preview.disabled = input.disabled = false;
      if (!ok) {
        list.querySelectorAll("input").forEach((control, i) => { control.disabled = !!rows[i].status; });
        save.disabled = false;
        status.textContent = "Could not save your selection. Your pasted list is still here. " +
          (document.getElementById("error")?.firstChild?.textContent || "");
        return;
      }
      drawRows(places, false);
      const skipped = alreadySaved + selected.length - added;
      status.textContent = `Saved ${added} ${added === 1 ? "place" : "places"} to Saved Spots.` +
        (skipped ? ` Skipped ${skipped} already saved.` : "");
    };
    input.focus();
  });
}
