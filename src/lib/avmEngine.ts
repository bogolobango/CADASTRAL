import type {
  AssetClass,
  AvmCalculation,
  DataProvenance,
  Jurisdiction,
  PropertyAsset,
  PropertyProvenance,
} from '../types';

// FY25 published rates (nyc.gov/site/finance/property/property-tax-rates.page). Update when DOF publishes the current year.
export const NYC_CLASS_TAX_RATES: Record<'2' | '4', number> = {
  '2': 12.500,
  '4': 10.762,
};

// Statutory assessment ratios by jurisdiction and local classification:
// - NYC RPTL §1802 / §1805: Class 2 & Class 4 assessed at 45% of Full Market Value.
// - Cook County Classification Ordinance: Class 5 (5xx) commercial/industrial = 25%;
//   Class 3 (3xx) multifamily = 10%; Incentive classes 6b, 7, 8 (6xx/7xx/8xx) = 10%.
//   Verify incentive levels and class codes against the Cook County Assessor's classification
//   document; incentive levels can step up in later years.
// - Texas Property Tax Code §23.01: 100% of Market Value.
export function getStatutoryAssessmentRatio(
  jurisdiction: Jurisdiction,
  assetClass: AssetClass,
  localClassCode?: string
): number {
  if (jurisdiction === 'NYC') return 0.45;
  if (jurisdiction === 'Cook County') {
    const code = (localClassCode ?? '').trim();
    if (code) {
      if (code.startsWith('6') || code.startsWith('7') || code.startsWith('8')) return 0.1;
      if (code.startsWith('3')) return 0.1;
      if (code.startsWith('5')) return 0.25;
    }
    return assetClass === 'Multifamily' ? 0.1 : 0.25;
  }
  return 1.0;
}

export function getDefaultProvenance(property: PropertyAsset): PropertyProvenance {
  const existing = property.dataProvenance;
  return {
    rollValue: existing?.rollValue ?? 'user_entered',
    priorRollValue:
      existing?.priorRollValue ?? (property.priorAssessedValue > 0 ? 'user_entered' : 'missing'),
    billableAssessedValue:
      existing?.billableAssessedValue ??
      ((property.billableAssessedValue ?? 0) > 0 ? 'user_entered' : 'missing'),
    nominalTaxRate:
      existing?.nominalTaxRate ??
      ((property.nominalTaxRate ?? 0) > 0 ? 'estimated' : 'missing'),
    localClassCode:
      existing?.localClassCode ??
      (property.localClassCode?.trim() ? 'user_entered' : 'missing'),
    grossSqFt: existing?.grossSqFt ?? (property.grossSqFt > 0 ? 'user_entered' : 'missing'),
    yearBuilt: existing?.yearBuilt ?? (property.yearBuilt >= 1800 ? 'user_entered' : 'missing'),
    noi: existing?.noi ?? (property.noi > 0 ? 'user_entered' : 'missing'),
    vacancyRate: existing?.vacancyRate ?? (property.vacancyRate > 0 ? 'user_entered' : 'missing'),
    expenseRatio:
      existing?.expenseRatio ?? (property.expenseRatio > 0 ? 'user_entered' : 'missing'),
    marketCapRate: existing?.marketCapRate ?? 'estimated',
  };
}

export function provenanceLabel(tag: DataProvenance): string {
  if (tag === 'observed') return 'Observed (Public Roll)';
  if (tag === 'user_entered') return 'User-Entered / T12';
  if (tag === 'estimated') return 'Estimated Assumption';
  return 'Missing';
}

export function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Auditable, Evidence-Gated Commercial Property Valuation Engine.
 *
 * Key integrity rules:
 * 1. Roll value basis is explicitly Roll Full Market Value (FMV), with statutory assessed value
 *    computed transparently via the jurisdiction's statutory ratio (45% NYC, 25%/10% Cook, 100% TX).
 * 2. Income Capitalization uses standard tax-loaded direct cap on Pre-Tax NOI:
 *      Value = Pre-Tax NOI / (Market Cap Rate + Effective Tax Rate on FMV)
 *    No double-counting of assessment ratios and no synthetic vacancy/expense haircut multipliers
 *    on already-net NOI.
 * 3. Missing data is NEVER silently fabricated:
 *    - If NOI = 0 and no verified deed sales exist -> mode is 'screening_only' ($0 savings, no fake valuation).
 *    - If no verified sales exist -> salesCompValue is null (NEVER assessed * 0.90).
 *    - If no observed peer roll assessments with valid SF exist -> equityApproachValue is null (NEVER assessed * 0.89).
 *    - If priorAssessedValue = 0 -> yoyAssessmentJumpPct is null (NEVER fabricated 8% jump).
 * 4. Fairly assessed or under-assessed properties cleanly output 'Hold' ($0 savings).
 */
export function computePropertyAvm(property: PropertyAsset): AvmCalculation {
  const rollMarketValue = Math.max(property.assessedValue, 1);
  const hasSqFt = property.grossSqFt > 0;
  const statutoryAssessmentRatio = getStatutoryAssessmentRatio(
    property.jurisdiction,
    property.assetClass,
    property.localClassCode
  );
  const statutoryAssessedValue = Math.round(rollMarketValue * statutoryAssessmentRatio);

  // Tax-loaded capitalization rate = Going-in Market Cap Rate + Effective Tax Rate on Full Market Value
  const taxLoadedCapRate = Number(
    Math.max(3.5, property.marketCapRate + property.effectiveTaxRate).toFixed(2)
  );

  // 1. Income Capitalization Approach — ONLY runs when real Pre-Tax NOI is entered (> 0)
  const incomeApproachValue =
    property.noi > 0 ? Math.round(property.noi / (taxLoadedCapRate / 100)) : null;

  // 2. Verified Sales Comparison Approach — ONLY uses verified deed sales with observed salePricePerSqFt
  const verifiedSalesList = (property.verifiedSales ?? []).filter(
    (s) => typeof s.salePricePerSqFt === 'number' && s.salePricePerSqFt > 0
  );
  let salesCompPerSqFt: number | null = null;
  let salesCompValue: number | null = null;
  if (verifiedSalesList.length > 0 && hasSqFt) {
    const adjustedSales = verifiedSalesList.map(
      (s) => (s.salePricePerSqFt ?? 0) * (1 + (s.adjustmentPct ?? 0) / 100)
    );
    salesCompPerSqFt = Math.round(medianOf(adjustedSales));
    salesCompValue = Math.round(salesCompPerSqFt * property.grossSqFt);
  }

  // 3. Observed Peer Roll Equity / Uniformity Approach — ONLY uses observed roll peers with valid $/SF
  const observedPeersWithPsf = (property.compsSummary ?? []).filter(
    (c) => typeof c.assessedPerSqFt === 'number' && c.assessedPerSqFt > 0
  );
  let peerMedianAssessedPerSqFt: number | null = null;
  let equityApproachValue: number | null = null;
  if (observedPeersWithPsf.length > 0 && hasSqFt) {
    peerMedianAssessedPerSqFt = Math.round(
      medianOf(observedPeersWithPsf.map((c) => c.assessedPerSqFt ?? 0))
    );
    equityApproachValue = Math.round(peerMedianAssessedPerSqFt * property.grossSqFt);
  }

  const yoyAssessmentJumpPct =
    property.priorAssessedValue > 0
      ? Number(
          (
            ((rollMarketValue - property.priorAssessedValue) / property.priorAssessedValue) *
            100
          ).toFixed(1)
        )
      : null;

  const taxRateDec = property.effectiveTaxRate / 100;
  const billableAssessedValue = property.billableAssessedValue ?? 0;
  const nominalTaxRate = property.nominalTaxRate ?? 0;
  // NYC RPTL §1805: NYC bills Class 2 & 4 properties on billable (transitional) assessed value
  // multiplied by the class nominal tax rate, not full market value x effective tax rate.
  const usesNycBillable =
    property.jurisdiction === 'NYC' && billableAssessedValue > 0 && nominalTaxRate > 0;
  const currentAnnualTax = usesNycBillable
    ? Math.round(billableAssessedValue * (nominalTaxRate / 100))
    : Math.round(rollMarketValue * taxRateDec);
  const assessedPerSqFt = hasSqFt ? Math.round(rollMarketValue / property.grossSqFt) : null;

  // Gate: Without real Pre-Tax NOI or Verified Deed Sales, this is a Screening Flag only — NEVER a valuation.
  const hasValuationEvidence = incomeApproachValue !== null || salesCompValue !== null;
  if (!hasValuationEvidence) {
    const peerHint =
      peerMedianAssessedPerSqFt !== null && assessedPerSqFt !== null
        ? `Observed roll peers median $${peerMedianAssessedPerSqFt}/SF vs. subject $${assessedPerSqFt}/SF.`
        : 'No verified operating income (T12/RPIE) or recorded deed sales loaded yet.';
    const yoyHint =
      yoyAssessmentJumpPct !== null && yoyAssessmentJumpPct > 5
        ? ` Roll rose +${yoyAssessmentJumpPct}% YoY.`
        : '';

    return {
      valuationMode: 'screening_only',
      statutoryAssessmentRatio,
      statutoryAssessedValue,
      incomeApproachValue: null,
      taxLoadedCapRate,
      salesCompValue: null,
      salesCompPerSqFt: null,
      equityApproachValue,
      peerMedianAssessedPerSqFt,
      effectiveIncomeWeight: 0,
      effectiveCompsWeight: 0,
      effectiveEquityWeight: 0,
      blendedAvmValue: null,
      indicatedReduction: 0,
      overAssessmentPct: null,
      yoyAssessmentJumpPct,
      currentAnnualTax,
      modeledAnnualTax: currentAnnualTax,
      grossAnnualTaxSavings: 0,
      contingencyFeeAmount: 0,
      depositCredited: 0,
      balanceDueAfterDeposit: 0,
      netCfoSavings: 0,
      impliedEquityLift: 0,
      recommendation: 'Screening Only (Enter NOI)',
      screeningNote: `Screening flag only — enter audited T12 / RPIE Pre-Tax NOI or load verified deed sales before valuing.${yoyHint} ${peerHint}`.trim(),
      confidenceScore: null,
      assessedPerSqFt,
      avmPerSqFt: null,
      verifiedSalesCount: verifiedSalesList.length,
      observedPeerCount: (property.compsSummary ?? []).length,
    };
  }

  // Re-normalize weights strictly across approaches that actually have real underlying data
  const activeIncW = incomeApproachValue !== null ? Math.max(0, property.weightIncome) : 0;
  const activeCmpW = salesCompValue !== null ? Math.max(0, property.weightComps) : 0;
  const activeEqW = equityApproachValue !== null ? Math.max(0, property.weightEquity) : 0;
  const rawActiveSum = activeIncW + activeCmpW + activeEqW;

  let effectiveIncomeWeight = 0;
  let effectiveCompsWeight = 0;
  let effectiveEquityWeight = 0;

  if (rawActiveSum > 0) {
    effectiveIncomeWeight = activeIncW / rawActiveSum;
    effectiveCompsWeight = activeCmpW / rawActiveSum;
    effectiveEquityWeight = activeEqW / rawActiveSum;
  } else if (incomeApproachValue !== null) {
    effectiveIncomeWeight = 1;
  } else if (salesCompValue !== null) {
    effectiveCompsWeight = 1;
  }

  const blendedAvmValue = Math.round(
    (incomeApproachValue ?? 0) * effectiveIncomeWeight +
      (salesCompValue ?? 0) * effectiveCompsWeight +
      (equityApproachValue ?? 0) * effectiveEquityWeight
  );

  const signedVariancePct = Number(
    (((rollMarketValue - blendedAvmValue) / rollMarketValue) * 100).toFixed(1)
  );
  const indicatedReduction = Math.max(0, rollMarketValue - blendedAvmValue);
  const reducedStatutoryAssessedValue = Math.round(
    Math.min(rollMarketValue, blendedAvmValue) * statutoryAssessmentRatio
  );

  // NYC RPTL §1805 transitional assessment: report fully phased-in annual savings =
  // (statutory AV - reduced statutory AV) x nominalTaxRate / 100.
  // First-year savings will be lower while transitional AV phases in over 5 years.
  const usesNycNominalForSavings = property.jurisdiction === 'NYC' && nominalTaxRate > 0;
  const modeledAnnualTax = usesNycNominalForSavings
    ? Math.round(reducedStatutoryAssessedValue * (nominalTaxRate / 100))
    : Math.round(Math.min(rollMarketValue, blendedAvmValue) * taxRateDec);
  const grossAnnualTaxSavings = usesNycNominalForSavings
    ? Math.max(
        0,
        Math.round(
          (statutoryAssessedValue - reducedStatutoryAssessedValue) * (nominalTaxRate / 100)
        )
      )
    : Math.max(0, currentAnnualTax - modeledAnnualTax);

  // Pricing sheet fee model: upfront evidence deposit is credited against the contingency fee
  // rather than acting as a minimum fee floor.
  const contingencyFeeAmount =
    grossAnnualTaxSavings > 0
      ? Math.round(grossAnnualTaxSavings * (property.contingencyFeePct / 100))
      : 0;
  const depositCredited = Math.min(property.evidenceFee, contingencyFeeAmount);
  const balanceDueAfterDeposit = contingencyFeeAmount - depositCredited;
  const netCfoSavings = Math.max(0, grossAnnualTaxSavings - contingencyFeeAmount);

  const impliedEquityLift =
    property.marketCapRate > 0
      ? Math.round(grossAnnualTaxSavings / (property.marketCapRate / 100))
      : 0;

  let recommendation: AvmCalculation['recommendation'] = 'Hold';
  let screeningNote = '';

  if (signedVariancePct >= 8.5 && grossAnnualTaxSavings >= 35_000) {
    recommendation = 'Strong File';
    screeningNote = `Indicated FMV is ${signedVariancePct.toFixed(1)}% below Roll FMV based on entered operating income${
      verifiedSalesList.length > 0 ? ` and ${verifiedSalesList.length} verified deed sales` : ''
    }.`;
  } else if (signedVariancePct >= 4.5 && grossAnnualTaxSavings >= 15_000) {
    recommendation = 'Selective Review';
    screeningNote = `Moderate ${signedVariancePct.toFixed(1)}% valuation spread; verify lease rollover and assessor counter-risk before filing.`;
  } else if (signedVariancePct <= 0) {
    recommendation = 'Hold';
    screeningNote = `Fairly assessed or under-assessed (indicated FMV is ${Math.abs(
      signedVariancePct
    ).toFixed(1)}% above Roll FMV). Do not file — appealing risks an upward board reassessment.`;
  } else {
    recommendation = 'Hold';
    screeningNote = `Valuation spread (${signedVariancePct.toFixed(
      1
    )}%) is below the 4.5% / $15K materiality threshold to justify certiorari expense and counter-risk.`;
  }

  // Evidence-backed completeness/confidence score (explicitly reflects real data depth)
  let evidenceScore = 52;
  if (incomeApproachValue !== null) evidenceScore += 22;
  if (verifiedSalesList.length >= 3) evidenceScore += 14;
  else if (verifiedSalesList.length > 0) evidenceScore += verifiedSalesList.length * 4;
  if (observedPeersWithPsf.length >= 3) evidenceScore += 8;
  else if (observedPeersWithPsf.length > 0) evidenceScore += observedPeersWithPsf.length * 2;
  const confidenceScore = Math.min(96, evidenceScore);

  return {
    valuationMode: 'full_valuation',
    statutoryAssessmentRatio,
    statutoryAssessedValue,
    incomeApproachValue,
    taxLoadedCapRate,
    salesCompValue,
    salesCompPerSqFt,
    equityApproachValue,
    peerMedianAssessedPerSqFt,
    effectiveIncomeWeight: Math.round(effectiveIncomeWeight * 100),
    effectiveCompsWeight: Math.round(effectiveCompsWeight * 100),
    effectiveEquityWeight: Math.round(effectiveEquityWeight * 100),
    blendedAvmValue,
    indicatedReduction,
    overAssessmentPct: signedVariancePct,
    yoyAssessmentJumpPct,
    currentAnnualTax,
    modeledAnnualTax,
    grossAnnualTaxSavings,
    contingencyFeeAmount,
    depositCredited,
    balanceDueAfterDeposit,
    netCfoSavings,
    impliedEquityLift,
    recommendation,
    screeningNote,
    confidenceScore,
    assessedPerSqFt,
    avmPerSqFt: hasSqFt ? Math.round(blendedAvmValue / property.grossSqFt) : null,
    verifiedSalesCount: verifiedSalesList.length,
    observedPeerCount: (property.compsSummary ?? []).length,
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
      note: 'Estimated assumption: NYC DOF phases commercial Class 4 increases over 5 years (transitional assessment), dampening Year-1 cash shock while locking in multi-year escalation.',
    },
    'Cook County': {
      ratio: 0.91,
      note: 'Estimated assumption: Cook County reassesses triennially by township, and recorded deed prices frequently trigger assessor valuation resets on the next roll.',
    },
    Texas: {
      ratio: 0.96,
      note: 'Estimated assumption: Texas is a non-disclosure state, yet CADs frequently chase commercial closings via broker surveys and debt filings; §42.26 equity defense is critical post-close.',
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
