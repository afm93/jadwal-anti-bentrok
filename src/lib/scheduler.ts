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
  const fallbackRoom = classroom?.roomName?.trim() || (classroom?.name ? `Ruang ${classroom.name}` : 'Ruang Kelas');
  return [fallbackRoom];
}

export function resolveRoomName(
  assignment: Assignment | undefined,
  classroom: Classroom | undefined,
  subject: Subject | undefined
): string {
  const pool = resolveRoomPool(assignment, classroom, subject);
  return pool.join(', ');
}

const TWO_JP_CAPPED_ROOM_RE = /pid[\s-]*mtk|pid\s*[123]|lab\s*ipa|\bpid\b/i;

/**
 * Returns true for room pools whose usage is capped at 2 JP per subject per class:
 * PID-MTK, PID 1, PID 2, PID 3, and Lab IPA.
 */
export function isTwoJpCappedSpecialPool(pool: string[]): boolean {
  return pool.some((r) => TWO_JP_CAPPED_ROOM_RE.test(r.trim()));
}

/**
 * Returns how many JP of an assignment should be scheduled in its special room pool.
 * - For PID-MTK, PID 1, PID 2, PID 3, and Lab IPA: takes 2 JP per subject (or jpPerWeek if < 2).
 * - For other special rooms (e.g., Lab Komputer): takes all JP.
 */
export function getSpecialRoomTargetJp(
  assignment: Assignment,
  classroom: Classroom | undefined,
  subject: Subject | undefined
): number {
  const pool = resolveRoomPool(assignment, classroom, subject);
  const isSpecial =
    Boolean(assignment.roomOverride?.trim()) ||
    Boolean(subject?.requiresSpecialRoom && subject?.defaultRoomName?.trim());
  if (!isSpecial || pool.length === 0) return 0;
  if (isTwoJpCappedSpecialPool(pool)) {
    return Math.min(2, assignment.jpPerWeek);
  }
  return assignment.jpPerWeek;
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
    const specialTarget = getSpecialRoomTargetJp(a, cls, subj);
    if (specialTarget > 0) {
      const pk = poolKey(pool);
      const cur = poolStats.get(pk) || { display: pool.join(', '), count: pool.length, totalJp: 0 };
      cur.totalJp += specialTarget;
      poolStats.set(pk, cur);
    }
    const homeroomJp = a.jpPerWeek - specialTarget;
    if (homeroomJp > 0 && cls?.roomName) {
      const hPool = [cls.roomName];
      const hPk = poolKey(hPool);
      const cur = poolStats.get(hPk) || { display: cls.roomName, count: 1, totalJp: 0 };
      cur.totalJp += homeroomJp;
      poolStats.set(hPk, cur);
    }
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

  // 5. Duplicate homeroom room names (can cause unavoidable room clashes across classes)
  const homeroomGroups = new Map<string, string[]>();
  for (const cls of classrooms) {
    const r = (cls.roomName || '').trim().toLowerCase();
    if (!r) continue;
    if (!homeroomGroups.has(r)) homeroomGroups.set(r, []);
    homeroomGroups.get(r)!.push(cls.name);
  }
  for (const [, names] of homeroomGroups.entries()) {
    if (names.length > 1) {
      const sampleRoom = classrooms.find((c) => c.name === names[0])?.roomName || 'Ruang Kelas';
      issues.push({
        id: `dup_homeroom_${sampleRoom.toLowerCase()}`,
        severity: 'warning',
        category: 'room_capacity',
        title: `Nama ruang kelas "${sampleRoom}" dipakai bersama`,
        detail: `Kelas ${names.join(', ')} memiliki nama ruang kelas reguler yang sama. Gunakan nama ruang unik (misal: Ruang ${names[0]}, Ruang ${names[1]}) agar tidak terjadi bentrok ruang.`,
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
        // Check room pool mismatch (special room rules).
        // For 2-JP capped pools (PID-MTK, PID 1-3, Lab IPA), the remaining JP validly use the class's homeroom.
        const allowedPool = resolveRoomPool(asg, cls, subj);
        const allowedLower = allowedPool.map((r) => r.trim().toLowerCase());
        const isHomeroomMatch = Boolean(cls?.roomName && roomName.toLowerCase() === cls.roomName.trim().toLowerCase());
        const isValidHomeroomPart = Boolean(isTwoJpCappedSpecialPool(allowedPool) && isHomeroomMatch);
        const isValidFallback = Boolean(cell.isRotatedFallback && isHomeroomMatch);
        if (
          allowedPool.length > 0 &&
          !allowedLower.includes(roomName.toLowerCase()) &&
          !isValidHomeroomPart &&
          !isValidFallback
        ) {
          conflicts.push({
            id: `room_mismatch_${classId}_${slotKey}`,
            severity: 'error',
            type: 'room_mismatch',
            message: `Ruang Tidak Sesuai: ${subj?.name || cell.subjectId} (${cls?.name || classId}, ${day} ${slotInfo?.label || slotId}) seharusnya di ${allowedPool.join(' / ')}${isTwoJpCappedSpecialPool(allowedPool) && cls?.roomName ? ` atau ${cls.roomName}` : ''}, bukan "${roomName}".`,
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

const TARGET_3JP_DAYS = new Set<DayName>(['Selasa', 'Rabu', 'Kamis', 'Sabtu']);

interface InternalBlock {
  assignment: Assignment;
  classId: string;
  subjectId: string;
  teacherId: string;
  roomPool: string[];
  homeroomPool?: string[];
  specialJpInBlock?: number; // For 3-JP blocks on capped pools (PID/Lab IPA): 2 JP in special pool, 1 JP in homeroom
  poolSignature: string;
  size: number;
  isSpecialBlock: boolean;
}

/**
 * Splits weekly JP into preferred consecutive meeting blocks:
 * - 1 JP -> [1]
 * - 2 JP -> [2]
 * - 3 JP -> [2, 1]
 * - 4 JP -> [2, 2]
 * - 5 JP -> [2, 2, 1]
 * - 6 JP -> [2, 2, 2]
 */
export function splitIntoBlocks(jp: number): number[] {
  const blocks: number[] = [];
  let rem = Math.max(0, Math.round(jp));
  while (rem >= 2) {
    blocks.push(2);
    rem -= 2;
  }
  if (rem === 1) blocks.push(1);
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

  const validLessonKeySet = new Set(slotKeyList.map((s) => s.key));

  // Build locked seed grid (respecting strictly valid active lesson slots & conflict-free locked cells only)
  const baseGrid: ScheduleGrid = {};
  const lockedCountByAssignment = new Map<string, number>();
  const lockedSpecialCountByAssignment = new Map<string, number>();
  const baseCellPools = new Map<string, string[]>(); // `${classId}|${slotKey}` -> allowed pool
  for (const cls of classrooms) {
    baseGrid[cls.id] = {};
  }
  if (preserveLockedFrom) {
    for (const cls of classrooms) {
      const cells = preserveLockedFrom[cls.id] || {};
      const homeroomClean = (cls.roomName || '').trim().toLowerCase();
      for (const sk of Object.keys(cells)) {
        const c = cells[sk];
        if (!c?.locked) continue;
        // Skip stale locked cells that are no longer valid lesson slots (e.g. after editing time structure)
        if (!validLessonKeySet.has(sk)) continue;
        const asg = assignmentById.get(c.assignmentId);
        if (!asg) continue;
        const subj = subjectById.get(asg.subjectId);
        const specialPool = resolveRoomPool(asg, cls, subj);
        const isSpecialCell = specialPool.some((r) => r.trim().toLowerCase() === (c.roomName || '').trim().toLowerCase());
        const isHomeroomCell =
          isTwoJpCappedSpecialPool(specialPool) &&
          homeroomClean.length > 0 &&
          (c.roomName || '').trim().toLowerCase() === homeroomClean;
        const targetRoom = isSpecialCell || isHomeroomCell ? c.roomName : specialPool;
        const check = canPlaceSingle(baseGrid, teacherById, cls.id, c.teacherId, targetRoom, sk, teacherMaxMap);
        if (check.ok && check.assignedRoom) {
          baseGrid[cls.id][sk] = { ...c, roomName: check.assignedRoom, locked: true };
          baseCellPools.set(`${cls.id}|${sk}`, isHomeroomCell ? [cls.roomName] : specialPool);
          lockedCountByAssignment.set(asg.id, (lockedCountByAssignment.get(asg.id) || 0) + 1);
          if (isSpecialCell && getSpecialRoomTargetJp(asg, cls, subj) > 0) {
            lockedSpecialCountByAssignment.set(asg.id, (lockedSpecialCountByAssignment.get(asg.id) || 0) + 1);
          }
        }
      }
    }
  }

  // Compute scarcity scores for ordering (counting ONLY actual special-room JP against special pools)
  const loadMap = getTeacherLoadMap(school, teachers, assignments, {});
  const poolDemand = new Map<string, { demand: number; size: number }>();
  const classDemand = new Map<string, number>();
  const poolByAssignmentId = new Map<string, string[]>();

  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    poolByAssignmentId.set(a.id, pool);
    const specialTarget = getSpecialRoomTargetJp(a, cls, subj);
    if (specialTarget > 0) {
      const pk = poolKey(pool);
      const cur = poolDemand.get(pk) || { demand: 0, size: pool.length };
      cur.demand += specialTarget;
      poolDemand.set(pk, cur);
    }
    const homeJp = a.jpPerWeek - specialTarget;
    if (homeJp > 0 && cls?.roomName) {
      const hPk = poolKey([cls.roomName]);
      const cur = poolDemand.get(hPk) || { demand: 0, size: 1 };
      cur.demand += homeJp;
      poolDemand.set(hPk, cur);
    }
    classDemand.set(a.classId, (classDemand.get(a.classId) || 0) + a.jpPerWeek);
  }

  const validAssignments = assignments.filter((a) => a.teacherId && teacherById.has(a.teacherId) && classById.has(a.classId));
  const missingAssignments = assignments.filter((a) => !a.teacherId || !teacherById.has(a.teacherId));

  // Determine active odd-length target days among Selasa, Rabu, Kamis, Sabtu (e.g. 5, 7, or 9 JP -> 3 + 2 + 2 + ...)
  const oddTargetDays = days.filter((d) => {
    const cnt = (lessonSlotsByDay.get(d) || []).length;
    return TARGET_3JP_DAYS.has(d) && cnt >= 3 && cnt % 2 === 1;
  });
  const oddTargetDaySet = new Set<DayName>(oddTargetDays);

  let bestGrid: ScheduleGrid = cloneGrid(baseGrid);
  let bestPlacedCount = -1;
  let bestBlockPenalty = Number.MAX_SAFE_INTEGER;
  let bestUnplacedBlocks: InternalBlock[] = [];
  let attemptsUsed = 0;

  const MAX_RESTARTS = 60;
  const BLOCK_PRESERVING_RESTARTS = 36;
  const totalWeeklySlots = slotKeyList.length;

  for (let attempt = 1; attempt <= MAX_RESTARTS; attempt++) {
    attemptsUsed = attempt;
    const rng = createRng(1009 + attempt * 7919);
    const grid = cloneGrid(baseGrid);
    const cellPoolMap = new Map<string, string[]>(baseCellPools);
    let brokenBlocks = 0;

    const teacherBusy = new Map<string, Set<string>>();
    const roomBusy = new Map<string, Set<string>>();
    const teacherJpCount = new Map<string, number>();
    const teacherDayCount = new Map<string, Map<DayName, number>>();
    const classSubjDayCount = new Map<string, Map<string, number>>();
    const classDayHas3Jp = new Set<string>(); // `${classId}|${day}`
    const slotPoolUsage = new Map<string, Map<string, number>>(); // slotKey -> poolSig -> count
    const slotTotalBusy = new Map<string, number>();

    const markCell = (classId: string, sk: string, day: DayName, cell: ScheduleCell, allowedPool?: string[]) => {
      grid[classId][sk] = cell;
      const effectivePool =
        allowedPool || cellPoolMap.get(`${classId}|${sk}`) || poolByAssignmentId.get(cell.assignmentId) || [cell.roomName];
      cellPoolMap.set(`${classId}|${sk}`, effectivePool);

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

      const pk = poolKey(effectivePool);
      if (!slotPoolUsage.has(sk)) slotPoolUsage.set(sk, new Map());
      const spu = slotPoolUsage.get(sk)!;
      spu.set(pk, (spu.get(pk) || 0) + 1);
      slotTotalBusy.set(sk, (slotTotalBusy.get(sk) || 0) + 1);
    };

    const unmarkCell = (classId: string, sk: string, day: DayName): string[] => {
      const cell = grid[classId][sk];
      const existingPool = cellPoolMap.get(`${classId}|${sk}`) || (cell ? poolByAssignmentId.get(cell.assignmentId) : undefined) || ['Ruang Kelas'];
      if (!cell) return existingPool;
      delete grid[classId][sk];
      cellPoolMap.delete(`${classId}|${sk}`);
      teacherBusy.get(sk)?.delete(cell.teacherId);
      const rLow = cell.roomName.trim().toLowerCase();
      if (rLow) roomBusy.get(sk)?.delete(rLow);
      teacherJpCount.set(cell.teacherId, Math.max(0, (teacherJpCount.get(cell.teacherId) || 1) - 1));
      const tdc = teacherDayCount.get(cell.teacherId);
      if (tdc) tdc.set(day, Math.max(0, (tdc.get(day) || 1) - 1));
      const csd = classSubjDayCount.get(`${classId}|${day}`);
      if (csd) csd.set(cell.subjectId, Math.max(0, (csd.get(cell.subjectId) || 1) - 1));

      const pk = poolKey(existingPool);
      const spu = slotPoolUsage.get(sk);
      if (spu) spu.set(pk, Math.max(0, (spu.get(pk) || 1) - 1));
      slotTotalBusy.set(sk, Math.max(0, (slotTotalBusy.get(sk) || 1) - 1));
      return existingPool;
    };

    // Seed with locked cells
    for (const cid of Object.keys(grid)) {
      const slots = grid[cid];
      for (const sk of Object.keys(slots)) {
        const { day } = parseSlotKey(sk);
        markCell(cid, sk, day, slots[sk], baseCellPools.get(`${cid}|${sk}`));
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

    // Build blocks:
    // - On Selasa, Rabu, Kamis, Sabtu (when odd-length, e.g. 5/7/9 JP), promote 1 subject from 3-JP subjects
    //   per target day into a 3-JP block (keeping 2 JP in PID/Lab IPA + 1 JP in homeroom for capped pools).
    // - All other subjects follow: 2 -> [2], 3 -> [2, 1], 4 -> [2, 2], 5 -> [2, 2, 1], 6 -> [2, 2, 2].
    // - For PID-MTK, PID 1-3, and Lab IPA: max 2 JP per subject in special room pool, rest in homeroom.
    // - Attempts 1..36 keep blocks intact; attempts 37..60 allow 1-JP splitting only as last resort.
    const useIntactBlocks = attempt <= BLOCK_PRESERVING_RESTARTS;
    const promoted3JpIds = new Set<string>();
    if (useIntactBlocks && oddTargetDays.length > 0) {
      for (let cIdx = 0; cIdx < classrooms.length; cIdx++) {
        const cls = classrooms[cIdx];
        const candidates3 = validAssignments.filter(
          (a) => a.classId === cls.id && a.jpPerWeek === 3 && (lockedCountByAssignment.get(a.id) || 0) === 0
        );
        // Rotate selection across restarts so different classes spread their 3-JP subjects across rooms/teachers
        const ordered =
          attempt <= 4
            ? candidates3.slice(cIdx % Math.max(1, candidates3.length)).concat(candidates3.slice(0, cIdx % Math.max(1, candidates3.length)))
            : shuffleWithSeed(candidates3, rng);
        const takeCount = Math.min(oddTargetDays.length, ordered.length);
        for (let k = 0; k < takeCount; k++) {
          promoted3JpIds.add(ordered[k].id);
        }
      }
    }

    const blocks: InternalBlock[] = [];
    for (const a of validAssignments) {
      const cls = classById.get(a.classId);
      const subj = subjectById.get(a.subjectId);
      const lockedCnt = lockedCountByAssignment.get(a.id) || 0;
      const lockedSpec = lockedSpecialCountByAssignment.get(a.id) || 0;
      const remTotal = Math.max(0, a.jpPerWeek - lockedCnt);
      if (remTotal === 0) continue;

      const specialPool = poolByAssignmentId.get(a.id)!;
      const homeroomName = cls?.roomName?.trim() || (cls?.name ? `Ruang ${cls.name}` : 'Ruang Kelas');
      const homeroomPool = [homeroomName];
      const specialTarget = getSpecialRoomTargetJp(a, cls, subj);
      const isCapped = isTwoJpCappedSpecialPool(specialPool);
      const remSpecialBudget = Math.max(0, Math.min(remTotal, specialTarget - lockedSpec));

      // Promoted 3-JP block for Selasa/Rabu/Kamis/Sabtu (1 mapel 3 JP + sisanya 2 JP semuanya)
      if (promoted3JpIds.has(a.id) && remTotal === 3) {
        const isSpec = specialTarget > 0;
        const targetPool = isSpec ? specialPool : homeroomPool;
        blocks.push({
          assignment: a,
          classId: a.classId,
          subjectId: a.subjectId,
          teacherId: a.teacherId,
          roomPool: targetPool,
          homeroomPool: isCapped ? homeroomPool : undefined,
          specialJpInBlock: isCapped ? remSpecialBudget : undefined,
          poolSignature: poolKey(targetPool),
          size: 3,
          isSpecialBlock: isSpec,
        });
        continue;
      }

      if (!isCapped) {
        // Non-capped (regular homeroom or Lab Komputer): all blocks share the same pool
        const isSpec = specialTarget > 0;
        const sizes = useIntactBlocks ? splitIntoBlocks(remTotal) : Array(remTotal).fill(1);
        const targetPool = isSpec ? specialPool : homeroomPool;
        const pk = poolKey(targetPool);
        for (const sz of sizes) {
          blocks.push({
            assignment: a,
            classId: a.classId,
            subjectId: a.subjectId,
            teacherId: a.teacherId,
            roomPool: targetPool,
            poolSignature: pk,
            size: sz,
            isSpecialBlock: isSpec,
          });
        }
      } else {
        // Capped pool (PID-MTK, PID 1-3, Lab IPA): split special JP (max 2) and remaining homeroom JP cleanly
        const remHome = Math.max(0, remTotal - remSpecialBudget);
        const specSizes = useIntactBlocks ? splitIntoBlocks(remSpecialBudget) : Array(remSpecialBudget).fill(1);
        const homeSizes = useIntactBlocks ? splitIntoBlocks(remHome) : Array(remHome).fill(1);
        const specPk = poolKey(specialPool);
        const homePk = poolKey(homeroomPool);
        for (const sz of specSizes) {
          blocks.push({
            assignment: a,
            classId: a.classId,
            subjectId: a.subjectId,
            teacherId: a.teacherId,
            roomPool: specialPool,
            poolSignature: specPk,
            size: sz,
            isSpecialBlock: true,
          });
        }
        for (const sz of homeSizes) {
          blocks.push({
            assignment: a,
            classId: a.classId,
            subjectId: a.subjectId,
            teacherId: a.teacherId,
            roomPool: homeroomPool,
            poolSignature: homePk,
            size: sz,
            isSpecialBlock: false,
          });
        }
      }
    }

    // MRV sort: pack 3-JP blocks FIRST (1 per target day), then ALL 2-JP blocks, then 1-JP blocks last.
    blocks.sort((b1, b2) => {
      if (b1.size !== b2.size) return b2.size - b1.size;
      const l1 = loadMap.get(b1.teacherId);
      const l2 = loadMap.get(b2.teacherId);
      const scar1 = l1 ? l1.assignedJp / Math.max(1, l1.availableSlotsCount) : 0;
      const scar2 = l2 ? l2.assignedJp / Math.max(1, l2.availableSlotsCount) : 0;
      const p1 = poolDemand.get(b1.poolSignature);
      const p2 = poolDemand.get(b2.poolSignature);
      const pr1 = b1.isSpecialBlock && p1 ? p1.demand / Math.max(1, p1.size * totalWeeklySlots) : 0;
      const pr2 = b2.isSpecialBlock && p2 ? p2.demand / Math.max(1, p2.size * totalWeeklySlots) : 0;
      const s1 = (b1.isSpecialBlock ? 1.5 : 0) + pr1 * 5.0 + scar1 * 4.0 + (rng() - 0.5) * 0.4;
      const s2 = (b2.isSpecialBlock ? 1.5 : 0) + pr2 * 5.0 + scar2 * 4.0 + (rng() - 0.5) * 0.4;
      return s2 - s1;
    });

    const scoreSinglePlacement = (
      classId: string,
      subjectId: string,
      teacherId: string,
      poolSig: string,
      sk: string,
      day: DayName,
      orderIdx: number,
      blockSize = 1
    ): number => {
      const subjDayCnt = classSubjDayCount.get(`${classId}|${day}`)?.get(subjectId) || 0;
      const tDayCnt = teacherDayCount.get(teacherId)?.get(day) || 0;
      const poolUsage = slotPoolUsage.get(sk)?.get(poolSig) || 0;
      const pInfo = poolDemand.get(poolSig);
      const poolRatio = pInfo ? poolUsage / Math.max(1, pInfo.size) : 0;
      const nonPoolUsage = (slotTotalBusy.get(sk) || 0) - poolUsage;
      // Strongly keep 1-JP leftover blocks off Selasa/Rabu/Kamis/Sabtu (prefer Senin/Jumat!)
      const oneJpTargetPenalty = blockSize === 1 && oddTargetDaySet.has(day) ? 140 : 0;
      return (
        subjDayCnt * 250 +
        oneJpTargetPenalty +
        tDayCnt * 3 +
        poolRatio * 10 +
        nonPoolUsage * 1.2 +
        orderIdx * 0.1 +
        rng() * 0.9
      );
    };

    const unplacedUnits: InternalBlock[] = [];
    const blocks3 = blocks.filter((b) => b.size === 3);
    const blocks2 = blocks.filter((b) => b.size === 2);
    const blocks1 = blocks.filter((b) => b.size === 1);

    // Pass A: 3-JP Consecutive Blocks (Selasa, Rabu, Kamis, Sabtu)
    for (const blk of blocks3) {
      if ((teacherJpCount.get(blk.teacherId) || 0) + 3 <= (teacherMaxMap.get(blk.teacherId) ?? 60)) {
        const isCapped3 = Boolean(blk.homeroomPool && typeof blk.specialJpInBlock === 'number');
        const specPool = blk.roomPool;
        const homePool = blk.homeroomPool || blk.roomPool;

        let bestTriple: {
          day: DayName;
          sks: [string, string, string];
          rooms: [string, string, string];
          pools: [string[], string[], string[]];
          score: number;
        } | null = null;

        const dayOrder = oddTargetDays.filter((d) => !classDayHas3Jp.has(`${blk.classId}|${d}`));

        for (const day of dayOrder) {
          const dayLessons = lessonSlotsByDay.get(day) || [];
          const dayBreaks = breakBetweenByDay.get(day);
          for (let i = 0; i <= dayLessons.length - 3; i++) {
            const s1 = dayLessons[i];
            const s2 = dayLessons[i + 1];
            const s3 = dayLessons[i + 2];
            const sk1 = makeSlotKey(day, s1.id);
            const sk2 = makeSlotKey(day, s2.id);
            const sk3 = makeSlotKey(day, s3.id);

            const p1 = specPool;
            const p2 = specPool;
            const p3 = isCapped3 ? homePool : specPool;

            const r1 = canFitSingleFast(blk.classId, blk.teacherId, p1, sk1, undefined, true);
            if (!r1) continue;
            const r2 = canFitSingleFast(blk.classId, blk.teacherId, p2, sk2, r1, true);
            if (!r2) continue;
            const r3 = canFitSingleFast(blk.classId, blk.teacherId, p3, sk3, isCapped3 ? undefined : r2, true);
            if (!r3) continue;

            const leftEmpty = i;
            const rightEmpty = dayLessons.length - (i + 3);
            const oddGapPenalty = (leftEmpty % 2 === 1 ? 18 : 0) + (rightEmpty % 2 === 1 ? 18 : 0);
            const brkPenalty = (dayBreaks?.has(s2.id) ? 5 : 0) + (dayBreaks?.has(s3.id) ? 5 : 0);
            const roomPenalty = r1.toLowerCase() === r2.toLowerCase() ? 0 : 2;
            const sc =
              scoreSinglePlacement(blk.classId, blk.subjectId, blk.teacherId, blk.poolSignature, sk1, day, i, 3) +
              oddGapPenalty +
              brkPenalty +
              roomPenalty;

            if (!bestTriple || sc < bestTriple.score) {
              bestTriple = {
                day,
                sks: [sk1, sk2, sk3],
                rooms: [r1, r2, r3],
                pools: [p1, p2, p3],
                score: sc,
              };
            }
          }
        }

        if (bestTriple) {
          classDayHas3Jp.add(`${blk.classId}|${bestTriple.day}`);
          for (let k = 0; k < 3; k++) {
            markCell(
              blk.classId,
              bestTriple.sks[k],
              bestTriple.day,
              {
                assignmentId: blk.assignment.id,
                subjectId: blk.subjectId,
                teacherId: blk.teacherId,
                roomName: bestTriple.rooms[k],
              },
              bestTriple.pools[k]
            );
          }
          continue;
        }
      }

      // Graceful fallback to [2, 1] placed cleanly in Pass B & Pass C
      brokenBlocks += 1;
      const isCapped3 = Boolean(blk.homeroomPool && typeof blk.specialJpInBlock === 'number');
      const specPool = blk.roomPool;
      const homePool = blk.homeroomPool || blk.roomPool;
      blocks2.push({
        ...blk,
        size: 2,
        homeroomPool: undefined,
        specialJpInBlock: undefined,
      });
      blocks1.push({
        ...blk,
        size: 1,
        roomPool: isCapped3 ? homePool : specPool,
        poolSignature: poolKey(isCapped3 ? homePool : specPool),
        isSpecialBlock: isCapped3 ? false : blk.isSpecialBlock,
        homeroomPool: undefined,
        specialJpInBlock: undefined,
      });
    }

    // Pass B: ALL 2-JP Blocks (before any 1-JP block!)
    for (const blk of blocks2) {
      if ((teacherJpCount.get(blk.teacherId) || 0) + 2 <= (teacherMaxMap.get(blk.teacherId) ?? 60)) {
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

            let leftRun = 0;
            for (let li = i - 1; li >= 0; li--) {
              if (!grid[blk.classId][makeSlotKey(day, dayLessons[li].id)]) leftRun += 1;
              else break;
            }
            let rightRun = 0;
            for (let ri = i + 2; ri < dayLessons.length; ri++) {
              if (!grid[blk.classId][makeSlotKey(day, dayLessons[ri].id)]) rightRun += 1;
              else break;
            }
            const isolatePenalty =
              (leftRun === 1 ? (oddTargetDaySet.has(day) ? 24 : 12) : 0) +
              (rightRun === 1 ? (oddTargetDaySet.has(day) ? 24 : 12) : 0);
            const sameRoomBonus = r1.toLowerCase() === r2.toLowerCase() ? 0 : 1.5;
            const brkPenalty = dayBreaks?.has(s2.id) ? 6 : 0;
            const sc =
              scoreSinglePlacement(blk.classId, blk.subjectId, blk.teacherId, blk.poolSignature, sk1, day, i, 2) +
              sameRoomBonus +
              brkPenalty +
              isolatePenalty;
            if (!bestPair || sc < bestPair.score) {
              bestPair = { day, sk1, sk2, r1, r2, score: sc };
            }
          }
        }
        if (bestPair) {
          markCell(
            blk.classId,
            bestPair.sk1,
            bestPair.day,
            {
              assignmentId: blk.assignment.id,
              subjectId: blk.subjectId,
              teacherId: blk.teacherId,
              roomName: bestPair.r1,
            },
            blk.roomPool
          );
          markCell(
            blk.classId,
            bestPair.sk2,
            bestPair.day,
            {
              assignmentId: blk.assignment.id,
              subjectId: blk.subjectId,
              teacherId: blk.teacherId,
              roomName: bestPair.r2,
            },
            blk.roomPool
          );
          continue;
        }
      }
      brokenBlocks += 1;
      unplacedUnits.push({ ...blk, size: 1 }, { ...blk, size: 1 });
    }

    // Pass C: 1-JP Blocks (prefer Senin/Jumat over Selasa/Rabu/Kamis/Sabtu!)
    for (const blk of blocks1) {
      let bestSlot: { day: DayName; sk: string; room: string; score: number } | null = null;
      for (const s of slotKeyList) {
        const room = canFitSingleFast(blk.classId, blk.teacherId, blk.roomPool, s.key);
        if (!room) continue;
        const sc = scoreSinglePlacement(blk.classId, blk.subjectId, blk.teacherId, blk.poolSignature, s.key, s.day, s.orderIdx, 1);
        if (!bestSlot || sc < bestSlot.score) {
          bestSlot = { day: s.day, sk: s.key, room, score: sc };
        }
      }
      if (bestSlot) {
        markCell(
          blk.classId,
          bestSlot.sk,
          bestSlot.day,
          {
            assignmentId: blk.assignment.id,
            subjectId: blk.subjectId,
            teacherId: blk.teacherId,
            roomName: bestSlot.room,
          },
          blk.roomPool
        );
      } else {
        unplacedUnits.push({ ...blk, size: 1 });
      }
    }

    // Guided Repair Phase (supports dynamic room-pool re-picking & ejection swaps!)
    const stillUnplaced: InternalBlock[] = [];
    for (const unit of unplacedUnits) {
      let placed = false;

      const sortBySubjectDay = <T extends { day: DayName }>(arr: T[], cid: string, sid: string): T[] =>
        shuffleWithSeed(arr, rng).sort(
          (a, b) =>
            (classSubjDayCount.get(`${cid}|${a.day}`)?.get(sid) || 0) -
            (classSubjDayCount.get(`${cid}|${b.day}`)?.get(sid) || 0)
        );

      // 1) Try direct open slot (preferring days without the same subject!)
      for (const s of sortBySubjectDay(slotKeyList, unit.classId, unit.subjectId)) {
        const room = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, s.key);
        if (room) {
          markCell(
            unit.classId,
            s.key,
            s.day,
            {
              assignmentId: unit.assignment.id,
              subjectId: unit.subjectId,
              teacherId: unit.teacherId,
              roomName: room,
            },
            unit.roomPool
          );
          placed = true;
          break;
        }
      }
      if (placed) continue;

      if ((teacherJpCount.get(unit.teacherId) || 0) >= (teacherMaxMap.get(unit.teacherId) ?? 60)) {
        stillUnplaced.push(unit);
        continue;
      }

      const classOpenSlots = sortBySubjectDay(
        slotKeyList.filter((s) => !grid[unit.classId][s.key]),
        unit.classId,
        unit.subjectId
      );
      const classFilledSlots = sortBySubjectDay(
        slotKeyList.filter((s) => {
          const c = grid[unit.classId][s.key];
          return c && !c.locked;
        }),
        unit.classId,
        unit.subjectId
      );

      // 2) Try swapping out one non-locked cell in the SAME class to another open slot
      for (const candTarget of classFilledSlots) {
        const victim = grid[unit.classId][candTarget.key];
        if (!victim) continue;
        const victimPool = unmarkCell(unit.classId, candTarget.key, candTarget.day);
        const unitRoom = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, candTarget.key);
        if (unitRoom) {
          for (const altSlot of sortBySubjectDay(classOpenSlots, unit.classId, victim.subjectId)) {
            const victimRoom = canFitSingleFast(unit.classId, victim.teacherId, victimPool, altSlot.key);
            if (victimRoom) {
              markCell(unit.classId, altSlot.key, altSlot.day, { ...victim, roomName: victimRoom }, victimPool);
              markCell(
                unit.classId,
                candTarget.key,
                candTarget.day,
                {
                  assignmentId: unit.assignment.id,
                  subjectId: unit.subjectId,
                  teacherId: unit.teacherId,
                  roomName: unitRoom,
                },
                unit.roomPool
              );
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
        markCell(unit.classId, candTarget.key, candTarget.day, victim, victimPool);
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
          const candPool = unmarkCell(cand.cid, openSlot.key, openSlot.day);
          const unitRoom = canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key);
          if (unitRoom) {
            for (const altSlot of shuffleWithSeed(slotKeyList, rng)) {
              if (altSlot.key === openSlot.key) continue;
              const candRoom = canFitSingleFast(cand.cid, cand.cell.teacherId, candPool, altSlot.key);
              if (candRoom) {
                markCell(cand.cid, altSlot.key, altSlot.day, { ...cand.cell, roomName: candRoom }, candPool);
                markCell(
                  unit.classId,
                  openSlot.key,
                  openSlot.day,
                  {
                    assignmentId: unit.assignment.id,
                    subjectId: unit.subjectId,
                    teacherId: unit.teacherId,
                    roomName: unitRoom,
                  },
                  unit.roomPool
                );
                placed = true;
                break;
              }
            }
            if (placed) break;
          }
          markCell(cand.cid, openSlot.key, openSlot.day, cand.cell, candPool);
        }
        if (placed) break;
      }

      if (!placed) {
        // 4) Two-class balance swap: move a cell from same pool in another class to free a room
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

              const poolA = unmarkCell(otherCid, openSlot.key, openSlot.day);
              const poolB = unmarkCell(otherCid, sB.key, sB.day);

              const rBAtOpen = canFitSingleFast(otherCid, cB.teacherId, poolB, openSlot.key);
              const rAAtB = canFitSingleFast(otherCid, cA.teacherId, poolA, sB.key);
              const unitRoom = rBAtOpen ? canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key) : null;

              if (rBAtOpen && rAAtB) {
                markCell(otherCid, openSlot.key, openSlot.day, { ...cB, roomName: rBAtOpen }, poolB);
                markCell(otherCid, sB.key, sB.day, { ...cA, roomName: rAAtB }, poolA);
                const checkUnit = unitRoom
                  ? canFitSingleFast(unit.classId, unit.teacherId, unit.roomPool, openSlot.key)
                  : null;
                if (checkUnit) {
                  markCell(
                    unit.classId,
                    openSlot.key,
                    openSlot.day,
                    {
                      assignmentId: unit.assignment.id,
                      subjectId: unit.subjectId,
                      teacherId: unit.teacherId,
                      roomName: checkUnit,
                    },
                    unit.roomPool
                  );
                  placed = true;
                  break;
                }
                unmarkCell(otherCid, openSlot.key, openSlot.day);
                unmarkCell(otherCid, sB.key, sB.day);
              }

              markCell(otherCid, openSlot.key, openSlot.day, cA, poolA);
              markCell(otherCid, sB.key, sB.day, cB, poolB);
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

    // Count assignments whose daily JP distribution does not match expected split
    // (allowingpromoted 3-JP subjects to sit as [3] on Selasa/Rabu/Kamis/Sabtu!)
    let daySplitMismatches = 0;
    for (const a of validAssignments) {
      const cells = grid[a.classId] || {};
      const byDay = new Map<string, number>();
      for (const sk of Object.keys(cells)) {
        if (cells[sk]?.assignmentId === a.id) {
          const { day } = parseSlotKey(sk);
          byDay.set(day, (byDay.get(day) || 0) + 1);
        }
      }
      const actual = Array.from(byDay.values()).sort((x, y) => y - x);
      const expected = splitIntoBlocks(a.jpPerWeek);
      const matchesStandard = actual.length === expected.length && actual.every((v, idx) => v === expected[idx]);
      const matchesPromoted3 = a.jpPerWeek === 3 && actual.length === 1 && actual[0] === 3;
      if (!matchesStandard && !matchesPromoted3) {
        daySplitMismatches += 1;
      }
    }

    // Score how well Selasa, Rabu, Kamis, Sabtu achieve "1 mapel 3 JP + sisanya 2 JP semuanya"
    let targetDayMisses = 0;
    for (const cls of classrooms) {
      const cells = grid[cls.id] || {};
      const hasAny3Jp = validAssignments.some((a) => a.classId === cls.id && a.jpPerWeek === 3);
      if (!hasAny3Jp) continue;
      for (const d of oddTargetDays) {
        const dayLessons = lessonSlotsByDay.get(d) || [];
        const subjCnt = new Map<string, number>();
        for (const s of dayLessons) {
          const c = cells[makeSlotKey(d, s.id)];
          if (c) subjCnt.set(c.subjectId, (subjCnt.get(c.subjectId) || 0) + 1);
        }
        const counts = Array.from(subjCnt.values());
        const count3 = counts.filter((n) => n === 3).length;
        const countOddNon3 = counts.filter((n) => n !== 3 && n !== 2).length;
        if (count3 !== 1 || countOddNon3 > 0) {
          targetDayMisses += 1;
        }
      }
    }

    const effectivePenalty =
      (attempt <= BLOCK_PRESERVING_RESTARTS ? 0 : 2000) +
      brokenBlocks * 25 +
      targetDayMisses * 6 +
      daySplitMismatches * 2;

    if (
      placedCount > bestPlacedCount ||
      (placedCount === bestPlacedCount && effectivePenalty < bestBlockPenalty)
    ) {
      bestPlacedCount = placedCount;
      bestBlockPenalty = effectivePenalty;
      bestGrid = grid;
      bestUnplacedBlocks = stillUnplaced;
    }

    const validTotal = validAssignments.reduce((acc, a) => acc + a.jpPerWeek, 0);
    if (placedCount === validTotal && effectivePenalty === 0) {
      break;
    }
    if (placedCount === validTotal && attempt > BLOCK_PRESERVING_RESTARTS + 4) {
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
  return isTwoJpCappedSpecialPool(pool);
}

/**
 * Generates a single-week schedule when room capacities fit, or automatically builds an
 * alternating 2-week schedule (Minggu 1 & Minggu 2) whenever PID-MTK, PID 1/2/3, Lab IPA,
 * or another special room pool cannot fit all classes in a single week.
 *
 * Rules enforced:
 * - JP block splitting: 2 -> [2], 3 -> [2,1], 4 -> [2,2], 5 -> [2,2,1], 6 -> [2,2,2].
 * - PID-MTK, PID 1, PID 2, PID 3, and Lab IPA allocate 2 JP per subject per class;
 *   remaining JP stay in the class's regular homeroom.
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

  // Analyze room pool demand (2 JP per subject for PID-MTK, PID 1-3, Lab IPA) vs single-week capacity
  const poolInfoMap = new Map<string, { pool: string[]; demandJp: number; capacity: number; priority: boolean }>();
  for (const a of assignments) {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    const targetJp = getSpecialRoomTargetJp(a, cls, subj);
    if (targetJp <= 0 || pool.length === 0) continue;

    const pk = poolKey(pool);
    const cur = poolInfoMap.get(pk) || {
      pool,
      demandJp: 0,
      capacity: pool.length * totalWeeklySlots,
      priority: isPriorityAlternatingPool(pool),
    };
    cur.demandJp += targetJp;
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

  // Build base clash-free timetable (teacher + class + non-overflowing rooms + intact blocks)
  const relaxedAssignments: Assignment[] = assignments.map((a) => {
    const cls = classById.get(a.classId);
    const subj = subjectById.get(a.subjectId);
    const pool = resolveRoomPool(a, cls, subj);
    const pk = poolKey(pool);
    if (overflowingKeys.has(pk) && cls) {
      const safeHome = cls.roomName?.trim() || `Ruang ${cls.name}`;
      return { ...a, roomOverride: safeHome };
    }
    return a;
  });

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

  const baseResult = generateSchedule(
    school,
    teachers,
    subjects,
    classrooms,
    relaxedAssignments,
    relaxedLocked
  );

  // Initialize Minggu 1 & Minggu 2 with the exact base timetable (homeroom by default)
  const gridWeek1: ScheduleGrid = {};
  const gridWeek2: ScheduleGrid = {};
  for (const cls of classrooms) {
    gridWeek1[cls.id] = {};
    gridWeek2[cls.id] = {};
    const cells = baseResult.grid[cls.id] || {};
    for (const sk of Object.keys(cells)) {
      const c = cells[sk];
      const clean: ScheduleCell = {
        assignmentId: c.assignmentId,
        subjectId: c.subjectId,
        teacherId: c.teacherId,
        roomName: c.roomName || cls.roomName,
        locked: c.locked,
      };
      gridWeek1[cls.id][sk] = { ...clean };
      gridWeek2[cls.id][sk] = { ...clean };
    }
  }

  // Track used rooms per slot across both weeks (seeded with non-overflowing cells)
  const assignmentById = new Map(assignments.map((a) => [a.id, a]));
  const w1UsedBySlot = new Map<string, Set<string>>();
  const w2UsedBySlot = new Map<string, Set<string>>();
  const markUsed = (map: Map<string, Set<string>>, sk: string, room: string) => {
    const clean = room.trim().toLowerCase();
    if (!clean) return;
    if (!map.has(sk)) map.set(sk, new Set());
    map.get(sk)!.add(clean);
  };
  const unmarkUsed = (map: Map<string, Set<string>>, sk: string, room: string) => {
    map.get(sk)?.delete(room.trim().toLowerCase());
  };

  // Identify ONE target block (up to 2 JP, preferring consecutive same-day pair!) per overflowing assignment
  interface CompetingBlock {
    classId: string;
    cls: Classroom | undefined;
    assignmentId: string;
    subjectId: string;
    teacherId: string;
    poolKey: string;
    pool: string[];
    slotKeys: string[]; // length 1 or 2 (usually 2 consecutive slots!)
    dayIdx: number;
    slotOrderIdx: number;
  }

  const slotIndexMap = new Map<string, { dayIdx: number; orderIdx: number; globalIdx: number }>();
  let globalIdx = 0;
  school.activeDays.forEach((day, dayIdx) => {
    getLessonSlotsForDay(school, day).forEach((slot, orderIdx) => {
      slotIndexMap.set(makeSlotKey(day, slot.id), { dayIdx, orderIdx, globalIdx });
      globalIdx += 1;
    });
  });

  const competingBlocks: CompetingBlock[] = [];
  for (const cls of classrooms) {
    const cells = baseResult.grid[cls.id] || {};
    const byAsg = new Map<string, string[]>();
    for (const sk of Object.keys(cells)) {
      const c = cells[sk];
      const asg = assignmentById.get(c.assignmentId);
      const subj = subjectById.get(c.subjectId);
      const pool = resolveRoomPool(asg, cls, subj);
      const pk = poolKey(pool);
      if (overflowingKeys.has(pk)) {
        if (!byAsg.has(c.assignmentId)) byAsg.set(c.assignmentId, []);
        byAsg.get(c.assignmentId)!.push(sk);
      } else {
        markUsed(w1UsedBySlot, sk, c.roomName || cls.roomName);
        markUsed(w2UsedBySlot, sk, c.roomName || cls.roomName);
      }
    }

    for (const [asgId, sks] of byAsg.entries()) {
      const asg = assignmentById.get(asgId);
      if (!asg) continue;
      const subj = subjectById.get(asg.subjectId);
      const pool = resolveRoomPool(asg, cls, subj);
      const pk = poolKey(pool);
      const targetJp = getSpecialRoomTargetJp(asg, cls, subj);

      const sorted = [...sks].sort((a, b) => (slotIndexMap.get(a)?.globalIdx || 0) - (slotIndexMap.get(b)?.globalIdx || 0));
      let chosen: string[] = [];

      if (targetJp >= 2 && sorted.length >= 2) {
        // Prefer 2 consecutive lesson slots on the same day
        for (let i = 0; i < sorted.length - 1; i++) {
          const infoA = slotIndexMap.get(sorted[i]);
          const infoB = slotIndexMap.get(sorted[i + 1]);
          if (infoA && infoB && infoA.dayIdx === infoB.dayIdx && infoB.orderIdx === infoA.orderIdx + 1) {
            chosen = [sorted[i], sorted[i + 1]];
            break;
          }
        }
        if (chosen.length === 0) chosen = sorted.slice(0, 2);
      } else {
        chosen = sorted.slice(0, Math.max(1, Math.min(targetJp, sorted.length)));
      }

      // Mark NON-chosen (homeroom remainder) slots of this assignment as used by homeroom
      const chosenSet = new Set(chosen);
      for (const sk of sorted) {
        if (!chosenSet.has(sk)) {
          markUsed(w1UsedBySlot, sk, cls.roomName);
          markUsed(w2UsedBySlot, sk, cls.roomName);
        }
      }

      if (chosen.length > 0) {
        const firstCell = cells[chosen[0]];
        const pos = slotIndexMap.get(chosen[0]) || { dayIdx: 0, orderIdx: 0, globalIdx: 0 };
        competingBlocks.push({
          classId: cls.id,
          cls,
          assignmentId: asgId,
          subjectId: firstCell.subjectId,
          teacherId: firstCell.teacherId,
          poolKey: pk,
          pool,
          slotKeys: chosen,
          dayIdx: pos.dayIdx,
          slotOrderIdx: pos.orderIdx,
        });
      }
    }
  }

  // Stats trackers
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
  const w1SpecialCount = new Map<string, number>(); // `${classId}__${pk}`
  const w2SpecialCount = new Map<string, number>();
  const w1PoolRoomUsage = new Map<string, number>();
  const w2PoolRoomUsage = new Map<string, number>();

  const findFreeRoomForBlock = (
    pool: string[],
    slotKeys: string[],
    usedMap: Map<string, Set<string>>,
    usageMap: Map<string, number>,
    pk: string
  ): string | null => {
    const freeAll = pool
      .filter((r) => {
        const rLow = r.trim().toLowerCase();
        return slotKeys.every((sk) => !usedMap.get(sk)?.has(rLow));
      })
      .sort((a, b) => (usageMap.get(`${pk}__${a.toLowerCase()}`) || 0) - (usageMap.get(`${pk}__${b.toLowerCase()}`) || 0));
    return freeAll[0] || null;
  };

  // --- Allocate Minggu 1 (whole 2-JP blocks kept together in the same special room!) ---
  const w1Order = [...competingBlocks].sort((a, b) => {
    if (a.slotKeys.length !== b.slotKeys.length) return b.slotKeys.length - a.slotKeys.length;
    const ca = classOrder.get(a.classId) || 0;
    const cb = classOrder.get(b.classId) || 0;
    if (ca !== cb) return ca - cb;
    return a.dayIdx - b.dayIdx || a.slotOrderIdx - b.slotOrderIdx;
  });

  const w1FallbackBlocks = new Set<string>(); // `${classId}__${assignmentId}`
  for (const blk of w1Order) {
    const st = statsByPool.get(blk.poolKey);
    const poolDisplay = blk.pool.join(', ');
    const picked = findFreeRoomForBlock(blk.pool, blk.slotKeys, w1UsedBySlot, w1PoolRoomUsage, blk.poolKey);
    if (picked) {
      w1PoolRoomUsage.set(`${blk.poolKey}__${picked.toLowerCase()}`, (w1PoolRoomUsage.get(`${blk.poolKey}__${picked.toLowerCase()}`) || 0) + blk.slotKeys.length);
      w1SpecialCount.set(`${blk.classId}__${blk.poolKey}`, (w1SpecialCount.get(`${blk.classId}__${blk.poolKey}`) || 0) + blk.slotKeys.length);
      for (const sk of blk.slotKeys) {
        markUsed(w1UsedBySlot, sk, picked);
        gridWeek1[blk.classId][sk] = {
          ...gridWeek1[blk.classId][sk],
          roomName: picked,
          isRotatedFallback: false,
          rotatedFromPool: undefined,
        };
      }
      if (st) st.week1SpecialJp += blk.slotKeys.length;
    } else {
      w1FallbackBlocks.add(`${blk.classId}__${blk.assignmentId}`);
      const fallbackRoom = blk.cls?.roomName || blk.pool[0];
      for (const sk of blk.slotKeys) {
        markUsed(w1UsedBySlot, sk, fallbackRoom);
        gridWeek1[blk.classId][sk] = {
          ...gridWeek1[blk.classId][sk],
          roomName: fallbackRoom,
          isRotatedFallback: true,
          rotatedFromPool: poolDisplay,
        };
      }
      if (st) st.week1FallbackJp += blk.slotKeys.length;
    }
  }

  // --- Allocate Minggu 2 (prioritize blocks that fell back to homeroom in Minggu 1!) ---
  const w2Order = [...competingBlocks].sort((a, b) => {
    const fa = w1FallbackBlocks.has(`${a.classId}__${a.assignmentId}`) ? 0 : 1;
    const fb = w1FallbackBlocks.has(`${b.classId}__${b.assignmentId}`) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    if (a.slotKeys.length !== b.slotKeys.length) return b.slotKeys.length - a.slotKeys.length;
    const ca2 = w2SpecialCount.get(`${a.classId}__${a.poolKey}`) || 0;
    const cb2 = w2SpecialCount.get(`${b.classId}__${b.poolKey}`) || 0;
    if (ca2 !== cb2) return ca2 - cb2;
    const ca1 = w1SpecialCount.get(`${a.classId}__${a.poolKey}`) || 0;
    const cb1 = w1SpecialCount.get(`${b.classId}__${b.poolKey}`) || 0;
    if (ca1 !== cb1) return ca1 - cb1;
    return (classOrder.get(a.classId) || 0) - (classOrder.get(b.classId) || 0);
  });

  // Reset unused homeroom marks wasn't added for chosen blocks yet — so safe to allocate directly
  for (const blk of w2Order) {
    const st = statsByPool.get(blk.poolKey);
    const poolDisplay = blk.pool.join(', ');
    const picked = findFreeRoomForBlock(blk.pool, blk.slotKeys, w2UsedBySlot, w2PoolRoomUsage, blk.poolKey);
    if (picked) {
      w2PoolRoomUsage.set(`${blk.poolKey}__${picked.toLowerCase()}`, (w2PoolRoomUsage.get(`${blk.poolKey}__${picked.toLowerCase()}`) || 0) + blk.slotKeys.length);
      w2SpecialCount.set(`${blk.classId}__${blk.poolKey}`, (w2SpecialCount.get(`${blk.classId}__${blk.poolKey}`) || 0) + blk.slotKeys.length);
      for (const sk of blk.slotKeys) {
        markUsed(w2UsedBySlot, sk, picked);
        gridWeek2[blk.classId][sk] = {
          ...gridWeek2[blk.classId][sk],
          roomName: picked,
          isRotatedFallback: false,
          rotatedFromPool: undefined,
        };
      }
      if (st) st.week2SpecialJp += blk.slotKeys.length;
    } else {
      const fallbackRoom = blk.cls?.roomName || blk.pool[0];
      for (const sk of blk.slotKeys) {
        unmarkUsed(w2UsedBySlot, sk, fallbackRoom); // ensure idempotency
        markUsed(w2UsedBySlot, sk, fallbackRoom);
        gridWeek2[blk.classId][sk] = {
          ...gridWeek2[blk.classId][sk],
          roomName: fallbackRoom,
          isRotatedFallback: true,
          rotatedFromPool: poolDisplay,
        };
      }
      if (st) st.week2FallbackJp += blk.slotKeys.length;
    }
  }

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
