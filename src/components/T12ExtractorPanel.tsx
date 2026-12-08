import React, { useState } from 'react';
import { Check, FileSpreadsheet, Sparkles, Upload } from 'lucide-react';
import type { PropertyAsset, T12ExtractionResult } from '../types';
import { formatCurrency } from '../lib/avmEngine';

interface T12ExtractorPanelProps {
  property: PropertyAsset;
  onApplyExtractedFinancials: (data: {
    noi: number;
    vacancyRate: number;
    expenseRatio: number;
    nnnRecoveryPct: number;
  }) => void;
}

function buildSampleYardiT12(property: PropertyAsset): string {
  const baseNoi = property.noi > 0 ? property.noi : Math.round(property.assessedValue * 0.095);
  const baseVac = property.vacancyRate > 0 ? property.vacancyRate : 14.0;
  const baseExp = property.expenseRatio > 0 ? property.expenseRatio : 38.0;
  const baseSf = property.grossSqFt > 0 ? property.grossSqFt : 150_000;
  const gpr = Math.round(baseNoi * 1.9);
  const vacLoss = Math.round(gpr * ((baseVac + 1.5) / 100));
  const concessions = Math.round(gpr * 0.025);
  const recoveries = Math.round(property.assessedValue * (property.effectiveTaxRate / 100) * 0.42);
  const egi = gpr - vacLoss - concessions + recoveries;
  const taxes = Math.round(property.assessedValue * (property.effectiveTaxRate / 100));
  const opex = Math.round(egi * (baseExp / 100));
  const tilc = Math.round(baseSf * 1.45);
  const noiAfterTax = egi - opex - taxes;

  return `YARDI VOYAGER — TRAILING 12 MONTH INCOME STATEMENT (AUDITED)
Property: ${property.name} (${property.parcelId}) | ${property.address}
Period: Trailing 12 Months Ending Q4 2026 | Gross Area: ${property.grossSqFt.toLocaleString()} SF

REVENUE
4010 Base Rental Income (GPR)                $${gpr.toLocaleString()}
4025 Physical Vacancy Loss                  ($${vacLoss.toLocaleString()})
4030 Free Rent & Leasing Concessions        ($${concessions.toLocaleString()})
4110 Tax & CAM Tenant Reimbursements         $${recoveries.toLocaleString()}
TOTAL EFFECTIVE GROSS INCOME (EGI)           $${egi.toLocaleString()}

OPERATING EXPENSES
5100 Utilities & HVAC                        $${Math.round(opex * 0.24).toLocaleString()}
5200 Repairs, Maintenance & Janitorial       $${Math.round(opex * 0.28).toLocaleString()}
5300 Property Insurance (YoY +19%)           $${Math.round(opex * 0.16).toLocaleString()}
5400 Payroll, Security & Management (3.5%)   $${Math.round(opex * 0.32).toLocaleString()}
SUBTOTAL OPERATING EXPENSES (EX-TAX)         $${opex.toLocaleString()}
5500 Real Estate Property Taxes              $${taxes.toLocaleString()}

NET OPERATING INCOME (POST-TAX)              $${noiAfterTax.toLocaleString()}
6100 Annualized TI / Leasing Commissions     $${tilc.toLocaleString()}

RENT ROLL FOOTNOTES:
- 3 upcoming suite expirations representing 14.2% of NRA within 18 months.
- Tenant reimbursements reflect base-year stops; landlord absorbs ~58% of real estate tax increases.`;
}

export function T12ExtractorPanel({
  property,
  onApplyExtractedFinancials,
}: T12ExtractorPanelProps) {
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('application/pdf');

  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<T12ExtractionResult | null>(null);
  const [applied, setApplied] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setApplied(false);
    setFileName(file.name);

    if (
      file.type === 'text/csv' ||
      file.type === 'text/plain' ||
      file.name.endsWith('.csv') ||
      file.name.endsWith('.txt')
    ) {
      const reader = new FileReader();
      reader.onload = () => {
        setRawText(String(reader.result ?? ''));
        setFileBase64(null);
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? '');
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        setFileBase64(base64);
        setMimeType(file.type || 'application/pdf');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLoadSample = () => {
    setFileName('Yardi_T12_Audited_Statement.txt');
    setFileBase64(null);
    setRawText(buildSampleYardiT12(property));
    setResult(null);
    setApplied(false);
    setError(null);
  };

  const handleParse = async () => {
    if (!rawText.trim() && !fileBase64) {
      setError('Upload a PDF/CSV T12 statement, paste text, or load the Yardi sample first.');
      return;
    }
    setParsing(true);
    setError(null);
    setApplied(false);
    try {
      const res = await fetch('/api/avm/parse-t12', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          textContent: rawText,
          fileBase64: fileBase64 ?? '',
          mimeType,
          propertyName: property.name,
          jurisdiction: property.jurisdiction,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to parse T12 statement.');
      }
      setResult(data.extraction as T12ExtractionResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach T12 extraction engine.');
    } finally {
      setParsing(false);
    }
  };

  const handleApply = () => {
    if (!result) return;
    onApplyExtractedFinancials({
      noi: Math.max(50_000, Math.round(result.normalizedNoi)),
      vacancyRate: Number(Math.min(50, Math.max(1, result.impliedVacancyRate)).toFixed(1)),
      expenseRatio: Number(Math.min(75, Math.max(12, result.impliedExpenseRatio)).toFixed(1)),
      nnnRecoveryPct: Math.min(100, Math.max(0, Math.round(result.nnnRecoveryPct))),
    });
    setApplied(true);
  };

  return (
    <div className="no-print bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A]">
            Yardi / MRI T12 & Rent Roll Zero-Entry Extractor
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Drop a PDF/CSV operating statement or rent roll to extract board-defensible NOI,
            concessions, TI/LC drag, and NNN recovery ratios directly into your AVM.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-md whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Load Sample Yardi T12</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Upload PDF / CSV</span>
            <input
              type="file"
              accept=".pdf,.csv,.txt,image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {fileName && (
        <p className="text-xs text-[#475569] font-mono">
          Loaded source: <strong className="text-[#0F172A]">{fileName}</strong>
        </p>
      )}

      {!fileBase64 && (
        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste Yardi / MRI / RealPage T12 operating statement or rent roll rows here, or click 'Load Sample Yardi T12' above..."
          className="w-full p-3 text-xs font-mono border border-[#E2E8F0] rounded-md bg-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
        />
      )}

      {error && (
        <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] text-[#64748B]">
          Extracts pre-tax NOI for tax-loaded capitalization and isolates concessions/TI drag
        </span>
        <button
          type="button"
          disabled={parsing || (!rawText.trim() && !fileBase64)}
          onClick={handleParse}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{parsing ? 'Parsing Operating Statement...' : 'Extract Audited Financials'}</span>
        </button>
      </div>

      {result && (
        <div className="pt-4 border-t border-[#E2E8F0] space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
              <p className="text-[11px] font-sans text-[#64748B]">Effective Gross Income</p>
              <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                {formatCurrency(result.effectiveGrossIncome)}
              </p>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
              <p className="text-[11px] font-sans text-[#64748B]">Normalized Appeal NOI</p>
              <p className="mt-1 text-sm font-semibold text-[#2563EB]">
                {formatCurrency(result.normalizedNoi)}
              </p>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
              <p className="text-[11px] font-sans text-[#64748B]">Vacancy / OpEx Ratio</p>
              <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                {result.impliedVacancyRate.toFixed(1)}% / {result.impliedExpenseRatio.toFixed(1)}%
              </p>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
              <p className="text-[11px] font-sans text-[#64748B]">Tenant NNN Recovery</p>
              <p className="mt-1 text-sm font-semibold text-[#0F172A]">
                {Math.round(result.nnnRecoveryPct)}% passed through
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-xs">
            <div className="md:col-span-7 space-y-1.5">
              <p className="font-semibold text-[#0F172A]">Board-Defensible Audit Findings</p>
              <ul className="list-disc list-inside text-[#475569] space-y-1">
                {result.keyFindings.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            </div>
            <div className="md:col-span-5 flex flex-col justify-between gap-3 md:border-l md:border-[#E2E8F0] md:pl-4">
              <p className="text-[#475569] leading-relaxed">{result.auditNotes}</p>
              <button
                type="button"
                onClick={handleApply}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  applied
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {applied ? 'Applied to AVM Sliders & NNN Model' : 'Apply Audited Financials to AVM'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
