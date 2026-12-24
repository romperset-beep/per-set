import React, { useState, useMemo } from 'react';
import { useProject } from '../context/ProjectContext';
import { Department, OfflineMember } from '../types';
import { Search, FileText, Download, Mail, Phone, Upload, ChevronDown, ChevronRight, Users } from 'lucide-react';
import { extractTextFromPdf } from '../utils/pdfHelpers';
import { useTeam } from '../context/TeamContext';
import { ProfileDetailModal, DocumentButton } from './team/ProfileDetailModal';
import { ImportMemberModal } from './team/ImportMemberModal';

export const TeamDirectory: React.FC = () => {
    const { userProfiles, currentDept, project } = useProject();
    const { addMember, removeMember, offlineMembers, addOfflineMember, deleteOfflineMember } = useTeam();
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedDept, setSelectedDept] = useState<string>('ALL');
    const [expandedDepts, setExpandedDepts] = useState<string[]>([]);
    const [selectedProfile, setSelectedProfile] = useState<any>(null);
    const [inviteEmail, setInviteEmail] = useState('');
    const [showInvite, setShowInvite] = useState(false); // UI State for Invite Box
    const [showImportModal, setShowImportModal] = useState(false); // UI State for Import Modal



    // Filter profiles belonging to THIS project
    const projectMembers = userProfiles.filter(profile => {
        const p = profile as any;

        // Safety check
        if (!project?.id) return false;

        // Case 1: Active project (Redundant but keeps UI snappy)
        if (p.currentProjectId === project.id) return true;

        // Case 2: Project in history
        if (p.projectHistory && Array.isArray(p.projectHistory)) {
            if (p.projectHistory.some((h: any) => h.projectId === project.id || h.id === project.id)) return true;
        }

        // Case 3: Explicitly in project members map (The Admin Dashboard Logic)
        // This fixes the issue where users have currentProjectId=null but are members
        if (project.members && project.members[profile.id]) return true;

        return false;
    });

    // Debug logging
    console.log('📚 Bible Équipe - Project filtering:', {
        projectId: project.id,
        projectName: project.name,
        totalProfiles: userProfiles.length,
        filteredMembers: projectMembers.length,
        members: projectMembers.map(p => ({ name: `${p.firstName} ${p.lastName}`, dept: p.department }))
    });

    // Merge Real Users and Offline Members
    const allMembers = [
        ...projectMembers.map(p => ({ ...p, isOffline: false })),
        ...offlineMembers.map(p => ({ ...p, isOffline: true, email: p.email || '', phone: p.phone || '', role: p.role || 'N/A' }))
    ];

    const normalizeText = (str: string) =>
        (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // Cinema hierarchy rank per department (lower = higher in hierarchy)
    // Tier 0 (0..99): Équipe tournage général
    // Tier 1 (100..199): Équipe essais uniquement (classée hiérarchiquement après le tournage général)
    // Tier 2 (250+): Loueurs / prestataires / sans poste renseigné
    const getRoleHierarchyRank = (roleRaw: string, deptRaw: string): number => {
        const r = normalizeText(roleRaw);
        const d = normalizeText(deptRaw);
        if (!r || r === 'n/a') return 299;

        // External rental / vendor / support always at bottom
        if (/\b(loueur|vantage|rvz|panavision|support|fournisseur|prestataire)\b/.test(r)) return 250;

        const essaisOffset = /\bessais?\b/.test(r) ? 100 : 0;

        const getBaseRank = (): number => {
            if (/\bstagiaire\b/.test(r)) return 88;
            if (/\bauxiliaire\b/.test(r)) return 82;

            // 1. CAMÉRA
            if (d.includes('camera')) {
                if (/\b(direct(eur|rice)\s+de\s+la\s+photo|chef\s+op|dop\b)/.test(r)) return 10;
                if (/\b(cadreur|cadreuse|steadicam)/.test(r)) return 20;
                if (/\b(1er|1ere|1re)\b/.test(r) && /\b(assistant|ac|opv|operateur|pointeur)/.test(r)) {
                    if (/\bcam\s*a\b/.test(r)) return 30;
                    if (/\bcam\s*b\b/.test(r)) return 31;
                    return 32;
                }
                if (/\b(2nd|2nde|2e|2eme|second)\b/.test(r) && /\b(assistant|ac|operateur)/.test(r)) return 40;
                if (/\b(3e|3eme|troisieme)\b/.test(r) && /\b(assistant|ac|operateur)/.test(r)) return 50;
                if (/\b(dit|data manager)\b/.test(r)) return 60;
                if (/\b(video assist|qtake|retour image)/.test(r)) return 65;
                return 70;
            }

            // 2. MISE EN SCÈNE
            if (d.includes('mise en scene')) {
                if (/\brealisat(eur|rice)\b/.test(r) && !/\bassistant/.test(r)) return 10;
                if (/\b(1er|1ere|1re)\b/.test(r)) return 20;
                if (/\bscripte\b/.test(r)) return 25;
                if (/\b(2nd|2nde|2e|2eme)\b/.test(r)) return 30;
                if (/\b(3e|3eme)\b/.test(r)) return 40;
                if (/\bassistant.*realisat/.test(r)) return 45;
                if (/\bdirect(eur|rice) de casting\b/.test(r)) return 50;
                if (/\bchargee? de la figuration\b/.test(r)) return 55;
                if (/\b(casting|figuration)/.test(r)) return 60;
                if (/\bstoryboard/.test(r)) return 70;
                return 75;
            }

            // 3. PRODUCTION
            if (d.includes('production') && !d.includes('eco')) {
                if (/\bproduct(eur|rice)\b/.test(r) && !/\b(assistant|executif|executive)/.test(r)) return 10;
                if (/\b(product(eur|rice)\s+executi|direct(eur|rice)\s+general)/.test(r)) return 15;
                if (/\bdirect(eur|rice)\s+de\s+production\b/.test(r)) return 20;
                if (/\b(post-production|post production|studiocanal)/.test(r) && /\b(direct|production)/.test(r)) return 25;
                if (/\bchargee?\s+de\s+production\b/.test(r)) return 30;
                if (/\b(superviseu|administrat(eur|rice)\s+de\s+production)/.test(r) && !/\badjoint/.test(r)) return 35;
                if (/\badministrat(eur|rice).*adjoint/.test(r)) return 40;
                if (/\bcoordinat(eur|rice)/.test(r)) return 45;
                if (/\bjuriste\b/.test(r)) return 50;
                if (/\bsecretaire\b/.test(r)) return 55;
                if (/\bassistant/.test(r)) return 65;
                return 70;
            }

            // 4. LUMIÈRE
            if (d.includes('lumiere')) {
                if (/\bchef\b/.test(r) && !/\bsous-chef\b/.test(r)) return 10;
                if (/\bsous-chef\b/.test(r)) return 20;
                if (/\bpupitreur\b/.test(r)) return 30;
                if (/\b(electricien|electro)/.test(r)) return 40;
                return 60;
            }

            // 5. MACHINERIE
            if (d.includes('machinerie')) {
                if (/\bchef\b/.test(r) && !/\bsous-chef\b/.test(r)) return 10;
                if (/\bsous-chef\b/.test(r)) return 20;
                if (/\b(telecommand|grue|travelling)/.test(r)) return 30;
                if (/\bmachiniste/.test(r)) return 40;
                return 60;
            }

            // 6. RÉGIE
            if (d.includes('regie')) {
                if (/\bregisseur\s+general\b/.test(r)) return 10;
                if (/\badjoint/.test(r)) return 20;
                if (/\brepereu/.test(r)) return 30;
                if (/\bassistant/.test(r)) return 45;
                return 60;
            }

            // 7. SON
            if (d === 'son') {
                if (/\b(chef\s+op|ingenieur)/.test(r)) return 10;
                if (/\b(perchman|perchiste|1er)\b/.test(r)) return 20;
                if (/\b(2e|2eme|2nd)\b/.test(r)) return 30;
                if (/\bcompositeur\b/.test(r)) return 50;
                return 60;
            }

            // 8. DÉCORATION
            if (d.includes('decoration')) {
                if (/\b(creat(eur|rice)\s+des\s+decors|chef\s+decorat)/.test(r)) return 10;
                if (/\bsuperviseu/.test(r)) return 15;
                if (/\b(1er|1ere|1re)\b/.test(r)) return 20;
                if (/\b(2nd|2nde|2e|2eme)\b/.test(r)) return 30;
                if (/\b(3e|3eme)\b/.test(r)) return 40;
                if (/\b(coordinat|administrat|regisseu)/.test(r)) return 45;
                if (/\b(illustrat|infograph|maquettist|graphist|dessinat)/.test(r)) return 50;
                if (/\bcheff?e?\b/.test(r) && !/\bsous-cheff?e?\b/.test(r)) return 55;
                if (/\bsous-cheff?e?\b/.test(r)) return 60;
                if (/\brippeur\b/.test(r)) return 78;
                return 70;
            }

            // 9. COSTUME
            if (d.includes('costume')) {
                if (/\bcreat(eur|rice)\b/.test(r)) return 10;
                if (/\bcheff?e?\s+costum/.test(r)) return 15;
                if (/\b(1er|1ere|1re)\b/.test(r)) return 20;
                if (/\bcheff?e?\s+d'?atelier\b/.test(r)) return 25;
                if (/\b(coordinat|regisseu)/.test(r) && !/\bassistant/.test(r)) return 30;
                if (/\b(costumier|habilleu|couturier|teinturier|deco textile)/.test(r) && !/\bassistant/.test(r)) return 45;
                if (/\bassistant/.test(r)) return 60;
                return 70;
            }

            // 10. AUTRES DÉPARTEMENTS (Maquillage, Coiffure, SFX, VFX, Cascades, Accessoire, Éco-prod...)
            if (/\b(superviseur|superviseuse|producteur|productrice|action designer|regleur|chef|cheffe)\b/.test(r) && !/\bsous-cheff?e?\b/.test(r) && !/\bassistant/.test(r)) return 10;
            if (/\bsous-cheff?e?\b/.test(r)) return 20;
            if (/\b(1er|1ere|1re)\b/.test(r)) return 25;
            if (/\b(2nd|2nde|2e|2eme)\b/.test(r)) return 35;
            if (/\b(3e|3eme)\b/.test(r)) return 45;
            if (/\bassistant/.test(r)) return 60;
            return 50;
        };

        return essaisOffset + getBaseRank();
    };

    const filteredProfiles = allMembers.filter(profile => {
        const q = normalizeText(searchTerm.trim());
        const fullHaystack = normalizeText(
            `${profile.firstName || ''} ${profile.lastName || ''} ${profile.role || ''} ${profile.department || ''} ${profile.email || ''} ${profile.phone || ''}`
        );
        const matchesSearch = !q || q.split(/\s+/).every(token => fullHaystack.includes(token));
        const matchesDept = selectedDept === 'ALL' || profile.department === selectedDept;
        return matchesSearch && matchesDept;
    });

    // Group by Department (members sorted by cinema hierarchy, then alphabetically)
    const groupedProfiles = useMemo(() => {
        const acc = filteredProfiles.reduce((map, profile) => {
            const dept = profile.department || 'Autre';
            if (!map[dept]) map[dept] = [];
            map[dept].push(profile);
            return map;
        }, {} as Record<string, any[]>);

        Object.keys(acc).forEach((dept) => {
            acc[dept].sort((a, b) => {
                const rankA = getRoleHierarchyRank(a.role || '', dept);
                const rankB = getRoleHierarchyRank(b.role || '', dept);
                if (rankA !== rankB) return rankA - rankB;
                return `${a.firstName || ''} ${a.lastName || ''}`
                    .trim()
                    .localeCompare(`${b.firstName || ''} ${b.lastName || ''}`.trim(), 'fr');
            });
        });
        return acc;
    }, [filteredProfiles]);

    const sortedDeptEntries = useMemo(
        () => Object.entries(groupedProfiles).sort(([a], [b]) => a.localeCompare(b, 'fr')),
        [groupedProfiles]
    );

    const isFilteringActive = searchTerm.trim().length > 0 || selectedDept !== 'ALL';

    const toggleDept = (dept: string) => {
        setExpandedDepts(prev =>
            prev.includes(dept) ? prev.filter(d => d !== dept) : [...prev, dept]
        );
    };

    const allExpanded =
        sortedDeptEntries.length > 0 &&
        sortedDeptEntries.every(([dept]) => expandedDepts.includes(dept));

    const toggleExpandAll = () => {
        if (allExpanded) {
            setExpandedDepts([]);
        } else {
            setExpandedDepts(sortedDeptEntries.map(([dept]) => dept));
        }
    };

    const handleExportContacts = () => {
        if (allMembers.length === 0) return;

        let vCardContent = '';

        allMembers.forEach(member => {
            const firstName = member.firstName || '';
            const lastName = member.lastName || '';
            const fullName = `${firstName} ${lastName}`.trim();
            const phone = member.phone || '';
            const email = member.email || '';
            const role = member.role || '';
            const dept = member.department || '';
            const org = project.name || 'Per-Set';

            if (!fullName && !email && !phone) return;

            vCardContent += 'BEGIN:VCARD\n';
            vCardContent += 'VERSION:3.0\n';
            vCardContent += `FN:${fullName}\n`;
            vCardContent += `N:${lastName};${firstName};;;\n`;
            if (phone) vCardContent += `TEL;TYPE=CELL:${phone}\n`;
            if (email) vCardContent += `EMAIL;TYPE=WORK:${email}\n`;
            if (role) vCardContent += `TITLE:${role}\n`;
            if (dept) vCardContent += `NOTE:Département: ${dept}\n`;
            vCardContent += `ORG:${org}\n`;
            vCardContent += 'END:VCARD\n';
        });

        const blob = new Blob([vCardContent], { type: 'text/vcard' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Equipe_${project.name.replace(/\s+/g, '_')}.vcf`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <div className="flex items-center gap-4">
                        <h2 className="text-3xl font-bold text-white">Annuaire de l'Équipe</h2>
                        <button
                            onClick={handleExportContacts}
                            className="flex items-center gap-2 bg-cinema-800 text-slate-300 hover:bg-cinema-700 border border-cinema-600 px-3 py-1.5 rounded-lg transition-colors text-sm"
                            title="Télécharger les contacts (.vcf)"
                        >
                            <Download className="h-4 w-4" />
                            <span className="hidden sm:inline">Exporter</span>
                        </button>
                    </div>
                    <p className="text-slate-400 mt-1">
                        {filteredProfiles.length} fiches de renseignements enregistrées
                    </p>
                    {currentDept === 'PRODUCTION' && (
                        <div className="mt-3 flex gap-2">
                            <button
                                onClick={() => setShowImportModal(true)}
                                className="text-xs bg-cinema-700 hover:bg-cinema-600 text-white px-3 py-1 rounded transition-colors border border-cinema-600"
                            >
                                + Import / Créer (Hors Ligne)
                            </button>
                            {!showInvite ? (
                                <button
                                    onClick={() => setShowInvite(true)}
                                    className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded transition-colors"
                                >
                                    + Inviter un membre
                                </button>
                            ) : (
                                <div className="flex items-center gap-2 animate-in fade-in slide-in-from-left-2">
                                    <input
                                        type="email"
                                        placeholder="email@exemple.com"
                                        className="bg-cinema-900 border border-cinema-700 rounded px-2 py-1 text-sm text-white w-48"
                                        value={inviteEmail}
                                        onChange={e => setInviteEmail(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') {
                                                addMember(inviteEmail);
                                                setInviteEmail('');
                                                setShowInvite(false);
                                            }
                                        }}
                                    />
                                    <button
                                        onClick={() => {
                                            addMember(inviteEmail);
                                            setInviteEmail('');
                                            setShowInvite(false);
                                        }}
                                        className="text-xs bg-green-600 hover:bg-green-500 text-white px-2 py-1 rounded"
                                    >
                                        Inviter
                                    </button>
                                    <button
                                        onClick={() => setShowInvite(false)}
                                        className="text-white hover:text-red-400"
                                    >
                                        &times;
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap gap-2.5 sm:gap-3 w-full md:w-auto items-center">
                    <div className="relative flex-1 min-w-[180px] md:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Rechercher nom, poste..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-cinema-800 border border-cinema-700 rounded-lg pl-10 pr-4 py-2 text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                    </div>
                    <select
                        value={selectedDept}
                        onChange={(e) => setSelectedDept(e.target.value)}
                        className="bg-cinema-800 border border-cinema-700 rounded-lg px-3.5 py-2 text-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    >
                        <option value="ALL">Tous les départements</option>
                        <option value="PRODUCTION">PRODUCTION</option>
                        {Object.values(Department).map(dept => (
                            <option key={dept} value={dept}>{dept}</option>
                        ))}
                    </select>
                    {!isFilteringActive && sortedDeptEntries.length > 1 && (
                        <button
                            type="button"
                            onClick={toggleExpandAll}
                            className="bg-cinema-800 hover:bg-cinema-700 border border-cinema-700 text-slate-300 hover:text-white px-3 py-2 rounded-lg text-xs font-semibold transition-colors shrink-0"
                        >
                            {allExpanded ? 'Tout replier' : 'Tout déplier'}
                        </button>
                    )}
                </div>
            </header>

            <div className="space-y-3">
                {sortedDeptEntries.map(([dept, profiles]) => {
                    const isOpen = isFilteringActive || expandedDepts.includes(dept);
                    return (
                    <div key={dept} className="bg-cinema-800/60 rounded-xl border border-cinema-700 overflow-hidden">
                        <button
                            type="button"
                            onClick={() => toggleDept(dept)}
                            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-cinema-700/40 transition-colors text-left"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                {isOpen ? (
                                    <ChevronDown className="h-5 w-5 text-blue-400 shrink-0" />
                                ) : (
                                    <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" />
                                )}
                                <span className="text-base sm:text-lg font-bold text-white truncate">{dept}</span>
                            </div>
                            <span className="inline-flex items-center gap-1.5 bg-cinema-900/90 border border-cinema-700 text-slate-300 px-2.5 py-1 rounded-full text-xs font-bold shrink-0">
                                <Users className="h-3.5 w-3.5 text-blue-400" />
                                {profiles.length}
                            </span>
                        </button>

                        {isOpen && (
                        <div className="p-4 pt-3 border-t border-cinema-700/70 bg-cinema-900/25 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {profiles.map((profile, idx) => (
                                <div
                                    key={profile.id || `${profile.email}_${profile.firstName}_${profile.lastName}_${idx}`}
                                    onClick={() => currentDept === 'PRODUCTION' && setSelectedProfile(profile)}
                                    className={`bg-cinema-800 rounded-xl border border-cinema-700 p-4 transition-all group ${currentDept === 'PRODUCTION'
                                        ? 'hover:border-blue-500/50 hover:bg-cinema-800/80 cursor-pointer active:scale-[0.99]'
                                        : ''
                                        }`}
                                >
                                    <div className="flex justify-between items-start mb-4">
                                        <div>
                                            <h4 className="font-bold text-white text-lg flex items-center gap-2">
                                                {profile.firstName} {profile.lastName}
                                                {/* Kick Button */}
                                                {currentDept === 'PRODUCTION' && (
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (confirm(`Voulez-vous vraiment retirer ${profile.firstName} du projet ?`)) {
                                                                if (profile.isOffline) {
                                                                    deleteOfflineMember(profile.id);
                                                                } else {
                                                                    removeMember(profile.id);
                                                                }
                                                            }
                                                        }}
                                                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-red-500 transition-all ml-2"
                                                        title="Retirer du projet"
                                                    >
                                                        &times;
                                                    </button>
                                                )}
                                            </h4>
                                            <p className="text-blue-400 text-sm">{profile.role}</p>
                                        </div>
                                        {/* Status Badges */}
                                        <div className="flex gap-1">
                                            {currentDept === 'PRODUCTION' && (
                                                <>
                                                    {profile.rib && <div title="RIB" className="h-2 w-2 rounded-full bg-green-500" />}
                                                    {profile.idCard && <div title="CNI" className="h-2 w-2 rounded-full bg-blue-500" />}
                                                    {profile.cmbCard && <div title="CMB" className="h-2 w-2 rounded-full bg-purple-500" />}
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-2 text-sm text-slate-400 mb-4">
                                        {/* Privacy Check */}
                                        {(currentDept === 'PRODUCTION' ||
                                            !profile.privacySettings?.contactVisibility ||
                                            profile.privacySettings.contactVisibility === 'TEAM') ? (
                                            <>
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Mail className="h-4 w-4 shrink-0" />
                                                    <a href={`mailto:${profile.email}`} onClick={e => e.stopPropagation()} className="hover:text-white transition-colors truncate">{profile.email || '—'}</a>
                                                </div>
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Phone className="h-4 w-4 shrink-0" />
                                                    <a href={`tel:${profile.phone}`} onClick={e => e.stopPropagation()} className="hover:text-white transition-colors truncate">{profile.phone || '—'}</a>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="flex flex-col gap-2 py-1">
                                                <div className="flex items-center gap-2 text-slate-600">
                                                    <Mail className="h-4 w-4" />
                                                    <span className="italic">Masqué (Privé)</span>
                                                </div>
                                                <div className="flex items-center gap-2 text-slate-600">
                                                    <Phone className="h-4 w-4" />
                                                    <span className="italic">Masqué (Privé)</span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex justify-end pt-2 border-t border-cinema-700/50">
                                        {(currentDept === 'PRODUCTION' ||
                                            !profile.privacySettings?.contactVisibility ||
                                            profile.privacySettings.contactVisibility === 'TEAM') && (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const firstName = profile.firstName || '';
                                                        const lastName = profile.lastName || '';
                                                        const fullName = `${firstName} ${lastName}`.trim();
                                                        const phone = profile.phone || '';
                                                        const email = profile.email || '';
                                                        const role = profile.role || '';
                                                        const dept = profile.department || '';
                                                        const org = project.name || 'Per-Set';

                                                        let vCardContent = 'BEGIN:VCARD\nVERSION:3.0\n';
                                                        vCardContent += `FN:${fullName}\n`;
                                                        vCardContent += `N:${lastName};${firstName};;;\n`;
                                                        if (phone) vCardContent += `TEL;TYPE=CELL:${phone}\n`;
                                                        if (email) vCardContent += `EMAIL;TYPE=WORK:${email}\n`;
                                                        if (role) vCardContent += `TITLE:${role}\n`;
                                                        if (dept) vCardContent += `NOTE:Département: ${dept}\n`;
                                                        vCardContent += `ORG:${org}\n`;
                                                        vCardContent += 'END:VCARD\n';

                                                        const blob = new Blob([vCardContent], { type: 'text/vcard' });
                                                        const url = window.URL.createObjectURL(blob);
                                                        const link = document.createElement('a');
                                                        link.href = url;
                                                        link.setAttribute('download', `${firstName}_${lastName}.vcf`);
                                                        document.body.appendChild(link);
                                                        link.click();
                                                        document.body.removeChild(link);
                                                    }}
                                                    className="text-xs flex items-center gap-1.5 text-slate-500 hover:text-white transition-colors p-1.5 hover:bg-cinema-700/50 rounded"
                                                    title="Exporter le contact"
                                                >
                                                    <Download className="h-3 w-3" />
                                                    Exporter
                                                </button>
                                            )}
                                    </div>

                                    {currentDept === 'PRODUCTION' && (
                                        <div className="pt-4 border-t border-cinema-700 grid grid-cols-2 gap-2">
                                            <DocumentButton label="RIB" hasDoc={!!profile.rib} url={profile.rib} />
                                            <DocumentButton label="CNI" hasDoc={!!profile.idCard} url={profile.idCard} />
                                            <DocumentButton label="CMB" hasDoc={!!profile.cmbCard} url={profile.cmbCard} />
                                            <DocumentButton label="Permis" hasDoc={!!profile.drivingLicense} url={profile.drivingLicense} />
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                        )}
                    </div>
                    );
                })}

                {filteredProfiles.length === 0 && (
                    <div className="text-center py-12 text-slate-500">
                        Aucun membre trouvé correspondant à votre recherche.
                    </div>
                )}
            </div>
            {/* Invite Modal */}
            {selectedProfile && (
                <ProfileDetailModal profile={selectedProfile} onClose={() => setSelectedProfile(null)} />
            )}
            {showImportModal && (
                <ImportMemberModal onClose={() => setShowImportModal(false)} />
            )}
        </div>
    );
};

