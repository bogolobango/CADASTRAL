import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Jurisdiction } from '../types';
import { formatCurrency, simulatePostAcquisitionReassessment } from '../lib/avmEngine';

export function ReassessmentSimulator() {
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction>('Texas');
  const [purchasePrice, setPurchasePrice] = useState(65_000_000);
  const [currentAssessedValue, setCurrentAssessedValue] = useState(44_000_000);
  const [effectiveTaxRate, setEffectiveTaxRate] = useState(2.55);
  const [goingInCapRate, setGoingInCapRate] = useState(6.25);
  const [appealMitigationPct, setAppealMitigationPct] = useState(42);

  const handleMarketPreset = (next: Jurisdiction) => {
    setJurisdiction(next);
    if (next === 'NYC') {
      setEffectiveTaxRate(4.78);
      setAppealMitigationPct(35);
    } else if (next === 'Cook County') {
      setEffectiveTaxRate(5.05);
      setAppealMitigationPct(48);
    } else {
      setEffectiveTaxRate(2.55);
      setAppealMitigationPct(42);
    }
  };

  const sim = useMemo(() => {
    return simulatePostAcquisitionReassessment({
      jurisdiction,
      purchasePrice,
      currentAssessedValue,
      effectiveTaxRate,
      goingInCapRate,
      appealMitigationPct,
    });
  }, [
    jurisdiction,
    purchasePrice,
    currentAssessedValue,
    effectiveTaxRate,
    goingInCapRate,
    appealMitigationPct,
  ]);

  const taxChartData = [
    { label: 'Pre-Close Tax', tax: sim.currentAnnualTax, fill: '#94A3B8' },
    { label: 'Unmitigated Reset', tax: sim.unmitigatedAnnualTax, fill: '#DC2626' },
    { label: 'With Appeal Defense', tax: sim.mitigatedAnnualTax, fill: '#2563EB' },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Post-Acquisition Reassessment Risk Simulator
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Model Year-1 tax bill resets, going-in cap rate compression (bps), and appeal defense
              mitigation for CRE acquisitions and lender credit committees.
            </p>
          </div>
          <div className="inline-flex p-0.5 bg-[#F1F5F9] rounded-md gap-0.5 shrink-0">
            {(['NYC', 'Cook County', 'Texas'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleMarketPreset(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  jurisdiction === m
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Deal Underwriting Inputs */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-5">
          <h3 className="text-sm font-semibold text-[#0F172A]">Deal Underwriting Inputs</h3>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#475569] font-medium">Target Acquisition Price</span>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {formatCurrency(purchasePrice, true)}
              </span>
            </div>
            <input
              type="range"
              min={5_000_000}
              max={200_000_000}
              step={1_000_000}
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(Number(e.target.value))}
              className="w-full avm-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#475569] font-medium">Seller Current Roll Assessment</span>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {formatCurrency(currentAssessedValue, true)}
              </span>
            </div>
            <input
              type="range"
              min={3_000_000}
              max={Math.max(10_000_000, purchasePrice)}
              step={1_000_000}
              value={Math.min(currentAssessedValue, purchasePrice)}
              onChange={(e) => setCurrentAssessedValue(Number(e.target.value))}
              className="w-full avm-slider"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#475569] font-medium mb-1">
                Effective Tax Rate (%)
              </label>
              <input
                type="number"
                step="0.05"
                min={0.5}
                max={10}
                value={effectiveTaxRate}
                onChange={(e) => setEffectiveTaxRate(Number(e.target.value) || 2.5)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#475569] font-medium mb-1">
                Going-In Cap Rate (%)
              </label>
              <input
                type="number"
                step="0.05"
                min={3}
                max={12}
                value={goingInCapRate}
                onChange={(e) => setGoingInCapRate(Number(e.target.value) || 6.0)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#475569] font-medium">
                Modeled Appeal Defense Mitigation
              </span>
              <span className="font-mono font-semibold text-[#2563EB] tabular-nums">
                {appealMitigationPct}% of delta
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={75}
              step={1}
              value={appealMitigationPct}
              onChange={(e) => setAppealMitigationPct(Number(e.target.value))}
              className="w-full avm-slider"
            />
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] text-xs text-[#475569] leading-relaxed">
            <p className="font-semibold text-[#0F172A] mb-1">
              {jurisdiction} Statutory Reassessment Mechanism
            </p>
            <p>{sim.statutoryMechanism}</p>
          </div>
        </div>

        {/* Right: Risk Output & Tax Bill Comparison */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Unmitigated Year-1 Tax Shock</p>
              <p className="mt-2 font-mono text-xl font-semibold text-[#DC2626] tabular-nums">
                +{formatCurrency(sim.annualTaxShockUnmitigated)}/yr
              </p>
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{sim.riskTier}</p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Going-In Yield Compression</p>
              <p className="mt-2 font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
                -{sim.goingInCapDragBps} bps
              </p>
              <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
                Adj. Cap {(goingInCapRate - sim.goingInCapDragBps / 100).toFixed(2)}%
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#64748B]">Year-1 Defense Protection</p>
              <p className="mt-2 font-mono text-xl font-semibold text-[#16A34A] tabular-nums">
                {formatCurrency(sim.year1SavingsFromDefense)}/yr
              </p>
              <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
                Target Roll {formatCurrency(sim.mitigatedPostSaleAssessment, true)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Annual Property Tax Liability Trajectory
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pre-acquisition baseline vs. unmitigated sale-chase reset vs. equity/income appeal
              defense
            </p>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={taxChartData} margin={{ top: 10, right: 20, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#0F172A', fontSize: 12 }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `$${Math.round(v / 1000)}K`}
                    tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC' }}
                    formatter={(val) => [formatCurrency(Number(val ?? 0)), 'Annual Property Tax']}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                  />
                  <Bar dataKey="tax" radius={[4, 4, 0, 0]} maxBarSize={56}>
                    {taxChartData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
