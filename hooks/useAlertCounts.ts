import { useMemo } from 'react';
import { useProject } from '../context/ProjectContext';
import { useLogistics } from '../context/LogisticsContext';
import { useSocial } from '../context/SocialContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { useExpenses } from '../context/ExpenseContext';
import { useNotification } from '../context/NotificationContext';
import { useIsMobile } from './useIsMobile';
import { ExpenseStatus } from '../types';

export interface ActiveAlertItem {
  tab: string;
  label: string;
  count: number;
  detail: string;
}

export interface AlertCounts {
  orders: number;
  inventory: number;
  renforts: number;
  logistics: number;
  expenses: number;
  social: number;
  interMarketplace: number;
  retroPlanning: number;
  notifications: number;
  byTab: Record<string, number>;
  dashboardTotal: number;
  sidebarTotal: number;
  totalActions: number;
  bellTotal: number;
  activeItems: ActiveAlertItem[];
}

export const useAlertCounts = (): AlertCounts => {
  const { project, currentDept, unreadCount, itemsToReceiveCount } = useProject();
  const { logistics } = useLogistics();
  const { unreadSocialCount } = useSocial();
  const { unreadMarketplaceCount } = useMarketplace();
  const { expenseReports } = useExpenses();
  const { unreadNotificationCount } = useNotification();
  const isMobile = useIsMobile();

  return useMemo(() => {
    const features = project?.features;
    const isProd = currentDept === 'PRODUCTION';
    const isRegie = currentDept === 'REGIE' || currentDept === 'Régie';

    // 1. Commandes (PRODUCTION & Régie)
    const orders =
      features?.['orders'] !== false && (isProd || isRegie)
        ? unreadCount || 0
        : 0;

    // 2. Consommables / Stock à réceptionner
    const inventory =
      features?.['inventory'] !== false
        ? itemsToReceiveCount || 0
        : 0;

    // 3. Renforts en attente de validation (PRODUCTION)
    const renforts =
      features?.['renforts'] !== false && isProd && project?.reinforcements
        ? project.reinforcements.reduce((acc, r) => {
            const staff = r.staff || [];
            return acc + staff.filter((s) => s.validationStatus === 'PENDING').length;
          }, 0)
        : 0;

    // 4. Aller-Retour Matériel / Logistique (exclut usage / annulés / terminés)
    let logisticsAlerts = 0;
    if (features?.['logistics'] !== false) {
      const activeLogistics = (logistics || []).filter(
        (r) => r.type !== 'usage' && r.status !== 'CANCELLED' && r.status !== 'COMPLETED'
      );
      if (isProd || isRegie) {
        logisticsAlerts = activeLogistics.filter((r) => Boolean(r.pendingDate)).length;
      } else {
        logisticsAlerts = activeLogistics.filter(
          (r) => Boolean(r.pendingDate) && r.department === currentDept
        ).length;
      }
    }

    // 5. Notes de Frais en attente de validation (PRODUCTION)
    const expenses =
      features?.['expenses'] !== false && isProd
        ? (expenseReports || []).filter((r) => r.status === ExpenseStatus.PENDING).length
        : 0;

    // 6. Messagerie / Social
    const social =
      features?.['social'] !== false
        ? unreadSocialCount || 0
        : 0;

    // 7. Revente Inter-Productions (desktop uniquement, PRODUCTION uniquement — aligné avec Sidebar)
    const interMarketplace =
      features?.['inter_marketplace'] !== false && !isMobile && isProd
        ? unreadMarketplaceCount || 0
        : 0;

    // 8. Rétro-Planning (points de vigilance / conflits non résolus)
    const retroPlanning =
      features?.['retro-planning'] !== false
        ? (project?.retroPlanning || []).filter(
            (e) => Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE'
          ).length
        : 0;

    // 9. Notifications inbox non lues
    const notifications = unreadNotificationCount || 0;

    const byTab: Record<string, number> = {
      orders,
      inventory,
      renforts,
      logistics: logisticsAlerts,
      expenses,
      social,
      inter_marketplace: interMarketplace,
      'retro-planning': retroPlanning,
    };

    const dashboardTotal =
      orders + inventory + renforts + logisticsAlerts + expenses + social + retroPlanning;
    const sidebarTotal = dashboardTotal + interMarketplace;
    const totalActions = sidebarTotal;
    const bellTotal = totalActions + notifications;

    const activeItems: ActiveAlertItem[] = [];
    if (retroPlanning > 0) {
      activeItems.push({
        tab: 'retro-planning',
        label: 'Rétro-Planning',
        count: retroPlanning,
        detail: `${retroPlanning} point${retroPlanning > 1 ? 's' : ''} de vigilance`,
      });
    }
    if (renforts > 0) {
      activeItems.push({
        tab: 'renforts',
        label: 'Renforts',
        count: renforts,
        detail: `${renforts} demande${renforts > 1 ? 's' : ''} à valider`,
      });
    }
    if (orders > 0) {
      activeItems.push({
        tab: 'orders',
        label: 'Gestion Commandes',
        count: orders,
        detail: `${orders} commande${orders > 1 ? 's' : ''} en attente`,
      });
    }
    if (logisticsAlerts > 0) {
      activeItems.push({
        tab: 'logistics',
        label: 'Aller-Retour Matériel',
        count: logisticsAlerts,
        detail: isRegie
          ? `${logisticsAlerts} course${logisticsAlerts > 1 ? 's' : ''} validée${logisticsAlerts > 1 ? 's' : ''}`
          : `${logisticsAlerts} changement${logisticsAlerts > 1 ? 's' : ''} de date à valider`,
      });
    }
    if (inventory > 0) {
      activeItems.push({
        tab: 'inventory',
        label: 'Consommables',
        count: inventory,
        detail: `${inventory} article${inventory > 1 ? 's' : ''} à réceptionner`,
      });
    }
    if (expenses > 0) {
      activeItems.push({
        tab: 'expenses',
        label: 'Notes de Frais',
        count: expenses,
        detail: `${expenses} note${expenses > 1 ? 's' : ''} à valider`,
      });
    }
    if (social > 0) {
      activeItems.push({
        tab: 'social',
        label: 'Messagerie',
        count: social,
        detail: `${social} message${social > 1 ? 's' : ''} non lu${social > 1 ? 's' : ''}`,
      });
    }
    if (interMarketplace > 0) {
      activeItems.push({
        tab: 'inter_marketplace',
        label: 'Revente Inter-Productions',
        count: interMarketplace,
        detail: `${interMarketplace} nouvelle${interMarketplace > 1 ? 's' : ''} annonce${interMarketplace > 1 ? 's' : ''}`,
      });
    }

    return {
      orders,
      inventory,
      renforts,
      logistics: logisticsAlerts,
      expenses,
      social,
      interMarketplace,
      retroPlanning,
      notifications,
      byTab,
      dashboardTotal,
      sidebarTotal,
      totalActions,
      bellTotal,
      activeItems,
    };
  }, [
    project?.features,
    project?.reinforcements,
    project?.retroPlanning,
    currentDept,
    unreadCount,
    itemsToReceiveCount,
    logistics,
    expenseReports,
    unreadSocialCount,
    unreadMarketplaceCount,
    unreadNotificationCount,
    isMobile,
  ]);
};
