/* calc.js — reine Berechnungsfunktionen, keine DOM-/IO-Zugriffe. */

const HedgeCalc = (function () {
  const TARGET_RATIO = 3;

  /**
   * Veränderung eines Eintrags gegenüber dem vorherigen Stand (oder Starting Bankroll).
   */
  function entryChange(current, previous) {
    return {
      ek: round2(current.ek_stand - previous.ek_stand),
      funded: round2(current.funded_stand - previous.funded_stand),
    };
  }

  /**
   * Kumulierte Veränderung gegenüber der Starting Bankroll.
   */
  function cumulativeChange(current, account) {
    return {
      ek: round2(current.ek_stand - account.ek_start),
      funded: round2(current.funded_stand - account.funded_start),
    };
  }

  /**
   * Verhältnis |funded| / |ek|. null, wenn ek-Veränderung 0 ist (Division durch 0).
   */
  function ratio(fundedChange, ekChange) {
    if (ekChange === 0) return null;
    if (fundedChange === 0) return 0;
    return Math.abs(fundedChange) / Math.abs(ekChange);
  }

  /**
   * Abweichung vom Zielverhältnis (3:1) in Prozent. null, wenn ratio null ist.
   */
  function ratioDeviationPct(r, target) {
    target = target || TARGET_RATIO;
    if (r === null || r === undefined) return null;
    return round2(((r - target) / target) * 100);
  }

  /**
   * true, wenn EK und Funded in dieselbe Richtung laufen (Hedge gebrochen).
   * Beide exakt 0 oder eine Seite 0 gilt nicht als Bruch.
   */
  function isSameDirection(ekChange, fundedChange) {
    if (ekChange === 0 || fundedChange === 0) return false;
    return Math.sign(ekChange) === Math.sign(fundedChange);
  }

  /**
   * Ergebnis bei Ausgang "Funded verloren".
   * Ergebnis = (letzter EK-Stand - EK-Start) - Funded-Kosten
   */
  function resultFundedLost(ekStart, ekLast, fundedKosten) {
    fundedKosten = fundedKosten || 0;
    return round2((ekLast - ekStart) - fundedKosten);
  }

  /**
   * Ergebnis bei Ausgang "Payout".
   * Ergebnis = Payout - (EK-Start - letzter EK-Stand) - Funded-Kosten
   */
  function resultPayout(payout, ekStart, ekLast, fundedKosten) {
    fundedKosten = fundedKosten || 0;
    const ekVerlust = ekStart - ekLast;
    return round2(payout - ekVerlust - fundedKosten);
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  /**
   * Liefert für einen Account (mit sortierten entries) eine Liste von Zeilen
   * mit allen abgeleiteten Werten pro Eintrag.
   */
  function buildEntryRows(account, entries) {
    const sorted = entries
      .filter((e) => String(e.account_id) === String(account.id))
      .slice()
      .sort((a, b) => (a.datum + 'T' + (a.uhrzeit || '00:00')).localeCompare(b.datum + 'T' + (b.uhrzeit || '00:00')));

    const rows = [];
    let prev = { ek_stand: account.ek_start, funded_stand: account.funded_start };
    for (const entry of sorted) {
      const change = entryChange(entry, prev);
      const cum = cumulativeChange(entry, account);
      // "Verhältnis" je Eintrag wird bewusst NICHT aus der Schritt-für-Schritt-
      // Veränderung (change) berechnet: bei vielen kleinen Zwischenstanden würde
      // das Verhältnis durch einzelne, fast unveränderte EK-Stände extrem verzerrt
      // (Division durch einen Wert nahe 0). Stattdessen zählt der gesamte
      // Unterschied seit Start (cumulative) — das entspricht einem laufenden
      // Durchschnitt über alle Einträge bis zu diesem Zeitpunkt.
      const r = ratio(change.funded, change.ek);
      const dev = ratioDeviationPct(r, TARGET_RATIO);
      const cumRatio = ratio(cum.funded, cum.ek);
      const cumDeviationPct = ratioDeviationPct(cumRatio, TARGET_RATIO);
      const warn = isSameDirection(change.ek, change.funded);
      rows.push({
        entry,
        change,
        cumulative: cum,
        ratio: r,
        deviationPct: dev,
        cumRatio,
        cumDeviationPct,
        warning: warn,
      });
      prev = entry;
    }
    return rows;
  }

  function currentStand(account, entries) {
    const rows = buildEntryRows(account, entries);
    if (rows.length === 0) {
      return { ek_stand: account.ek_start, funded_stand: account.funded_start };
    }
    const last = rows[rows.length - 1].entry;
    return { ek_stand: last.ek_stand, funded_stand: last.funded_stand };
  }

  /* --- Periode-Hilfsfunktionen für das Dashboard --- */

  function isoWeek(dateStr) {
    const d = new Date(dateStr + 'T00:00:00Z');
    const dayNum = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dayNum + 3);
    const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((d - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return { year: d.getUTCFullYear(), week: week };
  }

  function periodKey(dateStr, periodType) {
    const [y, m] = dateStr.split('-').map(Number);
    switch (periodType) {
      case 'woche': {
        const { year, week } = isoWeek(dateStr);
        return year + '-W' + String(week).padStart(2, '0');
      }
      case 'monat':
        return y + '-' + String(m).padStart(2, '0');
      case 'quartal':
        return y + '-Q' + Math.ceil(m / 3);
      case 'jahr':
        return String(y);
      default:
        throw new Error('unbekannter periodType: ' + periodType);
    }
  }

  function periodLabel(key, periodType) {
    switch (periodType) {
      case 'woche':
        return key.replace('-W', ' KW ');
      case 'monat': {
        const [y, m] = key.split('-');
        return m + '/' + y;
      }
      case 'quartal':
        return key;
      case 'jahr':
        return key;
      default:
        return key;
    }
  }

  /**
   * Gibt den vorangehenden Perioden-Key relativ zu key zurück (für Vorzeitraum-Vergleich).
   */
  function previousPeriodKey(key, periodType) {
    switch (periodType) {
      case 'jahr':
        return String(Number(key) - 1);
      case 'quartal': {
        const [y, q] = key.split('-Q').map(Number);
        return q === 1 ? (y - 1) + '-Q4' : y + '-Q' + (q - 1);
      }
      case 'monat': {
        const [y, m] = key.split('-').map(Number);
        return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
      }
      case 'woche': {
        const [y, w] = key.split('-W').map(Number);
        return w === 1 ? (y - 1) + '-W52' : y + '-W' + String(w - 1).padStart(2, '0');
      }
      default:
        return null;
    }
  }

  /**
   * Liste aller Perioden-Keys von der ersten Periode mit Daten (fromDateStr)
   * bis zur aktuellen Periode (toDateStr), lückenlos und chronologisch.
   */
  function enumeratePeriods(periodType, fromDateStr, toDateStr) {
    const keys = [];
    if (periodType === 'woche') {
      let d = new Date(fromDateStr + 'T00:00:00Z');
      const dayNum = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - dayNum); // Montag der ersten Woche
      const end = new Date(toDateStr + 'T00:00:00Z');
      let guard = 0;
      while (d <= end && guard < 2000) {
        const iso = d.toISOString().slice(0, 10);
        keys.push(periodKey(iso, 'woche'));
        d.setUTCDate(d.getUTCDate() + 7);
        guard++;
      }
      return [...new Set(keys)];
    }
    if (periodType === 'jahr') {
      const y0 = Number(fromDateStr.slice(0, 4));
      const y1 = Number(toDateStr.slice(0, 4));
      for (let y = y0; y <= y1; y++) keys.push(String(y));
      return keys;
    }
    if (periodType === 'monat') {
      let y = Number(fromDateStr.slice(0, 4));
      let m = Number(fromDateStr.slice(5, 7));
      const y1 = Number(toDateStr.slice(0, 4));
      const m1 = Number(toDateStr.slice(5, 7));
      while (y < y1 || (y === y1 && m <= m1)) {
        keys.push(y + '-' + String(m).padStart(2, '0'));
        m++; if (m > 12) { m = 1; y++; }
      }
      return keys;
    }
    if (periodType === 'quartal') {
      let y = Number(fromDateStr.slice(0, 4));
      let q = Math.ceil(Number(fromDateStr.slice(5, 7)) / 3);
      const y1 = Number(toDateStr.slice(0, 4));
      const q1 = Math.ceil(Number(toDateStr.slice(5, 7)) / 3);
      while (y < y1 || (y === y1 && q <= q1)) {
        keys.push(y + '-Q' + q);
        q++; if (q > 4) { q = 1; y++; }
      }
      return keys;
    }
    throw new Error('unbekannter periodType: ' + periodType);
  }

  return {
    TARGET_RATIO,
    entryChange,
    cumulativeChange,
    ratio,
    ratioDeviationPct,
    isSameDirection,
    resultFundedLost,
    resultPayout,
    round2,
    buildEntryRows,
    currentStand,
    periodKey,
    periodLabel,
    previousPeriodKey,
    enumeratePeriods,
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = HedgeCalc;
}
