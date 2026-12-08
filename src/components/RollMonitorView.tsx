import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Jurisdiction, PropertyAsset } from '../types';
import { computePropertyAvm, daysUntilDeadline, formatCurrency } from '../lib/avmEngine';
import { buildMultiYearAccrualForecast } from '../lib/enterpriseEngines';

interface RollMonitorViewProps {
  properties: PropertyAsset[];
  onOpenAvm: (propertyId: string) => void;
}

const MARKET_WINDOWS: {
  jurisdiction: Jurisdiction;
  rollEvent: string;
  windowLabel: string;
  phaseMechanic: string;
}[] = [
  {
    jurisdiction: 'NYC',
    rollEvent: 'Tentative Assessment Roll Release (DOF)',
    windowLabel: 'Mid-January → March 1 Cutoff',
    phaseMechanic: '5-year Class 4 transitional phase-in cushions Year 1 while compounding Years 2–5.',
  },
  {
    jurisdiction: 'Cook County',
    rollEvent: 'Rolling Township Board of Review Windows',
    windowLabel: '30-Day Open Filing Window by Township',
    phaseMechanic: 'Triennial reassessment lock-in preserves BOR reductions across 3 tax years.',
  },
  {
    jurisdiction: 'Texas',
    rollEvent: 'Spring Notice of Appraised Value (DCAD/HCAD/TCAD)',
    windowLabel: 'April Notices → May 15 ARB Protest Cutoff',
    phaseMechanic: 'Annual 100% market roll requires yearly §42.26(a)(3) equity renewal.',
  },
];

export function RollMonitorView({ properties, onOpenAvm }: RollMonitorViewProps) {
  const [marketFilter, setMarketFilter] = useState<'All' | Jurisdiction>('All');
  const [scanning, setScanning] = useState(false);
  const [lastScannedAt, setLastScannedAt] = useState<string>(new Date().toLocaleTimeString());

  const avmMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computePropertyAvm>>();
    for (const p of properties) {
      map.set(p.id, computePropertyAvm(p));
    }
    return map;
  }, [properties]);

  const forecast = useMemo(
    () => buildMultiYearAccrualForecast(properties, avmMap, marketFilter),
    [properties, avmMap, marketFilter]
  );

  const alerts = useMemo(() => {
    return properties
      .filter((p) => (marketFilter === 'All' ? true : p.jurisdiction === marketFilter))
      .map((p) => {
        const avm = avmMap.get(p.id)!;
        const daysLeft = daysUntilDeadline(p.filingDeadline);
        let severity: 'Critical' | 'Watch' | 'Screening' | 'Nominal' = 'Nominal';
        if (avm.valuationMode === 'screening_only') {
          severity =
            avm.yoyAssessmentJumpPct !== null && avm.yoyAssessmentJumpPct >= 8
              ? 'Critical'
              : 'Screening';
        } else if (
          p.appealStage !== 'Decided' &&
          ((avm.overAssessmentPct !== null && avm.overAssessmentPct >= 10) ||
            (avm.yoyAssessmentJumpPct !== null && avm.yoyAssessmentJumpPct >= 8))
        ) {
          severity = 'Critical';
        } else if (
          p.appealStage !== 'Decided' &&
          avm.overAssessmentPct !== null &&
          avm.overAssessmentPct >= 5
        ) {
          severity = 'Watch';
        }
        return { property: p, avm, daysLeft, severity };
      })
      .sort((a, b) => b.avm.grossAnnualTaxSavings - a.avm.grossAnnualTaxSavings);
  }, [properties, avmMap, marketFilter]);

  const totals5Yr = useMemo(() => {
    const last = forecast[forecast.length - 1];
    const yr1 = forecast[0];
    return {
      cumulative5YrSavings: last?.cumulativeSavings ?? 0,
      yr1QuarterlyAccrual: yr1?.quarterlyAccrual ?? 0,
      yr1Savings: yr1?.annualSavings ?? 0,
      criticalCount: alerts.filter((a) => a.severity === 'Critical').length,
    };
  }, [forecast, alerts]);

  const handleRunRollCheck = () => {
    setScanning(true);
    setTimeout(() => {
      setLastScannedAt(new Date().toLocaleTimeString());
      setScanning(false);
    }, 450);
  };

  return (
    <div className="space-y-6">
      {/* Header & Market Filter */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Automated Roll-Drop Monitor & 5-Year Tax Accrual Engine
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tracks observed YoY roll jumps (&ge;8%) and verified over-assessment (&ge;10%), plus
            estimated 5-year GAAP tax accruals (excludes screening-only parcels without NOI).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5">
            {(['All', 'NYC', 'Cook County', 'Texas'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMarketFilter(m)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  marketFilter === m
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={scanning}
            onClick={handleRunRollCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-md whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning Rolls...' : 'Run 48h Variance Scan'}</span>
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Critical Roll Variance Alerts</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#DC2626] tabular-nums">
            {totals5Yr.criticalCount}
          </p>
          <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
            Last scan {lastScannedAt}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Year-1 Appealed Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatCurrency(totals5Yr.yr1Savings)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Immediate cash flow reduction</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">5-Year Cumulative Tax Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
            {formatCurrency(totals5Yr.cumulative5YrSavings, true)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Includes NYC transitional phase-in</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Recommended Q1 GAAP Tax Accrual</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatCurrency(totals5Yr.yr1QuarterlyAccrual)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Quarterly reserve post-appeal</p>
        </div>
      </section>

      {/* 5-Year Tax Trajectory & Market Watch Calendar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                5-Year Tax Expense Trajectory: Unappealed vs. Active Defense
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Projected annual property tax burden across 2027–2031 budget cycles
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#64748B] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DC2626]" />
                Baseline Roll
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                Appealed Forecast
              </span>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={forecast} margin={{ top: 8, right: 16, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="yearLabel"
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${(v / 1_000_000).toFixed(1)}M`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  formatter={(val, name) => [
                    formatCurrency(Number(val ?? 0)),
                    name === 'baselineTax' ? 'Baseline Unappealed Tax' : 'Appealed Forecast Tax',
                  ]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="baselineTax"
                  stroke="#DC2626"
                  strokeWidth={2}
                  fill="#FEE2E2"
                  fillOpacity={0.35}
                />
                <Area
                  type="monotone"
                  dataKey="appealedTax"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="#DBEAFE"
                  fillOpacity={0.55}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Jurisdiction Roll-Drop Watch Windows
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Monitored municipal calendars and multi-year assessment phase-in rules
            </p>
            <div className="mt-4 divide-y divide-[#E2E8F0]">
              {MARKET_WINDOWS.map((mw) => (
                <div key={mw.jurisdiction} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">{mw.jurisdiction}</span>
                    <span className="font-mono text-[11px] text-[#2563EB]">{mw.windowLabel}</span>
                  </div>
                  <p className="text-xs text-[#475569] mt-0.5">{mw.rollEvent}</p>
                  <p className="text-[11px] text-[#64748B] mt-1 leading-snug">{mw.phaseMechanic}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Year GAAP Tax Accrual Schedule */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Multi-Year Budget &amp; Quarterly GAAP Tax Accrual Schedule (Estimated Forecast)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                <th className="py-2.5 px-5">Tax Year</th>
                <th className="py-2.5 px-3 text-right">Baseline Tax</th>
                <th className="py-2.5 px-3 text-right">Appealed Forecast</th>
                <th className="py-2.5 px-3 text-right">Annual Savings</th>
                <th className="py-2.5 px-3 text-right">Cumulative Savings</th>
                <th className="py-2.5 px-3 text-right">Quarterly GAAP Accrual</th>
                <th className="py-2.5 px-5">Phase-In / Reassessment Cycle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] font-mono tabular-nums">
              {forecast.map((row) => (
                <tr key={row.yearLabel} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-5 font-semibold text-[#0F172A]">{row.yearLabel}</td>
                  <td className="py-2.5 px-3 text-right text-[#475569]">
                    {formatCurrency(row.baselineTax)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#0F172A] font-medium">
                    {formatCurrency(row.appealedTax)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#16A34A] font-semibold">
                    {formatCurrency(row.annualSavings)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#2563EB] font-semibold">
                    {formatCurrency(row.cumulativeSavings)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-[#0F172A]">
                    {formatCurrency(row.quarterlyAccrual)}
                  </td>
                  <td className="py-2.5 px-5 font-sans text-[#64748B]">{row.phaseInNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Variance Alert Feed */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Portfolio Roll-Drop Variance Alerts
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Flags assets with observed YoY roll jumps &ge;8% or verified AVM over-assessment &ge;10%
            </p>
          </div>
          <BellRing className="w-4 h-4 text-[#64748B]" />
        </div>

        <div className="divide-y divide-[#E2E8F0]">
          {alerts.map(({ property, avm, daysLeft, severity }) => (
            <div
              key={property.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC]"
            >
              <div className="flex items-start gap-3 min-w-0">
                {severity === 'Critical' ? (
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A]">
                    {property.name}{' '}
                    <span className="font-normal text-[#64748B]">
                      · {property.jurisdiction} · {property.appealStage}
                    </span>
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">
                    {avm.yoyAssessmentJumpPct !== null ? (
                      <>
                        Observed roll YoY:{' '}
                        <span
                          className={`font-mono font-medium ${
                            avm.yoyAssessmentJumpPct >= 8 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                          }`}
                        >
                          {avm.yoyAssessmentJumpPct >= 0 ? '+' : ''}
                          {avm.yoyAssessmentJumpPct}%
                        </span>
                      </>
                    ) : (
                      <span className="text-[#64748B]">Prior year roll missing</span>
                    )}{' '}
                    ·{' '}
                    {avm.overAssessmentPct !== null ? (
                      <span>
                        AVM spread:{' '}
                        <span
                          className={`font-mono font-semibold ${
                            avm.overAssessmentPct >= 10
                              ? 'text-[#DC2626]'
                              : avm.overAssessmentPct <= 0
                                ? 'text-[#16A34A]'
                                : 'text-[#475569]'
                          }`}
                        >
                          {avm.overAssessmentPct >= 0 ? '+' : ''}
                          {avm.overAssessmentPct.toFixed(1)}%
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#D97706] font-medium">
                        Screening Only (enter T12 NOI)
                      </span>
                    )}{' '}
                    · Cutoff in{' '}
                    <span className="font-mono tabular-nums">
                      {daysLeft > 0 ? `${daysLeft}d` : 'Closed'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right font-mono tabular-nums">
                  <p
                    className={`text-xs font-semibold ${
                      avm.valuationMode === 'screening_only'
                        ? 'text-[#D97706]'
                        : avm.grossAnnualTaxSavings > 0
                          ? 'text-[#16A34A]'
                          : 'text-[#64748B]'
                    }`}
                  >
                    {avm.valuationMode === 'screening_only'
                      ? 'Needs NOI'
                      : `${formatCurrency(avm.grossAnnualTaxSavings)}/yr`}
                  </p>
                  <p className="text-[11px] text-[#64748B]">{severity} priority</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAvm(property.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:bg-[#EFF6FF] rounded transition-colors whitespace-nowrap"
                >
                  <span>Inspect</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
