import { App, agencyNames, purposes } from "./script.js";
import { registerLookups, schema } from "./lookup-actions.js";
import { actionResult } from "./action-result.js";

const string = maxLength => ({ type: "string", minLength: 1, maxLength });
const version = { type: "integer", minimum: 0 };
export function registerActions(registry) {
  const page = App.page;
  const register = (name, method, effect, description, inputSchema) => registry.register({
    name, effect, description, inputSchema, execute: async args => actionResult(await page[method](args))
  });
  register("get_desk_state", "getState", "read", "Read the household watchlist, version, previous search, issued packets, capabilities and official links. Refresh before a write.", schema({}));
  registerLookups(registry, page);
  register("add_watchlist_item", "addWatchlistItem", "write", "Add an item when requested. Use a short searchable product term or VIN as the identifier.", schema({
    label: string(120), agency: { type: "string", enum: Object.keys(agencyNames) }, identifier: string(300), notes: { type: "string", maxLength: 500 }, expectedVersion: version
  }, ["label", "agency", "identifier"]));
  register("remove_watchlist_item", "removeWatchlistItem", "write", "Remove a household item by its current watchlist id.", schema({ id: string(80), expectedVersion: version }, ["id"]));
  register("issue_safety_packet", "issueSafetyPacket", "irreversible", "Issue a checksum-protected local dossier after visitor confirmation. Read the current version this turn. Use retrieved recall numbers or omit to use current search and watchlist matches.", schema({
    holderName: string(100), purpose: { type: "string", enum: Object.keys(purposes) },
    recallNumbers: { type: "array", minItems: 1, items: string(100) }, expectedVersion: { type: "integer", minimum: 0 }
  }, ["holderName", "purpose", "expectedVersion"]));
}

