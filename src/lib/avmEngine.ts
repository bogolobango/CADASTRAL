import type { AvmCalculation, Jurisdiction, PropertyAsset } from '../types';
import { JURISDICTION_BENCHMARKS } from '../data/benchmarkData';

/**
 * Deterministic Tri-Approach Commercial Property Automated Valuation Model (AVM).
 * Combines:
 * 1. Tax-Loaded Income Capitalization Approach (NOI / (Market Cap Rate + Effective Tax Rate Load))
 * 2. Adjusted Sales Comparison Approach (Weighted median adjusted $/SF across comparable trades)
 * 3. Assessment Equity / Uniformity Approach (Peer median assessed $/SF - key in TX §42.26 & Cook County)
 */
export function computePropertyAvm(property: PropertyAsset): AvmCalculation {
  const safeSqFt = Math.max(property.grossSqFt, 1);
  const safeAssessed = Math.max(property.assessedValue, 1);

  // 1. Income Capitalization Approach (Tax-Loaded Direct Cap)
  // Adjust baseline NOI for vacancy delta vs. stabilized 8% benchmark and expense structure
  const vacancyAdjustmentFactor = Math.max(0.55, 1 - Math.max(0, property.vacancyRate - 7) * 0.009);
  const expenseAdjustmentFactor = Math.max(0.65, 1 - Math.max(0, property.expenseRatio - 38) * 0.005);
  const effectiveNoi = property.noi * vacancyAdjustmentFactor * expenseAdjustmentFactor;

  // Tax-loaded cap rate adds the effective tax rate load when capitalizing pre-tax NOI
  const taxLoadPct = property.effectiveTaxRate * 0.45;
  const taxLoadedCapRate = Math.max(3.5, property.marketCapRate + taxLoadPct);
  const incomeApproachValue = Math.round(effectiveNoi / (taxLoadedCapRate / 100));

  // 2. Sales Comparison Approach
  const comps = property.compsSummary.length > 0 ? property.compsSummary : [];
  let salesCompPerSqFt = (safeAssessed / safeSqFt) * 0.9;
  let peerMedianAssessedPerSqFt = (safeAssessed / safeSqFt) * 0.89;

  if (comps.length > 0) {
    const adjustedSales = comps
      .map((c) => c.salePricePerSqFt * (1 + c.adjustmentPct / 100))
      .sort((a, b) => a - b);
    const mid = Math.floor(adjustedSales.length / 2);
    salesCompPerSqFt =
      adjustedSales.length % 2 === 0
        ? (adjustedSales[mid - 1] + adjustedSales[mid]) / 2
        : adjustedSales[mid];

    const assessedPeers = comps.map((c) => c.assessedPerSqFt).sort((a, b) => a - b);
    peerMedianAssessedPerSqFt =
      assessedPeers.length % 2 === 0
        ? (assessedPeers[mid - 1] + assessedPeers[mid]) / 2
        : assessedPeers[mid];
  }

  const salesCompValue = Math.round(salesCompPerSqFt * safeSqFt);
  const equityApproachValue = Math.round(peerMedianAssessedPerSqFt * safeSqFt);

  // Normalize weights to 100%
  const rawWeightSum = property.weightIncome + property.weightComps + property.weightEquity;
  const wInc = rawWeightSum > 0 ? property.weightIncome / rawWeightSum : 0.55;
  const wCmp = rawWeightSum > 0 ? property.weightComps / rawWeightSum : 0.25;
  const wEq = rawWeightSum > 0 ? property.weightEquity / rawWeightSum : 0.2;

  const blendedAvmValue = Math.round(
    incomeApproachValue * wInc + salesCompValue * wCmp + equityApproachValue * wEq
  );

  const indicatedReduction = Math.max(0, safeAssessed - blendedAvmValue);
  const overAssessmentPct = (indicatedReduction / safeAssessed) * 100;

  const yoyAssessmentJumpPct =
    property.priorAssessedValue > 0
      ? ((safeAssessed - property.priorAssessedValue) / property.priorAssessedValue) * 100
      : 0;

  const jBench = JURISDICTION_BENCHMARKS[property.jurisdiction];
  const classPerf = jBench.assetClassPerformance.find((a) => a.assetClass === property.assetClass);
  const peerMedianYoyPct = classPerf?.peerMedianYoyPct ?? 3.4;

  const taxRateDec = property.effectiveTaxRate / 100;
  const currentAnnualTax = Math.round(safeAssessed * taxRateDec);
  const modeledAnnualTax = Math.round(Math.min(safeAssessed, blendedAvmValue) * taxRateDec);
  const grossAnnualTaxSavings = Math.max(0, currentAnnualTax - modeledAnnualTax);

  // Contingency fee applies to first-year tax savings; upfront evidence fee is credited against contingency
  const rawContingency = Math.round(grossAnnualTaxSavings * (property.contingencyFeePct / 100));
  const contingencyFeeAmount =
    grossAnnualTaxSavings > 0 ? Math.max(property.evidenceFee, rawContingency) : 0;
  const netCfoSavings = Math.max(0, grossAnnualTaxSavings - contingencyFeeAmount);

  // Capitalized equity value creation from permanent/multi-year NOI expansion
  const impliedEquityLift = Math.round(grossAnnualTaxSavings / (property.marketCapRate / 100));

  let recommendation: 'Strong File' | 'Selective Review' | 'Hold' = 'Hold';
  if (overAssessmentPct >= 8.5 && grossAnnualTaxSavings >= 35000) {
    recommendation = 'Strong File';
  } else if (overAssessmentPct >= 4.5 && grossAnnualTaxSavings >= 15000) {
    recommendation = 'Selective Review';
  }

  // Deterministic confidence score derived from comp density and approach convergence
  const spreadRatio =
    blendedAvmValue > 0
      ? (Math.max(incomeApproachValue, salesCompValue, equityApproachValue) -
          Math.min(incomeApproachValue, salesCompValue, equityApproachValue)) /
        blendedAvmValue
      : 0.3;
  const compBonus = Math.min(comps.length, 6) * 2.2;
  const confidenceScore = Math.max(
    64,
    Math.min(96, Math.round(84 + compBonus - spreadRatio * 42))
  );

  return {
    incomeApproachValue,
    taxLoadedCapRate: Number(taxLoadedCapRate.toFixed(2)),
    salesCompValue,
    equityApproachValue,
    blendedAvmValue,
    indicatedReduction,
    overAssessmentPct: Number(overAssessmentPct.toFixed(1)),
    yoyAssessmentJumpPct: Number(yoyAssessmentJumpPct.toFixed(1)),
    peerMedianYoyPct,
    currentAnnualTax,
    modeledAnnualTax,
    grossAnnualTaxSavings,
    contingencyFeeAmount,
    netCfoSavings,
    impliedEquityLift,
    recommendation,
    confidenceScore,
    assessedPerSqFt: Math.round(safeAssessed / safeSqFt),
    avmPerSqFt: Math.round(blendedAvmValue / safeSqFt),
    peerMedianAssessedPerSqFt: Math.round(peerMedianAssessedPerSqFt),
  };
}

export interface ReassessmentSimulationInput {
  jurisdiction: Jurisdiction;
  purchasePrice: number;
  currentAssessedValue: number;
  effectiveTaxRate: number;
  goingInCapRate: number;
  appealMitigationPct: number;
}

export interface ReassessmentSimulationOutput {
  reassessmentTriggerRatio: number;
  unmitigatedPostSaleAssessment: number;
  mitigatedPostSaleAssessment: number;
  currentAnnualTax: number;
  unmitigatedAnnualTax: number;
  mitigatedAnnualTax: number;
  annualTaxShockUnmitigated: number;
  annualTaxShockMitigated: number;
  year1SavingsFromDefense: number;
  goingInCapDragBps: number;
  riskTier: 'High Reassessment Shock' | 'Moderate Reassessment Risk' | 'Managed Exposure';
  statutoryMechanism: string;
}

export function simulatePostAcquisitionReassessment(
  input: ReassessmentSimulationInput
): ReassessmentSimulationOutput {
  const triggerByJurisdiction: Record<Jurisdiction, { ratio: number; note: string }> = {
    NYC: {
      ratio: 0.78,
      note: 'NYC DOF phases commercial Class 4 increases over 5 years (transitional assessment), dampening Year-1 cash shock while locking in multi-year tax escalation.',
    },
    'Cook County': {
      ratio: 0.91,
      note: 'Cook County reassesses triennially by township, but recorded deed prices frequently trigger assessor chases and Board of Review valuation resets on the next roll.',
    },
    Texas: {
      ratio: 0.96,
      note: 'Texas is a non-disclosure state, yet CADs aggressively chase commercial closings via broker surveys and debt filings; §42.26 equity defense is critical immediately post-close.',
    },
  };

  const config = triggerByJurisdiction[input.jurisdiction];
  const unmitigatedPostSaleAssessment = Math.round(
    Math.max(input.currentAssessedValue, input.purchasePrice * config.ratio)
  );

  const reassessmentDelta = Math.max(0, unmitigatedPostSaleAssessment - input.currentAssessedValue);
  const mitigatedPostSaleAssessment = Math.round(
    unmitigatedPostSaleAssessment - reassessmentDelta * (input.appealMitigationPct / 100)
  );

  const rate = input.effectiveTaxRate / 100;
  const currentAnnualTax = Math.round(input.currentAssessedValue * rate);
  const unmitigatedAnnualTax = Math.round(unmitigatedPostSaleAssessment * rate);
  const mitigatedAnnualTax = Math.round(mitigatedPostSaleAssessment * rate);

  const annualTaxShockUnmitigated = Math.max(0, unmitigatedAnnualTax - currentAnnualTax);
  const annualTaxShockMitigated = Math.max(0, mitigatedAnnualTax - currentAnnualTax);
  const year1SavingsFromDefense = Math.max(0, annualTaxShockUnmitigated - annualTaxShockMitigated);

  const goingInCapDragBps =
    input.purchasePrice > 0
      ? Math.round((annualTaxShockUnmitigated / input.purchasePrice) * 10000)
      : 0;

  let riskTier: ReassessmentSimulationOutput['riskTier'] = 'Managed Exposure';
  if (goingInCapDragBps >= 55) {
    riskTier = 'High Reassessment Shock';
  } else if (goingInCapDragBps >= 25) {
    riskTier = 'Moderate Reassessment Risk';
  }

  return {
    reassessmentTriggerRatio: config.ratio,
    unmitigatedPostSaleAssessment,
    mitigatedPostSaleAssessment,
    currentAnnualTax,
    unmitigatedAnnualTax,
    mitigatedAnnualTax,
    annualTaxShockUnmitigated,
    annualTaxShockMitigated,
    year1SavingsFromDefense,
    goingInCapDragBps,
    riskTier,
    statutoryMechanism: config.note,
  };
}

export function formatCurrency(value: number, compact = false): string {
  if (compact) {
    if (Math.abs(value) >= 1_000_000_000) {
      return `$${(value / 1_000_000_000).toFixed(2)}B`;
    }
    if (Math.abs(value) >= 1_000_000) {
      return `$${(value / 1_000_000).toFixed(2)}M`;
    }
    if (Math.abs(value) >= 1_000) {
      return `$${(value / 1_000).toFixed(0)}K`;
    }
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export function daysUntilDeadline(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
