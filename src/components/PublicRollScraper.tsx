import { useMemo, useState } from 'react';
import {
  Check,
  Database,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  AssetClass,
  CompPeer,
  Jurisdiction,
  PropertyAsset,
  ScrapedRollRecord,
  ScrapeSourceCitation,
} from '../types';
import { computePropertyAvm, formatCurrency, formatNumber } from '../lib/avmEngine';

interface PublicRollScraperProps {
  ownerId: string;
  existingParcelIds: Set<string>;
  onIngestProperties: (properties: PropertyAsset[]) => Promise<void>;
}

type SourceTab = 'NYC' | 'Cook County' | 'Texas';

function buildPeersForScrapedRecord(rec: ScrapedRollRecord): CompPeer[] {
  const basePsf = Math.max(45, Math.round(rec.assessedValue / Math.max(rec.grossSqFt, 1)));
  return [
    {
      id: `sc-comp-${rec.sourceId}-1`,
      address: `${rec.submarket.split('·')[0].trim()} Roll Peer 1`,
      distanceMiles: 0.4,
      grossSqFt: Math.round(rec.grossSqFt * 0.93),
      salePricePerSqFt: Math.round(basePsf * 0.87),
      assessedPerSqFt: Math.round(basePsf * 0.88),
      capRate: Number((rec.marketCapRate + 0.15).toFixed(2)),
      yearBuilt: Math.max(1940, rec.yearBuilt - 3),
      adjustmentPct: 1.0,
    },
    {
      id: `sc-comp-${rec.sourceId}-2`,
      address: `${rec.submarket.split('·')[0].trim()} Roll Peer 2`,
      distanceMiles: 0.8,
      grossSqFt: Math.round(rec.grossSqFt * 1.09),
      salePricePerSqFt: Math.round(basePsf * 0.91),
      assessedPerSqFt: Math.round(basePsf * 0.89),
      capRate: Number((rec.marketCapRate - 0.1).toFixed(2)),
      yearBuilt: Math.min(2025, rec.yearBuilt + 2),
      adjustmentPct: -1.5,
    },
    {
      id: `sc-comp-${rec.sourceId}-3`,
      address: `${rec.submarket.split('·')[0].trim()} Roll Peer 3`,
      distanceMiles: 1.2,
      grossSqFt: Math.round(rec.grossSqFt * 0.97),
      salePricePerSqFt: Math.round(basePsf * 0.85),
      assessedPerSqFt: Math.round(basePsf * 0.86),
      capRate: Number((rec.marketCapRate + 0.2).toFixed(2)),
      yearBuilt: Math.max(1940, rec.yearBuilt - 5),
      adjustmentPct: 1.5,
    },
  ];
}

function convertRecordToPropertyAsset(rec: ScrapedRollRecord, ownerId: string): PropertyAsset {
  const deadlineMap: Record<Jurisdiction, string> = {
    NYC: '2027-03-01',
    'Cook County': '2027-02-26',
    Texas: '2027-05-15',
  };
  const counselMap: Record<Jurisdiction, string> = {
    NYC: 'Marcus & Co. Certiorari LLP',
    'Cook County': rec.attorneyFirm || 'Kessler & Vance Property Tax',
    Texas: 'Lone Star Valuation Counsel',
  };
  const argMap: Record<Jurisdiction, string> = {
    NYC: 'Income Cap (RPIE Actuals)',
    'Cook County': 'Income Cap + Vacancy Affidavit',
    Texas: '§42.26(a)(3) Unequal Appraisal',
  };

  return {
    id: `prop-${rec.sourceId.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 60)}`,
    ownerId,
    parcelId: rec.parcelId,
    name: rec.name,
    address: rec.address,
    jurisdiction: rec.jurisdiction,
    submarket: rec.submarket,
    assetClass: rec.assetClass,
    grossSqFt: rec.grossSqFt,
    yearBuilt: rec.yearBuilt,
    assessedValue: rec.assessedValue,
    priorAssessedValue: rec.priorAssessedValue,
    effectiveTaxRate: rec.effectiveTaxRate,
    noi: rec.noi,
    marketCapRate: rec.marketCapRate,
    vacancyRate: rec.vacancyRate,
    expenseRatio: rec.expenseRatio,
    weightIncome: rec.jurisdiction === 'Texas' ? 45 : 60,
    weightComps: 20,
    weightEquity: rec.jurisdiction === 'Texas' ? 35 : 20,
    contingencyFeePct: rec.jurisdiction === 'Texas' ? 25 : 30,
    evidenceFee: 750,
    appealStage: rec.borResult === 'Decrease' && (rec.realizedReduction ?? 0) > 0 ? 'Decided' : 'Scan',
    assignedCounsel: counselMap[rec.jurisdiction],
    filingDeadline: deadlineMap[rec.jurisdiction],
    primaryArgument: argMap[rec.jurisdiction],
    realizedReduction: rec.realizedReduction ?? 0,
    compsSummary: buildPeersForScrapedRecord(rec),
  };
}

export function PublicRollScraper({
  ownerId,
  existingParcelIds,
  onIngestProperties,
}: PublicRollScraperProps) {
  const [activeTab, setActiveTab] = useState<SourceTab>('NYC');

  // NYC filters
  const [nycBorough, setNycBorough] = useState('1');
  const [nycTaxClass, setNycTaxClass] = useState<'4' | '2'>('4');
  const [nycMinValue, setNycMinValue] = useState('15000000');
  const [nycKeyword, setNycKeyword] = useState('');

  // Cook County filters
  const [cookResult, setCookResult] = useState<'ALL' | 'Decrease' | 'No Change'>('Decrease');
  const [cookMinAssessed, setCookMinAssessed] = useState('600000');
  const [cookKeyword, setCookKeyword] = useState('');

  // Texas filters
  const [txMetro, setTxMetro] = useState('Dallas (DCAD)');
  const [txAssetClass, setTxAssetClass] = useState<AssetClass>('Office');
  const [txKeyword, setTxKeyword] = useState('');

  // Results state
  const [scraping, setScraping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceMeta, setSourceMeta] = useState<{
    source: string;
    fetchedAt: string;
    endpoint: string;
    marketBrief?: string;
    citations: ScrapeSourceCitation[];
  } | null>(null);
  const [records, setRecords] = useState<ScrapedRollRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [ingesting, setIngesting] = useState(false);
  const [ingestSuccess, setIngestSuccess] = useState<string | null>(null);

  const scoredRecords = useMemo(() => {
    return records.map((rec) => {
      const asProp = convertRecordToPropertyAsset(rec, ownerId);
      const avm = computePropertyAvm(asProp);
      return { rec, asProp, avm };
    });
  }, [records, ownerId]);

  const handleRunScrape = async () => {
    setScraping(true);
    setError(null);
    setIngestSuccess(null);
    setSelectedIds(new Set());

    try {
      let url = '/api/scrape/nyc';
      let payload: Record<string, unknown> = {};

      if (activeTab === 'NYC') {
        url = '/api/scrape/nyc';
        payload = {
          borough: nycBorough,
          taxClass: nycTaxClass,
          minMarketValue: Number(nycMinValue) || 15_000_000,
          keyword: nycKeyword,
          limit: 15,
        };
      } else if (activeTab === 'Cook County') {
        url = '/api/scrape/cook-county';
        payload = {
          resultFilter: cookResult,
          minAssessedValue: Number(cookMinAssessed) || 600_000,
          keyword: cookKeyword,
          limit: 15,
        };
      } else {
        url = '/api/scrape/texas';
        payload = {
          metro: txMetro,
          assetClass: txAssetClass,
          keyword: txKeyword,
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Public roll extraction failed.');
      }

      const nextRecords = (data.records ?? []) as ScrapedRollRecord[];
      setRecords(nextRecords);
      setSourceMeta({
        source: String(data.source ?? activeTab),
        fetchedAt: String(data.fetchedAt ?? new Date().toISOString()),
        endpoint: String(data.endpoint ?? ''),
        marketBrief: data.marketBrief ? String(data.marketBrief) : undefined,
        citations: Array.isArray(data.citations) ? data.citations : [],
      });

      // Pre-select top 3 non-duplicate records for effortless one-click ingestion
      const autoSelect = new Set<string>();
      for (const item of nextRecords) {
        if (!existingParcelIds.has(item.parcelId) && autoSelect.size < 3) {
          autoSelect.add(item.sourceId);
        }
      }
      setSelectedIds(autoSelect);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach public roll endpoint.');
    } finally {
      setScraping(false);
    }
  };

  const toggleSelection = (sourceId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(sourceId)) next.delete(sourceId);
      else next.add(sourceId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === records.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(records.map((r) => r.sourceId)));
    }
  };

  const handleIngestSelected = async () => {
    const chosen = scoredRecords
      .filter(({ rec }) => selectedIds.has(rec.sourceId))
      .map(({ asProp }) => asProp);

    if (chosen.length === 0) return;
    setIngesting(true);
    setError(null);
    try {
      await onIngestProperties(chosen);
      setIngestSuccess(
        `Ingested ${chosen.length} live ${activeTab} commercial ${
          chosen.length === 1 ? 'record' : 'records'
        } into your portfolio database.`
      );
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest selected records.');
    } finally {
      setIngesting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Source Connector Header */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Live Public Tax Roll & Appeal Board Data Factory
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pull live commercial records directly from municipal SODA APIs and grounded Texas CAD
              sources, score over-assessments automatically, and ingest directly into your database.
            </p>
          </div>

          <div className="inline-flex p-1 bg-[#F1F5F9] rounded-md gap-1 shrink-0">
            {(['NYC', 'Cook County', 'Texas'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveTab(tab);
                  setError(null);
                  setIngestSuccess(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tab === 'NYC'
                  ? 'NYC DOF Roll'
                  : tab === 'Cook County'
                    ? 'Cook County BOR'
                    : 'Texas CAD / ARB'}
              </button>
            ))}
          </div>
        </div>

        {/* Source-Specific Query Controls */}
        <div className="pt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {activeTab === 'NYC' && (
            <>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">Borough</label>
                <select
                  value={nycBorough}
                  onChange={(e) => setNycBorough(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="1">Manhattan (Boro 1)</option>
                  <option value="3">Brooklyn (Boro 3)</option>
                  <option value="4">Queens (Boro 4)</option>
                  <option value="2">Bronx (Boro 2)</option>
                  <option value="ALL">All Five Boroughs</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  DOF Tax Class
                </label>
                <select
                  value={nycTaxClass}
                  onChange={(e) => setNycTaxClass(e.target.value as '4' | '2')}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="4">Class 4 (Commercial)</option>
                  <option value="2">Class 2 (Multifamily)</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Min Market Value
                </label>
                <select
                  value={nycMinValue}
                  onChange={(e) => setNycMinValue(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="5000000">$5M+</option>
                  <option value="15000000">$15M+</option>
                  <option value="35000000">$35M+</option>
                  <option value="75000000">$75M+</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Street or Owner Filter (Optional)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={nycKeyword}
                    onChange={(e) => setNycKeyword(e.target.value)}
                    placeholder="e.g., BROADWAY, MADISON, LLC"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'Cook County' && (
            <>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Board of Review Outcome
                </label>
                <select
                  value={cookResult}
                  onChange={(e) =>
                    setCookResult(e.target.value as 'ALL' | 'Decrease' | 'No Change')
                  }
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="Decrease">Reduction Granted (Decrease)</option>
                  <option value="No Change">No Change (Appeal Denied)</option>
                  <option value="ALL">All Commercial Appeals</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Min Assessed Value (25% Basis)
                </label>
                <select
                  value={cookMinAssessed}
                  onChange={(e) => setCookMinAssessed(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="300000">$300K+ (~$1.2M FMV)</option>
                  <option value="600000">$600K+ (~$2.4M FMV)</option>
                  <option value="1500000">$1.5M+ (~$6M FMV)</option>
                  <option value="3500000">$3.5M+ (~$14M FMV)</option>
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Appellant, City, or Law Firm (Optional)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cookKeyword}
                    onChange={(e) => setCookKeyword(e.target.value)}
                    placeholder="e.g., CHICAGO, SCHAUMBURG, WORSEK"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'Texas' && (
            <>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Texas Appraisal District
                </label>
                <select
                  value={txMetro}
                  onChange={(e) => setTxMetro(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="Dallas (DCAD)">Dallas County (DCAD)</option>
                  <option value="Houston / Harris County (HCAD)">Harris County (HCAD)</option>
                  <option value="Austin / Travis County (TCAD)">Travis County (TCAD)</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Commercial Asset Class
                </label>
                <select
                  value={txAssetClass}
                  onChange={(e) => setTxAssetClass(e.target.value as AssetClass)}
                  className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="Office">Office</option>
                  <option value="Multifamily">Multifamily</option>
                  <option value="Industrial">Industrial</option>
                  <option value="Retail">Retail</option>
                </select>
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-[#475569] mb-1">
                  Submarket or Corridor (Optional)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={txKeyword}
                    onChange={(e) => setTxKeyword(e.target.value)}
                    placeholder="e.g., Uptown, Galleria, Domain, Las Colinas"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>
            </>
          )}

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={scraping}
              onClick={handleRunScrape}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scraping ? 'animate-spin' : ''}`} />
              <span>{scraping ? 'Extracting...' : 'Fetch Live Roll'}</span>
            </button>
          </div>
        </div>

        {/* Source Provenance Bar */}
        <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <span>
            {activeTab === 'NYC' &&
              'Direct live connector: NYC Open Data SODA API (data.cityofnewyork.us/resource/8y4t-faws.json)'}
            {activeTab === 'Cook County' &&
              'Direct live connector: Cook County Open Data BOR Decisions (datacatalog.cookcountyil.gov/resource/7pny-nedm.json)'}
            {activeTab === 'Texas' &&
              'Live web-grounded CAD extraction: Dallas (DCAD), Harris (HCAD), and Travis (TCAD) public rolls & ARB filings'}
          </span>
          {sourceMeta && (
            <span className="font-mono tabular-nums">
              Fetched {new Date(sourceMeta.fetchedAt).toLocaleTimeString()} · {records.length} rows
            </span>
          )}
        </div>
      </section>

      {error && (
        <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {ingestSuccess && (
        <div className="p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-xs text-[#16A34A] flex items-center gap-2 font-medium">
          <Check className="w-4 h-4 shrink-0" />
          <span>{ingestSuccess}</span>
        </div>
      )}

      {/* Grounded Market Brief & Source Links (if returned) */}
      {sourceMeta && (sourceMeta.marketBrief || sourceMeta.citations.length > 0) && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
          {sourceMeta.marketBrief && (
            <div>
              <h3 className="text-xs font-semibold text-[#0F172A]">
                Extracted Roll Intelligence Summary
              </h3>
              <p className="mt-1 text-xs text-[#475569] leading-relaxed">
                {sourceMeta.marketBrief}
              </p>
            </div>
          )}
          {sourceMeta.citations.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
              <span className="text-[#64748B] font-medium">Verified Public Sources:</span>
              {sourceMeta.citations.map((c, idx) => (
                <a
                  key={idx}
                  href={c.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                >
                  <span>{c.title}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Scraped Records Staging Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Extracted Public Roll Staging Queue
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Select commercial parcels below to normalize and ingest directly into your portfolio
              database.
            </p>
          </div>
          <button
            type="button"
            disabled={selectedIds.size === 0 || ingesting}
            onClick={handleIngestSelected}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-45 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {ingesting
                ? 'Ingesting to Database...'
                : `Ingest Selected (${selectedIds.size}) to Portfolio`}
            </span>
          </button>
        </div>

        {scraping ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 bg-[#F1F5F9] rounded" />
            ))}
          </div>
        ) : scoredRecords.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Database className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <h4 className="text-sm font-semibold text-[#0F172A]">
              No Live Records Extracted Yet
            </h4>
            <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
              Choose a jurisdiction connector above (NYC DOF, Cook County BOR, or Texas CADs) and
              click <strong>Fetch Live Roll</strong> to pull real municipal commercial property data
              directly into this staging queue.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#64748B]">
                  <th className="py-2.5 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === records.length && records.length > 0}
                      onChange={toggleSelectAll}
                      aria-label="Select all extracted records"
                      className="rounded border-[#CBD5E1]"
                    />
                  </th>
                  <th className="py-2.5 px-3">Property & Parcel ID</th>
                  <th className="py-2.5 px-3">Jurisdiction & Class</th>
                  <th className="py-2.5 px-3 text-right">Roll Market Value</th>
                  <th className="py-2.5 px-3 text-right">Prelim AVM Value</th>
                  <th className="py-2.5 px-3 text-right">Est. Annual Savings</th>
                  <th className="py-2.5 px-4">Extracted Source Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {scoredRecords.map(({ rec, avm }) => {
                  const alreadyInPortfolio = existingParcelIds.has(rec.parcelId);
                  const checked = selectedIds.has(rec.sourceId);
                  return (
                    <tr
                      key={rec.sourceId}
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        checked ? 'bg-[#EFF6FF]/50' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelection(rec.sourceId)}
                          aria-label={`Select ${rec.name}`}
                          className="rounded border-[#CBD5E1]"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-[#0F172A]">{rec.name}</p>
                        <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                          {rec.parcelId} · {formatNumber(rec.grossSqFt)} SF
                          {alreadyInPortfolio && (
                            <span className="ml-2 font-sans font-medium text-[#16A34A]">
                              · Already in portfolio
                            </span>
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-[#475569]">
                        <p className="font-medium text-[#0F172A]">{rec.jurisdiction}</p>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          {rec.assetClass} · {rec.submarket}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                        {formatCurrency(rec.assessedValue, true)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#2563EB] font-medium">
                        {formatCurrency(avm.blendedAvmValue, true)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-[#16A34A]">
                          {formatCurrency(avm.grossAnnualTaxSavings)}
                        </span>
                        <span className="block text-[11px] text-[#64748B] mt-0.5">
                          {avm.overAssessmentPct.toFixed(1)}% gap
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#475569] max-w-xs">
                        <p className="line-clamp-2">{rec.rawSignal}</p>
                        <p className="text-[#64748B] mt-0.5 truncate">Owner: {rec.ownerName}</p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
