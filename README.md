# Hedge-Track

Lokale, serverlose Web-App zum Tracken von BTC-Hedging zwischen einem Funded-Account (Prop Firm) und einem Eigenkapital-Account (EK). Ersetzt die bisherige Excel-Tabelle.

Kein Server, kein Build-Schritt: reines HTML/CSS/Vanilla-JS, läuft direkt per Doppelklick auf `index.html` bzw. als Browser-Bookmark.

## Einrichtung

### 1. Brave-Flag aktivieren

Die App schreibt deine Daten per **File System Access API** direkt als CSV-Dateien in einen Ordner deiner Wahl. In Brave ist diese API standardmäßig deaktiviert.

1. Öffne `brave://flags` in der Adressleiste.
2. Suche nach **„File System Access API“**.
3. Stelle die Option auf **„Enabled“**.
4. Starte Brave neu.

### 2. App öffnen

- Entpacke/kopiere den Ordner `hedge-track/` irgendwohin auf deinen Rechner.
- Öffne `hedge-track/index.html` per Doppelklick in Brave, **oder**
- Setze ein Bookmark auf die Datei: Ziehe `index.html` aus dem Finder/Explorer in die Brave-Lesezeichenleiste, oder öffne die Datei einmal (`Cmd/Ctrl+O`) und speichere die resultierende `file://...index.html`-URL als Lesezeichen (`Cmd/Ctrl+D`).

### 3. Datenordner verbinden

Beim ersten Start zeigt die App einen Button **„Datenordner verbinden“**. Wähle einen beliebigen lokalen Ordner (z. B. `daten/`) — dort legt die App `accounts.csv` und `eintraege.csv` an. Der Ordner wird per IndexedDB gemerkt, sodass du ihn nur einmal auswählen musst. Falls Brave die Berechtigung zurücksetzt (z. B. nach längerer Inaktivität), erscheint erneut ein Button, um den Zugriff zu bestätigen.

Die CSV-Dateien sind mit Semikolon getrennt, UTF-8 mit BOM und Dezimalkomma — sie lassen sich direkt in deutschem Excel öffnen. Vor jedem Schreibvorgang wird die vorherige Version als `.bak` in `_backup/` abgelegt.

## Tests

`test.html` enthält Beispielfälle für die Berechnungen in `calc.js` (Funded verloren, Payout mit/ohne Kosten, gleiche Richtung, Division durch Null, Perioden-Aufzählung). Öffne die Datei per Doppelklick im Browser, um die Ergebnisse zu sehen.

## Ordnerstruktur

```
hedge-track/
  index.html
  test.html
  assets/
    css/style.css
    fonts/IBMPlexMono-Regular.woff2
    fonts/IBMPlexMono-Medium.woff2
    js/storage.js
    js/calc.js
    js/calc.test.js
    js/charts.js
    js/views.js
    js/app.js
  README.md
```

## Checkliste

**Gebaut:**
- Dashboard mit Perioden-Umschalter (Woche/Monat/Quartal/Jahr), Ergebnis-Kachel inkl. Vorzeitraum-Vergleich, wachsendem SVG-Balkendiagramm, Kennzahlen (Gesamtergebnis, Anzahl geschlossener Accounts, Payouts vs. verlorene Funded) und kompakter Liste offener Accounts.
- Ansicht „Offen“ mit Account-Liste und Formular „Neuer Account“.
- Account-Detail mit Kopfzeile (Start-Bankrolls, aktuelle Stände, kumulierte Veränderung, kumuliertes Verhältnis gegen 3:1), Schnelleingabe (Enter speichert), Einträge-Tabelle (Veränderung, Verhältnis, Abweichung, Warnung bei gleicher Richtung, Bearbeiten/Löschen mit Bestätigung), SVG-Liniendiagramm beider Kontostände, und „Account schließen“ (Funded verloren / Payout, Ergebnis-Vorschau vor Bestätigung).
- Ansicht „Geschlossen“ mit Historie (neueste zuerst) und „Wieder öffnen“.
- `calc.js` als reine Funktionen mit Beispieltests in `calc.test.js` / `test.html` (22+ Testfälle, alle bestanden).
- File-System-Access-Anbindung mit IndexedDB-Persistenz des Directory-Handles, Permission-Check beim Start, `.bak`-Sicherung vor jedem Schreibvorgang, klare Fehlermeldung bei fehlender API-Unterstützung.
- IBM Plex Mono (Regular + Medium) lokal in `assets/fonts/` eingebunden.
- Schwarz-weißes, responsives Design ohne Farben/Icons/Schatten; Plus/Minus über Vorzeichen und invertierten Hintergrund statt Farbe.
- Dark Mode: folgt automatisch der Systemeinstellung (`prefers-color-scheme`), zusätzlich manuell umschaltbar über den Button oben rechts; die Wahl wird in `localStorage` gemerkt und beim nächsten Start sofort angewendet (kein Aufblitzen des falschen Modus).
- Fix: Die Spalten „Verhältnis“/„Abw.“ in der Einträge-Tabelle zeigen jetzt den **gesamten Unterschied seit Account-Start** (kumulativ, wie im Kopfbereich), nicht mehr das Schritt-für-Schritt-Verhältnis zwischen zwei Einträgen. Letzteres konnte durch einen kleinen Nenner (fast unveränderter EK-Stand) stark verzerrt sein, obwohl der Hedge insgesamt gut oder schlecht lief. Die Δ-EK/Δ-Funded-Spalten und die Warnung bei gleicher Richtung bleiben weiterhin schrittweise, da es dort um die einzelne Bewegung geht.

**Getroffene Annahmen:**
- Account-ID ist eine fortlaufende Ganzzahl (max. bestehende ID + 1), nicht vom Nutzer frei wählbar.
- „Aktuelle Periode“ im Dashboard ist die Periode, die das heutige Datum enthält; der Vorzeitraum ist die unmittelbar davor liegende Periode desselben Typs.
- Nur Accounts mit gesetztem `enddatum` fließen in die periodenbasierte Dashboard-Auswertung ein (passend zur Vorgabe „zugeordnet über das Enddatum“).
- Beim „Wieder öffnen“ eines geschlossenen Accounts werden `ausgang`, `payout` und `enddatum` zurückgesetzt; der Account läuft als offener Account mit seiner bisherigen Eintragshistorie weiter.
- Einträge haben keine eigene ID-Spalte in der CSV; Bearbeiten/Löschen identifiziert einen Eintrag innerhalb der laufenden Sitzung über seine Objektreferenz im geladenen Datensatz.
- Backups werden pro Datei als eine `.bak`-Version (letzter Stand vor dem aktuellen Schreibvorgang) gehalten, nicht als Verlauf mehrerer Versionen.
- Zahlen in der CSV werden ohne Tausenderpunkt gespeichert (nur Dezimalkomma), um das Parsing robust zu halten; die Tausenderpunkt-Formatierung erfolgt ausschließlich in der UI.
- „Verhältnis“ und Abweichung werden nur angezeigt, wenn eine EK-Veränderung ungleich Null vorliegt; bei Null erscheint „–“.
- Die Dashboard-Perioden „Woche“ folgen der ISO-8601-Wochendefinition (Montag–Sonntag, Woche 1 enthält den ersten Donnerstag des Jahres).




Ffffff