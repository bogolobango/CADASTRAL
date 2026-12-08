# Data Factory Startup Shortlist

Dec 4, 2026 · @Jim Stephen

## Bottom line

Build the **Commercial Property Tax Appeal Factory** first. It is the only idea here where the operation pays you on day one (contingency fees) while it manufactures a dataset nobody else owns: assessment-to-outcome history by jurisdiction, property type and argument.

- **Why it wins on your constraints:** no capital needed, buyers feel the savings in one tax bill, and the public data is messy enough that cleaning it is the moat. Cook County's Board of Review alone cut commercial assessed values by $5.56B (17%) in a single tax year ([BOR Steele Report](https://www.cookcountyboardofreview.com/sites/g/files/ywwepo261/files/document/file/2023-09/Steele%20Report.pdf)).
- **Why now, for you:** you live in the NYC market, and the appeal window for the 2027/28 roll opens with the tentative roll in January and closes around March 1 for most commercial classes. Confirm exact dates on the NYC Tax Commission site. That is a 10-week sprint to first revenue.
- **Runner-up:** the **Payer Rule-to-Denial Graph**. Highest long-term moat, and it overlaps directly with your Appeal Engine thinking. Slower first dollar because healthcare buyers run longer cycles.
- **Third:** **Commercial Lines Rate Filing Intelligence** for MGAs. Clean data-product motion that matches your Datavations playbook, but S&P and ZestyAI are circling.

The other five are real businesses with weaker moats or crowded fields. They are scored below so you can see why they lost.

## Scorecard

&#91;embedded content: Scores assigned in this analysis · December 2026\]

The top three get deep dives below. The bottom three lose on moat: their raw data is already structured by a regulator or resold by several vendors.

## Idea profiles

Scores are 1 to 10 on **Moat** (how hard the data is to replicate after year two), **Speed** (days to first paying customer for a solo, unfunded founder) and **Market** (size of the reachable spend). Ordered by total score.

### 1. Commercial Property Tax Appeal Factory (Moat 7 · Speed 9 · Market 7)

Run contingency-fee assessment appeals for mid-market commercial owners, and turn every filing and decision into a jurisdiction-level win model nobody else has.

- **Data sources:** county assessor rolls, sales and permit records, appeal board decision files ([Cook County BOR decision history](https://catalog.data.gov/dataset/board-of-review-appeal-decision-history) is open; most counties publish PDFs or nothing), NYC DOF rolls and income filings. Messy because every county uses its own schema, class codes and calendar.
- **Proprietary product:** outcome data you generate yourself: which arguments, comps and income approaches win in which jurisdiction, at what reduction. Later sold as "post-acquisition reassessment risk" scores to CRE lenders and buyers.
- **Buyer and value:** owners of $5M to $200M properties (multifamily, industrial, retail, office). Contingency appeals typically charge 25 to 40% of savings ([fee ranges](https://epta.pages.dev/resources/property-tax-appeal-cost)). A $40M office tower overassessed 10% at a 3% effective rate is $120K a year of savings; your 30% is $36K per property.
- **Moat 7:** outcome history compounds and is not published anywhere. Not a 9 because big tax consultancies (Ryan, O'Connor) hold their own files.
- **Speed 9:** owners already buy on contingency, so there is no budget fight. Seasonal windows force urgency.
- **Market 7:** US property tax hit $826.8B in 2025 ([NAHB](https://eyeonhousing.org/2026/03/state-local-property-tax-revenue-rises-past-210-billion-in-the-fourth-quarter/)); commercial pays a disproportionate share.

### 2. Payer Rule-to-Denial Graph (Moat 8 · Speed 7 · Market 7)

Track every payer policy, prior-auth list and bulletin change, map it to the codes it touches, then join it to customers' remittance data so you can predict which change will spike denials.

- **Data sources:** payer medical and reimbursement policies, prior-auth code lists, provider manuals and newsletters (changes land on six different page types per payer, per [Visualping's monitoring study](https://visualping.io/blog/track-prior-authorization-changes)), CMS coverage determinations, state Medicaid MCO bulletins. PDFs, no schema, silent edits.
- **Proprietary product:** the policy-change-to-denial link, built from customers' 835 remits. No public source has it.
- **Buyer and value:** RCM and billing companies, specialty groups, behavioral health orgs. Initial denial rate was 10.63% in H1 2026 ([Kodiak via TechTarget](https://www.techtarget.com/revcyclemanagement/news/366651012/Insurers-deny-less-just-to-claw-back-more-later-analysis)) and each appeal costs about $57 to work ([HFMA](https://www.hfma.org/reference/what-is-denials-management/)). A billing company working $300M of claims that avoids one point of denials saves $3M of delayed cash and roughly $150K+ of rework.
- **Moat 8:** the remit join compounds with every customer. **Speed 7:** pains are acute but healthcare procurement and BAAs slow you. **Market 7:** denial rework alone costs providers over $20B a year ([Experian](https://www.experian.com/content/dam/noindex/na/us/healthcare/state-of-claims-2026.pdf)).

### 3. Commercial Lines Rate Filing Intelligence (Moat 6 · Speed 7 · Market 6)

Extract the actual rating factors, rule changes and rate moves from SERFF filings for commercial lines and sell a line-by-state feed to MGAs, fronting carriers and wholesalers.

- **Data sources:** [SERFF Filing Access](https://content.naic.org/industry/serff) plus non-SERFF state portals. Carriers file 500,000+ filings a year and the largest packages have run past 300,000 pages ([ZestyAI](https://zesty.ai/resource/insurance-filings-overlooked-dataset-competitive-advantage)).
- **Proprietary product:** normalized factor tables (class, territory, limit relativities) tracked across amendments, plus effective-date timelines.
- **Buyer and value:** MGAs wrote $108.7B of direct premium in 2025 ([AM Best via Risk & Insurance](https://riskandinsurance.com/mga-premiums-hit-108-7-billion-in-2025-as-capacity-scrutiny-tightens/)). A 1-point pricing improvement on a $50M book is $500K of margin a year; a product launch weeks faster is worth more.
- **Moat 6:** extracted history compounds, but filings are public and S&P sells a version ([SNL Product Filings](https://www.marketplace.spglobal.com/en/datasets/snl-insurance-product-filings-%281733129635%29)). **Speed 7:** actuaries already do this by hand, so a sample sells. **Market 6:** high value per buyer, few hundred buyers.

### 4. Franchise Operator Graph (Moat 5 · Speed 7 · Market 5)

Parse state FDD filings into brand failure, transfer and closure rates plus a graph of multi-unit operators, for SBA lenders, franchise PE and suppliers.

- **Data sources:** FDDs from state registries (California, Minnesota, Wisconsin and others), Item 19 performance claims, Item 20 outlet tables and franchisee lists, SBA loan-level data. Scanned PDFs, inconsistent tables.
- **Product and value:** the operator graph (who owns 20+ units across brands) for lenders and acquirers. Lenders lean hard on Item 19 data: 97% say it makes a loan more likely ([FRANdata report](https://southafrica.franchising.com/articles/franchisors_providing_financial_disclosure_at_highest_rate_ever.html)).
- **Why it scores lower:** [FRANdata](https://www.frandata.com/wp-content/uploads/2016/09/FRANdata-Lender-Solutions_FUND-Subscription_Data-1.pdf) already holds 40,000+ franchise documents and is the IFA's research partner. The operator graph is your only real wedge.

### 5. Hospital and ASC Capital Project Pipeline (Moat 6 · Speed 6 · Market 5)

Turn certificate-of-need applications, bond offering documents and health system board minutes into an equipment-level project feed (MRI counts, cath labs, bed adds) for med-tech sales teams and healthcare construction.

- **Data sources:** state CON dockets (e.g. [Tennessee](https://www.tn.gov/hfc/publication-and-reports/certificate-of-need-status-reports.html), [Washington](https://doh.wa.gov/node/14447)), EMMA official statements, board minutes. Only about two-thirds of states run CON, and every portal differs.
- **Value:** a capital equipment rep who hears about a $4M imaging buy 12 months early wins it. **Why lower:** [Revista](https://revistamed.com/tag/hospital-construction-data) owns the real estate angle; equipment-level intent is narrower and CON coverage has gaps (Texas has none).

### 6. Private Credit Mark Dispersion Monitor (Moat 4 · Speed 6 · Market 6)

Score how differently BDCs mark the same loan, as a manager honesty signal for RIAs and OCIOs buying non-traded BDCs.

- **Data sources:** SEC's [BDC data sets](https://www.sec.gov/data-research/bdc-data-sets) of XBRL schedules of investments. Lenders marked the same Pluralsight loan anywhere from 83.5 to 97 ([FTI](https://www.fticonsulting.com/-/media/files/insights/articles/2024/oct/private-credit.pdf)).
- **Why it loses:** the SEC already structures the data, and [Preqin](https://preqin.com/solutions/private-credit), [Solve](https://solvefixedincome.com/resources/bdc-filing-season-week-ended-may-22-2026/), Advantage Data, Octus and PitchBook all sell it. Fits your financial services network, but there is no messy-data moat left.

### 7. UCC Lender Displacement Signals (Moat 3 · Speed 8 · Market 5)

Alert equipment finance and ABL lenders when a competitor's lien is aging out or a borrower is stacking new filings.

- **Fast cash, no moat.** UCC data is bought and resold widely ([ProvenProspects](https://crunchbase.com/organization/provenprospects-inc), [LeadX](https://equipmentfinancenews.com/?p=13385), Wolters Kluwer). Good as a side income stream, not a company.

### 8. Data Center Pipeline and Local Permitting Risk (Moat 3 · Speed 4 · Market 8)

Track large-load projects through zoning agendas, utility filings and queues.

- **Huge market, already taken.** [Cleanview](https://cleanview.co/products/data-center-tracker), Latitude Intelligence, Wood Mackenzie, Enverus and IIR track projects; [Heatmap Pro](https://heatmap.news/st/Landing_Subscription) calls all 3,100+ counties for opposition data. Buyers are enterprise and slow. Skip unless you find a narrow vendor-sales niche nobody serves.

## Deep dive 1: Commercial Property Tax Appeal Factory

The wedge is a service that pays for itself; the company is the outcome dataset it leaves behind. Target: 10 signed properties in NYC before the March 2027 deadline.

### Market size

| Layer | Estimate | Method |
| --- | --- | --- |
| TAM, appeal fees | \~$1.2B a year | $826.8B US property tax (2025) × \~30% commercial and industrial share × 20% of that value appealable × 8% average reduction = \~$4B savings; × 30% fee |
| SAM, years 1 to 2 | \~$140M a year | NYC, Cook County and Texas metros, assumed \~12% of US commercial property tax, same funnel math |
| Data upside (not counted above) | Lender and acquirer risk scores | Reassessment risk after a sale, assessment forecasts for budgets, sold per property or per seat |

All shares and rates above are my working assumptions, not sourced figures. The anchor that is sourced: Cook County's Board of Review handled 32,662 commercial appeals in one year and cut commercial values 17% ([Steele Report](https://www.cookcountyboardofreview.com/sites/g/files/ywwepo261/files/document/file/2023-09/Steele%20Report.pdf)). Over-assessment is routine, not rare.

### GTM to the first 5 to 10 customers

**Personas, in order of speed:**

1. **Owner-operators and syndicators with 5 to 50 properties** (multifamily, industrial, neighborhood retail). Too small for Ryan's attention, big enough that savings matter. Buyer: principal or CFO.
2. **Property managers** who manage for many owners. They are a channel: one PM relationship can bring 20 buildings. Offer 10% of your fee as a referral.
3. **Property tax attorneys and consultants.** Partner and early cash buyer: they pay for vetted, evidence-ready leads during filing season.

**The offer:** a free "over-assessment scan" of their portfolio in 48 hours: each property's assessment move against 5 to 10 comparables, estimated savings, and a yes or no on whether to file. Engagement is 25 to 30% of first-year savings, nothing if no reduction. Add a $750 per-property evidence fee, credited against the contingency, to fix the cash lag.

**How you run it as a vibecoder who has sold data before:**

1. **Week 1 to 2:** pull NYC Open Data property valuation and assessment files plus ACRIS deeds. Build a scorer: year-over-year assessment change against comparables by class, neighborhood and size. A notebook and a spreadsheet are enough; no app yet.
2. **Week 3:** resolve owning LLCs to people (NY DOS records, ACRIS mortgage signatories, LinkedIn). This is your Teardown Engine motion pointed at buildings.
3. **Week 3 to 8:** outreach to 300 owners with one property-specific number in the subject line: "212 W 34th: assessed +14%, comparables +3%". Run it the way you ran data prospecting: 40 conversations, 10 scans, 5 signed.
4. **Filing:** partner with one licensed NYC tax certiorari attorney on a revenue split. You own the client, the data and the evidence packet; they sign and appear. Many jurisdictions restrict who may represent entity-owned property, and Texas requires registered consultants. Verify each state's rule before you file anywhere.
5. **After the deadline:** repeat in Texas (spring protest season) and Cook County (rolling township calendar). Seasonality across markets smooths cash.

### Early data moat

Every case writes rows nobody else has: the assessment, the evidence you filed (income, comps, argument type), the hearing body, the outcome, the reduction and the days to decision. After 200 cases you can say which arguments win in which borough for which building class. That compounds three ways:

- **Better case selection.** You file only winnable cases, so win rate climbs and cost per signed property falls.
- **Recurring revenue.** Assessments reset every year, so a client is monitored and re-filed annually.
- **A second product.** Lenders and acquirers pay to know the reassessment hit after a purchase. That turns a service business into a data business with your outcome history as the asset.

### Key risks and fast de-risking

| Risk | What breaks | De-risk in 2 weeks |
| --- | --- | --- |
| Licensing and unauthorized practice | You cannot file, or fees are void | Sign the attorney partner before outreach; one call to a NYC tax certiorari firm settles the model |
| Cash lag | Reductions and refunds land months after filing | Evidence fee per property; sell lead packets to firms for cash in season |
| Owners already have a tax rep | Low conversion at the top of the market | Aim at portfolios under $200M; ask "who filed last year?" in the first call |
| Seasonal deadlines | Miss the window, wait a year | Start the NYC scan this month; line up Texas and Cook calendars next |
| Data gaps in some counties | Comparables are thin | Start where data is open (NYC, Cook); file records requests elsewhere early |

**Kill test:** score 200 NYC commercial properties, get 30 owner conversations and 5 signed engagement letters by February 1, 2027. Miss that by half and move to idea 2.

## Deep dive 2: Payer Rule-to-Denial Graph

Policy tracking is a commodity; knowing which policy change will cost a billing company money next month is not. Start in behavioral health, where your Appeal Engine work already points, and sell to billing companies first because they buy faster than hospitals.

### Market size

| Layer | Estimate | Method |
| --- | --- | --- |
| TAM | \~$550M a year | \~6,000 US hospitals × $60K + \~1,500 third-party billing companies × $48K + \~10,000 specialty groups × $12K |
| SAM, beachhead | \~$20M a year | \~400 behavioral health and specialty billing companies × $48K |
| Value pool it sits on | $20B+ a year | Provider spend on denial rework alone ([Experian State of Claims 2026](https://www.experian.com/content/dam/noindex/na/us/healthcare/state-of-claims-2026.pdf)) |

Counts of billing companies and specialty groups, and all prices, are my assumptions. Sourced context: initial denials ran 10.63% in H1 2026 while commercial final denials rose 9.1% to 2.89% ([Healthcare Finance News](https://www.healthcarefinancenews.com/news/lower-denials-do-not-lead-improved-cash-performance-hospitals)). Payers deny less up front and claw back more later, which makes early warning worth more.

### GTM to the first 5 to 10 customers

**Personas:**

1. **Owner or COO of a behavioral health billing company** (20 to 200 staff, ABA, IOP, SUD clients). Their margin is their denial rate.
2. **RCM director at a multi-site behavioral or specialty group.**
3. **Denials manager** who lives in payer portals and will champion anything that saves them the Monday scramble.

**The offer:** a free "policy change audit": you match the last 90 days of their denials to payer rule changes you tracked, and show which denials were predictable and what they cost. Then $1,500 to $3,000 a month per billing company for the live feed plus a weekly "what changes on the 1st" brief, mapped to their codes and payers.

**How you run it:**

1. **Week 1 to 3:** vibecode monitors for the top 15 payers on behavioral health codes only (ABA 97151 to 97158, psychotherapy, H-codes). Diff each document version, have an LLM summarize the change, and tag it to codes and effective dates. Narrow beats complete.
2. **Week 3 onward:** publish a free weekly behavioral health payer change digest on LinkedIn and email. It is your lead magnet and proof of coverage. Seed it in billing communities and HBMA circles.
3. **Week 4 to 10:** run the audit with 10 billing companies. Ask for a de-identified export (payer, CPT, denial reason codes, dates, amounts) so the pilot does not require PHI. Convert 3 to paid.
4. **Sell like a data product:** coverage map, sample alerts, a ROI line per customer ("these 4 changes cost you $86K last quarter"). This is your Datavations motion in a new vertical.

### Early data moat

The public half (policy documents) anyone can scrape. The private half is the join: policy change → denial spike → appeal outcome, built from customer remits.

- **Each customer improves every customer's predictions,** because the same payer change hits many billing companies at once.
- **Appeal outcomes feed back in.** Overturn rates by payer, code and argument become the engine behind an appeals product (your Appeal Engine) and the playbook nobody else can write.
- **Later buyers:** PE firms rolling up practices pay for payer-behavior benchmarks during diligence.

### Key risks and fast de-risking

| Risk | What breaks | De-risk |
| --- | --- | --- |
| PHI and HIPAA scope | Pilots stall on legal review | De-identified exports for pilots; BAA template and basic security posture before the first paid live feed |
| Incumbents | Experian Payer Alerts, MMIT Searchlight, Policy Reporter already monitor policies | Compete on specialty depth plus the denial join, not on coverage breadth; most incumbents lean pharma or enterprise |
| Payer sites block scraping | Coverage gaps | Public documents only, polite crawl rates, provider-portal content only with the customer's own credentials and consent |
| Small-buyer budgets | Churn at $1.5K a month | Price against recovered dollars; offer a share-of-savings tier |

**Kill test:** 300 digest subscribers and 3 paid pilots within 60 days of the first issue.

## Deep dive 3: Commercial Lines Rate Filing Intelligence

This is the cleanest classic data product of the three: public, painful filings turned into factor tables that pricing teams pay for. Win by going narrow on commercial lines MGAs, where the big vendors are thin.

### Market size

| Layer | Estimate | Method |
| --- | --- | --- |
| TAM | \~$45M direct + \~$150M of actuarial work it displaces | \~1,000 buyers (commercial lines MGAs, carrier groups, fronting carriers, wholesalers, reinsurers) × \~$45K a year |
| SAM, beachhead | \~$9M a year | \~250 MGAs in 3 lines (contractors GL, commercial auto, habitational property) × $36K |
| Value pool | $108.7B of MGA premium | MGAs grew direct premium 17.8% in 2025 ([Risk & Insurance](https://riskandinsurance.com/mga-premiums-hit-108-7-billion-in-2025-as-capacity-scrutiny-tightens/)) and roughly 20% of it runs through fronting carriers that must vet MGA pricing ([Conning](https://www.conning.com/about-us/news/ir-pr---mga-2026)) |

Buyer counts and prices are my assumptions. Small buyer count, high value per buyer: one pricing point on a $50M book is $500K a year.

### GTM to the first 5 to 10 customers

**Personas:**

1. **Head of product or pricing actuary at a commercial lines MGA** ($20M to $300M premium). Today a junior analyst reads competitor filings by hand.
2. **Program manager at a fronting carrier** who must judge whether an MGA's rates are adequate before taking the program.
3. **Market access lead at a wholesale broker** who wants to know which carriers are pushing rate where.

**The offer:** a paid "competitor filing teardown" at $2,500: for one line in the three states they write most, every competitor filing from the last 24 months, rate moves, new rules and the extracted factor tables side by side with theirs. It converts to a $2,500 to $5,000 monthly feed covering their lines and states.

**How you run it:**

1. **Week 1 to 3:** pick commercial auto (rates are moving and pain is loud). Pull filings for the 10 largest states. Vibecode the extraction: PDF tables into structured factors, with a citation to page and filing number on every value.
2. **Week 3 onward:** publish a free monthly commercial auto filing index (median requested change by state and carrier tier). It earns attention from actuaries who will forward it internally.
3. **Week 4 to 8:** direct outreach to 150 MGA product heads and fronting program managers, with their own competitor set already pulled in the first message. AAMGA and Target Markets events are where these buyers meet in person.
4. **Sell it like Datavations:** sample, coverage map, then a pilot with a fixed scope and a renewal date.

### Early data moat

- **History across amendments.** A filing is amended, objected to and refiled; your tables track the full chain and effective dates, which nobody reads by hand twice.
- **Customer data turns it into a factory.** Invite customers to upload their own rates and bind ratios to benchmark against the market. That private layer is what S&P cannot copy.
- **Line by line expansion.** Each new line reuses the extraction engine, so cost per line drops while the dataset widens.

### Key risks and fast de-risking

| Risk | What breaks | De-risk |
| --- | --- | --- |
| Access terms | SERFF Filing Access and some states limit automated bulk use | Read each portal's terms first; use public records requests for bulk where allowed; never bypass CAPTCHAs or blocks |
| Confidential rating details | Some states let carriers redact factor tables | Map redaction by state in week 1; lead with states that publish in full |
| Incumbents | S&P sells filing data; ZestyAI is pushing agentic filing analysis; free tools like Filing Watch exist | Own commercial lines MGAs and fronting due diligence, a segment the incumbents treat as an afterthought |
| Few buyers | Slow growth after the first 50 | Add reinsurers and wholesalers; sell rate-adequacy reports per program |

**Kill test:** 3 paid teardowns at $2,500 within 45 days.

## Next 30 days

Everything below serves one goal: be ready to file NYC appeals the day the tentative roll drops in January.

- [ ] Confirm NYC Tax Commission deadlines and who may file for entity-owned property (by Dec 11)
- [ ] Sign a revenue-split partner: one NYC tax certiorari attorney (by Dec 18)
- [ ] Pull NYC Open Data assessment files and ACRIS deeds; build the comparable scorer in a notebook (by Dec 23)
- [ ] Score 200 commercial and mid-size multifamily properties; resolve owners for the top 100 (by Jan 2)
- [ ] Write the property-specific outreach sequence and the 48-hour scan template (by Jan 6)
- [ ] Launch outreach the week the tentative roll publishes; target 30 conversations and 5 signed by Feb 1
- [ ] In parallel, start the free behavioral health payer change digest (idea 2) so it has an audience by spring

## Sources

Every source is linked inline next to the figure it supports. Market shares, buyer counts, prices and conversion targets are my working assumptions and are labeled as such.
