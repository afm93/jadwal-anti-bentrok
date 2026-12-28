import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import {
  Assignment,
  Classroom,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  SUBJECT_COLOR_STYLES,
  Teacher,
  makeSlotKey,
} from '../types';
import {
  getDayAlignedRows,
  getLessonSlotsForDay,
  getSlotsForDay,
  getSpecialRoomList,
  getTeacherLoadMap,
  getTeacherMaxJp,
  hasDifferentDayStructures,
  hasScheduleWeek2,
} from '../lib/scheduler';
import { ExportViewMode, exportScheduleToExcel, exportScheduleToPdf } from '../lib/exports';

interface Props {
  school: SchoolConfig;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  scheduleWeek2?: ScheduleGrid;
}

export const ScheduleViewerView: React.FC<Props> = ({
  school,
  teachers,
  subjects,
  classrooms,
  assignments,
  schedule: scheduleWeek1,
  scheduleWeek2,
}) => {
  const [mode, setMode] = useState<ExportViewMode>('class');
  const [selectedId, setSelectedId] = useState<string>('ALL');
  const [activeWeek, setActiveWeek] = useState<1 | 2>(1);

  const isTwoWeekActive = useMemo(() => hasScheduleWeek2(scheduleWeek2), [scheduleWeek2]);
  const effectiveWeek: 1 | 2 = isTwoWeekActive ? activeWeek : 1;
  const schedule = effectiveWeek === 2 && scheduleWeek2 ? scheduleWeek2 : scheduleWeek1;
  const weekLabel = isTwoWeekActive ? `Minggu ${effectiveWeek}` : undefined;

  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const alignedRows = useMemo(() => getDayAlignedRows(school), [school]);
  const diffDays = useMemo(() => hasDifferentDayStructures(school), [school]);
  const loadMap = useMemo(
    () => getTeacherLoadMap(school, teachers, assignments, schedule),
    [school, teachers, assignments, schedule]
  );
  const specialRooms = useMemo(
    () => getSpecialRoomList(subjects, assignments, schedule),
    [subjects, assignments, schedule]
  );

  const handleModeChange = (next: ExportViewMode) => {
    setMode(next);
    setSelectedId('ALL');
  };

  const handleExportPdf = () => {
    exportScheduleToPdf(school, teachers, subjects, classrooms, assignments, schedule, mode, selectedId, weekLabel);
  };

  const handleExportExcel = () => {
    exportScheduleToExcel(school, teachers, subjects, classrooms, assignments, schedule, weekLabel);
  };

  const PrintLetterhead = ({ title, subtitle }: { title: string; subtitle: string }) => (
    <div className="mb-4 pb-3 border-b-2 border-teal-800 text-center">
      <div className="text-lg font-bold tracking-tight text-slate-900 uppercase">{school.name}</div>
      {(school.address || school.npsn) && (
        <div className="text-xs text-slate-600 mt-0.5">
          {[school.address, school.npsn ? `NPSN: ${school.npsn}` : ''].filter(Boolean).join(' · ')}
        </div>
      )}
      <div className="mt-3 text-sm font-bold text-slate-900 uppercase">
        {title}{weekLabel ? ` — ${weekLabel}` : ''}
      </div>
      <div className="text-xs text-slate-600">{subtitle}</div>
    </div>
  );

  const PrintSignatures = () => (
    <div className="mt-8 grid grid-cols-2 gap-8 text-xs text-slate-800 print-avoid-break">
      <div className="pl-6">
        <div>Mengetahui,</div>
        <div>Kepala Sekolah</div>
        <div className="h-16" />
        <div className="font-bold underline underline-offset-2">{school.headmasterName || '_______________________'}</div>
        <div className="font-mono text-[11px]">NIP. {school.headmasterNip || '-'}</div>
      </div>
      <div className="pr-6 text-right">
        <div>
          {school.city || '.................'},{' '}
          {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
        </div>
        <div>Wakasek Bidang Kurikulum</div>
        <div className="h-16" />
        <div className="font-bold underline underline-offset-2">{school.curriculumHeadName || '_______________________'}</div>
        <div className="font-mono text-[11px]">NIP. {school.curriculumHeadNip || '-'}</div>
      </div>
    </div>
  );

  const classTargets = selectedId === 'ALL' ? classrooms : classrooms.filter((c) => c.id === selectedId);
  const teacherTargets = selectedId === 'ALL' ? teachers : teachers.filter((t) => t.id === selectedId);
  const subjectTargets = selectedId === 'ALL' ? subjects : subjects.filter((s) => s.id === selectedId);
  const roomTargets = selectedId === 'ALL' ? specialRooms : specialRooms.filter((r) => r === selectedId);

  return (
    <div className="space-y-5">
      {/* Toolbar (hidden in print) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'class', label: 'Per Kelas' },
                { id: 'teacher', label: 'Per Guru' },
                { id: 'room', label: 'Per Ruang' },
                { id: 'subject', label: 'Per Mapel' },
                { id: 'school', label: 'Sekolah' },
              ] as Array<{ id: ExportViewMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleModeChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isTwoWeekActive && (
            <div className="inline-flex items-center gap-1 p-1 bg-sky-50 border border-sky-200 rounded-lg">
              {([1, 2] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setActiveWeek(w)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    effectiveWeek === w ? 'bg-sky-700 text-white' : 'text-sky-800 hover:bg-sky-100'
                  }`}
                >
                  Minggu {w}
                </button>
              ))}
            </div>
          )}

          {mode !== 'school' && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700"
            >
              <option value="ALL">
                {mode === 'class'
                  ? `Semua Kelas (${classrooms.length})`
                  : mode === 'teacher'
                  ? `Semua Guru (${teachers.length})`
                  : mode === 'room'
                  ? `Semua Ruang (${specialRooms.length})`
                  : `Semua Mapel (${subjects.length})`}
              </option>
              {mode === 'class' &&
                classrooms.map((c) => (
                  <option key={c.id} value={c.id}>Kelas {c.name}</option>
                ))}
              {mode === 'teacher' &&
                teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.code} · {t.name}</option>
                ))}
              {mode === 'room' &&
                specialRooms.map((r) => (
                  <option key={r} value={r}>Ruang {r}</option>
                ))}
              {mode === 'subject' &&
                subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} · {s.name}</option>
                ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Ekspor Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            Unduh PDF
          </button>
        </div>
      </div>

      {/* View Mode: Per Kelas */}
      {mode === 'class' && (
        <div className="space-y-6">
          {classTargets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Belum ada data kelas.
            </div>
          ) : (
            classTargets.map((cls, idx) => {
              const wali = teacherById.get(cls.homeroomTeacherId);
              return (
                <div
                  key={cls.id}
                  className={`bg-white border border-slate-200 rounded-xl p-6 print-table-wrap ${idx < classTargets.length - 1 ? 'print-page-break' : ''}`}
                >
                  <PrintLetterhead
                    title={`Jadwal Pelajaran Kelas ${cls.name}`}
                    subtitle={`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester} · Ruang Utama: ${cls.roomName} · Wali Kelas: ${wali?.name || '-'}`}
                  />
                  <div className="overflow-x-auto grid-scroll">
                    <table className="w-full text-xs border-collapse min-w-[640px]">
                      <thead>
                        <tr>
                          <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-32 text-left">
                            {diffDays ? 'Urutan Slot' : 'Jam / Waktu'}
                          </th>
                          {school.activeDays.map((day) => (
                            <th key={day} className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold text-center">
                              <div>{day}</div>
                              {diffDays && (
                                <div className="text-[10px] font-mono font-normal opacity-85 tabular-nums">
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
                                className={isJam0 ? 'bg-sky-50' : isActivity ? 'bg-slate-100' : 'bg-amber-50'}
                              >
                                <td
                                  className={`p-2 border border-slate-300 font-mono text-[11px] font-semibold ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                                  }`}
                                >
                                  {isJam0 ? `JP 0 (${row.startTime}-${row.endTime})` : `${row.label} (${row.startTime}-${row.endTime})`}
                                </td>
                                <td
                                  colSpan={school.activeDays.length}
                                  className={`p-2 border border-slate-300 text-center font-semibold uppercase ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                                  }`}
                                >
                                  {row.label}
                                </td>
                              </tr>
                            );
                          }
                          return (
                            <tr key={`row-${row.rowIndex}`}>
                              <td className="p-2 border border-slate-300 bg-slate-50 font-mono tabular-nums">
                                {diffDays ? (
                                  <>
                                    <div className="font-semibold text-slate-900">Slot {row.rowIndex + 1}</div>
                                    <div className="text-[10px] text-slate-500">Per hari</div>
                                  </>
                                ) : (
                                  <>
                                    <div className="font-semibold text-slate-900">{row.label}</div>
                                    <div className="text-[10px] text-slate-600">{row.startTime}-{row.endTime}</div>
                                  </>
                                )}
                              </td>
                              {school.activeDays.map((day) => {
                                const slot = row.byDay[day];
                                if (!slot) {
                                  return (
                                    <td key={day} className="p-2 border border-slate-300 bg-slate-50/50 text-center text-[10px] text-slate-400">
                                      —
                                    </td>
                                  );
                                }
                                if (slot.type !== 'lesson') {
                                  const isJam0 = slot.type === 'activity' && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                                  return (
                                    <td
                                      key={day}
                                      className={`p-2 border border-slate-300 text-center align-middle ${
                                        isJam0
                                          ? 'bg-sky-50 text-sky-900'
                                          : slot.type === 'activity'
                                          ? 'bg-slate-100 text-slate-700'
                                          : 'bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      <div className="font-semibold text-[11px]">{slot.label}</div>
                                      <div className="text-[10px] font-mono tabular-nums opacity-80">
                                        {slot.startTime}-{slot.endTime}
                                      </div>
                                    </td>
                                  );
                                }
                                const cell = schedule[cls.id]?.[makeSlotKey(day, slot.id)];
                                const subj = cell ? subjectById.get(cell.subjectId) : undefined;
                                const t = cell ? teacherById.get(cell.teacherId) : undefined;
                                const style = subj ? SUBJECT_COLOR_STYLES[subj.colorKey] : SUBJECT_COLOR_STYLES.slate;
                                return (
                                  <td
                                    key={day}
                                    className={`p-2 border border-slate-300 text-center align-middle ${cell ? `${style.bg} ${style.text}` : 'text-slate-400'}`}
                                  >
                                    {diffDays && (
                                      <div className="text-[9px] font-mono tabular-nums opacity-70 mb-0.5">
                                        {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}-{slot.endTime}
                                      </div>
                                    )}
                                    {cell ? (
                                      <>
                                        <div className="font-bold leading-tight">{subj?.name || cell.subjectId}</div>
                                        <div className="text-[10px] mt-0.5">{t?.name || '?'} ({t?.code || '?'})</div>
                                        {cell.roomName && cell.roomName !== cls.roomName && (
                                          <div className="text-[10px] font-mono opacity-80">{cell.roomName}</div>
                                        )}
                                      </>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <PrintSignatures />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* View Mode: Per Guru */}
      {mode === 'teacher' && (
        <div className="space-y-6">
          {teacherTargets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Belum ada data guru.
            </div>
          ) : (
            teacherTargets.map((t, idx) => {
              const load = loadMap.get(t.id);
              const allSubjIds = Array.from(new Set([...t.subjectIds, ...(load?.subjectIds || [])]));
              const subjNames = allSubjIds.map((id) => subjectById.get(id)?.name || id).join(', ');
              return (
                <div
                  key={t.id}
                  className={`bg-white border border-slate-200 rounded-xl p-6 print-table-wrap ${idx < teacherTargets.length - 1 ? 'print-page-break' : ''}`}
                >
                  <PrintLetterhead
                    title={`Jadwal Mengajar Guru: ${t.name}`}
                    subtitle={`Kode: ${t.code} · NIP: ${t.nip || '-'} · Mapel: ${subjNames || '-'} · Beban: ${load?.scheduledJp || 0}/${load?.assignedJp || 0} JP (Maks ${getTeacherMaxJp(t, school)} JP)`}
                  />
                  <div className="overflow-x-auto grid-scroll">
                    <table className="w-full text-xs border-collapse min-w-[640px]">
                      <thead>
                        <tr>
                          <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-32 text-left">
                            {diffDays ? 'Urutan Slot' : 'Jam / Waktu'}
                          </th>
                          {school.activeDays.map((day) => (
                            <th key={day} className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold text-center">
                              <div>{day}</div>
                              {diffDays && (
                                <div className="text-[10px] font-mono font-normal opacity-85 tabular-nums">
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
                                className={isJam0 ? 'bg-sky-50' : isActivity ? 'bg-slate-100' : 'bg-amber-50'}
                              >
                                <td
                                  className={`p-2 border border-slate-300 font-mono text-[11px] font-semibold ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                                  }`}
                                >
                                  {isJam0 ? 'JP 0' : row.label}
                                </td>
                                <td
                                  colSpan={school.activeDays.length}
                                  className={`p-2 border border-slate-300 text-center font-semibold uppercase ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                                  }`}
                                >
                                  {row.label}
                                </td>
                              </tr>
                            );
                          }
                          return (
                            <tr key={`row-${row.rowIndex}`}>
                              <td className="p-2 border border-slate-300 bg-slate-50 font-mono tabular-nums">
                                {diffDays ? (
                                  <>
                                    <div className="font-semibold text-slate-900">Slot {row.rowIndex + 1}</div>
                                    <div className="text-[10px] text-slate-500">Per hari</div>
                                  </>
                                ) : (
                                  <>
                                    <div className="font-semibold text-slate-900">{row.label}</div>
                                    <div className="text-[10px] text-slate-600">{row.startTime}-{row.endTime}</div>
                                  </>
                                )}
                              </td>
                              {school.activeDays.map((day) => {
                                const slot = row.byDay[day];
                                if (!slot) {
                                  return (
                                    <td key={day} className="p-2 border border-slate-300 bg-slate-50/50 text-center text-[10px] text-slate-400">
                                      —
                                    </td>
                                  );
                                }
                                if (slot.type !== 'lesson') {
                                  const isJam0 = slot.type === 'activity' && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                                  return (
                                    <td
                                      key={day}
                                      className={`p-2 border border-slate-300 text-center align-middle ${
                                        isJam0
                                          ? 'bg-sky-50 text-sky-900'
                                          : slot.type === 'activity'
                                          ? 'bg-slate-100 text-slate-700'
                                          : 'bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      <div className="font-semibold text-[11px]">{slot.label}</div>
                                      <div className="text-[10px] font-mono tabular-nums opacity-80">
                                        {slot.startTime}-{slot.endTime}
                                      </div>
                                    </td>
                                  );
                                }
                                const sk = makeSlotKey(day, slot.id);
                                const hits: Array<{ cls: Classroom; subj: Subject | undefined; room: string }> = [];
                                for (const cls of classrooms) {
                                  const cell = schedule[cls.id]?.[sk];
                                  if (cell?.teacherId === t.id) {
                                    hits.push({
                                      cls,
                                      subj: subjectById.get(cell.subjectId),
                                      room: cell.roomName || cls.roomName,
                                    });
                                  }
                                }
                                const unavail = t.unavailableSlots.includes(sk);
                                const style = hits[0]?.subj ? SUBJECT_COLOR_STYLES[hits[0].subj.colorKey] : SUBJECT_COLOR_STYLES.slate;

                                return (
                                  <td
                                    key={day}
                                    className={`p-2 border border-slate-300 text-center align-middle ${
                                      hits.length > 1
                                        ? 'bg-red-50 text-red-900 font-semibold'
                                        : hits.length === 1
                                        ? `${style.bg} ${style.text}`
                                        : unavail
                                        ? 'bg-slate-100 text-slate-500 italic'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {diffDays && (
                                      <div className="text-[9px] font-mono tabular-nums opacity-70 mb-0.5 not-italic">
                                        {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}-{slot.endTime}
                                      </div>
                                    )}
                                    {hits.length > 0 ? (
                                      hits.map((h, i) => (
                                        <div key={i} className={i > 0 ? 'mt-1 pt-1 border-t border-red-200' : ''}>
                                          <div className="font-bold">Kelas {h.cls.name}</div>
                                          <div className="text-[10px]">{h.subj?.name || '?'}</div>
                                          <div className="text-[10px] font-mono opacity-80">{h.room}</div>
                                        </div>
                                      ))
                                    ) : unavail ? (
                                      'Tidak Tersedia'
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <PrintSignatures />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* View Mode: Per Ruang Khusus */}
      {mode === 'room' && (
        <div className="space-y-6">
          {roomTargets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Belum ada ruang khusus yang digunakan. Atur ruang pada menu Guru & Mapel atau klik "Terapkan Aturan Lab & PID".
            </div>
          ) : (
            roomTargets.map((roomName, idx) => {
              const rLow = roomName.toLowerCase();
              let usedJp = 0;
              for (const cls of classrooms) {
                const cSlots = schedule[cls.id] || {};
                for (const sk of Object.keys(cSlots)) {
                  if (cSlots[sk]?.roomName?.trim().toLowerCase() === rLow) usedJp += 1;
                }
              }
              return (
                <div
                  key={roomName}
                  className={`bg-white border border-slate-200 rounded-xl p-6 print-table-wrap ${idx < roomTargets.length - 1 ? 'print-page-break' : ''}`}
                >
                  <PrintLetterhead
                    title={`Jadwal Penggunaan Ruang: ${roomName}`}
                    subtitle={`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester} · Total Pemakaian: ${usedJp} JP / Minggu`}
                  />
                  <div className="overflow-x-auto grid-scroll">
                    <table className="w-full text-xs border-collapse min-w-[640px]">
                      <thead>
                        <tr>
                          <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-32 text-left">
                            {diffDays ? 'Urutan Slot' : 'Jam / Waktu'}
                          </th>
                          {school.activeDays.map((day) => (
                            <th key={day} className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold text-center">
                              <div>{day}</div>
                              {diffDays && (
                                <div className="text-[10px] font-mono font-normal opacity-85 tabular-nums">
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
                                className={isJam0 ? 'bg-sky-50' : isActivity ? 'bg-slate-100' : 'bg-amber-50'}
                              >
                                <td
                                  className={`p-2 border border-slate-300 font-mono text-[11px] font-semibold ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                                  }`}
                                >
                                  {isJam0 ? 'JP 0' : row.label}
                                </td>
                                <td
                                  colSpan={school.activeDays.length}
                                  className={`p-2 border border-slate-300 text-center font-semibold uppercase ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                                  }`}
                                >
                                  {row.label}
                                </td>
                              </tr>
                            );
                          }
                          return (
                            <tr key={`row-${row.rowIndex}`}>
                              <td className="p-2 border border-slate-300 bg-slate-50 font-mono tabular-nums">
                                {diffDays ? (
                                  <>
                                    <div className="font-semibold text-slate-900">Slot {row.rowIndex + 1}</div>
                                    <div className="text-[10px] text-slate-500">Per hari</div>
                                  </>
                                ) : (
                                  <>
                                    <div className="font-semibold text-slate-900">{row.label}</div>
                                    <div className="text-[10px] text-slate-600">{row.startTime}-{row.endTime}</div>
                                  </>
                                )}
                              </td>
                              {school.activeDays.map((day) => {
                                const slot = row.byDay[day];
                                if (!slot) {
                                  return (
                                    <td key={day} className="p-2 border border-slate-300 bg-slate-50/50 text-center text-[10px] text-slate-400">
                                      —
                                    </td>
                                  );
                                }
                                if (slot.type !== 'lesson') {
                                  const isJam0 = slot.type === 'activity' && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                                  return (
                                    <td
                                      key={day}
                                      className={`p-2 border border-slate-300 text-center align-middle ${
                                        isJam0
                                          ? 'bg-sky-50 text-sky-900'
                                          : slot.type === 'activity'
                                          ? 'bg-slate-100 text-slate-700'
                                          : 'bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      <div className="font-semibold text-[11px]">{slot.label}</div>
                                      <div className="text-[10px] font-mono tabular-nums opacity-80">
                                        {slot.startTime}-{slot.endTime}
                                      </div>
                                    </td>
                                  );
                                }
                                const sk = makeSlotKey(day, slot.id);
                                const hits: Array<{ cls: Classroom; subj: Subject | undefined; t: Teacher | undefined }> = [];
                                for (const cls of classrooms) {
                                  const cell = schedule[cls.id]?.[sk];
                                  if (cell?.roomName?.trim().toLowerCase() === rLow) {
                                    hits.push({
                                      cls,
                                      subj: subjectById.get(cell.subjectId),
                                      t: teacherById.get(cell.teacherId),
                                    });
                                  }
                                }
                                const style = hits[0]?.subj ? SUBJECT_COLOR_STYLES[hits[0].subj.colorKey] : SUBJECT_COLOR_STYLES.slate;
                                return (
                                  <td
                                    key={day}
                                    className={`p-2 border border-slate-300 text-center align-middle ${
                                      hits.length > 1
                                        ? 'bg-red-50 text-red-900 font-semibold'
                                        : hits.length === 1
                                        ? `${style.bg} ${style.text}`
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {diffDays && (
                                      <div className="text-[9px] font-mono tabular-nums opacity-70 mb-0.5">
                                        {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}-{slot.endTime}
                                      </div>
                                    )}
                                    {hits.length > 0 ? (
                                      hits.map((h, i) => (
                                        <div key={i} className={i > 0 ? 'mt-1 pt-1 border-t border-red-200' : ''}>
                                          <div className="font-bold">Kelas {h.cls.name}</div>
                                          <div className="text-[10px]">{h.subj?.name || '?'}</div>
                                          <div className="text-[10px] font-mono opacity-80">{h.t?.code || '?'} · {h.t?.name || '?'}</div>
                                          {hits.length > 1 && <div className="text-[10px] text-red-700 font-bold">Bentrok!</div>}
                                        </div>
                                      ))
                                    ) : (
                                      'Kosong'
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <PrintSignatures />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* View Mode: Per Mata Pelajaran */}
      {mode === 'subject' && (
        <div className="space-y-6">
          {subjectTargets.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Belum ada mata pelajaran.
            </div>
          ) : (
            subjectTargets.map((subj, idx) => {
              const style = SUBJECT_COLOR_STYLES[subj.colorKey];
              return (
                <div
                  key={subj.id}
                  className={`bg-white border border-slate-200 rounded-xl p-6 print-table-wrap ${idx < subjectTargets.length - 1 ? 'print-page-break' : ''}`}
                >
                  <PrintLetterhead
                    title={`Jadwal Mata Pelajaran: ${subj.name} (${subj.code})`}
                    subtitle={`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`}
                  />
                  <div className="overflow-x-auto grid-scroll">
                    <table className="w-full text-xs border-collapse min-w-[640px]">
                      <thead>
                        <tr>
                          <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-32 text-left">
                            {diffDays ? 'Urutan Slot' : 'Jam / Waktu'}
                          </th>
                          {school.activeDays.map((day) => (
                            <th key={day} className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold text-center">
                              <div>{day}</div>
                              {diffDays && (
                                <div className="text-[10px] font-mono font-normal opacity-85 tabular-nums">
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
                                className={isJam0 ? 'bg-sky-50' : isActivity ? 'bg-slate-100' : 'bg-amber-50'}
                              >
                                <td
                                  className={`p-2 border border-slate-300 font-mono text-[11px] font-semibold ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                                  }`}
                                >
                                  {isJam0 ? 'JP 0' : row.label}
                                </td>
                                <td
                                  colSpan={school.activeDays.length}
                                  className={`p-2 border border-slate-300 text-center font-semibold uppercase ${
                                    isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                                  }`}
                                >
                                  {row.label}
                                </td>
                              </tr>
                            );
                          }
                          return (
                            <tr key={`row-${row.rowIndex}`}>
                              <td className="p-2 border border-slate-300 bg-slate-50 font-mono tabular-nums">
                                {diffDays ? (
                                  <>
                                    <div className="font-semibold text-slate-900">Slot {row.rowIndex + 1}</div>
                                    <div className="text-[10px] text-slate-500">Per hari</div>
                                  </>
                                ) : (
                                  <>
                                    <div className="font-semibold text-slate-900">{row.label}</div>
                                    <div className="text-[10px] text-slate-600">{row.startTime}-{row.endTime}</div>
                                  </>
                                )}
                              </td>
                              {school.activeDays.map((day) => {
                                const slot = row.byDay[day];
                                if (!slot) {
                                  return (
                                    <td key={day} className="p-2 border border-slate-300 bg-slate-50/50 text-center text-[10px] text-slate-400">
                                      —
                                    </td>
                                  );
                                }
                                if (slot.type !== 'lesson') {
                                  const isJam0 = slot.type === 'activity' && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                                  return (
                                    <td
                                      key={day}
                                      className={`p-2 border border-slate-300 text-center align-middle ${
                                        isJam0
                                          ? 'bg-sky-50 text-sky-900'
                                          : slot.type === 'activity'
                                          ? 'bg-slate-100 text-slate-700'
                                          : 'bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      <div className="font-semibold text-[11px]">{slot.label}</div>
                                      <div className="text-[10px] font-mono tabular-nums opacity-80">
                                        {slot.startTime}-{slot.endTime}
                                      </div>
                                    </td>
                                  );
                                }
                                const sk = makeSlotKey(day, slot.id);
                                const hits: string[] = [];
                                for (const cls of classrooms) {
                                  const cell = schedule[cls.id]?.[sk];
                                  if (cell?.subjectId === subj.id) {
                                    const t = teacherById.get(cell.teacherId);
                                    hits.push(`${cls.name} · ${t?.code || '?'}`);
                                  }
                                }
                                return (
                                  <td
                                    key={day}
                                    className={`p-2 border border-slate-300 text-center align-middle ${
                                      hits.length > 0 ? `${style.bg} ${style.text} font-medium` : 'text-slate-400'
                                    }`}
                                  >
                                    {diffDays && (
                                      <div className="text-[9px] font-mono tabular-nums opacity-70 mb-0.5 font-normal">
                                        {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}-{slot.endTime}
                                      </div>
                                    )}
                                    {hits.length > 0 ? (
                                      <div className="space-y-0.5 font-mono text-[11px]">
                                        {hits.map((h, i) => (
                                          <div key={i}>{h}</div>
                                        ))}
                                      </div>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <PrintSignatures />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* View Mode: Keseluruhan Sekolah */}
      {mode === 'school' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 print-table-wrap">
          <PrintLetterhead
            title="Jadwal Pelajaran Keseluruhan Sekolah"
            subtitle={`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`}
          />
          <div className="overflow-x-auto grid-scroll">
            <table className="w-full text-[11px] border-collapse min-w-[780px]">
              <thead>
                <tr>
                  <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-20 text-left">Hari</th>
                  <th className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold w-28 text-left">Jam</th>
                  {classrooms.map((cls) => (
                    <th key={cls.id} className="p-2 border border-slate-300 bg-teal-700 text-white font-semibold text-center">
                      <div>{cls.name}</div>
                      <div className="text-[10px] font-normal opacity-90">{cls.roomName}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {school.activeDays.map((day) => {
                  const daySlots = getSlotsForDay(school, day);
                  return daySlots.map((slot, sIdx) => {
                    const sk = makeSlotKey(day, slot.id);
                    if (slot.type !== 'lesson') {
                      const isActivity = slot.type === 'activity';
                      const isJam0 = isActivity && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
                      return (
                        <tr
                          key={sk}
                          className={isJam0 ? 'bg-sky-50' : isActivity ? 'bg-slate-100' : 'bg-amber-50'}
                        >
                          {sIdx === 0 && (
                            <td rowSpan={daySlots.length} className="p-2 border border-slate-300 font-bold text-slate-900 bg-slate-50 align-top">
                              {day}
                            </td>
                          )}
                          <td
                            className={`p-1.5 border border-slate-300 font-mono text-[10px] ${
                              isJam0 ? 'font-semibold text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-900'
                            }`}
                          >
                            {isJam0 ? 'JP 0' : slot.label}
                          </td>
                          <td
                            colSpan={Math.max(1, classrooms.length)}
                            className={`p-1.5 border border-slate-300 text-center text-[10px] font-semibold uppercase ${
                              isJam0 ? 'text-sky-900' : isActivity ? 'text-slate-700' : 'text-amber-800'
                            }`}
                          >
                            {slot.label} ({slot.startTime}-{slot.endTime})
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={sk}>
                        {sIdx === 0 && (
                          <td rowSpan={daySlots.length} className="p-2 border border-slate-300 font-bold text-slate-900 bg-slate-50 align-top">
                            {day}
                          </td>
                        )}
                        <td className="p-1.5 border border-slate-300 font-mono tabular-nums text-[10px] bg-slate-50/50">
                          {slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} · {slot.startTime}
                        </td>
                        {classrooms.map((cls) => {
                          const cell = schedule[cls.id]?.[sk];
                          const subj = cell ? subjectById.get(cell.subjectId) : undefined;
                          const t = cell ? teacherById.get(cell.teacherId) : undefined;
                          const style = subj ? SUBJECT_COLOR_STYLES[subj.colorKey] : SUBJECT_COLOR_STYLES.slate;
                          return (
                            <td
                              key={cls.id}
                              className={`p-1.5 border border-slate-300 text-center font-mono ${cell ? `${style.bg} ${style.text}` : 'text-slate-300'}`}
                            >
                              {cell ? `${subj?.code || '?'} · ${t?.code || '?'}` : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>

          {/* Compact Legend */}
          {teachers.length > 0 && (
            <div className="mt-6 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] print-avoid-break">
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Keterangan Kode Guru:</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-600">
                  {teachers.map((t) => (
                    <div key={t.id} className="truncate">
                      <span className="font-mono font-semibold text-slate-900">{t.code}</span>: {t.name}
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-bold text-slate-800 mb-1.5">Keterangan Kode Mata Pelajaran:</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-600">
                  {subjects.map((s) => (
                    <div key={s.id} className="truncate">
                      <span className="font-mono font-semibold text-slate-900">{s.code}</span>: {s.name}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <PrintSignatures />
        </div>
      )}
    </div>
  );
};
