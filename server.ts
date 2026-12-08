import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { getStatutoryAssessmentRatio, NYC_CLASS_TAX_RATES } from './src/lib/avmEngine.ts';
import {
  dedupeLatestNycRollRows,
  extractBuildingClassPrefix,
  filterNycPortfolioSales,
  formatNycBbl,
} from './src/lib/rollFilters.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const portFlagIdx = process.argv.indexOf('--port');
const cliPort = portFlagIdx !== -1 ? Number(process.argv[portFlagIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 3000;
const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please attach your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'cadastral-avm-server' });
});

// --- Provenance-Strict AI Brief & Portfolio Memo Endpoints ---

app.post('/api/avm/generate-brief', async (req: Request, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const property = body?.property as Record<string, unknown> | undefined;
    const valuation = body?.valuation as Record<string, unknown> | undefined;
    const provenance = body?.provenance as Record<string, unknown> | undefined;
    const empiricalBenchmarks = body?.empiricalBenchmarks as Record<string, unknown> | null | undefined;

    if (!property || !valuation || typeof property.name !== 'string') {
      res
        .status(400)
        .json({ error: 'Invalid request payload: property and valuation data are required.' });
      return;
    }

    const ai = getGeminiClient();
    const valuationMode = String(valuation.valuationMode ?? 'screening_only');
    const recommendation = String(valuation.recommendation ?? 'Hold');

    const isNyc = String(property.jurisdiction) === 'NYC';
    const prompt = `Draft an institutional commercial property tax valuation memorandum for a CRE CFO and local tax certiorari counsel.

STRICT INTEGRITY & PROVENANCE RULES (NON-NEGOTIABLE):
1. Label every material figure with its exact source provenance: [Observed], [User-Entered], [Estimated], or [Missing].
2. NEVER invent or cite unverified win rates, tracked case counts, sales prices, or operating income figures.
3. If empiricalBenchmarks is null or has 0 cases, explicitly state that no public board win-rate feed is connected for this jurisdiction. ONLY cite numbers that appear verbatim in empiricalBenchmarks below.
4. If valuationMode is "screening_only", explicitly state at the top of executiveSummary that this is a PRELIMINARY SCREENING NOTICE — NOT a filing-ready valuation — because audited Pre-Tax NOI and verified deed sales are missing.
5. If recommendation is "Hold", explicitly advise the CFO NOT to file an appeal, citing the risk of an upward board reassessment on a fairly assessed or under-assessed parcel.
6. Distinguish clearly between Roll Full Market Value (100% FMV) and Statutory Assessed Value (${Math.round(
      Number(valuation.statutoryAssessmentRatio ?? 1) * 100
    )}% statutory assessment ratio).
${
  isNyc
    ? '7. NYC TRANSITIONAL PHASE-IN DISCLOSURE (MANDATORY): Label estimated NYC annual tax savings explicitly as "once phased in" (based on statutory 45% AV reduction x class nominal tax rate) and state plainly that first-year cash savings will be lower due to NYC RPTL §1805 5-year transitional assessment phase-in. Do NOT invent year-by-year transitional recalculations.'
    : ''
}

PROPERTY PROFILE:
- Name: ${String(property.name)}
- Address: ${String(property.address)}
- Parcel / Account ID: ${String(property.parcelId)}
- Jurisdiction: ${String(property.jurisdiction)} (${String(property.submarket)})
- Asset Class: ${String(property.assetClass)}${property.localClassCode ? ` (Local Class Code: ${String(property.localClassCode)})` : ''}
- Gross SF: ${Number(property.grossSqFt) > 0 ? `${Number(property.grossSqFt).toLocaleString()} SF` : 'Missing / Not on Roll'}
- Year Built: ${Number(property.yearBuilt) >= 1800 ? Number(property.yearBuilt) : 'Missing / Not on Roll'}
- Filing Deadline: ${String(property.filingDeadline)}
- Roll Full Market Value (100%): $${Number(property.assessedValue).toLocaleString()}${property.rollStage ? ` (${String(property.rollStage)} roll)` : ''}
- Statutory Assessed Value (${Math.round(Number(valuation.statutoryAssessmentRatio ?? 1) * 100)}%): $${Number(
      valuation.statutoryAssessedValue ?? 0
    ).toLocaleString()}
${
  isNyc
    ? `- NYC Billable (Transitional) Assessed Value: ${
        Number(property.billableAssessedValue) > 0
          ? `$${Number(property.billableAssessedValue).toLocaleString()}`
          : 'Missing / Not on Roll'
      }
- NYC Class Nominal Tax Rate: ${
        Number(property.nominalTaxRate) > 0
          ? `${Number(property.nominalTaxRate).toFixed(3)}%`
          : 'Missing'
      }`
    : ''
}
- Prior Year Roll FMV: ${
      Number(property.priorAssessedValue) > 0
        ? `$${Number(property.priorAssessedValue).toLocaleString()}`
        : 'Missing / Not on Roll'
    }
- Effective Tax Rate on FMV: ${Number(property.effectiveTaxRate).toFixed(3)}%
- Current Annual Tax: $${Number(valuation.currentAnnualTax ?? 0).toLocaleString()}
- Pre-Tax NOI: ${Number(property.noi) > 0 ? `$${Number(property.noi).toLocaleString()}` : 'Missing (Not Entered)'}
- Market Cap Rate Assumption: ${Number(property.marketCapRate).toFixed(2)}% (Tax-Loaded Cap Rate: ${Number(
      valuation.taxLoadedCapRate ?? 0
    ).toFixed(2)}%)
- Reported Vacancy: ${Number(property.vacancyRate) > 0 ? `${Number(property.vacancyRate).toFixed(1)}%` : 'Not Entered'}
- Reported Expense Ratio: ${Number(property.expenseRatio) > 0 ? `${Number(property.expenseRatio).toFixed(1)}%` : 'Not Entered'}

FIELD-LEVEL DATA PROVENANCE:
${JSON.stringify(provenance ?? {}, null, 2)}

DETERMINISTIC VALUATION OUTPUT:
- Valuation Mode: ${valuationMode}
- Recommendation: ${recommendation}
- Screening / Underwriting Note: ${String(valuation.screeningNote ?? '')}
- Income Capitalization Value (Pre-Tax NOI / Tax-Loaded Cap): ${
      valuation.incomeApproachValue !== null && valuation.incomeApproachValue !== undefined
        ? `$${Number(valuation.incomeApproachValue).toLocaleString()}`
        : 'Not Computed (NOI Missing)'
    }
- Verified Deed Sales Comparison Value: ${
      valuation.salesCompValue !== null && valuation.salesCompValue !== undefined
        ? `$${Number(valuation.salesCompValue).toLocaleString()} (${Number(valuation.verifiedSalesCount ?? 0)} verified sales)`
        : 'Not Computed (0 Verified Sales Loaded)'
    }
- Observed Peer Roll Equity Value: ${
      valuation.equityApproachValue !== null && valuation.equityApproachValue !== undefined
        ? `$${Number(valuation.equityApproachValue).toLocaleString()} (Peer median $${Number(
            valuation.peerMedianAssessedPerSqFt ?? 0
          )}/SF across ${Number(valuation.observedPeerCount ?? 0)} roll peers)`
        : 'Not Computed (No Roll Peers with Observed SF Loaded)'
    }
- Blended AVM Fair Market Value: ${
      valuation.blendedAvmValue !== null && valuation.blendedAvmValue !== undefined
        ? `$${Number(valuation.blendedAvmValue).toLocaleString()}`
        : 'None (Screening Only)'
    }
- Indicated Value Reduction: $${Number(valuation.indicatedReduction ?? 0).toLocaleString()}
- Gross Annual Tax Savings${isNyc ? ' (once phased in; first-year savings will be lower)' : ''}: $${Number(valuation.grossAnnualTaxSavings ?? 0).toLocaleString()}
- Contingency Fee (${Number(property.contingencyFeePct ?? 0)}%): $${Number(valuation.contingencyFeeAmount ?? 0).toLocaleString()} (Upfront Deposit $${Number(property.evidenceFee ?? 0).toLocaleString()} · Deposit Credited $${Number(valuation.depositCredited ?? 0).toLocaleString()} · Balance Due $${Number(valuation.balanceDueAfterDeposit ?? 0).toLocaleString()})
- Net CFO Recovery${isNyc ? ' (once phased in)' : ''}: $${Number(valuation.netCfoSavings ?? 0).toLocaleString()}

EMPIRICAL OUTCOME DATA (REAL OBSERVED RECORDS ONLY — NULL IF UNAVAILABLE):
${JSON.stringify(empiricalBenchmarks ?? null, null, 2)}

OBSERVED PEER ROLL ASSESSMENTS (UNIFORMITY ONLY — NOT SALES):
${JSON.stringify((property.compsSummary as unknown[]) ?? [], null, 2)}

VERIFIED DEED SALES:
${JSON.stringify((property.verifiedSales as unknown[]) ?? [], null, 2)}

Cite authentic statutory procedures for ${String(property.jurisdiction)} only.`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a managing director of commercial real estate valuation and property tax certiorari strategy advising institutional CRE CFOs and tax attorneys. Never fabricate statistics, never hide missing data, label every figure with its provenance ([Observed], [User-Entered], [Estimated], or [Missing]), and honestly recommend Hold or Screening Only whenever warranted.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description:
                  '2-3 tight institutional paragraphs stating exact recommendation (Strong File, Selective Review, Hold, or Screening Only), citing Roll FMV vs Statutory Assessed Value, and tagging figures with [Observed]/[User-Entered]/[Estimated]/[Missing].',
              },
              valuationReconciliation: {
                type: Type.STRING,
                description:
                  '2-3 paragraphs reconciling only the approaches that actually have real data (Income Cap, Verified Sales, Observed Roll Peers) and explicitly noting which approaches were omitted due to missing data.',
              },
              recommendedArgument: {
                type: Type.STRING,
                description:
                  'Concise 1-paragraph statement of the single strongest board strategy — or why NOT to file (Hold) or what T12/sales evidence is required first (Screening Only).',
              },
              statutoryCitations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 authentic local tax board rules, forms, or statutory citations.',
              },
              hearingTalkingPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '4 to 5 sharp, numerical points strictly grounded in provided figures (or evidentiary prerequisites if Screening Only / Hold defense points).',
              },
              riskFlags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '3 to 4 realistic assessor counterarguments, data gaps, or counter-reassessment risks.',
              },
            },
            required: [
              'executiveSummary',
              'valuationReconciliation',
              'recommendedArgument',
              'statutoryCitations',
              'hearingTalkingPoints',
              'riskFlags',
            ],
          },
        },
      })
    );

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Model returned an empty response. Please try again.' });
      return;
    }

    res.json({ brief: JSON.parse(rawText) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate AVM brief.';
    console.error('Error in /api/avm/generate-brief:', message);
    res.status(500).json({ error: message });
  }
});

app.post('/api/avm/portfolio-memo', async (req: Request, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const summary = body?.summary as Record<string, unknown> | undefined;
    const topProperties = body?.topProperties as Array<Record<string, unknown>> | undefined;

    if (!summary || !Array.isArray(topProperties)) {
      res.status(400).json({ error: 'Portfolio summary metrics and top properties are required.' });
      return;
    }

    const ai = getGeminiClient();

    const prompt = `Prepare an executive CFO Board Memorandum summarizing commercial property tax appeal triage across this portfolio.

STRICT INTEGRITY RULES:
- Clearly separate valued properties (with user-entered / T12 NOI) from screening-only assets (missing NOI) and Hold assets (fairly assessed — do not appeal).
- NEVER invent win rates, tracked cases, or savings for screening-only or Hold assets.
- Tag financial estimates clearly as [User-Entered / Modeled] vs [Observed Roll].

PORTFOLIO METRICS:
${JSON.stringify(summary, null, 2)}

PORTFOLIO ASSETS:
${JSON.stringify(topProperties.slice(0, 8), null, 2)}`;

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior CRE tax valuation advisor preparing an investment committee briefing for a CFO. Be disciplined, conservative, and explicit about data provenance and Hold recommendations.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Single crisp executive headline summarizing verified appeal opportunities and triage status.',
              },
              cfoSummary: {
                type: Type.STRING,
                description: '2 crisp paragraphs covering verified gross/net savings, Hold assets excluded from filing, and screening-only assets awaiting T12s.',
              },
              priorityActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 prioritized filing and T12 documentation actions ordered by deadline and dollar impact.',
              },
              jurisdictionExposure: {
                type: Type.STRING,
                description: '1 concise paragraph highlighting jurisdiction-specific filing rules and data coverage.',
              },
            },
            required: ['headline', 'cfoSummary', 'priorityActions', 'jurisdictionExposure'],
          },
        },
      })
    );

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Model returned an empty portfolio memo.' });
      return;
    }

    res.json({ memo: JSON.parse(rawText) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate portfolio memo.';
    console.error('Error in /api/avm/portfolio-memo:', message);
    res.status(500).json({ error: message });
  }
});

// --- Live Empirical Cook County BOR Benchmark Aggregator (Dataset 7pny-nedm) ---

const COOK_CLASS_LABELS: Record<string, string> = {
  '591': 'Commercial Office / Multi-Story (>3 Stories)',
  '593': 'Industrial Building / Warehouse',
  '517': 'One-Story Commercial / Retail',
  '597': 'Special Commercial / Institutional Office',
  '592': 'Two-to-Three Story Commercial / Mixed',
  '590': 'Commercial Minor Improvement',
  '522': 'One-Story Non-Fireproof Store / Retail',
  '580': 'Industrial Minor Improvement',
  '599': 'Commercial Condominium',
  '529': 'Hotel / Hospitality Commercial',
};

let cookBenchmarkCache: { data: Record<string, unknown>; expiresAt: number } | null = null;

app.get('/api/benchmarks/cook-county', async (_req: Request, res: Response) => {
  try {
    if (cookBenchmarkCache && Date.now() < cookBenchmarkCache.expiresAt) {
      res.json(cookBenchmarkCache.data);
      return;
    }

    const baseUrl = 'https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json';
    const headers = { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' };

    const [totalsRes, classRes, yearRes] = await Promise.all([
      fetch(
        `${baseUrl}?${new URLSearchParams({
          $select:
            'result,count(*) as cnt,avg(assessor_totalvalue) as avg_assessor,avg(bor_totalvalue) as avg_bor',
          $where:
            "majorclass='Commercial and Industrial' AND tax_year>='2023' AND assessor_totalvalue>0",
          $group: 'result',
        }).toString()}`,
        { headers }
      ),
      fetch(
        `${baseUrl}?${new URLSearchParams({
          $select:
            'class,result,count(*) as cnt,avg(assessor_totalvalue) as avg_assessor,avg(bor_totalvalue) as avg_bor',
          $where:
            "majorclass='Commercial and Industrial' AND tax_year>='2023' AND assessor_totalvalue>0",
          $group: 'class,result',
          $order: 'cnt DESC',
          $limit: '60',
        }).toString()}`,
        { headers }
      ),
      fetch(
        `${baseUrl}?${new URLSearchParams({
          $select: 'tax_year,result,count(*) as cnt',
          $where:
            "majorclass='Commercial and Industrial' AND tax_year>='2021' AND assessor_totalvalue>0",
          $group: 'tax_year,result',
          $order: 'tax_year DESC',
          $limit: '30',
        }).toString()}`,
        { headers }
      ),
    ]);

    if (!totalsRes.ok || !classRes.ok || !yearRes.ok) {
      res.status(502).json({
        error: `Cook County BOR Open Data benchmark query failed (HTTP ${totalsRes.status}/${classRes.status}/${yearRes.status}).`,
      });
      return;
    }

    const totalsRows = (await totalsRes.json()) as Array<Record<string, string>>;
    const classRows = (await classRes.json()) as Array<Record<string, string>>;
    const yearRows = (await yearRes.json()) as Array<Record<string, string>>;

    let decreaseCount = 0;
    let noChangeCount = 0;
    let increaseCount = 0;
    let decreaseAvgAssessor = 0;
    let decreaseAvgBor = 0;

    for (const row of totalsRows) {
      const cnt = Number(row.cnt) || 0;
      if (row.result === 'Decrease') {
        decreaseCount += cnt;
        decreaseAvgAssessor = Number(row.avg_assessor) || 0;
        decreaseAvgBor = Number(row.avg_bor) || 0;
      } else if (row.result === 'No Change') {
        noChangeCount += cnt;
      } else if (row.result === 'Increase') {
        increaseCount += cnt;
      }
    }

    const totalCommercialDecisions = decreaseCount + noChangeCount + increaseCount;
    const observedWinRatePct =
      totalCommercialDecisions > 0
        ? Number(((decreaseCount / totalCommercialDecisions) * 100).toFixed(1))
        : 0;
    const meanGrantedReductionPct =
      decreaseAvgAssessor > 0
        ? Number((((decreaseAvgAssessor - decreaseAvgBor) / decreaseAvgAssessor) * 100).toFixed(1))
        : 0;

    // Normalize 3-digit & 5-digit Cook class codes (e.g. "591" and "59100" -> "591")
    const classBuckets = new Map<
      string,
      {
        decreaseCount: number;
        noChangeCount: number;
        increaseCount: number;
        weightedAssessorSum: number;
        weightedBorSum: number;
      }
    >();

    for (const row of classRows) {
      const rawClass = String(row.class ?? '').trim();
      if (!rawClass) continue;
      const normClass = rawClass.length === 5 && rawClass.endsWith('00') ? rawClass.slice(0, 3) : rawClass;
      if (!COOK_CLASS_LABELS[normClass]) continue;

      const bucket = classBuckets.get(normClass) ?? {
        decreaseCount: 0,
        noChangeCount: 0,
        increaseCount: 0,
        weightedAssessorSum: 0,
        weightedBorSum: 0,
      };
      const cnt = Number(row.cnt) || 0;
      if (row.result === 'Decrease') {
        bucket.decreaseCount += cnt;
        bucket.weightedAssessorSum += (Number(row.avg_assessor) || 0) * cnt;
        bucket.weightedBorSum += (Number(row.avg_bor) || 0) * cnt;
      } else if (row.result === 'No Change') {
        bucket.noChangeCount += cnt;
      } else if (row.result === 'Increase') {
        bucket.increaseCount += cnt;
      }
      classBuckets.set(normClass, bucket);
    }

    const byClass = Array.from(classBuckets.entries())
      .map(([classCode, b]) => {
        const totalCases = b.decreaseCount + b.noChangeCount + b.increaseCount;
        const winRatePct =
          totalCases > 0 ? Number(((b.decreaseCount / totalCases) * 100).toFixed(1)) : 0;
        const meanCut =
          b.weightedAssessorSum > 0
            ? Number(
                (((b.weightedAssessorSum - b.weightedBorSum) / b.weightedAssessorSum) * 100).toFixed(
                  1
                )
              )
            : 0;
        return {
          classCode,
          label: COOK_CLASS_LABELS[classCode],
          totalCases,
          decreaseCount: b.decreaseCount,
          noChangeCount: b.noChangeCount,
          increaseCount: b.increaseCount,
          winRatePct,
          meanGrantedReductionPct: meanCut,
        };
      })
      .filter((c) => c.totalCases >= 100)
      .sort((a, b) => b.totalCases - a.totalCases);

    // Yearly aggregation
    const yearMap = new Map<string, { decrease: number; total: number }>();
    for (const row of yearRows) {
      const yr = String(row.tax_year ?? '').trim();
      if (!yr) continue;
      const entry = yearMap.get(yr) ?? { decrease: 0, total: 0 };
      const cnt = Number(row.cnt) || 0;
      entry.total += cnt;
      if (row.result === 'Decrease') entry.decrease += cnt;
      yearMap.set(yr, entry);
    }
    const byYear = Array.from(yearMap.entries())
      .map(([taxYear, stats]) => ({
        taxYear,
        totalCases: stats.total,
        decreaseCount: stats.decrease,
        winRatePct: stats.total > 0 ? Number(((stats.decrease / stats.total) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => a.taxYear.localeCompare(b.taxYear));

    const payload = {
      source: 'Cook County Open Data — Board of Review Appeal Decision History (7pny-nedm)',
      sourceUrl:
        'https://datacatalog.cookcountyil.gov/Property-Taxation/Board-of-Review-Appeal-Decision-History/7pny-nedm',
      fetchedAt: new Date().toISOString(),
      taxYearsCovered: '2023–Present (Commercial & Industrial)',
      totalCommercialDecisions,
      decreaseCount,
      noChangeCount,
      increaseCount,
      observedWinRatePct,
      meanGrantedReductionPct,
      byClass,
      byYear,
    };

    cookBenchmarkCache = { data: payload, expiresAt: Date.now() + 15 * 60 * 1000 };
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to query Cook County BOR stats.';
    console.error('Error in /api/benchmarks/cook-county:', message);
    res.status(500).json({ error: message });
  }
});

// --- Live Public Tax Roll & Appeal Board Scrapers (Zero Fabricated Fields) ---

const NYC_BORO_MAP: Record<string, string> = {
  '1': 'Manhattan',
  '2': 'Bronx',
  '3': 'Brooklyn',
  '4': 'Queens',
  '5': 'Staten Island',
};

function inferNycAssetClass(
  bldgClass: string,
  taxClass: string
): 'Office' | 'Multifamily' | 'Industrial' | 'Retail' {
  const code = (bldgClass || '').toUpperCase();
  if (taxClass === '2' || code.startsWith('C') || code.startsWith('D')) return 'Multifamily';
  if (code.startsWith('E') || code.startsWith('F') || code.startsWith('G')) return 'Industrial';
  if (code.startsWith('K') || code.startsWith('H')) return 'Retail';
  return 'Office';
}

function inferCookAssetClass(classCode: string): 'Office' | 'Multifamily' | 'Industrial' | 'Retail' {
  const code = String(classCode || '').trim();
  if (code.startsWith('3') || code.startsWith('9')) return 'Multifamily';
  if (
    code.startsWith('6') ||
    code.startsWith('593') ||
    code.startsWith('580') ||
    code.startsWith('587') ||
    code.startsWith('589')
  ) {
    return 'Industrial';
  }
  if (
    code.startsWith('517') ||
    code.startsWith('522') ||
    code.startsWith('523') ||
    code.startsWith('526')
  ) {
    return 'Retail';
  }
  return 'Office';
}

function sanitizeSoqlString(raw: string): string {
  return raw.replace(/['";\\]/g, '').trim().slice(0, 60);
}

app.post('/api/scrape/nyc', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const borough = String(body.borough ?? '1');
    const taxClass = body.taxClass === '2' ? '2' : '4';
    const minValue = Math.max(1_000_000, Number(body.minMarketValue) || 10_000_000);
    const keyword = sanitizeSoqlString(String(body.keyword ?? ''));
    const rowLimit = Math.min(25, Math.max(5, Number(body.limit) || 15));

    const whereParts: string[] = [
      `curtaxclass='${taxClass}'`,
      `curmkttot > ${Math.round(minValue)}`,
      `curmkttot < 350000000`,
    ];
    if (borough !== 'ALL' && NYC_BORO_MAP[borough]) {
      whereParts.push(`boro='${borough}'`);
    }
    if (keyword) {
      const upper = keyword.toUpperCase();
      whereParts.push(
        `(upper(street_name) like '%${upper}%' OR upper(owner) like '%${upper}%')`
      );
    }

    const params = new URLSearchParams({
      $select:
        'parid,boro,block,lot,year,period,housenum_lo,street_name,zip_code,owner,bldg_class,curtaxclass,curmkttot,curacttot,curtxbtot,pymkttot,gross_sqft,yrbuilt',
      $where: whereParts.join(' AND '),
      // Order by year DESC, period DESC so period '3' (Final Roll) precedes period '1' (Tentative Roll)
      $order: 'year DESC, period DESC, curmkttot DESC',
      $limit: String(Math.min(75, rowLimit * 3)),
    });

    const endpointUrl = `https://data.cityofnewyork.us/resource/8y4t-faws.json?${params.toString()}`;
    const response = await fetch(endpointUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' },
    });

    if (!response.ok) {
      const errBody = await response.text();
      res.status(502).json({
        error: `NYC Open Data DOF endpoint returned HTTP ${response.status}: ${errBody.slice(0, 200)}`,
      });
      return;
    }

    const rawRows = (await response.json()) as Array<Record<string, unknown>>;
    const dedupedRows = dedupeLatestNycRollRows(rawRows);
    const records: Array<Record<string, unknown>> = [];

    for (const row of dedupedRows) {
      if (records.length >= rowLimit) break;
      const parid = String(row.parid ?? `${row.boro ?? '1'}-${row.block ?? '0'}-${row.lot ?? '0'}`);
      const boroName = NYC_BORO_MAP[String(row.boro ?? '1')] ?? 'Manhattan';
      const streetNum = String(row.housenum_lo ?? '').trim();
      const streetName = String(row.street_name ?? '').trim();
      const zip = String(row.zip_code ?? '').trim();
      const ownerName = String(row.owner ?? '').trim();
      const bldgClass = String(row.bldg_class ?? '').trim();
      const assetClass = inferNycAssetClass(bldgClass, taxClass);

      const curMkt = Math.round(Number(row.curmkttot) || 0);
      if (curMkt <= 0) continue;

      const curActTot = Math.round(Number(row.curacttot) || 0);
      const statutoryAssessedValue = curActTot > 0 ? curActTot : Math.round(curMkt * 0.45);

      // NYC RPTL §1805: read billable (transitional) assessed value from curtxbtot (0 = missing)
      const rawBillableAv = Math.round(Number(row.curtxbtot) || 0);
      const billableAssessedValue = rawBillableAv > 0 ? rawBillableAv : 0;

      // NEVER fabricate prior year value, gross SF, year built, NOI, vacancy, or expense ratio
      const rawPriorMkt = Math.round(Number(row.pymkttot) || 0);
      const priorAssessedValue = rawPriorMkt > 0 ? rawPriorMkt : 0;

      const rawGrossSqFt = Math.round(Number(row.gross_sqft) || 0);
      const grossSqFt = rawGrossSqFt > 0 ? rawGrossSqFt : 0;

      const rawYrBuilt = Math.round(Number(row.yrbuilt) || 0);
      const yearBuilt = rawYrBuilt >= 1800 && rawYrBuilt <= 2030 ? rawYrBuilt : 0;

      const nominalTaxRate = NYC_CLASS_TAX_RATES[taxClass];
      const effectiveTaxRate = Number((nominalTaxRate * 0.45).toFixed(3));
      const defaultCapRate =
        assetClass === 'Office' ? 7.25 : assetClass === 'Retail' ? 6.85 : assetClass === 'Industrial' ? 6.25 : 5.5;

      const address = [streetNum, streetName].filter(Boolean).join(' ') || `Parcel ${parid}`;
      const formattedAddress = `${address}, ${boroName}, NY${zip ? ` ${zip}` : ''}`;

      const yoyLabel =
        priorAssessedValue > 0
          ? `Observed YoY ${(((curMkt - priorAssessedValue) / priorAssessedValue) * 100).toFixed(1)}%`
          : 'Prior-year roll missing';
      const stageLabel = row.rollStage === 'final' ? 'Final Roll' : 'Tentative Roll';

      records.push({
        sourceId: `nyc-${parid}`,
        parcelId: formatNycBbl(row, '1'),
        name:
          address !== `Parcel ${parid}`
            ? `${address} (${ownerName ? ownerName.slice(0, 28) : boroName})`
            : `NYC Parcel ${parid}`,
        address: formattedAddress,
        jurisdiction: 'NYC',
        submarket: `${boroName} · Class ${taxClass} (${bldgClass || 'Unknown'})`,
        assetClass,
        grossSqFt,
        yearBuilt,
        assessedValue: curMkt,
        statutoryAssessedValue,
        billableAssessedValue,
        nominalTaxRate,
        localClassCode: bldgClass || undefined,
        rollStage: row.rollStage,
        priorAssessedValue,
        effectiveTaxRate,
        // Public tax rolls do not disclose private NOI, vacancy, or OpEx -> explicitly 0 (Missing)
        noi: 0,
        marketCapRate: defaultCapRate,
        vacancyRate: 0,
        expenseRatio: 0,
        ownerName: ownerName || 'Not Listed on Roll',
        taxYear: String(row.year ?? ''),
        rawSignal: `DOF ${String(row.year ?? '')} ${stageLabel} · Class ${taxClass} (${bldgClass || 'Unknown'}) · ${yoyLabel}`,
        sourceName: 'NYC Open Data — DOF Property Valuation (8y4t-faws)',
        sourceUrl:
          'https://data.cityofnewyork.us/City-Government/Property-Valuation-and-Assessment-Data-Tax-Classes/8y4t-faws',
        dataProvenance: {
          rollValue: 'observed',
          priorRollValue: priorAssessedValue > 0 ? 'observed' : 'missing',
          billableAssessedValue: billableAssessedValue > 0 ? 'observed' : 'missing',
          nominalTaxRate: 'estimated',
          localClassCode: bldgClass ? 'observed' : 'missing',
          grossSqFt: grossSqFt > 0 ? 'observed' : 'missing',
          yearBuilt: yearBuilt >= 1800 ? 'observed' : 'missing',
          noi: 'missing',
          vacancyRate: 'missing',
          expenseRatio: 'missing',
          marketCapRate: 'estimated',
        },
      });
    }

    res.json({
      source: 'NYC Open Data — Department of Finance (8y4t-faws)',
      fetchedAt: new Date().toISOString(),
      endpoint: 'https://data.cityofnewyork.us/resource/8y4t-faws.json',
      records,
      citations: [
        {
          title: 'NYC DOF Property Valuation & Assessment Data (8y4t-faws)',
          uri: 'https://data.cityofnewyork.us/City-Government/Property-Valuation-and-Assessment-Data-Tax-Classes/8y4t-faws',
        },
        {
          title: 'NYC Tax Commission Filing Rules (TC101 / TC201)',
          uri: 'https://www.nyc.gov/site/taxcommission/index.page',
        },
      ],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to scrape NYC DOF dataset.';
    console.error('Error in /api/scrape/nyc:', message);
    res.status(500).json({ error: message });
  }
});

app.post('/api/scrape/cook-county', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const resultFilter = String(body.resultFilter ?? 'ALL');
    const minAssessed = Math.max(100_000, Number(body.minAssessedValue) || 400_000);
    const keyword = sanitizeSoqlString(String(body.keyword ?? ''));
    const rowLimit = Math.min(25, Math.max(5, Number(body.limit) || 15));

    const whereParts: string[] = [
      `majorclass='Commercial and Industrial'`,
      `assessor_totalvalue > ${Math.round(minAssessed)}`,
    ];
    if (resultFilter === 'Decrease' || resultFilter === 'No Change') {
      whereParts.push(`result='${resultFilter}'`);
    }
    if (keyword) {
      const upper = keyword.toUpperCase();
      whereParts.push(
        `(upper(appellant) like '%${upper}%' OR upper(appellant_city) like '%${upper}%' OR upper(attorney_firmname) like '%${upper}%')`
      );
    }

    const params = new URLSearchParams({
      $where: whereParts.join(' AND '),
      $order: 'tax_year DESC, assessor_totalvalue DESC',
      $limit: String(rowLimit),
    });

    const endpointUrl = `https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json?${params.toString()}`;
    const response = await fetch(endpointUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' },
    });

    if (!response.ok) {
      const errBody = await response.text();
      res.status(502).json({
        error: `Cook County BOR Open Data returned HTTP ${response.status}: ${errBody.slice(0, 200)}`,
      });
      return;
    }

    const rows = (await response.json()) as Array<Record<string, unknown>>;
    const seenPins = new Set<string>();
    const records: Array<Record<string, unknown>> = [];

    for (const row of rows) {
      const pinDash = String(row.pin_dash ?? row.pin ?? '');
      if (!pinDash || seenPins.has(pinDash)) continue;
      seenPins.add(pinDash);

      const rawClassCode = String(row.class ?? '').trim();
      const classCode = rawClassCode || '591';
      const assetClass = inferCookAssetClass(classCode);
      const statutoryRatio = getStatutoryAssessmentRatio('Cook County', assetClass, rawClassCode || undefined);
      const ratioMultiplier = Math.round(1 / statutoryRatio);

      const assessorVal = Math.round(Number(row.assessor_totalvalue) || 0);
      const borVal = Math.round(Number(row.bor_totalvalue) || assessorVal);
      if (assessorVal <= 0) continue;

      const impliedMarketValue = Math.round(assessorVal * ratioMultiplier);
      const borMarketValue = Math.round(borVal * ratioMultiplier);
      const grantedReductionMkt = Math.max(0, impliedMarketValue - borMarketValue);
      const reductionPct =
        impliedMarketValue > 0 ? ((grantedReductionMkt / impliedMarketValue) * 100).toFixed(1) : '0.0';

      const appellant = String(row.appellant ?? 'Cook County Appellant').trim();
      const appellantState = String(row.appellant_state ?? '').trim().toUpperCase();
      const city = String(row.appellant_city ?? '').trim();
      const streetAddr = String(row.appellant_address ?? '').trim();
      const twpCode = String(row.township_code ?? '').trim();
      const attorneyFirm = String(row.attorney_firmname ?? '').trim();
      const resultStatus = String(row.result ?? 'Pending');
      const taxYear = String(row.tax_year ?? '');

      // Avoid showing out-of-state REIT mailing HQ as the Cook County parcel situs address
      const displayAddress =
        appellantState === 'IL' && streetAddr
          ? `${streetAddr}, ${city || 'Chicago'}, IL`
          : `Cook County Parcel PIN ${pinDash} (Twp ${twpCode || 'N/A'})`;

      const defaultCapRate = assetClass === 'Office' ? 8.1 : assetClass === 'Retail' ? 7.5 : 6.75;

      records.push({
        sourceId: `cook-${pinDash}`,
        parcelId: pinDash,
        name: `${appellant.slice(0, 42)} (PIN ${pinDash})`,
        address: displayAddress,
        jurisdiction: 'Cook County',
        submarket: `Township ${twpCode || 'N/A'} · Class ${classCode}`,
        assetClass,
        localClassCode: rawClassCode || undefined,
        // Cook BOR 7pny-nedm does NOT publish gross SF, year built, prior year FMV, or private NOI
        grossSqFt: 0,
        yearBuilt: 0,
        assessedValue: impliedMarketValue,
        statutoryAssessedValue: assessorVal,
        billableAssessedValue: 0,
        nominalTaxRate: 0,
        priorAssessedValue: 0,
        effectiveTaxRate: 5.05,
        noi: 0,
        marketCapRate: defaultCapRate,
        vacancyRate: 0,
        expenseRatio: 0,
        ownerName: appellant,
        attorneyFirm: attorneyFirm || undefined,
        taxYear,
        borResult: resultStatus,
        realizedReduction: grantedReductionMkt,
        rawSignal: `BOR ${taxYear}: ${resultStatus} · Class ${classCode} (${Math.round(statutoryRatio * 100)}%) · Assessor Assessed $${assessorVal.toLocaleString()} -> BOR $${borVal.toLocaleString()} (${reductionPct}% cut)`,
        sourceName: 'Cook County Open Data — BOR Appeal Decisions (7pny-nedm)',
        sourceUrl:
          'https://datacatalog.cookcountyil.gov/Property-Taxation/Board-of-Review-Appeal-Decision-History/7pny-nedm',
        dataProvenance: {
          rollValue: 'observed',
          priorRollValue: 'missing',
          billableAssessedValue: 'missing',
          nominalTaxRate: 'missing',
          localClassCode: rawClassCode ? 'observed' : 'missing',
          grossSqFt: 'missing',
          yearBuilt: 'missing',
          noi: 'missing',
          vacancyRate: 'missing',
          expenseRatio: 'missing',
          marketCapRate: 'estimated',
        },
      });
    }

    res.json({
      source: 'Cook County Open Data — Board of Review Decisions (7pny-nedm)',
      fetchedAt: new Date().toISOString(),
      endpoint: 'https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json',
      records,
      citations: [
        {
          title: 'Cook County Board of Review Appeal Decision History (7pny-nedm)',
          uri: 'https://datacatalog.cookcountyil.gov/Property-Taxation/Board-of-Review-Appeal-Decision-History/7pny-nedm',
        },
      ],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to scrape Cook County BOR dataset.';
    console.error('Error in /api/scrape/cook-county:', message);
    res.status(500).json({ error: message });
  }
});

// Texas live scraping intentionally disabled until official DCAD / HCAD / TCAD bulk export parsers are connected
app.post('/api/scrape/texas', (_req: Request, res: Response) => {
  res.status(501).json({
    error:
      'Texas automated roll scraping is disabled to prevent AI-fabricated appraisal records. Import verified parcels from official DCAD, HCAD, or TCAD bulk export CSVs via Add Property.',
  });
});

// --- Yardi / MRI T12 & Rent Roll Zero-Entry AI Extractor ---
app.post('/api/avm/parse-t12', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const textContent = String(body.textContent ?? '').trim();
    const fileBase64 = String(body.fileBase64 ?? '').trim();
    const mimeType = String(body.mimeType ?? 'application/pdf').trim();
    const propertyName = String(body.propertyName ?? 'Commercial Asset');
    const jurisdiction = String(body.jurisdiction ?? 'NYC');

    if (!textContent && !fileBase64) {
      res.status(400).json({ error: 'Provide either T12/rent roll text or an uploaded PDF/CSV file.' });
      return;
    }

    const ai = getGeminiClient();

    const extractionPrompt = `You are a forensic commercial real estate tax accountant parsing an operating statement (T12 / Yardi / MRI / RealPage) or rent roll for a property tax appeal in ${jurisdiction} (${propertyName}).

Extract exact dollar figures from the document ONLY — never invent missing line items.
IMPORTANT FOR TAX-LOADED CAPITALIZATION:
- "normalizedNoi" MUST be **Pre-Tax Net Operating Income** (Effective Gross Income minus Operating Expenses EXCLUDING Real Estate Property Taxes, minus recurring TI/LC reserve if documented). That way Pre-Tax NOI can be divided cleanly by (Market Cap Rate + Effective Tax Rate).
- Isolate Real Estate Taxes separately in "realEstateTaxes".
- Identify physical/economic vacancy + free rent concessions.
- Estimate tenant NNN / tax reimbursement share ("nnnRecoveryPct", 0-100) from reimbursement lines or rent roll footnotes (0 if no recovery lines exist).

Return strict JSON matching the schema.`;

    const parts: Array<Record<string, unknown>> = [{ text: extractionPrompt }];
    if (textContent) {
      parts.push({ text: `\n--- DOCUMENT TEXT ---\n${textContent.slice(0, 32000)}` });
    }
    if (fileBase64) {
      parts.push({
        inlineData: {
          mimeType: mimeType || 'application/pdf',
          data: fileBase64,
        },
      });
    }

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction:
            'You are a CPA specializing in commercial real estate property tax certiorari accounting (NYC TC201/RPIE, Cook County BOR Income & Expense, Texas ARB T12). Extract precise numerical figures strictly from the uploaded document.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              grossPotentialRent: { type: Type.NUMBER },
              vacancyAndConcessions: { type: Type.NUMBER },
              effectiveGrossIncome: { type: Type.NUMBER },
              operatingExpensesExTax: { type: Type.NUMBER },
              realEstateTaxes: { type: Type.NUMBER },
              tiLcReserve: { type: Type.NUMBER },
              normalizedNoi: {
                type: Type.NUMBER,
                description: 'Pre-tax NOI = EGI - Operating Expenses (ex-tax) - TI/LC Reserve.',
              },
              impliedVacancyRate: { type: Type.NUMBER },
              impliedExpenseRatio: { type: Type.NUMBER },
              nnnRecoveryPct: { type: Type.NUMBER },
              keyFindings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              auditNotes: { type: Type.STRING },
            },
            required: [
              'grossPotentialRent',
              'vacancyAndConcessions',
              'effectiveGrossIncome',
              'operatingExpensesExTax',
              'realEstateTaxes',
              'tiLcReserve',
              'normalizedNoi',
              'impliedVacancyRate',
              'impliedExpenseRatio',
              'nnnRecoveryPct',
              'keyFindings',
              'auditNotes',
            ],
          },
        },
      })
    );

    const parsedText = (response.text ?? '').trim();
    if (!parsedText) {
      res.status(502).json({ error: 'Model returned empty extraction output.' });
      return;
    }

    res.json({ extraction: JSON.parse(parsedText) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse T12 / rent roll document.';
    console.error('Error in /api/avm/parse-t12:', message);
    res.status(500).json({ error: message });
  }
});

// --- Observed Peer Roll Assessments ONLY (Uniformity / Equity — ZERO Fabricated Sales or Distances) ---
app.post('/api/comps/discover', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const jurisdiction = String(body.jurisdiction ?? 'NYC');
    const submarket = String(body.submarket ?? '');
    const assetClass = String(body.assetClass ?? 'Office');
    const assessedValue = Math.max(1_000_000, Number(body.assessedValue) || 25_000_000);
    const subjectParcelId = String(body.parcelId ?? '');

    if (jurisdiction === 'NYC') {
      const buildingClass = String(body.buildingClass ?? body.localClassCode ?? '').trim();
      const classPrefix = extractBuildingClassPrefix(buildingClass);
      if (!classPrefix) {
        res.json({
          source: 'NYC Open Data — DOF Observed Assessment Roll Peers (8y4t-faws)',
          comps: [],
          note: 'Subject NYC building class (e.g., O4, O6, K4, E1) is required to match comparable building types and prevent comparing offices with garages or hotels. No mixed-type peers were returned.',
          citations: [],
        });
        return;
      }

      const boroCode = submarket.toLowerCase().includes('brooklyn')
        ? '3'
        : submarket.toLowerCase().includes('queens')
          ? '4'
          : submarket.toLowerCase().includes('bronx')
            ? '2'
            : '1';
      const taxClass = assetClass === 'Multifamily' ? '2' : '4';
      const minVal = Math.round(assessedValue * 0.45);
      const maxVal = Math.round(assessedValue * 1.55);

      const requestedTaxYear = sanitizeSoqlString(String(body.taxYear ?? ''));
      const requestedRollStage =
        body.rollStage === 'final' || body.rollStage === 'tentative' ? body.rollStage : null;

      const whereParts = [
        `boro='${boroCode}'`,
        `curtaxclass='${taxClass}'`,
        `upper(bldg_class) like '${classPrefix}%'`,
        `curmkttot >= ${minVal}`,
        `curmkttot <= ${maxVal}`,
        `gross_sqft > 10000`,
      ];
      if (requestedTaxYear) {
        whereParts.push(`year='${requestedTaxYear}'`);
      }
      if (requestedRollStage) {
        whereParts.push(`period='${requestedRollStage === 'final' ? '3' : '1'}'`);
      }

      const params = new URLSearchParams({
        $select:
          'parid,boro,block,lot,year,period,housenum_lo,street_name,bldg_class,curmkttot,gross_sqft,yrbuilt',
        $where: whereParts.join(' AND '),
        $order: 'year DESC, period DESC, curmkttot ASC',
        $limit: '40',
      });
      const url = `https://data.cityofnewyork.us/resource/8y4t-faws.json?${params.toString()}`;
      const resp = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' },
      });
      if (!resp.ok) {
        throw new Error(`NYC DOF peer assessment lookup failed with HTTP ${resp.status}`);
      }
      const rawRows = (await resp.json()) as Array<Record<string, unknown>>;
      const deduped = dedupeLatestNycRollRows(rawRows);

      // Enforce single consistent year and roll stage (matching subject if supplied, else latest observed)
      const targetYear = requestedTaxYear || String(deduped[0]?.year ?? '');
      const targetStage = requestedRollStage || deduped[0]?.rollStage || 'final';

      const comps: Array<Record<string, unknown>> = [];

      for (const row of deduped) {
        const bbl = formatNycBbl(row, boroCode);
        if (bbl === subjectParcelId) continue;

        const rowBldgClass = String(row.bldg_class ?? '').trim().toUpperCase();
        if (!rowBldgClass.startsWith(classPrefix)) continue;
        if (targetYear && String(row.year ?? '') !== targetYear) continue;
        if (row.rollStage !== targetStage) continue;

        const mkt = Math.round(Number(row.curmkttot) || 0);
        const sf = Math.round(Number(row.gross_sqft) || 0);
        if (mkt <= 0 || sf <= 0) continue;

        const rollPsf = Math.round(mkt / sf);
        const yrBuiltRaw = Math.round(Number(row.yrbuilt) || 0);
        const addr = [String(row.housenum_lo ?? '').trim(), String(row.street_name ?? '').trim()]
          .filter(Boolean)
          .join(' ');

        // ONLY observed fields from NYC DOF 8y4t-faws — ZERO synthetic sale price, distance, cap rate, or adjustment
        comps.push({
          id: `nyc-peer-${bbl}`,
          kind: 'peer_assessment',
          parcelId: bbl,
          address: addr || `BBL ${bbl}`,
          neighborhood: NYC_BORO_MAP[String(row.boro ?? boroCode)] ?? 'Manhattan',
          distanceMiles: null,
          grossSqFt: sf,
          rollMarketValue: mkt,
          assessedPerSqFt: rollPsf,
          salePricePerSqFt: null,
          capRate: null,
          buildingClass: rowBldgClass,
          localClassCode: rowBldgClass,
          rollStage: row.rollStage,
          taxYear: String(row.year ?? ''),
          yearBuilt: yrBuiltRaw >= 1800 && yrBuiltRaw <= 2030 ? yrBuiltRaw : null,
          adjustmentPct: 0,
          sourceLabel: `NYC DOF ${String(row.year ?? '')} ${row.rollStage === 'final' ? 'Final' : 'Tentative'} (8y4t-faws)`,
          provenance: 'observed',
        });
        if (comps.length >= 6) break;
      }

      res.json({
        source: `NYC Open Data — DOF Observed Assessment Roll Peers (${classPrefix}-class · ${targetYear || 'Latest'} ${targetStage})`,
        comps,
        citations: [
          {
            title: 'NYC DOF Property Valuation & Assessment Data (8y4t-faws)',
            uri: 'https://data.cityofnewyork.us/City-Government/Property-Valuation-and-Assessment-Data-Tax-Classes/8y4t-faws',
          },
        ],
      });
      return;
    }

    if (jurisdiction === 'Cook County') {
      const subjectClassCode = String(body.localClassCode ?? body.buildingClass ?? '').trim() || undefined;
      const subjectAssetClass =
        assetClass === 'Multifamily' || assetClass === 'Industrial' || assetClass === 'Retail'
          ? assetClass
          : 'Office';
      const subjectRatio = getStatutoryAssessmentRatio('Cook County', subjectAssetClass, subjectClassCode);
      const subjectMultiplier = Math.round(1 / subjectRatio);
      const minAssessed = Math.max(150_000, Math.round((assessedValue / subjectMultiplier) * 0.4));
      const maxAssessed = Math.round((assessedValue / subjectMultiplier) * 1.6);

      const params = new URLSearchParams({
        $where: `majorclass='Commercial and Industrial' AND result='Decrease' AND assessor_totalvalue >= ${minAssessed} AND assessor_totalvalue <= ${maxAssessed}`,
        $order: 'tax_year DESC, bor_totalvalue ASC',
        $limit: '18',
      });
      const url = `https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json?${params.toString()}`;
      const resp = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' },
      });
      if (!resp.ok) {
        throw new Error(`Cook County BOR peer lookup failed with HTTP ${resp.status}`);
      }
      const rows = (await resp.json()) as Array<Record<string, unknown>>;
      const seen = new Set<string>();
      const comps: Array<Record<string, unknown>> = [];

      for (const row of rows) {
        const pin = String(row.pin_dash ?? row.pin ?? '');
        if (!pin || pin === subjectParcelId || seen.has(pin)) continue;
        seen.add(pin);

        const classCode = String(row.class ?? '').trim() || '591';
        const peerAssetClass = inferCookAssetClass(classCode);
        const peerRatio = getStatutoryAssessmentRatio('Cook County', peerAssetClass, classCode);
        const peerMultiplier = Math.round(1 / peerRatio);

        const assessorFmv = Math.round((Number(row.assessor_totalvalue) || 0) * peerMultiplier);
        const borFmv = Math.round((Number(row.bor_totalvalue) || 0) * peerMultiplier);
        if (assessorFmv <= 0 || borFmv <= 0) continue;

        const borCutPct = Number((((assessorFmv - borFmv) / assessorFmv) * 100).toFixed(1));
        const appellantState = String(row.appellant_state ?? '').trim().toUpperCase();
        const street = String(row.appellant_address ?? '').trim();
        const city = String(row.appellant_city ?? 'Chicago').trim();
        const twpCode = String(row.township_code ?? '');
        const peerAddress =
          appellantState === 'IL' && street
            ? `${street}, ${city}, IL`
            : `Cook County PIN ${pin} (Twp ${twpCode || 'N/A'})`;

        // Cook BOR 7pny-nedm has NO square footage -> DO NOT fabricate SF or $/SF!
        comps.push({
          id: `cook-peer-${pin}`,
          kind: 'peer_assessment',
          parcelId: pin,
          address: peerAddress,
          neighborhood: `Twp ${twpCode || 'N/A'} · Class ${classCode}`,
          distanceMiles: null,
          grossSqFt: null,
          rollMarketValue: assessorFmv,
          borFinalMarketValue: borFmv,
          borReductionPct: borCutPct,
          assessedPerSqFt: null,
          salePricePerSqFt: null,
          capRate: null,
          buildingClass: classCode,
          localClassCode: classCode,
          yearBuilt: null,
          adjustmentPct: 0,
          sourceLabel: 'Cook County BOR Decisions (7pny-nedm)',
          provenance: 'observed',
        });
        if (comps.length >= 6) break;
      }

      res.json({
        source: 'Cook County Open Data — BOR Observed Reduction Precedents (7pny-nedm)',
        comps,
        citations: [
          {
            title: 'Cook County Board of Review Decision History (7pny-nedm)',
            uri: 'https://datacatalog.cookcountyil.gov/Property-Taxation/Board-of-Review-Appeal-Decision-History/7pny-nedm',
          },
        ],
      });
      return;
    }

    res.status(501).json({
      error:
        'Automated Texas §42.26 peer roll discovery is disabled until official DCAD / HCAD / TCAD bulk export datasets are connected. AI-generated comparables are not permitted.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to discover county peer roll records.';
    console.error('Error in /api/comps/discover:', message);
    res.status(500).json({ error: message });
  }
});

// --- Verified Recorded Deed Sales ONLY (NYC DOF Annualized Sales usep-8jbt) ---
app.post('/api/sales/discover', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const jurisdiction = String(body.jurisdiction ?? 'NYC');
    const submarket = String(body.submarket ?? '');
    const assetClass = String(body.assetClass ?? 'Office');
    const assessedValue = Math.max(1_000_000, Number(body.assessedValue) || 25_000_000);

    if (jurisdiction !== 'NYC') {
      res.json({
        source: `${jurisdiction} Verified Deed Sales`,
        sales: [],
        droppedPortfolioCount: 0,
        note:
          jurisdiction === 'Texas'
            ? 'Texas is a non-disclosure state — recorded deed prices are not published in public CAD rolls. Enter verified CoStar / closing statement sales manually.'
            : 'Cook County Recorder deed sales bulk feed is not yet connected. Enter verified arm’s-length commercial sales manually.',
        citations: [],
      });
      return;
    }

    const buildingClass = String(body.buildingClass ?? body.localClassCode ?? '').trim();
    const classPrefix = extractBuildingClassPrefix(buildingClass);
    if (!classPrefix) {
      res.json({
        source: 'NYC Open Data — DOF Annualized / Rolling Deed Sales (usep-8jbt)',
        sales: [],
        droppedPortfolioCount: 0,
        note: 'Subject NYC building class (e.g., O4, O6, K4) is required to filter recorded deed sales to matching building types. No mixed-type sales were returned.',
        citations: [],
      });
      return;
    }

    const boroCode = submarket.toLowerCase().includes('brooklyn')
      ? '3'
      : submarket.toLowerCase().includes('queens')
        ? '4'
        : submarket.toLowerCase().includes('bronx')
          ? '2'
          : '1';
    const taxClass = assetClass === 'Multifamily' ? '2' : '4';
    const minPrice = Math.max(2_000_000, Math.round(assessedValue * 0.25));
    const maxPrice = Math.round(assessedValue * 2.5);

    // Fetch a wider window (60 rows) so multi-BBL portfolio sales sharing identical (sale_price, sale_date)
    // can be detected and excluded before selecting up to 6 clean comparable sales.
    const params = new URLSearchParams({
      $where: `borough='${boroCode}' AND tax_class_at_time_of_sale='${taxClass}' AND upper(building_class_at_time_of) like '${classPrefix}%' AND sale_price >= ${minPrice} AND sale_price <= ${maxPrice} AND gross_square_feet > 5000`,
      $order: 'sale_date DESC',
      $limit: '60',
    });

    const url = `https://data.cityofnewyork.us/resource/usep-8jbt.json?${params.toString()}`;
    const resp = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Cadastral-Tax-Intelligence/1.0' },
    });

    if (!resp.ok) {
      throw new Error(`NYC DOF Annualized Sales API returned HTTP ${resp.status}`);
    }

    const rows = (await resp.json()) as Array<Record<string, unknown>>;
    const { sales: cleanSales, droppedPortfolioCount } = filterNycPortfolioSales(
      rows,
      classPrefix,
      boroCode
    );

    const sales = cleanSales.slice(0, 6).map((item) => {
      const yrRaw = Math.round(Number(item.row.year_built) || 0);
      return {
        id: `nyc-sale-${item.bbl}-${item.saleDate}`,
        kind: 'verified_sale',
        parcelId: item.bbl,
        address: String(item.row.address ?? `BBL ${item.bbl}`).trim(),
        neighborhood: String(item.row.neighborhood ?? NYC_BORO_MAP[boroCode] ?? '').trim(),
        distanceMiles: null,
        grossSqFt: item.grossSqFt,
        salePrice: item.salePrice,
        salePricePerSqFt: item.salePricePerSqFt,
        saleDate: item.saleDate || 'Recorded',
        assessedPerSqFt: null,
        buildingClass: item.buildingClass || undefined,
        localClassCode: item.buildingClass || undefined,
        capRate: null,
        yearBuilt: yrRaw >= 1800 && yrRaw <= 2030 ? yrRaw : null,
        adjustmentPct: 0,
        sourceLabel: 'NYC DOF Rolling Sales (usep-8jbt)',
        provenance: 'observed',
      };
    });

    const note =
      droppedPortfolioCount > 0
        ? `Matched building class prefix "${classPrefix}". Dropped ${droppedPortfolioCount} multi-parcel portfolio sale ${
            droppedPortfolioCount === 1 ? 'row' : 'rows'
          } (identical sale price & date across multiple BBLs) to prevent inflated $/SF.`
        : `Matched building class prefix "${classPrefix}". 0 multi-parcel portfolio sale rows dropped.`;

    res.json({
      source: `NYC Open Data — DOF Annualized / Rolling Deed Sales (${classPrefix}-class · usep-8jbt)`,
      sales,
      droppedPortfolioCount,
      note,
      citations: [
        {
          title: 'NYC DOF Citywide Annualized Calendar Sales (usep-8jbt)',
          uri: 'https://data.cityofnewyork.us/City-Government/NYC-Citywide-Annualized-Calendar-Sales-Update/usep-8jbt',
        },
        {
          title: 'NYC ACRIS Official Deed & Mortgage Records',
          uri: 'https://a836-acris.nyc.gov/CP/',
        },
      ],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch verified deed sales.';
    console.error('Error in /api/sales/discover:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadastral server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cadastral server:', err);
  process.exit(1);
});
