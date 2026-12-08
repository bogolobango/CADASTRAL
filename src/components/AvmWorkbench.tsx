import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type {
  AppealStage,
  AvmBrief,
  CompPeer,
  GeneratedBriefContent,
  PropertyAsset,
  ScrapeSourceCitation,
} from '../types';
import { computePropertyAvm, formatCurrency, formatNumber } from '../lib/avmEngine';
import { JURISDICTION_BENCHMARKS } from '../data/benchmarkData';
import { T12ExtractorPanel } from './T12ExtractorPanel';
import { DebtCovenantPanel, StatutoryFilingPanel } from './DebtAndPacketPanels';

interface AvmWorkbenchProps {
  properties: PropertyAsset[];
  selectedPropertyId: string | null;
  onSelectProperty: (id: string) => void;
  onSaveAvmScenario: (
    propertyId: string,
    updates: {
      noi: number;
      marketCapRate: number;
      vacancyRate: number;
      expenseRatio: number;
      weightIncome: number;
      weightComps: number;
      weightEquity: number;
      primaryArgument: string;
      compsSummary?: CompPeer[];
    }
  ) => Promise<void>;
  onAdvanceStage: (property: PropertyAsset, nextStage: AppealStage) => Promise<void>;
  savedBriefs: AvmBrief[];
  onSaveBrief: (brief: AvmBrief) => Promise<void>;
  ownerId: string;
}

type WorkbenchTab = 'valuation' | 't12' | 'debt' | 'filing';

export function AvmWorkbench({
  properties,
  selectedPropertyId,
  onSelectProperty,
  onSaveAvmScenario,
  onAdvanceStage,
  savedBriefs,
  onSaveBrief,
  ownerId,
}: AvmWorkbenchProps) {
  const activeProperty = useMemo(() => {
    return properties.find((p) => p.id === selectedPropertyId) ?? properties[0] ?? null;
  }, [properties, selectedPropertyId]);

  const [activeSubTab, setActiveSubTab] = useState<WorkbenchTab>('valuation');

  // Local interactive stress-test state (saved to cloud explicitly on button click)
  const [noi, setNoi] = useState(0);
  const [capRate, setCapRate] = useState(7.0);
  const [vacancyRate, setVacancyRate] = useState(10.0);
  const [expenseRatio, setExpenseRatio] = useState(38.0);
  const [weightIncome, setWeightIncome] = useState(60);
  const [weightComps, setWeightComps] = useState(20);
  const [weightEquity, setWeightEquity] = useState(20);
  const [primaryArgument, setPrimaryArgument] = useState('');
  const [compsSummary, setCompsSummary] = useState<CompPeer[]>([]);
  const [extractedLandlordAbsorption, setExtractedLandlordAbsorption] = useState<
    number | undefined
  >(undefined);

  const [savingScenario, setSavingScenario] = useState(false);
  const [scenarioSavedToast, setScenarioSavedToast] = useState(false);

  // Live County Comp Discovery state
  const [discoveringComps, setDiscoveringComps] = useState(false);
  const [compDiscoveryError, setCompDiscoveryError] = useState<string | null>(null);
  const [compDiscoveryMeta, setCompDiscoveryMeta] = useState<{
    source: string;
    citations: ScrapeSourceCitation[];
  } | null>(null);

  // AI Brief state
  const [generatingBrief, setGeneratingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [activeBrief, setActiveBrief] = useState<AvmBrief | null>(null);
  const [savingBrief, setSavingBrief] = useState(false);
  const [briefSaved, setBriefSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!activeProperty) return;
    setNoi(activeProperty.noi);
    setCapRate(activeProperty.marketCapRate);
    setVacancyRate(activeProperty.vacancyRate);
    setExpenseRatio(activeProperty.expenseRatio);
    setWeightIncome(activeProperty.weightIncome);
    setWeightComps(activeProperty.weightComps);
    setWeightEquity(activeProperty.weightEquity);
    setPrimaryArgument(activeProperty.primaryArgument);
    setCompsSummary(activeProperty.compsSummary ?? []);
    setExtractedLandlordAbsorption(undefined);
    setScenarioSavedToast(false);
    setBriefError(null);
    setCompDiscoveryError(null);
    setCompDiscoveryMeta(null);

    const existing = savedBriefs.find((b) => b.propertyId === activeProperty.id) ?? null;
    setActiveBrief(existing);
    setBriefSaved(Boolean(existing));
  }, [activeProperty, savedBriefs]);

  const modeledProperty = useMemo<PropertyAsset | null>(() => {
    if (!activeProperty) return null;
    return {
      ...activeProperty,
      noi,
      marketCapRate: capRate,
      vacancyRate,
      expenseRatio,
      weightIncome,
      weightComps,
      weightEquity,
      primaryArgument,
      compsSummary,
    };
  }, [
    activeProperty,
    noi,
    capRate,
    vacancyRate,
    expenseRatio,
    weightIncome,
    weightComps,
    weightEquity,
    primaryArgument,
    compsSummary,
  ]);

  const avm = useMemo(() => {
    if (!modeledProperty) return null;
    return computePropertyAvm(modeledProperty);
  }, [modeledProperty]);

  if (!activeProperty || !modeledProperty || !avm) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center text-sm text-[#64748B]">
        Add or load a property in Portfolio Overview to open the Automated Valuation Model
        Workbench.
      </div>
    );
  }

  const jBench = JURISDICTION_BENCHMARKS[activeProperty.jurisdiction];
  const propertyBriefHistory = savedBriefs.filter((b) => b.propertyId === activeProperty.id);

  const psfComparisonData = [
    { label: 'Assessed Roll', psf: avm.assessedPerSqFt, fill: '#CBD5E1' },
    { label: 'Peer Equity Median', psf: avm.peerMedianAssessedPerSqFt, fill: '#64748B' },
    { label: 'Blended AVM', psf: avm.avmPerSqFt, fill: '#2563EB' },
  ];

  const equityScatterPeers = compsSummary.map((c) => ({
    name: c.address,
    distance: c.distanceMiles,
    psf: c.assessedPerSqFt,
    sqft: c.grossSqFt,
  }));

  const equityScatterSubject = [
    {
      name: `${activeProperty.name} (Subject)`,
      distance: 0.05,
      psf: avm.assessedPerSqFt,
      sqft: activeProperty.grossSqFt,
    },
  ];

  const handleReset = () => {
    setNoi(activeProperty.noi);
    setCapRate(activeProperty.marketCapRate);
    setVacancyRate(activeProperty.vacancyRate);
    setExpenseRatio(activeProperty.expenseRatio);
    setWeightIncome(activeProperty.weightIncome);
    setWeightComps(activeProperty.weightComps);
    setWeightEquity(activeProperty.weightEquity);
    setPrimaryArgument(activeProperty.primaryArgument);
    setCompsSummary(activeProperty.compsSummary ?? []);
  };

  const handleSaveScenario = async () => {
    setSavingScenario(true);
    try {
      await onSaveAvmScenario(activeProperty.id, {
        noi,
        marketCapRate: capRate,
        vacancyRate,
        expenseRatio,
        weightIncome,
        weightComps,
        weightEquity,
        primaryArgument,
        compsSummary,
      });
      setScenarioSavedToast(true);
      setTimeout(() => setScenarioSavedToast(false), 2500);
    } finally {
      setSavingScenario(false);
    }
  };

  const handleDiscoverLiveComps = async () => {
    setDiscoveringComps(true);
    setCompDiscoveryError(null);
    try {
      const res = await fetch('/api/comps/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jurisdiction: activeProperty.jurisdiction,
          submarket: activeProperty.submarket,
          assetClass: activeProperty.assetClass,
          assessedValue: activeProperty.assessedValue,
          grossSqFt: activeProperty.grossSqFt,
          marketCapRate: capRate,
          parcelId: activeProperty.parcelId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Live county comp discovery failed.');
      }
      const nextComps = (data.comps ?? []) as CompPeer[];
      if (nextComps.length === 0) {
        setCompDiscoveryError(
          'No closer comparable parcels matched the value band on the public roll. Try adjusting asset metrics.'
        );
        return;
      }
      setCompsSummary(nextComps);
      setCompDiscoveryMeta({
        source: String(data.source ?? activeProperty.jurisdiction),
        citations: Array.isArray(data.citations) ? data.citations : [],
      });
    } catch (err) {
      setCompDiscoveryError(
        err instanceof Error ? err.message : 'Unable to discover county comparables.'
      );
    } finally {
      setDiscoveringComps(false);
    }
  };

  const handleGenerateBrief = async () => {
    setGeneratingBrief(true);
    setBriefError(null);
    setBriefSaved(false);
    try {
      const res = await fetch('/api/avm/generate-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property: modeledProperty,
          valuation: avm,
          jurisdictionStats: {
            boardName: jBench.boardName,
            overallWinRatePct: jBench.overallWinRatePct,
            medianReductionPct: jBench.medianReductionPct,
            avgDaysToDecision: jBench.avgDaysToDecision,
            argumentPerformance: jBench.argumentPerformance,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to generate AVM brief.');
      }
      const generated = data.brief as GeneratedBriefContent;
      const draftBrief: AvmBrief = {
        id: `brief-${Date.now()}`,
        ownerId,
        propertyId: activeProperty.id,
        propertyName: activeProperty.name,
        jurisdiction: activeProperty.jurisdiction,
        modeledAvmValue: avm.blendedAvmValue,
        indicatedReduction: avm.indicatedReduction,
        estimatedTaxSavings: avm.grossAnnualTaxSavings,
        executiveSummary: generated.executiveSummary,
        valuationReconciliation: generated.valuationReconciliation,
        recommendedArgument: generated.recommendedArgument,
        statutoryCitations: generated.statutoryCitations ?? [],
        hearingTalkingPoints: generated.hearingTalkingPoints ?? [],
        riskFlags: generated.riskFlags ?? [],
        createdAt: new Date().toISOString(),
      };
      setActiveBrief(draftBrief);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate AVM brief.');
    } finally {
      setGeneratingBrief(false);
    }
  };

  const handlePersistBrief = async () => {
    if (!activeBrief) return;
    setSavingBrief(true);
    try {
      await onSaveBrief(activeBrief);
      setBriefSaved(true);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Failed to save brief.');
    } finally {
      setSavingBrief(false);
    }
  };

  const handleCopyMarkdown = () => {
    if (!activeBrief) return;
    const md = `# AVM Appeal Memorandum: ${activeBrief.propertyName}
Jurisdiction: ${activeBrief.jurisdiction} | Parcel: ${activeProperty.parcelId}
Current Assessed Value: ${formatCurrency(activeProperty.assessedValue)}
Blended AVM Fair Value: ${formatCurrency(activeBrief.modeledAvmValue)}
Indicated Value Reduction: ${formatCurrency(activeBrief.indicatedReduction)}
Estimated Annual Tax Savings: ${formatCurrency(activeBrief.estimatedTaxSavings)}

## Executive Summary
${activeBrief.executiveSummary}

## Valuation Reconciliation
${activeBrief.valuationReconciliation}

## Recommended Primary Argument
${activeBrief.recommendedArgument}

## Statutory Citations
${activeBrief.statutoryCitations.map((c) => `- ${c}`).join('\n')}

## Hearing Officer Talking Points
${activeBrief.hearingTalkingPoints.map((t) => `- ${t}`).join('\n')}

## Assessor Risk Flags
${activeBrief.riskFlags.map((r) => `- ${r}`).join('\n')}
`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const totalWeights = weightIncome + weightComps + weightEquity;

  return (
    <div className="space-y-6">
      {/* Asset Selector & Sub-Module Navigation */}
      <div className="no-print bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="avm-asset-select" className="text-xs font-medium text-[#64748B]">
              Active Asset
            </label>
            <select
              id="avm-asset-select"
              value={activeProperty.id}
              onChange={(e) => onSelectProperty(e.target.value)}
              className="px-3 py-1.5 text-sm font-semibold text-[#0F172A] border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.jurisdiction})
                </option>
              ))}
            </select>
            <span className="text-xs text-[#64748B] font-mono">
              {activeProperty.parcelId} · {formatNumber(activeProperty.grossSqFt)} SF · Built{' '}
              {activeProperty.yearBuilt}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              disabled={savingScenario}
              onClick={handleSaveScenario}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              {scenarioSavedToast ? (
                <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {scenarioSavedToast
                  ? 'Scenario Saved'
                  : savingScenario
                    ? 'Saving...'
                    : 'Save AVM Scenario'}
              </span>
            </button>
          </div>
        </div>

        {/* Sub-Module Switcher */}
        <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
            {(
              [
                { id: 'valuation', label: 'Valuation, Comps & AI Brief' },
                { id: 't12', label: 'T12 & Rent Roll Extractor' },
                { id: 'debt', label: 'NNN & Debt Covenants' },
                { id: 'filing', label: 'Statutory Filing Packet' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  activeSubTab === tab.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono tabular-nums text-[#475569]">
            Blended AVM <strong className="text-[#0F172A]">{formatCurrency(avm.blendedAvmValue, true)}</strong> ·
            Saves <strong className="text-[#16A34A]">{formatCurrency(avm.grossAnnualTaxSavings)}/yr</strong>
          </span>
        </div>
      </div>

      {/* Sub-Tab 2: Yardi / MRI T12 & Rent Roll Zero-Entry Extractor */}
      {activeSubTab === 't12' && (
        <T12ExtractorPanel
          property={modeledProperty}
          onApplyExtractedFinancials={(data) => {
            setNoi(data.noi);
            setVacancyRate(data.vacancyRate);
            setExpenseRatio(data.expenseRatio);
            setExtractedLandlordAbsorption(Math.max(0, 100 - data.nnnRecoveryPct));
          }}
        />
      )}

      {/* Sub-Tab 3: NNN Pass-Through & Debt Covenant Impact */}
      {activeSubTab === 'debt' && (
        <DebtCovenantPanel
          property={modeledProperty}
          avm={avm}
          initialAbsorptionPct={extractedLandlordAbsorption}
        />
      )}

      {/* Sub-Tab 4: Statutory Filing Packet & Counsel Handoff */}
      {activeSubTab === 'filing' && (
        <StatutoryFilingPanel
          property={modeledProperty}
          avm={avm}
          onAdvanceToCounsel={(nextStage) => onAdvanceStage(modeledProperty, nextStage)}
        />
      )}

      {/* Sub-Tab 1: Tri-Approach Valuation, Geospatial Equity Comps & AI Brief */}
      {activeSubTab === 'valuation' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column */}
          <div className="xl:col-span-7 space-y-6">
            {/* Tri-Approach Output Strip */}
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Tri-Approach Automated Valuation Model
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {activeProperty.address} · Effective Tax Rate{' '}
                    <span className="font-mono tabular-nums">
                      {activeProperty.effectiveTaxRate}%
                    </span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-[#0F172A]">{avm.recommendation}</p>
                  <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
                    Confidence {avm.confidenceScore}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
                <div className="p-4">
                  <p className="text-[11px] text-[#64748B]">Income Cap (Tax-Loaded)</p>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {formatCurrency(avm.incomeApproachValue, true)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    Loaded Cap {avm.taxLoadedCapRate}%
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-[11px] text-[#64748B]">Sales Comparison</p>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {formatCurrency(avm.salesCompValue, true)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    {compsSummary.length} adjusted peers
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-[11px] text-[#64748B]">Equity / Uniformity</p>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {formatCurrency(avm.equityApproachValue, true)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    Peer ${avm.peerMedianAssessedPerSqFt}/SF
                  </p>
                </div>
                <div className="p-4 bg-[#F8FAFC]">
                  <p className="text-[11px] font-medium text-[#2563EB]">Blended AVM Value</p>
                  <p className="mt-1.5 font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                    {formatCurrency(avm.blendedAvmValue, true)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] font-semibold text-[#16A34A] tabular-nums">
                    Saves {formatCurrency(avm.grossAnnualTaxSavings)}/yr
                  </p>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex flex-wrap items-center gap-5 font-mono tabular-nums">
                  <span>
                    <span className="text-[#64748B]">Roll: </span>
                    <strong className="text-[#0F172A]">
                      {formatCurrency(activeProperty.assessedValue)}
                    </strong>
                  </span>
                  <span>
                    <span className="text-[#64748B]">Reduction: </span>
                    <strong className="text-[#DC2626]">
                      -{formatCurrency(avm.indicatedReduction)} ({avm.overAssessmentPct}%)
                    </strong>
                  </span>
                  <span>
                    <span className="text-[#64748B]">Net CFO Yr-1: </span>
                    <strong className="text-[#16A34A]">{formatCurrency(avm.netCfoSavings)}</strong>
                  </span>
                </div>
                <span className="text-[#64748B] font-mono tabular-nums">
                  Equity Lift +{formatCurrency(avm.impliedEquityLift, true)}
                </span>
              </div>
            </div>

            {/* Interactive Valuation Sensitivity Sliders */}
            <div className="no-print bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Live Valuation Stress-Testing & Approach Weights
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Adjust underwriting assumptions or populate directly from T12 Extractor
                  </p>
                </div>
                <span className="font-mono text-xs text-[#64748B] tabular-nums">
                  Weight Sum: {totalWeights}%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#475569] font-medium">Market Cap Rate</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {capRate.toFixed(2)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4.25}
                    max={10.5}
                    step={0.05}
                    value={capRate}
                    onChange={(e) => setCapRate(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#475569] font-medium">Economic Vacancy Rate</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {vacancyRate.toFixed(1)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={40}
                    step={0.5}
                    value={vacancyRate}
                    onChange={(e) => setVacancyRate(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#475569] font-medium">Operating Expense Ratio</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {expenseRatio.toFixed(1)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={62}
                    step={0.5}
                    value={expenseRatio}
                    onChange={(e) => setExpenseRatio(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-[#475569] font-medium">Normalized Annual NOI</span>
                    <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatCurrency(noi)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(Math.round(activeProperty.noi * 0.55), Math.round(noi * 0.8))}
                    max={Math.max(Math.round(activeProperty.noi * 1.3), Math.round(noi * 1.2))}
                    step={25000}
                    value={noi}
                    onChange={(e) => setNoi(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Income Weight</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">{weightIncome}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={weightIncome}
                    onChange={(e) => setWeightIncome(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Sales Comps Weight</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">{weightComps}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={weightComps}
                    onChange={(e) => setWeightComps(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Equity Weight</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">{weightEquity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={weightEquity}
                    onChange={(e) => setWeightEquity(Number(e.target.value))}
                    className="w-full avm-slider"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label htmlFor="primary-arg-select" className="text-xs font-medium text-[#475569]">
                  Primary Board Argument Strategy ({activeProperty.jurisdiction})
                </label>
                <select
                  id="primary-arg-select"
                  value={primaryArgument}
                  onChange={(e) => setPrimaryArgument(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                >
                  {jBench.argumentPerformance.map((arg) => (
                    <option key={arg.argument} value={arg.argument}>
                      {arg.argument} ({arg.winRatePct}% win rate)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Geospatial Comp & Equity Roll Auto-Discovery + Scatter Plot + Matrix */}
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="p-5 border-b border-[#E2E8F0] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Geospatial Comparable & Statutory Equity Graph
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Subject assessed at <span className="font-mono">${avm.assessedPerSqFt}/SF</span>{' '}
                      vs. statutory peer median{' '}
                      <span className="font-mono text-[#2563EB] font-medium">
                        ${avm.peerMedianAssessedPerSqFt}/SF
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={discoveringComps}
                    onClick={handleDiscoverLiveComps}
                    className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Compass
                      className={`w-3.5 h-3.5 text-[#2563EB] ${discoveringComps ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {discoveringComps
                        ? `Querying ${activeProperty.jurisdiction} Roll...`
                        : `Discover Live ${activeProperty.jurisdiction} Comps`}
                    </span>
                  </button>
                </div>

                {compDiscoveryError && (
                  <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
                    {compDiscoveryError}
                  </div>
                )}

                {compDiscoveryMeta && (
                  <div className="p-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded text-[11px] text-[#15803D] flex flex-wrap items-center justify-between gap-2">
                    <span>Loaded live equity peers from {compDiscoveryMeta.source}</span>
                    {compDiscoveryMeta.citations[0] && (
                      <a
                        href={compDiscoveryMeta.citations[0].uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 underline font-medium"
                      >
                        <span>Source Roll</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {/* Dual Visuals: Geospatial Distance vs. Assessed $/SF Equity Plot + Bar Comparison */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-[11px] font-medium text-[#64748B] mb-2">
                      Geospatial Equity Plot (Distance mi vs. Roll $/SF)
                    </p>
                    <div className="h-40">
                      <ResponsiveContainer width="100%" height={155}>
                        <ScatterChart margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                          <XAxis
                            type="number"
                            dataKey="distance"
                            name="Distance"
                            unit=" mi"
                            tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                            axisLine={{ stroke: '#E2E8F0' }}
                            tickLine={false}
                          />
                          <YAxis
                            type="number"
                            dataKey="psf"
                            name="Assessed $/SF"
                            tickFormatter={(v) => `$${v}`}
                            tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                            axisLine={false}
                            tickLine={false}
                            width={46}
                          />
                          <ZAxis type="number" dataKey="sqft" range={[55, 160]} />
                          <ReferenceLine
                            y={avm.peerMedianAssessedPerSqFt}
                            stroke="#2563EB"
                            strokeDasharray="4 4"
                          />
                          <Tooltip
                            cursor={{ strokeDasharray: '3 3' }}
                            formatter={(val, name) => [
                              name === 'Distance' ? `${val} mi` : `$${val}/SF`,
                              String(name),
                            ]}
                            contentStyle={{
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontFamily: 'IBM Plex Mono',
                            }}
                          />
                          <Scatter name="Peer Parcels" data={equityScatterPeers} fill="#2563EB" />
                          <Scatter name="Subject" data={equityScatterSubject} fill="#DC2626" />
                        </ScatterChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#64748B] mb-2">
                      Valuation Basis Comparison ($/SF)
                    </p>
                    <div className="h-40">
                      <ResponsiveContainer width="100%" height={155}>
                        <BarChart
                          data={psfComparisonData}
                          layout="vertical"
                          margin={{ top: 6, right: 16, left: 8, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" horizontal={false} />
                          <XAxis
                            type="number"
                            tickFormatter={(v) => `$${v}`}
                            tick={{ fill: '#64748B', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                            axisLine={{ stroke: '#E2E8F0' }}
                            tickLine={false}
                          />
                          <YAxis
                            type="category"
                            dataKey="label"
                            tick={{ fill: '#0F172A', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={108}
                          />
                          <Tooltip
                            cursor={{ fill: '#F8FAFC' }}
                            formatter={(val) => [`$${Number(val ?? 0)} / SF`, 'Valuation Basis']}
                            contentStyle={{
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontFamily: 'IBM Plex Mono',
                            }}
                          />
                          <Bar dataKey="psf" radius={[0, 3, 3, 0]} barSize={20}>
                            {psfComparisonData.map((entry, index) => (
                              <Cell key={index} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                      <th className="py-2.5 px-4">Comparable Address</th>
                      <th className="py-2.5 px-3 text-right">Dist.</th>
                      <th className="py-2.5 px-3 text-right">Gross SF</th>
                      <th className="py-2.5 px-3 text-right">Sale $/SF</th>
                      <th className="py-2.5 px-3 text-right">Roll $/SF</th>
                      <th className="py-2.5 px-3 text-right">Cap Rate</th>
                      <th className="py-2.5 px-4 text-right">Adj.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                    {compsSummary.map((comp) => (
                      <tr key={comp.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-4 font-sans font-medium text-[#0F172A]">
                          {comp.address}
                          <span className="block text-[11px] text-[#64748B] font-normal">
                            Built {comp.yearBuilt}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#475569]">
                          {comp.distanceMiles.toFixed(1)} mi
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#475569]">
                          {formatNumber(comp.grossSqFt)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#0F172A]">
                          ${comp.salePricePerSqFt}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#2563EB] font-medium">
                          ${comp.assessedPerSqFt}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#475569]">
                          {comp.capRate.toFixed(2)}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#475569]">
                          {comp.adjustmentPct > 0
                            ? `+${comp.adjustmentPct}%`
                            : `${comp.adjustmentPct}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right Column: AI AVM Appeal Brief & Evidence Packet */}
          <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="p-5 border-b border-[#E2E8F0]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    AI Automated Valuation & Appeal Brief
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Filing-ready memorandum grounded in {jBench.boardName} rules
                  </p>
                </div>
                <button
                  type="button"
                  disabled={generatingBrief}
                  onClick={handleGenerateBrief}
                  className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {generatingBrief
                      ? 'Drafting Brief...'
                      : activeBrief
                        ? 'Regenerate Brief'
                        : 'Generate AI Brief'}
                  </span>
                </button>
              </div>

              {propertyBriefHistory.length > 0 && (
                <div className="no-print mt-3 pt-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                  <span className="text-[#64748B]">Saved cloud snapshots:</span>
                  <select
                    value={activeBrief?.id ?? ''}
                    onChange={(e) => {
                      const found = propertyBriefHistory.find((b) => b.id === e.target.value);
                      if (found) {
                        setActiveBrief(found);
                        setBriefSaved(true);
                      }
                    }}
                    className="px-2 py-1 text-xs border border-[#E2E8F0] rounded bg-white text-[#0F172A]"
                  >
                    {propertyBriefHistory.map((b) => (
                      <option key={b.id} value={b.id}>
                        {new Date(b.createdAt).toLocaleDateString()} · AVM{' '}
                        {formatCurrency(b.modeledAvmValue, true)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {briefError && (
              <div className="m-5 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
                {briefError}
              </div>
            )}

            {generatingBrief ? (
              <div className="p-5 space-y-4 animate-pulse">
                <div className="h-4 bg-[#E2E8F0] rounded w-1/2" />
                <div className="space-y-2">
                  <div className="h-3 bg-[#F1F5F9] rounded w-full" />
                  <div className="h-3 bg-[#F1F5F9] rounded w-11/12" />
                  <div className="h-3 bg-[#F1F5F9] rounded w-4/5" />
                </div>
                <div className="h-4 bg-[#E2E8F0] rounded w-2/5 pt-2" />
                <div className="space-y-2">
                  <div className="h-3 bg-[#F1F5F9] rounded w-full" />
                  <div className="h-3 bg-[#F1F5F9] rounded w-5/6" />
                </div>
              </div>
            ) : activeBrief ? (
              <div className="p-5 space-y-5">
                <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
                  <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                    AVM {formatCurrency(activeBrief.modeledAvmValue, true)} · Saves{' '}
                    {formatCurrency(activeBrief.estimatedTaxSavings)}/yr
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!briefSaved && (
                      <button
                        type="button"
                        disabled={savingBrief}
                        onClick={handlePersistBrief}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#16A34A] hover:bg-[#15803D] rounded transition-colors whitespace-nowrap"
                      >
                        <Save className="w-3 h-3" />
                        <span>{savingBrief ? 'Saving...' : 'Save to Cloud'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded whitespace-nowrap"
                    >
                      {copied ? (
                        <Check className="w-3 h-3 text-[#16A34A]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copied ? 'Copied' : 'Copy MD'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded whitespace-nowrap"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Print PDF</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-4 text-xs leading-relaxed text-[#334155]">
                  <div>
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      01. Executive Valuation Summary
                    </h3>
                    <p className="whitespace-pre-line">{activeBrief.executiveSummary}</p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      02. Tri-Approach Reconciliation
                    </h3>
                    <p className="whitespace-pre-line">{activeBrief.valuationReconciliation}</p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      03. Recommended Primary Board Argument
                    </h3>
                    <p className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-[#0F172A]">
                      {activeBrief.recommendedArgument}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      04. Statutory & Procedural Citations
                    </h3>
                    <ul className="space-y-1 list-disc list-inside text-[#475569]">
                      {activeBrief.statutoryCitations.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      05. Hearing Officer & Counsel Talking Points
                    </h3>
                    <ol className="space-y-1.5 list-decimal list-inside text-[#475569]">
                      {activeBrief.hearingTalkingPoints.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#DC2626] mb-1.5">
                      06. Assessor Counterarguments & Risk Flags
                    </h3>
                    <ul className="space-y-1 list-disc list-inside text-[#475569]">
                      {activeBrief.riskFlags.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center space-y-3">
                <FileText className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Ready to Draft Institutional Appeal Brief
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed max-w-sm mx-auto">
                  Click <strong>Generate AI Brief</strong> to synthesize your live tri-approach AVM
                  calculations, comparable matrix, and {activeProperty.jurisdiction} hearing
                  precedents into a filing-ready CFO and attorney memorandum.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
