# Kartenscanner

Eine einfache Web-App zum Scannen von Pokémon- und Magic-Karten. Sie speichert deine Sammlung und zeigt den Cardmarket-Trendpreis. Keine Werbung, kein Konto, keine Credits.

- **Pokémon:** Daten und Preise von [TCGdex](https://tcgdex.dev) (Cardmarket-Trend, auch Holo)
- **Magic:** Daten und Preise von [Scryfall](https://scryfall.com) (Cardmarket-Trend, auch Foil)
- **Texterkennung:** [Tesseract.js](https://tesseract.projectnaptha.com), läuft direkt auf dem Handy
- **Speicher:** Die Sammlung liegt nur im Browser auf deinem Handy. Mach ab und zu ein Backup (Optionen → Backup speichern).

## Auf GitHub Pages veröffentlichen (einmalig, ca. 5 Minuten)

1. Melde dich bei [github.com](https://github.com) an (oder lege ein kostenloses Konto an).
2. Klicke oben rechts auf **+** → **New repository**.
   - Name: `kartenscanner`
   - Sichtbarkeit: **Public** (für kostenloses GitHub Pages nötig)
   - Klicke auf **Create repository**.
3. Klicke auf der neuen Seite auf **uploading an existing file**.
4. Ziehe **alle Dateien und den Ordner `icons`** aus diesem Ordner in das Fenster (`index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`, `README.md`, `icons/`). Klicke auf **Commit changes**.
5. Öffne **Settings** → **Pages**.
   - Source: **Deploy from a branch**
   - Branch: **main**, Ordner **/ (root)** → **Save**
6. Warte 1–2 Minuten. Deine App liegt dann unter
   `https://DEIN-GITHUB-NAME.github.io/kartenscanner/`

## Auf dem Android-Handy installieren

1. Öffne die Adresse in **Chrome**.
2. Erlaube den Kamerazugriff.
3. Tippe auf das Menü **⋮** → **App installieren** (oder **Zum Startbildschirm hinzufügen**).
4. Die App erscheint jetzt wie eine normale App auf dem Homescreen.

Beim ersten Scan lädt die App die Texterkennung (ca. 15 MB). Danach ist sie zwischengespeichert.

## Tipps zum Scannen

- Gutes Licht, Karte flach hinlegen, Karte füllt den gelben Rahmen aus.
- Bei glänzenden Hüllen: leicht schräg halten, damit keine Spiegelung auf Name oder Nummer liegt. Oder die Karte aus der Hülle nehmen.
- Die App liest **Name** (oben) und **Kartennummer** (unten, z.B. `006/165` oder `M21 • EN 136`). Mit beidem kommt meist genau ein Treffer.
- Wenn nichts gefunden wird: Der erkannte Text steht im Suchfeld. Korrigiere ihn und tippe auf **Suchen**.
- Manuelle Suche: `Glurak 4/102` (Pokémon), `Lightning Bolt` oder `m21 136` (Magic, Set-Kürzel + Nummer).

## Hinweise

- Preise werden etwa einmal täglich aktualisiert (nicht live). In der Sammlung aktualisiert **Preise ↻** alle Karten.
- Magic-Preise kommen immer vom englischen Druck. Cardmarket führt alle Sprachen als ein Produkt, der Trendpreis ist also vergleichbar.
- Der Link **Cardmarket ↗** öffnet die Produktseite der Karte direkt auf cardmarket.com.
- Sprache der Pokémon-Karten (Deutsch/Englisch) und der Cardmarket-Seite stellst du unter **Optionen** ein.

## Aktualisieren

Geänderte Dateien auf GitHub einfach erneut hochladen (**Add file → Upload files**). Die App holt sich die neue Version beim nächsten Öffnen mit Internet.
