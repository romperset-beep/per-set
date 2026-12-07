import { LogisticsRequest, LogisticsType } from '../types';

const LOGISTICS_TYPE_LABELS: Record<LogisticsType, string> = {
    pickup: 'Enlèvement',
    dropoff: 'Retour',
    roundtrip: 'Aller-Retour',
    pickup_set: 'Enlèvement Plateau',
    dropoff_set: 'Retour Plateau',
    usage: 'Tournage / Utilisation',
};

const VEHICLE_LABELS: Record<string, string> = {
    HGV: 'Poids Lourd',
    Truck: 'Porteur (Camion)',
    Van: 'Van / Utilitaire',
    Car: 'Voiture',
    Scooter: '2 Roues',
};

export const GOOGLE_CALENDAR_IMPORT_URL = 'https://calendar.google.com/calendar/r/settings/export';

export const getLogisticsTypeLabel = (type: LogisticsType): string => {
    return LOGISTICS_TYPE_LABELS[type] || type;
};

/**
 * Parses a YYYY-MM-DD date string and HH:mm time string into local start/end Date objects.
 * Uses explicit numeric components to avoid UTC midnight date shifts.
 */
export const getEventStartEnd = (req: LogisticsRequest, durationMinutes = 60): { start: Date; end: Date } | null => {
    if (!req.date) return null;
    const dateMatch = req.date.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!dateMatch) return null;

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);

    const timeMatch = (req.time || '09:00').match(/^(\d{1,2}):(\d{2})/);
    const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 9;
    const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;

    const start = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (isNaN(start.getTime())) return null;

    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    return { start, end };
};

const formatUtcCompact = (date: Date): string => {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
};

export const buildEventTitle = (req: LogisticsRequest, includeDepartment = false): string => {
    const typeLabel = getLogisticsTypeLabel(req.type);
    const deptPrefix = includeDepartment && req.department ? `[${req.department}] ` : '';
    const locationPart = req.location || 'Transport matériel';
    const descPart = req.description ? ` — ${req.description}` : '';
    return `${deptPrefix}${typeLabel} : ${locationPart}${descPart}`;
};

export const buildEventDetails = (req: LogisticsRequest, projectName?: string): string => {
    const lines: string[] = [];
    if (projectName) lines.push(`Projet : ${projectName}`);
    lines.push(`Département : ${req.department}`);
    lines.push(`Type : ${getLogisticsTypeLabel(req.type)}`);
    if (req.description) lines.push(`Matériel : ${req.description}`);
    if (req.location) lines.push(`Lieu / Loueur : ${req.location}`);
    if (req.vehicleType) lines.push(`Véhicule : ${VEHICLE_LABELS[req.vehicleType] || req.vehicleType}`);
    if (req.linkedSequenceId) lines.push(`Séquence liée : SEQ ${req.linkedSequenceId}`);
    if (req.linkedLocation) lines.push(`Décor lié : ${req.linkedLocation}`);
    return lines.join('\n');
};

/**
 * Builds a pre-filled Google Calendar event creation URL for a single logistics request.
 */
export const buildGoogleCalendarUrl = (
    req: LogisticsRequest,
    options?: { projectName?: string; includeDepartment?: boolean }
): string => {
    const range = getEventStartEnd(req);
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: buildEventTitle(req, options?.includeDepartment),
        details: buildEventDetails(req, options?.projectName),
    });

    if (req.location) {
        params.set('location', req.location);
    }

    if (range) {
        params.set('dates', `${formatUtcCompact(range.start)}/${formatUtcCompact(range.end)}`);
    }

    return `https://calendar.google.com/calendar/render?${params.toString()}`;
};

const escapeIcsText = (value: string): string => {
    return value
        .replace(/\\/g, '\\\\')
        .replace(/\r\n|\r|\n/g, '\\n')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,');
};

const foldIcsLine = (line: string): string => {
    if (line.length <= 75) return line;
    const chunks: string[] = [];
    let remaining = line;
    chunks.push(remaining.slice(0, 75));
    remaining = remaining.slice(75);
    while (remaining.length > 0) {
        chunks.push(` ${remaining.slice(0, 74)}`);
        remaining = remaining.slice(74);
    }
    return chunks.join('\r\n');
};

/**
 * Generates an RFC 5545 .ics calendar payload for a list of logistics requests.
 */
export const generateLogisticsIcs = (
    requests: LogisticsRequest[],
    options?: {
        projectName?: string;
        calendarName?: string;
        includeDepartment?: boolean;
    }
): string => {
    const nowStamp = formatUtcCompact(new Date());
    const calendarName = options?.calendarName || 'Per-Set - Aller-Retour Matériel';

    const header = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Per-Set//Aller-Retour Materiel//FR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calendarName)}`),
    ];

    const events = requests
        .slice()
        .sort((a, b) => `${a.date}T${a.time || '09:00'}`.localeCompare(`${b.date}T${b.time || '09:00'}`))
        .flatMap((req) => {
            const range = getEventStartEnd(req);
            if (!range) return [];

            const summary = buildEventTitle(req, options?.includeDepartment);
            const description = buildEventDetails(req, options?.projectName);
            const lines = [
                'BEGIN:VEVENT',
                foldIcsLine(`UID:${escapeIcsText(req.id)}@per-set.com`),
                `DTSTAMP:${nowStamp}`,
                `DTSTART:${formatUtcCompact(range.start)}`,
                `DTEND:${formatUtcCompact(range.end)}`,
                foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`),
                foldIcsLine(`DESCRIPTION:${escapeIcsText(description)}`),
            ];

            if (req.location) {
                lines.push(foldIcsLine(`LOCATION:${escapeIcsText(req.location)}`));
            }

            lines.push('END:VEVENT');
            return lines;
        });

    return [...header, ...events, 'END:VCALENDAR', ''].join('\r\n');
};

/**
 * Triggers browser download of the generated .ics file. Returns false if no valid events exist.
 */
export const downloadLogisticsIcs = (
    requests: LogisticsRequest[],
    options?: {
        projectName?: string;
        calendarName?: string;
        includeDepartment?: boolean;
        filename?: string;
    }
): boolean => {
    const validRequests = requests.filter(r => getEventStartEnd(r) !== null);
    if (validRequests.length === 0) return false;

    const icsContent = generateLogisticsIcs(validRequests, options);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', options?.filename || 'Aller_Retour_Materiel.ics');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    return true;
};
