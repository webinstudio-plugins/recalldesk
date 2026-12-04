/** The official action transport limits each receipt to 65,536 JSON characters.
 * Full records and immutable packets remain available in the page and its downloads.
 */
export function actionResult(result) {
  if (JSON.stringify(result).length <= 64000) return result;
  const note = "Abbreviated for the agent transport. Open the agency source or the desk ledger for full text.";
  const summary = packet => ({
    packetId: packet.dossier.packetId,
    issuedAt: packet.dossier.issuedAt,
    holderName: packet.dossier.holderName,
    purpose: packet.dossier.purpose,
    recallCount: packet.dossier.agencyRecords.length,
    sha256: packet.sha256
  });
  if (result.packet) return { ok: result.ok, version: result.version, packet: summary(result.packet), note };
  if (result.packets) {
    return { ok: true, version: result.version, today: result.today, pageFacts: result.pageFacts,
      watchlist: result.watchlist.slice(-20), watchlistCount: result.watchlist.length,
      packets: result.packets.slice(-10).map(summary), packetCount: result.packets.length,
      lastSearch: result.lastSearch ? briefLookup(result.lastSearch) : null, note };
  }
  return { ...briefLookup(result), note };
}

function briefLookup(result) {
  const field = result.records ? "records" : "recalls";
  return { ...result, [field]: (result[field] || []).map(record => {
    const excerpt = text => text?.length > 240 ? text.slice(0, 239) + "…" : text;
    return {
      agency: record.agency, category: record.category, recallNumber: record.recallNumber,
      classification: record.classification, status: record.status, date: record.reportDate || record.recallDate,
      title: excerpt(record.title || record.productDescription), hazard: excerpt(record.reasonForRecall || record.hazard || record.hazards?.[0]),
      remedy: excerpt(record.remedy || record.remedies?.[0]), codeInfo: excerpt(record.codeInfo),
      sourceUrl: record.sourceUrl || record.url
    };
  }) };
}

