export type DayName = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';

export const ALL_DAYS: DayName[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export type TimeSlotType = 'lesson' | 'break' | 'activity';

export interface TimeSlot {
  id: string;
  order: number;
  jpNumber?: number; // 1, 2, 3... only for lesson slots
  label: string;
  startTime: string; // "07:00"
  endTime: string;   // "07:40"
  type: TimeSlotType;
}

export interface SchoolConfig {
  id: string;
  ownerId: string;
  name: string;
  npsn: string;
  address: string;
  city: string;
  headmasterName: string;
  headmasterNip: string;
  curriculumHeadName: string;
  curriculumHeadNip: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  globalMaxJpPerTeacher: number;
  activeDays: DayName[];
  jpDurationMinutes: number;
  timeSlots: TimeSlot[];
  /** Optional per-day lesson/break structures for Senin - Sabtu */
  daySchedules?: Partial<Record<DayName, TimeSlot[]>>;
}

export type SubjectColorKey =
  | 'teal'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'slate'
  | 'indigo'
  | 'orange'
  | 'cyan'
  | 'lime';

export interface Subject {
  id: string;
  code: string;
  name: string;
  defaultJp: number;
  colorKey: SubjectColorKey;
  requiresSpecialRoom: boolean;
  defaultRoomName: string;
}

export interface Teacher {
  id: string;
  code: string;
  name: string;
  nip: string;
  /** Single unique teacher identity can hold multiple subject IDs */
  subjectIds: string[];
  maxJpPerWeek: number;
  /** Slot keys formatted as "Senin|slot_1" */
  unavailableSlots: string[];
  notes: string;
}

export interface Classroom {
  id: string;
  name: string;
  grade: string;
  roomName: string;
  homeroomTeacherId: string;
}

export interface Assignment {
  id: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  jpPerWeek: number;
  roomOverride: string;
}

export interface ScheduleCell {
  assignmentId: string;
  subjectId: string;
  teacherId: string;
  roomName: string;
  locked?: boolean;
  /** True when rotated to the class's regular homeroom in an alternating 2-week schedule */
  isRotatedFallback?: boolean;
  /** Original special room/pool this cell alternates with across Minggu 1 & Minggu 2 */
  rotatedFromPool?: string;
}

/**
 * Class schedules indexed by classId -> slotKey ("Senin|slot_1") -> ScheduleCell
 */
export type ScheduleGrid = Record<string, Record<string, ScheduleCell>>;

export type ConflictSeverity = 'error' | 'warning';

export type ConflictType =
  | 'teacher_clash'
  | 'room_clash'
  | 'class_clash'
  | 'room_mismatch'
  | 'teacher_unavailable'
  | 'teacher_overload'
  | 'jp_under'
  | 'jp_over'
  | 'missing_teacher'
  | 'non_teaching_slot';

export interface ScheduleConflict {
  id: string;
  severity: ConflictSeverity;
  type: ConflictType;
  message: string;
  day?: DayName;
  slotId?: string;
  classIds?: string[];
  teacherId?: string;
  subjectId?: string;
  roomName?: string;
}

export interface FeasibilityIssue {
  id: string;
  severity: 'error' | 'warning';
  category:
    | 'missing_teacher'
    | 'teacher_overload'
    | 'teacher_availability'
    | 'class_capacity'
    | 'room_capacity'
    | 'subject_mismatch';
  title: string;
  detail: string;
  teacherId?: string;
  classId?: string;
  subjectId?: string;
}

export interface UnplacedBlock {
  assignmentId: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  remainingJp: number;
  reason: string;
}

export interface RotationPoolSummary {
  poolDisplay: string;
  roomCount: number;
  demandJp: number;
  singleWeekCapacity: number;
  week1SpecialJp: number;
  week1FallbackJp: number;
  week2SpecialJp: number;
  week2FallbackJp: number;
}

export interface GenerationResult {
  grid: ScheduleGrid;
  gridWeek2?: ScheduleGrid;
  isTwoWeekMode?: boolean;
  rotationReason?: string;
  rotatedPools?: RotationPoolSummary[];
  placedJp: number;
  totalRequiredJp: number;
  unplaced: UnplacedBlock[];
  feasibilityIssues: FeasibilityIssue[];
  conflicts: ScheduleConflict[];
  conflictsWeek2?: ScheduleConflict[];
  success: boolean;
  attemptsUsed: number;
}

export interface SchoolDataState {
  school: SchoolConfig;
  subjects: Subject[];
  teachers: Teacher[];
  classrooms: Classroom[];
  assignments: Assignment[];
  schedule: ScheduleGrid;
  scheduleWeek2?: ScheduleGrid;
}

export type AppSection =
  | 'dashboard'
  | 'school'
  | 'teachers'
  | 'classes'
  | 'times'
  | 'generate'
  | 'view';

export function makeSlotKey(day: DayName, slotId: string): string {
  return `${day}|${slotId}`;
}

export function parseSlotKey(key: string): { day: DayName; slotId: string } {
  const [day, ...rest] = key.split('|');
  return { day: day as DayName, slotId: rest.join('|') };
}

/**
 * Splits a room specification such as "PID 1, PID 2, PID 3" into an ordered list of unique rooms.
 */
export function parseRoomPool(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;/]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export const PID_ROOM_POOL = 'PID 1, PID 2, PID 3';
export const PID_SUBJECT_KEYWORDS = [
  'pendidikan pancasila',
  'ppkn',
  'pkn',
  'ips',
  'ilmu pengetahuan sosial',
  'bahasa indonesia',
  'bahasa inggris',
  'pai',
  'pendidikan agama islam',
  'seni budaya',
  'prakarya',
  'sbk',
];

/**
 * Matches a subject to its designated special room rule:
 * - IPA -> Lab IPA
 * - Informatika -> Lab Komputer
 * - Matematika -> PID-MTK
 * - 6 Mapel (PPKn, IPS, B. Indonesia, B. Inggris, PAI, Seni Budaya & Prakarya) -> PID 1, PID 2, PID 3
 */
export function getPresetRoomForSubject(subject: Pick<Subject, 'code' | 'name'>): string | null {
  const code = subject.code.trim().toLowerCase();
  const name = subject.name.trim().toLowerCase();

  if (code === 'ipa' || name === 'ipa' || name.includes('ilmu pengetahuan alam')) {
    return 'Lab IPA';
  }
  if (code === 'inf' || code === 'tik' || name.includes('informatika')) {
    return 'Lab Komputer';
  }
  if (code === 'mtk' || name.includes('matematika')) {
    return 'PID-MTK';
  }
  if (
    ['ppkn', 'pkn', 'ips', 'bin', 'bind', 'big', 'bing', 'pai', 'sbk', 'sbp'].includes(code) ||
    PID_SUBJECT_KEYWORDS.some((kw) => name.includes(kw))
  ) {
    return PID_ROOM_POOL;
  }
  return null;
}

export function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean.length > 0 ? clean.slice(0, 120) : `id_${Date.now()}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

export const SUBJECT_COLOR_STYLES: Record<
  SubjectColorKey,
  { label: string; bg: string; border: string; text: string; hexBg: string; hexText: string }
> = {
  teal: {
    label: 'Hijau Toska',
    bg: 'bg-teal-50',
    border: 'border-teal-200',
    text: 'text-teal-900',
    hexBg: '#F0FDFA',
    hexText: '#134E4A',
  },
  sky: {
    label: 'Biru Langit',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
    text: 'text-sky-900',
    hexBg: '#F0F9FF',
    hexText: '#0C4A6E',
  },
  emerald: {
    label: 'Hijau Zamrud',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    text: 'text-emerald-900',
    hexBg: '#ECFDF5',
    hexText: '#064E3B',
  },
  amber: {
    label: 'Kuning Amber',
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    text: 'text-amber-900',
    hexBg: '#FFFBEB',
    hexText: '#78350F',
  },
  rose: {
    label: 'Merah Muda',
    bg: 'bg-rose-50',
    border: 'border-rose-200',
    text: 'text-rose-900',
    hexBg: '#FFF1F2',
    hexText: '#881337',
  },
  slate: {
    label: 'Abu Netral',
    bg: 'bg-slate-100',
    border: 'border-slate-300',
    text: 'text-slate-900',
    hexBg: '#F1F5F9',
    hexText: '#0F172A',
  },
  indigo: {
    label: 'Biru Tua',
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    text: 'text-blue-900',
    hexBg: '#EFF6FF',
    hexText: '#1E3A8A',
  },
  orange: {
    label: 'Oranye',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    text: 'text-orange-900',
    hexBg: '#FFF7ED',
    hexText: '#7C2D12',
  },
  cyan: {
    label: 'Biru Muda',
    bg: 'bg-cyan-50',
    border: 'border-cyan-200',
    text: 'text-cyan-900',
    hexBg: '#ECFEFF',
    hexText: '#164E63',
  },
  lime: {
    label: 'Hijau Limau',
    bg: 'bg-lime-50',
    border: 'border-lime-200',
    text: 'text-lime-900',
    hexBg: '#F7FEE7',
    hexText: '#365314',
  },
};
