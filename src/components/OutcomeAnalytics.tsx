import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Jurisdiction, LiveCookBenchmarkResponse, PropertyAsset } from '../types';
import { JURISDICTION_STATUTES } from '../data/benchmarkData';
import { formatCurrency, formatNumber } from '../lib/avmEngine';

interface OutcomeAnalyticsProps {
  properties: PropertyAsset[];
}

export function OutcomeAnalytics({ properties }: OutcomeAnalyticsProps) {
  const [selectedMarket, setSelectedMarket] = useState<Jurisdiction>('Cook County');
  const [cookStats, setCookStats] = useState<LiveCookBenchmarkResponse | null>(null);
  const [loadingCook, setLoadingCook] = useState(false);
  const [cookError, setCookError] = useState<string | null>(null);

  const loadCookBenchmarks = async () => {
    setLoadingCook(true);
    setCookError(null);
    try {
      const res = await fetch('/api/benchmarks/cook-county');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to load live Cook County BOR statistics.');
      }
      setCookStats(data as LiveCookBenchmarkResponse);
    } catch (err) {
      setCookError(err instanceof Error ? err.message : 'Unable to reach Cook County BOR dataset.');
    } finally {
      setLoadingCook(false);
    }
  };

  useEffect(() => {
    loadCookBenchmarks();
  }, []);

  const statute = JURISDICTION_STATUTES[selectedMarket];

  // Portfolio's own logged Decided outcomes (never fabricated — starts at 0 until user closes cases)
  const portfolioOutcomesByMarket = useMemo(() => {
    const markets: Jurisdiction[] = ['NYC', 'Cook County', 'Texas'];
    const result: Record<
      Jurisdiction,
      {
        decidedCount: number;
        winsCount: number;
        winRatePct: number | null;
        totalReduction: number;
        totalTaxSaved: number;
        avgReductionPct: number | null;
      }
    > = {
      NYC: { decidedCount: 0, winsCount: 0, winRatePct: null, totalReduction: 0, totalTaxSaved: 0, avgReductionPct: null },
      'Cook County': { decidedCount: 0, winsCount: 0, winRatePct: null, totalReduction: 0, totalTaxSaved: 0, avgReductionPct: null },
      Texas: { decidedCount: 0, winsCount: 0, winRatePct: null, totalReduction: 0, totalTaxSaved: 0, avgReductionPct: null },
    };

    for (const m of markets) {
      const decided = properties.filter((p) => p.jurisdiction === m && p.appealStage === 'Decided');
      const wins = decided.filter((p) => p.realizedReduction > 0);
      const totalReduction = decided.reduce((sum, p) => sum + p.realizedReduction, 0);
      const totalTaxSaved = decided.reduce(
        (sum, p) => sum + Math.round(p.realizedReduction * (p.effectiveTaxRate / 100)),
        0
      );
      const totalAssessedWins = wins.reduce((sum, p) => sum + p.assessedValue, 0);
      result[m] = {
        decidedCount: decided.length,
        winsCount: wins.length,
        winRatePct: decided.length > 0 ? Number(((wins.length / decided.length) * 100).toFixed(1)) : null,
        totalReduction,
        totalTaxSaved,
        avgReductionPct:
          totalAssessedWins > 0
            ? Number(((totalReduction / totalAssessedWins) * 100).toFixed(1))
            : null,
      };
    }
    return result;
  }, [properties]);

  const activeUserStats = portfolioOutcomesByMarket[selectedMarket];
  const totalUserDecided =
    portfolioOutcomesByMarket.NYC.decidedCount +
    portfolioOutcomesByMarket['Cook County'].decidedCount +
    portfolioOutcomesByMarket.Texas.decidedCount;
  const totalUserTaxSaved =
    portfolioOutcomesByMarket.NYC.totalTaxSaved +
    portfolioOutcomesByMarket['Cook County'].totalTaxSaved +
    portfolioOutcomesByMarket.Texas.totalTaxSaved;

  return (
    <div className="space-y-6">
      {/* Market Selector & Provenance Header */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Empirical Appeal Outcomes & Public Board Telemetry
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Zero hardcoded benchmarks. Cook County rates are aggregated live from public BOR
            decisions (<span className="font-mono">7pny-nedm</span>); NYC and Texas start at 0 and
            accumulate strictly from your closed portfolio cases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
            {(['Cook County', 'NYC', 'Texas'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMarket(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  selectedMarket === m
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {selectedMarket === 'Cook County' && (
            <button
              type="button"
              disabled={loadingCook}
              onClick={loadCookBenchmarks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCook ? 'animate-spin' : ''}`} />
              <span>{loadingCook ? 'Querying BOR...' : 'Refresh Live BOR'}</span>
            </button>
          )}
        </div>
      </section>

      {selectedMarket === 'Cook County' ? (
        <>
          {cookError && (
            <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#DC2626]">
              {cookError}
            </div>
          )}

          {/* Real Observed Cook County BOR KPI Strip */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Observed BOR Commercial Cases</p>
                <span className="font-mono text-[10px] text-[#15803D]">OBSERVED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                {cookStats ? formatNumber(cookStats.totalCommercialDecisions) : loadingCook ? '—' : '0'}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {cookStats ? cookStats.taxYearsCovered : 'Cook County dataset 7pny-nedm'}
              </p>
            </div>

            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Observed Reduction Rate</p>
                <span className="font-mono text-[10px] text-[#15803D]">OBSERVED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
                {cookStats ? `${cookStats.observedWinRatePct}%` : '—'}
              </p>
              <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
                {cookStats
                  ? `${formatNumber(cookStats.decreaseCount)} cuts · ${formatNumber(
                      cookStats.noChangeCount
                    )} no change · ${formatNumber(cookStats.increaseCount)} inc.`
                  : 'Decrease / total commercial decisions'}
              </p>
            </div>

            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Mean Cut on Winning Appeals</p>
                <span className="font-mono text-[10px] text-[#15803D]">OBSERVED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
                {cookStats ? `-${cookStats.meanGrantedReductionPct}%` : '—'}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                (Assessor Total − BOR Final) / Assessor Total
              </p>
            </div>

            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Your Logged Portfolio Outcomes</p>
                <span className="font-mono text-[10px] text-[#475569]">USER-LOGGED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                {formatCurrency(totalUserTaxSaved)}/yr
              </p>
              <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                {totalUserDecided} decided {totalUserDecided === 1 ? 'case' : 'cases'} in workspace
              </p>
            </div>
          </section>

          {/* Charts: Live Observed Cook County Class Breakdown & Yearly Trend */}
          {cookStats && (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#0F172A]">
                        Cook County BOR Win Rate & Mean Cut by Commercial Class
                      </h3>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Computed live from {formatNumber(cookStats.totalCommercialDecisions)} actual
                        BOR decisions ({cookStats.taxYearsCovered})
                      </p>
                    </div>
                    <a
                      href={cookStats.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline shrink-0"
                    >
                      <span>7pny-nedm</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="h-64">
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart
                        data={cookStats.byClass.slice(0, 7)}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" horizontal={false} />
                        <XAxis
                          type="number"
                          domain={[0, 100]}
                          tickFormatter={(v) => `${v}%`}
                          tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                          axisLine={{ stroke: '#E2E8F0' }}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="classCode"
                          width={58}
                          tickFormatter={(v) => `Cls ${v}`}
                          tick={{ fill: '#0F172A', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: '#F8FAFC' }}
                          formatter={(val, name) => [
                            `${Number(val ?? 0)}%`,
                            name === 'winRatePct'
                              ? 'Observed Reduction Rate'
                              : 'Mean Granted Cut',
                          ]}
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            border: '1px solid #E2E8F0',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontFamily: 'IBM Plex Mono',
                          }}
                        />
                        <Bar dataKey="winRatePct" fill="#2563EB" radius={[0, 3, 3, 0]} barSize={14} />
                        <Bar
                          dataKey="meanGrantedReductionPct"
                          fill="#16A34A"
                          radius={[0, 3, 3, 0]}
                          barSize={10}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Commercial Reduction Rate by Tax Year
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Annual Cook County BOR commercial decision overturn rate (%)
                    </p>

                    <div className="mt-4 h-52">
                      <ResponsiveContainer width="100%" height={205}>
                        <BarChart
                          data={cookStats.byYear}
                          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                          <XAxis
                            dataKey="taxYear"
                            tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                            axisLine={{ stroke: '#E2E8F0' }}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[0, 100]}
                            tickFormatter={(v) => `${v}%`}
                            tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                            axisLine={false}
                            tickLine={false}
                            width={42}
                          />
                          <Tooltip
                            cursor={{ fill: '#F8FAFC' }}
                            formatter={(val) => [`${Number(val ?? 0)}%`, 'Observed Reduction Rate']}
                            contentStyle={{
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontFamily: 'IBM Plex Mono',
                            }}
                          />
                          <Bar
                            dataKey="winRatePct"
                            fill="#0F172A"
                            radius={[3, 3, 0, 0]}
                            maxBarSize={36}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <p className="pt-3 border-t border-[#E2E8F0] text-[11px] text-[#64748B]">
                    <strong className="text-[#0F172A]">Statutory Basis: </strong>
                    {statute.assessmentRatioNote}
                  </p>
                </div>
              </section>

              {/* Auditable Class-by-Class Table */}
              <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0F172A]">
                      Auditable Cook County BOR Class Outcome Ledger
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Every count and percentage below is queried directly from public BOR filings
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Fetched {new Date(cookStats.fetchedAt).toLocaleTimeString()}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                        <th className="py-2.5 px-5">Cook Class</th>
                        <th className="py-2.5 px-3 text-right">Decided Cases</th>
                        <th className="py-2.5 px-3 text-right">Decreases</th>
                        <th className="py-2.5 px-3 text-right">No Change</th>
                        <th className="py-2.5 px-3 text-right">Observed Win Rate</th>
                        <th className="py-2.5 px-5 text-right">Mean Cut (Winners)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
                      {cookStats.byClass.map((row) => (
                        <tr key={row.classCode} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-5 font-sans">
                            <span className="font-mono font-semibold text-[#0F172A] mr-2">
                              {row.classCode}
                            </span>
                            <span className="text-[#475569]">{row.label}</span>
                          </td>
                          <td className="py-3 px-3 text-right text-[#0F172A]">
                            {formatNumber(row.totalCases)}
                          </td>
                          <td className="py-3 px-3 text-right text-[#16A34A]">
                            {formatNumber(row.decreaseCount)}
                          </td>
                          <td className="py-3 px-3 text-right text-[#64748B]">
                            {formatNumber(row.noChangeCount)}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-[#2563EB]">
                            {row.winRatePct.toFixed(1)}%
                          </td>
                          <td className="py-3 px-5 text-right font-semibold text-[#16A34A]">
                            -{row.meanGrantedReductionPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : (
        /* NYC & Texas: Honest Zero-Start Outcome Ledger (No Invented Public Stats) */
        <div className="space-y-6">
          <section className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Public Board Feed Cases</p>
                <span className="font-mono text-[10px] text-[#64748B]">NOT CONNECTED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">0</p>
              <p className="mt-1 text-xs text-[#64748B]">{statute.boardName}</p>
            </div>

            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#64748B]">Your {selectedMarket} Decided Cases</p>
                <span className="font-mono text-[10px] text-[#475569]">USER-LOGGED</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                {activeUserStats.decidedCount}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {activeUserStats.winsCount} with granted reductions
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Your Realized Win Rate</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
                {activeUserStats.winRatePct !== null ? `${activeUserStats.winRatePct}%` : 'N/A'}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                {activeUserStats.decidedCount === 0
                  ? 'Log Decided cases in Appeal Pipeline'
                  : 'Computed from your closed appeals'}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-medium text-[#64748B]">Your Realized Tax Savings</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
                {formatCurrency(activeUserStats.totalTaxSaved)}/yr
              </p>
              <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
                {activeUserStats.avgReductionPct !== null
                  ? `-${activeUserStats.avgReductionPct}% avg reduction`
                  : '0 closed reductions yet'}
              </p>
            </div>
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              {selectedMarket} Outcome Telemetry Policy
            </h3>
            <p className="text-xs text-[#475569] leading-relaxed">
              {statute.publicOutcomeFeedNote}
            </p>
            <p className="text-xs text-[#475569] leading-relaxed">
              <strong className="text-[#0F172A]">Statutory Basis: </strong>
              {statute.assessmentRatioNote} Statutory cutoff:{' '}
              <span className="font-mono text-[#0F172A]">{statute.statutoryDeadlineLabel}</span>.
            </p>
            <div className="pt-2 border-t border-[#E2E8F0]">
              <p className="text-xs font-medium text-[#0F172A] mb-2">
                Recognized Statutory Filing Grounds ({selectedMarket})
              </p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#475569]">
                {statute.statutoryArguments.map((arg) => (
                  <li
                    key={arg}
                    className="px-3 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded"
                  >
                    {arg}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
