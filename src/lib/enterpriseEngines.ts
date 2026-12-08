import type {
  AvmCalculation,
  DebtLeaseImpact,
  DebtLeaseInputs,
  Jurisdiction,
  MultiYearAccrualPoint,
  PropertyAsset,
} from '../types';
import { formatCurrency, getDefaultProvenance, provenanceLabel } from './avmEngine';

/**
 * Models NNN tenant pass-through vs. landlord-absorbed tax savings and
 * quantifies DSCR, Debt Yield, and Refinance Proceeds impact.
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

  // Convert Pre-Tax NOI to Post-Tax NOI for lender DSCR / Debt Yield underwriting
  const preNoiPostTax = Math.max(0, property.noi - avm.currentAnnualTax);
  const postNoiPostTax = preNoiPostTax + landlordRetainedTaxSavings;

  const preAppealDscr =
    annualDebtService > 0 && preNoiPostTax > 0
      ? Number((preNoiPostTax / annualDebtService).toFixed(2))
      : 0;
  const postAppealDscr =
    annualDebtService > 0 && postNoiPostTax > 0
      ? Number((postNoiPostTax / annualDebtService).toFixed(2))
      : 0;
  const dscrLift = Number((postAppealDscr - preAppealDscr).toFixed(2));

  const preAppealDebtYieldPct =
    inputs.loanBalance > 0 && preNoiPostTax > 0
      ? Number(((preNoiPostTax / inputs.loanBalance) * 100).toFixed(2))
      : 0;
  const postAppealDebtYieldPct =
    inputs.loanBalance > 0 && postNoiPostTax > 0
      ? Number(((postNoiPostTax / inputs.loanBalance) * 100).toFixed(2))
      : 0;
  const debtYieldLiftBps = Math.round((postAppealDebtYieldPct - preAppealDebtYieldPct) * 100);

  const refiCap = Math.max(3.5, inputs.refiCapRatePct) / 100;
  const capitalizedLandlordValueLift = Math.round(landlordRetainedTaxSavings / refiCap);
  const ltvConstrainedDelta = Math.round(
    capitalizedLandlordValueLift * (inputs.refiMaxLtvPct / 100)
  );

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
 * Generates an estimated 5-year tax accrual & transitional phase-in forecast.
 * Clearly excludes screening-only properties from projected appeal savings until valued.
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

      const driftFactor = Math.pow(1.03, idx);
      const baseYrTax = Math.round(avm.currentAnnualTax * driftFactor);

      let realizationRatio = 1.0;
      if (prop.jurisdiction === 'NYC') {
        realizationRatio = Math.min(1.0, 0.55 + idx * 0.12);
      } else if (prop.jurisdiction === 'Cook County') {
        realizationRatio = idx < 3 ? 0.95 : 0.78;
      } else {
        realizationRatio = idx === 0 ? 1.0 : 0.88;
      }

      const yrSavings =
        avm.valuationMode === 'full_valuation' && avm.grossAnnualTaxSavings > 0
          ? Math.round(avm.grossAnnualTaxSavings * realizationRatio * Math.pow(1.015, idx))
          : 0;
      baselineTax += baseYrTax;
      appealedTax += Math.max(0, baseYrTax - yrSavings);
    }

    const annualSavings = Math.max(0, baselineTax - appealedTax);
    cumulative += annualSavings;

    const phaseInNote =
      jurisdictionFilter === 'NYC'
        ? idx < 4
          ? `Year ${idx + 1} of 5-yr DOF transitional phase-in (estimated)`
          : 'Full transitional parity (estimated)'
        : jurisdictionFilter === 'Cook County'
          ? idx < 3
            ? 'Triennial BOR lock-in period (estimated)'
            : 'Next triennial reassessment cycle (estimated)'
          : jurisdictionFilter === 'Texas'
            ? 'Annual ARB §42.26 equity renewal (estimated)'
            : 'Blended NYC phase-in, Cook triennial & TX annual (estimated)';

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
  isReadyToFile: boolean;
  readinessWarning: string | null;
  fields: { label: string; value: string; provenance: string }[];
  affidavitText: string;
  checklist: string[];
  markdownExport: string;
}

export function buildStatutoryFilingPacket(
  property: PropertyAsset,
  avm: AvmCalculation
): StatutoryFilingPacket {
  const prov = getDefaultProvenance(property);
  const isScreeningOnly = avm.valuationMode === 'screening_only';
  const isHold = avm.recommendation === 'Hold';
  const isReadyToFile = !isScreeningOnly && !isHold;

  let readinessWarning: string | null = null;
  if (isScreeningOnly) {
    readinessWarning =
      'Not Filing-Ready: No audited Pre-Tax NOI (T12/RPIE) or verified deed sales have been entered. Populate actual financials before submitting to counsel.';
  } else if (isHold) {
    readinessWarning = `Recommendation is HOLD: ${avm.screeningNote} Filing a petition on a fairly assessed parcel risks an upward reassessment.`;
  }

  const claimedFmvLabel =
    avm.blendedAvmValue !== null ? formatCurrency(avm.blendedAvmValue) : 'Pending T12 / RPIE Entry';
  const noiLabel = property.noi > 0 ? formatCurrency(property.noi) : 'Missing — Required for Filing';
  const peerMedianLabel =
    avm.peerMedianAssessedPerSqFt !== null
      ? `$${avm.peerMedianAssessedPerSqFt} / SF (${avm.observedPeerCount} observed roll peers)`
      : 'No roll peers with observed SF loaded';

  if (property.jurisdiction === 'NYC') {
    const targetAssessed45 =
      avm.blendedAvmValue !== null ? Math.round(avm.blendedAvmValue * 0.45) : null;
    const fields = [
      {
        label: 'Tax Commission Form',
        value: 'TC101 (Application) + TC201 (Income & Expense)',
        provenance: 'Statutory',
      },
      {
        label: 'Borough / Block / Lot (BBL)',
        value: property.parcelId,
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Property Address',
        value: property.address,
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Tax Class / Building Use',
        value: property.assetClass === 'Multifamily' ? 'Class 2 (45% Ratio)' : 'Class 4 Commercial (45% Ratio)',
        provenance: 'Statutory',
      },
      {
        label: 'DOF Roll Full Market Value (100%)',
        value: `${formatCurrency(property.assessedValue)}${property.rollStage ? ` (${property.rollStage === 'final' ? 'Final Roll' : 'Tentative Roll'})` : ''}`,
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Statutory Assessed Value (45% of FMV)',
        value: formatCurrency(avm.statutoryAssessedValue),
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Billable (Transitional) Assessed Value',
        value:
          (property.billableAssessedValue ?? 0) > 0
            ? formatCurrency(property.billableAssessedValue ?? 0)
            : 'Missing (Using FMV x Eff. Rate)',
        provenance: provenanceLabel(prov.billableAssessedValue ?? 'missing'),
      },
      {
        label: 'Class Nominal Tax Rate',
        value:
          (property.nominalTaxRate ?? 0) > 0
            ? `${(property.nominalTaxRate ?? 0).toFixed(3)}%`
            : 'Not Set',
        provenance: provenanceLabel(prov.nominalTaxRate ?? 'missing'),
      },
      {
        label: 'Claimed Full Market Value (AVM)',
        value: claimedFmvLabel,
        provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
      },
      {
        label: 'Requested Assessed Value (45%)',
        value: targetAssessed45 !== null ? formatCurrency(targetAssessed45) : 'Pending Valuation',
        provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
      },
      {
        label: 'Est. Annual Tax Savings (once phased in)',
        value: isScreeningOnly
          ? 'Pending Valuation'
          : `${formatCurrency(avm.grossAnnualTaxSavings)}/yr (first-year savings will be lower)`,
        provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
      },
      {
        label: 'Pre-Tax Net Operating Income (TC201)',
        value: noiLabel,
        provenance: provenanceLabel(prov.noi),
      },
      {
        label: 'Tax-Loaded Cap Rate (Cap + Eff. Tax Rate)',
        value: `${avm.taxLoadedCapRate}% (${property.marketCapRate}% + ${property.effectiveTaxRate}%)`,
        provenance: provenanceLabel(prov.marketCapRate),
      },
      {
        label: `Fee Schedule (${property.contingencyFeePct}% Contingency · Deposit Credited)`,
        value: `Deposit ${formatCurrency(property.evidenceFee)} · Credited ${formatCurrency(avm.depositCredited)} · Balance Due ${formatCurrency(avm.balanceDueAfterDeposit)} (Total Fee ${formatCurrency(avm.contingencyFeeAmount)})`,
        provenance: 'User-Entered',
      },
      {
        label: 'Certiorari Representative',
        value: property.assignedCounsel,
        provenance: 'User-Entered',
      },
    ];
    const affidavitText = isScreeningOnly
      ? `DRAFT PLACEHOLDER — DO NOT FILE. Observed NYC DOF Full Market Value for BBL ${property.parcelId} (${property.address}) is ${formatCurrency(property.assessedValue)} (45% statutory assessed value ${formatCurrency(avm.statutoryAssessedValue)}). Enter audited TC201/RPIE Pre-Tax NOI to calculate a defensible full market value claim.`
      : `Applicant applies to the Tax Commission of the City of New York pursuant to NYC Charter §163 for review of BBL ${property.parcelId} (${property.address}). Based on Pre-Tax NOI of ${formatCurrency(property.noi)} (${provenanceLabel(prov.noi)}) capitalized at a tax-loaded rate of ${avm.taxLoadedCapRate}% (${property.marketCapRate}% cap rate + ${property.effectiveTaxRate}% effective tax rate), indicated Full Market Value is ${claimedFmvLabel} (45% assessed value ${targetAssessed45 !== null ? formatCurrency(targetAssessed45) : 'N/A'}). Indicated annual tax savings of ${formatCurrency(avm.grossAnnualTaxSavings)} are once phased in; first-year savings will be lower due to NYC's 5-year transitional assessment phase-in.`;
    const checklist = [
      'Attach prior-year RPIE filing confirmation receipt (mandatory for Class 2/4 > $40K assessed)',
      'Execute TC201 Income & Expense schedule signed by entity officer or CPA (required if assessed > $5M)',
      'Attach TC244 Agent Authorization & Power of Attorney for ' + property.assignedCounsel,
      'Submit TC101 prior to statutory March 1 5:00 PM ET cutoff',
    ];
    const markdownExport = [
      `# NYC Tax Commission Filing Packet — Form TC101 / TC201`,
      readinessWarning ? `\n> **STATUS WARNING:** ${readinessWarning}\n` : '',
      ...fields.map((f) => `- **${f.label}:** ${f.value} _[${f.provenance}]_`),
      `\n## Statement of Valuation Basis\n${affidavitText}`,
      `\n## Counsel Filing Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
    ].join('\n');

    return {
      formCode: 'NYC TC101 + TC201',
      formTitle: 'NYC Tax Commission Application for Correction of Assessed Value',
      filingAuthority: 'Tax Commission of the City of New York',
      statutoryDeadline: property.filingDeadline,
      filingFeeNote: '$175 statutory filing fee (assessed value > $2M)',
      isReadyToFile,
      readinessWarning,
      fields,
      affidavitText,
      checklist,
      markdownExport,
    };
  }

  if (property.jurisdiction === 'Cook County') {
    const ratioPct = Math.round(avm.statutoryAssessmentRatio * 100);
    const requestedAssessed =
      avm.blendedAvmValue !== null
        ? Math.round(avm.blendedAvmValue * avm.statutoryAssessmentRatio)
        : null;
    const fields = [
      {
        label: 'Board of Review Filing',
        value: `Commercial Real Estate Appeal Complaint (${ratioPct}% Assessment Level)`,
        provenance: 'Statutory',
      },
      {
        label: 'Permanent Index Number (PIN)',
        value: property.parcelId,
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Property Location & Township',
        value: `${property.address} (${property.submarket})`,
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Assessor Implied Full Market Value (100%)',
        value: formatCurrency(property.assessedValue),
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: `Assessor Statutory Assessed Value (${ratioPct}%)`,
        value: formatCurrency(avm.statutoryAssessedValue),
        provenance: provenanceLabel(prov.rollValue),
      },
      {
        label: 'Requested Full Market Value (AVM)',
        value: claimedFmvLabel,
        provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
      },
      {
        label: `Requested Statutory Assessed Value (${ratioPct}%)`,
        value: requestedAssessed !== null ? formatCurrency(requestedAssessed) : 'Pending Valuation',
        provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
      },
      {
        label: 'Pre-Tax Net Operating Income',
        value: noiLabel,
        provenance: provenanceLabel(prov.noi),
      },
      {
        label: 'Reported Vacancy Rate',
        value: property.vacancyRate > 0 ? `${property.vacancyRate.toFixed(1)}%` : 'Not Entered',
        provenance: provenanceLabel(prov.vacancyRate),
      },
      {
        label: `Fee Schedule (${property.contingencyFeePct}% Contingency · Deposit Credited)`,
        value: `Deposit ${formatCurrency(property.evidenceFee)} · Credited ${formatCurrency(avm.depositCredited)} · Balance Due ${formatCurrency(avm.balanceDueAfterDeposit)} (Total Fee ${formatCurrency(avm.contingencyFeeAmount)})`,
        provenance: 'User-Entered',
      },
      {
        label: 'Counsel of Record',
        value: property.assignedCounsel,
        provenance: 'User-Entered',
      },
    ];
    const affidavitText = isScreeningOnly
      ? `DRAFT PLACEHOLDER — DO NOT FILE. Observed Cook County Implied FMV for PIN ${property.parcelId} is ${formatCurrency(property.assessedValue)} (${ratioPct}% assessed value ${formatCurrency(avm.statutoryAssessedValue)}). Enter 3-year certified Income & Expense statements and vacancy affidavit data to complete valuation.`
      : `Complainant petitions the Cook County Board of Review regarding PIN ${property.parcelId} (${property.address}). Based on Pre-Tax NOI of ${formatCurrency(property.noi)} (${provenanceLabel(prov.noi)}) and a tax-loaded capitalization rate of ${avm.taxLoadedCapRate}%, indicated Fair Market Value is ${claimedFmvLabel} (${ratioPct}% assessed value ${requestedAssessed !== null ? formatCurrency(requestedAssessed) : 'N/A'}).`;
    const checklist = [
      'Attach 3-year Income & Expense Summary + trailing Rent Roll certified by ownership',
      'Include notarized Vacancy Affidavit & active broker marketing/listing proof (if claiming vacancy)',
      'Attach Cook County BOR Attorney Representation Authorization for ' + property.assignedCounsel,
      'Submit complete evidence docket within the 30-day open township filing window',
    ];
    const markdownExport = [
      `# Cook County Board of Review Commercial Appeal Packet`,
      readinessWarning ? `\n> **STATUS WARNING:** ${readinessWarning}\n` : '',
      ...fields.map((f) => `- **${f.label}:** ${f.value} _[${f.provenance}]_`),
      `\n## Commercial Valuation & Vacancy Statement\n${affidavitText}`,
      `\n## Counsel Filing Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
    ].join('\n');

    return {
      formCode: 'Cook County BOR Complaint',
      formTitle: 'Cook County Board of Review Commercial Appeal & Vacancy Affidavit',
      filingAuthority: 'Cook County Board of Review (Illinois)',
      statutoryDeadline: property.filingDeadline,
      filingFeeNote: '$0 BOR administrative filing fee (entity representation requires licensed IL attorney)',
      isReadyToFile,
      readinessWarning,
      fields,
      affidavitText,
      checklist,
      markdownExport,
    };
  }

  // Texas Form 50-132
  const fields = [
    {
      label: 'Texas Statutory Form',
      value: 'Comptroller Form 50-132 (Notice of Protest)',
      provenance: 'Statutory',
    },
    {
      label: 'CAD Account Number',
      value: property.parcelId,
      provenance: provenanceLabel(prov.rollValue),
    },
    {
      label: 'Situs Address & District',
      value: `${property.address} (${property.submarket})`,
      provenance: provenanceLabel(prov.rollValue),
    },
    {
      label: 'Noticed Appraised Value (100% FMV)',
      value: formatCurrency(property.assessedValue),
      provenance: provenanceLabel(prov.rollValue),
    },
    {
      label: 'Owner Opinion of Value (AVM)',
      value: claimedFmvLabel,
      provenance: isScreeningOnly ? 'Missing' : 'Modeled from Entered Data',
    },
    {
      label: 'Subject Appraised Value / SF',
      value: avm.assessedPerSqFt !== null ? `$${avm.assessedPerSqFt} / SF` : 'Gross SF Missing',
      provenance: provenanceLabel(prov.grossSqFt),
    },
    {
      label: '§42.26(a)(3) Peer Equity Median / SF',
      value: peerMedianLabel,
      provenance: avm.observedPeerCount > 0 ? 'Observed (Public Roll)' : 'Missing',
    },
    {
      label: 'Pre-Tax NOI',
      value: noiLabel,
      provenance: provenanceLabel(prov.noi),
    },
    {
      label: `Fee Schedule (${property.contingencyFeePct}% Contingency · Deposit Credited)`,
      value: `Deposit ${formatCurrency(property.evidenceFee)} · Credited ${formatCurrency(avm.depositCredited)} · Balance Due ${formatCurrency(avm.balanceDueAfterDeposit)} (Total Fee ${formatCurrency(avm.contingencyFeeAmount)})`,
      provenance: 'User-Entered',
    },
    {
      label: 'Registered Agent / Counsel',
      value: property.assignedCounsel,
      provenance: 'User-Entered',
    },
  ];
  const affidavitText = isScreeningOnly
    ? `DRAFT PLACEHOLDER — DO NOT FILE. Upload official CAD bulk export comparables and audited T12 NOI for Account ${property.parcelId} prior to filing Form 50-132.`
    : `Pursuant to Texas Property Tax Code §41.41 and §42.26(a)(3), Property Owner submits valuation evidence for Account ${property.parcelId} (${property.address}). Based on Pre-Tax NOI of ${formatCurrency(property.noi)} (${provenanceLabel(prov.noi)}) capitalized at ${avm.taxLoadedCapRate}%, indicated market value is ${claimedFmvLabel} versus noticed value of ${formatCurrency(property.assessedValue)}.`;
  const checklist = [
    'File Appointment of Agent for Property Tax Matters (Form 50-162) with CAD',
    'Request CAD Evidence Packet under Tax Code §41.461 at least 14 days before ARB hearing',
    'Attach official CAD bulk-roll §42.26(a)(3) Equity Schedule and audited T12 Income Statement',
    'Submit Form 50-132 electronically prior to May 15 (or 30 days from notice date)',
  ];
  const markdownExport = [
    `# Texas ARB Notice of Protest — Form 50-132 & §42.26(a)(3) Equity Packet`,
    readinessWarning ? `\n> **STATUS WARNING:** ${readinessWarning}\n` : '',
    ...fields.map((f) => `- **${f.label}:** ${f.value} _[${f.provenance}]_`),
    `\n## Statutory Grounds & Equity Statement\n${affidavitText}`,
    `\n## ARB Hearing Preparation Checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`,
  ].join('\n');

  return {
    formCode: 'Texas Form 50-132',
    formTitle: 'Texas Property Owner Notice of Protest & §42.26(a)(3) Equity Schedule',
    filingAuthority: 'County Appraisal Review Board (DCAD / HCAD / TCAD)',
    statutoryDeadline: property.filingDeadline,
    filingFeeNote: '$0 ARB filing fee (Binding Arbitration or District Court appeal optional post-ARB)',
    isReadyToFile,
    readinessWarning,
    fields,
    affidavitText,
    checklist,
    markdownExport,
  };
}
