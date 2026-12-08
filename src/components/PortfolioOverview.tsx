import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Database,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AssetClass,
  AvmCalculation,
  Jurisdiction,
  PortfolioMemo,
  PropertyAsset,
} from '../types';
import { computePropertyAvm, daysUntilDeadline, formatCurrency } from '../lib/avmEngine';

interface PortfolioOverviewProps {
  properties: PropertyAsset[];
  loading: boolean;
  isAuthenticated: boolean;
  canSeedBenchmark: boolean;
  onSeedBenchmark: () => Promise<void>;
  onSelectProperty: (propertyId: string) => void;
  onOpenAddModal: () => void;
  onDeleteProperty: (propertyId: string) => Promise<void>;
}

type SortKey = 'savings' | 'variance' | 'assessed' | 'deadline';

export function PortfolioOverview({
  properties,
  loading,
  isAuthenticated,
  canSeedBenchmark,
  onSeedBenchmark,
  onSelectProperty,
  onOpenAddModal,
  onDeleteProperty,
}: PortfolioOverviewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [jurisdictionFilter, setJurisdictionFilter] = useState<'All' | Jurisdiction>('All');
  const [assetFilter, setAssetFilter] = useState<'All' | AssetClass>('All');
  const [sortBy, setSortBy] = useState<SortKey>('savings');
  const [seeding, setSeeding] = useState(false);

  // Executive AI Portfolio Memo state
  const [memoLoading, setMemoLoading] = useState(false);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [portfolioMemo, setPortfolioMemo] = useState<PortfolioMemo | null>(null);

  const enriched = useMemo(() => {
    return properties.map((p) => ({
      property: p,
      avm: computePropertyAvm(p),
    }));
  }, [properties]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enriched
      .filter(({ property }) => {
        if (jurisdictionFilter !== 'All' && property.jurisdiction !== jurisdictionFilter) {
          return false;
        }
        if (assetFilter !== 'All' && property.assetClass !== assetFilter) {
          return false;
        }
        if (
          q &&
          !property.name.toLowerCase().includes(q) &&
          !property.address.toLowerCase().includes(q) &&
          !property.parcelId.toLowerCase().includes(q) &&
          !property.submarket.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'savings') {
          return b.avm.grossAnnualTaxSavings - a.avm.grossAnnualTaxSavings;
        }
        if (sortBy === 'variance') {
          return (b.avm.overAssessmentPct ?? -999) - (a.avm.overAssessmentPct ?? -999);
        }
        if (sortBy === 'assessed') {
          return b.property.assessedValue - a.property.assessedValue;
        }
        return a.property.filingDeadline.localeCompare(b.property.filingDeadline);
      });
  }, [enriched, searchQuery, jurisdictionFilter, assetFilter, sortBy]);

  const totals = useMemo(() => {
    let assessed = 0;
    let valuedRollAssessed = 0;
    let avmVal = 0;
    let grossSavings = 0;
    let netSavings = 0;
    let equityLift = 0;
    let strongCount = 0;
    let holdCount = 0;
    let screeningCount = 0;
    let valuedCount = 0;

    for (const item of enriched) {
      assessed += item.property.assessedValue;
      if (item.avm.valuationMode === 'full_valuation' && item.avm.blendedAvmValue !== null) {
        valuedCount++;
        valuedRollAssessed += item.property.assessedValue;
        avmVal += item.avm.blendedAvmValue;
        grossSavings += item.avm.grossAnnualTaxSavings;
        netSavings += item.avm.netCfoSavings;
        equityLift += item.avm.impliedEquityLift;
        if (item.avm.recommendation === 'Strong File') strongCount++;
        if (item.avm.recommendation === 'Hold') holdCount++;
      } else {
        screeningCount++;
      }
    }

    const avgOverAssessment =
      valuedRollAssessed > 0
        ? ((valuedRollAssessed - avmVal) / valuedRollAssessed) * 100
        : null;

    return {
      assessed,
      valuedRollAssessed,
      avmVal,
      grossSavings,
      netSavings,
      equityLift,
      strongCount,
      holdCount,
      screeningCount,
      valuedCount,
      avgOverAssessment,
    };
  }, [enriched]);

  const jurisdictionChartData = useMemo(() => {
    const markets: Jurisdiction[] = ['NYC', 'Cook County', 'Texas'];
    return markets.map((market) => {
      const subset = enriched.filter(
        (e) => e.property.jurisdiction === market && e.avm.valuationMode === 'full_valuation'
      );
      const assessedM =
        subset.reduce((sum, s) => sum + s.property.assessedValue, 0) / 1_000_000;
      const avmM =
        subset.reduce((sum, s) => sum + (s.avm.blendedAvmValue ?? 0), 0) / 1_000_000;
      const savingsK =
        subset.reduce((sum, s) => sum + s.avm.grossAnnualTaxSavings, 0) / 1_000;
      return {
        market,
        assessedM: Number(assessedM.toFixed(1)),
        avmM: Number(avmM.toFixed(1)),
        savingsK: Math.round(savingsK),
        count: subset.length,
      };
    });
  }, [enriched]);

  const upcomingDeadlines = useMemo(() => {
    return enriched
      .filter(
        ({ property, avm }) =>
          property.appealStage !== 'Decided' && avm.recommendation !== 'Hold'
      )
      .map(({ property, avm }) => ({
        property,
        avm,
        daysLeft: daysUntilDeadline(property.filingDeadline),
      }))
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 5);
  }, [enriched]);

  const handleGenerateMemo = async () => {
    if (enriched.length === 0) return;
    setMemoLoading(true);
    setMemoError(null);
    try {
      const topProperties = [...enriched]
        .sort((a, b) => b.avm.grossAnnualTaxSavings - a.avm.grossAnnualTaxSavings)
        .slice(0, 8)
        .map(({ property, avm }) => ({
          name: property.name,
          jurisdiction: property.jurisdiction,
          assetClass: property.assetClass,
          assessedValue: property.assessedValue,
          blendedAvmValue: avm.blendedAvmValue,
          overAssessmentPct: avm.overAssessmentPct,
          grossAnnualTaxSavings: avm.grossAnnualTaxSavings,
          filingDeadline: property.filingDeadline,
          appealStage: property.appealStage,
          valuationMode: avm.valuationMode,
          recommendation: avm.recommendation,
        }));

      const res = await fetch('/api/avm/portfolio-memo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: {
            assetCount: enriched.length,
            valuedAssetCount: totals.valuedCount,
            screeningOnlyCount: totals.screeningCount,
            holdCount: totals.holdCount,
            totalAssessedValue: totals.assessed,
            valuedRollAssessed: totals.valuedRollAssessed,
            totalAvmFairValue: totals.avmVal,
            grossAnnualTaxSavings: totals.grossSavings,
            netCfoSavings: totals.netSavings,
            impliedEquityLift: totals.equityLift,
            strongFileCount: totals.strongCount,
          },
          topProperties,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to generate CFO portfolio memo.');
      }
      setPortfolioMemo(data.memo);
    } catch (err) {
      setMemoError(err instanceof Error ? err.message : 'Unable to reach AI memo service.');
    } finally {
      setMemoLoading(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedBenchmark();
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        <div className="h-64 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (properties.length === 0) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-12 text-center max-w-2xl mx-auto mt-10">
        <h2 className="text-xl font-semibold text-[#0F172A]">
          Your Cloud Portfolio Workspace is Ready
        </h2>
        <p className="mt-2 text-sm text-[#475569] leading-relaxed">
          Ingest your first commercial property roll record or load our 8-property institutional
          benchmark portfolio spanning NYC, Cook County, and Texas metros to start running AVM scans
          and AI appeal briefs.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {canSeedBenchmark && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? 'Loading Benchmark Portfolio...' : 'Load 8-Asset Benchmark Portfolio'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F172A] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Property</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip — flat single-elevation grid with hairline dividers */}
      <section
        aria-label="Portfolio Tax Valuation Metrics"
        className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Total Roll Full Market Value</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatCurrency(totals.assessed, true)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums">
            {properties.length} assets · {totals.strongCount} Strong File · {totals.holdCount} Hold
            {totals.screeningCount > 0 ? ` · ${totals.screeningCount} Screening` : ''}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Valued AVM Fair Market Value</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {totals.valuedCount > 0 ? formatCurrency(totals.avmVal, true) : '—'}
          </p>
          <p
            className={`mt-1.5 text-xs font-medium tabular-nums ${
              totals.avgOverAssessment !== null && totals.avgOverAssessment > 0
                ? 'text-[#DC2626]'
                : 'text-[#64748B]'
            }`}
          >
            {totals.avgOverAssessment !== null
              ? `${totals.avgOverAssessment >= 0 ? '+' : ''}${totals.avgOverAssessment.toFixed(1)}% weighted spread (${totals.valuedCount} valued)`
              : 'Enter T12 NOI or sales to value'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Est. Gross Annual Tax Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatCurrency(totals.grossSavings)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569] tabular-nums">
            Net CFO Year-1: {formatCurrency(totals.netSavings)} (valued only)
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Implied Capital Value Lift</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
            {formatCurrency(totals.equityLift, true)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Estimated · Excludes Hold &amp; Screening assets
          </p>
        </div>
      </section>

      {/* Optional Executive AI CFO Board Memorandum */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              CFO Executive Tax Recovery Briefing
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Synthesize portfolio-wide NOI expansion, capital value creation, and statutory filing
              triage for investment committee review.
            </p>
          </div>
          <button
            type="button"
            disabled={memoLoading}
            onClick={handleGenerateMemo}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>
              {memoLoading
                ? 'Synthesizing CFO Brief...'
                : portfolioMemo
                  ? 'Refresh CFO Brief'
                  : 'Generate AI CFO Brief'}
            </span>
          </button>
        </div>

        {memoError && (
          <div className="mt-4 p-3 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
            {memoError}
          </div>
        )}

        {memoLoading && (
          <div className="mt-4 pt-4 border-t border-[#E2E8F0] space-y-2.5 animate-pulse">
            <div className="h-4 bg-[#E2E8F0] rounded w-2/3" />
            <div className="h-3 bg-[#F1F5F9] rounded w-full" />
            <div className="h-3 bg-[#F1F5F9] rounded w-5/6" />
          </div>
        )}

        {portfolioMemo && !memoLoading && (
          <div className="mt-4 pt-4 border-t border-[#E2E8F0] grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#0F172A]">{portfolioMemo.headline}</h3>
              <p className="text-xs text-[#475569] leading-relaxed whitespace-pre-line">
                {portfolioMemo.cfoSummary}
              </p>
              <p className="text-xs text-[#475569] leading-relaxed">
                <span className="font-semibold text-[#0F172A]">Jurisdiction Exposure: </span>
                {portfolioMemo.jurisdictionExposure}
              </p>
            </div>
            <div className="lg:col-span-5 lg:border-l lg:border-[#E2E8F0] lg:pl-6">
              <p className="text-xs font-semibold text-[#0F172A] mb-2">Prioritized CFO Actions</p>
              <ol className="space-y-2 text-xs text-[#475569] list-decimal list-inside">
                {portfolioMemo.priorityActions.map((act, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {act}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </section>

      {/* Analytics Row: Valuation Spread Chart + Statutory Deadline Triage */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Roll Full Market Value vs. AVM Fair Value by Market
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Valued properties only ($M); screening-only parcels without NOI are excluded
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#64748B] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#CBD5E1]" />
                Roll FMV
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                AVM Fair Value
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height={250}>
              <BarChart
                data={jurisdictionChartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="market"
                  tick={{ fill: '#475569', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${v}M`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                  formatter={(value, name) => [
                    `$${Number(value ?? 0)}M`,
                    name === 'assessedM' ? 'Assessed Roll' : 'AVM Fair Value',
                  ]}
                />
                <Bar dataKey="assessedM" fill="#CBD5E1" radius={[3, 3, 0, 0]} maxBarSize={42} />
                <Bar dataKey="avmM" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Statutory Filing Calendar Triage
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Active appeals ordered by board filing cutoff
            </p>
          </div>

          <div className="divide-y divide-[#E2E8F0] flex-1">
            {upcomingDeadlines.map(({ property, avm, daysLeft }) => {
              const urgent = daysLeft <= 90;
              return (
                <div
                  key={property.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectProperty(property.id)}
                      className="text-left text-xs font-semibold text-[#0F172A] hover:text-[#2563EB] transition-colors truncate block max-w-full"
                    >
                      {property.name}
                    </button>
                    <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                      {property.jurisdiction} · {property.appealStage} · Due{' '}
                      <span className="font-mono tabular-nums">{property.filingDeadline}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        avm.valuationMode === 'screening_only'
                          ? 'text-[#D97706]'
                          : 'text-[#16A34A]'
                      }`}
                    >
                      {avm.valuationMode === 'screening_only'
                        ? 'Needs NOI'
                        : `${formatCurrency(avm.grossAnnualTaxSavings)}/yr`}
                    </p>
                    <p
                      className={`font-mono text-[11px] tabular-nums mt-0.5 ${
                        urgent ? 'text-[#D97706] font-medium' : 'text-[#64748B]'
                      }`}
                    >
                      {daysLeft > 0 ? `${daysLeft}d left` : 'Cutoff passed'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Portfolio Property Ledger */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search property, address, or parcel..."
                className="pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md w-64 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
              {(['All', 'NYC', 'Cook County', 'Texas'] as const).map((jur) => (
                <button
                  key={jur}
                  type="button"
                  onClick={() => setJurisdictionFilter(jur)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    jurisdictionFilter === jur
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {jur}
                </button>
              ))}
            </div>

            <select
              value={assetFilter}
              onChange={(e) => setAssetFilter(e.target.value as 'All' | AssetClass)}
              aria-label="Filter by asset class"
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white text-[#475569] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="All">All Asset Classes</option>
              <option value="Office">Office</option>
              <option value="Multifamily">Multifamily</option>
              <option value="Industrial">Industrial</option>
              <option value="Retail">Retail</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-[#64748B] flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3" />
              Sort:
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort portfolio properties"
              className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="savings">Tax Savings (High to Low)</option>
              <option value="variance">Over-Assessment %</option>
              <option value="assessed">Assessed Roll Value</option>
              <option value="deadline">Filing Deadline</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="py-2.5 px-4">Property & Parcel</th>
                <th className="py-2.5 px-3">Market & Class</th>
                <th className="py-2.5 px-3 text-right">Roll FMV (100%)</th>
                <th className="py-2.5 px-3 text-right">AVM Fair Value</th>
                <th className="py-2.5 px-3 text-right">Roll vs. AVM</th>
                <th className="py-2.5 px-3 text-right">Est. Tax Savings</th>
                <th className="py-2.5 px-3">Decision &amp; Stage</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {filtered.map(({ property, avm }: { property: PropertyAsset; avm: AvmCalculation }) => (
                <tr
                  key={property.id}
                  className="hover:bg-[#F8FAFC] transition-colors group"
                >
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => onSelectProperty(property.id)}
                      className="font-semibold text-[#0F172A] hover:text-[#2563EB] transition-colors text-left block"
                    >
                      {property.name}
                    </button>
                    <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                      {property.parcelId}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-[#475569]">
                    <p className="font-medium text-[#0F172A]">{property.jurisdiction}</p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {property.assetClass} · {property.submarket.split('·')[0].trim()}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                    <p>
                      {formatCurrency(property.assessedValue, true)}
                      {property.rollStage && (
                        <span className="ml-1 text-[10px] uppercase text-[#64748B]">
                          ({property.rollStage})
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {avm.yoyAssessmentJumpPct !== null
                        ? `YoY ${avm.yoyAssessmentJumpPct >= 0 ? '+' : ''}${avm.yoyAssessmentJumpPct}%`
                        : 'Prior roll missing'}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                    {avm.blendedAvmValue !== null ? (
                      <>
                        <p>{formatCurrency(avm.blendedAvmValue, true)}</p>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          {avm.avmPerSqFt !== null ? `$${avm.avmPerSqFt}/SF` : 'SF missing'}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-[#D97706] font-sans font-medium">Screening Only</p>
                        <p className="text-[11px] text-[#64748B] font-sans mt-0.5">Enter NOI</p>
                      </>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {avm.overAssessmentPct !== null ? (
                      <>
                        <span
                          className={
                            avm.overAssessmentPct >= 8.5
                              ? 'text-[#DC2626] font-semibold'
                              : avm.overAssessmentPct >= 4.5
                                ? 'text-[#D97706] font-medium'
                                : avm.overAssessmentPct <= 0
                                  ? 'text-[#16A34A] font-medium'
                                  : 'text-[#64748B]'
                          }
                        >
                          {avm.overAssessmentPct >= 0 ? '+' : ''}
                          {avm.overAssessmentPct.toFixed(1)}%
                        </span>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          {avm.indicatedReduction > 0
                            ? `${formatCurrency(avm.indicatedReduction, true)} gap`
                            : 'Fair / under-assessed'}
                        </p>
                      </>
                    ) : (
                      <span className="text-[#94A3B8]">—</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {avm.valuationMode === 'screening_only' ? (
                      <p className="text-[#94A3B8]">—</p>
                    ) : (
                      <>
                        <p
                          className={`font-semibold ${
                            avm.grossAnnualTaxSavings > 0 ? 'text-[#16A34A]' : 'text-[#64748B]'
                          }`}
                        >
                          {formatCurrency(avm.grossAnnualTaxSavings)}
                        </p>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          Net {formatCurrency(avm.netCfoSavings)}
                          {property.jurisdiction === 'NYC' && avm.grossAnnualTaxSavings > 0
                            ? ' (once phased in)'
                            : ''}
                        </p>
                      </>
                    )}
                  </td>
                  <td className="py-3 px-3 text-[#475569]">
                    <p
                      className={`font-medium ${
                        avm.recommendation === 'Strong File'
                          ? 'text-[#16A34A]'
                          : avm.recommendation === 'Selective Review'
                            ? 'text-[#D97706]'
                            : avm.recommendation === 'Screening Only (Enter NOI)'
                              ? 'text-[#D97706]'
                              : 'text-[#64748B]'
                      }`}
                    >
                      {avm.recommendation}
                    </p>
                    <p className="text-[11px] text-[#64748B] mt-0.5">{property.appealStage}</p>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectProperty(property.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-[#2563EB]/8 rounded transition-colors whitespace-nowrap"
                      >
                        <span>Open AVM</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {isAuthenticated && (
                        <button
                          type="button"
                          onClick={() => onDeleteProperty(property.id)}
                          title="Delete property"
                          className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-[#64748B]">
                    No properties match your active search or market filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
