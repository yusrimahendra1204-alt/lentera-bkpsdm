/**
 * Helper penomoran tahunan & ekstraksi tahun yang konsisten
 * untuk mode JSON (server.js) dan mode MySQL (server_mysql.js).
 */

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

function getLocalNow() {
  return new Date(Date.now() + WITA_OFFSET_MS);
}

function getLocalYear() {
  return getLocalNow().getUTCFullYear();
}

function getLocalMonthRomawi(dateStr = '') {
  if (dateStr) {
    const clean = String(dateStr).trim();
    const m = clean.match(/^\d{4}-(\d{2})-\d{2}/);
    if (m) {
      const idx = parseInt(m[1], 10) - 1;
      if (idx >= 0 && idx < 12) return ROMAWI[idx];
    }
  }
  return ROMAWI[getLocalNow().getUTCMonth()];
}

function extractValidYear(val) {
  if (!val) return null;
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    const y = new Date(val.getTime() + WITA_OFFSET_MS).getUTCFullYear();
    return y >= 2020 && y <= 2100 ? y : null;
  }
  const s = String(val).trim();
  const m = s.match(/^(\d{4})(?:[-/]|$)/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  return y >= 2020 && y <= 2100 ? y : null;
}

function getRecordYear(item, type) {
  if (!item || typeof item !== 'object') return null;

  if (type === 'SK') {
    const noMatch = String(item.no_surat_keluar || '').trim().match(/\/(\d{4})$/);
    if (noMatch) {
      const y = parseInt(noMatch[1], 10);
      if (y >= 2020 && y <= 2100) return y;
    }
    const agMatch = String(item.no_agenda || '').trim().match(/^SK-(\d{4})-/i);
    if (agMatch) {
      const y = parseInt(agMatch[1], 10);
      if (y >= 2020 && y <= 2100) return y;
    }
    return extractValidYear(item.tgl_surat);
  }

  if (type === 'SPT') {
    const noMatch = String(item.no_surat_tugas || '').trim().match(/\/(\d{4})$/);
    if (noMatch) {
      const y = parseInt(noMatch[1], 10);
      if (y >= 2020 && y <= 2100) return y;
    }
    return extractValidYear(item.tgl_berangkat) || extractValidYear(item.tgl_kembali);
  }

  if (type === 'SM') {
    const agMatch = String(item.no_agenda || '').trim().match(/^SM-(\d{4})-/i);
    if (agMatch) {
      const y = parseInt(agMatch[1], 10);
      if (y >= 2020 && y <= 2100) return y;
    }
    return extractValidYear(item.tgl_diterima) || extractValidYear(item.tgl_surat);
  }

  return null;
}

function extractUrutFromNumber(noStr) {
  const m = String(noStr || '').match(/\/0*(\d+)\//);
  if (!m) return 0;
  const num = parseInt(m[1], 10);
  return num > 0 && num < 2000 ? num : 0;
}

function getYearNumberStats(items, type, year) {
  const targetYear = Number(year);
  const field = type === 'SPT' ? 'no_surat_tugas' : 'no_surat_keluar';
  let maxUrut = 0;
  let yearCount = 0;
  const usedUruts = new Set();

  for (const row of (items || [])) {
    if (getRecordYear(row, type) !== targetYear) continue;
    yearCount++;
    const num = extractUrutFromNumber(row[field]);
    if (num > 0) {
      usedUruts.add(num);
      if (num > maxUrut) maxUrut = num;
    }
  }

  return { maxUrut, yearCount, usedUruts };
}

function getNextAgendaFromList(items, prefix, type, year) {
  const targetYear = Number(year);
  const prefixUpper = `${prefix}-${targetYear}-`.toUpperCase();
  let maxSeq = 0;

  for (const row of (items || [])) {
    const agenda = String(row.no_agenda || '').trim();
    const matchesPrefix = agenda.toUpperCase().startsWith(prefixUpper);
    if (!matchesPrefix && getRecordYear(row, type) !== targetYear) continue;
    if (matchesPrefix) {
      const seq = parseInt(agenda.split('-').pop(), 10) || 0;
      if (seq > maxSeq) maxSeq = seq;
    }
  }

  return `${prefix}-${targetYear}-${String(maxSeq + 1).padStart(3, '0')}`;
}

function resolveTargetYear(submittedNo, dateStr) {
  const noMatch = String(submittedNo || '').trim().match(/\/(\d{4})$/);
  if (noMatch) {
    const y = parseInt(noMatch[1], 10);
    if (y >= 2020 && y <= 2100) return y;
  }
  const dateYear = extractValidYear(dateStr);
  if (dateYear) return dateYear;
  return getLocalYear();
}

function resolveOfficialNumber({ submittedNo, defaultPrefix, dateStr, items, type }) {
  const year = resolveTargetYear(submittedNo, dateStr);
  const monthRomawi = getLocalMonthRomawi(dateStr);
  const { maxUrut, yearCount, usedUruts } = getYearNumberStats(items, type, year);
  const nextUrut = maxUrut > 0 ? maxUrut + 1 : yearCount + 1;
  const formattedUrut = String(nextUrut).padStart(3, '0');
  const trimmed = String(submittedNo || '').trim();

  if (!trimmed) {
    return {
      year,
      noSurat: `${defaultPrefix}/${formattedUrut}/BKPSDM/${monthRomawi}/${year}`
    };
  }

  const submittedUrut = extractUrutFromNumber(trimmed);
  if (submittedUrut > 0 && usedUruts.has(submittedUrut)) {
    return {
      year,
      noSurat: trimmed.replace(/\/0*\d+\//, `/${formattedUrut}/`)
    };
  }

  return { year, noSurat: trimmed };
}

module.exports = {
  ROMAWI,
  getLocalYear,
  getLocalMonthRomawi,
  extractValidYear,
  getRecordYear,
  extractUrutFromNumber,
  getYearNumberStats,
  getNextAgendaFromList,
  resolveTargetYear,
  resolveOfficialNumber
};
