import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  LayoutGrid,
  List,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  MapPin,
  X,
  Trash2,
  Edit2,
  CalendarPlus,
  Truck,
  Clapperboard,
  Check,
  Search,
  Users,
  Upload,
  Loader2,
  Camera,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useProject } from '../context/ProjectContext';
import { useLogistics } from '../context/LogisticsContext';
import {
  Department,
  LogisticsRequest,
  RetroPlanningCategory,
  RetroPlanningEvent,
  RetroPlanningStatus,
} from '../types';
import { getLogisticsTypeLabel } from '../utils/calendarExport';
import {
  ASTERIX_RETRO_PLANNING_V1,
  ASTERIX_RETRO_PLANNING_VERSION,
} from '../constants/asterixRetroPlanning';
import { analyzeRetroPlanningPDF } from '../services/aiService';

const CATEGORY_META: Record<
  RetroPlanningCategory,
  { label: string; colorHex: string; bg: string; border: string; text: string; dot: string; pill: string }
> = {
  URGENT: {
    label: 'Urgent / Devis',
    colorHex: '#ef4444',
    bg: 'bg-red-500/15',
    border: 'border-red-500/40',
    text: 'text-red-300',
    dot: 'bg-red-500',
    pill: 'bg-red-500/20 text-red-200 border-red-500/40',
  },
  DECOUPAGE: {
    label: 'Écriture / Découpage',
    colorHex: '#f43f5e',
    bg: 'bg-rose-500/15',
    border: 'border-rose-500/40',
    text: 'text-rose-300',
    dot: 'bg-rose-500',
    pill: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
  },
  ESSAIS: {
    label: 'Essais Caméra',
    colorHex: '#f59e0b',
    bg: 'bg-amber-500/15',
    border: 'border-amber-500/40',
    text: 'text-amber-300',
    dot: 'bg-amber-500',
    pill: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  },
  CASTING: {
    label: 'Casting / Lectures',
    colorHex: '#eab308',
    bg: 'bg-yellow-500/15',
    border: 'border-yellow-500/40',
    text: 'text-yellow-300',
    dot: 'bg-yellow-400',
    pill: 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
  },
  REPERAGE: {
    label: 'Repérages',
    colorHex: '#38bdf8',
    bg: 'bg-sky-500/15',
    border: 'border-sky-500/40',
    text: 'text-sky-300',
    dot: 'bg-sky-400',
    pill: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
  },
  REUNION: {
    label: 'Brief / Réunion Tech',
    colorHex: '#22c55e',
    bg: 'bg-green-500/15',
    border: 'border-green-500/40',
    text: 'text-green-300',
    dot: 'bg-green-500',
    pill: 'bg-green-500/20 text-green-200 border-green-500/40',
  },
  CASCADES: {
    label: 'Cascades',
    colorHex: '#f97316',
    bg: 'bg-orange-500/15',
    border: 'border-orange-500/40',
    text: 'text-orange-300',
    dot: 'bg-orange-500',
    pill: 'bg-orange-500/20 text-orange-200 border-orange-500/40',
  },
  VFX: {
    label: 'VFX / SFX / MFX',
    colorHex: '#b45309',
    bg: 'bg-amber-800/25',
    border: 'border-amber-700/50',
    text: 'text-amber-200',
    dot: 'bg-amber-700',
    pill: 'bg-amber-800/35 text-amber-200 border-amber-700/60',
  },
  HMC: {
    label: 'HMC / Costumes',
    colorHex: '#a855f7',
    bg: 'bg-purple-500/15',
    border: 'border-purple-500/40',
    text: 'text-purple-300',
    dot: 'bg-purple-500',
    pill: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
  },
  TECH: {
    label: 'Technique / Matériel',
    colorHex: '#818cf8',
    bg: 'bg-indigo-500/15',
    border: 'border-indigo-500/40',
    text: 'text-indigo-300',
    dot: 'bg-indigo-400',
    pill: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40',
  },
  TOURNAGE: {
    label: 'Tournage',
    colorHex: '#10b981',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/40',
    text: 'text-emerald-300',
    dot: 'bg-emerald-400',
    pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  },
  PROD: {
    label: 'Prod / Régie / Indispo',
    colorHex: '#64748b',
    bg: 'bg-slate-600/20',
    border: 'border-slate-500/40',
    text: 'text-slate-300',
    dot: 'bg-slate-400',
    pill: 'bg-slate-600/30 text-slate-200 border-slate-500/50',
  },
};

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];
const MONTHS_SHORT_FR = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
  'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc',
];

const toIsoDate = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const formatFrDate = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
};

const formatFrRange = (start: string, end: string) => {
  if (!start) return '';
  if (!end || start === end) return formatFrDate(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (sy === ey && sm === em) {
    return `${sd}–${ed} ${MONTHS_SHORT_FR[em - 1]} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${MONTHS_SHORT_FR[sm - 1]} → ${ed} ${MONTHS_SHORT_FR[em - 1]} ${ey}`;
  }
  return `${sd} ${MONTHS_SHORT_FR[sm - 1]} ${sy} → ${ed} ${MONTHS_SHORT_FR[em - 1]} ${ey}`;
};

const getRelativeWeekNumber = (isoDate: string, shootingStartDate?: string): number | null => {
  if (!shootingStartDate) return null;
  const [sy, sm, sd] = shootingStartDate.split('-').map(Number);
  const [ty, tm, td] = isoDate.split('-').map(Number);
  if (!sy || !ty) return null;

  const start = new Date(Date.UTC(sy, sm - 1, sd));
  const startDow = start.getUTCDay() || 7;
  start.setUTCDate(start.getUTCDate() - (startDow - 1));

  const target = new Date(Date.UTC(ty, tm - 1, td));
  const diffDays = Math.floor((target.getTime() - start.getTime()) / 86400000);
  return diffDays >= 0 ? Math.floor(diffDays / 7) + 1 : Math.floor(diffDays / 7);
};

const sanitizeEventsForFirestore = (events: RetroPlanningEvent[]): RetroPlanningEvent[] =>
  events.map((ev) => {
    const clean: Record<string, unknown> = {
      id: ev.id,
      title: ev.title,
      startDate: ev.startDate,
      endDate: ev.endDate || ev.startDate,
      category: ev.category,
      status: ev.status || 'TODO',
    };
    if (ev.time) clean.time = ev.time;
    if (ev.department) clean.department = ev.department;
    if (ev.location) clean.location = ev.location;
    if (ev.participants) clean.participants = ev.participants;
    if (ev.description) clean.description = ev.description;
    if (ev.alertNote) clean.alertNote = ev.alertNote;
    if (ev.alertResolved !== undefined) clean.alertResolved = ev.alertResolved;
    if (ev.cameraFocus !== undefined) clean.cameraFocus = ev.cameraFocus;
    if (ev.version) clean.version = ev.version;
    return clean as unknown as RetroPlanningEvent;
  });

export const RetroPlanningCalendar: React.FC = () => {
  const { project, updateProjectDetails, currentDept } = useProject();
  const { logistics, addCustomGoogleCalendarEvent } = useLogistics();
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const events = useMemo(() => {
    const raw = project.retroPlanning || [];
    return [...raw].sort((a, b) => {
      const dateCmp = a.startDate.localeCompare(b.startDate);
      if (dateCmp !== 0) return dateCmp;
      return (a.time || '').localeCompare(b.time || '');
    });
  }, [project.retroPlanning]);

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  // Auto-seed or seamlessly upgrade earlier 15-item seed to the full official Rétro-Planning #01
  const seededProjectRef = useRef<string | null>(null);
  const isAsterixProject = useMemo(() => {
    const name = `${project.name || ''} ${project.productionCompany || ''}`.toLowerCase();
    return (
      name.includes('asterix') ||
      name.includes('astérix') ||
      name.includes('12 travaux') ||
      name.includes('xii travaux') ||
      name.includes('chi fou mi') ||
      name.includes('chi-fou-mi')
    );
  }, [project.name, project.productionCompany]);

  useEffect(() => {
    if (!project.id || project.id === 'default-project') return;
    if (!isAsterixProject) return;
    if (seededProjectRef.current === project.id) return;

    const currentList = project.retroPlanning;
    const isEmpty = currentList === undefined || currentList.length === 0;
    const isOldMiniSeed =
      Array.isArray(currentList) &&
      currentList.length > 0 &&
      currentList.every((e) => e.id.startsWith('retro_asterix_'));

    if (!isEmpty && !isOldMiniSeed) return;

    seededProjectRef.current = project.id;
    updateProjectDetails({
      retroPlanning: sanitizeEventsForFirestore(ASTERIX_RETRO_PLANNING_V1),
    })
      .then(() => {
        toast.success(`Rétro-Planning officiel ${ASTERIX_RETRO_PLANNING_VERSION} intégré (${ASTERIX_RETRO_PLANNING_V1.length} jalons) !`);
      })
      .catch((err) => {
        console.error('[RetroPlanning] Auto-seed error:', err);
      });
  }, [project.id, project.retroPlanning, isAsterixProject, updateProjectDetails]);

  // View & Filter State
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'TIMELINE'>('CALENDAR');
  const [scopePreset, setScopePreset] = useState<'ALL' | 'CAMERA'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMonth, setCurrentMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [selectedCategories, setSelectedCategories] = useState<Array<RetroPlanningCategory | 'ALERTS'>>([]);
  const [showPdtOverlay, setShowPdtOverlay] = useState<boolean>(true);
  const [showLogisticsOverlay, setShowLogisticsOverlay] = useState<boolean>(false);
  const [isImportingPdf, setIsImportingPdf] = useState<boolean>(false);

  const toggleCategoryFilter = (cat: RetroPlanningCategory | 'ALERTS') => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formStartDate, setFormStartDate] = useState(todayIso);
  const [formEndDate, setFormEndDate] = useState(todayIso);
  const [formTime, setFormTime] = useState('');
  const [formCategory, setFormCategory] = useState<RetroPlanningCategory>('ESSAIS');
  const [formDepartment, setFormDepartment] = useState<Department | 'PRODUCTION' | 'ALL'>('ALL');
  const [formLocation, setFormLocation] = useState('');
  const [formParticipants, setFormParticipants] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formStatus, setFormStatus] = useState<RetroPlanningStatus>('TODO');
  const [formAlertNote, setFormAlertNote] = useState('');
  const [formCameraFocus, setFormCameraFocus] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filtered events
  const scopedEvents = useMemo(() => {
    let list = events;
    if (scopePreset === 'CAMERA') {
      list = list.filter(
        (e) =>
          e.cameraFocus ||
          e.department === Department.CAMERA ||
          e.category === 'ESSAIS' ||
          e.category === 'TECH' ||
          e.category === 'URGENT' ||
          Boolean(e.alertNote)
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((e) =>
        `${e.title} ${e.location || ''} ${e.participants || ''} ${e.description || ''} ${e.alertNote || ''}`
          .toLowerCase()
          .includes(q)
      );
    }
    return list;
  }, [events, scopePreset, searchQuery]);

  const filteredEvents = useMemo(() => {
    if (selectedCategories.length === 0) return scopedEvents;
    const includeAlerts = selectedCategories.includes('ALERTS');
    const selectedCats = new Set(
      selectedCategories.filter((c): c is RetroPlanningCategory => c !== 'ALERTS')
    );
    return scopedEvents.filter(
      (e) =>
        selectedCats.has(e.category) ||
        (includeAlerts && Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE')
    );
  }, [scopedEvents, selectedCategories]);

  const unresolvedAlerts = useMemo(
    () => events.filter((e) => Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE'),
    [events]
  );

  // Months with events for quick jump pills
  const eventMonths = useMemo(() => {
    const map = new Map<string, { year: number; month: number; count: number; hasAlert: boolean }>();
    filteredEvents.forEach((ev) => {
      const [sy, sm] = ev.startDate.split('-').map(Number);
      const [ey, em] = (ev.endDate || ev.startDate).split('-').map(Number);
      if (!sy || !sm) return;
      let y = sy;
      let m = sm - 1;
      const endY = ey || sy;
      const endM = (em || sm) - 1;
      let guard = 0;
      while ((y < endY || (y === endY && m <= endM)) && guard < 24) {
        const key = `${y}-${m}`;
        const existing = map.get(key) || { year: y, month: m, count: 0, hasAlert: false };
        existing.count += 1;
        if (ev.alertNote && !ev.alertResolved && ev.status !== 'DONE') existing.hasAlert = true;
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
  }, [filteredEvents]);

  // PDT & Logistics Overlays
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
        type: d.type,
      };
    });
    return map;
  }, [project.pdtDays]);

  // Real material transports only (exclude 'usage' / on-site tests without transport, and CANCELLED)
  const logisticsByDate = useMemo(() => {
    const map: Record<string, Array<{ req: LogisticsRequest; isReturnLeg?: boolean }>> = {};
    (logistics || []).forEach((r) => {
      if (!r.date || r.type === 'usage' || r.status === 'CANCELLED') return;
      if (!map[r.date]) map[r.date] = [];
      map[r.date].push({ req: r });
      if (r.type === 'roundtrip' && r.returnDate && r.returnDate !== r.date) {
        if (!map[r.returnDate]) map[r.returnDate] = [];
        map[r.returnDate].push({ req: r, isReturnLeg: true });
      }
    });
    Object.values(map).forEach((list) => {
      list.sort((a, b) => (a.req.time || '').localeCompare(b.req.time || ''));
    });
    return map;
  }, [logistics]);

  // Monthly grid (Mon -> Sun)
  const calendarWeeks = useMemo(() => {
    const { year, month } = currentMonth;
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
          iso: toIsoDate(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()),
          day: cursor.getDate(),
          inMonth: cursor.getMonth() === month,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
    }
    return weeks;
  }, [currentMonth]);

  const getEventsForDate = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const isPdtShoot = pdtByDate[iso]?.type === 'SHOOT';

    return filteredEvents.filter((ev) => {
      const end = ev.endDate || ev.startDate;
      if (!(ev.startDate <= iso && end >= iso)) return false;
      // Skip non-working weekends in the middle of multi-day camera/tech tests (e.g., 2-week Vantage tests)
      if (isWeekend && !isPdtShoot && ev.category === 'ESSAIS' && iso > ev.startDate && iso < end) {
        return false;
      }
      return true;
    });
  };

  const selectedDayEvents = useMemo(
    () => getEventsForDate(selectedDay),
    [filteredEvents, selectedDay]
  );

  // CRUD
  const openCreateModal = (dateStr?: string) => {
    const d = dateStr || selectedDay || todayIso;
    setEditingEventId(null);
    setFormTitle('');
    setFormStartDate(d);
    setFormEndDate(d);
    setFormTime('');
    setFormCategory('ESSAIS');
    setFormDepartment((currentDept as Department | 'PRODUCTION') || 'ALL');
    setFormLocation('');
    setFormParticipants('');
    setFormDescription('');
    setFormStatus('TODO');
    setFormAlertNote('');
    setFormCameraFocus(true);
    setIsModalOpen(true);
  };

  const openEditModal = (ev: RetroPlanningEvent) => {
    setEditingEventId(ev.id);
    setFormTitle(ev.title);
    setFormStartDate(ev.startDate);
    setFormEndDate(ev.endDate || ev.startDate);
    setFormTime(ev.time || '');
    setFormCategory(ev.category);
    setFormDepartment(ev.department || 'ALL');
    setFormLocation(ev.location || '');
    setFormParticipants(ev.participants || '');
    setFormDescription(ev.description || '');
    setFormStatus(ev.status || 'TODO');
    setFormAlertNote(ev.alertNote || '');
    setFormCameraFocus(Boolean(ev.cameraFocus));
    setIsModalOpen(true);
  };

  const persistEvents = async (next: RetroPlanningEvent[], successMsg?: string) => {
    setSaving(true);
    try {
      await updateProjectDetails({
        retroPlanning: sanitizeEventsForFirestore(next),
      });
      if (successMsg) toast.success(successMsg);
    } catch (err) {
      console.error('[RetroPlanning] Save error:', err);
      toast.error('Erreur lors de la sauvegarde du rétro-planning.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModal = async () => {
    if (!formTitle.trim() || !formStartDate) {
      toast.error('Veuillez renseigner un titre et une date de début.');
      return;
    }
    const safeEnd = formEndDate && formEndDate >= formStartDate ? formEndDate : formStartDate;
    const existingEvent = editingEventId ? events.find((e) => e.id === editingEventId) : undefined;
    const trimmedAlert = formAlertNote.trim();
    const preservedResolved =
      trimmedAlert &&
      existingEvent?.alertResolved === true &&
      (existingEvent.alertNote || '').trim() === trimmedAlert;

    const payload: RetroPlanningEvent = {
      id: editingEventId || `retro_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: formTitle.trim(),
      startDate: formStartDate,
      endDate: safeEnd,
      time: formTime.trim() || undefined,
      category: formCategory,
      department: formDepartment,
      location: formLocation.trim() || undefined,
      participants: formParticipants.trim() || undefined,
      description: formDescription.trim() || undefined,
      status: formStatus,
      alertNote: trimmedAlert || undefined,
      alertResolved: trimmedAlert ? Boolean(preservedResolved) : undefined,
      cameraFocus: formCameraFocus,
      version: existingEvent?.version,
    };

    const next = editingEventId
      ? events.map((e) => (e.id === editingEventId ? payload : e))
      : [...events, payload];

    await persistEvents(next, editingEventId ? 'Jalon mis à jour !' : 'Jalon ajouté au calendrier !');
    setIsModalOpen(false);
  };

  const handleDeleteEvent = async (id: string) => {
    if (!window.confirm('Supprimer ce jalon du rétro-planning ?')) return;
    const next = events.filter((e) => e.id !== id);
    await persistEvents(next, 'Jalon supprimé.');
    setIsModalOpen(false);
  };

  const handleResolveAlert = async (ev: RetroPlanningEvent) => {
    const next = events.map((e) => (e.id === ev.id ? { ...e, alertResolved: true } : e));
    await persistEvents(next, `Alerte résolue : « ${ev.title} »`);
  };

  const handleCycleStatus = async (ev: RetroPlanningEvent) => {
    const nextStatus: RetroPlanningStatus =
      ev.status === 'DONE' ? 'TODO' : ev.status === 'IN_PROGRESS' ? 'DONE' : 'IN_PROGRESS';
    const next = events.map((e) => (e.id === ev.id ? { ...e, status: nextStatus } : e));
    await persistEvents(
      next,
      nextStatus === 'DONE'
        ? `« ${ev.title} » marqué terminé`
        : nextStatus === 'IN_PROGRESS'
          ? `« ${ev.title} » en cours`
          : `« ${ev.title} » remis à faire`
    );
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingPdf(true);
    const toastId = toast.loading('Analyse IA du Rétro-Planning PDF en cours...');
    try {
      const extracted = await analyzeRetroPlanningPDF(file);
      if (extracted.length === 0) {
        toast.error('Aucun événement détecté dans ce PDF.', { id: toastId });
        return;
      }

      const replace = window.confirm(
        `${extracted.length} événements extraits de "${file.name}".\n\nOK = Remplacer le rétro-planning actuel (les alertes existantes seront conservées si présentes)\nAnnuler = Fusionner avec le rétro-planning existant`
      );

      let merged: RetroPlanningEvent[];
      if (replace) {
        const preservedAlerts = events.filter((ev) => Boolean(ev.alertNote) && ev.status !== 'DONE');
        merged = [...extracted];
        preservedAlerts.forEach((al) => {
          if (!merged.some((m) => m.startDate === al.startDate && m.title === al.title)) {
            merged.push(al);
          }
        });
      } else {
        const existingKeys = new Set(events.map((ev) => `${ev.startDate}__${ev.title.toLowerCase()}`));
        const additions = extracted.filter(
          (ev) => !existingKeys.has(`${ev.startDate}__${ev.title.toLowerCase()}`)
        );
        merged = [...events, ...additions];
      }

      await persistEvents(merged);
      toast.success(`${extracted.length} jalons importés depuis ${file.name} !`, { id: toastId });
    } catch (err: any) {
      console.error('[RetroPlanning] PDF import failed:', err);
      toast.error(err?.message || "Erreur lors de l'analyse du PDF.", { id: toastId });
    } finally {
      setIsImportingPdf(false);
    }
  };

  const handlePushToGoogleCalendar = async (ev: RetroPlanningEvent) => {
    try {
      const descriptionParts = [
        ev.time ? `Horaire : ${ev.time}` : '',
        ev.participants ? `Participants : ${ev.participants}` : '',
        ev.description || '',
        ev.alertNote ? `⚠️ ALERTE : ${ev.alertNote}` : '',
        `Catégorie : ${CATEGORY_META[ev.category]?.label || ev.category}`,
      ].filter(Boolean);

      await addCustomGoogleCalendarEvent({
        title: `[Rétro-Planning] ${ev.title}`,
        date: ev.startDate,
        allDay: true,
        location: ev.location || '',
        description: descriptionParts.join('\n\n'),
      });
    } catch {
      // Toast already shown by LogisticsContext
    }
  };

  const jumpToDate = (iso: string) => {
    const [y, m] = iso.split('-').map(Number);
    if (!y || !m) return;
    setCurrentMonth({ year: y, month: m - 1 });
    setSelectedDay(iso);
    setViewMode('CALENDAR');
  };

  const shiftMonth = (delta: number) => {
    setCurrentMonth((prev) => {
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

  const doneCount = events.filter((e) => e.status === 'DONE').length;

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-16">
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleImportPdf}
      />

      {/* Header */}
      <div className="bg-cinema-800 rounded-xl p-5 md:p-6 border border-cinema-700 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
            <CalendarIcon className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white flex flex-wrap items-center gap-2">
              <span>Rétro-Planning Prépa</span>
              {isAsterixProject && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-red-600/20 border border-red-500/40 text-red-300">
                  {ASTERIX_RETRO_PLANNING_VERSION}
                </span>
              )}
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-cinema-900 border border-cinema-700 text-slate-300">
                {events.length} jalons
              </span>
              {doneCount > 0 && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  {doneCount} terminé{doneCount > 1 ? 's' : ''}
                </span>
              )}
              {unresolvedAlerts.length > 0 && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-red-500 text-white flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {unresolvedAlerts.length} alerte{unresolvedAlerts.length > 1 ? 's' : ''}
                </span>
              )}
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Bureaux : 34 Quai de Loire (75019) · HMC : 12 Rue de la Montjoie (Saint-Denis) · Déco : Studios de Bry
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
            <button
              onClick={() => setViewMode('CALENDAR')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                viewMode === 'CALENDAR'
                  ? 'bg-amber-500 text-cinema-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Calendrier
            </button>
            <button
              onClick={() => setViewMode('TIMELINE')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                viewMode === 'TIMELINE'
                  ? 'bg-amber-500 text-cinema-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Liste
            </button>
          </div>

          {/* Import future PDF (#02, #03...) */}
          <button
            onClick={() => pdfInputRef.current?.click()}
            disabled={isImportingPdf || saving}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-cinema-900 hover:bg-cinema-700 text-slate-200 border border-cinema-700 transition-colors disabled:opacity-50"
            title="Importer une mise à jour PDF (#02, #03...) par IA"
          >
            {isImportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>Importer PDF</span>
          </button>

          <button
            onClick={() => openCreateModal()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-500/20 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Ajouter
          </button>
        </div>
      </div>

      {/* Vigilance / Conflicts Strip */}
      {unresolvedAlerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {unresolvedAlerts.map((ev) => (
            <div
              key={ev.id}
              className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start gap-3"
            >
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    onClick={() => jumpToDate(ev.startDate)}
                    className="text-sm font-bold text-red-200 hover:text-white text-left underline decoration-red-400/50 underline-offset-2"
                  >
                    {ev.title} ({formatFrRange(ev.startDate, ev.endDate)})
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleResolveAlert(ev)}
                      disabled={saving}
                      className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/35 transition-colors disabled:opacity-50"
                      title="Marquer ce point de vigilance comme résolu"
                    >
                      <Check className="h-3 w-3" />
                      Résolu
                    </button>
                    <button
                      onClick={() => openEditModal(ev)}
                      className="text-[11px] font-semibold px-2 py-1 rounded bg-cinema-900/70 border border-red-500/30 text-red-200 hover:bg-cinema-800"
                    >
                      Ouvrir
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{ev.alertNote}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Scope Preset + Search Bar + Overlays */}
      <div className="bg-cinema-800/80 rounded-xl p-3.5 border border-cinema-700 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Quick Scope Switcher: Full Prod vs Focus Caméra */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-cinema-900 p-1 rounded-lg border border-cinema-700">
              <button
                onClick={() => setScopePreset('ALL')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  scopePreset === 'ALL'
                    ? 'bg-white text-cinema-900'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tout le Rétro-Planning ({events.length})
              </button>
              <button
                onClick={() => setScopePreset('CAMERA')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  scopePreset === 'CAMERA'
                    ? 'bg-amber-500 text-cinema-900'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                Focus Caméra & Tech
              </button>
            </div>

            {viewMode === 'CALENDAR' && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowPdtOverlay((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    showPdtOverlay
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
                  }`}
                >
                  <Clapperboard className="h-3.5 w-3.5" />
                  PDT
                </button>
                <button
                  onClick={() => setShowLogisticsOverlay((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    showLogisticsOverlay
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
                  }`}
                >
                  <Truck className="h-3.5 w-3.5" />
                  Matériel
                </button>
              </div>
            )}
          </div>

          {/* Search */}
          <div className="relative w-full md:w-72">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher (Bry, Malte, Nuyens, Pupus...)"
              className="w-full bg-cinema-900 border border-cinema-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Pills (Multi-select cumulable) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setSelectedCategories([])}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
              selectedCategories.length === 0
                ? 'bg-white text-cinema-900 border-white'
                : 'bg-cinema-900 text-slate-300 border-cinema-700 hover:border-slate-500'
            }`}
          >
            Toutes ({scopedEvents.length})
          </button>
          {(Object.keys(CATEGORY_META) as RetroPlanningCategory[]).map((cat) => {
            const count = scopedEvents.filter((e) => e.category === cat).length;
            const active = selectedCategories.includes(cat);
            if (count === 0 && !active) return null;
            const meta = CATEGORY_META[cat];
            return (
              <button
                key={cat}
                onClick={() => toggleCategoryFilter(cat)}
                title={active ? 'Retirer ce filtre' : 'Cumuler ce filtre'}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  active
                    ? `${meta.pill} ring-1 ring-white/50`
                    : 'bg-cinema-900 text-slate-300 border-cinema-700 hover:border-slate-500'
                }`}
              >
                {active ? (
                  <Check className="h-3 w-3 shrink-0" />
                ) : (
                  <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                )}
                {meta.label} ({count})
              </button>
            );
          })}
          {scopedEvents.some((e) => Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE') && (
            <button
              onClick={() => toggleCategoryFilter('ALERTS')}
              title={selectedCategories.includes('ALERTS') ? 'Retirer ce filtre' : 'Cumuler les alertes'}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                selectedCategories.includes('ALERTS')
                  ? 'bg-red-500/20 text-red-200 border-red-500/50 ring-1 ring-red-400/50'
                  : 'bg-cinema-900 text-red-300 border-red-500/30 hover:border-red-400'
              }`}
            >
              {selectedCategories.includes('ALERTS') ? (
                <Check className="h-3 w-3 shrink-0" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              Alertes ({scopedEvents.filter((e) => Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE').length})
            </button>
          )}
        </div>
      </div>

      {/* Active Filter Warning Banner (visible in both Calendar and List views) */}
      {(selectedCategories.length > 0 || scopePreset !== 'ALL' || searchQuery.trim() !== '') && (
        <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-200 font-semibold">
            {selectedCategories.length > 1 ? 'Filtres actifs' : 'Filtre actif'} :{' '}
            <strong className="text-white">{filteredEvents.length}</strong> / {events.length} événements affichés
            {selectedCategories.length > 0 && (
              <span>
                {' '}
                (
                {selectedCategories
                  .map((c) => (c === 'ALERTS' ? 'Alertes' : CATEGORY_META[c].label))
                  .join(' + ')}
                )
              </span>
            )}
          </span>
          <button
            onClick={() => {
              setSelectedCategories([]);
              setScopePreset('ALL');
              setSearchQuery('');
            }}
            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-cinema-950 font-extrabold transition-colors"
          >
            Tout afficher ({events.length})
          </button>
        </div>
      )}

      {/* CALENDAR VIEW */}
      {viewMode === 'CALENDAR' && (
        <div className="space-y-4">

          {/* Month Controls & Quick Jump Pills */}
          <div className="bg-cinema-800 rounded-xl p-3.5 sm:p-4 border border-cinema-700 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 w-full md:w-auto">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => shiftMonth(-1)}
                  className="p-2 rounded-lg bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors shrink-0"
                  title="Mois précédent"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="text-base sm:text-lg font-bold text-white min-w-[130px] sm:min-w-[165px] text-center">
                  {MONTHS_FR[currentMonth.month]} {currentMonth.year}
                </h3>
                <button
                  onClick={() => shiftMonth(1)}
                  className="p-2 rounded-lg bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white hover:border-slate-500 transition-colors shrink-0"
                  title="Mois suivant"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={() => jumpToDate(todayIso)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cinema-900 border border-cinema-700 text-slate-300 hover:text-white transition-colors shrink-0"
              >
                Aujourd'hui
              </button>
            </div>

            {eventMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {eventMonths.map((em) => {
                  const isCurrent =
                    em.year === currentMonth.year && em.month === currentMonth.month;
                  return (
                    <button
                      key={`${em.year}-${em.month}`}
                      onClick={() => setCurrentMonth({ year: em.year, month: em.month })}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        isCurrent
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                          : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
                      }`}
                    >
                      <span>
                        {MONTHS_SHORT_FR[em.month]} {String(em.year).slice(-2)}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-cinema-800 text-slate-300">
                        {em.count}
                      </span>
                      {em.hasAlert && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Calendar Grid */}
          <div className="bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden shadow-lg">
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
                const relWeek = getRelativeWeekNumber(week[0].iso, project.shootingStartDate);
                return (
                  <div
                    key={wIdx}
                    className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))]"
                  >
                    {/* Relative Week Label */}
                    <div className="flex items-start justify-center pt-2 text-[10px] font-mono font-bold text-slate-500 bg-cinema-900/40 border-r border-cinema-700/60">
                      {relWeek !== null ? `S${relWeek}` : `S${wIdx + 1}`}
                    </div>

                    {week.map((cell, dayIdx) => {
                      const dayEvents = getEventsForDate(cell.iso);
                      const pdtDay = showPdtOverlay ? pdtByDate[cell.iso] : undefined;
                      const dayTransports = showLogisticsOverlay ? logisticsByDate[cell.iso] || [] : [];
                      const logCount = dayTransports.length;
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedDay;
                      const isWeekend = dayIdx >= 5;
                      const hasDayAlert = dayEvents.some(
                        (e) => Boolean(e.alertNote) && !e.alertResolved && e.status !== 'DONE'
                      );

                      return (
                        <div
                          key={cell.iso}
                          onClick={() => setSelectedDay(cell.iso)}
                          className={`group min-h-[76px] sm:min-h-[120px] p-1 sm:p-1.5 border-r border-cinema-700/50 last:border-r-0 transition-colors cursor-pointer flex flex-col gap-1 ${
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
                              {hasDayAlert && (
                                <AlertTriangle className="h-3 w-3 text-red-400 shrink-0" />
                              )}
                              {pdtDay?.type === 'SHOOT' && pdtDay.dayNumber && (
                                <span
                                  className="hidden sm:inline-block text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                  title={`PDT J${pdtDay.dayNumber}${pdtDay.location ? ` · ${pdtDay.location}` : ''}`}
                                >
                                  J{pdtDay.dayNumber}
                                </span>
                              )}
                              {logCount > 0 && (
                                <span
                                  className="hidden sm:inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.5 rounded bg-amber-500/20 text-amber-300"
                                  title={dayTransports
                                    .map(({ req, isReturnLeg }) => {
                                      const lbl = isReturnLeg ? 'Retour' : getLogisticsTypeLabel(req.type);
                                      return `${req.time ? `${req.time} ` : ''}${lbl}${req.location ? ` · ${req.location}` : ''}`;
                                    })
                                    .join('\n')}
                                >
                                  <Truck className="h-2.5 w-2.5" />
                                  {logCount}
                                </span>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openCreateModal(cell.iso);
                                }}
                                className="hidden sm:flex opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-amber-300 hover:bg-cinema-900 transition-opacity"
                                title="Ajouter un jalon ce jour"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          {/* Desktop Event Pills */}
                          <div className="hidden sm:flex flex-col gap-1 overflow-hidden">
                            {dayEvents.slice(0, 3).map((ev) => {
                              const meta = CATEGORY_META[ev.category] || CATEGORY_META.REUNION;
                              const isStart = ev.startDate === cell.iso;
                              const isDone = ev.status === 'DONE';
                              return (
                                <button
                                  key={ev.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(ev);
                                  }}
                                  title={`${ev.time ? `${ev.time} · ` : ''}${ev.title} (${formatFrRange(ev.startDate, ev.endDate)})${ev.alertNote ? ' — ⚠️ Alerte' : ''}`}
                                  className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold border truncate flex items-center gap-1 transition-all hover:brightness-110 ${meta.pill} ${
                                    isDone ? 'opacity-50 line-through' : ''
                                  }`}
                                >
                                  {ev.alertNote && !ev.alertResolved && !isDone && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                                  )}
                                  {isDone && <Check className="h-2.5 w-2.5 shrink-0" />}
                                  <span className="truncate">
                                    {isStart ? (ev.time ? `${ev.time.split(' ')[0]} ${ev.title}` : ev.title) : `↳ ${ev.title}`}
                                  </span>
                                </button>
                              );
                            })}
                            {dayEvents.length > 3 && (
                              <span className="text-[10px] text-amber-300 font-semibold pl-1">
                                +{dayEvents.length - 3} autre{dayEvents.length - 3 > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>

                          {/* Mobile Dots */}
                          <div className="flex sm:hidden flex-wrap gap-1 mt-auto pt-1">
                            {dayEvents.slice(0, 6).map((ev) => (
                              <span
                                key={ev.id}
                                className={`w-2 h-2 rounded-full ${(CATEGORY_META[ev.category] || CATEGORY_META.REUNION).dot} ${
                                  ev.status === 'DONE' ? 'opacity-40' : ''
                                }`}
                              />
                            ))}
                            {dayEvents.length > 6 && (
                              <span className="text-[9px] text-slate-400 font-bold leading-none">
                                +{dayEvents.length - 6}
                              </span>
                            )}
                            {pdtDay?.type === 'SHOOT' && pdtDay.dayNumber && (
                              <span
                                className="text-[8px] leading-none font-bold px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                title={`PDT J${pdtDay.dayNumber}${pdtDay.location ? ` · ${pdtDay.location}` : ''}`}
                              >
                                J{pdtDay.dayNumber}
                              </span>
                            )}
                            {logCount > 0 && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[8px] leading-none font-bold px-1 py-0.5 rounded bg-amber-500/20 text-amber-300"
                                title={`${logCount} transport(s) matériel`}
                              >
                                <Truck className="h-2.5 w-2.5" />
                                {logCount}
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

          {/* Selected Day Detail Drawer */}
          <div className="bg-cinema-800 rounded-xl p-4 sm:p-5 border border-cinema-700 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white capitalize">
                  {new Date(`${selectedDay}T12:00:00`).toLocaleDateString('fr-FR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </h4>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-400">
                  {getRelativeWeekNumber(selectedDay, project.shootingStartDate) !== null && (
                    <span>
                      Semaine {getRelativeWeekNumber(selectedDay, project.shootingStartDate)}
                    </span>
                  )}
                  {pdtByDate[selectedDay]?.type === 'SHOOT' && (
                    <span className="text-emerald-400 font-semibold">
                      • PDT J{pdtByDate[selectedDay].dayNumber}
                      {pdtByDate[selectedDay].location ? ` (${pdtByDate[selectedDay].location})` : ''}
                    </span>
                  )}
                  <span>• {selectedDayEvents.length} événement{selectedDayEvents.length > 1 ? 's' : ''}</span>
                  {showLogisticsOverlay && (logisticsByDate[selectedDay]?.length || 0) > 0 && (
                    <span className="text-amber-300 font-semibold">
                      • {logisticsByDate[selectedDay].length} transport{logisticsByDate[selectedDay].length > 1 ? 's' : ''} matériel
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => openCreateModal(selectedDay)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter ce jour
              </button>
            </div>

            {showLogisticsOverlay && (logisticsByDate[selectedDay]?.length || 0) > 0 && (
              <div className="space-y-2">
                {logisticsByDate[selectedDay].map(({ req, isReturnLeg }, idx) => (
                  <div
                    key={`${req.id}_${isReturnLeg ? 'ret' : 'go'}_${idx}`}
                    className="p-3 rounded-xl border bg-amber-500/10 border-amber-500/35 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs">
                      <Truck className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      {req.time && (
                        <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-cinema-900/80 text-amber-300 border border-cinema-700">
                          {req.time}
                        </span>
                      )}
                      <span className="font-bold text-amber-200">
                        {isReturnLeg ? 'Retour matériel' : getLogisticsTypeLabel(req.type)}
                      </span>
                      {req.location && (
                        <span className="text-white font-semibold truncate">· {req.location}</span>
                      )}
                      {req.description && (
                        <span className="text-slate-300">— {req.description}</span>
                      )}
                    </div>
                    {req.department && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cinema-900/80 text-slate-300 border border-cinema-700">
                        {req.department}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {selectedDayEvents.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                Aucun événement du rétro-planning prévu à cette date (selon les filtres actifs).
              </p>
            ) : (
              <div className="space-y-2.5">
                {selectedDayEvents.map((ev) => {
                  const meta = CATEGORY_META[ev.category] || CATEGORY_META.REUNION;
                  return (
                    <div
                      key={ev.id}
                      className={`p-3.5 rounded-xl border ${meta.bg} ${meta.border} flex flex-col sm:flex-row sm:items-start justify-between gap-3`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handleCycleStatus(ev)}
                            className="text-slate-300 hover:text-white"
                            title="Changer le statut (À faire / En cours / Terminé)"
                          >
                            {ev.status === 'DONE' ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            ) : ev.status === 'IN_PROGRESS' ? (
                              <Clock className="h-4 w-4 text-amber-400" />
                            ) : (
                              <Circle className="h-4 w-4 text-slate-400" />
                            )}
                          </button>
                          {ev.time && (
                            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-cinema-900/80 text-amber-300 border border-cinema-700">
                              {ev.time}
                            </span>
                          )}
                          <span
                            className={`font-bold text-sm ${
                              ev.status === 'DONE' ? 'line-through text-slate-400' : 'text-white'
                            }`}
                          >
                            {ev.title}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.pill}`}>
                            {meta.label}
                          </span>
                          {ev.startDate !== ev.endDate && (
                            <span className="text-[11px] font-mono text-slate-400">
                              {formatFrRange(ev.startDate, ev.endDate)}
                            </span>
                          )}
                        </div>

                        {ev.location && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-300">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{ev.location}</span>
                          </div>
                        )}
                        {ev.participants && (
                          <div className="flex items-start gap-1.5 text-xs text-slate-300">
                            <Users className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{ev.participants}</span>
                          </div>
                        )}
                        {ev.description && (
                          <p className="text-xs text-slate-300 leading-relaxed">{ev.description}</p>
                        )}
                        {ev.alertNote && (
                          <div className="mt-2 p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
                            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                            <span>{ev.alertNote}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handlePushToGoogleCalendar(ev)}
                          className="p-2 rounded-lg bg-cinema-900/80 hover:bg-blue-600/30 text-blue-300 border border-cinema-700 transition-colors"
                          title="Ajouter à Google Agenda"
                        >
                          <CalendarPlus className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(ev)}
                          className="p-2 rounded-lg bg-cinema-900/80 hover:bg-cinema-700 text-slate-300 border border-cinema-700 transition-colors"
                          title="Modifier"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TIMELINE / LIST VIEW */}
      {viewMode === 'TIMELINE' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEvents.length === 0 ? (
            <div className="col-span-full bg-cinema-800 rounded-xl p-10 text-center border border-cinema-700 text-slate-400">
              Aucun jalon dans cette vue. Essaie d'élargir les filtres ou clique sur « Ajouter ».
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const meta = CATEGORY_META[ev.category] || CATEGORY_META.REUNION;
              const relWeek = getRelativeWeekNumber(ev.startDate, project.shootingStartDate);
              return (
                <div
                  key={ev.id}
                  className={`bg-cinema-800 rounded-xl p-4 border-l-4 border border-cinema-700 flex flex-col justify-between gap-3 hover:border-slate-500 transition-colors ${
                    ev.status === 'DONE' ? 'opacity-65' : ''
                  }`}
                  style={{ borderLeftColor: meta.colorHex }}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold uppercase tracking-wide ${meta.text}`}>
                        {relWeek !== null ? `Sem. ${relWeek} · ` : ''}
                        {formatFrRange(ev.startDate, ev.endDate)}
                        {ev.time ? ` · ${ev.time}` : ''}
                      </span>
                      <button
                        onClick={() => handleCycleStatus(ev)}
                        className="shrink-0"
                        title="Changer le statut"
                      >
                        {ev.status === 'DONE' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : ev.status === 'IN_PROGRESS' ? (
                          <Clock className="h-4 w-4 text-amber-400" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-500 hover:text-slate-300" />
                        )}
                      </button>
                    </div>

                    <h4
                      className={`text-sm font-bold leading-snug ${
                        ev.status === 'DONE' ? 'line-through text-slate-400' : 'text-white'
                      }`}
                    >
                      {ev.title}
                    </h4>

                    {ev.location && (
                      <div className="flex items-center gap-1 text-xs text-slate-400">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span>{ev.location}</span>
                      </div>
                    )}

                    {ev.participants && (
                      <div className="flex items-start gap-1 text-[11px] text-slate-400">
                        <Users className="h-3 w-3 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{ev.participants}</span>
                      </div>
                    )}

                    {ev.description && (
                      <p className="text-xs text-slate-300 leading-relaxed">{ev.description}</p>
                    )}

                    {ev.alertNote && (
                      <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-200 flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
                        <span>{ev.alertNote}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-cinema-700/60 flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.pill}`}>
                      {meta.label}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => jumpToDate(ev.startDate)}
                        className="px-2 py-1 rounded text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-cinema-700 transition-colors"
                      >
                        Calendrier
                      </button>
                      <button
                        onClick={() => handlePushToGoogleCalendar(ev)}
                        className="p-1.5 rounded text-blue-300 hover:bg-blue-500/20 transition-colors"
                        title="Ajouter à Google Agenda"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => openEditModal(ev)}
                        className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-cinema-700 transition-colors"
                        title="Modifier"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-cinema-800 rounded-xl border border-cinema-700 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 animate-in fade-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {editingEventId ? 'Modifier le jalon' : 'Nouveau jalon Rétro-Planning'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                  Titre *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ex: Essais caméra Hawk 65 + Expander 1.38x"
                  className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Début *
                  </label>
                  <input
                    type="date"
                    value={formStartDate}
                    onChange={(e) => {
                      setFormStartDate(e.target.value);
                      if (!formEndDate || formEndDate < e.target.value) {
                        setFormEndDate(e.target.value);
                      }
                    }}
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Fin
                  </label>
                  <input
                    type="date"
                    value={formEndDate}
                    min={formStartDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Horaire
                  </label>
                  <input
                    type="text"
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    placeholder="10h00 – 13h00"
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-2.5 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Catégorie
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as RetroPlanningCategory)}
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {(Object.keys(CATEGORY_META) as RetroPlanningCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Statut
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as RetroPlanningStatus)}
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="TODO">À faire</option>
                    <option value="IN_PROGRESS">En cours</option>
                    <option value="DONE">Terminé</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Département
                  </label>
                  <select
                    value={formDepartment}
                    onChange={(e) =>
                      setFormDepartment(e.target.value as Department | 'PRODUCTION' | 'ALL')
                    }
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="ALL">Toute l'équipe</option>
                    <option value="PRODUCTION">PRODUCTION</option>
                    {Object.values(Department).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                    Lieu
                  </label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="Bureau Prod, Bry, Malte..."
                    className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                  Participants (optionnel)
                </label>
                <input
                  type="text"
                  value={formParticipants}
                  onChange={(e) => setFormParticipants(e.target.value)}
                  placeholder="Jonathan Cohen, Christophe Nuyens, Bastien Blum..."
                  className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                  Détails / Notes
                </label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Actions, contacts, matériel..."
                  className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formCameraFocus}
                  onChange={(e) => setFormCameraFocus(e.target.checked)}
                  className="rounded border-cinema-700 bg-cinema-900 text-amber-500 focus:ring-amber-500"
                />
                <span>Afficher dans le filtre « Focus Caméra & Tech »</span>
              </label>

              <div>
                <label className="block text-xs font-bold text-red-400 uppercase mb-1">
                  Point de vigilance / Conflit (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={formAlertNote}
                  onChange={(e) => setFormAlertNote(e.target.value)}
                  placeholder="Ex: Conflit horaire retrait loueur, budget prépa à clarifier..."
                  className="w-full bg-cinema-900 border border-red-500/30 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-cinema-700">
              {editingEventId ? (
                <button
                  onClick={() => handleDeleteEvent(editingEventId)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                  Supprimer
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSaveModal}
                  disabled={saving || !formTitle.trim()}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white shadow-lg shadow-amber-500/20 transition-colors"
                >
                  {editingEventId ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
