export type Jurisdiction = 'NYC' | 'Cook County' | 'Texas';
export type AssetClass = 'Office' | 'Multifamily' | 'Industrial' | 'Retail';
export type AppealStage = 'Scan' | 'Evidence Ready' | 'Attorney Review' | 'Filed' | 'Decided';

export interface CompPeer {
  id: string;
  address: string;
  distanceMiles: number;
  grossSqFt: number;
  salePricePerSqFt: number;
  assessedPerSqFt: number;
  capRate: number;
  yearBuilt: number;
  adjustmentPct: number;
}

export interface PropertyAsset {
  id: string;
  ownerId: string;
  parcelId: string;
  name: string;
  address: string;
  jurisdiction: Jurisdiction;
  submarket: string;
  assetClass: AssetClass;
  grossSqFt: number;
  yearBuilt: number;
  assessedValue: number;
  priorAssessedValue: number;
  effectiveTaxRate: number;
  noi: number;
  marketCapRate: number;
  vacancyRate: number;
  expenseRatio: number;
  weightIncome: number;
  weightComps: number;
  weightEquity: number;
  contingencyFeePct: number;
  evidenceFee: number;
  appealStage: AppealStage;
  assignedCounsel: string;
  filingDeadline: string;
  primaryArgument: string;
  realizedReduction: number;
  compsSummary: CompPeer[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AvmCalculation {
  incomeApproachValue: number;
  taxLoadedCapRate: number;
  salesCompValue: number;
  equityApproachValue: number;
  blendedAvmValue: number;
  indicatedReduction: number;
  overAssessmentPct: number;
  yoyAssessmentJumpPct: number;
  peerMedianYoyPct: number;
  currentAnnualTax: number;
  modeledAnnualTax: number;
  grossAnnualTaxSavings: number;
  contingencyFeeAmount: number;
  netCfoSavings: number;
  impliedEquityLift: number;
  recommendation: 'Strong File' | 'Selective Review' | 'Hold';
  confidenceScore: number;
  assessedPerSqFt: number;
  avmPerSqFt: number;
  peerMedianAssessedPerSqFt: number;
}

export interface GeneratedBriefContent {
  executiveSummary: string;
  valuationReconciliation: string;
  recommendedArgument: string;
  statutoryCitations: string[];
  hearingTalkingPoints: string[];
  riskFlags: string[];
}

export interface AvmBrief extends GeneratedBriefContent {
  id: string;
  ownerId: string;
  propertyId: string;
  propertyName: string;
  jurisdiction: Jurisdiction;
  modeledAvmValue: number;
  indicatedReduction: number;
  estimatedTaxSavings: number;
  createdAt: string;
}

export interface PortfolioMemo {
  headline: string;
  cfoSummary: string;
  priorityActions: string[];
  jurisdictionExposure: string;
}

export interface JurisdictionOutcomeBenchmark {
  jurisdiction: Jurisdiction;
  boardName: string;
  statutoryDeadlineLabel: string;
  assessmentRatioNote: string;
  overallWinRatePct: number;
  medianReductionPct: number;
  avgDaysToDecision: number;
  totalTrackedCases: number;
  argumentPerformance: {
    argument: string;
    winRatePct: number;
    medianReductionPct: number;
    sampleSize: number;
  }[];
  assetClassPerformance: {
    assetClass: AssetClass;
    winRatePct: number;
    medianReductionPct: number;
    peerMedianYoyPct: number;
  }[];
}

export interface ScrapedRollRecord {
  sourceId: string;
  parcelId: string;
  name: string;
  address: string;
  jurisdiction: Jurisdiction;
  submarket: string;
  assetClass: AssetClass;
  grossSqFt: number;
  yearBuilt: number;
  assessedValue: number;
  priorAssessedValue: number;
  effectiveTaxRate: number;
  noi: number;
  marketCapRate: number;
  vacancyRate: number;
  expenseRatio: number;
  ownerName: string;
  attorneyFirm?: string;
  taxYear?: string;
  borResult?: string;
  realizedReduction?: number;
  rawSignal: string;
  sourceName: string;
  sourceUrl: string;
}

export interface ScrapeSourceCitation {
  title: string;
  uri: string;
}

export interface T12ExtractionResult {
  grossPotentialRent: number;
  vacancyAndConcessions: number;
  effectiveGrossIncome: number;
  operatingExpensesExTax: number;
  realEstateTaxes: number;
  tiLcReserve: number;
  normalizedNoi: number;
  impliedVacancyRate: number;
  impliedExpenseRatio: number;
  nnnRecoveryPct: number;
  keyFindings: string[];
  auditNotes: string;
}

export type LeaseStructure = 'Gross / Full-Service' | 'Modified Gross (Base-Year Stop)' | 'Triple Net (NNN)';

export interface DebtLeaseInputs {
  leaseStructure: LeaseStructure;
  landlordAbsorptionPct: number;
  loanBalance: number;
  interestRatePct: number;
  amortizationYears: number;
  refiMaxLtvPct: number;
  refiMinDscr: number;
  refiCapRatePct: number;
}

export interface DebtLeaseImpact {
  landlordRetainedTaxSavings: number;
  tenantPassThroughSavings: number;
  annualDebtService: number;
  preAppealDscr: number;
  postAppealDscr: number;
  dscrLift: number;
  preAppealDebtYieldPct: number;
  postAppealDebtYieldPct: number;
  debtYieldLiftBps: number;
  refiProceedsUnlocked: number;
  capitalizedLandlordValueLift: number;
}

export interface MultiYearAccrualPoint {
  yearLabel: string;
  baselineTax: number;
  appealedTax: number;
  annualSavings: number;
  cumulativeSavings: number;
  quarterlyAccrual: number;
  phaseInNote: string;
}

export type ActiveView =
  | 'overview'
  | 'scraper'
  | 'avm'
  | 'pipeline'
  | 'monitor'
  | 'analytics'
  | 'reassessment';


