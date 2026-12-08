import { useMemo, useState } from 'react';
import { ArrowRight, Check, Lock } from 'lucide-react';
import type { AppealStage, PropertyAsset } from '../types';
import { computePropertyAvm, formatCurrency } from '../lib/avmEngine';

interface AppealPipelineProps {
  properties: PropertyAsset[];
  onUpdatePipeline: (
    propertyId: string,
    updates: {
      appealStage: AppealStage;
      assignedCounsel: string;
      contingencyFeePct: number;
      evidenceFee: number;
      filingDeadline: string;
      primaryArgument: string;
      realizedReduction: number;
    }
  ) => Promise<void>;
  onOpenAvm: (propertyId: string) => void;
}

const STAGES: AppealStage[] = [
  'Scan',
  'Evidence Ready',
  'Attorney Review',
  'Filed',
  'Decided',
];

export function AppealPipeline({
  properties,
  onUpdatePipeline,
  onOpenAvm,
}: AppealPipelineProps) {
  const [stageFilter, setStageFilter] = useState<'All' | AppealStage>('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftStage, setDraftStage] = useState<AppealStage>('Scan');
  const [draftCounsel, setDraftCounsel] = useState('');
  const [draftContingency, setDraftContingency] = useState(30);
  const [draftEvidenceFee, setDraftEvidenceFee] = useState(750);
  const [draftRealized, setDraftRealized] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return properties.map((p) => ({
      property: p,
      avm: computePropertyAvm(p),
    }));
  }, [properties]);

  const stageCounts = useMemo(() => {
    const map: Record<AppealStage, { count: number; savings: number }> = {
      Scan: { count: 0, savings: 0 },
      'Evidence Ready': { count: 0, savings: 0 },
      'Attorney Review': { count: 0, savings: 0 },
      Filed: { count: 0, savings: 0 },
      Decided: { count: 0, savings: 0 },
    };
    for (const item of enriched) {
      map[item.property.appealStage].count += 1;
      const savings =
        item.property.appealStage === 'Decided' && item.property.realizedReduction > 0
          ? Math.round(item.property.realizedReduction * (item.property.effectiveTaxRate / 100))
          : item.avm.grossAnnualTaxSavings;
      map[item.property.appealStage].savings += savings;
    }
    return map;
  }, [enriched]);

  const economics = useMemo(() => {
    let projectedGross = 0;
    let projectedFee = 0;
    let realizedTaxSavings = 0;
    let creditedDeposits = 0;
    let balanceDueAfterDeposit = 0;

    for (const { property, avm } of enriched) {
      if (property.appealStage === 'Decided') {
        const realTax = Math.round(property.realizedReduction * (property.effectiveTaxRate / 100));
        realizedTaxSavings += realTax;
      } else {
        projectedGross += avm.grossAnnualTaxSavings;
        projectedFee += avm.contingencyFeeAmount;
        creditedDeposits += avm.depositCredited;
        balanceDueAfterDeposit += avm.balanceDueAfterDeposit;
      }
    }
    return {
      projectedGross,
      projectedFee,
      projectedNetCfo: Math.max(0, projectedGross - projectedFee),
      realizedTaxSavings,
      creditedDeposits,
      balanceDueAfterDeposit,
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    if (stageFilter === 'All') return enriched;
    return enriched.filter((e) => e.property.appealStage === stageFilter);
  }, [enriched, stageFilter]);

  const startEdit = (prop: PropertyAsset, indicatedReduction: number) => {
    setEditingId(prop.id);
    setDraftStage(prop.appealStage);
    setDraftCounsel(prop.assignedCounsel);
    setDraftContingency(prop.contingencyFeePct);
    setDraftEvidenceFee(prop.evidenceFee);
    setDraftRealized(
      prop.realizedReduction > 0 ? prop.realizedReduction : indicatedReduction
    );
  };

  const commitEdit = async (prop: PropertyAsset) => {
    setSavingId(prop.id);
    try {
      await onUpdatePipeline(prop.id, {
        appealStage: draftStage,
        assignedCounsel: draftCounsel,
        contingencyFeePct: draftContingency,
        evidenceFee: draftEvidenceFee,
        filingDeadline: prop.filingDeadline,
        primaryArgument: prop.primaryArgument,
        realizedReduction: draftStage === 'Decided' ? draftRealized : 0,
      });
      setEditingId(null);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Fee Economics & Pipeline Summary */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Active Pipeline Gross Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatCurrency(economics.projectedGross)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Open tax certiorari cases</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Net CFO Year-1 Recovery</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatCurrency(economics.projectedNetCfo)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">After contingency fee split</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Modeled Contingency Fees</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#2563EB] tabular-nums">
            {formatCurrency(economics.projectedFee)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            Credited {formatCurrency(economics.creditedDeposits)} · Balance{' '}
            {formatCurrency(economics.balanceDueAfterDeposit)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B]">Realized Annual Tax Savings</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatCurrency(economics.realizedTaxSavings)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">Closed board reductions logged</p>
        </div>
      </section>

      {/* Stage Distribution Funnel */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Appeal Workflow Stages</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Click any stage to filter the filing ledger below
            </p>
          </div>
          {stageFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setStageFilter('All')}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              Show all stages
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {STAGES.map((stage) => {
            const active = stageFilter === stage;
            const info = stageCounts[stage];
            return (
              <button
                key={stage}
                type="button"
                onClick={() => setStageFilter(active ? 'All' : stage)}
                className={`p-3.5 text-left rounded-md border transition-colors ${
                  active
                    ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A]">{stage}</span>
                  <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                    {info.count}
                  </span>
                </div>
                <p className="mt-2 font-mono text-xs text-[#475569] tabular-nums">
                  {formatCurrency(info.savings)}/yr
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filing & Counsel Management Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Certiorari Filing & Contingency Economics Ledger
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Update appeal stages, assign local counsel, adjust contingency splits, or record final
            board reductions. Decided cases lock automatically for audit integrity.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                <th className="py-2.5 px-4">Property & Market</th>
                <th className="py-2.5 px-3">Stage</th>
                <th className="py-2.5 px-3">Assigned Counsel</th>
                <th className="py-2.5 px-3 text-right">Fee Structure</th>
                <th className="py-2.5 px-3 text-right">Target / Realized Cut</th>
                <th className="py-2.5 px-3 text-right">Net CFO Recovery</th>
                <th className="py-2.5 px-4 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map(({ property, avm }) => {
                const isEditing = editingId === property.id;
                const isLocked = property.appealStage === 'Decided';
                const realizedTax = Math.round(
                  property.realizedReduction * (property.effectiveTaxRate / 100)
                );

                return (
                  <tr key={property.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenAvm(property.id)}
                        className="font-semibold text-[#0F172A] hover:text-[#2563EB] text-left block"
                      >
                        {property.name}
                      </button>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        {property.jurisdiction} · Due{' '}
                        <span className="font-mono tabular-nums">{property.filingDeadline}</span>
                      </p>
                    </td>

                    <td className="py-3 px-3">
                      {isEditing ? (
                        <select
                          value={draftStage}
                          onChange={(e) => setDraftStage(e.target.value as AppealStage)}
                          className="px-2 py-1 text-xs border border-[#2563EB] rounded bg-white"
                        >
                          {STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`font-medium ${
                            isLocked
                              ? 'text-[#16A34A]'
                              : property.appealStage === 'Filed'
                                ? 'text-[#2563EB]'
                                : 'text-[#0F172A]'
                          }`}
                        >
                          {property.appealStage}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-[#475569]">
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftCounsel}
                          onChange={(e) => setDraftCounsel(e.target.value)}
                          className="px-2 py-1 text-xs border border-[#CBD5E1] rounded w-44"
                        />
                      ) : (
                        property.assignedCounsel
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#475569]">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={50}
                            value={draftContingency}
                            onChange={(e) => setDraftContingency(Number(e.target.value))}
                            className="w-14 px-1.5 py-1 text-xs text-right border border-[#CBD5E1] rounded"
                          />
                          <span>%</span>
                        </div>
                      ) : (
                        <>
                          <p>
                            {property.contingencyFeePct}% ({formatCurrency(avm.contingencyFeeAmount)})
                          </p>
                          <p className="text-[11px] text-[#64748B]">
                            Dep ${property.evidenceFee} · Cred {formatCurrency(avm.depositCredited)} ·
                            Bal {formatCurrency(avm.balanceDueAfterDeposit)}
                          </p>
                        </>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {isEditing && draftStage === 'Decided' ? (
                        <div>
                          <input
                            type="number"
                            value={draftRealized}
                            onChange={(e) => setDraftRealized(Number(e.target.value))}
                            className="w-28 px-2 py-1 text-xs text-right border border-[#2563EB] rounded"
                          />
                          <p className="text-[10px] text-[#64748B] mt-0.5">Granted Cut ($)</p>
                        </div>
                      ) : isLocked ? (
                        <>
                          <p className="font-semibold text-[#16A34A]">
                            -{formatCurrency(property.realizedReduction, true)}
                          </p>
                          <p className="text-[11px] text-[#64748B]">Board granted</p>
                        </>
                      ) : avm.valuationMode === 'screening_only' ? (
                        <>
                          <p className="text-[#D97706] font-sans font-medium">Screening Only</p>
                          <p className="text-[11px] text-[#64748B] font-sans">Enter NOI in AVM</p>
                        </>
                      ) : avm.recommendation === 'Hold' ? (
                        <>
                          <p className="text-[#64748B]">$0</p>
                          <p className="text-[11px] text-[#64748B] font-sans">Hold (Fairly assessed)</p>
                        </>
                      ) : (
                        <>
                          <p className="text-[#0F172A]">
                            -{formatCurrency(avm.indicatedReduction, true)}
                          </p>
                          <p className="text-[11px] text-[#64748B]">AVM target</p>
                        </>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#16A34A]">
                      {isLocked ? (
                        formatCurrency(
                          Math.round(realizedTax * (1 - property.contingencyFeePct / 100))
                        )
                      ) : avm.valuationMode === 'screening_only' ? (
                        <span className="text-[#94A3B8]">—</span>
                      ) : (
                        <>
                          <p className={avm.netCfoSavings > 0 ? 'text-[#16A34A]' : 'text-[#64748B]'}>
                            {formatCurrency(avm.netCfoSavings)}
                          </p>
                          {property.jurisdiction === 'NYC' && avm.netCfoSavings > 0 && (
                            <p className="text-[10px] font-sans font-normal text-[#64748B]">
                              once phased in
                            </p>
                          )}
                        </>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                          <Lock className="w-3 h-3" />
                          <span>Locked</span>
                        </span>
                      ) : isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingId === property.id}
                            onClick={() => commitEdit(property)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#16A34A] hover:bg-[#15803D] rounded whitespace-nowrap"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2 py-1 text-xs text-[#64748B] hover:text-[#0F172A]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(property, avm.indicatedReduction)}
                            className="px-2.5 py-1 text-xs font-medium text-[#0F172A] border border-[#E2E8F0] hover:bg-white rounded whitespace-nowrap"
                          >
                            Update Stage
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAvm(property.id)}
                            title="Open AVM Workbench"
                            className="p-1 text-[#2563EB] hover:bg-[#EFF6FF] rounded"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
