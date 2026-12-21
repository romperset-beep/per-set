import * as XLSX from 'xlsx';
import { CastMember, PDTDay, PDTSequence } from '../types';
import { eachDayOfInterval, format, isWeekend, parseISO } from 'date-fns';

// COLUMNS DEFINITION
const COLS = {
    DATE: "Date (JJ/MM/AAAA)",
    TYPE: "Type (Tournage/Prépa/Off)",
    SEQUENCES: "Séquences (séparées par virgules)",
    DECORS: "Décors",
    LIEUX: "Lieux / Ville",
    CAST: "Comédiens (Noms ou IDs)",
    FIGU: "Figuration (Nombre/Détails)",
    NOTES: "Notes Logistique"
};

// Demo Data Constants
const DEMO_CAST = ["Jean Dujardin", "Marion Cotillard", "Omar Sy", "Léa Seydoux", "Vincent Cassel", "Audrey Tautou", "Gilles Lellouche", "Camille Cottin", "François Civil", "Adèle Exarchopoulos"];
const DEMO_SETS = ["INT. CUISINE", "EXT. RUE", "INT. SALON", "EXT. PARC", "INT. BUREAU", "EXT. FORÊT", "INT. CHAMBRE", "INT. VOITURE"];
const DEMO_LOCATIONS = ["Paris 18", "Studio A", "Bois de Vincennes", "Versailles", "Aubervilliers", "Montmartre"];
const DEMO_NOTES = ["Besoin camion machino", "Cantine décalée 13h", "Silence demandé (voisins)", "Cascadeur requis", "Pluie artificielle", "Gros dispositif lumière"];


export const generatePDTTemplate = (startDate?: string, endDate?: string, demoMode: boolean = false) => {
    // 1. Create Data with Headers
    const headers = [
        COLS.DATE,
        COLS.TYPE,
        COLS.SEQUENCES,
        COLS.DECORS,
        COLS.LIEUX,
        COLS.CAST,
        COLS.FIGU,
        COLS.NOTES
    ];

    const data: any[][] = [headers];

    if (startDate && endDate) {
        try {
            // Check if dates are already ISO strings (YYYY-MM-DD) or Date objects
            // The project context usually stores them as YYYY-MM-DD strings
            const start = typeof startDate === 'string' ? parseISO(startDate) : startDate;
            const end = typeof endDate === 'string' ? parseISO(endDate) : endDate;

            // Generate range
            const days = eachDayOfInterval({ start, end });

            // Demo Mode Preparation
            const allDays = days.filter(d => !isWeekend(d));
            const totalShootDays = allDays.length;

            // Calculate sequences needed for FULL coverage (~2.5 per day avg minimum)
            const totalSequences = Math.max(130, Math.ceil(totalShootDays * 3));

            // Sequence Pool
            let remainingSequences = demoMode ? Array.from({ length: totalSequences }, (_, i) => i + 1) : [];
            let remainingShootDays = totalShootDays;

            let totalExtrasUsed = 0;
            const targetExtras = 100;

            days.forEach((day: Date) => {
                const dateStr = format(day, "dd/MM/yyyy");
                const isWE = isWeekend(day);
                // Default logic: Weekend = OFF, Weekday = Tournage
                const type = isWE ? "OFF" : "Tournage";

                let seqs = "";
                let decors = "";
                let lieux = "";
                let cast = "";
                let figu = "";
                let notes = "";

                if (demoMode && !isWE) {
                    // 1. Assign Sequences Dynamically
                    // Calculate target for this day to ensure we reach the end with sequences
                    const baseTarget = Math.ceil(remainingSequences.length / remainingShootDays);
                    // Add randomness: +/- 1 around the target (min 1)
                    let seqCount = baseTarget + (Math.random() < 0.5 ? -1 : 1);

                    // Clamp to valid range
                    if (seqCount < 1) seqCount = 1;
                    if (seqCount > remainingSequences.length) seqCount = remainingSequences.length;

                    // Consume sequences
                    const daySeqs = remainingSequences.splice(0, seqCount);
                    seqs = daySeqs.join(", ");

                    // Decrement remaining days
                    remainingShootDays--;

                    // 2. Assign random Decor
                    decors = DEMO_SETS[Math.floor(Math.random() * DEMO_SETS.length)];

                    // 3. Assign random Location
                    lieux = DEMO_LOCATIONS[Math.floor(Math.random() * DEMO_LOCATIONS.length)];

                    // 4. Assign random Cast (2 to 5 actors)
                    const castCount = Math.floor(Math.random() * 4) + 2;
                    // Shuffle and pick
                    const shuffledCast = [...DEMO_CAST].sort(() => 0.5 - Math.random());
                    cast = shuffledCast.slice(0, castCount).join(", ");

                    // 5. Assign Extra (randomly distribute the ~100 total)
                    // Simple logic: 20% chance of having extras
                    if (Math.random() > 0.7 && totalExtrasUsed < targetExtras) {
                        const extraCount = Math.floor(Math.random() * 15) + 5;
                        figu = `${extraCount} passants`;
                        totalExtrasUsed += extraCount;
                    }

                    // 6. Notes
                    if (Math.random() > 0.8) {
                        notes = DEMO_NOTES[Math.floor(Math.random() * DEMO_NOTES.length)];
                    }
                }

                data.push([
                    dateStr,
                    type,
                    seqs,
                    decors,
                    lieux,
                    cast,
                    figu,
                    notes
                ]);
            });
        } catch (e) {
            console.warn("Date generation error:", e);
            // Fallback
            data.push(["11/11/2024", "Tournage", "1, 2, 3", "Int. Cuisine", "Paris", "Jean, Marie", "10 passants", "Besoin camion"]);
        }
    } else {
        // 2. Add some example rows (fallback)
        data.push(
            ["11/11/2024", "Tournage", "1, 2, 3", "Int. Cuisine", "Paris", "Jean, Marie", "10 passants", "Besoin camion"],
            ["12/11/2024", "Tournage", "4, 5A, 5B", "Ext. Parc", "Paris", "Marc", "", ""],
            ["13/11/2024", "Off", "", "", "", "", "", ""]
        );
    }

    // 3. Create Workbook
    const ws = XLSX.utils.aoa_to_sheet(data);

    // Auto-width (basic)
    ws['!cols'] = [
        { wch: 15 }, // Date
        { wch: 15 }, // Type
        { wch: 30 }, // Sequences
        { wch: 20 }, // Decors
        { wch: 20 }, // Lieux
        { wch: 25 }, // Cast
        { wch: 20 }, // Figu
        { wch: 30 }  // Notes
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Modele_PDT");

    return wb;
};

const FRENCH_MONTHS: Record<string, number> = {
    'JANVIER': 1, 'JANV': 1, 'JAN': 1,
    'FEVRIER': 2, 'FEVR': 2, 'FEV': 2,
    'MARS': 3, 'MAR': 3,
    'AVRIL': 4, 'AVR': 4,
    'MAI': 5,
    'JUIN': 6,
    'JUILLET': 7, 'JUIL': 7,
    'AOUT': 8,
    'SEPTEMBRE': 9, 'SEPT': 9, 'SEP': 9,
    'OCTOBRE': 10, 'OCT': 10,
    'NOVEMBRE': 11, 'NOV': 11,
    'DECEMBRE': 12, 'DEC': 12
};

const FRENCH_DOW: Record<string, number> = {
    'dim': 0, 'dimanche': 0,
    'lun': 1, 'lundi': 1,
    'mar': 2, 'mardi': 2,
    'mer': 3, 'mercredi': 3,
    'jeu': 4, 'jeudi': 4,
    'ven': 5, 'vendredi': 5,
    'sam': 6, 'samedi': 6
};

const normalizeHeaderText = (val: any): string =>
    String(val ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

const parseMonthToken = (raw: string): number | null => {
    const clean = normalizeHeaderText(raw);
    if (!clean) return null;
    const firstPart = clean.split(/[\/\-]/)[0].trim();
    for (const [k, v] of Object.entries(FRENCH_MONTHS)) {
        if (firstPart === k || firstPart.startsWith(k)) return v;
    }
    return null;
};

const parseDowToken = (raw: string): number | null => {
    const clean = String(raw ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
    return clean in FRENCH_DOW ? FRENCH_DOW[clean] : null;
};

const inferStartYear = (month: number, day: number, dow: number | null): number => {
    const nowYear = new Date().getFullYear();
    const candidates = [nowYear, nowYear + 1, nowYear + 2, nowYear - 1];
    if (dow !== null) {
        for (const y of candidates) {
            const d = new Date(y, month - 1, day);
            if (d.getMonth() === month - 1 && d.getDate() === day && d.getDay() === dow) {
                return y;
            }
        }
    }
    return nowYear;
};

export const isOutlookMovieGrid = (rows: any[][]): boolean => {
    const scanLimit = Math.min(rows.length, 20);
    let hasPlanDeTravail = false;
    let hasDecorsOrSeq = false;
    for (let r = 0; r < scanLimit; r++) {
        const rowText = (rows[r] || []).slice(0, 8).map(normalizeHeaderText).join(' ');
        if (rowText.includes('PLAN DE TRAVAIL')) hasPlanDeTravail = true;
        if (rowText.includes('D E C O R S') || rowText.includes('S E Q U E N C E S') || rowText.includes('DECORS')) {
            hasDecorsOrSeq = true;
        }
    }
    return hasPlanDeTravail && hasDecorsOrSeq;
};

export const parseOutlookMoviePDT = (
    workbook: XLSX.WorkBook
): { days: PDTDay[]; sequences: PDTSequence[]; castMembers: CastMember[]; format: 'OUTLOOKMOVIE' } => {
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows: any[][] = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as any[][];

    // Expand horizontal merges on header rows (top 15 rows) so regions/blocks/months apply across merged columns
    const merges = firstSheet['!merges'] || [];
    for (const m of merges) {
        if (m.s.r <= 14) {
            const val = rows[m.s.r]?.[m.s.c];
            if (val !== undefined && val !== '') {
                for (let r = m.s.r; r <= Math.min(m.e.r, 14); r++) {
                    if (!rows[r]) rows[r] = [];
                    for (let c = m.s.c; c <= m.e.c; c++) {
                        if (rows[r][c] === undefined || rows[r][c] === '') {
                            rows[r][c] = val;
                        }
                    }
                }
            }
        }
    }

    const findRow = (matcher: (labelCols: string, fullRow: any[]) => boolean, from = 0, to = rows.length): number => {
        for (let r = from; r < Math.min(to, rows.length); r++) {
            const row = rows[r] || [];
            const labelCols = row.slice(0, 7).map(normalizeHeaderText).join(' | ');
            if (matcher(labelCols, row)) return r;
        }
        return -1;
    };

    const jNumRow = findRow((lbl) => lbl.includes('PLAN DE TRAVAIL'), 0, 10);
    const monthRow = jNumRow >= 0 ? jNumRow + 1 : 2;
    const dowRow = findRow((_, row) => row.slice(7, 25).filter((v) => parseDowToken(v) !== null).length >= 3, 0, 12);
    const dayNumRow = dowRow >= 0 ? dowRow + 1 : 4;
    const regionRow = dayNumRow + 1;
    const blockRow = findRow((lbl) => lbl.includes('DECORS') && !lbl.includes('D E C O R S'), dayNumRow, 12);
    const decorDetailRow = findRow((lbl) => lbl.includes('D E C O R S'), dayNumRow, 15);
    const seqStartRow = findRow((lbl) => lbl.includes('S E Q U E N C E S'), dayNumRow, 18);
    const effectRow = findRow((lbl) => lbl.includes('EFFETS'), seqStartRow >= 0 ? seqStartRow : 15, 60);
    const rolesHeaderRow = findRow((lbl) => lbl.includes('ROLES') && lbl.includes('CACHETS'), 35, 80);
    const figuRow = findRow((lbl) => lbl.includes('FIGURATION'), rolesHeaderRow >= 0 ? rolesHeaderRow : 100, 260);
    const stuntsHeaderRow = findRow((lbl) => lbl.includes('TOTAL CASCADEURS') || lbl === 'CASCADES', 180, 320);
    const sfxHeaderRow = findRow((lbl) => lbl === 'SFX' || lbl.endsWith('| SFX'), 250, 380);
    const vfxRow = findRow((lbl) => lbl.includes('PRESENCE VFX'), 320, 450);

    // Determine max column from header rows
    let maxCol = 0;
    for (let r = 0; r <= Math.min(15, rows.length - 1); r++) {
        if ((rows[r] || []).length > maxCol) maxCol = rows[r].length;
    }

    // Build global Cast list from roles section
    const castMembers: CastMember[] = [];
    const roleRows: { rowIdx: number; label: string; isSilhouette: boolean }[] = [];
    if (rolesHeaderRow >= 0) {
        const endRolesRow = figuRow > rolesHeaderRow ? figuRow : Math.min(rows.length, rolesHeaderRow + 130);
        let inSilhouettes = false;
        for (let r = rolesHeaderRow + 1; r < endRolesRow; r++) {
            const row = rows[r] || [];
            const colF = String(row[5] || '').trim();
            const colC = String(row[2] || '').trim();
            const colG = String(row[6] || '').trim();
            const normF = normalizeHeaderText(colF);
            if (!colF) continue;
            if (normF.includes('SILHOUETTE')) {
                inSilhouettes = true;
                continue;
            }
            if (normF.includes('ENFANTS ROLES') || normF.includes('ENFANTS SILHOUETTES')) continue;
            const cleanActor = colC && !normalizeHeaderText(colC).includes('CONFIRMER') && !normalizeHeaderText(colC).includes('HORS PDT')
                ? colC
                : '';
            const displayLabel = cleanActor ? `${colF} (${cleanActor})` : colF;
            roleRows.push({ rowIdx: r, label: displayLabel, isSilhouette: inSilhouettes });
            if (!inSilhouettes) {
                castMembers.push({
                    number: colG || undefined,
                    role: colF,
                    actor: cleanActor || 'À confirmer'
                });
            }
        }
    }

    // Collect SFX rows
    const sfxRows: { rowIdx: number; label: string }[] = [];
    if (sfxHeaderRow >= 0) {
        const endSfx = vfxRow > sfxHeaderRow ? vfxRow : Math.min(rows.length, sfxHeaderRow + 85);
        for (let r = sfxHeaderRow + 1; r < endSfx; r++) {
            const row = rows[r] || [];
            const label = String(row[5] || row[4] || '').trim();
            if (label && !normalizeHeaderText(label).includes('PRESENCE SFX')) {
                sfxRows.push({ rowIdx: r, label });
            }
        }
    }

    // Find first valid column to infer start year & month
    let currentMonth = 1;
    let currentYear = new Date().getFullYear();
    let yearInitialized = false;
    let prevDayNum = 0;

    for (let c = 7; c < maxCol; c++) {
        const dStr = String(rows[dayNumRow]?.[c] ?? '').trim();
        const dVal = /^\d{1,2}$/.test(dStr) ? parseInt(dStr, 10) : NaN;
        const mVal = parseMonthToken(String(rows[monthRow]?.[c] ?? ''));
        if (!isNaN(dVal) && dVal >= 1 && dVal <= 31 && mVal) {
            const dow = dowRow >= 0 ? parseDowToken(String(rows[dowRow]?.[c] ?? '')) : null;
            currentMonth = mVal;
            currentYear = inferStartYear(mVal, dVal, dow);
            yearInitialized = true;
            break;
        }
    }

    const pdtDays: PDTDay[] = [];
    const allSequences: PDTSequence[] = [];
    let lastRegion = '';
    let lastBlock = '';

    for (let c = 7; c < maxCol; c++) {
        const dowRaw = dowRow >= 0 ? String(rows[dowRow]?.[c] ?? '').trim() : '';
        const dayNumRaw = String(rows[dayNumRow]?.[c] ?? '').trim();
        const dayNum = /^\d{1,2}$/.test(dayNumRaw) ? parseInt(dayNumRaw, 10) : NaN;
        const jVal = jNumRow >= 0 ? String(rows[jNumRow]?.[c] ?? '').trim() : '';
        const regVal = String(rows[regionRow]?.[c] ?? '').trim();
        const blkVal = blockRow >= 0 ? String(rows[blockRow]?.[c] ?? '').trim() : '';
        const decorVal = decorDetailRow >= 0 ? String(rows[decorDetailRow]?.[c] ?? '').trim() : '';

        if (regVal && !normalizeHeaderText(regVal).includes('HORS')) lastRegion = regVal;
        if (blkVal && !normalizeHeaderText(blkVal).includes('PLAN')) lastBlock = blkVal;

        // Handle 2ND UNIT column (no day number, sits immediately after the date it runs on)
        if (normalizeHeaderText(dowRaw).includes('2ND UNIT')) {
            if (pdtDays.length > 0) {
                const prevDay = pdtDays[pdtDays.length - 1];
                const unitNote = `2ND UNIT (${regVal || lastRegion}): ${decorVal || blkVal}`;
                prevDay.notes = prevDay.notes ? `${prevDay.notes} | ${unitNote}` : unitNote;
            }
            continue;
        }

        if (isNaN(dayNum) || dayNum < 1 || dayNum > 31) continue;

        // Track month rollover accurately (handles "MARS / AVRIL" merged week headers)
        if (!yearInitialized) {
            const mTok = parseMonthToken(String(rows[monthRow]?.[c] ?? ''));
            if (mTok) currentMonth = mTok;
            yearInitialized = true;
        } else if (prevDayNum > 0 && dayNum < prevDayNum) {
            currentMonth++;
            if (currentMonth > 12) {
                currentMonth = 1;
                currentYear++;
            }
        }
        prevDayNum = dayNum;

        const dateStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const normDecor = normalizeHeaderText(decorVal);

        // Determine day type
        let type: PDTDay['type'] = 'OFF';
        if (normDecor.includes('VOYAGE')) {
            type = 'TRAVEL';
        } else if (normDecor.includes('FIN DE TOURNAGE')) {
            type = 'WRAP';
        } else if (jVal && /^\d+$/.test(jVal)) {
            type = 'SHOOT';
        } else if (normDecor.includes('FIN DE SEMAINE') || normDecor.includes('JOUR FERIE') || !decorVal) {
            type = 'OFF';
        }

        // Extract sequences in column
        const sequences: string[] = [];
        if (type === 'SHOOT' && seqStartRow >= 0) {
            const seqEnd = effectRow > seqStartRow ? effectRow - 2 : seqStartRow + 25;
            for (let r = seqStartRow; r < seqEnd; r++) {
                const rawSeq = String(rows[r]?.[c] ?? '').trim();
                if (!rawSeq) continue;
                const normSeq = normalizeHeaderText(rawSeq);
                if (normSeq.includes('REPET') || normSeq.includes('SHOOTING PHOTOS') || normSeq.includes('SPLIT UNIT') || normSeq.includes('INSERTS')) {
                    continue;
                }
                sequences.push(rawSeq);
            }
        }

        // Extract cast & silhouettes
        const dayCast: string[] = [];
        let silCount = 0;
        if (type === 'SHOOT') {
            for (const rr of roleRows) {
                const cellVal = String(rows[rr.rowIdx]?.[c] ?? '').trim();
                if (cellVal) {
                    if (rr.isSilhouette) silCount++;
                    else dayCast.push(rr.label);
                }
            }
        }

        // Extract extras & stunts
        const extrasRaw = figuRow >= 0 ? String(rows[figuRow]?.[c] ?? '').trim() : '';
        const extrasNum = parseInt(extrasRaw, 10);
        const extras = !isNaN(extrasNum) && extrasNum > 0 ? `${extrasNum} figurants` : '';

        let stuntsCount = 0;
        if (type === 'SHOOT' && stuntsHeaderRow >= 0) {
            const stuntsVal = parseInt(String(rows[stuntsHeaderRow]?.[c] ?? '').trim(), 10);
            if (!isNaN(stuntsVal) && stuntsVal > 0) stuntsCount = stuntsVal;
        }

        // Build concise technical notes (Effet, VFX, key SFX)
        const noteParts: string[] = [];
        if (jVal && /^\d+$/.test(jVal)) noteParts.push(`J${jVal}`);
        const eff1 = effectRow >= 0 ? String(rows[effectRow]?.[c] ?? '').trim() : '';
        const eff2 = effectRow >= 0 ? String(rows[effectRow + 1]?.[c] ?? '').trim() : '';
        if (type === 'SHOOT') {
            if (eff1 && !eff1.includes('H')) noteParts.push(eff1);
            if (eff2 && !eff2.includes('H')) noteParts.push(eff2);
            if (vfxRow >= 0 && String(rows[vfxRow]?.[c] ?? '').trim()) noteParts.push('VFX');
            const activeSfx: string[] = [];
            for (const sr of sfxRows) {
                if (String(rows[sr.rowIdx]?.[c] ?? '').trim()) {
                    activeSfx.push(sr.label.slice(0, 36));
                }
            }
            if (activeSfx.length > 0) {
                noteParts.push(`SFX: ${activeSfx.slice(0, 3).join(', ')}${activeSfx.length > 3 ? ` (+${activeSfx.length - 3})` : ''}`);
            }
        } else if (decorVal) {
            noteParts.push(decorVal);
        }

        const day: PDTDay = {
            date: dateStr,
            type,
            location: regVal || lastRegion,
            linkedLocation: (blkVal || lastBlock || regVal || lastRegion).trim(),
            set: type === 'SHOOT' ? decorVal : (decorVal || (type === 'OFF' ? 'Repos / Férié' : '')),
            sequences,
            cast: dayCast,
            silhouettes: silCount > 0 ? `${silCount} silhouettes` : '',
            stunts: stuntsCount > 0 ? String(stuntsCount) : '',
            extras,
            notes: noteParts.join(' · ')
        };

        pdtDays.push(day);

        sequences.forEach((seqId) => {
            allSequences.push({
                id: seqId,
                date: dateStr,
                description: day.set,
                decor: day.linkedLocation
            });
        });
    }

    return { days: pdtDays, sequences: allSequences, castMembers, format: 'OUTLOOKMOVIE' };
};

export const parsePDTMatrix = async (
    file: File
): Promise<{ days: PDTDay[]; sequences: PDTSequence[]; castMembers?: CastMember[]; format?: 'STANDARD' | 'OUTLOOKMOVIE' }> => {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer);
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

    // Auto-detect OutlookMovie Grille format (horizontal days, vertical roles/SFX/VFX)
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as any[][];
    if (isOutlookMovieGrid(rawRows)) {
        return parseOutlookMoviePDT(workbook);
    }

    // Read as JSON with headers (Standard Per-Set Matrix)
    const rawData = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

    const pdtDays: PDTDay[] = [];
    const allSequences: PDTSequence[] = [];

    rawData.forEach((row: any) => {
        // 1. Parse Date
        const rawDate = row[COLS.DATE];
        if (!rawDate) return;

        let dateStr = "";
        if (typeof rawDate === 'number') {
            // Excel Serial Date
            const dateObj = XLSX.SSF.parse_date_code(rawDate);
            if (dateObj) {
                dateStr = `${dateObj.y}-${String(dateObj.m).padStart(2, '0')}-${String(dateObj.d).padStart(2, '0')}`;
            }
        } else {
            // String DD/MM/YYYY
            const parts = String(rawDate).split('/');
            if (parts.length === 3) {
                dateStr = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
            }
        }

        if (!dateStr || dateStr.length !== 10) return; // Invalid date

        // 2. Parse Type
        let type: any = 'SHOOT';
        const rawType = String(row[COLS.TYPE] || '').toUpperCase();
        if (rawType.includes('PREP')) type = 'PREP';
        else if (rawType.includes('OFF') || rawType.includes('REPOS')) type = 'OFF';
        else if (rawType.includes('TRAVEL') || rawType.includes('VOYAGE')) type = 'TRAVEL';
        else if (rawType.includes('WRAP') || rawType.includes('FIN')) type = 'WRAP';

        // 3. Parse Sequences
        const rawSeqs = String(row[COLS.SEQUENCES] || '');
        const sequences = rawSeqs.split(/[,;\s]+/).filter(s => s.trim().length > 0 && s.toUpperCase() !== 'NULL');

        // 4. Create Day Object
        const day: PDTDay = {
            date: dateStr,
            type,
            location: String(row[COLS.LIEUX] || ''),
            set: String(row[COLS.DECORS] || ''),
            sequences: sequences,
            cast: String(row[COLS.CAST] || '').split(/[,;]+/).map(s => s.trim()).filter(s => s),
            extras: String(row[COLS.FIGU] || ''),
            notes: String(row[COLS.NOTES] || '')
        };

        pdtDays.push(day);

        // 5. Aggregate Sequences for linking
        sequences.forEach(seqId => {
            allSequences.push({
                id: seqId,
                date: dateStr,
                description: day.set
            });
        });
    });

    return { days: pdtDays, sequences: allSequences, format: 'STANDARD' };
};
