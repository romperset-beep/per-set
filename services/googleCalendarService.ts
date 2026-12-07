import { LogisticsRequest, LogisticsType } from '../types';
import { buildEventDetails, buildEventTitle, getEventStartEnd } from '../utils/calendarExport';

const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

const CLIENT_ID_STORAGE_KEY = 'perset_google_client_id';
const TOKEN_STORAGE_KEY = 'perset_gcal_token';

interface StoredToken {
    accessToken: string;
    expiresAt: number;
}

interface GisTokenResponse {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
}

interface GisTokenClient {
    requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
    interface Window {
        google?: {
            accounts?: {
                oauth2?: {
                    initTokenClient: (config: {
                        client_id: string;
                        scope: string;
                        callback: (response: GisTokenResponse) => void;
                        error_callback?: (error: { type?: string; message?: string }) => void;
                    }) => GisTokenClient;
                };
            };
        };
    }
}

export class GoogleCalendarAuthError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'GoogleCalendarAuthError';
    }
}

export const getGoogleClientId = (): string => {
    const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
    if (envId) return envId;
    try {
        return localStorage.getItem(CLIENT_ID_STORAGE_KEY)?.trim() || '';
    } catch {
        return '';
    }
};

export const setStoredGoogleClientId = (clientId: string): void => {
    try {
        const trimmed = clientId.trim();
        if (trimmed) {
            localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
        } else {
            localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
        }
    } catch {
        // Ignore storage errors
    }
};

export const hasEnvGoogleClientId = (): boolean => {
    return Boolean((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim());
};

export const getCachedGoogleToken = (): string | null => {
    try {
        const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as StoredToken;
        if (!parsed.accessToken || !parsed.expiresAt) return null;
        if (Date.now() >= parsed.expiresAt - 60_000) {
            sessionStorage.removeItem(TOKEN_STORAGE_KEY);
            return null;
        }
        return parsed.accessToken;
    } catch {
        return null;
    }
};

const cacheGoogleToken = (accessToken: string, expiresInSec = 3600): void => {
    try {
        const payload: StoredToken = {
            accessToken,
            expiresAt: Date.now() + expiresInSec * 1000,
        };
        sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore storage errors
    }
};

export const clearCachedGoogleToken = (): void => {
    try {
        sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
};

let gisLoadPromise: Promise<void> | null = null;

const loadGisScript = (): Promise<void> => {
    if (window.google?.accounts?.oauth2) {
        return Promise.resolve();
    }
    if (gisLoadPromise) return gisLoadPromise;

    gisLoadPromise = new Promise((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
        if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => {
                gisLoadPromise = null;
                reject(new Error('Impossible de charger Google Identity Services.'));
            }, { once: true });
            return;
        }

        const script = document.createElement('script');
        script.src = GIS_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => {
            gisLoadPromise = null;
            reject(new Error('Impossible de charger Google Identity Services.'));
        };
        document.head.appendChild(script);
    });

    return gisLoadPromise;
};

/**
 * Prompts (or silently refreshes) a Google OAuth2 access token with Calendar scope.
 */
export const requestGoogleCalendarToken = async (
    clientId: string,
    prompt: '' | 'consent' | 'select_account' = 'select_account'
): Promise<string> => {
    const trimmedId = clientId.trim();
    if (!trimmedId) {
        throw new GoogleCalendarAuthError('Client ID OAuth Google manquant.');
    }

    await loadGisScript();

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
        throw new Error('SDK Google OAuth indisponible dans ce navigateur.');
    }

    return new Promise<string>((resolve, reject) => {
        const tokenClient = oauth2.initTokenClient({
            client_id: trimmedId,
            scope: GOOGLE_CALENDAR_SCOPE,
            callback: (response) => {
                if (response.error || !response.access_token) {
                    reject(
                        new GoogleCalendarAuthError(
                            response.error_description || response.error || 'Autorisation Google refusée.'
                        )
                    );
                    return;
                }
                cacheGoogleToken(response.access_token, response.expires_in || 3600);
                resolve(response.access_token);
            },
            error_callback: (err) => {
                reject(
                    new GoogleCalendarAuthError(
                        err.message || 'Fenêtre de connexion Google fermée ou bloquée.'
                    )
                );
            },
        });

        tokenClient.requestAccessToken({ prompt });
    });
};

const googleFetch = async (
    path: string,
    accessToken: string,
    init?: RequestInit
): Promise<Response> => {
    const response = await fetch(`${GOOGLE_CALENDAR_API_BASE}${path}`, {
        ...init,
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
        },
    });

    if (response.status === 401) {
        clearCachedGoogleToken();
        throw new GoogleCalendarAuthError('Session Google Agenda expirée. Reconnectez-vous.');
    }

    return response;
};

/**
 * Encodes an arbitrary string to RFC 4648 base32hex lowercase ([0-9a-v]),
 * which Google Calendar v3 requires for custom event IDs (5 to 1024 chars).
 */
export const toGoogleEventId = (projectId: string, requestId: string): string => {
    const alphabet = '0123456789abcdefghijklmnopqrstuv';
    const bytes = new TextEncoder().encode(`perset:${projectId}:${requestId}`);
    let bits = 0;
    let value = 0;
    let output = '';

    for (const byte of bytes) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += alphabet[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }

    if (bits > 0) {
        output += alphabet[(value << (5 - bits)) & 31];
    }

    return output.slice(0, 1024);
};

const TYPE_COLOR_IDS: Partial<Record<LogisticsType, string>> = {
    pickup: '5',      // Banana / Amber
    pickup_set: '5',
    dropoff: '9',     // Blueberry / Blue
    dropoff_set: '9',
    usage: '10',      // Basil / Green
    roundtrip: '3',   // Grape / Purple
};

export const computeLogisticsEventHash = (
    req: LogisticsRequest,
    projectName: string,
    includeDepartment: boolean
): string => {
    return JSON.stringify({
        date: req.date,
        time: req.time || '09:00',
        type: req.type,
        location: req.location || '',
        description: req.description || '',
        vehicleType: req.vehicleType || '',
        linkedSequenceId: req.linkedSequenceId || '',
        linkedLocation: req.linkedLocation || '',
        department: req.department,
        projectName,
        includeDepartment,
    });
};

const buildGoogleEventBody = (
    eventId: string,
    req: LogisticsRequest,
    projectName: string,
    includeDepartment: boolean
) => {
    const range = getEventStartEnd(req);
    if (!range) return null;

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

    return {
        id: eventId,
        status: 'confirmed',
        summary: buildEventTitle(req, includeDepartment),
        description: buildEventDetails(req, projectName),
        location: req.location || undefined,
        colorId: TYPE_COLOR_IDS[req.type],
        start: {
            dateTime: range.start.toISOString(),
            timeZone,
        },
        end: {
            dateTime: range.end.toISOString(),
            timeZone,
        },
    };
};

/**
 * Finds or creates a dedicated Google Calendar for the given Per-Set project.
 */
export const ensureProjectGoogleCalendar = async (
    accessToken: string,
    projectId: string,
    projectName: string,
    storedCalendarId?: string | null
): Promise<string> => {
    if (storedCalendarId) {
        const checkRes = await googleFetch(
            `/calendars/${encodeURIComponent(storedCalendarId)}`,
            accessToken
        );
        if (checkRes.ok) {
            return storedCalendarId;
        }
    }

    const summary = `Per-Set — ${projectName || 'Tournage'}`;

    // Reuse an existing calendar with the same summary if already created earlier
    const listRes = await googleFetch('/users/me/calendarList?minAccessRole=writer', accessToken);
    if (listRes.ok) {
        const listData = (await listRes.json()) as { items?: Array<{ id: string; summary?: string }> };
        const existing = listData.items?.find(item => item.summary === summary);
        if (existing?.id) {
            return existing.id;
        }
    }

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
    const createRes = await googleFetch('/calendars', accessToken, {
        method: 'POST',
        body: JSON.stringify({
            summary,
            description: 'Calendrier Aller-Retour Matériel synchronisé automatiquement depuis Per-Set.',
            timeZone,
        }),
    });

    if (!createRes.ok) {
        const errText = await createRes.text();
        throw new Error(`Impossible de créer l'agenda Google (${createRes.status}): ${errText}`);
    }

    const created = (await createRes.json()) as { id: string };
    return created.id;
};

const upsertGoogleCalendarEvent = async (
    accessToken: string,
    calendarId: string,
    eventId: string,
    body: NonNullable<ReturnType<typeof buildGoogleEventBody>>
): Promise<void> => {
    const encodedCal = encodeURIComponent(calendarId);
    const insertRes = await googleFetch(`/calendars/${encodedCal}/events`, accessToken, {
        method: 'POST',
        body: JSON.stringify(body),
    });

    if (insertRes.ok) return;

    // 409 means the deterministic eventId already exists (active or previously deleted): update/restore it
    if (insertRes.status === 409) {
        const updateRes = await googleFetch(
            `/calendars/${encodedCal}/events/${encodeURIComponent(eventId)}`,
            accessToken,
            {
                method: 'PUT',
                body: JSON.stringify(body),
            }
        );
        if (!updateRes.ok) {
            const errText = await updateRes.text();
            throw new Error(`Erreur mise à jour événement Google (${updateRes.status}): ${errText}`);
        }
        return;
    }

    const errText = await insertRes.text();
    throw new Error(`Erreur création événement Google (${insertRes.status}): ${errText}`);
};

const deleteGoogleCalendarEvent = async (
    accessToken: string,
    calendarId: string,
    eventId: string
): Promise<void> => {
    const res = await googleFetch(
        `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        accessToken,
        { method: 'DELETE' }
    );

    if (!res.ok && res.status !== 404 && res.status !== 410) {
        const errText = await res.text();
        throw new Error(`Erreur suppression événement Google (${res.status}): ${errText}`);
    }
};

export interface SyncDiffResult {
    nextHashes: Record<string, string>;
    upsertedCount: number;
    deletedCount: number;
}

/**
 * Incrementally synchronizes scoped logistics requests into Google Calendar using hash diffs.
 */
export const syncLogisticsToGoogleCalendar = async (params: {
    accessToken: string;
    calendarId: string;
    projectId: string;
    projectName: string;
    requests: LogisticsRequest[];
    includeDepartment: boolean;
    previousHashes: Record<string, string>;
}): Promise<SyncDiffResult> => {
    const {
        accessToken,
        calendarId,
        projectId,
        projectName,
        requests,
        includeDepartment,
        previousHashes,
    } = params;

    const nextHashes: Record<string, string> = {};
    const toUpsert: Array<{ req: LogisticsRequest; hash: string }> = [];

    for (const req of requests) {
        if (!getEventStartEnd(req)) continue;
        const hash = computeLogisticsEventHash(req, projectName, includeDepartment);
        nextHashes[req.id] = hash;
        if (previousHashes[req.id] !== hash) {
            toUpsert.push({ req, hash });
        }
    }

    const toDeleteIds = Object.keys(previousHashes).filter(id => !(id in nextHashes));

    let upsertedCount = 0;
    let deletedCount = 0;

    // Sequential updates avoid hitting Google Calendar API per-second rate limits
    for (const { req } of toUpsert) {
        const eventId = toGoogleEventId(projectId, req.id);
        const body = buildGoogleEventBody(eventId, req, projectName, includeDepartment);
        if (!body) continue;
        await upsertGoogleCalendarEvent(accessToken, calendarId, eventId, body);
        upsertedCount += 1;
    }

    for (const reqId of toDeleteIds) {
        const eventId = toGoogleEventId(projectId, reqId);
        await deleteGoogleCalendarEvent(accessToken, calendarId, eventId);
        deletedCount += 1;
    }

    return { nextHashes, upsertedCount, deletedCount };
};

export interface CustomCalendarEventInput {
    title: string;
    date: string; // YYYY-MM-DD
    startTime?: string; // HH:mm
    endTime?: string; // HH:mm
    allDay?: boolean;
    location?: string;
    description?: string;
    colorId?: string;
}

const parseLocalDateTime = (dateStr: string, timeStr: string): Date | null => {
    const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!dateMatch) return null;
    const timeMatch = timeStr.match(/^(\d{1,2}):(\d{2})/);
    const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
    const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
    const d = new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), hour, minute, 0, 0);
    return isNaN(d.getTime()) ? null : d;
};

const addOneDayIso = (dateStr: string): string => {
    const d = parseLocalDateTime(dateStr, '12:00');
    if (!d) return dateStr;
    d.setDate(d.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
};

/**
 * Creates a standalone custom event in the project's dedicated Google Calendar.
 */
export const createCustomGoogleCalendarEvent = async (params: {
    accessToken: string;
    projectId: string;
    projectName: string;
    storedCalendarId?: string | null;
    event: CustomCalendarEventInput;
}): Promise<{ calendarId: string; eventId: string; htmlLink?: string }> => {
    const { accessToken, projectId, projectName, storedCalendarId, event } = params;
    const calendarId = await ensureProjectGoogleCalendar(
        accessToken,
        projectId,
        projectName,
        storedCalendarId
    );

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
    const descriptionLines = [
        projectName ? `Projet : ${projectName}` : '',
        event.description?.trim() || '',
    ].filter(Boolean);

    let start: { date?: string; dateTime?: string; timeZone?: string };
    let end: { date?: string; dateTime?: string; timeZone?: string };

    if (event.allDay) {
        start = { date: event.date };
        end = { date: addOneDayIso(event.date) };
    } else {
        const startDt = parseLocalDateTime(event.date, event.startTime || '09:00');
        if (!startDt) {
            throw new Error('Date invalide pour l’événement.');
        }
        let endDt = event.endTime ? parseLocalDateTime(event.date, event.endTime) : null;
        if (!endDt || endDt.getTime() <= startDt.getTime()) {
            endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
        }
        start = { dateTime: startDt.toISOString(), timeZone };
        end = { dateTime: endDt.toISOString(), timeZone };
    }

    const res = await googleFetch(
        `/calendars/${encodeURIComponent(calendarId)}/events`,
        accessToken,
        {
            method: 'POST',
            body: JSON.stringify({
                summary: event.title.trim(),
                location: event.location?.trim() || undefined,
                description: descriptionLines.join('\n\n') || undefined,
                colorId: event.colorId || undefined,
                start,
                end,
            }),
        }
    );

    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Erreur ajout événement Google (${res.status}): ${errText}`);
    }

    const created = (await res.json()) as { id: string; htmlLink?: string };
    return { calendarId, eventId: created.id, htmlLink: created.htmlLink };
};

/**
 * Builds a pre-filled Google Calendar web template URL for a custom event (no API needed).
 */
export const buildCustomGoogleEventTemplateUrl = (
    event: CustomCalendarEventInput,
    projectName?: string
): string => {
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.title.trim() || 'Événement Per-Set',
    });

    if (event.location?.trim()) {
        params.set('location', event.location.trim());
    }

    const details = [
        projectName ? `Projet : ${projectName}` : '',
        event.description?.trim() || '',
    ].filter(Boolean).join('\n\n');
    if (details) {
        params.set('details', details);
    }

    if (event.date) {
        if (event.allDay) {
            const startStr = event.date.replace(/-/g, '');
            const endStr = addOneDayIso(event.date).replace(/-/g, '');
            params.set('dates', `${startStr}/${endStr}`);
        } else {
            const startDt = parseLocalDateTime(event.date, event.startTime || '09:00');
            if (startDt) {
                let endDt = event.endTime ? parseLocalDateTime(event.date, event.endTime) : null;
                if (!endDt || endDt.getTime() <= startDt.getTime()) {
                    endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
                }
                const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
                params.set('dates', `${fmt(startDt)}/${fmt(endDt)}`);
            }
        }
    }

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
};
