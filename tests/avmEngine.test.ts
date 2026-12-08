import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PropertyAsset } from '../src/types';
import {
  computePropertyAvm,
  getStatutoryAssessmentRatio,
  NYC_CLASS_TAX_RATES,
} from '../src/lib/avmEngine';
import {
  dedupeLatestNycRollRows,
  extractBuildingClassPrefix,
  filterNycPortfolioSales,
} from '../src/lib/rollFilters';

function nycOffice(overrides: Partial<PropertyAsset> = {}): PropertyAsset {
  return {
    id: 'test-462-broadway',
    ownerId: 'test-user',
    parcelId: '1-00473-0001',
    name: '462 Broadway',
    address: '462 Broadway, New York, NY 10013',
    jurisdiction: 'NYC',
    submarket: 'Manhattan · SoHo',
    assetClass: 'Office',
    grossSqFt: 141_050,
    yearBuilt: 1880,
    assessedValue: 56_099_000,
    priorAssessedValue: 36_419_000,
    billableAssessedValue: 0,
    nominalTaxRate: NYC_CLASS_TAX_RATES['4'],
    effectiveTaxRate: Number((NYC_CLASS_TAX_RATES['4'] * 0.45).toFixed(2)),
    localClassCode: 'O5',
    rollStage: 'final',
    taxYear: '2027',
    noi: 4_800_000,
    marketCapRate: 7.0,
    vacancyRate: 12.0,
    expenseRatio: 38.0,
    weightIncome: 70,
    weightComps: 15,
    weightEquity: 15,
    contingencyFeePct: 30,
    evidenceFee: 750,
    appealStage: 'Scan',
    assignedCounsel: 'Marcus & Co. Certiorari LLP',
    filingDeadline: '2027-03-01',
    primaryArgument: 'Income Capitalization (TC201 / RPIE Actuals)',
    realizedReduction: 0,
    compsSummary: [],
    verifiedSales: [],
    ...overrides,
  };
}

describe('NYC tax calculation and transitional phase-in savings', () => {
  it('NYC current tax uses phased-in billable assessed value x nominal class rate (462 Broadway FY27)', () => {
    const property = nycOffice({
      billableAssessedValue: 19_324_080,
      nominalTaxRate: 10.762,
    });
    const avm = computePropertyAvm(property);

    // 19,324,080 x 10.762% = $2,079,657 (NOT $56,099,000 x 4.78% = $2,681,532)
    assert.equal(avm.currentAnnualTax, 2_079_657);
  });

  it('NYC fully phased annual savings equals (statutory AV - reduced statutory AV) x nominalTaxRate / 100', () => {
    const property = nycOffice({
      billableAssessedValue: 19_324_080,
      nominalTaxRate: NYC_CLASS_TAX_RATES['4'],
      noi: 4_800_000,
      marketCapRate: 7.0,
    });
    const avm = computePropertyAvm(property);

    assert.ok(avm.blendedAvmValue !== null);
    const expectedStatutoryAv = Math.round(property.assessedValue * 0.45);
    const expectedReducedStatutoryAv = Math.round(
      Math.min(property.assessedValue, avm.blendedAvmValue) * 0.45
    );
    const expectedFullyPhasedSavings = Math.round(
      ((expectedStatutoryAv - expectedReducedStatutoryAv) * NYC_CLASS_TAX_RATES['4']) / 100
    );

    assert.equal(avm.statutoryAssessedValue, expectedStatutoryAv);
    assert.equal(avm.grossAnnualTaxSavings, expectedFullyPhasedSavings);
  });

  it('NYC falls back to full market value x effectiveTaxRate when billableAssessedValue is missing (0)', () => {
    const property = nycOffice({
      billableAssessedValue: 0,
      effectiveTaxRate: 4.78,
    });
    const avm = computePropertyAvm(property);

    assert.equal(avm.currentAnnualTax, Math.round(56_099_000 * 0.0478));
  });
});

describe('Cook County statutory assessment ratios and incentive classes', () => {
  it('Cook County incentive classes (6b/7/8) use 10% while Class 5 uses 25%', () => {
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Industrial', '663'), 0.1);
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Industrial', '593'), 0.25);
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Office', '742'), 0.1);
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Retail', '811'), 0.1);
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Multifamily', '318'), 0.1);
    // Fallback without localClassCode preserves existing class defaults
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Industrial'), 0.25);
    assert.equal(getStatutoryAssessmentRatio('Cook County', 'Multifamily'), 0.1);
  });
});

describe('Fee model deposit credit and balance due', () => {
  it('credits upfront deposit against contingency fee when raw contingency < deposit (no minimum fee floor)', () => {
    // Construct a Texas asset (100% ratio, 2.0% tax rate) with an exact $100,000 reduction -> $2,000 gross savings
    // At 25% contingency: raw fee = $500 < $750 deposit
    const property = nycOffice({
      jurisdiction: 'Texas',
      assessedValue: 10_000_000,
      billableAssessedValue: 0,
      nominalTaxRate: 0,
      effectiveTaxRate: 2.0,
      marketCapRate: 8.0, // tax-loaded = 10.0%
      noi: 990_000, // income value = $9,900,000 -> reduction = $100,000 -> savings = $2,000
      contingencyFeePct: 25,
      evidenceFee: 750,
    });

    const avm = computePropertyAvm(property);
    assert.equal(avm.grossAnnualTaxSavings, 2_000);
    assert.equal(avm.contingencyFeeAmount, 500);
    assert.equal(avm.depositCredited, 500);
    assert.equal(avm.balanceDueAfterDeposit, 0);
    assert.equal(avm.netCfoSavings, 1_500);
  });

  it('credits full deposit and computes remaining balance when raw contingency > deposit', () => {
    // Reduction = $5,000,000 @ 2.0% -> $100,000 gross savings; 25% fee = $25,000
    const property = nycOffice({
      jurisdiction: 'Texas',
      assessedValue: 15_000_000,
      billableAssessedValue: 0,
      nominalTaxRate: 0,
      effectiveTaxRate: 2.0,
      marketCapRate: 8.0, // tax-loaded = 10.0%
      noi: 1_000_000, // income value = $10,000,000 -> reduction = $5,000,000 -> savings = $100,000
      contingencyFeePct: 25,
      evidenceFee: 750,
    });

    const avm = computePropertyAvm(property);
    assert.equal(avm.grossAnnualTaxSavings, 100_000);
    assert.equal(avm.contingencyFeeAmount, 25_000);
    assert.equal(avm.depositCredited, 750);
    assert.equal(avm.balanceDueAfterDeposit, 24_250);
    assert.equal(avm.netCfoSavings, 75_000);
  });

  it('charges $0 fee, $0 credited deposit, and $0 balance due when savings are $0', () => {
    const fairlyAssessed = nycOffice({
      assessedValue: 40_000_000,
      noi: 5_200_000, // at 11.84% loaded cap -> ~$43.9M > $40M roll
      marketCapRate: 7.0,
    });

    const avm = computePropertyAvm(fairlyAssessed);
    assert.equal(avm.recommendation, 'Hold');
    assert.equal(avm.grossAnnualTaxSavings, 0);
    assert.equal(avm.contingencyFeeAmount, 0);
    assert.equal(avm.depositCredited, 0);
    assert.equal(avm.balanceDueAfterDeposit, 0);
    assert.equal(avm.netCfoSavings, 0);
  });
});

describe('Evidence-gated screening and calibration checks', () => {
  it('returns screening_only with $0 savings when NOI is missing and no verified sales exist', () => {
    const unmodeled = nycOffice({ noi: 0, verifiedSales: [] });
    const avm = computePropertyAvm(unmodeled);

    assert.equal(avm.valuationMode, 'screening_only');
    assert.equal(avm.blendedAvmValue, null);
    assert.equal(avm.grossAnnualTaxSavings, 0);
    assert.equal(avm.contingencyFeeAmount, 0);
    assert.equal(avm.depositCredited, 0);
    assert.equal(avm.balanceDueAfterDeposit, 0);
  });
});

describe('NYC roll period deduplication and sales portfolio filtering', () => {
  it('prefers latest year and final roll (period 3) over tentative roll (period 1) per parcel', () => {
    const rows = [
      { parid: '1004730001', boro: '1', block: '473', lot: '1', year: '2026', period: '3', curmkttot: '36419000' },
      { parid: '1004730001', boro: '1', block: '473', lot: '1', year: '2027', period: '1', curmkttot: '54000000' },
      { parid: '1004730001', boro: '1', block: '473', lot: '1', year: '2027', period: '3', curmkttot: '56099000' },
      { parid: '1005000010', boro: '1', block: '500', lot: '10', year: '2027', period: '1', curmkttot: '22000000' },
    ];

    const deduped = dedupeLatestNycRollRows(rows);
    assert.equal(deduped.length, 2);

    const broadway = deduped.find((r) => r.parid === '1004730001');
    assert.ok(broadway);
    assert.equal(broadway.year, '2027');
    assert.equal(broadway.period, '3');
    assert.equal(broadway.rollStage, 'final');
    assert.equal(broadway.curmkttot, '56099000');

    const tentativeOnly = deduped.find((r) => r.parid === '1005000010');
    assert.ok(tentativeOnly);
    assert.equal(tentativeOnly.rollStage, 'tentative');
  });

  it('matches NYC building class first letter and drops ALL multi-BBL portfolio sale rows', () => {
    assert.equal(extractBuildingClassPrefix('O6'), 'O');
    assert.equal(extractBuildingClassPrefix('d7'), 'D');
    assert.equal(extractBuildingClassPrefix(''), null);

    const salesRows = [
      // Single-parcel arm's-length office sale -> KEEP
      {
        borough: '1',
        block: '473',
        lot: '10',
        sale_price: '45000000',
        sale_date: '2026-04-15T00:00:00.000',
        gross_square_feet: '100000',
        building_class_at_time_of: 'O5',
        address: '450 BROADWAY',
      },
      // Wrong building class (hotel H3) -> EXCLUDE
      {
        borough: '1',
        block: '475',
        lot: '22',
        sale_price: '60000000',
        sale_date: '2026-05-01T00:00:00.000',
        gross_square_feet: '120000',
        building_class_at_time_of: 'H3',
        address: '100 CROSBY ST',
      },
      // Portfolio sale (same price + date across 2 distinct BBLs) -> DROP BOTH
      {
        borough: '1',
        block: '801',
        lot: '1',
        sale_price: '120000000',
        sale_date: '2026-03-10T00:00:00.000',
        gross_square_feet: '80000',
        building_class_at_time_of: 'O4',
        address: '10 PORT AVE',
      },
      {
        borough: '1',
        block: '801',
        lot: '2',
        sale_price: '120000000',
        sale_date: '2026-03-10T00:00:00.000',
        gross_square_feet: '90000',
        building_class_at_time_of: 'O6',
        address: '12 PORT AVE',
      },
    ];

    const result = filterNycPortfolioSales(salesRows, 'O', '1');
    assert.equal(result.sales.length, 1);
    assert.equal(result.sales[0].bbl, '1-00473-0010');
    assert.equal(result.sales[0].salePricePerSqFt, 450);
    assert.equal(result.droppedPortfolioCount, 2);
  });
});
