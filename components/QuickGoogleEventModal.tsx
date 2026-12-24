import React, { useState, useEffect } from 'react';
import { CalendarPlus, Clock, ExternalLink, KeyRound, MapPin, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useProject } from '../context/ProjectContext';
import { useLogistics } from '../context/LogisticsContext';
import { toLocalDateStr } from '../utils/dateUtils';
import {
    buildCustomGoogleEventTemplateUrl,
    getGoogleClientId,
    hasEnvGoogleClientId,
    setStoredGoogleClientId,
} from '../services/googleCalendarService';

interface QuickGoogleEventModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const COLOR_OPTIONS: Array<{ id: string; label: string; dotClass: string }> = [
    { id: '', label: 'Défaut', dotClass: 'bg-slate-400' },
    { id: '5', label: 'Enlèvement / Rappel', dotClass: 'bg-amber-400' },
    { id: '9', label: 'Retour / Logistique', dotClass: 'bg-blue-400' },
    { id: '10', label: 'Tournage / Plateau', dotClass: 'bg-emerald-400' },
    { id: '3', label: 'Réunion / Repérage', dotClass: 'bg-purple-400' },
    { id: '11', label: 'Urgent', dotClass: 'bg-red-400' },
];

export const QuickGoogleEventModal: React.FC<QuickGoogleEventModalProps> = ({ isOpen, onClose }) => {
    const { project } = useProject();
    const { addCustomGoogleCalendarEvent, gcalCalendarId, gcalSyncing } = useLogistics();

    const todayStr = toLocalDateStr();

    const [title, setTitle] = useState('');
    const [date, setDate] = useState(todayStr);
    const [startTime, setStartTime] = useState('09:00');
    const [endTime, setEndTime] = useState('10:00');
    const [allDay, setAllDay] = useState(false);
    const [location, setLocation] = useState('');
    const [description, setDescription] = useState('');
    const [colorId, setColorId] = useState('');
    const [clientIdInput, setClientIdInput] = useState(() => getGoogleClientId());
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setClientIdInput(getGoogleClientId());
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const activeClientId = clientIdInput.trim() || getGoogleClientId();
    const usingEnvClientId = hasEnvGoogleClientId();

    const handleSaveClientId = () => {
        setStoredGoogleClientId(clientIdInput);
        if (clientIdInput.trim()) {
            toast.success('Client ID Google enregistré.');
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !date) return;

        if (!activeClientId) {
            toast.error('Renseignez d’abord le Client ID Google OAuth ou utilisez le lien rapide.');
            return;
        }

        if (!usingEnvClientId && clientIdInput.trim() && clientIdInput.trim() !== getGoogleClientId()) {
            setStoredGoogleClientId(clientIdInput.trim());
        }

        setSubmitting(true);
        try {
            await addCustomGoogleCalendarEvent({
                title: title.trim(),
                date,
                startTime,
                endTime,
                allDay,
                location: location.trim(),
                description: description.trim(),
                colorId: colorId || undefined,
            });
            setTitle('');
            setLocation('');
            setDescription('');
            onClose();
        } catch {
            // Error toast handled in LogisticsContext
        } finally {
            setSubmitting(false);
        }
    };

    const fallbackUrl = buildCustomGoogleEventTemplateUrl(
        {
            title: title.trim() || 'Événement Per-Set',
            date,
            startTime,
            endTime,
            allDay,
            location,
            description,
        },
        project.name
    );

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                className="bg-cinema-800 border border-cinema-700 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h3 className="text-xl font-bold text-white flex items-center gap-2">
                            <CalendarPlus className="h-5 w-5 text-blue-400" />
                            Ajouter à mon Google Agenda
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                            <span>
                                Agenda cible : <strong className="text-emerald-300">Per-Set — {project.name}</strong>
                            </span>
                            {gcalCalendarId && (
                                <a
                                    href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(gcalCalendarId)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-400 hover:underline inline-flex items-center gap-1"
                                >
                                    Ouvrir <ExternalLink className="h-3 w-3" />
                                </a>
                            )}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-cinema-700 transition-colors"
                    >
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {!activeClientId && !usingEnvClientId && (
                    <div className="bg-cinema-900/90 border border-amber-500/30 rounded-xl p-3 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                            <KeyRound className="h-4 w-4" />
                            Client ID Google OAuth requis (1 fois)
                        </div>
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={clientIdInput}
                                onChange={(e) => setClientIdInput(e.target.value)}
                                placeholder="28125070596-xxxx.apps.googleusercontent.com"
                                className="flex-1 bg-cinema-800 border border-cinema-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                            />
                            <button
                                type="button"
                                onClick={handleSaveClientId}
                                disabled={!clientIdInput.trim()}
                                className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white px-3 py-2 rounded-lg text-xs font-bold"
                            >
                                OK
                            </button>
                        </div>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                            Titre de l’événement *
                        </label>
                        <input
                            type="text"
                            required
                            autoFocus
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="Ex: Repérage décor, Réunion prod, Rappel loueur..."
                            className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Date *</label>
                            <input
                                type="date"
                                required
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                            />
                        </div>
                        <div className="flex items-end pb-2">
                            <label className="inline-flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={allDay}
                                    onChange={(e) => setAllDay(e.target.checked)}
                                    className="h-4 w-4 rounded border-cinema-600 bg-cinema-900 text-blue-500 focus:ring-blue-500"
                                />
                                Toute la journée
                            </label>
                        </div>
                    </div>

                    {!allDay && (
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                                    Heure début
                                </label>
                                <div className="relative">
                                    <Clock className="h-4 w-4 text-slate-500 absolute left-3 top-3 pointer-events-none" />
                                    <input
                                        type="time"
                                        value={startTime}
                                        onChange={(e) => setStartTime(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg pl-9 pr-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-400 uppercase mb-1">
                                    Heure fin
                                </label>
                                <div className="relative">
                                    <Clock className="h-4 w-4 text-slate-500 absolute left-3 top-3 pointer-events-none" />
                                    <input
                                        type="time"
                                        value={endTime}
                                        onChange={(e) => setEndTime(e.target.value)}
                                        className="w-full bg-cinema-900 border border-cinema-700 rounded-lg pl-9 pr-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Lieu</label>
                        <div className="relative">
                            <MapPin className="h-4 w-4 text-slate-500 absolute left-3 top-3 pointer-events-none" />
                            <input
                                type="text"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                placeholder="Adresse, studio, bureau prod..."
                                className="w-full bg-cinema-900 border border-cinema-700 rounded-lg pl-9 pr-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Notes</label>
                        <textarea
                            rows={2}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Détails, contacts, lien..."
                            className="w-full bg-cinema-900 border border-cinema-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">
                            Couleur Google Agenda
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {COLOR_OPTIONS.map((opt) => (
                                <button
                                    key={opt.id || 'default'}
                                    type="button"
                                    onClick={() => setColorId(opt.id)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-colors ${colorId === opt.id
                                        ? 'bg-blue-500/20 text-white border-blue-400'
                                        : 'bg-cinema-900 text-slate-400 border-cinema-700 hover:text-white'
                                        }`}
                                >
                                    <span className={`h-2.5 w-2.5 rounded-full ${opt.dotClass}`} />
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-cinema-700">
                        <a
                            href={fallbackUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-slate-400 hover:text-blue-300 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg hover:bg-cinema-700/50 transition-colors"
                        >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Ouvrir sur Google Agenda
                        </a>

                        <div className="flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors"
                            >
                                Annuler
                            </button>
                            <button
                                type="submit"
                                disabled={submitting || gcalSyncing || !title.trim() || !activeClientId}
                                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-lg font-bold text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20"
                            >
                                <CalendarPlus className="h-4 w-4" />
                                {submitting ? 'Ajout...' : 'Ajouter à l’agenda'}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
};
