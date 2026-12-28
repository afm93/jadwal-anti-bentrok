import React, { useMemo, useRef, useState } from 'react';
import { CalendarOff, Check, Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import {
  Assignment,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  SubjectColorKey,
  SUBJECT_COLOR_STYLES,
  Teacher,
  generateId,
  makeSlotKey,
} from '../types';
import { getLessonSlotsForDay, getMaxLessonSlotsPerDay, getTeacherLoadMap } from '../lib/scheduler';
import {
  TeacherImportPreview,
  downloadTeacherImportTemplate,
  parseTeacherImportFile,
} from '../lib/importer';

interface Props {
  school: SchoolConfig;
  teachers: Teacher[];
  subjects: Subject[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  onSaveTeacher: (t: Teacher) => Promise<void> | void;
  onDeleteTeacher: (id: string) => Promise<void> | void;
  onSaveSubject: (s: Subject) => Promise<void> | void;
  onDeleteSubject: (id: string) => Promise<void> | void;
  onApplyPresetRooms: () => Promise<void> | void;
  onImportTeachersAndSubjects: (newSubjects: Subject[], teachersToCreate: Teacher[], teachersToUpdate: Teacher[]) => Promise<void> | void;
}

const COLOR_KEYS = Object.keys(SUBJECT_COLOR_STYLES) as SubjectColorKey[];

export const TeachersSubjectsView: React.FC<Props> = ({
  school,
  teachers,
  subjects,
  assignments,
  schedule,
  onSaveTeacher,
  onDeleteTeacher,
  onSaveSubject,
  onDeleteSubject,
  onApplyPresetRooms,
  onImportTeachersAndSubjects,
}) => {
  const [tab, setTab] = useState<'teachers' | 'subjects'>('teachers');
  const [search, setSearch] = useState('');

  // Teacher modal state
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [availabilityTeacher, setAvailabilityTeacher] = useState<Teacher | null>(null);

  // Subject modal state
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  // Import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importPreview, setImportPreview] = useState<TeacherImportPreview | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const loadMap = useMemo(
    () => getTeacherLoadMap(school, teachers, assignments, schedule),
    [school, teachers, assignments, schedule]
  );
  const maxLessonRows = useMemo(() => getMaxLessonSlotsPerDay(school), [school]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...teachers]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter((t) => {
        if (!q) return true;
        const subjNames = t.subjectIds.map((id) => subjectById.get(id)?.name || '').join(' ').toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.code.toLowerCase().includes(q) ||
          t.nip.toLowerCase().includes(q) ||
          subjNames.includes(q)
        );
      });
  }, [teachers, search, subjectById]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...subjects]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q));
  }, [subjects, search]);

  const openNewTeacher = () => {
    const nextNum = teachers.length + 1;
    setEditingTeacher({
      id: generateId('guru'),
      code: `G${String(nextNum).padStart(2, '0')}`,
      name: '',
      nip: '',
      subjectIds: [],
      maxJpPerWeek: school.globalMaxJpPerTeacher || 28,
      unavailableSlots: [],
      notes: '',
    });
  };

  const openNewSubject = () => {
    setEditingSubject({
      id: generateId('mapel'),
      code: '',
      name: '',
      defaultJp: 2,
      colorKey: COLOR_KEYS[subjects.length % COLOR_KEYS.length],
      requiresSpecialRoom: false,
      defaultRoomName: '',
    });
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher || !editingTeacher.name.trim() || !editingTeacher.code.trim()) return;
    await onSaveTeacher({
      ...editingTeacher,
      code: editingTeacher.code.trim().toUpperCase(),
      name: editingTeacher.name.trim(),
      nip: editingTeacher.nip.trim(),
      maxJpPerWeek: Math.max(1, Math.min(60, Number(editingTeacher.maxJpPerWeek) || 24)),
      notes: editingTeacher.notes.trim(),
    });
    setEditingTeacher(null);
  };

  const handleSubjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubject || !editingSubject.name.trim() || !editingSubject.code.trim()) return;
    await onSaveSubject({
      ...editingSubject,
      code: editingSubject.code.trim().toUpperCase(),
      name: editingSubject.name.trim(),
      defaultJp: Math.max(1, Math.min(20, Number(editingSubject.defaultJp) || 2)),
      defaultRoomName: editingSubject.requiresSpecialRoom ? editingSubject.defaultRoomName.trim() : '',
    });
    setEditingSubject(null);
  };

  const toggleUnavailableSlot = (slotKey: string) => {
    if (!availabilityTeacher) return;
    const exists = availabilityTeacher.unavailableSlots.includes(slotKey);
    setAvailabilityTeacher({
      ...availabilityTeacher,
      unavailableSlots: exists
        ? availabilityTeacher.unavailableSlots.filter((k) => k !== slotKey)
        : [...availabilityTeacher.unavailableSlots, slotKey],
    });
  };

  const toggleDayUnavailable = (day: SchoolConfig['activeDays'][number]) => {
    if (!availabilityTeacher) return;
    const dayKeys = getLessonSlotsForDay(school, day).map((s) => makeSlotKey(day, s.id));
    const allBlocked = dayKeys.length > 0 && dayKeys.every((k) => availabilityTeacher.unavailableSlots.includes(k));
    const next = allBlocked
      ? availabilityTeacher.unavailableSlots.filter((k) => !dayKeys.includes(k))
      : Array.from(new Set([...availabilityTeacher.unavailableSlots, ...dayKeys]));
    setAvailabilityTeacher({ ...availabilityTeacher, unavailableSlots: next });
  };

  const saveAvailability = async () => {
    if (!availabilityTeacher) return;
    await onSaveTeacher(availabilityTeacher);
    setAvailabilityTeacher(null);
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    setImportFileName(file.name);
    try {
      const preview = await parseTeacherImportFile(file, teachers, subjects, school.globalMaxJpPerTeacher || 28);
      setImportPreview(preview);
    } catch {
      setImportPreview({
        newSubjects: [],
        teachersToCreate: [],
        teachersToUpdate: [],
        warnings: ['Gagal membaca file. Pastikan format file adalah .xlsx, .xls, atau .csv yang valid.'],
        totalRows: 0,
        skippedRows: 0,
      });
    } finally {
      setImportBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    if (importPreview.teachersToCreate.length === 0 && importPreview.teachersToUpdate.length === 0 && importPreview.newSubjects.length === 0) {
      return;
    }
    setImportBusy(true);
    try {
      await onImportTeachersAndSubjects(
        importPreview.newSubjects,
        importPreview.teachersToCreate,
        importPreview.teachersToUpdate
      );
      setImportOpen(false);
      setImportPreview(null);
      setImportFileName('');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => { setTab('teachers'); setSearch(''); }}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'teachers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Guru ({teachers.length})
          </button>
          <button
            type="button"
            onClick={() => { setTab('subjects'); setSearch(''); }}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'subjects' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mata Pelajaran ({subjects.length})
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'teachers' ? 'Cari nama, kode, mapel...' : 'Cari nama atau kode mapel...'}
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg w-full sm:w-64 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <button
            type="button"
            onClick={() => { setImportPreview(null); setImportFileName(''); setImportOpen(true); }}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Impor Excel / CSV
          </button>

          <button
            type="button"
            onClick={tab === 'teachers' ? openNewTeacher : openNewSubject}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tab === 'teachers' ? 'Tambah Guru' : 'Tambah Mapel'}
          </button>
        </div>
      </div>

      {tab === 'teachers' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
            <p className="text-xs text-slate-600">
              Setiap guru cukup didaftarkan <strong className="text-slate-900">satu kali</strong> sebagai identitas unik, meskipun mengampu dua mata pelajaran atau lebih. Total JP dihitung otomatis dari seluruh penugasan lintas mapel.
            </p>
          </div>
          {filteredTeachers.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada data guru</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Tambahkan identitas guru dan centang satu atau lebih mata pelajaran yang diampu.
              </p>
              <button
                type="button"
                onClick={openNewTeacher}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Guru Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-20">Kode</th>
                    <th className="px-4 py-3">Nama Guru & NIP</th>
                    <th className="px-4 py-3">Mata Pelajaran Diampu</th>
                    <th className="px-4 py-3 text-right w-36">Total Beban</th>
                    <th className="px-4 py-3 text-right w-32">Slot Terblokir</th>
                    <th className="px-4 py-3 text-right w-40">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTeachers.map((t) => {
                    const load = loadMap.get(t.id);
                    const assigned = load?.assignedJp || 0;
                    const maxJp = load?.maxJp || t.maxJpPerWeek;
                    const over = assigned > maxJp;
                    const allSubjIds = Array.from(new Set([...t.subjectIds, ...(load?.subjectIds || [])]));
                    const subjLabels = allSubjIds.map((id) => subjectById.get(id)?.name || id);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums">{t.code}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{t.name}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {t.nip ? `NIP ${t.nip}` : 'NIP belum diisi'}
                            {allSubjIds.length > 1 ? ` · Multi-mapel (${allSubjIds.length})` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {subjLabels.length > 0 ? (
                            <span>{subjLabels.join(', ')}</span>
                          ) : (
                            <span className="text-slate-400">Belum dipilih</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <span className={over ? 'font-bold text-red-700' : 'font-semibold text-slate-900'}>
                            {assigned} / {maxJp} JP
                          </span>
                          {over && <div className="text-[11px] text-red-700 font-sans">Melebihi batas</div>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                          {t.unavailableSlots.length > 0 ? `${t.unavailableSlots.length} slot` : 'Bebas'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setAvailabilityTeacher({ ...t })}
                              title="Atur ketersediaan jam guru"
                              className="p-1.5 text-slate-600 hover:text-teal-700 hover:bg-teal-50 rounded-md cursor-pointer"
                            >
                              <CalendarOff className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTeacher({ ...t, subjectIds: [...t.subjectIds] })}
                              title="Edit data guru"
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTeacher(t.id)}
                              title="Hapus guru"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <p className="text-xs text-slate-600">
              Pisahkan nama ruang dengan koma untuk pool ruang bersama (contoh: <strong className="font-mono text-slate-900">PID 1, PID 2, PID 3</strong>). Sistem otomatis membagi ruang agar tidak bentrok.
            </p>
            {subjects.length > 0 && (
              <button
                type="button"
                onClick={onApplyPresetRooms}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 border border-teal-200 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Terapkan Aturan Lab & PID
              </button>
            )}
          </div>
          {filteredSubjects.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada mata pelajaran</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Tambahkan mata pelajaran lengkap dengan kode, JP default per minggu, dan kebutuhan ruang khusus.
              </p>
              <button
                type="button"
                onClick={openNewSubject}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Mapel Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-24">Kode</th>
                    <th className="px-4 py-3">Nama Mata Pelajaran</th>
                    <th className="px-4 py-3 w-32 text-right">JP Default</th>
                    <th className="px-4 py-3 w-48">Ruang Khusus</th>
                    <th className="px-4 py-3 w-32 text-right">Guru Terkait</th>
                    <th className="px-4 py-3 w-28 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSubjects.map((s) => {
                    const style = SUBJECT_COLOR_STYLES[s.colorKey] || SUBJECT_COLOR_STYLES.slate;
                    const teacherCount = teachers.filter((t) => t.subjectIds.includes(s.id)).length;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className={`inline-block px-2 py-0.5 text-xs font-mono font-semibold rounded border ${style.bg} ${style.border} ${style.text}`}>
                            {s.code}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{s.defaultJp} JP</td>
                        <td className="px-4 py-3 text-slate-600">
                          {s.requiresSpecialRoom && s.defaultRoomName ? s.defaultRoomName : 'Ruang kelas reguler'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                          {teacherCount > 0 ? `${teacherCount} guru` : <span className="text-amber-700 font-sans text-xs">Belum ada</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingSubject({ ...s })}
                              aria-label="Edit mapel"
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSubject(s.id)}
                              aria-label="Hapus mapel"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Teacher Form Modal */}
      {editingTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleTeacherSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {teachers.some((t) => t.id === editingTeacher.id) ? 'Edit Identitas Guru' : 'Tambah Guru Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kode Unik *</label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={editingTeacher.code}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, code: e.target.value })}
                  placeholder="G01"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap Guru *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editingTeacher.name}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, name: e.target.value })}
                  placeholder="Andi Pratama, M.Pd."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">NIP (Opsional)</label>
                <input
                  type="text"
                  maxLength={40}
                  value={editingTeacher.nip}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, nip: e.target.value })}
                  placeholder="19830109..."
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Maks. JP / Minggu</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={editingTeacher.maxJpPerWeek}
                  onChange={(e) => setEditingTeacher({ ...editingTeacher, maxJpPerWeek: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Mata Pelajaran yang Diampu (boleh pilih lebih dari satu)
              </label>
              {subjects.length === 0 ? (
                <p className="text-xs text-slate-500 p-3 bg-slate-50 rounded-lg">
                  Tambahkan mata pelajaran terlebih dahulu pada tab Mata Pelajaran.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-3 border border-slate-200 rounded-lg bg-slate-50/50">
                  {subjects.map((s) => {
                    const checked = editingTeacher.subjectIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs cursor-pointer border transition-colors ${
                          checked ? 'bg-teal-50 border-teal-300 text-teal-900 font-medium' : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? editingTeacher.subjectIds.filter((id) => id !== s.id)
                              : [...editingTeacher.subjectIds, s.id].slice(0, 15);
                            setEditingTeacher({ ...editingTeacher, subjectIds: next });
                          }}
                          className="accent-teal-700"
                        />
                        <span className="truncate">{s.name} ({s.code})</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Catatan (Opsional)</label>
              <input
                type="text"
                maxLength={240}
                value={editingTeacher.notes}
                onChange={(e) => setEditingTeacher({ ...editingTeacher, notes: e.target.value })}
                placeholder="Contoh: Koordinator Lab / Tugas Tambahan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingTeacher(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Simpan Guru
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Teacher Availability Modal */}
      {availabilityTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Ketersediaan Waktu Mengajar</h3>
                <p className="text-sm text-slate-600 mt-0.5">
                  {availabilityTeacher.name} ({availabilityTeacher.code}) · Klik kotak untuk menandai jam <strong>tidak tersedia</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAvailabilityTeacher(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-2 border border-slate-200 bg-slate-50 text-left font-semibold text-slate-700 w-28">Jam</th>
                    {school.activeDays.map((day) => (
                      <th key={day} className="p-2 border border-slate-200 bg-slate-50 text-center">
                        <button
                          type="button"
                          onClick={() => toggleDayUnavailable(day)}
                          className="font-semibold text-slate-800 hover:text-teal-700 underline-offset-2 hover:underline cursor-pointer"
                        >
                          {day}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: maxLessonRows }).map((_, rowIdx) => (
                    <tr key={rowIdx}>
                      <td className="p-2 border border-slate-200 bg-slate-50 font-mono tabular-nums text-slate-700 font-semibold">
                        JP {rowIdx + 1}
                      </td>
                      {school.activeDays.map((day) => {
                        const slot = getLessonSlotsForDay(school, day)[rowIdx];
                        if (!slot) {
                          return (
                            <td key={`${day}_${rowIdx}`} className="p-1 border border-slate-200 bg-slate-50 text-center text-[10px] text-slate-400">
                              —
                            </td>
                          );
                        }
                        const sk = makeSlotKey(day, slot.id);
                        const blocked = availabilityTeacher.unavailableSlots.includes(sk);
                        return (
                          <td key={sk} className="p-1 border border-slate-200">
                            <button
                              type="button"
                              onClick={() => toggleUnavailableSlot(sk)}
                              className={`w-full py-1.5 px-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                blocked
                                  ? 'bg-red-50 text-red-800 border border-red-200'
                                  : 'bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-800'
                              }`}
                            >
                              <div>{blocked ? 'Tidak Bisa' : 'Tersedia'}</div>
                              <div className="text-[9px] font-mono opacity-75">{slot.startTime}-{slot.endTime}</div>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAvailabilityTeacher({ ...availabilityTeacher, unavailableSlots: [] })}
                className="text-sm text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
              >
                Kosongkan Semua Blokir
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAvailabilityTeacher(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={saveAvailability}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  Simpan Ketersediaan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subject Form Modal */}
      {editingSubject && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubjectSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {subjects.some((s) => s.id === editingSubject.id) ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kode *</label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  value={editingSubject.code}
                  onChange={(e) => setEditingSubject({ ...editingSubject, code: e.target.value })}
                  placeholder="MTK"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Mapel *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editingSubject.name}
                  onChange={(e) => setEditingSubject({ ...editingSubject, name: e.target.value })}
                  placeholder="Matematika"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">JP Default / Minggu</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editingSubject.defaultJp}
                  onChange={(e) => setEditingSubject({ ...editingSubject, defaultJp: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Warna Label Grid</label>
                <select
                  value={editingSubject.colorKey}
                  onChange={(e) => setEditingSubject({ ...editingSubject, colorKey: e.target.value as SubjectColorKey })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-700"
                >
                  {COLOR_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {SUBJECT_COLOR_STYLES[k].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingSubject.requiresSpecialRoom}
                  onChange={(e) => setEditingSubject({ ...editingSubject, requiresSpecialRoom: e.target.checked })}
                  className="accent-teal-700"
                />
                Memerlukan ruang belajar khusus (Lab / Lapangan)
              </label>
              {editingSubject.requiresSpecialRoom && (
                <div className="space-y-1">
                  <input
                    type="text"
                    maxLength={64}
                    value={editingSubject.defaultRoomName}
                    onChange={(e) => setEditingSubject({ ...editingSubject, defaultRoomName: e.target.value })}
                    placeholder="Contoh: Lab IPA, Lab Komputer, PID-MTK, atau PID 1, PID 2, PID 3"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                  />
                  <p className="text-[11px] text-slate-500">
                    Untuk beberapa ruang alternatif (pool), pisahkan dengan koma seperti: <span className="font-mono">PID 1, PID 2, PID 3</span>.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Simpan Mapel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Teacher & Subject Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Impor Data Guru & Mata Pelajaran</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Unggah file <strong>.xlsx</strong>, <strong>.xls</strong>, atau <strong>.csv</strong>. Guru dengan nama/NIP/kode sama otomatis digabung menjadi satu identitas unik (multi-mapel).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-xs text-slate-700 space-y-0.5">
                <div className="font-semibold text-slate-900">Format kolom yang dikenali otomatis:</div>
                <div className="font-mono text-[11px] text-slate-600">
                  Kode Guru · Nama Guru · NIP · Mata Pelajaran · Maks JP · Catatan
                </div>
                <div className="text-slate-500">
                  Pisahkan beberapa mapel dengan koma/titik koma (misal: <span className="font-mono">Matematika, Informatika</span>).
                </div>
              </div>
              <button
                type="button"
                onClick={downloadTeacherImportTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Template Excel
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importBusy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-50 border border-teal-300 hover:bg-teal-100 text-teal-900 text-sm font-medium rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {importBusy ? 'Membaca file...' : 'Pilih File Excel / CSV'}
              </button>
              {importFileName && (
                <span className="text-xs font-mono text-slate-600 truncate">{importFileName}</span>
              )}
            </div>

            {importPreview && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="text-slate-500">Baris Dibaca</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {importPreview.totalRows}
                    </div>
                  </div>
                  <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg">
                    <div className="text-teal-700">Guru Baru</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-teal-900 mt-0.5">
                      {importPreview.teachersToCreate.length}
                    </div>
                  </div>
                  <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg">
                    <div className="text-sky-700">Guru Diperbarui</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-sky-900 mt-0.5">
                      {importPreview.teachersToUpdate.length}
                    </div>
                  </div>
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <div className="text-emerald-700">Mapel Baru</div>
                    <div className="text-lg font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                      {importPreview.newSubjects.length}
                    </div>
                  </div>
                </div>

                {importPreview.warnings.length > 0 && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-1 max-h-28 overflow-y-auto">
                    {importPreview.warnings.map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                {importPreview.newSubjects.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">
                      Mata Pelajaran Baru yang Akan Dibuat (otomatis mendeteksi aturan Lab & PID):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {importPreview.newSubjects.map((s) => (
                        <span
                          key={s.id}
                          className="px-2 py-1 text-[11px] font-mono bg-emerald-50 border border-emerald-200 text-emerald-900 rounded"
                        >
                          {s.code} · {s.name}
                          {s.defaultRoomName ? ` [${s.defaultRoomName}]` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {(importPreview.teachersToCreate.length > 0 || importPreview.teachersToUpdate.length > 0) && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                        <tr>
                          <th className="px-3 py-2 w-20">Status</th>
                          <th className="px-3 py-2 w-16">Kode</th>
                          <th className="px-3 py-2">Nama Guru</th>
                          <th className="px-3 py-2">Mapel</th>
                          <th className="px-3 py-2 w-20 text-right">Maks JP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[
                          ...importPreview.teachersToCreate.map((t) => ({ t, status: 'Baru' as const })),
                          ...importPreview.teachersToUpdate.map((t) => ({ t, status: 'Gabung' as const })),
                        ].map(({ t, status }) => {
                          const allSubjMap = new Map([
                            ...subjects.map((s) => [s.id, s] as const),
                            ...importPreview.newSubjects.map((s) => [s.id, s] as const),
                          ]);
                          const subjLabels = t.subjectIds.map((id) => allSubjMap.get(id)?.name || id);
                          return (
                            <tr key={`${status}_${t.id}`}>
                              <td className="px-3 py-2 font-semibold">
                                <span className={status === 'Baru' ? 'text-teal-700' : 'text-sky-700'}>{status}</span>
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold text-slate-900">{t.code}</td>
                              <td className="px-3 py-2 text-slate-900">{t.name}</td>
                              <td className="px-3 py-2 text-slate-600">{subjLabels.join(', ') || '—'}</td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{t.maxJpPerWeek}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={
                  importBusy ||
                  !importPreview ||
                  (importPreview.teachersToCreate.length === 0 &&
                    importPreview.teachersToUpdate.length === 0 &&
                    importPreview.newSubjects.length === 0)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Konfirmasi Impor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
