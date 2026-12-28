import {
  Assignment,
  Classroom,
  DayName,
  SchoolConfig,
  SchoolDataState,
  Subject,
  Teacher,
  TimeSlot,
  generateId,
} from '../types';

export function createDefaultTimeSlots(): TimeSlot[] {
  return [
    { id: 'slot_1', order: 1, jpNumber: 1, label: 'Jam ke-1', startTime: '07:00', endTime: '07:40', type: 'lesson' },
    { id: 'slot_2', order: 2, jpNumber: 2, label: 'Jam ke-2', startTime: '07:40', endTime: '08:20', type: 'lesson' },
    { id: 'slot_3', order: 3, jpNumber: 3, label: 'Jam ke-3', startTime: '08:20', endTime: '09:00', type: 'lesson' },
    { id: 'slot_4', order: 4, jpNumber: 4, label: 'Jam ke-4', startTime: '09:00', endTime: '09:40', type: 'lesson' },
    { id: 'slot_brk1', order: 5, label: 'Istirahat 1', startTime: '09:40', endTime: '10:00', type: 'break' },
    { id: 'slot_5', order: 6, jpNumber: 5, label: 'Jam ke-5', startTime: '10:00', endTime: '10:40', type: 'lesson' },
    { id: 'slot_6', order: 7, jpNumber: 6, label: 'Jam ke-6', startTime: '10:40', endTime: '11:20', type: 'lesson' },
    { id: 'slot_brk2', order: 8, label: 'Istirahat / ISHOMA', startTime: '11:20', endTime: '11:50', type: 'break' },
    { id: 'slot_7', order: 9, jpNumber: 7, label: 'Jam ke-7', startTime: '11:50', endTime: '12:30', type: 'lesson' },
    { id: 'slot_8', order: 10, jpNumber: 8, label: 'Jam ke-8', startTime: '12:30', endTime: '13:10', type: 'lesson' },
  ];
}

export function createEmptySchoolState(ownerId: string, schoolId: string): SchoolDataState {
  const school: SchoolConfig = {
    id: schoolId,
    ownerId,
    name: 'SMP Negeri Contoh Nusantara',
    npsn: '',
    address: '',
    city: 'Bandung',
    headmasterName: '',
    headmasterNip: '',
    curriculumHeadName: '',
    curriculumHeadNip: '',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    globalMaxJpPerTeacher: 30,
    activeDays: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'] as DayName[],
    jpDurationMinutes: 40,
    timeSlots: createDefaultTimeSlots(),
  };

  return {
    school,
    subjects: [],
    teachers: [],
    classrooms: [],
    assignments: [],
    schedule: {},
  };
}

/**
 * Generates a realistic Indonesian SMP dataset demonstrating:
 * - Multi-subject teachers (one unique teacher identity teaching 2+ subjects)
 * - Special shared rooms (Lab IPA, Lab Komputer)
 * - Teacher unavailability constraints
 * - Exact JP allocation fitting cleanly inside a 5-day x 8-JP = 40 JP weekly grid
 */
export function createSampleSmpData(ownerId: string, schoolId: string): SchoolDataState {
  const school: SchoolConfig = {
    id: schoolId,
    ownerId,
    name: 'SMP Negeri 1 Harapan Bangsa',
    npsn: '20219485',
    address: 'Jl. Pendidikan No. 42, Kec. Sukamaju',
    city: 'Bandung',
    headmasterName: 'Drs. H. Ahmad Suryadi, M.Pd.',
    headmasterNip: '19680512 199403 1 007',
    curriculumHeadName: 'Ratna Wijaya, S.Pd., M.M.',
    curriculumHeadNip: '19791104 200501 2 012',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    globalMaxJpPerTeacher: 28,
    activeDays: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'],
    jpDurationMinutes: 40,
    timeSlots: createDefaultTimeSlots(),
  };

  const sPai: Subject = { id: 'mapel_pai', code: 'PAI', name: 'Pendidikan Agama Islam', defaultJp: 3, colorKey: 'emerald', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };
  const sPkn: Subject = { id: 'mapel_pkn', code: 'PPKN', name: 'Pendidikan Pancasila', defaultJp: 3, colorKey: 'rose', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };
  const sBind: Subject = { id: 'mapel_bind', code: 'BIN', name: 'Bahasa Indonesia', defaultJp: 6, colorKey: 'sky', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };
  const sMtk: Subject = { id: 'mapel_mtk', code: 'MTK', name: 'Matematika', defaultJp: 5, colorKey: 'indigo', requiresSpecialRoom: true, defaultRoomName: 'PID-MTK' };
  const sIpa: Subject = { id: 'mapel_ipa', code: 'IPA', name: 'Ilmu Pengetahuan Alam', defaultJp: 5, colorKey: 'teal', requiresSpecialRoom: true, defaultRoomName: 'Lab IPA' };
  const sIps: Subject = { id: 'mapel_ips', code: 'IPS', name: 'Ilmu Pengetahuan Sosial', defaultJp: 4, colorKey: 'amber', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };
  const sBing: Subject = { id: 'mapel_bing', code: 'BIG', name: 'Bahasa Inggris', defaultJp: 4, colorKey: 'cyan', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };
  const sPjok: Subject = { id: 'mapel_pjok', code: 'PJOK', name: 'PJOK', defaultJp: 3, colorKey: 'orange', requiresSpecialRoom: true, defaultRoomName: 'Lapangan' };
  const sInf: Subject = { id: 'mapel_inf', code: 'INF', name: 'Informatika', defaultJp: 3, colorKey: 'slate', requiresSpecialRoom: true, defaultRoomName: 'Lab Komputer' };
  const sSbk: Subject = { id: 'mapel_sbk', code: 'SBK', name: 'Seni Budaya & Prakarya', defaultJp: 4, colorKey: 'lime', requiresSpecialRoom: true, defaultRoomName: 'PID 1, PID 2, PID 3' };

  const subjects = [sPai, sPkn, sBind, sMtk, sIpa, sIps, sBing, sPjok, sInf, sSbk];
  // Total per class = 3+3+6+5+5+4+4+3+3+4 = 40 JP (fills 5 days x 8 JP cleanly!)

  const teachers: Teacher[] = [
    {
      id: 'guru_01',
      code: 'G01',
      name: 'H. Rahmat Hidayat, S.Ag.',
      nip: '19740315 200012 1 003',
      subjectIds: ['mapel_pai'],
      maxJpPerWeek: 24,
      unavailableSlots: ['Jumat|slot_7', 'Jumat|slot_8'],
      notes: 'Koordinator Keagamaan',
    },
    {
      id: 'guru_02',
      code: 'G02',
      name: 'Dewi Kartika, S.Pd.',
      nip: '19820719 200902 2 006',
      subjectIds: ['mapel_pkn', 'mapel_ips'],
      maxJpPerWeek: 28,
      unavailableSlots: ['Senin|slot_1'],
      notes: 'Multi-mapel: PPKn & IPS',
    },
    {
      id: 'guru_03',
      code: 'G03',
      name: 'Bambang Sutrisno, S.Pd.',
      nip: '19781022 200604 1 009',
      subjectIds: ['mapel_bind'],
      maxJpPerWeek: 26,
      unavailableSlots: [],
      notes: '',
    },
    {
      id: 'guru_04',
      code: 'G04',
      name: 'Siti Aminah, S.Pd.',
      nip: '19850411 201001 2 014',
      subjectIds: ['mapel_bind', 'mapel_sbk'],
      maxJpPerWeek: 26,
      unavailableSlots: ['Kamis|slot_7', 'Kamis|slot_8'],
      notes: 'Multi-mapel: Bahasa Indonesia & Seni Budaya',
    },
    {
      id: 'guru_05',
      code: 'G05',
      name: 'Andi Pratama, M.Pd.',
      nip: '19830109 200801 1 005',
      subjectIds: ['mapel_mtk', 'mapel_inf'],
      maxJpPerWeek: 28,
      unavailableSlots: [],
      notes: 'Multi-mapel: Matematika & Informatika',
    },
    {
      id: 'guru_06',
      code: 'G06',
      name: 'Nurlaila Sari, S.Si.',
      nip: '19890625 201503 2 002',
      subjectIds: ['mapel_ipa', 'mapel_mtk'],
      maxJpPerWeek: 28,
      unavailableSlots: ['Selasa|slot_1'],
      notes: 'Multi-mapel: IPA & Matematika',
    },
    {
      id: 'guru_07',
      code: 'G07',
      name: 'Dr. Eko Wahyudi, S.Pd.',
      nip: '19761203 200312 1 004',
      subjectIds: ['mapel_ipa'],
      maxJpPerWeek: 24,
      unavailableSlots: [],
      notes: 'Kepala Lab IPA',
    },
    {
      id: 'guru_08',
      code: 'G08',
      name: 'Rina Marlina, S.Pd.',
      nip: '19870914 201101 2 008',
      subjectIds: ['mapel_ips', 'mapel_pkn'],
      maxJpPerWeek: 26,
      unavailableSlots: ['Rabu|slot_8'],
      notes: 'Multi-mapel: IPS & PPKn',
    },
    {
      id: 'guru_09',
      code: 'G09',
      name: 'Fajar Nugroho, S.Pd.',
      nip: '19910218 201903 1 001',
      subjectIds: ['mapel_bing'],
      maxJpPerWeek: 24,
      unavailableSlots: [],
      notes: '',
    },
    {
      id: 'guru_10',
      code: 'G10',
      name: 'Hendra Gunawan, S.Or.',
      nip: '19840830 201001 1 011',
      subjectIds: ['mapel_pjok'],
      maxJpPerWeek: 24,
      unavailableSlots: [],
      notes: 'Pembina Olahraga',
    },
    {
      id: 'guru_11',
      code: 'G11',
      name: 'Taufik Rahman, S.Kom.',
      nip: '19930512 202012 1 005',
      subjectIds: ['mapel_inf', 'mapel_sbk'],
      maxJpPerWeek: 26,
      unavailableSlots: ['Senin|slot_7', 'Senin|slot_8'],
      notes: 'Multi-mapel: Informatika & Seni Budaya/Prakarya',
    },
    {
      id: 'guru_12',
      code: 'G12',
      name: 'Lestari Putri, S.Sn.',
      nip: '19901127 201802 2 004',
      subjectIds: ['mapel_sbk', 'mapel_bing'],
      maxJpPerWeek: 26,
      unavailableSlots: [],
      notes: 'Multi-mapel: Seni Budaya & Bahasa Inggris',
    },
  ];

  const classrooms: Classroom[] = [
    { id: 'kelas_7a', name: 'VII-A', grade: 'VII', roomName: 'R.01', homeroomTeacherId: 'guru_03' },
    { id: 'kelas_7b', name: 'VII-B', grade: 'VII', roomName: 'R.02', homeroomTeacherId: 'guru_04' },
    { id: 'kelas_8a', name: 'VIII-A', grade: 'VIII', roomName: 'R.03', homeroomTeacherId: 'guru_05' },
    { id: 'kelas_8b', name: 'VIII-B', grade: 'VIII', roomName: 'R.04', homeroomTeacherId: 'guru_06' },
    { id: 'kelas_9a', name: 'IX-A', grade: 'IX', roomName: 'R.05', homeroomTeacherId: 'guru_08' },
  ];

  // Build exact balanced assignments (5 classes × 40 JP = 200 JP total)
  const assignments: Assignment[] = [];
  const add = (classId: string, subjectId: string, teacherId: string, jpPerWeek: number, roomOverride = '') => {
    assignments.push({
      id: `asg_${classId}_${subjectId}`,
      classId,
      subjectId,
      teacherId,
      jpPerWeek,
      roomOverride,
    });
  };

  // VII-A (40 JP)
  add('kelas_7a', 'mapel_pai', 'guru_01', 3);
  add('kelas_7a', 'mapel_pkn', 'guru_02', 3);
  add('kelas_7a', 'mapel_bind', 'guru_03', 6);
  add('kelas_7a', 'mapel_mtk', 'guru_05', 5);
  add('kelas_7a', 'mapel_ipa', 'guru_06', 5, 'Lab IPA');
  add('kelas_7a', 'mapel_ips', 'guru_08', 4);
  add('kelas_7a', 'mapel_bing', 'guru_09', 4);
  add('kelas_7a', 'mapel_pjok', 'guru_10', 3, 'Lapangan');
  add('kelas_7a', 'mapel_inf', 'guru_11', 3, 'Lab Komputer');
  add('kelas_7a', 'mapel_sbk', 'guru_12', 4);

  // VII-B (40 JP)
  add('kelas_7b', 'mapel_pai', 'guru_01', 3);
  add('kelas_7b', 'mapel_pkn', 'guru_02', 3);
  add('kelas_7b', 'mapel_bind', 'guru_04', 6);
  add('kelas_7b', 'mapel_mtk', 'guru_05', 5);
  add('kelas_7b', 'mapel_ipa', 'guru_06', 5, 'Lab IPA');
  add('kelas_7b', 'mapel_ips', 'guru_08', 4);
  add('kelas_7b', 'mapel_bing', 'guru_09', 4);
  add('kelas_7b', 'mapel_pjok', 'guru_10', 3, 'Lapangan');
  add('kelas_7b', 'mapel_inf', 'guru_11', 3, 'Lab Komputer');
  add('kelas_7b', 'mapel_sbk', 'guru_12', 4);

  // VIII-A (40 JP)
  add('kelas_8a', 'mapel_pai', 'guru_01', 3);
  add('kelas_8a', 'mapel_pkn', 'guru_02', 3);
  add('kelas_8a', 'mapel_bind', 'guru_03', 6);
  add('kelas_8a', 'mapel_mtk', 'guru_05', 5);
  add('kelas_8a', 'mapel_ipa', 'guru_07', 5, 'Lab IPA');
  add('kelas_8a', 'mapel_ips', 'guru_08', 4);
  add('kelas_8a', 'mapel_bing', 'guru_09', 4);
  add('kelas_8a', 'mapel_pjok', 'guru_10', 3, 'Lapangan');
  add('kelas_8a', 'mapel_inf', 'guru_11', 3, 'Lab Komputer');
  add('kelas_8a', 'mapel_sbk', 'guru_04', 4);

  // VIII-B (40 JP)
  add('kelas_8b', 'mapel_pai', 'guru_01', 3);
  add('kelas_8b', 'mapel_pkn', 'guru_08', 3);
  add('kelas_8b', 'mapel_bind', 'guru_04', 6);
  add('kelas_8b', 'mapel_mtk', 'guru_06', 5);
  add('kelas_8b', 'mapel_ipa', 'guru_07', 5, 'Lab IPA');
  add('kelas_8b', 'mapel_ips', 'guru_02', 4);
  add('kelas_8b', 'mapel_bing', 'guru_09', 4);
  add('kelas_8b', 'mapel_pjok', 'guru_10', 3, 'Lapangan');
  add('kelas_8b', 'mapel_inf', 'guru_05', 3, 'Lab Komputer');
  add('kelas_8b', 'mapel_sbk', 'guru_12', 4);

  // IX-A (40 JP)
  add('kelas_9a', 'mapel_pai', 'guru_01', 3);
  add('kelas_9a', 'mapel_pkn', 'guru_08', 3);
  add('kelas_9a', 'mapel_bind', 'guru_03', 6);
  add('kelas_9a', 'mapel_mtk', 'guru_06', 5);
  add('kelas_9a', 'mapel_ipa', 'guru_07', 5, 'Lab IPA');
  add('kelas_9a', 'mapel_ips', 'guru_02', 4);
  add('kelas_9a', 'mapel_bing', 'guru_12', 4);
  add('kelas_9a', 'mapel_pjok', 'guru_10', 3, 'Lapangan');
  add('kelas_9a', 'mapel_inf', 'guru_05', 3, 'Lab Komputer');
  add('kelas_9a', 'mapel_sbk', 'guru_11', 4);

  return {
    school,
    subjects,
    teachers,
    classrooms,
    assignments,
    schedule: {},
  };
}

export function cloneNewId(prefix: string): string {
  return generateId(prefix);
}
