/* app.js — Navigation, Start, zentraler State. */

(function () {
  const state = {
    dirHandle: null,
    accounts: [],
    entries: [],
    view: 'dashboard',
    detailOrigin: 'dashboard',
    selectedAccountId: null,
    dashboardPeriod: 'monat',
    showingNewAccountForm: false,
    closeAccountModal: false,
    editingEntry: null,
    deletingEntry: null,
  };

  const navEl = document.getElementById('nav');
  const contentEl = document.getElementById('content');

  function showError(msg) {
    let banner = document.getElementById('error-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'error-banner';
      document.body.insertBefore(banner, document.body.firstChild);
    }
    banner.textContent = msg;
    banner.style.display = 'block';
    clearTimeout(window.__hedgeErrTimer);
    window.__hedgeErrTimer = setTimeout(() => { banner.style.display = 'none'; }, 7000);
  }

  async function persistAccounts() {
    try {
      await HedgeStorage.saveAccounts(state.dirHandle, state.accounts);
    } catch (e) {
      showError('Fehler beim Speichern der Accounts: ' + e.message);
    }
  }

  async function persistEntries() {
    try {
      await HedgeStorage.saveEntries(state.dirHandle, state.entries);
    } catch (e) {
      showError('Fehler beim Speichern der Einträge: ' + e.message);
    }
  }

  function render() {
    HedgeViews.renderNav(navEl, state, navigate);
    switch (state.view) {
      case 'dashboard':
        HedgeViews.renderDashboard(contentEl, state, actions);
        break;
      case 'offen':
        HedgeViews.renderOffen(contentEl, state, actions);
        break;
      case 'geschlossen':
        HedgeViews.renderGeschlossen(contentEl, state, actions);
        break;
      case 'detail':
        HedgeViews.renderDetail(contentEl, state, actions);
        break;
    }
  }

  function navigate(view) {
    state.view = view;
    if (view !== 'detail') state.showingNewAccountForm = false;
    render();
  }

  function openDetail(id, origin) {
    state.selectedAccountId = id;
    state.detailOrigin = origin;
    state.view = 'detail';
    state.closeAccountModal = false;
    state.editingEntry = null;
    state.deletingEntry = null;
    render();
  }

  function nextAccountId() {
    return state.accounts.reduce((max, a) => Math.max(max, a.id), 0) + 1;
  }

  const actions = {
    navigate,
    openDetail,

    setDashboardPeriod(p) {
      state.dashboardPeriod = p;
      render();
    },

    showNewAccountForm() {
      state.showingNewAccountForm = true;
      render();
    },
    cancelNewAccountForm() {
      state.showingNewAccountForm = false;
      render();
    },
    async createAccount(fields) {
      const account = {
        id: nextAccountId(),
        name: fields.name || '',
        startdatum: fields.startdatum || HedgeViews.todayStr(),
        ek_start: HedgeStorage.parseGermanNumber(fields.ek_start),
        funded_start: HedgeStorage.parseGermanNumber(fields.funded_start),
        funded_groesse: fields.funded_groesse ? HedgeStorage.parseGermanNumber(fields.funded_groesse) : null,
        funded_kosten: fields.funded_kosten ? HedgeStorage.parseGermanNumber(fields.funded_kosten) : 0,
        status: 'offen',
        ausgang: '',
        payout: null,
        enddatum: '',
        notiz: fields.notiz || '',
      };
      state.accounts.push(account);
      state.showingNewAccountForm = false;
      await persistAccounts();
      render();
    },

    async addEntry(accountId, fields) {
      const entry = {
        account_id: accountId,
        datum: fields.datum || HedgeViews.todayStr(),
        uhrzeit: fields.uhrzeit || '',
        ek_stand: HedgeStorage.parseGermanNumber(fields.ek_stand),
        funded_stand: HedgeStorage.parseGermanNumber(fields.funded_stand),
        notiz: fields.notiz || '',
      };
      state.entries.push(entry);
      await persistEntries();
      render();
    },

    editEntry(entry) {
      state.editingEntry = entry;
      render();
    },
    cancelEditEntry() {
      state.editingEntry = null;
      render();
    },
    async saveEntryEdit(entry, data) {
      entry.ek_stand = HedgeStorage.parseGermanNumber(data.ek_stand);
      entry.funded_stand = HedgeStorage.parseGermanNumber(data.funded_stand);
      entry.datum = data.datum;
      entry.uhrzeit = data.uhrzeit;
      entry.notiz = data.notiz || '';
      state.editingEntry = null;
      await persistEntries();
      render();
    },

    deleteEntry(entry) {
      state.deletingEntry = entry;
      render();
    },
    cancelDeleteEntry() {
      state.deletingEntry = null;
      render();
    },
    async confirmDeleteEntry(entry) {
      const idx = state.entries.indexOf(entry);
      if (idx >= 0) state.entries.splice(idx, 1);
      state.deletingEntry = null;
      await persistEntries();
      render();
    },

    showCloseAccountModal() {
      state.closeAccountModal = true;
      render();
    },
    cancelCloseAccountModal() {
      state.closeAccountModal = false;
      render();
    },
    async closeAccount(id, payload) {
      const account = state.accounts.find((a) => a.id === id);
      if (!account) return;
      account.status = 'geschlossen';
      account.ausgang = payload.ausgang;
      account.payout = payload.payout;
      account.funded_kosten = payload.funded_kosten;
      account.enddatum = payload.enddatum;
      state.closeAccountModal = false;
      await persistAccounts();
      render();
    },
    async reopenAccount(id) {
      const account = state.accounts.find((a) => a.id === id);
      if (!account) return;
      account.status = 'offen';
      account.ausgang = '';
      account.payout = null;
      account.enddatum = '';
      await persistAccounts();
      render();
    },
  };

  async function loadAndRender() {
    await HedgeStorage.ensureFilesExist(state.dirHandle);
    state.accounts = await HedgeStorage.loadAccounts(state.dirHandle);
    state.entries = await HedgeStorage.loadEntries(state.dirHandle);
    navEl.style.display = '';
    render();
  }

  async function connectNew() {
    try {
      const handle = await HedgeStorage.pickDataDirectory();
      state.dirHandle = handle;
      await loadAndRender();
    } catch (e) {
      if (e.name === 'AbortError') return;
      HedgeViews.renderConnectScreen(contentEl, { supported: true, needsPermission: false, onConnect: connectNew, error: e.message });
    }
  }

  async function connectExisting(handle) {
    try {
      const granted = await HedgeStorage.verifyPermission(handle, true);
      if (!granted) throw new Error('Zugriff wurde nicht erteilt.');
      state.dirHandle = handle;
      await loadAndRender();
    } catch (e) {
      HedgeViews.renderConnectScreen(contentEl, { supported: true, needsPermission: true, onConnect: () => connectExisting(handle), error: e.message });
    }
  }

  function initTheme() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    function current() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
    function updateLabel() { btn.textContent = current() === 'dark' ? 'Hell' : 'Dunkel'; }
    updateLabel();
    btn.addEventListener('click', () => {
      const next = current() === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('hedge-track-theme', next); } catch (e) {}
      updateLabel();
    });
  }

  async function init() {
    if (!HedgeStorage.isSupported()) {
      navEl.style.display = 'none';
      HedgeViews.renderConnectScreen(contentEl, { supported: false });
      return;
    }
    const stored = await HedgeStorage.getStoredDirectoryHandle();
    if (stored) {
      const granted = await HedgeStorage.verifyPermission(stored, false);
      if (granted) {
        state.dirHandle = stored;
        await loadAndRender();
      } else {
        navEl.style.display = 'none';
        HedgeViews.renderConnectScreen(contentEl, { supported: true, needsPermission: true, onConnect: () => connectExisting(stored) });
      }
      return;
    }
    navEl.style.display = 'none';
    HedgeViews.renderConnectScreen(contentEl, { supported: true, needsPermission: false, onConnect: connectNew });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    init();
  });
})();
