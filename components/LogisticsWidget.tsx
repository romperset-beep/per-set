
import React, { useState, useMemo } from 'react';
import { useProject } from '../context/ProjectContext';
import { useNotification } from '../context/NotificationContext';
import { useLogistics } from '../context/LogisticsContext'; // Added
import { Department, LogisticsRequest, LogisticsType } from '../types';
import { Truck, ChevronLeft, ChevronRight, Plus, X, Calendar, CalendarPlus, MapPin, Clock, FileText, User, ChevronDown, ChevronRight as ChevronRightIcon, Package, AlertTriangle, Check, Download, Upload, ExternalLink, Share2, RefreshCw, CheckCircle2, Unlink, KeyRound, LayoutGrid, List } from 'lucide-react';
import toast from 'react-hot-toast';
import { LogisticsMonthCalendar } from './LogisticsMonthCalendar';
import {
    GOOGLE_CALENDAR_IMPORT_URL,
    buildGoogleCalendarUrl,
    downloadLogisticsIcs,
    getLogisticsTypeLabel
} from '../utils/calendarExport';
import {
    getGoogleClientId,
    hasEnvGoogleClientId,
    setStoredGoogleClientId
} from '../services/googleCalendarService';

export const LogisticsWidget: React.FC = () => {
    const { project, updateProjectDetails, user, currentDept, setCurrentDept } = useProject();
    const {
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
    } = useLogistics();
    const { notifications, markAsRead, addNotification } = useNotification(); // Added

    // Auto-clear notifications for Production
    React.useEffect(() => {
        if (user?.department === 'PRODUCTION' || user?.department === Department.REGIE) {
            const unread = notifications.filter(n => !n.read && (n.message.toLowerCase().includes('transport') || n.targetDept === 'PRODUCTION'));
            if (unread.length > 0) {
                unread.forEach(n => markAsRead(n.id));
            }
        }
    }, [user, notifications, markAsRead]);

    // Helper: compute every usage date strictly between pickupDate and dropoffDate (skipping Sundays)
    const getIntermediateUsageDates = (pickupStr: string, dropoffStr: string, fallbackUsageStr: string): string[] => {
        const dates: string[] = [];
        const p = new Date(`${pickupStr}T12:00:00Z`);
        const d = new Date(`${dropoffStr}T12:00:00Z`);
        if (!isNaN(p.getTime()) && !isNaN(d.getTime()) && d > p) {
            const cursor = new Date(p);
            cursor.setUTCDate(cursor.getUTCDate() + 1);
            let guard = 0;
            while (cursor < d && guard < 60) {
                const iso = cursor.toISOString().split('T')[0];
                if (cursor.getUTCDay() !== 0 || iso === fallbackUsageStr) {
                    dates.push(iso);
                }
                cursor.setUTCDate(cursor.getUTCDate() + 1);
                guard += 1;
            }
        }
        if (dates.length === 0 && fallbackUsageStr) {
            dates.push(fallbackUsageStr);
        }
        return dates;
    };

    // One-time backfill for existing multi-day pickup -> dropoff pairs missing intermediate Utilisation days (e.g. 18/02/2027)
    const backfilledUsageRef = React.useRef<string | null>(null);
    React.useEffect(() => {
        const projectId = project?.id;
        if (!projectId || projectId === 'default-project') return;
        if (!logistics || logistics.length === 0) return;
        if (backfilledUsageRef.current === projectId) return;

        const storageKey = `perset_backfill_usage_v1_${projectId}`;
        if (localStorage.getItem(storageKey) === 'done') {
            backfilledUsageRef.current = projectId;
            return;
        }

        const pickups = logistics.filter(r => r.id.endsWith('_pickup') && r.type === 'pickup');
        const toCreate: LogisticsRequest[] = [];

        pickups.forEach(pickup => {
            const baseId = pickup.id.replace(/_pickup$/, '');
            const dropoff = logistics.find(r => r.id === `${baseId}_dropoff` && r.type === 'dropoff');
            if (!dropoff) return;

            const existingUsage = logistics.find(r => r.id === baseId && r.type === 'usage')
                || logistics.find(r => r.id === `${baseId}_usage` && r.type === 'usage');
            const usageDates = getIntermediateUsageDates(pickup.date, dropoff.date, existingUsage?.date || '');

            usageDates.forEach(dateStr => {
                const alreadyExists = logistics.some(r =>
                    r.date === dateStr &&
                    r.type === 'usage' &&
                    (r.id === baseId || r.id.startsWith(`${baseId}_usage`) || r.location === pickup.location)
                );
                if (!alreadyExists) {
                    const cleanDesc = (existingUsage?.description || pickup.description || '')
                        .replace(/ \((ALLER|RETOUR|UTILISATION|ENLÈVEMENT|RESTITUTION|Tournage)\)/i, '')
                        .trim();
                    toCreate.push({
                        ...(existingUsage || pickup),
                        id: `${baseId}_usage_${dateStr}`,
                        date: dateStr,
                        type: 'usage',
                        time: existingUsage?.time || pickup.time || '08:00',
                        location: existingUsage?.location || pickup.location,
                        description: cleanDesc ? `${cleanDesc} (UTILISATION)` : 'UTILISATION',
                    });
                }
            });
        });

        backfilledUsageRef.current = projectId;
        localStorage.setItem(storageKey, 'done');

        if (toCreate.length > 0) {
            Promise.all(toCreate.map(r => addLogisticsRequest(r)))
                .then(() => {
                    toast.success(`${toCreate.length} jour(s) d'utilisation complété(s) sur le calendrier !`);
                })
                .catch(err => console.error('[LogisticsBackfill] Error:', err));
        }
    }, [project?.id, logistics, addLogisticsRequest]);

    // --- Production View State ---
    const [prodSelectedWeek, setProdSelectedWeek] = useState<string | null>(null);
    const [prodExpandedDays, setProdExpandedDays] = useState<string[]>([]);
    // If Production wants to manage their own requests, they also need viewMode
    const [viewMode, setViewMode] = useState<'OVERVIEW' | 'MY_REQUESTS'>('MY_REQUESTS');
    const [collapsedWeeks, setCollapsedWeeks] = useState<string[]>([]);
    const [isModalOpen, setIsModalOpen] = useState(false); // New explicit visibility state
    const [isShareModalOpen, setIsShareModalOpen] = useState(false);
    const [googleClientIdInput, setGoogleClientIdInput] = useState(() => getGoogleClientId());
    const [showClientIdEditor, setShowClientIdEditor] = useState(false);
    const activeGoogleClientId = googleClientIdInput.trim() || getGoogleClientId();
    const usingEnvClientId = hasEnvGoogleClientId();

    const isProdOrRegie = user?.department === 'PRODUCTION' || user?.department === Department.REGIE;
    const activeCalendarDept = isProdOrRegie ? currentDept : (user?.department || '');
    const showAllDeptsInCalendar = isProdOrRegie && (currentDept === 'PRODUCTION' || currentDept === Department.REGIE);
    const includeDepartmentInExport = (viewMode === 'OVERVIEW' || showAllDeptsInCalendar) && isProdOrRegie;
    const activeScopeLabel = (viewMode === 'OVERVIEW' || showAllDeptsInCalendar)
        ? (isProdOrRegie ? "Toute l'équipe" : (user?.department || 'Mon département'))
        : activeCalendarDept;

    const activeViewRequests = useMemo(() => {
        const list = (logistics || []).filter(r => {
            if (viewMode === 'OVERVIEW') {
                return isProdOrRegie ? true : r.department === user?.department;
            }
            if (showAllDeptsInCalendar) return true;
            return r.department === activeCalendarDept;
        });

        return list.slice().sort((a, b) =>
            `${a.date}T${a.time || '09:00'}`.localeCompare(`${b.date}T${b.time || '09:00'}`)
        );
    }, [logistics, viewMode, isProdOrRegie, showAllDeptsInCalendar, activeCalendarDept, user?.department]);

    const handleImportLogisticsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const items: any[] = Array.isArray(parsed) ? parsed : (parsed.logistics || []);
            if (!Array.isArray(items) || items.length === 0) {
                toast.error('Aucun mouvement logistique trouvé dans le JSON.');
                return;
            }
            const existingKeys = new Set(
                (logistics || []).map(r => `${r.date}|${r.type}|${(r.description || '').toLowerCase()}`)
            );
            let added = 0;
            for (const item of items) {
                if (!item.date || !item.description) continue;
                const type: LogisticsType = item.type || 'pickup';
                const key = `${item.date}|${type}|${String(item.description).toLowerCase()}`;
                if (existingKeys.has(key)) continue;
                const req: LogisticsRequest = {
                    id: item.id || `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                    date: item.date,
                    returnDate: item.returnDate,
                    time: item.time || '09:00',
                    returnTime: item.returnTime,
                    department: item.department || currentDept || Department.CAMERA,
                    type,
                    location: item.location || '',
                    description: item.description,
                    contact: item.contact || '',
                    status: item.status || 'PENDING',
                    vehicleType: item.vehicleType,
                    linkedSequenceId: item.linkedSequenceId ?? null,
                    linkedLocation: item.linkedLocation ?? null,
                    linkType: item.linkType ?? null,
                    autoUpdateDates: item.autoUpdateDates ?? Boolean(item.linkedSequenceId || item.linkedLocation),
                    dayOffset: item.dayOffset ?? 0
                };
                await addLogisticsRequest(req);
                existingKeys.add(key);
                added++;
            }
            toast.success(`${added} mouvement(s) logistique(s) importé(s) !`);
        } catch (err: any) {
            console.error('Logistics JSON import error:', err);
            toast.error(`Erreur import JSON : ${err.message || 'format invalide'}`);
        } finally {
            e.target.value = '';
        }
    };

    const handleDownloadIcs = () => {
        const safeProject = (project.name || 'Per-Set').replace(/[^a-zA-Z0-9_-]+/g, '_');
        const safeScope = activeScopeLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
        const downloaded = downloadLogisticsIcs(activeViewRequests, {
            projectName: project.name,
            calendarName: `${project.name || 'Per-Set'} - Aller-Retour Matériel (${activeScopeLabel})`,
            includeDepartment: includeDepartmentInExport,
            filename: `Aller_Retour_Materiel_${safeProject}_${safeScope}.ics`,
        });

        if (downloaded) {
            toast.success(`${activeViewRequests.length} événement(s) exporté(s) (.ics)`);
        } else {
            toast.error('Aucun événement à exporter dans cette vue.');
        }
    };

    const handleOpenGoogleEvent = (e: React.MouseEvent, req: LogisticsRequest) => {
        e.stopPropagation();
        const url = buildGoogleCalendarUrl(req, {
            projectName: project.name,
            includeDepartment: includeDepartmentInExport,
        });
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    const handleSaveGoogleClientId = () => {
        setStoredGoogleClientId(googleClientIdInput);
        setShowClientIdEditor(false);
        if (googleClientIdInput.trim()) {
            toast.success('Client ID Google enregistré.');
        }
    };

    const renderGoogleAgendaButton = (hideTextOnMobile = false) => {
        const buttonStyle = gcalNeedsReconnect
            ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
            : (gcalConnected && gcalSyncEnabled)
                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
                : 'bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border-blue-500/30';

        const label = gcalSyncing
            ? 'Synchro...'
            : gcalNeedsReconnect
                ? 'Reconnecter Agenda'
                : (gcalConnected && gcalSyncEnabled)
                    ? 'Agenda Synchro'
                    : 'Google Agenda';

        return (
            <button
                onClick={() => setIsShareModalOpen(true)}
                className={`${buttonStyle} border px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2`}
                title="Synchroniser ou partager sur Google Agenda"
            >
                {gcalSyncing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (gcalConnected && gcalSyncEnabled) ? (
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                ) : gcalNeedsReconnect ? (
                    <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                ) : (
                    <Share2 className="h-4 w-4" />
                )}
                <span className={hideTextOnMobile ? 'hidden md:inline' : ''}>{label}</span>
            </button>
        );
    };

    // Handle transport validation: ACCEPT proposed date change → notify Régie
    const handleValidateTransport = async (req: LogisticsRequest) => {
        if (!req.pendingDate) return;
        const updatedReq: LogisticsRequest = {
            ...req,
            date: req.pendingDate, // Apply the proposed date
            pendingDate: null,     // Clear pending
            status: 'APPROVED' as const
        };
        await addLogisticsRequest(updatedReq);
        const dateDisplay = new Date(updatedReq.date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
        const typeLabel = req.type === 'pickup' ? 'Enlèvement' : req.type === 'dropoff' ? 'Retour' : req.type === 'usage' ? 'Utilisation' : req.type;
        await addNotification(
            `✅ Transport validé par ${req.department} : ${typeLabel} "${req.description}" déplacé au ${dateDisplay}`,
            'LOGISTICS',
            'Régie' as any,
            req.id
        );
    };

    // Handle transport rejection: REJECT proposed date change → keep original date
    const handleRejectTransport = async (req: LogisticsRequest) => {
        const updatedReq: LogisticsRequest = {
            ...req,
            pendingDate: null // Clear pending, keep original date
        };
        await addLogisticsRequest(updatedReq);
    };

    const toggleWeek = (weekKey: string) => {
        setCollapsedWeeks(prev =>
            prev.includes(weekKey)
                ? prev.filter(k => k !== weekKey)
                : [...prev, weekKey]
        );
    };

    // --- DRAG AND DROP STATE ---
    const [isDragging, setIsDragging] = useState(false);
    const [isMultiDay, setIsMultiDay] = useState(false); // New
    const [useFullDuration, setUseFullDuration] = useState(false); // New

    // --- CUSTOM CONFIRM DIALOG STATE ---
    const [confirmDialog, setConfirmDialog] = useState<{ message: string; onYes: () => void; onNo: () => void } | null>(null);

    const showConfirm = (message: string): Promise<boolean> => {
        return new Promise((resolve) => {
            setConfirmDialog({
                message,
                onYes: () => { setConfirmDialog(null); resolve(true); },
                onNo: () => { setConfirmDialog(null); resolve(false); }
            });
        });
    };

    const navThrottleRef = React.useRef<number>(0);

    // Helper: Get Week Info (Relative to Shooting Start or ISO)
    const getWeekInfo = (d: Date) => {
        // 1. Try Relative to Shooting Start
        if (project.shootingStartDate) {
            const start = new Date(project.shootingStartDate);
            const target = new Date(d);
            target.setHours(0, 0, 0, 0);

            // Align start to the Monday of the shooting week to ensure standard weeks (Mon-Sun)
            // standard ISO Monday alignment
            const day = start.getDay();
            const diff = start.getDate() - day + (day === 0 ? -6 : 1);
            const alignedStart = new Date(start);
            alignedStart.setDate(diff);
            alignedStart.setHours(0, 0, 0, 0);

            // Use UTC for day difference calculation to avoid DST issues (23h/25h days)
            const startUTC = Date.UTC(alignedStart.getFullYear(), alignedStart.getMonth(), alignedStart.getDate());
            const targetUTC = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());

            const diffTime = targetUTC - startUTC;
            const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

            // Ensure we don't have negative weeks if something is before the very first Monday (e.g. prep)
            // But usually week 1 is the week of shooting start.
            const weekNum = Math.floor(diffDays / 7) + 1;

            const weekStart = new Date(alignedStart);
            weekStart.setDate(alignedStart.getDate() + (weekNum - 1) * 7);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6);

            return {
                week: weekNum,
                label: `Semaine ${weekNum} (${weekStart.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} - ${weekEnd.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })})`,
                key: `S${weekNum}`
            };
        }

        // 2. Fallback to ISO Week
        d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

        // Calculate ISO Week dates
        const simple = new Date(Date.UTC(d.getUTCFullYear(), 0, 1 + (weekNo - 1) * 7));
        const dow = simple.getUTCDay();
        const monday = simple;
        if (dow <= 4) monday.setUTCDate(simple.getUTCDate() - simple.getUTCDay() + 1);
        else monday.setUTCDate(simple.getUTCDate() + 8 - simple.getUTCDay());
        const sunday = new Date(monday);
        sunday.setUTCDate(monday.getUTCDate() + 6);

        return {
            week: weekNo,
            label: `Semaine ${weekNo} (${monday.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} - ${sunday.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })})`,
            key: `${d.getUTCFullYear()}-${weekNo}`
        };
    };

    const groupedByWeek = useMemo(() => {
        const groups: Record<string, { label: string, count: number, days: string[] }> = {};
        const visibleLogistics = (logistics || []).filter(r =>
            isProdOrRegie ? true : r.department === user?.department
        );
        if (visibleLogistics.length === 0) return {};

        visibleLogistics.forEach(r => {
            const d = new Date(r.date);
            const { key, label } = getWeekInfo(d);

            if (!groups[key]) {
                groups[key] = {
                    label,
                    count: 0,
                    days: []
                };
            }
            groups[key].count += 1;
            if (!groups[key].days.includes(r.date)) groups[key].days.push(r.date);
        });
        return groups;
    }, [logistics, project.shootingStartDate, isProdOrRegie, user?.department]);

    const toggleProdDay = (dateStr: string) => {
        setProdExpandedDays(prev => prev.includes(dateStr) ? prev.filter(d => d !== dateStr) : [...prev, dateStr]);
    };

    // --- Department View State ---
    const [selectedDate, setSelectedDate] = useState(new Date());

    const getWeekDays = (date: Date) => {
        const start = new Date(date);
        const day = start.getDay();
        const diff = start.getDate() - day + (day === 0 ? -6 : 1);
        start.setDate(diff);
        const days = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(start);
            d.setDate(start.getDate() + i);
            days.push(d);
        }
        return days;
    };
    const days = getWeekDays(selectedDate);
    const weekStart = days[0];

    const changeWeek = (direction: 'prev' | 'next') => {
        const newDate = new Date(selectedDate);
        newDate.setDate(newDate.getDate() + (direction === 'next' ? 7 : -7));
        setSelectedDate(newDate);
    };

    // --- Form State ---
    const [addingToDate, setAddingToDate] = useState<string | null>(null);
    const [newType, setNewType] = useState<LogisticsType>('roundtrip');
    const [newTime, setNewTime] = useState('09:00'); // Default to 09:00
    const [newLocation, setNewLocation] = useState('');
    const [newDescription, setNewDescription] = useState('');
    // Contact removed as per user request
    const [newVehicle, setNewVehicle] = useState<'HGV' | 'Truck' | 'Van' | 'Car' | 'Scooter'>('Van');
    // Distance removed as per user request
    const [linkedSequenceId, setLinkedSequenceId] = useState('');
    const [creationMode, setCreationMode] = useState<'DATE' | 'SEQUENCE' | 'LOCATION'>('DATE'); // Added LOCATION
    const [linkedLocation, setLinkedLocation] = useState(''); // Added
    const [linkType, setLinkType] = useState<'PRELIGHT' | 'DEMONTAGE' | 'SHOOTING'>('SHOOTING'); // Added
    const [duration, setDuration] = useState(1); // Added
    const [modalStep, setModalStep] = useState<'SELECTION' | 'FORM'>('FORM'); // Direct 1-step form by default
    const [showAdvancedLogistics, setShowAdvancedLogistics] = useState(false);
    const [targetDate, setTargetDate] = useState<string>(''); // Utilization/Reference Date
    const [returnDate, setReturnDate] = useState<string>(''); // Explicit Return Date
    const [editingRequestId, setEditingRequestId] = useState<string | null>(null);

    // Reset Target Date when opening
    React.useEffect(() => {
        if (modalStep === 'SELECTION' && !editingRequestId) {
            setTargetDate(addingToDate || ''); // If opened via grid, use that as initial target
            setReturnDate('');
        }
    }, [modalStep, editingRequestId]);

    // Auto-calculate dates based on Sequence selection
    React.useEffect(() => {
        if (linkedSequenceId && project.pdtSequences) {
            const seq = project.pdtSequences.find(s => s.id === linkedSequenceId);
            if (seq) {
                setTargetDate(seq.date);
            }
        }
    }, [linkedSequenceId, project.pdtSequences]);

    // Auto-fill Dates when Target Date is selected (for Manual or Simple modes)
    React.useEffect(() => {
        if (!targetDate) return;
        if (editingRequestId) return; // Preserve existing request date when editing
        if (useFullDuration && isMultiDay) return; // SKIP if using full duration logic

        try {
            const t = new Date(targetDate);
            if (isNaN(t.getTime())) return; // Safety check

            const pickup = new Date(t);
            pickup.setDate(t.getDate() - 1);
            if (pickup.getDay() === 0) pickup.setDate(pickup.getDate() - 1); // If Sunday, move to Saturday
            setAddingToDate(pickup.toISOString().split('T')[0]);

            const ret = new Date(t);
            ret.setDate(t.getDate() + 1);
            if (ret.getDay() === 0) ret.setDate(ret.getDate() + 1); // If Sunday, move to Monday
            setReturnDate(ret.toISOString().split('T')[0]);
        } catch (e) {
            console.error("Error calculating dates", e);
        }

    }, [targetDate, useFullDuration, isMultiDay, editingRequestId]); // Only when targetDate (Use Date) changes

    // Auto-calculate dates based on Linked Location
    React.useEffect(() => {
        if (creationMode === 'LOCATION' && linkedLocation && project.pdtDays) {
            const locDays = project.pdtDays
                .filter(d => (d.linkedLocation === linkedLocation || d.location === linkedLocation))
                .sort((a, b) => a.date.localeCompare(b.date));

            // Detect Multi-Day
            const multi = locDays.length > 1;
            setIsMultiDay(multi);
            if (!multi) setUseFullDuration(false); // Reset if single day

            if (locDays.length > 0) {
                const firstDay = new Date(locDays[0].date);
                const lastDay = new Date(locDays[locDays.length - 1].date);
                let refDateStart = firstDay;
                let refDateEnd = lastDay;

                if (linkType === 'PRELIGHT') {
                    // Start D-duration
                    const d = new Date(firstDay);
                    d.setDate(d.getDate() - duration);
                    refDateStart = d;
                    refDateEnd = d;
                } else if (linkType === 'DEMONTAGE') {
                    const d = new Date(lastDay);
                    d.setDate(d.getDate() + 1);
                    refDateStart = d;
                    const e = new Date(d);
                    e.setDate(e.getDate() + duration - 1);
                    refDateEnd = e;
                } else {
                    // SHOOTING (Standard)
                    if (useFullDuration && multi) {
                        // Full Duration Logic: Pickup J-2 (from start), Return J+1 (from end)
                        // Actually, we set addingToDate and returnDate directly here.
                        // And we must avoid the targetDate effect overwriting us.

                        // Pickup = First Day - 2
                        const p = new Date(firstDay);
                        p.setDate(firstDay.getDate() - 2);
                        if (p.getDay() === 0) p.setDate(p.getDate() - 1); // Sunday -> Saturday

                        // Return = Last Day + 1
                        const r = new Date(lastDay);
                        r.setDate(lastDay.getDate() + 1);
                        if (r.getDay() === 0) r.setDate(r.getDate() + 1); // Sunday -> Monday

                        setAddingToDate(p.toISOString().split('T')[0]);
                        setReturnDate(r.toISOString().split('T')[0]);
                        setTargetDate(firstDay.toISOString().split('T')[0]); // Visual Ref
                        return; // EXIT to avoid falling through or triggering other effects unwantingly
                    }
                }

                // Default Logic (Single Day or Range Start)
                const startStr = refDateStart.toISOString().split('T')[0];
                const endStr = refDateEnd.toISOString().split('T')[0];

                // If not using full duration, we behave as before (targetDate triggers J-1/J+1)
                // We set targetDate to startStr.
                setTargetDate(startStr);
                // The other effect will see targetDate change and set Pickup J-1, Return J+1.
            }
        }
    }, [creationMode, linkedLocation, linkType, duration, project.pdtDays, useFullDuration]);

    const getRequests = (dateStr: string, dept: string) => {
        return (logistics || []).filter(r => r.date === dateStr && r.department === dept);
    };

    const resetForm = () => {
        setIsModalOpen(false);
        setAddingToDate(null);
        setReturnDate('');
        setNewLocation('');
        setNewDescription('');
        setNewTime('09:00');
        // Contact removed
        setLinkedSequenceId('');
        setLinkedLocation('');
        setLinkType('SHOOTING');
        setDuration(1);
        setEditingRequestId(null);
        setModalStep('FORM');
        setCreationMode('DATE');
        setShowAdvancedLogistics(false);
        setTargetDate('');
    };

    const openEditModal = (req: LogisticsRequest) => {
        setEditingRequestId(req.id);
        setNewType(req.type);
        setNewTime(req.time);
        setNewLocation(req.location);
        setNewDescription(req.description ? req.description.replace(/ \((ALLER|RETOUR|UTILISATION|ENLÈVEMENT|RESTITUTION|Tournage)\)/i, '') : '');
        // Contact removed
        setNewVehicle(req.vehicleType || 'Van');
        setLinkedLocation(req.linkedLocation || '');
        setLinkType(req.linkType || 'SHOOTING');
        setDuration(req.duration || 1);
        // Distance removed

        if (req.type === 'roundtrip') {
            const ref = new Date(req.date);
            if (!isNaN(ref.getTime())) {
                const defaultPickup = new Date(ref);
                defaultPickup.setDate(ref.getDate() - 1);
                if (defaultPickup.getDay() === 0) defaultPickup.setDate(defaultPickup.getDate() - 1);

                const defaultReturn = new Date(ref);
                defaultReturn.setDate(ref.getDate() + 1);
                if (defaultReturn.getDay() === 0) defaultReturn.setDate(defaultReturn.getDate() + 1);

                setAddingToDate(defaultPickup.toISOString().split('T')[0]);
                setReturnDate(defaultReturn.toISOString().split('T')[0]);
            } else {
                setAddingToDate(req.date);
                setReturnDate('');
            }
        } else {
            setAddingToDate(req.date);
            setReturnDate('');
        }

        if (req.linkedSequenceId) {
            setLinkedSequenceId(req.linkedSequenceId);
            setCreationMode('SEQUENCE');
            setTargetDate(req.date);
            setShowAdvancedLogistics(true);
        } else if (req.linkedLocation) {
            setCreationMode('DATE');
            setTargetDate(req.date);
            setShowAdvancedLogistics(true);
        } else {
            setCreationMode('DATE');
            // Edit atomic request
            setTargetDate(req.date);
            setShowAdvancedLogistics(false);
        }


        setModalStep('FORM');
        setIsModalOpen(true);
    };

    const handleAddRequest = async () => {
        // Validation
        if (!editingRequestId && !targetDate && !addingToDate) return;
        if (!newLocation) return;

        const targetDept = user?.department === 'PRODUCTION' ? currentDept : user?.department;
        if (!targetDept) return;

        // --- EDIT MODE ---
        if (editingRequestId) {
            const existingReq = (logistics || []).find(r => r.id === editingRequestId);
            if (existingReq) {
                try {
                    const usageDateStr = targetDate || existingReq.date;
                    const baseDesc = (newDescription || '').replace(/ \((ALLER|RETOUR|UTILISATION|ENLÈVEMENT|RESTITUTION|Tournage)\)/i, '').trim();

                    if (newType === 'roundtrip') {
                        const refDate = new Date(usageDateStr);
                        const pickupDateStr = addingToDate || (() => {
                            const d = new Date(refDate);
                            d.setDate(d.getDate() - 1);
                            if (d.getDay() === 0) d.setDate(d.getDate() - 1);
                            return d.toISOString().split('T')[0];
                        })();
                        const dropoffDateStr = returnDate || (() => {
                            const d = new Date(refDate);
                            d.setDate(d.getDate() + 1);
                            if (d.getDay() === 0) d.setDate(d.getDate() + 1);
                            return d.toISOString().split('T')[0];
                        })();

                        const commonFields = {
                            department: existingReq.department,
                            location: newLocation,
                            vehicleType: newVehicle,
                            distanceKm: existingReq.distanceKm ?? 0,
                            linkedSequenceId: linkedSequenceId || null,
                            autoUpdateDates: !!linkedSequenceId,
                            linkedLocation: linkedLocation || existingReq.linkedLocation || undefined,
                            linkType: linkedLocation ? linkType : (existingReq.linkType ?? undefined),
                            dayOffset: existingReq.dayOffset ?? 0,
                            duration: duration || existingReq.duration || 1,
                            status: existingReq.status || 'PENDING' as const,
                        };

                        const pickupReq: LogisticsRequest = {
                            ...commonFields,
                            id: `${existingReq.id}_pickup`,
                            date: pickupDateStr,
                            type: 'pickup',
                            time: newTime || '09:00',
                            description: baseDesc ? `${baseDesc} (ENLÈVEMENT)` : 'ENLÈVEMENT',
                        };

                        const usageDates = getIntermediateUsageDates(pickupDateStr, dropoffDateStr, usageDateStr);
                        const usageRequests: LogisticsRequest[] = usageDates.map((dStr, idx) => ({
                            ...existingReq,
                            ...commonFields,
                            id: idx === 0 ? existingReq.id : `${existingReq.id}_usage_${dStr}`,
                            date: dStr,
                            type: 'usage',
                            time: newTime || existingReq.time || '08:00',
                            description: baseDesc ? `${baseDesc} (UTILISATION)` : 'UTILISATION',
                        }));

                        const dropoffReq: LogisticsRequest = {
                            ...commonFields,
                            id: `${existingReq.id}_dropoff`,
                            date: dropoffDateStr,
                            type: 'dropoff',
                            time: '18:00',
                            description: baseDesc ? `${baseDesc} (RETOUR)` : 'RETOUR',
                            linkType: linkedLocation ? 'DEMONTAGE' : commonFields.linkType,
                        };

                        await Promise.all([
                            addLogisticsRequest(pickupReq),
                            ...usageRequests.map(u => addLogisticsRequest(u)),
                            addLogisticsRequest(dropoffReq),
                        ]);
                        toast.success(`Aller-Retour enregistré (Enlèvement, ${usageRequests.length} j. Utilisation et Retour) !`);
                    } else {
                        const updatedDate = targetDate || addingToDate || existingReq.date;

                        const requestToUpdate: LogisticsRequest = {
                            ...existingReq,
                            linkedLocation: linkedLocation || existingReq.linkedLocation || undefined,
                            linkType: linkedLocation ? linkType : (existingReq.linkType ?? undefined),
                            dayOffset: existingReq.dayOffset ?? 0,
                            duration: duration || existingReq.duration || 1,
                            date: updatedDate,
                            type: newType,
                            time: newTime || '09:00',
                            location: newLocation,
                            description: newDescription,
                            vehicleType: newVehicle,
                            distanceKm: existingReq.distanceKm ?? 0,
                            linkedSequenceId: linkedSequenceId || null,
                            autoUpdateDates: !!linkedSequenceId
                        };

                        await addLogisticsRequest(requestToUpdate);
                        toast.success('Transport mis à jour !');
                    }
                } catch (error) {
                    console.error('Error updating logistics request', error);
                    toast.error('Erreur lors de la mise à jour du transport.');
                    return;
                }
            }

            resetForm();
            return;
        }

        // --- CREATE MODE ---
        let refDateStr = targetDate || addingToDate;
        if (!refDateStr) return;
        const refDate = new Date(refDateStr);

        // Prevent creating on Sunday — shift to Monday
        if (refDate.getDay() === 0) {
            refDate.setDate(refDate.getDate() + 1);
            refDateStr = refDate.toISOString().split('T')[0];
        }

        let dayOffset = 0;
        if (creationMode === 'LOCATION' && linkedLocation && project.pdtDays) {
            // Calculate Day Offset relative to Location Start (or End for Demontage)
            const locDays = project.pdtDays
                .filter(d => (d.linkedLocation === linkedLocation || d.location === linkedLocation))
                .sort((a, b) => a.date.localeCompare(b.date));

            if (locDays.length > 0) {
                const firstDay = new Date(locDays[0].date);
                const lastDay = new Date(locDays[locDays.length - 1].date);
                const refDateObj = new Date(refDateStr);

                if (linkType === 'DEMONTAGE') {
                    // Offset from End
                    const diffTime = refDateObj.getTime() - lastDay.getTime();
                    dayOffset = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                } else {
                    // Offset from Start (Shooting or Prelight)
                    const diffTime = refDateObj.getTime() - firstDay.getTime();
                    dayOffset = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                }
            }
        }

        const newRequests: LogisticsRequest[] = [];
        const baseId = Date.now();

        if (newType === 'roundtrip') {
            // 1. PICKUP (Date Aller choisie ou J-1 par défaut) - Amber
            const pickupDateStr = addingToDate || (() => {
                const d = new Date(refDate);
                d.setDate(d.getDate() - 1);
                if (d.getDay() === 0) d.setDate(d.getDate() - 1); // Sunday -> Saturday
                return d.toISOString().split('T')[0];
            })();

            const pickupReq: LogisticsRequest = {
                id: `log_${baseId}_pickup`,
                date: pickupDateStr,
                department: targetDept as any,
                type: 'pickup',
                time: newTime || '09:00',
                location: newLocation,
                description: `${newDescription} (ENLÈVEMENT)`,
                // Contact removed
                vehicleType: newVehicle,
                distanceKm: 0,
                linkedSequenceId: linkedSequenceId || null,
                autoUpdateDates: !!linkedSequenceId,
                linkedLocation: linkedLocation || undefined,
                linkType: linkedLocation ? linkType : undefined,
                dayOffset: dayOffset,
                duration: duration,
                status: 'PENDING'
            };
            newRequests.push(pickupReq);

            // 2. RETURN DATE (Date de fin / Dropoff) - computed first so we can fill ALL intermediate Usage days
            const dropoffDate = returnDate ? new Date(returnDate) : (() => {
                const d2 = new Date(refDate);
                d2.setDate(d2.getDate() + 1);
                if (d2.getDay() === 0) d2.setDate(d2.getDate() + 1); // Sunday -> Monday
                return d2;
            })();
            const dropoffDateStr = dropoffDate.toISOString().split('T')[0];

            // 3. USAGE (Tous les jours entre Enlèvement et Retour) - Emerald/Green
            const usageDates = getIntermediateUsageDates(pickupDateStr, dropoffDateStr, refDateStr);
            usageDates.forEach((dStr, idx) => {
                const usageReq: LogisticsRequest = {
                    id: idx === 0 ? `log_${baseId}_usage` : `log_${baseId}_usage_${dStr}`,
                    date: dStr,
                    department: targetDept as any,
                    type: 'usage',
                    time: '08:00',
                    location: newLocation || 'SUR PLATEAU',
                    description: `${newDescription} (UTILISATION)`,
                    vehicleType: newVehicle,
                    distanceKm: 0,
                    linkedSequenceId: linkedSequenceId || null,
                    autoUpdateDates: !!linkedSequenceId,
                    linkedLocation: linkedLocation || undefined,
                    linkType: linkedLocation ? linkType : undefined,
                    dayOffset: dayOffset,
                    duration: duration,
                    status: 'PENDING'
                };
                newRequests.push(usageReq);
            });

            // 4. RETURN (Dropoff) - Blue
            const returnReq: LogisticsRequest = {
                id: `log_${baseId}_dropoff`,
                date: dropoffDateStr,
                department: targetDept as any,
                type: 'dropoff',
                time: '18:00',
                location: newLocation,
                description: `${newDescription} (RETOUR)`,
                // Contact removed
                vehicleType: newVehicle,
                distanceKm: 0,
                linkedSequenceId: linkedSequenceId || null,
                autoUpdateDates: !!linkedSequenceId,
                linkedLocation: linkedLocation || undefined,
                // Anchor return to the end of the location's duration by using DEMONTAGE type if linked
                linkType: linkedLocation ? 'DEMONTAGE' : undefined,
                // Offset 1 day from the end of the location's duration
                dayOffset: linkedLocation ? 1 : 0,
                duration: duration,
                status: 'PENDING'
            };
            newRequests.push(returnReq);

        } else {
            // Single Request
            const req: LogisticsRequest = {
                id: `log_${baseId}`,
                date: refDateStr,
                department: targetDept as any,
                type: newType,
                time: newTime || '09:00',
                location: newLocation,
                description: newDescription,
                // Contact removed
                vehicleType: newVehicle,
                distanceKm: 0,
                linkedSequenceId: linkedSequenceId || null,
                autoUpdateDates: !!linkedSequenceId,
                linkedLocation: linkedLocation || undefined,
                linkType: linkedLocation ? linkType : undefined,
                dayOffset: dayOffset,
                duration: duration,
                status: 'PENDING'
            };
            newRequests.push(req);
        }

        // Batch Update
        // Use atomic addLogisticsRequest for each request
        try {
            await Promise.all(newRequests.map(req => addLogisticsRequest(req)));
            addNotification(newRequests.length > 1 ? "Transports ajoutés" : "Transport ajouté", "SUCCESS");
        } catch (error) {
            console.error("Error adding logistics requests", error);
            addNotification("Erreur lors de l'ajout", "ERROR");
        }

        // Reset Form
        resetForm();
    };

    const handleDelete = async (id: string) => {
        if (!window.confirm('Supprimer cette demande ?')) return;
        await deleteLogisticsRequest(id);
    };

    // --- DRAG AND DROP LOGIC ---
    const handleZoneDragOver = (e: React.DragEvent, direction: 'prev' | 'next') => {
        e.preventDefault();
        e.stopPropagation();

        const now = Date.now();
        if (now - navThrottleRef.current > 1000) { // Throttle navigation every 1 second
            changeWeek(direction);
            navThrottleRef.current = now;
        }
    };

    const handleDragStart = (e: React.DragEvent, req: LogisticsRequest) => {
        e.dataTransfer.setData('application/json', JSON.stringify({
            requestId: req.id,
            sourceDate: req.date
        }));
        e.dataTransfer.effectAllowed = 'move';
        setIsDragging(true);
    };

    const handleDragEndGlobal = () => {
        setIsDragging(false);
    };

    const handleDayDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    };

    // Helper: skip Sundays when shifting a date
    const skipSunday = (date: Date, direction: number): Date => {
        if (date.getDay() === 0) { // Sunday
            date.setDate(date.getDate() + (direction >= 0 ? 1 : -1)); // Mon or Sat
        }
        return date;
    };

    const handleDropOnDay = async (e: React.DragEvent, targetDateStr: string) => {
        e.preventDefault();
        setIsDragging(false);

        // Block drops on Sunday
        const targetDay = new Date(targetDateStr).getDay();
        if (targetDay === 0) {
            await showConfirm('Impossible de déplacer un transport sur un dimanche.');
            return;
        }

        const dataStr = e.dataTransfer.getData('application/json');
        if (!dataStr) return;

        try {
            const { requestId, sourceDate } = JSON.parse(dataStr);
            if (sourceDate === targetDateStr) return; // No change

            // Find the request
            const allRequests = logistics || [];
            const reqToMove = allRequests.find(r => r.id === requestId);

            if (!reqToMove) return;

            // Calculate day offset between source and target
            const sourceDateObj = new Date(sourceDate);
            const targetDateObj = new Date(targetDateStr);
            const daysDiff = Math.round((targetDateObj.getTime() - sourceDateObj.getTime()) / (1000 * 60 * 60 * 24));

            // Check if linked to Sequence or Location
            // Only the USAGE item (shooting day) triggers unlinking — pickup/dropoff can move freely
            const isLinked = reqToMove.linkedSequenceId || reqToMove.linkedLocation;
            const isUsageItem = reqToMove.type === 'usage';
            let shouldUnlink = false;

            if (isLinked && isUsageItem) {
                const isLinkedSeq = !!reqToMove.linkedSequenceId;
                const linkName = isLinkedSeq ? `la Séquence ${reqToMove.linkedSequenceId}` : `le Lieu ${reqToMove.linkedLocation}`;

                const confirmed = await showConfirm(
                    `⚠️ Attention : Cet élément est lié à ${linkName}.\n\nEn le déplaçant au ${targetDateObj.toLocaleDateString('fr-FR')}, il sera DÉTACHÉ de cette séquence.\n\nIl ne sera plus mis à jour automatiquement si le plan de travail change.\nVoulez-vous continuer ?`
                );

                if (!confirmed) return;
                shouldUnlink = true;
            }

            // Find sibling items (same roundtrip group)
            // IDs follow pattern: log_TIMESTAMP_pickup, log_TIMESTAMP_usage, log_TIMESTAMP_dropoff
            const idParts = requestId.match(/^(log_\d+)_(pickup|usage|dropoff|pickup_set|dropoff_set)$/);
            const baseId = idParts ? idParts[1] : null;

            const siblings = baseId
                ? allRequests.filter(r => r.id.startsWith(baseId + '_') && r.id !== requestId)
                : [];

            if (siblings.length > 0) {
                const cascadeMsg = `Ce transport fait partie d'un aller-retour.\n\nVoulez-vous décaler automatiquement les ${siblings.length} autre(s) élément(s) liés de ${daysDiff > 0 ? '+' : ''}${daysDiff} jour(s) ?`;

                const cascadeConfirmed = await showConfirm(cascadeMsg);

                if (cascadeConfirmed) {
                    for (const sibling of siblings) {
                        const sibDate = new Date(sibling.date);
                        sibDate.setDate(sibDate.getDate() + daysDiff);
                        // Skip Sunday → shift to Monday (forward) or Saturday (backward)
                        skipSunday(sibDate, daysDiff);

                        let updatedSibling = { ...sibling, date: sibDate.toISOString().split('T')[0] };
                        if (shouldUnlink) {
                            updatedSibling = {
                                ...updatedSibling,
                                linkedSequenceId: null,
                                linkedLocation: null,
                                linkType: null,
                                dayOffset: 0,
                                autoUpdateDates: false
                            };
                        }
                        await addLogisticsRequest(updatedSibling);
                    }
                }
            }

            // Move the dragged item (already verified not Sunday above)
            let updatedReq = { ...reqToMove, date: targetDateStr };
            if (shouldUnlink) {
                updatedReq = {
                    ...updatedReq,
                    linkedSequenceId: null,
                    linkedLocation: null,
                    linkType: null,
                    dayOffset: 0,
                    autoUpdateDates: false
                };
            }

            await addLogisticsRequest(updatedReq);

        } catch (error) {
            console.error("Error moving logistics request", error);
        }
    };

    // --- MODAL CONTENT (Shared between views) ---
    const modalContent = isModalOpen && ( // Use isModalOpen instead of addingToDate check
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => resetForm()}>
            <div className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl w-full max-w-lg p-6 space-y-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>

                {/* HEADER */}
                <div className="flex justify-between items-start">
                    <div>
                        <h3 className="text-xl font-bold text-white">
                            {editingRequestId ? 'Modifier le Transport' : (modalStep === 'SELECTION' ? 'Nouveau Transport' : 'Détails de la demande')}
                        </h3>
                        {(user?.department === 'PRODUCTION' || user?.department === Department.REGIE) && (
                            <div className="text-xs font-bold text-amber-500 mt-1 uppercase tracking-wider">
                                Pour : {currentDept}
                            </div>
                        )}
                    </div>
                    <button onClick={() => resetForm()} className="text-slate-400 hover:text-white">
                        <X className="h-6 w-6" />
                    </button>
                </div>

                {/* STEP 1: SELECTION */}
                {/* STEP 1: SELECTION */}
                {modalStep === 'SELECTION' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 py-8">
                        <button
                            onClick={() => {
                                setCreationMode('DATE');
                                setModalStep('FORM');
                                if (addingToDate) setTargetDate(addingToDate); // Initialize target with current grid selection
                            }}
                            className="flex flex-col items-center justify-center gap-4 bg-cinema-900 border-2 border-cinema-700 hover:border-amber-500 hover:bg-cinema-800 p-4 rounded-xl transition-all group"
                        >
                            <div className="p-4 bg-cinema-800 rounded-full group-hover:scale-110 transition-transform">
                                <Calendar className="h-8 w-8 text-amber-500" />
                            </div>
                            <div className="text-center">
                                <div className="font-bold text-white">Par Date</div>
                                <div className="text-xs text-slate-500 mt-1">Choisir un jour</div>
                            </div>
                        </button>

                        <button
                            onClick={() => {
                                setCreationMode('SEQUENCE');
                                setModalStep('FORM');
                                setLinkedSequenceId('');
                                if (addingToDate) setTargetDate(addingToDate); // Keep calendar day as filter
                            }}
                            className="flex flex-col items-center justify-center gap-4 bg-cinema-900 border-2 border-cinema-700 hover:border-amber-500 hover:bg-cinema-800 p-4 rounded-xl transition-all group"
                        >
                            <div className="p-4 bg-cinema-800 rounded-full group-hover:scale-110 transition-transform">
                                <div className="flex items-center justify-center h-8 w-8 font-bold text-amber-500 border-2 border-amber-500 rounded text-xs">
                                    SEQ
                                </div>
                            </div>
                            <div className="text-center">
                                <div className="font-bold text-white">Par Séquence</div>
                                <div className="text-xs text-slate-500 mt-1">Lier à une séquence</div>
                            </div>
                        </button>

                        <button
                            onClick={() => {
                                setCreationMode('LOCATION');
                                setModalStep('FORM');
                                setLinkedSequenceId('');
                                setLinkedLocation('');
                                setTargetDate('');
                            }}
                            className="flex flex-col items-center justify-center gap-4 bg-cinema-900 border-2 border-cinema-700 hover:border-amber-500 hover:bg-cinema-800 p-4 rounded-xl transition-all group"
                        >
                            <div className="p-4 bg-cinema-800 rounded-full group-hover:scale-110 transition-transform">
                                <div className="flex items-center justify-center h-8 w-8 font-bold text-amber-500 border-2 border-amber-500 rounded-full">
                                    <MapPin className="h-4 w-4" />
                                </div>
                            </div>
                            <div className="text-center">
                                <div className="font-bold text-white">Par Lieu</div>
                                <div className="text-xs text-slate-500 mt-1">Lier à un décor</div>
                            </div>
                        </button>
                    </div>
                )}
                {/* STEP 2: DIRECT 3-FIELD FORM + COLLAPSIBLE ADVANCED OPTIONS */}
                {modalStep === 'FORM' && (
                    <div className="space-y-4 animate-in fade-in duration-150">
                        {/* 1. OÙ (Lieu / Loueur) */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                1. Lieu / Loueur <span className="text-red-400">*</span>
                            </label>
                            <div className="relative">
                                <MapPin className="h-4 w-4 absolute left-3 top-3 text-amber-400" />
                                <input
                                    autoFocus
                                    type="text"
                                    placeholder="Ex: Vantage Paris, TSF Caméra, Studio Bry..."
                                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-4 py-2.5 pl-10 text-white focus:outline-none focus:border-amber-500"
                                    value={newLocation}
                                    onChange={e => setNewLocation(e.target.value)}
                                />
                            </div>
                        </div>

                        {/* 2. QUOI (Matériel / Description) */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                2. Matériel / Détails
                            </label>
                            <div className="relative">
                                <Package className="h-4 w-4 absolute left-3 top-3 text-slate-500" />
                                <textarea
                                    rows={2}
                                    placeholder="Ex: Caméra B + Hawk 65, Rig IR, 10 batteries..."
                                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-4 py-2 pl-10 text-white text-sm focus:outline-none focus:border-amber-500"
                                    value={newDescription}
                                    onChange={e => setNewDescription(e.target.value)}
                                />
                            </div>
                        </div>

                        {/* 3. QUAND (Type + Dates) */}
                        <div className="space-y-3 bg-cinema-900/60 p-3.5 rounded-xl border border-cinema-700">
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                    3. Type & Dates
                                </label>
                                <select
                                    className="bg-cinema-800 border border-cinema-700 rounded-lg px-2.5 py-1 text-xs font-bold text-amber-300 focus:outline-none focus:border-amber-500"
                                    value={newType}
                                    onChange={e => setNewType(e.target.value as any)}
                                >
                                    <option value="roundtrip">Aller-Retour</option>
                                    <option value="pickup">Enlèvement (Loueur)</option>
                                    <option value="usage">Tournage / Utilisation</option>
                                    <option value="dropoff">Retour (Loueur)</option>
                                    <option value="pickup_set">Enlèvement Plateau</option>
                                    <option value="dropoff_set">Retour Plateau</option>
                                </select>
                            </div>

                            {newType === 'roundtrip' ? (
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <span className="text-[11px] text-slate-400 block mb-1">Date Aller (Enlèvement)</span>
                                        <input
                                            type="date"
                                            value={addingToDate || ''}
                                            onChange={(e) => setAddingToDate(e.target.value)}
                                            className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-2.5 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500"
                                        />
                                    </div>
                                    <div>
                                        <span className="text-[11px] text-slate-400 block mb-1">Date Retour (Restitution)</span>
                                        <input
                                            type="date"
                                            value={returnDate || ''}
                                            onChange={(e) => setReturnDate(e.target.value)}
                                            className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-2.5 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500"
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2">
                                    <Calendar className="h-4 w-4 text-amber-400 shrink-0" />
                                    <span className="text-xs text-slate-400">Date :</span>
                                    <input
                                        type="date"
                                        value={targetDate || addingToDate || ''}
                                        onChange={(e) => {
                                            setTargetDate(e.target.value);
                                            setAddingToDate(e.target.value);
                                        }}
                                        className="bg-transparent border-none text-white font-bold text-sm focus:ring-0 p-0 flex-1"
                                    />
                                </div>
                            )}

                            {newType === 'roundtrip' && addingToDate && returnDate && (
                                <p className="text-[11px] text-emerald-300/90">
                                    Les jours d'utilisation intermédiaires seront créés automatiquement entre le{' '}
                                    {new Date(`${addingToDate}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })} et le{' '}
                                    {new Date(`${returnDate}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}.
                                </p>
                            )}
                        </div>

                        {/* COLLAPSIBLE ADVANCED OPTIONS */}
                        <div className="border border-cinema-700 rounded-xl overflow-hidden bg-cinema-900/30">
                            <button
                                type="button"
                                onClick={() => setShowAdvancedLogistics(v => !v)}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:text-white hover:bg-cinema-800/60 transition-colors"
                            >
                                <span>
                                    + Options avancées (Heure : {newTime || '09:00'}, {newVehicle}
                                    {linkedSequenceId ? `, SEQ ${linkedSequenceId}` : ''}
                                    {linkedLocation ? `, ${linkedLocation}` : ''})
                                </span>
                                <ChevronDown className={`h-4 w-4 transition-transform ${showAdvancedLogistics ? 'rotate-180 text-amber-400' : 'text-slate-500'}`} />
                            </button>

                            {showAdvancedLogistics && (
                                <div className="p-3.5 pt-2 border-t border-cinema-700/70 space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
                                    {/* Time & Vehicle */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Heure</label>
                                            <input
                                                type="time"
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                                                value={newTime}
                                                onChange={e => setNewTime(e.target.value)}
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] font-semibold text-slate-400 block mb-1">Véhicule</label>
                                            <select
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                                                value={newVehicle}
                                                onChange={e => setNewVehicle(e.target.value as any)}
                                            >
                                                <option value="Van">Van / Utilitaire</option>
                                                <option value="Truck">Porteur (Camion)</option>
                                                <option value="HGV">Poids Lourd</option>
                                                <option value="Car">Voiture</option>
                                                <option value="Scooter">2 Roues</option>
                                            </select>
                                        </div>
                                    </div>

                                    {/* PDT Link Mode Switcher */}
                                    <div>
                                        <label className="text-[11px] font-semibold text-slate-400 block mb-1.5">Lien Plan de Travail (PDT)</label>
                                        <div className="grid grid-cols-3 gap-1.5 bg-cinema-900 p-1 rounded-lg border border-cinema-700">
                                            {([
                                                { id: 'DATE', label: 'Date libre' },
                                                { id: 'SEQUENCE', label: 'Séquence PDT' },
                                                { id: 'LOCATION', label: 'Lieu PDT' },
                                            ] as const).map(m => (
                                                <button
                                                    key={m.id}
                                                    type="button"
                                                    onClick={() => setCreationMode(m.id)}
                                                    className={`py-1 rounded text-[11px] font-bold transition-colors ${creationMode === m.id ? 'bg-amber-500 text-cinema-950' : 'text-slate-400 hover:text-white'}`}
                                                >
                                                    {m.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {creationMode === 'SEQUENCE' && (
                                        <div className="space-y-2">
                                            <input
                                                type="date"
                                                value={targetDate}
                                                onChange={(e) => { setTargetDate(e.target.value); setLinkedSequenceId(''); }}
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-1.5 text-xs text-amber-300 font-bold"
                                            />
                                            <select
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                                                value={linkedSequenceId}
                                                onChange={e => setLinkedSequenceId(e.target.value)}
                                            >
                                                <option value="">-- Choisir une séquence du {targetDate || '...'} --</option>
                                                {(project.pdtSequences || [])
                                                    .filter(seq => seq.date === targetDate)
                                                    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
                                                    .map(seq => (
                                                        <option key={seq.id} value={seq.id}>
                                                            SEQ {seq.id} ({seq.decor || 'Sans décor'})
                                                        </option>
                                                    ))}
                                            </select>
                                        </div>
                                    )}

                                    {creationMode === 'LOCATION' && (
                                        <div className="space-y-2">
                                            <select
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                                                value={linkedLocation}
                                                onChange={e => setLinkedLocation(e.target.value)}
                                            >
                                                <option value="">-- Choisir un lieu du PDT --</option>
                                                {Array.from(new Set((project.pdtDays || [])
                                                    .map(d => d.linkedLocation || d.location)
                                                    .filter(l => l && l !== 'OFF' && l !== 'VACANCES')))
                                                    .sort()
                                                    .map(loc => (
                                                        <option key={loc} value={loc}>{loc}</option>
                                                    ))}
                                            </select>
                                            {linkedLocation && isMultiDay && linkType === 'SHOOTING' && (
                                                <div className="flex items-center gap-4 text-xs text-slate-300">
                                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                                        <input type="radio" checked={!useFullDuration} onChange={() => setUseFullDuration(false)} />
                                                        <span>1er Jour</span>
                                                    </label>
                                                    <label className="flex items-center gap-1.5 cursor-pointer">
                                                        <input type="radio" checked={useFullDuration} onChange={() => setUseFullDuration(true)} />
                                                        <span>Toute la période</span>
                                                    </label>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* SATURDAY WARNING */}
                        {((addingToDate && new Date(`${addingToDate}T12:00:00`).getDay() === 6) || (returnDate && new Date(`${returnDate}T12:00:00`).getDay() === 6)) && (
                            <div className="bg-amber-500/10 border border-amber-500/50 rounded-lg p-3 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                                <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                                <div className="text-xs text-amber-200">
                                    <p className="font-bold">Attention : Enlèvement/Retour le Samedi</p>
                                    <p>
                                        Vérifiez que <span className="font-bold text-white">{newLocation || 'le loueur'}</span> est bien ouvert ce jour-là.
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="flex gap-3 justify-between pt-2">
                            {/* DELETE BUTTON (only when editing) */}
                            {editingRequestId ? (
                                <button
                                    onClick={() => { handleDelete(editingRequestId); resetForm(); }}
                                    className="px-4 py-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors font-medium flex items-center gap-2"
                                >
                                    <X className="h-4 w-4" />
                                    Supprimer
                                </button>
                            ) : <div />}

                            <div className="flex gap-3">
                                <button
                                    onClick={() => resetForm()}
                                    className="px-4 py-2 text-slate-400 hover:text-white transition-colors font-medium"
                                >
                                    Annuler
                                </button>
                                <button
                                    onClick={handleAddRequest}
                                    disabled={!newLocation}
                                    className="bg-amber-600 hover:bg-amber-500 text-white px-6 py-2 rounded-lg font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-amber-500/20"
                                >
                                    {editingRequestId ? 'Mettre à jour' : 'Valider la Demande'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );

    const shareModalContent = isShareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setIsShareModalOpen(false)}>
            <div className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl w-full max-w-2xl p-6 space-y-6 animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-start gap-4">
                    <div>
                        <h3 className="text-xl font-bold text-white flex items-center gap-2">
                            <Share2 className="h-5 w-5 text-blue-400" />
                            Partager sur Google Agenda
                        </h3>
                        <p className="text-xs text-slate-400 mt-1">
                            Périmètre actif : <span className="text-amber-400 font-semibold">{activeScopeLabel}</span> • {activeViewRequests.length} événement(s)
                        </p>
                    </div>
                    <button onClick={() => setIsShareModalOpen(false)} className="text-slate-400 hover:text-white">
                        <X className="h-6 w-6" />
                    </button>
                </div>

                {/* Option 1: Real-time OAuth sync via Google Calendar API */}
                <div className="bg-cinema-900/80 border border-blue-500/30 rounded-xl p-4 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h4 className="font-bold text-white text-sm flex items-center gap-2">
                                <RefreshCw className={`h-4 w-4 text-emerald-400 ${gcalSyncing ? 'animate-spin' : ''}`} />
                                1. Synchronisation automatique (temps réel)
                            </h4>
                            <p className="text-xs text-slate-400 mt-1">
                                Chaque ajout, changement d’heure, déplacement ou suppression dans Per-Set met à jour votre agenda Google dédié automatiquement.
                            </p>
                        </div>
                        {gcalConnected && gcalSyncEnabled && (
                            <span className="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Connecté
                            </span>
                        )}
                    </div>

                    {isProdOrRegie && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-slate-400">Événements synchronisés :</span>
                            <button
                                type="button"
                                onClick={() => setGcalScope('ACTIVE_DEPT')}
                                className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${gcalScope === 'ACTIVE_DEPT'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-cinema-800 text-slate-400 border-cinema-700 hover:text-white'
                                    }`}
                            >
                                Département ({currentDept})
                            </button>
                            <button
                                type="button"
                                onClick={() => setGcalScope('ALL')}
                                className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${gcalScope === 'ALL'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-cinema-800 text-slate-400 border-cinema-700 hover:text-white'
                                    }`}
                            >
                                Toute l'équipe
                            </button>
                        </div>
                    )}

                    {gcalError && (
                        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-xs text-red-300">
                            {gcalError}
                        </div>
                    )}

                    {(!activeGoogleClientId || showClientIdEditor) && !usingEnvClientId && (
                        <div className="bg-cinema-800/90 border border-amber-500/30 rounded-lg p-3 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                                <KeyRound className="h-4 w-4" />
                                Configuration Google Cloud (1 seule fois)
                            </div>
                            <ol className="text-[11px] text-slate-300 space-y-1 list-decimal list-inside">
                                <li>Dans Google Cloud Console (projet <code className="text-amber-300">studio-4995281481-cbcdb</code>), activez <strong>Google Calendar API</strong>.</li>
                                <li>Créez un <strong>ID client OAuth (Application Web)</strong> avec comme origines JavaScript autorisées <code className="text-white">http://localhost:3000</code> et <code className="text-white">https://per-set.com</code>.</li>
                                <li>Collez l’ID client ci-dessous (ou dans <code className="text-white">VITE_GOOGLE_CLIENT_ID</code> dans <code className="text-white">.env.local</code> / Vercel).</li>
                            </ol>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                    type="text"
                                    value={googleClientIdInput}
                                    onChange={(e) => setGoogleClientIdInput(e.target.value)}
                                    placeholder="123456789-xxxx.apps.googleusercontent.com"
                                    className="flex-1 bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                                />
                                <button
                                    type="button"
                                    onClick={handleSaveGoogleClientId}
                                    disabled={!googleClientIdInput.trim()}
                                    className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                                >
                                    Enregistrer
                                </button>
                            </div>
                        </div>
                    )}

                    {activeGoogleClientId && (
                        <div className="space-y-3">
                            {gcalConnected && gcalSyncEnabled ? (
                                <>
                                    <div className="text-xs text-emerald-200/90 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
                                        <span>
                                            Agenda : <strong>Per-Set — {project.name}</strong> • {gcalSyncedCount} événement(s)
                                            {gcalLastSyncAt ? ` • Synchro à ${gcalLastSyncAt}` : ''}
                                        </span>
                                        {gcalCalendarId && (
                                            <a
                                                href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(gcalCalendarId)}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-emerald-300 hover:underline font-bold inline-flex items-center gap-1"
                                            >
                                                Ouvrir l'agenda <ExternalLink className="h-3 w-3" />
                                            </a>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => void syncGoogleCalendarNow()}
                                            disabled={gcalSyncing}
                                            className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-2"
                                        >
                                            <RefreshCw className={`h-3.5 w-3.5 ${gcalSyncing ? 'animate-spin' : ''}`} />
                                            {gcalSyncing ? 'Synchronisation...' : 'Synchroniser maintenant'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={disconnectGoogleCalendar}
                                            className="bg-cinema-700 hover:bg-red-500/20 hover:text-red-300 text-slate-300 border border-cinema-600 px-4 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-2"
                                        >
                                            <Unlink className="h-3.5 w-3.5" />
                                            Déconnecter
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => void connectAndSyncGoogleCalendar()}
                                        disabled={gcalSyncing}
                                        className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white px-4 py-2.5 rounded-lg font-bold text-sm transition-colors flex items-center justify-center gap-2"
                                    >
                                        <RefreshCw className={`h-4 w-4 ${gcalSyncing ? 'animate-spin' : ''}`} />
                                        {gcalNeedsReconnect ? 'Reconnecter et synchroniser Google Agenda' : 'Connecter mon Google Agenda'}
                                    </button>
                                    {!usingEnvClientId && (
                                        <button
                                            type="button"
                                            onClick={() => setShowClientIdEditor(prev => !prev)}
                                            className="text-xs text-slate-400 hover:text-white px-3 py-2.5 rounded-lg bg-cinema-800 border border-cinema-700"
                                            title="Modifier le Client ID OAuth"
                                        >
                                            Client ID
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Option 2: Manual ICS export + Google Calendar import */}
                <div className="bg-cinema-900/70 border border-cinema-700 rounded-xl p-4 space-y-4">
                    <div>
                        <h4 className="font-bold text-white text-sm">2. Export manuel (.ics) pour partage ou autre agenda</h4>
                        <p className="text-xs text-slate-400 mt-1">
                            Téléchargez le fichier <span className="text-slate-200">.ics</span> (compatible Google Agenda, Apple Calendrier, Outlook).
                        </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <button
                            onClick={handleDownloadIcs}
                            disabled={activeViewRequests.length === 0}
                            className="flex-1 bg-cinema-700 hover:bg-cinema-600 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-lg font-bold transition-colors flex items-center justify-center gap-2 border border-cinema-600"
                        >
                            <Download className="h-4 w-4" />
                            Télécharger le .ics ({activeViewRequests.length})
                        </button>
                        <a
                            href={GOOGLE_CALENDAR_IMPORT_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 bg-cinema-800 hover:bg-cinema-700 text-slate-200 px-4 py-2.5 rounded-lg font-medium transition-colors flex items-center justify-center gap-2 border border-cinema-700"
                        >
                            <ExternalLink className="h-4 w-4 text-blue-400" />
                            Ouvrir Google Agenda
                        </a>
                    </div>
                    <ol className="text-xs text-slate-300 bg-cinema-800/80 rounded-lg p-3 border border-cinema-700/60 space-y-1.5 list-decimal list-inside">
                        <li>Cliquez sur <span className="text-white font-semibold">Télécharger le .ics</span> (enregistré dans <em>Téléchargements</em>).</li>
                        <li>Dans Google Agenda, cliquez sur <span className="text-white font-semibold">⚙️ → Paramètres</span> puis <span className="text-white font-semibold">Importer et exporter</span>.</li>
                        <li>Sélectionnez le fichier <span className="text-white font-semibold">.ics</span> puis cliquez sur <span className="text-white font-semibold">Importer</span>.</li>
                    </ol>
                </div>

                {/* Option 3: Per-event 1-click Google Calendar link */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h4 className="font-bold text-white text-sm">3. Ou ajouter un événement en 1 clic</h4>
                        <span className="text-xs text-slate-500">{activeViewRequests.length} disponible(s)</span>
                    </div>

                    {activeViewRequests.length > 0 ? (
                        <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                            {activeViewRequests.map(req => (
                                <div
                                    key={req.id}
                                    className="bg-cinema-900 border border-cinema-700 rounded-lg p-3 flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-mono text-amber-400 font-bold">
                                                {new Date(`${req.date}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })} • {req.time || '09:00'}
                                            </span>
                                            <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-cinema-800 text-slate-300 border border-cinema-700">
                                                {getLogisticsTypeLabel(req.type)}
                                            </span>
                                            {includeDepartmentInExport && (
                                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300">
                                                    {req.department}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-sm font-medium text-white truncate mt-1">
                                            {req.location}{req.description ? ` — ${req.description}` : ''}
                                        </div>
                                    </div>
                                    <a
                                        href={buildGoogleCalendarUrl(req, {
                                            projectName: project.name,
                                            includeDepartment: includeDepartmentInExport,
                                        })}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="shrink-0 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5"
                                    >
                                        <CalendarPlus className="h-3.5 w-3.5" />
                                        + Google
                                    </a>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="text-center py-6 text-slate-500 text-sm bg-cinema-900/50 rounded-lg border border-cinema-700">
                            Aucun événement planifié dans cette vue.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );

    // 1. GLOBAL OVERVIEW (Accessible to all, filtered by dept)
    if (viewMode === 'OVERVIEW') {
        const sortedWeeks = Object.keys(groupedByWeek).sort();

        return (
            <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-8">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-cinema-800 p-6 rounded-xl border border-cinema-700">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-amber-500/20 rounded-xl text-amber-400">
                            <Truck className="h-8 w-8" />
                        </div>
                        <div>
                            <h2 className="text-2xl font-bold text-white">Logistique & Transports</h2>
                            <p className="text-slate-400">Vue d'ensemble {(user?.department === 'PRODUCTION' || user?.department === Department.REGIE) ? 'Production' : user?.department}</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
                            <button
                                onClick={() => setViewMode('MY_REQUESTS')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition-colors"
                            >
                                <LayoutGrid className="h-3.5 w-3.5" />
                                Calendrier
                            </button>
                            <button
                                onClick={() => setViewMode('OVERVIEW')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-amber-500 text-cinema-900 transition-colors"
                            >
                                <List className="h-3.5 w-3.5" />
                                Liste
                            </button>
                        </div>
                        {renderGoogleAgendaButton(false)}
                        <button
                            onClick={() => {
                                const today = new Date().toISOString().split('T')[0];
                                setAddingToDate(today);
                                setTargetDate(today);
                                setCreationMode('DATE');
                                setModalStep('FORM');
                                setShowAdvancedLogistics(false);
                                setIsModalOpen(true);
                            }}
                            className="bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
                        >
                            <Plus className="h-4 w-4" />
                            <span>Nouvelle Demande</span>
                        </button>
                    </div>
                </div>

                <div className="space-y-4">
                    {sortedWeeks.length > 0 ? sortedWeeks.map(weekKey => {
                        const isCollapsed = collapsedWeeks.includes(weekKey);
                        return (
                            <div key={weekKey} className="bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden transition-all duration-200 hover:border-cinema-600">
                                <div
                                    onClick={() => toggleWeek(weekKey)}
                                    className="w-full flex items-center justify-between p-4 bg-cinema-900/50 cursor-pointer hover:bg-cinema-900 transition-colors"
                                >
                                    <div className="flex items-center gap-4">
                                        <div className={`p-2 rounded-lg transition-transform duration-200 ${isCollapsed ? '-rotate-90 text-slate-500' : 'rotate-0 text-amber-500'}`}>
                                            <ChevronDown className="h-5 w-5" />
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <div className="p-2 bg-cinema-700 rounded-lg text-amber-500 font-bold">
                                                {groupedByWeek[weekKey].count} <span className="text-xs font-normal text-slate-400">demandes</span>
                                            </div>
                                            <div className="text-left">
                                                <div className="font-bold text-white">{groupedByWeek[weekKey].label}</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {!isCollapsed && (
                                    <div className="p-4 space-y-4 border-t border-cinema-800 animate-in slide-in-from-top-2 duration-200">
                                        {(groupedByWeek[weekKey].days || []).sort().map(dateStr => {
                                            const dayRequests = (logistics || [])
                                                .filter(r => r.date === dateStr)
                                                // FILTER: Production/Regie see everything (or filtered by something else if we added a filter dropdown here too, but for now they see everything in this list view is implied or we should filter?)
                                                // Actually `groupedByWeek` contains ALL logistics. We must filter here to show only what the user is allowed to see.
                                                .filter(r => {
                                                    if (user?.department === 'PRODUCTION' || user?.department === Department.REGIE) return true;
                                                    return r.department === user?.department;
                                                });

                                            if (dayRequests.length === 0) return null;

                                            return (
                                                <div key={dateStr} className="space-y-2">
                                                    <div className="text-xs font-bold text-slate-400 uppercase mt-2 border-b border-cinema-700 pb-1">
                                                        {new Date(dateStr).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                                                    </div>
                                                    {dayRequests.map(req => (
                                                        <div
                                                            key={req.id}
                                                            onClick={() => !req.pendingDate && openEditModal(req)}
                                                            className={`group bg-cinema-900 rounded-lg border flex flex-col hover:border-amber-500 ${req.pendingDate ? 'border-amber-500/50 bg-amber-500/5' : 'border-cinema-700'} ${req.pendingDate ? 'cursor-default' : 'cursor-pointer'} ${req.type === 'pickup' ? 'border-l-4 border-l-amber-500' :
                                                                req.type === 'dropoff' ? 'border-l-4 border-l-blue-500' :
                                                                    req.type === 'usage' ? 'border-l-4 border-l-emerald-500' : ''
                                                                }`}
                                                        >
                                                            <div className="p-3 flex items-center justify-between">
                                                                <div className="flex items-center gap-3 overflow-hidden">
                                                                    <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded shrink-0 ${req.type === 'pickup' ? 'bg-amber-500/20 text-amber-500' :
                                                                        req.type === 'dropoff' ? 'bg-blue-500/20 text-blue-400' :
                                                                            req.type === 'pickup_set' ? 'bg-lime-500/20 text-lime-400' :
                                                                                req.type === 'dropoff_set' ? 'bg-cyan-500/20 text-cyan-400' :
                                                                                    req.type === 'roundtrip' ? 'bg-purple-500/20 text-purple-400' :
                                                                                        'bg-emerald-500/20 text-emerald-500'
                                                                        }`}>
                                                                        {req.type === 'pickup' ? 'Enlèvement' :
                                                                            req.type === 'dropoff' ? 'Retour' :
                                                                                req.type === 'pickup_set' ? 'Enl. Plat.' :
                                                                                    req.type === 'dropoff_set' ? 'Ret. Plat.' :
                                                                                        req.type === 'roundtrip' ? 'Aller-Retour' :
                                                                                            'Utilisation'}
                                                                    </span>

                                                                    {/* SATURDAY WARNING BADGE */}
                                                                    {(new Date(dateStr).getDay() === 6 && (req.type === 'pickup' || req.type === 'dropoff')) && (
                                                                        <div className="flex items-center gap-1.5 text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0">
                                                                            <AlertTriangle className="h-3 w-3" />
                                                                            <span className="text-[10px] font-bold uppercase hidden md:inline">Samedi</span>
                                                                        </div>
                                                                    )}

                                                                    <span className="text-white font-medium truncate">{req.location}</span>
                                                                    <span className="text-xs text-slate-500 truncate hidden md:inline">{req.description}</span>

                                                                    {/* LINKED SEQUENCE BADGE */}
                                                                    {req.linkedSequenceId && (
                                                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400 shrink-0">
                                                                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                                            SEQ {req.linkedSequenceId}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-3 shrink-0">
                                                                    <span className="text-xs text-slate-600 bg-cinema-800 px-2 py-0.5 rounded font-bold">{req.department}</span>
                                                                    <div className="text-sm font-mono text-slate-400">{req.time}</div>

                                                                    {/* GOOGLE CALENDAR + DELETE BUTTONS */}
                                                                    <button
                                                                        onClick={(e) => handleOpenGoogleEvent(e, req)}
                                                                        className="p-1 text-slate-500 hover:text-blue-400 transition-opacity opacity-0 group-hover:opacity-100"
                                                                        title="Ajouter à Google Agenda"
                                                                    >
                                                                        <CalendarPlus className="h-4 w-4" />
                                                                    </button>
                                                                    {!req.pendingDate && (
                                                                        <button
                                                                            onClick={(e) => { e.stopPropagation(); handleDelete(req.id); }}
                                                                            className={`p-1 text-slate-500 hover:text-red-400 transition-opacity ${req.type === 'usage' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                                                                            title="Supprimer"
                                                                        >
                                                                            <X className="h-4 w-4" />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {/* PENDING DATE CHANGE BANNER */}
                                                            {req.pendingDate && (user?.department === req.department || user?.department === 'PRODUCTION') && (
                                                                <div className="px-3 pb-3 flex items-center justify-between gap-2 border-t border-amber-500/20 pt-2 mt-0">
                                                                    <div className="flex items-center gap-2 text-xs">
                                                                        <span className="text-amber-400 font-bold animate-pulse">⚠️ Déplacement proposé</span>
                                                                        <span className="text-slate-400">→</span>
                                                                        <span className="text-white font-bold bg-amber-500/20 px-2 py-0.5 rounded">
                                                                            {new Date(req.pendingDate).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}
                                                                        </span>
                                                                        {req.linkedSequenceId && (
                                                                            <span className="text-slate-500 italic text-[10px] ml-1">
                                                                                seq:{req.linkedSequenceId} déplacée au {new Date(req.pendingSequenceDate || req.pendingDate).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="flex items-center gap-2">
                                                                        <button
                                                                            onClick={(e) => { e.stopPropagation(); handleValidateTransport(req); }}
                                                                            className="flex items-center gap-1 px-2.5 py-1 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded-md transition-all text-xs font-bold"
                                                                            title="Accepter le déplacement"
                                                                        >
                                                                            <Check className="h-3.5 w-3.5" />
                                                                            Valider
                                                                        </button>
                                                                        <button
                                                                            onClick={(e) => { e.stopPropagation(); handleRejectTransport(req); }}
                                                                            className="flex items-center gap-1 px-2.5 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-md transition-all text-xs font-bold"
                                                                            title="Refuser le déplacement"
                                                                        >
                                                                            <X className="h-3.5 w-3.5" />
                                                                            Refuser
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    }) : (
                        <div className="text-center py-12 text-slate-500 bg-cinema-800/50 rounded-xl border border-cinema-700">
                            Aucune demande de transport planifiée.
                        </div>
                    )}
                </div>
                {modalContent}
                {shareModalContent}
            </div>
        );
    }

    // 2. MONTHLY CALENDAR VIEW (Same UX as Rétro-Planning)
    return (
        <div className="space-y-5 max-w-7xl mx-auto p-4 md:p-8 pb-20">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-cinema-800 p-5 md:p-6 rounded-xl border border-cinema-700 shadow-lg">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-amber-500/15 border border-amber-500/30 rounded-xl text-amber-400">
                        <Truck className="h-7 w-7" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white flex flex-wrap items-center gap-2">
                            <span>Aller-Retour Matériel</span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-cinema-900 border border-cinema-700 text-slate-300">
                                {activeViewRequests.length} transport{activeViewRequests.length > 1 ? 's' : ''}
                            </span>
                        </h2>
                        <p className="text-sm text-slate-400 mt-0.5">
                            {showAllDeptsInCalendar ? "Tous les départements — Calendrier mensuel" : `${activeCalendarDept} — Demandes de transport`}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {/* View Toggle */}
                    <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
                        <button
                            onClick={() => setViewMode('MY_REQUESTS')}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-amber-500 text-cinema-900 transition-colors"
                        >
                            <LayoutGrid className="h-3.5 w-3.5" />
                            Calendrier
                        </button>
                        <button
                            onClick={() => setViewMode('OVERVIEW')}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold text-slate-400 hover:text-white transition-colors"
                        >
                            <List className="h-3.5 w-3.5" />
                            Liste
                        </button>
                    </div>

                    {/* Department Selector for Production/Régie */}
                    {isProdOrRegie && (
                        <div className="relative">
                            <select
                                className="bg-cinema-900 text-white text-xs border border-cinema-700 rounded-lg pl-3 pr-8 py-2 appearance-none focus:outline-none focus:border-amber-500 cursor-pointer font-bold"
                                value={currentDept}
                                onChange={(e) => setCurrentDept(e.target.value)}
                            >
                                <option value="PRODUCTION">Tous (PRODUCTION)</option>
                                {Object.values(Department).map(dept => (
                                    <option key={dept} value={dept}>{dept}</option>
                                ))}
                            </select>
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                        </div>
                    )}

                    <label className="bg-cinema-900 hover:bg-cinema-700 text-slate-200 border border-cinema-700 px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer" title="Importer un planning logistique (.json)">
                        <Upload className="h-3.5 w-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Importer JSON</span>
                        <input type="file" accept=".json" className="hidden" onChange={handleImportLogisticsJson} />
                    </label>
                    {renderGoogleAgendaButton(false)}
                    <button
                        onClick={() => {
                            const today = new Date().toISOString().split('T')[0];
                            setAddingToDate(today);
                            setTargetDate(today);
                            setCreationMode('DATE');
                            setModalStep('FORM');
                            setShowAdvancedLogistics(false);
                            setIsModalOpen(true);
                        }}
                        className="bg-amber-600 hover:bg-amber-500 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
                    >
                        <Plus className="h-4 w-4" />
                        <span>Nouvelle Demande</span>
                    </button>
                </div>
            </div>

            {/* Monthly Calendar (matching Rétro-Planning UX) */}
            <LogisticsMonthCalendar
                requests={activeViewRequests}
                pdtDays={project.pdtDays || []}
                shootingStartDate={project.shootingStartDate}
                showDepartmentBadge={showAllDeptsInCalendar}
                canValidatePendingDate={(req) => user?.department === req.department || user?.department === 'PRODUCTION'}
                onAddForDate={(dateStr) => {
                    setAddingToDate(dateStr);
                    setTargetDate(dateStr);
                    setCreationMode('DATE');
                    setModalStep('FORM');
                    setShowAdvancedLogistics(false);
                    setIsModalOpen(true);
                }}
                onEditRequest={openEditModal}
                onDeleteRequest={handleDelete}
                onOpenGoogleEvent={handleOpenGoogleEvent}
                onValidateTransport={handleValidateTransport}
                onRejectTransport={handleRejectTransport}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEndGlobal}
                onDropOnDay={handleDropOnDay}
            />

            {/* CUSTOM CONFIRM DIALOG */}
            {confirmDialog && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
                    <div className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in duration-200">
                        <p className="text-white whitespace-pre-line text-sm leading-relaxed">{confirmDialog.message}</p>
                        <div className="flex justify-end gap-3 pt-2">
                            <button
                                onClick={confirmDialog.onNo}
                                className="px-5 py-2 rounded-lg bg-cinema-700 text-slate-300 hover:bg-cinema-600 hover:text-white font-medium transition-colors"
                            >
                                Non
                            </button>
                            <button
                                onClick={confirmDialog.onYes}
                                className="px-5 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-500 font-bold transition-colors"
                            >
                                Oui
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ADD COMPOSITE MODAL (WIZARD) */}
            {modalContent}
            {shareModalContent}
        </div>
    );
};
