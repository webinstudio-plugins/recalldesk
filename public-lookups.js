export const categories = ["food", "drug", "device"];
export const vinPattern = /^[A-HJ-NPR-Z0-9]{17}$/;
const cpscEndpoint = "https://www.saferproducts.gov/RestWebServices/Recall";
const unavailableNote = "NHTSA recall service timed out; verify directly on nhtsa.gov/recalls using the decoded year/make/model.";
const refuse = (field, reason) => ({ ok: false, field, reason });
const date = value => String(value || "").replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3").split("T")[0];
const names = (items, key = "Name") => (items || []).map(item => item[key]).filter(Boolean);
const quote = value => '"' + value.replace(/([\\"])/g, "\\$1") + '"';

async function readJson(url, { timeout = 15000, fda = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.ok) return await response.json();
    if (fda && response.status === 404) {
      const data = await response.json();
      if (/no matches found/i.test(data.error?.message)) return { results: [] };
    }
    throw new Error("Agency returned HTTP " + response.status);
  } finally {
    clearTimeout(timer);
  }
}

function searchArgs(query, limit) {
  if (typeof query !== "string" || query.length > 300) return refuse("query", "Enter a search term of up to 300 characters.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 15) return refuse("limit", "Choose a result limit from 1 to 15.");
}
function unavailable(agency) {
  return { ok: false, agency, reason: agency + " could not be reached. Try the search again or open the agency website." };
}

const fdaSearchFields = ["product_description", "reason_for_recall", "recalling_firm"];

export function searchFdaRecalls(args = {}) {
  return fdaRecords(args, fdaSearchFields);
}

export function checkFdaIdentifier(args) {
  return fdaRecords(args, [...fdaSearchFields, "code_info", "recall_number"]);
}

async function fdaRecords({ category = "food", query = "", limit = 6 }, fields) {
  if (!categories.includes(category)) return refuse("category", "Choose food, drug or device.");
  const invalid = searchArgs(query, limit);
  if (invalid) return invalid;
  query = query.trim();
  const base = "https://api.fda.gov/" + category + "/enforcement.json";
  const search = query ? fields.map(k => k + ":" + quote(query)).join(" OR ") : "status:Ongoing";
  const params = new URLSearchParams({ search, limit, sort: "report_date:desc" });
  try {
    const data = await readJson(base + "?" + params, { fda: true });
    const records = data.results.map(r => ({
      agency: "FDA", category, recallNumber: r.recall_number, classification: r.classification, status: r.status,
      recallingFirm: r.recalling_firm, productDescription: r.product_description, reasonForRecall: r.reason_for_recall,
      distributionPattern: r.distribution_pattern, recallInitiationDate: date(r.recall_initiation_date),
      reportDate: date(r.report_date), cityState: [r.city, r.state].filter(Boolean).join(", "), codeInfo: r.code_info,
      sourceUrl: base + "?" + new URLSearchParams({ search: "recall_number:" + quote(r.recall_number) })
    }));
    return { ok: true, agency: "FDA", category, query, count: records.length, records };
  } catch { return unavailable("FDA"); }
}

export async function searchCpscRecalls({ query = "", limit = 6 } = {}) {
  const invalid = searchArgs(query, limit);
  if (invalid) return invalid;
  query = query.trim();
  const params = new URLSearchParams({ format: "json", ...(query ? { RecallTitle: query } : { RecallDateStart: "2026-01-01" }) });
  try {
    const data = await readJson(cpscEndpoint + "?" + params);
    const records = data.sort((a,b) => String(b.RecallDate).localeCompare(String(a.RecallDate))).slice(0, limit).map(r => ({
      agency: "CPSC", recallNumber: String(r.RecallNumber), recallDate: date(r.RecallDate), title: r.Title,
      description: r.Description, hazards: names(r.Hazards), remedies: names(r.Remedies),
      products: (r.Products || []).map(p => ({ name: p.Name, units: p.NumberOfUnits || "" })),
      manufacturers: names(r.Manufacturers), url: r.URL
    }));
    return { ok: true, agency: "CPSC", query, count: records.length, records };
  } catch { return unavailable("CPSC"); }
}

export async function searchVehicleRecalls({ make, model, modelYear } = {}) {
  if (![make, model].every(v => typeof v === "string" && v.trim() && v.length <= 100) || !/^\d{4}$/.test(modelYear)) {
    return refuse("vehicle", "Provide the make, model and four-digit model year.");
  }
  const url = "https://api.nhtsa.gov/recalls/recallsByVehicle?" + new URLSearchParams({ make, model, modelYear });
  try {
    const data = await readJson(url, { timeout: 8000 });
    const records = data.results.map(r => ({
      agency: "NHTSA", recallNumber: r.NHTSACampaignNumber, recallDate: r.ReportReceivedDate,
      title: r.Component, description: r.Summary, hazard: r.Consequence, remedy: r.Remedy, manufacturer: r.Manufacturer,
      sourceUrl: "https://www.nhtsa.gov/recalls?nhtsaId=" + encodeURIComponent(r.NHTSACampaignNumber)
    }));
    return { ok: true, agency: "NHTSA", recallsStatus: "available", count: records.length, records };
  } catch {
    return { ok: false, agency: "NHTSA", records: [], recallsStatus: "unavailable", reason: unavailableNote };
  }
}

export async function decodeVehicleVin({ vin } = {}) {
  vin = typeof vin === "string" ? vin.trim().toUpperCase() : "";
  if (!vinPattern.test(vin)) return refuse("vin", "Enter a 17-character VIN using letters and numbers. VINs exclude I, O and Q.");
  try {
    const result = await readJson("https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/" + encodeURIComponent(vin) + "?format=json");
    const r = result.Results[0];
    if (!r?.Make || !r.Model || !r.ModelYear) return refuse("vin", "NHTSA could not identify the year, make and model for this VIN.");
    const vehicle = { vin, make: r.Make, model: r.Model, modelYear: r.ModelYear, bodyClass: r.BodyClass, plantCountry: r.PlantCountry,
      fuelType: r.FuelTypePrimary, vehicleType: r.VehicleType, decoderNote: r.ErrorCode && r.ErrorCode !== "0" ? r.ErrorText : "" };
    const check = await searchVehicleRecalls(vehicle);
    return { ok: true, agency: "NHTSA", vehicle, recalls: check.records || [], recallsStatus: check.recallsStatus,
      recallsNote: check.ok ? "Campaigns match the year, make and model. Verify open recalls for this specific VIN with NHTSA." : unavailableNote };
  } catch { return unavailable("NHTSA"); }
}

