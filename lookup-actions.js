import { actionResult } from "./action-result.js";

const query = { type: "string", maxLength: 300, description: "Product, hazard or firm search term. Empty returns recent records." };
const limit = { type: "integer", minimum: 1, maximum: 15 };
export const schema = (properties, required = []) => ({ type: "object", additionalProperties: false, properties, required });

export function registerLookups(registry, service, options = {}) {
  for (const [name, method, description, inputSchema] of [
    ["search_fda_recalls", "searchFdaRecalls", "Search FDA enforcement records by category. Use separate lookups for alternative terms. Returns official classifications, lots and distribution.", schema({ category: { type: "string", enum: ["food", "drug", "device"] }, query, limit }, ["category"])],
    ["search_cpsc_recalls", "searchCpscRecalls", "Find consumer product notices by title. Returns products, hazards, remedies and official notice links.", schema({ query, limit })],
    ["decode_vehicle_vin", "decodeVehicleVin", "Decode a 17-character VIN and check year/make/model campaigns. Read recallsStatus before reporting results.", schema({ vin: { type: "string", minLength: 17, maxLength: 17 } }, ["vin"])]
  ]) {
    registry.register({ name, description, inputSchema, effect: "read", ...options, execute: async args => actionResult(await service[method](args)) });
  }
}


