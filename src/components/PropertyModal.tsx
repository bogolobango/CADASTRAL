import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import type { AssetClass, Jurisdiction, PropertyAsset } from '../types';
import { NYC_CLASS_TAX_RATES } from '../lib/avmEngine';

interface PropertyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddProperties: (properties: PropertyAsset[]) => Promise<void>;
  ownerId: string;
}

const DEFAULT_DEADLINE: Record<Jurisdiction, string> = {
  NYC: '2027-03-01',
  'Cook County': '2027-02-26',
  Texas: '2027-05-15',
};

const DEFAULT_COUNSEL: Record<Jurisdiction, string> = {
  NYC: 'Marcus & Co. Certiorari LLP',
  'Cook County': 'Kessler & Vance Property Tax',
  Texas: 'Lone Star Valuation Counsel',
};

const DEFAULT_ARGUMENT: Record<Jurisdiction, string> = {
  NYC: 'Income Capitalization (TC201 / RPIE Actuals)',
  'Cook County': 'Overvaluation (Income Capitalization + Vacancy Affidavit)',
  Texas: '§42.26(a)(3) Unequal Appraisal (Equity Median)',
};

const SAMPLE_CSV = `name,address,parcelId,jurisdiction,submarket,assetClass,grossSqFt,yearBuilt,assessedValue,priorAssessedValue,effectiveTaxRate,noi,marketCapRate,vacancyRate,expenseRatio
Midtown East Plaza,485 Lexington Ave New York NY,1-01301-0023,NYC,Manhattan · Grand Central,Office,185000,1974,64200000,56400000,4.78,6150000,7.25,18.0,43.5
O'Hare Freight Terminal,2410 Touhy Ave Elk Grove Village IL,08-27-401-019-0000,Cook County,Elk Grove Township · O'Hare,Industrial,242000,2008,29800000,24900000,4.95,3120000,6.8,11.0,27.0`;

export function PropertyModal({
  isOpen,
  onClose,
  onAddProperties,
  ownerId,
}: PropertyModalProps) {
  const [mode, setMode] = useState<'single' | 'csv'>('single');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Single property fields (Roll Full Market Value + Pre-Tax NOI)
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [parcelId, setParcelId] = useState('');
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction>('NYC');
  const [submarket, setSubmarket] = useState('Manhattan · Midtown South');
  const [assetClass, setAssetClass] = useState<AssetClass>('Office');
  const [grossSqFt, setGrossSqFt] = useState('125000');
  const [yearBuilt, setYearBuilt] = useState('1986');
  const [assessedValue, setAssessedValue] = useState('42000000');
  const [priorAssessedValue, setPriorAssessedValue] = useState('');
  const [effectiveTaxRate, setEffectiveTaxRate] = useState('4.78');
  const [noi, setNoi] = useState('');
  const [marketCapRate, setMarketCapRate] = useState('7.25');
  const [vacancyRate, setVacancyRate] = useState('');
  const [expenseRatio, setExpenseRatio] = useState('');

  // CSV ingestion text
  const [csvText, setCsvText] = useState(SAMPLE_CSV);

  if (!isOpen) return null;

  const handleJurisdictionChange = (next: Jurisdiction) => {
    setJurisdiction(next);
    if (next === 'NYC') {
      setSubmarket('Manhattan · Midtown South');
      setEffectiveTaxRate('4.78');
    } else if (next === 'Cook County') {
      setSubmarket('West Township · Fulton Market');
      setEffectiveTaxRate('5.05');
    } else {
      setSubmarket('Dallas County · Uptown');
      setEffectiveTaxRate('2.52');
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !address.trim() || !parcelId.trim()) {
      setError('Property name, street address, and parcel ID are required.');
      return;
    }

    const sf = grossSqFt.trim() ? Number(grossSqFt) : 0;
    const av = Number(assessedValue);
    const pav = priorAssessedValue.trim() ? Number(priorAssessedValue) : 0;
    const rate = Number(effectiveTaxRate);
    const nVal = noi.trim() ? Number(noi) : 0;
    const cap = Number(marketCapRate);
    const vac = vacancyRate.trim() ? Number(vacancyRate) : 0;
    const exp = expenseRatio.trim() ? Number(expenseRatio) : 0;
    const yr = yearBuilt.trim() ? Number(yearBuilt) : 0;

    if (!Number.isFinite(av) || av <= 0) {
      setError('Roll Full Market Value must be a positive number.');
      return;
    }

    const prop: PropertyAsset = {
      id: `prop-${Date.now()}`,
      ownerId,
      parcelId: parcelId.trim(),
      name: name.trim(),
      address: address.trim(),
      jurisdiction,
      submarket: submarket.trim() || jurisdiction,
      assetClass,
      grossSqFt: Number.isFinite(sf) && sf > 0 ? sf : 0,
      yearBuilt: Number.isFinite(yr) && yr >= 1800 ? Math.round(yr) : 0,
      assessedValue: av,
      priorAssessedValue: Number.isFinite(pav) && pav > 0 ? pav : 0,
      billableAssessedValue: 0,
      nominalTaxRate:
        jurisdiction === 'NYC'
          ? assetClass === 'Multifamily'
            ? NYC_CLASS_TAX_RATES['2']
            : NYC_CLASS_TAX_RATES['4']
          : 0,
      effectiveTaxRate: Number.isFinite(rate) && rate > 0 ? rate : 3.2,
      noi: Number.isFinite(nVal) && nVal > 0 ? nVal : 0,
      marketCapRate: Number.isFinite(cap) && cap > 0 ? cap : 7.0,
      vacancyRate: Number.isFinite(vac) && vac > 0 ? vac : 0,
      expenseRatio: Number.isFinite(exp) && exp > 0 ? exp : 0,
      weightIncome: 70,
      weightComps: 15,
      weightEquity: 15,
      contingencyFeePct: jurisdiction === 'Texas' ? 25 : 30,
      evidenceFee: 750,
      appealStage: 'Scan',
      assignedCounsel: DEFAULT_COUNSEL[jurisdiction],
      filingDeadline: DEFAULT_DEADLINE[jurisdiction],
      primaryArgument: DEFAULT_ARGUMENT[jurisdiction],
      realizedReduction: 0,
      compsSummary: [],
      verifiedSales: [],
      dataProvenance: {
        rollValue: 'user_entered',
        priorRollValue: pav > 0 ? 'user_entered' : 'missing',
        billableAssessedValue: 'missing',
        nominalTaxRate: jurisdiction === 'NYC' ? 'estimated' : 'missing',
        localClassCode: 'missing',
        grossSqFt: sf > 0 ? 'user_entered' : 'missing',
        yearBuilt: yr >= 1800 ? 'user_entered' : 'missing',
        noi: nVal > 0 ? 'user_entered' : 'missing',
        vacancyRate: vac > 0 ? 'user_entered' : 'missing',
        expenseRatio: exp > 0 ? 'user_entered' : 'missing',
        marketCapRate: 'estimated',
      },
    };

    try {
      setSubmitting(true);
      await onAddProperties([prop]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save property.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setError('Provide a header row and at least one property row.');
      return;
    }

    const parsed: PropertyAsset[] = [];
    for (let i = 1; i < Math.min(lines.length, 16); i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      if (cols.length < 9) continue;
      const [
        pName,
        pAddr,
        pParcel,
        pJurRaw,
        pSub,
        pClassRaw,
        pSf,
        pYr,
        pAv,
        pPriorAv,
        pRate,
        pNoi,
        pCap,
        pVac,
        pExp,
      ] = cols;

      const pJur: Jurisdiction =
        pJurRaw === 'Cook County' || pJurRaw === 'Texas' ? pJurRaw : 'NYC';
      const pClass: AssetClass =
        pClassRaw === 'Multifamily' || pClassRaw === 'Industrial' || pClassRaw === 'Retail'
          ? pClassRaw
          : 'Office';

      const sf = Number(pSf) > 0 ? Number(pSf) : 0;
      const av = Number(pAv);
      if (!Number.isFinite(av) || av <= 0) continue;
      const pav = Number(pPriorAv) > 0 ? Number(pPriorAv) : 0;
      const nVal = Number(pNoi) > 0 ? Number(pNoi) : 0;
      const cap = Number(pCap) >= 1 ? Number(pCap) : 7.0;
      const yr = Number(pYr) >= 1800 ? Math.round(Number(pYr)) : 0;
      const vac = Number(pVac) > 0 ? Number(pVac) : 0;
      const exp = Number(pExp) > 0 ? Number(pExp) : 0;

      parsed.push({
        id: `prop-csv-${Date.now()}-${i}`,
        ownerId,
        parcelId: pParcel || `PARCEL-${i}`,
        name: pName || `Imported Asset ${i}`,
        address: pAddr || 'Address Pending',
        jurisdiction: pJur,
        submarket: pSub || pJur,
        assetClass: pClass,
        grossSqFt: sf,
        yearBuilt: yr,
        assessedValue: av,
        priorAssessedValue: pav,
        billableAssessedValue: 0,
        nominalTaxRate:
          pJur === 'NYC'
            ? pClass === 'Multifamily'
              ? NYC_CLASS_TAX_RATES['2']
              : NYC_CLASS_TAX_RATES['4']
            : 0,
        effectiveTaxRate: Number(pRate) > 0 ? Number(pRate) : 3.5,
        noi: nVal,
        marketCapRate: cap,
        vacancyRate: vac,
        expenseRatio: exp,
        weightIncome: 70,
        weightComps: 15,
        weightEquity: 15,
        contingencyFeePct: pJur === 'Texas' ? 25 : 30,
        evidenceFee: 750,
        appealStage: 'Scan',
        assignedCounsel: DEFAULT_COUNSEL[pJur],
        filingDeadline: DEFAULT_DEADLINE[pJur],
        primaryArgument: DEFAULT_ARGUMENT[pJur],
        realizedReduction: 0,
        compsSummary: [],
        verifiedSales: [],
        dataProvenance: {
          rollValue: 'user_entered',
          priorRollValue: pav > 0 ? 'user_entered' : 'missing',
          billableAssessedValue: 'missing',
          nominalTaxRate: pJur === 'NYC' ? 'estimated' : 'missing',
          localClassCode: 'missing',
          grossSqFt: sf > 0 ? 'user_entered' : 'missing',
          yearBuilt: yr >= 1800 ? 'user_entered' : 'missing',
          noi: nVal > 0 ? 'user_entered' : 'missing',
          vacancyRate: vac > 0 ? 'user_entered' : 'missing',
          expenseRatio: exp > 0 ? 'user_entered' : 'missing',
          marketCapRate: 'estimated',
        },
      });
    }

    if (parsed.length === 0) {
      setError('No valid property rows found in CSV input.');
      return;
    }

    try {
      setSubmitting(true);
      await onAddProperties(parsed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import CSV batch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ingest-modal-title"
    >
      <div className="bg-white border border-[#E2E8F0] rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0]">
          <div>
            <h2 id="ingest-modal-title" className="text-base font-semibold text-[#0F172A]">
              Ingest Commercial Property & Run Over-Assessment Scan
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Enter Roll Full Market Value (100% FMV). Leave NOI blank to ingest as Screening Only.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="inline-flex p-1 bg-[#F1F5F9] rounded-md gap-1">
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                mode === 'single'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Single Property Intake
            </button>
            <button
              type="button"
              onClick={() => setMode('csv')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                mode === 'csv'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Portfolio CSV Batch</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-3 px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        {mode === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="p-6 overflow-y-auto space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Property Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., 350 Hudson Commercial Center"
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Parcel / BBL / PIN / Account ID
                </label>
                <input
                  type="text"
                  required
                  value={parcelId}
                  onChange={(e) => setParcelId(e.target.value)}
                  placeholder="e.g., 1-00592-0014"
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Street Address
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="350 Hudson St, New York, NY 10014"
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Jurisdiction
                </label>
                <select
                  value={jurisdiction}
                  onChange={(e) => handleJurisdictionChange(e.target.value as Jurisdiction)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="NYC">NYC (DOF / Tax Commission)</option>
                  <option value="Cook County">Cook County (Board of Review)</option>
                  <option value="Texas">Texas Metros (DCAD / HCAD / TCAD)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Asset Class
                </label>
                <select
                  value={assetClass}
                  onChange={(e) => setAssetClass(e.target.value as AssetClass)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="Office">Office</option>
                  <option value="Multifamily">Multifamily</option>
                  <option value="Industrial">Industrial</option>
                  <option value="Retail">Retail</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Submarket / Borough / Township
                </label>
                <input
                  type="text"
                  value={submarket}
                  onChange={(e) => setSubmarket(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">Gross SF</label>
                  <input
                    type="number"
                    value={grossSqFt}
                    onChange={(e) => setGrossSqFt(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#475569] mb-1">
                    Year Built
                  </label>
                  <input
                    type="number"
                    value={yearBuilt}
                    onChange={(e) => setYearBuilt(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E2E8F0]">
              <p className="text-xs font-semibold text-[#0F172A] mb-3">
                Tax Roll (100% Full Market Value) & Operating Financials
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Roll Full Market Value ($)</label>
                  <input
                    type="number"
                    value={assessedValue}
                    onChange={(e) => setAssessedValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Prior Roll FMV (Optional)</label>
                  <input
                    type="number"
                    value={priorAssessedValue}
                    onChange={(e) => setPriorAssessedValue(e.target.value)}
                    placeholder="Missing if blank"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Eff. Tax Rate on FMV (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={effectiveTaxRate}
                    onChange={(e) => setEffectiveTaxRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Pre-Tax Annual NOI (Optional)</label>
                  <input
                    type="number"
                    value={noi}
                    onChange={(e) => setNoi(e.target.value)}
                    placeholder="Blank = Screening Only"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Market Cap Rate (%)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={marketCapRate}
                    onChange={(e) => setMarketCapRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#475569] mb-1">Vacancy / Exp % (Optional)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      value={vacancyRate}
                      onChange={(e) => setVacancyRate(e.target.value)}
                      placeholder="Vac"
                      aria-label="Vacancy rate percent"
                      className="w-1/2 px-2 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={expenseRatio}
                      onChange={(e) => setExpenseRatio(e.target.value)}
                      placeholder="Exp"
                      aria-label="Expense ratio percent"
                      className="w-1/2 px-2 py-2 text-sm font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                {submitting ? 'Scanning & Saving...' : 'Add & Run Over-Assessment Scan'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCsvSubmit} className="p-6 overflow-y-auto space-y-4">
            <p className="text-xs text-[#475569] leading-relaxed">
              Paste comma-separated property roll records (up to 15 assets per batch). Pre-filled
              with a valid institutional sample so you can test batch ingestion immediately.
            </p>
            <textarea
              rows={8}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 text-xs font-mono border border-[#E2E8F0] rounded-md bg-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
            />
            <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] border border-[#E2E8F0] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
              >
                {submitting ? 'Importing Batch...' : 'Import & Score Portfolio Batch'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
