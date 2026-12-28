import * as XLSX from 'xlsx';
import {
  Subject,
  SubjectColorKey,
  SUBJECT_COLOR_STYLES,
  Teacher,
  generateId,
  getPresetRoomForSubject,
} from '../types';

const COLOR_KEYS = Object.keys(SUBJECT_COLOR_STYLES) as SubjectColorKey[];

const SUBJECT_CODE_HINTS: Array<{ match: RegExp; code: string; jp: number }> = [
  { match: /pendidikan agama islam|\bpai\b/i, code: 'PAI', jp: 3 },
  { match: /pendidikan pancasila|\bppkn\b|\bpkn\b/i, code: 'PPKN', jp: 3 },
  { match: /bahasa indonesia|\bb\.?\s*indonesia\b|\bbind?\b/i, code: 'BIN', jp: 6 },
  { match: /bahasa inggris|\bb\.?\s*inggris\b|\bbing?\b/i, code: 'BIG', jp: 4 },
  { match: /matematika|\bmtk\b/i, code: 'MTK', jp: 5 },
  { match: /ilmu pengetahuan alam|\bipa\b/i, code: 'IPA', jp: 5 },
  { match: /ilmu pengetahuan sosial|\bips\b/i, code: 'IPS', jp: 4 },
  { match: /informatika|\btik\b/i, code: 'INF', jp: 3 },
  { match: /seni budaya|prakarya|\bsbk\b|\bsbp\b/i, code: 'SBK', jp: 3 },
  { match: /penjas|pjok|olahraga|pendidikan jasmani/i, code: 'PJOK', jp: 3 },
  { match: /bimbingan konseling|\bbk\b/i, code: 'BK', jp: 2 },
  { match: /bahasa jawa|\bb\.?\s*jawa\b/i, code: 'BJW', jp: 2 },
  { match: /bahasa sunda|\bb\.?\s*sunda\b/i, code: 'BSD', jp: 2 },
  { match: /bahasa arab|\bb\.?\s*arab\b/i, code: 'BAR', jp: 2 },
  { match: /fiqih|fikih/i, code: 'FQH', jp: 2 },
  { match: /akidah|aqidah/i, code: 'AKD', jp: 2 },
  { match: /sejarah kebudayaan islam|\bski\b/i, code: 'SKI', jp: 2 },
  { match: /fisika/i, code: 'FIS', jp: 4 },
  { match: /kimia/i, code: 'KIM', jp: 4 },
  { match: /biologi/i, code: 'BIO', jp: 4 },
  { match: /ekonomi/i, code: 'EKO', jp: 4 },
  { match: /sosiologi/i, code: 'SOS', jp: 3 },
  { match: /geografi/i, code: 'GEO', jp: 3 },
  { match: /sejarah/i, code: 'SEJ', jp: 3 },
];

export interface TeacherImportPreview {
  newSubjects: Subject[];
  teachersToCreate: Teacher[];
  teachersToUpdate: Teacher[];
  warnings: string[];
  totalRows: number;
  skippedRows: number;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normHeaders = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const nc = normalizeHeader(cand);
    const exact = normHeaders.indexOf(nc);
    if (exact >= 0) return exact;
  }
  for (const cand of candidates) {
    const nc = normalizeHeader(cand);
    const partial = normHeaders.findIndex((h) => h.includes(nc) || (nc.length >= 3 && nc.includes(h) && h.length >= 3));
    if (partial >= 0) return partial;
  }
  return -1;
}

function generateSubjectCode(name: string, usedCodes: Set<string>): { code: string; defaultJp: number } {
  const hint = SUBJECT_CODE_HINTS.find((h) => h.match.test(name));
  let base = hint?.code;
  const defaultJp = hint?.jp || 2;
  if (!base) {
    const words = name
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length >= 2) {
      base = words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
    } else if (words.length === 1) {
      base = words[0].toUpperCase().slice(0, 4);
    } else {
      base = 'MPL';
    }
  }
  let candidate = base.slice(0, 8);
  let suffix = 2;
  while (usedCodes.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 6)}${suffix}`;
    suffix += 1;
  }
  usedCodes.add(candidate.toLowerCase());
  return { code: candidate, defaultJp };
}

function splitSubjectNames(raw: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;|\n/]+/)) {
    const cleaned = part.trim().replace(/\s+/g, ' ');
    if (!cleaned || cleaned === '-') continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

export function downloadTeacherImportTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = [
    ['Kode Guru', 'Nama Guru', 'NIP', 'Mata Pelajaran', 'Maks JP', 'Catatan'],
    ['G01', 'Budi Santoso, S.Pd.', '198204122009021001', 'Matematika, Informatika', 28, 'Contoh multi-mapel dalam satu sel'],
    ['G02', 'Siti Rahmawati, M.Pd.', '198508192010012004', 'Bahasa Indonesia', 28, ''],
    ['G02', 'Siti Rahmawati, M.Pd.', '198508192010012004', 'Seni Budaya & Prakarya', 28, 'Baris kedua otomatis digabung ke guru yang sama'],
    ['G03', 'Ahmad Fauzi, S.Si.', '199001052019031002', 'IPA', 24, 'Koordinator Lab IPA'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 22 }, { wch: 30 }, { wch: 10 }, { wch: 38 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Template Guru');
  XLSX.writeFile(wb, 'Template_Impor_Guru_Mapel.xlsx');
}

export async function parseTeacherImportFile(
  file: File,
  existingTeachers: Teacher[],
  existingSubjects: Subject[],
  globalMaxJp: number
): Promise<TeacherImportPreview> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    return {
      newSubjects: [],
      teachersToCreate: [],
      teachersToUpdate: [],
      warnings: ['File tidak memiliki lembar kerja (sheet) yang dapat dibaca.'],
      totalRows: 0,
      skippedRows: 0,
    };
  }

  const ws = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  if (rawRows.length < 2) {
    return {
      newSubjects: [],
      teachersToCreate: [],
      teachersToUpdate: [],
      warnings: ['File harus memiliki minimal 1 baris header dan 1 baris data guru.'],
      totalRows: 0,
      skippedRows: 0,
    };
  }

  // Detect header row within first 5 rows
  let headerRowIdx = 0;
  for (let r = 0; r < Math.min(5, rawRows.length); r++) {
    const cells = (rawRows[r] || []).map((c) => String(c || ''));
    const hasName = findColumnIndex(cells, ['nama guru', 'nama lengkap', 'nama', 'guru', 'teacher', 'name']) >= 0;
    if (hasName) {
      headerRowIdx = r;
      break;
    }
  }

  const headers = (rawRows[headerRowIdx] || []).map((c) => String(c || ''));
  const colName = findColumnIndex(headers, ['nama guru', 'nama lengkap', 'nama', 'guru', 'teacher', 'name']);
  const colCode = findColumnIndex(headers, ['kode guru', 'kode', 'code', 'id guru']);
  const colNip = findColumnIndex(headers, ['nip', 'nuptk', 'nik']);
  const colSubjects = findColumnIndex(headers, ['mata pelajaran', 'mapel', 'bidang studi', 'mengampu', 'subject', 'subjects']);
  const colMaxJp = findColumnIndex(headers, ['maks jp', 'max jp', 'maksimal jp', 'batas jp', 'beban maksimal', 'beban jp']);
  const colNotes = findColumnIndex(headers, ['catatan', 'keterangan', 'tugas tambahan', 'notes']);

  const warnings: string[] = [];
  if (colName < 0) {
    return {
      newSubjects: [],
      teachersToCreate: [],
      teachersToUpdate: [],
      warnings: ['Kolom "Nama Guru" tidak ditemukan. Gunakan template atau pastikan header memuat kata "Nama Guru".'],
      totalRows: rawRows.length - headerRowIdx - 1,
      skippedRows: rawRows.length - headerRowIdx - 1,
    };
  }
  if (colSubjects < 0) {
    warnings.push('Kolom "Mata Pelajaran / Mapel" tidak terdeteksi — guru akan diimpor tanpa mapel terlebih dahulu.');
  }

  // Index existing subjects
  const subjectByKey = new Map<string, Subject>();
  const usedSubjectCodes = new Set<string>();
  for (const s of existingSubjects) {
    subjectByKey.set(s.name.trim().toLowerCase(), s);
    subjectByKey.set(s.code.trim().toLowerCase(), s);
    usedSubjectCodes.add(s.code.trim().toLowerCase());
  }
  const newSubjects: Subject[] = [];

  const resolveOrCreateSubject = (rawName: string): Subject => {
    const trimmed = rawName.trim();
    const low = trimmed.toLowerCase();
    const found = subjectByKey.get(low);
    if (found) return found;

    // Also try alias matching against existing subjects (e.g. "B. Indonesia" -> "Bahasa Indonesia"),
    // without swallowing distinct compound names like "Prakarya Robotik".
    const hint = SUBJECT_CODE_HINTS.find((h) => {
      const m = trimmed.match(h.match);
      if (!m) return false;
      const ratio = m[0].replace(/\s+/g, '').length / Math.max(1, trimmed.replace(/\s+/g, '').length);
      return ratio >= 0.75;
    });
    if (hint) {
      const byHintCode = subjectByKey.get(hint.code.toLowerCase());
      if (byHintCode) return byHintCode;
    }

    const { code, defaultJp } = generateSubjectCode(trimmed, usedSubjectCodes);
    const presetRoom = getPresetRoomForSubject({ code, name: trimmed });
    const created: Subject = {
      id: generateId('mapel'),
      code,
      name: trimmed.slice(0, 120),
      defaultJp,
      colorKey: COLOR_KEYS[(existingSubjects.length + newSubjects.length) % COLOR_KEYS.length],
      requiresSpecialRoom: Boolean(presetRoom),
      defaultRoomName: presetRoom || '',
    };
    newSubjects.push(created);
    subjectByKey.set(low, created);
    subjectByKey.set(code.toLowerCase(), created);
    return created;
  };

  // Index existing teachers by NIP, code, and normalized name
  const existingByNip = new Map<string, Teacher>();
  const existingByCode = new Map<string, Teacher>();
  const existingByName = new Map<string, Teacher>();
  const usedTeacherCodes = new Set<string>();
  for (const t of existingTeachers) {
    const nipClean = t.nip.replace(/\s+/g, '').trim();
    if (nipClean && nipClean !== '-') existingByNip.set(nipClean, t);
    existingByCode.set(t.code.trim().toLowerCase(), t);
    existingByName.set(t.name.trim().toLowerCase(), t);
    usedTeacherCodes.add(t.code.trim().toLowerCase());
  }

  const nextTeacherCode = (): string => {
    let idx = existingTeachers.length + 1;
    let code = `G${String(idx).padStart(2, '0')}`;
    while (usedTeacherCodes.has(code.toLowerCase())) {
      idx += 1;
      code = `G${String(idx).padStart(2, '0')}`;
    }
    usedTeacherCodes.add(code.toLowerCase());
    return code;
  };

  const createdMap = new Map<string, Teacher>();
  const updatedMap = new Map<string, Teacher>();
  const pendingByIdentity = new Map<string, Teacher>();
  let totalRows = 0;
  let skippedRows = 0;

  for (let r = headerRowIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const name = String(row[colName] ?? '').trim().slice(0, 120);
    const allEmpty = row.every((c) => String(c ?? '').trim() === '');
    if (allEmpty) continue;
    totalRows += 1;

    if (!name) {
      skippedRows += 1;
      warnings.push(`Baris ${r + 1}: Nama guru kosong, dilewati.`);
      continue;
    }

    const rawCode = colCode >= 0 ? String(row[colCode] ?? '').trim().toUpperCase().slice(0, 16) : '';
    const rawNip = colNip >= 0 ? String(row[colNip] ?? '').replace(/\.0$/, '').trim().slice(0, 40) : '';
    const nipKey = rawNip && rawNip !== '-' ? rawNip.replace(/\s+/g, '') : '';
    const rawSubj = colSubjects >= 0 ? String(row[colSubjects] ?? '').trim() : '';
    const rawMax = colMaxJp >= 0 ? Number(row[colMaxJp]) : NaN;
    const maxJpVal = Number.isFinite(rawMax) && rawMax >= 1 && rawMax <= 60 ? Math.round(rawMax) : globalMaxJp || 28;
    const rawNotes = colNotes >= 0 ? String(row[colNotes] ?? '').trim().slice(0, 240) : '';

    const subjectNames = splitSubjectNames(rawSubj);
    const resolvedSubjIds = subjectNames.map((sn) => resolveOrCreateSubject(sn).id);

    const existingMatch =
      (nipKey ? existingByNip.get(nipKey) : undefined) ||
      (rawCode ? existingByCode.get(rawCode.toLowerCase()) : undefined) ||
      existingByName.get(name.toLowerCase());

    if (existingMatch) {
      const base = updatedMap.get(existingMatch.id) || {
        ...existingMatch,
        subjectIds: [...existingMatch.subjectIds],
      };
      const mergedSubjects = Array.from(new Set([...base.subjectIds, ...resolvedSubjIds])).slice(0, 15);
      base.subjectIds = mergedSubjects;
      if (!base.nip && rawNip && rawNip !== '-') base.nip = rawNip;
      if (!base.notes && rawNotes) base.notes = rawNotes;
      if (colMaxJp >= 0 && Number.isFinite(rawMax) && rawMax >= 1 && rawMax <= 60) {
        base.maxJpPerWeek = Math.round(rawMax);
      }
      updatedMap.set(existingMatch.id, base);
      continue;
    }

    const identityKey = nipKey ? `nip:${nipKey}` : rawCode ? `code:${rawCode.toLowerCase()}` : `name:${name.toLowerCase()}`;
    const pending = pendingByIdentity.get(identityKey) || pendingByIdentity.get(`name:${name.toLowerCase()}`);

    if (pending) {
      pending.subjectIds = Array.from(new Set([...pending.subjectIds, ...resolvedSubjIds])).slice(0, 15);
      if (!pending.nip && rawNip && rawNip !== '-') pending.nip = rawNip;
      if (!pending.notes && rawNotes) pending.notes = rawNotes;
      continue;
    }

    let finalCode = rawCode;
    if (!finalCode || usedTeacherCodes.has(finalCode.toLowerCase())) {
      finalCode = nextTeacherCode();
    } else {
      usedTeacherCodes.add(finalCode.toLowerCase());
    }

    const teacher: Teacher = {
      id: generateId('guru'),
      code: finalCode,
      name,
      nip: rawNip === '-' ? '' : rawNip,
      subjectIds: resolvedSubjIds.slice(0, 15),
      maxJpPerWeek: maxJpVal,
      unavailableSlots: [],
      notes: rawNotes,
    };
    createdMap.set(teacher.id, teacher);
    pendingByIdentity.set(identityKey, teacher);
    pendingByIdentity.set(`name:${name.toLowerCase()}`, teacher);
  }

  return {
    newSubjects,
    teachersToCreate: Array.from(createdMap.values()),
    teachersToUpdate: Array.from(updatedMap.values()),
    warnings,
    totalRows,
    skippedRows,
  };
}
