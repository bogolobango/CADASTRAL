import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Jurisdiction, PropertyAsset } from '../types';
import { JURISDICTION_BENCHMARKS } from '../data/benchmarkData';
import { formatCurrency, formatNumber } from '../lib/avmEngine';

interface OutcomeAnalyticsProps {
  properties: PropertyAsset[];
}

export function OutcomeAnalytics({ properties }: OutcomeAnalyticsProps) {
  const [selectedMarket, setSelectedMarket] = useState<Jurisdiction>('NYC');

  const benchmark = JURISDICTION_BENCHMARKS[selectedMarket];

  const crossMarketComparison = useMemo(() => {
    const markets: Jurisdiction[] = ['NYC', 'Cook County', 'Texas'];
    return markets.map((m) => {
      const b = JURISDICTION_BENCHMARKS[m];
      return {
        market: m,
        winRate: b.overallWinRatePct,
        medianReduction: b.medianReductionPct,
        avgDays: b.avgDaysToDecision,
        cases: b.totalTrackedCases,
      };
    });
  }, []);

  const portfolioRealizedStats = useMemo(() => {
    const decided = properties.filter((p) => p.appealStage === 'Decided');
    const totalReduction = decided.reduce((sum, p) => sum + p.realizedReduction, 0);
    const totalTaxSaved = decided.reduce(
      (sum, p) => sum + Math.round(p.realizedReduction * (p.effectiveTaxRate / 100)),
      0
    );
    return { count: decided.length, totalReduction, totalTaxSaved };
  }, [properties]);

  return (
    <div className="space-y-6">
      {/* Proprietary Outcome Moat Summary */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Tracked Appeal Decisions</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatNumber(
              JURISDICTION_BENCHMARKS.NYC.totalTrackedCases +
                JURISDICTION_BENCHMARKS['Cook County'].totalTrackedCases +
                JURISDICTION_BENCHMARKS.Texas.totalTrackedCases +
                portfolioRealizedStats.count
            )}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">NYC · Cook County · Texas ARBs</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">{selectedMarket} Win Rate</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {benchmark.overallWinRatePct}%
          </p>
          <p className="mt-1 text-xs text-[#64748B]">{benchmark.boardName}</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">{selectedMarket} Median Reduction</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
            {benchmark.medianReductionPct}%
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            Avg {benchmark.avgDaysToDecision} days to decision
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Your Portfolio Logged Outcomes</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatCurrency(portfolioRealizedStats.totalTaxSaved)}/yr
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {portfolioRealizedStats.count} closed ·{' '}
            {formatCurrency(portfolioRealizedStats.totalReduction, true)} cut
          </p>
        </div>
      </section>

      {/* Market Selector & Cross-Jurisdiction Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Winning Argument Performance ({selectedMarket})
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Historical board overturn rates (%) and median value reductions by filing thesis
              </p>
            </div>
            <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
              {(['NYC', 'Cook County', 'Texas'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMarket(m)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    selectedMarket === m
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height={250}>
              <BarChart
                data={benchmark.argumentPerformance}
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
                  dataKey="argument"
                  width={185}
                  tick={{ fill: '#0F172A', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  formatter={(value, name) => [
                    `${Number(value ?? 0)}%`,
                    name === 'winRatePct' ? 'Win Rate' : 'Median Reduction',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar dataKey="winRatePct" fill="#2563EB" radius={[0, 3, 3, 0]} barSize={16} />
                <Bar
                  dataKey="medianReductionPct"
                  fill="#16A34A"
                  radius={[0, 3, 3, 0]}
                  barSize={12}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-xs text-[#64748B] border-t border-[#E2E8F0] pt-3">
            <strong className="text-[#0F172A]">Statutory Context: </strong>
            {benchmark.assessmentRatioNote}
          </p>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Cross-Market Appeal Efficiency
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Win rate vs. median assessment reduction across anchor jurisdictions
            </p>

            <div className="mt-4 h-52">
              <ResponsiveContainer width="100%" height={205}>
                <BarChart data={crossMarketComparison} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis
                    dataKey="market"
                    tick={{ fill: '#475569', fontSize: 12 }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC' }}
                    formatter={(val, name) => [
                      `${Number(val ?? 0)}%`,
                      name === 'winRate' ? 'Win Rate' : 'Median Reduction',
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                  />
                  <Bar dataKey="winRate" fill="#0F172A" radius={[3, 3, 0, 0]} maxBarSize={32} />
                  <Bar
                    dataKey="medianReduction"
                    fill="#2563EB"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 text-xs">
            {crossMarketComparison.map((row) => (
              <div key={row.market} className="p-2.5 bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                <p className="font-semibold text-[#0F172A]">{row.market}</p>
                <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                  {row.avgDays}d decision
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Asset Class Matrix */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {selectedMarket} Outcome Matrix by Commercial Asset Class
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Statutory filing cutoff: {benchmark.statutoryDeadlineLabel}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                <th className="py-2.5 px-5">Asset Class</th>
                <th className="py-2.5 px-4 text-right">Historical Win Rate</th>
                <th className="py-2.5 px-4 text-right">Median Granted Reduction</th>
                <th className="py-2.5 px-5 text-right">Peer Roll Median YoY Growth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
              {benchmark.assetClassPerformance.map((row) => (
                <tr key={row.assetClass} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-5 font-sans font-semibold text-[#0F172A]">
                    {row.assetClass}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-[#16A34A]">
                    {row.winRatePct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-4 text-right text-[#2563EB] font-medium">
                    -{row.medianReductionPct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-5 text-right text-[#475569]">
                    +{row.peerMedianYoyPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
