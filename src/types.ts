export type Jurisdiction = 'NYC' | 'Cook County' | 'Texas';
export type AssetClass = 'Office' | 'Multifamily' | 'Industrial' | 'Retail';
export type AppealStage = 'Scan' | 'Evidence Ready' | 'Attorney Review' | 'Filed' | 'Decided';

export type DataProvenance = 'observed' | 'user_entered' | 'estimated' | 'missing';

export interface PropertyProvenance {
  rollValue: DataProvenance;
  priorRollValue: DataProvenance;
  billableAssessedValue?: DataProvenance;
  nominalTaxRate?: DataProvenance;
  localClassCode?: DataProvenance;
  grossSqFt: DataProvenance;
  yearBuilt: DataProvenance;
  noi: DataProvenance;
  vacancyRate: DataProvenance;
  expenseRatio: DataProvenance;
  marketCapRate: DataProvenance;
}

export interface CompPeer {
  id: string;
  kind?: 'peer_assessment' | 'verified_sale';
  address: string;
  parcelId?: string;
  neighborhood?: string;
  distanceMiles?: number | null;
  grossSqFt?: number | null;
  /** Observed deed sale price per SF (only populated for verified_sale records) */
  salePricePerSqFt?: number | null;
  salePrice?: number | null;
  saleDate?: string;
  /** Observed roll full market value per SF (only populated for peer_assessment records with observed SF) */
  assessedPerSqFt?: number | null;
  /** Observed full market value on tax roll */
  rollMarketValue?: number | null;
  /** Observed Cook County BOR post-appeal full market value */
  borFinalMarketValue?: number | null;
  /** Observed Cook County BOR granted reduction % */
  borReductionPct?: number | null;
  buildingClass?: string;
  localClassCode?: string;
  rollStage?: 'final' | 'tentative';
  taxYear?: string;
  capRate?: number | null;
  yearBuilt?: number | null;
  adjustmentPct?: number;
  sourceLabel?: string;
  provenance?: DataProvenance;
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
  /** 0 indicates gross SF was not present on the scraped public roll */
  grossSqFt: number;
  /** 0 indicates year built was not present on the scraped public roll */
  yearBuilt: number;
  /** Roll Full Market Value (FMV) — e.g. NYC DOF curmkttot, Cook County 4x/10x implied FMV, TX 100% Appraised */
  assessedValue: number;
  /** Prior year Roll Full Market Value; 0 indicates missing on public roll */
  priorAssessedValue: number;
  /** NYC DOF billable (transitional) assessed value (curtxbtot); 0 indicates missing */
  billableAssessedValue?: number;
  /** Published nominal class tax rate in % (e.g. 10.762 for NYC Class 4); 0 indicates missing */
  nominalTaxRate?: number;
  /** Jurisdiction-native class code (e.g. NYC 'O5' building class or Cook County '593'/'663') */
  localClassCode?: string;
  /** Municipal roll publication stage when observed from public roll (NYC period '3' = final, '1' = tentative) */
  rollStage?: 'final' | 'tentative';
  /** Tax roll year (e.g. '2027') when observed from public roll */
  taxYear?: string;
  /** Effective annual property tax rate as % of Full Market Value (nominal rate * statutory assessment ratio) */
  effectiveTaxRate: number;
  /** Pre-Tax Net Operating Income (before real estate taxes); 0 indicates no T12/RPIE income entered yet */
  noi: number;
  marketCapRate: number;
  /** 0 when not supplied by user or T12 */
  vacancyRate: number;
  /** 0 when not supplied by user or T12 */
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
  /** Observed Peer Roll Assessments (uniformity / equity comparables — NOT sales) */
  compsSummary: CompPeer[];
  /** Verified Deed Sales (e.g., NYC DOF Rolling Sales usep-8jbt or user-entered closings) */
  verifiedSales?: CompPeer[];
  dataProvenance?: PropertyProvenance;
  createdAt?: string;
  updatedAt?: string;
}

export type ValuationMode = 'full_valuation' | 'screening_only';

export type AppealRecommendation =
  | 'Strong File'
  | 'Selective Review'
  | 'Hold'
  | 'Screening Only (Enter NOI)';

export interface AvmCalculation {
  valuationMode: ValuationMode;
  statutoryAssessmentRatio: number;
  statutoryAssessedValue: number;
  /** Pre-Tax NOI / (Market Cap Rate + Effective Tax Rate on FMV). Null if no real NOI entered. */
  incomeApproachValue: number | null;
  taxLoadedCapRate: number;
  /** Weighted median of verified deed sales only. Null if no verified sales loaded. */
  salesCompValue: number | null;
  salesCompPerSqFt: number | null;
  /** Median of observed peer roll full market values per SF. Null if no peers with observed SF loaded. */
  equityApproachValue: number | null;
  peerMedianAssessedPerSqFt: number | null;
  /** Normalized weights actually used in blending (0 for approaches lacking real data) */
  effectiveIncomeWeight: number;
  effectiveCompsWeight: number;
  effectiveEquityWeight: number;
  /** Null in screening_only mode so unverified scraped rolls never output fake valuations */
  blendedAvmValue: number | null;
  indicatedReduction: number;
  /** Positive = over-assessed; negative = under-assessed / fairly assessed; null in screening_only */
  overAssessmentPct: number | null;
  /** Observed YoY Roll FMV change %; null if prior year roll value was missing */
  yoyAssessmentJumpPct: number | null;
  currentAnnualTax: number;
  modeledAnnualTax: number;
  grossAnnualTaxSavings: number;
  contingencyFeeAmount: number;
  /** Upfront evidence deposit credited against contingency fee: min(evidenceFee, contingencyFeeAmount) */
  depositCredited: number;
  /** Remaining contingency fee due after crediting the upfront deposit */
  balanceDueAfterDeposit: number;
  netCfoSavings: number;
  impliedEquityLift: number;
  recommendation: AppealRecommendation;
  screeningNote: string;
  /** Null in screening_only mode; reflects actual evidentiary coverage (income + sales + roll peers) */
  confidenceScore: number | null;
  assessedPerSqFt: number | null;
  avmPerSqFt: number | null;
  verifiedSalesCount: number;
  observedPeerCount: number;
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

export interface JurisdictionStatuteInfo {
  jurisdiction: Jurisdiction;
  boardName: string;
  statutoryDeadlineLabel: string;
  assessmentRatioNote: string;
  statutoryArguments: string[];
  publicOutcomeFeedAvailable: boolean;
  publicOutcomeFeedNote: string;
}

export interface LiveCookClassStat {
  classCode: string;
  label: string;
  totalCases: number;
  decreaseCount: number;
  noChangeCount: number;
  increaseCount: number;
  winRatePct: number;
  meanGrantedReductionPct: number;
}

export interface LiveCookYearStat {
  taxYear: string;
  totalCases: number;
  decreaseCount: number;
  winRatePct: number;
}

export interface LiveCookBenchmarkResponse {
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  taxYearsCovered: string;
  totalCommercialDecisions: number;
  decreaseCount: number;
  noChangeCount: number;
  increaseCount: number;
  observedWinRatePct: number;
  meanGrantedReductionPct: number;
  byClass: LiveCookClassStat[];
  byYear: LiveCookYearStat[];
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
  /** Observed Roll Full Market Value */
  assessedValue: number;
  /** Observed Statutory Assessed Value (e.g. NYC 45% curacttot or Cook 25% assessor_totalvalue) */
  statutoryAssessedValue: number;
  /** Observed Prior Year Roll FMV (0 if missing on roll) */
  priorAssessedValue: number;
  /** Observed NYC billable (transitional) assessed value (curtxbtot); 0 if missing */
  billableAssessedValue?: number;
  /** Published class nominal tax rate in % (e.g. 10.762 for NYC Class 4) */
  nominalTaxRate?: number;
  /** Observed local class code (NYC bldg_class or Cook County class) */
  localClassCode?: string;
  /** NYC DOF roll stage: period '3' = final, period '1' = tentative */
  rollStage?: 'final' | 'tentative';
  effectiveTaxRate: number;
  /** Always 0 on public roll scrape (public rolls do not disclose private NOI) */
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
  dataProvenance: PropertyProvenance;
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
