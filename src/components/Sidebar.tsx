import type { User } from 'firebase/auth';
import {
  BarChart3,
  BellRing,
  Building2,
  Calculator,
  Cloud,
  Database,
  FileSpreadsheet,
  LogIn,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import type { ActiveView } from '../types';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  user: User | null;
  authLoading: boolean;
  cloudSyncedCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  propertyCount: number;
  activeAppealsCount: number;
}

const NAV_ITEMS: {
  id: ActiveView;
  label: string;
  icon: typeof Building2;
}[] = [
  { id: 'overview', label: 'Portfolio Overview', icon: Building2 },
  { id: 'scraper', label: 'Public Roll Scraper', icon: Database },
  { id: 'avm', label: 'AVM Workbench', icon: Calculator },
  { id: 'pipeline', label: 'Appeal Pipeline', icon: FileSpreadsheet },
  { id: 'monitor', label: 'Roll Monitor & Accruals', icon: BellRing },
  { id: 'analytics', label: 'Outcome Intelligence', icon: BarChart3 },
  { id: 'reassessment', label: 'Reassessment Risk', icon: ShieldAlert },
];

export function Sidebar({
  activeView,
  onSelectView,
  user,
  authLoading,
  cloudSyncedCount,
  onSignIn,
  onSignOut,
  propertyCount,
  activeAppealsCount,
}: SidebarProps) {
  return (
    <aside className="no-print w-60 shrink-0 bg-white border-r border-[#E2E8F0] flex flex-col justify-between min-h-screen sticky top-0 h-screen">
      <div>
        <div className="h-14 px-5 flex items-center border-b border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => onSelectView('overview')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect x="2" y="2" width="9" height="9" rx="1.5" fill="#0F172A" />
              <rect x="13" y="2" width="9" height="9" rx="1.5" fill="#2563EB" />
              <rect x="2" y="13" width="9" height="9" rx="1.5" fill="#94A3B8" />
              <rect x="13" y="13" width="9" height="9" rx="1.5" stroke="#0F172A" strokeWidth="2" />
            </svg>
            <span className="font-display text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              Cadastral
            </span>
          </button>
        </div>

        <nav className="p-3 space-y-1" aria-label="Primary Workspace Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-[13.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#F1F5F9] text-[#0F172A]'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#2563EB]' : 'text-[#64748B]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'overview' && (
                  <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                    {propertyCount}
                  </span>
                )}
                {item.id === 'pipeline' && (
                  <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                    {activeAppealsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mx-3 mt-4 pt-4 border-t border-[#E2E8F0] px-2">
          <p className="text-xs font-medium text-[#0F172A]">Active Tax Markets</p>
          <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
            NYC DOF · Cook County BOR · Texas ARB (DCAD, HCAD, TCAD)
          </p>
        </div>
      </div>

      <div className="p-3 border-t border-[#E2E8F0] bg-[#F8FAFC]">
        {authLoading ? (
          <div className="h-14 animate-pulse bg-[#E2E8F0]/60 rounded-md" />
        ) : user ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0F172A] truncate">
                  {user.displayName || 'Portfolio Executive'}
                </p>
                <p className="text-[11px] text-[#64748B] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-white rounded border border-transparent hover:border-[#E2E8F0] transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#16A34A] font-medium">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">Cloud synced · {cloudSyncedCount} assets</span>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#0F172A]">Benchmark Preview Mode</p>
            <p className="text-[11px] text-[#64748B] leading-snug">
              Sign in with Google to persist custom portfolios, AVM models, and AI briefs.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-md transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>Sign in with Google</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
