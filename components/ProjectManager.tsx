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
import { PHASE_META, useUiExperience } from '@/hooks/useUiExperience';
import { AlertBadge } from './AlertBadge';
import { MyListsWidget } from './MyListsWidget';
import { DndContext, closestCenter, TouchSensor, MouseSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// --- Widget Components ---

// Theme Enums
// Theme Enums
const THEME_CLASSES = {
    QUOTIDIEN: "w-full h-full bg-cinema-800 p-6 rounded-xl text-white shadow-lg border border-cinema-700 text-left hover:bg-cinema-700 transition-colors group",
    PRODUCTION: "w-full h-full bg-gradient-to-br from-[#4c1d95] to-cinema-900 p-6 rounded-xl text-white shadow-lg border border-purple-500/50 text-left hover:from-[#5b21b6] transition-colors group",
    COMPTE: "w-full h-full bg-gradient-to-br from-[#831843] to-cinema-900 p-6 rounded-xl text-white shadow-lg border border-pink-500/50 text-left hover:from-[#9d174d] transition-colors group"
};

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
            {/* Visual Drag Handle - NOW ACTS AS THE TRIGGER */}
            <div
                {...attributes}
                {...listeners}
                className="absolute top-2 left-1/2 -translate-x-1/2 z-20 text-white/50 bg-black/20 rounded-full px-4 py-1 cursor-grab active:cursor-grabbing touch-none hover:bg-black/40 transition-colors"
                title="Déplacer le widget"
            >
                <GripHorizontal className="h-4 w-4" />
            </div>
            {children}
        </div>
    );
};

const OrdersWidget = ({ onClick }: { onClick: () => void }) => {
    const alerts = useAlertCounts();
    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Gestion Commandes</h3>
                <div className="relative">
                    <ClipboardList className="h-6 w-6 text-red-500 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.orders} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-cinema-800" />
                </div>
            </div>
            <p className="text-4xl font-bold mt-2 text-red-500">{alerts.orders}</p>
            <p className="text-xs text-slate-400 mt-1">Demandes en attente</p>
        </button>
    );
};

const InventoryWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    const alerts = useAlertCounts();
    const filteredItems = currentDept === 'PRODUCTION'
        ? project.items
        : project.items.filter(i => i.department === currentDept);

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-90">Consommables {currentDept !== 'PRODUCTION' && `(${currentDept})`}</h3>
                <div className="relative">
                    <Package className="h-6 w-6 text-emerald-400 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.inventory} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-cinema-800" />
                </div>
            </div>
            <p className="text-4xl font-bold mt-2">
                {filteredItems.filter(i => i.purchased && (!i.surplusAction || i.surplusAction === SurplusAction.NONE) && i.quantityCurrent > 0).length} <span className="text-lg opacity-50 font-normal">articles</span>
            </p>
            <p className="text-xs mt-2 opacity-70">Cliquez pour voir l'inventaire</p>
            {alerts.inventory > 0 && (
                <p className="text-xs text-red-400 font-semibold mt-1">
                    {alerts.inventory} article{alerts.inventory > 1 ? 's' : ''} à réceptionner
                </p>
            )}
        </button>
    );
};

const CallSheetWidget = ({ onClick }: { onClick: () => void }) => (
    <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
        <div className="flex justify-between items-start">
            <h3 className="text-lg font-semibold opacity-70">Feuilles de Service</h3>
            <FileText className="h-6 w-6 text-blue-300 group-hover:scale-110 transition-transform" />
        </div>
        <p className="text-4xl font-bold mt-2 text-blue-300"><span className="text-2xl">PDF</span></p>
        <p className="text-xs text-slate-400 mt-1">Planning journalier</p>
    </button>
);

const HoursWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, user } = useProject();
    // Logic extracted
    const formatted = React.useMemo(() => {
        const now = new Date();
        const getWeekNumber = (d: Date) => {
            d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
            d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
            const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
            return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
        };
        const currentWeek = getWeekNumber(now);
        const currentYear = now.getUTCFullYear();

        const currentWeekLogs = project.timeLogs?.filter(l => {
            if (l.userId !== user?.email) return false;
            const logDate = new Date(l.date);
            return getWeekNumber(logDate) === currentWeek && logDate.getUTCFullYear() === currentYear;
        }) || [];

        const total = currentWeekLogs.reduce((acc, l) => acc + l.totalHours, 0);
        const hours = Math.floor(total);
        const minutes = Math.round((total - hours) * 60);
        return `${hours}h${minutes > 0 ? minutes.toString().padStart(2, '0') : ''}`;
    }, [project.timeLogs, user]);

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Feuilles d'heures</h3>
                <Clock className="h-6 w-6 text-blue-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="mt-2"><p className="text-4xl font-bold text-blue-400">{formatted}</p></div>
            <p className="text-xs text-slate-400 mt-1">Total Semaine en cours</p>
        </button>
    );
};

const RenfortsWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    const alerts = useAlertCounts();
    const count = React.useMemo(() => {
        const now = new Date();
        const getWeekNumber = (d: Date) => {
            d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
            d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
            const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
            return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
        };
        const currentWeek = getWeekNumber(now);
        const currentYear = now.getUTCFullYear();
        let c = 0;
        (project.reinforcements || []).forEach(r => {
            const rDate = new Date(r.date);
            const rWeek = getWeekNumber(rDate);
            if (rWeek === currentWeek && rDate.getUTCFullYear() === currentYear) {
                if (currentDept === 'PRODUCTION' || r.department === currentDept) {
                    c += (r.staff?.length || r.names?.length || 0);
                }
            }
        });
        return c;
    }, [project.reinforcements, currentDept]);

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Renforts</h3>
                <div className="relative">
                    <Users className="h-6 w-6 text-indigo-400 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.renforts} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-cinema-800" />
                </div>
            </div>
            <div className="mt-2 text-4xl font-bold text-indigo-400">{count}</div>
            <p className="text-xs text-slate-400 mt-1">Renforts cette semaine</p>
            {alerts.renforts > 0 && (
                <p className="text-xs text-red-400 font-semibold mt-1">
                    {alerts.renforts} demande{alerts.renforts > 1 ? 's' : ''} à valider
                </p>
            )}
        </button>
    );
};

const LogisticsWidget = ({ onClick }: { onClick: () => void }) => {
    const { currentDept } = useProject();
    const { logistics } = useLogistics();
    const alerts = useAlertCounts();
    const upcoming = (logistics || []).filter(l => {
        const d = new Date(l.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (d < today) return false;

        // Production & Régie see all
        if (currentDept === 'PRODUCTION' || currentDept === 'Régie' || currentDept === 'REGIE') return true;

        // Others see only their requests
        return l.department === currentDept;
    }).length;

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Aller-Retour Matériel</h3>
                <div className="relative">
                    <Truck className="h-6 w-6 text-amber-400 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.logistics} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-cinema-800" />
                </div>
            </div>
            <div className="mt-2 text-4xl font-bold text-amber-400">{upcoming}</div>
            <p className="text-xs text-slate-400 mt-1">À venir</p>
            {alerts.logistics > 0 && (
                <p className="text-xs text-red-400 font-semibold mt-1">
                    {alerts.logistics} alerte{alerts.logistics > 1 ? 's' : ''} à traiter
                </p>
            )}
        </button>
    );
};

const EnergyWidget = ({ onClick }: { onClick: () => void }) => {
    const { project, currentDept } = useProject();
    if (currentDept !== 'PRODUCTION' && currentDept !== 'Régie' && currentDept !== 'REGIE') return null;

    const todayLog = (project.energyLogs || []).find(l => l.date === new Date().toISOString().split('T')[0]);
    const hours = todayLog?.generatorHours || 0;

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Énergie</h3>
                <Zap className="h-6 w-6 text-yellow-400 group-hover:scale-110 transition-transform" />
            </div>
            <div className="mt-2 text-4xl font-bold text-yellow-400">{hours}h</div>
            <p className="text-xs text-slate-400 mt-1">Groupe aujourd'hui</p>
        </button>
    );
};



const CateringWidget = ({ onClick }: { onClick: () => void }) => {
    const { project } = useProject();
    const todayCount = project.cateringLogs?.filter(l => l.date === new Date().toISOString().split('T')[0] && l.hasEaten).length || 0;
    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">REPAS</h3>
                <Utensils className="h-6 w-6 text-orange-400 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-4xl font-bold mt-2 text-orange-400">{todayCount}</p>
            <p className="text-xs text-slate-400 mt-1">Repas d'aujourd'hui</p>
        </button>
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
        <button onClick={onClick} className={THEME_CLASSES.PRODUCTION}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Note de Frais</h3>
                <div className="relative">
                    <Receipt className="h-6 w-6 text-purple-400 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.expenses} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-[#4c1d95]" />
                </div>
            </div>
            <p className="text-4xl font-bold mt-2 text-purple-400">{count}</p>
            <p className="text-xs text-slate-400 mt-1">Justificatifs & Remboursements</p>
            {alerts.expenses > 0 && (
                <p className="text-xs text-red-400 font-semibold mt-1">
                    {alerts.expenses} note{alerts.expenses > 1 ? 's' : ''} à valider
                </p>
            )}
        </button>
    );
};

const TeamWidget = ({ onClick }: { onClick: () => void }) => {
    const { userProfiles, project } = useProject();
    const { offlineMembers } = useTeam();

    // Filter profiles belonging to THIS project
    const projectMembers = userProfiles.filter(profile => {
        const p = profile as any;

        // Safety check
        if (!project?.id) return false;

        // Case 1: Active project
        if (p.currentProjectId === project.id) return true;

        // Case 2: Project in history
        if (p.projectHistory && Array.isArray(p.projectHistory)) {
            if (p.projectHistory.some((h: any) => h.projectId === project.id || h.id === project.id)) return true;
        }

        // Case 3: Explicitly in project members map
        if (project.members && project.members[profile.id]) return true;

        return false;
    });

    // Total Count = Real Members + Offline Members
    const totalCount = projectMembers.length + offlineMembers.length;

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Bible Équipe Tournage</h3>
                <Users className="h-6 w-6 text-green-400 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-4xl font-bold mt-2 text-green-400">{totalCount}</p>
            <p className="text-xs text-slate-400 mt-1">Annuaire & Fiches</p>
        </button>
    );
};

const BuyBackWidget = ({ onClick }: { onClick: () => void }) => {
    const { buyBackItems } = useMarketplace();
    return (
        <button onClick={onClick} className={THEME_CLASSES.PRODUCTION}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Ventes à l'équipe</h3>
                <ShoppingBag className="h-6 w-6 text-yellow-400 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-4xl font-bold mt-2 text-yellow-400">{buyBackItems?.filter(i => i.status === 'AVAILABLE').length || 0}</p>
            <p className="text-xs text-slate-400 mt-1">Zone de réemploi interne</p>
        </button>
    );
};

const SocialWidget = ({ onClick }: { onClick: () => void }) => {
    const alerts = useAlertCounts();
    return (
        <button onClick={onClick} className={THEME_CLASSES.COMPTE}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Messagerie</h3>
                <div className="relative">
                    <MessageSquare className="h-6 w-6 text-pink-500 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.social} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-[#831843]" />
                </div>
            </div>
            <p className="text-4xl font-bold mt-2 text-pink-500">{alerts.social}</p>
            <p className="text-xs text-slate-400 mt-1">Nouveaux messages</p>
        </button>
    );
};

const RetroPlanningTile = ({ onClick }: { onClick: () => void }) => {
    const { project } = useProject();
    const alerts = useAlertCounts();
    const events = project.retroPlanning || [];
    const today = new Date().toISOString().split('T')[0];
    const upcoming = events
        .filter(e => e.status !== 'DONE' && (e.endDate || e.startDate) >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const nextEvent = upcoming[0];

    return (
        <button onClick={onClick} className={THEME_CLASSES.QUOTIDIEN}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Rétro-Planning</h3>
                <div className="relative">
                    <CalendarClock className="h-6 w-6 text-amber-400 group-hover:scale-110 transition-transform" />
                    <AlertBadge count={alerts.retroPlanning} size="md" className="absolute -top-2.5 -right-2.5 ring-2 ring-cinema-800" />
                </div>
            </div>
            <p className="text-4xl font-bold mt-2 text-amber-400">{upcoming.length}</p>
            <p className="text-xs text-slate-400 mt-1 truncate">
                {nextEvent ? `Prochain : ${nextEvent.title}` : 'Calendrier de prépa'}
            </p>
            {alerts.retroPlanning > 0 && (
                <p className="text-xs text-red-400 font-semibold mt-1">
                    {alerts.retroPlanning} point{alerts.retroPlanning > 1 ? 's' : ''} de vigilance
                </p>
            )}
        </button>
    );
};

const MyListsTile = ({ onClick }: { onClick: () => void }) => {
    const { getUserTemplates, user } = useProject();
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
        <button onClick={onClick} className={THEME_CLASSES.COMPTE}>
            <div className="flex justify-between items-start">
                <h3 className="text-lg font-semibold opacity-70">Mes Listes</h3>
                <ClipboardList className="h-6 w-6 text-emerald-400 group-hover:scale-110 transition-transform" />
            </div>
            <p className="text-4xl font-bold mt-2 text-emerald-400">{count}</p>
            <p className="text-xs text-slate-400 mt-1">Listes enregistrées</p>
        </button>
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

    const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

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

    const quickActions = useMemo(() => {
        if (phase === 'PREP') {
            return [
                { id: 'retro-planning', label: 'Rétro-Planning', sub: 'Calendrier prépa', icon: CalendarClock, color: 'text-amber-400 bg-amber-500/15 border-amber-500/30' },
                { id: 'pdt-manager', label: 'Grille PDT', sub: `${(project.pdtDays || []).filter(d => d.type === 'SHOOT').length || 0} j. tournage`, icon: CalendarRange, color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' },
                { id: 'logistics', label: 'Matériel', sub: 'Allers-retours', icon: Truck, color: 'text-sky-400 bg-sky-500/15 border-sky-500/30' },
                { id: 'renforts', label: 'Renforts', sub: 'Équipe & 2nd Unit', icon: Users, color: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30' },
            ];
        }
        if (phase === 'WRAP') {
            return [
                { id: 'local_marketplace', label: 'Ventes équipe', sub: 'Réemploi interne', icon: ShoppingBag, color: 'text-yellow-400 bg-yellow-500/15 border-yellow-500/30' },
                { id: 'donations', label: 'Éco. Circulaire', sub: 'Dons & surplus', icon: Recycle, color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' },
                { id: 'expenses', label: 'Notes de Frais', sub: 'Justificatifs', icon: Receipt, color: 'text-purple-400 bg-purple-500/15 border-purple-500/30' },
                { id: 'report', label: 'Rapport RSE+', sub: 'Bilan final', icon: FileText, color: 'text-sky-400 bg-sky-500/15 border-sky-500/30' },
            ];
        }
        return [
            { id: 'callsheets', label: 'Feuille de Service', sub: 'Call du jour', icon: FileText, color: 'text-blue-400 bg-blue-500/15 border-blue-500/30' },
            { id: 'timesheet', label: 'Mes Heures', sub: 'Saisie rapide', icon: Clock, color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' },
            { id: 'logistics', label: 'Matériel', sub: 'Allers-retours', icon: Truck, color: 'text-amber-400 bg-amber-500/15 border-amber-500/30' },
            { id: 'renforts', label: 'Renforts', sub: 'Demandes', icon: Users, color: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30' },
        ];
    }, [phase, project.pdtDays]);

    // --- Dashboard Order Logic ---
    const allWidgets = [
        'orders', // Added
        'retro-planning',
        'inventory', 'callsheets', 'timesheet', 'renforts', 'logistics',
        'catering', 'energy', 'expenses', 'team', 'buyback', 'social',
        'my-lists' // Added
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

        // Permissions checks
        if (id === 'catering' && currentDept !== 'Régie' && currentDept !== 'PRODUCTION') return null;
        if (id === 'energy' && currentDept !== 'Régie' && currentDept !== 'REGIE' && currentDept !== 'PRODUCTION') return null;
        if (id === 'orders' && currentDept !== 'Régie' && currentDept !== 'REGIE' && currentDept !== 'PRODUCTION') return null;


        switch (id) {
            case 'orders': return <OrdersWidget onClick={() => setActiveTab('orders')} />;
            case 'retro-planning': return <RetroPlanningTile onClick={() => setActiveTab('retro-planning')} />;
            case 'inventory': return <InventoryWidget onClick={() => setActiveTab('inventory')} />;
            case 'callsheets': return <CallSheetWidget onClick={() => setActiveTab('callsheets')} />;
            case 'timesheet': return <HoursWidget onClick={() => setActiveTab('timesheet')} />;
            case 'renforts': return <RenfortsWidget onClick={() => setActiveTab('renforts')} />;
            case 'logistics': return <LogisticsWidget onClick={() => setActiveTab('logistics')} />;
            case 'energy': return <EnergyWidget onClick={() => setActiveTab('energy')} />;

            case 'catering': return <CateringWidget onClick={() => setActiveTab('catering')} />;
            case 'expenses': return <ExpensesWidget onClick={() => setActiveTab('expenses')} />;
            case 'team': return <TeamWidget onClick={() => setActiveTab('team')} />;
            case 'buyback': return <BuyBackWidget onClick={() => setActiveTab('buyback')} />;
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

            {/* BLOC 3: 4 ACTIONS RAPIDES */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {quickActions.map((act) => {
                    const Icon = act.icon;
                    const badge = alerts.byTab[act.id] || 0;
                    return (
                        <button
                            key={act.id}
                            onClick={() => setActiveTab(act.id)}
                            className="relative flex items-center gap-3 p-3.5 rounded-xl bg-cinema-800 hover:bg-cinema-700/80 border border-cinema-700 hover:border-slate-500 transition-all text-left group"
                        >
                            <div className={`p-2.5 rounded-lg border shrink-0 ${act.color}`}>
                                <Icon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-sm font-bold text-white truncate">{act.label}</div>
                                <div className="text-[11px] text-slate-400 truncate">{act.sub}</div>
                            </div>
                            <AlertBadge count={badge} size="sm" className="absolute top-2 right-2" />
                        </button>
                    );
                })}
            </div>

            {/* BLOC 4: Draggable Grid (Filtered in Essential Mode, Full in Complete Mode) */}
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
            >
                <SortableContext
                    items={displayedWidgetIds}
                    strategy={rectSortingStrategy}
                >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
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