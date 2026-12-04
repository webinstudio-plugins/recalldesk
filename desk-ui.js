import { App, agencyNames, purposes, scopeOf, packetMarkdown } from "./script.js";
import { AssistantMount } from "./site.js";

const page = App.page;
const $ = selector => document.querySelector(selector);
const selected = new Map();
let active = "fda-food";
let pending = false;
let searchId = 0;
let recent = null;
let ledgerScope = active;
const status = {};
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, fn, className = "link-button") {
  const node = el("button", text, className);
  node.type = "button";
  node.addEventListener("click", fn);
  return node;
}
function link(text, href) {
  const node = el("a",text);
  try { const url = new URL(href); if (url.protocol === "https:") node.href = url.href; } catch { /* Missing agency link. */ }
  return node;
}
function notify(id, text) { $(id).textContent = text; }
function populate(select, values) {
  for (const [value, label] of Object.entries(values)) select.add(new Option(label, value));
}
function connection(agency, state) {
  const chip = document.querySelector('[data-status="' + agency + '"]');
  if (!chip) return;
  status[agency] = state;
  chip.dataset.state = state;
  chip.title = chip.ariaLabel = agency + " — " + ({ online:"reachable", offline:"service unavailable", pending:"checking" })[state];
}
document.addEventListener("agency-status", e => connection(e.detail.agency,e.detail.ok ? "online":"offline"));
function setAgency(value) {
  active = value;
  for (const tab of document.querySelectorAll("[data-agency]")) tab.setAttribute("aria-pressed", String(tab.dataset.agency === value));
  $("#query").placeholder = value === "nhtsa" ? "Enter a 17-character VIN" : value === "cpsc" ? "Search by product or recall title" : "Search by product, firm or hazard";
  $("#query").ariaLabel = value === "nhtsa" ? "Vehicle identification number" : "Recall search term";
  $("#search-button").firstChild.textContent = value === "nhtsa" ? "Check VIN " : "Search recalls ";
}
for (const tab of document.querySelectorAll("[data-agency]")) tab.onclick = () => { setAgency(tab.dataset.agency); $("#query").value = ""; $("#query").focus(); };
$("[data-vin]").onclick = e => { e.preventDefault(); setAgency("nhtsa"); $("#query").value = ""; $("#search").scrollIntoView(); $("#query").focus(); };
for (const preset of document.querySelectorAll("[data-preset]")) preset.onclick = () => {
  setAgency(preset.dataset.preset); $("#query").value = preset.textContent; search();
};
async function search() {
  const request = ++searchId;
  const agency = active;
  const name = agency.split("-")[0].toUpperCase();
  const query = $("#query").value.trim();
  pending = true; ledgerScope = agency;
  renderLedger(null);
  if (agency !== "nhtsa" || /^[A-HJ-NPR-Z0-9]{17}$/i.test(query)) connection(name, "pending");
  const result = agency === "nhtsa" ? await page.decodeVehicleVin({ vin: query })
    : agency === "cpsc" ? await page.searchCpscRecalls({ query, limit: 6 }) : await page.searchFdaRecalls({ category: agency.slice(4), query, limit: 6 });
  if (request !== searchId) return;
  pending = false;
  const latest = page.getState().lastSearch;
  if (result.field !== "vin") connection(name, result.ok && result.recallsStatus !== "unavailable" ? "online" : "offline");
  recent = page.lastSearch;
  renderLedger(latest);
}
$("#search-form").onsubmit = event => { event.preventDefault(); search(); };
function empty(title, message, href) {
  const box = el("div",undefined,"empty");
  box.append(el("h3",title),el("p",message));
  if (href) box.append(link("Open agency website ↗",href));
  return box;
}
function definition(list, title, value) {
  if (!value) return;
  list.append(el("dt", title), el("dd", value));
}
const sourceLinks = page.getState().pageFacts.links;
function recordCard(r, vehicle) {
  const card = el("article", undefined, "record");
  const meta = el("div", undefined, "meta");
  const badge = r.classification || (r.agency === "NHTSA" ? "Campaign" : "Product recall");
  meta.append(el("span",r.agency,"agency"),el("span",badge,"badge" + (badge === "Class I" ? " critical" : badge === "Class II" ? " moderate" : "")),
    el("span",r.recallNumber),el("span",r.reportDate || r.recallDate,"date"));
  const fullTitle = r.productDescription || r.title || "Agency recall";
  const shortTitle = fullTitle.length > 145 ? fullTitle.slice(0,145).replace(/\s+\S*$/,"") + "…" : fullTitle;
  card.append(meta, el("h3", shortTitle));
  const firm = [r.recallingFirm || r.manufacturers?.join(", ") || r.manufacturer, r.status].filter(Boolean).join(" · ");
  if (firm) card.append(el("p", firm, "firm"));
  card.append(el("p", r.reasonForRecall || r.hazards?.join(" ") || r.hazard || "Hazard details were not supplied."));
  const details = el("details");
  details.append(el("summary",r.agency === "FDA" ? "Lot & distribution details" : "Remedy & product details"));
  const dl = el("dl");
  definition(dl,"Product",r.productDescription || r.description);
  definition(dl,"Lot / UPC",r.codeInfo);
  definition(dl,"Distribution",r.distributionPattern);
  definition(dl,"Initiated",r.recallInitiationDate);
  definition(dl,"Location",r.cityState);
  definition(dl,"Remedy",r.remedies?.join(" ") || r.remedy);
  definition(dl,"Products",r.products?.map(p => [p.name,p.units].filter(Boolean).join(" · ")).join(", "));
  details.append(dl);
  card.append(details);
  const controls = el("div",undefined,"actions");
  const checkbox = el("input");
  checkbox.type = "checkbox"; checkbox.checked = selected.has(r.recallNumber);
  checkbox.onchange = () => { if (checkbox.checked) selected.set(r.recallNumber,r); else selected.delete(r.recallNumber); renderSelection(); };
  const label = el("label"); label.append(checkbox,document.createTextNode("Select for packet"));
  const watch = button("+ Watch", async () => {
    const identifier = vehicle?.vin || r.products?.[0]?.name || fullTitle;
    const res = await page.addWatchlistItem({ label: fullTitle.slice(0,120), agency: scopeOf(r), identifier: identifier.slice(0,300), notes:"From recall " + r.recallNumber });
    watch.textContent = res.ok ? "Added to watchlist" : res.reason;
    notify("#watch-feedback",res.ok ? "Added " + r.recallNumber + " to your watchlist." : res.reason);
  });
  if (r.agency !== "NHTSA" || vehicle) controls.append(watch);
  controls.append(label, link("Source ↗",r.sourceUrl || r.url));
  card.append(controls);
  return card;
}
function renderLedger(result) {
  const root = $("#results");
  root.replaceChildren();
  root.setAttribute("aria-busy",String(pending));
  const agency = result?.agency || ledgerScope.split("-")[0].toUpperCase();
  const scope = result?.category ? "fda-" + result.category : (result?.agency && result.agency !== "FDA" ? result.agency.toLowerCase() : ledgerScope);
  notify("#ledger-scope",agencyNames[scope] || agency);
  notify("#result-count","");
  if (pending) { notify("#ledger-status","Contacting agency…"); root.append(empty("Retrieving records","Waiting for the agency response.")); return; }
  if (!result) return;
  if (!result.ok) {
    notify("#ledger-status",result.field ? "Check input" : "Service unavailable");
    root.append(empty(result.field ? "Check your search" : "Agency service unavailable",result.reason,sourceLinks[agency]));
    return;
  }
  const records = result.records || result.recalls || [];
  const available = result.recallsStatus !== "unavailable";
  notify("#result-count", available ? records.length + (records.length === 1 ? " record" : " records") : "");
  notify("#ledger-status", result.query || (result.vehicle ? "VIN decoded" : agency === "FDA" ? "Ongoing · Latest reports" : "Recent notices"));
  if (result.vehicle) {
    const v = result.vehicle, box = el("div",undefined,"vehicle"), dl = el("dl");
    box.append(el("h3",[v.modelYear,v.make,v.model].join(" ")));
    for (const [k,val] of Object.entries({VIN:v.vin,Body:v.bodyClass,Plant:v.plantCountry,Fuel:v.fuelType,Type:v.vehicleType})) definition(dl,k,val);
    box.append(dl, el("p", result.recallsNote), link("Verify with NHTSA ↗",sourceLinks.NHTSA));
    if (v.decoderNote) box.append(el("p",v.decoderNote));
    root.append(box);
  }
  for (const r of records) root.append(recordCard(r,result.vehicle));
  if (!records.length && available) root.append(empty("No matching records","The agency returned no matches for this search. Check spelling or try another term.",sourceLinks[agency]));
}
function watchIcon(agency) {
  const paths = { nhtsa:"M3 14v-4l2-1 2-4h9l3 4 2 1v4H3Zm2 0v3h3v-3m8 0v3h3v-3M6 9h12", cpsc:"m3 7 8-4 8 4v9l-8 5-8-5V7Zm0 0 8 5 8-5m-8 5v9", fda:"M5 9h12v10H5zM6 5h10v4H6zM8 13h6m-3-2v5" };
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24"); svg.setAttribute("aria-hidden","true");
  const path = document.createElementNS(svg.namespaceURI,"path");
  path.setAttribute("d",paths[agency.split("-")[0]]); svg.append(path); return svg;
}
function renderSelection() {
  const count = $("#selected-count"); count.replaceChildren();
  count.append(document.createTextNode(selected.size ? "Selected recalls · " + [...selected.keys()].join(", ") + " " : "Includes current search and watchlist matches. Select individual records to narrow the packet."));
  if (selected.size) count.append(button("Clear selection",() => { selected.clear(); renderLedger(recent); renderSelection(); }));
}
function renderPrivate() {
  const state = page.getState();
  notify("#version","v"+state.version);
  if (page.sessionOnly) notify("#privacy-note","Session-only storage. Download packets before closing this page.");
  const rows = $("#watch-items"); rows.replaceChildren();
  for (const item of state.watchlist) {
    const row = el("div",undefined,"watch-row"), content = el("div");
    content.append(el("b",item.label),el("small",agencyNames[item.agency] + " · " + item.identifier));
    if (item.notes && !item.notes.startsWith("Example ")) content.append(el("small",item.notes));
    if (item.lastCheckedAt) content.append(el("small",(item.matchedRecallCount === null ? "Service unavailable" : item.matchedRecallCount + " matched records") + " · " + item.lastCheckedAt.slice(0,10)));
    const remove = button("×",async () => {
      const res = await page.removeWatchlistItem({id:item.id});
      notify("#watch-feedback",res.ok ? "Removed " + item.label + "." : res.reason);
    },"remove");
    remove.ariaLabel = "Remove " + item.label; row.append(watchIcon(item.agency),content,remove); rows.append(row);
  }
  if (!state.watchlist.length) rows.append(el("p","Your watchlist is empty.","micro"));
  $("#clear").disabled = $("#check-all").disabled = !state.watchlist.length;
  const ledger = $("#packets"); ledger.replaceChildren();
  for (const packet of [...state.packets].reverse()) {
    const d = packet.dossier, card = el("div",undefined,"packet");
    card.append(el("h3",d.holderName),el("p",purposes[d.purpose]+" · "+d.issuedAt.slice(0,10),"micro"),el("span",d.packetId,"packet-id"),el("code",packet.sha256));
    card.append(button("Download JSON",() => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:"application/json"}));
      const a = el("a"); a.href = url; a.download = d.packetId+".json"; a.click(); setTimeout(() => URL.revokeObjectURL(url),3000);
    }),button("Copy Markdown dossier",() => copyText(packetMarkdown(packet),"#packet-feedback")));
    ledger.append(card);
  }
  if (!state.packets.length) ledger.append(el("p","Issued dossiers will appear here.","micro"));
}
async function copyText(text, feedback) {
  try { await navigator.clipboard.writeText(text); notify(feedback,"Copied to clipboard."); }
  catch { notify(feedback,"Clipboard unavailable. Select and copy the text below."); $(feedback).append(el("pre",text)); }
}
const watch = $("#watch-form");
watch.elements.agency.setAttribute("aria-label", "Agency");
$("#packet-form").elements.purpose.setAttribute("aria-label", "Purpose");
populate(watch.elements.agency,agencyNames); populate($("#packet-form").elements.purpose,purposes);
$("#add-toggle").onclick = () => {
  watch.hidden = !watch.hidden; $("#add-toggle").setAttribute("aria-expanded",String(!watch.hidden));
  if (!watch.hidden) watch.elements.label.focus();
};
watch.onsubmit = async e => {
  e.preventDefault(); const result = await page.addWatchlistItem(Object.fromEntries(new FormData(watch)));
  notify("#watch-feedback", result.ok ? "Added " + result.item.label + "." : result.reason);
  if (result.ok) { watch.reset(); watch.hidden = true; $("#add-toggle").setAttribute("aria-expanded","false"); $("#add-toggle").focus(); }
};
$("#clear").onclick = async () => {
  if (!window.confirm("Clear all household watchlist items? Previously issued packets stay in the ledger.")) return;
  const result = await page.clearWatchlist();
  notify("#watch-feedback", result.ok ? "Watchlist cleared." : result.reason);
};
$("#check-all").onclick = async () => {
  $("#check-all").disabled = true; notify("#watch-feedback","Checking each item with its agency…");
  try {
    const res = await page.checkAll();
    notify("#watch-feedback", res.ok ? "Watchlist check complete. Unavailable lookups: " + res.unavailable + "." : res.reason);
  } finally { $("#check-all").disabled = !page.getState().watchlist.length; }
};
$("#packet-form").onsubmit = async e => {
  e.preventDefault();
  const form = e.currentTarget, submit = form.querySelector("button");
  const args = { ...Object.fromEntries(new FormData(form)), expectedVersion:page.getState().version, recallNumbers:[...selected.keys()] };
  if (!args.recallNumbers.length) delete args.recallNumbers;
  submit.disabled = true;
  try {
    if (!await AssistantMount.review([{action:"issue_safety_packet",effect:"irreversible",origin:location.origin,arguments:args}])) {
      notify("#packet-feedback","Packet cancelled."); return;
    }
    const result = await page.issueSafetyPacket(args);
    notify("#packet-feedback",result.ok ? "Packet issued and saved in this browser." : result.reason);
  } catch (error) { notify("#packet-feedback",error.message); }
  finally { submit.disabled = false; }
};
const embedFeedback = el("p"); embedFeedback.id = "embed-feedback"; embedFeedback.setAttribute("role","status");
$("#copy-embed").after(embedFeedback);
$("#copy-embed").onclick = () => copyText('<script type="module" src="https://webinstudio-plugins.github.io/recalldesk/embed/recall-badge.js"></script>\n<recall-badge query="stroller" agency="cpsc"></recall-badge>',"#embed-feedback");
page.addEventListener("change",() => {
  renderPrivate();
  if (!pending && page.lastSearch !== recent) {
    recent = page.lastSearch;
    if (recent?.agency) connection(recent.agency,recent.ok && recent.recallsStatus !== "unavailable" ? "online":"offline");
    renderLedger(recent);
  }
});
renderPrivate(); renderSelection();
const params = new URL(location.href).searchParams;
if (Object.hasOwn(agencyNames,params.get("agency"))) { setAgency(params.get("agency")); $("#query").value = (params.get("query") || "").slice(0,300); }
else if (location.hash === "#vin-check") setAgency("nhtsa");
if (active !== "nhtsa" || $("#query").value) search();
else renderLedger(null);

