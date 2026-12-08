/**
 * Pure filtering and deduplication helpers for NYC DOF tax roll (8y4t-faws)
 * and NYC DOF annualized/rolling sales (usep-8jbt).
 */

export type NycRollStage = 'final' | 'tentative';

export interface NycRollRow {
  parid?: unknown;
  boro?: unknown;
  block?: unknown;
  lot?: unknown;
  year?: unknown;
  period?: unknown;
  [key: string]: unknown;
}

export function extractBuildingClassPrefix(buildingClass?: unknown): string | null {
  const cleaned = String(buildingClass ?? '').trim().toUpperCase();
  if (!cleaned) return null;
  const first = cleaned[0];
  return /^[A-Z]$/.test(first) ? first : null;
}

// NYC DOF dataset 8y4t-faws: period '3' is the Final Assessment Roll (May);
// period '1' is the Tentative Assessment Roll (January).
export function nycPeriodPriority(period: unknown): number {
  const p = String(period ?? '').trim();
  if (p === '3') return 2;
  if (p === '1') return 1;
  return 0;
}

export function nycPeriodToRollStage(period: unknown): NycRollStage {
  return String(period ?? '').trim() === '3' ? 'final' : 'tentative';
}

export function formatNycBbl(
  row: { boro?: unknown; borough?: unknown; block?: unknown; lot?: unknown; [key: string]: unknown },
  fallbackBoro = '1'
): string {
  const boro = String(row.boro ?? row.borough ?? fallbackBoro).trim() || fallbackBoro;
  const block = String(row.block ?? '').trim().padStart(5, '0');
  const lot = String(row.lot ?? '').trim().padStart(4, '0');
  return `${boro}-${block}-${lot}`;
}

/**
 * Deduplicates NYC 8y4t-faws rows by parcel, keeping strictly the latest year
 * and within that year preferring period '3' (final) over period '1' (tentative).
 */
export function dedupeLatestNycRollRows<T extends NycRollRow>(rows: T[]): Array<T & { rollStage: NycRollStage }> {
  const bestByParcel = new Map<string, { row: T; yearNum: number; periodPrio: number }>();

  for (const row of rows) {
    const parcelKey =
      String(row.parid ?? '').trim() || formatNycBbl(row);
    const yearNum = Number(row.year) || 0;
    const periodPrio = nycPeriodPriority(row.period);

    const existing = bestByParcel.get(parcelKey);
    if (
      !existing ||
      yearNum > existing.yearNum ||
      (yearNum === existing.yearNum && periodPrio > existing.periodPrio)
    ) {
      bestByParcel.set(parcelKey, { row, yearNum, periodPrio });
    }
  }

  return Array.from(bestByParcel.values()).map(({ row }) => ({
    ...row,
    rollStage: nycPeriodToRollStage(row.period),
  }));
}

export interface NycSaleRow {
  borough?: unknown;
  block?: unknown;
  lot?: unknown;
  sale_price?: unknown;
  sale_date?: unknown;
  gross_square_feet?: unknown;
  building_class_at_time_of?: unknown;
  building_class_at_time_of_sale?: unknown;
  address?: unknown;
  neighborhood?: unknown;
  year_built?: unknown;
  [key: string]: unknown;
}

export interface FilteredNycSale {
  bbl: string;
  salePrice: number;
  grossSqFt: number;
  salePricePerSqFt: number;
  saleDate: string;
  buildingClass: string;
  row: NycSaleRow;
}

/**
 * Filters NYC DOF usep-8jbt deed sales:
 * 1. Keeps only rows matching the subject's building class first letter.
 * 2. Drops ALL rows whose (sale_price, sale_date) appears on more than one distinct BBL
 *    (multi-parcel portfolio sales record the full portfolio price on every lot, inflating $/SF).
 */
export function filterNycPortfolioSales(
  rows: NycSaleRow[],
  classPrefix: string,
  fallbackBoro = '1'
): { sales: FilteredNycSale[]; droppedPortfolioCount: number } {
  const prefix = classPrefix.trim().toUpperCase()[0] ?? '';

  // First pass: parse valid priced sales and detect multi-BBL portfolio trades across all fetched rows
  const parsed: FilteredNycSale[] = [];
  const bblsByPriceDate = new Map<string, Set<string>>();

  for (const row of rows) {
    const bbl = formatNycBbl(row, fallbackBoro);
    const saleDate = String(row.sale_date ?? '').slice(0, 10);
    const salePrice = Math.round(Number(String(row.sale_price ?? '0').replace(/,/g, '')) || 0);
    const grossSqFt = Math.round(
      Number(String(row.gross_square_feet ?? '0').replace(/,/g, '')) || 0
    );
    const bldgClass = String(
      row.building_class_at_time_of ?? row.building_class_at_time_of_sale ?? ''
    )
      .trim()
      .toUpperCase();

    if (salePrice <= 0 || !saleDate) continue;

    // Record (sale_price, sale_date) -> distinct BBLs BEFORE class filtering so cross-class
    // portfolio lots sharing the same deed price & date are still caught and excluded.
    const portfolioKey = `${salePrice}|${saleDate}`;
    const bblSet = bblsByPriceDate.get(portfolioKey) ?? new Set<string>();
    bblSet.add(bbl);
    bblsByPriceDate.set(portfolioKey, bblSet);

    if (grossSqFt <= 0) continue;
    if (prefix && !bldgClass.startsWith(prefix)) continue;

    parsed.push({
      bbl,
      salePrice,
      grossSqFt,
      salePricePerSqFt: Math.round(salePrice / grossSqFt),
      saleDate,
      buildingClass: bldgClass,
      row,
    });
  }

  let droppedPortfolioCount = 0;
  const seenBblDate = new Set<string>();
  const sales: FilteredNycSale[] = [];

  for (const item of parsed) {
    const portfolioKey = `${item.salePrice}|${item.saleDate}`;
    const bblSet = bblsByPriceDate.get(portfolioKey);
    if (bblSet && bblSet.size > 1) {
      droppedPortfolioCount++;
      continue;
    }

    const dedupeKey = `${item.bbl}-${item.saleDate}`;
    if (seenBblDate.has(dedupeKey)) continue;
    seenBblDate.add(dedupeKey);

    sales.push(item);
  }

  return { sales, droppedPortfolioCount };
}
