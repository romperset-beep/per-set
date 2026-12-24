import { useState, useEffect, useMemo, useCallback } from 'react';
import { useProject } from '../context/ProjectContext';
import { ProjectPhase } from '../types';
import { toLocalDateStr } from '../utils/dateUtils';

export type UiMode = 'ESSENTIAL' | 'COMPLETE';

const UI_MODE_STORAGE_KEY = 'perset_ui_mode_v1';
const UI_MODE_EVENT = 'perset-ui-mode-changed';

export const PHASE_META: Record<
  ProjectPhase,
  { label: string; shortLabel: string; description: string; badgeClass: string }
> = {
  PREP: {
    label: 'Préparation',
    shortLabel: 'Prépa',
    description: 'Rétro-planning, PDT, repérages, équipe & logistique',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  SHOOT: {
    label: 'Tournage',
    shortLabel: 'Tournage',
    description: 'Feuilles de service, heures, repas, stock, renforts & matériel',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  WRAP: {
    label: 'Fin de tournage',
    shortLabel: 'Wrap',
    description: 'Ventes équipe, économie circulaire, notes de frais & bilan RSE+',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
};

export const ESSENTIAL_TABS_BY_PHASE: Record<ProjectPhase, string[]> = {
  PREP: [
    'dashboard',
    'retro-planning',
    'pdt-manager',
    'logistics',
    'renforts',
    'team',
    'my-lists',
    'social',
  ],
  SHOOT: [
    'dashboard',
    'callsheets',
    'timesheet',
    'catering',
    'inventory',
    'orders',
    'logistics',
    'renforts',
    'team',
    'expenses',
    'social',
  ],
  WRAP: [
    'dashboard',
    'local_marketplace',
    'donations',
    'inter_marketplace',
    'report',
    'ecoprod-checklist',
    'justificatifs-ecoprod',
    'expenses',
    'inventory',
    'social',
  ],
};

export const ESSENTIAL_WIDGETS_BY_PHASE: Record<ProjectPhase, string[]> = {
  PREP: ['retro-planning', 'pdt-manager', 'logistics', 'renforts', 'team', 'my-lists', 'social'],
  SHOOT: ['callsheets', 'timesheet', 'logistics', 'renforts', 'inventory', 'orders', 'catering', 'social'],
  WRAP: ['buyback', 'expenses', 'inventory', 'social', 'logistics', 'team'],
};

const readStoredUiMode = (): UiMode => {
  if (typeof window === 'undefined') return 'ESSENTIAL';
  const stored = window.localStorage.getItem(UI_MODE_STORAGE_KEY);
  return stored === 'COMPLETE' ? 'COMPLETE' : 'ESSENTIAL';
};

export const useUiExperience = () => {
  const { project, updateProjectDetails, user } = useProject();
  const [uiMode, setUiModeState] = useState<UiMode>(readStoredUiMode);

  useEffect(() => {
    const sync = () => setUiModeState(readStoredUiMode());
    window.addEventListener(UI_MODE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(UI_MODE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setUiMode = useCallback((mode: UiMode) => {
    setUiModeState(mode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
      window.dispatchEvent(new Event(UI_MODE_EVENT));
    }
  }, []);

  const toggleUiMode = useCallback(() => {
    setUiMode(uiMode === 'ESSENTIAL' ? 'COMPLETE' : 'ESSENTIAL');
  }, [uiMode, setUiMode]);

  // Auto-detect phase from shooting dates if not explicitly saved on the project
  const phase: ProjectPhase = useMemo(() => {
    if (project?.phase === 'PREP' || project?.phase === 'SHOOT' || project?.phase === 'WRAP') {
      return project.phase;
    }
    const today = toLocalDateStr();
    if (project?.shootingStartDate && today < project.shootingStartDate) {
      return 'PREP';
    }
    if (project?.shootingEndDate && today > project.shootingEndDate) {
      return 'WRAP';
    }
    return 'SHOOT';
  }, [project?.phase, project?.shootingStartDate, project?.shootingEndDate]);

  const canChangePhase =
    user?.department === 'PRODUCTION' || user?.isAdmin || user?.email === 'romperset@gmail.com';

  const setPhase = useCallback(
    async (nextPhase: ProjectPhase) => {
      if (!canChangePhase) return;
      await updateProjectDetails({ phase: nextPhase });
    },
    [canChangePhase, updateProjectDetails]
  );

  const isEssentialTab = useCallback(
    (tabId: string) => {
      if (uiMode === 'COMPLETE') return true;
      return ESSENTIAL_TABS_BY_PHASE[phase].includes(tabId);
    },
    [uiMode, phase]
  );

  const isEssentialWidget = useCallback(
    (widgetId: string) => {
      if (uiMode === 'COMPLETE') return true;
      return ESSENTIAL_WIDGETS_BY_PHASE[phase].includes(widgetId);
    },
    [uiMode, phase]
  );

  return {
    phase,
    setPhase,
    canChangePhase,
    phaseMeta: PHASE_META[phase],
    uiMode,
    setUiMode,
    toggleUiMode,
    isEssentialTab,
    isEssentialWidget,
  };
};
