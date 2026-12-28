import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  AppSection,
  Assignment,
  Classroom,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  Teacher,
} from '../types';
import { analyzeFeasibility, detectConflicts, getLessonSlots, getTeacherLoadMap } from '../lib/scheduler';

interface Props {
  school: SchoolConfig;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  onNavigate: (section: AppSection) => void;
  onLoadSampleData: () => Promise<void> | void;
  onQuickGenerate: () => Promise<void> | void;
  onExportExcel: () => void;
  onExportPdf: () => void;
}

export const DashboardView: React.FC<Props> = ({
  school,
  teachers,
  subjects,
  classrooms,
  assignments,
  schedule,
  onNavigate,
  onLoadSampleData,
  onQuickGenerate,
  onExportExcel,
  onExportPdf,
}) => {
  const [loadingSample, setLoadingSample] = useState(false);

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const loadMap = useMemo(
    () => getTeacherLoadMap(school, teachers, assignments, schedule),
    [school, teachers, assignments, schedule]
  );

  const feasibility = useMemo(
    () => analyzeFeasibility(school, teachers, subjects, classrooms, assignments),
    [school, teachers, subjects, classrooms, assignments]
  );
  const conflicts = useMemo(
    () => detectConflicts(school, teachers, subjects, classrooms, assignments, schedule),
    [school, teachers, subjects, classrooms, assignments, schedule]
  );

  const totalRequiredJp = useMemo(() => assignments.reduce((acc, a) => acc + a.jpPerWeek, 0), [assignments]);
  const totalScheduledJp = useMemo(() => {
    let sum = 0;
    for (const cid of Object.keys(schedule)) sum += Object.keys(schedule[cid] || {}).length;
    return sum;
  }, [schedule]);

  const weeklyCap = school.activeDays.length * getLessonSlots(school).length;
  const hardConflicts = conflicts.filter((c) => c.severity === 'error');
  const multiSubjectTeachers = teachers.filter((t) => {
    const load = loadMap.get(t.id);
    const set = new Set([...t.subjectIds, ...(load?.subjectIds || [])]);
    return set.size > 1;
  });

  const isEmpty = teachers.length === 0 && classrooms.length === 0 && subjects.length === 0;

  const handleSampleClick = async () => {
    setLoadingSample(true);
    try {
      await onLoadSampleData();
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-teal-700">
            {school.academicYear} · Semester {school.semester} · {school.activeDays.length} hari aktif ({weeklyCap} JP/kelas)
          </p>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            {school.name || 'Nama Sekolah Belum Diisi'}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            Susun jadwal pelajaran secara otomatis dengan validasi anti-bentrok guru (termasuk guru multi-mapel), kelas, ruang belajar khusus, dan ketersediaan waktu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isEmpty ? (
            <button
              type="button"
              onClick={handleSampleClick}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {loadingSample ? 'Memuat Contoh...' : 'Muat Contoh Data SMP'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onQuickGenerate}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Susun Jadwal Otomatis
            </button>
          )}
          {!isEmpty && (
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel
            </button>
          )}
          {!isEmpty && (
            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              PDF
            </button>
          )}
        </div>
      </div>

      {/* 4-column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Guru Terdaftar (Unik)</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">{teachers.length}</div>
          <div className="text-xs text-slate-600 mt-1 tabular-nums">
            {multiSubjectTeachers.length} guru multi-mapel
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Kelas & Mata Pelajaran</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {classrooms.length} <span className="text-base font-normal text-slate-400">/</span> {subjects.length}
          </div>
          <div className="text-xs text-slate-600 mt-1 tabular-nums">
            {assignments.length} penugasan pengampu
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pemenuhan Alokasi JP</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {totalScheduledJp} <span className="text-base font-normal text-slate-400">/ {totalRequiredJp}</span>
          </div>
          <div className="text-xs mt-1">
            {totalRequiredJp > 0 && totalScheduledJp === totalRequiredJp ? (
              <span className="text-green-700 font-medium">Seluruh JP terpenuhi</span>
            ) : totalScheduledJp === 0 ? (
              <span className="text-slate-500">Belum disusun</span>
            ) : (
              <span className="text-amber-700 font-medium tabular-nums">
                Kurang {Math.max(0, totalRequiredJp - totalScheduledJp)} JP
              </span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Status Anti Bentrok</div>
          <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${hardConflicts.length > 0 ? 'text-red-700' : 'text-green-700'}`}>
            {hardConflicts.length}
          </div>
          <div className="text-xs mt-1">
            {hardConflicts.length > 0 ? (
              <span className="text-red-700 font-medium">Bentrok perlu diperbaiki</span>
            ) : totalScheduledJp > 0 ? (
              <span className="text-green-700 font-medium">Bebas bentrok guru & ruang</span>
            ) : (
              <span className="text-slate-500">Menunggu penyusunan</span>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: Diagnostics & Setup Guide / Teacher Load */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Diagnostics & Checklist */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Diagnostik & Kesiapan Jadwal</h3>
            <button
              type="button"
              onClick={() => onNavigate('generate')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
            >
              Buka Penyusun
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {isEmpty ? (
            <div className="space-y-3 text-sm">
              <p className="text-slate-600">
                Ikuti langkah singkat berikut untuk mulai menyusun jadwal bebas bentrok, atau langsung coba dengan data contoh SMP:
              </p>
              <ol className="space-y-2.5 text-slate-700">
                {[
                  { label: '1. Lengkapi identitas sekolah & tahun pelajaran', section: 'school' as AppSection },
                  { label: '2. Atur hari aktif, jam pelajaran & istirahat', section: 'times' as AppSection },
                  { label: '3. Input daftar mata pelajaran & guru (multi-mapel)', section: 'teachers' as AppSection },
                  { label: '4. Tambah kelas/rombel & tetapkan pengampu per JP', section: 'classes' as AppSection },
                  { label: '5. Klik Susun Jadwal Otomatis & ekspor Excel/PDF', section: 'generate' as AppSection },
                ].map((step) => (
                  <li key={step.label}>
                    <button
                      type="button"
                      onClick={() => onNavigate(step.section)}
                      className="w-full text-left flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-300 hover:bg-teal-50/40 transition-colors text-xs font-medium cursor-pointer"
                    >
                      <span>{step.label}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ) : feasibility.length === 0 && conflicts.length === 0 && totalScheduledJp === totalRequiredJp ? (
            <div className="p-4 bg-green-50 border border-green-200 rounded-lg flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
              <div className="text-sm text-green-900">
                <div className="font-semibold">Seluruh ketentuan terpenuhi tanpa bentrok</div>
                <p className="text-xs text-green-800 mt-1">
                  Semua guru, kelas, ruang belajar, dan alokasi JP sudah terjadwal lengkap. Anda dapat langsung mencetak atau mengunduh Excel/PDF.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('view')}
                  className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 bg-green-700 hover:bg-green-800 text-white text-xs font-medium rounded-md cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Lihat & Cetak Jadwal
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {feasibility.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs ${
                    item.severity === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  {item.severity === 'error' ? (
                    <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">{item.title}</div>
                    <p className="mt-0.5 opacity-90">{item.detail}</p>
                  </div>
                </div>
              ))}
              {conflicts.slice(0, 10).map((c) => (
                <div
                  key={c.id}
                  className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs ${
                    c.severity === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${c.severity === 'error' ? 'text-red-700' : 'text-amber-700'}`} />
                  <span>{c.message}</span>
                </div>
              ))}
              {conflicts.length > 10 && (
                <p className="text-xs text-slate-500 text-center pt-1 tabular-nums">
                  +{conflicts.length - 10} catatan lainnya dapat dilihat pada menu Susun Jadwal.
                </p>
              )}
              {feasibility.length === 0 && conflicts.length === 0 && totalScheduledJp === 0 && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                  <div className="font-semibold text-slate-900">Data siap disusun</div>
                  <p className="text-xs text-slate-600 mt-1">
                    Tidak ditemukan kendala kapasitas. Klik <strong>Susun Jadwal Otomatis</strong> untuk menghasilkan jadwal anti-bentrok.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Rekap Beban Mengajar Guru (Lintas Mapel) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Rekap Beban Mengajar Guru</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Total JP digabungkan dari seluruh mata pelajaran yang diampu oleh satu identitas guru.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('teachers')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              Kelola Guru
            </button>
          </div>

          {teachers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada guru terdaftar.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 w-16">Kode</th>
                    <th className="px-4 py-2.5">Nama Guru</th>
                    <th className="px-4 py-2.5">Mapel Diampu</th>
                    <th className="px-4 py-2.5 text-right w-28">Alokasi / Maks</th>
                    <th className="px-4 py-2.5 text-right w-24">Terjadwal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...teachers]
                    .sort((a, b) => a.code.localeCompare(b.code))
                    .map((t) => {
                      const load = loadMap.get(t.id);
                      const assigned = load?.assignedJp || 0;
                      const scheduled = load?.scheduledJp || 0;
                      const maxJp = load?.maxJp || t.maxJpPerWeek;
                      const allSubjIds = Array.from(new Set([...t.subjectIds, ...(load?.subjectIds || [])]));
                      const subjCodes = allSubjIds.map((sid) => subjectById.get(sid)?.code || sid).join(', ');
                      const over = assigned > maxJp;
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{t.code}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{t.name}</td>
                          <td className="px-4 py-2.5 text-slate-600 font-mono">{subjCodes || '-'}</td>
                          <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${over ? 'text-red-700 font-bold' : 'text-slate-700'}`}>
                            {assigned} / {maxJp}
                          </td>
                          <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${scheduled === assigned && assigned > 0 ? 'text-green-700 font-semibold' : scheduled < assigned ? 'text-amber-700' : 'text-slate-600'}`}>
                            {scheduled} JP
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
