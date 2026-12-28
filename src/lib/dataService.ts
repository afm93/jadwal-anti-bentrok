import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  Assignment,
  Classroom,
  ScheduleCell,
  ScheduleGrid,
  SchoolConfig,
  SchoolDataState,
  Subject,
  Teacher,
  sanitizeId,
} from '../types';

const LOCAL_STORAGE_KEY = 'jadwal_anti_bentrok_local_v1';
export const DEFAULT_SCHOOL_ID = 'utama';

export function loadLocalState(): SchoolDataState | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SchoolDataState;
  } catch {
    return null;
  }
}

export function saveLocalState(state: SchoolDataState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearLocalState(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getUserSchoolId(uid: string): string {
  return sanitizeId(`sch_${uid.slice(0, 24)}`);
}

export async function ensureUserProfile(uid: string, displayName: string, email: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (displayName || 'Pengguna Sekolah').slice(0, 120),
        email: (email || '').slice(0, 180),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          uid,
          displayName: (displayName || 'Pengguna Sekolah').slice(0, 120),
          email: (email || '').slice(0, 180),
          createdAt: snap.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSchoolFromFirestore(uid: string): Promise<SchoolDataState | null> {
  const schoolId = getUserSchoolId(uid);
  const schoolPath = `schools/${schoolId}`;
  try {
    const schoolSnap = await getDoc(doc(db, 'schools', schoolId));
    if (!schoolSnap.exists()) {
      return null;
    }
    const sData = schoolSnap.data();
    const school: SchoolConfig = {
      id: schoolId,
      ownerId: uid,
      name: String(sData.name || ''),
      npsn: String(sData.npsn || ''),
      address: String(sData.address || ''),
      city: String(sData.city || ''),
      headmasterName: String(sData.headmasterName || ''),
      headmasterNip: String(sData.headmasterNip || ''),
      curriculumHeadName: String(sData.curriculumHeadName || ''),
      curriculumHeadNip: String(sData.curriculumHeadNip || ''),
      academicYear: String(sData.academicYear || '2026/2027'),
      semester: sData.semester === 'Genap' ? 'Genap' : 'Ganjil',
      globalMaxJpPerTeacher: Number(sData.globalMaxJpPerTeacher || 30),
      activeDays: Array.isArray(sData.activeDays) ? sData.activeDays : ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'],
      jpDurationMinutes: Number(sData.jpDurationMinutes || 40),
      timeSlots: Array.isArray(sData.timeSlots) ? sData.timeSlots : [],
      daySchedules: sData.daySchedules && typeof sData.daySchedules === 'object' ? sData.daySchedules : undefined,
    };

    const [subjSnap, teachSnap, classSnap, asgSnap, schedSnap] = await Promise.all([
      getDocs(query(collection(db, schoolPath, 'subjects'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, schoolPath, 'teachers'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, schoolPath, 'classrooms'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, schoolPath, 'assignments'), where('ownerId', '==', uid), limit(500))),
      getDocs(query(collection(db, schoolPath, 'classSchedules'), where('ownerId', '==', uid), limit(100))),
    ]);

    const subjects: Subject[] = subjSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        code: String(x.code || ''),
        name: String(x.name || ''),
        defaultJp: Number(x.defaultJp || 2),
        colorKey: (x.colorKey || 'teal') as Subject['colorKey'],
        requiresSpecialRoom: Boolean(x.requiresSpecialRoom),
        defaultRoomName: String(x.defaultRoomName || ''),
      };
    });

    const teachers: Teacher[] = teachSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        code: String(x.code || ''),
        name: String(x.name || ''),
        nip: String(x.nip || ''),
        subjectIds: Array.isArray(x.subjectIds) ? x.subjectIds : [],
        maxJpPerWeek: Number(x.maxJpPerWeek || 24),
        unavailableSlots: Array.isArray(x.unavailableSlots) ? x.unavailableSlots : [],
        notes: String(x.notes || ''),
      };
    });

    const classrooms: Classroom[] = classSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: String(x.name || ''),
        grade: String(x.grade || 'VII'),
        roomName: String(x.roomName || ''),
        homeroomTeacherId: String(x.homeroomTeacherId || ''),
      };
    });

    const assignments: Assignment[] = asgSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        classId: String(x.classId || ''),
        subjectId: String(x.subjectId || ''),
        teacherId: String(x.teacherId || ''),
        jpPerWeek: Number(x.jpPerWeek || 2),
        roomOverride: String(x.roomOverride || ''),
      };
    });

    const schedule: ScheduleGrid = {};
    const scheduleWeek2: ScheduleGrid = {};
    let hasWeek2 = false;
    schedSnap.docs.forEach((d) => {
      const x = d.data();
      schedule[d.id] = (x.entries || {}) as Record<string, ScheduleCell>;
      if (x.entriesWeek2 && typeof x.entriesWeek2 === 'object') {
        const w2 = x.entriesWeek2 as Record<string, ScheduleCell>;
        scheduleWeek2[d.id] = w2;
        if (Object.keys(w2).length > 0) hasWeek2 = true;
      }
    });

    return {
      school,
      subjects,
      teachers,
      classrooms,
      assignments,
      schedule,
      ...(hasWeek2 ? { scheduleWeek2 } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, schoolPath);
  }
}

export async function saveSchoolConfig(uid: string, school: SchoolConfig): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const path = `schools/${schoolId}`;
  try {
    const ref = doc(db, 'schools', schoolId);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      name: school.name.slice(0, 160) || 'Sekolah',
      npsn: (school.npsn || '').slice(0, 32),
      address: (school.address || '').slice(0, 300),
      city: (school.city || '').slice(0, 80),
      headmasterName: (school.headmasterName || '').slice(0, 120),
      headmasterNip: (school.headmasterNip || '').slice(0, 40),
      curriculumHeadName: (school.curriculumHeadName || '').slice(0, 120),
      curriculumHeadNip: (school.curriculumHeadNip || '').slice(0, 40),
      academicYear: (school.academicYear || '2026/2027').slice(0, 32),
      semester: school.semester === 'Genap' ? 'Genap' : 'Ganjil',
      globalMaxJpPerTeacher: Math.max(1, Math.min(60, Math.round(school.globalMaxJpPerTeacher || 30))),
      activeDays: school.activeDays.slice(0, 7),
      jpDurationMinutes: Math.max(15, Math.min(120, Math.round(school.jpDurationMinutes || 40))),
      timeSlots: school.timeSlots.slice(0, 20),
      ...(school.daySchedules ? { daySchedules: school.daySchedules } : {}),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: snap.data().createdAt });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSubjectDoc(uid: string, subject: Subject): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(subject.id);
  const path = `schools/${schoolId}/subjects/${id}`;
  try {
    const ref = doc(db, 'schools', schoolId, 'subjects', id);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      schoolId,
      code: subject.code.slice(0, 16),
      name: subject.name.slice(0, 120),
      defaultJp: Math.max(1, Math.min(20, Math.round(subject.defaultJp || 2))),
      colorKey: subject.colorKey.slice(0, 24),
      requiresSpecialRoom: Boolean(subject.requiresSpecialRoom),
      defaultRoomName: (subject.defaultRoomName || '').slice(0, 64),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: snap.data().createdAt });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSubjectDoc(uid: string, subjectId: string): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(subjectId);
  const path = `schools/${schoolId}/subjects/${id}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'subjects', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTeacherDoc(uid: string, teacher: Teacher): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(teacher.id);
  const path = `schools/${schoolId}/teachers/${id}`;
  try {
    const ref = doc(db, 'schools', schoolId, 'teachers', id);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      schoolId,
      code: teacher.code.slice(0, 16),
      name: teacher.name.slice(0, 120),
      nip: (teacher.nip || '').slice(0, 40),
      subjectIds: teacher.subjectIds.slice(0, 15),
      maxJpPerWeek: Math.max(1, Math.min(60, Math.round(teacher.maxJpPerWeek || 24))),
      unavailableSlots: teacher.unavailableSlots.slice(0, 120),
      notes: (teacher.notes || '').slice(0, 240),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: snap.data().createdAt });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTeacherDoc(uid: string, teacherId: string): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(teacherId);
  const path = `schools/${schoolId}/teachers/${id}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'teachers', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveClassroomDoc(uid: string, classroom: Classroom): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(classroom.id);
  const path = `schools/${schoolId}/classrooms/${id}`;
  try {
    const ref = doc(db, 'schools', schoolId, 'classrooms', id);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      schoolId,
      name: classroom.name.slice(0, 40),
      grade: classroom.grade.slice(0, 16),
      roomName: classroom.roomName.slice(0, 64),
      homeroomTeacherId: (classroom.homeroomTeacherId || '').slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: snap.data().createdAt });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteClassroomDoc(uid: string, classId: string): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(classId);
  const path = `schools/${schoolId}/classrooms/${id}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'classrooms', id));
    await deleteDoc(doc(db, 'schools', schoolId, 'classSchedules', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAssignmentDoc(uid: string, assignment: Assignment): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(assignment.id);
  const path = `schools/${schoolId}/assignments/${id}`;
  try {
    const ref = doc(db, 'schools', schoolId, 'assignments', id);
    const snap = await getDoc(ref);
    const payload = {
      ownerId: uid,
      schoolId,
      classId: sanitizeId(assignment.classId),
      subjectId: sanitizeId(assignment.subjectId),
      teacherId: assignment.teacherId ? sanitizeId(assignment.teacherId) : '',
      jpPerWeek: Math.max(1, Math.min(20, Math.round(assignment.jpPerWeek || 2))),
      roomOverride: (assignment.roomOverride || '').slice(0, 64),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: snap.data().createdAt });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAssignmentDoc(uid: string, assignmentId: string): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(assignmentId);
  const path = `schools/${schoolId}/assignments/${id}`;
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'assignments', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSingleClassSchedule(
  uid: string,
  classId: string,
  entries: Record<string, ScheduleCell>,
  entriesWeek2?: Record<string, ScheduleCell>
): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const id = sanitizeId(classId);
  const path = `schools/${schoolId}/classSchedules/${id}`;
  try {
    await setDoc(doc(db, 'schools', schoolId, 'classSchedules', id), {
      ownerId: uid,
      schoolId,
      classId: id,
      entries,
      ...(entriesWeek2 && Object.keys(entriesWeek2).length > 0 ? { entriesWeek2 } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAllClassSchedules(
  uid: string,
  classrooms: Classroom[],
  schedule: ScheduleGrid,
  scheduleWeek2?: ScheduleGrid
): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const path = `schools/${schoolId}/classSchedules`;
  try {
    const batch = writeBatch(db);
    for (const cls of classrooms) {
      const id = sanitizeId(cls.id);
      const w2 = scheduleWeek2?.[cls.id];
      batch.set(doc(db, 'schools', schoolId, 'classSchedules', id), {
        ownerId: uid,
        schoolId,
        classId: id,
        entries: schedule[cls.id] || {},
        ...(w2 && Object.keys(w2).length > 0 ? { entriesWeek2: w2 } : {}),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveImportedTeachersAndSubjects(
  uid: string,
  newSubjects: Subject[],
  teachersToUpsert: Teacher[]
): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const schoolPath = `schools/${schoolId}`;
  try {
    const batch = writeBatch(db);
    for (const s of newSubjects) {
      const id = sanitizeId(s.id);
      batch.set(doc(db, schoolPath, 'subjects', id), {
        ownerId: uid,
        schoolId,
        code: s.code.slice(0, 16),
        name: s.name.slice(0, 120),
        defaultJp: Math.max(1, Math.min(20, Math.round(s.defaultJp || 2))),
        colorKey: s.colorKey.slice(0, 24),
        requiresSpecialRoom: Boolean(s.requiresSpecialRoom),
        defaultRoomName: (s.defaultRoomName || '').slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const t of teachersToUpsert) {
      const id = sanitizeId(t.id);
      const ref = doc(db, schoolPath, 'teachers', id);
      const snap = await getDoc(ref);
      const payload = {
        ownerId: uid,
        schoolId,
        code: t.code.slice(0, 16),
        name: t.name.slice(0, 120),
        nip: (t.nip || '').slice(0, 40),
        subjectIds: t.subjectIds.slice(0, 15),
        maxJpPerWeek: Math.max(1, Math.min(60, Math.round(t.maxJpPerWeek || 24))),
        unavailableSlots: t.unavailableSlots.slice(0, 120),
        notes: (t.notes || '').slice(0, 240),
        createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(ref, payload);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, schoolPath);
  }
}

export async function saveEntireStateToFirestore(uid: string, state: SchoolDataState): Promise<void> {
  const schoolId = getUserSchoolId(uid);
  const schoolPath = `schools/${schoolId}`;
  try {
    await saveSchoolConfig(uid, state.school);
    const [oldSubj, oldTeach, oldCls, oldAsg, oldSched] = await Promise.all([
      getDocs(query(collection(db, schoolPath, 'subjects'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, schoolPath, 'teachers'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, schoolPath, 'classrooms'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, schoolPath, 'assignments'), where('ownerId', '==', uid), limit(500))),
      getDocs(query(collection(db, schoolPath, 'classSchedules'), where('ownerId', '==', uid), limit(100))),
    ]);

    const batch = writeBatch(db);
    // Delete removed records
    const subjIds = new Set(state.subjects.map((x) => sanitizeId(x.id)));
    const teachIds = new Set(state.teachers.map((x) => sanitizeId(x.id)));
    const clsIds = new Set(state.classrooms.map((x) => sanitizeId(x.id)));
    const asgIds = new Set(state.assignments.map((x) => sanitizeId(x.id)));

    oldSubj.docs.forEach((d) => { if (!subjIds.has(d.id)) batch.delete(d.ref); });
    oldTeach.docs.forEach((d) => { if (!teachIds.has(d.id)) batch.delete(d.ref); });
    oldCls.docs.forEach((d) => { if (!clsIds.has(d.id)) batch.delete(d.ref); });
    oldAsg.docs.forEach((d) => { if (!asgIds.has(d.id)) batch.delete(d.ref); });
    oldSched.docs.forEach((d) => { if (!clsIds.has(d.id)) batch.delete(d.ref); });

    // Upsert records
    for (const s of state.subjects) {
      const id = sanitizeId(s.id);
      batch.set(doc(db, schoolPath, 'subjects', id), {
        ownerId: uid,
        schoolId,
        code: s.code.slice(0, 16),
        name: s.name.slice(0, 120),
        defaultJp: Math.max(1, Math.min(20, Math.round(s.defaultJp || 2))),
        colorKey: s.colorKey.slice(0, 24),
        requiresSpecialRoom: Boolean(s.requiresSpecialRoom),
        defaultRoomName: (s.defaultRoomName || '').slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const t of state.teachers) {
      const id = sanitizeId(t.id);
      batch.set(doc(db, schoolPath, 'teachers', id), {
        ownerId: uid,
        schoolId,
        code: t.code.slice(0, 16),
        name: t.name.slice(0, 120),
        nip: (t.nip || '').slice(0, 40),
        subjectIds: t.subjectIds.slice(0, 15),
        maxJpPerWeek: Math.max(1, Math.min(60, Math.round(t.maxJpPerWeek || 24))),
        unavailableSlots: t.unavailableSlots.slice(0, 120),
        notes: (t.notes || '').slice(0, 240),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const c of state.classrooms) {
      const id = sanitizeId(c.id);
      batch.set(doc(db, schoolPath, 'classrooms', id), {
        ownerId: uid,
        schoolId,
        name: c.name.slice(0, 40),
        grade: c.grade.slice(0, 16),
        roomName: c.roomName.slice(0, 64),
        homeroomTeacherId: (c.homeroomTeacherId || '').slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const w2 = state.scheduleWeek2?.[c.id];
      batch.set(doc(db, schoolPath, 'classSchedules', id), {
        ownerId: uid,
        schoolId,
        classId: id,
        entries: state.schedule[c.id] || {},
        ...(w2 && Object.keys(w2).length > 0 ? { entriesWeek2: w2 } : {}),
        updatedAt: serverTimestamp(),
      });
    }
    for (const a of state.assignments) {
      const id = sanitizeId(a.id);
      batch.set(doc(db, schoolPath, 'assignments', id), {
        ownerId: uid,
        schoolId,
        classId: sanitizeId(a.classId),
        subjectId: sanitizeId(a.subjectId),
        teacherId: a.teacherId ? sanitizeId(a.teacherId) : '',
        jpPerWeek: Math.max(1, Math.min(20, Math.round(a.jpPerWeek || 2))),
        roomOverride: (a.roomOverride || '').slice(0, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, schoolPath);
  }
}
