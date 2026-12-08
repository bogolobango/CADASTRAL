import type {
  AvmCalculation,
  DebtLeaseImpact,
  DebtLeaseInputs,
  Jurisdiction,
  MultiYearAccrualPoint,
  PropertyAsset,
} from '../types';
import { formatCurrency } from './avmEngine';

/**
 * Models NNN tenant pass-through vs. landlord-absorbed tax savings and
 * quantifies exact DSCR, Debt Yield, and Refinance Proceeds impact.
 */
export function computeDebtAndLeaseImpact(
  property: PropertyAsset,
  avm: AvmCalculation,
  inputs: DebtLeaseInputs
): DebtLeaseImpact {
  const absorptionRatio = Math.min(1, Math.max(0, inputs.landlordAbsorptionPct / 100));
  const landlordRetainedTaxSavings = Math.round(avm.grossAnnualTaxSavings * absorptionRatio);
  const tenantPassThroughSavings = Math.max(
    0,
    avm.grossAnnualTaxSavings - landlordRetainedTaxSavings
  );

  // Standard monthly amortizing commercial mortgage constant
  const monthlyRate = inputs.interestRatePct / 100 / 12;
  const totalPayments = Math.max(12, inputs.amortizationYears * 12);
  let annualDebtService = 0;
  if (inputs.loanBalance > 0) {
    if (monthlyRate > 0) {
      const factor = Math.pow(1 + monthlyRate, totalPayments);
      const monthlyPayment = inputs.loanBalance * ((monthlyRate * factor) / (factor - 1));
      annualDebtService = Math.round(monthlyPayment * 12);
    } else {
      annualDebtService = Math.round(inputs.loanBalance / inputs.amortizationYears);
    }
  }

  const preNoi = Math.max(1, property.noi);
  const postNoi = preNoi + landlordRetainedTaxSavings;

  const preAppealDscr = annualDebtService > 0 ? Number((preNoi / annualDebtService).toFixed(2)) : 0;
  const postAppealDscr =
    annualDebtService > 0 ? Number((postNoi / annualDebtService).toFixed(2)) : 0;
  const dscrLift = Number((postAppealDscr - preAppealDscr).toFixed(2));

  const preAppealDebtYieldPct =
    inputs.loanBalance > 0 ? Number(((preNoi / inputs.loanBalance) * 100).toFixed(2)) : 0;
  const postAppealDebtYieldPct =
    inputs.loanBalance > 0 ? Number(((postNoi / inputs.loanBalance) * 100).toFixed(2)) : 0;
  const debtYieldLiftBps = Math.round((postAppealDebtYieldPct - preAppealDebtYieldPct) * 100);

  // Refinance proceeds unlocked under LTV vs. DSCR constraint
  const refiCap = Math.max(3.5, inputs.refiCapRatePct) / 100;
  const capitalizedLandlordValueLift = Math.round(landlordRetainedTaxSavings / refiCap);
  const ltvConstrainedDelta = Math.round(
    capitalizedLandlordValueLift * (inputs.refiMaxLtvPct / 100)
  );

  // DSCR-constrained incremental debt supportable by landlord-retained NOI lift
  const debtConstant = inputs.loanBalance > 0 ? annualDebtService / inputs.loanBalance : 0.08;
  const dscrConstrainedDelta =
    debtConstant > 0 && inputs.refiMinDscr > 0
      ? Math.round(landlordRetainedTaxSavings / (inputs.refiMinDscr * debtConstant))
      : ltvConstrainedDelta;

  const refiProceedsUnlocked = Math.min(ltvConstrainedDelta, dscrConstrainedDelta);

  return {
    landlordRetainedTaxSavings,
    tenantPassThroughSavings,
    annualDebtService,
    preAppealDscr,
    postAppealDscr,
    dscrLift,
    preAppealDebtYieldPct,
    postAppealDebtYieldPct,
    debtYieldLiftBps,
    refiProceedsUnlocked: Math.max(0, refiProceedsUnlocked),
    capitalizedLandlordValueLift,
  };
}

/**
 * Generates a 5-year tax accrual & transitional phase-in forecast tailored to
 * NYC (5-year Class 4 transitional phase-in), Cook County (triennial cycles),
 * and Texas (annual CAD notice cycle).
 */
export function buildMultiYearAccrualForecast(
  properties: PropertyAsset[],
  avmMap: Map<string, AvmCalculation>,
  jurisdictionFilter: 'All' | Jurisdiction = 'All'
): MultiYearAccrualPoint[] {
  const subset =
    jurisdictionFilter === 'All'
      ? properties
      : properties.filter((p) => p.jurisdiction === jurisdictionFilter);

  const years = ['2027', '2028', '2029', '2030', '2031'];
  let cumulative = 0;

  return years.map((yr, idx) => {
    let baselineTax = 0;
    let appealedTax = 0;

    for (const prop of subset) {
      const avm = avmMap.get(prop.id);
      if (!avm) continue;

      // Baseline roll drifts upward ~3.2% annually without appeal defense
      const driftFactor = Math.pow(1.032, idx);
      const baseYrTax = Math.round(avm.currentAnnualTax * driftFactor);

      // Jurisdiction-specific phase-in / persistence factor for appeal reductions
      let realizationRatio = 1.0;
      if (prop.jurisdiction === 'NYC') {
        // NYC Class 4 transitional phase-in steps in over 5 years (or caps transitional increase)
        realizationRatio = Math.min(1.0, 0.55 + idx * 0.12);
      } else if (prop.jurisdiction === 'Cook County') {
        // Cook County BOR reductions carry through the 3-year triennial window, then partial re-appeal
        realizationRatio = idx < 3 ? 0.95 : 0.78;
      } else {
        // Texas annual ARB defense requires yearly equity filing
        realizationRatio = idx === 0 ? 1.0 : 0.88;
      }

      const yrSavings = Math.round(avm.grossAnnualTaxSavings * realizationRatio * Math.pow(1.015, idx));
      baselineTax += baseYrTax;
      appealedTax += Math.max(0, baseYrTax - yrSavings);
    }

    const annualSavings = Math.max(0, baselineTax - appealedTax);
    cumulative += annualSavings;

    const phaseInNote =
      jurisdictionFilter === 'NYC'
        ? idx < 4
          ? `Year ${idx + 1} of 5-yr DOF transitional phase-in`
          : 'Full transitional parity'
        : jurisdictionFilter === 'Cook County'
          ? idx < 3
            ? 'Triennial BOR lock-in period'
            : 'Next triennial reassessment cycle'
          : jurisdictionFilter === 'Texas'
            ? 'Annual ARB §42.26 equity renewal'
            : 'Blended NYC phase-in, Cook triennial & TX annual';

    return {
      yearLabel: yr,
      baselineTax,
      appealedTax,
      annualSavings,
      cumulativeSavings: cumulative,
      quarterlyAccrual: Math.round(appealedTax / 4),
      phaseInNote,
    };
  });
}

export interface StatutoryFilingPacket {
  formCode: string;
  formTitle: string;
  filingAuthority: string;
  statutoryDeadline: string;
  filingFeeNote: string;
  fields: { label: string; value: string }[];
  affidavitText: string;
  checklist: string[];
  markdownExport: string;
}

export function buildStatutoryFilingPacket(
  property: PropertyAsset,
  avm: AvmCalculation
): StatutoryFilingPacket {
  const peerValues = property.compsSummary.map((c) => c.assessedPerSqFt).sort((a, b) => a - b);
  const equityMedianPsf =
    peerValues.length > 0 ? peerValues[Math.floor(peerValues.length / 2)] : avm.peerMedianAssessedPerSqFt;

  if (property.jurisdiction === 'NYC') {
    const targetAssessed45 = Math.round(avm.blendedAvmValue * 0.45);
    const currentAssessed45 = Math.round(property.assessedValue * 0.45);
    const fields = [
      { label: 'Tax Commission Form', value: 'TC101 (Application) + TC201 (Income & Expense)' },
      { label: 'Borough / Block / Lot (BBL)', value: property.parcelId },
      { label: 'Property Address', value: property.address },
      { label: 'Tax Class / Building Use', value: property.assetClass === 'Multifamily' ? 'Class 2' : 'Class 4 Commercial' },
      { label: 'Tentative Market Value (DOF)', value: formatCurrency(property.assessedValue) },
      { label: 'Tentative Actual Assessed (45%)', value: formatCurrency(currentAssessed45) },
      { label: 'Claimed Full Market Value (AVM)', value: formatCurrency(avm.blendedAvmValue) },
      { label: 'Requested Assessed Value (45%)', value: formatCurrency(targetAssessed45) },
      { label: 'Reported Net Operating Income (TC201)', value: formatCurrency(property.noi) },
      { label: 'Tax-Loaded Cap Rate Claimed', value: `${avm.taxLoadedCapRate}%` },
      { label: 'Certiorari Representative', value: property.assignedCounsel },
    ];
    const affidavitText = `Applicant hereby applies to the Tax Commission of the City of New York pursuant to NYC Charter §163 for correction of the tentative assessed valuation on BBL ${property.parcelId} (${property.address}). Based on actual RPIE/TC201 operating income of ${formatCurrency(property.noi)}, documented economic vacancy of ${property.vacancyRate.toFixed(1)}%, and a tax-loaded capitalization rate of ${avm.taxLoadedCapRate}%, full market value does not exceed ${formatCurrency(avm.blendedAvmValue)} (assessed value ${formatCurrency(targetAssessed45)}).`;
    const checklist = [
      'Attach prior-year RPIE filing confirmation receipt (mandatory for Class 2/4 > $40K assessed)',
      'Execute TC201 Income & Expense schedule signed by entity officer or CPA (required if assessed > $5M)',
      'Attach TC244 Agent Authorization & Power of Attorney for ' + property.assignedCounsel,
      'Submit physical/electronic TC101 prior to statutory March 1 5:00 PM ET cutoff',
    ];
    const markdownExport = [
      `# NYC Tax Commission Filing Packet — Form TC101 / TC201`,
      ...fields.map((f) => `- **${f.label}:** ${f.value}`),
      `\n## Statement of Valuation Basis\n${affidavitText}`,
      `\n## Counsel Filing Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
    ].join('\n');

    return {
      formCode: 'NYC TC101 + TC201',
      formTitle: 'NYC Tax Commission Application for Correction of Assessed Value',
      filingAuthority: 'Tax Commission of the City of New York',
      statutoryDeadline: property.filingDeadline,
      filingFeeNote: '$175 statutory filing fee (assessed value > $2M)',
      fields,
      affidavitText,
      checklist,
      markdownExport,
    };
  }

  if (property.jurisdiction === 'Cook County') {
    const assessor25 = Math.round(property.assessedValue * 0.25);
    const requested25 = Math.round(avm.blendedAvmValue * 0.25);
    const fields = [
      { label: 'Board of Review Filing', value: 'Commercial Real Estate Appeal Complaint (Class 5)' },
      { label: 'Permanent Index Number (PIN)', value: property.parcelId },
      { label: 'Property Location & Township', value: `${property.address} (${property.submarket})` },
      { label: 'Assessor Fair Market Value', value: formatCurrency(property.assessedValue) },
      { label: 'Assessor Assessed Value (25%)', value: formatCurrency(assessor25) },
      { label: 'Requested Market Value (AVM)', value: formatCurrency(avm.blendedAvmValue) },
      { label: 'Requested Assessed Value (25%)', value: formatCurrency(requested25) },
      { label: 'Vacancy Relief Claimed', value: `${property.vacancyRate.toFixed(1)}% economic/physical vacancy` },
      { label: 'Primary Legal Basis', value: property.primaryArgument },
      { label: 'Counsel of Record', value: property.assignedCounsel },
    ];
    const affidavitText = `Complainant petitions the Cook County Board of Review for reduction of the assessment on PIN ${property.parcelId} (${property.address}). Actual trailing operating income of ${formatCurrency(property.noi)}, sustained vacancy of ${property.vacancyRate.toFixed(1)}%, and uniformity comparisons across peer commercial parcels (median $${equityMedianPsf}/SF vs. subject $${avm.assessedPerSqFt}/SF) establish a fair market value of ${formatCurrency(avm.blendedAvmValue)} and an equitable 25% assessed value of ${formatCurrency(requested25)}.`;
    const checklist = [
      'Attach 3-year Income & Expense Summary + trailing Rent Roll certified by ownership',
      'Include notarized Vacancy Affidavit & active broker marketing/listing proof (if vacancy > 10%)',
      'Attach Cook County BOR Attorney Representation Authorization for ' + property.assignedCounsel,
      'Submit complete evidence docket within the 30-day open township filing window',
    ];
    const markdownExport = [
      `# Cook County Board of Review Commercial Appeal Packet`,
      ...fields.map((f) => `- **${f.label}:** ${f.value}`),
      `\n## Commercial Valuation & Vacancy Statement\n${affidavitText}`,
      `\n## Counsel Filing Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
    ].join('\n');

    return {
      formCode: 'Cook County BOR Complaint',
      formTitle: 'Cook County Board of Review Commercial Appeal & Vacancy Affidavit',
      filingAuthority: 'Cook County Board of Review (Illinois)',
      statutoryDeadline: property.filingDeadline,
      filingFeeNote: '$0 BOR administrative filing fee (entity representation requires licensed IL attorney)',
      fields,
      affidavitText,
      checklist,
      markdownExport,
    };
  }

  // Texas Comptroller Form 50-132 + §42.26(a)(3) Unequal Appraisal Grid
  const fields = [
    { label: 'Texas Statutory Form', value: 'Comptroller Form 50-132 (Notice of Protest)' },
    { label: 'CAD Account Number', value: property.parcelId },
    { label: 'Situs Address & District', value: `${property.address} (${property.submarket})` },
    { label: 'Noticed Appraised Value (100%)', value: formatCurrency(property.assessedValue) },
    { label: 'Owner Opinion of Value (AVM)', value: formatCurrency(avm.blendedAvmValue) },
    { label: 'Subject Appraised Value / SF', value: `$${avm.assessedPerSqFt} / SF` },
    { label: '§42.26(a)(3) Peer Equity Median / SF', value: `$${equityMedianPsf} / SF` },
    { label: 'Indicated Value Reduction', value: formatCurrency(avm.indicatedReduction) },
    { label: 'Protest Grounds Checked', value: 'Incorrect Appraised (Market) Value + Unequal Appraisal (§42.26)' },
    { label: 'Registered Agent / Counsel', value: property.assignedCounsel },
  ];
  const affidavitText = `Pursuant to Texas Property Tax Code §41.41 and §42.26(a)(3), Property Owner protests both the market value and unequal appraisal of Account ${property.parcelId} (${property.address}). The noticed value of ${formatCurrency(property.assessedValue)} ($${avm.assessedPerSqFt}/SF) exceeds both capitalized income value (${formatCurrency(avm.incomeApproachValue)}) and the adjusted median appraised value of comparable properties ($${equityMedianPsf}/SF, indicating ${formatCurrency(avm.equityApproachValue)}). Owner requests a final appraised value of ${formatCurrency(avm.blendedAvmValue)}.`;
  const checklist = [
    'File Appointment of Agent for Property Tax Matters (Form 50-162) with CAD',
    'Request CAD Evidence Packet under Tax Code §41.461 at least 14 days before ARB hearing',
    'Include §42.26(a)(3) Comparable Equity Adjustment Grid and T12 Income Statement',
    'Submit Form 50-132 electronically prior to May 15 (or 30 days from notice date)',
  ];
  const markdownExport = [
    `# Texas ARB Notice of Protest — Form 50-132 & §42.26(a)(3) Equity Packet`,
    ...fields.map((f) => `- **${f.label}:** ${f.value}`),
    `\n## Statutory Grounds & Equity Statement\n${affidavitText}`,
    `\n## ARB Hearing Preparation Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
  ].join('\n');

  return {
    formCode: 'Texas Form 50-132',
    formTitle: 'Texas Property Owner Notice of Protest & §42.26(a)(3) Equity Schedule',
    filingAuthority: 'County Appraisal Review Board (DCAD / HCAD / TCAD)',
    statutoryDeadline: property.filingDeadline,
    filingFeeNote: '$0 ARB filing fee (Binding Arbitration or District Court appeal optional post-ARB)',
    fields,
    affidavitText,
    checklist,
    markdownExport,
  };
}
