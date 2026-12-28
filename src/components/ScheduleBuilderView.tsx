import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Lock,
  Play,
  Repeat2,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  Assignment,
  Classroom,
  DayName,
  GenerationResult,
  ScheduleCell,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  SUBJECT_COLOR_STYLES,
  Teacher,
  TimeSlot,
  makeSlotKey,
} from '../types';
import {
  analyzeFeasibility,
  canPlaceSingle,
  detectConflicts,
  getDayAlignedRows,
  getLessonSlotsForDay,
  getTeacherMaxJp,
  hasDifferentDayStructures,
  hasScheduleWeek2,
  isTwoJpCappedSpecialPool,
  resolveRoomPool,
} from '../lib/scheduler';

interface Props {
  school: SchoolConfig;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  scheduleWeek2?: ScheduleGrid;
  lastResult: GenerationResult | null;
  onRunGenerate: (preserveLocked: boolean, forceTwoWeek?: boolean) => Promise<void> | void;
  onClearSchedule: () => Promise<void> | void;
  onUpdateCell: (classId: string, slotKey: string, cell: ScheduleCell | null, week?: 1 | 2) => Promise<void> | void;
  onSwapCells: (classId: string, slotKeyA: string, slotKeyB: string, week?: 1 | 2) => Promise<void> | void;
}

export const ScheduleBuilderView: React.FC<Props> = ({
  school,
  teachers,
  subjects,
  classrooms,
  assignments,
  schedule,
  scheduleWeek2,
  lastResult,
  onRunGenerate,
  onClearSchedule,
  onUpdateCell,
  onSwapCells,
}) => {
  const [activeWeek, setActiveWeek] = useState<1 | 2>(1);
  const [selectedClassId, setSelectedClassId] = useState<string>(classrooms[0]?.id || '');
  const [preserveLocked, setPreserveLocked] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [swapSourceKey, setSwapSourceKey] = useState<string | null>(null);
  const [editorTarget, setEditorTarget] = useState<{
    classId: string;
    day: DayName;
    slot: TimeSlot;
    slotKey: string;
  } | null>(null);

  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const classById = useMemo(() => new Map(classrooms.map((c) => [c.id, c])), [classrooms]);
  const teacherMaxMap = useMemo(
    () => new Map(teachers.map((t) => [t.id, getTeacherMaxJp(t, school)])),
    [teachers, school]
  );

  const activeClassId = classById.has(selectedClassId) ? selectedClassId : classrooms[0]?.id || '';
  const activeClass = classById.get(activeClassId);
  const alignedRows = useMemo(() => getDayAlignedRows(school), [school]);
  const diffDays = useMemo(() => hasDifferentDayStructures(school), [school]);

  const isTwoWeekActive = useMemo(() => hasScheduleWeek2(scheduleWeek2), [scheduleWeek2]);
  const effectiveWeek: 1 | 2 = isTwoWeekActive ? activeWeek : 1;
  const activeSchedule = effectiveWeek === 2 && scheduleWeek2 ? scheduleWeek2 : schedule;

  const feasibility = useMemo(
    () => analyzeFeasibility(school, teachers, subjects, classrooms, assignments),
    [school, teachers, subjects, classrooms, assignments]
  );
  const conflicts = useMemo(
    () => detectConflicts(school, teachers, subjects, classrooms, assignments, activeSchedule),
    [school, teachers, subjects, classrooms, assignments, activeSchedule]
  );

  const hardConflicts = conflicts.filter((c) => c.severity === 'error');
  const warningConflicts = conflicts.filter((c) => c.severity === 'warning');

  const conflictCellMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const c of conflicts) {
      if (c.severity !== 'error' || !c.day || !c.slotId || !c.classIds) continue;
      const sk = makeSlotKey(c.day, c.slotId);
      for (const cid of c.classIds) {
        const key = `${cid}__${sk}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(c.message);
      }
    }
    return map;
  }, [conflicts]);

  const totalRequiredJp = useMemo(() => assignments.reduce((acc, a) => acc + a.jpPerWeek, 0), [assignments]);
  const totalScheduledJp = useMemo(() => {
    let sum = 0;
    for (const cid of Object.keys(activeSchedule)) sum += Object.keys(activeSchedule[cid] || {}).length;
    return sum;
  }, [activeSchedule]);

  const classAssignments = useMemo(
    () => assignments.filter((a) => a.classId === activeClassId),
    [assignments, activeClassId]
  );

  const scheduledByAssignment = useMemo(() => {
    const map = new Map<string, number>();
    for (const cid of Object.keys(activeSchedule)) {
      const slots = activeSchedule[cid] || {};
      for (const sk of Object.keys(slots)) {
        const aid = slots[sk]?.assignmentId;
        if (aid) map.set(aid, (map.get(aid) || 0) + 1);
      }
    }
    return map;
  }, [activeSchedule]);

  const handleGenerate = async (forceTwoWeek = false) => {
    setGenerating(true);
    setSwapSourceKey(null);
    try {
      await onRunGenerate(preserveLocked, forceTwoWeek);
    } finally {
      setGenerating(false);
    }
  };

  const handleCellClick = async (day: DayName, slot: TimeSlot) => {
    if (slot.type !== 'lesson' || !activeClassId) return;
    const slotKey = makeSlotKey(day, slot.id);

    if (swapSourceKey) {
      if (swapSourceKey !== slotKey) {
        await onSwapCells(activeClassId, swapSourceKey, slotKey, effectiveWeek);
      }
      setSwapSourceKey(null);
      return;
    }

    setEditorTarget({ classId: activeClassId, day, slot, slotKey });
  };

  const activeCell = editorTarget ? activeSchedule[editorTarget.classId]?.[editorTarget.slotKey] : undefined;

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Penyusunan Jadwal Otomatis & Edit Manual</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>Terjadwal: <strong className="text-slate-900">{totalScheduledJp}/{totalRequiredJp} JP</strong></span>
            <span aria-hidden="true">·</span>
            <span className={hardConflicts.length > 0 ? 'text-red-700 font-semibold' : 'text-green-700 font-semibold'}>
              {hardConflicts.length} bentrok
            </span>
            <span aria-hidden="true">·</span>
            <span className={warningConflicts.length > 0 ? 'text-amber-700 font-semibold' : 'text-slate-600'}>
              {warningConflicts.length} JP belum sesuai
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={preserveLocked}
              onChange={(e) => setPreserveLocked(e.target.checked)}
              className="accent-teal-700"
            />
            Pertahankan slot terkunci
          </label>

          {confirmClear ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await onClearSchedule();
                  setConfirmClear(false);
                  setSwapSourceKey(null);
                }}
                className="px-3 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                Ya, Kosongkan
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={totalScheduledJp === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40 text-sm font-medium rounded-lg cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Reset
            </button>
          )}

          <button
            type="button"
            onClick={() => handleGenerate(true)}
            disabled={generating || assignments.length === 0 || classrooms.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-sky-300 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-sky-900 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Repeat2 className="w-4 h-4" />
            Susun 2 Minggu
          </button>

          <button
            type="button"
            onClick={() => handleGenerate(false)}
            disabled={generating || assignments.length === 0 || classrooms.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {generating ? 'Menyusun Jadwal...' : 'Susun Jadwal Otomatis'}
          </button>
        </div>
      </div>

      {/* 2-Week Alternating Mode Banner */}
      {isTwoWeekActive && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-sky-950">
              <Repeat2 className="w-4 h-4 text-sky-700" />
              Mode 2 Minggu Bergantian Aktif (Minggu 1 & Minggu 2)
            </div>
            <p className="text-xs text-sky-900">
              {lastResult?.rotationReason ||
                'Ruang khusus (PID-MTK, PID 1–3, Lab IPA) mengambil 2 JP per mapel dan dijadwalkan bergantian secara adil antara Minggu 1 dan Minggu 2 bersama ruang kelas reguler agar bebas bentrok.'}
            </p>
            {lastResult?.rotatedPools && lastResult.rotatedPools.length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-sky-800 pt-0.5">
                {lastResult.rotatedPools.map((rp) => (
                  <span key={rp.poolDisplay}>
                    <strong>{rp.poolDisplay}:</strong> M1 {rp.week1SpecialJp} khusus/{rp.week1FallbackJp} reguler · M2 {rp.week2SpecialJp} khusus/{rp.week2FallbackJp} reguler
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-sky-200 rounded-lg shrink-0 self-start md:self-center">
            {([1, 2] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => { setActiveWeek(w); setSwapSourceKey(null); }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  effectiveWeek === w ? 'bg-sky-700 text-white' : 'text-sky-800 hover:bg-sky-50'
                }`}
              >
                Minggu {w}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Unplaced / Feasibility / Conflict Alerts */}
      {((lastResult && lastResult.unplaced.length > 0) || hardConflicts.length > 0 || feasibility.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldAlert className="w-4 h-4 text-red-700" />
            Peringatan & Penjelasan Kendala Jadwal
          </div>

          {lastResult && lastResult.unplaced.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-red-800">
                Ada {lastResult.unplaced.reduce((s, u) => s + u.remainingJp, 0)} JP yang tidak dapat dijadwalkan tanpa bentrok:
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {lastResult.unplaced.map((u) => {
                  const cls = classById.get(u.classId);
                  const subj = subjectById.get(u.subjectId);
                  const t = teacherById.get(u.teacherId);
                  return (
                    <div key={u.assignmentId} className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
                      <div className="font-semibold">
                        {cls?.name || u.classId} · {subj?.name || u.subjectId} ({u.remainingJp} JP kurang)
                      </div>
                      <div className="text-red-800 mt-0.5">{t?.name || 'Guru belum diisi'} — {u.reason}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hardConflicts.length > 0 && (
            <div className="space-y-1.5">
              {hardConflicts.slice(0, 8).map((c) => (
                <div key={c.id} className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{c.message}</span>
                </div>
              ))}
            </div>
          )}

          {feasibility.filter((f) => f.severity === 'error').length > 0 && (
            <div className="space-y-1.5">
              {feasibility
                .filter((f) => f.severity === 'error')
                .map((f) => (
                  <div key={f.id} className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>{f.title}:</strong> {f.detail}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {lastResult && lastResult.success && hardConflicts.length === 0 && totalScheduledJp > 0 && (
        <div className="p-4 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3 text-sm text-green-900">
          <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0" />
          <span>
            <strong>Jadwal berhasil disusun tanpa bentrok!</strong> Seluruh {totalScheduledJp} JP telah ditempatkan secara rapi (diperiksa dalam {lastResult.attemptsUsed} iterasi solver). Klik sel mana pun untuk mengedit, mengunci, atau menukar jam.
          </span>
        </div>
      )}

      {/* Class Selector & Swap Banner */}
      {classrooms.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Tambahkan kelas, mata pelajaran, guru, dan penugasan pengampu terlebih dahulu sebelum menyusun jadwal.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Interactive Timetable Grid */}
          <div className="xl:col-span-9 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-1.5">
                {classrooms.map((c) => {
                  const active = c.id === activeClassId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setSelectedClassId(c.id); setSwapSourceKey(null); }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        active ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
              <div className="text-xs text-slate-600 font-mono">
                Ruang utama: <strong className="text-slate-900">{activeClass?.roomName}</strong>
              </div>
            </div>

            {swapSourceKey && (
              <div className="px-4 py-2.5 bg-sky-50 border-b border-sky-200 flex items-center justify-between text-xs text-sky-900">
                <span className="inline-flex items-center gap-2 font-medium">
                  <ArrowLeftRight className="w-4 h-4 text-sky-700" />
                  Mode Tukar Jam aktif — klik slot tujuan pada kelas {activeClass?.name} untuk menukar posisi.
                </span>
                <button
                  type="button"
                  onClick={() => setSwapSourceKey(null)}
                  className="font-semibold underline cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <div className="overflow-x-auto grid-scroll">
              <table className="w-full text-xs border-collapse min-w-[720px]">
                <thead>
                  <tr>
                    <th className="p-2.5 border-b border-r border-slate-200 bg-slate-50 text-left font-semibold text-slate-700 w-32">
                      {diffDays ? 'Urutan Slot' : 'Jam / Waktu'}
                    </th>
                    {school.activeDays.map((day) => (
                      <th key={day} className="p-2.5 border-b border-r last:border-r-0 border-slate-200 bg-slate-50 text-center font-semibold text-slate-800">
                        <div>{day}</div>
                        {diffDays && (
                          <div className="text-[10px] font-mono font-normal text-slate-500 tabular-nums">
                            {getLessonSlotsForDay(school, day).length} JP
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {alignedRows.map((row) => {
                    if (row.isUniformBreak) {
                      const isActivity = row.uniformType === 'activity';
                      const isJam0 = isActivity && /jam\s*ke[-\s]*0|kokurikuler/i.test(row.label);
                      return (
                        <tr
                          key={`row-${row.rowIndex}`}
                          className={isJam0 ? 'bg-sky-50/70' : isActivity ? 'bg-slate-100/80' : 'bg-amber-50/50'}
                        >
                          <td
                            className={`p-2 border-b border-r border-slate-200 font-mono tabular-nums text-[11px] ${
                              isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                            }`}
                          >
                            <div className="font-semibold">{isJam0 ? 'JP 0' : row.label}</div>
                            <div className={isJam0 ? 'text-sky-700' : isActivity ? 'text-slate-500' : 'text-amber-700'}>
                              {row.startTime}-{row.endTime}
                            </div>
                          </td>
                          <td
                            colSpan={school.activeDays.length}
                            className={`p-2 border-b border-slate-200 text-center text-[11px] font-medium ${
                              isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                            }`}
                          >
                            {row.label} ({row.startTime} - {row.endTime})
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={`row-${row.rowIndex}`}>
                        <td className="p-2.5 border-b border-r border-slate-200 bg-slate-50/50 font-mono tabular-nums align-top">
                          {diffDays ? (
                            <>
                              <div className="font-semibold text-slate-900">Slot {row.rowIndex + 1}</div>
                              <div className="text-[10px] text-slate-500">Per hari</div>
                            </>
                          ) : (
                            <>
                              <div className="font-semibold text-slate-900">{row.label}</div>
                              <div className="text-[11px] text-slate-500">{row.startTime}-{row.endTime}</div>
                            </>
                          )}
                        </td>
                        {school.activeDays.map((day) => {
                          const slot = row.byDay[day];
                          if (!slot) {
                            return (
                              <td
                                key={`${day}-${row.rowIndex}`}
                                className="p-1.5 border-b border-r last:border-r-0 border-slate-200 bg-slate-50/40 align-middle text-center"
                              >
                                <span className="text-[10px] text-slate-400">Selesai</span>
                              </td>
                            );
                          }

                          if (slot.type !== 'lesson') {
                            const isActivity = slot.type === 'activity';
                            const isJam0 = isActivity && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                            return (
                              <td
                                key={`${day}-${slot.id}`}
                                className={`p-1.5 border-b border-r last:border-r-0 border-slate-200 align-middle ${
                                  isJam0 ? 'bg-sky-50/70' : isActivity ? 'bg-slate-100/80' : 'bg-amber-50/70'
                                }`}
                              >
                                <div
                                  className={`min-h-[60px] px-2 py-1.5 rounded-lg border flex flex-col items-center justify-center text-center ${
                                    isJam0
                                      ? 'border-sky-200 text-sky-900'
                                      : isActivity
                                      ? 'border-slate-200 text-slate-700'
                                      : 'border-amber-200 text-amber-800'
                                  }`}
                                >
                                  <div className="text-[11px] font-semibold leading-tight">{slot.label}</div>
                                  <div className="text-[10px] font-mono tabular-nums opacity-80 mt-0.5">
                                    {slot.startTime}-{slot.endTime}
                                  </div>
                                </div>
                              </td>
                            );
                          }

                          const sk = makeSlotKey(day, slot.id);
                          const cell = activeSchedule[activeClassId]?.[sk];
                          const subj = cell ? subjectById.get(cell.subjectId) : undefined;
                          const teach = cell ? teacherById.get(cell.teacherId) : undefined;
                          const style = subj ? SUBJECT_COLOR_STYLES[subj.colorKey] : SUBJECT_COLOR_STYLES.slate;
                          const cellErrors = conflictCellMap.get(`${activeClassId}__${sk}`) || [];
                          const isSwapSrc = swapSourceKey === sk;

                          return (
                            <td
                              key={sk}
                              className="p-1.5 border-b border-r last:border-r-0 border-slate-200 align-top"
                            >
                              <button
                                type="button"
                                onClick={() => handleCellClick(day, slot)}
                                className={`w-full min-h-[68px] p-2 rounded-lg text-left transition-all border cursor-pointer flex flex-col justify-between ${
                                  isSwapSrc
                                    ? 'bg-sky-50 border-sky-500 ring-2 ring-sky-200'
                                    : cellErrors.length > 0
                                    ? 'bg-red-50 border-red-400 text-red-900'
                                    : cell
                                    ? `${style.bg} ${style.border} ${style.text} hover:brightness-97`
                                    : 'bg-white border-dashed border-slate-200 hover:border-teal-400 hover:bg-teal-50/30 text-slate-400'
                                }`}
                              >
                                {diffDays && (
                                  <div className="text-[9px] font-mono tabular-nums opacity-70 mb-1 leading-none">
                                    {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}-{slot.endTime}
                                  </div>
                                )}
                                {cell ? (
                                  <>
                                    <div className="flex items-start justify-between gap-1">
                                      <span className="font-bold text-[11px] leading-tight line-clamp-2">
                                        {subj?.name || cell.subjectId}
                                      </span>
                                      {cell.locked && (
                                        <Lock className="w-3 h-3 text-slate-600 shrink-0 mt-0.5" aria-label="Terkunci" />
                                      )}
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                                      <span className="font-mono truncate">
                                        {teach?.code || '?'} · {cell.roomName || activeClass?.roomName}
                                      </span>
                                      {cellErrors.length > 0 ? (
                                        <span className="font-bold text-red-700 shrink-0">Bentrok</span>
                                      ) : cell.isRotatedFallback ? (
                                        <span className="font-semibold text-sky-700 shrink-0">Rotasi</span>
                                      ) : null}
                                    </div>
                                  </>
                                ) : (
                                  <span className="text-[11px] self-center my-auto">+ Isi Slot</span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Sidebar: Allocation progress for selected class */}
          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <h3 className="text-sm font-bold text-slate-900">Status JP Kelas {activeClass?.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">Terjadwal dibanding target alokasi.</p>
            </div>
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {classAssignments.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 text-center">Belum ada alokasi mapel untuk kelas ini.</div>
              ) : (
                classAssignments.map((a) => {
                  const subj = subjectById.get(a.subjectId);
                  const t = teacherById.get(a.teacherId);
                  const done = scheduledByAssignment.get(a.id) || 0;
                  const exact = done === a.jpPerWeek;
                  const over = done > a.jpPerWeek;
                  return (
                    <div key={a.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{subj?.name || a.subjectId}</div>
                        <div className="text-slate-500 truncate">
                          {t ? `${t.code} · ${t.name}` : 'Guru belum ditetapkan'}
                        </div>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold shrink-0 ${
                          over ? 'text-red-700' : exact ? 'text-green-700' : 'text-amber-700'
                        }`}
                      >
                        {done}/{a.jpPerWeek} JP
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Slot Editor Modal */}
      {editorTarget && activeClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit Slot — Kelas {activeClass.name}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                  {editorTarget.day} · {editorTarget.slot.label} ({editorTarget.slot.startTime}-{editorTarget.slot.endTime})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeCell && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-semibold text-slate-900">
                    {subjectById.get(activeCell.subjectId)?.name} ({teacherById.get(activeCell.teacherId)?.name})
                  </div>
                  <div className="text-slate-500 font-mono">Ruang: {activeCell.roomName}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateCell(editorTarget.classId, editorTarget.slotKey, {
                        ...activeCell,
                        locked: !activeCell.locked,
                      }, effectiveWeek);
                      setEditorTarget(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    {activeCell.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {activeCell.locked ? 'Buka Kunci' : 'Kunci'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSwapSourceKey(editorTarget.slotKey);
                      setEditorTarget(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-sky-800 rounded-md hover:bg-sky-100 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Tukar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateCell(editorTarget.classId, editorTarget.slotKey, null, effectiveWeek);
                      setEditorTarget(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-red-50 border border-red-200 text-red-700 rounded-md hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Kosongkan
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Pilih Mata Pelajaran & Guru untuk Slot Ini (pemeriksaan bentrok real-time):
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {classAssignments.map((a) => {
                  const subj = subjectById.get(a.subjectId);
                  const t = teacherById.get(a.teacherId);
                  const basePool = resolveRoomPool(a, activeClass, subj);
                  const roomPool =
                    isTwoJpCappedSpecialPool(basePool) &&
                    activeClass.roomName &&
                    !basePool.some((r) => r.trim().toLowerCase() === activeClass.roomName.trim().toLowerCase())
                      ? [...basePool, activeClass.roomName]
                      : basePool;
                  const check = canPlaceSingle(
                    activeSchedule,
                    teacherById,
                    editorTarget.classId,
                    a.teacherId,
                    roomPool,
                    editorTarget.slotKey,
                    teacherMaxMap,
                    { classId: editorTarget.classId, slotKey: editorTarget.slotKey }
                  );
                  const resolvedSingleRoom = check.assignedRoom || roomPool[0] || activeClass.roomName;
                  const done = scheduledByAssignment.get(a.id) || 0;
                  const isCurrent = activeCell?.assignmentId === a.id;

                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={async () => {
                        await onUpdateCell(editorTarget.classId, editorTarget.slotKey, {
                          assignmentId: a.id,
                          subjectId: a.subjectId,
                          teacherId: a.teacherId,
                          roomName: resolvedSingleRoom,
                          locked: activeCell?.locked || false,
                        }, effectiveWeek);
                        setEditorTarget(null);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-teal-50 border-teal-400'
                          : check.ok
                          ? 'bg-white border-slate-200 hover:border-teal-400 hover:bg-teal-50/30'
                          : 'bg-red-50/60 border-red-200 hover:bg-red-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {subj?.name || a.subjectId} ({subj?.code})
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {done}/{a.jpPerWeek} JP
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        {t ? `${t.code} · ${t.name}` : 'Guru belum ditetapkan'} · Ruang{' '}
                        <span className="font-mono font-medium text-slate-800">{resolvedSingleRoom}</span>
                        {roomPool.length > 1 && check.ok ? ` (pool: ${roomPool.join(', ')})` : ''}
                      </div>
                      {!check.ok && (
                        <div className="text-[11px] text-red-700 font-medium mt-1">
                          Peringatan: {check.reason}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
