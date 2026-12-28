import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Assignment,
  Classroom,
  ScheduleGrid,
  SchoolConfig,
  Subject,
  Teacher,
  makeSlotKey,
} from '../types';
import {
  getDayAlignedRows,
  getSlotsForDay,
  getSpecialRoomList,
  getTeacherLoadMap,
  getTeacherMaxJp,
  hasDifferentDayStructures,
} from './scheduler';

export type ExportViewMode = 'school' | 'class' | 'teacher' | 'subject' | 'room';

function safeFileName(str: string): string {
  return str.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 60);
}

export function exportScheduleToExcel(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  schedule: ScheduleGrid,
  weekLabel?: string
): void {
  const wb = XLSX.utils.book_new();
  const alignedRows = getDayAlignedRows(school);
  const diffDays = hasDifferentDayStructures(school);
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classrooms.map((c) => [c.id, c]));
  const loadMap = getTeacherLoadMap(school, teachers, assignments, schedule);

  // Sheet 1: Keseluruhan Sekolah
  const weekTag = weekLabel ? ` — ${weekLabel.toUpperCase()}` : '';
  const schoolRows: (string | number)[][] = [
    [school.name.toUpperCase()],
    [`JADWAL PELAJARAN KESELURUHAN${weekTag} — TAHUN PELAJARAN ${school.academicYear} (${school.semester})`],
    [],
    ['Hari', 'Jam / Slot', 'Waktu', ...classrooms.map((c) => `Kelas ${c.name} (${c.roomName})`)],
  ];

  for (const day of school.activeDays) {
    const daySlots = getSlotsForDay(school, day);
    for (const slot of daySlots) {
      const sk = makeSlotKey(day, slot.id);
      if (slot.type !== 'lesson') {
        schoolRows.push([
          day,
          slot.label,
          `${slot.startTime} - ${slot.endTime}`,
          ...classrooms.map(() => slot.label.toUpperCase()),
        ]);
        continue;
      }
      schoolRows.push([
        day,
        slot.jpNumber ? `Jam ke-${slot.jpNumber}` : slot.label,
        `${slot.startTime} - ${slot.endTime}`,
        ...classrooms.map((cls) => {
          const cell = schedule[cls.id]?.[sk];
          if (!cell) return '-';
          const subj = subjectById.get(cell.subjectId);
          const teach = teacherById.get(cell.teacherId);
          const rotTag = cell.isRotatedFallback ? ' [Rotasi]' : '';
          return `${subj?.code || '?'} - ${teach?.code || '?'}${cell.roomName && cell.roomName !== cls.roomName ? ` (${cell.roomName})` : ''}${rotTag}`;
        }),
      ]);
    }
  }
  const wsSchool = XLSX.utils.aoa_to_sheet(schoolRows);
  wsSchool['!cols'] = [{ wch: 11 }, { wch: 16 }, { wch: 15 }, ...classrooms.map(() => ({ wch: 20 }))];
  XLSX.utils.book_append_sheet(wb, wsSchool, 'Keseluruhan Sekolah');

  // Sheet 2: Per Kelas
  const classRows: (string | number)[][] = [
    [`JADWAL PER KELAS — ${school.name}`],
    [`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`],
    [],
  ];
  for (const cls of classrooms) {
    const wali = teacherById.get(cls.homeroomTeacherId);
    classRows.push([`KELAS: ${cls.name} | Ruang Utama: ${cls.roomName} | Wali Kelas: ${wali?.name || '-'}`]);
    classRows.push([diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]);
    for (const row of alignedRows) {
      const label = diffDays
        ? `Slot ${row.rowIndex + 1}`
        : `${row.label} (${row.startTime}-${row.endTime})`;
      if (row.isUniformBreak) {
        classRows.push([`${row.label} (${row.startTime}-${row.endTime})`, ...school.activeDays.map(() => row.label)]);
        continue;
      }
      classRows.push([
        label,
        ...school.activeDays.map((day) => {
          const slot = row.byDay[day];
          if (!slot) return '-';
          if (slot.type !== 'lesson') return `${slot.label} (${slot.startTime}-${slot.endTime})`;
          const prefix = diffDays ? `[${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} ${slot.startTime}] ` : '';
          const cell = schedule[cls.id]?.[makeSlotKey(day, slot.id)];
          if (!cell) return `${prefix}-`;
          const subj = subjectById.get(cell.subjectId);
          const teach = teacherById.get(cell.teacherId);
          return `${prefix}${subj?.name || '?'} (${teach?.code || '?'})`;
        }),
      ]);
    }
    classRows.push([]);
  }
  const wsClass = XLSX.utils.aoa_to_sheet(classRows);
  wsClass['!cols'] = [{ wch: 24 }, ...school.activeDays.map(() => ({ wch: 26 }))];
  XLSX.utils.book_append_sheet(wb, wsClass, 'Per Kelas');

  // Sheet 3: Per Guru
  const teacherRows: (string | number)[][] = [
    [`JADWAL PER GURU — ${school.name}`],
    [`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`],
    [],
  ];
  for (const t of teachers) {
    const load = loadMap.get(t.id);
    const subjNames = (load?.subjectIds || t.subjectIds)
      .map((sid) => subjectById.get(sid)?.name || sid)
      .join(', ');
    teacherRows.push([
      `GURU: ${t.code} - ${t.name} | NIP: ${t.nip || '-'} | Mapel: ${subjNames || '-'} | Beban: ${load?.scheduledJp || 0}/${load?.assignedJp || 0} JP (Maks ${getTeacherMaxJp(t, school)} JP)`,
    ]);
    teacherRows.push([diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]);
    for (const row of alignedRows) {
      const label = diffDays
        ? `Slot ${row.rowIndex + 1}`
        : `${row.label} (${row.startTime}-${row.endTime})`;
      if (row.isUniformBreak) {
        teacherRows.push([`${row.label} (${row.startTime}-${row.endTime})`, ...school.activeDays.map(() => row.label)]);
        continue;
      }
      teacherRows.push([
        label,
        ...school.activeDays.map((day) => {
          const slot = row.byDay[day];
          if (!slot) return '-';
          if (slot.type !== 'lesson') return `${slot.label} (${slot.startTime}-${slot.endTime})`;
          const prefix = diffDays ? `[${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} ${slot.startTime}] ` : '';
          const sk = makeSlotKey(day, slot.id);
          const found: string[] = [];
          for (const cls of classrooms) {
            const cell = schedule[cls.id]?.[sk];
            if (cell?.teacherId === t.id) {
              const subj = subjectById.get(cell.subjectId);
              found.push(`${cls.name} · ${subj?.code || '?'}`);
            }
          }
          if (found.length > 0) return `${prefix}${found.join(' | ')}`;
          if (t.unavailableSlots.includes(sk)) return `${prefix}TIDAK TERSEDIA`;
          return `${prefix}-`;
        }),
      ]);
    }
    teacherRows.push([]);
  }
  const wsTeacher = XLSX.utils.aoa_to_sheet(teacherRows);
  wsTeacher['!cols'] = [{ wch: 24 }, ...school.activeDays.map(() => ({ wch: 24 }))];
  XLSX.utils.book_append_sheet(wb, wsTeacher, 'Per Guru');

  // Sheet 4: Rekap Beban Guru
  const bebanRows: (string | number)[][] = [
    ['Kode', 'Nama Guru', 'NIP', 'Mata Pelajaran Diampu', 'Alokasi JP', 'Terjadwal JP', 'Maks JP', 'Status'],
    ...teachers.map((t) => {
      const load = loadMap.get(t.id);
      const assigned = load?.assignedJp || 0;
      const scheduled = load?.scheduledJp || 0;
      const maxJp = getTeacherMaxJp(t, school);
      const allSubjIds = Array.from(new Set([...t.subjectIds, ...(load?.subjectIds || [])]));
      const subjList = allSubjIds.map((sid) => subjectById.get(sid)?.name || sid).join(', ');
      let status = 'Sesuai';
      if (assigned > maxJp || scheduled > maxJp) status = 'Melebihi Batas';
      else if (scheduled < assigned) status = 'Belum Lengkap';
      return [t.code, t.name, t.nip || '-', subjList || '-', assigned, scheduled, maxJp, status];
    }),
  ];
  const wsBeban = XLSX.utils.aoa_to_sheet(bebanRows);
  wsBeban['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 22 }, { wch: 36 }, { wch: 11 }, { wch: 12 }, { wch: 9 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsBeban, 'Rekap Beban Guru');

  // Sheet 5: Rekap Alokasi JP Kelas
  const asgRows: (string | number)[][] = [
    ['Kelas', 'Mata Pelajaran', 'Kode Mapel', 'Guru Pengampu', 'Ruang', 'Alokasi JP', 'Terjadwal JP', 'Status'],
    ...assignments.map((a) => {
      const cls = classById.get(a.classId);
      const subj = subjectById.get(a.subjectId);
      const t = teacherById.get(a.teacherId);
      let scheduled = 0;
      const cSlots = schedule[a.classId] || {};
      for (const sk of Object.keys(cSlots)) {
        if (cSlots[sk]?.assignmentId === a.id) scheduled += 1;
      }
      const status =
        !t ? 'Guru Belum Diisi' : scheduled === a.jpPerWeek ? 'Terpenuhi' : scheduled < a.jpPerWeek ? 'Kurang' : 'Lebih';
      return [
        cls?.name || a.classId,
        subj?.name || a.subjectId,
        subj?.code || '-',
        t?.name || '-',
        a.roomOverride || subj?.defaultRoomName || cls?.roomName || '-',
        a.jpPerWeek,
        scheduled,
        status,
      ];
    }),
  ];
  const wsAsg = XLSX.utils.aoa_to_sheet(asgRows);
  wsAsg['!cols'] = [{ wch: 10 }, { wch: 26 }, { wch: 12 }, { wch: 26 }, { wch: 22 }, { wch: 11 }, { wch: 12 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsAsg, 'Rekap Alokasi JP');

  // Sheet 6: Per Ruang Khusus
  const specialRooms = getSpecialRoomList(subjects, assignments, schedule);
  if (specialRooms.length > 0) {
    const roomRows: (string | number)[][] = [
      [`JADWAL PENGGUNAAN RUANG KHUSUS — ${school.name}`],
      [`Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`],
      [],
    ];
    for (const roomName of specialRooms) {
      const rLow = roomName.toLowerCase();
      let usedJp = 0;
      for (const cls of classrooms) {
        const cSlots = schedule[cls.id] || {};
        for (const sk of Object.keys(cSlots)) {
          if (cSlots[sk]?.roomName?.trim().toLowerCase() === rLow) usedJp += 1;
        }
      }
      roomRows.push([`RUANG: ${roomName} | Total Pemakaian: ${usedJp} JP / Minggu`]);
      roomRows.push([diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]);
      for (const row of alignedRows) {
        const label = diffDays
          ? `Slot ${row.rowIndex + 1}`
          : `${row.label} (${row.startTime}-${row.endTime})`;
        if (row.isUniformBreak) {
          roomRows.push([`${row.label} (${row.startTime}-${row.endTime})`, ...school.activeDays.map(() => row.label)]);
          continue;
        }
        roomRows.push([
          label,
          ...school.activeDays.map((day) => {
            const slot = row.byDay[day];
            if (!slot) return '-';
            if (slot.type !== 'lesson') return `${slot.label} (${slot.startTime}-${slot.endTime})`;
            const prefix = diffDays ? `[${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} ${slot.startTime}] ` : '';
            const sk = makeSlotKey(day, slot.id);
            const hits: string[] = [];
            for (const cls of classrooms) {
              const cell = schedule[cls.id]?.[sk];
              if (cell?.roomName?.trim().toLowerCase() === rLow) {
                const subj = subjectById.get(cell.subjectId);
                const t = teacherById.get(cell.teacherId);
                hits.push(`${cls.name} · ${subj?.code || '?'} (${t?.code || '?'})`);
              }
            }
            return hits.length > 0 ? `${prefix}${hits.join(' | ')}` : `${prefix}-`;
          }),
        ]);
      }
      roomRows.push([]);
    }
    const wsRoom = XLSX.utils.aoa_to_sheet(roomRows);
    wsRoom['!cols'] = [{ wch: 24 }, ...school.activeDays.map(() => ({ wch: 26 }))];
    XLSX.utils.book_append_sheet(wb, wsRoom, 'Per Ruang');
  }

  const weekSuffix = weekLabel ? `_${safeFileName(weekLabel)}` : '';
  const filename = `Jadwal_${safeFileName(school.name)}_${safeFileName(school.academicYear)}_${school.semester}${weekSuffix}.xlsx`;
  XLSX.writeFile(wb, filename);
}

function drawPdfHeader(pdf: jsPDF, school: SchoolConfig, title: string, subtitle: string): number {
  const pageWidth = pdf.internal.pageSize.getWidth();
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text(school.name.toUpperCase(), pageWidth / 2, 14, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  const metaLine = [school.address, school.npsn ? `NPSN: ${school.npsn}` : ''].filter(Boolean).join(' · ');
  if (metaLine) {
    pdf.text(metaLine, pageWidth / 2, 19, { align: 'center' });
  }

  pdf.setDrawColor(15, 118, 110);
  pdf.setLineWidth(0.7);
  pdf.line(14, 22, pageWidth - 14, 22);
  pdf.setLineWidth(0.2);
  pdf.line(14, 23.2, pageWidth - 14, 23.2);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(title, pageWidth / 2, 29, { align: 'center' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(51, 65, 85);
  pdf.text(subtitle, pageWidth / 2, 34, { align: 'center' });

  return 38;
}

function drawPdfSignatures(pdf: jsPDF, school: SchoolConfig, yStart: number): void {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const y = Math.min(yStart + 8, pageHeight - 34);
  if (yStart + 36 > pageHeight) return;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(30, 41, 59);

  const leftX = 32;
  const rightX = pageWidth - 82;

  pdf.text('Mengetahui,', leftX, y);
  pdf.text('Kepala Sekolah', leftX, y + 4.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text(school.headmasterName || '_______________________', leftX, y + 20);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`NIP. ${school.headmasterNip || '-'}`, leftX, y + 24.5);

  const city = school.city || '.................';
  pdf.text(`${city}, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`, rightX, y);
  pdf.text('Wakasek Bidang Kurikulum', rightX, y + 4.5);
  pdf.setFont('helvetica', 'bold');
  pdf.text(school.curriculumHeadName || '_______________________', rightX, y + 20);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`NIP. ${school.curriculumHeadNip || '-'}`, rightX, y + 24.5);
}

export function exportScheduleToPdf(
  school: SchoolConfig,
  teachers: Teacher[],
  subjects: Subject[],
  classrooms: Classroom[],
  assignments: Assignment[],
  schedule: ScheduleGrid,
  mode: ExportViewMode,
  selectedId?: string,
  weekLabel?: string
): void {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const weekTag = weekLabel ? ` — ${weekLabel.toUpperCase()}` : '';
  const weekSuffix = weekLabel ? `_${safeFileName(weekLabel)}` : '';
  const alignedRows = getDayAlignedRows(school);
  const diffDays = hasDifferentDayStructures(school);
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const loadMap = getTeacherLoadMap(school, teachers, assignments, schedule);

  if (mode === 'school') {
    const startY = drawPdfHeader(
      pdf,
      school,
      `JADWAL PELAJARAN KESELURUHAN SEKOLAH${weekTag}`,
      `Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`
    );
    const head = [['Hari', 'Jam / Waktu', ...classrooms.map((c) => `${c.name}\n(${c.roomName})`)]];
    const body: string[][] = [];
    for (const day of school.activeDays) {
      const daySlots = getSlotsForDay(school, day);
      for (const slot of daySlots) {
        const sk = makeSlotKey(day, slot.id);
        const timeStr = `${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label}\n${slot.startTime}-${slot.endTime}`;
        if (slot.type !== 'lesson') {
          body.push([day, timeStr, ...classrooms.map(() => slot.label)]);
          continue;
        }
        body.push([
          day,
          timeStr,
          ...classrooms.map((cls) => {
            const cell = schedule[cls.id]?.[sk];
            if (!cell) return '-';
            const subj = subjectById.get(cell.subjectId);
            const teach = teacherById.get(cell.teacherId);
            return `${subj?.code || '?'}\n${teach?.code || '?'}`;
          }),
        ]);
      }
    }
    autoTable(pdf, {
      startY,
      head,
      body,
      theme: 'grid',
      styles: { fontSize: 6.5, cellPadding: 1.5, halign: 'center', valign: 'middle', textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 10, right: 10 },
    });
    const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
    drawPdfSignatures(pdf, school, finalY);
    pdf.save(`Jadwal_Sekolah_${safeFileName(school.name)}${weekSuffix}.pdf`);
    return;
  }

  if (mode === 'class') {
    const targets = selectedId && selectedId !== 'ALL' ? classrooms.filter((c) => c.id === selectedId) : classrooms;
    targets.forEach((cls, idx) => {
      if (idx > 0) pdf.addPage();
      const wali = teacherById.get(cls.homeroomTeacherId);
      const startY = drawPdfHeader(
        pdf,
        school,
        `JADWAL PELAJARAN KELAS ${cls.name}${weekTag}`,
        `Tahun Pelajaran ${school.academicYear} · Semester ${school.semester} · Ruang: ${cls.roomName} · Wali Kelas: ${wali?.name || '-'}`
      );
      const head = [[diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]];
      const body = alignedRows.map((row) => {
        if (row.isUniformBreak) {
          return [`${row.label}\n${row.startTime} - ${row.endTime}`, ...school.activeDays.map(() => row.label.toUpperCase())];
        }
        const label = diffDays
          ? `Slot ${row.rowIndex + 1}`
          : `${row.label}\n${row.startTime} - ${row.endTime}`;
        return [
          label,
          ...school.activeDays.map((day) => {
            const slot = row.byDay[day];
            if (!slot) return '-';
            if (slot.type !== 'lesson') return `${slot.label.toUpperCase()}\n${slot.startTime}-${slot.endTime}`;
            const timeTag = diffDays ? `${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} (${slot.startTime}-${slot.endTime})\n` : '';
            const cell = schedule[cls.id]?.[makeSlotKey(day, slot.id)];
            if (!cell) return `${timeTag}-`;
            const subj = subjectById.get(cell.subjectId);
            const teach = teacherById.get(cell.teacherId);
            return `${timeTag}${subj?.name || '?'}\n${teach?.name || '?'} (${teach?.code || '?'})${cell.roomName && cell.roomName !== cls.roomName ? `\n[${cell.roomName}]` : ''}`;
          }),
        ];
      });
      autoTable(pdf, {
        startY,
        head,
        body,
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 2.2, halign: 'center', valign: 'middle', textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
        columnStyles: { 0: { cellWidth: 32, fontStyle: 'bold' } },
        margin: { left: 14, right: 14 },
      });
      const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
      drawPdfSignatures(pdf, school, finalY);
    });
    pdf.save(`Jadwal_Kelas_${safeFileName(selectedId && selectedId !== 'ALL' ? targets[0]?.name || 'kelas' : 'Semua')}${weekSuffix}.pdf`);
    return;
  }

  if (mode === 'teacher') {
    const targets = selectedId && selectedId !== 'ALL' ? teachers.filter((t) => t.id === selectedId) : teachers;
    targets.forEach((t, idx) => {
      if (idx > 0) pdf.addPage();
      const load = loadMap.get(t.id);
      const subjNames = Array.from(new Set([...t.subjectIds, ...(load?.subjectIds || [])]))
        .map((sid) => subjectById.get(sid)?.name || sid)
        .join(', ');
      const startY = drawPdfHeader(
        pdf,
        school,
        `JADWAL MENGAJAR GURU: ${t.name.toUpperCase()}${weekTag}`,
        `Kode: ${t.code} · NIP: ${t.nip || '-'} · Mapel: ${subjNames || '-'} · Beban: ${load?.scheduledJp || 0}/${load?.assignedJp || 0} JP`
      );
      const head = [[diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]];
      const body = alignedRows.map((row) => {
        if (row.isUniformBreak) {
          return [`${row.label}\n${row.startTime} - ${row.endTime}`, ...school.activeDays.map(() => row.label.toUpperCase())];
        }
        const label = diffDays
          ? `Slot ${row.rowIndex + 1}`
          : `${row.label}\n${row.startTime} - ${row.endTime}`;
        return [
          label,
          ...school.activeDays.map((day) => {
            const slot = row.byDay[day];
            if (!slot) return '-';
            if (slot.type !== 'lesson') return `${slot.label.toUpperCase()}\n${slot.startTime}-${slot.endTime}`;
            const timeTag = diffDays ? `${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} (${slot.startTime}-${slot.endTime})\n` : '';
            const sk = makeSlotKey(day, slot.id);
            const hits: string[] = [];
            for (const cls of classrooms) {
              const cell = schedule[cls.id]?.[sk];
              if (cell?.teacherId === t.id) {
                const subj = subjectById.get(cell.subjectId);
                hits.push(`Kelas ${cls.name}\n${subj?.name || '?'}\n[${cell.roomName || cls.roomName}]`);
              }
            }
            if (hits.length > 0) return `${timeTag}${hits.join('\n---\n')}`;
            if (t.unavailableSlots.includes(sk)) return `${timeTag}Tidak Tersedia`;
            return `${timeTag}-`;
          }),
        ];
      });
      autoTable(pdf, {
        startY,
        head,
        body,
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 2.2, halign: 'center', valign: 'middle', textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
        columnStyles: { 0: { cellWidth: 32, fontStyle: 'bold' } },
        margin: { left: 14, right: 14 },
      });
      const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
      drawPdfSignatures(pdf, school, finalY);
    });
    pdf.save(`Jadwal_Guru_${safeFileName(selectedId && selectedId !== 'ALL' ? targets[0]?.name || 'guru' : 'Semua')}${weekSuffix}.pdf`);
    return;
  }

  if (mode === 'room') {
    const rooms = getSpecialRoomList(subjects, assignments, schedule);
    const targets = selectedId && selectedId !== 'ALL' ? rooms.filter((r) => r === selectedId) : rooms;
    targets.forEach((roomName, idx) => {
      if (idx > 0) pdf.addPage();
      const rLow = roomName.toLowerCase();
      let usedJp = 0;
      for (const cls of classrooms) {
        const cSlots = schedule[cls.id] || {};
        for (const sk of Object.keys(cSlots)) {
          if (cSlots[sk]?.roomName?.trim().toLowerCase() === rLow) usedJp += 1;
        }
      }
      const startY = drawPdfHeader(
        pdf,
        school,
        `JADWAL PENGGUNAAN RUANG: ${roomName.toUpperCase()}${weekTag}`,
        `Tahun Pelajaran ${school.academicYear} · Semester ${school.semester} · Pemakaian: ${usedJp} JP / Minggu`
      );
      const head = [[diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]];
      const body = alignedRows.map((row) => {
        if (row.isUniformBreak) {
          return [`${row.label}\n${row.startTime} - ${row.endTime}`, ...school.activeDays.map(() => row.label.toUpperCase())];
        }
        const label = diffDays
          ? `Slot ${row.rowIndex + 1}`
          : `${row.label}\n${row.startTime} - ${row.endTime}`;
        return [
          label,
          ...school.activeDays.map((day) => {
            const slot = row.byDay[day];
            if (!slot) return '-';
            if (slot.type !== 'lesson') return `${slot.label.toUpperCase()}\n${slot.startTime}-${slot.endTime}`;
            const timeTag = diffDays ? `${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} (${slot.startTime}-${slot.endTime})\n` : '';
            const sk = makeSlotKey(day, slot.id);
            const hits: string[] = [];
            for (const cls of classrooms) {
              const cell = schedule[cls.id]?.[sk];
              if (cell?.roomName?.trim().toLowerCase() === rLow) {
                const subj = subjectById.get(cell.subjectId);
                const t = teacherById.get(cell.teacherId);
                hits.push(`Kelas ${cls.name}\n${subj?.name || '?'}\n(${t?.code || '?'})`);
              }
            }
            return hits.length > 0 ? `${timeTag}${hits.join('\n---\n')}` : `${timeTag}-`;
          }),
        ];
      });
      autoTable(pdf, {
        startY,
        head,
        body,
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 2, halign: 'center', valign: 'middle', textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
        columnStyles: { 0: { cellWidth: 32, fontStyle: 'bold' } },
        margin: { left: 14, right: 14 },
      });
      const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
      drawPdfSignatures(pdf, school, finalY);
    });
    pdf.save(`Jadwal_Ruang_${safeFileName(selectedId && selectedId !== 'ALL' ? targets[0] || 'ruang' : 'Semua')}${weekSuffix}.pdf`);
    return;
  }

  // mode === 'subject'
  const targets = selectedId && selectedId !== 'ALL' ? subjects.filter((s) => s.id === selectedId) : subjects;
  targets.forEach((subj, idx) => {
    if (idx > 0) pdf.addPage();
    const startY = drawPdfHeader(
      pdf,
      school,
      `JADWAL MATA PELAJARAN: ${subj.name.toUpperCase()} (${subj.code})${weekTag}`,
      `Tahun Pelajaran ${school.academicYear} · Semester ${school.semester}`
    );
    const head = [[diffDays ? 'Urutan Slot' : 'Jam / Waktu', ...school.activeDays]];
    const body = alignedRows.map((row) => {
      if (row.isUniformBreak) {
        return [`${row.label}\n${row.startTime} - ${row.endTime}`, ...school.activeDays.map(() => row.label.toUpperCase())];
      }
      const label = diffDays
        ? `Slot ${row.rowIndex + 1}`
        : `${row.label}\n${row.startTime} - ${row.endTime}`;
      return [
        label,
        ...school.activeDays.map((day) => {
          const slot = row.byDay[day];
          if (!slot) return '-';
          if (slot.type !== 'lesson') return `${slot.label.toUpperCase()}\n${slot.startTime}-${slot.endTime}`;
          const timeTag = diffDays ? `${slot.jpNumber ? `JP ${slot.jpNumber}` : slot.label} (${slot.startTime}-${slot.endTime})\n` : '';
          const sk = makeSlotKey(day, slot.id);
          const hits: string[] = [];
          for (const cls of classrooms) {
            const cell = schedule[cls.id]?.[sk];
            if (cell?.subjectId === subj.id) {
              const t = teacherById.get(cell.teacherId);
              hits.push(`${cls.name} · ${t?.code || '?'}`);
            }
          }
          return hits.length > 0 ? `${timeTag}${hits.join('\n')}` : `${timeTag}-`;
        }),
      ];
    });
    autoTable(pdf, {
      startY,
      head,
      body,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2, halign: 'center', valign: 'middle', textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8 },
      columnStyles: { 0: { cellWidth: 32, fontStyle: 'bold' } },
      margin: { left: 14, right: 14 },
    });
    const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140;
    drawPdfSignatures(pdf, school, finalY);
  });
  pdf.save(`Jadwal_Mapel_${safeFileName(selectedId && selectedId !== 'ALL' ? targets[0]?.name || 'mapel' : 'Semua')}${weekSuffix}.pdf`);
}
