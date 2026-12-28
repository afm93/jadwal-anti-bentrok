import React, { useEffect, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { SchoolConfig } from '../types';

interface Props {
  school: SchoolConfig;
  onSave: (updated: SchoolConfig) => Promise<void> | void;
}

export const SchoolSettingsView: React.FC<Props> = ({ school, onSave }) => {
  const [form, setForm] = useState<SchoolConfig>(school);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setForm(school);
  }, [school]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...form,
        name: form.name.trim() || 'Nama Sekolah',
        globalMaxJpPerTeacher: Math.max(1, Math.min(60, Number(form.globalMaxJpPerTeacher) || 30)),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700';

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Identitas Sekolah & Tahun Pelajaran</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Data ini ditampilkan sebagai kop surat resmi pada hasil cetak, PDF, dan Excel.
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
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Identitas'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Satuan Pendidikan *</label>
            <input
              type="text"
              required
              maxLength={160}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Contoh: SMP Negeri 1 Harapan Bangsa"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">NPSN</label>
            <input
              type="text"
              maxLength={32}
              value={form.npsn}
              onChange={(e) => setForm({ ...form, npsn: e.target.value })}
              placeholder="Contoh: 20219485"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Kota / Kabupaten (untuk tanggal cetak)</label>
            <input
              type="text"
              maxLength={80}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Contoh: Bandung"
              className={inputClass}
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Alamat Lengkap Sekolah</label>
            <input
              type="text"
              maxLength={300}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Jl. Pendidikan No. 42, Kecamatan..."
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Tahun Pelajaran *</label>
            <input
              type="text"
              required
              maxLength={32}
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
              placeholder="2026/2027"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Semester *</label>
            <select
              value={form.semester}
              onChange={(e) => setForm({ ...form, semester: e.target.value as 'Ganjil' | 'Genap' })}
              className={inputClass}
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-bold text-slate-900 pb-4 border-b border-slate-100">
          Pejabat Penandatangan & Batas Beban Mengajar
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Kepala Sekolah</label>
            <input
              type="text"
              maxLength={120}
              value={form.headmasterName}
              onChange={(e) => setForm({ ...form, headmasterName: e.target.value })}
              placeholder="Drs. H. Ahmad Suryadi, M.Pd."
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">NIP Kepala Sekolah</label>
            <input
              type="text"
              maxLength={40}
              value={form.headmasterNip}
              onChange={(e) => setForm({ ...form, headmasterNip: e.target.value })}
              placeholder="19680512 199403 1 007"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Wakasek Bidang Kurikulum</label>
            <input
              type="text"
              maxLength={120}
              value={form.curriculumHeadName}
              onChange={(e) => setForm({ ...form, curriculumHeadName: e.target.value })}
              placeholder="Ratna Wijaya, S.Pd., M.M."
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">NIP Wakasek Kurikulum</label>
            <input
              type="text"
              maxLength={40}
              value={form.curriculumHeadNip}
              onChange={(e) => setForm({ ...form, curriculumHeadNip: e.target.value })}
              placeholder="19791104 200501 2 012"
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>

          <div className="md:col-span-2 pt-2 border-t border-slate-100">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Batas Maksimal Jam Mengajar Guru Global (JP / Minggu)
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="number"
                min={1}
                max={60}
                value={form.globalMaxJpPerTeacher}
                onChange={(e) => setForm({ ...form, globalMaxJpPerTeacher: Number(e.target.value) })}
                className="w-32 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <span className="text-sm text-slate-600">
                Sistem akan menggunakan nilai terkecil antara batas individu guru dan batas global ini saat menyusun jadwal otomatis.
              </span>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
