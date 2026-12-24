import React from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Recycle,
  FileText,
  Settings,
  LogOut,
  Users,
  MessageSquare,
  Euro,
  ArrowRightLeft,
  ShieldCheck,
  Utensils,
  Clock,
  Truck, 
  Globe, 
  ClipboardList, 
  CalendarRange, 
  CalendarClock,
  HeartHandshake,
  CheckSquare, 
  FolderCheck,
  BarChart2,
  Zap,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Sparkles,
  SlidersHorizontal
} from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { useSocial } from '../context/SocialContext'; // Added
import { useMarketplace } from '../context/MarketplaceContext'; // Added
import { useIsMobile } from '../hooks/useIsMobile'; // Added
import { useAlertCounts } from '../hooks/useAlertCounts';
import { PHASE_META, useUiExperience } from '../hooks/useUiExperience';
import { ProjectPhase } from '../types';
import { AlertBadge } from './AlertBadge';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpen?: boolean;
  onClose?: () => void;
  onOpenQuickCalendar?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab, isOpen, onClose, onOpenQuickCalendar }) => {
  const { currentDept, logout, leaveProject, user, t, project } = useProject();
  const { markSocialAsRead } = useSocial(); // Added
  const { markMarketplaceAsRead } = useMarketplace(); // Added
  const isMobile = useIsMobile();
  const alerts = useAlertCounts();
  const { phase, setPhase, canChangePhase, uiMode, setUiMode, isEssentialTab } = useUiExperience();
  const [showMoreTools, setShowMoreTools] = React.useState(false);


  // Define Category Type
  type Category = {
    title: string;
    items: { id?: string; label: string; icon: React.ElementType; allowedDepts?: string | string[]; path?: string }[];
  };

  const categories: Category[] = [
    {
      title: 'Général',
      items: [
        { id: 'dashboard', label: 'Tableau de Bord', icon: LayoutDashboard }
      ]
    },
    {
      title: 'Quotidien',
      items: [
        { id: 'pdt-manager', label: 'Plan de Travail (PDT)', icon: CalendarRange, allowedDepts: 'ALL' },
        { id: 'retro-planning', label: 'Rétro-Planning', icon: CalendarClock, allowedDepts: 'ALL' },
        { id: 'orders', label: 'Gestion Commandes', icon: ClipboardList, allowedDepts: ['REGIE', 'Régie', 'PRODUCTION'] },
        { id: 'callsheets', label: 'Feuilles de Service', icon: FileText },
        { id: 'timesheet', label: "Feuilles d'heures", icon: Clock, allowedDepts: 'ALL' },
        { id: 'energy', label: 'Énergie / Groupe', icon: Zap, allowedDepts: ['PRODUCTION', 'Lumière'] },
        { id: 'catering', label: 'REPAS', icon: Utensils, allowedDepts: 'ALL' },
        { id: 'food-donations', label: 'Dons Alimentaires', icon: HeartHandshake, allowedDepts: ['REGIE', 'Régie', 'PRODUCTION'] },
      ]
    },
    {
      title: 'Utile',
      items: [
        { id: 'renforts', label: 'Renforts', icon: Users, allowedDepts: 'ALL' },
        { id: 'logistics', label: 'Aller-Retour Matériel', icon: Truck, allowedDepts: 'ALL' },
        { id: 'team', label: 'Bible Équipe Tournage', icon: Users },
        { id: 'inventory', label: 'Consommables', icon: Package },
        { id: 'my-lists', label: 'Mes Listes', icon: ClipboardList },
        { icon: MessageSquare, label: 'Messagerie', id: 'social', path: '/social' },
      ]
    },
    {
      title: 'Production',
      items: [
        { id: 'expenses', label: 'Notes de Frais', icon: Euro },
        { id: 'inter_marketplace', label: 'Revente Inter-Productions', icon: Globe, allowedDepts: ['PRODUCTION', 'REGIE', 'Régie'] },
        { id: 'local_marketplace', label: "Ventes à l'équipe", icon: ShoppingBag, allowedDepts: 'ALL' },
        { id: 'donations', label: 'Économie Circulaire', icon: Recycle },
        { id: 'report', label: 'Rapport RSE+', icon: FileText },
        { id: 'ecoprod-checklist', label: 'Checklist Ecoprod', icon: CheckSquare, allowedDepts: ['PRODUCTION'] },
        { id: 'justificatifs-ecoprod', label: 'Justificatifs Label', icon: FolderCheck, allowedDepts: ['PRODUCTION'] },
      ]
    },
    {
      title: 'Compte',
      items: [
        { id: 'profile', label: 'Mon Profil', icon: Settings },
        { id: 'admin', label: 'Administration', icon: ShieldCheck },
        { id: 'global-stats', label: 'Statistiques Globales', icon: BarChart2 },
      ]
    }
  ];

  const filterItem = (item: Category['items'][0]) => {
    // 0. Feature restrictions (Dynamic Modules)
    if (project?.features && project.features[item.id] === false) {
      return false;
    }

    // 1. Admin restricted (Top priority: admin & global-stats reserved to super-admin)
    if (item.id === 'admin' || item.id === 'global-stats') {
      return user?.email === 'romperset@gmail.com';
    }

    // 1.5 Mobile restrictions
    // "revente inter-production, economie Circulaire , rapport rse +"
    const mobileRestrictedItems = ['inter_marketplace', 'donations', 'report'];
    if (isMobile && mobileRestrictedItems.includes(item.id)) {
      return false;
    }


    // 2. Production sees everything else
    if (currentDept === 'PRODUCTION') return true;

    // 3. Define Restricted Items Groups
    const prodOnlyItems = ['inter_marketplace', 'donations', 'report', 'ecoprod-checklist', 'justificatifs-ecoprod'];
    const prodAndRegieItems = ['orders', 'food-donations'];

    // 4. Check Restrictions
    if (item.id === 'energy') {
      return currentDept === 'PRODUCTION' || currentDept === 'Lumière';
    }

    if (prodOnlyItems.includes(item.id)) return false; // Production caught above, so everyone else returns false here

    if (prodAndRegieItems.includes(item.id)) {
      // Production caught above
      return currentDept === 'REGIE' || currentDept === 'Régie';
    }

    // 5. All other items are visible to everyone (Universal)
    // dashboard, profile, callsheets, timesheet, renforts, logistics, team, inventory, social, expenses, local_marketplace, my-lists
    return true;
  };

  // Re-evaluating filter logic to be more generic if possible, but keeping explicit overrides
  // We should respect item.allowedDepts if present?
  // The current code is a mix. Let's patch the specific Marketplace lines first.

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={onClose}
        />
      )}

      <div className={`
        fixed md:static inset-y-0 left-0 z-50
        w-64 bg-slate-900 text-white flex flex-col h-dvh border-r border-slate-800
        transform transition-transform duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div className="p-5 pb-4 border-b border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-green-400 to-emerald-500 bg-clip-text text-transparent">
                Per-Set
              </h1>
              <p className="text-[11px] text-slate-400 mt-0.5 uppercase tracking-wider font-bold">{currentDept}</p>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${PHASE_META[phase].badgeClass}`}>
              {PHASE_META[phase].shortLabel}
            </span>
          </div>

          {/* Phase selector (Prod / Admin) */}
          {canChangePhase && (
            <div className="grid grid-cols-3 gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
              {(['PREP', 'SHOOT', 'WRAP'] as ProjectPhase[]).map((p) => (
                <button
                  key={p}
                  onClick={() => void setPhase(p)}
                  className={`py-1 rounded text-[10px] font-bold transition-colors ${
                    phase === p
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {PHASE_META[p].shortLabel}
                </button>
              ))}
            </div>
          )}

          {/* Essential vs Complete Mode Toggle */}
          <div className="grid grid-cols-2 gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
            <button
              onClick={() => setUiMode('ESSENTIAL')}
              className={`flex items-center justify-center gap-1 py-1 rounded text-[10px] font-bold transition-colors ${
                uiMode === 'ESSENTIAL'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Affiche uniquement les outils essentiels de la phase en cours"
            >
              <Sparkles size={11} />
              Essentiel
            </button>
            <button
              onClick={() => setUiMode('COMPLETE')}
              className={`flex items-center justify-center gap-1 py-1 rounded text-[10px] font-bold transition-colors ${
                uiMode === 'COMPLETE'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Affiche tous les modules de l'application"
            >
              <SlidersHorizontal size={11} />
              Complet
            </button>
          </div>

          {onOpenQuickCalendar && (
            <button
              onClick={() => {
                onOpenQuickCalendar();
                if (onClose) onClose();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-bold bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 transition-colors"
            >
              <CalendarPlus size={15} />
              <span>+ Google Agenda</span>
            </button>
          )}
        </div>

        <nav className="flex-1 px-4 pt-4 overflow-y-auto space-y-5 pb-6">
          {(() => {
            const renderNavButton = (item: Category['items'][0]) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeCount = item.id ? (alerts.byTab[item.id] || 0) : 0;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id) setActiveTab(item.id);
                    if (item.id === 'inter_marketplace') markMarketplaceAsRead();
                    if (item.id === 'social') markSocialAsRead();
                    if (onClose) onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg transition-all duration-200 text-sm font-medium ${isActive
                    ? 'bg-emerald-600/10 text-emerald-400 border border-emerald-500/20 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white border border-transparent'
                    }`}
                >
                  <Icon size={18} />
                  <span className="truncate">{item.label}</span>
                  <AlertBadge count={badgeCount} className="ml-auto shrink-0" />
                </button>
              );
            };

            if (uiMode === 'COMPLETE') {
              return categories.map((cat, index) => {
                const visibleItems = cat.items.filter(filterItem);
                if (visibleItems.length === 0) return null;

                return (
                  <div key={index}>
                    <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 px-4">
                      {cat.title}
                    </h3>
                    <div className="space-y-1">
                      {visibleItems.map(renderNavButton)}
                    </div>
                  </div>
                );
              });
            }

            // ESSENTIAL MODE: Focus on active phase items (+ any item with active red alerts or currently open)
            const allVisible = categories.flatMap((c) => c.items.filter(filterItem));
            const primaryItems = allVisible.filter((item) => {
              if (!item.id) return false;
              const hasAlert = (alerts.byTab[item.id] || 0) > 0;
              return isEssentialTab(item.id) || hasAlert || activeTab === item.id;
            });
            const secondaryItems = allVisible.filter(
              (item) => item.id && !primaryItems.some((p) => p.id === item.id)
            );

            return (
              <>
                <div>
                  <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 px-4">
                    Essentiels · {PHASE_META[phase].shortLabel}
                  </h3>
                  <div className="space-y-1">
                    {primaryItems.map(renderNavButton)}
                  </div>
                </div>

                {secondaryItems.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80">
                    <button
                      onClick={() => setShowMoreTools((v) => !v)}
                      className="w-full flex items-center justify-between px-4 py-2 text-xs font-bold text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/60 transition-colors"
                    >
                      <span>Plus d'outils ({secondaryItems.length})</span>
                      {showMoreTools ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                    {showMoreTools && (
                      <div className="mt-1 space-y-1 animate-in fade-in slide-in-from-top-1 duration-150">
                        {secondaryItems.map(renderNavButton)}
                      </div>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2 bg-slate-900 z-10">
          <button
            onClick={() => {
              if (window.confirm(t('Are you sure you want to switch projects?'))) leaveProject();
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <ArrowRightLeft size={18} />
            <span>Changer de Film</span>
          </button>

          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:bg-red-900/20 hover:text-red-400 transition-colors"
          >
            <LogOut size={18} />
            <span>{t('sidebar.logout')}</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-[10px] text-gray-500 pt-2 uppercase tracking-wider font-bold">
            <div className={`w-1.5 h-1.5 rounded-full ${typeof navigator !== 'undefined' && navigator.onLine ? 'bg-emerald-500' : 'bg-red-500'}`} />
            {typeof navigator !== 'undefined' && navigator.onLine ? 'Connecté' : 'Hors ligne'}
          </div>
        </div>
      </div>
    </>
  );
};

// Memoize to prevent re-renders when props haven't changed
export default React.memo(Sidebar);
