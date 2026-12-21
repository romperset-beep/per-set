import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  Search,
  Printer,
  Sun,
  Moon,
  Users,
  MapPin,
  Clapperboard,
  Calendar,
  Sparkles,
  Filter,
} from 'lucide-react';
import { CastMember, PDTDay, PDTSequence } from '../types';

interface PDTGridViewProps {
  projectName: string;
  pdtName?: string;
  pdtDays: PDTDay[];
  pdtSequences?: PDTSequence[];
  castMembers?: CastMember[];
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onCloseFullscreen?: () => void;
}

const DOW_SHORT = ['Di', 'Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa'];
const MONTHS_UPPER = [
  'JANVIER', 'FÉVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN',
  'JUILLET', 'AOÛT', 'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DÉCEMBRE',
];

const LOCATION_PALETTE = [
  { bg: 'bg-emerald-600', text: 'text-white', lightBg: 'bg-emerald-500' },
  { bg: 'bg-amber-600', text: 'text-white', lightBg: 'bg-amber-500' },
  { bg: 'bg-sky-600', text: 'text-white', lightBg: 'bg-sky-500' },
  { bg: 'bg-purple-600', text: 'text-white', lightBg: 'bg-purple-500' },
  { bg: 'bg-rose-600', text: 'text-white', lightBg: 'bg-rose-500' },
  { bg: 'bg-teal-600', text: 'text-white', lightBg: 'bg-teal-500' },
  { bg: 'bg-orange-600', text: 'text-white', lightBg: 'bg-orange-500' },
  { bg: 'bg-indigo-600', text: 'text-white', lightBg: 'bg-indigo-500' },
];

interface EnrichedDay {
  raw: PDTDay;
  dateObj: Date;
  dow: number; // 0=Sun..6=Sat
  dowLabel: string;
  dayNum: number;
  monthIndex: number;
  monthLabel: string;
  year: number;
  shootNumber: number | null; // 1..82
  weekNumber: number; // 1..N
  locationLabel: string;
  isNight: boolean;
  isVfx: boolean;
  effectLabel: string;
  intExtLabel: string;
}

export const PDTGridView: React.FC<PDTGridViewProps> = ({
  projectName,
  pdtName,
  pdtDays,
  pdtSequences = [],
  castMembers = [],
  isFullscreen = false,
  onToggleFullscreen,
  onCloseFullscreen,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [density, setDensity] = useState<'COMPACT' | 'NORMAL' | 'COMFORT'>('NORMAL');
  const [paperTheme, setPaperTheme] = useState<boolean>(true); // Classic French Grille PDT white/yellow look!
  const [hideOffDays, setHideOffDays] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [highlightedActor, setHighlightedActor] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<EnrichedDay | null>(null);

  // Build enriched calendar days
  const allEnrichedDays = useMemo<EnrichedDay[]>(() => {
    const sorted = [...(pdtDays || [])].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) return [];

    const firstShoot = sorted.find((d) => d.type === 'SHOOT') || sorted[0];
    const [fy, fm, fd] = firstShoot.date.split('-').map(Number);
    const startUtc = new Date(Date.UTC(fy, fm - 1, fd));
    const startDow = startUtc.getUTCDay() || 7;
    startUtc.setUTCDate(startUtc.getUTCDate() - (startDow - 1)); // Align Monday

    let shootCounter = 0;

    return sorted.map((d) => {
      const [y, m, dd] = d.date.split('-').map(Number);
      const dateObj = new Date(Date.UTC(y, m - 1, dd));
      const dow = dateObj.getUTCDay();
      const diffDays = Math.floor((dateObj.getTime() - startUtc.getTime()) / 86400000);
      const weekNumber = diffDays >= 0 ? Math.floor(diffDays / 7) + 1 : Math.floor(diffDays / 7);

      const isShoot = d.type === 'SHOOT';
      if (isShoot) shootCounter += 1;

      const textBlob = `${d.notes || ''} ${d.set || ''} ${d.linkedLocation || ''} ${d.location || ''}`;
      const isNight = /\b(E\/N|I\/N|NUIT|N\/J|J\/N)\b/i.test(textBlob);
      const isVfx = /\b(VFX|FOND VERT|CGI|BLUE SCREEN|GREEN SCREEN)\b/i.test(textBlob);

      let intExtLabel = '';
      if (/\b(E\/I|I\/E)\b/i.test(textBlob)) intExtLabel = 'E/I';
      else if (/\bINT\b|\bI\/J\b|\bI\/N\b/i.test(textBlob)) intExtLabel = 'I';
      else if (/\bEXT\b|\bE\/J\b|\bE\/N\b/i.test(textBlob)) intExtLabel = 'E';
      else if (isShoot) intExtLabel = 'E/I';

      let effectLabel = '';
      if (/\bJ\/N\b|\bN\/J\b/i.test(textBlob)) effectLabel = 'J/N';
      else if (isNight) effectLabel = 'N';
      else if (/\bJ\/S\b/i.test(textBlob)) effectLabel = 'J/S';
      else if (isShoot) effectLabel = 'J';

      const loc =
        d.type === 'OFF'
          ? ''
          : d.type === 'TRAVEL'
            ? 'VOYAGE'
            : (d.linkedLocation || d.location || '').trim();

      return {
        raw: d,
        dateObj,
        dow,
        dowLabel: DOW_SHORT[dow],
        dayNum: dd,
        monthIndex: m - 1,
        monthLabel: MONTHS_UPPER[m - 1],
        year: y,
        shootNumber: isShoot ? shootCounter : null,
        weekNumber,
        locationLabel: loc,
        isNight,
        isVfx,
        effectLabel,
        intExtLabel,
      };
    });
  }, [pdtDays]);

  const visibleDays = useMemo(() => {
    if (!hideOffDays) return allEnrichedDays;
    return allEnrichedDays.filter((d) => d.raw.type !== 'OFF');
  }, [allEnrichedDays, hideOffDays]);

  // Build sequence detail lookup (to know if individual sequences are Night/VFX)
  const seqById = useMemo(() => {
    const map: Record<string, PDTSequence> = {};
    pdtSequences.forEach((s) => {
      if (s.id) map[s.id] = s;
    });
    return map;
  }, [pdtSequences]);

  // Compute colSpan groups for Weeks, Months, Locations
  const weekGroups = useMemo(() => {
    const groups: { weekNumber: number; span: number; firstDate: string }[] = [];
    visibleDays.forEach((d) => {
      const last = groups[groups.length - 1];
      if (last && last.weekNumber === d.weekNumber) {
        last.span += 1;
      } else {
        groups.push({ weekNumber: d.weekNumber, span: 1, firstDate: d.raw.date });
      }
    });
    return groups;
  }, [visibleDays]);

  const monthGroups = useMemo(() => {
    const groups: { key: string; label: string; year: number; span: number; firstDate: string }[] = [];
    visibleDays.forEach((d) => {
      const key = `${d.year}-${d.monthIndex}`;
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.span += 1;
      } else {
        groups.push({
          key,
          label: d.monthLabel,
          year: d.year,
          span: 1,
          firstDate: d.raw.date,
        });
      }
    });
    return groups;
  }, [visibleDays]);

  const locationColorMap = useMemo(() => {
    const map: Record<string, (typeof LOCATION_PALETTE)[number]> = {};
    let idx = 0;
    visibleDays.forEach((d) => {
      if (!d.locationLabel || d.locationLabel === 'VOYAGE') return;
      if (!map[d.locationLabel]) {
        map[d.locationLabel] = LOCATION_PALETTE[idx % LOCATION_PALETTE.length];
        idx += 1;
      }
    });
    return map;
  }, [visibleDays]);

  const locationGroups = useMemo(() => {
    const groups: { label: string; span: number; isOff: boolean; isTravel: boolean }[] = [];
    visibleDays.forEach((d) => {
      const isOff = d.raw.type === 'OFF';
      const isTravel = d.raw.type === 'TRAVEL';
      const label = isOff ? '' : d.locationLabel;
      const last = groups[groups.length - 1];
      if (last && last.label === label && last.isOff === isOff && last.isTravel === isTravel) {
        last.span += 1;
      } else {
        groups.push({ label, span: 1, isOff, isTravel });
      }
    });
    return groups;
  }, [visibleDays]);

  // Build ordered Cast list with appearance counts
  const castRows = useMemo(() => {
    interface CastRow {
      key: string;
      num: string;
      role: string;
      actor: string;
      matchTokens: string[];
      totalDays: number;
    }

    const rowsMap = new Map<string, CastRow>();
    const orderedKeys: string[] = [];

    const addOrGetRow = (roleRaw: string, actorRaw?: string, numberRaw?: string) => {
      const role = roleRaw.trim();
      const actor = (actorRaw || '').trim();
      const key = role.toLowerCase();
      if (!key) return null;
      if (!rowsMap.has(key)) {
        const tokens = [role, actor, actor ? `${role} (${actor})` : '', actor ? `${actor} - ${role}` : '']
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        rowsMap.set(key, {
          key,
          num: numberRaw?.trim() || String(orderedKeys.length + 1),
          role,
          actor,
          matchTokens: tokens,
          totalDays: 0,
        });
        orderedKeys.push(key);
      }
      return rowsMap.get(key)!;
    };

    // 1. Seed from structured CastMember[] first (preserves official N° + Role + Actor!)
    (castMembers || []).forEach((cm) => {
      if (cm?.role || cm?.actor) {
        addOrGetRow(cm.role || cm.actor, cm.actor, cm.number);
      }
    });

    // 2. Count presences across all shooting days (and add any cast string not in castMembers)
    allEnrichedDays.forEach((d) => {
      if (d.raw.type === 'OFF') return;
      const dayCastSet = new Set((d.raw.cast || []).map((c) => c.trim().toLowerCase()).filter(Boolean));
      dayCastSet.forEach((token) => {
        let matched = false;
        for (const row of rowsMap.values()) {
          if (row.matchTokens.includes(token)) {
            row.totalDays += 1;
            matched = true;
            break;
          }
        }
        if (!matched) {
          const original = (d.raw.cast || []).find((c) => c.trim().toLowerCase() === token) || token;
          const row = addOrGetRow(original);
          if (row) row.totalDays += 1;
        }
      });
    });

    const rows = orderedKeys.map((k) => rowsMap.get(k)!);
    const active = rows.filter((r) => r.totalDays > 0);
    const list = active.length > 0 ? active : rows;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    const matchingCast = list.filter(
      (r) => r.role.toLowerCase().includes(q) || r.actor.toLowerCase().includes(q) || r.num.toLowerCase() === q
    );
    return matchingCast.length > 0 ? matchingCast : list;
  }, [castMembers, allEnrichedDays, searchQuery]);

  // Highlight matching days when searching for a decor / location / sequence
  const matchingDaySet = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return new Set<string>();
    const set = new Set<string>();
    visibleDays.forEach((d) => {
      const blob = [
        d.raw.date,
        d.raw.set,
        d.raw.location,
        d.raw.linkedLocation,
        d.raw.notes,
        ...(d.raw.sequences || []),
        ...(d.raw.cast || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (blob.includes(q)) set.add(d.raw.date);
    });
    return set;
  }, [visibleDays, searchQuery]);

  const scrollToDate = (dateStr: string) => {
    const el = scrollContainerRef.current?.querySelector(`[data-pdt-col="${dateStr}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const colWidthClass =
    density === 'COMPACT'
      ? 'w-[42px] min-w-[42px] max-w-[42px]'
      : density === 'COMFORT'
        ? 'w-[76px] min-w-[76px] max-w-[76px]'
        : 'w-[56px] min-w-[56px] max-w-[56px]';

  const offColWidthClass =
    density === 'COMPACT'
      ? 'w-[22px] min-w-[22px] max-w-[22px]'
      : 'w-[28px] min-w-[28px] max-w-[28px]';

  // Theme tokens (Paper classic French Grille vs Dark Cinema)
  const T = paperTheme
    ? {
        shell: 'bg-white text-slate-900 border-slate-300',
        toolbar: 'bg-slate-100 border-slate-300 text-slate-800',
        border: 'border-slate-300',
        borderStrong: 'border-slate-500',
        stickyBg: 'bg-white',
        stickyAlt: 'bg-slate-50',
        headerBg: 'bg-slate-900 text-white',
        subHeaderBg: 'bg-slate-200 text-slate-900',
        offBg: 'bg-slate-200/80 text-slate-400',
        cellBg: 'bg-white',
        rowHover: 'hover:bg-amber-50',
        seqDay: 'bg-yellow-300 text-slate-950 border-yellow-500/60',
        seqNight: 'bg-sky-500 text-white border-sky-600',
        seqVfx: 'bg-purple-500 text-white border-purple-600',
        castHit: 'bg-amber-100 text-slate-950 font-bold',
        castHitHighlight: 'bg-amber-400 text-slate-950 font-black',
      }
    : {
        shell: 'bg-cinema-900 text-white border-cinema-700',
        toolbar: 'bg-cinema-800 border-cinema-700 text-slate-200',
        border: 'border-cinema-700',
        borderStrong: 'border-slate-500',
        stickyBg: 'bg-cinema-900',
        stickyAlt: 'bg-cinema-800/95',
        headerBg: 'bg-slate-950 text-white',
        subHeaderBg: 'bg-cinema-800 text-slate-200',
        offBg: 'bg-cinema-950/90 text-slate-600',
        cellBg: 'bg-cinema-900/60',
        rowHover: 'hover:bg-cinema-800/80',
        seqDay: 'bg-yellow-400/90 text-slate-950 border-yellow-500',
        seqNight: 'bg-sky-600 text-white border-sky-400',
        seqVfx: 'bg-purple-600 text-white border-purple-400',
        castHit: 'bg-amber-500/20 text-amber-200 font-bold',
        castHitHighlight: 'bg-amber-500 text-cinema-950 font-black',
      };

  const totalShootDays = allEnrichedDays.filter((d) => d.shootNumber !== null).length;

  const content = (
    <div
      className={`flex flex-col border rounded-xl overflow-hidden shadow-2xl ${T.shell} ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none border-0' : 'max-h-[82vh]'
      }`}
    >
      {/* Top Toolbar */}
      <div
        className={`p-3 border-b flex flex-col gap-2.5 shrink-0 print:hidden ${T.toolbar}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0">
              <Clapperboard className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base truncate">
                Grille PDT — {projectName}
              </h3>
              <p className={`text-[11px] truncate ${paperTheme ? 'text-slate-600' : 'text-slate-400'}`}>
                {pdtName || 'Plan de Travail'} · {totalShootDays} jours de tournage · {castRows.length} rôles
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Search */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Séquence, décor, rôle..."
                className={`pl-8 pr-7 py-1.5 rounded-lg text-xs border w-44 sm:w-52 focus:outline-none focus:border-emerald-500 ${
                  paperTheme
                    ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                    : 'bg-cinema-900 border-cinema-700 text-white placeholder:text-slate-500'
                }`}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Density */}
            <div
              className={`flex rounded-lg p-0.5 border text-[11px] font-bold ${
                paperTheme ? 'bg-slate-200 border-slate-300' : 'bg-cinema-900 border-cinema-700'
              }`}
            >
              {(['COMPACT', 'NORMAL', 'COMFORT'] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => setDensity(d)}
                  className={`px-2 py-1 rounded transition-colors ${
                    density === d
                      ? 'bg-emerald-600 text-white'
                      : paperTheme
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {d === 'COMPACT' ? 'S' : d === 'NORMAL' ? 'M' : 'L'}
                </button>
              ))}
            </div>

            {/* Hide OFF toggle */}
            <button
              onClick={() => setHideOffDays((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                hideOffDays
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : paperTheme
                    ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    : 'bg-cinema-900 text-slate-300 border-cinema-700 hover:text-white'
              }`}
              title="Masquer les week-ends et jours OFF"
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{hideOffDays ? 'Tournage seul' : 'Avec OFF'}</span>
            </button>

            {/* Paper / Dark toggle */}
            <button
              onClick={() => setPaperTheme((v) => !v)}
              className={`p-1.5 rounded-lg border transition-colors ${
                paperTheme
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  : 'bg-cinema-900 text-amber-300 border-cinema-700 hover:text-white'
              }`}
              title={paperTheme ? 'Passer en mode sombre' : 'Passer en mode feuille PDT papier'}
            >
              {paperTheme ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>

            {/* Print */}
            <button
              onClick={() => window.print()}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                paperTheme
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  : 'bg-cinema-900 text-slate-200 border-cinema-700 hover:text-white'
              }`}
              title="Imprimer / Enregistrer en PDF (paysage)"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Imprimer</span>
            </button>

            {/* Fullscreen toggle */}
            {onToggleFullscreen && !isFullscreen && (
              <button
                onClick={onToggleFullscreen}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                title="Ouvrir en plein écran"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Plein écran</span>
              </button>
            )}

            {isFullscreen && onCloseFullscreen && (
              <button
                onClick={onCloseFullscreen}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white transition-colors"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Fermer
              </button>
            )}
          </div>
        </div>

        {/* Quick Jump by Month & Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className={`text-[10px] font-bold uppercase mr-1 ${paperTheme ? 'text-slate-500' : 'text-slate-400'}`}>
              Aller au mois :
            </span>
            {monthGroups.map((mg) => (
              <button
                key={mg.key}
                onClick={() => scrollToDate(mg.firstDate)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors ${
                  paperTheme
                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-emerald-50 hover:border-emerald-500'
                    : 'bg-cinema-900 border-cinema-700 text-slate-300 hover:border-emerald-500 hover:text-white'
                }`}
              >
                {mg.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-yellow-300 border border-yellow-500" />
              Jour
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
              Nuit
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" />
              VFX
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
              Voyage
            </span>
            {highlightedActor && (
              <button
                onClick={() => setHighlightedActor(null)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold"
              >
                Filtre : {highlightedActor}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Scrollable Matrix */}
      <div ref={scrollContainerRef} className="flex-1 overflow-auto relative">
        <table className="border-collapse text-[11px] select-none w-max">
          {/* STICKY TOP HEADER BANDS */}
          <thead className="sticky top-0 z-20 shadow-sm">
            {/* Row 1: JOURS DE TOURNAGE */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-1 font-extrabold uppercase tracking-wider border-r-2 border-b ${T.borderStrong} ${T.headerBg}`}
              >
                Jours de tournage
              </th>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const isTravel = d.raw.type === 'TRAVEL';
                const isMatch = matchingDaySet.has(d.raw.date);
                return (
                  <th
                    key={`jt_${d.raw.date}`}
                    data-pdt-col={d.raw.date}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b text-center font-extrabold py-1 cursor-pointer transition-colors ${T.border} ${
                      isOff ? offColWidthClass : colWidthClass
                    } ${
                      isMatch
                        ? 'bg-emerald-500 text-white'
                        : isTravel
                          ? 'bg-amber-500 text-slate-950'
                          : isOff
                            ? T.offBg
                            : T.headerBg
                    }`}
                    title={`Cliquer pour voir le détail du ${d.raw.date}`}
                  >
                    {d.shootNumber !== null ? d.shootNumber : isTravel ? 'VOY' : ''}
                  </th>
                );
              })}
            </tr>

            {/* Row 2: SEMAINES */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-1 font-bold uppercase tracking-wider border-r-2 border-b ${T.borderStrong} ${T.subHeaderBg}`}
              >
                Semaines
              </th>
              {weekGroups.map((wg, idx) => (
                <th
                  key={`wk_${wg.weekNumber}_${idx}`}
                  colSpan={wg.span}
                  className={`border-r-2 border-b text-center font-extrabold uppercase tracking-wide py-1 ${T.borderStrong} ${T.subHeaderBg}`}
                >
                  Semaine {wg.weekNumber}
                </th>
              ))}
            </tr>

            {/* Row 3: MOIS */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-0.5 font-bold uppercase tracking-wider border-r-2 border-b ${T.borderStrong} ${T.stickyAlt}`}
              >
                Mois
              </th>
              {monthGroups.map((mg) => (
                <th
                  key={`mo_${mg.key}`}
                  colSpan={mg.span}
                  className={`border-r-2 border-b text-center font-extrabold uppercase tracking-widest py-0.5 text-[10px] ${T.borderStrong} ${
                    paperTheme ? 'bg-amber-100 text-slate-900' : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {mg.label} {mg.year}
                </th>
              ))}
            </tr>

            {/* Row 4: JOURS (Lu Ma Me Je Ve Sa Di) */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-0.5 font-bold uppercase border-r-2 border-b ${T.borderStrong} ${T.stickyBg}`}
              >
                Jours
              </th>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const isWeekend = d.dow === 0 || d.dow === 6;
                return (
                  <th
                    key={`dow_${d.raw.date}`}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b text-center font-bold py-0.5 cursor-pointer ${T.border} ${
                      isOff || isWeekend ? T.offBg : T.stickyBg
                    }`}
                  >
                    {d.dowLabel}
                  </th>
                );
              })}
            </tr>

            {/* Row 5: DATES */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-0.5 font-bold uppercase border-r-2 border-b ${T.borderStrong} ${T.stickyBg}`}
              >
                Dates
              </th>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                return (
                  <th
                    key={`dt_${d.raw.date}`}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b text-center font-mono font-bold py-0.5 cursor-pointer ${T.border} ${
                      isOff ? T.offBg : T.stickyBg
                    }`}
                  >
                    {d.dayNum}
                  </th>
                );
              })}
            </tr>

            {/* Row 6: LIEUX / BLOCS (color-coded merged headers like AIX / MARSEILLE / MALTE) */}
            <tr>
              <th
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-1 font-bold uppercase border-r-2 border-b-2 ${T.borderStrong} ${T.stickyAlt}`}
              >
                Lieux / Blocs
              </th>
              {locationGroups.map((lg, idx) => {
                const palette = lg.label ? locationColorMap[lg.label] : undefined;
                return (
                  <th
                    key={`loc_${idx}`}
                    colSpan={lg.span}
                    className={`border-r border-b-2 text-center font-extrabold uppercase text-[10px] py-1 px-1 truncate max-w-0 ${T.borderStrong} ${
                      lg.isOff
                        ? T.offBg
                        : lg.isTravel
                          ? 'bg-amber-500 text-slate-950'
                          : palette
                            ? `${palette.bg} ${palette.text}`
                            : T.subHeaderBg
                    }`}
                    title={lg.label}
                  >
                    {lg.label}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {/* Row 7: DÉCORS (Rotated vertical text — signature French Grille PDT look!) */}
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-10 text-right pr-3 font-extrabold uppercase tracking-wider border-r-2 border-b align-middle ${T.borderStrong} ${T.stickyBg}`}
              >
                <div>Décors</div>
                <div className={`text-[9px] font-normal mt-0.5 ${paperTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                  (clic sur un jour = détail)
                </div>
              </td>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const isTravel = d.raw.type === 'TRAVEL';
                const decorText = isTravel
                  ? `VOYAGE ${d.raw.set || d.raw.location || ''}`.trim()
                  : d.raw.set || d.raw.location || '';
                return (
                  <td
                    key={`dec_${d.raw.date}`}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b p-1 align-bottom cursor-pointer transition-colors ${T.border} ${
                      isOff ? T.offBg : isTravel ? 'bg-amber-500/15' : T.cellBg
                    } ${matchingDaySet.has(d.raw.date) ? 'ring-2 ring-inset ring-emerald-500' : ''}`}
                    title={decorText}
                  >
                    {!isOff && decorText && (
                      <div
                        className="mx-auto max-h-[190px] overflow-hidden text-[10px] font-semibold leading-tight"
                        style={{
                          writingMode: 'vertical-rl',
                          transform: 'rotate(180deg)',
                        }}
                      >
                        {decorText}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Row 8: N° SÉQUENCES (Stacked colored pills: Yellow Day / Blue Night / Purple VFX) */}
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-10 text-right pr-3 py-2 font-extrabold uppercase tracking-wider border-r-2 border-b align-top ${T.borderStrong} ${T.stickyAlt}`}
              >
                N° Séquences
              </td>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const seqs = d.raw.sequences || [];
                return (
                  <td
                    key={`seq_${d.raw.date}`}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b p-0.5 align-top cursor-pointer ${T.border} ${
                      isOff ? T.offBg : T.cellBg
                    }`}
                  >
                    {!isOff && seqs.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        {seqs.map((sq, sIdx) => {
                          const meta = seqById[sq];
                          const seqNight =
                            d.isNight || (meta?.decor && /NUIT|E\/N|I\/N/i.test(meta.decor));
                          const seqVfx =
                            d.isVfx || (meta?.decor && /VFX|FOND VERT/i.test(meta.decor));
                          const cls = seqNight ? T.seqNight : seqVfx ? T.seqVfx : T.seqDay;
                          return (
                            <div
                              key={`${sq}_${sIdx}`}
                              className={`text-center font-extrabold text-[10px] leading-tight py-0.5 px-0.5 rounded-[2px] border truncate ${cls}`}
                              title={`Séq. ${sq}${meta?.decor ? ` — ${meta.decor}` : ''}`}
                            >
                              {sq}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Row 9: INT/EXT & EFFETS */}
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-10 text-right pr-3 py-1 font-bold uppercase border-r-2 border-b ${T.borderStrong} ${T.stickyBg}`}
              >
                Int/Ext · Effet
              </td>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                return (
                  <td
                    key={`eff_${d.raw.date}`}
                    className={`border-r border-b text-center py-1 text-[10px] font-bold ${T.border} ${
                      isOff
                        ? T.offBg
                        : d.isNight
                          ? paperTheme
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-sky-950/60 text-sky-300'
                          : T.cellBg
                    }`}
                  >
                    {!isOff && d.shootNumber !== null && (
                      <div className="leading-tight">
                        <div>{d.intExtLabel}</div>
                        <div className={d.isNight ? 'text-sky-600 dark:text-sky-300 font-extrabold' : 'opacity-75'}>
                          {d.effectLabel}
                        </div>
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Row 10: FIGURANTS / CASCADES / VFX */}
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-10 text-right pr-3 py-1 font-bold uppercase border-r-2 border-b-2 ${T.borderStrong} ${T.stickyAlt}`}
              >
                Figu / SFX / Notes
              </td>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const parts = [
                  d.raw.extras ? `F:${d.raw.extras}` : '',
                  d.raw.stunts ? `C:${d.raw.stunts}` : '',
                  d.isVfx ? 'VFX' : '',
                ].filter(Boolean);
                return (
                  <td
                    key={`inf_${d.raw.date}`}
                    onClick={() => setSelectedDay(d)}
                    className={`border-r border-b-2 text-center py-1 px-0.5 text-[9px] font-semibold cursor-pointer ${T.borderStrong} ${
                      isOff ? T.offBg : T.cellBg
                    }`}
                    title={d.raw.notes || parts.join(' · ')}
                  >
                    {!isOff && parts.length > 0 && (
                      <div className="truncate">{parts.join(' ')}</div>
                    )}
                  </td>
                );
              })}
            </tr>

            {/* CAST SECTION HEADER */}
            <tr className={T.headerBg}>
              <th
                className={`sticky left-0 z-10 w-[34px] min-w-[34px] py-1.5 text-center border-r border-b font-extrabold ${T.border} ${T.headerBg}`}
              >
                N°
              </th>
              <th
                className={`sticky left-[34px] z-10 w-[180px] min-w-[180px] max-w-[200px] py-1.5 px-2 text-left border-r border-b font-extrabold uppercase ${T.border} ${T.headerBg}`}
              >
                Comédiens / Rôles
              </th>
              <th
                className={`sticky left-[214px] z-10 w-[40px] min-w-[40px] py-1.5 text-center border-r-2 border-b font-extrabold ${T.borderStrong} ${T.headerBg}`}
                title="Total jours"
              >
                J.
              </th>
              {visibleDays.map((d) => {
                const isOff = d.raw.type === 'OFF';
                const count = (d.raw.cast || []).length;
                return (
                  <th
                    key={`cc_${d.raw.date}`}
                    className={`border-r border-b text-center font-extrabold py-1.5 ${T.border} ${
                      isOff ? T.offBg : T.headerBg
                    }`}
                  >
                    {!isOff && count > 0 ? count : ''}
                  </th>
                );
              })}
            </tr>

            {/* CAST MATRIX ROWS */}
            {castRows.map((actor, rIdx) => {
              const displayLabel = actor.actor ? `${actor.role} · ${actor.actor}` : actor.role;
              const isHighlighted = highlightedActor === actor.role || highlightedActor === displayLabel;
              return (
                <tr
                  key={actor.key}
                  onClick={() =>
                    setHighlightedActor((prev) => (prev === actor.role ? null : actor.role))
                  }
                  className={`cursor-pointer transition-colors ${T.rowHover} ${
                    isHighlighted
                      ? paperTheme
                        ? 'bg-amber-100/90'
                        : 'bg-amber-500/15'
                      : rIdx % 2 === 1
                        ? paperTheme
                          ? 'bg-slate-50/70'
                          : 'bg-cinema-800/30'
                        : ''
                  }`}
                >
                  <td
                    className={`sticky left-0 z-10 text-center font-mono font-bold py-1 border-r border-b ${T.border} ${
                      isHighlighted
                        ? 'bg-amber-400 text-slate-950'
                        : rIdx % 2 === 1
                          ? T.stickyAlt
                          : T.stickyBg
                    }`}
                  >
                    {actor.num}
                  </td>
                  <td
                    className={`sticky left-[34px] z-10 px-2 py-1 border-r border-b truncate max-w-[180px] ${T.border} ${
                      isHighlighted
                        ? 'bg-amber-300 text-slate-950 font-extrabold'
                        : rIdx % 2 === 1
                          ? T.stickyAlt
                          : T.stickyBg
                    }`}
                    title={displayLabel}
                  >
                    <div className="font-bold truncate leading-tight">{actor.role}</div>
                    {actor.actor && (
                      <div className={`text-[9px] truncate leading-tight ${isHighlighted ? 'text-slate-800' : paperTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                        {actor.actor}
                      </div>
                    )}
                  </td>
                  <td
                    className={`sticky left-[214px] z-10 text-center font-mono font-bold py-1 border-r-2 border-b ${T.borderStrong} ${
                      isHighlighted
                        ? 'bg-amber-400 text-slate-950'
                        : rIdx % 2 === 1
                          ? T.stickyAlt
                          : T.stickyBg
                    }`}
                  >
                    {actor.totalDays}
                  </td>

                  {visibleDays.map((d) => {
                    const isOff = d.raw.type === 'OFF';
                    const isPresent =
                      !isOff &&
                      (d.raw.cast || []).some((c) => actor.matchTokens.includes(c.trim().toLowerCase()));
                    return (
                      <td
                        key={`${actor.key}_${d.raw.date}`}
                        className={`border-r border-b text-center py-0.5 font-mono text-[10px] ${T.border} ${
                          isOff
                            ? T.offBg
                            : isPresent
                              ? isHighlighted
                                ? T.castHitHighlight
                                : T.castHit
                              : ''
                        }`}
                      >
                        {isPresent ? actor.num : ''}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>

          {/* REPEAT FOOTER (Classic French Grille PDT bottom reference!) */}
          <tfoot className="sticky bottom-0 z-20">
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-1 font-bold uppercase border-r-2 border-t-2 ${T.borderStrong} ${T.subHeaderBg}`}
              >
                Dates
              </td>
              {visibleDays.map((d) => (
                <td
                  key={`fdt_${d.raw.date}`}
                  className={`border-r border-t-2 text-center font-mono font-bold py-0.5 text-[10px] ${T.borderStrong} ${
                    d.raw.type === 'OFF' ? T.offBg : T.subHeaderBg
                  }`}
                >
                  {d.dowLabel} {d.dayNum}
                </td>
              ))}
            </tr>
            <tr>
              <td
                colSpan={3}
                className={`sticky left-0 z-30 text-right pr-3 py-1 font-extrabold uppercase border-r-2 border-t ${T.borderStrong} ${T.headerBg}`}
              >
                Jours de tournage
              </td>
              {visibleDays.map((d) => (
                <td
                  key={`fjt_${d.raw.date}`}
                  className={`border-r border-t text-center font-extrabold py-1 ${T.border} ${
                    d.raw.type === 'OFF'
                      ? T.offBg
                      : d.raw.type === 'TRAVEL'
                        ? 'bg-amber-500 text-slate-950'
                        : T.headerBg
                  }`}
                >
                  {d.shootNumber !== null ? d.shootNumber : d.raw.type === 'TRAVEL' ? 'VOY' : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Selected Day Inspector Modal */}
      {selectedDay && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm print:hidden"
          onClick={() => setSelectedDay(null)}
        >
          <div
            className="bg-cinema-800 text-white rounded-xl border border-cinema-700 shadow-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-4 animate-in fade-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedDay.shootNumber !== null && (
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-xs font-extrabold">
                      JOUR {selectedDay.shootNumber}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-cinema-900 border border-cinema-700 text-slate-300 text-xs font-bold">
                    Semaine {selectedDay.weekNumber}
                  </span>
                  {selectedDay.isNight && (
                    <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-bold">
                      NUIT
                    </span>
                  )}
                  {selectedDay.isVfx && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-xs font-bold">
                      <Sparkles className="h-3 w-3" /> VFX
                    </span>
                  )}
                </div>
                <h4 className="text-lg font-bold mt-2 capitalize flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-emerald-400" />
                  {new Date(`${selectedDay.raw.date}T12:00:00`).toLocaleDateString('fr-FR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </h4>
              </div>
              <button
                onClick={() => setSelectedDay(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedDay.locationLabel && (
              <div className="flex items-center gap-2 text-sm text-emerald-300 font-semibold">
                <MapPin className="h-4 w-4 shrink-0" />
                <span>{selectedDay.locationLabel}</span>
              </div>
            )}

            {selectedDay.raw.set && (
              <div className="bg-cinema-900/80 rounded-lg p-3 border border-cinema-700">
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Décors</div>
                <p className="text-sm text-white leading-relaxed">{selectedDay.raw.set}</p>
              </div>
            )}

            {selectedDay.raw.sequences && selectedDay.raw.sequences.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                  Séquences ({selectedDay.raw.sequences.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDay.raw.sequences.map((sq, idx) => (
                    <span
                      key={`${sq}_${idx}`}
                      className={`px-2 py-0.5 rounded text-xs font-extrabold ${
                        selectedDay.isNight
                          ? 'bg-sky-500 text-white'
                          : 'bg-yellow-300 text-slate-950'
                      }`}
                    >
                      {sq}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedDay.raw.cast && selectedDay.raw.cast.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5 flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  Comédiens / Rôles ({selectedDay.raw.cast.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDay.raw.cast.map((c) => (
                    <button
                      key={c}
                      onClick={() => {
                        setHighlightedActor(c);
                        setSelectedDay(null);
                      }}
                      className="px-2 py-1 rounded-md bg-cinema-900 border border-cinema-700 hover:border-amber-400 text-xs text-slate-200 transition-colors"
                      title="Surligner tous les jours de ce rôle dans la grille"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(selectedDay.raw.extras || selectedDay.raw.stunts || selectedDay.raw.notes) && (
              <div className="bg-cinema-900/80 rounded-lg p-3 border border-cinema-700 space-y-1 text-xs text-slate-300">
                {selectedDay.raw.extras && (
                  <div>
                    <strong className="text-slate-400">Figuration :</strong> {selectedDay.raw.extras}
                  </div>
                )}
                {selectedDay.raw.stunts && (
                  <div>
                    <strong className="text-slate-400">Cascades :</strong> {selectedDay.raw.stunts}
                  </div>
                )}
                {selectedDay.raw.notes && (
                  <div>
                    <strong className="text-slate-400">Notes :</strong> {selectedDay.raw.notes}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return content;
};
