import { Currency, FxLookupResult, FxRateEntry } from '../types';

export class FxTable {
  private byCurrency: Map<Exclude<Currency, 'INR'>, FxRateEntry[]> = new Map();

  constructor(entries: FxRateEntry[]) {
    for (const entry of entries) {
      const list = this.byCurrency.get(entry.currency) ?? [];
      list.push(entry);
      this.byCurrency.set(entry.currency, list);
    }
    for (const [curr, list] of this.byCurrency.entries()) {
      list.sort((a, b) => a.date.localeCompare(b.date));
      this.byCurrency.set(curr, list);
    }
  }

  getAllEntries(): FxRateEntry[] {
    const all: FxRateEntry[] = [];
    for (const list of this.byCurrency.values()) {
      all.push(...list);
    }
    return all.sort((a, b) => a.date.localeCompare(b.date) || a.currency.localeCompare(b.currency));
  }

  lookup(currency: Currency, targetDate: string): FxLookupResult {
    if (currency === 'INR') {
      return {
        rate: 1,
        rateDate: targetDate,
        requestedDate: targetDate,
        isFallback: false,
      };
    }

    const list = this.byCurrency.get(currency) ?? [];
    const exact = list.find((e) => e.date === targetDate);
    if (exact) {
      return {
        rate: exact.inr_per_unit,
        rateDate: exact.date,
        requestedDate: targetDate,
        isFallback: false,
      };
    }

    // Fall back to latest available rate prior to targetDate (e.g. 2026-12-13 uses 2026-12-12)
    let prior: FxRateEntry | undefined;
    for (const entry of list) {
      if (entry.date <= targetDate) {
        prior = entry;
      } else {
        break;
      }
    }

    if (prior) {
      return {
        rate: prior.inr_per_unit,
        rateDate: prior.date,
        requestedDate: targetDate,
        isFallback: true,
      };
    }

    // Fallback to earliest available rate if before range
    const earliest = list[0];
    return {
      rate: earliest ? earliest.inr_per_unit : 1,
      rateDate: earliest ? earliest.date : targetDate,
      requestedDate: targetDate,
      isFallback: true,
    };
  }
}
