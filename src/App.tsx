import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Database, Plus } from 'lucide-react';
import type {
  ActiveView,
  AppealStage,
  AvmBrief,
  CompPeer,
  PropertyAsset,
  PropertyProvenance,
} from './types';
import { BENCHMARK_PORTFOLIO } from './data/benchmarkData';
import {
  auth,
  createCloudProperty,
  deleteCloudProperty,
  ensureUserWorkspace,
  loadUserBriefs,
  loadUserProperties,
  saveCloudAvmBrief,
  seedBenchmarkPortfolioToCloud,
  signInWithGoogle,
  signOutUser,
  updateCloudPropertyAvm,
  updateCloudPropertyPipeline,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { PortfolioOverview } from './components/PortfolioOverview';
import { PublicRollScraper } from './components/PublicRollScraper';
import { AvmWorkbench } from './components/AvmWorkbench';
import { AppealPipeline } from './components/AppealPipeline';
import { RollMonitorView } from './components/RollMonitorView';
import { OutcomeAnalytics } from './components/OutcomeAnalytics';
import { ReassessmentSimulator } from './components/ReassessmentSimulator';
import { PropertyModal } from './components/PropertyModal';

const VIEW_META: Record<ActiveView, { section: string; title: string }> = {
  overview: { section: 'Portfolio', title: 'Over-Assessment Overview' },
  scraper: { section: 'Data Factory', title: 'Public Roll Scraper' },
  avm: { section: 'Valuation', title: 'AVM & AI Reporting Workbench' },
  pipeline: { section: 'Operations', title: 'Appeal Pipeline & Fees' },
  monitor: { section: 'Treasury', title: 'Roll-Drop Monitor & 5-Year Accruals' },
  analytics: { section: 'Intelligence', title: 'Outcome Benchmarks' },
  reassessment: { section: 'Underwriting', title: 'Post-Acquisition Reassessment Risk' },
};

function CadastralWorkspace() {
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);

  const [properties, setProperties] = useState<PropertyAsset[]>(BENCHMARK_PORTFOLIO);
  const [briefs, setBriefs] = useState<AvmBrief[]>([]);
  const [canSeedBenchmark, setCanSeedBenchmark] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(
    BENCHMARK_PORTFOLIO[0]?.id ?? null
  );

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);

      if (!nextUser) {
        setProperties(BENCHMARK_PORTFOLIO);
        setBriefs([]);
        setCanSeedBenchmark(false);
        setSelectedPropertyId(BENCHMARK_PORTFOLIO[0]?.id ?? null);
        return;
      }

      setDataLoading(true);
      try {
        const workspace = await ensureUserWorkspace(
          nextUser.uid,
          nextUser.displayName || 'Portfolio Executive'
        );
        const [cloudProps, cloudBriefs] = await Promise.all([
          loadUserProperties(nextUser.uid),
          loadUserBriefs(nextUser.uid),
        ]);
        setProperties(cloudProps);
        setBriefs(cloudBriefs);
        setCanSeedBenchmark(!workspace.seededBenchmark || cloudProps.length === 0);
        setSelectedPropertyId(cloudProps[0]?.id ?? null);
      } catch (err) {
        console.error('Error hydrating cloud workspace:', err);
        showToast('Unable to sync cloud workspace. Please retry.');
      } finally {
        setDataLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in to Cadastral Cloud Workspace.');
    } catch (err) {
      console.error('Sign in failed:', err);
      showToast('Google Sign-In was cancelled or blocked.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast('Signed out — switched to Benchmark Preview Mode.');
  };

  const handleSeedBenchmark = async () => {
    if (!user) return;
    const seeded = await seedBenchmarkPortfolioToCloud(user.uid, BENCHMARK_PORTFOLIO);
    setProperties(seeded);
    setCanSeedBenchmark(false);
    setSelectedPropertyId(seeded[0]?.id ?? null);
    showToast(`Loaded ${seeded.length}-asset NYC, Cook County & Texas benchmark portfolio to cloud.`);
  };

  const handleAddProperties = async (incoming: PropertyAsset[]) => {
    if (user) {
      const saved: PropertyAsset[] = [];
      for (const prop of incoming) {
        const created = await createCloudProperty(user.uid, prop);
        saved.push(created);
      }
      setProperties((prev) => [...saved, ...prev]);
      setSelectedPropertyId(saved[0]?.id ?? selectedPropertyId);
      showToast(`Saved ${saved.length} commercial ${saved.length === 1 ? 'asset' : 'assets'} to cloud.`);
    } else {
      setProperties((prev) => [...incoming, ...prev]);
      setSelectedPropertyId(incoming[0]?.id ?? selectedPropertyId);
      showToast(`Added ${incoming.length} commercial ${incoming.length === 1 ? 'asset' : 'assets'} to preview session.`);
    }
  };

  const handleDeleteProperty = async (propertyId: string) => {
    if (user) {
      await deleteCloudProperty(user.uid, propertyId);
    }
    setProperties((prev) => {
      const remaining = prev.filter((p) => p.id !== propertyId);
      if (selectedPropertyId === propertyId) {
        setSelectedPropertyId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    showToast('Property removed from portfolio.');
  };

  const handleSaveAvmScenario = async (
    propertyId: string,
    updates: {
      noi: number;
      grossSqFt?: number;
      marketCapRate: number;
      vacancyRate: number;
      expenseRatio: number;
      weightIncome: number;
      weightComps: number;
      weightEquity: number;
      primaryArgument: string;
      compsSummary?: CompPeer[];
      verifiedSales?: CompPeer[];
      dataProvenance?: PropertyProvenance;
    }
  ) => {
    if (user) {
      await updateCloudPropertyAvm(user.uid, propertyId, updates);
    }
    setProperties((prev) =>
      prev.map((p) => (p.id === propertyId ? { ...p, ...updates } : p))
    );
    showToast(user ? 'AVM scenario synced to cloud.' : 'AVM scenario updated in preview.');
  };

  const handleAdvanceStageFromWorkbench = async (
    property: PropertyAsset,
    nextStage: AppealStage
  ) => {
    await handleUpdatePipeline(property.id, {
      appealStage: nextStage,
      assignedCounsel: property.assignedCounsel,
      contingencyFeePct: property.contingencyFeePct,
      evidenceFee: property.evidenceFee,
      filingDeadline: property.filingDeadline,
      primaryArgument: property.primaryArgument,
      realizedReduction: property.realizedReduction,
    });
  };

  const handleUpdatePipeline = async (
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
  ) => {
    if (user) {
      await updateCloudPropertyPipeline(user.uid, propertyId, updates);
    }
    setProperties((prev) =>
      prev.map((p) => (p.id === propertyId ? { ...p, ...updates } : p))
    );
    showToast('Appeal pipeline status updated.');
  };

  const handleSaveBrief = async (brief: AvmBrief) => {
    if (user) {
      const saved = await saveCloudAvmBrief(user.uid, brief);
      setBriefs((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
      showToast('AI AVM Appeal Brief archived to cloud.');
    } else {
      setBriefs((prev) => [brief, ...prev.filter((b) => b.id !== brief.id)]);
      showToast('Brief saved for preview session. Sign in to persist to cloud.');
    }
  };

  const handleSelectPropertyForAvm = (propertyId: string) => {
    setSelectedPropertyId(propertyId);
    setActiveView('avm');
  };

  const existingParcelIds = useMemo(
    () => new Set(properties.map((p) => p.parcelId)),
    [properties]
  );

  const activeAppealsCount = useMemo(
    () => properties.filter((p) => p.appealStage !== 'Scan' && p.appealStage !== 'Decided').length,
    [properties]
  );

  const currentMeta = VIEW_META[activeView];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        user={user}
        authLoading={authLoading}
        cloudSyncedCount={properties.length}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        propertyCount={properties.length}
        activeAppealsCount={activeAppealsCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar — clean 3-zone / SaaS top bar contract */}
        <header className="no-print h-14 bg-white border-b border-[#E2E8F0] px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-[#64748B] whitespace-nowrap">{currentMeta.section}</span>
            <span className="text-[#CBD5E1]" aria-hidden="true">
              /
            </span>
            <h1 className="font-display font-semibold text-[#0F172A] truncate">
              {currentMeta.title}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('scraper')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Scrape Live Rolls</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Property</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'overview' && (
            <PortfolioOverview
              properties={properties}
              loading={dataLoading}
              isAuthenticated={Boolean(user)}
              canSeedBenchmark={canSeedBenchmark}
              onSeedBenchmark={handleSeedBenchmark}
              onSelectProperty={handleSelectPropertyForAvm}
              onOpenAddModal={() => setIsAddModalOpen(true)}
              onDeleteProperty={handleDeleteProperty}
            />
          )}

          {activeView === 'scraper' && (
            <PublicRollScraper
              ownerId={user?.uid ?? 'demo'}
              existingParcelIds={existingParcelIds}
              onIngestProperties={handleAddProperties}
            />
          )}

          {activeView === 'avm' && (
            <AvmWorkbench
              properties={properties}
              selectedPropertyId={selectedPropertyId}
              onSelectProperty={setSelectedPropertyId}
              onSaveAvmScenario={handleSaveAvmScenario}
              onAdvanceStage={handleAdvanceStageFromWorkbench}
              savedBriefs={briefs}
              onSaveBrief={handleSaveBrief}
              ownerId={user?.uid ?? 'demo'}
            />
          )}

          {activeView === 'pipeline' && (
            <AppealPipeline
              properties={properties}
              onUpdatePipeline={handleUpdatePipeline}
              onOpenAvm={handleSelectPropertyForAvm}
            />
          )}

          {activeView === 'monitor' && (
            <RollMonitorView
              properties={properties}
              onOpenAvm={handleSelectPropertyForAvm}
            />
          )}

          {activeView === 'analytics' && <OutcomeAnalytics properties={properties} />}

          {activeView === 'reassessment' && <ReassessmentSimulator />}
        </main>
      </div>

      <PropertyModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddProperties={handleAddProperties}
        ownerId={user?.uid ?? 'demo'}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 bg-[#0F172A] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CadastralWorkspace />
    </ErrorBoundary>
  );
}
