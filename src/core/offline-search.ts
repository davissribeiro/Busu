import { normalizeSearchText } from './semob-normalize.ts';
import type { OfflineSearchEntry, SearchEntryKind } from '../types/transit.ts';

export interface OfflineSearchOptions {
  kinds?: readonly SearchEntryKind[];
  limit?: number;
}

const KIND_BASE_PRIORITY: Record<SearchEntryKind, number> = {
  place: 30,
  quadra: 25,
  line: 22,
  stop: 10,
};

/**
 * Fast, accent-insensitive offline search across places, quadras, stops, and lines.
 */
export function searchOfflineIndex(
  index: readonly OfflineSearchEntry[],
  rawQuery: string,
  options: OfflineSearchOptions = {},
): OfflineSearchEntry[] {
  const query = normalizeSearchText(rawQuery);
  if (!query) return [];

  const queryTokens = query.split(/\s+/).filter(Boolean);
  if (queryTokens.length === 0) return [];

  const allowedKinds = options.kinds ? new Set(options.kinds) : null;
  const limit = options.limit ?? 15;

  const scored: Array<{ entry: OfflineSearchEntry; score: number }> = [];

  for (const entry of index) {
    if (allowedKinds && !allowedKinds.has(entry.kind)) continue;

    const hay = entry.tokens;
    let allMatched = true;
    let tokenScore = 0;

    for (const qt of queryTokens) {
      if (hay === qt || entry.lineNumber?.toLowerCase() === qt) {
        tokenScore += 120;
      } else if (hay.startsWith(`${qt} `) || hay.includes(` ${qt} `)) {
        tokenScore += 70;
      } else if (hay.startsWith(qt) || hay.includes(` ${qt}`)) {
        tokenScore += 45;
      } else if (hay.includes(qt)) {
        tokenScore += 20;
      } else {
        allMatched = false;
        break;
      }
    }

    if (!allMatched) continue;

    const labelNorm = normalizeSearchText(entry.label);
    let bonus = KIND_BASE_PRIORITY[entry.kind];
    if (labelNorm === query) bonus += 150;
    else if (labelNorm.startsWith(query)) bonus += 80;
    else if (labelNorm.includes(query)) bonus += 35;

    scored.push({ entry, score: tokenScore + bonus });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.label.localeCompare(b.entry.label, 'pt-BR'));
  return scored.slice(0, limit).map((item) => item.entry);
}
