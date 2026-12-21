import React from 'react';
import {
    LayoutDashboard,
    Package,
    Users,
    Menu,
    Clock,
    FileText,
    type LucideIcon
} from 'lucide-react';
import { useProject } from '../context/ProjectContext';
import { useIsMobile } from '../hooks/useIsMobile';
import { useAlertCounts } from '../hooks/useAlertCounts';
import { AlertBadge } from './AlertBadge';

interface BottomNavProps {
    activeTab: string;
    setActiveTab: (tab: string) => void;
    unreadCount?: number;
    onMenuClick: () => void;
}

interface NavItem {
    id: string;
    icon: LucideIcon;
    label: string;
    badge?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
    activeTab,
    setActiveTab,
    onMenuClick
}) => {
    const isMobile = useIsMobile();
    const { project } = useProject();
    const alerts = useAlertCounts();

    if (!isMobile) return null;

    const features = project?.features;

    const mainTabs: NavItem[] = [
        { id: 'dashboard', icon: LayoutDashboard, label: 'Tableau', badge: alerts.dashboardTotal },
        features?.['callsheets'] !== false ? { id: 'callsheet-summary', icon: FileText, label: 'FDS' } : null,
        features?.['timesheet'] !== false ? { id: 'timesheet', icon: Clock, label: 'Heures' } : null,
        features?.['inventory'] !== false ? { id: 'inventory', icon: Package, label: 'Stock', badge: alerts.inventory } : null,
        features?.['social'] !== false ? { id: 'social', icon: Users, label: 'Social', badge: alerts.social } : null,
    ].filter(Boolean) as NavItem[];

    return (
        <nav className="fixed bottom-0 left-0 right-0 bg-cinema-900 border-t border-cinema-700 z-40 md:hidden safe-area-bottom">
            <div className="flex justify-around items-center h-16">
                {/* Menu Button */}
                <button
                    onClick={onMenuClick}
                    className="flex flex-col items-center justify-center flex-1 py-2 text-slate-400 active:bg-cinema-800 transition-colors"
                >
                    <div className="relative">
                        <Menu size={24} />
                        <AlertBadge
                            count={alerts.sidebarTotal}
                            size="xs"
                            className="absolute -top-1.5 -right-2 ring-2 ring-cinema-900"
                        />
                    </div>
                    <span className="text-xs mt-1">Menu</span>
                </button>

                {/* Main Tabs */}
                {mainTabs.map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex flex-col items-center justify-center flex-1 py-2 transition-colors relative ${activeTab === tab.id
                            ? 'text-eco-400'
                            : 'text-slate-400 active:bg-cinema-800'
                            }`}
                    >
                        <div className="relative">
                            <tab.icon size={24} />
                            <AlertBadge
                                count={tab.badge || 0}
                                size="xs"
                                className="absolute -top-1.5 -right-2 ring-2 ring-cinema-900"
                            />
                        </div>
                        <span className="text-xs mt-1">{tab.label}</span>
                    </button>
                ))}
            </div>
        </nav>
    );
};
