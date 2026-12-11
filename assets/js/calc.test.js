/* calc.test.js — einfache Beispielfälle für calc.js. Läuft über test.html im Browser. */

function runCalcTests() {
  const results = [];
  function assertEqual(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    results.push({ name, ok, actual, expected });
  }

  // 1) Entry-Veränderung gegen Starting Bankroll
  assertEqual(
    'entryChange gegen Start',
    HedgeCalc.entryChange({ ek_stand: 9800, funded_stand: 50600 }, { ek_stand: 10000, funded_stand: 50000 }),
    { ek: -200, funded: 600 }
  );

  // 2) Kumulierte Veränderung
  assertEqual(
    'cumulativeChange',
    HedgeCalc.cumulativeChange({ ek_stand: 9500, funded_stand: 51500 }, { ek_start: 10000, funded_start: 50000 }),
    { ek: -500, funded: 1500 }
  );

  // 3) Verhältnis exakt 3:1
  assertEqual('ratio 3:1', HedgeCalc.ratio(600, -200), 3);

  // 4) Division durch 0 (keine EK-Veränderung)
  assertEqual('ratio bei ek=0', HedgeCalc.ratio(600, 0), null);

  // 5) Abweichung vom Zielverhältnis
  assertEqual('deviation 10%', HedgeCalc.ratioDeviationPct(3.3, 3), 10);
  assertEqual('deviation bei ratio=null', HedgeCalc.ratioDeviationPct(null, 3), null);

  // 6) Warnung gleiche Richtung
  assertEqual('gleiche Richtung beide minus', HedgeCalc.isSameDirection(-100, -50), true);
  assertEqual('gleiche Richtung beide plus', HedgeCalc.isSameDirection(100, 50), true);
  assertEqual('kein Bruch, entgegengesetzt', HedgeCalc.isSameDirection(-100, 300), false);
  assertEqual('kein Bruch, eine Seite 0', HedgeCalc.isSameDirection(0, 300), false);

  // 7) Ausgang Funded verloren
  assertEqual(
    'resultFundedLost ohne Kosten',
    HedgeCalc.resultFundedLost(10000, 10900, 0),
    900
  );
  assertEqual(
    'resultFundedLost mit Kosten',
    HedgeCalc.resultFundedLost(10000, 10900, 150),
    750
  );

  // 8) Ausgang Payout ohne Kosten
  assertEqual(
    'resultPayout ohne Kosten',
    HedgeCalc.resultPayout(3000, 10000, 9200, 0),
    2200
  );

  // 9) Ausgang Payout mit Kosten
  assertEqual(
    'resultPayout mit Kosten',
    HedgeCalc.resultPayout(3000, 10000, 9200, 150),
    2050
  );

  // 10) buildEntryRows über mehrere Einträge inkl. Warnung
  const account = { id: 1, ek_start: 10000, funded_start: 50000 };
  const entries = [
    { account_id: 1, datum: '2026-01-02', uhrzeit: '09:00', ek_stand: 9800, funded_stand: 50600 },
    { account_id: 1, datum: '2026-01-03', uhrzeit: '09:00', ek_stand: 9700, funded_stand: 50300 }, // beide minus -> Warnung
  ];
  const rows = HedgeCalc.buildEntryRows(account, entries);
  assertEqual('buildEntryRows Länge', rows.length, 2);
  assertEqual('buildEntryRows erste Zeile change', rows[0].change, { ek: -200, funded: 600 });
  assertEqual('buildEntryRows zweite Zeile Warnung', rows[1].warning, true);
  assertEqual('buildEntryRows zweite Zeile change', rows[1].change, { ek: -100, funded: -300 });

  // 10b) Verhältnis je Zeile ist der GESAMTE Unterschied seit Account-Start
  // (Durchschnitt über alle bisherigen Einträge), nicht die Schritt-für-Schritt-
  // Veränderung — sonst würde ein kleiner Nenner den Wert verzerren.
  assertEqual('buildEntryRows erste Zeile cumRatio (== change, da erster Eintrag)', rows[0].cumRatio, 3);
  assertEqual(
    'buildEntryRows zweite Zeile cumRatio (gesamter Unterschied: 300/300, nicht Schritt 300/100=3)',
    rows[1].cumRatio,
    1
  );
  assertEqual('buildEntryRows zweite Zeile cumDeviationPct', rows[1].cumDeviationPct, -66.67);

  // 11) currentStand ohne Einträge
  assertEqual(
    'currentStand ohne Einträge',
    HedgeCalc.currentStand({ ek_start: 10000, funded_start: 50000, id: 2 }, []),
    { ek_stand: 10000, funded_stand: 50000 }
  );

  // 12) Perioden-Keys
  assertEqual('periodKey monat', HedgeCalc.periodKey('2026-03-15', 'monat'), '2026-03');
  assertEqual('periodKey quartal', HedgeCalc.periodKey('2026-03-15', 'quartal'), '2026-Q1');
  assertEqual('periodKey jahr', HedgeCalc.periodKey('2026-03-15', 'jahr'), '2026');

  // 13) Perioden-Aufzählung (Achse wächst von erster Periode bis heute)
  assertEqual(
    'enumeratePeriods monat',
    HedgeCalc.enumeratePeriods('monat', '2026-01-15', '2026-04-02'),
    ['2026-01', '2026-02', '2026-03', '2026-04']
  );
  assertEqual(
    'enumeratePeriods quartal über Jahreswechsel',
    HedgeCalc.enumeratePeriods('quartal', '2025-11-01', '2026-02-01'),
    ['2025-Q4', '2026-Q1']
  );
  assertEqual(
    'enumeratePeriods jahr',
    HedgeCalc.enumeratePeriods('jahr', '2024-06-01', '2026-01-01'),
    ['2024', '2025', '2026']
  );

  return results;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = runCalcTests;
}
