tetetetetettetetetetetet
/* storage.js — File System Access API, IndexedDB (Directory-Handle) und CSV Lesen/Schreiben. */

const HedgeStorage = (function () {
  const DB_NAME = 'hedge-track-db';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv';
  const DIR_KEY = 'dataDir';

  const ACCOUNT_COLUMNS = [
    'id', 'name', 'startdatum', 'ek_start', 'funded_start', 'funded_groesse',
    'funded_kosten', 'status', 'ausgang', 'payout', 'enddatum', 'notiz',
  ];
  const ACCOUNT_NUMERIC_FIELDS = ['ek_start', 'funded_start', 'funded_groesse', 'funded_kosten', 'payout'];

  const ENTRY_COLUMNS = ['account_id', 'datum', 'uhrzeit', 'ek_stand', 'funded_stand', 'notiz'];
  const ENTRY_NUMERIC_FIELDS = ['ek_stand', 'funded_stand'];

  /* ---------- Feature-Erkennung ---------- */

  function isSupported() {
    return typeof window.showDirectoryPicker === 'function';
  }

  /* ---------- IndexedDB (Directory-Handle persistieren) ---------- */

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getStoredDirectoryHandle() {
    try {
      return await idbGet(DIR_KEY);
    } catch (e) {
      console.warn('Konnte Directory-Handle nicht aus IndexedDB laden', e);
      return null;
    }
  }

  async function storeDirectoryHandle(handle) {
    await idbSet(DIR_KEY, handle);
  }

  /**
   * Muss aus einer Nutzerinteraktion (Klick) heraus aufgerufen werden.
   */
  async function pickDataDirectory() {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await storeDirectoryHandle(handle);
    return handle;
  }

  /**
   * Prüft/erbittet Schreibrechte für einen Directory-Handle.
   * requestPermission benötigt eine Nutzerinteraktion (z. B. Button-Klick).
   */
  async function verifyPermission(handle, requestIfNeeded) {
    const opts = { mode: 'readwrite' };
    try {
      if ((await handle.queryPermission(opts)) === 'granted') return true;
      if (requestIfNeeded && (await handle.requestPermission(opts)) === 'granted') return true;
    } catch (e) {
      console.warn('Berechtigungsprüfung fehlgeschlagen', e);
    }
    return false;
  }

  /* ---------- Low-Level Datei-IO ---------- */

  async function readTextFile(dirHandle, filename) {
    try {
      const fileHandle = await dirHandle.getFileHandle(filename);
      const file = await fileHandle.getFile();
      return await file.text();
    } catch (e) {
      if (e.name === 'NotFoundError') return null;
      throw e;
    }
  }

  async function backupFile(dirHandle, filename) {
    const existing = await readTextFile(dirHandle, filename);
    if (existing === null) return;
    try {
      const backupDir = await dirHandle.getDirectoryHandle('_backup', { create: true });
      const bakHandle = await backupDir.getFileHandle(filename + '.bak', { create: true });
      const writable = await bakHandle.createWritable();
      await writable.write(existing);
      await writable.close();
    } catch (e) {
      console.warn('Backup fehlgeschlagen für ' + filename, e);
    }
  }

  async function writeTextFile(dirHandle, filename, content) {
    await backupFile(dirHandle, filename);
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  /* ---------- Zahlen: Dezimalkomma <-> Zahl ---------- */

  function parseGermanNumber(str) {
    if (str === null || str === undefined) return 0;
    const s = String(str).trim();
    if (s === '') return 0;
    let normalized;
    if (s.includes(',') && s.includes('.')) {
      normalized = s.replace(/\./g, '').replace(',', '.');
    } else if (s.includes(',')) {
      normalized = s.replace(',', '.');
    } else {
      normalized = s;
    }
    const n = parseFloat(normalized);
    return isNaN(n) ? 0 : n;
  }

  function formatGermanNumber(num, decimals) {
    decimals = decimals === undefined ? 2 : decimals;
    if (num === null || num === undefined || num === '') return '';
    const n = Number(num);
    if (isNaN(n)) return '';
    return n.toFixed(decimals).replace('.', ',');
  }

  /* ---------- CSV Parsing / Serialisierung (Semikolon, Quotes, BOM) ---------- */

  function parseCSV(text) {
    const cleaned = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < cleaned.length; i++) {
      const c = cleaned[i];
      if (inQuotes) {
        if (c === '"') {
          if (cleaned[i + 1] === '"') { field += '"'; i++; }
          else { inQuotes = false; }
        } else {
          field += c;
        }
      } else {
        if (c === '"') {
          inQuotes = true;
        } else if (c === ';') {
          row.push(field); field = '';
        } else if (c === '\r') {
          // ignoriere, \n folgt
        } else if (c === '\n') {
          row.push(field); field = '';
          rows.push(row); row = [];
        } else {
          field += c;
        }
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => !(r.length === 1 && r[0] === ''));
  }

  function csvField(value) {
    const s = value === null || value === undefined ? '' : String(value);
    if (/[;"\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function serializeCSV(objects, columns, numericFields) {
    const numericSet = new Set(numericFields || []);
    const lines = [columns.join(';')];
    for (const obj of objects) {
      const line = columns.map((col) => {
        const val = obj[col];
        if (numericSet.has(col)) {
          return csvField(val === '' || val === null || val === undefined ? '' : formatGermanNumber(val));
        }
        return csvField(val);
      }).join(';');
      lines.push(line);
    }
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  function rowToObject(row, header) {
    const obj = {};
    header.forEach((key, idx) => { obj[key.trim()] = row[idx] !== undefined ? row[idx] : ''; });
    return obj;
  }

  /* ---------- Domänen-spezifisches Laden/Speichern ---------- */

  function normalizeAccount(raw) {
    return {
      id: parseInt(raw.id, 10) || 0,
      name: raw.name || '',
      startdatum: raw.startdatum || '',
      ek_start: parseGermanNumber(raw.ek_start),
      funded_start: parseGermanNumber(raw.funded_start),
      funded_groesse: raw.funded_groesse === '' || raw.funded_groesse === undefined ? null : parseGermanNumber(raw.funded_groesse),
      funded_kosten: raw.funded_kosten === '' || raw.funded_kosten === undefined ? 0 : parseGermanNumber(raw.funded_kosten),
      status: raw.status || 'offen',
      ausgang: raw.ausgang || '',
      payout: raw.payout === '' || raw.payout === undefined ? null : parseGermanNumber(raw.payout),
      enddatum: raw.enddatum || '',
      notiz: raw.notiz || '',
    };
  }

  function normalizeEntry(raw) {
    return {
      account_id: parseInt(raw.account_id, 10) || 0,
      datum: raw.datum || '',
      uhrzeit: raw.uhrzeit || '',
      ek_stand: parseGermanNumber(raw.ek_stand),
      funded_stand: parseGermanNumber(raw.funded_stand),
      notiz: raw.notiz || '',
    };
  }

  async function loadAccounts(dirHandle) {
    const text = await readTextFile(dirHandle, 'accounts.csv');
    if (text === null) return [];
    const rows = parseCSV(text);
    if (rows.length === 0) return [];
    const header = rows[0];
    return rows.slice(1).map((r) => normalizeAccount(rowToObject(r, header)));
  }

  async function loadEntries(dirHandle) {
    const text = await readTextFile(dirHandle, 'eintraege.csv');
    if (text === null) return [];
    const rows = parseCSV(text);
    if (rows.length === 0) return [];
    const header = rows[0];
    return rows.slice(1).map((r) => normalizeEntry(rowToObject(r, header)));
  }

  async function saveAccounts(dirHandle, accounts) {
    const text = serializeCSV(accounts, ACCOUNT_COLUMNS, ACCOUNT_NUMERIC_FIELDS);
    await writeTextFile(dirHandle, 'accounts.csv', text);
  }

  async function saveEntries(dirHandle, entries) {
    const text = serializeCSV(entries, ENTRY_COLUMNS, ENTRY_NUMERIC_FIELDS);
    await writeTextFile(dirHandle, 'eintraege.csv', text);
  }

  async function ensureFilesExist(dirHandle) {
    const accountsText = await readTextFile(dirHandle, 'accounts.csv');
    if (accountsText === null) await saveAccounts(dirHandle, []);
    const entriesText = await readTextFile(dirHandle, 'eintraege.csv');
    if (entriesText === null) await saveEntries(dirHandle, []);
  }

  return {
    isSupported,
    getStoredDirectoryHandle,
    storeDirectoryHandle,
    pickDataDirectory,
    verifyPermission,
    ensureFilesExist,
    loadAccounts,
    loadEntries,
    saveAccounts,
    saveEntries,
    parseGermanNumber,
    formatGermanNumber,
    // für Tests exponiert:
    parseCSV,
    serializeCSV,
  };
})();
