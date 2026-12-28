import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Building2,
  CalendarClock,
  CalendarCheck2,
  Cloud,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Printer,
  School,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  clearLocalState,
  deleteAssignmentDoc,
  deleteClassroomDoc,
  deleteSubjectDoc,
  deleteTeacherDoc,
  ensureUserProfile,
  getUserSchoolId,
  loadLocalState,
  loadSchoolFromFirestore,
  saveAllClassSchedules,
  saveAssignmentDoc,
  saveClassroomDoc,
  saveEntireStateToFirestore,
  saveImportedTeachersAndSubjects,
  saveLocalState,
  saveSchoolConfig,
  saveSingleClassSchedule,
  saveSubjectDoc,
  saveTeacherDoc,
} from './lib/dataService';
import { createEmptySchoolState, createSampleSmpData } from './lib/sampleData';
import { detectConflicts, generateSchedule, generateSmartSchedule, hasScheduleWeek2 } from './lib/scheduler';
import { exportScheduleToExcel, exportScheduleToPdf } from './lib/exports';
import {
  AppSection,
  Assignment,
  Classroom,
  GenerationResult,
  ScheduleCell,
  ScheduleGrid,
  SchoolConfig,
  SchoolDataState,
  Subject,
  Teacher,
  getPresetRoomForSubject,
} from './types';
import { DashboardView } from './components/DashboardView';
import { SchoolSettingsView } from './components/SchoolSettingsView';
import { TeachersSubjectsView } from './components/TeachersSubjectsView';
import { ClassesAssignmentsView } from './components/ClassesAssignmentsView';
import { TimeSettingsView } from './components/TimeSettingsView';
import { ScheduleBuilderView } from './components/ScheduleBuilderView';
import { ScheduleViewerView } from './components/ScheduleViewerView';

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'school', label: 'Identitas Sekolah', icon: Building2 },
  { id: 'times', label: 'Waktu & Istirahat', icon: CalendarClock },
  { id: 'teachers', label: 'Guru & Mapel', icon: Users },
  { id: 'classes', label: 'Kelas & Pengampu', icon: School },
  { id: 'generate', label: 'Susun Jadwal', icon: CalendarCheck2 },
  { id: 'view', label: 'Lihat & Cetak', icon: Printer },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [localMode, setLocalMode] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lastResult, setLastResult] = useState<GenerationResult | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);

  const [data, setData] = useState<SchoolDataState>(() => createEmptySchoolState('local', 'sch_local'));

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 3600);
  }, []);

  // Boot Firestore connection check & auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        setLocalMode(false);
        setLoadingData(true);
        try {
          await ensureUserProfile(fbUser.uid, fbUser.displayName || 'Pengguna Sekolah', fbUser.email || '');
          const loaded = await loadSchoolFromFirestore(fbUser.uid);
          if (loaded) {
            setData(loaded);
          } else {
            const schoolId = getUserSchoolId(fbUser.uid);
            const sample = createEmptySchoolState(fbUser.uid, schoolId);
            setData(sample);
            await saveSchoolConfig(fbUser.uid, sample.school);
          }
        } catch (err) {
          console.error(err);
          showToast('Gagal memuat data cloud. Periksa koneksi internet Anda.', 'err');
        } finally {
          setLoadingData(false);
        }
      }
    });
    return unsub;
  }, [showToast]);

  // Persist local mode changes to localStorage
  useEffect(() => {
    if (localMode && !user) {
      saveLocalState(data);
    }
  }, [data, localMode, user]);

  const conflictCount = useMemo(() => {
    const c1 = detectConflicts(
      data.school,
      data.teachers,
      data.subjects,
      data.classrooms,
      data.assignments,
      data.schedule
    ).filter((c) => c.severity === 'error').length;
    const c2 = hasScheduleWeek2(data.scheduleWeek2)
      ? detectConflicts(
          data.school,
          data.teachers,
          data.subjects,
          data.classrooms,
          data.assignments,
          data.scheduleWeek2!
        ).filter((c) => c.severity === 'error').length
      : 0;
    return c1 + c2;
  }, [data]);

  const handleGoogleLogin = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error(err);
      setAuthError('Gagal masuk dengan akun Google. Pastikan jendela login diizinkan lalu coba lagi.');
    }
  };

  const handleStartLocalMode = () => {
    const cached = loadLocalState();
    if (cached) {
      setData(cached);
    } else {
      setData(createSampleSmpData('local', 'sch_local'));
    }
    setLocalMode(true);
    setActiveSection('dashboard');
  };

  const handleLogout = async () => {
    if (user) {
      await signOut(auth);
      setUser(null);
    }
    setLocalMode(false);
    clearLocalState();
    setData(createEmptySchoolState('local', 'sch_local'));
    setLastResult(null);
    setActiveSection('dashboard');
  };

  const runCloudTask = async (task: () => Promise<void>) => {
    if (!user) return;
    setSyncing(true);
    try {
      await task();
    } catch (err) {
      console.error(err);
      showToast('Sinkronisasi ke cloud gagal. Silakan coba lagi.', 'err');
    } finally {
      setSyncing(false);
    }
  };

  // === CRUD Handlers ===
  const handleSaveSchool = async (updated: SchoolConfig) => {
    setData((prev) => ({ ...prev, school: updated }));
    if (user) {
      await runCloudTask(() => saveSchoolConfig(user.uid, updated));
    }
    showToast('Identitas dan pengaturan waktu berhasil disimpan.');
  };

  const handleSaveTeacher = async (teacher: Teacher) => {
    setData((prev) => {
      const exists = prev.teachers.some((t) => t.id === teacher.id);
      return {
        ...prev,
        teachers: exists ? prev.teachers.map((t) => (t.id === teacher.id ? teacher : t)) : [...prev.teachers, teacher],
      };
    });
    if (user) {
      await runCloudTask(() => saveTeacherDoc(user.uid, teacher));
    }
    showToast(`Data guru ${teacher.name} disimpan.`);
  };

  const handleDeleteTeacher = async (teacherId: string) => {
    const updatedAssignments: Assignment[] = [];
    setData((prev) => {
      const nextAssignments = prev.assignments.map((a) => {
        if (a.teacherId === teacherId) {
          const cleared = { ...a, teacherId: '' };
          updatedAssignments.push(cleared);
          return cleared;
        }
        return a;
      });
      const nextSchedule: ScheduleGrid = {};
      for (const cid of Object.keys(prev.schedule)) {
        const cleaned: Record<string, ScheduleCell> = {};
        for (const sk of Object.keys(prev.schedule[cid])) {
          if (prev.schedule[cid][sk].teacherId !== teacherId) {
            cleaned[sk] = prev.schedule[cid][sk];
          }
        }
        nextSchedule[cid] = cleaned;
      }
      let nextScheduleW2 = prev.scheduleWeek2;
      if (hasScheduleWeek2(prev.scheduleWeek2)) {
        const cleanedW2: ScheduleGrid = {};
        for (const cid of Object.keys(prev.scheduleWeek2!)) {
          const cleaned: Record<string, ScheduleCell> = {};
          for (const sk of Object.keys(prev.scheduleWeek2![cid])) {
            if (prev.scheduleWeek2![cid][sk].teacherId !== teacherId) {
              cleaned[sk] = prev.scheduleWeek2![cid][sk];
            }
          }
          cleanedW2[cid] = cleaned;
        }
        nextScheduleW2 = hasScheduleWeek2(cleanedW2) ? cleanedW2 : undefined;
      }
      return {
        ...prev,
        teachers: prev.teachers.filter((t) => t.id !== teacherId),
        assignments: nextAssignments,
        schedule: nextSchedule,
        scheduleWeek2: nextScheduleW2,
      };
    });
    if (user) {
      await runCloudTask(async () => {
        await deleteTeacherDoc(user.uid, teacherId);
        for (const a of updatedAssignments) {
          await saveAssignmentDoc(user.uid, a);
        }
      });
    }
    showToast('Data guru dihapus.', 'warn');
  };

  const handleSaveSubject = async (subject: Subject) => {
    setData((prev) => {
      const exists = prev.subjects.some((s) => s.id === subject.id);
      return {
        ...prev,
        subjects: exists ? prev.subjects.map((s) => (s.id === subject.id ? subject : s)) : [...prev.subjects, subject],
      };
    });
    if (user) {
      await runCloudTask(() => saveSubjectDoc(user.uid, subject));
    }
    showToast(`Mata pelajaran ${subject.name} disimpan.`);
  };

  const handleDeleteSubject = async (subjectId: string) => {
    setData((prev) => {
      const removedAsgIds = new Set(prev.assignments.filter((a) => a.subjectId === subjectId).map((a) => a.id));
      const nextSchedule: ScheduleGrid = {};
      for (const cid of Object.keys(prev.schedule)) {
        const cleaned: Record<string, ScheduleCell> = {};
        for (const sk of Object.keys(prev.schedule[cid])) {
          if (!removedAsgIds.has(prev.schedule[cid][sk].assignmentId)) {
            cleaned[sk] = prev.schedule[cid][sk];
          }
        }
        nextSchedule[cid] = cleaned;
      }
      let nextScheduleW2 = prev.scheduleWeek2;
      if (hasScheduleWeek2(prev.scheduleWeek2)) {
        const cleanedW2: ScheduleGrid = {};
        for (const cid of Object.keys(prev.scheduleWeek2!)) {
          const cleaned: Record<string, ScheduleCell> = {};
          for (const sk of Object.keys(prev.scheduleWeek2![cid])) {
            if (!removedAsgIds.has(prev.scheduleWeek2![cid][sk].assignmentId)) {
              cleaned[sk] = prev.scheduleWeek2![cid][sk];
            }
          }
          cleanedW2[cid] = cleaned;
        }
        nextScheduleW2 = hasScheduleWeek2(cleanedW2) ? cleanedW2 : undefined;
      }
      return {
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subjectId),
        teachers: prev.teachers.map((t) => ({
          ...t,
          subjectIds: t.subjectIds.filter((id) => id !== subjectId),
        })),
        assignments: prev.assignments.filter((a) => a.subjectId !== subjectId),
        schedule: nextSchedule,
        scheduleWeek2: nextScheduleW2,
      };
    });
    if (user) {
      await runCloudTask(async () => {
        await deleteSubjectDoc(user.uid, subjectId);
      });
    }
    showToast('Mata pelajaran dihapus.', 'warn');
  };

  const handleApplyPresetRooms = async () => {
    let updatedCount = 0;
    const nextSubjects = data.subjects.map((s) => {
      const preset = getPresetRoomForSubject(s);
      if (!preset) return s;
      updatedCount += 1;
      return {
        ...s,
        requiresSpecialRoom: true,
        defaultRoomName: preset,
      };
    });

    // Clear old single-room overrides on matched subjects so they inherit the new room pools
    const presetSubjectIds = new Set(
      data.subjects.filter((s) => getPresetRoomForSubject(s) !== null).map((s) => s.id)
    );
    const nextAssignments = data.assignments.map((a) =>
      presetSubjectIds.has(a.subjectId) && a.roomOverride ? { ...a, roomOverride: '' } : a
    );

    const regen = generateSmartSchedule(
      data.school,
      data.teachers,
      nextSubjects,
      data.classrooms,
      nextAssignments
    );
    const nextState: SchoolDataState = {
      ...data,
      subjects: nextSubjects,
      assignments: nextAssignments,
      schedule: regen.grid,
      scheduleWeek2: regen.gridWeek2,
    };
    setData(nextState);
    setLastResult(regen);

    if (user) {
      await runCloudTask(() => saveEntireStateToFirestore(user.uid, nextState));
    }
    showToast(
      regen.success
        ? regen.isTwoWeekMode
          ? `Aturan Lab & PID diterapkan (${updatedCount} mapel) dalam mode 2 Minggu Bergantian.`
          : `Aturan Lab & PID diterapkan (${updatedCount} mapel) & ${regen.placedJp} JP disusun bebas bentrok.`
        : `Aturan Lab & PID diterapkan (${updatedCount} mapel). Cek peringatan kendala pada menu Susun Jadwal.`,
      regen.success ? 'ok' : 'warn'
    );
  };

  const handleImportTeachersAndSubjects = async (
    newSubjects: Subject[],
    teachersToCreate: Teacher[],
    teachersToUpdate: Teacher[]
  ) => {
    const updateById = new Map(teachersToUpdate.map((t) => [t.id, t]));
    setData((prev) => ({
      ...prev,
      subjects: [...prev.subjects, ...newSubjects],
      teachers: [
        ...prev.teachers.map((t) => updateById.get(t.id) || t),
        ...teachersToCreate,
      ],
    }));
    if (user) {
      await runCloudTask(() =>
        saveImportedTeachersAndSubjects(user.uid, newSubjects, [...teachersToCreate, ...teachersToUpdate])
      );
    }
    showToast(
      `Impor selesai: ${teachersToCreate.length} guru baru, ${teachersToUpdate.length} diperbarui, ${newSubjects.length} mapel baru.`
    );
  };

  const handleSaveClassroom = async (classroom: Classroom) => {
    setData((prev) => {
      const exists = prev.classrooms.some((c) => c.id === classroom.id);
      return {
        ...prev,
        classrooms: exists
          ? prev.classrooms.map((c) => (c.id === classroom.id ? classroom : c))
          : [...prev.classrooms, classroom],
      };
    });
    if (user) {
      await runCloudTask(() => saveClassroomDoc(user.uid, classroom));
    }
    showToast(`Kelas ${classroom.name} disimpan.`);
  };

  const handleDeleteClassroom = async (classId: string) => {
    setData((prev) => {
      const nextSchedule = { ...prev.schedule };
      delete nextSchedule[classId];
      let nextScheduleW2 = prev.scheduleWeek2;
      if (hasScheduleWeek2(prev.scheduleWeek2)) {
        const copyW2 = { ...prev.scheduleWeek2! };
        delete copyW2[classId];
        nextScheduleW2 = hasScheduleWeek2(copyW2) ? copyW2 : undefined;
      }
      return {
        ...prev,
        classrooms: prev.classrooms.filter((c) => c.id !== classId),
        assignments: prev.assignments.filter((a) => a.classId !== classId),
        schedule: nextSchedule,
        scheduleWeek2: nextScheduleW2,
      };
    });
    if (user) {
      await runCloudTask(() => deleteClassroomDoc(user.uid, classId));
    }
    showToast('Kelas dihapus.', 'warn');
  };

  const handleSaveAssignment = async (assignment: Assignment) => {
    setData((prev) => {
      const exists = prev.assignments.some((a) => a.id === assignment.id);
      return {
        ...prev,
        assignments: exists
          ? prev.assignments.map((a) => (a.id === assignment.id ? assignment : a))
          : [...prev.assignments, assignment],
      };
    });
    if (user) {
      await runCloudTask(() => saveAssignmentDoc(user.uid, assignment));
    }
  };

  const handleDeleteAssignment = async (assignmentId: string) => {
    setData((prev) => {
      const nextSchedule: ScheduleGrid = {};
      for (const cid of Object.keys(prev.schedule)) {
        const cleaned: Record<string, ScheduleCell> = {};
        for (const sk of Object.keys(prev.schedule[cid])) {
          if (prev.schedule[cid][sk].assignmentId !== assignmentId) {
            cleaned[sk] = prev.schedule[cid][sk];
          }
        }
        nextSchedule[cid] = cleaned;
      }
      let nextScheduleW2 = prev.scheduleWeek2;
      if (hasScheduleWeek2(prev.scheduleWeek2)) {
        const cleanedW2: ScheduleGrid = {};
        for (const cid of Object.keys(prev.scheduleWeek2!)) {
          const cleaned: Record<string, ScheduleCell> = {};
          for (const sk of Object.keys(prev.scheduleWeek2![cid])) {
            if (prev.scheduleWeek2![cid][sk].assignmentId !== assignmentId) {
              cleaned[sk] = prev.scheduleWeek2![cid][sk];
            }
          }
          cleanedW2[cid] = cleaned;
        }
        nextScheduleW2 = hasScheduleWeek2(cleanedW2) ? cleanedW2 : undefined;
      }
      return {
        ...prev,
        assignments: prev.assignments.filter((a) => a.id !== assignmentId),
        schedule: nextSchedule,
        scheduleWeek2: nextScheduleW2,
      };
    });
    if (user) {
      await runCloudTask(() => deleteAssignmentDoc(user.uid, assignmentId));
    }
    showToast('Penugasan dihapus.', 'warn');
  };

  const handleLoadSampleData = async () => {
    const ownerId = user?.uid || 'local';
    const schoolId = user ? getUserSchoolId(user.uid) : 'sch_local';
    const sample = createSampleSmpData(ownerId, schoolId);
    const result = generateSchedule(
      sample.school,
      sample.teachers,
      sample.subjects,
      sample.classrooms,
      sample.assignments
    );
    const filledState: SchoolDataState = { ...sample, schedule: result.grid };
    setData(filledState);
    setLastResult(result);
    if (user) {
      await runCloudTask(() => saveEntireStateToFirestore(user.uid, filledState));
    }
    showToast(
      result.success
        ? `Contoh data SMP dimuat & ${result.placedJp} JP berhasil disusun tanpa bentrok.`
        : `Contoh data SMP dimuat (${result.placedJp}/${result.totalRequiredJp} JP terjadwal).`
    );
  };

  const handleRunGenerate = async (preserveLocked = true, forceTwoWeek = false) => {
    const result = generateSmartSchedule(
      data.school,
      data.teachers,
      data.subjects,
      data.classrooms,
      data.assignments,
      preserveLocked ? data.schedule : undefined,
      forceTwoWeek
    );
    setData((prev) => ({
      ...prev,
      schedule: result.grid,
      scheduleWeek2: result.isTwoWeekMode ? result.gridWeek2 : undefined,
    }));
    setLastResult(result);
    if (user) {
      await runCloudTask(() =>
        saveAllClassSchedules(user.uid, data.classrooms, result.grid, result.isTwoWeekMode ? result.gridWeek2 : undefined)
      );
    }
    if (result.success) {
      showToast(
        result.isTwoWeekMode
          ? `Selesai! Jadwal 2 Minggu Bergantian (Minggu 1 & Minggu 2) tersusun bebas bentrok.`
          : `Selesai! ${result.placedJp} JP berhasil disusun bebas bentrok.`,
        'ok'
      );
    } else {
      const rem = result.unplaced.reduce((acc, u) => acc + u.remainingJp, 0);
      showToast(`Selesai dengan catatan: ${rem} JP belum dapat ditempatkan tanpa bentrok.`, 'warn');
    }
  };

  const handleClearSchedule = async () => {
    const empty: ScheduleGrid = {};
    for (const c of data.classrooms) empty[c.id] = {};
    setData((prev) => ({ ...prev, schedule: empty, scheduleWeek2: undefined }));
    setLastResult(null);
    if (user) {
      await runCloudTask(() => saveAllClassSchedules(user.uid, data.classrooms, empty));
    }
    showToast('Jadwal telah dikosongkan.', 'warn');
  };

  const handleUpdateCell = async (classId: string, slotKey: string, cell: ScheduleCell | null, week: 1 | 2 = 1) => {
    const targetGrid = week === 2 ? data.scheduleWeek2 || {} : data.schedule;
    const cur = { ...(targetGrid[classId] || {}) };
    if (cell) cur[slotKey] = cell;
    else delete cur[slotKey];

    const nextW1 = week === 2 ? data.schedule[classId] || {} : cur;
    const nextW2 =
      week === 2
        ? cur
        : hasScheduleWeek2(data.scheduleWeek2)
        ? data.scheduleWeek2?.[classId]
        : undefined;

    setData((prev) => {
      if (week === 2) {
        return {
          ...prev,
          scheduleWeek2: {
            ...(prev.scheduleWeek2 || {}),
            [classId]: cur,
          },
        };
      }
      return {
        ...prev,
        schedule: {
          ...prev.schedule,
          [classId]: cur,
        },
      };
    });
    if (user) {
      await runCloudTask(() => saveSingleClassSchedule(user.uid, classId, nextW1, nextW2));
    }
  };

  const handleSwapCells = async (classId: string, slotKeyA: string, slotKeyB: string, week: 1 | 2 = 1) => {
    const targetGrid = week === 2 ? data.scheduleWeek2 || {} : data.schedule;
    const cur = { ...(targetGrid[classId] || {}) };
    const cellA = cur[slotKeyA];
    const cellB = cur[slotKeyB];
    if (cellA) cur[slotKeyB] = cellA;
    else delete cur[slotKeyB];
    if (cellB) cur[slotKeyA] = cellB;
    else delete cur[slotKeyA];

    const nextW1 = week === 2 ? data.schedule[classId] || {} : cur;
    const nextW2 =
      week === 2
        ? cur
        : hasScheduleWeek2(data.scheduleWeek2)
        ? data.scheduleWeek2?.[classId]
        : undefined;

    setData((prev) => {
      if (week === 2) {
        return {
          ...prev,
          scheduleWeek2: {
            ...(prev.scheduleWeek2 || {}),
            [classId]: cur,
          },
        };
      }
      return {
        ...prev,
        schedule: {
          ...prev.schedule,
          [classId]: cur,
        },
      };
    });
    if (user) {
      await runCloudTask(() => saveSingleClassSchedule(user.uid, classId, nextW1, nextW2));
    }
    showToast(`Posisi jam pelajaran (Minggu ${week}) berhasil ditukar.`);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];

  // Auth loading state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600 font-medium">Memuat sistem jadwal...</div>
      </div>
    );
  }

  // Welcome / Sign-in gate (supports both Google Cloud Sync & instant Local Mode)
  if (!user && !localMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="px-6 py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Jadwal Mengajar Anti Bentrok
          </div>
          <button
            type="button"
            onClick={handleGoogleLogin}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Masuk dengan Google
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-3xl w-full bg-white border border-slate-200 rounded-2xl p-8 sm:p-10">
            <div className="max-w-xl space-y-4">
              <p className="text-xs font-semibold text-teal-700 tracking-wide">
                Administrasi Kurikulum Sekolah
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight">
                Susun Jadwal Pelajaran Otomatis & Bebas Bentrok
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Dirancang khusus untuk Kepala Sekolah dan Wakasek Bidang Kurikulum. Kelola identitas guru unik yang mengampu beberapa mata pelajaran sekaligus, atur alokasi JP dan waktu istirahat, cegah bentrok guru maupun ruang belajar, serta ekspor langsung ke Excel, PDF, atau cetak resmi.
              </p>

              <div className="pt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                  Masuk & Simpan di Cloud
                </button>
                <button
                  type="button"
                  onClick={handleStartLocalMode}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg transition-colors cursor-pointer"
                >
                  Coba Langsung (Mode Lokal)
                </button>
              </div>

              {authError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {authError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-9 pt-7 border-t border-slate-100 text-sm">
              <div>
                <div className="font-bold text-slate-900">Guru Multi-Mapel</div>
                <p className="text-xs text-slate-600 mt-1">
                  Satu identitas guru dapat mengampu dua mapel atau lebih tanpa pernah dijadwalkan bentrok di dua kelas.
                </p>
              </div>
              <div>
                <div className="font-bold text-slate-900">Deteksi Kendala Otomatis</div>
                <p className="text-xs text-slate-600 mt-1">
                  Memvalidasi batas maksimal JP guru, ketersediaan jam, kapasitas kelas, dan bentrok ruang khusus seperti Lab.
                </p>
              </div>
              <div>
                <div className="font-bold text-slate-900">Siap Cetak & Ekspor</div>
                <p className="text-xs text-slate-600 mt-1">
                  Tampilan per kelas, per guru, per mapel, dan keseluruhan sekolah lengkap dengan unduhan Excel (.xlsx) & PDF resmi.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="px-5 h-16 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveSection('dashboard')}
            className="text-base font-bold tracking-tight text-slate-900 truncate cursor-pointer"
          >
            Jadwal Anti Bentrok
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'generate' && conflictCount > 0 && (
                  <span className="text-xs font-mono font-bold text-red-700 tabular-nums">{conflictCount}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 truncate">
              {user ? user.displayName || user.email : 'Mode Penyimpanan Lokal'}
            </div>
            <div className="text-slate-500 truncate mt-0.5">
              {user
                ? syncing
                  ? 'Menyimpan ke cloud...'
                  : 'Tersimpan di cloud'
                : 'Tersimpan di browser ini'}
            </div>
          </div>
          {user ? (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Akun
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Hubungkan Cloud (Google)
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="px-4 h-14 flex items-center justify-between border-b border-slate-200">
              <span className="text-sm font-bold text-slate-900">Jadwal Anti Bentrok</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { setActiveSection(item.id); setMobileMenuOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      active ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar Akun
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Masuk dengan Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {currentNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeSection !== 'view' && data.classrooms.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveSection('view')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / Ekspor
              </button>
            )}
            {activeSection !== 'generate' && (
              <button
                type="button"
                onClick={() => setActiveSection('generate')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Susun Jadwal
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadingData ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-600">
              Memuat data sekolah dari cloud...
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  school={data.school}
                  teachers={data.teachers}
                  subjects={data.subjects}
                  classrooms={data.classrooms}
                  assignments={data.assignments}
                  schedule={data.schedule}
                  onNavigate={setActiveSection}
                  onLoadSampleData={handleLoadSampleData}
                  onQuickGenerate={async () => {
                    setActiveSection('generate');
                    await handleRunGenerate(true);
                  }}
                  onExportExcel={() =>
                    exportScheduleToExcel(
                      data.school,
                      data.teachers,
                      data.subjects,
                      data.classrooms,
                      data.assignments,
                      data.schedule
                    )
                  }
                  onExportPdf={() =>
                    exportScheduleToPdf(
                      data.school,
                      data.teachers,
                      data.subjects,
                      data.classrooms,
                      data.assignments,
                      data.schedule,
                      'school'
                    )
                  }
                />
              )}

              {activeSection === 'school' && (
                <SchoolSettingsView school={data.school} onSave={handleSaveSchool} />
              )}

              {activeSection === 'times' && (
                <TimeSettingsView school={data.school} onSave={handleSaveSchool} />
              )}

              {activeSection === 'teachers' && (
                <TeachersSubjectsView
                  school={data.school}
                  teachers={data.teachers}
                  subjects={data.subjects}
                  assignments={data.assignments}
                  schedule={data.schedule}
                  onSaveTeacher={handleSaveTeacher}
                  onDeleteTeacher={handleDeleteTeacher}
                  onSaveSubject={handleSaveSubject}
                  onDeleteSubject={handleDeleteSubject}
                  onApplyPresetRooms={handleApplyPresetRooms}
                  onImportTeachersAndSubjects={handleImportTeachersAndSubjects}
                />
              )}

              {activeSection === 'classes' && (
                <ClassesAssignmentsView
                  school={data.school}
                  classrooms={data.classrooms}
                  teachers={data.teachers}
                  subjects={data.subjects}
                  assignments={data.assignments}
                  schedule={data.schedule}
                  onSaveClassroom={handleSaveClassroom}
                  onDeleteClassroom={handleDeleteClassroom}
                  onSaveAssignment={handleSaveAssignment}
                  onDeleteAssignment={handleDeleteAssignment}
                />
              )}

              {activeSection === 'generate' && (
                <ScheduleBuilderView
                  school={data.school}
                  teachers={data.teachers}
                  subjects={data.subjects}
                  classrooms={data.classrooms}
                  assignments={data.assignments}
                  schedule={data.schedule}
                  scheduleWeek2={data.scheduleWeek2}
                  lastResult={lastResult}
                  onRunGenerate={handleRunGenerate}
                  onClearSchedule={handleClearSchedule}
                  onUpdateCell={handleUpdateCell}
                  onSwapCells={handleSwapCells}
                />
              )}

              {activeSection === 'view' && (
                <ScheduleViewerView
                  school={data.school}
                  teachers={data.teachers}
                  subjects={data.subjects}
                  classrooms={data.classrooms}
                  assignments={data.assignments}
                  schedule={data.schedule}
                  scheduleWeek2={data.scheduleWeek2}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Transient Feedback Toast */}
      {toast && (
        <div
          className={`no-print fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium max-w-sm shadow-sm ${
            toast.tone === 'err'
              ? 'bg-red-50 border-red-200 text-red-900'
              : toast.tone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-white border-teal-300 text-slate-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
