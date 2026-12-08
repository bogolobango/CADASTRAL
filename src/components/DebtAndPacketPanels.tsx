import { useMemo, useState } from 'react';
import { Check, Copy, FileCheck2, Printer } from 'lucide-react';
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
import type {
  AppealStage,
  AvmCalculation,
  LeaseStructure,
  PropertyAsset,
} from '../types';
import { formatCurrency } from '../lib/avmEngine';
import {
  buildStatutoryFilingPacket,
  computeDebtAndLeaseImpact,
} from '../lib/enterpriseEngines';

interface DebtCovenantPanelProps {
  property: PropertyAsset;
  avm: AvmCalculation;
  initialAbsorptionPct?: number;
}

export function DebtCovenantPanel({
  property,
  avm,
  initialAbsorptionPct,
}: DebtCovenantPanelProps) {
  const [leaseStructure, setLeaseStructure] = useState<LeaseStructure>(
    property.assetClass === 'Industrial'
      ? 'Triple Net (NNN)'
      : property.assetClass === 'Multifamily'
        ? 'Gross / Full-Service'
        : 'Modified Gross (Base-Year Stop)'
  );
  const [landlordAbsorptionPct, setLandlordAbsorptionPct] = useState(
    initialAbsorptionPct ??
      (property.assetClass === 'Industrial'
        ? 25
        : property.assetClass === 'Multifamily'
          ? 100
          : 62)
  );
  const [loanBalance, setLoanBalance] = useState(Math.round(property.assessedValue * 0.62));
  const [interestRatePct, setInterestRatePct] = useState(6.15);
  const [amortizationYears, setAmortizationYears] = useState(30);
  const [refiMaxLtvPct, setRefiMaxLtvPct] = useState(65);
  const [refiMinDscr, setRefiMinDscr] = useState(1.25);

  const handleLeasePreset = (next: LeaseStructure) => {
    setLeaseStructure(next);
    if (next === 'Gross / Full-Service') setLandlordAbsorptionPct(100);
    else if (next === 'Modified Gross (Base-Year Stop)') setLandlordAbsorptionPct(60);
    else setLandlordAbsorptionPct(20);
  };

  const impact = useMemo(() => {
    return computeDebtAndLeaseImpact(property, avm, {
      leaseStructure,
      landlordAbsorptionPct,
      loanBalance,
      interestRatePct,
      amortizationYears,
      refiMaxLtvPct,
      refiMinDscr,
      refiCapRatePct: property.marketCapRate,
    });
  }, [
    property,
    avm,
    leaseStructure,
    landlordAbsorptionPct,
    loanBalance,
    interestRatePct,
    amortizationYears,
    refiMaxLtvPct,
    refiMinDscr,
  ]);

  const splitChartData = [
    {
      name: 'Landlord Retained NOI',
      amount: impact.landlordRetainedTaxSavings,
      fill: '#16A34A',
    },
    {
      name: 'Tenant NNN Relief',
      amount: impact.tenantPassThroughSavings,
      fill: '#2563EB',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Landlord-Retained Tax Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatCurrency(impact.landlordRetainedTaxSavings)}/yr
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {landlordAbsorptionPct}% landlord-absorbed ·{' '}
            {formatCurrency(impact.tenantPassThroughSavings)} tenant NNN relief
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">DSCR Covenant Impact</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {impact.preAppealDscr.toFixed(2)}x → {impact.postAppealDscr.toFixed(2)}x
          </p>
          <p className="mt-1 text-xs font-medium text-[#16A34A] font-mono tabular-nums">
            +{impact.dscrLift.toFixed(2)}x coverage expansion
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Debt Yield Expansion</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {impact.preAppealDebtYieldPct.toFixed(2)}% → {impact.postAppealDebtYieldPct.toFixed(2)}%
          </p>
          <p className="mt-1 text-xs font-medium text-[#2563EB] font-mono tabular-nums">
            +{impact.debtYieldLiftBps} bps lender debt yield
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Refinance Proceeds Unlocked</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
            +{formatCurrency(impact.refiProceedsUnlocked, true)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
            Landlord equity lift +{formatCurrency(impact.capitalizedLandlordValueLift, true)}
          </p>
        </div>
      </div>

      {/* Controls + Chart Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Lease Pass-Through & Senior Debt Parameters
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Model exact landlord NOI retention and debt-sizing impact for lender committees
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1.5">
              Lease Reimbursement Structure
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {(
                [
                  'Gross / Full-Service',
                  'Modified Gross (Base-Year Stop)',
                  'Triple Net (NNN)',
                ] as const
              ).map((ls) => (
                <button
                  key={ls}
                  type="button"
                  onClick={() => handleLeasePreset(ls)}
                  className={`px-2.5 py-2 text-xs font-medium rounded border text-center transition-colors ${
                    leaseStructure === ls
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {ls.split(' (')[0]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#475569] font-medium">
                Landlord-Absorbed Share (Vacancy + Base Stops)
              </span>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {landlordAbsorptionPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={landlordAbsorptionPct}
              onChange={(e) => setLandlordAbsorptionPct(Number(e.target.value))}
              className="w-full avm-slider"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#475569] font-medium">Senior Mortgage Balance</span>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {formatCurrency(loanBalance, true)}
              </span>
            </div>
            <input
              type="range"
              min={Math.round(property.assessedValue * 0.25)}
              max={Math.round(property.assessedValue * 0.85)}
              step={500_000}
              value={loanBalance}
              onChange={(e) => setLoanBalance(Number(e.target.value))}
              className="w-full avm-slider"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#64748B] mb-1">Coupon (%)</label>
              <input
                type="number"
                step="0.05"
                value={interestRatePct}
                onChange={(e) => setInterestRatePct(Number(e.target.value) || 6.0)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#64748B] mb-1">Amort (Yrs)</label>
              <input
                type="number"
                value={amortizationYears}
                onChange={(e) => setAmortizationYears(Number(e.target.value) || 30)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#64748B] mb-1">Refi LTV (%)</label>
              <input
                type="number"
                value={refiMaxLtvPct}
                onChange={(e) => setRefiMaxLtvPct(Number(e.target.value) || 65)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#64748B] mb-1">Min DSCR</label>
              <input
                type="number"
                step="0.05"
                value={refiMinDscr}
                onChange={(e) => setRefiMinDscr(Number(e.target.value) || 1.25)}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Annual Tax Recovery Allocation (Landlord vs. Tenant NNN)
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Gross annual tax savings of{' '}
              <span className="font-mono font-medium text-[#0F172A]">
                {formatCurrency(avm.grossAnnualTaxSavings)}
              </span>{' '}
              split by lease recovery structure
            </p>
          </div>

          <div className="h-52">
            <ResponsiveContainer width="100%" height={205}>
              <BarChart data={splitChartData} margin={{ top: 8, right: 20, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#0F172A', fontSize: 12 }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${Math.round(v / 1000)}K`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  formatter={(val) => [formatCurrency(Number(val ?? 0)), 'Annual Tax Benefit']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={64}>
                  {splitChartData.map((d, i) => (
                    <Cell key={i} fill={d.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-[#E2E8F0] text-xs text-[#475569] leading-relaxed">
            <strong className="text-[#0F172A]">Strategic CFO Takeaway: </strong>
            Even on NNN leases where tenants receive{' '}
            <span className="font-mono text-[#2563EB] font-medium">
              {formatCurrency(impact.tenantPassThroughSavings)}/yr
            </span>{' '}
            in pass-through relief, lower gross occupancy costs improve renewal retention and
            protect net effective rents while directly boosting landlord DSCR by{' '}
            <span className="font-mono text-[#16A34A] font-medium">
              +{impact.dscrLift.toFixed(2)}x
            </span>
            .
          </div>
        </div>
      </div>
    </div>
  );
}

interface StatutoryFilingPanelProps {
  property: PropertyAsset;
  avm: AvmCalculation;
  onAdvanceToCounsel?: (stage: AppealStage) => Promise<void>;
}

export function StatutoryFilingPanel({
  property,
  avm,
  onAdvanceToCounsel,
}: StatutoryFilingPanelProps) {
  const packet = useMemo(() => buildStatutoryFilingPacket(property, avm), [property, avm]);
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [handingOff, setHandingOff] = useState(false);

  const toggleItem = (idx: number) => {
    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(packet.markdownExport);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCounselHandoff = async () => {
    if (!onAdvanceToCounsel) return;
    setHandingOff(true);
    try {
      await onAdvanceToCounsel('Attorney Review');
    } finally {
      setHandingOff(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Official Pre-Filled Filing Schedule */}
      <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono font-semibold text-[#2563EB]">{packet.formCode}</p>
            <h2 className="text-base font-semibold text-[#0F172A] mt-0.5">{packet.formTitle}</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {packet.filingAuthority} · Statutory Cutoff{' '}
              <span className="font-mono tabular-nums">{packet.statutoryDeadline}</span>
            </p>
          </div>
          <div className="no-print flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Packet' : 'Copy Packet'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-md whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Filing PDF</span>
            </button>
          </div>
        </div>

        {packet.readinessWarning && (
          <div className="mx-5 mt-4 p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded text-xs text-[#92400E]">
            <strong>Filing Gate Notice: </strong>
            {packet.readinessWarning}
          </div>
        )}

        <div className="divide-y divide-[#E2E8F0]">
          {packet.fields.map((field, idx) => (
            <div
              key={idx}
              className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="text-[#64748B] font-medium">{field.label}</span>
                <span className="text-[10px] font-mono text-[#94A3B8]">[{field.provenance}]</span>
              </div>
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums sm:text-right">
                {field.value}
              </span>
            </div>
          ))}
        </div>

        <div className="p-5 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2">
          <p className="text-xs font-semibold text-[#0F172A]">
            Verified Statutory Valuation & Grounds Statement
          </p>
          <p className="text-xs text-[#334155] leading-relaxed">{packet.affidavitText}</p>
          <p className="text-[11px] text-[#64748B] pt-1">{packet.filingFeeNote}</p>
        </div>
      </div>

      {/* Counsel Handoff & Readiness Checklist */}
      <div className="no-print lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">Counsel Review & Filing Handoff</h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Assigned Counsel: <strong className="text-[#0F172A]">{property.assignedCounsel}</strong>
          </p>
        </div>

        <div className="space-y-2.5">
          {packet.checklist.map((item, idx) => (
            <label
              key={idx}
              className="flex items-start gap-2.5 text-xs text-[#334155] cursor-pointer leading-relaxed"
            >
              <input
                type="checkbox"
                checked={Boolean(checkedItems[idx])}
                onChange={() => toggleItem(idx)}
                className="mt-0.5 rounded border-[#CBD5E1]"
              />
              <span className={checkedItems[idx] ? 'line-through text-[#94A3B8]' : ''}>
                {item}
              </span>
            </label>
          ))}
        </div>

        {onAdvanceToCounsel && property.appealStage !== 'Decided' && (
          <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
            <p className="text-[11px] text-[#64748B]">
              Current stage: <strong className="text-[#0F172A]">{property.appealStage}</strong>
            </p>
            <button
              type="button"
              disabled={handingOff || !packet.isReadyToFile || property.appealStage === 'Attorney Review'}
              onClick={handleCounselHandoff}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>
                {!packet.isReadyToFile
                  ? 'Blocked — Complete NOI or Hold Status'
                  : property.appealStage === 'Attorney Review'
                    ? 'Queued for Attorney Review'
                    : handingOff
                      ? 'Updating Pipeline...'
                      : 'Send Packet to Attorney Review'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
