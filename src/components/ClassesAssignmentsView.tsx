import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Assignment,
  Classroom,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  Teacher,
  generateId,
} from '../types';
import { getLessonSlots, getTeacherLoadMap } from '../lib/scheduler';

interface Props {
  school: SchoolConfig;
  classrooms: Classroom[];
  teachers: Teacher[];
  subjects: Subject[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  onSaveClassroom: (c: Classroom) => Promise<void> | void;
  onDeleteClassroom: (id: string) => Promise<void> | void;
  onSaveAssignment: (a: Assignment) => Promise<void> | void;
  onDeleteAssignment: (id: string) => Promise<void> | void;
}

export const ClassesAssignmentsView: React.FC<Props> = ({
  school,
  classrooms,
  teachers,
  subjects,
  assignments,
  schedule,
  onSaveClassroom,
  onDeleteClassroom,
  onSaveAssignment,
  onDeleteAssignment,
}) => {
  const [tab, setTab] = useState<'classes' | 'assignments'>('assignments');
  const [selectedClassId, setSelectedClassId] = useState<string>(classrooms[0]?.id || 'ALL');
  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [editingAsg, setEditingAsg] = useState<Assignment | null>(null);

  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const classById = useMemo(() => new Map(classrooms.map((c) => [c.id, c])), [classrooms]);
  const weeklyCapacity = useMemo(
    () => school.activeDays.length * getLessonSlots(school).length,
    [school]
  );
  const loadMap = useMemo(
    () => getTeacherLoadMap(school, teachers, assignments, schedule),
    [school, teachers, assignments, schedule]
  );

  const activeClassId =
    selectedClassId !== 'ALL' && !classById.has(selectedClassId)
      ? classrooms[0]?.id || 'ALL'
      : selectedClassId;

  const filteredAssignments = useMemo(() => {
    const list =
      activeClassId === 'ALL' ? assignments : assignments.filter((a) => a.classId === activeClassId);
    return [...list].sort((a, b) => {
      const ca = classById.get(a.classId)?.name || '';
      const cb = classById.get(b.classId)?.name || '';
      if (ca !== cb) return ca.localeCompare(cb);
      const sa = subjectById.get(a.subjectId)?.name || '';
      const sb = subjectById.get(b.subjectId)?.name || '';
      return sa.localeCompare(sb);
    });
  }, [assignments, activeClassId, classById, subjectById]);

  const classJpTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assignments) {
      map.set(a.classId, (map.get(a.classId) || 0) + a.jpPerWeek);
    }
    return map;
  }, [assignments]);

  const openNewClass = () => {
    setEditingClass({
      id: generateId('kelas'),
      name: '',
      grade: 'VII',
      roomName: `R.${String(classrooms.length + 1).padStart(2, '0')}`,
      homeroomTeacherId: '',
    });
  };

  const handleClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.name.trim()) return;
    await onSaveClassroom({
      ...editingClass,
      name: editingClass.name.trim(),
      grade: editingClass.grade.trim() || 'VII',
      roomName: editingClass.roomName.trim() || editingClass.name.trim(),
    });
    setEditingClass(null);
  };

  const openNewAssignment = () => {
    const defaultClassId = activeClassId !== 'ALL' ? activeClassId : classrooms[0]?.id || '';
    const defaultSubj = subjects[0];
    const matchedTeacher = defaultSubj
      ? teachers.find((t) => t.subjectIds.includes(defaultSubj.id))
      : undefined;
    setEditingAsg({
      id: generateId('asg'),
      classId: defaultClassId,
      subjectId: defaultSubj?.id || '',
      teacherId: matchedTeacher?.id || '',
      jpPerWeek: defaultSubj?.defaultJp || 2,
      roomOverride: defaultSubj?.requiresSpecialRoom ? defaultSubj.defaultRoomName : '',
    });
  };

  const handleAsgSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsg || !editingAsg.classId || !editingAsg.subjectId) return;
    await onSaveAssignment({
      ...editingAsg,
      jpPerWeek: Math.max(1, Math.min(20, Number(editingAsg.jpPerWeek) || 2)),
      roomOverride: editingAsg.roomOverride.trim(),
    });
    setEditingAsg(null);
  };

  const addMissingSubjectsForClass = async (classId: string) => {
    const existingSubj = new Set(assignments.filter((a) => a.classId === classId).map((a) => a.subjectId));
    for (const s of subjects) {
      if (existingSubj.has(s.id)) continue;
      const candidateTeacher = teachers.find((t) => t.subjectIds.includes(s.id));
      await onSaveAssignment({
        id: generateId('asg'),
        classId,
        subjectId: s.id,
        teacherId: candidateTeacher?.id || '',
        jpPerWeek: s.defaultJp || 2,
        roomOverride: s.requiresSpecialRoom ? s.defaultRoomName : '',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('assignments')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'assignments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pengampu & Alokasi JP ({assignments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('classes')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'classes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kelas & Ruang ({classrooms.length})
          </button>
        </div>

        <button
          type="button"
          onClick={tab === 'classes' ? openNewClass : openNewAssignment}
          disabled={tab === 'assignments' && (classrooms.length === 0 || subjects.length === 0)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {tab === 'classes' ? 'Tambah Kelas / Rombel' : 'Tambah Penugasan'}
        </button>
      </div>

      {tab === 'classes' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {classrooms.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada kelas / rombongan belajar</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Tambahkan kelas (misalnya VII-A, VII-B, VIII-A) beserta ruang belajar utamanya.
              </p>
              <button
                type="button"
                onClick={openNewClass}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Kelas Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Nama Kelas</th>
                    <th className="px-4 py-3 w-28">Tingkat</th>
                    <th className="px-4 py-3 w-40">Ruang Utama</th>
                    <th className="px-4 py-3">Wali Kelas</th>
                    <th className="px-4 py-3 text-right w-40">Alokasi JP / Kapasitas</th>
                    <th className="px-4 py-3 text-right w-28">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...classrooms]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((cls) => {
                      const wali = teacherById.get(cls.homeroomTeacherId);
                      const totalJp = classJpTotals.get(cls.id) || 0;
                      const over = totalJp > weeklyCapacity;
                      return (
                        <tr key={cls.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-900">{cls.name}</td>
                          <td className="px-4 py-3 text-slate-600">{cls.grade}</td>
                          <td className="px-4 py-3 font-mono text-slate-700">{cls.roomName}</td>
                          <td className="px-4 py-3 text-slate-700">{wali?.name || <span className="text-slate-400">Belum ditetapkan</span>}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <span className={over ? 'font-bold text-red-700' : 'text-slate-900 font-medium'}>
                              {totalJp} / {weeklyCapacity} JP
                            </span>
                            {over && <div className="text-[11px] font-sans text-red-700">Melebihi slot</div>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingClass({ ...cls })}
                                aria-label="Edit kelas"
                                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteClassroom(cls.id)}
                                aria-label="Hapus kelas"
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
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold text-slate-600">Filter Kelas:</label>
              <select
                value={activeClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              >
                <option value="ALL">Semua Kelas ({classrooms.length})</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name} ({classJpTotals.get(c.id) || 0}/{weeklyCapacity} JP)
                  </option>
                ))}
              </select>
              {activeClassId !== 'ALL' && (
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  Total kelas: <strong className={(classJpTotals.get(activeClassId) || 0) > weeklyCapacity ? 'text-red-700' : 'text-slate-900'}>
                    {classJpTotals.get(activeClassId) || 0} / {weeklyCapacity} JP
                  </strong>
                </span>
              )}
            </div>

            {activeClassId !== 'ALL' && subjects.length > 0 && (
              <button
                type="button"
                onClick={() => addMissingSubjectsForClass(activeClassId)}
                className="text-xs font-medium text-teal-700 hover:text-teal-900 underline-offset-2 hover:underline whitespace-nowrap cursor-pointer"
              >
                + Muat Semua Mapel Default ke Kelas Ini
              </button>
            )}
          </div>

          {filteredAssignments.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                {classrooms.length === 0 || subjects.length === 0
                  ? 'Tambahkan Kelas dan Mata Pelajaran terlebih dahulu'
                  : 'Belum ada penugasan guru pengampu'}
              </p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                Atur siapa guru pengampu setiap mata pelajaran di setiap kelas beserta alokasi JP per minggunya.
              </p>
              {classrooms.length > 0 && subjects.length > 0 && (
                <button
                  type="button"
                  onClick={openNewAssignment}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Penugasan
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3 w-24">Kelas</th>
                    <th className="px-4 py-3">Mata Pelajaran</th>
                    <th className="px-4 py-3">Guru Pengampu (Unik)</th>
                    <th className="px-4 py-3 w-36">Ruang</th>
                    <th className="px-4 py-3 text-right w-24">JP / Mgg</th>
                    <th className="px-4 py-3 text-right w-32">Beban Guru</th>
                    <th className="px-4 py-3 text-right w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssignments.map((a) => {
                    const cls = classById.get(a.classId);
                    const subj = subjectById.get(a.subjectId);
                    const t = teacherById.get(a.teacherId);
                    const tLoad = t ? loadMap.get(t.id) : undefined;
                    const over = tLoad ? tLoad.assignedJp > tLoad.maxJp : false;
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{cls?.name || a.classId}</td>
                        <td className="px-4 py-2.5 text-slate-800">
                          {subj?.name || a.subjectId}{' '}
                          <span className="text-xs font-mono text-slate-500">({subj?.code || '-'})</span>
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            value={a.teacherId}
                            onChange={(e) => onSaveAssignment({ ...a, teacherId: e.target.value })}
                            className={`w-full max-w-xs px-2.5 py-1.5 text-xs border rounded-md bg-white focus:outline-none focus:border-teal-700 ${
                              !a.teacherId ? 'border-amber-400 text-amber-800' : 'border-slate-300 text-slate-800'
                            }`}
                          >
                            <option value="">-- Pilih Guru Pengampu --</option>
                            {teachers
                              .filter((gt) => gt.subjectIds.includes(a.subjectId))
                              .map((gt) => (
                                <option key={gt.id} value={gt.id}>
                                  {gt.code} · {gt.name} ({loadMap.get(gt.id)?.assignedJp || 0}/{loadMap.get(gt.id)?.maxJp || gt.maxJpPerWeek} JP)
                                </option>
                              ))}
                            {teachers.some((gt) => !gt.subjectIds.includes(a.subjectId)) && (
                              <optgroup label="Guru Mapel Lainnya">
                                {teachers
                                  .filter((gt) => !gt.subjectIds.includes(a.subjectId))
                                  .map((gt) => (
                                    <option key={gt.id} value={gt.id}>
                                      {gt.code} · {gt.name} ({loadMap.get(gt.id)?.assignedJp || 0}/{loadMap.get(gt.id)?.maxJp || gt.maxJpPerWeek} JP)
                                    </option>
                                  ))}
                              </optgroup>
                            )}
                          </select>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 font-mono">
                          {a.roomOverride || subj?.defaultRoomName || cls?.roomName || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={a.jpPerWeek}
                            onChange={(e) =>
                              onSaveAssignment({
                                ...a,
                                jpPerWeek: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs">
                          {t && tLoad ? (
                            <span className={`inline-flex items-center gap-1 ${over ? 'text-red-700 font-bold' : 'text-slate-700'}`}>
                              {over && <AlertTriangle className="w-3.5 h-3.5" />}
                              {tLoad.assignedJp}/{tLoad.maxJp}
                            </span>
                          ) : (
                            <span className="text-amber-700 font-sans">Belum diisi</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingAsg({ ...a })}
                              aria-label="Edit penugasan"
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteAssignment(a.id)}
                              aria-label="Hapus penugasan"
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

      {/* Classroom Modal */}
      {editingClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleClassSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {classrooms.some((c) => c.id === editingClass.id) ? 'Edit Kelas' : 'Tambah Kelas / Rombel'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Kelas *</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={editingClass.name}
                  onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                  placeholder="VII-A"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tingkat</label>
                <input
                  type="text"
                  maxLength={16}
                  value={editingClass.grade}
                  onChange={(e) => setEditingClass({ ...editingClass, grade: e.target.value })}
                  placeholder="VII / X / 1"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ruang Belajar Utama *</label>
              <input
                type="text"
                required
                maxLength={64}
                value={editingClass.roomName}
                onChange={(e) => setEditingClass({ ...editingClass, roomName: e.target.value })}
                placeholder="R.01"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Wali Kelas (Opsional)</label>
              <select
                value={editingClass.homeroomTeacherId}
                onChange={(e) => setEditingClass({ ...editingClass, homeroomTeacherId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              >
                <option value="">-- Belum dipilih --</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Simpan Kelas
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assignment Modal */}
      {editingAsg && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleAsgSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {assignments.some((x) => x.id === editingAsg.id) ? 'Edit Penugasan Pengampu' : 'Tambah Penugasan Pengampu'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingAsg(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kelas *</label>
                <select
                  required
                  value={editingAsg.classId}
                  onChange={(e) => setEditingAsg({ ...editingAsg, classId: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alokasi JP / Mgg *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={20}
                  value={editingAsg.jpPerWeek}
                  onChange={(e) => setEditingAsg({ ...editingAsg, jpPerWeek: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mata Pelajaran *</label>
              <select
                required
                value={editingAsg.subjectId}
                onChange={(e) => {
                  const sid = e.target.value;
                  const s = subjectById.get(sid);
                  setEditingAsg({
                    ...editingAsg,
                    subjectId: sid,
                    jpPerWeek: s?.defaultJp || editingAsg.jpPerWeek,
                    roomOverride: s?.requiresSpecialRoom ? s.defaultRoomName : '',
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guru Pengampu</label>
              <select
                value={editingAsg.teacherId}
                onChange={(e) => setEditingAsg({ ...editingAsg, teacherId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              >
                <option value="">-- Belum ditetapkan --</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} · {t.name} ({t.subjectIds.includes(editingAsg.subjectId) ? 'Sesuai mapel' : 'Lintas mapel'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ruang Khusus (Opsional)</label>
              <input
                type="text"
                maxLength={64}
                value={editingAsg.roomOverride}
                onChange={(e) => setEditingAsg({ ...editingAsg, roomOverride: e.target.value })}
                placeholder="Kosongkan untuk pakai ruang kelas utama"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingAsg(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Simpan Penugasan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
