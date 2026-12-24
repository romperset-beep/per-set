
import React, { useState, useMemo } from 'react';
import { useProject } from '../context/ProjectContext';
import { useTeam } from '../context/TeamContext';
import { useNotification } from '../context/NotificationContext'; // Added
import { Department, Reinforcement, ReinforcementDetail, ReinforcementMember } from '../types';
import { ChevronLeft, ChevronRight, Plus, Calendar, Clock, MapPin, User, Truck, Phone, Mail, X, Trash2, Edit2, AlertCircle, Users, UserPlus, ChevronDown, Download, Check, ShieldCheck, BookOpen } from "lucide-react";
import toast from 'react-hot-toast';
import { AlertBadge } from './AlertBadge';

interface BibleContact {
    id: string;
    fullName: string;
    role: string;
    department: string;
    departments: string[];
    phone: string;
    email: string;
}

export const RenfortsWidget: React.FC = () => {
    const { project, updateProjectDetails, user, currentDept, userProfiles, addReinforcement, updateReinforcement, deleteReinforcement } = useProject();
    const { offlineMembers } = useTeam();
    const { addNotification } = useNotification();
    const { notifications, markAsRead } = useNotification(); // Added

    // --- La Bible Contacts (for autocomplete on poste name inputs) ---
    const [activeBibleField, setActiveBibleField] = useState<string | null>(null);

    const normalizeSearch = (str: string) =>
        (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    const bibleContacts = useMemo<BibleContact[]>(() => {
        const list: BibleContact[] = [];

        const isGenericDept = (dept: string) => {
            const d = normalizeSearch(dept);
            return !d || d === 'production';
        };

        const upsert = (entry: Omit<BibleContact, 'departments'>) => {
            const name = entry.fullName.trim();
            if (!name) return;
            const nameKey = normalizeSearch(name);
            const emailKey = normalizeSearch(entry.email);

            const existingIdx = list.findIndex((c) => {
                if (normalizeSearch(c.fullName) === nameKey) return true;
                if (emailKey && normalizeSearch(c.email) === emailKey) return true;
                return false;
            });

            if (existingIdx === -1) {
                list.push({
                    ...entry,
                    fullName: name,
                    departments: entry.department ? [entry.department] : []
                });
            } else {
                const existing = list[existingIdx];
                const mergedDepts = Array.from(
                    new Set([...existing.departments, ...(entry.department ? [entry.department] : [])])
                );
                // Prefer a specific crew department (e.g. Caméra) over generic PRODUCTION
                const bestDept =
                    !isGenericDept(existing.department)
                        ? existing.department
                        : !isGenericDept(entry.department)
                            ? entry.department
                            : existing.department || entry.department;
                // Prefer the more complete full name (e.g. "Romain PERSET" over "Romain")
                const bestName = name.length > existing.fullName.length ? name : existing.fullName;

                list[existingIdx] = {
                    ...existing,
                    fullName: bestName,
                    role: existing.role || entry.role,
                    department: bestDept,
                    departments: mergedDepts,
                    phone: existing.phone || entry.phone,
                    email: existing.email || entry.email
                };
            }
        };

        // 1. Offline members FIRST (La Bible has exact crew departments & roles, e.g. Caméra)
        (offlineMembers || []).forEach((m) => {
            const fullName = `${m.firstName || ''} ${m.lastName || ''}`.trim();
            upsert({
                id: `offline_${m.id}`,
                fullName,
                role: m.role || '',
                department: (m.department as string) || '',
                phone: m.phone || '',
                email: m.email || ''
            });
        });

        // 2. Online profiles belonging to this project (merged cleanly without overriding Bible dept)
        (userProfiles || []).forEach((profile: any) => {
            if (!project?.id) return;
            const inProject =
                profile.currentProjectId === project.id ||
                (Array.isArray(profile.projectHistory) &&
                    profile.projectHistory.some((h: any) => h.projectId === project.id || h.id === project.id)) ||
                Boolean(project.members && project.members[profile.id]);
            if (!inProject) return;

            const fullName = `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || profile.name || '';
            upsert({
                id: `user_${profile.id}`,
                fullName,
                role: profile.role || '',
                department: profile.department || '',
                phone: profile.phone || '',
                email: profile.email || ''
            });
        });

        // 3. Fallback: include current logged-in user if not already present
        if (user) {
            const userFullName =
                `${(user as any).firstName || ''} ${(user as any).lastName || ''}`.trim() ||
                user.name ||
                '';
            if (userFullName) {
                upsert({
                    id: `current_${user.id || 'user'}`,
                    fullName: userFullName,
                    role: (user as any).role || '',
                    department: (user.department as string) || '',
                    phone: (user as any).phone || '',
                    email: user.email || ''
                });
            }
        }

        return list.sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));
    }, [userProfiles, offlineMembers, project?.id, project?.members, user]);

    // Detect the logged-in user's own crew department in La Bible (e.g. Caméra for Romain even when logged in as PRODUCTION)
    const myCrewDept = useMemo<string>(() => {
        if (!user) return '';
        const userEmail = normalizeSearch(user.email || '');
        const userFullName = normalizeSearch(
            `${(user as any).firstName || ''} ${(user as any).lastName || ''}`.trim() || user.name || ''
        );
        const match = bibleContacts.find((c) => {
            if (userEmail && normalizeSearch(c.email) === userEmail) return true;
            if (userFullName && normalizeSearch(c.fullName) === userFullName) return true;
            return false;
        });
        if (match && match.department && normalizeSearch(match.department) !== 'production') {
            return match.department;
        }
        return '';
    }, [bibleContacts, user]);

    // Production-only working department for "Gérer mes Renforts" and creating requests (defaults to myCrewDept, e.g. Caméra)
    const [prodManageDept, setProdManageDept] = useState<string>('');
    const [newTargetDept, setNewTargetDept] = useState<string>('');
    const activeManageDept =
        user?.department === 'PRODUCTION'
            ? (prodManageDept || myCrewDept || (currentDept as string))
            : ((user?.department as string) || '');
    const allDepartmentOptions = useMemo<string[]>(
        () => [...Object.values(Department), 'PRODUCTION'],
        []
    );

    const extractRank = (str: string): 1 | 2 | 3 | null => {
        const s = normalizeSearch(str);
        if (/\b(1er|1ere|1re|premier|premiere)\b/.test(s)) return 1;
        if (/\b(2nd|2nde|2sd|2e|2eme|second|seconde|deuxieme)\b/.test(s)) return 2;
        if (/\b(3e|3eme|troisieme)\b/.test(s)) return 3;
        return null;
    };

    const matchesTargetRole = (contactRole: string, targetPoste?: string): boolean => {
        const target = normalizeSearch(targetPoste || '');
        const role = normalizeSearch(contactRole || '');
        if (!target || !role) return false;

        const targetRank = extractRank(target);
        const roleRank = extractRank(role);

        // If the target slot specifies a rank (1er / 2nd / 3ème), require the same rank
        if (targetRank !== null) {
            if (roleRank !== targetRank) return false;
            // If target is generic "1er poste", rank match alone is enough
            if (/\bposte\b/.test(target)) return true;
            // If target mentions AC / assistant / camera, accept any assistant/ac/camera/operateur of that rank
            if (/\b(ac|assistant|camera|cam|operateur)\b/.test(target)) {
                return /\b(ac|assistant|camera|cam|operateur|point|focus)\b/.test(role);
            }
            if (/\b(elec|electricien|electro)\b/.test(target)) {
                return /\b(elec|electricien|electro|lumiere)\b/.test(role);
            }
            if (/\b(machin|machiniste)\b/.test(target)) {
                return /\b(machin|machiniste)\b/.test(role);
            }
            return true;
        }

        // No explicit rank: match meaningful keywords / cinema synonyms
        if (/\bdit\b/.test(target) && /\b(dit|data)\b/.test(role)) return true;
        if (/steadi/.test(target) && /steadi/.test(role)) return true;
        if (/\bcadreur\b/.test(target) && /\b(cadreur|operateur)\b/.test(role)) return true;
        if (/\b(chef op|dop|dir photo|directeur photo)\b/.test(target) && /\b(directeur de la photo|chef op|dop)\b/.test(role)) return true;

        const stopWords = new Set(['de', 'du', 'la', 'le', 'les', 'des', 'et', 'en', 'au', 'aux', 'cam', 'poste', 'renfort', 'equipe']);
        const keywords = target
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length >= 3 && !stopWords.has(w));
        if (keywords.length === 0) return false;
        return keywords.some((kw) => role.includes(kw));
    };

    const getBibleSuggestions = (query: string, preferDept?: string, preferRole?: string): BibleContact[] => {
        if (bibleContacts.length === 0) return [];
        const qNorm = normalizeSearch(query);
        const deptNorm = normalizeSearch(preferDept || '');
        const hasSpecificDept = Boolean(deptNorm && deptNorm !== 'production');
        const isSameDept = (c: BibleContact) =>
            Boolean(hasSpecificDept && c.departments.some((d) => normalizeSearch(d) === deptNorm));

        // Stay strictly within the renfort's department when contacts exist for that department
        const deptContacts = hasSpecificDept ? bibleContacts.filter(isSameDept) : [];
        const scopedPool = deptContacts.length > 0 ? deptContacts : bibleContacts;

        const sortByRelevance = (items: BibleContact[]) =>
            [...items].sort((a, b) => {
                const aRole = matchesTargetRole(a.role, preferRole) ? 1 : 0;
                const bRole = matchesTargetRole(b.role, preferRole) ? 1 : 0;

                // 1. Matching poste first (e.g. 1er AC in Caméra)
                if (aRole !== bRole) return bRole - aRole;

                // 2. Prefix match when typing
                if (qNorm) {
                    const aPrefix = normalizeSearch(a.fullName).startsWith(qNorm) ? 1 : 0;
                    const bPrefix = normalizeSearch(b.fullName).startsWith(qNorm) ? 1 : 0;
                    if (aPrefix !== bPrefix) return bPrefix - aPrefix;
                }

                return a.fullName.localeCompare(b.fullName, 'fr');
            });

        if (!qNorm) {
            return sortByRelevance(scopedPool);
        }

        const tokens = qNorm.split(/\s+/).filter(Boolean);
        const matches = scopedPool.filter((c) => {
            const haystack = `${normalizeSearch(c.fullName)} ${normalizeSearch(c.role)}`;
            return tokens.every((t) => haystack.includes(t));
        });

        return sortByRelevance(matches).slice(0, 25);
    };

    const renderBibleDropdown = (
        fieldKey: string,
        query: string,
        preferDept: string | undefined,
        onSelect: (contact: BibleContact) => void,
        align: 'right' | 'full' = 'right',
        preferRole?: string
    ) => {
        if (activeBibleField !== fieldKey) return null;
        const suggestions = getBibleSuggestions(query, preferDept, preferRole);
        if (suggestions.length === 0) return null;

        const deptNorm = normalizeSearch(preferDept || '');
        const isQueryEmpty = !query.trim();
        const positionClasses =
            align === 'full'
                ? 'left-0 right-0'
                : 'right-0 w-full min-w-[260px] sm:min-w-[320px] max-w-[calc(100vw-3.5rem)]';

        return (
            <div
                style={{ backgroundColor: '#0f172a' }}
                className={`absolute ${positionClasses} top-full mt-1.5 z-[90] bg-slate-900 border-2 border-indigo-400/60 rounded-xl shadow-[0_18px_45px_rgba(0,0,0,0.9)] max-h-60 overflow-y-auto divide-y divide-slate-800`}
            >
                <div
                    style={{ backgroundColor: '#1e293b' }}
                    className="px-3 py-2 bg-slate-800 border-b border-slate-700 text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center justify-between gap-2 sticky top-0 z-10"
                >
                    <span className="flex items-center gap-1.5 truncate">
                        <BookOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                        <span className="truncate">
                            {isQueryEmpty && preferDept && deptNorm !== 'production'
                                ? `La Bible · ${preferRole ? `${preferRole} puis ` : ''}${preferDept} (${suggestions.length})`
                                : `La Bible (${suggestions.length})`}
                        </span>
                    </span>
                    <span className="text-[10px] font-normal normal-case text-slate-400 shrink-0">Cliquer pour remplir</span>
                </div>
                {suggestions.map((c) => {
                    const sameDept = Boolean(deptNorm && deptNorm !== 'production' && c.departments.some((d) => normalizeSearch(d) === deptNorm));
                    const sameRole = matchesTargetRole(c.role, preferRole);
                    return (
                        <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                                e.preventDefault();
                                onSelect(c);
                                setActiveBibleField(null);
                            }}
                            className={`w-full px-3 py-2.5 text-left transition-colors flex flex-col gap-0.5 ${
                                sameRole
                                    ? 'bg-emerald-950/40 hover:bg-emerald-900/50'
                                    : 'bg-slate-900 hover:bg-indigo-600/30'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                                <span className="text-sm font-semibold text-white truncate">{c.fullName}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                    {sameRole && preferRole && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-400/50">
                                            ✓ {preferRole}
                                        </span>
                                    )}
                                    {c.department && (
                                        <span
                                            className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                                sameDept
                                                    ? 'bg-indigo-500/30 text-indigo-200 border border-indigo-400/50'
                                                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                                            }`}
                                        >
                                            {c.department}
                                        </span>
                                    )}
                                </div>
                            </div>
                            {(c.role || c.phone) && (
                                <div className="text-xs text-slate-300/80 truncate">
                                    {[c.role, c.phone].filter(Boolean).join(' · ')}
                                </div>
                            )}
                        </button>
                    );
                })}
            </div>
        );
    };

    React.useEffect(() => {
        // Clear notifications when viewing this tab.
        // We filter for notifications related to "Renfort" OR general production notifications if user is prod.
        if (notifications.length > 0) {
            const unread = notifications.filter(n =>
                !n.read && (
                    n.message.toLowerCase().includes('renfort') ||
                    n.type === 'RENFORT' ||
                    (user?.department === 'PRODUCTION' && n.targetDept === 'PRODUCTION') ||
                    (user?.department === Department.REGIE && n.targetDept === 'PRODUCTION') // Regie also sees Prod overview
                )
            );
            if (unread.length > 0) {
                console.log("RenfortsWidget: Clearing notifications", unread);
                unread.forEach(n => markAsRead(n.id));
            }
        }
    }, [user, notifications, markAsRead]);

    // --- Common Helpers ---
    const getStaffList = (r: Reinforcement): ReinforcementDetail[] => {
        if (r.staff && r.staff.length > 0) return r.staff;
        if (r.names && r.names.length > 0) {
            return r.names.map((n, i) => ({ id: `${r.id}_legacy_${i} `, name: n }));
        }
        return [];
    };

    // Concise "pourquoi du renfort" label for week/day summary headers
    const getRenfortReasonLabel = (s: ReinforcementDetail): string => {
        const cleanName = (s.name || '').replace(/\s*\((?:TBC|À recruter|A recruter)\)\s*$/i, '').trim();
        const rawRole = (s.role || '').trim();
        const shortRole = rawRole.split(/\s*[—–(]/)[0].trim();

        if (!cleanName) return shortRole || rawRole;
        if (!shortRole) return cleanName;

        const normalize = (str: string) =>
            str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const nameNorm = normalize(cleanName);
        const roleNorm = normalize(shortRole);

        const nameWords = nameNorm.split(/[^a-z0-9]+/).filter(w => w.length >= 2);
        const roleWords = roleNorm.split(/[^a-z0-9]+/).filter(w => w.length >= 2);
        const hasOverlap = nameWords.some(w => roleWords.includes(w));
        const looksLikePosteOrTeam = /[0-9/&]|\b(technicien|equipe|renfort|cam|camera|unit|rig|drone|steadicam|grue|machin|elec|regie|son|deco|hmc|vfx|sfx|cascade|assistant|cadreur|chef|op|dit|data|essais)\b/i.test(nameNorm);

        if (hasOverlap || looksLikePosteOrTeam) {
            return cleanName;
        }

        return `${shortRole} (${cleanName})`;
    };

    // Default poste slots (1er, 2nd, 3ème) tailored by department
    const getDefaultPostesForDept = (dept?: string): string[] => {
        const normalized = (dept || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (normalized.includes('camera')) return ['1er AC', '2nd AC', '3ème AC'];
        if (normalized.includes('lumiere')) return ['1er Élec', '2nd Élec', '3ème Élec'];
        if (normalized.includes('machinerie')) return ['1er Machiniste', '2nd Machiniste', '3ème Machiniste'];
        if (normalized.includes('son')) return ['1er Assistant Son', '2nd Assistant Son', '3ème Assistant Son'];
        if (normalized.includes('mise en scene')) return ['1er Assistant', '2nd Assistant', '3ème Assistant'];
        return ['1er poste', '2nd poste', '3ème poste'];
    };

    const createDefaultSlots = (prefixId: string, dept?: string): ReinforcementMember[] =>
        getDefaultPostesForDept(dept).map((roleLabel, idx) => ({
            id: `${prefixId}_slot_${idx + 1}`,
            role: roleLabel,
            name: '',
            phone: '',
            email: ''
        }));

    const getEffectiveSlots = (s: ReinforcementDetail, dept?: string): ReinforcementMember[] => {
        if (s.members && s.members.length > 0) return s.members;
        if (s.slotsInitialized) return [];
        return createDefaultSlots(s.id, dept);
    };

    const sanitizeMember = (m: ReinforcementMember): ReinforcementMember => ({
        id: m.id,
        name: (m.name || '').trim(),
        role: (m.role || '').trim(),
        phone: (m.phone || '').trim(),
        email: (m.email || '').trim()
    });

    // --- Production View State & Logic ---
    const [prodSelectedWeek, setProdSelectedWeek] = useState<string | null>(null); // 'YYYY-Wxx'
    const [prodExpandedDays, setProdExpandedDays] = useState<string[]>([]); // Date Strings
    const [prodExpandedDepts, setProdExpandedDepts] = useState<string[]>([]); // 'YYYY-MM-DD_DEPT'
    const [viewMode, setViewMode] = useState<'OVERVIEW' | 'MY_TEAM' | 'VALIDATION'>('MY_TEAM');

    // Calculate Pending Validations
    const pendingValidationCount = useMemo(() => {
        if (!project.reinforcements) return 0;
        return (project.reinforcements || []).reduce((acc, r) => {
            const staff = getStaffList(r);
            return acc + staff.filter(s => s.validationStatus === 'PENDING').length;
        }, 0);
    }, [project.reinforcements]);

    // --- DRAG AND DROP STATE (Moved to top level) ---
    const [isDragging, setIsDragging] = useState(false);
    const navThrottleRef = React.useRef<number>(0);

    const toLocalDateStr = (d: Date): string => {
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const parseLocalDate = (dateStr: string): Date => {
        const [y, m, d] = dateStr.split('-').map(Number);
        if (y && m && d) return new Date(y, m - 1, d);
        return new Date(dateStr);
    };

    // Set of scheduled PDT shooting dates (so a 6-day shoot week Saturday like June 5 still counts if spanned)
    const pdtShootDatesSet = useMemo(() => {
        const set = new Set<string>();
        (project.pdtDays || []).forEach((d) => {
            if (d.date && d.type === 'SHOOT') set.add(d.date);
        });
        return set;
    }, [project.pdtDays]);

    const isRenfortActiveOnDate = (iso: string, startDateStr: string, endDateStr: string): boolean => {
        if (iso < startDateStr || iso > endDateStr) return false;
        if (iso === startDateStr || iso === endDateStr) return true;
        const dow = parseLocalDate(iso).getDay();
        if (dow === 0 || dow === 6) {
            return pdtShootDatesSet.has(iso);
        }
        return true;
    };

    const formatDateRangeInfo = (startDateStr: string, endDateStr?: string): { label: string; shortLabel: string; days: number } | null => {
        if (!startDateStr || !endDateStr || endDateStr <= startDateStr) return null;
        const start = parseLocalDate(startDateStr);
        const end = parseLocalDate(endDateStr);
        let workingDays = 0;
        const cursor = new Date(start);
        let guard = 0;
        while (cursor <= end && guard < 366) {
            const iso = toLocalDateStr(cursor);
            if (isRenfortActiveOnDate(iso, startDateStr, endDateStr)) {
                workingDays += 1;
            }
            cursor.setDate(cursor.getDate() + 1);
            guard += 1;
        }
        if (workingDays <= 1) return null;
        const fmt = (dt: Date) => dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
        return {
            label: `Du ${fmt(start)} au ${fmt(end)} (${workingDays} j)`,
            shortLabel: `${fmt(start)} → ${fmt(end)}`,
            days: workingDays
        };
    };

    const renderDateRangePill = (startDateStr: string, endDateStr?: string) => {
        const info = formatDateRangeInfo(startDateStr, endDateStr);
        if (!info) return null;
        return (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 shrink-0">
                <Calendar className="h-3 w-3 shrink-0" />
                {info.label}
            </span>
        );
    };

    // Helper: Get Week Info (Relative to Shooting Start or ISO)
    const getWeekInfo = (d: Date) => {
        // 1. Try Relative to Shooting Start
        if (project.shootingStartDate) {
            const start = parseLocalDate(project.shootingStartDate);
            const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            target.setHours(0, 0, 0, 0);
            start.setHours(0, 0, 0, 0);

            // Align start to the Monday of that week
            const day = start.getDay();
            const diff = start.getDate() - day + (day === 0 ? -6 : 1);
            const alignedStart = new Date(start);
            alignedStart.setDate(diff);
            alignedStart.setHours(0, 0, 0, 0);

            // Use UTC for day difference calculation to avoid DST issues (23h/25h days)
            const startUTC = Date.UTC(alignedStart.getFullYear(), alignedStart.getMonth(), alignedStart.getDate());
            const targetUTC = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
            const diffDays = Math.floor((targetUTC - startUTC) / (1000 * 60 * 60 * 24));
            const diffWeeks = Math.floor(diffDays / 7);
            // Skip Week 0 so pre-shooting matches official production Rétro-Planning (Semaine -1 precedes Semaine 1)
            const weekNum = diffWeeks < 0 ? diffWeeks : diffWeeks + 1;

            const weekStart = new Date(alignedStart);
            weekStart.setDate(alignedStart.getDate() + diffWeeks * 7);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6);

            return {
                week: weekNum,
                label: `Semaine ${weekNum} (${weekStart.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} - ${weekEnd.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })})`,
                key: `S${weekNum}`,
                start: weekStart // Return start date (local midnight)
            };
        }

        // 2. Fallback to ISO Week
        const utcDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        utcDate.setUTCDate(utcDate.getUTCDate() + 4 - (utcDate.getUTCDay() || 7));
        const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((utcDate.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

        // Calculate ISO Week dates in local time
        const simple = new Date(utcDate.getUTCFullYear(), 0, 1 + (weekNo - 1) * 7);
        const dow = simple.getDay();
        const monday = new Date(simple);
        if (dow <= 4) monday.setDate(simple.getDate() - simple.getDay() + 1);
        else monday.setDate(simple.getDate() + 8 - simple.getDay());
        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);

        return {
            week: weekNo,
            label: `Semaine ${weekNo} (${monday.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} - ${sunday.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })})`,
            key: `${utcDate.getUTCFullYear()}-${weekNo}`,
            start: monday // Return start date (local midnight)
        };
    };

    const groupedByWeek = useMemo(() => {
        const groups: Record<string, { label: string, count: number, pendingCount: number, days: string[], start: Date, reasons: { text: string; range?: string }[] }> = {};

        // Find range of existing reinforcements
        const allDates = (project.reinforcements || []).map(r => r.date).sort();
        if (allDates.length === 0) return {};

        // Populate weeks
        (project.reinforcements || []).forEach(r => {
            const d = parseLocalDate(r.date);
            const { key, label, start } = getWeekInfo(d);

            if (!groups[key]) {
                groups[key] = {
                    label,
                    count: 0,
                    pendingCount: 0,
                    days: [],
                    start, // Store start date
                    reasons: []
                };
            }
            const staffList = getStaffList(r);
            groups[key].count += staffList.length;
            groups[key].pendingCount += staffList.filter(s => s.validationStatus === 'PENDING').length;
            staffList.forEach(s => {
                const baseReason = getRenfortReasonLabel(s);
                const rangeInfo = formatDateRangeInfo(r.date, s.endDate);
                const range = rangeInfo?.shortLabel;
                if (
                    baseReason &&
                    !groups[key].reasons.some(
                        existing => existing.text.toLowerCase() === baseReason.toLowerCase() && (existing.range || '') === (range || '')
                    )
                ) {
                    groups[key].reasons.push({ text: baseReason, range });
                }
            });
            if (!groups[key].days.includes(r.date)) groups[key].days.push(r.date);
        });

        return groups;
    }, [project.reinforcements, project.shootingStartDate]);

    // Helpers for production actions
    const toggleProdDay = (dateStr: string) => {
        setProdExpandedDays(prev => prev.includes(dateStr) ? prev.filter(d => d !== dateStr) : [...prev, dateStr]);
    };
    const toggleProdDept = (key: string) => {
        setProdExpandedDepts(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
    };


    // --- Department View State (Monthly Calendar, styled like RetroPlanningCalendar) ---
    const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    const MONTHS_FR = [
        'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
        'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
    ];
    const MONTHS_SHORT_FR = [
        'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
        'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'
    ];

    const todayIso = useMemo(() => toLocalDateStr(new Date()), []);
    const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
        const now = new Date();
        return { year: now.getFullYear(), month: now.getMonth() };
    });
    const [selectedCalendarDay, setSelectedCalendarDay] = useState<string>(() => toLocalDateStr(new Date()));
    const hasAutoFocusedCalendarRef = React.useRef<boolean>(false);

    const shiftCalendarMonth = (delta: number) => {
        setCalendarMonth((prev) => {
            let m = prev.month + delta;
            let y = prev.year;
            while (m > 11) {
                m -= 12;
                y += 1;
            }
            while (m < 0) {
                m += 12;
                y -= 1;
            }
            return { year: y, month: m };
        });
    };

    const jumpToCalendarDate = (iso: string) => {
        const [y, m] = iso.split('-').map(Number);
        if (!y || !m) return;
        setCalendarMonth({ year: y, month: m - 1 });
        setSelectedCalendarDay(iso);
    };

    // Calendar filter: 'ALL' (Vue Calendrier globale, all depts) or a specific department (Gérer mes Renforts)
    const [calendarDeptFilter, setCalendarDeptFilter] = useState<string>('ALL');
    const effectiveCalendarFilter =
        user?.department === 'PRODUCTION'
            ? (calendarDeptFilter === 'ALL' ? 'ALL' : activeManageDept)
            : activeManageDept;

    // Flat list of reinforcement entries for the calendar (ALL depts in Vue Calendrier, or activeManageDept in Gérer mes Renforts)
    const deptRenfortEntries = useMemo(() => {
        const list: { rein: Reinforcement; staff: ReinforcementDetail; startDate: string; endDate: string }[] = [];
        (project.reinforcements || []).forEach((r) => {
            if (effectiveCalendarFilter !== 'ALL' && r.department !== effectiveCalendarFilter) return;
            getStaffList(r).forEach((s) => {
                const end = s.endDate && s.endDate >= r.date ? s.endDate : r.date;
                list.push({ rein: r, staff: s, startDate: r.date, endDate: end });
            });
        });
        return list.sort((a, b) => a.startDate.localeCompare(b.startDate));
    }, [project.reinforcements, effectiveCalendarFilter]);

    // Auto-focus calendar on the first upcoming renfort's month when entering the calendar view
    React.useEffect(() => {
        if (viewMode === 'OVERVIEW' || viewMode === 'VALIDATION') {
            hasAutoFocusedCalendarRef.current = false;
            return;
        }
        if (hasAutoFocusedCalendarRef.current || deptRenfortEntries.length === 0) return;
        const nextUpcoming =
            deptRenfortEntries.find((e) => e.endDate >= todayIso) || deptRenfortEntries[0];
        if (nextUpcoming) {
            jumpToCalendarDate(nextUpcoming.startDate);
            hasAutoFocusedCalendarRef.current = true;
        }
    }, [viewMode, deptRenfortEntries, todayIso]);

    // Quick-jump month pills for months containing renforts
    const renfortMonths = useMemo(() => {
        const map = new Map<string, { year: number; month: number; count: number; hasPending: boolean }>();
        deptRenfortEntries.forEach((entry) => {
            const [sy, sm] = entry.startDate.split('-').map(Number);
            const [ey, em] = entry.endDate.split('-').map(Number);
            if (!sy || !sm) return;
            let y = sy;
            let m = sm - 1;
            const endY = ey || sy;
            const endM = (em || sm) - 1;
            let guard = 0;
            while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
                const key = `${y}-${m}`;
                const existing = map.get(key) || { year: y, month: m, count: 0, hasPending: false };
                existing.count += 1;
                if (entry.staff.validationStatus === 'PENDING') existing.hasPending = true;
                map.set(key, existing);
                m += 1;
                if (m > 11) {
                    m = 0;
                    y += 1;
                }
                guard += 1;
            }
        });
        return Array.from(map.values()).sort((a, b) =>
            a.year !== b.year ? a.year - b.year : a.month - b.month
        );
    }, [deptRenfortEntries]);

    // PDT shooting day overlay (J1, J2...)
    const pdtByDate = useMemo(() => {
        const map: Record<string, { dayNumber?: number; location?: string; type?: string }> = {};
        const sorted = [...(project.pdtDays || [])].sort((a, b) => a.date.localeCompare(b.date));
        let shootCounter = 0;
        sorted.forEach((d) => {
            if (!d.date) return;
            const isShoot = d.type === 'SHOOT';
            if (isShoot) shootCounter += 1;
            map[d.date] = {
                dayNumber: isShoot ? shootCounter : undefined,
                location: d.linkedLocation || d.location,
                type: d.type
            };
        });
        return map;
    }, [project.pdtDays]);

    // Monthly grid weeks (Mon -> Sun)
    const calendarWeeks = useMemo(() => {
        const { year, month } = calendarMonth;
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);

        const startOffset = (firstDay.getDay() + 6) % 7;
        const gridStart = new Date(year, month, 1 - startOffset);

        const endOffset = (7 - ((lastDay.getDay() + 6) % 7) - 1 + 7) % 7;
        const gridEnd = new Date(year, month, lastDay.getDate() + endOffset);

        const weeks: { iso: string; day: number; inMonth: boolean }[][] = [];
        const cursor = new Date(gridStart);
        while (cursor <= gridEnd) {
            const week: { iso: string; day: number; inMonth: boolean }[] = [];
            for (let i = 0; i < 7; i++) {
                week.push({
                    iso: toLocalDateStr(cursor),
                    day: cursor.getDate(),
                    inMonth: cursor.getMonth() === month
                });
                cursor.setDate(cursor.getDate() + 1);
            }
            weeks.push(week);
        }
        return weeks;
    }, [calendarMonth]);

    const getDeptEntriesForDate = (iso: string) =>
        deptRenfortEntries.filter((e) => isRenfortActiveOnDate(iso, e.startDate, e.endDate));

    const [newName, setNewName] = useState('');
    const [newPhone, setNewPhone] = useState('');
    const [newEmail, setNewEmail] = useState('');
    const [newRole, setNewRole] = useState(''); // Added
    const [newEndDate, setNewEndDate] = useState('');
    const [newPosteSlots, setNewPosteSlots] = useState<ReinforcementMember[]>([]);
    const [showAdvancedRenfort, setShowAdvancedRenfort] = useState(false);
    const [linkedSequenceId, setLinkedSequenceId] = useState(''); // Added
    const [linkedLocation, setLinkedLocation] = useState(''); // Added
    const [locationScope, setLocationScope] = useState<'week' | 'all'>('week');
    // Multi-phase selection state
    const [selectedPhases, setSelectedPhases] = useState<{
        PRELIGHT: boolean;
        DEMONTAGE: boolean;
    }>({ PRELIGHT: false, DEMONTAGE: false });
    const [durations, setDurations] = useState<{
        PRELIGHT: number;
        DEMONTAGE: number;
    }>({ PRELIGHT: 1, DEMONTAGE: 1 });
    const [addingToDate, setAddingToDate] = useState<string | null>(null);

    const openAddRenfortModal = (dateStr: string) => {
        const targetDept = activeManageDept;
        setNewTargetDept(targetDept);
        setNewEndDate('');
        setNewPosteSlots(createDefaultSlots(`new_${Date.now()}`, targetDept));
        setAddingToDate(dateStr);
    };

    const getReinforcements = (dateStr: string, dept: string) => {
        // Global Visibility Logic:
        // - PRODUCTION sees everything (targetDept determines what is shown)
        // - Others see ONLY their department
        if (user?.department !== 'PRODUCTION' && dept !== user?.department) {
            return [];
        }
        return (project.reinforcements || []).filter(r => r.date === dateStr && r.department === dept);
    };

    const handleValidate = async (dateStr: string, dept: string, staffId: string) => {
        const rein = (project.reinforcements || []).find(r => r.date === dateStr && r.department === dept);
        if (!rein) return;

        const updatedStaff = getStaffList(rein).map(s => {
            if (s.id === staffId) {
                return { ...s, validationStatus: 'APPROVED' as const };
            }
            return s;
        });

        const updatedRein = { ...rein, staff: updatedStaff };
        if ((updatedRein as any).names) delete (updatedRein as any).names; // Normalize
        await updateReinforcement(updatedRein);
        toast.success("Renfort validé");
    };

    const handleToggleValidation = async (
        staffItem: ReinforcementDetail,
        dateStr?: string,
        dept?: string
    ) => {
        if (user?.department !== 'PRODUCTION') return;
        const nextStatus: 'APPROVED' | 'PENDING' =
            staffItem.validationStatus === 'APPROVED' ? 'PENDING' : 'APPROVED';
        await persistStaffUpdate(
            { ...staffItem, validationStatus: nextStatus },
            nextStatus === 'APPROVED' ? 'Renfort validé' : 'Renfort repassé en « À valider »',
            dateStr,
            dept
        );
    };

    const renderValidationBadge = (
        staffItem: ReinforcementDetail,
        dateStr?: string,
        dept?: string,
        showWhenUnset: boolean = false
    ) => {
        const status = staffItem.validationStatus;
        if (!status && !showWhenUnset) return null;

        const isProd = user?.department === 'PRODUCTION';
        const isPending = status === 'PENDING';
        const isApproved = status === 'APPROVED';

        const label = isPending ? 'À valider' : isApproved ? 'Validé' : 'Définir « À valider »';
        const baseClasses = isPending
            ? 'bg-orange-500/20 text-orange-300 border-orange-500/30'
            : isApproved
                ? 'bg-green-500/20 text-green-300 border-green-500/30'
                : 'bg-slate-700/60 text-slate-300 border-slate-600';
        const hoverClasses = isPending
            ? 'hover:bg-orange-500/35 hover:border-orange-400/60'
            : isApproved
                ? 'hover:bg-green-500/35 hover:border-green-400/60'
                : 'hover:bg-slate-600/80';

        if (isProd) {
            return (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        handleToggleValidation(staffItem, dateStr, dept);
                    }}
                    title={isApproved ? 'Cliquer pour repasser en « À valider »' : 'Cliquer pour valider ce renfort'}
                    className={`pointer-events-auto text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 cursor-pointer transition-colors ${baseClasses} ${hoverClasses}`}
                >
                    {label}
                </button>
            );
        }

        if (!status) return null;
        return (
            <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 ${baseClasses}`}>
                {label}
            </span>
        );
    };

    const handleAddReinforcement = async (inputDateStr: string | null, keepOpen: boolean = false) => {
        if (!newName.trim()) return;
        const targetDept = user?.department === 'PRODUCTION' ? (newTargetDept || activeManageDept) : user?.department;
        if (!targetDept) return;

        // 1. Resolve Dates & Offsets
        let targetEntries: { date: string, offset: number, refPoint: 'START' | 'END', type?: 'PRELIGHT' | 'DEMONTAGE' | 'SHOOTING' }[] = [];

        if (linkedLocation && project.pdtDays) {
            // Find location days, filtered by scope
            let locDays = project.pdtDays
                .filter(d => (d.linkedLocation === linkedLocation || d.location === linkedLocation))
                .sort((a, b) => a.date.localeCompare(b.date));

            // If scope is 'week', filter to only the consecutive block containing the clicked date
            if (locationScope === 'week' && inputDateStr && locDays.length > 1) {
                // Find the consecutive block that includes or is closest to the clicked date
                const blocks: typeof locDays[] = [];
                let currentBlock: typeof locDays = [locDays[0]];
                for (let i = 1; i < locDays.length; i++) {
                    const prevDate = new Date(locDays[i - 1].date);
                    const currDate = new Date(locDays[i].date);
                    const diffDays = Math.round((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
                    // Allow gaps of up to 2 days (weekend) to keep blocks together
                    if (diffDays <= 3) {
                        currentBlock.push(locDays[i]);
                    } else {
                        blocks.push(currentBlock);
                        currentBlock = [locDays[i]];
                    }
                }
                blocks.push(currentBlock);

                // Find the block containing the clicked date (or closest)
                const clickedBlock = blocks.find(block =>
                    block.some(d => d.date === inputDateStr)
                ) || blocks.find(block => {
                    const blockStart = new Date(block[0].date);
                    const blockEnd = new Date(block[block.length - 1].date);
                    const clicked = new Date(inputDateStr);
                    // Within 3 days of the block (covers prelight/demontage range)
                    return clicked >= new Date(blockStart.getTime() - 3 * 86400000) &&
                        clicked <= new Date(blockEnd.getTime() + 3 * 86400000);
                }) || blocks[0];

                locDays = clickedBlock;
            }

            if (locDays.length > 0) {
                const firstDay = parseLocalDate(locDays[0].date);
                const lastDay = parseLocalDate(locDays[locDays.length - 1].date);

                // 1. Handle PRELIGHT
                if (selectedPhases.PRELIGHT) {
                    const dur = durations.PRELIGHT || 1;
                    for (let i = dur; i > 0; i--) {
                        const d = new Date(firstDay);
                        d.setDate(d.getDate() - i);
                        targetEntries.push({
                            date: toLocalDateStr(d),
                            offset: -i,
                            refPoint: 'START',
                            type: 'PRELIGHT'
                        });
                    }
                }

                // 2. Handle DEMONTAGE
                if (selectedPhases.DEMONTAGE) {
                    const dur = durations.DEMONTAGE || 1;
                    for (let i = 1; i <= dur; i++) {
                        const d = new Date(lastDay);
                        d.setDate(d.getDate() + i);
                        targetEntries.push({
                            date: toLocalDateStr(d),
                            offset: i,
                            refPoint: 'END',
                            type: 'DEMONTAGE'
                        });
                    }
                }

                // If NO phases selected (or just Location linking generally implies Shooting support?)
                // The user request was about Prelight OR Demontage OR Both.
                // If neither is selected, maybe they just want to link to the location generally (Shooting)?
                // Let's assume if neither is checked, we default to adding to the specific date clicked but linked (Shooting).
                if (!selectedPhases.PRELIGHT && !selectedPhases.DEMONTAGE) {
                    // SHOOTING - Default behavior if nothing checked but location linked
                    if (inputDateStr) {
                        const d = parseLocalDate(inputDateStr);
                        const diffTime = d.getTime() - firstDay.getTime();
                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                        targetEntries.push({
                            date: inputDateStr,
                            offset: diffDays,
                            refPoint: 'START',
                            type: 'SHOOTING'
                        });
                    }
                }

            } else if (inputDateStr) {
                targetEntries.push({ date: inputDateStr, offset: 0, refPoint: 'START', type: 'SHOOTING' });
            }
        } else {
            if (inputDateStr) targetEntries.push({ date: inputDateStr, offset: 0, refPoint: 'START', type: 'SHOOTING' });
        }

        // Fallback
        if (targetEntries.length === 0 && inputDateStr) {
            targetEntries.push({ date: inputDateStr, offset: 0, refPoint: 'START', type: 'SHOOTING' });
        }

        // 2. Resolve Names (Comma Separated)
        const namesToAdd = newName.split(',').map(n => n.trim()).filter(n => n.length > 0);

        try {
            for (const entry of targetEntries) {
                const dateStr = entry.date;
                // Find existing reinforcement for this date/dept
                const existing = (project.reinforcements || []).find(r => r.date === dateStr && r.department === targetDept);
                let currentStaff = existing ? getStaffList(existing) : [];

                const preparedSlots = newPosteSlots
                    .filter(slot => (slot.role || '').trim() || (slot.name || '').trim())
                    .map((slot, idx) => sanitizeMember({
                        ...slot,
                        id: `slot_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
                    }));

                const newStaffEntries: ReinforcementDetail[] = namesToAdd.map(name => ({
                    id: `staff_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                    name: name,
                    phone: newPhone.trim(),
                    email: newEmail.trim(),
                    role: newRole.trim(),
                    ...(newEndDate && newEndDate > dateStr ? { endDate: newEndDate } : {}),
                    members: preparedSlots.map((slot, idx) => ({
                        ...slot,
                        id: `slot_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`
                    })),
                    slotsInitialized: true,
                    linkedSequenceId: linkedSequenceId || null,
                    ...(linkedLocation ? { linkedLocation } : {}),
                    ...(entry.type ? { linkType: entry.type } : {}),
                    dayOffset: entry.offset,
                    duration: (entry.type === 'PRELIGHT' ? durations.PRELIGHT : (entry.type === 'DEMONTAGE' ? durations.DEMONTAGE : 1)),
                    validationStatus: (user?.department === 'PRODUCTION' ? 'APPROVED' : 'PENDING') as 'APPROVED' | 'PENDING' // Auto-approve Production, otherwise pending
                    // Note: refPoint isn't in interface yet, we infer from linkType: PRELIGHT/SHOOTING -> Start, DEMO -> End.
                }));

                if (existing) {
                    const updated = { ...existing, staff: [...currentStaff, ...newStaffEntries] };
                    if (updated.names) delete (updated as any).names;
                    await updateReinforcement(updated);
                } else {
                    const newR: Reinforcement = {
                        id: `${dateStr}_${targetDept}`,
                        date: dateStr,
                        department: targetDept as any,
                        staff: newStaffEntries
                    };
                    await addReinforcement(newR);
                }
            }

            toast.success(keepOpen ? "Renfort ajouté ! Prêt pour le suivant..." : "Renfort ajouté avec succès");

            if (keepOpen) {
                // Keep context (Location, Phases, Durations) but clear personal info
                setNewName('');
                setNewPhone('');
                setNewEmail('');
                setNewRole('');
                setNewPosteSlots(createDefaultSlots(`new_${Date.now()}`, targetDept as string));
                // Do NOT clear linkedLocation, selectedPhases, durations, linkedSequenceId, addingToDate
            } else {
                // Reset All
                setNewName(''); setNewPhone(''); setNewEmail(''); setNewRole(''); setNewEndDate('');
                setNewPosteSlots([]);
                setLinkedSequenceId(''); setLinkedLocation(''); setLocationScope('week');
                setSelectedPhases({ PRELIGHT: false, DEMONTAGE: false });
                setDurations({ PRELIGHT: 1, DEMONTAGE: 1 });
                setAddingToDate(null);
            }

        } catch (error) {
            console.error("Error adding reinforcement", error);
            alert("Erreur lors de l'ajout.");
        }
    };

    const handleRemoveReinforcement = async (dateStr: string, dept: string, staffId: string) => {
        if (!window.confirm('Supprimer ce renfort ?')) return;
        const existing = (project.reinforcements || []).find(r => r.date === dateStr && r.department === dept);
        if (!existing) return;

        try {
            const currentStaff = getStaffList(existing);
            const newStaff = currentStaff.filter(s => s.id !== staffId);

            if (newStaff.length === 0) {
                await deleteReinforcement(existing.id);
            } else {
                const updated = { ...existing, staff: newStaff };
                if (updated.names) delete (updated as any).names;
                await updateReinforcement(updated);
            }
        } catch (error) {
            console.error("Error removing reinforcement", error);
            alert("Erreur lors de la suppression.");
        }
    };

    // --- CSV EXPORT (Global) ---
    const downloadReinforcementsCSV = () => {
        let reinforcements = project.reinforcements || [];

        // Strict Filter for CSV as well
        if (user?.department !== 'PRODUCTION') {
            reinforcements = reinforcements.filter(r => r.department === user?.department);
        }

        if (reinforcements.length === 0) return alert("Aucun renfort à exporter.");

        // 1. Flatten Data
        const rows: any[] = [];
        reinforcements.forEach(r => {
            const d = parseLocalDate(r.date);
            const info = getWeekInfo(d);
            const staff = getStaffList(r);
            staff.forEach(s => {
                if (s.members && s.members.length > 0) {
                    s.members.forEach(m => {
                        rows.push({
                            weekLabel: info.label,
                            weekKey: info.key,
                            weekStart: info.start.getTime(),
                            date: s.endDate && s.endDate > r.date ? `${r.date} → ${s.endDate}` : r.date,
                            dept: r.department,
                            name: m.name ? `${s.name} — ${m.name}` : `${s.name} — À pourvoir`,
                            role: m.role || s.role || '',
                            phone: m.phone || '',
                            email: m.email || ''
                        });
                    });
                } else {
                    rows.push({
                        weekLabel: info.label,
                        weekKey: info.key, // for debug/grouping
                        weekStart: info.start.getTime(), // For sorting!
                        date: s.endDate && s.endDate > r.date ? `${r.date} → ${s.endDate}` : r.date,
                        dept: r.department,
                        name: s.name,
                        role: s.role || '', // Added
                        phone: s.phone || '',
                        email: s.email || ''
                    });
                }
            });
        });

        // 2. Sort: Chronological (Week Start ASC > Date ASC > Dept ASC)
        rows.sort((a, b) => {
            if (a.weekStart !== b.weekStart) return a.weekStart - b.weekStart;
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            return a.dept.localeCompare(b.dept);
        });

        // 3. Build CSV
        const header = ['Semaine', 'Date', 'Département', 'Nom', 'Poste', 'Téléphone', 'Email'];
        const csvContent = [
            header.join(','),
            ...rows.map(row => [
                row.weekLabel,
                row.date,
                row.dept,
                `"${row.name}"`, // Quote names to be safe
                `"${row.role}"`,
                `"${row.phone}"`,
                `"${row.email}"`
            ].join(','))
        ].join('\n');

        // 4. Download
        const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        if (link.download !== undefined) {
            const url = URL.createObjectURL(blob);
            link.setAttribute('href', url);
            link.setAttribute('download', `Renforts_Global_${new Date().toISOString().split('T')[0]}.csv`);
            link.setAttribute('style', 'visibility:hidden');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }
    };

    const [viewingStaff, setViewingStaff] = useState<ReinforcementDetail | null>(null);
    const [viewingDept, setViewingDept] = useState<string>('');
    const [viewingDate, setViewingDate] = useState<string>('');
    const [isEditingMainContact, setIsEditingMainContact] = useState(false);
    const [editMainForm, setEditMainForm] = useState({ name: '', role: '', phone: '', email: '', department: '', date: '', endDate: '' });
    const [isAddingMember, setIsAddingMember] = useState(false);
    const [memberForm, setMemberForm] = useState({ name: '', role: '', phone: '', email: '' });
    const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
    const [editMemberForm, setEditMemberForm] = useState({ name: '', role: '', phone: '', email: '' });

    const openViewingModal = (
        staff: ReinforcementDetail,
        dept?: string,
        options?: { editSlot?: ReinforcementMember; startAddingPoste?: boolean; startEditingMain?: boolean }
    ) => {
        const parent = (project.reinforcements || []).find(r => getStaffList(r).some(s => s.id === staff.id));
        const resolvedDept = dept || parent?.department || (currentDept as string) || '';
        const resolvedDate = parent?.date || '';
        setViewingStaff(staff);
        setViewingDept(resolvedDept as string);
        setViewingDate(resolvedDate);
        if (options?.startEditingMain) {
            setEditMainForm({
                name: staff.name || '',
                role: staff.role || '',
                phone: staff.phone || '',
                email: staff.email || '',
                department: resolvedDept as string,
                date: resolvedDate,
                endDate: staff.endDate || ''
            });
            setIsEditingMainContact(true);
            setEditingMemberId(null);
            setIsAddingMember(false);
            return;
        }
        setIsEditingMainContact(false);
        if (options?.editSlot) {
            setEditingMemberId(options.editSlot.id);
            setEditMemberForm({
                name: options.editSlot.name || '',
                role: options.editSlot.role || '',
                phone: options.editSlot.phone || '',
                email: options.editSlot.email || ''
            });
            setIsAddingMember(false);
        } else {
            setEditingMemberId(null);
            setIsAddingMember(Boolean(options?.startAddingPoste));
        }
    };

    const closeViewingModal = () => {
        setViewingStaff(null);
        setViewingDept('');
        setViewingDate('');
        setIsEditingMainContact(false);
        setIsAddingMember(false);
        setEditingMemberId(null);
        setMemberForm({ name: '', role: '', phone: '', email: '' });
    };

    const persistStaffUpdate = async (updatedItem: ReinforcementDetail, successMsg?: string, explicitDate?: string, explicitDept?: string) => {
        const parent = (project.reinforcements || []).find(r => {
            if (explicitDate && explicitDept) {
                return r.date === explicitDate && r.department === explicitDept && getStaffList(r).some(s => s.id === updatedItem.id);
            }
            return getStaffList(r).some(s => s.id === updatedItem.id);
        });
        if (!parent) {
            toast.error('Impossible de retrouver ce renfort en base.');
            return;
        }
        const updatedStaff = getStaffList(parent).map(s =>
            s.id === updatedItem.id ? updatedItem : s
        );
        const cleanedParent: Reinforcement = { ...parent, staff: updatedStaff };
        if ((cleanedParent as any).names) delete (cleanedParent as any).names;
        await updateReinforcement(cleanedParent);
        if (viewingStaff && viewingStaff.id === updatedItem.id) {
            setViewingStaff(updatedItem);
        }
        if (successMsg) toast.success(successMsg);
    };

    const handleSaveMainContact = async () => {
        if (!viewingStaff || !editMainForm.name.trim()) return;
        const targetDept =
            user?.department === 'PRODUCTION' && editMainForm.department
                ? editMainForm.department
                : viewingDept;
        const targetDate = editMainForm.date || viewingDate;
        const cleanEndDate =
            editMainForm.endDate && targetDate && editMainForm.endDate > targetDate
                ? editMainForm.endDate
                : '';

        const { endDate: _prevEndDate, ...restViewing } = viewingStaff;
        const baseUpdated: ReinforcementDetail = {
            ...restViewing,
            name: editMainForm.name.trim(),
            role: editMainForm.role.trim(),
            phone: editMainForm.phone.trim(),
            email: editMainForm.email.trim(),
            ...(cleanEndDate ? { endDate: cleanEndDate } : {})
        };

        const deptChanged = Boolean(user?.department === 'PRODUCTION' && targetDept && viewingDept && targetDept !== viewingDept);
        const dateChanged = Boolean(targetDate && viewingDate && targetDate !== viewingDate);

        // If department or start date changed, move the reinforcement cleanly to the target (date, dept) document
        if (deptChanged || dateChanged) {
            const parent = (project.reinforcements || []).find(r =>
                r.department === viewingDept &&
                (!viewingDate || r.date === viewingDate) &&
                getStaffList(r).some(s => s.id === viewingStaff.id)
            );
            if (!parent) {
                toast.error('Impossible de retrouver ce renfort en base.');
                return;
            }

            const existingSlots = viewingStaff.members || [];
            const allEmpty = existingSlots.length > 0 && existingSlots.every(m => !(m.name || '').trim() && !(m.phone || '').trim() && !(m.email || '').trim());
            const updatedItem: ReinforcementDetail = deptChanged && allEmpty
                ? {
                    ...baseUpdated,
                    members: createDefaultSlots(viewingStaff.id, targetDept).map(sanitizeMember),
                    slotsInitialized: true
                }
                : baseUpdated;

            const destDate = targetDate || parent.date;
            const destDept = targetDept || (parent.department as string);
            const destRein = (project.reinforcements || []).find(
                r => r.date === destDate && r.department === destDept
            );
            if (destRein) {
                const destStaff = getStaffList(destRein);
                const updatedDest: Reinforcement = { ...destRein, staff: [...destStaff, updatedItem] };
                if ((updatedDest as any).names) delete (updatedDest as any).names;
                await updateReinforcement(updatedDest);
            } else {
                const newDest: Reinforcement = {
                    id: `${destDate}_${destDept}`,
                    date: destDate,
                    department: destDept as any,
                    staff: [updatedItem]
                };
                await addReinforcement(newDest);
            }

            const remainingSourceStaff = getStaffList(parent).filter(s => s.id !== viewingStaff.id);
            if (remainingSourceStaff.length === 0) {
                await deleteReinforcement(parent.id);
            } else {
                const updatedSource: Reinforcement = { ...parent, staff: remainingSourceStaff };
                if ((updatedSource as any).names) delete (updatedSource as any).names;
                await updateReinforcement(updatedSource);
            }

            setViewingDept(destDept);
            setViewingDate(destDate);
            setViewingStaff(updatedItem);
            setIsEditingMainContact(false);
            toast.success(deptChanged ? `Renfort déplacé vers ${destDept} !` : 'Dates mises à jour !');
            return;
        }

        await persistStaffUpdate(baseUpdated, 'Fiche mise à jour !', viewingDate || undefined, viewingDept || undefined);
        setIsEditingMainContact(false);
    };

    const handleAddTeamMember = async () => {
        if (!viewingStaff || (!memberForm.role.trim() && !memberForm.name.trim())) return;
        const currentSlots = getEffectiveSlots(viewingStaff, viewingDept);
        const newMember: ReinforcementMember = sanitizeMember({
            id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: memberForm.name.trim(),
            role: memberForm.role.trim() || `${currentSlots.length + 1}ème poste`,
            phone: memberForm.phone.trim(),
            email: memberForm.email.trim()
        });
        const updatedMembers = [...currentSlots.map(sanitizeMember), newMember];
        await persistStaffUpdate(
            { ...viewingStaff, members: updatedMembers, slotsInitialized: true },
            `Poste « ${newMember.role || newMember.name} » ajouté !`
        );
        setMemberForm({ name: '', role: '', phone: '', email: '' });
        setIsAddingMember(false);
    };

    const handleSaveEditedSlot = async () => {
        if (!viewingStaff || !editingMemberId) return;
        const currentSlots = getEffectiveSlots(viewingStaff, viewingDept);
        const updatedMembers = currentSlots.map(m =>
            m.id === editingMemberId
                ? sanitizeMember({
                    id: m.id,
                    name: editMemberForm.name,
                    role: editMemberForm.role || m.role || '',
                    phone: editMemberForm.phone,
                    email: editMemberForm.email
                })
                : sanitizeMember(m)
        );
        await persistStaffUpdate(
            { ...viewingStaff, members: updatedMembers, slotsInitialized: true },
            'Poste mis à jour !'
        );
        setEditingMemberId(null);
    };

    const handleRemovePosteSlot = async (
        staffItem: ReinforcementDetail,
        dept: string,
        slotId: string,
        dateStr?: string
    ) => {
        const currentSlots = getEffectiveSlots(staffItem, dept);
        const target = currentSlots.find(m => m.id === slotId);
        if (!target) return;

        const hasFilledInfo = Boolean((target.name || '').trim() || (target.phone || '').trim() || (target.email || '').trim());
        if (hasFilledInfo && !window.confirm(`Supprimer le poste « ${target.role || target.name} » (${target.name}) ?`)) {
            return;
        }

        const updatedMembers = currentSlots
            .filter(m => m.id !== slotId)
            .map(sanitizeMember);

        await persistStaffUpdate(
            { ...staffItem, members: updatedMembers, slotsInitialized: true },
            `Poste « ${target.role || target.name || 'poste'} » supprimé.`,
            dateStr,
            dept
        );
        if (editingMemberId === slotId) {
            setEditingMemberId(null);
        }
    };

    const handleResetDefaultSlots = async (staffItem: ReinforcementDetail, dept: string, dateStr?: string) => {
        const defaults = createDefaultSlots(staffItem.id, dept).map(sanitizeMember);
        await persistStaffUpdate(
            { ...staffItem, members: defaults, slotsInitialized: true },
            'Cases 1er / 2nd / 3ème réinitialisées.',
            dateStr,
            dept
        );
    };

    // Inline poste boxes grid rendered directly inside each renfort card in the Overview
    const renderPosteSlotsGrid = (
        s: ReinforcementDetail,
        dateStr: string,
        dept: string,
        variant: 'amber' | 'indigo' | 'red'
    ) => {
        const slots = getEffectiveSlots(s, dept);
        const boxStyles =
            variant === 'amber'
                ? 'bg-amber-950/40 border-amber-700/40 hover:border-amber-500/70'
                : variant === 'red'
                    ? 'bg-red-950/40 border-red-700/40 hover:border-red-500/70'
                    : 'bg-cinema-900/75 border-slate-600/70 hover:border-indigo-400/70';
        const roleBadgeStyles =
            variant === 'amber'
                ? 'text-amber-300'
                : variant === 'red'
                    ? 'text-red-300'
                    : 'text-indigo-300';

        return (
            <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-2 min-w-0 w-full" onClick={e => e.stopPropagation()}>
                {slots.length > 0 ? (
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2 w-full min-w-0">
                        {slots.map(slot => {
                            const isFilled = Boolean((slot.name || '').trim());
                            return (
                                <div
                                    key={slot.id}
                                    onClick={() => openViewingModal(s, dept, { editSlot: slot })}
                                    className={`${boxStyles} rounded-lg border px-2.5 py-2 transition-colors cursor-pointer flex items-start justify-between gap-1.5 min-w-0`}
                                    title={isFilled ? `Cliquer pour modifier ${slot.role || 'ce poste'}` : `Cliquer pour renseigner ${slot.role || 'ce poste'}`}
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className={`text-[11px] font-bold uppercase tracking-wide truncate ${roleBadgeStyles}`}>
                                            {slot.role || 'Poste'}
                                        </div>
                                        {isFilled ? (
                                            <>
                                                <div className="text-xs font-semibold text-white truncate mt-0.5">{slot.name}</div>
                                                {slot.phone && (
                                                    <div className="text-[11px] text-slate-400 truncate">{slot.phone}</div>
                                                )}
                                            </>
                                        ) : (
                                            <div className="text-[11px] text-slate-400 italic mt-0.5 truncate">
                                                À pourvoir
                                            </div>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleRemovePosteSlot(s, dept, slot.id, dateStr);
                                        }}
                                        className="p-1 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors shrink-0"
                                        title={`Supprimer le poste ${slot.role || ''} si pas besoin`}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 italic">
                        <span>Aucun poste détaillé sur ce renfort.</span>
                        <button
                            type="button"
                            onClick={() => handleResetDefaultSlots(s, dept, dateStr)}
                            className="text-indigo-300 hover:text-indigo-200 not-italic font-medium underline"
                        >
                            Remettre 1er / 2nd / 3ème
                        </button>
                    </div>
                )}

                <div className="flex items-center justify-end">
                    <button
                        type="button"
                        onClick={() => openViewingModal(s, dept, { startAddingPoste: true })}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded transition-colors"
                    >
                        <Plus className="h-3 w-3" />
                        Ajouter un poste
                    </button>
                </div>
            </div>
        );
    };

    const renderStaffDetailsModal = () => {
        if (!viewingStaff) return null;
        const slots = getEffectiveSlots(viewingStaff, viewingDept);
        const filledCount = slots.filter(m => Boolean((m.name || '').trim())).length;
        return (
            <div
                className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                onClick={closeViewingModal}
            >
                <div
                    className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 animate-in fade-in zoom-in-95"
                    onClick={e => e.stopPropagation()}
                >
                    <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-xl font-bold text-white truncate">{viewingStaff.name}</h3>
                                {renderValidationBadge(viewingStaff, viewingDate || undefined, viewingDept || undefined, true)}
                                {viewingDate && renderDateRangePill(viewingDate, viewingStaff.endDate)}
                            </div>
                            <p className="text-sm text-slate-400">
                                {slots.length > 0
                                    ? `${slots.length} poste${slots.length > 1 ? 's' : ''} prévu${slots.length > 1 ? 's' : ''} · ${filledCount} renseigné${filledCount > 1 ? 's' : ''}`
                                    : 'Détails du renfort'}
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                onClick={() => {
                                    setEditMainForm({
                                        name: viewingStaff.name || '',
                                        role: viewingStaff.role || '',
                                        phone: viewingStaff.phone || '',
                                        email: viewingStaff.email || '',
                                        department: viewingDept || '',
                                        date: viewingDate || '',
                                        endDate: viewingStaff.endDate || ''
                                    });
                                    setIsEditingMainContact(v => !v);
                                }}
                                className="p-1.5 text-slate-400 hover:text-white hover:bg-cinema-700 rounded-lg transition-colors"
                                title="Modifier la fiche principale"
                            >
                                <Edit2 className="h-4 w-4" />
                            </button>
                            <button onClick={closeViewingModal} className="p-1.5 text-slate-400 hover:text-white">
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                    </div>

                    {isEditingMainContact ? (
                        <div className="p-4 bg-cinema-900 rounded-lg border border-indigo-500/40 space-y-3">
                            <div className="text-xs font-bold text-indigo-300 uppercase">Modifier le renfort / contact principal</div>
                            {user?.department === 'PRODUCTION' && (
                                <div className="space-y-1">
                                    <label className="text-[11px] font-medium text-slate-400">Département</label>
                                    <select
                                        value={editMainForm.department || viewingDept}
                                        onChange={e => setEditMainForm({ ...editMainForm, department: e.target.value })}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                                    >
                                        {allDepartmentOptions.map(deptOpt => (
                                            <option key={deptOpt} value={deptOpt}>{deptOpt}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="text-[11px] font-medium text-slate-400">Du (date début)</label>
                                    <input
                                        type="date"
                                        value={editMainForm.date}
                                        onChange={e => {
                                            const nextStart = e.target.value;
                                            setEditMainForm(prev => ({
                                                ...prev,
                                                date: nextStart,
                                                endDate: prev.endDate && prev.endDate < nextStart ? '' : prev.endDate
                                            }));
                                        }}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[11px] font-medium text-slate-400">Au (optionnel)</label>
                                        {editMainForm.endDate && (
                                            <button
                                                type="button"
                                                onClick={() => setEditMainForm(prev => ({ ...prev, endDate: '' }))}
                                                className="text-[10px] text-slate-400 hover:text-white underline"
                                            >
                                                1 seul jour
                                            </button>
                                        )}
                                    </div>
                                    <input
                                        type="date"
                                        min={editMainForm.date || undefined}
                                        value={editMainForm.endDate}
                                        onChange={e => setEditMainForm({ ...editMainForm, endDate: e.target.value })}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                    />
                                </div>
                            </div>
                            <div className="relative">
                                <input
                                    type="text"
                                    placeholder="Nom / Intitulé"
                                    value={editMainForm.name}
                                    onFocus={() => setActiveBibleField('edit-main')}
                                    onBlur={() => setActiveBibleField(prev => prev === 'edit-main' ? null : prev)}
                                    onChange={e => {
                                        setEditMainForm({ ...editMainForm, name: e.target.value });
                                        setActiveBibleField('edit-main');
                                    }}
                                    className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white"
                                />
                                {renderBibleDropdown('edit-main', editMainForm.name, viewingDept, (contact) => {
                                    setEditMainForm(prev => ({
                                        ...prev,
                                        name: contact.fullName,
                                        role: prev.role || contact.role,
                                        phone: contact.phone || prev.phone,
                                        email: contact.email || prev.email
                                    }));
                                }, 'full', editMainForm.role)}
                            </div>
                            <input
                                type="text"
                                placeholder="Poste / Description"
                                value={editMainForm.role}
                                onChange={e => setEditMainForm({ ...editMainForm, role: e.target.value })}
                                className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                    type="tel"
                                    placeholder="Téléphone"
                                    value={editMainForm.phone}
                                    onChange={e => setEditMainForm({ ...editMainForm, phone: e.target.value })}
                                    className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white"
                                />
                                <input
                                    type="email"
                                    placeholder="Email"
                                    value={editMainForm.email}
                                    onChange={e => setEditMainForm({ ...editMainForm, email: e.target.value })}
                                    className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    onClick={() => setIsEditingMainContact(false)}
                                    className="px-3 py-1.5 bg-cinema-700 hover:bg-cinema-600 text-slate-200 rounded-lg text-xs font-medium"
                                >
                                    Annuler
                                </button>
                                <button
                                    onClick={handleSaveMainContact}
                                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1"
                                >
                                    <Check className="h-3.5 w-3.5" /> Enregistrer
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {viewingStaff.role && (
                                <div className="p-3 bg-indigo-500/10 rounded-lg border border-indigo-500/20 text-indigo-300 font-medium text-center text-sm">
                                    {viewingStaff.role}
                                </div>
                            )}

                            {(viewingStaff.phone || viewingStaff.email) && (
                                <div className="p-3.5 bg-cinema-900 rounded-lg border border-cinema-700 space-y-2.5">
                                    {viewingStaff.phone && (
                                        <a href={`tel:${viewingStaff.phone}`} className="flex items-center gap-3 text-slate-200 hover:text-indigo-400 transition-colors text-sm">
                                            <div className="p-1.5 bg-cinema-800 rounded-full text-indigo-400">
                                                <Phone className="h-3.5 w-3.5" />
                                            </div>
                                            <span className="font-medium">{viewingStaff.phone}</span>
                                        </a>
                                    )}
                                    {viewingStaff.email && (
                                        <a href={`mailto:${viewingStaff.email}`} className="flex items-center gap-3 text-slate-200 hover:text-indigo-400 transition-colors text-sm">
                                            <div className="p-1.5 bg-cinema-800 rounded-full text-indigo-400">
                                                <Mail className="h-3.5 w-3.5" />
                                            </div>
                                            <span className="font-medium truncate">{viewingStaff.email}</span>
                                        </a>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* POSTE SLOTS (1er, 2nd, 3ème...) WITH DELETE BUTTON */}
                    <div className="space-y-3 pt-2 border-t border-cinema-700">
                        <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                                <Users className="h-4 w-4 text-indigo-400" />
                                Postes &amp; Équipe ({slots.length})
                            </h4>
                            <button
                                onClick={() => {
                                    setEditingMemberId(null);
                                    setIsAddingMember(v => !v);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-colors"
                            >
                                <UserPlus className="h-3.5 w-3.5" />
                                Ajouter un poste
                            </button>
                        </div>

                        {isAddingMember && (
                            <div className="p-3.5 bg-cinema-900 rounded-lg border border-emerald-500/40 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <input
                                        autoFocus
                                        type="text"
                                        placeholder="Poste * (ex: Cadreur, DIT, 1er AC...)"
                                        value={memberForm.role}
                                        onChange={e => setMemberForm({ ...memberForm, role: e.target.value })}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                    />
                                    <div className="relative">
                                        <input
                                            type="text"
                                            placeholder="Nom et Prénom (optionnel)"
                                            value={memberForm.name}
                                            onFocus={() => setActiveBibleField('add-member')}
                                            onBlur={() => setActiveBibleField(prev => prev === 'add-member' ? null : prev)}
                                            onChange={e => {
                                                setMemberForm({ ...memberForm, name: e.target.value });
                                                setActiveBibleField('add-member');
                                            }}
                                            className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                        />
                                        {renderBibleDropdown('add-member', memberForm.name, viewingDept, (contact) => {
                                            setMemberForm(prev => ({
                                                ...prev,
                                                name: contact.fullName,
                                                role: prev.role || contact.role,
                                                phone: contact.phone || prev.phone,
                                                email: contact.email || prev.email
                                            }));
                                        }, 'right', memberForm.role)}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <input
                                        type="tel"
                                        placeholder="Téléphone"
                                        value={memberForm.phone}
                                        onChange={e => setMemberForm({ ...memberForm, phone: e.target.value })}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                    />
                                    <input
                                        type="email"
                                        placeholder="Email"
                                        value={memberForm.email}
                                        onChange={e => setMemberForm({ ...memberForm, email: e.target.value })}
                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                    />
                                </div>
                                <div className="flex justify-end gap-2">
                                    <button
                                        onClick={() => setIsAddingMember(false)}
                                        className="px-3 py-1 bg-cinema-700 hover:bg-cinema-600 text-slate-200 rounded-lg text-xs"
                                    >
                                        Annuler
                                    </button>
                                    <button
                                        onClick={handleAddTeamMember}
                                        disabled={!memberForm.role.trim() && !memberForm.name.trim()}
                                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold flex items-center gap-1"
                                    >
                                        <Plus className="h-3.5 w-3.5" /> Ajouter
                                    </button>
                                </div>
                            </div>
                        )}

                        {slots.length > 0 ? (
                            <div className="space-y-2.5">
                                {slots.map(m => {
                                    const isEditingSlot = editingMemberId === m.id;
                                    const isFilled = Boolean((m.name || '').trim());

                                    if (isEditingSlot) {
                                        return (
                                            <div key={m.id} className="p-3.5 bg-cinema-900 rounded-lg border border-indigo-500/50 space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                                                        Modifier le poste
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemovePosteSlot(viewingStaff, viewingDept, m.id)}
                                                        className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300"
                                                        title="Supprimer ce poste"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" /> Supprimer
                                                    </button>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <input
                                                        type="text"
                                                        placeholder="Poste (ex: 1er AC, 2nd AC...)"
                                                        value={editMemberForm.role}
                                                        onChange={e => setEditMemberForm({ ...editMemberForm, role: e.target.value })}
                                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                                    />
                                                    <div className="relative">
                                                        <input
                                                            autoFocus
                                                            type="text"
                                                            placeholder="Nom et Prénom (ou chercher dans La Bible)"
                                                            value={editMemberForm.name}
                                                            onFocus={() => setActiveBibleField(`edit-slot-${m.id}`)}
                                                            onBlur={() => setActiveBibleField(prev => prev === `edit-slot-${m.id}` ? null : prev)}
                                                            onChange={e => {
                                                                setEditMemberForm({ ...editMemberForm, name: e.target.value });
                                                                setActiveBibleField(`edit-slot-${m.id}`);
                                                            }}
                                                            onKeyDown={e => {
                                                                if (e.key === 'Escape') setActiveBibleField(null);
                                                                if (e.key === 'Enter') handleSaveEditedSlot();
                                                            }}
                                                            className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                                        />
                                                        {renderBibleDropdown(`edit-slot-${m.id}`, editMemberForm.name, viewingDept, (contact) => {
                                                            setEditMemberForm(prev => ({
                                                                ...prev,
                                                                name: contact.fullName,
                                                                role: prev.role || contact.role,
                                                                phone: contact.phone || prev.phone,
                                                                email: contact.email || prev.email
                                                            }));
                                                        }, 'right', editMemberForm.role)}
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <input
                                                        type="tel"
                                                        placeholder="Téléphone"
                                                        value={editMemberForm.phone}
                                                        onChange={e => setEditMemberForm({ ...editMemberForm, phone: e.target.value })}
                                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                                    />
                                                    <input
                                                        type="email"
                                                        placeholder="Email"
                                                        value={editMemberForm.email}
                                                        onChange={e => setEditMemberForm({ ...editMemberForm, email: e.target.value })}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') handleSaveEditedSlot();
                                                        }}
                                                        className="w-full bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-1.5 text-sm text-white"
                                                    />
                                                </div>
                                                <div className="flex justify-end gap-2">
                                                    <button
                                                        onClick={() => setEditingMemberId(null)}
                                                        className="px-3 py-1 bg-cinema-700 hover:bg-cinema-600 text-slate-200 rounded-lg text-xs"
                                                    >
                                                        Annuler
                                                    </button>
                                                    <button
                                                        onClick={handleSaveEditedSlot}
                                                        className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1"
                                                    >
                                                        <Check className="h-3.5 w-3.5" /> Enregistrer
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    }

                                    return (
                                        <div
                                            key={m.id}
                                            className="p-3 rounded-lg border border-cinema-700 bg-cinema-900 hover:border-indigo-500/40 transition-colors flex items-start justify-between gap-3"
                                        >
                                            <div
                                                className="min-w-0 flex-1 cursor-pointer"
                                                onClick={() => {
                                                    setIsAddingMember(false);
                                                    setEditingMemberId(m.id);
                                                    setEditMemberForm({
                                                        name: m.name || '',
                                                        role: m.role || '',
                                                        phone: m.phone || '',
                                                        email: m.email || ''
                                                    });
                                                }}
                                            >
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                                        {m.role || 'Poste'}
                                                    </span>
                                                    {isFilled ? (
                                                        <span className="font-bold text-sm text-white">{m.name}</span>
                                                    ) : (
                                                        <span className="text-xs text-slate-400 italic">À pourvoir — cliquer pour renseigner</span>
                                                    )}
                                                </div>
                                                {(m.phone || m.email) && (
                                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                                        {m.phone && (
                                                            <a
                                                                href={`tel:${m.phone}`}
                                                                onClick={e => e.stopPropagation()}
                                                                className="flex items-center gap-1.5 text-slate-200 hover:text-indigo-400"
                                                            >
                                                                <Phone className="h-3 w-3 text-indigo-400 flex-shrink-0" />
                                                                <span>{m.phone}</span>
                                                            </a>
                                                        )}
                                                        {m.email && (
                                                            <a
                                                                href={`mailto:${m.email}`}
                                                                onClick={e => e.stopPropagation()}
                                                                className="flex items-center gap-1.5 text-slate-300 hover:text-indigo-400 truncate max-w-[220px]"
                                                            >
                                                                <Mail className="h-3 w-3 text-indigo-400 flex-shrink-0" />
                                                                <span className="truncate">{m.email}</span>
                                                            </a>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setIsAddingMember(false);
                                                        setEditingMemberId(m.id);
                                                        setEditMemberForm({
                                                            name: m.name || '',
                                                            role: m.role || '',
                                                            phone: m.phone || '',
                                                            email: m.email || ''
                                                        });
                                                    }}
                                                    className="p-1.5 text-slate-400 hover:text-white hover:bg-cinema-800 rounded transition-colors"
                                                    title="Renseigner / modifier ce poste"
                                                >
                                                    <Edit2 className="h-3.5 w-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemovePosteSlot(viewingStaff, viewingDept, m.id)}
                                                    className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                                    title="Supprimer ce poste si pas besoin"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            !isAddingMember && (
                                <div className="p-3 bg-cinema-900/60 rounded-lg border border-cinema-700 flex items-center justify-between gap-2">
                                    <p className="text-xs text-slate-400 italic">
                                        Aucun poste sur cette demande.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => handleResetDefaultSlots(viewingStaff, viewingDept)}
                                        className="text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline shrink-0"
                                    >
                                        Remettre 1er / 2nd / 3ème
                                    </button>
                                </div>
                            )
                        )}
                    </div>

                    <button
                        onClick={closeViewingModal}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg transition-colors"
                    >
                        Fermer
                    </button>
                </div>
            </div>
        );
    };

    // --- RENDER ---

    // 1. PRODUCTION VIEW (Hierarchical)
    if (user?.department === 'PRODUCTION' && currentDept === 'PRODUCTION' && viewMode === 'OVERVIEW') {
        const sortedWeeks = Object.entries(groupedByWeek).sort(
            (a, b) => a[1].start.getTime() - b[1].start.getTime()
        ); // Chronological order (e.g. Semaine -4 first)

        return (
            <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-8">
                <div className="flex flex-col md:flex-row md:items-center gap-4 bg-cinema-800 p-6 rounded-xl border border-cinema-700">
                    <div className="p-3 bg-indigo-500/20 rounded-xl text-indigo-400">
                        <Users className="h-8 w-8" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white">Renforts Global</h2>
                        <p className="text-slate-400">Vue d'overview par Semaine et Département</p>
                    </div>

                    <div className="w-full md:w-auto md:ml-auto mt-4 md:mt-0 flex flex-wrap gap-2.5 sm:gap-3">
                        <button
                            onClick={downloadReinforcementsCSV}
                            className="bg-cinema-900 border border-cinema-700 hover:bg-cinema-700 text-eco-400 font-bold px-3.5 py-2 rounded-lg transition-colors flex items-center justify-center gap-2"
                            title="Export CSV"
                        >
                            <Download className="h-4 w-4" />
                            <span className="hidden md:inline">Export CSV</span>
                        </button>
                        <button
                            onClick={() => setViewMode('VALIDATION')}
                            className="relative bg-cinema-900 border border-cinema-700 hover:bg-cinema-700 text-orange-400 font-bold px-3.5 py-2 rounded-lg transition-colors flex items-center justify-center gap-2"
                            title="À Valider"
                        >
                            <ShieldCheck className="h-4 w-4" />
                            <span className="hidden md:inline">À Valider</span>
                            <AlertBadge
                                count={pendingValidationCount}
                                size="sm"
                                className="absolute -top-1.5 -right-1.5 ring-2 ring-cinema-800"
                            />
                        </button>
                        <button
                            onClick={() => {
                                setCalendarDeptFilter('ALL');
                                setViewMode('MY_TEAM');
                            }}
                            className="flex-1 sm:flex-none bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 px-4 py-2 rounded-lg font-semibold transition-colors flex items-center justify-center gap-2"
                        >
                            <Calendar className="h-4 w-4 shrink-0" />
                            <span>Vue Calendrier</span>
                        </button>
                        <button
                            onClick={() => {
                                setCalendarDeptFilter('MY_DEPT');
                                setViewMode('MY_TEAM');
                            }}
                            className="flex-1 sm:flex-none bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                        >
                            <UserPlus className="h-4 w-4 shrink-0" />
                            <span>Gérer mes Renforts</span>
                        </button>
                    </div>
                </div>

                <div className="bg-cinema-800/50 rounded-xl border border-cinema-700 overflow-hidden">
                    {/* Level 1: Weeks */}
                    {sortedWeeks.length === 0 ? (
                        <div className="p-8 text-center text-slate-500">Aucun renfort prévu.</div>
                    ) : (
                        <div className="divide-y divide-cinema-700">
                            {sortedWeeks.map(([weekKey, weekData]) => (
                                <div key={weekKey} className="bg-cinema-800">
                                    <button
                                        onClick={() => setProdSelectedWeek(prodSelectedWeek === weekKey ? null : weekKey)}
                                        className="w-full flex items-center justify-between gap-3 p-4 hover:bg-cinema-700/50 transition-colors text-left"
                                    >
                                        <div className="flex items-center gap-3 min-w-0 flex-1 flex-wrap">
                                            <div className="flex items-center gap-3 shrink-0">
                                                {prodSelectedWeek === weekKey ? <ChevronDown className="h-5 w-5 text-indigo-400" /> : <ChevronRight className="h-5 w-5 text-slate-500" />}
                                                <span className="text-lg font-semibold text-white">{weekData.label}</span>
                                            </div>
                                            {weekData.reasons.length > 0 && (
                                                <div className="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
                                                    {weekData.reasons.slice(0, 3).map((reason, idx) => (
                                                        <span
                                                            key={idx}
                                                            title={reason.range ? `${reason.text} (${reason.range})` : reason.text}
                                                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-cinema-900/80 text-indigo-200 border border-indigo-500/30 max-w-full sm:max-w-[420px] min-w-0"
                                                        >
                                                            <span className="truncate">{reason.text}</span>
                                                            {reason.range && (
                                                                <span className="shrink-0 text-[11px] font-semibold text-sky-300 bg-sky-500/15 px-1.5 py-0.2 rounded border border-sky-500/30">
                                                                    {reason.range}
                                                                </span>
                                                            )}
                                                        </span>
                                                    ))}
                                                    {weekData.reasons.length > 3 && (
                                                        <span
                                                            title={weekData.reasons.slice(3).map(r => r.range ? `${r.text} (${r.range})` : r.text).join(' • ')}
                                                            className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-cinema-900 text-slate-400 border border-cinema-700"
                                                        >
                                                            +{weekData.reasons.length - 3}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <AlertBadge
                                                count={weekData.pendingCount}
                                                size="sm"
                                                title={`${weekData.pendingCount} demande(s) à valider cette semaine`}
                                            />
                                            <div className="bg-indigo-500/20 text-indigo-300 px-3 py-1 rounded-full text-sm font-bold">
                                                {weekData.count} Renfort{weekData.count > 1 ? 's' : ''}
                                            </div>
                                        </div>
                                    </button>

                                    {/* Level 2: Days (Expanded) */}
                                    {prodSelectedWeek === weekKey && (
                                        <div className="bg-cinema-900/30 border-t border-cinema-700 pl-2 sm:pl-4 md:pl-6 pr-2 sm:pr-3 overflow-hidden">
                                            {(() => {
                                                const daysList = [];
                                                for (let i = 0; i < 7; i++) {
                                                    const d = new Date(weekData.start);
                                                    d.setDate(d.getDate() + i);
                                                    daysList.push(d);
                                                }
                                                return daysList.map(dateObj => {
                                                    const dateStr = toLocalDateStr(dateObj);
                                                    // Count for this day
                                                    const dayReinforcements = (project.reinforcements || []).filter(r => r.date === dateStr);
                                                    if (dayReinforcements.length === 0) return null; // Or show empty? "on voit les jours avec nom dept". Let's show existing days or all? "quand on clique sur une semaine on voit les jours".
                                                    // Let's show Mon-Sun of that week.

                                                    const isExpanded = prodExpandedDays.includes(dateStr);
                                                    const dayCount = dayReinforcements.reduce((acc, r) => acc + getStaffList(r).length, 0);
                                                    const dayPendingCount = dayReinforcements.reduce((acc, r) => acc + getStaffList(r).filter(s => s.validationStatus === 'PENDING').length, 0);
                                                    const dayReasons: { text: string; range?: string }[] = [];
                                                    dayReinforcements.forEach(r => {
                                                        getStaffList(r).forEach(s => {
                                                            const baseReason = getRenfortReasonLabel(s);
                                                            const rangeInfo = formatDateRangeInfo(r.date, s.endDate);
                                                            const range = rangeInfo?.shortLabel;
                                                            if (
                                                                baseReason &&
                                                                !dayReasons.some(
                                                                    existing => existing.text.toLowerCase() === baseReason.toLowerCase() && (existing.range || '') === (range || '')
                                                                )
                                                            ) {
                                                                dayReasons.push({ text: baseReason, range });
                                                            }
                                                        });
                                                    });

                                                    return (
                                                        <div key={dateStr} className="border-l border-cinema-700 ml-2 sm:ml-4 my-2 min-w-0">
                                                            <button
                                                                onClick={() => toggleProdDay(dateStr)}
                                                                className="w-full flex items-center gap-3 p-3 hover:bg-white/5 transition-colors rounded-r-lg text-left"
                                                            >
                                                                {isExpanded ? <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" /> : <ChevronRight className="h-4 w-4 text-slate-500 shrink-0" />}
                                                                <div className="flex-1 flex items-center gap-2 flex-wrap min-w-0">
                                                                    <span className="text-slate-200 font-medium capitalize shrink-0">
                                                                        {dateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}
                                                                    </span>
                                                                    {dayReasons.length > 0 && (
                                                                        <div className="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
                                                                            {dayReasons.slice(0, 2).map((reason, idx) => (
                                                                                <span
                                                                                    key={idx}
                                                                                    title={reason.range ? `${reason.text} (${reason.range})` : reason.text}
                                                                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-cinema-800/90 text-slate-300 border border-cinema-700 max-w-full sm:max-w-[340px] min-w-0"
                                                                                >
                                                                                    <span className="truncate">{reason.text}</span>
                                                                                    {reason.range && (
                                                                                        <span className="shrink-0 text-[10px] font-semibold text-sky-300">
                                                                                            {reason.range}
                                                                                        </span>
                                                                                    )}
                                                                                </span>
                                                                            ))}
                                                                            {dayReasons.length > 2 && (
                                                                                <span
                                                                                    title={dayReasons.slice(2).map(r => r.range ? `${r.text} (${r.range})` : r.text).join(' • ')}
                                                                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-cinema-800 text-slate-400 border border-cinema-700"
                                                                                >
                                                                                    +{dayReasons.length - 2}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                <AlertBadge
                                                                    count={dayPendingCount}
                                                                    size="sm"
                                                                    title={`${dayPendingCount} demande(s) à valider ce jour`}
                                                                />
                                                                {dayCount > 0 && (
                                                                    <span className="text-xs text-slate-400 bg-cinema-800 px-2 py-0.5 rounded border border-cinema-700 shrink-0">
                                                                        {dayCount} prévu(s)
                                                                    </span>
                                                                )}
                                                            </button>

                                                            {/* Level 3: Departments */}
                                                            {isExpanded && (
                                                                <div className="pl-2 sm:pl-5 pr-1 sm:pr-3 pb-2 space-y-2 min-w-0">
                                                                    {(() => {
                                                                        // Fix for "Ghost Reinforcements": 
                                                                        // Calculate unique departments present in the data for this day.
                                                                        // This ensures custom departments or 'PRODUCTION' (not in enum) are displayed.
                                                                        const activeDepts = Array.from(new Set(dayReinforcements.map(r => r.department))).sort();

                                                                        return activeDepts.map(dept => {
                                                                            // dept is string here (Department | 'PRODUCTION')
                                                                            const deptItem = dayReinforcements.find(r => r.department === dept);
                                                                            const staff = deptItem ? getStaffList(deptItem) : [];
                                                                            if (staff.length === 0) return null;

                                                                            const deptKey = `${dateStr}_${dept} `;
                                                                            const isDeptExpanded = prodExpandedDepts.includes(deptKey);
                                                                            const deptPendingCount = staff.filter(s => s.validationStatus === 'PENDING').length;

                                                                            return (
                                                                                <div key={dept} className="bg-cinema-800 rounded-lg border border-cinema-700 overflow-hidden min-w-0">
                                                                                    <button
                                                                                        onClick={() => toggleProdDept(deptKey)}
                                                                                        className="w-full flex items-center justify-between p-3 hover:bg-cinema-700/50 transition-colors rounded-lg"
                                                                                    >
                                                                                        <div className="flex items-center gap-2">
                                                                                            <span className="text-sm font-bold text-indigo-300 uppercase">{dept}</span>
                                                                                        </div>
                                                                                        <div className="flex items-center gap-2">
                                                                                            <AlertBadge
                                                                                                count={deptPendingCount}
                                                                                                size="sm"
                                                                                                title={`${deptPendingCount} demande(s) à valider`}
                                                                                            />
                                                                                            <span className="text-xs font-bold text-white">{staff.length}</span>
                                                                                            <Users className="h-3 w-3 text-slate-400" />
                                                                                        </div>
                                                                                    </button>

                                                                                    {/* Level 4: Names (Contacts) - UPDATED: Clickable, High Contrast, Grouped by Phase */}
                                                                                    {isDeptExpanded && (
                                                                                        <div className="px-2.5 sm:px-3 pb-3 pt-0 flex flex-col gap-2 min-w-0">
                                                                                            {(() => {
                                                                                                // Group by linkType
                                                                                                const grouped = {
                                                                                                    PRELIGHT: staff.filter(s => s.linkType === 'PRELIGHT'),
                                                                                                    SHOOTING: staff.filter(s => !s.linkType || s.linkType === 'SHOOTING'),
                                                                                                    DEMONTAGE: staff.filter(s => s.linkType === 'DEMONTAGE')
                                                                                                };

                                                                                                return (
                                                                                                    <>
                                                                                                        {/* PRELIGHT Group */}
                                                                                                        {grouped.PRELIGHT.length > 0 && (
                                                                                                            <div className="space-y-1.5 min-w-0 w-full">
                                                                                                                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 px-2 py-0.5 bg-amber-500/10 rounded inline-block">
                                                                                                                    Prépa
                                                                                                                </div>
                                                                                                                {grouped.PRELIGHT.map(s => (
                                                                                                                    <div
                                                                                                                        key={s.id}
                                                                                                                        onClick={() => openViewingModal(s, dept as string)}
                                                                                                                        className="bg-amber-900/20 border-amber-700/50 px-3 py-2.5 rounded-lg border hover:border-amber-600 hover:bg-amber-900/30 transition-colors cursor-pointer shadow-sm group/card min-w-0 w-full overflow-hidden"
                                                                                                                    >
                                                                                                                        <div className="flex items-start justify-between gap-2 min-w-0">
                                                                                                                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                                                                                                <User className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                                                                                                                                <div className="flex flex-col min-w-0 flex-1">
                                                                                                                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                                                                                                        <span className="font-semibold text-amber-100 break-words">{s.name}</span>
                                                                                                                                        {renderValidationBadge(s, dateStr, dept as string)}
                                                                                                                                        {renderDateRangePill(dateStr, s.endDate)}
                                                                                                                                    </div>
                                                                                                                                    {s.role && <span className="text-xs text-amber-400/70 break-words mt-0.5">{s.role}</span>}
                                                                                                                                </div>
                                                                                                                            </div>
                                                                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); openViewingModal(s, dept as string, { startEditingMain: true }); }}
                                                                                                                                    className="p-1.5 text-amber-300/70 hover:text-white hover:bg-white/10 rounded transition-colors"
                                                                                                                                    title="Modifier cette demande (titre, notes, département)"
                                                                                                                                >
                                                                                                                                    <Edit2 className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); handleRemoveReinforcement(dateStr, dept as string, s.id); }}
                                                                                                                                    className="p-1.5 text-amber-400/60 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                                                                                                                    title="Supprimer toute cette demande de renfort"
                                                                                                                                >
                                                                                                                                    <X className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                            </div>
                                                                                                                        </div>
                                                                                                                        {renderPosteSlotsGrid(s, dateStr, dept as string, 'amber')}
                                                                                                                    </div>
                                                                                                                ))}
                                                                                                            </div>
                                                                                                        )}

                                                                                                        {/* SHOOTING Group */}
                                                                                                        {grouped.SHOOTING.length > 0 && (
                                                                                                            <div className="space-y-1.5 min-w-0 w-full">
                                                                                                                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 px-2 py-0.5 bg-indigo-500/10 rounded inline-block">
                                                                                                                    Renfort
                                                                                                                </div>
                                                                                                                {grouped.SHOOTING.map(s => (
                                                                                                                    <div
                                                                                                                        key={s.id}
                                                                                                                        onClick={() => openViewingModal(s, dept as string)}
                                                                                                                        className="bg-slate-700/90 px-3 py-2.5 rounded-lg border border-slate-600 hover:border-slate-500 hover:bg-slate-700 transition-colors cursor-pointer shadow-sm group/card min-w-0 w-full overflow-hidden"
                                                                                                                    >
                                                                                                                        <div className="flex items-start justify-between gap-2 min-w-0">
                                                                                                                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                                                                                                <User className="h-4 w-4 text-indigo-300 shrink-0 mt-0.5" />
                                                                                                                                <div className="flex flex-col min-w-0 flex-1">
                                                                                                                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                                                                                                        <span className="font-semibold text-white break-words">{s.name}</span>
                                                                                                                                        {renderValidationBadge(s, dateStr, dept as string)}
                                                                                                                                        {renderDateRangePill(dateStr, s.endDate)}
                                                                                                                                    </div>
                                                                                                                                    {s.role && <span className="text-xs text-slate-300/80 break-words mt-0.5">{s.role}</span>}
                                                                                                                                </div>
                                                                                                                            </div>
                                                                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); openViewingModal(s, dept as string, { startEditingMain: true }); }}
                                                                                                                                    className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded transition-colors"
                                                                                                                                    title="Modifier cette demande (titre, notes, département)"
                                                                                                                                >
                                                                                                                                    <Edit2 className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); handleRemoveReinforcement(dateStr, dept as string, s.id); }}
                                                                                                                                    className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                                                                                                                    title="Supprimer toute cette demande de renfort"
                                                                                                                                >
                                                                                                                                    <X className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                            </div>
                                                                                                                        </div>
                                                                                                                        {renderPosteSlotsGrid(s, dateStr, dept as string, 'indigo')}
                                                                                                                    </div>
                                                                                                                ))}
                                                                                                            </div>
                                                                                                        )}

                                                                                                        {/* DEMONTAGE Group */}
                                                                                                        {grouped.DEMONTAGE.length > 0 && (
                                                                                                            <div className="space-y-1.5 min-w-0 w-full">
                                                                                                                <div className="text-[10px] font-bold uppercase tracking-wider text-red-400 px-2 py-0.5 bg-red-500/10 rounded inline-block">
                                                                                                                    Démontage
                                                                                                                </div>
                                                                                                                {grouped.DEMONTAGE.map(s => (
                                                                                                                    <div
                                                                                                                        key={s.id}
                                                                                                                        onClick={() => openViewingModal(s, dept as string)}
                                                                                                                        className="bg-red-900/20 border-red-700/50 px-3 py-2.5 rounded-lg border hover:border-red-600 hover:bg-red-900/30 transition-colors cursor-pointer shadow-sm group/card min-w-0 w-full overflow-hidden"
                                                                                                                    >
                                                                                                                        <div className="flex items-start justify-between gap-2 min-w-0">
                                                                                                                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                                                                                                                <User className="h-4 w-4 text-red-300 shrink-0 mt-0.5" />
                                                                                                                                <div className="flex flex-col min-w-0 flex-1">
                                                                                                                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                                                                                                        <span className="font-semibold text-red-100 break-words">{s.name}</span>
                                                                                                                                        {renderValidationBadge(s, dateStr, dept as string)}
                                                                                                                                        {renderDateRangePill(dateStr, s.endDate)}
                                                                                                                                    </div>
                                                                                                                                    {s.role && <span className="text-xs text-red-400/70 break-words mt-0.5">{s.role}</span>}
                                                                                                                                </div>
                                                                                                                            </div>
                                                                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); openViewingModal(s, dept as string, { startEditingMain: true }); }}
                                                                                                                                    className="p-1.5 text-red-300/70 hover:text-white hover:bg-white/10 rounded transition-colors"
                                                                                                                                    title="Modifier cette demande (titre, notes, département)"
                                                                                                                                >
                                                                                                                                    <Edit2 className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                                <button
                                                                                                                                    type="button"
                                                                                                                                    onClick={(e) => { e.stopPropagation(); handleRemoveReinforcement(dateStr, dept as string, s.id); }}
                                                                                                                                    className="p-1.5 text-red-400/60 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                                                                                                                    title="Supprimer toute cette demande de renfort"
                                                                                                                                >
                                                                                                                                    <X className="h-4 w-4" />
                                                                                                                                </button>
                                                                                                                            </div>
                                                                                                                        </div>
                                                                                                                        {renderPosteSlotsGrid(s, dateStr, dept as string, 'red')}
                                                                                                                    </div>
                                                                                                                ))}
                                                                                                            </div>
                                                                                                        )}
                                                                                                    </>
                                                                                                );
                                                                                            })()}
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                            );
                                                                        });
                                                                    })()}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })
                                            })()}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* RE-USING DETAILS MODAL HERE IF NEEDED, OR ITS GLOBAL */}
                {renderStaffDetailsModal()}
            </div>
        );
    }

    // --- DRAG AND DROP LOGIC ---


    const handleZoneDragOver = (e: React.DragEvent, direction: 'prev' | 'next') => {
        e.preventDefault();
        e.stopPropagation();

        const now = Date.now();
        if (now - navThrottleRef.current > 1000) { // Throttle navigation every 1 second
            shiftCalendarMonth(direction === 'next' ? 1 : -1);
            navThrottleRef.current = now;
        }
    };

    const handleDragStart = (e: React.DragEvent, staff: ReinforcementDetail, dateStr: string, dept: string) => {
        e.dataTransfer.setData('application/json', JSON.stringify({
            staffId: staff.id,
            sourceDate: dateStr,
            sourceDept: dept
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

    const handleDropOnDay = async (e: React.DragEvent, targetDateStr: string) => {
        e.preventDefault();
        setIsDragging(false);

        const dataStr = e.dataTransfer.getData('application/json');
        if (!dataStr) return;

        try {
            const { staffId, sourceDate, sourceDept } = JSON.parse(dataStr);
            if (sourceDate === targetDateStr) return; // No change

            // Logique de déplacement
            // 1. Trouver le renfort source
            const sourceReinforcement = (project.reinforcements || []).find(r => r.date === sourceDate && r.department === sourceDept);
            if (!sourceReinforcement) return;

            // 2. Retirer le staff de la source
            const sourceStaffList = getStaffList(sourceReinforcement);
            const rawStaffToMove = sourceStaffList.find(s => s.id === staffId);
            if (!rawStaffToMove) return;

            // Preserve multi-day duration when moving start date
            let staffToMove = rawStaffToMove;
            if (rawStaffToMove.endDate && rawStaffToMove.endDate > sourceDate) {
                const srcD = parseLocalDate(sourceDate);
                const endD = parseLocalDate(rawStaffToMove.endDate);
                const tgtD = parseLocalDate(targetDateStr);
                const spanDays = Math.round(
                    (Date.UTC(endD.getFullYear(), endD.getMonth(), endD.getDate()) -
                        Date.UTC(srcD.getFullYear(), srcD.getMonth(), srcD.getDate())) /
                        86400000
                );
                const nextEnd = new Date(tgtD);
                nextEnd.setDate(nextEnd.getDate() + spanDays);
                staffToMove = { ...rawStaffToMove, endDate: toLocalDateStr(nextEnd) };
            }

            const newSourceStaffList = sourceStaffList.filter(s => s.id !== staffId);

            // 3. Ajouter à la cible
            // La cible doit être du même département que la source (ou l'utilisateur actuel ?)
            // Ici on garde le même département que la source (logique de replanification au sein du même dept)
            const targetDept = sourceDept;

            const targetReinforcement = (project.reinforcements || []).find(r => r.date === targetDateStr && r.department === targetDept);

            let newReinforcements = [...(project.reinforcements || [])];

            // Atomic Move Logic:
            // 1. Add to Target (Safe first)
            // 2. Remove from Source

            try {
                // Step 1: Add to Target
                let targetPromise;
                if (targetReinforcement) {
                    const currentTargetStaff = getStaffList(targetReinforcement);
                    const updatedTarget = { ...targetReinforcement, staff: [...currentTargetStaff, staffToMove] };
                    if (updatedTarget.names) delete (updatedTarget as any).names;
                    targetPromise = updateReinforcement(updatedTarget);
                } else {
                    const newTarget: Reinforcement = {
                        id: `${targetDateStr}_${targetDept}`,
                        date: targetDateStr,
                        department: targetDept as any,
                        staff: [staffToMove]
                    };
                    targetPromise = addReinforcement(newTarget);
                }
                await targetPromise;

                // Step 2: Remove from Source
                // Only if target succeeded
                if (newSourceStaffList.length === 0) {
                    await deleteReinforcement(sourceReinforcement.id);
                } else {
                    const updatedSource = { ...sourceReinforcement, staff: newSourceStaffList };
                    if (updatedSource.names) delete (updatedSource as any).names;
                    await updateReinforcement(updatedSource);
                }

            } catch (error) {
                console.error("Error moving reinforcement", error);
                alert("Erreur lors du déplacement.");
            }


        } catch (error) {
            console.error("Error regarding drag data parsing", error);
        }
    };


    // 2. VALIDATION VIEW
    if (user?.department === 'PRODUCTION' && viewMode === 'VALIDATION') {
        const pendingItems: { rein: Reinforcement, staff: ReinforcementDetail }[] = [];
        (project.reinforcements || []).forEach(r => {
            getStaffList(r).forEach(s => {
                if (s.validationStatus === 'PENDING') {
                    pendingItems.push({ rein: r, staff: s });
                }
            });
        });

        // Group by Date for clarity
        const groupedPending = pendingItems.reduce((acc, item) => {
            if (!acc[item.rein.date]) acc[item.rein.date] = [];
            acc[item.rein.date].push(item);
            return acc;
        }, {} as Record<string, typeof pendingItems>);

        return (
            <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-8">
                {/* Header with Back button */}
                <div className="flex items-center gap-4 bg-cinema-800 p-6 rounded-xl border border-cinema-700">
                    <button onClick={() => setViewMode('OVERVIEW')} className="p-2 hover:bg-cinema-700 rounded-full transition-colors">
                        <ChevronLeft className="h-6 w-6 text-slate-400" />
                    </button>
                    <div>
                        <h2 className="text-2xl font-bold text-white">À Valider</h2>
                        <p className="text-slate-400">{pendingItems.length} renfort(s) en attente</p>
                    </div>
                </div>

                {/* List */}
                <div className="bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden">
                    {pendingItems.length === 0 ? (
                        <div className="p-12 text-center text-slate-500 flex flex-col items-center">
                            <ShieldCheck className="h-12 w-12 mb-4 opacity-50" />
                            <p className="text-lg">Aucun renfort en attente de validation.</p>
                            <button onClick={() => setViewMode('OVERVIEW')} className="mt-4 text-indigo-400 hover:text-indigo-300 font-medium">Retour à l'overview</button>
                        </div>
                    ) : (
                        <div className="divide-y divide-cinema-700">
                            {Object.entries(groupedPending).sort().map(([dateStr, items]) => (
                                <div key={dateStr} className="p-4">
                                    <div className="flex items-center gap-2 mb-3">
                                        <Calendar className="h-4 w-4 text-slate-400" />
                                        <span className="font-bold text-slate-300">{parseLocalDate(dateStr).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                                    </div>
                                    <div className="space-y-2">
                                        {items.map(({ rein, staff }) => (
                                            <div key={staff.id} className="flex items-center justify-between bg-cinema-900/50 p-3 rounded-lg border border-cinema-700 hover:border-cinema-600 transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="h-10 w-10 bg-slate-800 rounded-full flex items-center justify-center text-slate-400 font-bold">
                                                        {staff.name.charAt(0)}
                                                    </div>
                                                    <div>
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className="font-bold text-white">{staff.name}</span>
                                                            {renderDateRangePill(rein.date, staff.endDate)}
                                                        </div>
                                                        <div className="flex items-center gap-2 text-xs text-slate-400">
                                                            <span className="bg-slate-800 px-1.5 py-0.5 rounded text-indigo-300">{rein.department}</span>
                                                            <span>{staff.role || 'N/A'}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleValidate(rein.date, rein.department as string, staff.id)}
                                                    className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white px-3 py-1.5 rounded-lg text-sm font-bold transition-colors shadow-lg shadow-green-900/20"
                                                >
                                                    <Check className="h-4 w-4" />
                                                    Valider
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // 2. DEPARTMENT VIEW (Monthly Calendar, styled like RetroPlanningCalendar)
    const selectedDayEntries = getDeptEntriesForDate(selectedCalendarDay);
    const selectedDayPdt = pdtByDate[selectedCalendarDay];
    const selectedDayDateObj = parseLocalDate(selectedCalendarDay);

    return (
        <div className="space-y-5 max-w-7xl mx-auto p-4 md:p-6 pb-16">
            {/* Header */}
            <div className="bg-cinema-800 rounded-xl p-5 md:p-6 border border-cinema-700 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 shrink-0">
                        <Users className="h-7 w-7" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white flex flex-wrap items-center gap-2">
                            <span>{effectiveCalendarFilter === 'ALL' ? 'Calendrier des Renforts' : 'Gestion des Renforts'}</span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-cinema-900 border border-cinema-700 text-indigo-300">
                                {effectiveCalendarFilter === 'ALL' ? 'Tous les départements' : activeManageDept}
                            </span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-cinema-900 border border-cinema-700 text-slate-300">
                                {deptRenfortEntries.length} demande{deptRenfortEntries.length > 1 ? 's' : ''}
                            </span>
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-400 mt-1">
                            Clique sur un jour du calendrier pour consulter ou ajouter un renfort ({effectiveCalendarFilter === 'ALL' ? 'vue globale' : activeManageDept})
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {user?.department === 'PRODUCTION' && (
                        <>
                            <button
                                onClick={downloadReinforcementsCSV}
                                className="bg-cinema-900 border border-cinema-700 hover:bg-cinema-700 text-eco-400 font-bold px-3 py-2 rounded-lg text-xs sm:text-sm transition-colors flex items-center gap-1.5"
                                title="Export CSV"
                            >
                                <Download className="h-4 w-4" />
                                <span className="hidden xl:inline">CSV</span>
                            </button>
                            <button
                                onClick={() => setViewMode('VALIDATION')}
                                className="relative bg-cinema-900 border border-cinema-700 hover:bg-cinema-700 text-orange-400 font-bold px-3 py-2 rounded-lg text-xs sm:text-sm transition-colors flex items-center gap-1.5"
                                title="Demandes à valider"
                            >
                                <ShieldCheck className="h-4 w-4" />
                                <span className="hidden sm:inline">À Valider</span>
                                <AlertBadge
                                    count={pendingValidationCount}
                                    size="sm"
                                    className="absolute -top-1.5 -right-1.5 ring-2 ring-cinema-800"
                                />
                            </button>
                            <select
                                value={effectiveCalendarFilter === 'ALL' ? 'ALL' : activeManageDept}
                                onChange={e => {
                                    const val = e.target.value;
                                    if (val === 'ALL') {
                                        setCalendarDeptFilter('ALL');
                                    } else {
                                        setCalendarDeptFilter('MY_DEPT');
                                        setProdManageDept(val);
                                    }
                                }}
                                className="bg-cinema-900 border border-indigo-500/40 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold text-indigo-200 focus:outline-none focus:border-indigo-400"
                                title="Filtrer le calendrier par département (réservé à ton accès Production)"
                            >
                                <option value="ALL">Tous les départements</option>
                                {allDepartmentOptions.map(deptOpt => (
                                    <option key={deptOpt} value={deptOpt}>{deptOpt}</option>
                                ))}
                            </select>
                            <button
                                onClick={() => setViewMode('OVERVIEW')}
                                className="bg-cinema-700 hover:bg-cinema-600 text-white px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
                            >
                                <Users className="h-4 w-4" />
                                Vue Liste
                            </button>
                        </>
                    )}
                    <button
                        onClick={() => openAddRenfortModal(selectedCalendarDay)}
                        className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shadow-lg shadow-indigo-900/30"
                    >
                        <UserPlus className="h-4 w-4" />
                        Ajouter un Renfort
                    </button>
                </div>
            </div>

            {/* Month Controls & Quick Jump Pills (Identical to RetroPlanningCalendar) */}
            <div className="bg-cinema-800 rounded-xl p-3.5 sm:p-4 border border-cinema-700 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 w-full md:w-auto">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                        <button
                            onClick={() => shiftCalendarMonth(-1)}
                            className="p-2 rounded-lg bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors shrink-0"
                            title="Mois précédent"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <h3 className="text-base sm:text-lg font-bold text-white min-w-[130px] sm:min-w-[165px] text-center">
                            {MONTHS_FR[calendarMonth.month]} {calendarMonth.year}
                        </h3>
                        <button
                            onClick={() => shiftCalendarMonth(1)}
                            className="p-2 rounded-lg bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors shrink-0"
                            title="Mois suivant"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                    <button
                        onClick={() => jumpToCalendarDate(todayIso)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white transition-colors shrink-0"
                    >
                        Aujourd'hui
                    </button>
                </div>

                {renfortMonths.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        {renfortMonths.map((rm) => {
                            const isCurrent = rm.year === calendarMonth.year && rm.month === calendarMonth.month;
                            return (
                                <button
                                    key={`${rm.year}-${rm.month}`}
                                    onClick={() => setCalendarMonth({ year: rm.year, month: rm.month })}
                                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                        isCurrent
                                            ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/60'
                                            : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
                                    }`}
                                >
                                    <span>
                                        {MONTHS_SHORT_FR[rm.month]} {String(rm.year).slice(-2)}
                                    </span>
                                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-cinema-800 text-slate-300">
                                        {rm.count}
                                    </span>
                                    {rm.hasPending && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Monthly Calendar Grid (Identical to RetroPlanningCalendar) */}
            <div className="relative bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden shadow-lg">
                {/* Drag-over month navigation zones */}
                {isDragging && (
                    <>
                        <div
                            className="absolute left-0 top-0 bottom-0 w-14 bg-gradient-to-r from-indigo-500/25 to-transparent z-40 flex items-center justify-start pl-1.5"
                            onDragOver={(e) => handleZoneDragOver(e, 'prev')}
                        >
                            <ChevronLeft className="w-7 h-7 text-indigo-300 animate-pulse" />
                        </div>
                        <div
                            className="absolute right-0 top-0 bottom-0 w-14 bg-gradient-to-l from-indigo-500/25 to-transparent z-40 flex items-center justify-end pr-1.5"
                            onDragOver={(e) => handleZoneDragOver(e, 'next')}
                        >
                            <ChevronRight className="w-7 h-7 text-indigo-300 animate-pulse" />
                        </div>
                    </>
                )}

                {/* Weekday Headers */}
                <div className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))] bg-cinema-900/80 border-b border-cinema-700">
                    <div className="py-2.5 text-center text-[10px] font-bold uppercase text-slate-500 border-r border-cinema-700/60">
                        Sem.
                    </div>
                    {WEEKDAYS_FR.map((d, idx) => (
                        <div
                            key={d}
                            className={`py-2.5 text-center text-xs font-bold uppercase tracking-wider ${
                                idx >= 5 ? 'text-slate-500 bg-slate-950/45' : 'text-slate-300'
                            }`}
                        >
                            {d}
                        </div>
                    ))}
                </div>

                {/* Weeks */}
                <div className="divide-y divide-cinema-700/70">
                    {calendarWeeks.map((week, wIdx) => {
                        const weekInfo = getWeekInfo(parseLocalDate(week[0].iso));
                        return (
                            <div
                                key={wIdx}
                                className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))]"
                            >
                                {/* Relative Week Label */}
                                <div className="flex items-start justify-center pt-2 text-[10px] font-mono font-bold text-slate-500 bg-cinema-900/40 border-r border-cinema-700/60">
                                    S{weekInfo.week}
                                </div>

                                {week.map((cell, dayIdx) => {
                                    const cellEntries = getDeptEntriesForDate(cell.iso);
                                    const pdtDay = pdtByDate[cell.iso];
                                    const isToday = cell.iso === todayIso;
                                    const isSelected = cell.iso === selectedCalendarDay;
                                    const isWeekend = dayIdx >= 5;

                                    return (
                                        <div
                                            key={cell.iso}
                                            onClick={() => setSelectedCalendarDay(cell.iso)}
                                            onDragOver={handleDayDragOver}
                                            onDrop={(e) => handleDropOnDay(e, cell.iso)}
                                            className={`group min-h-[76px] sm:min-h-[112px] p-1 sm:p-1.5 border-r border-cinema-700/50 last:border-r-0 transition-colors cursor-pointer flex flex-col gap-1 ${
                                                !cell.inMonth
                                                    ? 'bg-slate-950/60 opacity-45'
                                                    : isWeekend
                                                        ? 'bg-slate-950/45 hover:bg-slate-900/60'
                                                        : 'bg-cinema-800/40 hover:bg-cinema-700/30'
                                            } ${isSelected ? 'ring-1 ring-inset ring-amber-400/70 bg-amber-500/5' : ''}`}
                                        >
                                            {/* Day Number Row */}
                                            <div className="flex items-center justify-between gap-1">
                                                <span
                                                    className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full ${
                                                        isToday
                                                            ? 'bg-amber-500 text-cinema-900'
                                                            : !cell.inMonth
                                                                ? 'text-slate-500'
                                                                : isWeekend
                                                                    ? 'text-slate-400'
                                                                    : 'text-slate-200'
                                                    }`}
                                                >
                                                    {cell.day}
                                                </span>

                                                <div className="flex items-center gap-1">
                                                    {pdtDay?.type === 'SHOOT' && pdtDay.dayNumber && (
                                                        <span
                                                            className="hidden sm:inline-block text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                                            title={`PDT J${pdtDay.dayNumber}${pdtDay.location ? ` · ${pdtDay.location}` : ''}`}
                                                        >
                                                            J{pdtDay.dayNumber}
                                                        </span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSelectedCalendarDay(cell.iso);
                                                            openAddRenfortModal(cell.iso);
                                                        }}
                                                        className="hidden sm:flex opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-indigo-300 hover:bg-cinema-900 transition-opacity"
                                                        title="Ajouter un renfort ce jour"
                                                    >
                                                        <Plus className="h-3 w-3" />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Desktop Renfort Pills */}
                                            <div className="hidden sm:flex flex-col gap-1 overflow-hidden">
                                                {cellEntries.slice(0, 3).map(({ rein, staff, startDate }) => {
                                                    const isStart = startDate === cell.iso;
                                                    const pillColors =
                                                        staff.linkType === 'PRELIGHT'
                                                            ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                                                            : staff.linkType === 'DEMONTAGE'
                                                                ? 'bg-red-500/20 text-red-200 border-red-500/40'
                                                                : 'bg-indigo-500/25 text-indigo-100 border-indigo-400/45';
                                                    const label = getRenfortReasonLabel(staff);
                                                    return (
                                                        <button
                                                            key={staff.id}
                                                            type="button"
                                                            draggable={isStart}
                                                            onDragStart={(e) => handleDragStart(e, staff, rein.date, rein.department as string)}
                                                            onDragEnd={handleDragEndGlobal}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSelectedCalendarDay(cell.iso);
                                                                openViewingModal(staff, rein.department as string);
                                                            }}
                                                            title={`${staff.name}${staff.role ? ` — ${staff.role}` : ''}`}
                                                            className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold border truncate flex items-center gap-1 transition-all hover:brightness-110 ${pillColors}`}
                                                        >
                                                            {staff.validationStatus === 'PENDING' && (
                                                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                                                            )}
                                                            <span className="truncate">
                                                                {isStart ? label : `↳ ${label}`}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                                {cellEntries.length > 3 && (
                                                    <span className="text-[10px] text-indigo-300 font-semibold pl-1">
                                                        +{cellEntries.length - 3} autre{cellEntries.length - 3 > 1 ? 's' : ''}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Mobile Dots */}
                                            <div className="flex sm:hidden flex-wrap gap-1 mt-auto pt-1">
                                                {cellEntries.slice(0, 5).map(({ staff }) => {
                                                    const dotColor =
                                                        staff.linkType === 'PRELIGHT'
                                                            ? 'bg-amber-400'
                                                            : staff.linkType === 'DEMONTAGE'
                                                                ? 'bg-red-400'
                                                                : 'bg-indigo-400';
                                                    return (
                                                        <span
                                                            key={staff.id}
                                                            className={`w-2 h-2 rounded-full ${dotColor}`}
                                                        />
                                                    );
                                                })}
                                                {pdtDay?.type === 'SHOOT' && pdtDay.dayNumber && (
                                                    <span className="text-[8px] leading-none font-bold px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                                        J{pdtDay.dayNumber}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Selected Day Detail Panel (Below Calendar, like RetroPlanningCalendar & Logistics) */}
            <div className="bg-cinema-800 rounded-xl border border-cinema-700 p-4 sm:p-5 space-y-4 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cinema-700">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <Calendar className="h-5 w-5 text-indigo-400 shrink-0" />
                        <h3 className="text-base sm:text-lg font-bold text-white capitalize">
                            {selectedDayDateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                        </h3>
                        {selectedDayPdt?.type === 'SHOOT' && selectedDayPdt.dayNumber && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                J{selectedDayPdt.dayNumber}{selectedDayPdt.location ? ` · ${selectedDayPdt.location}` : ''}
                            </span>
                        )}
                    </div>
                    <button
                        onClick={() => openAddRenfortModal(selectedCalendarDay)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-bold transition-colors"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        Ajouter ce jour
                    </button>
                </div>

                {selectedDayEntries.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                        <p className="text-sm text-slate-400">
                            {effectiveCalendarFilter === 'ALL'
                                ? 'Aucun renfort prévu ce jour.'
                                : <>Aucun renfort prévu pour <strong className="text-slate-200">{activeManageDept}</strong> ce jour.</>}
                        </p>
                        <button
                            onClick={() => openAddRenfortModal(selectedCalendarDay)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline"
                        >
                            <UserPlus className="h-3.5 w-3.5" />
                            Planifier un renfort le {selectedDayDateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col gap-3">
                        {selectedDayEntries.map(({ rein, staff }) => {
                            const variant: 'amber' | 'indigo' | 'red' =
                                staff.linkType === 'PRELIGHT'
                                    ? 'amber'
                                    : staff.linkType === 'DEMONTAGE'
                                        ? 'red'
                                        : 'indigo';
                            const cardClasses =
                                variant === 'amber'
                                    ? 'bg-amber-900/20 border-amber-700/50 hover:border-amber-600'
                                    : variant === 'red'
                                        ? 'bg-red-900/20 border-red-700/50 hover:border-red-600'
                                        : 'bg-slate-700/70 border-slate-600 hover:border-indigo-400/60';
                            const iconColor =
                                variant === 'amber'
                                    ? 'text-amber-300'
                                    : variant === 'red'
                                        ? 'text-red-300'
                                        : 'text-indigo-300';

                            return (
                                <div
                                    key={`${rein.id}_${staff.id}`}
                                    draggable
                                    onDragStart={(e) => handleDragStart(e, staff, rein.date, rein.department as string)}
                                    onDragEnd={handleDragEndGlobal}
                                    onClick={() => openViewingModal(staff, rein.department as string)}
                                    className={`${cardClasses} px-3.5 py-3 rounded-lg border transition-colors cursor-pointer shadow-sm min-w-0 w-full overflow-hidden`}
                                >
                                    <div className="flex items-start justify-between gap-2 min-w-0">
                                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                            <User className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
                                            <div className="flex flex-col min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap min-w-0">
                                                    <span className="font-semibold text-white break-words">{staff.name}</span>
                                                    {effectiveCalendarFilter === 'ALL' && (
                                                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 shrink-0">
                                                            {rein.department}
                                                        </span>
                                                    )}
                                                    {renderValidationBadge(staff, rein.date, rein.department as string)}
                                                    {renderDateRangePill(rein.date, staff.endDate)}
                                                </div>
                                                {staff.role && (
                                                    <span className="text-xs text-slate-300/80 break-words mt-0.5">{staff.role}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openViewingModal(staff, rein.department as string, { startEditingMain: true });
                                                }}
                                                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded transition-colors"
                                                title="Modifier cette demande (dates, titre, notes, département)"
                                            >
                                                <Edit2 className="h-4 w-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleRemoveReinforcement(rein.date, rein.department as string, staff.id);
                                                }}
                                                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                                                title="Supprimer toute cette demande de renfort"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        </div>
                                    </div>
                                    {renderPosteSlotsGrid(staff, rein.date, rein.department as string, variant)}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* DETAILS MODAL FOR STANDARD VIEW */}
            {renderStaffDetailsModal()}

            {/* Modal for Adding Renfort */}
            {addingToDate && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={() => { setAddingToDate(null); setNewName(''); setNewPhone(''); setNewEmail(''); setLinkedLocation(''); }}
                >
                    <div
                        className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-6"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-center">
                            <h3 className="text-xl font-bold text-white">Ajouter un Renfort</h3>
                            <button onClick={() => { setAddingToDate(null); setNewName(''); setNewPhone(''); setNewEmail(''); setLinkedLocation(''); }} className="text-slate-400 hover:text-white">
                                <X className="h-6 w-6" />
                            </button>
                        </div>

                        <div className="bg-indigo-500/10 border border-indigo-500/20 rounded-lg p-3 space-y-2.5">
                            <div className="text-indigo-300 text-sm font-medium flex items-center gap-2">
                                <Calendar className="h-4 w-4 shrink-0" />
                                <span>Du {parseLocalDate(addingToDate).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <label className="text-xs font-medium text-slate-400 shrink-0">Au (optionnel) :</label>
                                <input
                                    type="date"
                                    min={addingToDate}
                                    value={newEndDate}
                                    onChange={e => setNewEndDate(e.target.value)}
                                    className="flex-1 bg-cinema-900 border border-cinema-700 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-indigo-500"
                                />
                                {newEndDate && (
                                    <button
                                        type="button"
                                        onClick={() => setNewEndDate('')}
                                        className="text-xs text-slate-400 hover:text-white px-1"
                                        title="Revenir à 1 seul jour"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {user?.department === 'PRODUCTION' && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                    Département de la demande
                                </label>
                                <select
                                    value={newTargetDept || activeManageDept}
                                    onChange={e => {
                                        const nextDept = e.target.value;
                                        setNewTargetDept(nextDept);
                                        setProdManageDept(nextDept);
                                        const allSlotsEmpty = newPosteSlots.every(
                                            s => !(s.name || '').trim() && !(s.phone || '').trim() && !(s.email || '').trim()
                                        );
                                        if (allSlotsEmpty) {
                                            setNewPosteSlots(createDefaultSlots(`new_${Date.now()}`, nextDept));
                                        }
                                    }}
                                    className="w-full bg-cinema-900 border border-indigo-500/40 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-200 focus:outline-none focus:border-indigo-400"
                                >
                                    {allDepartmentOptions.map(deptOpt => (
                                        <option key={deptOpt} value={deptOpt}>{deptOpt}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* 2 ESSENTIAL FIELDS UP FRONT */}
                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                    1. Nom Complet (ou Équipe) <span className="text-red-400">*</span>
                                </label>
                                <div className="relative">
                                    <User className="h-4 w-4 absolute left-3 top-3 text-indigo-400" />
                                    <input
                                        autoFocus
                                        type="text"
                                        placeholder="Ex: Thomas Dubreuil, Équipe 2nd Unit..."
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-4 py-2.5 pl-10 text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all placeholder:text-slate-600"
                                        value={newName}
                                        onChange={e => setNewName(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' && newName.trim()) handleAddReinforcement(addingToDate);
                                        }}
                                    />
                                    <p className="text-[11px] text-slate-500 mt-1">Séparez par une virgule pour ajouter plusieurs personnes d'un coup.</p>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                    2. Précision / Notes (optionnel)
                                </label>
                                <input
                                    type="text"
                                    placeholder="Ex: Rig 3D Infrarouge, 2nd Unit Bataille..."
                                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all placeholder:text-slate-600"
                                    value={newRole}
                                    onChange={e => setNewRole(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' && newName.trim()) handleAddReinforcement(addingToDate);
                                    }}
                                />
                            </div>

                            {/* 3. POSTE SLOTS (1er, 2nd, 3ème) WITH DELETE BUTTON */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                                        3. Postes demandés ({newPosteSlots.length})
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => setNewPosteSlots(prev => [
                                            ...prev,
                                            {
                                                id: `new_slot_${Date.now()}_${prev.length}`,
                                                role: `${prev.length + 1}ème poste`,
                                                name: '',
                                                phone: '',
                                                email: ''
                                            }
                                        ])}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
                                    >
                                        <Plus className="h-3.5 w-3.5" /> Ajouter un poste
                                    </button>
                                </div>
                                {newPosteSlots.length > 0 ? (
                                    <div className="space-y-2">
                                        {newPosteSlots.map((slot, idx) => (
                                            <div key={slot.id} className="flex items-center gap-2 bg-cinema-900/70 p-2 rounded-lg border border-cinema-700">
                                                <input
                                                    type="text"
                                                    value={slot.role || ''}
                                                    onChange={e => {
                                                        const val = e.target.value;
                                                        setNewPosteSlots(prev => prev.map((item, i) => i === idx ? { ...item, role: val } : item));
                                                    }}
                                                    placeholder="Poste"
                                                    className="w-28 sm:w-32 bg-cinema-800 border border-cinema-700 rounded px-2.5 py-1.5 text-xs font-semibold text-indigo-200 focus:outline-none focus:border-indigo-500"
                                                />
                                                <div className="relative flex-1 min-w-0">
                                                    <input
                                                        type="text"
                                                        value={slot.name || ''}
                                                        onFocus={() => setActiveBibleField(`new-slot-${slot.id}`)}
                                                        onBlur={() => setActiveBibleField(prev => prev === `new-slot-${slot.id}` ? null : prev)}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            setNewPosteSlots(prev => prev.map((item, i) => i === idx ? { ...item, name: val } : item));
                                                            setActiveBibleField(`new-slot-${slot.id}`);
                                                        }}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Escape') setActiveBibleField(null);
                                                        }}
                                                        placeholder="Nom (Bible ou libre)"
                                                        className="w-full bg-cinema-800 border border-cinema-700 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500 placeholder:text-slate-500"
                                                    />
                                                    {renderBibleDropdown(
                                                        `new-slot-${slot.id}`,
                                                        slot.name || '',
                                                        user?.department === 'PRODUCTION' ? (newTargetDept || activeManageDept) : (user?.department as string),
                                                        (contact) => {
                                                            setNewPosteSlots(prev => prev.map((item, i) =>
                                                                i === idx
                                                                    ? {
                                                                        ...item,
                                                                        name: contact.fullName,
                                                                        role: item.role || contact.role,
                                                                        phone: contact.phone || item.phone || '',
                                                                        email: contact.email || item.email || ''
                                                                    }
                                                                    : item
                                                            ));
                                                        },
                                                        'right',
                                                        slot.role
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setNewPosteSlots(prev => prev.filter((_, i) => i !== idx))}
                                                    className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors shrink-0"
                                                    title="Supprimer ce poste si pas besoin"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-500 italic">Aucun poste détaillé sélectionné (tu pourras en ajouter après).</p>
                                )}
                            </div>
                        </div>

                        {/* COLLAPSIBLE ADVANCED OPTIONS (Contact + PDT Sequence / Location / Phases) */}
                        <div className="border border-cinema-700 rounded-xl overflow-hidden bg-cinema-900/30">
                            <button
                                type="button"
                                onClick={() => setShowAdvancedRenfort(v => !v)}
                                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-300 hover:text-white hover:bg-cinema-800/60 transition-colors"
                            >
                                <span>
                                    + Options avancées (Tél, Email, Lier au PDT
                                    {linkedSequenceId ? ` · SEQ ${linkedSequenceId}` : ''}
                                    {linkedLocation ? ` · ${linkedLocation}` : ''})
                                </span>
                                <ChevronDown className={`h-4 w-4 transition-transform ${showAdvancedRenfort ? 'rotate-180 text-indigo-400' : 'text-slate-500'}`} />
                            </button>

                            {showAdvancedRenfort && (
                                <div className="p-3.5 pt-2 border-t border-cinema-700/70 space-y-4 animate-in fade-in slide-in-from-top-1 duration-150">
                                    {/* Contact */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-slate-400">Téléphone</label>
                                            <div className="relative">
                                                <Phone className="h-3.5 w-3.5 absolute left-3 top-3 text-slate-500" />
                                                <input
                                                    type="tel"
                                                    placeholder="06 12..."
                                                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 pl-9 text-sm text-white focus:outline-none focus:border-indigo-500 placeholder:text-slate-600"
                                                    value={newPhone}
                                                    onChange={e => setNewPhone(e.target.value)}
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-slate-400">Email</label>
                                            <div className="relative">
                                                <Mail className="h-3.5 w-3.5 absolute left-3 top-3 text-slate-500" />
                                                <input
                                                    type="email"
                                                    placeholder="contact@..."
                                                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 pl-9 text-sm text-white focus:outline-none focus:border-indigo-500 placeholder:text-slate-600"
                                                    value={newEmail}
                                                    onChange={e => setNewEmail(e.target.value)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' && newName.trim()) handleAddReinforcement(addingToDate);
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Sequence Link */}
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-medium text-slate-400">Lier à une Séquence (PDT)</label>
                                        <select
                                            className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                                            value={linkedSequenceId}
                                            onChange={e => {
                                                const newSeqId = e.target.value;
                                                setLinkedSequenceId(newSeqId);

                                                if (newSeqId && project.pdtSequences) {
                                                    const seq = project.pdtSequences.find(s => s.id === newSeqId);
                                                    if (seq) {
                                                        setAddingToDate(seq.date);
                                                    }
                                                }
                                            }}
                                        >
                                            <option value="">Aucune séquence liée</option>
                                            {(project.pdtSequences || [])
                                                .filter(seq => seq.date === addingToDate)
                                                .sort((a, b) => {
                                                    if (a.date !== b.date) return a.date.localeCompare(b.date);
                                                    return a.id.localeCompare(b.id, undefined, { numeric: true });
                                                })
                                                .map(seq => (
                                                    <option key={seq.id} value={seq.id}>
                                                        {seq.id} - {new Date(seq.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ({seq.decor})
                                                    </option>
                                                ))}
                                        </select>
                                    </div>

                                    {/* Location Link */}
                                    <div className="space-y-3 bg-cinema-900/50 p-3 rounded-lg border border-cinema-700">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-medium text-slate-400">Lier à un Lieu (PDT)</label>
                                            <select
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                                                value={linkedLocation}
                                                onChange={e => {
                                                    setLinkedLocation(e.target.value);
                                                    setLinkedSequenceId('');
                                                }}
                                            >
                                                <option value="">-- Aucun lieu lié --</option>
                                                {(() => {
                                                    const dayLoc = addingToDate && project.pdtDays
                                                        ? project.pdtDays.find(d => d.date === addingToDate)
                                                        : null;
                                                    const dayLocation = dayLoc?.linkedLocation || dayLoc?.location;

                                                    if (dayLocation && dayLocation !== 'OFF' && dayLocation !== 'VACANCES') {
                                                        return <option key={dayLocation} value={dayLocation}>{dayLocation} (prévu ce jour)</option>;
                                                    }

                                                    return Array.from(new Set((project.pdtDays || [])
                                                        .map(d => d.linkedLocation || d.location)
                                                        .filter(l => l && l !== 'OFF' && l !== 'VACANCES')))
                                                        .sort()
                                                        .map(loc => (
                                                            <option key={loc} value={loc}>{loc}</option>
                                                        ));
                                                })()}
                                            </select>

                                            {linkedLocation && (() => {
                                                const allLocDays = (project.pdtDays || []).filter(d =>
                                                    (d.linkedLocation === linkedLocation || d.location === linkedLocation)
                                                );
                                                if (allLocDays.length <= 1) return null;
                                                const sorted = [...allLocDays].sort((a, b) => a.date.localeCompare(b.date));
                                                let hasGap = false;
                                                for (let i = 1; i < sorted.length; i++) {
                                                    const diff = Math.round((new Date(sorted[i].date).getTime() - new Date(sorted[i - 1].date).getTime()) / 86400000);
                                                    if (diff > 3) { hasGap = true; break; }
                                                }
                                                if (!hasGap) return null;
                                                return (
                                                    <div className="flex gap-2 mt-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setLocationScope('week')}
                                                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all ${locationScope === 'week'
                                                                ? 'bg-indigo-600 text-white'
                                                                : 'bg-cinema-900 text-slate-400 border border-cinema-700 hover:text-white'
                                                                }`}
                                                        >
                                                            Cette semaine
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setLocationScope('all')}
                                                            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all ${locationScope === 'all'
                                                                ? 'bg-indigo-600 text-white'
                                                                : 'bg-cinema-900 text-slate-400 border border-cinema-700 hover:text-white'
                                                                }`}
                                                        >
                                                            Tout le tournage
                                                        </button>
                                                    </div>
                                                );
                                            })()}
                                        </div>

                                        {linkedLocation && (
                                            <div className="space-y-2">
                                                <label className="text-xs font-medium text-slate-400">Phase(s) à ajouter</label>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className={`p-2.5 rounded-lg border transition-all ${selectedPhases.PRELIGHT ? 'bg-amber-500/10 border-amber-500' : 'bg-cinema-900 border-cinema-700'}`}>
                                                        <div className="flex items-center gap-2 mb-1.5">
                                                            <input
                                                                type="checkbox"
                                                                id="phase-prelight"
                                                                className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-amber-500"
                                                                checked={selectedPhases.PRELIGHT}
                                                                onChange={e => setSelectedPhases(prev => ({ ...prev, PRELIGHT: e.target.checked }))}
                                                            />
                                                            <label htmlFor="phase-prelight" className="text-xs font-bold text-white cursor-pointer">
                                                                Prépa / Prelight
                                                            </label>
                                                        </div>
                                                        {selectedPhases.PRELIGHT && (
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                className="w-full bg-cinema-800 border border-cinema-600 rounded px-2 py-1 text-white text-xs"
                                                                value={durations.PRELIGHT}
                                                                onChange={e => setDurations(prev => ({ ...prev, PRELIGHT: parseInt(e.target.value) || 1 }))}
                                                            />
                                                        )}
                                                    </div>

                                                    <div className={`p-2.5 rounded-lg border transition-all ${selectedPhases.DEMONTAGE ? 'bg-red-500/10 border-red-500' : 'bg-cinema-900 border-cinema-700'}`}>
                                                        <div className="flex items-center gap-2 mb-1.5">
                                                            <input
                                                                type="checkbox"
                                                                id="phase-demontage"
                                                                className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-red-500"
                                                                checked={selectedPhases.DEMONTAGE}
                                                                onChange={e => setSelectedPhases(prev => ({ ...prev, DEMONTAGE: e.target.checked }))}
                                                            />
                                                            <label htmlFor="phase-demontage" className="text-xs font-bold text-white cursor-pointer">
                                                                Démontage
                                                            </label>
                                                        </div>
                                                        {selectedPhases.DEMONTAGE && (
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                className="w-full bg-cinema-800 border border-cinema-600 rounded px-2 py-1 text-white text-xs"
                                                                value={durations.DEMONTAGE}
                                                                onChange={e => setDurations(prev => ({ ...prev, DEMONTAGE: parseInt(e.target.value) || 1 }))}
                                                            />
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="flex gap-3 justify-end pt-2">
                            <button
                                onClick={() => { setAddingToDate(null); setNewName(''); setNewPhone(''); setNewEmail(''); setNewRole(''); setLinkedLocation(''); }}
                                className="px-4 py-2 text-slate-400 hover:text-white transition-colors font-medium"
                            >
                                Annuler
                            </button>
                            <button
                                onClick={() => handleAddReinforcement(addingToDate)}
                                disabled={!newName.trim()}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-lg font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/20"
                            >
                                Valider le Renfort
                            </button>
                            <button
                                onClick={() => handleAddReinforcement(addingToDate, true)}
                                disabled={!newName.trim()}
                                className="bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/50 px-4 py-2 rounded-lg font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                title="Sauvegarder et garder le formulaire ouvert pour ajouter une autre personne"
                            >
                                <Plus className="h-4 w-4" />
                                <span>Ajouter (+)</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

