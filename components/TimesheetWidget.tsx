
import React, { useState, useMemo, useEffect } from 'react';
import { useProject } from '../context/ProjectContext';
import { TimeLog, SavedRoute } from '../types';
import { db, auth } from '../services/firebase';
import { doc, getDoc, collection, query, where, getDocs, updateDoc } from 'firebase/firestore';
import { Clock, Calendar, Save, Trash2, StopCircle, PlayCircle, Utensils, Users, ChevronRight, ChevronDown, ArrowLeft, Download, Loader2, Coins, Truck, MapPin, X } from 'lucide-react';
import { calculateUSPAGross, calculateEstimatedSalary, getAvailableJobs, calculateShiftDetails, TimeEntry, isFrenchPublicHoliday, calculateMileageIndemnity } from '../utils/payrollUtils';
import { getJobByTitle, USPA_JOBS } from '../data/uspaRates';
import { toLocalDateStr } from '../utils/dateUtils';

export const TimesheetWidget: React.FC = () => {
    const { project, updateProjectDetails, user, callSheets, userProfiles } = useProject();

    // Form State
    const [date, setDate] = useState(toLocalDateStr());
    const [callTime, setCallTime] = useState('');
    const [mealTime, setMealTime] = useState('');
    const [endTime, setEndTime] = useState('');
    const [hasShortenedMeal, setHasShortenedMeal] = useState(false);
    const [isContinuousDay, setIsContinuousDay] = useState(false); // New
    const [breakDuration, setBreakDuration] = useState<number>(0); // New
    const [pauseTime, setPauseTime] = useState(''); // New: Time of pause
    const [note, setNote] = useState(''); // New
    const [userProfileData, setUserProfileData] = useState<{ firstName?: string, lastName?: string, role?: string, taxRate?: number, address?: string, city?: string }>({}); // New
    const [travelHoursInside, setTravelHoursInside] = useState<number>(0);
    const [travelHoursOutside, setTravelHoursOutside] = useState<number>(0);

    // Transport / Mileage State
    const [transportMode, setTransportMode] = useState<'TRANSPORT_COMMUN' | 'VEHICULE_PERSO' | 'COVOITURAGE'>('TRANSPORT_COMMUN');
    const [vehicleType, setVehicleType] = useState<'VOITURE' | 'MOTO' | 'SCOOTER' | undefined>('VOITURE');
    const [fiscalPower, setFiscalPower] = useState<number>(0);
    const [commuteDistanceKm, setCommuteDistanceKm] = useState<number>(0);
    const [saveAsDefaultTransport, setSaveAsDefaultTransport] = useState(false);
    const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]); // New Saved Routes state
    const [showCalculator, setShowCalculator] = useState(false); // Toggle for Calculator UI

    const [isDownloading, setIsDownloading] = useState(false); // New: Async download state
    const [debugSource, setDebugSource] = useState<string>(''); // Debug info for call time source

    // Salary Estimation State
    const [selectedJob, setSelectedJob] = useState<any>(null);
    const [saveAsDefaultJob, setSaveAsDefaultJob] = useState(false);

    // Dynamic Job List based on Convention
    const availableJobs = useMemo(() => {
        if (project.projectType === 'Long Métrage' && project.convention) {
            const cinemaJobs = getAvailableJobs(project.convention);
            if (cinemaJobs.length > 0) return cinemaJobs;
        }
        if (project.projectType === 'Publicité') {
            return getAvailableJobs('Publicité');
        }
        return USPA_JOBS;
    }, [project.projectType, project.convention]);

    // Get Today's Call Sheet Location Logic
    const todayLocation = useMemo(() => {
        if (!callSheets) return null;
        // Match exact date (assuming date state is YYYY-MM-DD from input)
        const match = callSheets.find(cs => cs.date === date);
        return match?.location1 || null;
    }, [callSheets, date]);

    // Helper for fuzzy department matching (replicated from DailyDashboard)
    const getDepartmentTime = (sheet: any, userDept: string) => {
        if (!sheet || !sheet.departmentCallTimes || !userDept) return null;

        const normalize = (str: string) => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
        const target = normalize(userDept);

        // 1. Exact match
        if (sheet.departmentCallTimes[userDept]) return sheet.departmentCallTimes[userDept];

        // 2. Fuzzy match keys
        const keys = Object.keys(sheet.departmentCallTimes);
        const match = keys.find(k => normalize(k) === target);
        if (match) return sheet.departmentCallTimes[match];

        // 3. Synonym Matching
        const synonyms: Record<string, string[]> = {
            'camera': ['image', 'photo', 'cadre', 'opv', 'cam'],
            'costume': ['habillage', 'wardrobe', 'costumes', 'cost'],
            'maquillage': ['hmc', 'makeup', 'make-up', 'mua'],
            'coiffure': ['hmc', 'coiff', 'hair'],
            'regie': ['general', 'transport', 'cantine', 'logistique', 'runner'],
            'mise en scene': ['realisation', 'real', 'assistant', 'mes', 'cast'],
            'lumiere': ['electro', 'elec', 'electricien', 'gaffer'],
            'machinerie': ['machino', 'grip', 'machiniste', 'key grip'],
            'decoration': ['deco', 'art', 'accessoiriste', 'ripper'],
            'son': ['sound', 'audio', 'perchman', 'mixer'],
            'production': ['prod', 'direction', 'admin', 'bureau', 'assistante prod']
        };

        const targetSynonyms = synonyms[target] || [];
        const foundKey = keys.find(k => {
            const normKey = normalize(k);
            if (normKey.includes(target)) return true;
            if (target.includes(normKey)) return true;
            return targetSynonyms.some(syn => normKey.includes(syn) || syn.includes(normKey));
        });

        return foundKey ? sheet.departmentCallTimes[foundKey] : null;
    };

    // Auto-fill Times from Call Sheet or Existing Log when Date Changes
    useEffect(() => {
        if (!date || !user) return;

        // 1. First, check if there's already a saved log for this user on this date
        const existingLog = project.timeLogs?.find(l => l.userId === user.email && l.date === date);
        if (existingLog) {
            setCallTime(existingLog.callTime);
            setEndTime(existingLog.endTime);
            setMealTime(existingLog.mealTime || '');
            setHasShortenedMeal(existingLog.hasShortenedMeal || false);
            setBreakDuration(existingLog.breakDuration || 0);
            setPauseTime(existingLog.pauseTime || '');
            setNote(existingLog.note || '');
            setIsContinuousDay(existingLog.isContinuousDay || false);
            return; // Prioritize existing saved manual data
        }

        // 2. Clear residual fields from other days since it's a new entry
        setBreakDuration(0);
        setPauseTime('');
        setNote('');
        setHasShortenedMeal(false);

        // 3. Fallback to Call Sheet
        if (callSheets) {
            const sheet = callSheets.find(cs => cs.date === date);
            if (sheet) {
                // 1. Call Time
                // Exact/Fuzzy match
                const specificTime = getDepartmentTime(sheet, user.department);
                if (specificTime) {
                    setCallTime(specificTime);
                } else if (sheet.callTime) {
                    // Fallback to General Call Time
                    // SMART LOGIC: For Production/Regie, if Meal is BEFORE Call Time (Preparations), assume Meal IS the Call Time.
                    let finalCallTime = sheet.callTime;

                    if (sheet.cateringTime) {
                        const normalize = (str: string) => str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
                        const isProdOrRegie = ['production', 'regie', 'direction', 'bureau'].some(d => normalize(user.department).includes(d));

                        if (isProdOrRegie) {
                            const parse = (t: string) => {
                                const [h, m] = t.split(':').map(Number);
                                return h + (m / 60);
                            };
                            const c = parse(sheet.callTime);
                            const m = parse(sheet.cateringTime);

                            const gap = (c - m + 24) % 24;

                            if (gap > 0 && gap <= 5) {
                                finalCallTime = sheet.cateringTime;
                            }
                        }
                    }

                    setCallTime(finalCallTime);
                }

                // 2. End Time
                if (sheet.endTime) {
                    setEndTime(sheet.endTime);
                }

                // 3. Meal Time
                if (sheet.cateringTime) {
                    setMealTime(sheet.cateringTime);
                }
                return; // Stop here, we found a callsheet
            }
        }

        // 4. Fallback to PDT Schedule if available and no callsheet was found
        const pdtDay = project.pdtDays?.find(d => d.date === date);
        if (pdtDay?.schedule) {
            // Flexible regex to catch times like "08:00", "8h30", "18h", "10h30"
            const regex = /(\d{1,2})[hH:](\d{0,2})/g;
            const matches = [...pdtDay.schedule.matchAll(regex)];

            if (matches.length >= 2) {
                const formatTime = (m: RegExpMatchArray) => {
                    const h = m[1].padStart(2, '0');
                    const min = (m[2] || '00').padStart(2, '0');
                    return `${h}:${min}`;
                };
                setCallTime(formatTime(matches[0]));
                setEndTime(formatTime(matches[1]));
            } else if (matches.length === 1) {
                const formatTime = (m: RegExpMatchArray) => {
                    const h = m[1].padStart(2, '0');
                    const min = (m[2] || '00').padStart(2, '0');
                    return `${h}:${min}`;
                };
                setCallTime(formatTime(matches[0]));
                setEndTime('');
            } else {
                setCallTime('');
                setEndTime('');
            }
        } else {
            setCallTime('');
            setEndTime('');
        }
        // Clear Meal if no callsheet/PDT info (PDT usually doesn't have meal time)
        setMealTime('');

    }, [date, callSheets, project.pdtDays, project.timeLogs, user]); // Run when date changes

    // Auto-fill Destination when opening calculator
    useEffect(() => {
        if (showCalculator && !calcDest && todayLocation) {
            setCalcDest(todayLocation);
        }
    }, [showCalculator, todayLocation]);

    // Fetch User Profile for current user (to get Role/Name details)
    React.useEffect(() => {
        const fetchProfile = async () => {
            if (auth.currentUser) {
                try {
                    const docRef = doc(db, 'users', auth.currentUser.uid);
                    const snap = await getDoc(docRef);
                    if (snap.exists()) {
                        const data = snap.data();
                        setUserProfileData({
                            firstName: data.firstName,
                            lastName: data.lastName,
                            role: data.role,
                            taxRate: data.taxRate, // Fetch tax rate from profile
                            address: data.address,
                            city: data.city
                        });

                        // Set defaults if available
                        if (data.defaultTransportMode) setTransportMode(data.defaultTransportMode);
                        if (data.defaultVehicleType) setVehicleType(data.defaultVehicleType);
                        if (data.defaultFiscalPower) setFiscalPower(data.defaultFiscalPower);
                        if (data.defaultCommuteDistanceKm) setCommuteDistanceKm(data.defaultCommuteDistanceKm);
                        if (data.savedRoutes) setSavedRoutes(data.savedRoutes);
                        if (data.defaultJobTitle && !selectedJob) {
                            const match = availableJobs.find(j => j.title === data.defaultJobTitle);
                            if (match) setSelectedJob(match);
                        }
                    }
                } catch (err) {
                    console.error("Error fetching user profile for timesheet:", err);
                }
            }
        };
        fetchProfile();
    }, [user]);

    // Auto-Select Job for Salary Estimation based on Profile Role
    useEffect(() => {
        if (availableJobs.length > 0 && userProfileData.role && !selectedJob) {
            const jobTitle = (userProfileData.role || '').trim().toLowerCase();
            const match = availableJobs.find(j => {
                const t = j.title.toLowerCase();
                // Normalize for common variations (USPA vs Cinema)
                const normalizedUserTitle = jobTitle
                    .replace('opv', 'opérateur')
                    .replace(' / pointeur', '')
                    .trim();

                return t === jobTitle ||
                    t === normalizedUserTitle ||
                    t === `${normalizedUserTitle} cinéma` ||
                    t === `${jobTitle} cinéma` ||
                    t.replace(' cinéma', '') === jobTitle ||
                    jobTitle.startsWith(t);
            });
            if (match) setSelectedJob(match);
        }
    }, [availableJobs, userProfileData.role]);


    // Auto-Toggle Continuous Day
    useEffect(() => {
        if (!callTime) return;

        // If manual break exists, we assume user manages continuity (rule: "without manual pause")
        if (breakDuration && breakDuration > 0) {
            setIsContinuousDay(false);
            return;
        }

        const parse = (t: string) => {
            if (!t) return null;
            const [h, m] = t.split(':').map(Number);
            return h + (m / 60);
        };

        const start = parse(callTime);
        if (start === null) return;

        let triggered = false;

        // Check against Meal if it exists
        if (mealTime) {
            let mealStart = parse(mealTime);
            if (mealStart !== null) {
                if (mealStart < start) mealStart += 24;

                // Block 1: Before Meal
                const preMealDuration = mealStart - start;
                if (preMealDuration >= 6) triggered = true;

                // Block 2: After Meal
                if (!triggered && endTime) {
                    let end = parse(endTime);
                    if (end !== null) {
                        const mealDur = hasShortenedMeal ? 0.5 : 1.0;
                        const mealEnd = mealStart + mealDur;

                        if (end < mealEnd) end += 24; // Handle spillover

                        const postMealDuration = end - mealEnd;
                        if (postMealDuration >= 6) {
                            triggered = true;
                        }
                    }
                }
            }
        } else if (endTime) {
            // No Meal: Check Total
            let end = parse(endTime);
            if (end !== null) {
                if (end < start) end += 24;
                const amplitude = end - start;
                if (amplitude >= 6) triggered = true;
            }
        }

        setIsContinuousDay(triggered);

    }, [callTime, endTime, mealTime, hasShortenedMeal, breakDuration]);

    // Calculate hours helper (Legacy wrapper or Direct use)
    const calculateHours = (start: string, meal: string, end: string, shortMeal: boolean, continuous: boolean, pause: number) => {
        if (!start || !end) return 0;

        // Calculate meal duration in hours
        let mealDuration = 0;
        if (meal) {
            mealDuration = shortMeal ? 0.5 : 1.0;
        }
        if (pause > 0) {
            mealDuration += pause / 60;
        }

        const details = calculateShiftDetails({
            date,
            start,
            end,
            mealDuration
        });

        return details.effectiveHours;
    };

    // New Helper for full breakdown
    const getShiftBreakdown = () => {
        if (!callTime || !endTime) return null;

        // Calculate meal duration
        let mealDuration = 0;
        // Only count meal deduction if meal time is set, OR if it's implicitly handled.
        // User inputs "Repas (Début)". If set, we deduce.
        if (mealTime) {
            mealDuration = hasShortenedMeal ? 0.5 : 1.0;
        }
        // Add manual pause
        if (breakDuration > 0) {
            mealDuration += breakDuration / 60;
        }

        return calculateShiftDetails({
            date,
            start: callTime,
            end: endTime,
            mealDuration
        });
    };


    const handleSaveLog = async () => {
        if (!callTime || !endTime || !user) return;

        const breakdown = getShiftBreakdown();
        const totalHours = breakdown ? breakdown.effectiveHours : 0;

        // Safety check
        if (totalHours === 0 && !window.confirm("Total d'heures calculé est 0. Continuer ?")) return;

        const logId = `${date}_${user.email}`;

        const newLog: TimeLog = {
            id: logId,
            userId: user.email,
            userName: user.name,
            department: user.department,
            date,
            callTime,
            mealTime: mealTime || '',
            hasShortenedMeal,
            isContinuousDay,
            breakDuration,
            pauseTime, // Save pause time
            note, // Save note
            travelHoursInside,

            travelHoursOutside,

            // Transport
            transportMode,
            vehicleType: transportMode === 'VEHICULE_PERSO' ? vehicleType : undefined,
            fiscalPower: transportMode === 'VEHICULE_PERSO' ? fiscalPower : undefined,
            commuteDistanceKm: transportMode === 'VEHICULE_PERSO' ? commuteDistanceKm : undefined,

            // User Details from Profile
            userFirstName: userProfileData.firstName || user.name.split(' ')[0],
            userLastName: userProfileData.lastName || user.name.split(' ').slice(1).join(' '),
            userRole: userProfileData.role || '',

            endTime,
            totalHours,

            // New Detailed Fields
            effectiveHours: breakdown?.effectiveHours,
            nightHours22_24: breakdown?.nightHours22_24,
            nightHours00_06: breakdown?.nightHours00_06,
            nightHours50: breakdown?.nightHours50,
            nightHours100: breakdown?.nightHours100
        };

        // Remove existing log for same day/user if any, then add new
        const otherLogs = (project.timeLogs || []).filter(l => l.id !== logId);
        const newLogs = [...otherLogs, newLog];

        await updateProjectDetails({ timeLogs: newLogs });

        // Save defaults to User Profile if indicated
        if ((saveAsDefaultTransport || saveAsDefaultJob) && auth.currentUser) {
            try {
                const updates: any = {};
                if (saveAsDefaultTransport) {
                    updates.defaultTransportMode = transportMode;
                    if (transportMode === 'VEHICULE_PERSO') {
                        updates.defaultVehicleType = vehicleType;
                        updates.defaultFiscalPower = fiscalPower;
                        updates.defaultCommuteDistanceKm = commuteDistanceKm;
                    }
                }
                if (saveAsDefaultJob && selectedJob) {
                    updates.defaultJobTitle = selectedJob.title;
                }

                await updateDoc(doc(db, 'users', auth.currentUser.uid), updates);
                if (saveAsDefaultTransport) setSaveAsDefaultTransport(false);
                if (saveAsDefaultJob) setSaveAsDefaultJob(false);
            } catch (err) {
                console.error("Error saving user defaults:", err);
            }
        }

        // Reset Form
        setCallTime('');
        setEndTime('');
        setMealTime('');
        setNote(''); // Clear Note

    };

    const handleDeleteLog = async (logId: string) => {
        if (!window.confirm('Supprimer cette entrée ?')) return;
        const newLogs = (project.timeLogs || []).filter(l => l.id !== logId);
        await updateProjectDetails({ timeLogs: newLogs });
    };

    // Route Calculator Logic
    const [calcOrigin, setCalcOrigin] = useState('');
    const [calcDest, setCalcDest] = useState('');
    const [calcResultKm, setCalcResultKm] = useState<number>(0);
    const [routeName, setRouteName] = useState('');

    const handleSaveRoute = async () => {
        if (!auth.currentUser || !calcResultKm || !routeName) return;

        const newRoute: SavedRoute = {
            id: Date.now().toString(),
            name: routeName,
            distanceKm: calcResultKm,
            origin: calcOrigin,
            destination: calcDest
        };

        const updatedRoutes = [...savedRoutes, newRoute];
        setSavedRoutes(updatedRoutes);

        // Persist to Profile
        try {
            await updateDoc(doc(db, 'users', auth.currentUser.uid), {
                savedRoutes: updatedRoutes
            });

            // Auto use
            setCommuteDistanceKm(calcResultKm);
            setShowCalculator(false);
            setCalcResultKm(0);
            setRouteName('');
        } catch (e) {
            console.error("Error saving route", e);
            alert("Erreur sauvegarde trajet");
        }
    };

    // Auto-fill origin with home address if available
    useEffect(() => {
        if (showCalculator && userProfileData.address && !calcOrigin) {
            setCalcOrigin(`${userProfileData.address}, ${userProfileData.city || ''}`);
        }
    }, [showCalculator, userProfileData]);

    // Production Supervision State
    const [viewMode, setViewMode] = useState<'personal' | 'team'>('personal');
    const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

    const isProduction = user?.department === 'PRODUCTION' || user?.department === 'Régie';

    // Helper: Format Date DD/MM/YYYY
    const formatDateFR = (dateStr: string | Date) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    };

    // Group logs by week (Relative or ISO)
    const getWeekInfo = (d: Date) => {
        // 1. Try Relative to Shooting Start (BUT Aligned on Monday-Sunday)
        if (project.shootingStartDate) {
            const rawStart = new Date(project.shootingStartDate);
            // Find the Monday of that week
            const start = new Date(rawStart);
            const day = start.getDay();
            const diff = start.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
            start.setDate(diff);
            start.setHours(0, 0, 0, 0);

            // Target date
            const target = new Date(d);
            target.setHours(0, 0, 0, 0);

            // Calculate diff in days from that Base Monday
            const diffTime = target.getTime() - start.getTime();
            const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

            // Week 1 starts on that Base Monday
            const weekNum = Math.floor(diffDays / 7) + 1;

            // Calculate start/end of this aligned week
            const weekStart = new Date(start);
            weekStart.setDate(start.getDate() + (weekNum - 1) * 7);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6);

            return {
                week: weekNum,
                year: weekStart.getFullYear(),
                label: `Semaine ${weekNum}`,
                startDate: weekStart,
                endDate: weekEnd,
                isRelative: true,
                key: `S${weekNum}`
            };
        }

        // 2. Fallback to ISO Week
        d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);

        // Calculate ISO Week dates (approx)
        const simple = new Date(Date.UTC(d.getUTCFullYear(), 0, 1 + (weekNo - 1) * 7));
        const dow = simple.getUTCDay();
        const monday = simple;
        if (dow <= 4) monday.setUTCDate(simple.getUTCDate() - simple.getUTCDay() + 1);
        else monday.setUTCDate(simple.getUTCDate() + 8 - simple.getUTCDay());
        const sunday = new Date(monday);
        sunday.setUTCDate(monday.getUTCDate() + 6);

        return {
            week: weekNo,
            year: d.getUTCFullYear(),
            label: `Semaine ${weekNo} (ISO)`,
            startDate: monday,
            endDate: sunday,
            isRelative: false,
            key: `${d.getUTCFullYear()} -W${weekNo} `
        };
    };

    // Personal Logs
    const personalLogs = useMemo(() => {
        if (!user || !project.timeLogs) return [];
        return project.timeLogs
            .filter(l => l.userId === user.email)
            .sort((a, b) => b.date.localeCompare(a.date));
    }, [project.timeLogs, user]);

    // Team Structure Logic
    const teamStructure = useMemo(() => {
        const structure: Record<string, Record<string, { name: string, lastLog: string }>> = {};

        // 1. Identify all project members
        const projectMembers = userProfiles.filter(profile => {
            const p = profile as any;
            if (!project?.id) return false;
            // Case 1: Active project
            if (p.currentProjectId === project.id) return true;
            // Case 2: Project in history
            if (p.projectHistory && Array.isArray(p.projectHistory)) {
                if (p.projectHistory.some((h: any) => h.projectId === project.id || h.id === project.id)) return true;
            }
            // Case 3: Explicitly in project members map
            if (project.members && project.members[profile.id]) return true;
            return false;
        });

        // 2. Initialize structure with all members
        projectMembers.forEach(member => {
            const dept = member.department || 'Non assigné';
            // Prefer ID for matching, fallback to email if needed, but structure key should be consistent with logs
            // Logs use userId field. We assume log.userId === member.id OR log.userId === member.email
            // To be safe, we might need to handle both or canonicalize.
            // For now, let's use member.id as primary key in structure.
            // If logs use email, we might have mismatch.
            // Let's assume logs use 'userId' which is the auth ID.
            const userId = member.id;

            if (!structure[dept]) structure[dept] = {};
            structure[dept][userId] = {
                name: (member.firstName && member.lastName) ? `${member.firstName} ${member.lastName}` : (member as any).name || member.email,
                lastLog: ''
            };
        });

        // 3. Overlay Time Logs
        if (project.timeLogs) {
            project.timeLogs.forEach(log => {
                const dept = log.department || 'Non assigné';
                if (!structure[dept]) structure[dept] = {};

                // Use the userId from log
                // If the user was already added by projectMembers loop, we update.
                // If not (e.g. removed member), we add them now.
                if (!structure[dept][log.userId]) {
                    structure[dept][log.userId] = { name: log.userName, lastLog: log.date };
                } else {
                    // Update existing entry if newer
                    if (log.date > structure[dept][log.userId].lastLog) {
                        structure[dept][log.userId].lastLog = log.date;
                    }
                }
            });
        }
        return structure;
    }, [project.timeLogs, userProfiles, project.id, project.members]);

    // Active Logs for display (Personal OR Selected User)
    const activeLogs = useMemo(() => {
        if (viewMode === 'personal') return personalLogs;
        if (selectedUserId && project.timeLogs) {
            return project.timeLogs
                .filter(l => l.userId === selectedUserId)
                .sort((a, b) => b.date.localeCompare(a.date));
        }
        return [];
    }, [viewMode, selectedUserId, personalLogs, project.timeLogs]);

    const weeklyData = useMemo(() => {
        const weeks: Record<string, { totalHours: number, logs: TimeLog[], label: string, firstDate: string }> = {};

        activeLogs.forEach(log => {
            const d = new Date(log.date);
            const info = getWeekInfo(d);
            const key = info.key;

            if (!weeks[key]) {
                const startStr = formatDateFR(info.startDate);
                const endStr = formatDateFR(info.endDate);
                const fullLabel = info.isRelative
                    ? `SEMAINE ${info.week} (DU ${startStr} AU ${endStr})`
                    : `SEMAINE ${info.week} (DU ${startStr} AU ${endStr}) - ISO`;

                weeks[key] = {
                    totalHours: 0,
                    logs: [],
                    label: fullLabel,
                    firstDate: log.date // fallback
                };
            }
            weeks[key].logs.push(log);
            weeks[key].totalHours += log.totalHours;
        });

        // Sort keys. If relative (S1, S2), sort numerically. If ISO, string sort ok-ish but Year-Week better.
        return Object.entries(weeks).sort((a, b) => {
            // Determine sort logic based on key format
            if (a[0].startsWith('S') && b[0].startsWith('S')) {
                // S1 vs S10
                const numA = parseInt(a[0].substring(1));
                const numB = parseInt(b[0].substring(1));
                return numB - numA; // Descending
            }
            return b[0].localeCompare(a[0]);
        });
    }, [activeLogs, project.shootingStartDate]); // updated dependency

    // Help format hours decimal to HhMM
    const formatHours = (decimalHours: number) => {
        const hours = Math.floor(decimalHours);
        const minutes = Math.round((decimalHours - hours) * 60);
        return `${hours}h${minutes > 0 ? minutes.toString().padStart(2, '0') : ''}`;
    };

    const downloadCSV = async (logs: TimeLog[], filename: string) => {
        setIsDownloading(true);
        try {
            // 1. Identify valid user emails from logs that define 'userId' (email)
            // AND might be missing detailed info.
            const emailsToFetch = Array.from(new Set(logs.map(l => l.userId).filter(Boolean)));
            const profileMap: Record<string, { firstName?: string, lastName?: string, role?: string }> = {};

            // 2. Fetch profiles for these emails
            if (emailsToFetch.length > 0) {
                // Limit queries? Firestore 'in' limit is 10. Better to loop or promise.all if simple where.
                // Or just query the 'users' collection generally? No, that's heavy.
                // Loop is safer for small batches.
                await Promise.all(emailsToFetch.map(async (email) => {
                    try {
                        const usersRef = collection(db, 'users');
                        const q = query(usersRef, where('email', '==', email));
                        const querySnapshot = await getDocs(q);
                        if (!querySnapshot.empty) {
                            const data = querySnapshot.docs[0].data();
                            profileMap[email] = {
                                firstName: data.firstName,
                                lastName: data.lastName,
                                role: data.role
                            };
                        }
                    } catch (e) {
                        console.error(`Failed to fetch profile for ${email}`, e);
                    }
                }));
            }

            const headers = ['Date', 'Nom', 'Prénom', 'Fonction', 'Département', 'Début', 'Fin', 'Repas', 'Pause (min)', 'Ampli (h)', 'Eff. (h)', 'Nuit 50%', 'Nuit 100%', 'Note', 'Total Validé'];
            const rows = logs.map(log => {
                const profile = profileMap[log.userId];
                const lastName = log.userLastName || profile?.lastName || log.userName.split(' ').slice(1).join(' ');
                const firstName = log.userFirstName || profile?.firstName || log.userName.split(' ')[0];
                const role = log.userRole || profile?.role || '';
                const dateFormatted = formatDateFR(log.date);

                // Calculate or use stored values
                const mealDur = (log.mealTime ? (log.hasShortenedMeal ? 0.5 : 1) : 0) + ((log.breakDuration || 0) / 60);
                const ampli = log.totalHours + mealDur;

                // Backfill Night Hours if missing (Legacy logs)
                let n50 = log.nightHours50;
                let n100 = log.nightHours100;
                if (n50 === undefined && n100 === undefined) {
                    const bd = calculateShiftDetails({
                        date: log.date,
                        start: log.callTime,
                        end: log.endTime,
                        mealDuration: mealDur
                    });
                    n50 = bd.nightHours50;
                    n100 = bd.nightHours100;
                }

                return [
                    dateFormatted,
                    lastName,
                    firstName,
                    role,
                    log.department,
                    log.callTime,
                    log.endTime,
                    log.mealTime || '',
                    log.breakDuration || 0,
                    // New Columns
                    formatHours(ampli), // Approx Amplitude
                    formatHours(log.effectiveHours || log.totalHours),
                    formatHours(n50 || 0),
                    formatHours(n100 || 0),
                    `"${(log.note || '').replace(/"/g, '""')}"`,
                    formatHours(log.totalHours)
                ];
            });

            let csvContent = [
                headers.join(';'),
                ...rows.map(r => r.join(';'))
            ].join('\n');

            // Add Total Hours Summary Row
            const totalHours = logs.reduce((acc, log) => acc + log.totalHours, 0);
            const formattedTotal = formatHours(totalHours);
            const firstDate = logs.length > 0 ? new Date(logs.sort((a, b) => a.date.localeCompare(b.date))[0].date) : new Date();
            // Get week info for this export if available to show nice label?
            const weekInfo = getWeekInfo(firstDate);
            const weekLabel = weekInfo.isRelative
                ? `Semaine ${weekInfo.week}`
                : `Semaine du ${formatDateFR(weekInfo.startDate)}`;

            // Append explicit summary line at the bottom
            csvContent += `\n\nTotal heures ${weekLabel} : ${formattedTotal} heures`;

            const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement('a');
            if (link.download !== undefined) {
                const url = URL.createObjectURL(blob);
                link.setAttribute('href', url);
                link.setAttribute('download', `${filename}.csv`);
                link.style.visibility = 'hidden';
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
            }
        } catch (error) {
            console.error("CSV Export Failed:", error);
            alert("Erreur lors de l'export CSV");
        } finally {
            setIsDownloading(false);
        }
    };

    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-cinema-800 p-6 rounded-xl border border-cinema-700">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-blue-500/20 rounded-xl text-blue-400">
                        <Clock className="h-8 w-8" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-bold text-white">Les Heures</h2>
                        <p className="text-slate-400">Saisie et suivi de vos heures de travail</p>
                    </div>
                </div>

                {isProduction && (
                    <div className="flex bg-cinema-900 rounded-lg p-1 border border-cinema-700">
                        <button
                            onClick={() => { setViewMode('personal'); setSelectedUserId(null); }}
                            className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${viewMode === 'personal' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                        >
                            Mes Heures
                        </button>
                        <button
                            onClick={() => setViewMode('team')}
                            className={`px-4 py-2 rounded-md text-sm font-bold transition-all ${viewMode === 'team' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:text-white'}`}
                        >
                            Supervision Équipe
                        </button>
                    </div>
                )}
            </div>

            {/* SUPERVISION SELECTION (Only visible in Team Mode) */}
            {viewMode === 'team' && !selectedUserId && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in">
                    {Object.entries(teamStructure).sort().map(([dept, users]) => (
                        <div key={dept} className="bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden">
                            <div className="bg-cinema-900/50 px-4 py-3 border-b border-cinema-700 font-bold text-white flex items-center gap-2">
                                <Users className="h-4 w-4 text-slate-400" />
                                {dept}
                            </div>
                            <div className="divide-y divide-cinema-700">
                                {Object.entries(users).map(([uid, uData]) => (
                                    <button
                                        key={uid}
                                        onClick={() => setSelectedUserId(uid)}
                                        className="w-full text-left px-4 py-3 hover:bg-cinema-700/50 transition-colors flex justify-between items-center group"
                                    >
                                        <div>
                                            <div className="text-slate-200 font-medium group-hover:text-white">{uData.name}</div>
                                            <div className="text-[10px] text-slate-500">Dernière saisie : {new Date(uData.lastLog).toLocaleDateString()}</div>
                                        </div>
                                        <ChevronRight className="h-4 w-4 text-slate-600 group-hover:text-blue-400" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                    {Object.keys(teamStructure).length === 0 && (
                        <div className="col-span-full text-center py-12 text-slate-500">
                            Aucune donnée d'équipe disponible pour le moment.
                        </div>
                    )}
                </div>
            )}

            {/* DETAIL VIEW (Personal OR Selected User) */}
            {(viewMode === 'personal' || selectedUserId) && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-300">

                    {/* Back Button for Team Mode */}
                    {viewMode === 'team' && selectedUserId && (
                        <button
                            onClick={() => setSelectedUserId(null)}
                            className="mb-4 flex items-center gap-2 text-slate-400 hover:text-white hover:underline transition-colors"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            Retour à la liste des équipes
                        </button>
                    )}

                    {/* Horizontal Input Bar (Only Active for Personal Mode) */}
                    {viewMode === 'personal' && (
                        <div className="bg-cinema-800 p-6 rounded-xl border border-cinema-700 shadow-lg mb-8">
                            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                                <Calendar className="h-4 w-4 text-blue-400" />
                                Saisie Rapide
                            </h3>

                            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 items-end">
                                <div className="col-span-2 sm:col-span-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1">Date</label>
                                    <input
                                        type="date"
                                        value={date}
                                        onChange={(e) => setDate(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                    />
                                </div>

                                <div className="col-span-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1">Début</label>
                                    <input
                                        type="time"
                                        value={callTime}
                                        onChange={(e) => setCallTime(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                    />
                                </div>

                                <div className="col-span-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1">Repas (Début)</label>
                                    <input
                                        type="time"
                                        value={mealTime}
                                        onChange={(e) => setMealTime(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                    />
                                </div>

                                <div className="col-span-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1">Fin</label>
                                    <input
                                        type="time"
                                        value={endTime}
                                        onChange={(e) => setEndTime(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                    />
                                </div>

                                {/* Options Column */}
                                <div className="col-span-2 lg:col-span-2 flex flex-col gap-2">
                                    <div className="flex items-center gap-2 h-[34px] bg-cinema-900 px-3 rounded-lg border border-cinema-700 w-full">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-cinema-600 bg-cinema-800 text-blue-600 focus:ring-blue-500"
                                            checked={isContinuousDay}
                                            onChange={(e) => setIsContinuousDay(e.target.checked)}
                                        />
                                        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">Journée Continue</span>
                                    </div>

                                    <div className="flex items-center gap-2 h-[34px] bg-cinema-900 px-3 rounded-lg border border-cinema-700 w-full">
                                        <input
                                            type="checkbox"
                                            className="w-4 h-4 rounded border-cinema-600 bg-cinema-800 text-blue-600 focus:ring-blue-500"
                                            checked={hasShortenedMeal}
                                            onChange={(e) => setHasShortenedMeal(e.target.checked)}
                                        />
                                        <span className="text-xs font-medium text-slate-400 whitespace-nowrap">Repas Écourté (30m)</span>
                                    </div>
                                </div>

                                {/* Pause (Min) and Pause Time */}
                                <div className="col-span-2 lg:col-span-2">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-500 mb-1">Pause (min)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                placeholder="0"
                                                value={breakDuration || ''}
                                                onChange={(e) => setBreakDuration(Number(e.target.value))}
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-500 mb-1">Heure de Pause</label>
                                            <input
                                                type="time"
                                                value={pauseTime}
                                                onChange={(e) => setPauseTime(e.target.value)}
                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                            />
                                        </div>
                                    </div>


                                    {/* Transport Section */}
                                    <div className="col-span-full bg-cinema-900/30 p-4 rounded-lg border border-cinema-700 space-y-3">
                                        <h4 className="text-xs font-bold text-slate-400 uppercase flex items-center gap-2">
                                            <Truck className="h-3 w-3" /> Transport
                                        </h4>
                                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">

                                            <div className="md:col-span-2 space-y-3">
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Moyen de Transport</label>
                                                    <div className="flex flex-wrap gap-1 bg-cinema-900 rounded-lg p-1 border border-cinema-700">
                                                        <button onClick={() => setTransportMode('TRANSPORT_COMMUN')} className={`flex-1 min-w-[60px] py-1.5 text-[10px] sm:text-xs rounded-md transition-colors whitespace-nowrap ${transportMode === 'TRANSPORT_COMMUN' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>Commun</button>
                                                        <button onClick={() => setTransportMode('VEHICULE_PERSO')} className={`flex-1 min-w-[80px] py-1.5 text-[10px] sm:text-xs rounded-md transition-colors whitespace-nowrap ${transportMode === 'VEHICULE_PERSO' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>Véhicule</button>
                                                        <button onClick={() => setTransportMode('COVOITURAGE')} className={`flex-1 min-w-[60px] py-1.5 text-[10px] sm:text-xs rounded-md transition-colors whitespace-nowrap ${transportMode === 'COVOITURAGE' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>Covoit.</button>
                                                    </div>
                                                </div>

                                                {transportMode === 'VEHICULE_PERSO' && (
                                                    <div className="grid grid-cols-2 gap-2 animate-in fade-in slide-in-from-top-1 duration-200">
                                                        <div>
                                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Type & CV</label>
                                                            <div className="flex gap-1">
                                                                <select
                                                                    value={vehicleType}
                                                                    onChange={(e) => setVehicleType(e.target.value as any)}
                                                                    className="flex-1 min-w-0 bg-cinema-900 border border-cinema-700 rounded-md p-1.5 text-xs text-white focus:border-blue-500 outline-none"
                                                                >
                                                                    <option value="VOITURE">Auto</option>
                                                                    <option value="MOTO">Moto</option>
                                                                    <option value="SCOOTER">Scoot</option>
                                                                </select>
                                                                <input
                                                                    type="number"
                                                                    placeholder="CV"
                                                                    value={fiscalPower || ''}
                                                                    onChange={(e) => setFiscalPower(parseFloat(e.target.value))}
                                                                    className="w-10 bg-cinema-900 border border-cinema-700 rounded-md p-1.5 text-xs text-white focus:border-blue-500 outline-none text-center"
                                                                />
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <label className="block text-[10px] font-bold text-slate-500 mb-1">Km</label>
                                                            <input
                                                                type="number"
                                                                placeholder="0"
                                                                value={commuteDistanceKm || ''}
                                                                onChange={(e) => setCommuteDistanceKm(parseFloat(e.target.value))}
                                                                className="w-full bg-cinema-900 border border-cinema-700 rounded-md p-1.5 text-xs text-white focus:border-blue-500 outline-none"
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {transportMode === 'VEHICULE_PERSO' && (
                                                <div className="col-span-full space-y-2">
                                                    {/* Saved Routes Dropdown */}
                                                    {savedRoutes.length > 0 && !showCalculator && (
                                                        <select
                                                            className="w-full bg-cinema-800 border border-cinema-700 rounded-md p-2 text-xs text-slate-300 outline-none focus:border-blue-500"
                                                            onChange={(e) => {
                                                                if (e.target.value) {
                                                                    const r = savedRoutes.find(fav => fav.id === e.target.value);
                                                                    if (r) setCommuteDistanceKm(r.distanceKm);
                                                                }
                                                            }}
                                                            defaultValue=""
                                                        >
                                                            <option value="" disabled>-- Charger un trajet favori --</option>
                                                            {savedRoutes.map(r => (
                                                                <option key={r.id} value={r.id}>{r.name} ({r.distanceKm} km)</option>
                                                            ))}
                                                        </select>
                                                    )}

                                                    {/* Calculator Toggle */}
                                                    {!showCalculator ? (
                                                        <button
                                                            onClick={() => setShowCalculator(true)}
                                                            className="text-[10px] text-blue-400 hover:text-blue-300 underline flex items-center gap-1"
                                                        >
                                                            <MapPin className="h-3 w-3" />
                                                            Calculer une distance
                                                        </button>
                                                    ) : (
                                                        <div className="bg-cinema-800 p-3 rounded-lg border border-cinema-700 space-y-3 animate-in fade-in zoom-in-95">
                                                            <div className="flex justify-between items-center">
                                                                <h5 className="text-xs font-bold text-white">Calculateur de Trajet</h5>
                                                                <button onClick={() => setShowCalculator(false)} className="text-slate-500 hover:text-white"><X className="h-3 w-3" /></button>
                                                            </div>

                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                                <input
                                                                    placeholder="Départ (ex: Mon domicile)"
                                                                    value={calcOrigin}
                                                                    onChange={(e) => setCalcOrigin(e.target.value)}
                                                                    className="bg-cinema-900 border border-cinema-700 rounded p-1.5 text-xs text-white"
                                                                />
                                                                <input
                                                                    placeholder="Arrivée (ex: Studio A)"
                                                                    value={calcDest}
                                                                    onChange={(e) => setCalcDest(e.target.value)}
                                                                    className="bg-cinema-900 border border-cinema-700 rounded p-1.5 text-xs text-white"
                                                                />
                                                                {todayLocation && (
                                                                    <button
                                                                        onClick={() => setCalcDest(todayLocation)}
                                                                        className="text-[10px] text-blue-400 text-left hover:text-blue-300 flex items-center gap-1 mt-1"
                                                                    >
                                                                        <MapPin className="w-3 h-3" />
                                                                        Utiliser adresse du décor: {todayLocation}
                                                                    </button>
                                                                )}
                                                            </div>

                                                            <div className="flex gap-2">
                                                                <a
                                                                    href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(calcOrigin)}&destination=${encodeURIComponent(calcDest)}&travelmode=driving`}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className={`flex-1 flex justify-center items-center gap-2 py-1.5 rounded text-xs font-bold ${!calcOrigin || !calcDest ? 'bg-slate-700 text-slate-500 pointer-events-none' : 'bg-blue-600 text-white hover:bg-blue-500'}`}
                                                                >
                                                                    <MapPin className="h-3 w-3" />
                                                                    Voir sur Google Maps
                                                                </a>
                                                            </div>

                                                            <div className="flex items-end gap-2 pt-2 border-t border-cinema-700/50">
                                                                <div className="flex-1">
                                                                    <label className="block text-[10px] text-slate-500 mb-1">Distance relevée (km)</label>
                                                                    <input
                                                                        type="number"
                                                                        placeholder="0.0"
                                                                        value={calcResultKm || ''}
                                                                        onChange={(e) => setCalcResultKm(parseFloat(e.target.value))}
                                                                        className="w-full bg-cinema-900 border border-cinema-700 rounded p-1.5 text-xs text-white font-bold text-center focus:border-emerald-500 outline-none"
                                                                    />
                                                                </div>
                                                                <div className="flex-1">
                                                                    <label className="block text-[10px] text-slate-500 mb-1">Nom (pour sauvegarder)</label>
                                                                    <input
                                                                        placeholder="ex: Domicile - Studio"
                                                                        value={routeName}
                                                                        onChange={(e) => setRouteName(e.target.value)}
                                                                        className="w-full bg-cinema-900 border border-cinema-700 rounded p-1.5 text-xs text-white"
                                                                    />
                                                                </div>
                                                                <button
                                                                    onClick={handleSaveRoute}
                                                                    disabled={!calcResultKm || !routeName}
                                                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                                                                >
                                                                    Sauvegarder
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="checkbox"
                                                    checked={saveAsDefaultTransport}
                                                    onChange={(e) => setSaveAsDefaultTransport(e.target.checked)}
                                                    className="rounded border-cinema-600 bg-cinema-800 text-blue-600 focus:ring-blue-500 h-3 w-3"
                                                />
                                                <span className="text-[10px] text-slate-400">Sauvegarder par défaut</span>
                                            </div>

                                            {/* Mileage Indemnity Display */}
                                            {transportMode === 'VEHICULE_PERSO' && commuteDistanceKm > 0 && fiscalPower > 0 && (
                                                <div className="col-span-full mt-2">
                                                    {(() => {
                                                        const indemnity = calculateMileageIndemnity(
                                                            project.convention,
                                                            vehicleType,
                                                            fiscalPower,
                                                            commuteDistanceKm
                                                        );

                                                        if (indemnity.amount === 0) return null;

                                                        return (
                                                            <div className="bg-blue-900/20 px-3 py-2 rounded-lg border border-blue-700/30 flex justify-between items-center text-xs">
                                                                <span className="text-blue-400 font-medium">{indemnity.details}</span>
                                                                <span className="text-blue-300 font-bold text-sm">+{indemnity.amount.toFixed(2)} €</span>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            )}

                                        </div>
                                    </div>

                                    {/* Note Input */}
                                    <div className="col-span-2 lg:col-span-1">
                                        <label className="block text-xs font-bold text-slate-500 mb-1">Note (Optionnel)</label>
                                        <input
                                            type="text"
                                            placeholder="Commentaire..."
                                            value={note}
                                            onChange={(e) => setNote(e.target.value)}
                                            className="w-full bg-cinema-900 border border-cinema-700 rounded-lg p-2.5 text-white focus:border-blue-500 outline-none"
                                        />
                                    </div>


                                    <div className="col-span-full mt-4 flex justify-end pt-4 border-t border-cinema-700/50">
                                        <button
                                            onClick={handleSaveLog}
                                            disabled={!date || !callTime || !endTime}
                                            className="w-full md:w-auto px-8 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg hover:shadow-emerald-500/20 hover:scale-[1.02] active:scale-[0.98]"
                                        >
                                            <Save className="h-5 w-5" />
                                            <span>Valider la feuille du jour</span>
                                        </button>
                                    </div>

                                    <div className="col-span-full mt-2 bg-cinema-900/50 px-4 py-2.5 rounded-lg border border-cinema-700 flex justify-center items-center gap-2">
                                        <span className="text-slate-500 text-xs font-bold uppercase">Total Estimé :</span>
                                        <span className="text-blue-400 font-bold text-lg">
                                            {formatHours(calculateHours(callTime, mealTime, endTime, hasShortenedMeal, isContinuousDay, breakDuration))}
                                        </span>
                                    </div>

                                    {/* Inconsistent Meal Time Warning */}
                                    {(() => {
                                        if (!callTime || !endTime || !mealTime) return null;
                                        const parse = (t: string) => {
                                            const [h, m] = t.split(':').map(Number);
                                            return h + m / 60;
                                        };
                                        let s = parse(callTime);
                                        let e = parse(endTime);
                                        const m = parse(mealTime);
                                        if (e < s) e += 24;

                                        // Check if meal (or meal+24h) is inside [start, end]
                                        const inside = (m >= s && m <= e) || (m + 24 >= s && m + 24 <= e);

                                        if (!inside) {
                                            return (
                                                <div className="col-span-full mt-2 bg-orange-900/20 px-4 py-2 rounded-lg border border-orange-700/50 flex items-start gap-3">
                                                    <div className="p-1 bg-orange-500/20 rounded-full mt-0.5">
                                                        <Utensils className="h-3 w-3 text-orange-400" />
                                                    </div>
                                                    <div>
                                                        <p className="text-xs font-bold text-orange-300">Attention : Heure de repas incohérente</p>
                                                        <p className="text-[10px] text-orange-400/80 leading-snug">
                                                            Le repas à <strong>{mealTime}</strong> semble être en dehors de vos horaires ({callTime} - {endTime}).
                                                            <br />
                                                            Vérifiez l'heure de <strong>Début</strong> (probablement <strong>{mealTime}</strong> ou avant ?)
                                                        </p>
                                                    </div>
                                                </div>
                                            );
                                        }
                                        return null;
                                    })()}

                                    {/* Dynamic Night Hours Feedback */}
                                    {(() => {
                                        const bd = getShiftBreakdown();
                                        if (bd && (bd.nightHours50 > 0 || bd.nightHours100 > 0)) {
                                            return (
                                                <div className="col-span-full bg-purple-900/20 px-4 py-2 rounded-lg border border-purple-500/30 flex gap-4 text-xs font-bold text-purple-300">
                                                    <span>Heures Nuit :</span>
                                                    {bd.nightHours50 > 0 && <span>Maj. 50% : {bd.nightHours50}h</span>}
                                                    {bd.nightHours100 > 0 && <span>Maj. 100% : {bd.nightHours100}h</span>}
                                                </div>
                                            );
                                        }
                                        return null;
                                    })()}

                                    {/* Salary Estimate - Only for USPA Projects (Telefilm / Plateforme / Série TV) */}
                                    {['Long Métrage', 'Série TV', 'Téléfilm', 'Plateforme', 'Publicité'].includes(project.projectType) && (
                                        <div className="col-span-full mt-2 bg-emerald-900/20 px-4 py-2.5 rounded-lg border border-emerald-700/50 space-y-2">
                                            {(() => {
                                                const bd = getShiftBreakdown();

                                                // Calculate based on selectedJob
                                                const job = selectedJob || {};

                                                const params = {
                                                    job,
                                                    hoursWorked: bd ? bd.effectiveHours : 0,
                                                    contractType: 'JOUR' as const, // Default to Day for daily timesheet
                                                    travelHoursInside,
                                                    travelHoursOutside,
                                                    isContinuousDay,
                                                    convention: project.convention,
                                                    isSunday: bd ? bd.sundayHours > 0 : false,
                                                    isHoliday: bd ? bd.holidayHours > 0 : false
                                                };

                                                const result = calculateEstimatedSalary(params);

                                                return (
                                                    <div className="flex flex-col gap-3">
                                                        {/* Stylized Job Selector */}
                                                        <div className="flex flex-col gap-1">
                                                            <label className="text-emerald-500 text-[10px] font-bold uppercase tracking-wider">Poste de référence</label>
                                                            <div className="relative group">
                                                                <select
                                                                    className="w-full bg-emerald-950/80 border border-emerald-700/50 rounded-lg text-sm text-emerald-100 pl-3 pr-10 py-2.5 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50 appearance-none cursor-pointer hover:bg-emerald-900/60 transition-all shadow-sm"
                                                                    value={selectedJob ? selectedJob.title : ""}
                                                                    onChange={(e) => {
                                                                        const j = availableJobs.find(job => job.title === e.target.value);
                                                                        setSelectedJob(j || null);
                                                                    }}
                                                                >
                                                                    <option value="">-- Sélectionner un poste --</option>
                                                                    {availableJobs.map(j => (
                                                                        <option key={j.title} value={j.title}>{j.title}</option>
                                                                    ))}
                                                                </select>
                                                                <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-emerald-500 group-hover:text-emerald-400 transition-colors">
                                                                    <ChevronDown size={16} />
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Save as Default Checkbox */}
                                                        <div className="flex items-center gap-2 px-1">
                                                            <input
                                                                type="checkbox"
                                                                checked={saveAsDefaultJob}
                                                                onChange={(e) => setSaveAsDefaultJob(e.target.checked)}
                                                                className="rounded border-emerald-700/50 bg-emerald-950/80 text-emerald-500 focus:ring-emerald-500/50 outline-none h-3 w-3 cursor-pointer"
                                                            />
                                                            <span className="text-[10px] text-emerald-500/70">Sauvegarder ce poste par défaut</span>
                                                        </div>

                                                        {/* Result Display */}
                                                        <div className="flex justify-between items-end mt-1 pt-3 border-t border-emerald-800/30">
                                                            <span className="text-emerald-500/70 text-[10px] font-medium uppercase mb-1">Estimation Brut (Jour)</span>
                                                            <span className="text-emerald-300 font-bold text-2xl tracking-tight leading-none drop-shadow-sm">
                                                                {result && result.grossAmount ? `${result.grossAmount.toFixed(2)} €` : '-- €'}
                                                            </span>
                                                        </div>
                                                        {(!bd) && <div className="text-[10px] text-emerald-500/70 italic text-right">Saisissez vos heures pour voir l'estimation</div>}
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    )}
                                </div>


                            </div>


                            {/* Weekly Summary Tables */}
                            <div className="space-y-8">
                                {weeklyData.map(([key, week]) => (
                                    <div key={key} className="bg-cinema-800 rounded-xl border border-cinema-700 overflow-hidden">
                                        <div className="bg-cinema-900/50 px-6 py-4 border-b border-cinema-700 flex justify-between items-center">
                                            <h3 className="font-bold text-white uppercase tracking-wider text-sm">{week.label}</h3>
                                            <div className="flex items-center gap-3">
                                                <button
                                                    onClick={() => downloadCSV(week.logs, `Heures_${week.label.replace(/[^a-zA-Z0-9]/g, '_')}`)}
                                                    disabled={isDownloading}
                                                    className="flex items-center gap-2 px-3 py-1 bg-cinema-700 hover:bg-cinema-600 border border-cinema-600 rounded-lg text-xs font-medium text-slate-300 transition-colors disabled:opacity-50"
                                                >
                                                    {isDownloading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                                                    Exporter
                                                </button>
                                                <span className="bg-blue-600/20 text-blue-400 px-3 py-1 rounded-full text-xs font-bold border border-blue-500/30">
                                                    {formatHours(week.totalHours)}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left border-collapse">
                                                <thead>
                                                    <tr className="bg-cinema-900/30 text-xs font-bold text-slate-500 uppercase border-b border-cinema-700">
                                                        <th className="px-6 py-3">Date</th>
                                                        <th className="px-6 py-3">Début</th>
                                                        <th className="px-6 py-3">Fin</th>
                                                        <th className="px-6 py-3">Repas</th>
                                                        <th className="px-6 py-3 text-right">Ampli</th>
                                                        <th className="px-6 py-3 text-right">Eff.</th>
                                                        <th className="px-6 py-3">Note</th>
                                                        <th className="px-6 py-3 text-right">Validé</th>
                                                        <th className="px-6 py-3 text-center">Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-cinema-700/50">
                                                    {week.logs.map((log) => {
                                                        const mealDeduction = (log.mealTime ? (log.hasShortenedMeal ? 0.5 : 1) : 0) + ((log.breakDuration || 0) / 60);
                                                        const ampli = log.totalHours + mealDeduction;

                                                        return (
                                                            <tr key={log.id} className="hover:bg-cinema-700/30 transition-colors text-sm text-slate-300">
                                                                <td className="px-6 py-3 font-medium text-white">{formatDateFR(log.date)}</td>
                                                                <td className="px-6 py-3">{log.callTime}</td>
                                                                <td className="px-6 py-3">{log.endTime}</td>
                                                                <td className="px-6 py-3">
                                                                    {log.mealTime ? (
                                                                        <span className="flex flex-col">
                                                                            <span>{log.mealTime}</span>
                                                                            <span className="text-[10px] text-slate-500">{log.hasShortenedMeal ? '30m' : '1h'}</span>
                                                                        </span>
                                                                    ) : '-'}
                                                                </td>
                                                                <td className="px-6 py-3 text-right text-slate-500">{formatHours(ampli)}</td>
                                                                <td className="px-6 py-3 text-right">{formatHours(log.effectiveHours || log.totalHours)}</td>
                                                                <td className="px-6 py-3 text-xs italic text-slate-400 max-w-[150px] truncate" title={log.note}>{log.note || '-'}</td>
                                                                <td className="px-6 py-3 text-right font-bold text-blue-400">{formatHours(log.totalHours)}</td>
                                                                <td className="px-6 py-3 text-center">
                                                                    <button
                                                                        onClick={() => handleDeleteLog(log.id)}
                                                                        className="p-1.5 hover:bg-red-500/20 text-slate-400 hover:text-red-400 rounded-lg transition-colors"
                                                                        title="Supprimer"
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ))}

                                {weeklyData.length === 0 && (
                                    <div className="bg-cinema-800 rounded-xl border border-cinema-700 p-12 text-center text-slate-500 flex flex-col items-center gap-4">
                                        <div className="p-4 bg-cinema-900 rounded-full">
                                            <Calendar className="h-8 w-8 opacity-50" />
                                        </div>
                                        <p>Aucune heure saisie pour ce projet.</p>
                                    </div>
                                )}
                            </div>
                        </div>

                    )}
                </div>
            )}
        </div>
    );
};
