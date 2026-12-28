import {
  Assignment,
  Classroom,
  DayName,
  FeasibilityIssue,
  GenerationResult,
  RotationPoolSummary,
  ScheduleCell,
  ScheduleConflict,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  Teacher,
  TimeSlot,
  UnplacedBlock,
  makeSlotKey,
  parseRoomPool,
  parseSlotKey,
} from '../types';

export function getSlotsForDay(school: SchoolConfig, day: DayName): TimeSlot[] {
  const custom = school.daySchedules?.[day];
  const src = Array.isArray(custom) && custom.length > 0 ? custom : school.timeSlots;
  return [...src].sort((a, b) => a.order - b.order);
}

export function getLessonSlotsForDay(school: SchoolConfig, day: DayName): TimeSlot[] {
  return getSlotsForDay(school, day).filter((s) => s.type === 'lesson');
}

export function getWeeklyCapacity(school: SchoolConfig): number {
  let total = 0;
  for (const day of school.activeDays) {
    total += getLessonSlotsForDay(school, day).length;
  }
  return total;
}

export function getMaxLessonSlotsPerDay(school: SchoolConfig): number {
  let max = 0;
  for (const day of school.activeDays) {
    max = Math.max(max, getLessonSlotsForDay(school, day).length);
  }
  return max;
}

export function hasDifferentDayStructures(school: SchoolConfig): boolean {
  if (school.activeDays.length <= 1) return false;
  const sig = (slots: TimeSlot[]) =>
    slots.map((s) => `${s.type}:${s.label}:${s.startTime}-${s.endTime}`).join('|');
  const base = sig(getSlotsForDay(school, school.activeDays[0]));
  for (let i = 1; i < school.activeDays.length; i++) {
    if (sig(getSlotsForDay(school, school.activeDays[i])) !== base) return true;
  }
  return false;
}

export interface DayAlignedRow {
  rowIndex: number;
  label: string;
  startTime: string;
  endTime: string;
  isUniformBreak: boolean;
  uniformType?: TimeSlot['type'];
  isUniformLesson: boolean;
  byDay: Partial<Record<DayName, TimeSlot>>;
}

/**
 * Aligns per-day slot lists into rows (0..maxSlots-1) so tables with days as columns
 * accurately display each day's own lessons, breaks, ceremonies, and shorter days (e.g., Jumat).
 */
export function getDayAlignedRows(school: SchoolConfig): DayAlignedRow[] {
  const days = school.activeDays;
  const dayLists = new Map<DayName, TimeSlot[]>();
  let maxRows = 0;
  for (const d of days) {
    const list = getSlotsForDay(school, d);
    dayLists.set(d, list);
    maxRows = Math.max(maxRows, list.length);
  }
  const rows: DayAlignedRow[] = [];
  for (let i = 0; i < maxRows; i++) {
    const byDay: Partial<Record<DayName, TimeSlot>> = {};
    let first: TimeSlot | undefined;
    let allBreakSame = true;
    let allLesson = true;
    for (const d of days) {
      const s = dayLists.get(d)?.[i];
      if (s) {
        byDay[d] = s;
        if (!first) first = s;
        if (s.type === 'lesson') allBreakSame = false;
        else allLesson = false;
        if (first && (s.type !== first.type || s.label !== first.label || s.startTime !== first.startTime || s.endTime !== first.endTime)) {
          allBreakSame = false;
        }
      } else {
        allBreakSame = false;
        allLesson = false;
      }
    }
    const isUniformNonLesson = Boolean(first && first.type !== 'lesson' && allBreakSame);
    rows.push({
      rowIndex: i,
      label: first?.type === 'lesson' && first.jpNumber ? `JP ${first.jpNumber}` : first?.label || `Slot ${i + 1}`,
      startTime: first?.startTime || '',
      endTime: first?.endTime || '',
      isUniformBreak: isUniformNonLesson,
      uniformType: isUniformNonLesson ? first?.type : undefined,
      isUniformLesson: Boolean(first && allLesson),
      byDay,
    });
  }
  return rows;
}

export function getLessonSlots(school: SchoolConfig): TimeSlot[] {
  return [...school.timeSlots]
    .filter((s) => s.type === 'lesson')
    .sort((a, b) => a.order - b.order);
}

export function getAllOrderedSlots(school: SchoolConfig): TimeSlot[] {
  return [...school.timeSlots].sort((a, b) => a.order - b.order);
}

export function getTeacherMaxJp(teacher: Teacher, school: SchoolConfig): number {
  return Math.min(teacher.maxJpPerWeek || school.globalMaxJpPerTeacher, school.globalMaxJpPerTeacher || 60);
}

/**
 * Returns the ordered list of allowed rooms for an assignment.
 * Examples:
 * - "Lab IPA" -> ["Lab IPA"]
 * - "PID-MTK" -> ["PID-MTK"]
 * - "PID 1, PID 2, PID 3" -> ["PID 1", "PID 2", "PID 3"]
 */
export function resolveRoomPool(
  assignment: Assignment | undefined,
  classroom: Classroom | undefined,
  subject: Subject | undefined
): string[] {
  if (assignment?.roomOverride && assignment.roomOverride.trim().length > 0) {
    const parsed = parseRoomPool(assignment.roomOverride);
    if (parsed.length > 0) return parsed;
  }
  if (subject?.requiresSpecialRoom && subject.defaultRoomName.trim().length > 0) {
    const parsed = parseRoomPool(subject.defaultRoomName);
    if (parsed.length > 0) return parsed;
  }
  return [classroom?.roomName || 'Ruang Kelas'];
}

export function resolveRoomName(
  assignment: Assignment | undefined,
  classroom: Classroom | undefined,
  subject: Subject | undefined
): string {
  const pool = resolveRoomPool(assignment, classroom, subject);
  return pool.join(', ');
}

/**
 * Returns all unique rooms referenced by subjects, assignments, classrooms, or scheduled cells.
 */
export function getAllUsedRooms(
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  schedule: ScheduleGrid
): string[] {
  const byLower = new Map<string, string>();
  const add = (r: string) => {
    const clean = r.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (!byLower.has(low)) byLower.set(low, clean);
  };

  for (const s of subjects) {
    if (s.requiresSpecialRoom && s.defaultRoomName) {
      parseRoomPool(s.defaultRoomName).forEach(add);
    }
  }
  for (const a of assignments) {
    if (a.roomOverride) {
      parseRoomPool(a.roomOverride).forEach(add);
    }
  }
  for (const cid of Object.keys(schedule)) {
    const slots = schedule[cid] || {};
    for (const sk of Object.keys(slots)) {
      if (slots[sk]?.roomName) add(slots[sk].roomName);
    }
  }
  // Also include regular classroom rooms
  for (const c of classrooms) {
    if (c.roomName) add(c.roomName);
  }

  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'id'));
}

export function getSpecialRoomList(
  subjects: Subject[],
  assignments: Assignment[],
  schedule: ScheduleGrid
): string[] {
  const byLower = new Map<string, string>();
  const add = (r: string) => {
    const clean = r.trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (!byLower.has(low)) byLower.set(low, clean);
  };

  for (const s of subjects) {
    if (s.requiresSpecialRoom && s.defaultRoomName) {
      parseRoomPool(s.defaultRoomName).forEach(add);
    }
  }
  for (const a of assignments) {
    if (a.roomOverride) {
      parseRoomPool(a.roomOverride).forEach(add);
    }
  }
  for (const cid of Object.keys(schedule)) {
    const slots = schedule[cid] || {};
    for (const sk of Object.keys(slots)) {
      if (slots[sk]?.roomName) add(slots[sk].roomName);
    }
  }

  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'id'));
}

export interface TeacherLoadSummary {
  teacherId: string;
  assignedJp: number;
  scheduledJp: number;
  maxJp: number;
  subjectIds: string[];
  classIds: string[];
  availableSlotsCount: number;
}

export function getTeacherLoadMap(
  school: SchoolConfig,
  teachers: Teacher[],
  assignments: Assignment[],
  schedule: ScheduleGrid
): Map<string, TeacherLoadSummary> {
  const activeKeySet = new Set<string>();
  for (const d of school.activeDays) {
    for (const s of getLessonSlotsForDay(school, d)) {
      activeKeySet.add(makeSlotKey(d, s.id));
    }
  }
  const totalSlots = activeKeySet.size;

  const map = new Map<string, TeacherLoadSummary>();
  for (const t of teachers) {
    const unavailableActive = t.unavailableSlots.filter((k) => activeKeySet.has(k)).length;
    map.set(t.id, {
      teacherId: t.id,
      assignedJp: 0,
      scheduledJp: 0,
      maxJp: getTeacherMaxJp(t, school),
      subjectIds: [],
      classIds: [],
      availableSlotsCount: Math.max(0, totalSlots - unavailableActive),
    });
  }

  for (const a of assignments) {
    if (!a.teacherId) continue;
    const entry = map.get(a.teacherId);
    if (!entry) continue;
    entry.assignedJp += a.jpPerWeek;
    if (!entry.subjectIds.includes(a.subjectId)) entry.subjectIds.push(a.subjectId);
    if (!entry.classIds.includes(a.classId)) entry.classIds.push(a.classId);
  }

  for (const classId of Object.keys(schedule)) {
    const classSlots = schedule[classId] || {};
    for (const slotKey of Object.keys(classSlots)) {
      const cell = classSlots[slotKey];
      if (!cell?.teacherId) continue;
      const entry = map.get(cell.teacherId);
      if (entry) entry.scheduledJp += 1;
    }
  }

  return map;
}

function poolKey(pool: string[]): string {
  return [...pool].map((r) => r.trim().toLowerCase()).sort().join('||');
}

export function analyzeFeasibility(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[]
): FeasibilityIssue[] {
  const issues: FeasibilityIssue[] = [];
  const totalWeeklySlots = getWeeklyCapacity(school);

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classrooms.map((c) => [c.id, c]));

  if (school.activeDays.length === 0 || totalWeeklySlots === 0) {
    issues.push({
      id: 'no_slots',
      severity: 'error',
      category: 'class_capacity',
      title: 'Slot jam pelajaran belum diatur',
      detail: 'Tambahkan minimal 1 hari aktif dan 1 jam pelajaran (tipe Pelajaran) pada menu Waktu & Istirahat.',
    });
    return issues;
  }

  // 1. Missing teacher assignments
  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    if (!a.teacherId || !teacherById.has(a.teacherId)) {
      issues.push({
        id: `missing_teacher_${a.id}`,
        severity: 'error',
        category: 'missing_teacher',
        title: `Guru pengampu belum ditetapkan`,
        detail: `${subj?.name || 'Mapel'} di kelas ${cls?.name || 'Kelas'} (${a.jpPerWeek} JP) belum memiliki guru pengampu yang valid.`,
        classId: a.classId,
        subjectId: a.subjectId,
      });
    } else {
      const t = teacherById.get(a.teacherId)!;
      if (t.subjectIds.length > 0 && !t.subjectIds.includes(a.subjectId)) {
        issues.push({
          id: `mismatch_${a.id}`,
          severity: 'warning',
          category: 'subject_mismatch',
          title: `Mapel di luar daftar ampu guru`,
          detail: `${t.name} ditugaskan mengajar ${subj?.name || 'Mapel'} di ${cls?.name || 'Kelas'}, namun mapel ini belum dicentang pada profil guru tersebut.`,
          teacherId: t.id,
          classId: a.classId,
          subjectId: a.subjectId,
        });
      }
    }
  }

  // 2. Teacher overload & availability
  const loadMap = getTeacherLoadMap(school, teachers, assignments, {});
  for (const t of teachers) {
    const load = loadMap.get(t.id);
    if (!load) continue;
    if (load.assignedJp > load.maxJp) {
      issues.push({
        id: `overload_${t.id}`,
        severity: 'error',
        category: 'teacher_overload',
        title: `Beban ${t.name} melebihi batas maksimal`,
        detail: `Total alokasi ${load.assignedJp} JP dari ${load.subjectIds.length} mapel melebihi batas maksimal ${load.maxJp} JP/minggu.`,
        teacherId: t.id,
      });
    }
    if (load.assignedJp > load.availableSlotsCount) {
      issues.push({
        id: `avail_${t.id}`,
        severity: 'error',
        category: 'teacher_availability',
        title: `Ketersediaan waktu ${t.name} tidak mencukupi`,
        detail: `Membutuhkan ${load.assignedJp} JP, tetapi slot tersedia guru hanya ${load.availableSlotsCount} JP karena pembatasan jam tidak tersedia.`,
        teacherId: t.id,
      });
    }
  }

  // 3. Classroom capacity
  const classJp = new Map<string, number>();
  for (const a of assignments) {
    classJp.set(a.classId, (classJp.get(a.classId) || 0) + a.jpPerWeek);
  }
  for (const cls of classrooms) {
    const total = classJp.get(cls.id) || 0;
    if (total > totalWeeklySlots) {
      issues.push({
        id: `class_cap_${cls.id}`,
        severity: 'error',
        category: 'class_capacity',
        title: `Alokasi JP kelas ${cls.name} melebihi kapasitas`,
        detail: `Total alokasi ${total} JP melebihi kapasitas jadwal mingguan (${totalWeeklySlots} slot pelajaran).`,
        classId: cls.id,
      });
    }
  }

  // 4. Shared room & room-pool capacity
  const poolStats = new Map<string, { display: string; count: number; totalJp: number }>();
  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    const pk = poolKey(pool);
    const cur = poolStats.get(pk) || { display: pool.join(', '), count: pool.length, totalJp: 0 };
    cur.totalJp += a.jpPerWeek;
    poolStats.set(pk, cur);
  }
  for (const [pk, st] of poolStats.entries()) {
    const cap = st.count * totalWeeklySlots;
    if (st.totalJp > cap) {
      const fitsTwoWeeks = st.totalJp <= cap * 2;
      issues.push({
        id: `room_cap_${pk}`,
        severity: fitsTwoWeeks ? 'warning' : 'error',
        category: 'room_capacity',
        title: fitsTwoWeeks
          ? `Ruang "${st.display}" akan memakai mode 2 minggu bergantian`
          : `Kapasitas ruang "${st.display}" sangat terbatas`,
        detail: fitsTwoWeeks
          ? `Total pemakaian ${st.totalJp} JP/minggu melebihi kapasitas 1 minggu (${cap} slot). Penyusunan otomatis akan membuat jadwal Minggu 1 & Minggu 2 secara bergantian dengan ruang kelas reguler agar tidak bentrok.`
          : `Total pemakaian ${st.totalJp} JP/minggu melebihi kapasitas 2 minggu (${cap * 2} slot). Sistem tetap dapat merotasi dengan ruang kelas reguler, tetapi sebaiknya pertimbangkan menambah ruang.`,
      });
    }
  }

  return issues;
}

export function detectConflicts(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  schedule: ScheduleGrid
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const activeDaySet = new Set<string>(school.activeDays);
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classrooms.map((c) => [c.id, c]));
  const assignmentById = new Map(assignments.map((a) => [a.id, a]));

  const validLessonKeys = new Set<string>();
  const slotInfoByKey = new Map<string, TimeSlot>();
  for (const d of school.activeDays) {
    for (const s of getSlotsForDay(school, d)) {
      const sk = makeSlotKey(d, s.id);
      slotInfoByKey.set(sk, s);
      if (s.type === 'lesson') validLessonKeys.add(sk);
    }
  }

  const teacherOccupancy = new Map<string, Array<{ classId: string; subjectId: string }>>();
  const roomOccupancy = new Map<string, Array<{ classId: string; subjectId: string; teacherId: string }>>();
  const scheduledCountByAssignment = new Map<string, number>();
  const scheduledCountByTeacher = new Map<string, number>();

  for (const classId of Object.keys(schedule)) {
    const classSlots = schedule[classId] || {};
    const cls = classById.get(classId);
    for (const slotKey of Object.keys(classSlots)) {
      const cell = classSlots[slotKey];
      if (!cell) continue;
      const { day, slotId } = parseSlotKey(slotKey);
      const slotInfo = slotInfoByKey.get(slotKey);
      const subj = subjectById.get(cell.subjectId);
      const asg = assignmentById.get(cell.assignmentId);

      // Non-teaching / inactive slot check (per-day aware!)
      if (!activeDaySet.has(day) || !validLessonKeys.has(slotKey)) {
        conflicts.push({
          id: `non_teach_${classId}_${slotKey}`,
          severity: 'error',
          type: 'non_teaching_slot',
          message: `Jadwal ${cls?.name || classId} berada pada slot non-pelajaran/tidak aktif (${day}, ${slotInfo?.label || slotId}).`,
          day,
          slotId,
          classIds: [classId],
          teacherId: cell.teacherId,
          subjectId: cell.subjectId,
        });
      }

      // Count by assignment & teacher
      scheduledCountByAssignment.set(
        cell.assignmentId,
        (scheduledCountByAssignment.get(cell.assignmentId) || 0) + 1
      );
      if (cell.teacherId) {
        scheduledCountByTeacher.set(
          cell.teacherId,
          (scheduledCountByTeacher.get(cell.teacherId) || 0) + 1
        );

        const t = teacherById.get(cell.teacherId);
        if (t && t.unavailableSlots.includes(slotKey)) {
          conflicts.push({
            id: `unavail_${cell.teacherId}_${classId}_${slotKey}`,
            severity: 'error',
            type: 'teacher_unavailable',
            message: `${t.name} dijadwalkan pada waktu tidak tersedia (${day}, ${slotInfo?.label || slotId}) di kelas ${cls?.name || classId}.`,
            day,
            slotId,
            classIds: [classId],
            teacherId: t.id,
            subjectId: cell.subjectId,
          });
        }

        const tk = `${slotKey}__${cell.teacherId}`;
        if (!teacherOccupancy.has(tk)) teacherOccupancy.set(tk, []);
        teacherOccupancy.get(tk)!.push({ classId, subjectId: cell.subjectId });
      }

      const roomName = (cell.roomName || cls?.roomName || '').trim();
      if (roomName) {
        // Check room pool mismatch (special room rules), allowing valid homeroom rotation fallback in 2-week mode
        const allowedPool = resolveRoomPool(asg, cls, subj);
        const allowedLower = allowedPool.map((r) => r.trim().toLowerCase());
        const isValidFallback = Boolean(
          cell.isRotatedFallback && cls && roomName.toLowerCase() === cls.roomName.trim().toLowerCase()
        );
        if (allowedPool.length > 0 && !allowedLower.includes(roomName.toLowerCase()) && !isValidFallback) {
          conflicts.push({
            id: `room_mismatch_${classId}_${slotKey}`,
            severity: 'error',
            type: 'room_mismatch',
            message: `Ruang Tidak Sesuai: ${subj?.name || cell.subjectId} (${cls?.name || classId}, ${day} ${slotInfo?.label || slotId}) seharusnya di ${allowedPool.join(' / ')}, bukan "${roomName}".`,
            day,
            slotId,
            classIds: [classId],
            subjectId: cell.subjectId,
            roomName,
          });
        }

        const rk = `${slotKey}__${roomName.toLowerCase()}`;
        if (!roomOccupancy.has(rk)) roomOccupancy.set(rk, []);
        roomOccupancy.get(rk)!.push({ classId, subjectId: cell.subjectId, teacherId: cell.teacherId });
      }
    }
  }

  // Teacher clashes
  for (const [key, list] of teacherOccupancy.entries()) {
    if (list.length > 1) {
      const [slotKey, teacherId] = key.split('__');
      const { day, slotId } = parseSlotKey(slotKey);
      const t = teacherById.get(teacherId);
      const slotInfo = slotInfoByKey.get(slotKey);
      const details = list
        .map((x) => `${classById.get(x.classId)?.name || x.classId} (${subjectById.get(x.subjectId)?.code || 'Mapel'})`)
        .join(' & ');
      conflicts.push({
        id: `teacher_clash_${key}`,
        severity: 'error',
        type: 'teacher_clash',
        message: `Bentrok Guru: ${t?.name || teacherId} mengajar bersamaan pada ${day}, ${slotInfo?.label || slotId} di ${details}.`,
        day,
        slotId,
        classIds: list.map((x) => x.classId),
        teacherId,
      });
    }
  }

  // Room clashes (exact same room used by 2+ classes at same slot)
  for (const [key, list] of roomOccupancy.entries()) {
    if (list.length > 1) {
      const [slotKey, roomLower] = key.split('__');
      const { day, slotId } = parseSlotKey(slotKey);
      const slotInfo = slotInfoByKey.get(slotKey);
      const classNames = list.map((x) => classById.get(x.classId)?.name || x.classId).join(' & ');
      const originalRoom =
        schedule[list[0].classId]?.[slotKey]?.roomName ||
        classById.get(list[0].classId)?.roomName ||
        roomLower;
      conflicts.push({
        id: `room_clash_${key}`,
        severity: 'error',
        type: 'room_clash',
        message: `Bentrok Ruang: "${originalRoom}" digunakan bersamaan pada ${day}, ${slotInfo?.label || slotId} oleh ${classNames}.`,
        day,
        slotId,
        classIds: list.map((x) => x.classId),
        roomName: originalRoom,
      });
    }
  }

  // Teacher max JP overload
  for (const t of teachers) {
    const count = scheduledCountByTeacher.get(t.id) || 0;
    const maxJp = getTeacherMaxJp(t, school);
    if (count > maxJp) {
      conflicts.push({
        id: `overload_sched_${t.id}`,
        severity: 'error',
        type: 'teacher_overload',
        message: `Beban Mengajar Berlebih: ${t.name} terjadwal ${count} JP (batas maksimal ${maxJp} JP/minggu).`,
        teacherId: t.id,
      });
    }
  }

  // Assignment JP fulfillment
  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const t = teacherById.get(a.teacherId);
    const count = scheduledCountByAssignment.get(a.id) || 0;
    if (!a.teacherId || !t) {
      conflicts.push({
        id: `missing_t_${a.id}`,
        severity: 'error',
        type: 'missing_teacher',
        message: `${subj?.name || 'Mapel'} kelas ${cls?.name || a.classId} (${a.jpPerWeek} JP) belum memiliki guru pengampu.`,
        classIds: [a.classId],
        subjectId: a.subjectId,
      });
      continue;
    }
    if (count < a.jpPerWeek) {
      conflicts.push({
        id: `under_${a.id}`,
        severity: 'warning',
        type: 'jp_under',
        message: `Alokasi Belum Terpenuhi: ${subj?.name || 'Mapel'} (${cls?.name || a.classId} · ${t.name}) baru terjadwal ${count}/${a.jpPerWeek} JP.`,
        classIds: [a.classId],
        teacherId: a.teacherId,
        subjectId: a.subjectId,
      });
    } else if (count > a.jpPerWeek) {
      conflicts.push({
        id: `over_${a.id}`,
        severity: 'warning',
        type: 'jp_over',
        message: `Alokasi Kelebihan: ${subj?.name || 'Mapel'} (${cls?.name || a.classId} · ${t.name}) terjadwal ${count}/${a.jpPerWeek} JP.`,
        classIds: [a.classId],
        teacherId: a.teacherId,
        subjectId: a.subjectId,
      });
    }
  }

  return conflicts;
}

interface InternalBlock {
  assignment: Assignment;
  classId: string;
  subjectId: string;
  teacherId: string;
  roomPool: string[];
  poolSignature: string;
  size: number;
}

function splitIntoBlocks(jp: number): number[] {
  const blocks: number[] = [];
  let rem = jp;
  while (rem >= 3) {
    blocks.push(2);
    rem -= 2;
  }
  if (rem === 2) blocks.push(2);
  else if (rem === 1) blocks.push(1);
  return blocks;
}

function cloneGrid(grid: ScheduleGrid): ScheduleGrid {
  const next: ScheduleGrid = {};
  for (const cid of Object.keys(grid)) {
    next[cid] = { ...grid[cid] };
  }
  return next;
}

function shuffleWithSeed<T>(arr: T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function createRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Checks whether an assignment can be placed into a slot with zero hard conflicts.
 * Accepts either a single room string or a room pool array (e.g., ["PID 1", "PID 2", "PID 3"]).
 * Returns the first conflict-free room in `assignedRoom`.
 */
export function canPlaceSingle(
  grid: ScheduleGrid,
  teachers: Map<string, Teacher>,
  classId: string,
  teacherId: string,
  roomOrPool: string | string[],
  slotKey: string,
  teacherMaxMap: Map<string, number>,
  ignoreClassSlot?: { classId: string; slotKey: string }
): { ok: boolean; assignedRoom?: string; reason?: string } {
  const t = teachers.get(teacherId);
  if (!t) return { ok: false, reason: 'Guru pengampu tidak ditemukan' };
  if (t.unavailableSlots.includes(slotKey)) {
    return { ok: false, reason: `${t.name} tidak tersedia pada waktu ini` };
  }

  const pool = Array.isArray(roomOrPool) ? roomOrPool : parseRoomPool(roomOrPool);
  const effectivePool = pool.length > 0 ? pool : ['Ruang Kelas'];

  const existingInClass = grid[classId]?.[slotKey];
  if (
    existingInClass &&
    !(ignoreClassSlot && ignoreClassSlot.classId === classId && ignoreClassSlot.slotKey === slotKey)
  ) {
    return { ok: false, reason: 'Kelas sudah memiliki jadwal di jam ini' };
  }

  const busyRoomsLower = new Set<string>();
  let teacherCurrentJp = 0;

  for (const cid of Object.keys(grid)) {
    const cSlots = grid[cid] || {};
    for (const sk of Object.keys(cSlots)) {
      if (ignoreClassSlot && ignoreClassSlot.classId === cid && ignoreClassSlot.slotKey === sk) {
        continue;
      }
      const c = cSlots[sk];
      if (!c) continue;
      if (c.teacherId === teacherId) {
        teacherCurrentJp += 1;
        if (sk === slotKey) {
          return { ok: false, reason: `${t.name} sudah mengajar di kelas lain pada jam ini` };
        }
      }
      if (sk === slotKey && c.roomName) {
        busyRoomsLower.add(c.roomName.trim().toLowerCase());
      }
    }
  }

  const maxJp = teacherMaxMap.get(teacherId) ?? 60;
  if (teacherCurrentJp >= maxJp) {
    return { ok: false, reason: `Beban mengajar ${t.name} sudah mencapai batas maksimal (${maxJp} JP)` };
  }

  const freeRoom = effectivePool.find((r) => !busyRoomsLower.has(r.trim().toLowerCase()));
  if (!freeRoom) {
    return {
      ok: false,
      reason:
        effectivePool.length > 1
          ? `Seluruh ruang (${effectivePool.join(', ')}) sedang terpakai pada jam ini`
          : `Ruang "${effectivePool[0]}" sedang digunakan kelas lain`,
    };
  }

  return { ok: true, assignedRoom: freeRoom };
}

/**
 * Multi-restart MRV Constraint Solver + Room-Pool Allocation + Guided Swap Repair.
 * STRICT GUARANTEE: Never inserts a conflicting teacher, class, or room slot!
 */
export function generateSchedule(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  preserveLockedFrom?: ScheduleGrid
): GenerationResult {
  const feasibilityIssues = analyzeFeasibility(school, teachers, subjects, classrooms, assignments);
  const days = school.activeDays;

  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classrooms.map((c) => [c.id, c]));
  const assignmentById = new Map(assignments.map((a) => [a.id, a]));
  const teacherMaxMap = new Map(teachers.map((t) => [t.id, getTeacherMaxJp(t, school)]));

  const totalRequiredJp = assignments.reduce((acc, a) => acc + a.jpPerWeek, 0);

  // Build per-day lesson lists & break-between markers
  const lessonSlotsByDay = new Map<DayName, TimeSlot[]>();
  const breakBetweenByDay = new Map<DayName, Set<string>>();
  const slotKeyList: Array<{ day: DayName; slotId: string; orderIdx: number; key: string }> = [];

  for (const d of days) {
    const ordered = getSlotsForDay(school, d);
    const brkSet = new Set<string>();
    for (let i = 1; i < ordered.length; i++) {
      if (ordered[i].type === 'lesson' && ordered[i - 1].type !== 'lesson') {
        brkSet.add(ordered[i].id);
      }
    }
    breakBetweenByDay.set(d, brkSet);
    const lessons = ordered.filter((s) => s.type === 'lesson');
    lessonSlotsByDay.set(d, lessons);
    lessons.forEach((s, idx) => {
      slotKeyList.push({
        day: d,
        slotId: s.id,
        orderIdx: idx,
        key: makeSlotKey(d, s.id),
      });
    });
  }

  if (days.length === 0 || slotKeyList.length === 0 || assignments.length === 0) {
    return {
      grid: preserveLockedFrom ? cloneGrid(preserveLockedFrom) : {},
      placedJp: 0,
      totalRequiredJp,
      unplaced: [],
      feasibilityIssues,
      conflicts: [],
      success: false,
      attemptsUsed: 0,
    };
  }

  // Build locked seed grid (respecting strictly valid locked cells only)
  const baseGrid: ScheduleGrid = {};
  const lockedCountByAssignment = new Map<string, number>();
  for (const cls of classrooms) {
    baseGrid[cls.id] = {};
  }
  if (preserveLockedFrom) {
    for (const cls of classrooms) {
      const cells = preserveLockedFrom[cls.id] || {};
      for (const sk of Object.keys(cells)) {
        const c = cells[sk];
        if (!c?.locked) continue;
        const asg = assignmentById.get(c.assignmentId);
        if (!asg) continue;
        const subj = subjectById.get(asg.subjectId);
        const allowedPool = resolveRoomPool(asg, cls, subj);
        const targetRoom = allowedPool.some((r) => r.toLowerCase() === c.roomName.trim().toLowerCase())
          ? c.roomName
          : allowedPool;
        const check = canPlaceSingle(baseGrid, teacherById, cls.id, c.teacherId, targetRoom, sk, teacherMaxMap);
        if (check.ok && check.assignedRoom) {
          baseGrid[cls.id][sk] = { ...c, roomName: check.assignedRoom, locked: true };
          lockedCountByAssignment.set(asg.id, (lockedCountByAssignment.get(asg.id) || 0) + 1);
        }
      }
    }
  }

  // Compute scarcity scores for ordering
  const loadMap = getTeacherLoadMap(school, teachers, assignments, {});
  const poolDemand = new Map<string, { demand: number; size: number }>();
  const classDemand = new Map<string, number>();
  const poolByAssignmentId = new Map<string, string[]>();

  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    poolByAssignmentId.set(a.id, pool);
    const pk = poolKey(pool);
    const cur = poolDemand.get(pk) || { demand: 0, size: pool.length };
    cur.demand += a.jpPerWeek;
    poolDemand.set(pk, cur);
    classDemand.set(a.classId, (classDemand.get(a.classId) || 0) + a.jpPerWeek);
  }

  // Compute expected max non-pool usage per slot for tight pools (e.g., PID 1/2/3 at 120/120 JP!)
  const poolMaxPerSlot = new Map<string, number>();
  for (const [pk, info] of poolDemand.entries()) {
    poolMaxPerSlot.set(pk, info.size);
  }

  const validAssignments = assignments.filter((a) => a.teacherId && teacherById.has(a.teacherId) && classById.has(a.classId));
  const missingAssignments = assignments.filter((a) => !a.teacherId || !teacherById.has(a.teacherId));

  let bestGrid: ScheduleGrid = cloneGrid(baseGrid);
  let bestPlacedCount = -1;
  let bestUnplacedBlocks: InternalBlock[] = [];
  let attemptsUsed = 0;

  const MAX_RESTARTS = 40;
  const totalWeeklySlots = slotKeyList.length;

  for (let attempt = 1; attempt <= MAX_RESTARTS; attempt++) {
    attemptsUsed = attempt;
    const rng = createRng(1009 + attempt * 7919);
    const grid = cloneGrid(baseGrid);

    const teacherBusy = new Map<string, Set<string>>();
    const roomBusy = new Map<string, Set<string>>();
    const teacherJpCount = new Map<string, number>();
    const teacherDayCount = new Map<string, Map<DayName, number>>();
    const classSubjDayCount = new Map<string, Map<string, number>>();
    const slotPoolUsage = new Map<string, Map<string, number>>(); // slotKey -> poolSig -> count
    const slotTotalBusy = new Map<string, number>();

    const getAssignmentPool = (assignmentId: string, fallbackRoom: string): string[] =>
      poolByAssignmentId.get(assignmentId) || [fallbackRoom];

    const markCell = (classId: string, sk: string, day: DayName, cell: ScheduleCell) => {
      grid[classId][sk] = cell;
      if (!teacherBusy.has(sk)) teacherBusy.set(sk, new Set());
      teacherBusy.get(sk)!.add(cell.teacherId);
      const rLow = cell.roomName.trim().toLowerCase();
      if (rLow) {
        if (!roomBusy.has(sk)) roomBusy.set(sk, new Set());
        roomBusy.get(sk)!.add(rLow);
      }
      teacherJpCount.set(cell.teacherId, (teacherJpCount.get(cell.teacherId) || 0) + 1);
      if (!teacherDayCount.has(cell.teacherId)) teacherDayCount.set(cell.teacherId, new Map());
      const tdc = teacherDayCount.get(cell.teacherId)!;
      tdc.set(day, (tdc.get(day) || 0) + 1);

      const cdk = `${classId}|${day}`;
      if (!classSubjDayCount.has(cdk)) classSubjDayCount.set(cdk, new Map());
      const csd = classSubjDayCount.get(cdk)!;
      csd.set(cell.subjectId, (csd.get(cell.subjectId) || 0) + 1);

      const pk = poolKey(getAssignmentPool(cell.assignmentId, cell.roomName));
      if (!slotPoolUsage.has(sk)) slotPoolUsage.set(sk, new Map());
      const spu = slotPoolUsage.get(sk)!;
      spu.set(pk, (spu.get(pk) || 0) + 1);
      slotTotalBusy.set(sk, (slotTotalBusy.get(sk) || 0) + 1);
    };

    const unmarkCell = (classId: string, sk: string, day: DayName) => {
      const cell = grid[classId][sk];
      if (!cell) return;
      delete grid[classId][sk];
      teacherBusy.get(sk)?.delete(cell.teacherId);
      const rLow = cell.roomName.trim().toLowerCase();
      if (rLow) roomBusy.get(sk)?.delete(rLow);
      teacherJpCount.set(cell.teacherId, Math.max(0, (teacherJpCount.get(cell.teacherId) || 1) - 1));
      const tdc = teacherDayCount.get(cell.teacherId);
      if (tdc) tdc.set(day, Math.max(0, (tdc.get(day) || 1) - 1));
      const csd = classSubjDayCount.get(`${classId}|${day}`);
      if (csd) csd.set(cell.subjectId, Math.max(0, (csd.get(cell.subjectId) || 1) - 1));

      const pk = poolKey(getAssignmentPool(cell.assignmentId, cell.roomName));
      const spu = slotPoolUsage.get(sk);
      if (spu) spu.set(pk, Math.max(0, (spu.get(pk) || 1) - 1));
      slotTotalBusy.set(sk, Math.max(0, (slotTotalBusy.get(sk) || 1) - 1));
    };

    // Seed with locked cells
    for (const cid of Object.keys(grid)) {
      const slots = grid[cid];
      for (const sk of Object.keys(slots)) {
        const { day } = parseSlotKey(sk);
        markCell(cid, sk, day, slots[sk]);
      }
    }

    const pickFreeRoom = (pool: string[], sk: string, preferRoom?: string): string | null => {
      const busy = roomBusy.get(sk);
      if (preferRoom && pool.some((r) => r.toLowerCase() === preferRoom.toLowerCase()) && !busy?.has(preferRoom.toLowerCase())) {
        return preferRoom;
      }
      // Pick the free room with the lowest usage in the pool (balanced distribution across PID 1/2/3!)
      for (const r of pool) {
        if (!busy?.has(r.trim().toLowerCase())) return r;
      }
      return null;
    };

    const canFitSingleFast = (
      classId: string,
      teacherId: string,
      roomPool: string[],
      sk: string,
      preferRoom?: string,
      allowOverMaxCheck = false
    ): string | null => {
      const t = teacherById.get(teacherId);
      if (!t) return null;
      if (t.unavailableSlots.includes(sk)) return null;
      if (grid[classId][sk]) return null;
      if (teacherBusy.get(sk)?.has(teacherId)) return null;
      if (!allowOverMaxCheck && (teacherJpCount.get(teacherId) || 0) >= (teacherMaxMap.get(teacherId) ?? 60)) {
        return null;
      }
      return pickFreeRoom(roomPool, sk, preferRoom);
    };

    // Build blocks (first 16 restarts favor 2-JP blocks; later restarts split to 1-JP for guaranteed maximum packing!)
    const blocks: InternalBlock[] = [];
    for (const a of validAssignments) {
      const lockedCnt = lockedCountByAssignment.get(a.id) || 0;
      const rem = Math.max(0, a.jpPerWeek - lockedCnt);
      if (rem === 0) continue;
      const pool = poolByAssignmentId.get(a.id)!;
      const pk = poolKey(pool);
      const sizes = attempt > 16 ? Array(rem).fill(1) : splitIntoBlocks(rem);
      for (const sz of sizes) {
        blocks.push({
          assignment: a,
          classId: a.classId,
          subjectId: a.subjectId,
          teacherId: a.teacherId,
          roomPool: pool,
          poolSignature: pk,
          size: sz,
        });
      }
    }

    // MRV sort: prioritize tight room pools (e.g., PID 1/2/3 when 100% utilized!) + scarce teachers + larger blocks
    blocks.sort((b1, b2) => {
      const l1 = loadMap.get(b1.teacherId);
      const l2 = loadMap.get(b2.teacherId);
      const scar1 = l1 ? l1.assignedJp / Math.max(1, l1.availableSlotsCount) : 0;
      const scar2 = l2 ? l2.assignedJp / Math.max(1, l2.availableSlotsCount) : 0;
      const p1 = poolDemand.get(b1.poolSignature);
      const p2 = poolDemand.get(b2.poolSignature);
      const pr1 = p1 ? p1.demand / Math.max(1, p1.size * totalWeeklySlots) : 0;
      const pr2 = p2 ? p2.demand / Math.max(1, p2.size * totalWeeklySlots) : 0;
      const s1 = pr1 * 5.0 + scar1 * 4.0 + b1.size * 0.7 + (rng() - 0.5) * 0.4;
      const s2 = pr2 * 5.0 + scar2 * 4.0 + b2.size * 0.7 + (rng() - 0.5) * 0.4;
      return s2 - s1;
    });

    const scoreSinglePlacement = (
      classId: string,
      subjectId: string,
      teacherId: string,
      poolSig: string,
      sk: string,
      day: DayName,
      orderIdx: number
    ): number => {
      const subjDayCnt = classSubjDayCount.get(`${classId}|${day}`)?.get(subjectId) || 0;
      const tDayCnt = teacherDayCount.get(teacherId)?.get(day) || 0;
      const poolUsage = slotPoolUsage.get(sk)?.get(poolSig) || 0;
      const pInfo = poolDemand.get(poolSig);
      const poolRatio = pInfo ? poolUsage / Math.max(1, pInfo.size) : 0;
      const nonPoolUsage = (slotTotalBusy.get(sk) || 0) - poolUsage;
      return subjDayCnt * 22 + tDayCnt * 3 + poolRatio * 10 + nonPoolUsage * 1.2 + orderIdx * 0.1 + rng() * 0.9;
    };

    const unplacedUnits: InternalBlock[] = [];

    for (const blk of blocks) {
      if (blk.size === 2 && (teacherJpCount.get(blk.teacherId) || 0) + 2 <= (teacherMaxMap.get(blk.teacherId) ?? 60)) {
        let bestPair: { day: DayName; sk1: string; sk2: string; r1: string; r2: string; score: number } | null = null;
        for (const day of days) {
          const dayLessons = lessonSlotsByDay.get(day) || [];
          const dayBreaks = breakBetweenByDay.get(day);
          for (let i = 0; i < dayLessons.length - 1; i++) {
            const s1 = dayLessons[i];
            const s2 = dayLessons[i + 1];
            const sk1 = makeSlotKey(day, s1.id);
            const sk2 = makeSlotKey(day, s2.id);
            const r1 = canFitSingleFast(blk.classId, blk.teacherId, blk.roomPool, sk1, undefined, true);
            if (!r1) continue;
            const r2 = canFitSingleFast(blk.classId, blk.teacherId, blk.roomPool, sk2, r1, true);
            if (!r2) continue;
            const sameRoomBonus = r1.toLowerCase() === r2.toLowerCase() ? 0 : 1.5;
            const brkPenalty = dayBreaks?.has(s2.id) ? 6 : 0;
            const sc =
              scoreSinglePlacement(blk.classId, blk.subjectId, blk.teacherId, blk.poolSignature, sk1, day, i) +
              sameRoomBonus +
              brkPenalty;
            if (!bestPair || sc < bestPair.score) {
              bestPair = { day, sk1, sk2, r1, r2, score: sc };
            }
          }
        }
        if (bestPair) {
          markCell(blk.classId, bestPair.sk1, bestPair.day, {
            assignmentId: blk.assignment.id,
            subjectId: blk.subjectId,
            teacherId: blk.teacherId,
            roomName: bestPair.r1,
          });
          markCell(blk.classId, bestPair.sk2, bestPair.day, {
            assignmentId: blk.assignment.id,
            subjectId: blk.subjectId,
            teacherId: blk.teacherId,
            roomName: bestPair.r2,
          });
          continue;
        } else {
          unplacedUnits.push({ ...blk, size: 1 }, { ...blk, size: 1 });
          continue;
        }
      }

      for (let u = 0; u < blk.size; u++) {
        let bestSlot: { day: DayName; sk: string; room: string; score: number } | null = null;
        for (const s of slotKeyList) {
          const room = canFitSingleFast(blk.classId, blk.teacherId, blk.roomPool, s.key);
          if (!room) continue;
          const sc = scoreSinglePlacement(blk.classId, blk.subjectId, blk.teacherId, blk.poolSignature, s.key, s.day, s.orderIdx);
          if (!bestSlot || sc < bestSlot.score) {
            bestSlot = { day: s.day, sk: s.key, room, score: sc };
          }
        }
        if (bestSlot) {
          markCell(blk.classId, bestSlot.sk, bestSlot.day, {
            assignmentId: blk.assignment.id,
            subjectId: blk.subjectId,
            teacherId: blk.teacherId,
            roomName: bestSlot.room,
          });
        } else {
          unplacedUnits.push({ ...blk, size: 1 });
        }
      }
    }

    // Guided Repair Phase (supports dynamic room-pool re-picking & ejection swaps!)
    const stillUnplaced: InternalBlock[] = [];
    for (const unit of unplacedUnits) {
      let placed = false;

      // 1) Try direct open slot
      for (const s of shuffleWithSeed(slotKeyList, rng)) {
        const room = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, s.key);
        if (room) {
          markCell(unit.classId, s.key, s.day, {
            assignmentId: unit.assignment.id,
            subjectId: unit.subjectId,
            teacherId: unit.teacherId,
            roomName: room,
          });
          placed = true;
          break;
        }
      }
      if (placed) continue;

      if ((teacherJpCount.get(unit.teacherId) || 0) >= (teacherMaxMap.get(unit.teacherId) ?? 60)) {
        stillUnplaced.push(unit);
        continue;
      }

      const classOpenSlots = shuffleWithSeed(slotKeyList.filter((s) => !grid[unit.classId][s.key]), rng);
      const classFilledSlots = shuffleWithSeed(
        slotKeyList.filter((s) => {
          const c = grid[unit.classId][s.key];
          return c && !c.locked;
        }),
        rng
      );

      // 2) Try swapping out one non-locked cell in the SAME class to another open slot
      for (const candTarget of classFilledSlots) {
        const victim = grid[unit.classId][candTarget.key];
        if (!victim) continue;
        const victimPool = getAssignmentPool(victim.assignmentId, victim.roomName);
        unmarkCell(unit.classId, candTarget.key, candTarget.day);
        const unitRoom = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, candTarget.key);
        if (unitRoom) {
          for (const altSlot of classOpenSlots) {
            const victimRoom = canFitSingleFast(unit.classId, victim.teacherId, victimPool, altSlot.key);
            if (victimRoom) {
              markCell(unit.classId, altSlot.key, altSlot.day, { ...victim, roomName: victimRoom });
              markCell(unit.classId, candTarget.key, candTarget.day, {
                assignmentId: unit.assignment.id,
                subjectId: unit.subjectId,
                teacherId: unit.teacherId,
                roomName: unitRoom,
              });
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
        markCell(unit.classId, candTarget.key, candTarget.day, victim);
      }
      if (placed) continue;

      // 3) Try moving ONE conflicting teacher or room blocker in another class on an open slot of unit.classId
      const unitPoolLower = new Set(unit.roomPool.map((r) => r.trim().toLowerCase()));
      for (const openSlot of classOpenSlots) {
        const t = teacherById.get(unit.teacherId);
        if (!t || t.unavailableSlots.includes(openSlot.key)) continue;

        const candidates: Array<{ cid: string; cell: ScheduleCell }> = [];
        for (const cid of Object.keys(grid)) {
          if (cid === unit.classId) continue;
          const c = grid[cid][openSlot.key];
          if (!c || c.locked) continue;
          if (c.teacherId === unit.teacherId || unitPoolLower.has(c.roomName.trim().toLowerCase())) {
            candidates.push({ cid, cell: c });
          }
        }

        for (const cand of shuffleWithSeed(candidates, rng)) {
          const candPool = getAssignmentPool(cand.cell.assignmentId, cand.cell.roomName);
          unmarkCell(cand.cid, openSlot.key, openSlot.day);
          const unitRoom = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key);
          if (unitRoom) {
            // Try moving cand to an open slot of cand.cid
            for (const altSlot of shuffleWithSeed(slotKeyList, rng)) {
              if (altSlot.key === openSlot.key) continue;
              const candRoom = canFitSingleFast(cand.cid, cand.cell.teacherId, candPool, altSlot.key);
              if (candRoom) {
                markCell(cand.cid, altSlot.key, altSlot.day, { ...cand.cell, roomName: candRoom });
                markCell(unit.classId, openSlot.key, openSlot.day, {
                  assignmentId: unit.assignment.id,
                  subjectId: unit.subjectId,
                  teacherId: unit.teacherId,
                  roomName: unitRoom,
                });
                placed = true;
                break;
              }
            }
            if (placed) break;
          }
          markCell(cand.cid, openSlot.key, openSlot.day, cand.cell);
        }
        if (placed) break;
      }

      if (!placed) {
        // 4) Two-class balance swap: move a cell from same pool in another class into its open slot, freeing a room!
        // Specifically swap (otherClass, openSlot, inSamePool) <-> (otherClass, someSlot, NOT inSamePool)
        for (const openSlot of classOpenSlots) {
          const t = teacherById.get(unit.teacherId);
          if (!t || t.unavailableSlots.includes(openSlot.key)) continue;
          if (teacherBusy.get(openSlot.key)?.has(unit.teacherId)) continue;

          for (const otherCid of shuffleWithSeed(Object.keys(grid), rng)) {
            if (otherCid === unit.classId) continue;
            const cA = grid[otherCid][openSlot.key];
            if (!cA || cA.locked) continue;
            if (!unitPoolLower.has(cA.roomName.trim().toLowerCase())) continue;

            for (const sB of shuffleWithSeed(slotKeyList, rng)) {
              if (sB.key === openSlot.key) continue;
              const cB = grid[otherCid][sB.key];
              if (!cB || cB.locked) continue;
              if (unitPoolLower.has(cB.roomName.trim().toLowerCase())) continue;

              const poolA = getAssignmentPool(cA.assignmentId, cA.roomName);
              const poolB = getAssignmentPool(cB.assignmentId, cB.roomName);

              unmarkCell(otherCid, openSlot.key, openSlot.day);
              unmarkCell(otherCid, sB.key, sB.day);

              const rBAtOpen = canFitSingleFast(otherCid, cB.teacherId, poolB, openSlot.key);
              const rAAtB = canFitSingleFast(otherCid, cA.teacherId, poolA, sB.key);
              const unitRoom = rBAtOpen ? canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key) : null;

              if (rBAtOpen && rAAtB) {
                // Temporarily place swapped cells in otherCid to verify unit fits cleanly
                markCell(otherCid, openSlot.key, openSlot.day, { ...cB, roomName: rBAtOpen });
                markCell(otherCid, sB.key, sB.day, { ...cA, roomName: rAAtB });
                const checkUnit = unitRoom
                  ? canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key)
                  : null;
                if (checkUnit) {
                  markCell(unit.classId, openSlot.key, openSlot.day, {
                    assignmentId: unit.assignment.id,
                    subjectId: unit.subjectId,
                    teacherId: unit.teacherId,
                    roomName: checkUnit,
                  });
                  placed = true;
                  break;
                }
                unmarkCell(otherCid, openSlot.key, openSlot.day);
                unmarkCell(otherCid, sB.key, sB.day);
              }

              markCell(otherCid, openSlot.key, openSlot.day, cA);
              markCell(otherCid, sB.key, sB.day, cB);
            }
            if (placed) break;
          }
          if (placed) break;
        }
      }

      if (!placed) {
        stillUnplaced.push(unit);
      }
    }

    let placedCount = 0;
    for (const cid of Object.keys(grid)) {
      placedCount += Object.keys(grid[cid]).length;
    }

    if (placedCount > bestPlacedCount) {
      bestPlacedCount = placedCount;
      bestGrid = grid;
      bestUnplacedBlocks = stillUnplaced;
    }

    const validTotal = validAssignments.reduce((acc, a) => acc + a.jpPerWeek, 0);
    if (placedCount === validTotal) {
      break;
    }
  }

  // Group unplaced blocks into human-readable Indonesian explanations
  const unplacedMap = new Map<string, UnplacedBlock>();
  for (const a of missingAssignments) {
    unplacedMap.set(a.id, {
      assignmentId: a.id,
      classId: a.classId,
      subjectId: a.subjectId,
      teacherId: a.teacherId,
      remainingJp: a.jpPerWeek,
      reason: 'Guru pengampu belum ditetapkan pada menu Kelas & Pengampu.',
    });
  }

  for (const u of bestUnplacedBlocks) {
    const t = teacherById.get(u.teacherId);
    const cls = classById.get(u.classId);
    const existing = unplacedMap.get(u.assignment.id);
    if (existing) {
      existing.remainingJp += u.size;
      continue;
    }
    const maxJp = teacherMaxMap.get(u.teacherId) ?? 60;
    const tLoad = loadMap.get(u.teacherId)?.assignedJp || 0;
    const availCnt = loadMap.get(u.teacherId)?.availableSlotsCount || 0;
    const cLoad = classDemand.get(u.classId) || 0;
    const pInfo = poolDemand.get(u.poolSignature);
    const poolCap = pInfo ? pInfo.size * totalWeeklySlots : totalWeeklySlots;

    let reason = `Tidak ditemukan slot kosong yang bebas bentrok guru & ruang (${u.roomPool.join(', ')}) pada jadwal ${cls?.name || u.classId}.`;
    if (tLoad > maxJp) {
      reason = `Beban mengajar ${t?.name || 'Guru'} (${tLoad} JP) melebihi batas maksimal (${maxJp} JP/minggu).`;
    } else if (tLoad > availCnt) {
      reason = `Ketersediaan waktu ${t?.name || 'Guru'} (${availCnt} slot) lebih sedikit dari total beban mengajar (${tLoad} JP).`;
    } else if (cLoad > totalWeeklySlots) {
      reason = `Total JP kelas ${cls?.name || 'Kelas'} (${cLoad} JP) melebihi kapasitas slot mingguan (${totalWeeklySlots} JP).`;
    } else if (pInfo && pInfo.demand > poolCap) {
      reason = `Kapasitas ruang "${u.roomPool.join(', ')}" tidak mencukupi (${pInfo.demand} JP diminta, maks ${poolCap} slot).`;
    } else if (t) {
      reason = `Ruang ${u.roomPool.join('/')} penuh atau ${t.name} bentrok pada seluruh slot kosong kelas ${cls?.name || 'Kelas'} yang tersisa.`;
    }

    unplacedMap.set(u.assignment.id, {
      assignmentId: u.assignment.id,
      classId: u.classId,
      subjectId: u.subjectId,
      teacherId: u.teacherId,
      remainingJp: u.size,
      reason,
    });
  }

  const unplaced = Array.from(unplacedMap.values());
  const conflicts = detectConflicts(school, teachers, subjects, classrooms, assignments, bestGrid);
  const hasErrors = conflicts.some((c) => c.severity === 'error');

  return {
    grid: bestGrid,
    placedJp: bestPlacedCount < 0 ? 0 : bestPlacedCount,
    totalRequiredJp,
    unplaced,
    feasibilityIssues,
    conflicts,
    success: unplaced.length === 0 && !hasErrors,
    attemptsUsed,
  };
}

function isPriorityAlternatingPool(pool: string[]): boolean {
  return pool.some((r) => /pid[\s-]*mtk|pid\s*[123]|lab\s*ipa|\bpid\b/i.test(r.trim()));
}

/**
 * Generates a single-week schedule when room capacities fit, or automatically builds an
 * alternating 2-week schedule (Minggu 1 & Minggu 2) whenever PID-MTK, PID 1/2/3, Lab IPA,
 * or another special room pool cannot fit all classes in a single week.
 */
export function generateSmartSchedule(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  preserveLockedFrom?: ScheduleGrid,
  forceTwoWeek = false
): GenerationResult {
  const totalWeeklySlots = getWeeklyCapacity(school);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classrooms.map((c) => [c.id, c]));

  // Analyze room pool demand vs single-week capacity
  const poolInfoMap = new Map<string, { pool: string[]; demandJp: number; capacity: number; priority: boolean }>();
  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    if (pool.length === 0) continue;
    const isSpecial =
      Boolean(a.roomOverride?.trim()) ||
      Boolean(subj?.requiresSpecialRoom && subj?.defaultRoomName?.trim());
    if (!isSpecial) continue;

    const pk = poolKey(pool);
    const cur = poolInfoMap.get(pk) || {
      pool,
      demandJp: 0,
      capacity: pool.length * totalWeeklySlots,
      priority: isPriorityAlternatingPool(pool),
    };
    cur.demandJp += a.jpPerWeek;
    poolInfoMap.set(pk, cur);
  }

  const overflowingKeys = new Set<string>();
  for (const [pk, info] of poolInfoMap.entries()) {
    if (info.demandJp > info.capacity) {
      overflowingKeys.add(pk);
    }
  }

  // First try single-week schedule if not forced and no math overflow
  let singleAttempt: GenerationResult | null = null;
  if (!forceTwoWeek && overflowingKeys.size === 0) {
    singleAttempt = generateSchedule(
      school,
      teachers,
      subjects,
      classrooms,
      assignments,
      preserveLockedFrom
    );
    if (singleAttempt.success) {
      return {
        ...singleAttempt,
        isTwoWeekMode: false,
      };
    }

    // Check if any unplaced blocks target priority pools (PID-MTK, PID 1/2/3, Lab IPA) or special rooms
    for (const u of singleAttempt.unplaced) {
      const asg = assignments.find((x) => x.id === u.assignmentId);
      if (!asg) continue;
      const cls = classById.get(asg.classId);
      const subj = subjectById.get(asg.subjectId);
      const pool = resolveRoomPool(asg, cls, subj);
      const pk = poolKey(pool);
      if (poolInfoMap.has(pk)) {
        overflowingKeys.add(pk);
      }
    }

    if (overflowingKeys.size === 0) {
      return {
        ...singleAttempt,
        isTwoWeekMode: false,
      };
    }
  }

  // If forced to 2-week mode and no pool mathematically overflows, include all priority pools (PID-MTK, PID 1/2/3, Lab IPA)
  if (forceTwoWeek && overflowingKeys.size === 0) {
    for (const [pk, info] of poolInfoMap.entries()) {
      if (info.priority) overflowingKeys.add(pk);
    }
    if (overflowingKeys.size === 0) {
      for (const pk of poolInfoMap.keys()) overflowingKeys.add(pk);
    }
  }

  if (overflowingKeys.size === 0) {
    return (
      singleAttempt || {
        ...generateSchedule(school, teachers, subjects, classrooms, assignments, preserveLockedFrom),
        isTwoWeekMode: false,
      }
    );
  }

  // Build base clash-free timetable (teacher + class + non-overflowing rooms) by relaxing overflowing pools to each class's unique homeroom
  const relaxedAssignments: Assignment[] = assignments.map((a) => {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    const pk = poolKey(pool);
    if (overflowingKeys.has(pk) && cls?.roomName) {
      return { ...a, roomOverride: cls.roomName };
    }
    return a;
  });

  // Also relax preserved locked cells if they came from overflowing pools
  let relaxedLocked: ScheduleGrid | undefined;
  if (preserveLockedFrom) {
    relaxedLocked = {};
    for (const cid of Object.keys(preserveLockedFrom)) {
      const cls = classById.get(cid);
      const out: Record<string, ScheduleCell> = {};
      for (const sk of Object.keys(preserveLockedFrom[cid] || {})) {
        const cell = preserveLockedFrom[cid][sk];
        if (!cell?.locked) continue;
        const asg = assignments.find((x) => x.id === cell.assignmentId);
        const subj = subjectById.get(cell.subjectId);
        const pk = poolKey(resolveRoomPool(asg, cls, subj));
        out[sk] = overflowingKeys.has(pk) && cls?.roomName
          ? { ...cell, roomName: cls.roomName }
          : { ...cell };
      }
      relaxedLocked[cid] = out;
    }
  }

  // Note: for base solver, pass subjects with special room cleared for overflowing pools ONLY where assignment has override (already handled by roomOverride = cls.roomName!)
  const baseResult = generateSchedule(
    school,
    teachers,
    subjects,
    classrooms,
    relaxedAssignments,
    relaxedLocked
  );

  // Fairly allocate overflowing special room pools across Minggu 1 & Minggu 2
  const gridWeek1: ScheduleGrid = {};
  const gridWeek2: ScheduleGrid = {};
  for (const cls of classrooms) {
    gridWeek1[cls.id] = {};
    gridWeek2[cls.id] = {};
  }

  // Collect all slotKeys in deterministic order
  const orderedSlotKeys: string[] = [];
  for (const day of school.activeDays) {
    for (const slot of getLessonSlotsForDay(school, day)) {
      orderedSlotKeys.push(makeSlotKey(day, slot.id));
    }
  }

  const assignmentById = new Map(assignments.map((a) => [a.id, a]));
  const w1SpecialCount = new Map<string, number>(); // `${classId}__${pk}`
  const w2SpecialCount = new Map<string, number>();
  const w1PoolRoomUsage = new Map<string, number>(); // `${pk}__${roomLower}`
  const w2PoolRoomUsage = new Map<string, number>();
  const statsByPool = new Map<string, RotationPoolSummary>();
  for (const pk of overflowingKeys) {
    const info = poolInfoMap.get(pk);
    if (!info) continue;
    statsByPool.set(pk, {
      poolDisplay: info.pool.join(', '),
      roomCount: info.pool.length,
      demandJp: info.demandJp,
      singleWeekCapacity: info.capacity,
      week1SpecialJp: 0,
      week1FallbackJp: 0,
      week2SpecialJp: 0,
      week2FallbackJp: 0,
    });
  }

  const classOrder = new Map(classrooms.map((c, idx) => [c.id, idx]));

  orderedSlotKeys.forEach((sk, slotIdx) => {
    const w1UsedRooms = new Set<string>();
    const w2UsedRooms = new Set<string>();
    const competingByPool = new Map<string, Array<{ classId: string; cell: ScheduleCell; cls: Classroom | undefined; pool: string[] }>>();

    // First copy non-overflowing cells identically to both weeks and lock their rooms
    for (const cls of classrooms) {
      const baseCell = baseResult.grid[cls.id]?.[sk];
      if (!baseCell) continue;
      const asg = assignmentById.get(baseCell.assignmentId);
      const subj = subjectById.get(baseCell.subjectId);
      const pool = resolveRoomPool(asg, cls, subj);
      const pk = poolKey(pool);

      if (overflowingKeys.has(pk)) {
        if (!competingByPool.has(pk)) competingByPool.set(pk, []);
        competingByPool.get(pk)!.push({ classId: cls.id, cell: baseCell, cls, pool });
      } else {
        const cleanCell: ScheduleCell = {
          assignmentId: baseCell.assignmentId,
          subjectId: baseCell.subjectId,
          teacherId: baseCell.teacherId,
          roomName: baseCell.roomName || cls.roomName,
          locked: baseCell.locked,
        };
        gridWeek1[cls.id][sk] = { ...cleanCell };
        gridWeek2[cls.id][sk] = { ...cleanCell };
        w1UsedRooms.add(cleanCell.roomName.trim().toLowerCase());
        w2UsedRooms.add(cleanCell.roomName.trim().toLowerCase());
      }
    }

    // Allocate overflowing pools fairly in Minggu 1, then flip priority in Minggu 2
    for (const [pk, items] of competingByPool.entries()) {
      const pool = items[0].pool;
      const poolDisplay = pool.join(', ');
      const st = statsByPool.get(pk);
      const w1Fallbacks = new Set<string>();

      // --- Minggu 1 ---
      const w1Sorted = [...items].sort((a, b) => {
        const ca = w1SpecialCount.get(`${a.classId}__${pk}`) || 0;
        const cb = w1SpecialCount.get(`${b.classId}__${pk}`) || 0;
        if (ca !== cb) return ca - cb;
        const ia = ((classOrder.get(a.classId) || 0) + slotIdx) % Math.max(1, classrooms.length);
        const ib = ((classOrder.get(b.classId) || 0) + slotIdx) % Math.max(1, classrooms.length);
        return ia - ib;
      });

      for (const item of w1Sorted) {
        const availableRooms = pool
          .filter((r) => !w1UsedRooms.has(r.trim().toLowerCase()))
          .sort((ra, rb) => {
            const ua = w1PoolRoomUsage.get(`${pk}__${ra.toLowerCase()}`) || 0;
            const ub = w1PoolRoomUsage.get(`${pk}__${rb.toLowerCase()}`) || 0;
            return ua - ub;
          });

        if (availableRooms.length > 0) {
          const picked = availableRooms[0];
          w1UsedRooms.add(picked.trim().toLowerCase());
          w1PoolRoomUsage.set(`${pk}__${picked.toLowerCase()}`, (w1PoolRoomUsage.get(`${pk}__${picked.toLowerCase()}`) || 0) + 1);
          w1SpecialCount.set(`${item.classId}__${pk}`, (w1SpecialCount.get(`${item.classId}__${pk}`) || 0) + 1);
          gridWeek1[item.classId][sk] = {
            assignmentId: item.cell.assignmentId,
            subjectId: item.cell.subjectId,
            teacherId: item.cell.teacherId,
            roomName: picked,
            locked: item.cell.locked,
          };
          if (st) st.week1SpecialJp += 1;
        } else {
          const fallbackRoom = item.cls?.roomName || pool[0];
          w1Fallbacks.add(item.classId);
          w1UsedRooms.add(fallbackRoom.trim().toLowerCase());
          gridWeek1[item.classId][sk] = {
            assignmentId: item.cell.assignmentId,
            subjectId: item.cell.subjectId,
            teacherId: item.cell.teacherId,
            roomName: fallbackRoom,
            locked: item.cell.locked,
            isRotatedFallback: true,
            rotatedFromPool: poolDisplay,
          };
          if (st) st.week1FallbackJp += 1;
        }
      }

      // --- Minggu 2 (prioritize classes that fell back in Minggu 1!) ---
      const w2Sorted = [...items].sort((a, b) => {
        const fa = w1Fallbacks.has(a.classId) ? 0 : 1;
        const fb = w1Fallbacks.has(b.classId) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        const ca2 = w2SpecialCount.get(`${a.classId}__${pk}`) || 0;
        const cb2 = w2SpecialCount.get(`${b.classId}__${pk}`) || 0;
        if (ca2 !== cb2) return ca2 - cb2;
        const ca1 = w1SpecialCount.get(`${a.classId}__${pk}`) || 0;
        const cb1 = w1SpecialCount.get(`${b.classId}__${pk}`) || 0;
        if (ca1 !== cb1) return ca1 - cb1;
        const ia = ((classOrder.get(a.classId) || 0) + slotIdx + 1) % Math.max(1, classrooms.length);
        const ib = ((classOrder.get(b.classId) || 0) + slotIdx + 1) % Math.max(1, classrooms.length);
        return ia - ib;
      });

      for (const item of w2Sorted) {
        const availableRooms = pool
          .filter((r) => !w2UsedRooms.has(r.trim().toLowerCase()))
          .sort((ra, rb) => {
            const ua = w2PoolRoomUsage.get(`${pk}__${ra.toLowerCase()}`) || 0;
            const ub = w2PoolRoomUsage.get(`${pk}__${rb.toLowerCase()}`) || 0;
            return ua - ub;
          });

        if (availableRooms.length > 0) {
          const picked = availableRooms[0];
          w2UsedRooms.add(picked.trim().toLowerCase());
          w2PoolRoomUsage.set(`${pk}__${picked.toLowerCase()}`, (w2PoolRoomUsage.get(`${pk}__${picked.toLowerCase()}`) || 0) + 1);
          w2SpecialCount.set(`${item.classId}__${pk}`, (w2SpecialCount.get(`${item.classId}__${pk}`) || 0) + 1);
          gridWeek2[item.classId][sk] = {
            assignmentId: item.cell.assignmentId,
            subjectId: item.cell.subjectId,
            teacherId: item.cell.teacherId,
            roomName: picked,
            locked: item.cell.locked,
          };
          if (st) st.week2SpecialJp += 1;
        } else {
          const fallbackRoom = item.cls?.roomName || pool[0];
          w2UsedRooms.add(fallbackRoom.trim().toLowerCase());
          gridWeek2[item.classId][sk] = {
            assignmentId: item.cell.assignmentId,
            subjectId: item.cell.subjectId,
            teacherId: item.cell.teacherId,
            roomName: fallbackRoom,
            locked: item.cell.locked,
            isRotatedFallback: true,
            rotatedFromPool: poolDisplay,
          };
          if (st) st.week2FallbackJp += 1;
        }
      }
    }
  });

  const conflictsW1 = detectConflicts(school, teachers, subjects, classrooms, assignments, gridWeek1);
  const conflictsW2 = detectConflicts(school, teachers, subjects, classrooms, assignments, gridWeek2);
  const errW1 = conflictsW1.some((c) => c.severity === 'error');
  const errW2 = conflictsW2.some((c) => c.severity === 'error');

  const rotatedPools = Array.from(statsByPool.values());
  const reasonParts = rotatedPools
    .filter((r) => r.demandJp > r.singleWeekCapacity || r.week1FallbackJp > 0 || r.week2FallbackJp > 0)
    .map((r) => `${r.poolDisplay} (${r.demandJp} JP vs kapasitas 1 minggu ${r.singleWeekCapacity} slot)`);

  const rotationReason =
    reasonParts.length > 0
      ? `Mode 2 Minggu (Bergantian) aktif karena ruang terbatas: ${reasonParts.join('; ')}.`
      : 'Mode 2 Minggu (Bergantian) diaktifkan secara manual untuk rotasi ruang Lab & PID.';

  return {
    grid: gridWeek1,
    gridWeek2,
    isTwoWeekMode: true,
    rotationReason,
    rotatedPools,
    placedJp: baseResult.placedJp,
    totalRequiredJp: baseResult.totalRequiredJp,
    unplaced: baseResult.unplaced,
    feasibilityIssues: baseResult.feasibilityIssues,
    conflicts: conflictsW1,
    conflictsWeek2: conflictsW2,
    success: baseResult.unplaced.length === 0 && !errW1 && !errW2,
    attemptsUsed: baseResult.attemptsUsed + (singleAttempt?.attemptsUsed || 0),
  };
}

export function hasScheduleWeek2(scheduleWeek2?: ScheduleGrid): boolean {
  if (!scheduleWeek2) return false;
  return Object.values(scheduleWeek2).some((entries) => entries && Object.keys(entries).length > 0);
}
