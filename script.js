import * as agencies from "./public-lookups.js";

export const agencyNames = { "fda-food": "FDA Food", "fda-drug": "FDA Drugs", "fda-device": "FDA Devices", cpsc: "CPSC Products", nhtsa: "NHTSA VIN" };
export const purposes = { retail_refund: "Retail refund", manufacturer_remedy: "Manufacturer remedy", insurance_claim: "Insurance claim", personal_archive: "Personal archive" };
const key = "recalldesk.household.v1";
const versionMessage = "The desk version changed. Read the current version and review the change again.";
const disclaimer = "Personal recall research compiled from agency records. Verify product, lot or VIN applicability with the agency or manufacturer. This dossier provides no medical advice, official determination or entitlement to a refund.";
const pageFacts = {
  links: { FDA: "https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts", CPSC: "https://www.cpsc.gov/Recalls", NHTSA: "https://www.nhtsa.gov/recalls", "Agent Atlas": "https://agent-atlas-phi.vercel.app/" },
  capabilities: ["Search live FDA and CPSC records", "Decode a VIN and search model-level campaigns", "Manage local household items", "Issue a local JSON dossier with a SHA-256 checksum"],
  limits: ["No official reports, medical advice, cash refunds or claims filing", "Vehicle campaigns require VIN-specific verification", "Search returns at most 15 records per agency lookup", "Agent Atlas receives only a visitor-approved discovery request"]
};
const copy = structuredClone;
const fail = (field, reason) => ({ ok: false, field, reason });
const now = () => new Date().toISOString();
const recordsOf = result => result?.records || result?.recalls || [];
export const scopeOf = r => r.agency === "FDA" ? "fda-" + r.category : r.agency.toLowerCase();
function item(label, agency, identifier, notes = "") {
  return { id: crypto.randomUUID(), label, agency, identifier, notes, addedAt: now(), lastCheckedAt: null, matchedRecallCount: null };
}
function initialState() {
  return { version: 0, packets: [], matches: {}, watchlist: [
    item("Organic baby spinach", "fda-food", "spinach", "Example household item"),
    item("Toyota Camry", "nhtsa", "4T1BF1FK5EU123456", "Example VIN"),
    item("Collapsible baby stroller", "cpsc", "stroller", "Example household item")
  ] };
}
export function canonicalJSON(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canonicalJSON(value[k])).join(",") + "}";
  return JSON.stringify(value);
}
export function packetMarkdown(packet) {
  const d = packet.dossier;
  const records = d.agencyRecords.map(r => "### " + r.agency + " · " + r.recallNumber + "\n\n" +
    [r.productDescription || r.title, r.reasonForRecall || r.hazards?.join(" ") || r.hazard,
      r.distributionPattern || r.remedies?.join(" ") || r.remedy, r.codeInfo, r.sourceUrl || r.url].filter(Boolean).join("\n\n"));
  return ["# RecallDesk safety remedy packet", d.packetId, d.issuedAt, d.holderName + " · " + purposes[d.purpose],
    ...records, "## Household snapshot", ...d.watchlistSnapshot.map(w => "- " + [w.label, agencyNames[w.agency], w.identifier, w.notes].filter(Boolean).join(" · ")),
    d.disclaimer, "SHA-256: " + packet.sha256].join("\n\n");
}

export class App extends EventTarget {
  static get page() { return this.instance ??= new App(); }
  constructor(storage) {
    super();
    if (storage === undefined && typeof window !== "undefined") {
      try { storage = window.localStorage; } catch { /* Session-only storage. */ }
    }
    this.storage = storage;
    this.sessionOnly = !storage;
    this.lastSearch = null;
    this.catalog = new Map();
    this.sequence = 0;
    this.queue = Promise.resolve();
    try { this.refresh(); }
    catch {
      // Preserve any unreadable stored data. This session may still use the desk.
      this.storage = null;
      this.sessionOnly = true;
      this.data = { version: 0, packets: [], matches: {}, watchlist: [] };
    }
    if (!this.data) {
      this.data = initialState();
      try { this.save(this.data); }
      catch { this.storage = null; this.sessionOnly = true; }
    }
    if (typeof window !== "undefined") window.addEventListener("storage", event => {
      if (event.key === key || event.key === null) { this.refresh(); this.changed(); }
    });
  }
  refresh() {
    const raw = this.storage?.getItem(key);
    if (raw) this.data = JSON.parse(raw);
    else if (this.storage && this.data) {
      // Clearing browser storage in another tab revokes the cached household copy.
      this.data = { version: this.data.version, packets: [], matches: {}, watchlist: [] };
    }
  }
  save(next) {
    this.storage?.setItem(key, JSON.stringify(next));
    this.data = next;
  }
  changed() { this.dispatchEvent(new Event("change")); }
  getState() {
    this.refresh();
    const { version, packets, watchlist } = this.data;
    return copy({ ok: true, today: now().slice(0, 10), version, watchlist, packets, lastSearch: this.lastSearch, pageFacts });
  }
  // All tabs on this origin share the lock. Re-read the persisted version inside it.
  mutate(operation, expectedVersion) {
    const run = async () => {
      this.refresh();
      if (expectedVersion !== undefined && expectedVersion !== this.data.version) return fail("expectedVersion", versionMessage);
      const next = copy(this.data);
      const result = await operation(next);
      if (!result.ok) return result;
      next.version++;
      try { this.save(next); } catch { return fail("storage", "Browser storage is full or unavailable. The change could not be saved."); }
      this.changed();
      return { ...result, version: next.version };
    };
    if (globalThis.navigator?.locks) return navigator.locks.request(key, run);
    const pending = this.queue.then(run);
    this.queue = pending.catch(() => {});
    return pending;
  }
  async lookup(method, args) {
    const call = ++this.sequence;
    const result = await agencies[method](args);
    for (const record of recordsOf(result)) this.catalog.set(record.recallNumber, copy(record));
    if (call === this.sequence) {
      this.lastSearch = copy(result);
      this.changed();
    }
    return result;
  }
  searchFdaRecalls(args) { return this.lookup("searchFdaRecalls", args); }
  searchCpscRecalls(args) { return this.lookup("searchCpscRecalls", args); }
  decodeVehicleVin(args) { return this.lookup("decodeVehicleVin", args); }
  searchVehicleRecalls(args) { return this.lookup("searchVehicleRecalls", args); }
  addWatchlistItem({ label, agency, identifier, notes = "", expectedVersion }) {
    return this.mutate(next => {
      if (typeof label !== "string" || !label.trim() || label.trim().length > 120) return fail("label", "Enter an item name of up to 120 characters.");
      if (!Object.hasOwn(agencyNames, agency)) return fail("agency", "Choose a supported agency.");
      if (typeof identifier !== "string" || !identifier.trim() || identifier.trim().length > 300) return fail("identifier", "Enter a product term, lot reference or VIN of up to 300 characters.");
      if (typeof notes !== "string" || notes.length > 500) return fail("notes", "Keep notes within 500 characters.");
      identifier = identifier.trim();
      if (agency === "nhtsa") {
        identifier = identifier.toUpperCase();
        if (!agencies.vinPattern.test(identifier)) return fail("identifier", "Enter a valid 17-character VIN.");
      }
      if (next.watchlist.some(w => w.agency === agency && w.identifier.toLowerCase() === identifier.toLowerCase())) return fail("identifier", "This identifier is already on your watchlist.");
      const added = item(label.trim(), agency, identifier, notes.trim());
      next.watchlist.push(added);
      return { ok: true, item: copy(added) };
    }, expectedVersion);
  }
  removeWatchlistItem({ id, expectedVersion }) {
    return this.mutate(next => {
      const index = next.watchlist.findIndex(w => w.id === id);
      if (index < 0) return fail("id", "This item is no longer on the watchlist.");
      next.watchlist.splice(index, 1);
      delete next.matches[id];
      return { ok: true, id };
    }, expectedVersion);
  }
  clearWatchlist() {
    return this.mutate(next => { next.watchlist = []; next.matches = {}; return { ok: true }; });
  }
  async checkAll() {
    const { watchlist } = this.getState();
    const checks = [];
    for (const w of watchlist) {
      const args = { query: w.identifier, limit: 15 };
      const result = w.agency === "nhtsa" ? await agencies.decodeVehicleVin({ vin: w.identifier })
        : w.agency === "cpsc" ? await agencies.searchCpscRecalls(args) : await agencies.checkFdaIdentifier({ ...args, category: w.agency.slice(4) });
      checks.push({ id: w.id, result });
    }
    return this.mutate(next => {
      let unavailable = 0;
      for (const { id, result } of checks) {
        const w = next.watchlist.find(w => w.id === id);
        if (!w) continue;
        w.lastCheckedAt = now();
        if (!result.ok || result.recallsStatus === "unavailable") {
          unavailable++; w.matchedRecallCount = null; delete next.matches[id];
        } else {
          next.matches[id] = recordsOf(result);
          w.matchedRecallCount = next.matches[id].length;
        }
      }
      return { ok: true, unavailable };
    });
  }
  matchedRecords() {
    return Object.values(this.data.matches).flat();
  }
  checkSafetyPacket({ holderName, purpose, recallNumbers, expectedVersion } = {}) {
    this.refresh();
    if (!Number.isInteger(expectedVersion) || expectedVersion !== this.data.version) return fail("expectedVersion", versionMessage);
    if (typeof holderName !== "string" || !holderName.trim() || holderName.trim().length > 100) return fail("holderName", "Enter the holder's name, up to 100 characters.");
    if (!Object.hasOwn(purposes, purpose)) return fail("purpose", "Choose a packet purpose.");
    const matched = this.matchedRecords();
    const pool = new Map([...this.catalog, ...matched.map(r => [r.recallNumber, r])]);
    const ids = recallNumbers ?? [...new Set([...recordsOf(this.lastSearch), ...matched].map(r => r.recallNumber))];
    if (!Array.isArray(ids) || !ids.length || ids.some(id => !pool.has(id))) return fail("recallNumbers", "Select at least one recall retrieved from an agency. Every number must match a retrieved record.");
    return copy({ ok: true, holderName: holderName.trim(), purpose, agencyRecords: [...new Set(ids)].map(id => pool.get(id)),
      watchlistSnapshot: this.data.watchlist, version: expectedVersion });
  }
  issueSafetyPacket(args) {
    const review = this.checkSafetyPacket(args);
    if (!review.ok) return Promise.resolve(review);
    return this.mutate(async next => {
      const checked = this.checkSafetyPacket(args);
      if (!checked.ok) return checked;
      if (canonicalJSON(checked) !== canonicalJSON(review)) return fail("recallNumbers", "The records changed. Review the packet again.");
      const dossier = { packetId: "RD-" + crypto.randomUUID(), issuedAt: now(), holderName: checked.holderName, purpose: checked.purpose,
        agencyRecords: checked.agencyRecords, watchlistSnapshot: checked.watchlistSnapshot, disclaimer };
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJSON(dossier)));
      const sha256 = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
      const packet = { dossier, sha256, integrityFormat: "SHA-256 of UTF-8 compact JSON of dossier, recursively sorting object keys in UTF-16 order and preserving array order." };
      next.packets.push(packet);
      return { ok: true, packet: copy(packet) };
    });
  }
}

