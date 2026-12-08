import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AppealStage,
  AvmBrief,
  CompPeer,
  DataProvenance,
  GeneratedBriefContent,
  PropertyAsset,
  PropertyProvenance,
  ScrapeSourceCitation,
} from '../types';
import {
  computePropertyAvm,
  formatCurrency,
  formatNumber,
  getDefaultProvenance,
} from '../lib/avmEngine';
import { JURISDICTION_STATUTES } from '../data/benchmarkData';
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
      grossSqFt?: number;
      weightIncome: number;
      weightComps: number;
      weightEquity: number;
      primaryArgument: string;
      compsSummary?: CompPeer[];
      verifiedSales?: CompPeer[];
      dataProvenance?: PropertyProvenance;
    }
  ) => Promise<void>;
  onAdvanceStage: (property: PropertyAsset, nextStage: AppealStage) => Promise<void>;
  savedBriefs: AvmBrief[];
  onSaveBrief: (brief: AvmBrief) => Promise<void>;
  ownerId: string;
}

type WorkbenchTab = 'valuation' | 't12' | 'debt' | 'filing';
type CompEvidenceTab = 'peers' | 'sales';

function ProvenanceTag({ tag }: { tag: DataProvenance }) {
  const styles: Record<DataProvenance, string> = {
    observed: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
    user_entered: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
    estimated: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
    missing: 'text-[#64748B] bg-[#F8FAFC] border-[#E2E8F0]',
  };
  const labels: Record<DataProvenance, string> = {
    observed: 'OBSERVED',
    user_entered: 'USER-ENTERED',
    estimated: 'ESTIMATED',
    missing: 'MISSING',
  };
  return (
    <span
      className={`inline-block px-1.5 py-0.5 text-[9px] font-mono font-medium border rounded-xs tracking-wide ${styles[tag]}`}
    >
      {labels[tag]}
    </span>
  );
}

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
  const [compEvidenceTab, setCompEvidenceTab] = useState<CompEvidenceTab>('peers');

  // Interactive model state
  const [noi, setNoi] = useState(0);
  const [grossSqFt, setGrossSqFt] = useState(0);
  const [capRate, setCapRate] = useState(7.0);
  const [vacancyRate, setVacancyRate] = useState(0);
  const [expenseRatio, setExpenseRatio] = useState(0);
  const [weightIncome, setWeightIncome] = useState(70);
  const [weightComps, setWeightComps] = useState(15);
  const [weightEquity, setWeightEquity] = useState(15);
  const [primaryArgument, setPrimaryArgument] = useState('');
  const [compsSummary, setCompsSummary] = useState<CompPeer[]>([]);
  const [verifiedSales, setVerifiedSales] = useState<CompPeer[]>([]);
  const [provenance, setProvenance] = useState<PropertyProvenance | null>(null);
  const [extractedLandlordAbsorption, setExtractedLandlordAbsorption] = useState<
    number | undefined
  >(undefined);

  // Manual verified sale entry form state
  const [showAddSaleForm, setShowAddSaleForm] = useState(false);
  const [saleAddr, setSaleAddr] = useState('');
  const [saleDate, setSaleDate] = useState('2026-08-15');
  const [salePrice, setSalePrice] = useState('');
  const [saleSf, setSaleSf] = useState('');

  const [savingScenario, setSavingScenario] = useState(false);
  const [scenarioSavedToast, setScenarioSavedToast] = useState(false);

  // Observed Peer Roll Discovery state
  const [discoveringPeers, setDiscoveringPeers] = useState(false);
  const [peerError, setPeerError] = useState<string | null>(null);
  const [peerMeta, setPeerMeta] = useState<{
    source: string;
    citations: ScrapeSourceCitation[];
  } | null>(null);

  // Verified Recorded Deed Sales Discovery state
  const [discoveringSales, setDiscoveringSales] = useState(false);
  const [salesError, setSalesError] = useState<string | null>(null);
  const [salesNote, setSalesNote] = useState<string | null>(null);
  const [salesMeta, setSalesMeta] = useState<{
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
    setGrossSqFt(activeProperty.grossSqFt);
    setCapRate(activeProperty.marketCapRate);
    setVacancyRate(activeProperty.vacancyRate);
    setExpenseRatio(activeProperty.expenseRatio);
    setWeightIncome(activeProperty.weightIncome);
    setWeightComps(activeProperty.weightComps);
    setWeightEquity(activeProperty.weightEquity);
    setPrimaryArgument(activeProperty.primaryArgument);
    setCompsSummary(activeProperty.compsSummary ?? []);
    setVerifiedSales(activeProperty.verifiedSales ?? []);
    setProvenance(getDefaultProvenance(activeProperty));
    setExtractedLandlordAbsorption(undefined);
    setScenarioSavedToast(false);
    setBriefError(null);
    setPeerError(null);
    setPeerMeta(null);
    setSalesError(null);
    setSalesNote(null);
    setSalesMeta(null);
    setShowAddSaleForm(false);

    const existing = savedBriefs.find((b) => b.propertyId === activeProperty.id) ?? null;
    setActiveBrief(existing);
    setBriefSaved(Boolean(existing));
  }, [activeProperty, savedBriefs]);

  const activeProvenance = useMemo<PropertyProvenance | null>(() => {
    if (!activeProperty) return null;
    const base = provenance ?? getDefaultProvenance(activeProperty);
    return {
      ...base,
      noi: noi > 0 ? (base.noi === 'missing' ? 'user_entered' : base.noi) : 'missing',
      grossSqFt:
        grossSqFt > 0
          ? base.grossSqFt === 'missing'
            ? 'user_entered'
            : base.grossSqFt
          : 'missing',
      vacancyRate: vacancyRate > 0 ? 'user_entered' : 'missing',
      expenseRatio: expenseRatio > 0 ? 'user_entered' : 'missing',
    };
  }, [activeProperty, provenance, noi, grossSqFt, vacancyRate, expenseRatio]);

  const modeledProperty = useMemo<PropertyAsset | null>(() => {
    if (!activeProperty || !activeProvenance) return null;
    return {
      ...activeProperty,
      noi,
      grossSqFt,
      marketCapRate: capRate,
      vacancyRate,
      expenseRatio,
      weightIncome,
      weightComps,
      weightEquity,
      primaryArgument,
      compsSummary,
      verifiedSales,
      dataProvenance: activeProvenance,
    };
  }, [
    activeProperty,
    activeProvenance,
    noi,
    grossSqFt,
    capRate,
    vacancyRate,
    expenseRatio,
    weightIncome,
    weightComps,
    weightEquity,
    primaryArgument,
    compsSummary,
    verifiedSales,
  ]);

  const avm = useMemo(() => {
    if (!modeledProperty) return null;
    return computePropertyAvm(modeledProperty);
  }, [modeledProperty]);

  if (!activeProperty || !modeledProperty || !avm || !activeProvenance) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center text-sm text-[#64748B]">
        Add or load a property in Portfolio Overview to open the Automated Valuation Model
        Workbench.
      </div>
    );
  }

  const statute = JURISDICTION_STATUTES[activeProperty.jurisdiction];
  const propertyBriefHistory = savedBriefs.filter((b) => b.propertyId === activeProperty.id);
  const ratioPct = Math.round(avm.statutoryAssessmentRatio * 100);

  const psfComparisonData = [
    ...(avm.assessedPerSqFt !== null
      ? [{ label: 'Roll FMV / SF', psf: avm.assessedPerSqFt, fill: '#94A3B8' }]
      : []),
    ...(avm.peerMedianAssessedPerSqFt !== null
      ? [{ label: 'Peer Roll Median', psf: avm.peerMedianAssessedPerSqFt, fill: '#475569' }]
      : []),
    ...(avm.salesCompPerSqFt !== null
      ? [{ label: 'Verified Sales', psf: avm.salesCompPerSqFt, fill: '#16A34A' }]
      : []),
    ...(avm.avmPerSqFt !== null
      ? [{ label: 'Blended AVM', psf: avm.avmPerSqFt, fill: '#2563EB' }]
      : []),
  ];

  const handleReset = () => {
    setNoi(activeProperty.noi);
    setGrossSqFt(activeProperty.grossSqFt);
    setCapRate(activeProperty.marketCapRate);
    setVacancyRate(activeProperty.vacancyRate);
    setExpenseRatio(activeProperty.expenseRatio);
    setWeightIncome(activeProperty.weightIncome);
    setWeightComps(activeProperty.weightComps);
    setWeightEquity(activeProperty.weightEquity);
    setPrimaryArgument(activeProperty.primaryArgument);
    setCompsSummary(activeProperty.compsSummary ?? []);
    setVerifiedSales(activeProperty.verifiedSales ?? []);
    setProvenance(getDefaultProvenance(activeProperty));
  };

  const handleSaveScenario = async () => {
    setSavingScenario(true);
    try {
      await onSaveAvmScenario(activeProperty.id, {
        noi,
        grossSqFt,
        marketCapRate: capRate,
        vacancyRate,
        expenseRatio,
        weightIncome,
        weightComps,
        weightEquity,
        primaryArgument,
        compsSummary,
        verifiedSales,
        dataProvenance: activeProvenance,
      });
      setScenarioSavedToast(true);
      setTimeout(() => setScenarioSavedToast(false), 2500);
    } finally {
      setSavingScenario(false);
    }
  };

  const handleDiscoverObservedPeers = async () => {
    setDiscoveringPeers(true);
    setPeerError(null);
    try {
      const res = await fetch('/api/comps/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jurisdiction: activeProperty.jurisdiction,
          submarket: activeProperty.submarket,
          assetClass: activeProperty.assetClass,
          assessedValue: activeProperty.assessedValue,
          parcelId: activeProperty.parcelId,
          buildingClass: activeProperty.localClassCode,
          localClassCode: activeProperty.localClassCode,
          taxYear: activeProperty.taxYear,
          rollStage: activeProperty.rollStage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Observed peer roll discovery failed.');
      }
      const nextComps = (data.comps ?? []) as CompPeer[];
      if (nextComps.length === 0) {
        setPeerError(
          data?.note
            ? String(data.note)
            : 'No comparable parcels matched the building class and value band on the public roll.'
        );
        return;
      }
      setCompsSummary(nextComps);
      setPeerMeta({
        source: String(data.source ?? activeProperty.jurisdiction),
        citations: Array.isArray(data.citations) ? data.citations : [],
      });
    } catch (err) {
      setPeerError(err instanceof Error ? err.message : 'Unable to query public assessment roll.');
    } finally {
      setDiscoveringPeers(false);
    }
  };

  const handleDiscoverVerifiedSales = async () => {
    setDiscoveringSales(true);
    setSalesError(null);
    setSalesNote(null);
    try {
      const res = await fetch('/api/sales/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jurisdiction: activeProperty.jurisdiction,
          submarket: activeProperty.submarket,
          assetClass: activeProperty.assetClass,
          assessedValue: activeProperty.assessedValue,
          buildingClass: activeProperty.localClassCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Recorded deed sales lookup failed.');
      }
      const nextSales = (data.sales ?? []) as CompPeer[];
      if (data.note) {
        setSalesNote(String(data.note));
      }
      if (nextSales.length > 0) {
        setVerifiedSales(nextSales);
        setSalesMeta({
          source: String(data.source ?? 'Verified Deed Sales'),
          citations: Array.isArray(data.citations) ? data.citations : [],
        });
      } else if (!data.note) {
        setSalesNote('No recent recorded commercial sales matched this building class, borough, and price band.');
      }
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to fetch verified deed sales.');
    } finally {
      setDiscoveringSales(false);
    }
  };

  const handleAddManualSale = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(salePrice);
    const sf = Number(saleSf);
    if (!saleAddr.trim() || !Number.isFinite(price) || price <= 0 || !Number.isFinite(sf) || sf <= 0) {
      return;
    }
    const newSale: CompPeer = {
      id: `user-sale-${Date.now()}`,
      kind: 'verified_sale',
      address: saleAddr.trim(),
      saleDate: saleDate || 'User-Entered',
      salePrice: Math.round(price),
      grossSqFt: Math.round(sf),
      salePricePerSqFt: Math.round(price / sf),
      assessedPerSqFt: null,
      distanceMiles: null,
      capRate: null,
      yearBuilt: null,
      adjustmentPct: 0,
      sourceLabel: 'User-Entered Closing',
      provenance: 'user_entered',
    };
    setVerifiedSales((prev) => [newSale, ...prev].slice(0, 12));
    setSaleAddr('');
    setSalePrice('');
    setSaleSf('');
    setShowAddSaleForm(false);
  };

  const handleGenerateBrief = async () => {
    setGeneratingBrief(true);
    setBriefError(null);
    setBriefSaved(false);
    try {
      // Only attach real empirical benchmarks for Cook County (fetched live from 7pny-nedm)
      let empiricalBenchmarks: Record<string, unknown> | null = null;
      if (activeProperty.jurisdiction === 'Cook County') {
        try {
          const cookRes = await fetch('/api/benchmarks/cook-county');
          if (cookRes.ok) {
            empiricalBenchmarks = await cookRes.json();
          }
        } catch {
          empiricalBenchmarks = null;
        }
      }

      const res = await fetch('/api/avm/generate-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property: modeledProperty,
          valuation: avm,
          provenance: activeProvenance,
          empiricalBenchmarks,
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
        modeledAvmValue: avm.blendedAvmValue ?? 0,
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
    const isNyc = activeBrief.jurisdiction === 'NYC';
    const md = `# Property Tax Valuation Memorandum: ${activeBrief.propertyName}
Jurisdiction: ${activeBrief.jurisdiction} | Parcel: ${activeProperty.parcelId}${activeProperty.localClassCode ? ` | Class: ${activeProperty.localClassCode}` : ''}
Roll Full Market Value (100%): ${formatCurrency(activeProperty.assessedValue)} [${activeProvenance.rollValue}]${activeProperty.rollStage ? ` (${activeProperty.rollStage.toUpperCase()} roll)` : ''}
Statutory Assessed Value (${ratioPct}%): ${formatCurrency(avm.statutoryAssessedValue)}
${isNyc && (activeProperty.billableAssessedValue ?? 0) > 0 ? `Billable (Transitional) Assessed Value: ${formatCurrency(activeProperty.billableAssessedValue ?? 0)} | Current Annual Tax: ${formatCurrency(avm.currentAnnualTax)}\n` : ''}Recommendation: ${avm.recommendation}
Blended AVM Fair Value: ${avm.blendedAvmValue !== null ? formatCurrency(avm.blendedAvmValue) : 'Screening Only (NOI Missing)'}
Indicated Value Reduction: ${formatCurrency(activeBrief.indicatedReduction)}
Estimated Annual Tax Savings${isNyc ? ' (once phased in)' : ''}: ${formatCurrency(activeBrief.estimatedTaxSavings)}${isNyc ? ' (Note: first-year savings will be lower due to NYC transitional AV phase-in.)' : ''}
Fee Schedule: Deposit ${formatCurrency(activeProperty.evidenceFee)} | Credited ${formatCurrency(avm.depositCredited)} | Balance Due ${formatCurrency(avm.balanceDueAfterDeposit)} | Total Contingency Fee ${formatCurrency(avm.contingencyFeeAmount)} | Net CFO Savings ${formatCurrency(avm.netCfoSavings)}

## Executive Summary
${activeBrief.executiveSummary}

## Valuation Reconciliation
${activeBrief.valuationReconciliation}

## Recommended Primary Strategy
${activeBrief.recommendedArgument}

## Statutory Citations
${activeBrief.statutoryCitations.map((c) => `- ${c}`).join('\n')}

## Key Points
${activeBrief.hearingTalkingPoints.map((t) => `- ${t}`).join('\n')}

## Risk Flags & Data Gaps
${activeBrief.riskFlags.map((r) => `- ${r}`).join('\n')}
`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isScreeningOnly = avm.valuationMode === 'screening_only';
  const isHold = avm.recommendation === 'Hold';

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
              {activeProperty.parcelId} ·{' '}
              {grossSqFt > 0 ? `${formatNumber(grossSqFt)} SF` : 'SF missing'} ·{' '}
              {activeProperty.yearBuilt >= 1800
                ? `Built ${activeProperty.yearBuilt}`
                : 'Yr missing'}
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
                { id: 'valuation', label: 'Valuation, Evidence & AI Memo' },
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
            {avm.blendedAvmValue !== null ? (
              <>
                AVM FMV{' '}
                <strong className="text-[#0F172A]">
                  {formatCurrency(avm.blendedAvmValue, true)}
                </strong>{' '}
                ·{' '}
                <strong
                  className={
                    isHold
                      ? 'text-[#475569]'
                      : avm.grossAnnualTaxSavings > 0
                        ? 'text-[#16A34A]'
                        : 'text-[#475569]'
                  }
                >
                  {isHold
                    ? 'HOLD ($0 filing savings)'
                    : `Saves ${formatCurrency(avm.grossAnnualTaxSavings)}/yr${activeProperty.jurisdiction === 'NYC' ? ' once phased in' : ''}`}
                </strong>
              </>
            ) : (
              <strong className="text-[#B45309]">Screening Only — Enter Pre-Tax NOI</strong>
            )}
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
            setProvenance((prev) => ({
              ...(prev ?? getDefaultProvenance(activeProperty)),
              noi: 'user_entered',
              vacancyRate: 'user_entered',
              expenseRatio: 'user_entered',
            }));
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

      {/* Sub-Tab 1: Evidence-Gated Tri-Approach Valuation, Separate Peer Roll vs Verified Sales, AI Memo */}
      {activeSubTab === 'valuation' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column */}
          <div className="xl:col-span-7 space-y-6">
            {/* Explicit Screening-Only or Hold Notice */}
            {isScreeningOnly && (
              <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5 text-xs text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 text-[#D97706] mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-[#0F172A]">
                      Screening Flag Only — Not a Filing-Ready Valuation
                    </p>
                    <p className="mt-0.5 leading-relaxed">{avm.screeningNote}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('t12')}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-md whitespace-nowrap shrink-0"
                >
                  Upload T12 NOI
                </button>
              </div>
            )}

            {!isScreeningOnly && isHold && (
              <div className="p-4 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg flex items-start gap-2.5 text-xs text-[#334155]">
                <ShieldCheck className="w-4 h-4 text-[#0F172A] mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-[#0F172A]">
                    HOLD — Fairly Assessed / Do Not File Appeal
                  </p>
                  <p className="mt-0.5 leading-relaxed">{avm.screeningNote}</p>
                </div>
              </div>
            )}

            {/* Tri-Approach Output Strip with Explicit FMV vs Statutory Assessed Basis */}
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      Evidence-Gated Valuation Reconciliation (100% FMV Basis)
                    </h2>
                    <ProvenanceTag tag={activeProvenance.rollValue} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {activeProperty.address} · Eff. Tax Rate on FMV{' '}
                    <span className="font-mono tabular-nums">
                      {activeProperty.effectiveTaxRate}%
                    </span>{' '}
                    · Statutory Ratio <span className="font-mono">{ratioPct}%</span>
                  </p>
                </div>
                <div className="text-right">
                  <p
                    className={`text-xs font-semibold ${
                      avm.recommendation === 'Strong File'
                        ? 'text-[#16A34A]'
                        : avm.recommendation === 'Selective Review'
                          ? 'text-[#D97706]'
                          : 'text-[#0F172A]'
                    }`}
                  >
                    {avm.recommendation}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
                    {avm.confidenceScore !== null
                      ? `Evidence Depth ${avm.confidenceScore}%`
                      : 'Awaiting NOI / Sales'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
                <div className="p-4">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] text-[#64748B]">Income Cap</p>
                    <ProvenanceTag tag={activeProvenance.noi} />
                  </div>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {avm.incomeApproachValue !== null
                      ? formatCurrency(avm.incomeApproachValue, true)
                      : '—'}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    {avm.incomeApproachValue !== null
                      ? `Loaded ${avm.taxLoadedCapRate}% · Wt ${avm.effectiveIncomeWeight}%`
                      : 'Enter Pre-Tax NOI'}
                  </p>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] text-[#64748B]">Verified Sales</p>
                    <ProvenanceTag
                      tag={avm.verifiedSalesCount > 0 ? 'observed' : 'missing'}
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {avm.salesCompValue !== null
                      ? formatCurrency(avm.salesCompValue, true)
                      : '—'}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    {avm.salesCompValue !== null
                      ? `${avm.verifiedSalesCount} deeds · Wt ${avm.effectiveCompsWeight}%`
                      : '0 verified sales'}
                  </p>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] text-[#64748B]">Roll Uniformity</p>
                    <ProvenanceTag
                      tag={avm.peerMedianAssessedPerSqFt !== null ? 'observed' : 'missing'}
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums">
                    {avm.equityApproachValue !== null
                      ? formatCurrency(avm.equityApproachValue, true)
                      : '—'}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                    {avm.peerMedianAssessedPerSqFt !== null
                      ? `$${avm.peerMedianAssessedPerSqFt}/SF · Wt ${avm.effectiveEquityWeight}%`
                      : 'No SF roll peers'}
                  </p>
                </div>

                <div className="p-4 bg-[#F8FAFC]">
                  <p className="text-[11px] font-medium text-[#2563EB]">Blended AVM FMV</p>
                  <p className="mt-1.5 font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                    {avm.blendedAvmValue !== null
                      ? formatCurrency(avm.blendedAvmValue, true)
                      : 'Screening Only'}
                  </p>
                  <p
                    className={`mt-1 font-mono text-[11px] font-semibold tabular-nums ${
                      avm.grossAnnualTaxSavings > 0 ? 'text-[#16A34A]' : 'text-[#64748B]'
                    }`}
                  >
                    {avm.blendedAvmValue !== null
                      ? avm.grossAnnualTaxSavings > 0
                        ? `Saves ${formatCurrency(avm.grossAnnualTaxSavings)}/yr${activeProperty.jurisdiction === 'NYC' ? ' (once phased in)' : ''}`
                        : 'No reduction ($0)'
                      : 'No valuation yet'}
                  </p>
                </div>
              </div>

              {/* Explicit Full Market Value vs Statutory Assessed Value Footer */}
              <div className="px-5 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                    <span>
                      <span className="text-[#64748B]">Roll FMV (100%): </span>
                      <strong className="text-[#0F172A]">
                        {formatCurrency(activeProperty.assessedValue)}
                      </strong>
                      {activeProperty.rollStage && (
                        <span className="ml-1.5 text-[10px] uppercase text-[#475569]">
                          [{activeProperty.rollStage} roll]
                        </span>
                      )}
                    </span>
                    <span>
                      <span className="text-[#64748B]">Statutory AV ({ratioPct}%): </span>
                      <strong className="text-[#475569]">
                        {formatCurrency(avm.statutoryAssessedValue)}
                      </strong>
                    </span>
                    {activeProperty.jurisdiction === 'NYC' &&
                      (activeProperty.billableAssessedValue ?? 0) > 0 && (
                        <span>
                          <span className="text-[#64748B]">Billable AV: </span>
                          <strong className="text-[#0F172A]">
                            {formatCurrency(activeProperty.billableAssessedValue ?? 0)}
                          </strong>
                          <span className="text-[#64748B]">
                            {' '}
                            (Tax {formatCurrency(avm.currentAnnualTax)})
                          </span>
                        </span>
                      )}
                    <span>
                      <span className="text-[#64748B]">Variance: </span>
                      {avm.overAssessmentPct !== null ? (
                        <strong
                          className={
                            avm.overAssessmentPct >= 8.5
                              ? 'text-[#DC2626]'
                              : avm.overAssessmentPct <= 0
                                ? 'text-[#16A34A]'
                                : 'text-[#D97706]'
                          }
                        >
                          {avm.overAssessmentPct > 0
                            ? `+${avm.overAssessmentPct}% over`
                            : `${avm.overAssessmentPct}% (fair/under)`}
                        </strong>
                      ) : (
                        <strong className="text-[#64748B]">N/A</strong>
                      )}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E2E8F0]/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#475569]">
                  <span>
                    Fee ({activeProperty.contingencyFeePct}%):{' '}
                    <strong className="text-[#0F172A]">
                      {formatCurrency(avm.contingencyFeeAmount)}
                    </strong>{' '}
                    · Deposit {formatCurrency(activeProperty.evidenceFee)} · Credited{' '}
                    <strong className="text-[#16A34A]">
                      {formatCurrency(avm.depositCredited)}
                    </strong>{' '}
                    · Balance Due{' '}
                    <strong className="text-[#0F172A]">
                      {formatCurrency(avm.balanceDueAfterDeposit)}
                    </strong>
                  </span>
                  <span>
                    Net CFO{activeProperty.jurisdiction === 'NYC' ? ' (once phased in)' : ''}:{' '}
                    <strong className="text-[#0F172A]">{formatCurrency(avm.netCfoSavings)}</strong>
                  </span>
                </div>

                {activeProperty.jurisdiction === 'NYC' && avm.grossAnnualTaxSavings > 0 && (
                  <p className="text-[11px] text-[#64748B] font-sans">
                    NYC savings reflect fully phased statutory AV reduction (once phased in).
                    First-year savings will be lower because NYC phases in commercial assessment
                    changes over 5 years via transitional assessed value.
                  </p>
                )}
              </div>
            </div>

            {/* Auditable Valuation Inputs & Weights */}
            <div className="no-print bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Underwriting Inputs & Provenance Controls
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Formula: Pre-Tax NOI ÷ (Market Cap Rate {capRate.toFixed(2)}% + Effective Tax
                    Rate {activeProperty.effectiveTaxRate}% = {avm.taxLoadedCapRate}%)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#475569] font-medium">Pre-Tax Annual NOI ($)</span>
                    <ProvenanceTag tag={activeProvenance.noi} />
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={25000}
                    value={noi}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setNoi(val);
                    }}
                    placeholder="Enter audited Pre-Tax NOI (ex-property tax)"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                  <p className="mt-1 text-[10px] text-[#64748B]">
                    Set to 0 for Screening Only; enter T12 Pre-Tax NOI to run direct cap.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#475569] font-medium">Gross Building Area (SF)</span>
                    <ProvenanceTag tag={activeProvenance.grossSqFt} />
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={grossSqFt}
                    onChange={(e) => setGrossSqFt(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="Required for $/SF sales & peer equity"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                  />
                  <p className="mt-1 text-[10px] text-[#64748B]">
                    Cook County BOR does not publish SF; enter verified building SF for $/SF comps.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[#475569] font-medium">
                      Market Cap Rate{' '}
                      <span className="font-mono font-semibold text-[#0F172A] ml-1">
                        {capRate.toFixed(2)}%
                      </span>
                    </span>
                    <ProvenanceTag tag={activeProvenance.marketCapRate} />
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

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-[#475569]">Vacancy %</span>
                      <ProvenanceTag tag={activeProvenance.vacancyRate} />
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={vacancyRate}
                      onChange={(e) => setVacancyRate(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="text-[#475569]">OpEx %</span>
                      <ProvenanceTag tag={activeProvenance.expenseRatio} />
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={expenseRatio}
                      onChange={(e) => setExpenseRatio(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                    />
                  </div>
                </div>
              </div>

              {/* Approach Weight Sliders (automatically redistributed when an approach has no data) */}
              <div className="pt-4 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#64748B]">Income Target Wt</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {weightIncome}% (eff. {avm.effectiveIncomeWeight}%)
                    </span>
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
                    <span className="text-[#64748B]">Sales Target Wt</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {weightComps}% (eff. {avm.effectiveCompsWeight}%)
                    </span>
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
                    <span className="text-[#64748B]">Roll Equity Wt</span>
                    <span className="font-mono tabular-nums text-[#0F172A]">
                      {weightEquity}% (eff. {avm.effectiveEquityWeight}%)
                    </span>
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
                  Statutory Legal Ground ({activeProperty.jurisdiction})
                </label>
                <select
                  id="primary-arg-select"
                  value={primaryArgument}
                  onChange={(e) => setPrimaryArgument(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                >
                  {statute.statutoryArguments.map((arg) => (
                    <option key={arg} value={arg}>
                      {arg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* SEPARATE EVIDENCE SCREENS: Peer Assessments (Roll) vs Verified Deed Sales */}
            <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
              <div className="p-5 border-b border-[#E2E8F0] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
                    <button
                      type="button"
                      onClick={() => setCompEvidenceTab('peers')}
                      className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        compEvidenceTab === 'peers'
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      Peer Assessments ({compsSummary.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompEvidenceTab('sales')}
                      className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        compEvidenceTab === 'sales'
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      Verified Sales ({verifiedSales.length})
                    </button>
                  </div>

                  {compEvidenceTab === 'peers' ? (
                    <button
                      type="button"
                      disabled={discoveringPeers || activeProperty.jurisdiction === 'Texas'}
                      onClick={handleDiscoverObservedPeers}
                      className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] disabled:opacity-50 border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Compass
                        className={`w-3.5 h-3.5 text-[#2563EB] ${discoveringPeers ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {activeProperty.jurisdiction === 'Texas'
                          ? 'TX Bulk Roll Required'
                          : discoveringPeers
                            ? `Querying ${activeProperty.jurisdiction}...`
                            : `Fetch Observed ${activeProperty.jurisdiction} Roll Peers`}
                      </span>
                    </button>
                  ) : (
                    <div className="no-print flex items-center gap-2 shrink-0">
                      {activeProperty.jurisdiction === 'NYC' && (
                        <button
                          type="button"
                          disabled={discoveringSales}
                          onClick={handleDiscoverVerifiedSales}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md whitespace-nowrap"
                        >
                          <Building2 className="w-3.5 h-3.5" />
                          <span>
                            {discoveringSales ? 'Querying DOF Sales...' : 'Fetch NYC DOF Sales (usep-8jbt)'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowAddSaleForm((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-md whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Sale</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Valuation Basis Bar Chart (only shows approaches with actual observed/entered data) */}
                {psfComparisonData.length >= 2 && (
                  <div className="pt-2">
                    <p className="text-[11px] font-medium text-[#64748B] mb-2">
                      Observed & Modeled Valuation Basis Comparison ($/SF)
                    </p>
                    <div className="h-36">
                      <ResponsiveContainer width="100%" height={140}>
                        <BarChart
                          data={psfComparisonData}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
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
                          {avm.assessedPerSqFt !== null && (
                            <ReferenceLine
                              x={avm.assessedPerSqFt}
                              stroke="#DC2626"
                              strokeDasharray="3 3"
                            />
                          )}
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
                          <Bar dataKey="psf" radius={[0, 3, 3, 0]} barSize={18}>
                            {psfComparisonData.map((entry, index) => (
                              <Cell key={index} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {compEvidenceTab === 'peers' && peerError && (
                  <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
                    {peerError}
                  </div>
                )}

                {compEvidenceTab === 'peers' && peerMeta && (
                  <div className="p-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded text-[11px] text-[#15803D] flex flex-wrap items-center justify-between gap-2">
                    <span>Observed roll peers loaded from {peerMeta.source} (NOT sales)</span>
                    {peerMeta.citations[0] && (
                      <a
                        href={peerMeta.citations[0].uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 underline font-medium"
                      >
                        <span>Source Dataset</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {compEvidenceTab === 'sales' && salesError && (
                  <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
                    {salesError}
                  </div>
                )}

                {compEvidenceTab === 'sales' && salesNote && (
                  <div className="p-2.5 bg-[#FFFBEB] border border-[#FDE68A] rounded text-xs text-[#92400E]">
                    {salesNote}
                  </div>
                )}

                {compEvidenceTab === 'sales' && salesMeta && (
                  <div className="p-2.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded text-[11px] text-[#15803D] flex flex-wrap items-center justify-between gap-2">
                    <span>Observed recorded deeds loaded from {salesMeta.source}</span>
                    {salesMeta.citations[0] && (
                      <a
                        href={salesMeta.citations[0].uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 underline font-medium"
                      >
                        <span>DOF Sales Source</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {/* Manual Verified Sale Entry Form */}
                {compEvidenceTab === 'sales' && showAddSaleForm && (
                  <form
                    onSubmit={handleAddManualSale}
                    className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] text-[#475569] mb-1">Deed Address</label>
                      <input
                        type="text"
                        required
                        value={saleAddr}
                        onChange={(e) => setSaleAddr(e.target.value)}
                        placeholder="e.g. 240 W 35th St"
                        className="w-full px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] text-[#475569] mb-1">Sale Price ($)</label>
                      <input
                        type="number"
                        required
                        min={100000}
                        value={salePrice}
                        onChange={(e) => setSalePrice(e.target.value)}
                        placeholder="38500000"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-[#475569] mb-1">Gross SF</label>
                      <input
                        type="number"
                        required
                        min={1000}
                        value={saleSf}
                        onChange={(e) => setSaleSf(e.target.value)}
                        placeholder="135000"
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3 flex gap-1.5">
                      <input
                        type="date"
                        value={saleDate}
                        onChange={(e) => setSaleDate(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs font-mono border border-[#CBD5E1] rounded bg-white"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] rounded whitespace-nowrap"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Table Content: Peer Assessments vs Verified Deed Sales */}
              {compEvidenceTab === 'peers' ? (
                compsSummary.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#64748B] space-y-1.5">
                    <p className="font-medium text-[#0F172A]">No Observed Peer Roll Records Loaded</p>
                    <p>
                      Click <strong>Fetch Observed {activeProperty.jurisdiction} Roll Peers</strong>{' '}
                      above to query real county assessment uniformity peers. Cadastral never
                      generates synthetic comparables.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                          <th className="py-2.5 px-4">Observed Roll Parcel</th>
                          <th className="py-2.5 px-3 text-right">Gross SF</th>
                          <th className="py-2.5 px-3 text-right">Roll FMV</th>
                          <th className="py-2.5 px-3 text-right">
                            {activeProperty.jurisdiction === 'Cook County'
                              ? 'BOR Final FMV'
                              : 'Roll $/SF'}
                          </th>
                          <th className="py-2.5 px-4 text-right">Source / Cut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                        {compsSummary.map((comp) => (
                          <tr key={comp.id} className="hover:bg-[#F8FAFC]">
                            <td className="py-2.5 px-4 font-sans">
                              <p className="font-medium text-[#0F172A]">{comp.address}</p>
                              <p className="text-[11px] text-[#64748B] font-mono">
                                {comp.parcelId ?? comp.id}
                                {comp.yearBuilt ? ` · Built ${comp.yearBuilt}` : ''}
                                {comp.buildingClass ? ` · Cls ${comp.buildingClass}` : ''}
                                {comp.rollStage ? ` · ${comp.rollStage.toUpperCase()} roll` : ''}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-right text-[#475569]">
                              {comp.grossSqFt ? formatNumber(comp.grossSqFt) : 'Not on roll'}
                            </td>
                            <td className="py-2.5 px-3 text-right text-[#0F172A]">
                              {comp.rollMarketValue
                                ? formatCurrency(comp.rollMarketValue, true)
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right text-[#2563EB] font-medium">
                              {activeProperty.jurisdiction === 'Cook County'
                                ? comp.borFinalMarketValue
                                  ? formatCurrency(comp.borFinalMarketValue, true)
                                  : '—'
                                : comp.assessedPerSqFt
                                  ? `$${comp.assessedPerSqFt}/SF`
                                  : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right text-[11px]">
                              {typeof comp.borReductionPct === 'number' ? (
                                <span className="text-[#16A34A] font-semibold">
                                  -{comp.borReductionPct}% BOR cut
                                </span>
                              ) : (
                                <span className="text-[#15803D]">
                                  {comp.sourceLabel ?? 'Observed Roll'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : verifiedSales.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B] space-y-1.5">
                  <p className="font-medium text-[#0F172A]">No Verified Deed Sales Loaded</p>
                  <p>
                    {activeProperty.jurisdiction === 'NYC'
                      ? 'Click "Fetch NYC DOF Sales (usep-8jbt)" above to pull real recorded commercial deed trades, or add verified closings manually.'
                      : 'Sales Comparison stays excluded (0% weight) until real arm’s-length deed sales are entered manually.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                        <th className="py-2.5 px-4">Recorded Sale Property</th>
                        <th className="py-2.5 px-3 text-right">Sale Date</th>
                        <th className="py-2.5 px-3 text-right">Deed Price</th>
                        <th className="py-2.5 px-3 text-right">Gross SF</th>
                        <th className="py-2.5 px-3 text-right">Sale $/SF</th>
                        <th className="py-2.5 px-4 text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                      {verifiedSales.map((sale) => (
                        <tr key={sale.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-4 font-sans">
                            <p className="font-medium text-[#0F172A]">{sale.address}</p>
                            <p className="text-[11px] text-[#64748B]">
                              {sale.neighborhood ? `${sale.neighborhood} · ` : ''}
                              {sale.sourceLabel ?? 'Verified Sale'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#475569]">
                            {sale.saleDate ?? 'Recorded'}
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#0F172A]">
                            {sale.salePrice ? formatCurrency(sale.salePrice, true) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#475569]">
                            {sale.grossSqFt ? formatNumber(sale.grossSqFt) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-[#16A34A]">
                            {sale.salePricePerSqFt ? `$${sale.salePricePerSqFt}` : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setVerifiedSales((prev) => prev.filter((s) => s.id !== sale.id))
                              }
                              aria-label={`Remove ${sale.address}`}
                              className="p-1 text-[#94A3B8] hover:text-[#DC2626]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Provenance-Strict AI Valuation Memorandum */}
          <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="p-5 border-b border-[#E2E8F0]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Provenance-Tagged AI Valuation Brief
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Cites exact provenance ([Observed] / [User-Entered] / [Missing]) under{' '}
                    {statute.boardName}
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
                      ? 'Drafting Memo...'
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
                        {b.modeledAvmValue > 0 ? formatCurrency(b.modeledAvmValue, true) : 'Screening'}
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
                    {activeBrief.modeledAvmValue > 0
                      ? `AVM ${formatCurrency(activeBrief.modeledAvmValue, true)} · Saves ${formatCurrency(activeBrief.estimatedTaxSavings)}/yr`
                      : 'Preliminary Screening Memo'}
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
                      02. Approach Reconciliation & Data Coverage
                    </h3>
                    <p className="whitespace-pre-line">{activeBrief.valuationReconciliation}</p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      03. Recommended Strategy
                    </h3>
                    <p>{activeBrief.recommendedArgument}</p>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      04. Statutory Citations ({activeProperty.jurisdiction})
                    </h3>
                    <ul className="list-disc list-inside space-y-1 text-[#475569]">
                      {activeBrief.statutoryCitations.map((cite, idx) => (
                        <li key={idx}>{cite}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#0F172A] mb-1.5">
                      05. Key Underwriting & Hearing Points
                    </h3>
                    <ul className="list-disc list-inside space-y-1 text-[#475569]">
                      {activeBrief.hearingTalkingPoints.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-[#E2E8F0]">
                    <h3 className="text-xs font-semibold text-[#DC2626] mb-1.5">
                      06. Risk Flags & Evidentiary Gaps
                    </h3>
                    <ul className="list-disc list-inside space-y-1 text-[#475569]">
                      {activeBrief.riskFlags.map((flag, idx) => (
                        <li key={idx}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center space-y-3">
                <FileText className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Generate Provenance-Audited Valuation Memo
                </h3>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto leading-relaxed">
                  Drafts an institutional brief that explicitly tags every observed, user-entered,
                  estimated, and missing figure — and honestly advises Hold or Screening Only when
                  warranted.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
