import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Truck,
  CalendarPlus,
  X,
  AlertTriangle,
  Check,
  Clapperboard,
  Clock,
  MapPin,
  Edit2,
} from 'lucide-react';
import { LogisticsRequest, PDTDay } from '../types';
import { getLogisticsTypeLabel } from '../utils/calendarExport';

interface LogisticsMonthCalendarProps {
  requests: LogisticsRequest[];
  pdtDays?: PDTDay[];
  shootingStartDate?: string;
  showDepartmentBadge?: boolean;
  canValidatePendingDate?: (req: LogisticsRequest) => boolean;
  onAddForDate: (dateStr: string) => void;
  onEditRequest: (req: LogisticsRequest) => void;
  onDeleteRequest: (id: string) => void;
  onOpenGoogleEvent: (e: React.MouseEvent, req: LogisticsRequest) => void;
  onValidateTransport: (req: LogisticsRequest) => void;
  onRejectTransport: (req: LogisticsRequest) => void;
  onDragStart: (e: React.DragEvent, req: LogisticsRequest) => void;
  onDragEnd: () => void;
  onDropOnDay: (e: React.DragEvent, dateStr: string) => void;
}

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

const getTypeStyles = (type: LogisticsRequest['type']) => {
  switch (type) {
    case 'pickup':
      return {
        label: 'Enlèvement',
        pill: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
        dot: 'bg-amber-400',
        cardBorder: 'border-l-amber-500',
        badge: 'bg-amber-500/20 text-amber-400',
      };
    case 'dropoff':
      return {
        label: 'Retour',
        pill: 'bg-blue-500/20 text-blue-200 border-blue-500/40',
        dot: 'bg-blue-400',
        cardBorder: 'border-l-blue-500',
        badge: 'bg-blue-500/20 text-blue-400',
      };
    case 'usage':
      return {
        label: 'Utilisation',
        pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
        dot: 'bg-emerald-400',
        cardBorder: 'border-l-emerald-500',
        badge: 'bg-emerald-500/20 text-emerald-400',
      };
    case 'pickup_set':
      return {
        label: 'Enl. Plat.',
        pill: 'bg-lime-500/20 text-lime-200 border-lime-500/40',
        dot: 'bg-lime-400',
        cardBorder: 'border-l-lime-500',
        badge: 'bg-lime-500/20 text-lime-400',
      };
    case 'dropoff_set':
      return {
        label: 'Ret. Plat.',
        pill: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40',
        dot: 'bg-cyan-400',
        cardBorder: 'border-l-cyan-500',
        badge: 'bg-cyan-500/20 text-cyan-400',
      };
    default:
      return {
        label: 'Aller-Retour',
        pill: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
        dot: 'bg-purple-400',
        cardBorder: 'border-l-purple-500',
        badge: 'bg-purple-500/20 text-purple-400',
      };
  }
};

export const LogisticsMonthCalendar: React.FC<LogisticsMonthCalendarProps> = ({
  requests,
  pdtDays = [],
  shootingStartDate,
  showDepartmentBadge = true,
  canValidatePendingDate,
  onAddForDate,
  onEditRequest,
  onDeleteRequest,
  onOpenGoogleEvent,
  onValidateTransport,
  onRejectTransport,
  onDragStart,
  onDragEnd,
  onDropOnDay,
}) => {
  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  // Smart initial month: first upcoming request month, or first request month, or today's month
  const initialDateIso = useMemo(() => {
    const sorted = [...requests].filter((r) => Boolean(r.date)).sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = sorted.find((r) => r.date >= todayIso);
    return upcoming?.date || sorted[0]?.date || todayIso;
  }, []); // intentionally only on first mount

  const [currentMonth, setCurrentMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = initialDateIso.split('-').map(Number);
    if (y && m) return { year: y, month: m - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDay, setSelectedDay] = useState<string>(initialDateIso);
  const [showPdtOverlay, setShowPdtOverlay] = useState<boolean>(true);
  const [dragOverIso, setDragOverIso] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // If requests load asynchronously right after mount and current month has 0 requests, jump to first upcoming month once
  const [didAutoJump, setDidAutoJump] = useState(false);
  useEffect(() => {
    if (didAutoJump || requests.length === 0) return;
    const sorted = [...requests].filter((r) => Boolean(r.date)).sort((a, b) => a.date.localeCompare(b.date));
    const first = sorted.find((r) => r.date >= todayIso) || sorted[0];
    if (first?.date) {
      const [y, m] = first.date.split('-').map(Number);
      if (y && m) {
        setCurrentMonth({ year: y, month: m - 1 });
        setSelectedDay(first.date);
      }
    }
    setDidAutoJump(true);
  }, [requests, didAutoJump, todayIso]);

  const filteredRequests = useMemo(() => {
    if (typeFilter === 'ALL') return requests;
    return requests.filter((r) => r.type === typeFilter);
  }, [requests, typeFilter]);

  const requestsByDate = useMemo(() => {
    const map: Record<string, LogisticsRequest[]> = {};
    filteredRequests.forEach((r) => {
      if (!r.date) return;
      if (!map[r.date]) map[r.date] = [];
      map[r.date].push(r);
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => (a.time || '09:00').localeCompare(b.time || '09:00'))
    );
    return map;
  }, [filteredRequests]);

  // Quick month jump pills
  const eventMonths = useMemo(() => {
    const map = new Map<string, { year: number; month: number; count: number; hasPending: boolean }>();
    filteredRequests.forEach((r) => {
      if (!r.date) return;
      const [y, m] = r.date.split('-').map(Number);
      if (!y || !m) return;
      const key = `${y}-${m - 1}`;
      const existing = map.get(key) || { year: y, month: m - 1, count: 0, hasPending: false };
      existing.count += 1;
      if (r.pendingDate) existing.hasPending = true;
      map.set(key, existing);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.year !== b.year ? a.year - b.year : a.month - b.month
    );
  }, [filteredRequests]);

  // PDT overlay lookup
  const pdtByDate = useMemo(() => {
    const map: Record<string, { dayNumber?: number; location?: string; type?: string }> = {};
    const sorted = [...pdtDays].sort((a, b) => a.date.localeCompare(b.date));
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
  }, [pdtDays]);

  // Build Mon -> Sun weeks for currentMonth
  const calendarWeeks = useMemo(() => {
    const { year, month } = currentMonth;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const startOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - startOffset);

    const endOffset = (7 - ((lastDay.getDay() + 6) % 7) - 1 + 7) % 7;
    const gridEnd = new Date(year, month, lastDay.getDate() + endOffset);

    const weeks: { iso: string; day: number; inMonth: boolean; dow: number }[][] = [];
    const cursor = new Date(gridStart);
    while (cursor <= gridEnd) {
      const week: { iso: string; day: number; inMonth: boolean; dow: number }[] = [];
      for (let i = 0; i < 7; i++) {
        week.push({
          iso: toIsoDate(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()),
          day: cursor.getDate(),
          inMonth: cursor.getMonth() === month,
          dow: cursor.getDay(),
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
    }
    return weeks;
  }, [currentMonth]);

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

  const selectedDayRequests = requestsByDate[selectedDay] || [];

  return (
    <div className="space-y-4">
      {/* Filter & Legend Strip */}
      <div className="bg-cinema-800/80 rounded-xl p-3.5 border border-cinema-700 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setTypeFilter('ALL')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
              typeFilter === 'ALL'
                ? 'bg-white text-cinema-900 border-white'
                : 'bg-cinema-900 text-slate-300 border-cinema-700 hover:border-slate-500'
            }`}
          >
            Tous ({requests.length})
          </button>
          {(['pickup', 'usage', 'dropoff', 'roundtrip', 'pickup_set', 'dropoff_set'] as const).map(
            (t) => {
              const count = requests.filter((r) => r.type === t).length;
              if (count === 0 && typeFilter !== t) return null;
              const style = getTypeStyles(t);
              return (
                <button
                  key={t}
                  onClick={() => setTypeFilter(t)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    typeFilter === t
                      ? `${style.pill} ring-1 ring-white/40`
                      : 'bg-cinema-900 text-slate-300 border-cinema-700 hover:border-slate-500'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                  {style.label} ({count})
                </button>
              );
            }
          )}
        </div>

        <button
          onClick={() => setShowPdtOverlay((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
            showPdtOverlay
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
          }`}
          title="Afficher les jours de tournage du PDT"
        >
          <Clapperboard className="h-3.5 w-3.5" />
          PDT
        </button>
      </div>

      {/* Month Controls & Quick Month Jump Pills */}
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
            onClick={() => {
              const [y, m] = todayIso.split('-').map(Number);
              setCurrentMonth({ year: y, month: m - 1 });
              setSelectedDay(todayIso);
            }}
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
                  <span className="text-[10px] px-1.5 rounded-full bg-cinema-800 text-slate-300">
                    {em.count}
                  </span>
                  {em.hasPending && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Monthly Calendar Grid */}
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
            const relWeek = getRelativeWeekNumber(week[0].iso, shootingStartDate);
            return (
              <div
                key={wIdx}
                className="grid grid-cols-[40px_repeat(7,minmax(0,1fr))] sm:grid-cols-[54px_repeat(7,minmax(0,1fr))]"
              >
                <div className="flex items-start justify-center pt-2 text-[10px] font-mono font-bold text-slate-500 bg-cinema-900/40 border-r border-cinema-700/60">
                  {relWeek !== null ? `S${relWeek}` : `S${wIdx + 1}`}
                </div>

                {week.map((cell, dayIdx) => {
                  const dayReqs = requestsByDate[cell.iso] || [];
                  const pdtDay = showPdtOverlay ? pdtByDate[cell.iso] : undefined;
                  const isToday = cell.iso === todayIso;
                  const isSelected = cell.iso === selectedDay;
                  const isWeekend = dayIdx >= 5;
                  const isDragTarget = dragOverIso === cell.iso;
                  const hasSaturdayWarn =
                    cell.dow === 6 &&
                    dayReqs.some((r) => r.type === 'pickup' || r.type === 'dropoff');
                  const hasPending = dayReqs.some((r) => Boolean(r.pendingDate));

                  return (
                    <div
                      key={cell.iso}
                      onClick={() => setSelectedDay(cell.iso)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverIso !== cell.iso) setDragOverIso(cell.iso);
                      }}
                      onDragLeave={() => {
                        if (dragOverIso === cell.iso) setDragOverIso(null);
                      }}
                      onDrop={(e) => {
                        setDragOverIso(null);
                        onDropOnDay(e, cell.iso);
                      }}
                      className={`group min-h-[76px] sm:min-h-[120px] p-1 sm:p-1.5 border-r border-cinema-700/50 last:border-r-0 transition-colors cursor-pointer flex flex-col gap-1 ${
                        !cell.inMonth
                          ? 'bg-slate-950/60 opacity-45'
                          : isWeekend
                            ? 'bg-slate-950/45 hover:bg-slate-900/60'
                            : 'bg-cinema-800/40 hover:bg-cinema-700/30'
                      } ${isSelected ? 'ring-1 ring-inset ring-amber-400/70 bg-amber-500/5' : ''} ${
                        isDragTarget ? 'ring-2 ring-inset ring-amber-400 bg-amber-500/15' : ''
                      }`}
                    >
                      {/* Day number + indicators */}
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
                          {(hasPending || hasSaturdayWarn) && (
                            <AlertTriangle
                              className={`h-3 w-3 shrink-0 ${hasPending ? 'text-red-400' : 'text-amber-400'}`}
                            />
                          )}
                          {pdtDay?.type === 'SHOOT' && pdtDay.dayNumber && (
                            <span
                              className="hidden sm:inline-block text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                              title={`PDT J${pdtDay.dayNumber}${pdtDay.location ? ` · ${pdtDay.location}` : ''}`}
                            >
                              J{pdtDay.dayNumber}
                            </span>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddForDate(cell.iso);
                            }}
                            className="hidden sm:flex opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-400 hover:text-amber-300 hover:bg-cinema-900 transition-opacity"
                            title="Ajouter un transport ce jour"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {/* Desktop Pills */}
                      <div className="hidden sm:flex flex-col gap-1 overflow-hidden">
                        {dayReqs.slice(0, 3).map((req) => {
                          const style = getTypeStyles(req.type);
                          return (
                            <div
                              key={req.id}
                              draggable={!req.pendingDate}
                              onDragStart={(e) => onDragStart(e, req)}
                              onDragEnd={onDragEnd}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDay(cell.iso);
                                if (!req.pendingDate) {
                                  onEditRequest(req);
                                }
                              }}
                              title={`${style.label} · ${req.time || '09:00'} · ${req.location}${req.description ? ` — ${req.description}` : ''}`}
                              className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold border truncate flex items-center gap-1 transition-all hover:brightness-110 ${style.pill} cursor-pointer`}
                            >
                              {req.pendingDate && (
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                              )}
                              <span className="font-mono opacity-80 shrink-0">
                                {req.time ? req.time.slice(0, 5) : ''}
                              </span>
                              <span className="truncate">{req.location}</span>
                            </div>
                          );
                        })}
                        {dayReqs.length > 3 && (
                          <span className="text-[10px] text-amber-300 font-semibold pl-1">
                            +{dayReqs.length - 3} autre{dayReqs.length - 3 > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      {/* Mobile Dots */}
                      <div className="flex sm:hidden flex-wrap gap-1 mt-auto pt-1">
                        {dayReqs.slice(0, 6).map((req) => (
                          <span
                            key={req.id}
                            className={`w-2 h-2 rounded-full ${getTypeStyles(req.type).dot}`}
                          />
                        ))}
                        {dayReqs.length > 6 && (
                          <span className="text-[9px] text-slate-400 font-bold leading-none">
                            +{dayReqs.length - 6}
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

      {/* Selected Day Detail Panel */}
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
              {getRelativeWeekNumber(selectedDay, shootingStartDate) !== null && (
                <span>
                  Semaine {getRelativeWeekNumber(selectedDay, shootingStartDate)}
                </span>
              )}
              {pdtByDate[selectedDay]?.type === 'SHOOT' && (
                <span className="text-emerald-400 font-semibold">
                  • PDT J{pdtByDate[selectedDay].dayNumber}
                  {pdtByDate[selectedDay].location ? ` (${pdtByDate[selectedDay].location})` : ''}
                </span>
              )}
              <span>
                • {selectedDayRequests.length} transport{selectedDayRequests.length > 1 ? 's' : ''}
              </span>
            </div>
          </div>

          <button
            onClick={() => onAddForDate(selectedDay)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter ce jour
          </button>
        </div>

        {selectedDayRequests.length === 0 ? (
          <p className="text-xs text-slate-500 italic py-2">
            Aucun transport matériel planifié à cette date.
          </p>
        ) : (
          <div className="space-y-2.5">
            {selectedDayRequests.map((req) => {
              const style = getTypeStyles(req.type);
              const isSaturday = new Date(`${req.date}T12:00:00`).getDay() === 6;
              const canEdit = !req.pendingDate;
              return (
                <div
                  key={req.id}
                  onClick={() => canEdit && onEditRequest(req)}
                  className={`p-3.5 rounded-xl bg-cinema-900 border border-cinema-700 border-l-4 ${style.cardBorder} ${
                    canEdit ? 'cursor-pointer hover:border-amber-500/60' : ''
                  } transition-colors space-y-2`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded ${style.badge}`}>
                          {getLogisticsTypeLabel(req.type)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 font-bold">
                          <Clock className="h-3 w-3" />
                          {req.time || '09:00'}
                        </span>
                        {showDepartmentBadge && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cinema-800 text-slate-300 border border-cinema-700">
                            {req.department}
                          </span>
                        )}
                        {req.vehicleType && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-cinema-800 text-slate-400">
                            <Truck className="h-3 w-3" />
                            {req.vehicleType}
                          </span>
                        )}
                        {req.linkedSequenceId && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400">
                            SEQ {req.linkedSequenceId}
                          </span>
                        )}
                        {isSaturday && (req.type === 'pickup' || req.type === 'dropoff') && (
                          <span className="inline-flex items-center gap-1 text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 text-[10px] font-bold">
                            <AlertTriangle className="h-3 w-3" /> Samedi
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span>{req.location}</span>
                      </div>

                      {req.description && (
                        <p className="text-xs text-slate-300 leading-relaxed">{req.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={(e) => onOpenGoogleEvent(e, req)}
                        className="p-2 rounded-lg bg-cinema-800 hover:bg-blue-600/30 text-blue-300 border border-cinema-700 transition-colors"
                        title="Ajouter à Google Agenda"
                      >
                        <CalendarPlus className="h-4 w-4" />
                      </button>
                      {canEdit && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditRequest(req);
                          }}
                          className="p-2 rounded-lg bg-cinema-800 hover:bg-cinema-700 text-slate-300 border border-cinema-700 transition-colors"
                          title="Modifier"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                      )}
                      {!req.pendingDate && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteRequest(req.id);
                          }}
                          className="p-2 rounded-lg bg-cinema-800 hover:bg-red-500/20 text-slate-400 hover:text-red-300 border border-cinema-700 transition-colors"
                          title="Supprimer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Pending Date Change Banner */}
                  {req.pendingDate && canValidatePendingDate?.(req) && (
                    <div className="pt-2 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-amber-300 font-semibold">
                        Déplacement proposé au{' '}
                        {new Date(`${req.pendingDate}T12:00:00`).toLocaleDateString('fr-FR', {
                          weekday: 'short',
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onValidateTransport(req);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded-md font-bold"
                        >
                          <Check className="h-3.5 w-3.5" /> Valider
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onRejectTransport(req);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-md font-bold"
                        >
                          <X className="h-3.5 w-3.5" /> Refuser
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
