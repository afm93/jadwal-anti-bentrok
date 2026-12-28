import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Coffee,
  Copy,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ALL_DAYS, DayName, SchoolConfig, TimeSlot, TimeSlotType, generateId } from '../types';
import { getSlotsForDay } from '../lib/scheduler';

interface Props {
  school: SchoolConfig;
  onSave: (updated: SchoolConfig) => Promise<void> | void;
}

function toMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map((x) => Number(x) || 0);
  return h * 60 + m;
}

function formatMinutes(total: number): string {
  const wrapped = ((total % 1440) + 1440) % 1440;
  const nh = Math.floor(wrapped / 60);
  const nm = wrapped % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function addMinutes(timeStr: string, minutes: number): string {
  return formatMinutes(toMinutes(timeStr) + minutes);
}

function isJamKe0Slot(slot: TimeSlot): boolean {
  return slot.type === 'activity' && /jam\s*ke[-\s]*0|kokurikuler/i.test(slot.label);
}

function reindexSlots(slots: TimeSlot[]): TimeSlot[] {
  let jp = 0;
  return slots.map((s, idx) => {
    if (s.type === 'lesson') {
      jp += 1;
      return {
        ...s,
        order: idx + 1,
        jpNumber: jp,
        label: s.label.startsWith('Jam ke-') || !s.label.trim() ? `Jam ke-${jp}` : s.label,
      };
    }
    return {
      ...s,
      order: idx + 1,
      jpNumber: undefined,
    };
  });
}

function cloneSlotsWithIds(slots: TimeSlot[]): TimeSlot[] {
  return reindexSlots(slots.map((s) => ({ ...s })));
}

function buildInitialDayMap(school: SchoolConfig): Record<DayName, TimeSlot[]> {
  const map = {} as Record<DayName, TimeSlot[]>;
  for (const day of ALL_DAYS) {
    map[day] = cloneSlotsWithIds(getSlotsForDay(school, day));
  }
  return map;
}

export const TimeSettingsView: React.FC<Props> = ({ school, onSave }) => {
  const [activeDays, setActiveDays] = useState<DayName[]>(school.activeDays);
  const [selectedDay, setSelectedDay] = useState<DayName>(school.activeDays[0] || 'Senin');
  const [jpDuration, setJpDuration] = useState<number>(school.jpDurationMinutes);
  const [globalMaxJp, setGlobalMaxJp] = useState<number>(school.globalMaxJpPerTeacher);
  const [dayMap, setDayMap] = useState<Record<DayName, TimeSlot[]>>(() => buildInitialDayMap(school));
  const [dayStartHours, setDayStartHours] = useState<Record<DayName, string>>(() => {
    const out = {} as Record<DayName, string>;
    for (const day of ALL_DAYS) {
      const list = getSlotsForDay(school, day);
      out[day] = list[0]?.startTime || '07:00';
    }
    return out;
  });
  const [dayJpDurations, setDayJpDurations] = useState<Record<DayName, number>>(() => {
    const out = {} as Record<DayName, number>;
    for (const day of ALL_DAYS) {
      const list = getSlotsForDay(school, day);
      const firstLesson = list.find((s) => s.type === 'lesson');
      if (firstLesson) {
        const [sh, sm] = firstLesson.startTime.split(':').map(Number);
        const [eh, em] = firstLesson.endTime.split(':').map(Number);
        const diff = (eh * 60 + em) - (sh * 60 + sm);
        out[day] = diff >= 15 && diff <= 120 ? diff : school.jpDurationMinutes || 40;
      } else {
        out[day] = school.jpDurationMinutes || 40;
      }
    }
    return out;
  });

  const [copySourceDay, setCopySourceDay] = useState<DayName>('Senin');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');

  useEffect(() => {
    setActiveDays(school.activeDays);
    setJpDuration(school.jpDurationMinutes);
    setGlobalMaxJp(school.globalMaxJpPerTeacher);
    setDayMap(buildInitialDayMap(school));
    const starts = {} as Record<DayName, string>;
    const durs = {} as Record<DayName, number>;
    for (const day of ALL_DAYS) {
      const list = getSlotsForDay(school, day);
      starts[day] = list[0]?.startTime || '07:00';
      const firstLesson = list.find((s) => s.type === 'lesson');
      if (firstLesson) {
        const [sh, sm] = firstLesson.startTime.split(':').map(Number);
        const [eh, em] = firstLesson.endTime.split(':').map(Number);
        const diff = (eh * 60 + em) - (sh * 60 + sm);
        durs[day] = diff >= 15 && diff <= 120 ? diff : school.jpDurationMinutes || 40;
      } else {
        durs[day] = school.jpDurationMinutes || 40;
      }
    }
    setDayStartHours(starts);
    setDayJpDurations(durs);
  }, [school]);

  const currentSlots = dayMap[selectedDay] || [];
  const currentIsActive = activeDays.includes(selectedDay);
  const currentLessonCount = currentSlots.filter((s) => s.type === 'lesson').length;
  const currentStartHour = dayStartHours[selectedDay] || '07:00';
  const currentJpDur = dayJpDurations[selectedDay] || jpDuration || 40;

  const weeklyBreakdown = useMemo(() => {
    let total = 0;
    const perDay = ALL_DAYS.map((day) => {
      const isAct = activeDays.includes(day);
      const cnt = isAct ? (dayMap[day] || []).filter((s) => s.type === 'lesson').length : 0;
      total += cnt;
      return { day, active: isAct, lessonCount: cnt };
    });
    return { perDay, total };
  }, [activeDays, dayMap]);

  const flashCopyNotice = (msg: string) => {
    setCopyNotice(msg);
    setTimeout(() => setCopyNotice((prev) => (prev === msg ? '' : prev)), 2400);
  };

  const toggleDayActive = (day: DayName) => {
    setActiveDays((prev) => {
      if (prev.includes(day)) {
        return prev.filter((d) => d !== day);
      }
      return ALL_DAYS.filter((d) => prev.includes(d) || d === day);
    });
  };

  const setCurrentSlots = (updater: (prev: TimeSlot[]) => TimeSlot[]) => {
    setDayMap((prev) => ({
      ...prev,
      [selectedDay]: reindexSlots(updater(prev[selectedDay] || [])).slice(0, 20),
    }));
  };

  const addSlot = (type: TimeSlotType) => {
    if (currentSlots.length >= 20) return;
    const last = currentSlots[currentSlots.length - 1];
    const nextStart = last ? last.endTime : currentStartHour;
    const dur = type === 'break' ? 20 : type === 'activity' ? 40 : currentJpDur;
    const nextEnd = addMinutes(nextStart, dur);
    const label =
      type === 'break' ? 'Istirahat' : type === 'activity' ? 'Upacara / Literasi' : `Jam ke-${currentLessonCount + 1}`;
    const newSlot: TimeSlot = {
      id: generateId(type === 'lesson' ? 'slot' : type),
      order: currentSlots.length + 1,
      type,
      label,
      startTime: nextStart,
      endTime: nextEnd,
    };
    setCurrentSlots((prev) => [...prev, newSlot]);
  };

  const buildWithJamKe0 = (slots: TimeSlot[], fallbackStart: string, durationMinutes = 30): { nextSlots: TimeSlot[]; newStart: string; added: boolean } => {
    const exists = slots.some((s) => isJamKe0Slot(s));
    if (exists || slots.length >= 20) {
      return { nextSlots: slots, newStart: slots[0]?.startTime || fallbackStart, added: false };
    }
    const first = slots[0];
    const firstStartStr = first?.startTime || fallbackStart || '07:00';
    const firstStartMin = toMinutes(firstStartStr);
    const candidateStartMin = firstStartMin - durationMinutes;

    if (first && candidateStartMin >= 5 * 60) {
      const startTime = formatMinutes(candidateStartMin);
      const jam0: TimeSlot = {
        id: generateId('jam0'),
        order: 1,
        type: 'activity',
        label: 'Jam ke-0 - Kokurikuler',
        startTime,
        endTime: firstStartStr,
      };
      return {
        nextSlots: reindexSlots([jam0, ...slots]).slice(0, 20),
        newStart: startTime,
        added: true,
      };
    }

    const startTime = firstStartStr;
    const endTime = addMinutes(startTime, durationMinutes);
    const jam0: TimeSlot = {
      id: generateId('jam0'),
      order: 1,
      type: 'activity',
      label: 'Jam ke-0 - Kokurikuler',
      startTime,
      endTime,
    };
    const shifted = slots.map((s) => ({
      ...s,
      startTime: addMinutes(s.startTime, durationMinutes),
      endTime: addMinutes(s.endTime, durationMinutes),
    }));
    return {
      nextSlots: reindexSlots([jam0, ...shifted]).slice(0, 20),
      newStart: startTime,
      added: true,
    };
  };

  const addJamKe0 = () => {
    if (currentSlots.some((s) => isJamKe0Slot(s))) {
      flashCopyNotice(`Jam ke-0 Kokurikuler sudah ada di hari ${selectedDay}.`);
      return;
    }
    if (currentSlots.length >= 20) {
      flashCopyNotice(`Slot hari ${selectedDay} sudah mencapai batas 20 slot.`);
      return;
    }
    const result = buildWithJamKe0(currentSlots, currentStartHour, 30);
    if (!result.added) return;
    setDayMap((prev) => ({ ...prev, [selectedDay]: result.nextSlots }));
    setDayStartHours((prev) => ({ ...prev, [selectedDay]: result.newStart }));
    flashCopyNotice(`Jam ke-0 Kokurikuler ditambahkan di awal hari ${selectedDay}.`);
  };

  const applyJamKe0ToAllActive = () => {
    let addedCount = 0;
    const nextStarts: Partial<Record<DayName, string>> = {};
    setDayMap((prev) => {
      const next = { ...prev };
      for (const day of activeDays) {
        const res = buildWithJamKe0(prev[day] || [], dayStartHours[day] || '07:00', 30);
        if (res.added) {
          next[day] = res.nextSlots;
          nextStarts[day] = res.newStart;
          addedCount += 1;
        }
      }
      return next;
    });
    if (Object.keys(nextStarts).length > 0) {
      setDayStartHours((prev) => ({ ...prev, ...nextStarts }));
      flashCopyNotice(`Jam ke-0 Kokurikuler ditambahkan ke ${addedCount} hari aktif.`);
    } else {
      flashCopyNotice('Semua hari aktif sudah memiliki Jam ke-0 Kokurikuler.');
    }
  };

  const updateSlot = (id: string, patch: Partial<TimeSlot>) => {
    setCurrentSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= currentSlots.length) return;
    setCurrentSlots((prev) => {
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[target];
      copy[target] = tmp;
      return copy;
    });
  };

  const removeSlot = (id: string) => {
    setCurrentSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const recalculateDayTimes = () => {
    let cursor = currentStartHour || '07:00';
    const next = currentSlots.map((s) => {
      const start = cursor;
      let dur = currentJpDur;
      if (s.type !== 'lesson') {
        const [sh, sm] = s.startTime.split(':').map(Number);
        const [eh, em] = s.endTime.split(':').map(Number);
        const diff = (eh * 60 + em) - (sh * 60 + sm);
        dur = diff >= 10 && diff <= 120 ? diff : s.type === 'break' ? 20 : currentJpDur;
      }
      const end = addMinutes(start, dur);
      cursor = end;
      return { ...s, startTime: start, endTime: end };
    });
    setCurrentSlots(() => next);
    flashCopyNotice(`Jam ${selectedDay} dihitung ulang (${currentJpDur} mnt/JP).`);
  };

  const copyFromDay = (srcDay: DayName) => {
    const srcSlots = dayMap[srcDay] || [];
    setDayMap((prev) => ({
      ...prev,
      [selectedDay]: cloneSlotsWithIds(srcSlots),
    }));
    setDayStartHours((prev) => ({ ...prev, [selectedDay]: dayStartHours[srcDay] || '07:00' }));
    setDayJpDurations((prev) => ({ ...prev, [selectedDay]: dayJpDurations[srcDay] || jpDuration }));
    flashCopyNotice(`Struktur ${selectedDay} disalin dari ${srcDay}.`);
  };

  const applyCurrentToDays = (targets: DayName[], label: string) => {
    const src = cloneSlotsWithIds(dayMap[selectedDay] || []);
    setDayMap((prev) => {
      const next = { ...prev };
      for (const d of targets) {
        next[d] = cloneSlotsWithIds(src);
      }
      return next;
    });
    setDayStartHours((prev) => {
      const next = { ...prev };
      for (const d of targets) next[d] = currentStartHour;
      return next;
    });
    setDayJpDurations((prev) => {
      const next = { ...prev };
      for (const d of targets) next[d] = currentJpDur;
      return next;
    });
    flashCopyNotice(`Struktur ${selectedDay} diterapkan ke ${label}.`);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleanedDaySchedules: Partial<Record<DayName, TimeSlot[]>> = {};
      for (const day of ALL_DAYS) {
        cleanedDaySchedules[day] = reindexSlots(dayMap[day] || []).slice(0, 20);
      }
      const primaryDay = activeDays[0] || 'Senin';
      await onSave({
        ...school,
        activeDays,
        jpDurationMinutes: Math.max(15, Math.min(120, Number(dayJpDurations[primaryDay] || jpDuration) || 40)),
        globalMaxJpPerTeacher: Math.max(1, Math.min(60, Number(globalMaxJp) || 30)),
        timeSlots: cleanedDaySchedules[primaryDay] || school.timeSlots,
        daySchedules: cleanedDaySchedules,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      {/* Top Global Summary Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Pengaturan Hari, Jam Pelajaran & Istirahat</h2>
            <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
              Setiap hari (Senin–Sabtu) dapat memiliki struktur jam & istirahat berbeda · Total kapasitas:{' '}
              <strong className="text-slate-900">{weeklyBreakdown.total} JP/minggu</strong> per kelas.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700">
                <Check className="w-4 h-4" />
                Tersimpan
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || activeDays.length === 0 || weeklyBreakdown.total === 0}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Waktu'}
            </button>
          </div>
        </div>

        {/* Active Days + Global Max JP */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-end">
          <div className="lg:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Hari Efektif Sekolah (klik untuk aktifkan/nonaktifkan)
            </label>
            <div className="flex flex-wrap gap-2">
              {weeklyBreakdown.perDay.map(({ day, active, lessonCount }) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDayActive(day)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-white border-slate-300 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  {day} · {active ? `${lessonCount} JP` : 'Libur'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Batas Maks. JP Guru (Global)</label>
            <input
              type="number"
              min={1}
              max={60}
              value={globalMaxJp}
              onChange={(e) => setGlobalMaxJp(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
        </div>
      </div>

      {/* Per-Day Structure Editor */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Day Selector Tabs */}
        <div className="px-4 pt-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 -mb-px">
            {weeklyBreakdown.perDay.map(({ day, active, lessonCount }) => {
              const isSelected = selectedDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'border-teal-700 text-teal-800 bg-white rounded-t-lg'
                      : active
                      ? 'border-transparent text-slate-600 hover:text-slate-900'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  {day}{' '}
                  <span className={`text-xs font-mono tabular-nums ${isSelected ? 'text-teal-700' : 'text-slate-400'}`}>
                    ({active ? `${lessonCount} JP` : 'Libur'})
                  </span>
                </button>
              );
            })}
          </div>
          {copyNotice && (
            <span className="text-xs font-medium text-teal-700 pb-2">{copyNotice}</span>
          )}
        </div>

        {/* Selected Day Toolbar */}
        <div className="p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Durasi JP ({selectedDay})
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={currentJpDur}
                    onChange={(e) =>
                      setDayJpDurations((prev) => ({ ...prev, [selectedDay]: Number(e.target.value) || 40 }))
                    }
                    className="w-20 px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-teal-700"
                  />
                  <span className="text-xs text-slate-500">menit</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Jam Mulai ({selectedDay})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={currentStartHour}
                    onChange={(e) =>
                      setDayStartHours((prev) => ({ ...prev, [selectedDay]: e.target.value }))
                    }
                    className="px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:border-teal-700"
                  />
                  <button
                    type="button"
                    onClick={recalculateDayTimes}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Hitung Ulang Jam
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={addJamKe0}
                disabled={currentSlots.length >= 20}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-sky-800 hover:bg-sky-100 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tambah Jam ke-0
              </button>
              <button
                type="button"
                onClick={() => addSlot('lesson')}
                disabled={currentSlots.length >= 20}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah JP
              </button>
              <button
                type="button"
                onClick={() => addSlot('break')}
                disabled={currentSlots.length >= 20}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Coffee className="w-3.5 h-3.5" />
                Tambah Istirahat
              </button>
              <button
                type="button"
                onClick={() => addSlot('activity')}
                disabled={currentSlots.length >= 20}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                Tambah Kegiatan
              </button>
            </div>
          </div>

          {/* Copy / Sync Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-500">Salin dari hari:</span>
              <select
                value={copySourceDay}
                onChange={(e) => setCopySourceDay(e.target.value as DayName)}
                className="px-2.5 py-1 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
              >
                {ALL_DAYS.filter((d) => d !== selectedDay).map((d) => (
                  <option key={d} value={d}>
                    {d} ({(dayMap[d] || []).filter((s) => s.type === 'lesson').length} JP)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => copyFromDay(copySourceDay === selectedDay ? 'Senin' : copySourceDay)}
                className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Salin ke {selectedDay}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={applyJamKe0ToAllActive}
                className="px-2.5 py-1 font-medium text-sky-800 border border-sky-200 bg-sky-50 hover:bg-sky-100 rounded-md cursor-pointer"
              >
                + Jam ke-0 ke Semua Hari Aktif
              </button>
              <button
                type="button"
                onClick={() => applyCurrentToDays(['Selasa', 'Rabu', 'Kamis'], 'Selasa–Kamis')}
                className="px-2.5 py-1 font-medium text-teal-700 border border-teal-200 bg-teal-50/70 hover:bg-teal-100 rounded-md cursor-pointer"
              >
                Terapkan ke Selasa–Kamis
              </button>
              <button
                type="button"
                onClick={() => applyCurrentToDays(activeDays.filter((d) => d !== selectedDay), 'semua hari aktif')}
                className="px-2.5 py-1 font-medium text-teal-700 border border-teal-200 bg-teal-50/70 hover:bg-teal-100 rounded-md cursor-pointer"
              >
                Terapkan ke Semua Hari Aktif
              </button>
            </div>
          </div>
        </div>

        {!currentIsActive && (
          <div className="px-5 py-3 bg-slate-100 border-b border-slate-200 text-xs text-slate-700">
            Hari <strong>{selectedDay}</strong> saat ini berstatus <strong>Libur</strong>. Anda tetap bisa menyiapkan strukturnya, atau klik tombol <strong>{selectedDay}</strong> di bagian atas untuk mengaktifkannya.
          </div>
        )}

        {/* Slot Table for Selected Day */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs font-semibold">
              <tr>
                <th className="px-4 py-3 w-20">Urutan</th>
                <th className="px-4 py-3 w-44">Tipe Slot</th>
                <th className="px-4 py-3">Label (misal: Jam ke-0 Kokurikuler / Upacara / Istirahat)</th>
                <th className="px-4 py-3 w-36">Mulai</th>
                <th className="px-4 py-3 w-36">Selesai</th>
                <th className="px-4 py-3 w-32 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentSlots.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                    Belum ada slot waktu untuk hari {selectedDay}. Klik <strong>Tambah Jam ke-0</strong>, <strong>Tambah JP</strong>, <strong>Tambah Istirahat</strong>, atau salin dari hari lain.
                  </td>
                </tr>
              ) : (
                currentSlots.map((slot, idx) => {
                  const isJam0 = isJamKe0Slot(slot);
                  return (
                  <tr
                    key={`${selectedDay}_${slot.id}`}
                    className={
                      isJam0
                        ? 'bg-sky-50/60'
                        : slot.type === 'break'
                        ? 'bg-amber-50/40'
                        : slot.type === 'activity'
                        ? 'bg-slate-50/70'
                        : 'hover:bg-slate-50/50'
                    }
                  >
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                      {slot.type === 'lesson' ? `JP ${slot.jpNumber}` : isJam0 ? <span className="font-semibold text-sky-800">JP 0</span> : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        value={slot.type}
                        onChange={(e) => updateSlot(slot.id, { type: e.target.value as TimeSlotType })}
                        className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      >
                        <option value="lesson">Jam Pelajaran</option>
                        <option value="break">Istirahat</option>
                        <option value="activity">Kokurikuler / Non-KBM</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="text"
                        value={slot.label}
                        onChange={(e) => updateSlot(slot.id, { label: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="time"
                        value={slot.startTime}
                        onChange={(e) => updateSlot(slot.id, { startTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="time"
                        value={slot.endTime}
                        onChange={(e) => updateSlot(slot.id, { endTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Naikkan urutan"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, 1)}
                          disabled={idx === currentSlots.length - 1}
                          aria-label="Turunkan urutan"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSlot(slot.id)}
                          aria-label="Hapus slot"
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
