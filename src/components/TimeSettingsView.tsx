import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Clock, Coffee, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { ALL_DAYS, DayName, SchoolConfig, TimeSlot, TimeSlotType, generateId } from '../types';

interface Props {
  school: SchoolConfig;
  onSave: (updated: SchoolConfig) => Promise<void> | void;
}

function addMinutes(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map((x) => Number(x) || 0);
  const total = h * 60 + m + minutes;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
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

export const TimeSettingsView: React.FC<Props> = ({ school, onSave }) => {
  const [activeDays, setActiveDays] = useState<DayName[]>(school.activeDays);
  const [jpDuration, setJpDuration] = useState<number>(school.jpDurationMinutes);
  const [globalMaxJp, setGlobalMaxJp] = useState<number>(school.globalMaxJpPerTeacher);
  const [slots, setSlots] = useState<TimeSlot[]>([...school.timeSlots].sort((a, b) => a.order - b.order));
  const [startHour, setStartHour] = useState<string>(school.timeSlots[0]?.startTime || '07:00');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setActiveDays(school.activeDays);
    setJpDuration(school.jpDurationMinutes);
    setGlobalMaxJp(school.globalMaxJpPerTeacher);
    setSlots([...school.timeSlots].sort((a, b) => a.order - b.order));
  }, [school]);

  const toggleDay = (day: DayName) => {
    setActiveDays((prev) => {
      if (prev.includes(day)) {
        return prev.filter((d) => d !== day);
      }
      return ALL_DAYS.filter((d) => prev.includes(d) || d === day);
    });
  };

  const lessonCount = slots.filter((s) => s.type === 'lesson').length;
  const weeklyCapacity = activeDays.length * lessonCount;

  const addSlot = (type: TimeSlotType) => {
    if (slots.length >= 20) return;
    const last = slots[slots.length - 1];
    const nextStart = last ? last.endTime : startHour;
    const dur = type === 'break' ? 20 : type === 'activity' ? 40 : jpDuration;
    const nextEnd = addMinutes(nextStart, dur);
    const label =
      type === 'break' ? 'Istirahat' : type === 'activity' ? 'Upacara / Literasi' : `Jam ke-${lessonCount + 1}`;
    const newSlot: TimeSlot = {
      id: generateId(type === 'lesson' ? 'slot' : type),
      order: slots.length + 1,
      type,
      label,
      startTime: nextStart,
      endTime: nextEnd,
    };
    setSlots(reindexSlots([...slots, newSlot]));
  };

  const updateSlot = (id: string, patch: Partial<TimeSlot>) => {
    setSlots((prev) => reindexSlots(prev.map((s) => (s.id === id ? { ...s, ...patch } : s))));
  };

  const moveSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slots.length) return;
    const copy = [...slots];
    const tmp = copy[index];
    copy[index] = copy[target];
    copy[target] = tmp;
    setSlots(reindexSlots(copy));
  };

  const removeSlot = (id: string) => {
    setSlots((prev) => reindexSlots(prev.filter((s) => s.id !== id)));
  };

  const recalculateTimes = () => {
    let cursor = startHour || '07:00';
    const next = slots.map((s) => {
      const start = cursor;
      let dur = jpDuration;
      if (s.type !== 'lesson') {
        const [sh, sm] = s.startTime.split(':').map(Number);
        const [eh, em] = s.endTime.split(':').map(Number);
        const diff = (eh * 60 + em) - (sh * 60 + sm);
        dur = diff >= 10 && diff <= 120 ? diff : s.type === 'break' ? 20 : jpDuration;
      }
      const end = addMinutes(start, dur);
      cursor = end;
      return { ...s, startTime: start, endTime: end };
    });
    setSlots(reindexSlots(next));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ...school,
        activeDays,
        jpDurationMinutes: Math.max(15, Math.min(120, Number(jpDuration) || 40)),
        globalMaxJpPerTeacher: Math.max(1, Math.min(60, Number(globalMaxJp) || 30)),
        timeSlots: reindexSlots(slots).slice(0, 20),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Pengaturan Hari, Jam Pelajaran & Istirahat</h2>
            <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
              Kapasitas aktif: {activeDays.length} hari × {lessonCount} JP/hari = <strong className="text-slate-900">{weeklyCapacity} JP/minggu</strong> per kelas.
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
              disabled={saving || activeDays.length === 0 || lessonCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan Waktu'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5">
          <div className="md:col-span-3">
            <label className="block text-sm font-medium text-slate-700 mb-2">Hari Efektif Sekolah</label>
            <div className="flex flex-wrap gap-2">
              {ALL_DAYS.map((day) => {
                const active = activeDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Durasi per 1 JP (Menit)</label>
            <input
              type="number"
              min={15}
              max={120}
              value={jpDuration}
              onChange={(e) => setJpDuration(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Jam Mulai Sekolah</label>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={startHour}
                onChange={(e) => setStartHour(e.target.value)}
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <button
                type="button"
                onClick={recalculateTimes}
                title="Hitung ulang jam otomatis"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Hitung Ulang
              </button>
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Struktur Jam Pelajaran & Waktu Istirahat</h3>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              Maksimal 20 slot per hari · Saat ini {slots.length} slot ({lessonCount} pelajaran, {slots.length - lessonCount} istirahat/kegiatan).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => addSlot('lesson')}
              disabled={slots.length >= 20}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah JP
            </button>
            <button
              type="button"
              onClick={() => addSlot('break')}
              disabled={slots.length >= 20}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Coffee className="w-4 h-4" />
              Tambah Istirahat
            </button>
            <button
              type="button"
              onClick={() => addSlot('activity')}
              disabled={slots.length >= 20}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <Clock className="w-4 h-4" />
              Tambah Kegiatan
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs font-semibold">
              <tr>
                <th className="px-4 py-3 w-14">Urutan</th>
                <th className="px-4 py-3 w-40">Tipe Slot</th>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3 w-36">Mulai</th>
                <th className="px-4 py-3 w-36">Selesai</th>
                <th className="px-4 py-3 w-32 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slots.map((slot, idx) => (
                <tr key={slot.id} className={slot.type === 'break' ? 'bg-amber-50/40' : slot.type === 'activity' ? 'bg-slate-50/70' : 'hover:bg-slate-50/50'}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                    {slot.type === 'lesson' ? `JP ${slot.jpNumber}` : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={slot.type}
                      onChange={(e) => updateSlot(slot.id, { type: e.target.value as TimeSlotType })}
                      className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-teal-700"
                    >
                      <option value="lesson">Jam Pelajaran</option>
                      <option value="break">Istirahat</option>
                      <option value="activity">Kegiatan Non-KBM</option>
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
                        disabled={idx === slots.length - 1}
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
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
