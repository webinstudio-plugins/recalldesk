import * as publicLookups from "../public-lookups.js";
import { registerLookups } from "../lookup-actions.js";

export function registerActions(registry) {
  registerLookups(registry, publicLookups, { availability: "bridge", callerOrigins: ["*"] });
}

