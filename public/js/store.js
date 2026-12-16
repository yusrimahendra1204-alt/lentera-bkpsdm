// Store & Data Management - Sistem Informasi Persuratan BKPSDM Luwu Timur
const Store = {
  state: {
    pegawai: [],
    surat_masuk: [],
    disposisi: [],
    surat_keluar: [],
    surat_tugas: [],
    currentRole: 'admin', // admin | kepala_bkpsdm | sekretaris | kabid | pegawai
    currentUser: null,
    isLoggedIn: localStorage.getItem('bkpsdm_logged_in') === 'true' // strictly false unless explicitly logged in
  },

  listeners: [],

  // Subscribe to state updates
  subscribe(callback) {
    this.listeners.push(callback);
  },

  notify() {
    this.listeners.forEach(cb => cb(this.state));
  },

  normalizeDateStr(val) {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (s.includes('T')) {
      const parsed = new Date(s);
      if (!isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const day = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }
      return s.split('T')[0];
    }
    return s.split(' ')[0];
  },

  normalizeRecord(row) {
    if (!row || typeof row !== 'object') return row;
    const fields = ['tgl_surat', 'tgl_diterima', 'tgl_berangkat', 'tgl_kembali', 'batas_waktu'];
    for (const f of fields) {
      if (row[f]) row[f] = this.normalizeDateStr(row[f]);
    }
    return row;
  },

  ROMAWI: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'],

  getCurrentYear() {
    return String(new Date().getFullYear());
  },

  getMonthRomawi(dateStr = '') {
    if (dateStr) {
      const m = String(dateStr).trim().match(/^\d{4}-(\d{2})-\d{2}/);
      if (m) {
        const idx = parseInt(m[1], 10) - 1;
        if (idx >= 0 && idx < 12) return this.ROMAWI[idx];
      }
    }
    return this.ROMAWI[new Date().getMonth()];
  },

  extractValidYear(val) {
    if (!val) return '';
    const s = this.normalizeDateStr(val);
    const m = s.match(/^(\d{4})(?:[-/]|$)/);
    if (!m) return '';
    const y = parseInt(m[1], 10);
    return y >= 2020 && y <= 2100 ? String(y) : '';
  },

  getRecordYear(item, type) {
    if (!item || typeof item !== 'object') return '';
    if (type === 'SK') {
      const noMatch = String(item.no_surat_keluar || '').trim().match(/\/(\d{4})$/);
      if (noMatch) {
        const y = parseInt(noMatch[1], 10);
        if (y >= 2020 && y <= 2100) return String(y);
      }
      const agMatch = String(item.no_agenda || '').trim().match(/^SK-(\d{4})-/i);
      if (agMatch) {
        const y = parseInt(agMatch[1], 10);
        if (y >= 2020 && y <= 2100) return String(y);
      }
      return this.extractValidYear(item.tgl_surat);
    }
    if (type === 'SPT') {
      const noMatch = String(item.no_surat_tugas || '').trim().match(/\/(\d{4})$/);
      if (noMatch) {
        const y = parseInt(noMatch[1], 10);
        if (y >= 2020 && y <= 2100) return String(y);
      }
      return this.extractValidYear(item.tgl_berangkat) || this.extractValidYear(item.tgl_kembali);
    }
    if (type === 'SM') {
      const agMatch = String(item.no_agenda || '').trim().match(/^SM-(\d{4})-/i);
      if (agMatch) {
        const y = parseInt(agMatch[1], 10);
        if (y >= 2020 && y <= 2100) return String(y);
      }
      return this.extractValidYear(item.tgl_diterima) || this.extractValidYear(item.tgl_surat);
    }
    return '';
  },

  getAvailableYears(list, type) {
    const currentYear = this.getCurrentYear();
    const years = new Set([currentYear]);
    (list || []).forEach(item => {
      const y = this.getRecordYear(item, type);
      if (y) years.add(y);
    });
    const sorted = Array.from(years).sort((a, b) => Number(b) - Number(a));
    return [...sorted, 'all'];
  },

  renderYearOptions(list, type, selectedYear) {
    const currentYear = this.getCurrentYear();
    return this.getAvailableYears(list, type).map(year => {
      const label = year === 'all'
        ? 'Semua Tahun'
        : (year === currentYear ? `${year} (Tahun Berjalan)` : year);
      return `<option value="${year}" ${String(selectedYear) === String(year) ? 'selected' : ''}>${label}</option>`;
    }).join('');
  },

  filterByYear(list, year, type) {
    if (!year || year === 'all') return list || [];
    const target = String(year);
    return (list || []).filter(item => this.getRecordYear(item, type) === target);
  },

  extractUrutFromNumber(noStr) {
    const m = String(noStr || '').match(/\/0*(\d+)\//);
    if (!m) return 0;
    const num = parseInt(m[1], 10);
    return num > 0 && num < 2000 ? num : 0;
  },

  getNextUrutNumber(list, type, targetYear = this.getCurrentYear()) {
    const items = this.filterByYear(list, targetYear, type);
    const field = type === 'SPT' ? 'no_surat_tugas' : 'no_surat_keluar';
    let max = 0;
    for (const item of items) {
      const num = this.extractUrutFromNumber(item[field]);
      if (num > max) max = num;
    }
    return max > 0 ? max + 1 : 1;
  },

  getLatestRecord(list, type, targetYear = this.getCurrentYear()) {
    const items = targetYear === 'all' ? (list || []) : this.filterByYear(list, targetYear, type);
    if (!items.length) return null;
    const field = type === 'SPT' ? 'no_surat_tugas' : 'no_surat_keluar';
    let best = items[0];
    let bestYear = Number(this.getRecordYear(best, type) || 0);
    let bestUrut = type === 'SM' ? 0 : this.extractUrutFromNumber(best[field]);
    let bestId = Number(best.id || 0);

    for (const item of items) {
      const y = Number(this.getRecordYear(item, type) || 0);
      const u = type === 'SM' ? 0 : this.extractUrutFromNumber(item[field]);
      const id = Number(item.id || 0);
      if (
        y > bestYear ||
        (y === bestYear && u > bestUrut) ||
        (y === bestYear && u === bestUrut && id > bestId)
      ) {
        best = item;
        bestYear = y;
        bestUrut = u;
        bestId = id;
      }
    }
    return best;
  },

  getNextAgendaNumber(prefix, list, type, targetYear = this.getCurrentYear()) {
    const yearStr = String(targetYear || this.getCurrentYear());
    const prefixUpper = `${prefix}-${yearStr}-`.toUpperCase();
    let maxSeq = 0;
    for (const item of (list || [])) {
      const agenda = String(item.no_agenda || '').trim();
      if (agenda.toUpperCase().startsWith(prefixUpper)) {
        const seq = parseInt(agenda.split('-').pop(), 10) || 0;
        if (seq > maxSeq) maxSeq = seq;
      }
    }
    return `${prefix}-${yearStr}-${String(maxSeq + 1).padStart(3, '0')}`;
  },

  // Initialize and load from server
  async init() {
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          this.state.pegawai = json.data.pegawai || [];
          this.state.surat_masuk = (json.data.surat_masuk || []).map(r => this.normalizeRecord(r));
          this.state.disposisi = (json.data.disposisi || []).map(r => this.normalizeRecord(r));
          this.state.surat_keluar = (json.data.surat_keluar || []).map(r => this.normalizeRecord(r));
          this.state.surat_tugas = (json.data.surat_tugas || []).map(r => this.normalizeRecord(r));
          
          // Check saved user session
          const savedUserId = localStorage.getItem('bkpsdm_user_id');
          if (savedUserId) {
            const found = this.state.pegawai.find(p => p.id === parseInt(savedUserId, 10));
            if (found) {
              this.state.currentUser = found;
              this.state.currentRole = found.role;
            } else {
              this.setRole(this.state.currentRole);
            }
          } else {
            this.setRole(this.state.currentRole);
          }
          return true;
        }
      }
    } catch (err) {
      console.error('Failed to load state from API:', err);
    }
    return false;
  },

  // Authentication Login
  async login(nip, password) {
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nip, password })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        this.state.isLoggedIn = true;
        this.state.currentUser = json.user;
        this.state.currentRole = json.user.role;
        localStorage.setItem('bkpsdm_logged_in', 'true');
        localStorage.setItem('bkpsdm_user_id', String(json.user.id));
        this.notify();
        return { success: true, user: json.user };
      }
      return { success: false, message: json.message || 'Login gagal' };
    } catch (err) {
      return { success: false, message: err.message };
    }
  },

  // Authentication Logout
  async logout() {
    try { await fetch('/api/logout', { method: 'POST' }); } catch (err) { /* tetap bersihkan sesi lokal */ }
    this.state.isLoggedIn = false;
    localStorage.setItem('bkpsdm_logged_in', 'false');
    localStorage.removeItem('bkpsdm_user_id');
    this.notify();
  },

  // Add Pegawai
  async addPegawai(pegawaiData) {
    try {
      const res = await fetch('/api/pegawai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pegawaiData)
      });
      const json = await res.json();
      if (res.ok && json.success) {
        this.state.pegawai.push(json.data);
        this.notify();
        return json;
      }
      return json;
    } catch (err) {
      return { success: false, message: err.message };
    }
  },

  // Update Pegawai
  async updatePegawai(id, pegawaiData) {
    try {
      const res = await fetch(`/api/pegawai/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pegawaiData)
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const idx = this.state.pegawai.findIndex(p => p.id === id);
        if (idx !== -1) this.state.pegawai[idx] = json.data;
        this.notify();
        return json;
      }
      return json;
    } catch (err) {
      return { success: false, message: err.message };
    }
  },

  // Delete Pegawai
  async deletePegawai(id) {
    try {
      const res = await fetch(`/api/pegawai/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (res.ok && json.success) {
        this.state.pegawai = this.state.pegawai.filter(p => p.id !== id);
        this.notify();
        return json;
      }
      return json;
    } catch (err) {
      return { success: false, message: err.message };
    }
  },

  // Set active role for simulation & testing
  setRole(role) {
    this.state.currentRole = role;
    const fallback = this.state.pegawai[0] || null;
    if (role === 'kepala_bkpsdm') {
      this.state.currentUser = this.state.pegawai.find(p => p.role === 'kepala_bkpsdm') || fallback;
    } else if (role === 'admin') {
      this.state.currentUser = this.state.pegawai.find(p => p.role === 'admin') || fallback;
    } else if (role === 'sekretaris') {
      this.state.currentUser = this.state.pegawai.find(p => p.role === 'sekretaris') || fallback;
    } else if (role === 'kabid') {
      this.state.currentUser = this.state.pegawai.find(p => p.role === 'kabid') || fallback;
    } else {
      this.state.currentUser = this.state.pegawai.find(p => p.role === 'pegawai') || fallback;
    }
    if (this.state.currentUser) {
      localStorage.setItem('bkpsdm_user_id', String(this.state.currentUser.id));
    }
    this.notify();
  },

  // Search classification codes via API
  async searchKlasifikasi(query = '', kategori = '', limit = 15) {
    try {
      const params = new URLSearchParams();
      if (query) params.append('q', query);
      if (kategori) params.append('kat', kategori);
      params.append('limit', limit);

      const res = await fetch(`/api/klasifikasi?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        return json.data || [];
      }
    } catch (err) {
      console.error('Search error:', err);
    }
    return [];
  },

  // Add Surat Masuk
  async addSuratMasuk(data) {
    let savedData = null;
    try {
      const res = await fetch('/api/surat-masuk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/surat-masuk offline, simpan secara lokal:', err);
    }

    if (!savedData) {
      const newId = (this.state.surat_masuk.length ? Math.max(...this.state.surat_masuk.map(s => s.id)) : 0) + 1;
      const tglDiterima = data.tgl_diterima || App.getTodayDate();
      const targetYear = this.extractValidYear(tglDiterima) || this.getCurrentYear();
      savedData = {
        id: newId,
        no_agenda: data.no_agenda || this.getNextAgendaNumber('SM', this.state.surat_masuk, 'SM', targetYear),
        no_surat_pengirim: data.no_surat_pengirim || '',
        instansi_pengirim: data.instansi_pengirim || '',
        kode_internal: data.kode_internal || '800',
        nama_klasifikasi_internal: data.nama_klasifikasi_internal || 'Kepegawaian',
        perihal: data.perihal || '',
        tgl_surat: data.tgl_surat || App.getTodayDate(),
        tgl_diterima: data.tgl_diterima || App.getTodayDate(),
        sifat_surat: data.sifat_surat || 'Biasa',
        lampiran: data.lampiran || '1 Berkas',
        status_disposisi: data.status_disposisi || 'Menunggu Disposisi',
        file_name: data.file_name || 'surat_masuk.pdf'
      };
    }

    const item = this.normalizeRecord(savedData);
    this.state.surat_masuk.unshift(item);
    this.notify();
    return item;
  },

  // Update Surat Masuk
  async updateSuratMasuk(id, data) {
    let savedData = null;
    try {
      const res = await fetch(`/api/surat-masuk/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/surat-masuk offline, update secara lokal:', err);
    }

    const idx = this.state.surat_masuk.findIndex(s => s.id === id);
    if (idx !== -1) {
      const current = this.state.surat_masuk[idx];
      const item = this.normalizeRecord(savedData || { ...current, ...data });
      this.state.surat_masuk[idx] = item;
      this.notify();
      return item;
    }
    return null;
  },

  // Delete Surat Masuk
  async deleteSuratMasuk(id) {
    try {
      await fetch(`/api/surat-masuk/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('API /api/surat-masuk offline, delete secara lokal:', err);
    }
    this.state.surat_masuk = this.state.surat_masuk.filter(s => s.id !== id);
    this.state.disposisi = this.state.disposisi.filter(d => d.id_surat_masuk !== id);
    this.notify();
    return true;
  },

  // Add Disposisi
  async addDisposisi(data) {
    let savedData = null;
    try {
      const res = await fetch('/api/disposisi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/disposisi offline, menyimpan secara lokal:', err);
    }

    // Fallback optimis jika API server offline agar input pengguna tidak pernah hilang/gagal
    if (!savedData) {
      const newId = (this.state.disposisi.length ? Math.max(...this.state.disposisi.map(d => d.id)) : 0) + 1;
      const d = new Date();
      const localTs = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      savedData = {
        id: newId,
        id_surat_masuk: parseInt(data.id_surat_masuk, 10),
        dari_user: data.dari_user || 'PARHA ARIEF, S.AP (Kepala BKPSDM)',
        diteruskan_kepada: Array.isArray(data.diteruskan_kepada) ? data.diteruskan_kepada : [data.diteruskan_kepada],
        tujuan_nama: data.tujuan_nama || (Array.isArray(data.diteruskan_kepada) ? data.diteruskan_kepada.join(', ') : ''),
        sifat: data.sifat || 'B. Segera',
        instruksi: Array.isArray(data.instruksi) ? data.instruksi : (data.instruksi ? [data.instruksi] : []),
        catatan: data.catatan || '',
        batas_waktu: data.batas_waktu || '',
        status_tindak_lanjut: 'Diproses',
        created_at: localTs,
        tindak_lanjut_note: ''
      };
    }

    this.normalizeRecord(savedData);
    this.state.disposisi.unshift(savedData);
    // Update status in surat masuk
    const sm = this.state.surat_masuk.find(s => s.id === savedData.id_surat_masuk);
    if (sm) sm.status_disposisi = 'Didisposisi';
    this.notify();
    return savedData;
  },

  // Update Disposisi
  async updateDisposisi(id, data) {
    let savedData = null;
    try {
      const res = await fetch(`/api/disposisi/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/disposisi offline, update secara lokal:', err);
    }

    const index = this.state.disposisi.findIndex(d => d.id === id);
    if (index !== -1) {
      const current = this.state.disposisi[index];
      savedData = this.normalizeRecord(savedData || { ...current, ...data });
      this.state.disposisi[index] = savedData;
      if (savedData.status_tindak_lanjut === 'Selesai') {
        const sm = this.state.surat_masuk.find(s => s.id === savedData.id_surat_masuk);
        if (sm) sm.status_disposisi = 'Selesai';
      } else if (savedData.status_tindak_lanjut === 'Diproses' || savedData.status_tindak_lanjut === 'Ditangguhkan') {
        const sm = this.state.surat_masuk.find(s => s.id === savedData.id_surat_masuk);
        if (sm) sm.status_disposisi = 'Didisposisi';
      }
      this.notify();
      return savedData;
    }
    return null;
  },

  // Delete Disposisi
  async deleteDisposisi(id) {
    let success = false;
    try {
      const res = await fetch(`/api/disposisi/${id}`, { method: 'DELETE' });
      if (res.ok) {
        const json = await res.json();
        if (json.success) success = true;
      }
    } catch (err) {
      console.warn('API /api/disposisi offline, delete secara lokal:', err);
      success = true;
    }

    const disp = this.state.disposisi.find(d => d.id === id);
    const smId = disp ? disp.id_surat_masuk : null;
    this.state.disposisi = this.state.disposisi.filter(d => d.id !== id);
    if (smId && !this.state.disposisi.some(d => d.id_surat_masuk === smId)) {
      const sm = this.state.surat_masuk.find(s => s.id === smId);
      if (sm) sm.status_disposisi = 'Menunggu Disposisi';
    }
    this.notify();
    return true;
  },

  // Add Surat Keluar
  async addSuratKeluar(data) {
    let savedData = null;
    try {
      const res = await fetch('/api/surat-keluar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/surat-keluar offline, simpan secara lokal:', err);
    }

    if (!savedData) {
      const newId = (this.state.surat_keluar.length ? Math.max(...this.state.surat_keluar.map(s => s.id)) : 0) + 1;
      const tglSurat = data.tgl_surat || App.getTodayDate();
      const targetYear = this.extractValidYear(tglSurat) || this.getCurrentYear();
      savedData = {
        id: newId,
        no_agenda: data.no_agenda || this.getNextAgendaNumber('SK', this.state.surat_keluar, 'SK', targetYear),
        bidang_pembuat: data.bidang_pembuat || 'Bidang Terkait',
        kode_usulan_bidang: data.kode_usulan_bidang || data.kode_klasifikasi || '000',
        kode_klasifikasi: data.kode_klasifikasi || '000',
        nama_klasifikasi: data.nama_klasifikasi || 'Kepegawaian',
        status_komparasi_kode: data.status_komparasi_kode || (data.kode_usulan_bidang && data.kode_usulan_bidang !== data.kode_klasifikasi ? 'Dikoreksi Sistem' : 'Sesuai Standar'),
        no_surat_keluar: data.no_surat_keluar || '',
        tujuan_surat: data.tujuan_surat || '',
        perihal: data.perihal || '',
        tgl_surat: data.tgl_surat || App.getTodayDate(),
        sifat_surat: data.sifat_surat || 'Biasa',
        penandatangan: data.penandatangan || 'PARHA ARIEF, S.AP',
        metode_dokumen: 'Fisik Manual (Tanda Tangan Basah)',
        lokasi_arsip_fisik: 'Lemari Arsip Subbag Umum',
        is_surat_balasan: Boolean(data.is_surat_balasan),
        id_surat_masuk_asal: data.id_surat_masuk_asal || null,
        no_surat_pengirim_asal: data.no_surat_pengirim_asal || '',
        file_name: 'surat_keluar.pdf'
      };
    }

    this.normalizeRecord(savedData);
    this.state.surat_keluar.unshift(savedData);
    this.notify();
    return savedData;
  },

  // Update Surat Keluar
  async updateSuratKeluar(id, data) {
    let savedData = null;
    try {
      const res = await fetch(`/api/surat-keluar/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) savedData = json.data;
      }
    } catch (err) {
      console.warn('API /api/surat-keluar offline, update secara lokal:', err);
    }

    const index = this.state.surat_keluar.findIndex(s => s.id === id);
    if (index !== -1) {
      const current = this.state.surat_keluar[index];
      savedData = this.normalizeRecord(savedData || { ...current, ...data });
      this.state.surat_keluar[index] = savedData;
      this.notify();
      return savedData;
    }
    return null;
  },

  // Delete Surat Keluar
  async deleteSuratKeluar(id) {
    try {
      await fetch(`/api/surat-keluar/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('API /api/surat-keluar offline, delete secara lokal:', err);
    }
    this.state.surat_keluar = this.state.surat_keluar.filter(s => s.id !== id);
    this.notify();
    return true;
  },

  // Add Surat Tugas (SPT)
  async addSuratTugas(data) {
    let savedData = null;
    try {
      const res = await fetch('/api/surat-tugas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/surat-tugas offline, simpan secara lokal:', err);
    }

    if (!savedData) {
      const newId = (this.state.surat_tugas.length ? Math.max(...this.state.surat_tugas.map(s => s.id)) : 0) + 1;
      const tglBerangkat = data.tgl_berangkat || App.getTodayDate();
      const tahun = this.extractValidYear(tglBerangkat) || this.getCurrentYear();
      const bulan = this.getMonthRomawi(tglBerangkat);
      const nextUrut = this.getNextUrutNumber(this.state.surat_tugas, 'SPT', tahun);
      savedData = {
        id: newId,
        no_surat_tugas: data.no_surat_tugas || `800.1.11.1/${String(nextUrut).padStart(3, '0')}/BKPSDM/${bulan}/${tahun}`,
        bidang_pengusul: data.bidang_pengusul || 'Bidang Pengadaan, Pemberhentian, Kinerja, dan Informasi Kepegawaian',
        kode_klasifikasi: '800.1.11.1',
        nama_klasifikasi: 'Surat Perintah Dinas/Surat Tugas',
        personil: Array.isArray(data.personil) ? data.personil : [],
        dasar: data.dasar || '',
        maksud_tugas: data.maksud_tugas || '',
        tempat_tujuan: data.tempat_tujuan || '',
        tgl_berangkat: data.tgl_berangkat || App.getTodayDate(),
        tgl_kembali: data.tgl_kembali || App.getTodayDate(),
        lama_hari: parseInt(data.lama_hari || '1', 10),
        pembebanan_anggaran: data.pembebanan_anggaran || `DPA-SKPD BKPSDM Kabupaten Luwu Timur TA ${tahun}`,
        pejabat_penandatangan: data.pejabat_penandatangan || 'PARHA ARIEF, S.AP',
        jabatan_penandatangan: data.jabatan_penandatangan || 'Kepala BKPSDM Kabupaten Luwu Timur'
      };
    }

    const item = this.normalizeRecord(savedData);
    this.state.surat_tugas.unshift(item);
    this.notify();
    return item;
  },

  // Update Surat Tugas
  async updateSuratTugas(id, data) {
    let savedData = null;
    try {
      const res = await fetch(`/api/surat-tugas/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          savedData = json.data;
        }
      }
    } catch (err) {
      console.warn('API /api/surat-tugas offline, update secara lokal:', err);
    }

    const idx = this.state.surat_tugas.findIndex(s => s.id === id);
    if (idx !== -1) {
      const current = this.state.surat_tugas[idx];
      const item = this.normalizeRecord(savedData || { ...current, ...data });
      this.state.surat_tugas[idx] = item;
      this.notify();
      return item;
    }
    return null;
  },

  // Delete Surat Tugas
  async deleteSuratTugas(id) {
    try {
      await fetch(`/api/surat-tugas/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('API /api/surat-tugas offline, delete secara lokal:', err);
    }
    this.state.surat_tugas = this.state.surat_tugas.filter(s => s.id !== id);
    this.notify();
    return true;
  },

  // Change Password
  async changePassword(oldPassword, newPassword) {
    try {
      const user = this.state.currentUser;
      if (!user) return { success: false, message: 'Sesi pengguna tidak valid' };

      const res = await fetch('/api/user/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          old_password: oldPassword,
          new_password: newPassword
        })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        user.password = newPassword;
        this.notify();
        return json;
      }
      return json;
    } catch (err) {
      return { success: false, message: err.message };
    }
  },

  // Reset demo state
  async resetDemoData() {
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          this.state.pegawai = json.data.pegawai || [];
          this.state.surat_masuk = json.data.surat_masuk || [];
          this.state.disposisi = json.data.disposisi || [];
          this.state.surat_keluar = json.data.surat_keluar || [];
          this.state.surat_tugas = json.data.surat_tugas || [];
          this.setRole(this.state.currentRole);
          this.notify();
          return true;
        }
      }
    } catch (err) {
      console.error('Failed to reset demo data:', err);
    }
    return false;
  },

  // Bersihkan data transaksi dummy
  async clearDummyData() {
    try {
      const res = await fetch('/api/database/clear-dummy', { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          this.state.surat_masuk = [];
          this.state.disposisi = [];
          this.state.surat_keluar = [];
          this.state.surat_tugas = [];
          this.notify();
          return true;
        }
      }
    } catch (err) {
      console.error('Failed to clear dummy data:', err);
    }
    return false;
  },

  // Get database stats & file info
  async getDatabaseStats() {
    try {
      const res = await fetch('/api/database/stats');
      if (res.ok) {
        const json = await res.json();
        return json.stats;
      }
    } catch (err) {
      console.error('Failed to fetch database stats:', err);
    }
    return null;
  },

  // Restore database from JSON
  async restoreData(dataPayload) {
    try {
      const res = await fetch('/api/database/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataPayload)
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          await this.init();
          return json;
        }
      }
    } catch (err) {
      console.error('Failed to restore database:', err);
    }
    return null;
  },

  // Manual SQL sync
  async syncSql() {
    try {
      const res = await fetch('/api/database/sync-sql', { method: 'POST' });
      if (res.ok) {
        const json = await res.json();
        return json.success;
      }
    } catch (err) {
      console.error('Failed to sync SQL:', err);
    }
    return false;
  }
};
