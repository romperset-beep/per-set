import React, { useState, useEffect, useMemo } from 'react';
import { Department, ProjectPhase, SurplusAction } from '../types';
import { DailyDashboard } from './DailyDashboard';
import { Users, ShoppingBag, MessageSquare, FileText, Receipt, Utensils, Clock, Truck, GripHorizontal, Zap, ClipboardList, Package, CalendarClock, AlertTriangle, ArrowRight, Sparkles, SlidersHorizontal, CalendarRange, CheckCircle2, Recycle } from 'lucide-react';
import { useProject } from '@/context/ProjectContext';
import { useExpenses } from '@/context/ExpenseContext';
import { useTeam } from '@/context/TeamContext';
import { useMarketplace } from '@/context/MarketplaceContext'; // Added
import { useLogistics } from '@/context/LogisticsContext';
import { useAlertCounts } from '@/hooks/useAlertCounts';
import { toLocalDateStr, parseLocalDate, getISOWeekAndYear } from '../utils/dateUtils';
import { PHASE_META, useUiExperience } from '@/hooks/useUiExperience';
import { AlertBadge } from './AlertBadge';
import { MyListsWidget } from './MyListsWidget';
import { DndContext, closestCenter, TouchSensor, MouseSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// --- Widget Components ---

// Unified compact tile style (all dashboard modules use this sleek compact card)
interface CompactTileProps {
    onClick: () => void;
    icon: React.ReactNode;
    iconClass: string;
    title: string;
    subtitle: string;
    alertCount?: number;
    alertDetail?: string;
}

const CompactTile: React.FC<CompactTileProps> = ({
    onClick,
    icon,
    iconClass,
    title,
    subtitle,
    alertCount = 0,
    alertDetail,
}) => (
    <button
        onClick={onClick}
        className="relative w-full h-full flex items-center gap-3 p-3.5 rounded-xl bg-cinema-800 hover:bg-cinema-700/80 border border-cinema-700 hover:border-slate-500 transition-all text-left group shadow-sm"
    >
        <div className={`p-2.5 rounded-lg border shrink-0 transition-transform group-hover:scale-105 ${iconClass}`}>
            {icon}
        </div>
        <div className="min-w-0 flex-1 pr-4">
            <div className="text-sm font-bold text-white truncate">{title}</div>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</div>
            {alertCount > 0 && alertDetail && (
                <div className="text-[10px] text-red-400 font-semibold truncate mt-0.5">{alertDetail}</div>
            )}
        </div>
        <AlertBadge count={alertCount} size="sm" className="absolute top-2 right-2" />
    </button>
);

const SortableWidget = ({ id, children }: { id: string, children: React.ReactNode }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : 'auto',
        opacity: isDragging ? 0.8 : 1,
        height: '100%'
    };
    return (
        <div ref={setNodeRef} style={style} className="h-full relative group/widget">
            {/* Subtle Drag Handle (visible on hover) */}
            <div
                {...attributes}
                {...listeners}
                className="absolute top-1 left-1/2 -translate-x-1/2 z-20 text-white/40 bg-black/25 rounded-full px-2.5 py-0.5 cursor-grab active:cursor-grabbing touch-none opacity-0 group-hover/widget:opacity-100 hover:text-white hover:bg-black/45 transition-opacity"
                title="Maintenir pour déplacer"
            >
                <GripHorizontal className="h-3.5 w-3.5" />
            </div>
            {children}
        </div>
    );
};

const PDTWidget = ({ onClick }: { onClick: () => void }) => {
    const { project } = useProject();
    const shootDays = (project.pdtDays || []).filter(d => d.type === 'SHOOT').length;
    return (
        <CompactTile
            onClick={onClick}
            icon={<CalendarRange className="h-5 w-5" />}
            iconClass="text-emerald-400 bg-emerald-500/15 border-emerald-500/30"
            title="Grille PDT"
            subtitle={shootDays > 0 ? `${shootDays} j. tournage` : 'Plan de travail'}
        />
    );
};

const OrdersWidget = ({ onClick }: { onClick: () => void }) => {
    const alerts = useAlertCounts();
    return (
        <CompactTile
            onClick={onClick}
            icon={<ClipboardList className="h-5 w-5" />}
            iconClass="text-red-400 bg-red-500/15 border-red-500/30"
            title="Commandes"
            subtitle={`${alerts.orders} en attente`}
            alertCount={alerts.orders}
        />
    );
};

const InventoryWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    const alerts = useAlertCounts();
    const filteredItems = currentDept === 'PRODUCTION'
        ? project.items
        : project.items.filter(i => i.department === currentDept);
    const stockCount = filteredItems.filter(
        i => i.purchased && (!i.surplusAction || i.surplusAction === SurplusAction.NONE) && i.quantityCurrent > 0
    ).length;

    return (
        <CompactTile
            onClick={onClick}
            icon={<Package className="h-5 w-5" />}
            iconClass="text-emerald-400 bg-emerald-500/15 border-emerald-500/30"
            title={currentDept !== 'PRODUCTION' ? `Consommables (${currentDept})` : 'Consommables'}
            subtitle={`${stockCount} article${stockCount > 1 ? 's' : ''}`}
            alertCount={alerts.inventory}
            alertDetail={alerts.inventory > 0 ? `${alerts.inventory} à réceptionner` : undefined}
        />
    );
};

const CallSheetWidget = ({ onClick }: { onClick: () => void }) => (
    <CompactTile
        onClick={onClick}
        icon={<FileText className="h-5 w-5" />}
        iconClass="text-blue-300 bg-blue-500/15 border-blue-500/30"
        title="Feuilles de Service"
        subtitle="Planning journalier · PDF"
    />
);

const HoursWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, user } = useProject();
    const formatted = React.useMemo(() => {
        const { week: currentWeek, year: currentYear } = getISOWeekAndYear(new Date());

        const currentWeekLogs = project.timeLogs?.filter(l => {
            if (l.userId !== user?.email) return false;
            const logIso = getISOWeekAndYear(parseLocalDate(l.date));
            return logIso.week === currentWeek && logIso.year === currentYear;
        }) || [];

        const total = currentWeekLogs.reduce((acc, l) => acc + l.totalHours, 0);
        const hours = Math.floor(total);
        const minutes = Math.round((total - hours) * 60);
        return `${hours}h${minutes > 0 ? minutes.toString().padStart(2, '0') : ''}`;
    }, [project.timeLogs, user]);

    return (
        <CompactTile
            onClick={onClick}
            icon={<Clock className="h-5 w-5" />}
            iconClass="text-blue-400 bg-blue-500/15 border-blue-500/30"
            title="Feuilles d'heures"
            subtitle={`${formatted} cette semaine`}
        />
    );
};

const RenfortsWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    const alerts = useAlertCounts();
    const count = React.useMemo(() => {
        const now = new Date();
        const dow = now.getDay();
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (dow === 0 ? 6 : dow - 1));
        const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
        const weekStartIso = toLocalDateStr(monday);
        const weekEndIso = toLocalDateStr(sunday);

        let c = 0;
        (project.reinforcements || []).forEach(r => {
            if (currentDept !== 'PRODUCTION' && r.department !== currentDept) return;
            const staffList = r.staff || [];
            if (staffList.length > 0) {
                staffList.forEach(s => {
                    const start = r.date;
                    const end = s.endDate && s.endDate >= start ? s.endDate : start;
                    if (start <= weekEndIso && end >= weekStartIso) c += 1;
                });
            } else if (r.names && r.names.length > 0) {
                if (r.date >= weekStartIso && r.date <= weekEndIso) c += r.names.length;
            }
        });
        return c;
    }, [project.reinforcements, currentDept]);

    return (
        <CompactTile
            onClick={onClick}
            icon={<Users className="h-5 w-5" />}
            iconClass="text-indigo-400 bg-indigo-500/15 border-indigo-500/30"
            title="Renforts"
            subtitle={count > 0 ? `${count} cette semaine` : 'Équipe & 2nd Unit'}
            alertCount={alerts.renforts}
            alertDetail={alerts.renforts > 0 ? `${alerts.renforts} à valider` : undefined}
        />
    );
};

const LogisticsWidget = ({ onClick }: { onClick: () => void }) => {
    const { currentDept } = useProject();
    const { logistics } = useLogistics();
    const alerts = useAlertCounts();
    const todayIso = toLocalDateStr();
    const upcoming = (logistics || []).filter(l => {
        if (!l.date || l.date < todayIso) return false;
        if (l.type === 'usage' || l.status === 'CANCELLED' || l.status === 'COMPLETED') return false;

        if (currentDept === 'PRODUCTION' || currentDept === 'Régie' || currentDept === 'REGIE') return true;
        return l.department === currentDept;
    }).length;

    return (
        <CompactTile
            onClick={onClick}
            icon={<Truck className="h-5 w-5" />}
            iconClass="text-sky-400 bg-sky-500/15 border-sky-500/30"
            title="Matériel"
            subtitle={`${upcoming} transport${upcoming > 1 ? 's' : ''} à venir`}
            alertCount={alerts.logistics}
            alertDetail={alerts.logistics > 0 ? `${alerts.logistics} à traiter` : undefined}
        />
    );
};

const EnergyWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    if (currentDept !== 'PRODUCTION' && currentDept !== Department.LUMIERE) return null;

    const todayLog = (project.energyLogs || []).find(l => l.date === toLocalDateStr());
    const hours = todayLog?.generatorHours || 0;

    return (
        <CompactTile
            onClick={onClick}
            icon={<Zap className="h-5 w-5" />}
            iconClass="text-yellow-400 bg-yellow-500/15 border-yellow-500/30"
            title="Énergie"
            subtitle={`${hours}h groupe aujourd'hui`}
        />
    );
};

const CateringWidget = ({ onClick }: { onClick: () => void }) => {
    const { project } = useProject();
    const todayCount = project.cateringLogs?.filter(l => l.date === toLocalDateStr() && l.hasEaten).length || 0;
    return (
        <CompactTile
            onClick={onClick}
            icon={<Utensils className="h-5 w-5" />}
            iconClass="text-orange-400 bg-orange-500/15 border-orange-500/30"
            title="REPAS"
            subtitle={`${todayCount} aujourd'hui`}
        />
    );
};

const ExpensesWidget = ({ onClick }: { onClick: () => void }) => {
    const { currentDept, user } = useProject();
    const { expenseReports } = useExpenses();
    const alerts = useAlertCounts();
    const count = currentDept === 'PRODUCTION'
        ? (expenseReports?.length || 0)
        : (expenseReports?.filter(r => r.submittedBy === user?.name).length || 0);

    return (
        <CompactTile
            onClick={onClick}
            icon={<Receipt className="h-5 w-5" />}
            iconClass="text-purple-400 bg-purple-500/15 border-purple-500/30"
            title="Notes de Frais"
            subtitle={`${count} fiche${count > 1 ? 's' : ''}`}
            alertCount={alerts.expenses}
            alertDetail={alerts.expenses > 0 ? `${alerts.expenses} à valider` : undefined}
        />
    );
};

const TeamWidget = ({ onClick }: { onClick: () => void }) => {
    const { userProfiles, project } = useProject();
    const { offlineMembers } = useTeam();

    const projectMembers = userProfiles.filter(profile => {
        const p = profile as any;
        if (!project?.id) return false;
        if (p.currentProjectId === project.id) return true;
        if (p.projectHistory && Array.isArray(p.projectHistory)) {
            if (p.projectHistory.some((h: any) => h.projectId === project.id || h.id === project.id)) return true;
        }
        if (project.members && project.members[profile.id]) return true;
        return false;
    });

    const totalCount = projectMembers.length + offlineMembers.length;

    return (
        <CompactTile
            onClick={onClick}
            icon={<Users className="h-5 w-5" />}
            iconClass="text-green-400 bg-green-500/15 border-green-500/30"
            title="Bible Équipe"
            subtitle={`${totalCount} fiches`}
        />
    );
};

const BuyBackWidget = ({ onClick }: { onClick: () => void }) => {
    const { buyBackItems } = useMarketplace();
    const available = buyBackItems?.filter(i => i.status === 'AVAILABLE').length || 0;
    return (
        <CompactTile
            onClick={onClick}
            icon={<ShoppingBag className="h-5 w-5" />}
            iconClass="text-yellow-400 bg-yellow-500/15 border-yellow-500/30"
            title="Ventes équipe"
            subtitle={`${available} disponible${available > 1 ? 's' : ''}`}
        />
    );
};

const SocialWidget = ({ onClick }: { onClick: () => void }) => {
    const alerts = useAlertCounts();
    return (
        <CompactTile
            onClick={onClick}
            icon={<MessageSquare className="h-5 w-5" />}
            iconClass="text-pink-400 bg-pink-500/15 border-pink-500/30"
            title="Messagerie"
            subtitle={alerts.social > 0 ? `${alerts.social} non lu${alerts.social > 1 ? 's' : ''}` : 'Aucun message'}
            alertCount={alerts.social}
        />
    );
};

const RetroPlanningTile = ({ onClick }: { onClick: () => void }) => {
    const { project } = useProject();
    const alerts = useAlertCounts();
    const events = project.retroPlanning || [];
    const today = toLocalDateStr();
    const upcoming = events.filter(e => e.status !== 'DONE' && (e.endDate || e.startDate) >= today);

    return (
        <CompactTile
            onClick={onClick}
            icon={<CalendarClock className="h-5 w-5" />}
            iconClass="text-amber-400 bg-amber-500/15 border-amber-500/30"
            title="Rétro-Planning"
            subtitle={`${upcoming.length} jalons à venir`}
            alertCount={alerts.retroPlanning}
            alertDetail={alerts.retroPlanning > 0 ? `${alerts.retroPlanning} point${alerts.retroPlanning > 1 ? 's' : ''} de vigilance` : undefined}
        />
    );
};

const MyListsTile = ({ onClick }: { onClick: () => void }) => {
    const { getUserTemplates } = useProject();
    const [count, setCount] = useState(0);

    useEffect(() => {
        const fetchCount = async () => {
            if (getUserTemplates) {
                const t = await getUserTemplates();
                setCount(t.length);
            }
        };
        fetchCount();
    }, [getUserTemplates]);

    return (
        <CompactTile
            onClick={onClick}
            icon={<ClipboardList className="h-5 w-5" />}
            iconClass="text-teal-400 bg-teal-500/15 border-teal-500/30"
            title="Mes Listes"
            subtitle={`${count} liste${count > 1 ? 's' : ''} enregistrée${count > 1 ? 's' : ''}`}
        />
    );
};


interface ProjectManagerProps {
    activeTab: string;
    setActiveTab: (tab: string) => void;
}

export const ProjectManager: React.FC<ProjectManagerProps> = ({
    setActiveTab,
}) => {
    const { currentDept, setCurrentDept, user, updateUser, t, project } = useProject();
    const { logistics } = useLogistics();
    const alerts = useAlertCounts();
    const { phase, setPhase, canChangePhase, uiMode, setUiMode, isEssentialWidget } = useUiExperience();

    const todayIso = useMemo(() => toLocalDateStr(), []);

    // Prep / Countdown summary data
    const daysToJ1 = useMemo(() => {
        if (!project.shootingStartDate) return null;
        const [sy, sm, sd] = project.shootingStartDate.split('-').map(Number);
        const [ty, tm, td] = todayIso.split('-').map(Number);
        if (!sy || !ty) return null;
        const startUtc = Date.UTC(sy, sm - 1, sd);
        const todayUtc = Date.UTC(ty, tm - 1, td);
        return Math.ceil((startUtc - todayUtc) / 86400000);
    }, [project.shootingStartDate, todayIso]);

    const nextRetroEvent = useMemo(() => {
        return (project.retroPlanning || [])
            .filter((e) => e.status !== 'DONE' && (e.endDate || e.startDate) >= todayIso)
            .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] || null;
    }, [project.retroPlanning, todayIso]);

    const nextLogisticsEvent = useMemo(() => {
        const upcomingTransports = (logistics || [])
            .filter(
                (l) =>
                    l.date >= todayIso &&
                    l.type !== 'usage' &&
                    l.status !== 'CANCELLED' &&
                    l.status !== 'COMPLETED' &&
                    (currentDept === 'PRODUCTION' || currentDept === 'Régie' || currentDept === 'REGIE' || l.department === currentDept)
            )
            .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));

        const next = upcomingTransports[0] || null;
        if (!next) return null;

        // Resolve associated return date (either roundtrip.returnDate or the next dropoff for the same dept)
        let returnDate = next.returnDate || '';
        if (!returnDate && (next.type === 'pickup' || next.type === 'pickup_set')) {
            const matchingDropoff = upcomingTransports.find(
                (l) =>
                    l.id !== next.id &&
                    l.date >= next.date &&
                    l.department === next.department &&
                    (l.type === 'dropoff' || l.type === 'dropoff_set')
            );
            if (matchingDropoff) returnDate = matchingDropoff.date;
        }

        return { ...next, resolvedReturnDate: returnDate || undefined };
    }, [logistics, todayIso, currentDept]);

    // --- Dashboard Order Logic (single compact grid, no duplicate quick-actions row) ---
    const allWidgets = [
        'retro-planning',
        'pdt-manager',
        'logistics',
        'renforts',
        'team',
        'my-lists',
        'social',
        'orders',
        'inventory',
        'callsheets',
        'timesheet',
        'catering',
        'energy',
        'expenses',
        'buyback',
    ];

    // Default order
    const [widgetOrder, setWidgetOrder] = useState<string[]>(allWidgets);

    // Load user preference on mount/user change
    useEffect(() => {
        if (user?.dashboardOrder && user.dashboardOrder.length > 0) {
            // Merge in any new widgets
            const saved = user.dashboardOrder;
            const missing = allWidgets.filter(w => !saved.includes(w));
            setWidgetOrder([...saved, ...missing]);
        } else {
            setWidgetOrder(allWidgets);
        }
    }, [user?.dashboardOrder]);

    // DnD Sensors
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 10 } }), // Prevent accidental drags
        useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }) // Long press to drag on specific mobile
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (active.id !== over?.id) {
            setWidgetOrder((items) => {
                const oldIndex = items.indexOf(active.id as string);
                const newIndex = items.indexOf(over?.id as string);
                const newOrder = arrayMove(items, oldIndex, newIndex);

                // Persist order
                updateUser({ dashboardOrder: newOrder });
                return newOrder;
            });
        }
    };

    // Render helper
    const renderWidget = (id: string) => {
        // Feature checks (dynamic modules)
        const features = project?.features;
        if (id === 'orders' && features?.['orders'] === false) return null;
        if (id === 'retro-planning' && features?.['retro-planning'] === false) return null;
        if (id === 'pdt-manager' && features?.['pdt-manager'] === false) return null;
        if (id === 'inventory' && features?.['inventory'] === false) return null;
        if (id === 'callsheets' && features?.['callsheets'] === false) return null;
        if (id === 'timesheet' && features?.['timesheet'] === false) return null;
        if (id === 'renforts' && features?.['renforts'] === false) return null;
        if (id === 'logistics' && features?.['logistics'] === false) return null;
        if (id === 'energy' && features?.['energy'] === false) return null;
        if (id === 'catering' && features?.['catering'] === false) return null;
        if (id === 'expenses' && features?.['expenses'] === false) return null;
        if (id === 'buyback' && features?.['local_marketplace'] === false) return null;
        if (id === 'social' && features?.['social'] === false) return null;

        // Permissions checks (aligned with Sidebar & module guards)
        if (id === 'catering' && currentDept !== 'Régie' && currentDept !== 'REGIE' && currentDept !== 'PRODUCTION') return null;
        if (id === 'energy' && currentDept !== Department.LUMIERE && currentDept !== 'PRODUCTION') return null;
        if (id === 'orders' && currentDept !== 'Régie' && currentDept !== 'REGIE' && currentDept !== 'PRODUCTION') return null;


        switch (id) {
            case 'orders': return <OrdersWidget onClick={() => setActiveTab('orders')} />;
            case 'retro-planning': return <RetroPlanningTile onClick={() => setActiveTab('retro-planning')} />;
            case 'pdt-manager': return <PDTWidget onClick={() => setActiveTab('pdt-manager')} />;
            case 'inventory': return <InventoryWidget onClick={() => setActiveTab('inventory')} />;
            case 'callsheets': return <CallSheetWidget onClick={() => setActiveTab('callsheets')} />;
            case 'timesheet': return <HoursWidget onClick={() => setActiveTab('timesheet')} />;
            case 'renforts': return <RenfortsWidget onClick={() => setActiveTab('renforts')} />;
            case 'logistics': return <LogisticsWidget onClick={() => setActiveTab('logistics')} />;
            case 'energy': return <EnergyWidget onClick={() => setActiveTab('energy')} />;

            case 'catering': return <CateringWidget onClick={() => setActiveTab('catering')} />;
            case 'expenses': return <ExpensesWidget onClick={() => setActiveTab('expenses')} />;
            case 'team': return <TeamWidget onClick={() => setActiveTab('team')} />;
            case 'buyback': return <BuyBackWidget onClick={() => setActiveTab('local_marketplace')} />;
            case 'social': return <SocialWidget onClick={() => setActiveTab('social')} />;
            case 'my-lists': return <MyListsTile onClick={() => setActiveTab('my-lists')} />;
            default: return null;
        }
    };

    // Compute which widgets are allowed vs filtered by Essential mode
    const widgetToAlertTab = (id: string) => (id === 'buyback' ? 'local_marketplace' : id);

    const allAllowedWidgetIds = useMemo(
        () => widgetOrder.filter((id) => renderWidget(id) !== null),
        [widgetOrder, project?.features, currentDept]
    );

    const displayedWidgetIds = useMemo(() => {
        if (uiMode === 'COMPLETE') return allAllowedWidgetIds;
        return allAllowedWidgetIds.filter((id) => {
            const hasAlert = (alerts.byTab[widgetToAlertTab(id)] || 0) > 0;
            return isEssentialWidget(id) || hasAlert;
        });
    }, [allAllowedWidgetIds, uiMode, isEssentialWidget, alerts.byTab]);

    const hiddenWidgetsCount = Math.max(0, allAllowedWidgetIds.length - displayedWidgetIds.length);

    return (
        <div className="space-y-5 pb-20">
            {/* Compact Header: Phase + Mode + Department */}
            <div className="bg-cinema-800 rounded-xl p-4 sm:p-5 border border-cinema-700 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl sm:text-2xl font-bold text-white">{t('sidebar.dashboard')}</h2>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${PHASE_META[phase].badgeClass}`}>
                            {PHASE_META[phase].label}
                        </span>
                    </div>
                    <p className="text-slate-400 text-xs sm:text-sm">
                        {uiMode === 'ESSENTIAL'
                            ? `Vue Essentielle · ${PHASE_META[phase].description}`
                            : 'Vue Complète · Maintenez appuyé sur une carte pour réorganiser'}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* Phase switcher (Prod / Admin) */}
                    {canChangePhase && (
                        <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
                            {(['PREP', 'SHOOT', 'WRAP'] as ProjectPhase[]).map((p) => (
                                <button
                                    key={p}
                                    onClick={() => void setPhase(p)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                        phase === p
                                            ? 'bg-emerald-600 text-white'
                                            : 'text-slate-400 hover:text-white'
                                    }`}
                                >
                                    {PHASE_META[p].shortLabel}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* Essential / Complete Mode Toggle */}
                    <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
                        <button
                            onClick={() => setUiMode('ESSENTIAL')}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                uiMode === 'ESSENTIAL'
                                    ? 'bg-amber-500 text-cinema-950'
                                    : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            Essentiel
                        </button>
                        <button
                            onClick={() => setUiMode('COMPLETE')}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                uiMode === 'COMPLETE'
                                    ? 'bg-slate-700 text-white'
                                    : 'text-slate-400 hover:text-white'
                            }`}
                        >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Complet
                        </button>
                    </div>

                    {/* Department Selector (Prod/Régie) */}
                    {(user?.department === 'PRODUCTION' || user?.department === Department.REGIE) ? (
                        <div className="flex items-center gap-2 bg-cinema-900 px-3 py-1.5 rounded-lg border border-cinema-700">
                            <Users className="text-eco-400 h-4 w-4 shrink-0" />
                            <select
                                value={currentDept}
                                onChange={(e) => setCurrentDept(e.target.value)}
                                className="bg-transparent text-white text-xs sm:text-sm font-semibold focus:outline-none cursor-pointer"
                            >
                                <option value="PRODUCTION">PRODUCTION</option>
                                <option disabled>──────────</option>
                                {Object.values(Department).map(dept => (
                                    <option key={dept} value={dept}>{dept}</option>
                                ))}
                            </select>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2 bg-cinema-900 px-3 py-1.5 rounded-lg border border-cinema-700">
                            <Users className="text-eco-400 h-4 w-4" />
                            <span className="text-white text-xs sm:text-sm font-semibold">{currentDept}</span>
                        </div>
                    )}
                </div>
            </div>

            {/* BLOC 1: AUJOURD'HUI (Prep Summary in PREP phase, DailyDashboard in SHOOT phase) */}
            {phase === 'PREP' ? (
                <div className="bg-gradient-to-r from-cinema-800 via-cinema-800 to-amber-950/30 rounded-xl p-4 sm:p-5 border border-amber-500/30 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        {daysToJ1 !== null && daysToJ1 > 0 && (
                            <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-center shrink-0">
                                <div className="text-2xl font-black text-amber-400 leading-none">J-{daysToJ1}</div>
                                <div className="text-[10px] font-bold uppercase text-amber-200/80 mt-1">avant J1</div>
                            </div>
                        )}
                        <div className="space-y-1 min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                                En cours · Préparation
                            </div>
                            {nextRetroEvent ? (
                                <button
                                    onClick={() => setActiveTab('retro-planning')}
                                    className="text-left group block"
                                >
                                    <div className="text-sm sm:text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                                        {nextRetroEvent.title}
                                    </div>
                                    <div className="text-xs text-slate-400">
                                        {new Date(`${nextRetroEvent.startDate}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                                        {nextRetroEvent.endDate && nextRetroEvent.endDate !== nextRetroEvent.startDate
                                            ? ` → ${new Date(`${nextRetroEvent.endDate}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}`
                                            : ''}
                                        {nextRetroEvent.location ? ` · ${nextRetroEvent.location}` : ''}
                                    </div>
                                </button>
                            ) : (
                                <div className="text-sm text-slate-300">Aucun jalon à venir dans le rétro-planning.</div>
                            )}
                        </div>
                    </div>

                    {nextLogisticsEvent && (
                        <button
                            onClick={() => setActiveTab('logistics')}
                            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-cinema-900/70 hover:bg-cinema-900 border border-cinema-700 hover:border-amber-500/40 transition-colors text-left shrink-0"
                        >
                            <Truck className="h-5 w-5 text-amber-400 shrink-0" />
                            <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase text-slate-400">
                                    Prochain transport
                                    {nextLogisticsEvent.type === 'pickup' || nextLogisticsEvent.type === 'pickup_set'
                                        ? ' · Enlèvement'
                                        : nextLogisticsEvent.type === 'dropoff' || nextLogisticsEvent.type === 'dropoff_set'
                                            ? ' · Retour'
                                            : nextLogisticsEvent.type === 'roundtrip'
                                                ? ' · Aller-Retour'
                                                : ''}
                                </div>
                                <div className="text-xs font-bold text-white truncate max-w-[220px]">
                                    {nextLogisticsEvent.location}
                                </div>
                                <div className="text-[11px] text-amber-300 font-mono">
                                    {new Date(`${nextLogisticsEvent.date}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })} · {nextLogisticsEvent.time || '09:00'}
                                    {nextLogisticsEvent.resolvedReturnDate && nextLogisticsEvent.resolvedReturnDate !== nextLogisticsEvent.date && (
                                        <span className="text-indigo-300">
                                            {' '}→ retour {new Date(`${nextLogisticsEvent.resolvedReturnDate}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </button>
                    )}
                </div>
            ) : (
                <DailyDashboard overrideDepartment={currentDept} />
            )}

            {/* BLOC 2: À TRAITER MAINTENANT (Alertes actives en 1 clic) */}
            {alerts.activeItems.length > 0 ? (
                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-red-400" />
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-red-300">
                                À traiter maintenant
                            </h3>
                        </div>
                        <AlertBadge count={alerts.totalActions} size="sm" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {alerts.activeItems.map((item) => (
                            <button
                                key={item.tab}
                                onClick={() => setActiveTab(item.tab)}
                                className="flex items-center justify-between gap-3 p-3 rounded-lg bg-cinema-900/80 hover:bg-cinema-900 border border-red-500/25 hover:border-red-400/60 transition-all text-left group"
                            >
                                <div className="min-w-0">
                                    <div className="text-sm font-bold text-white group-hover:text-red-200 truncate">
                                        {item.label}
                                    </div>
                                    <div className="text-xs text-red-300/90 truncate">{item.detail}</div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    <AlertBadge count={item.count} size="md" />
                                    <ArrowRight className="h-4 w-4 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                                </div>
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Tout est à jour — aucune validation ou alerte en attente.</span>
                </div>
            )}

            {/* BLOC 3: Compact Draggable Grid (Unified small tiles — Filtered in Essential, Full in Complete) */}
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
            >
                <SortableContext
                    items={displayedWidgetIds}
                    strategy={rectSortingStrategy}
                >
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {displayedWidgetIds.map((id) => {
                            const widget = renderWidget(id);
                            if (!widget) return null;

                            return (
                                <SortableWidget key={id} id={id}>
                                    {widget}
                                </SortableWidget>
                            );
                        })}
                    </div>
                </SortableContext>
            </DndContext>

            {/* Expand to Complete Mode */}
            {uiMode === 'ESSENTIAL' && hiddenWidgetsCount > 0 && (
                <div className="flex justify-center pt-1">
                    <button
                        onClick={() => setUiMode('COMPLETE')}
                        className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold bg-cinema-800 hover:bg-cinema-700 text-slate-300 hover:text-white border border-cinema-700 transition-colors"
                    >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Afficher tous les outils ({hiddenWidgetsCount} autres modules)
                    </button>
                </div>
            )}
        </div>
    );
};

// Memoize all widget components to prevent unnecessary re-renders
const MemoizedOrdersWidget = React.memo(OrdersWidget);
const MemoizedInventoryWidget = React.memo(InventoryWidget);
const MemoizedCallSheetWidget = React.memo(CallSheetWidget);
const MemoizedHoursWidget = React.memo(HoursWidget);
const MemoizedRenfortsWidget = React.memo(RenfortsWidget);
const MemoizedLogisticsWidget = React.memo(LogisticsWidget);
const MemoizedEnergyWidget = React.memo(EnergyWidget);
const MemoizedCateringWidget = React.memo(CateringWidget);
const MemoizedExpensesWidget = React.memo(ExpensesWidget);
const MemoizedTeamWidget = React.memo(TeamWidget);
const MemoizedBuyBackWidget = React.memo(BuyBackWidget);
const MemoizedSocialWidget = React.memo(SocialWidget);
const MemoizedMyListsTile = React.memo(MyListsTile);