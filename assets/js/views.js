/* views.js — Rendering für Dashboard, Offen, Geschlossen, Detail und Formulare. */

const HedgeViews = (function () {
  /* ---------- Formatierung ---------- */

  function fmtMoney(n) {
    if (n === null || n === undefined || isNaN(n)) return '–';
    const abs = Math.abs(n);
    const parts = abs.toFixed(2).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-' : '') + parts[0] + ',' + parts[1];
  }

  function amountSpan(n, opts) {
    opts = opts || {};
    const span = document.createElement('span');
    if (n === null || n === undefined || isNaN(n)) {
      span.className = 'num';
      span.textContent = '–';
      return span;
    }
    const signed = !!opts.signed;
    span.className = 'num' + (n < 0 ? ' neg' : '');
    const prefix = signed && n > 0 ? '+' : '';
    span.textContent = prefix + fmtMoney(n) + ' $';
    return span;
  }

  function ratioText(r) {
    if (r === null || r === undefined) return '–';
    return '1 : ' + r.toFixed(2).replace('.', ',');
  }

  function deviationSpan(devPct) {
    const span = document.createElement('span');
    if (devPct === null || devPct === undefined) {
      span.className = 'num';
      span.textContent = '–';
      return span;
    }
    span.className = 'num' + (Math.abs(devPct) > 10 ? ' dev-high' : ' dev-ok');
    span.textContent = (devPct > 0 ? '+' : '') + devPct.toFixed(1).replace('.', ',') + ' %';
    return span;
  }

  function fmtDate(d) {
    if (!d) return '–';
    const [y, m, day] = d.split('-');
    return day + '.' + m + '.' + y;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'class') node.className = attrs[k];
      else if (k.startsWith('on') && typeof attrs[k] === 'function') node.addEventListener(k.slice(2), attrs[k]);
      else node.setAttribute(k, attrs[k]);
    }
    (children || []).forEach((c) => node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  /* ---------- Verbindungs-/Fehlerbildschirme ---------- */

  function renderConnectScreen(container, info) {
    clear(container);
    const box = el('div', { class: 'connect-box' });
    if (!info.supported) {
      box.appendChild(el('h2', {}, ['File System Access API nicht verfügbar']));
      box.appendChild(el('p', {}, [
        'Dein Browser unterstützt die File System Access API nicht oder sie ist deaktiviert.',
      ]));
      box.appendChild(el('p', {}, [
        'In Brave: Adresse ', el('code', {}, ['brave://flags']),
        ' öffnen, nach „File System Access API“ suchen, auf „Enabled“ stellen und Brave neu starten.',
      ]));
    } else {
      box.appendChild(el('h2', {}, ['Hedge-Track']));
      box.appendChild(el('p', {}, [
        info.needsPermission
          ? 'Der Zugriff auf deinen Datenordner muss erneut bestätigt werden.'
          : 'Wähle einen lokalen Ordner, in dem Hedge-Track deine CSV-Dateien speichert.',
      ]));
      box.appendChild(el('button', { class: 'btn-primary', onclick: info.onConnect }, ['Datenordner verbinden']));
      if (info.error) box.appendChild(el('p', { class: 'error-text' }, [info.error]));
    }
    container.appendChild(box);
  }

  /* ---------- Navigation ---------- */

  function renderNav(container, state, onNavigate) {
    clear(container);
    const tabs = [
      ['dashboard', 'Dashboard'],
      ['offen', 'Offen'],
      ['geschlossen', 'Geschlossen'],
    ];
    tabs.forEach(([key, label]) => {
      const isActive = state.view === key || (state.view === 'detail' && state.detailOrigin === key);
      container.appendChild(el('button', {
        class: 'nav-tab' + (isActive ? ' active' : ''),
        onclick: () => onNavigate(key),
      }, [label]));
    });
  }

  /* ---------- Dashboard ---------- */

  function renderDashboard(container, state, actions) {
    clear(container);
    const closedAccounts = state.accounts.filter((a) => a.status === 'geschlossen');
    const periodType = state.dashboardPeriod;

    const periodSwitch = el('div', { class: 'period-switch' });
    [['woche', 'Woche'], ['monat', 'Monat'], ['quartal', 'Quartal'], ['jahr', 'Jahr']].forEach(([key, label]) => {
      periodSwitch.appendChild(el('button', {
        class: 'chip' + (periodType === key ? ' active' : ''),
        onclick: () => actions.setDashboardPeriod(key),
      }, [label]));
    });
    container.appendChild(periodSwitch);

    const resultsByAccount = closedAccounts.map((a) => ({ account: a, result: computeClosedResult(a, state.entries) }));

    const todayKey = HedgeCalc.periodKey(todayStr(), periodType);
    const prevKey = HedgeCalc.previousPeriodKey(todayKey, periodType);

    const sumForKey = (key) => resultsByAccount
      .filter((r) => r.account.enddatum && HedgeCalc.periodKey(r.account.enddatum, periodType) === key)
      .reduce((s, r) => s + r.result, 0);

    const currentSum = sumForKey(todayKey);
    const prevSum = sumForKey(prevKey);

    const heroBox = el('div', { class: 'hero-box' });
    heroBox.appendChild(el('div', { class: 'hero-value' }, [amountSpan(currentSum, { signed: true })]));
    const diff = HedgeCalc.round2(currentSum - prevSum);
    heroBox.appendChild(el('div', { class: 'hero-compare' }, [
      'vs. Vorzeitraum: ', amountSpan(diff, { signed: true }),
    ]));
    container.appendChild(heroBox);

    // Balkendiagramm über alle Perioden mit Daten
    if (closedAccounts.length > 0) {
      const dates = closedAccounts.map((a) => a.enddatum).filter(Boolean).sort();
      const firstDate = dates[0] || todayStr();
      const keys = HedgeCalc.enumeratePeriods(periodType, firstDate, todayStr());
      const chartData = keys.map((k) => ({ label: HedgeCalc.periodLabel(k, periodType), value: sumForKey(k) }));
      container.appendChild(el('div', { class: 'chart-wrap' }, [HedgeCharts.barChart(chartData)]));
    } else {
      container.appendChild(el('div', { class: 'chart-wrap' }, [HedgeCharts.barChart([])]));
    }

    // Kennzahlen
    const totalResult = resultsByAccount.reduce((s, r) => s + r.result, 0);
    const payoutCount = closedAccounts.filter((a) => a.ausgang === 'payout').length;
    const lostCount = closedAccounts.filter((a) => a.ausgang === 'funded_verloren').length;

    const stats = el('div', { class: 'stats-row' });
    stats.appendChild(statTile('Gesamtergebnis', amountSpan(totalResult, { signed: true })));
    stats.appendChild(statTile('Geschlossene Accounts', String(closedAccounts.length)));
    stats.appendChild(statTile('Payouts / Verloren', payoutCount + ' / ' + lostCount));
    container.appendChild(stats);

    // Offene Accounts
    const openAccounts = state.accounts.filter((a) => a.status === 'offen');
    container.appendChild(el('h3', {}, ['Offene Accounts']));
    if (openAccounts.length === 0) {
      container.appendChild(el('p', { class: 'muted' }, ['Keine offenen Accounts.']));
    } else {
      const list = el('div', { class: 'open-list' });
      openAccounts.forEach((a) => {
        const stand = HedgeCalc.currentStand(a, state.entries);
        const row = el('div', {
          class: 'open-list-row',
          onclick: () => actions.openDetail(a.id, 'dashboard'),
        }, [
          el('span', { class: 'col-id' }, ['#' + a.id]),
          el('span', { class: 'col-name' }, [a.name || '(ohne Namen)']),
          el('span', { class: 'col-stand' }, ['EK: ', amountSpan(stand.ek_stand)]),
          el('span', { class: 'col-stand' }, ['Funded: ', amountSpan(stand.funded_stand)]),
        ]);
        list.appendChild(row);
      });
      container.appendChild(list);
    }
  }

  function statTile(label, valueNode) {
    const node = typeof valueNode === 'string' ? document.createTextNode(valueNode) : valueNode;
    return el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-label' }, [label]), el('div', { class: 'stat-value' }, [node])]);
  }

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function computeClosedResult(account, entries) {
    const stand = HedgeCalc.currentStand(account, entries);
    if (account.ausgang === 'payout') {
      return HedgeCalc.resultPayout(account.payout || 0, account.ek_start, stand.ek_stand, account.funded_kosten || 0);
    }
    return HedgeCalc.resultFundedLost(account.ek_start, stand.ek_stand, account.funded_kosten || 0);
  }

  /* ---------- Offen ---------- */

  function renderOffen(container, state, actions) {
    clear(container);
    const header = el('div', { class: 'view-header' });
    header.appendChild(el('h2', {}, ['Offene Accounts']));
    header.appendChild(el('button', { class: 'btn-primary', onclick: () => actions.showNewAccountForm() }, ['+ Neuer Account']));
    container.appendChild(header);

    if (state.showingNewAccountForm) {
      container.appendChild(renderAccountForm(actions));
    }

    const openAccounts = state.accounts.filter((a) => a.status === 'offen');
    if (openAccounts.length === 0 && !state.showingNewAccountForm) {
      container.appendChild(el('p', { class: 'muted' }, ['Noch keine offenen Accounts.']));
      return;
    }

    const table = el('table', { class: 'account-table' });
    table.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', {}, ['ID']), el('th', {}, ['Name']), el('th', {}, ['Start']),
      el('th', { class: 'num' }, ['EK-Stand']), el('th', { class: 'num' }, ['Funded-Stand']),
    ])]));
    const tbody = el('tbody', {});
    openAccounts.forEach((a) => {
      const stand = HedgeCalc.currentStand(a, state.entries);
      tbody.appendChild(el('tr', { class: 'clickable', onclick: () => actions.openDetail(a.id, 'offen') }, [
        el('td', {}, ['#' + a.id]),
        el('td', {}, [a.name || '–']),
        el('td', {}, [fmtDate(a.startdatum)]),
        el('td', { class: 'num' }, [amountSpan(stand.ek_stand)]),
        el('td', { class: 'num' }, [amountSpan(stand.funded_stand)]),
      ]));
    });
    table.appendChild(tbody);
    container.appendChild(el('div', { class: 'table-scroll' }, [table]));
  }

  function renderAccountForm(actions) {
    const form = el('form', { class: 'panel-form' });
    const fields = [
      ['name', 'Name (optional)', 'text', false],
      ['startdatum', 'Startdatum', 'date', false],
      ['ek_start', 'Starting Bankroll EK *', 'number', true],
      ['funded_start', 'Starting Bankroll Funded *', 'number', true],
      ['funded_groesse', 'Funded-Kontogröße (Info)', 'number', false],
      ['funded_kosten', 'Funded-Kosten', 'number', false],
      ['notiz', 'Notiz', 'text', false],
    ];
    const inputs = {};
    fields.forEach(([key, label, type, required]) => {
      const input = el('input', { type, step: type === 'number' ? '0.01' : undefined, name: key });
      if (required) input.required = true;
      if (key === 'startdatum') input.value = todayStr();
      inputs[key] = input;
      form.appendChild(el('label', {}, [label, input]));
    });

    const actionsRow = el('div', { class: 'form-actions' });
    actionsRow.appendChild(el('button', { type: 'submit', class: 'btn-primary' }, ['Anlegen']));
    actionsRow.appendChild(el('button', { type: 'button', onclick: () => actions.cancelNewAccountForm() }, ['Abbrechen']));
    form.appendChild(actionsRow);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = {};
      for (const key in inputs) data[key] = inputs[key].value;
      actions.createAccount(data);
    });

    return form;
  }

  /* ---------- Geschlossen ---------- */

  function renderGeschlossen(container, state, actions) {
    clear(container);
    container.appendChild(el('h2', {}, ['Geschlossene Accounts']));
    const closed = state.accounts
      .filter((a) => a.status === 'geschlossen')
      .slice()
      .sort((a, b) => (b.enddatum || '').localeCompare(a.enddatum || ''));

    if (closed.length === 0) {
      container.appendChild(el('p', { class: 'muted' }, ['Noch keine geschlossenen Accounts.']));
      return;
    }

    const table = el('table', { class: 'account-table' });
    table.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', {}, ['ID']), el('th', {}, ['Zeitraum']), el('th', {}, ['Ausgang']), el('th', { class: 'num' }, ['Ergebnis']),
    ])]));
    const tbody = el('tbody', {});
    closed.forEach((a) => {
      const result = computeClosedResult(a, state.entries);
      tbody.appendChild(el('tr', { class: 'clickable', onclick: () => actions.openDetail(a.id, 'geschlossen') }, [
        el('td', {}, ['#' + a.id]),
        el('td', {}, [fmtDate(a.startdatum) + ' – ' + fmtDate(a.enddatum)]),
        el('td', {}, [a.ausgang === 'payout' ? 'Payout' : 'Funded verloren']),
        el('td', { class: 'num' }, [amountSpan(result, { signed: true })]),
      ]));
    });
    table.appendChild(tbody);
    container.appendChild(el('div', { class: 'table-scroll' }, [table]));
  }

  /* ---------- Account-Detail ---------- */

  function renderDetail(container, state, actions) {
    clear(container);
    const account = state.accounts.find((a) => a.id === state.selectedAccountId);
    if (!account) {
      container.appendChild(el('p', {}, ['Account nicht gefunden.']));
      return;
    }
    const readonly = account.status === 'geschlossen';
    const stand = HedgeCalc.currentStand(account, state.entries);
    const cum = HedgeCalc.cumulativeChange(stand, account);
    const cumRatio = HedgeCalc.ratio(cum.funded, cum.ek);
    const cumDev = HedgeCalc.ratioDeviationPct(cumRatio, HedgeCalc.TARGET_RATIO);

    const backBtn = el('button', { class: 'back-link', onclick: () => actions.navigate(state.detailOrigin || 'offen') }, ['← Zurück']);
    container.appendChild(backBtn);

    const header = el('div', { class: 'detail-header' });
    header.appendChild(el('h2', {}, ['#' + account.id + ' ' + (account.name || '')]));
    header.appendChild(el('div', { class: 'detail-grid' }, [
      detailStat('EK Start', amountSpan(account.ek_start)),
      detailStat('Funded Start', amountSpan(account.funded_start)),
      detailStat('EK aktuell', amountSpan(stand.ek_stand)),
      detailStat('Funded aktuell', amountSpan(stand.funded_stand)),
      detailStat('Kum. Veränderung EK', amountSpan(cum.ek, { signed: true })),
      detailStat('Kum. Veränderung Funded', amountSpan(cum.funded, { signed: true })),
      detailStat('Kum. Verhältnis (Ziel 3:1)', el('span', {}, [ratioText(cumRatio) + ' ', deviationSpan(cumDev)])),
    ]));
    container.appendChild(header);

    if (readonly) {
      const info = el('div', { class: 'closed-info' });
      info.appendChild(el('p', {}, [
        'Geschlossen am ' + fmtDate(account.enddatum) + ' — Ausgang: ' +
        (account.ausgang === 'payout' ? 'Payout (' + fmtMoney(account.payout) + ' $)' : 'Funded verloren') +
        '. Ergebnis: ',
        amountSpan(computeClosedResult(account, state.entries), { signed: true }),
      ]));
      info.appendChild(el('button', { onclick: () => actions.reopenAccount(account.id) }, ['Wieder öffnen']));
      container.appendChild(info);
    } else {
      container.appendChild(renderQuickEntryForm(account, actions));
    }

    // Liniendiagramm
    const rows = HedgeCalc.buildEntryRows(account, state.entries);
    const ekPoints = [account.ek_start, ...rows.map((r) => r.entry.ek_stand)];
    const fundedPoints = [account.funded_start, ...rows.map((r) => r.entry.funded_stand)];
    container.appendChild(el('h3', {}, ['Verlauf']));
    container.appendChild(el('div', { class: 'chart-wrap' }, [
      HedgeCharts.lineChart([
        { label: 'EK', points: ekPoints, dashed: false },
        { label: 'Funded', points: fundedPoints, dashed: true },
      ]),
    ]));
    container.appendChild(el('div', { class: 'legend' }, [
      el('span', { class: 'legend-item' }, [el('span', { class: 'legend-line' }, []), ' EK']),
      el('span', { class: 'legend-item' }, [el('span', { class: 'legend-line dashed' }, []), ' Funded']),
    ]));

    // Tabelle der Einträge
    container.appendChild(el('h3', {}, ['Einträge']));
    if (rows.length === 0) {
      container.appendChild(el('p', { class: 'muted' }, ['Noch keine Einträge.']));
    } else {
      container.appendChild(el('div', { class: 'table-scroll' }, [renderEntriesTable(account, rows, readonly, actions)]));
    }

    if (!readonly) {
      container.appendChild(el('button', { class: 'btn-close-account', onclick: () => actions.showCloseAccountModal() }, ['Account schließen']));
      if (state.closeAccountModal) {
        container.appendChild(renderCloseAccountModal(account, stand, actions));
      }
    }

    if (state.editingEntry) {
      container.appendChild(renderEditEntryModal(state.editingEntry, actions));
    }
    if (state.deletingEntry) {
      container.appendChild(renderConfirmDeleteModal('Eintrag vom ' + fmtDate(state.deletingEntry.datum) + ' wirklich löschen?', {
        onConfirm: () => actions.confirmDeleteEntry(state.deletingEntry),
        onCancel: () => actions.cancelDeleteEntry(),
      }));
    }
  }

  function detailStat(label, valueNode) {
    return el('div', { class: 'detail-stat' }, [el('div', { class: 'stat-label' }, [label]), el('div', { class: 'stat-value' }, [valueNode])]);
  }

  function renderQuickEntryForm(account, actions) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');

    const form = el('form', { class: 'quick-entry-form' });
    const ekInput = el('input', { type: 'number', step: '0.01', placeholder: 'EK-Stand', required: true });
    const fundedInput = el('input', { type: 'number', step: '0.01', placeholder: 'Funded-Stand', required: true });
    const dateInput = el('input', { type: 'date' });
    dateInput.value = todayStr();
    const timeInput = el('input', { type: 'time' });
    timeInput.value = hh + ':' + mm;
    const notizInput = el('input', { type: 'text', placeholder: 'Notiz (optional)' });

    form.appendChild(ekInput);
    form.appendChild(fundedInput);
    form.appendChild(dateInput);
    form.appendChild(timeInput);
    form.appendChild(notizInput);
    form.appendChild(el('button', { type: 'submit', class: 'btn-primary' }, ['Speichern']));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      actions.addEntry(account.id, {
        ek_stand: ekInput.value,
        funded_stand: fundedInput.value,
        datum: dateInput.value || todayStr(),
        uhrzeit: timeInput.value || (hh + ':' + mm),
        notiz: notizInput.value,
      });
      ekInput.value = '';
      fundedInput.value = '';
      notizInput.value = '';
      ekInput.focus();
    });

    return form;
  }

  function renderEntriesTable(account, rows, readonly, actions) {
    const table = el('table', { class: 'entries-table' });
    table.appendChild(el('thead', {}, [el('tr', {}, [
      el('th', {}, ['Datum']), el('th', {}, ['Zeit']),
      el('th', { class: 'num' }, ['EK-Stand']), el('th', { class: 'num' }, ['Funded-Stand']),
      el('th', { class: 'num' }, ['Δ EK']), el('th', { class: 'num' }, ['Δ Funded']),
      el('th', { class: 'num' }, ['Verhältnis (gesamt)']), el('th', { class: 'num' }, ['Abw. (gesamt)']),
      el('th', {}, ['']),
      readonly ? null : el('th', {}, ['']),
    ].filter(Boolean))]));

    const tbody = el('tbody', {});
    rows.forEach((row) => {
      const tr = el('tr', { class: row.warning ? 'row-warning' : '' }, [
        el('td', {}, [fmtDate(row.entry.datum)]),
        el('td', {}, [row.entry.uhrzeit || '–']),
        el('td', { class: 'num' }, [amountSpan(row.entry.ek_stand)]),
        el('td', { class: 'num' }, [amountSpan(row.entry.funded_stand)]),
        el('td', { class: 'num' }, [amountSpan(row.change.ek, { signed: true })]),
        el('td', { class: 'num' }, [amountSpan(row.change.funded, { signed: true })]),
        el('td', { class: 'num' }, [ratioText(row.cumRatio)]),
        el('td', { class: 'num' }, [deviationSpan(row.cumDeviationPct)]),
        el('td', {}, [row.warning ? '⚠ Hedge gebrochen' : '']),
      ]);
      if (!readonly) {
        const cell = el('td', { class: 'row-actions' });
        cell.appendChild(el('button', { class: 'link-btn', onclick: () => actions.editEntry(row.entry) }, ['Bearbeiten']));
        cell.appendChild(el('button', { class: 'link-btn', onclick: () => actions.deleteEntry(row.entry) }, ['Löschen']));
        tr.appendChild(cell);
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function renderCloseAccountModal(account, stand, actions) {
    const overlay = el('div', { class: 'modal-overlay' });
    const modal = el('div', { class: 'modal' });
    modal.appendChild(el('h3', {}, ['Account schließen']));

    const ausgangSelect = el('select', {}, [
      el('option', { value: 'funded_verloren' }, ['Funded verloren']),
      el('option', { value: 'payout' }, ['Payout']),
    ]);
    modal.appendChild(el('label', {}, ['Ausgang', ausgangSelect]));

    const payoutInput = el('input', { type: 'number', step: '0.01', placeholder: 'Payout-Betrag' });
    const payoutLabel = el('label', { class: 'hidden' }, ['Payout-Betrag', payoutInput]);
    modal.appendChild(payoutLabel);

    const kostenInput = el('input', { type: 'number', step: '0.01' });
    kostenInput.value = account.funded_kosten || '';
    modal.appendChild(el('label', {}, ['Funded-Kosten (optional)', kostenInput]));

    const enddatumInput = el('input', { type: 'date' });
    enddatumInput.value = todayStr();
    modal.appendChild(el('label', {}, ['Enddatum', enddatumInput]));

    const preview = el('div', { class: 'close-preview' });
    modal.appendChild(preview);

    function updatePreview() {
      const kosten = HedgeStorage.parseGermanNumber(kostenInput.value);
      let result;
      if (ausgangSelect.value === 'payout') {
        payoutLabel.className = '';
        const payout = HedgeStorage.parseGermanNumber(payoutInput.value);
        result = HedgeCalc.resultPayout(payout, account.ek_start, stand.ek_stand, kosten);
      } else {
        payoutLabel.className = 'hidden';
        result = HedgeCalc.resultFundedLost(account.ek_start, stand.ek_stand, kosten);
      }
      clear(preview);
      preview.appendChild(el('span', {}, ['Ergebnis: ']));
      preview.appendChild(amountSpan(result, { signed: true }));
    }
    ausgangSelect.addEventListener('change', updatePreview);
    payoutInput.addEventListener('input', updatePreview);
    kostenInput.addEventListener('input', updatePreview);
    updatePreview();

    const actionsRow = el('div', { class: 'form-actions' });
    actionsRow.appendChild(el('button', {
      class: 'btn-primary',
      onclick: () => actions.closeAccount(account.id, {
        ausgang: ausgangSelect.value,
        payout: ausgangSelect.value === 'payout' ? HedgeStorage.parseGermanNumber(payoutInput.value) : null,
        funded_kosten: HedgeStorage.parseGermanNumber(kostenInput.value),
        enddatum: enddatumInput.value || todayStr(),
      }),
    }, ['Bestätigen']));
    actionsRow.appendChild(el('button', { onclick: () => actions.cancelCloseAccountModal() }, ['Abbrechen']));
    modal.appendChild(actionsRow);

    overlay.appendChild(modal);
    return overlay;
  }

  /* ---------- Bearbeiten-Dialog für Einträge ---------- */

  function renderEditEntryModal(entry, actions) {
    const overlay = el('div', { class: 'modal-overlay' });
    const modal = el('div', { class: 'modal' });
    modal.appendChild(el('h3', {}, ['Eintrag bearbeiten']));

    const ekInput = el('input', { type: 'number', step: '0.01' });
    ekInput.value = entry.ek_stand;
    const fundedInput = el('input', { type: 'number', step: '0.01' });
    fundedInput.value = entry.funded_stand;
    const dateInput = el('input', { type: 'date' });
    dateInput.value = entry.datum;
    const timeInput = el('input', { type: 'time' });
    timeInput.value = entry.uhrzeit;
    const notizInput = el('input', { type: 'text' });
    notizInput.value = entry.notiz || '';

    modal.appendChild(el('label', {}, ['EK-Stand', ekInput]));
    modal.appendChild(el('label', {}, ['Funded-Stand', fundedInput]));
    modal.appendChild(el('label', {}, ['Datum', dateInput]));
    modal.appendChild(el('label', {}, ['Zeit', timeInput]));
    modal.appendChild(el('label', {}, ['Notiz', notizInput]));

    const actionsRow = el('div', { class: 'form-actions' });
    actionsRow.appendChild(el('button', {
      class: 'btn-primary',
      onclick: () => actions.saveEntryEdit(entry, {
        ek_stand: ekInput.value, funded_stand: fundedInput.value,
        datum: dateInput.value, uhrzeit: timeInput.value, notiz: notizInput.value,
      }),
    }, ['Speichern']));
    actionsRow.appendChild(el('button', { onclick: () => actions.cancelEditEntry() }, ['Abbrechen']));
    modal.appendChild(actionsRow);

    overlay.appendChild(modal);
    return overlay;
  }

  function renderConfirmDeleteModal(message, actions) {
    const overlay = el('div', { class: 'modal-overlay' });
    const modal = el('div', { class: 'modal' });
    modal.appendChild(el('p', {}, [message]));
    const actionsRow = el('div', { class: 'form-actions' });
    actionsRow.appendChild(el('button', { class: 'btn-primary', onclick: actions.onConfirm }, ['Löschen']));
    actionsRow.appendChild(el('button', { onclick: actions.onCancel }, ['Abbrechen']));
    modal.appendChild(actionsRow);
    overlay.appendChild(modal);
    return overlay;
  }

  return {
    renderConnectScreen,
    renderNav,
    renderDashboard,
    renderOffen,
    renderGeschlossen,
    renderDetail,
    renderEditEntryModal,
    renderConfirmDeleteModal,
    computeClosedResult,
    todayStr,
  };
})();
