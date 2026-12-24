import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { db } from '../services/firebase';
import { collection, doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { Department, LogisticsRequest } from '../types';
import { useProject } from './ProjectContext';
import { useNotification } from './NotificationContext';
import {
    CustomCalendarEventInput,
    GoogleCalendarAuthError,
    clearCachedGoogleToken,
    createCustomGoogleCalendarEvent,
    ensureProjectGoogleCalendar,
    getCachedGoogleToken,
    getGoogleClientId,
    requestGoogleCalendarToken,
    syncLogisticsToGoogleCalendar,
} from '../services/googleCalendarService';

export type GcalSyncScope = 'ACTIVE_DEPT' | 'ALL';

interface LogisticsContextType {
    logistics: LogisticsRequest[];
    addLogisticsRequest: (request: LogisticsRequest) => Promise<void>;
    deleteLogisticsRequest: (requestId: string) => Promise<void>;
    gcalSyncEnabled: boolean;
    gcalConnected: boolean;
    gcalNeedsReconnect: boolean;
    gcalSyncing: boolean;
    gcalLastSyncAt: string | null;
    gcalSyncedCount: number;
    gcalCalendarId: string | null;
    gcalError: string | null;
    gcalScope: GcalSyncScope;
    setGcalScope: (scope: GcalSyncScope) => void;
    connectAndSyncGoogleCalendar: (scopeOverride?: GcalSyncScope) => Promise<void>;
    syncGoogleCalendarNow: () => Promise<void>;
    disconnectGoogleCalendar: () => void;
    addCustomGoogleCalendarEvent: (event: CustomCalendarEventInput) => Promise<{ calendarId: string; htmlLink?: string }>;
}

const LogisticsContext = createContext<LogisticsContextType | undefined>(undefined);

const readStoredJson = <T,>(key: string, fallback: T): T => {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
};

export const LogisticsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { project, user, currentDept } = useProject();
    const { addNotification } = useNotification();
    const [logistics, setLogistics] = useState<LogisticsRequest[]>([]);

    const [gcalSyncEnabled, setGcalSyncEnabled] = useState<boolean>(false);
    const [gcalConnected, setGcalConnected] = useState<boolean>(() => Boolean(getCachedGoogleToken()));
    const [gcalSyncing, setGcalSyncing] = useState<boolean>(false);
    const [gcalLastSyncAt, setGcalLastSyncAt] = useState<string | null>(null);
    const [gcalSyncedCount, setGcalSyncedCount] = useState<number>(0);
    const [gcalCalendarId, setGcalCalendarId] = useState<string | null>(null);
    const [gcalError, setGcalError] = useState<string | null>(null);
    const [gcalScope, setGcalScopeState] = useState<GcalSyncScope>('ACTIVE_DEPT');

    const hashesRef = useRef<Record<string, string>>({});
    const loadedProjectRef = useRef<string | null>(null);
    const syncQueueRef = useRef<Promise<void>>(Promise.resolve());

    // Load project-specific Google Calendar sync settings when project changes
    useEffect(() => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') {
            setGcalSyncEnabled(false);
            setGcalCalendarId(null);
            setGcalSyncedCount(0);
            hashesRef.current = {};
            return;
        }

        const enabled = localStorage.getItem(`perset_gcal_enabled_${projectId}`) === 'true';
        const storedCalId = localStorage.getItem(`perset_gcal_cal_${projectId}`);
        const storedScope = localStorage.getItem(`perset_gcal_scope_${projectId}`) as GcalSyncScope | null;
        const storedHashes = readStoredJson<Record<string, string>>(`perset_gcal_hashes_${projectId}`, {});

        hashesRef.current = storedHashes;
        setGcalSyncEnabled(enabled);
        setGcalCalendarId(storedCalId);
        setGcalScopeState(storedScope === 'ALL' ? 'ALL' : 'ACTIVE_DEPT');
        setGcalSyncedCount(Object.keys(storedHashes).length);
        setGcalConnected(Boolean(getCachedGoogleToken()));
        setGcalError(null);
    }, [project.id]);

    const setGcalScope = useCallback((scope: GcalSyncScope) => {
        setGcalScopeState(scope);
        if (project.id && project.id !== 'default-project') {
            localStorage.setItem(`perset_gcal_scope_${project.id}`, scope);
        }
    }, [project.id]);

    // Sync Logistics from Firestore
    useEffect(() => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') return;

        loadedProjectRef.current = null;
        const logisticsRef = collection(db, 'projects', projectId, 'logistics');
        const unsubLogistics = onSnapshot(logisticsRef, (snapshot) => {
            const logisticsData = snapshot.docs.map(docSnap => ({ ...docSnap.data(), id: docSnap.id } as LogisticsRequest));
            loadedProjectRef.current = projectId;
            setLogistics(prev => {
                if (JSON.stringify(prev) === JSON.stringify(logisticsData)) return prev;
                return logisticsData;
            });
        }, (err) => {
            console.error("[LogisticsSync] Error:", err);
        });

        return () => unsubLogistics();
    }, [project.id]);

    const isProdOrRegie = user?.department === 'PRODUCTION' || user?.department === Department.REGIE;

    const getScopedRequests = useCallback((scopeToUse: GcalSyncScope, items: LogisticsRequest[]) => {
        const includeDepartment = scopeToUse === 'ALL' && isProdOrRegie;
        if (includeDepartment) {
            return { scoped: items, includeDepartment: true };
        }
        const targetDept = isProdOrRegie ? currentDept : (user?.department || '');
        return {
            scoped: items.filter(r => r.department === targetDept),
            includeDepartment: false,
        };
    }, [isProdOrRegie, currentDept, user?.department]);

    const executeSync = useCallback(async (
        accessToken: string,
        items: LogisticsRequest[],
        scopeToUse: GcalSyncScope,
        showToastSummary = false
    ) => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') return;

        const runTask = async () => {
            setGcalSyncing(true);
            setGcalError(null);
            try {
                const storedCalId = localStorage.getItem(`perset_gcal_cal_${projectId}`);
                const calendarId = await ensureProjectGoogleCalendar(
                    accessToken,
                    projectId,
                    project.name,
                    storedCalId
                );

                localStorage.setItem(`perset_gcal_cal_${projectId}`, calendarId);
                setGcalCalendarId(calendarId);

                const { scoped, includeDepartment } = getScopedRequests(scopeToUse, items);
                const result = await syncLogisticsToGoogleCalendar({
                    accessToken,
                    calendarId,
                    projectId,
                    projectName: project.name,
                    requests: scoped,
                    includeDepartment,
                    previousHashes: hashesRef.current,
                });

                hashesRef.current = result.nextHashes;
                localStorage.setItem(`perset_gcal_hashes_${projectId}`, JSON.stringify(result.nextHashes));
                setGcalSyncedCount(Object.keys(result.nextHashes).length);
                setGcalLastSyncAt(
                    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
                );

                if (showToastSummary) {
                    const totalChanges = result.upsertedCount + result.deletedCount;
                    toast.success(
                        totalChanges > 0
                            ? `Google Agenda synchronisé (${result.upsertedCount} ajouté(s)/mis à jour, ${result.deletedCount} supprimé(s))`
                            : 'Google Agenda est déjà à jour !'
                    );
                }
            } catch (err) {
                if (err instanceof GoogleCalendarAuthError) {
                    setGcalConnected(false);
                    setGcalError(err.message);
                } else {
                    const msg = err instanceof Error ? err.message : 'Erreur lors de la synchronisation Google Agenda.';
                    setGcalError(msg);
                    if (showToastSummary) {
                        toast.error(msg);
                    }
                }
                console.error('[GoogleCalendarSync] Error:', err);
            } finally {
                setGcalSyncing(false);
            }
        };

        // Serialize sync runs so rapid Firestore snapshots never interleave
        syncQueueRef.current = syncQueueRef.current.then(runTask, runTask);
        return syncQueueRef.current;
    }, [project.id, project.name, getScopedRequests]);

    // Automatic live sync whenever logistics or scope changes while connected
    useEffect(() => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') return;
        if (!gcalSyncEnabled) return;
        if (loadedProjectRef.current !== projectId) return;

        const token = getCachedGoogleToken();
        if (!token) {
            setGcalConnected(false);
            return;
        }

        setGcalConnected(true);
        void executeSync(token, logistics, gcalScope, false);
    }, [project.id, gcalSyncEnabled, logistics, gcalScope, executeSync]);

    const connectAndSyncGoogleCalendar = useCallback(async (scopeOverride?: GcalSyncScope) => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') return;

        const clientId = getGoogleClientId();
        if (!clientId) {
            const msg = 'Client ID OAuth Google manquant. Renseignez-le ci-dessous ou dans VITE_GOOGLE_CLIENT_ID.';
            setGcalError(msg);
            toast.error(msg);
            return;
        }

        const effectiveScope = scopeOverride || gcalScope;
        if (scopeOverride) {
            setGcalScope(scopeOverride);
        }

        try {
            setGcalError(null);
            let token = getCachedGoogleToken();
            if (!token) {
                token = await requestGoogleCalendarToken(clientId, 'select_account');
            }

            localStorage.setItem(`perset_gcal_enabled_${projectId}`, 'true');
            setGcalSyncEnabled(true);
            setGcalConnected(true);

            await executeSync(token, logistics, effectiveScope, true);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Connexion à Google Agenda annulée.';
            setGcalError(msg);
            toast.error(msg);
        }
    }, [project.id, gcalScope, setGcalScope, executeSync, logistics]);

    const syncGoogleCalendarNow = useCallback(async () => {
        const token = getCachedGoogleToken();
        if (!token) {
            await connectAndSyncGoogleCalendar();
            return;
        }
        await executeSync(token, logistics, gcalScope, true);
    }, [connectAndSyncGoogleCalendar, executeSync, logistics, gcalScope]);

    const disconnectGoogleCalendar = useCallback(() => {
        const projectId = project.id;
        if (projectId && projectId !== 'default-project') {
            localStorage.removeItem(`perset_gcal_enabled_${projectId}`);
        }
        clearCachedGoogleToken();
        setGcalSyncEnabled(false);
        setGcalConnected(false);
        setGcalError(null);
        toast('Synchronisation automatique Google Agenda désactivée.');
    }, [project.id]);

    const addCustomGoogleCalendarEvent = useCallback(async (event: CustomCalendarEventInput) => {
        const projectId = project.id;
        if (!projectId || projectId === 'default-project') {
            throw new Error('Aucun projet actif.');
        }

        const clientId = getGoogleClientId();
        if (!clientId) {
            const msg = 'Client ID OAuth Google manquant.';
            setGcalError(msg);
            throw new Error(msg);
        }

        setGcalSyncing(true);
        setGcalError(null);
        try {
            let token = getCachedGoogleToken();
            if (!token) {
                token = await requestGoogleCalendarToken(clientId, 'select_account');
                setGcalConnected(true);
            }

            const storedCalId = localStorage.getItem(`perset_gcal_cal_${projectId}`);
            const result = await createCustomGoogleCalendarEvent({
                accessToken: token,
                projectId,
                projectName: project.name,
                storedCalendarId: storedCalId,
                event,
            });

            localStorage.setItem(`perset_gcal_cal_${projectId}`, result.calendarId);
            setGcalCalendarId(result.calendarId);
            setGcalLastSyncAt(
                new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
            );
            toast.success('Événement ajouté à votre Google Agenda !');
            return { calendarId: result.calendarId, htmlLink: result.htmlLink };
        } catch (err) {
            if (err instanceof GoogleCalendarAuthError) {
                setGcalConnected(false);
            }
            const msg = err instanceof Error ? err.message : 'Erreur lors de l’ajout dans Google Agenda.';
            setGcalError(msg);
            toast.error(msg);
            throw err;
        } finally {
            setGcalSyncing(false);
        }
    }, [project.id, project.name]);

    const addLogisticsRequest = async (request: LogisticsRequest) => {
        const projectId = project.id;
        if (!projectId) return;

        const isExisting = Boolean(request.id && logistics.some(l => l.id === request.id));
        const id = request.id || `logistics_${Date.now()}`;
        const docRef = doc(db, 'projects', projectId, 'logistics', id);

        const sanitizedRequest = Object.fromEntries(
            Object.entries({ ...request, id }).map(([k, v]) => [k, v === undefined ? null : v])
        );

        await setDoc(docRef, sanitizedRequest);

        // Only notify PRODUCTION on genuinely new transport requests (not edits, drag-and-drop, or usage backfill)
        if (!isExisting && request.type !== 'usage') {
            addNotification(
                `Demande transport (${request.type}) pour ${request.department}`,
                'INFO',
                'PRODUCTION'
            );
        }
    };

    const deleteLogisticsRequest = async (requestId: string) => {
        const projectId = project.id;
        if (!projectId) return;
        await deleteDoc(doc(db, 'projects', projectId, 'logistics', requestId));
    };

    const gcalNeedsReconnect = gcalSyncEnabled && !gcalConnected;

    return (
        <LogisticsContext.Provider value={{
            logistics,
            addLogisticsRequest,
            deleteLogisticsRequest,
            gcalSyncEnabled,
            gcalConnected,
            gcalNeedsReconnect,
            gcalSyncing,
            gcalLastSyncAt,
            gcalSyncedCount,
            gcalCalendarId,
            gcalError,
            gcalScope,
            setGcalScope,
            connectAndSyncGoogleCalendar,
            syncGoogleCalendarNow,
            disconnectGoogleCalendar,
            addCustomGoogleCalendarEvent,
        }}>
            {children}
        </LogisticsContext.Provider>
    );
};

export const useLogistics = () => {
    const context = useContext(LogisticsContext);
    if (context === undefined) {
        throw new Error('useLogistics must be used within a LogisticsProvider');
    }
    return context;
};
