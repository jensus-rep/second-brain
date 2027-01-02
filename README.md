# Second Brain · Dein Wissensatelier

Eine private, deutschsprachige Second-Brain-Web-App. Wissen wird als Markdown mit strukturierten Metadaten gespeichert und als Bibliothek, Notizleser, Verknüpfungskarte und Lernpfad dargestellt.

Das Azure-Deployment startet nach dem Paketwechsel den Node-Server ausdrücklich neu, damit auch bereits geladene API-Module die neue Version verwenden. Danach prüft der Workflow Anmeldeseite und Zugriffsschutz der Daten-API.

Der Workflow `.github/workflows/availability.yml` prüft die Live-App stündlich zur Minute 17 und auf manuellen Aufruf. Er ruft ohne Zugangsdaten das Anmeldeformular auf, für das die App die Konten in der Datenbank zählt. Anschließend erwartet er für die geschützte Daten-API eine JSON-Antwort mit HTTP 401. Nach drei Fehlversuchen im Abstand von 30 Sekunden zeigt GitHub Actions einen fehlgeschlagenen Lauf. Benachrichtigungen richten sich nach den persönlichen GitHub-Einstellungen. Der Test liest keine Wissensinhalte und prüft keinen Schreibzugriff. Bei einem Wechsel des App-Hosts auch `APP_URL` im Workflow anpassen.

## Funktionen

- Wissenslandkarte als Startseite: Gebiete und Ordner als Kreise, Helligkeit nach wiederholten Karten.
- Eine Seite je Gebiet mit „Einträge“, „Üben“ und „Skript“. Die Einträge erscheinen bei fester Reihenfolge als Prozesskette, mit Zeitangaben als Zeitstrahl, sonst als Ordner. Ab 1240 Pixel Breite steht der gewählte Eintrag vollständig daneben, darunter öffnet er sich als Vorschau.
- „Heute“: Lesen, Lektion oder Fragen, Üben zum Antippen und Denken als eine Runde mit einem Startknopf. Die Gebiete im Fokus wechseln sich ab; für einen Tag lässt sich ein anderes oder „Gemischt“ wählen. Eine unterbrochene Runde geht an derselben Stelle weiter, auch auf einem anderen Gerät.
- Sprachkurse: Jede Sprache hat ihren eigenen Lernweg in Stufen, mit kurzen Runden aus Lesen, Sätzen, Fragen und Aufgabe und einem Fortschritt, der sich aufbaut.
- Lektionen mit Übungen: kurze Bildschirme mit Schaubildern, Code Zeile für Zeile und Aufgaben, zu einem Kurs mit Stufen und Sternen verbunden.
- Interaktive Lernformen in Einträgen: Prozesskette, Entscheidungshilfe, Zuordnen, Satzbau, Simulation und Zeitstrahl.
- Zeitstrahl: Weltregionen nebeneinander auf einer Zeitachse, mit Epochen, Ereignissen, Verbindungen zwischen Regionen und einer Linie für „gleichzeitig“. Auf dem Handy läuft die Zeit senkrecht, zwei Regionen nebeneinander.
- Notizen erstellen, bearbeiten, favorisieren, archivieren und wiederherstellen.
- Übersetzungen direkt am Wort: indonesischer Grundwortschatz in erkennbar indonesischen Texten automatisch, eigene Wörter und Ausdrücke mit `[Wort](#translation "Übersetzung")`. Per Maus, Tastatur oder Antippen; auf noch verdeckten Lernkarten bleiben die Hilfen ausgeblendet.
- Eigene Fachthemen und verschachtelte Unterthemen, Tags sowie Verbindungen und automatisch sichtbare Rückverweise.
- Eine Suche für alles (Strg K): Gebiete, Einträge, Karten, Skriptkapitel, Tags und Aktionen, beste Treffer zuerst.
- Bibliothek mit Filtern nach Zustand, Gebiet und Tag und wählbarer Reihenfolge.
- Aufklappbare Themenstruktur mit Eintragszahlen und klickbaren Themenpfaden; Elternansichten und Themenfilter schließen das Wissen ihrer Unterthemen ein.
- In einer Zeitachse öffnet ein Punkt mit `"detail": {"ort": "…", "text": "…"}` eine Kurzansicht. Optional enthält `detail` ein `bild` mit privater Medienadresse `src` und Bildbeschreibung `alt`. Die fünf Stationen von Alexanders Feldzug haben bereits illustrierte Kurztexte. Eigene Angaben haben Vorrang.
- Großzügige Eintragsansicht mit moderner Lesetypografie, Gliederung aus den tatsächlichen Markdown-Überschriften und einklappbaren Metadaten.
- Unter „Kurz üben“ lassen sich pro Eintrag bis zu drei Aufgaben durch Antippen lösen. Zur Auswahl stehen Quizfragen, Lückensätze, Satzteile zum Sortieren und ein Selbstcheck zum Aufdecken. „Abschließen“ speichert den Übungsfortschritt. Die Wiederholungsintervalle der Lernkarten bleiben dabei unverändert. Im geführten Lernen ist die Texteingabe für den Tutor freiwillig.
- Verwandte Einträge mit Browsernavigation; nach dem Bearbeiten oder Erstellen einer Lernkarte zurück zum gelesenen Eintrag.
- Lernpfade mit sortierbaren Schritten, eigenen Aufgaben und dauerhaftem Fortschritt.
- Skripte als eigener Inhaltstyp: Einführung, geordnete Markdown-Kapitel, Fachnotizen als Quellen, Bearbeitungsstand und gespeicherte Leseposition. Kapitel- und Gesamtansicht, Markdown-Export, Volltextsuche und Zuordnung zu Lernsammlungen.
- JSON-Export und validierter Import mit ausdrücklicher Ersetzungsbestätigung.
- Bilder (PNG, JPEG, WebP, GIF) mit Beschriftung, Kartenvorschau und vergrößerbarer Ansicht; private Speicherung in der Datenbank.
- Schaubilder in 17 Formen, die die App für jede Breite selbst zeichnet.
- Sichere Mermaid-Ablaufdiagramme, Sequenzdiagramme und Mindmaps direkt im Markdown.
- Markdown-Tabellen erscheinen als responsive SVG-Karten mit umbrechender Schrift. Eine aufklappbare Textansicht erhält Formatierungen und bedienbare Links; Notizen und Lernkarten nutzen dieselbe Darstellung.
- Lernkarten mit Frage, aufdeckbarer Antwort und geplanten Wiederholungen; Bilder und Diagramme auf beiden Seiten. Fachbegriffe öffnen per Klick eine Begriffskarte mit Abbildung und Kurzbeschreibung.
- Sprachkarten mit vier Übungsarten (Verstehen, Sprechen, Hören, Schreiben), Wort-für-Wort-Bedeutung und Vorlesen über die Stimmen des Geräts.
- Eigener Bereich für Lernsammlungen mit sofortiger Detailansicht und direktem Lernstart; zugehörige Notizen, Lernkarten, Tests und Lernpfade sowie drei Prioritätsstufen für die Karten.
- Sammlungsauswahl und Lernstart gemeinsam im Lernkartenbereich; freies Üben bleibt auch ohne fällige Karten verfügbar.
- Multiple-Choice-Prüfungssimulationen mit optionalem Zeitlimit und adaptiver Übung, Fehlerjournal und eigenen Testaufgaben. Die letzte gespeicherte Antwort schließt eine vollständig beantwortete Runde automatisch ab.
- Vorbereitung nach Lernbereichen mit passenden Wissensnotizen, kurzen oder vollständigen Übungsrunden und gespeichertem Arbeitsfortschritt.
- Tutor mit dauerhaftem Lernfokus, geführten kurzen Kartenrunden, passendem Kurztest, persönlichem Lernplan und Rückmeldung aus gespeicherten Ergebnissen; verglichen werden nur tatsächlich vergleichbare Runden. Eigene Kartenantworten erhalten einen kurzen Vergleich zur Musterantwort.
- Animierte Ergebnisauswertung sowie passende Abbildungen, Diagramme und Vergleiche direkt bei der Antworterklärung.
- Gespeicherte Lernerinnerungen unter „Heute“ mit Kalenderexport und Alarm.
- Denktraining mit erzeugten, sich anpassenden Aufgaben zu Muster, Logik, Mathe und sozialen Situationen, Erklärung nach jeder Aufgabe und einer Bibliothek der Denkwerkzeuge.
- Elektroniklabor: 28 Missionen vom ersten Stromkreis bis zum Netzteil, ein freies Labor zum Bauen, 20 Bauteile zum Ausprobieren und ein Rechentrainer. Die Schaltungen werden wirklich berechnet.
- Fortschritt unter „Heute“: Serie mit Ruhetagen, Wochenleiste, Stufen pro Bereich und Meilensteine, alles aus dem gespeicherten Lernstand berechnet.
- Vollständige ZIP-Sicherungen inklusive Bilder und Lernkarten; JSON bleibt zum Bearbeiten der Wissensdaten verfügbar.
- Sechs editierbare Einstiegsnotizen und ein unbegonnener Beispiel-Lernpfad.
- Private Bereitstellung auf Azure App Service mit eigenem Login; Speicherung in Azure SQL pro Konto.
- Konflikterkennung über Revisionen statt stiller Überschreibung in mehreren Fenstern.

## Architektur

| Bereich | Ort |
| --- | --- |
| Typen und Datenvalidierung | lib/brain/model.ts |
| Suche über Gebiete, Einträge, Karten und Skripte | lib/brain/search-all.ts, components/brain/search-dialog.tsx |
| Tagespaket, Fokus und Tagesrunde | lib/brain/daily-package.ts, daily-round.ts, components/brain/today-view.tsx, topic-choice.tsx, daily-round.tsx |
| Fokuspfad | lib/brain/focus-path.ts, components/brain/focus.tsx, focus-round.tsx, focus-track.tsx |
| Übungen zum Antippen und ihre Wiederholung | lib/brain/exercises.ts, components/brain/practice.tsx |
| Startszene der Landkarte | components/brain/start-scene.ts |
| Sprachen und ihr Kurs | lib/brain/languages.ts, language-course.ts, components/brain/language-course.tsx, language-round.tsx |
| Gemeinsames der Runden: Stationen, Karten, Fragen, Abschnitte | lib/brain/rounds.ts, note-sections.ts, components/brain/round-parts.tsx, round-questions.tsx, use-rounds.ts |
| Skripte, Quellenstände, Leseposition und Lesefassung | lib/brain/scripts.ts, components/brain/scripts.tsx, app/scripts.css |
| Themenhierarchie, Themenpfade und aufklappbare Struktur | lib/brain/topics.ts, components/brain/topic-tree.tsx |
| Editierbare Startinhalte für neue Sammlungen | lib/brain/seed.ts |
| Datenbankzugriff | lib/brain/storage.ts, lib/server/store*.ts |
| Anmeldung und Sessions | lib/server/auth.ts, app/login/, app/api/auth/ |
| Authentifizierte GET-/PUT-Schnittstelle | app/api/brain/route.ts |
| Clientseitiges Laden und Speichern | lib/brain/use-brain.ts, save-queue.ts |
| Rahmen: Navigation, Adressen, Kopfzeile, Handy-Leiste, Kontomenü | components/brain/brain-app.tsx, shell.tsx, use-navigation.ts, lib/brain/routes.ts |
| Startseite, Gebietsseiten und Bibliothek | components/brain/knowledge-landscape.tsx, area-view.tsx, entry-tree.tsx, area-practice.tsx, area-script.tsx, library-view.tsx |
| Notiz-, Themen- und Lernpfad-Editoren | components/brain/editors.tsx |
| Sicherer Markdown-Renderer | components/brain/markdown.tsx |
| Leseansicht | components/brain/note-reader.tsx |
| Abbildungen, Uploads | components/brain/visual.tsx, media-toolbar.tsx, app/api/media/ |
| Diagramme: Quelle lesen, Form wählen, zeichnen | lib/brain/diagram-graph.ts, diagram-drawing.ts, diagram-flow.ts, diagram-signs.ts, diagram-scenes.ts, components/brain/diagram.tsx |
| Lernkarten und Lernansicht | components/brain/flashcards.tsx |
| Sprachkarten: Format, Übungsarten, Prüfung der Eingabe | lib/brain/vocabulary.ts, components/brain/vocabulary-card.tsx, use-speech.ts |
| Begriffsvorschau in Lernkarten | lib/brain/glossary.ts, components/brain/term-preview.tsx, glossary-context.tsx |
| Lernsammlungen, Zuordnung und Kartenprioritäten | components/brain/learning-collections.tsx, lib/brain/learning-collections.ts |
| Tests, Fehlerjournal und Erinnerungen | components/brain/quizzes.tsx, lib/brain/quiz.ts, quiz-examples.ts |
| Adaptive Tutorvorschläge und optionaler Azure-OpenAI-Aufruf | lib/brain/learning-tutor.ts, lib/server/tutor-runtime.ts, app/api/tutor/route.ts |
| Bildsicherungen und Import | lib/brain/backup.ts, components/brain/transfer-dialog.tsx |
| Design-Tokens | app/globals.css |
| Rahmen und Grundformen der Oberfläche, Gestaltung der Ansichten | app/shell.css, app/views.css |
| Lesegestaltung | app/reading-workspace.css |
| Themenstruktur und gemeinsame Orientierung | app/topic-hierarchy.css, app/workspace-redesign.css |
| Wiederverwendbare UI-Primitiven | components/ui/ |

React 19, TypeScript, Next.js 16 (eigenständiger Node-Server) und Tailwind. Die App hat ein eigenes Konto mit E-Mail und Passwort (scrypt-Hash, signiertes HttpOnly-Cookie, Sperre nach wiederholten Fehlversuchen). Anfragen ohne gültige Session werden von der API abgelehnt. Nutzer-IDs kommen ausschließlich aus der serverseitigen Session.

In Produktion liegen Konten, Sammlungen und Bilder in Azure SQL (Tabellen `newhope_users`, `newhope_workspaces`, `newhope_workspace_parts`, `newhope_media`; sie werden beim ersten Start angelegt). Die Tabellen `second_brain_*` der Vorgänger-App bleiben unberührt. Lokal verwendet die App eine SQLite-Datei unter `.data/`.

Eine Sammlung hat eine gemeinsame Revision für Karten, Fortschritte, Notizen, Testfragen, Skripte und Testläufe. Die vier großen Listen Notizen, Testfragen, Skripte und Testläufe liegen jeweils in einem eigenen Datensatz (`lib/brain/workspace-parts.ts`). Der Server liest ältere Aufteilungen weiterhin und stellt sie beim nächsten erfolgreichen Speichern um. Er prüft Eigentümer und Revision und schreibt alle geänderten Datensätze in einer Transaktion. Eine Kartenbewertung lässt danach unveränderte Notizen und Testfragen in der Datenbank unberührt.

Die App sendet Änderungen per PATCH. Bei fortlaufenden Kartenbewertungen überträgt sie nur die neuen Ereignisse. Server und Browser behalten die letzten 1.500 Ereignisse in derselben Reihenfolge. Ersetzungen und Änderungen im bisherigen Verlauf übertragen die vollständige Liste. Schema und Prüfsumme sichern die rekonstruierte Sammlung ab. Bei einer abweichenden Prüfsumme folgt ein vollständiger Upload mit derselben Revision, bei einem Versionskonflikt bleibt das Speichern gesperrt. Ab 32 KB kann die App die Anfrage mit gzip komprimieren. Änderungen, die während einer laufenden Speicherung eintreffen, teilen sich die nächste Revision und behalten jeweils ihr eigenes Ergebnis.

Eine App-Version von vor der Aufteilung kann eine umgestellte Sammlung nicht lesen und meldet einen Fehler, statt Skripte oder Testläufe zu verlieren. Wer auf eine solche Version zurückgeht, sichert vorher als ZIP oder JSON und spielt die Sicherung danach mit der aktuellen Revision als vollständige Sammlung ein (`PUT /api/brain`).

## Aufbau der Oberfläche

Drei Bereiche führen durch die App: „Start“ (Wissenslandkarte), „Heute“ (Tagesrunde) und „Bibliothek“ (alle Einträge); dazu kommt die Suche. Alles zu einem Gebiet steht auf seiner Seite. Die Werkzeuge zum Pflegen der Sammlung liegen im Kontomenü: Tutor, Denktraining, Elektronik, „Karten verwalten“, „Tests und Verlauf“, „Skripte verwalten“, „Eigene Sammlungen“, Lernpfade, „Themen ordnen“, Verbindungen, „Import und Sicherung“ und Zugangsschlüssel.

Jede Ansicht hat eine Adresse (`lib/brain/routes.ts`), etwa `#heute`, `#runde`, `#gebiet=<id>&ueben`, `#runde=<id>` (Runde einer Sprache), `#script=<id>` oder `#note=<id>`. Zurück-Taste, Neuladen und gespeicherte Links führen deshalb an dieselbe Stelle. Ab 840 Pixel Breite steht die Navigation oben, darunter als Leiste am unteren Rand; ab 1240 Pixel steht der gewählte Eintrag neben Ordnern oder Kette. Die Seiten nutzen die ganze Breite, Werkzeuge und Formulare enden bei 1320 Pixel.

„Üben“ beginnt mit „Gemischte Übungen“: zehn Aufgaben zum Antippen (`#lektion=ueben-<Gebiet>`), der Balken zeigt ihren Stand. Gibt es keine Aufgaben, zeigt er den Kartenstand. Darunter starten Wiederholungen, neue Karten, Tests und Prüfungssimulationen der zugehörigen Fachthemen. „Sicher“ ist eine Karte ab sieben Tagen Abstand, „fällig“ nur eine bereits wiederholte.

## Auf dem Handy

Ein Text wird geblättert, nicht gescrollt (`components/brain/use-pages.ts`, unter 768 Pixel Breite): Die Blöcke eines Eintrags verteilen sich auf Seiten in Bildschirmhöhe, eine Überschrift bleibt bei ihrem Text, lange Listen und Tabellen dürfen geteilt werden. „Weiter“, „Zurück“ und Wischen blättern, „Inhalt“ springt, und „Mehr“ → „Am Stück lesen“ stellt das Scrollen wieder her (je Gerät gemerkt). Wer einen Eintrag mittendrin verlässt, liest eine halbe Stunde lang dort weiter. Nur was für sich höher ist als der Bildschirm, scrollt noch.

Unter 840 Pixel zeigt „Heute“ einen Teil auf einmal (Heute, Kurse, Training), und Wege mit Stufen klappen alles außer der aktuellen ein (`components/brain/stage.tsx`). Die Regeln stehen in `app/handy.css`. `npm run test:phone` prüft Blättern, Reiter und Stufen.

## Tagesrunde

Die Runde unter „Heute“ besteht aus einem Tagespaket (Lesen, Fragen oder eine Lektion, Üben) und einer Denkrunde. Geübt werden acht Aufgaben aus dem Gebiet: zuerst fällige, dann solche zum Gelesenen. Karten kommen nur noch, wenn es weniger als drei passende Aufgaben gibt. Ein Kartenpaket hat höchstens acht Karten: zuerst fällige des Gebiets, dann neue. Ein einzelner Eintrag stellt höchstens drei Wiederholungen und fünf Karten, solange andere Einträge noch welche haben. Pro Tag kommen höchstens sechs neue dazu. Kurze Abschnitte eines Eintrags werden bis etwa 600 Wörter zusammen gelesen, ein begonnener Eintrag zuerst zu Ende. Gibt es zum Gelesenen keine Fragen, steht an ihrer Stelle die nächste Lektion. Die kurze Fassung ist „Nur 4 Übungen“, ohne Aufgaben „Nur 3 Karten“.

Ein Paket lernt in einem Gebiet. Welche Gebiete dran sind, bestimmt der Fokus (`dailyFocus`): Nach jedem abgeschlossenen Paket kommt das nächste an die Reihe. Oben rechts unter „Thema für heute“ nimmt ein Schalter ein Gebiet in den Fokus oder heraus; ein Tipp auf den Namen wählt es nur für diesen Tag, „Gemischt“ ebenso (`dailyTopic`). Solange kein Fokus gespeichert ist, gilt das Gebiet des Lernfokus. Reichen die Karten des Gebiets nicht, füllen fällige Karten aus den anderen Gebieten im Fokus auf. Was nicht im Fokus steht, bleibt draußen und lässt sich auf seiner Seite weiter üben. Sprachen gehören nie in ein Tagespaket.

Fragen gehören immer zum Gelesenen: erst die mit dem Eintrag verknüpften, sonst die aus dem nächstgelegenen Ordner mit Fragen. Gibt es keine, entfällt die Station. Alle Schritte erscheinen sofort und werden in Reihenfolge im Hintergrund gespeichert; ein nicht gespeicherter Schritt verschwindet wieder.

## Übungen

Eine Übung ist eine Aufgabe zum Anklicken oder Zuordnen, nie eine Karte zum Aufdecken (`lib/brain/exercises.ts`). Sie stammt aus den Lektionen, den Übungssätzen und den Testfragen der Einträge. Ein Übungssatz ist ein `lektion`-Block mit `"uebung": true`, der nur aus Aufgaben besteht. Ohne echte Lektion entsteht daraus kein „Kurs“, aber der Fokuspfad und „Üben“ nutzen sie. Was falsch war, kommt am nächsten Tag wieder; was richtig war, nach 3, 7, 16, 35 und schließlich 80 Tagen. Gespeichert wird je Aufgabe ein kurzer Stand unter `exercises`; der Schlüssel hängt am Inhalt, eine geänderte Aufgabe gilt deshalb als neu. Sprachen üben weiter mit ihren Satzkarten.

## Fokuspfad

Der Fokuspfad führt ohne Tageslimit durch ein ganzes Gebiet (`lib/brain/focus-path.ts`, `#fokus`). Jeder Eintrag ist ein Paket aus Lesen, Lektionen, Fragen und Üben (neue Karten nur, wenn ein Eintrag keine Aufgaben hat), lange Einträge werden auf mehrere Pakete von etwa 18 Minuten verteilt. Die Stufen und ihre Reihenfolge kommen aus den Lernpfaden, was dort fehlt, folgt nach Ordnern. Am Ende eines Pakets führt ein Knopf direkt ins nächste (`#fokus=<Paket>`). Fertige Pakete lassen sich beliebig oft wiederholen, der Kartenplan bleibt dabei unverändert. Stufen lassen sich auslassen.

Der Stand wird aus Gelesenem, Lektionen, Karten und Antworten berechnet; gespeichert sind unter `focusPath` nur das Gebiet, ausgelassene Stufen, das offene Paket und der Schalter „Fokuspaket mitnehmen“. Ist er an, gehört das nächste Fokuspaket als Station zur Tagesrunde. Solange der Pfad genutzt wird (Schalter an oder ein Paket in den letzten sieben Tagen), lernt das Tagespaket selbst in den anderen Gebieten des Fokus. Ein geschafftes Fokuspaket zählt als Lerntag.

## Sprachkurs

Eine Sprache erkennt die App an ihren Vokabelkarten: Der Ordner, der sie enthält, bekommt eine Seite mit „Kurs“, „Einträge“ und „Üben“. Die Lernpfade der Sprache sind die Stufen des Kurses, ihre Schritte der Weg. Ein Schritt ist ein Eintrag mit seinem Text, seinen Sätzen, seinen Fragen und der Aufgabe des Lernpfads; Einträge außerhalb der Lernpfade folgen am Ende.

Eine Runde (`languageRounds`) nimmt davon ein Stück von wenigen Minuten: höchstens fünf neue Sätze und einen passenden Teil des Textes, davor die fälligen Sätze. Sind mehr als 15 fällig, wird zuerst nur wiederholt, höchstens 20 je Runde. Fragen und Aufgabe kommen in der letzten Runde eines Schritts. „Später“ verschiebt eine Aufgabe, sie bleibt dann auf dem Weg stehen. Eine Aufgabe, die eine Stufe abschließt, kommt direkt nach dem Schritt davor. Schritte lassen sich auch von Hand abhaken (`completedStepIds`).

Je Sprache ist höchstens eine Runde offen. Nach zwölf Stunden wird der Rest neu geplant; Gelerntes bleibt. Der Fortschritt zählt gelernte Sätze, davon sichere, und die geschafften Schritte je Stufe.

## Kurs mit Lektionen

Ein Gebiet, dessen Einträge `lektion`-Blöcke enthalten, bekommt ebenfalls einen „Kurs“ (`lib/brain/area-course.ts`): Seine Lernpfade sind die Stufen, die Lektionen ihrer Einträge der Weg. Ein Eintrag ohne Lektion bleibt als Lesestation stehen. „Hier anfangen“ zeigt den Einstieg, danach führt „Weiter“ zur nächsten offenen Lektion; gesperrt ist nichts. Eine Stufe mit mindestens zwei Lektionen endet mit einem Abschluss aus acht gemischten Aufgaben, ab zwei fertigen Lektionen gibt es „Gemischt wiederholen“. Aufgaben müssen deshalb für sich allein verständlich sein.

Eine Lektion (`lib/brain/course-lesson.ts`) zeigt je Bildschirm eines: `wissen` erklärt, `ablauf` führt Code Zeile für Zeile aus, geübt wird mit `frage`, `eingabe`, `ordnen`, `luecke`, `fehler`, `paare`, `mehrfach` (alles Richtige antippen) und `sortieren` (Dinge in Gruppen legen). `ordnen` mit `"text": true` ordnet Schritte in Worten statt Codezeilen: eine Liste, deren Zeilen beim Antippen ihre Nummer bekommen. Was falsch war, kommt am Ende noch einmal. Drei Sterne gibt es ohne Fehler, zwei bei wenigen, einen fürs Durchkommen; gespeichert wird unter `lessonResults` der beste Stand. Sind alle Lektionen eines Eintrags fertig, ist auch der Schritt seines Lernpfads abgehakt. Codezeilen bis 40 Zeichen passen auf ein Handy. `npm run test:course` spielt jede Art von Bildschirm durch, dazu Fehler, Abschluss, Kursseite und den Einstieg ins Denktraining.

## Lokal entwickeln

Node.js 24 LTS empfohlen, mindestens 22.13.

~~~sh
npm install
npm run dev
~~~

Der Entwicklungsserver läuft unter http://127.0.0.1:5173. Lokal meldet sich der Browser automatisch als Testnutzer an (`/api/auth/dev-login`, nur im Entwicklungsmodus). Daten liegen in `.data/newhope.sqlite`; die Azure-Datenbank wird lokal nie verwendet, solange `AZURE_SQL_SERVER` nicht gesetzt ist. Mit `NEWHOPE_DEV_AUTOLOGIN=false` lässt sich der echte Login-Ablauf lokal prüfen.

## Prüfen

~~~sh
npm run typecheck
npm test
npm run test:lernpaket
npm run test:browser
npm run test:visual
npm run test:reading
npm run test:scripts
npm run test:quizzes
npm run test:preparation
npm run test:collections
npm run test:structure
npm run test:reentry
npm run test:comparisons
npm run test:mobile
npm run test:vocabulary
npm run test:thinking
npm run test:electronics
npm run test:alphabet
npm run test:daily-package
npm run test:focus
npm run test:languages
npm run test:zoom
npm run test:figures
~~~

Für den Browsertest muss der lokale Entwicklungsserver laufen und Google Chrome installiert sein. Alternativ die Browserkonfiguration in tests/browser.mjs auf einen verfügbaren Playwright-Browser ändern. Der Test lehnt externe Ziele ab und stellt den lokalen Ausgangsbestand nach seinem Lauf wieder her.

Er prüft Erstellen, Neuladen, Volltextsuche, Favoriten, Archivieren/Wiederherstellen, Lernfortschritt, eigene Lernpfade, konkurrierende Updates, ungültige Referenzen und die mobile Breite. Screenshots landen ausschließlich im ignorierten Verzeichnis .sites-runtime/qa/.

Die Leseprüfung ergänzt Themenwechsel, nicht zugeordnete Einträge, Tags im Archiv, Gliederung mit wiederholten Überschriften, Rückkehr aus dem Editor, Zurück/Vorwärts im Browser, direkte Eintragslinks und die mobile Lesefläche. Alle veränderten lokalen Wissensdaten werden nach dem Test wiederhergestellt. Datenändernde Browsertests nacheinander ausführen.

Die Testprüfung ergänzt gespeicherte Multiple-Choice-Runden, Antwortkombinationen, Fehlerhinweise und Merksätze, verborgene Lösungen während einer Simulation, Konfliktbehandlung, Zeitablauf, eigene Aufgaben, Erinnerungen und Kalenderexport sowie die mobile Breite.

Die Vorbereitungsprüfung ergänzt Themenabdeckung, kurze und vollständige Übungsrunden, dauerhaft gespeicherten Fortschritt, passende Lernvisualisierungen und Notiznavigation. Sie prüft außerdem Ergebnisanimationen, reduzierte Bewegung und die Breite bei 320 und 390 Pixeln. Alle datenändernden Tests laufen nacheinander ausschließlich auf localhost.

Die Sammlungsprüfung testet Umfang und Quellenzuordnung, gemeinsame Auswahl in Lernkarten und Tests, drei Prioritätsstufen, exakt gefilterte fällige Karten, Speichern und Neuladen, eigene Sammlungen und konsistente Verweise beim Kartenlöschen. `BRAIN_TEST_URL` muss auf localhost zeigen; `BRAIN_TEST_SQLITE_PATH` benennt die tatsächliche lokale SQLite-Datei. Vor jeder Testdatenänderung wird geprüft, dass API und diese Datei denselben Ausgangsbestand enthalten. Screenshots prüfen auch 320 und 390 Pixel Breite; anschließend wird der Ausgangsbestand wiederhergestellt.

Die Sprachprüfung (`test:languages`) prüft die Schalter für den Fokus, Tagespakete ohne Sprachen, kurze Gesprächssituationen, gezielte Wiederholungen, zusätzliche Übungen, schnelles Weiterlernen während einer laufenden Speicherung, Stufenabschluss, Adressen und die Breite bei 390 und 320 Pixeln.

### Adaptive Sprachübungen

Eine geführte Runde führt höchstens zwei neue Wendungen ein. Für die nächste Runde berücksichtigt die App die letzten zwölf Erstversuche und acht Kartenbewertungen der jeweiligen Sprache. Eine schwierige Wortstellung führt etwa zu einer erneuten Satzbauaufgabe. Nach vier richtigen Erstversuchen aus mindestens zwei Runden kann eine freie Antwort die Auswahl ersetzen. Die App speichert die gewählte Aufgabe mit der Runde. Die letzten 300 Erstversuche stehen in `languagePractice` mit Kartenbezug, Übungsart, Ergebnis und Zeitpunkt. Dieser Verlauf enthält keine Aufnahmen oder Eingabetexte.

Die Anpassung funktioniert ohne API. Erst ein Klick auf „Extraübung mit Claude“ sendet die Sprache, einen Satz, seine Bedeutung und den Übungsschwerpunkt an Anthropic. Der Server liest die abgeschlossene Runde aus der angemeldeten Sitzung. Der Browser erhält keinen API-Schlüssel. Wenn die Anfrage fehlschlägt, bietet die App eine lokale Aufgabe an.

`lib/server/anthropic.ts` verwendet serverseitig `ANTHROPIC_API_KEY` und optional `ANTHROPIC_MODEL`. Im Windows-Entwicklungsbetrieb kann es die geschützte Datei `%LOCALAPPDATA%\adrm02-studie\anthropic-api-key.dpapi` unter dem aktuellen Benutzerkonto lesen. Die gehostete App verwendet die Azure-App-Einstellung. Keine Schlüssel in das Repository oder in `NEXT_PUBLIC_*` eintragen. Anfragen sind pro Serverprozess auf 20 je Konto und Stunde begrenzt. Antworten werden innerhalb dieser Stunde pro Runde wiederverwendet. Ein monatliches Ausgabenlimit muss beim Anbieter konfiguriert werden.

Die Wiedereinstiegsprüfung (`test:reentry`) prüft gespeicherte Kartenpositionen nach Pause und Neuladen, direkte Vorbereitungseinheiten, Speicherfehler und gezielte Wiederholung unsicherer Lernbereiche. Sie kontrolliert Auswertungslinks, vergleichbare Ergebnisse sowie kurze Tests mit verborgenen Lösungen bis zur Abgabe. Sie nutzt dieselben lokalen Umgebungsvariablen, prüft die SQLite-Datei vor Schreibvorgängen und stellt den Ausgangsbestand wieder her.

## Skripte

Eine Lesefassung steht auf der Seite ihres Gebiets unter „Skript“; Anlegen und Bearbeiten liegen unter „Skripte verwalten“. Ein Skript enthält ein Lernziel, eine Einführung und geordnete Kapitel mit eigenem Markdown-Text. Im Editor lassen sich Kapitel ergänzen, verschieben und entfernen, Fachnotizen verknüpfen und deren Texte ausdrücklich übernehmen. Bearbeitungsstand: Entwurf oder Lesefassung. Fachnotizen bleiben eigenständige Wissensbausteine.

Jeder Quellenverweis enthält die Notiz-ID und einen Fingerabdruck aus Titel und Inhalt. Geänderte, archivierte und fehlende Fachnotizen lösen einen Prüfhinweis aus; sie ändern keinen Kapiteltext automatisch. Nach fachlicher Prüfung kann der Quellenstand übernommen werden. Die Kapitelansicht speichert Kapitel und relative Scrollposition serverseitig; Lesen verändert nicht das redaktionelle Änderungsdatum. Kapitel wechseln sofort, auch während einer laufenden Speicherung. Scheitert das Speichern der Leseposition, bleibt Lesen möglich; ein Hinweis bietet das erneute Speichern an. Skripte sind über `#script=<id>` direkt erreichbar und lassen sich als ganzes Dokument lesen oder als Markdown exportieren.

Die optionalen Workspace-Felder `scripts` und `learningCollections[].scriptIds` erweitern bestehende Sammlungen ohne Tabellenmigration. JSON- und ZIP-Sicherungen enthalten Kapitel, Quellen und Leseposition; auch ausschließlich in Skripten verwendete Bilder werden gesichert und beim Import umgeschrieben. Dabei bleiben bereits überholte Quellenstände als solche erkennbar. Alte Clients, die vorhandene Skripte beim Speichern weglassen würden, werden von der API abgewiesen. Der aktuelle Import kann ältere Sicherungen weiterhin ausdrücklich wiederherstellen.

Für vorhandene Fachnotizen zu Forschungsmethoden bietet der Bereich eine vorbereitete Lesefassung mit zehn Kapiteln und verbindenden Einordnungen an. Der Vorschlag nutzt ausschließlich die aktuellen Notizen des jeweiligen Kontos; private Kursinhalte werden nicht mit dem Quelltext ausgeliefert. Er wird erst durch Speichern Teil des Bestands. Weitere Skripte lassen sich frei erstellen.

`npm run test:scripts` prüft Anlegen, Kapitelreihenfolge, Quellenänderungen, Weiterlesen nach Neuladen, Wissenssuche, Lernsammlungen, Markdown-/JSON-/ZIP-Export, Wiederherstellung mit ausschließlich im Skript verwendeten Bildern, mobile Breite, Altclientschutz, Revisionskonflikte und Löschen. Der Test ist auf localhost beschränkt und prüft vor Datenänderungen, dass API und `BRAIN_TEST_SQLITE_PATH` denselben lokalen SQLite-Bestand verwenden. Er stellt den Ausgangsbestand wieder her.

## Lernfokus und Wiedereinstieg

Der Tutor richtet sich nach dem zuletzt gespeicherten Lernfokus. Eine offene Testrunde oder eine pausierte Kartenrunde hat Vorrang. Danach empfiehlt er den zuletzt falsch beantworteten Lernbereich, fällige Karten, eine offene Vorbereitungseinheit oder einen kurzen Abschlusstest mit höchstens sechs Aufgaben aus mehreren Lernbereichen. Die Begründung steht direkt beim Startknopf. Ein Kurztest lässt sich auch vor Abschluss aller Bereiche gezielt starten; Lösungen bleiben bis zur Abgabe verborgen.

„Lernbereiche bearbeitet“ zählt vollständig beantwortete und abgeschlossene Vorbereitungseinheiten, auch wenn dabei Antworten falsch waren. „Karten bereits wiederholt“ zählt Karten mit mindestens einer gespeicherten Bewertung. Beide Werte beschreiben bearbeitete Inhalte. Die letzte Testauswertung und Hinweise zum Nachschlagen zeigen getrennt, wo noch Unsicherheit besteht. Verbesserungen werden nur bei gleichem Fachthema, Modus, Lernbereich und tatsächlich gleichen Aufgaben angezeigt; geänderte Aufgaben oder gekürzte Althistorie ergeben keinen erfundenen Vergleich.

Die optionalen Workspace-Felder `learningFocus` und `flashcardSession` speichern Auswahl und Kartenposition serverseitig mit Revision und werden in Sicherungen übernommen. Beim Fortsetzen werden gelöschte, aus einer vorhandenen Sammlung entfernte oder inzwischen anders bewertete Karten übersprungen. Eine neue Kartenrunde ersetzt eine gespeicherte Runde erst nach ausdrücklicher Auswahl. Historische Referenzen dürfen bestehen bleiben; sie ändern keine vorhandenen IDs und benötigen keine Tabellenmigration.

## Lernsammlungen und Umfang

Im Lernkartenbereich öffnet „Deck wechseln“ eine durchsuchbare Auswahl mit Kartenzahl, fälligen Karten und gespeicherten Runden. Während einer Runde startet oder setzt die Auswahl das Zieldeck direkt fort; beim Zurückwechseln bleiben Position und Reihenfolge je Deck erhalten. Die Runden liegen serverseitig im optionalen Workspace-Feld `pausedFlashcardSessions`. Karten, die inzwischen in einer anderen Sammlung bewertet wurden, werden beim Fortsetzen übersprungen. Unbewertete Antworten brauchen vor dem Wechsel eine Bestätigung; während einer Speicherung bleibt der Wechsel gesperrt. `npm run test:decks` prüft den Ablauf ausschließlich gegen localhost und die ausgewählte lokale SQLite-Datei.

Unter „Eigene Sammlungen“ stehen Sammlungen für konkrete Lernziele. Ein Klick öffnet direkt die Detailansicht mit allen enthaltenen Notizen, Fachthemen, Karten, Testaufgaben und Lernpfaden. „Jetzt lernen“ startet die fälligen Karten der Sammlung; wenn keine fällig ist, werden alle Karten geübt. „Lernkarten öffnen“ führt zur Sammlungsauswahl mit zusätzlichen Filtern. Dieselbe Auswahl gilt beim Wechsel zu Tests. Eigene Sammlungen lassen sich aus vorhandenen Inhalten zusammenstellen und mit ihrem Lernziel speichern. Karten zu ausgewählten Notizen gehören automatisch dazu; zusätzliche Karten, Testaufgaben und Lernpfade werden ausdrücklich ausgewählt. Neue Karten und Testaufgaben aus einer ausgewählten Sammlung werden ihr beim Speichern direkt zugeordnet. Ein Inhalt kann mehreren Sammlungen angehören und behält dabei einen gemeinsamen Lernfortschritt.

„Themen ordnen“ zeigt die fachliche Struktur unabhängig von den Lernsammlungen. Im Themeneditor lässt sich ein übergeordnetes Thema wählen; „Unterthema anlegen“ übernimmt die gewählte Ebene. Notizen werden ihrem konkreten Thema zugeordnet und erscheinen auch in seinen Elternansichten. Die optionale Metadatenangabe `parentId` wird im bestehenden Workspace-Dokument gespeichert. Ältere Themen ohne diese Angabe bleiben auf der obersten Ebene. Änderungen erhalten IDs und Lernfortschritte; ungültige Elternverweise und Kreisverknüpfungen werden abgelehnt.

Lernsammlungen öffnen die fachliche Struktur jetzt Ebene für Ebene. Bei einem einzigen Fachthema erscheinen unmittelbar dessen Unterthemen, bei mehreren Fachthemen zunächst die Einstiegsthemen. Themenkarten zählen ausschließlich Notizen der gewählten Sammlung einschließlich ihrer Nachfahren. Noch leere Unterthemen wie Regression und Klassifikation bleiben zur Orientierung sichtbar; Zweige mit ausschließlich ausgeschlossenen Notizen gehören nicht zum Ausschnitt. Ein klickbarer Themenpfad führt zurück; die direkte Themenauswahl zeigt vollständige Pfade. Notizen auf der aktuellen Ebene stehen unter den Themenkarten. „Alle Einträge anzeigen“ ergänzt die Notizen sämtlicher Unterthemen. Automatische Sammlungen bündeln ein Fachthema mit seinen Nachfahren, statt für jedes Unterthema eine eigene Sammlung anzulegen. Falls eine kleinere Sammlung bereits denselben Namen trägt, kennzeichnet „gesamter Themenbestand“ den zusätzlich verfügbaren vollständigen Umfang.

Für den bestehenden flachen Fachbestand bietet „Themenstruktur prüfen“ eine Vorschau und „Struktur übernehmen“ einen regulären, validierten Speichervorgang mit Revision. Projektmanagement erhält gemeinsame Grundlagen sowie agile, klassische und hybride Vorgehensweisen; Produktentwicklung, Führung und Datenprojekte ergänzen diese als Querschnittsthemen. Risikomanagement, Controlling und RACI werden beim erstmaligen Anlegen der gemeinsamen Grundlagen zusammen mit den bisherigen allgemeinen Projektmanagement-Notizen dort eingeordnet. KI führt über Machine Learning zu Supervised, Unsupervised, Self-Supervised und Reinforcement Learning. Frameworks und Praktiken sowie Forschungs- und Softwarethemen erhalten weitere Ebenen. Die Zuordnungen verwenden ausschließlich bekannte IDs und vorhandene Eltern; explizite eigene Elternzuordnungen (auch `null`) bleiben erhalten. Ein späteres manuelles Verschieben der Grundlagen-Notizen wird nicht erneut korrigiert. Bestehende Inhalte, Sammlungszugehörigkeiten und Fortschritte werden nicht ersetzt; Seed- und Datenbank-Resets sind dafür nicht erforderlich.

Die Themenstruktur dient der Lernorientierung und behauptet keine vollständige, disjunkte Taxonomie: hybride Vorgehensweisen verbinden prädiktive und agile Praktiken ([PMI](https://www.pmi.org/learning/thought-leadership/series/achieving-greater-agility/spectrum-of-approaches)); Self-Supervised Learning erzeugt Trainingsziele aus den Daten selbst und wird hier als eigener Einstieg neben den übrigen Lernformen angeboten ([IBM](https://www.ibm.com/think/topics/self-supervised-learning)). Querschnittsthemen und weitere Lernformen können im Themeneditor ergänzt und verschoben werden.

`npm run test:hierarchy` prüft die Strukturübernahme mit Speicherfehler und Revisionskonflikt, Projektmanagement-Ebenen, alle vier ML-Lernformen, Themenpfade, Sammlungsgrenzen, Neuladen und mobile Layouts. Es verwendet wie die übrigen Browsertests ausschließlich localhost und die geprüfte lokale SQLite-Datei und stellt den Ausgangsbestand anschließend wieder her.

`npm run test:structure` prüft Sammlungsöffnung und direkten Lernstart, freies Üben zukünftiger Karten, Rücknavigation, Themenfilter inklusive Nachfahren, Themenverschiebung, neue Unterthemen und Notizzuordnung nach Neuladen. Es kontrolliert außerdem 44-Pixel-Bedienelemente und Layouts bei 320, 390, 768 und 1440 Pixeln sowie lange Themenpfade. Wie die Sammlungsprüfung verwendet es `BRAIN_TEST_URL` und `BRAIN_TEST_SQLITE_PATH` für einen isolierten lokalen Bestand und stellt diesen anschließend wieder her.

Für den vorhandenen Bestand sind Projektmanagement, Forschungsmethoden, Künstliche Intelligenz und Softwareentwicklung vorbereitet. Zuordnungen enthalten ausschließlich tatsächlich vorhandene IDs; gespeicherte Änderungen haben Vorrang. Andere Bestände werden anhand ihrer Fachthemen und der ausdrücklich verknüpften Aufgaben vollständig angezeigt. „Sammlung speichern“ übernimmt die vorbereitete Auswahl in den versionierten Arbeitsraum und damit in Sicherungen. Die Anzeige unterscheidet den gesamten Bestand einer Sammlung vom aktuell gefilterten Ausschnitt.

## Lernen mit dem Tutor

Der Tutor führt eine gespeicherte kurze Einheit aus bis zu fünf passenden Karten, höchstens drei Testfragen und einer Rückmeldung aus. Start und Fortsetzung zeigen ausschließlich den gerade vorbereiteten Lernschritt. Karten wechseln nach bestätigter Speicherung; die letzte gespeicherte Testantwort und der Testabschluss verwenden dieselbe Revision. Fehlgeschlagene Speicherungen lassen Antwort und Runde offen. Dezente Übergänge beachten `prefers-reduced-motion`; mobile Aktionen bleiben am Bildschirmrand verankert.

Eine eigene getippte oder diktierte Kartenantwort wird beim Aufdecken kurz mit der Musterantwort verglichen: passende Aussagen und noch fehlende oder widersprüchliche Kernpunkte. Die Rückmeldung wird bei der Kartenbewertung mit der eigenen Antwort optional in `cardReviewEvents.comparison` gespeichert. Sie verändert weder die manuelle Selbsteinschätzung noch das Testergebnis. Ohne erreichbare Tutor-KI erscheinen die eigene Erklärung und ein ausdrücklich als Auszug gekennzeichneter Referenztext; daraus wird keine automatische Inhaltsbewertung abgeleitet.

`npm run test:quiz-completion` prüft automatischen Abschluss bei Übung, Test und Zeitlimit, auch bei anderer Antwortreihenfolge und Speicherfehlern. `test:tutor` beobachtet zusätzlich Zwischenansichten während verzögerter Speicherungen und prüft Wiedereinstieg, Retry, reduzierte Bewegung und Navigation während eines laufenden Starts. Alle Schreibzugriffe bleiben auf localhost mit geprüfter SQLite-Datei begrenzt.

Bestehende Wochenpläne bleiben als kompatible Metadaten erhalten. Das frühere Format „7-Tage-Plan“ verteilte den Lernfokus auf drei Themen pro Tag mit bis zu fünf verknüpften Karten und anschließenden Aufgaben. Die neue Tutor-Oberfläche führt jeweils eine kurze gespeicherte Einheit aus und berücksichtigt die vereinbarte Themenreihenfolge sowie offene oder falsche Antworten.

Gespeicherte Einstiegstests, Zwischenchecks und Abschlusstests früherer Wochenpläne bleiben mit ihren ursprünglichen Aufgaben erhalten. Ein direkter Ergebnisvergleich setzt unveränderte Aufgaben und Bewertungsbedingungen voraus; die Stichprobe ersetzt nicht den Antwortstand aller Themen. `tutorWeek`, `tutorWeekCheckpoint` und `tutorWeekStartedOn` sind optionale Felder im serverseitigen Workspace. Der ursprüngliche Wortlaut dieser Wochenrunden bleibt auch bei der Kürzung älterer Testhistorie erhalten. Eigene Kartenantworten sind optional und werden mit der bestätigten Bewertung gespeichert; der Kurzvergleich ergänzt die weiterhin manuelle Selbsteinschätzung.

`npm run test:tutor-week` prüft Speicherfehler, Wiederöffnen, kurze Kartenrunden, eigene Antworten, Aufgaben und den Testvergleich sowie die Darstellung bei 320/390/1440 Pixeln. Es verlangt localhost und bestätigt die SQLite-Datei vor jeder Datenänderung. Für eine zweite lokale Testinstanz kann `NEWHOPE_ISOLATED_DEV=true` mit einer eigenen `NEWHOPE_SQLITE_PATH` und `npm run dev -- --port 5174` verwendet werden; `AZURE_SQL_SERVER` muss dabei leer sein. Der Test erhält die entsprechende Adresse über `BRAIN_TEST_URL` und die lokale Datei über `BRAIN_TEST_SQLITE_PATH`.

Der Tutor öffnet sich über das Kontomenü. Eine zentrale Aktion startet den nächsten Lernschritt. Unterbrochene Runden haben Vorrang und werden mit ihrem gespeicherten Stand fortgesetzt. Auch noch nicht fällige Karten können geübt werden. Nach einer über den Tutor gestarteten Einheit führt die Rücknavigation wieder dorthin.

Der persönliche Lernplan speichert ein Lernziel, ein optionales Zieldatum und ein Wochenziel von einem bis sieben Lerntagen. Die Wochenaktivität gilt für den gesamten Lernbestand, unabhängig vom aktuell gewählten Fokus. Gespeicherte Übungsantworten, Antworten abgegebener Tests und Kartenbewertungen zählen als Aktivität; das Öffnen der App oder Starten einer leeren Runde zählt nicht. Kalenderwochen, Zieltermine und Lernserien verwenden Europe/Berlin einschließlich Zeitumstellungen.

Die aufklappbaren Bereiche „Lernbereiche und Grundlagen“ sowie „Ergebnisse und Verlauf“ zeigen den aktuellen Antwortstand und abgeschlossene Runden des Lernfokus. Ein Bereich mit ausschließlich zuletzt richtigen Antworten beschreibt die vorhandenen Aufgaben, keine umfassende Beherrschung des Fachthemas. Die Lernkurve verbindet nur Runden mit identischen Aufgaben, Lösungen, Schwierigkeitsstufen und Bedingungen; unterschiedliche Aufgaben erhalten keinen behaupteten Verbesserungswert. Kartenbewertungen erscheinen separat als Selbsteinschätzung.

Lernplan (`tutorPlan`) und Tageszähler der Kartenbewertungen (`cardReviewDays`, höchstens 3.000 Einträge aus Datum und Sammlung) werden im versionierten Workspace auf dem Server und in Sicherungen gespeichert. Kartenbewertung, Wiederholungstermin und Tageszähler werden atomar gespeichert. Bestehende Sicherungen bleiben ohne diese optionalen Felder gültig. Frühere Kartenwiederholungszähler enthalten keine Bewertungsdaten oder Zeitpunkte und werden deshalb nicht als vergangene Tagesaktivität ausgegeben; die Testaktivität verwendet die vorhandenen gespeicherten Antworten.

`npm run test:tutor` prüft gegen einen lokalen Entwicklungsserver die Planung einschließlich Speicherfehlern, direkte Lernstarts, Wiedereinstieg, Auswertungen, Sammlungsumfang und Darstellung bei 320, 390 und 1.440 Pixeln. Vor Schreibzugriffen bestätigt es den Bestand in der über `BRAIN_TEST_SQLITE_PATH` gewählten SQLite-Datei; `BRAIN_TEST_URL` muss localhost sein. Anschließend wird der Ausgangsbestand wiederhergestellt.

Nach fünf gespeicherten Kartenbewertungen kann der Tutor einen freiwilligen Kurztest mit bis zu drei vorhandenen Aufgaben anbieten. Die Aufgaben müssen ausdrücklich auf die Quellnotizen der gerade geübten Karten verweisen und zum gleichen Lernumfang gehören: der gewählten Sammlung oder dem gesamten Lernbestand. Der Test deckt möglichst mehrere wiederholte Lernbereiche ab; unsicher bewertete Inhalte und seltener verwendete Aufgaben erhalten Vorrang. Ohne passende Verknüpfungen wird kein Test erfunden. „Weiter mit Karten“ stellt das Angebot zurück und speichert die Entscheidung; ein weiteres Angebot benötigt fünf neue Bewertungen. Ein laufender Test wird zuerst fortgesetzt. Die Kartenrunde bleibt beim Wechsel erhalten. Nach dem Kurztest führt „Mit deinen Karten weiterlernen“ direkt zur nächsten gespeicherten Karte.

Die optionalen Felder `cardReviewEvents` und `tutorCheckpointDecisions` speichern die dazu benötigten Bewertungen und Entscheidungen im versionierten Workspace und in Sicherungen. Der Ereignisverlauf enthält höchstens 1.500 Bewertungen; jede Bewertung hält Karten-ID, Sitzung, Sammlung, Quellnotiz, Zeitpunkt, Selbsteinschätzung und einen Fingerabdruck des Wortlauts fest. Ein Testvorschlag verwendet nur Bewertungen der letzten 24 Stunden für unveränderte Karten. Alte Sicherungen erhalten keine erfundenen Einzelbewertungen.

`npm run test:tutor-adaptive` prüft den Kartentest, atomaren Teststart, Speicherfehler, genaue Fortsetzung, gespeicherte Zurückstellung, alte Sicherungen sowie aktuelle und verspätete KI-Antworten. Der Lauf verwendet dieselben localhost- und SQLite-Prüfungen wie die bestehenden Tutor-Browsertests und stellt den Ausgangsbestand wieder her.

### Optional: Azure OpenAI für den Tutor

Die normalen Vorschläge funktionieren ohne LLM. Azure OpenAI bleibt standardmäßig deaktiviert. Eine optionale Laufzeitkomponente kann einen nächsten Schritt aus einer kleinen, serverseitig geprüften Auswahl wählen und die Einladung formulieren. Im Überblick erhält sie Fachthema, Lernbereiche, Zähler zu beantworteten Aufgaben und höchstens drei letzte Testergebnisse des aktuellen Fokus. Jedes Ergebnis enthält ausschließlich die Anzahl richtiger und vorhandener Aufgaben sowie eine Veränderung in Prozentpunkten, wenn eine tatsächlich vergleichbare Runde vorliegt. Hinzu kommen die Anzahl aktiver Lerntage dieser Woche und die aktuelle Lernserie für den gesamten Bestand. Bei einem Kartentest bleibt die Evidenz auf die Anzahl und Selbsteinschätzung der gerade bewerteten Karten und ihre verknüpften Lernbereiche begrenzt. Beide Kontexte können die zeitlichen Planangaben enthalten: Wochenziel, Zieldatum und verbleibende Kalender- bzw. Lerntage; die Berechnung verwendet Europe/Berlin. Vollständige Notizen, Aufgaben, Antworten, persönliche Lernzieltexte, Kontodaten und interne Inhalts-IDs werden nicht übermittelt. Bezeichnungen von Lernsammlungen und Lernbereichen können dennoch persönliche Angaben enthalten; bei Aktivierung geht dieser Überblick an die konfigurierte Azure-OpenAI-Ressource.

Diese Inhaltsbeschränkung gilt für Lernvorschläge. Der neue Antwortvergleich unter `/api/tutor/compare` übermittelt bei aktivierter Tutor-KI ausschließlich die aktuelle Kartenfrage, ihre gespeicherte Musterantwort und die eigene Erklärung an dieselbe konfigurierte Azure-OpenAI-Ressource. Es werden keine Kontodaten, fremden Notizen, übrigen Antworten oder internen IDs übertragen. Der Aufruf fordert `store: false` an. Nur Browser-Sessions mit gültigem Ursprung dürfen den Vergleich anfordern; Revision, aktive Karte und Quelle werden vor und nach dem Aufruf geprüft. Ausgaben sind validierter kurzer Text, keine ausführbaren Aktionen. Ein Besitzer erhält höchstens 60 Vergleiche pro Stunde; Fehler, Zeitlimit oder ausgeschöpfte Kapazität führen zum direkten Referenzvergleich. Die [OpenAI-Dokumentation zu Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses) beschreibt das verwendete Antwortformat.

Nach 1,2 Sekunden Schreibpause wird höchstens ein Entwurf pro aktueller Karte vorbereitet. Beim Aufdecken wird ein laufender oder fertiger Vergleich weiterverwendet; spätere Textänderungen werden erst beim Aufdecken neu verglichen. Die Musterantwort erscheint sofort, auch während die KI noch arbeitet. „Vergleich erneut versuchen“ erlaubt nach einem Fehler einen neuen Versuch mit derselben Eingabe. Gültige KI-Texte werden auf die Anzeigelängen gekürzt; HTML, Links, widersprüchliche und unvollständige Ergebnisse bleiben ausgeschlossen. Nur erfolgreiche KI-Vergleiche werden zwei Minuten lang pro Besitzer und identischem Frage-/Antwortinhalt zwischengespeichert, auch über unverwandte Speicherungen oder eine neue Kartenrunde hinweg. Jede Anfrage prüft weiterhin den aktuellen Lernstand. Die abschließende Prüfung lädt ausschließlich die Revisionsnummer aus der Datenbank und vermeidet einen zweiten Download der ganzen Sammlung.

Für eine ausdrückliche Aktivierung diese App-Einstellungen der Web App setzen:

| Einstellung | Wert / Zweck |
| --- | --- |
| `NEWHOPE_TUTOR_LLM_ENABLED` | Nur der exakte Wert `true` aktiviert externe Tutoraufrufe; weglassen oder `false` deaktiviert sie. |
| `AZURE_OPENAI_ENDPOINT` | HTTPS-Ressourcenadresse, z. B. `https://<ressource>.openai.azure.com`. Auch Azure-Hosts unter `services.ai.azure.com` oder `cognitiveservices.azure.com` sind möglich. |
| `AZURE_OPENAI_API_KEY` | Schlüssel der Ressource; ausschließlich als geheime Servereinstellung hinterlegen. |
| `AZURE_OPENAI_TUTOR_DEPLOYMENT` | Name des vorhandenen Deployments: `gpt-6.1-terra`. Das Deployment muss die Responses API und strukturierte Ausgaben unterstützen. |

Der Server verwendet `POST /openai/v1/responses` mit `api-key`, `store: false`, höchstens 1.024 Ausgabetokens und einem strikten JSON-Schema. Für `gpt-6.1-terra` wird kein Reasoning-Wert übergeben; das Modell verwendet seinen Standard `medium`. Für das Deployment `gpt-6.1-sol` wird `reasoning.effort` auf `low` gesetzt; das Tokenlimit umfasst auch Reasoning. Er akzeptiert ausschließlich einen vorhandenen Kandidaten und einen kurzen Text bis 420 Zeichen. Die Längenbegrenzung wird lokal geprüft, da Azure diesen String-Schlüssel im externen Schema nicht unterstützt. Das LLM hat keine Werkzeuge, erzeugt keine neuen Testfragen und schreibt keine Daten. Die Lernstandrevision wird vor und nach dem Aufruf geprüft; ein inzwischen geänderter Stand ergibt `409`. `/api/tutor` verlangt eine Browser-Session und den gleichen Ursprung. Persönliche Zugangsschlüssel gelten dort nicht.

Gleiche Anfragen eines Kontos werden zusammengefasst und bis zu zwei Minuten zwischengespeichert. Pro Konto ist höchstens ein neuer Aufruf in 30 Sekunden und sind zwölf Aufrufe pro Stunde erlaubt; pro Serverprozess laufen höchstens acht Aufrufe gleichzeitig. Der begrenzte Cache enthält höchstens 500 Konten mit jeweils acht Ergebnissen. Diese Grenzen gelten pro Prozess und beginnen bei einem Neustart neu; für mehrere App-Service-Instanzen sollte zusätzlich ein Azure-Budget bzw. eine zentrale Begrenzung verwendet werden. Fehler, Ablehnung, ungültige Ausgabe oder eine Antwortzeit über 10 Sekunden führen zum normalen Regelvorschlag. Das Lernen wartet im Browser nicht auf Azure OpenAI.

Die Implementierung folgt der [offiziellen Azure-Dokumentation zur Responses API](https://learn.microsoft.com/en-us/rest/api/microsoft-foundry/azureopenai/responses) und den [OpenAI Docs zu strukturierten Ausgaben](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses). `node --experimental-strip-types --test tests/tutor-runtime.test.mjs` prüft die Anbindung ausschließlich mit simulierten Antworten, einschließlich Datenschutzumfang, Revisionen, Zeitlimit, Ablehnung, Cache und Kostenbegrenzung. Dabei erfolgen keine echten LLM-Aufrufe.

## Lernen mit Tests

Unter „Tests und Verlauf“ lassen sich eigene Aufgaben für allgemeine Fachthemen anlegen. „Beispiele hinzufügen“ ergänzt einmalig zwölf editierbare Aufgaben zu Projektmanagement (Scrum) und Produktmanagement (Discovery-Risiken) mit Quellen, drei Schwierigkeitsstufen und Rückmeldungen zu typischen Verwechslungen. Bestehende Inhalte werden dabei erhalten; die Beispiele werden nicht automatisch in bestehende Sammlungen eingespielt.

Die Vorbereitung ordnet vorhandene Aufgaben nach Lernbereichen und verknüpft passende Wissensnotizen. Für die bestehende Sammlung zum agilen Projektmanagement sind 16 Einheiten mit 191 Aufgaben und 56 Notizen zugeordnet. Eine Kurzrunde wählt möglichst eine Frage pro Schwierigkeitsstufe und bevorzugt seltener beantwortete Aufgaben. Für Einheiten mit vier bis 30 Aufgaben lässt sich auch der gesamte Fragenbestand üben. Eine vollständig beantwortete und abgeschlossene Vorbereitungsrunde markiert die Einheit als bearbeitet; diese Markierung beschreibt den Arbeitsfortschritt. Ergebnisse und Fortschritt bleiben über die gespeicherten Runden beim Neuladen und in Sicherungen erhalten.

Aufgaben können bis zu vier Lernnotizen über `noteIds` verknüpfen. Die Antworterklärung zeigt bis zu zwei sichere Visualisierungen und öffnet bei Bedarf die vollständigen Notizen. Die vorhandenen Projektmanagement-Aufgaben verwenden geprüfte Zuordnungen zu genau passenden Bild-, Diagramm- oder Vergleichsausschnitten; geänderter Fragenwortlaut oder fehlende Abbildungen lösen keine automatische Zuordnung zu anderen Fachvarianten aus. Im Prüfungsmodus erscheinen Lernmaterial und Lösungen erst nach der Abgabe. Die Ergebnisübersicht animiert den Bewertungsring und zeigt richtige, falsche sowie unbeantwortete Aufgaben. Bei reduzierter Bewegung erscheinen die Werte ohne Animation.

„Adaptiv üben“ gibt nach jeder gespeicherten Antwort eine Erklärung. Die nächste Runde priorisiert zuletzt falsch beantwortete Lernbereiche und wählt Aufgaben auf der passenden Stufe. Zwei richtige Antworten auf mindestens der aktuellen Stufe erhöhen sie um eins; ein Fehler senkt sie um eins. Gibt es zu wenige passende Aufgaben, bleibt die Runde kürzer als die gewünschte Aufgabenanzahl. Das Verfahren verwendet feste Regeln und hinterlegte Hinweise. Es erzeugt keine neuen Aufgaben oder Diagnosen durch KI.

Der Lernstand eines Lernbereichs gilt sammlungsübergreifend; die angezeigte nächste Stufe und die adaptive Aufgabenwahl verwenden denselben gemeinsamen Stand. Historie und Fehlerjournal zeigen die Runden der gewählten Sammlung. Runden aus älteren Sicherungen ohne Sammlungsangabe erscheinen dort, wenn sämtliche damaligen Aufgaben zu dieser Auswahl gehören.

Die Prüfungssimulation mischt die Aufgaben des Fachthemas, lässt gespeicherte Antworten vor der Abgabe ändern und zeigt Lösungen erst am Ende. Nach „Antwort speichern“ folgt sofort die nächste Aufgabe; schlägt das Speichern im Hintergrund fehl, kehrt der Test mit der getroffenen Auswahl zur ersten nicht gespeicherten Aufgabe zurück. Alle richtigen Antworten müssen ausgewählt sein, ohne zusätzliche falsche Antworten; es gibt keine Teilpunkte. Unbeantwortete Aufgaben zählen im Ergebnis als falsch, beeinflussen aber nicht das Lernprofil. Das optionale Zeitlimit bleibt beim Neuladen erhalten; bei Ablauf wird die Runde ausgewertet, sobald die Testansicht geöffnet ist. Ergebnisse sind Lernhilfen und keine offizielle Prüfungsbewertung.

Aufgaben, laufende Runden, Antworten, persönliche Merksätze und Erinnerungen liegen im versionierten Arbeitsraum auf dem Server und sind im JSON-/ZIP-Backup enthalten. Alte Sicherungen erhalten beim validierten Einlesen leere Testfelder. Jede Runde speichert ihre damaligen Aufgaben, damit spätere Bearbeitungen die Auswertung nicht verändern. Vollständig (mit Rückmeldungen, Erklärung und Quelle) bleiben die letzten 5 abgeschlossenen Runden je Fachthema; ältere abgeschlossene Runden werden beim nächsten Speichern auf IDs, Lernbereich, Stufe, richtige Antworten und die eigenen Antworten samt Merksätzen gekürzt. Fragestellung und Antworttexte entfallen nur, solange die Aufgabe mit gleichem Wortlaut und gleicher Lösung in der Sammlung steht; sonst bleiben sie in der Runde. Wird eine solche Aufgabe in der App geändert oder ersetzt, schreibt das Speichern den alten Wortlaut zurück in die Runde. Der Rückblick zeigt Wortlaut, Erklärung und Rückmeldungen der gleichnamigen Aufgabe aus der aktuellen Sammlung, solange deren Lösung unverändert ist, sonst einen Hinweis. Laufende Runden werden nie gekürzt. Höchstens 200 Runden, 1.000 Aufgaben und 100 Erinnerungen passen in das Modell. Die Größenlimits gelten auch für Sicherungen beim Import.

Erinnerungen sind in der App sichtbar. Für einen Alarm außerhalb der App kann der gespeicherte Termin als `.ics` exportiert und in einen Kalender importiert werden. Der Termin enthält einen Alarm zehn Minuten vorher; die Benachrichtigung richtet sich nach den Einstellungen des Kalenders. Die Datumseingabe nutzt die Gerätezeitzone, die Anzeige Europe/Berlin und der Export UTC.

Das Zeichen von Second Brain liegt in `public/brand/second-brain-mark.svg`: zwei Gehirnhälften, die erste als Linie, die zweite im Akzent. Navigation und Login zeigen es frei, Browser-Tab und installierte App auf weißer Kachel (`icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`). Installiert in Chrome oder Edge kann das Fenster ohne Titelleiste laufen; dazu einmal den Pfeil links neben den Fensterknöpfen anklicken.

Der Produktname lautet Second Brain. Bestehende technische Bezeichner (`newhope_*`, `NEWHOPE_*`, Session-Cookie und SQLite-Pfad) bleiben für die Kompatibilität mit gespeicherten Daten und der Serverkonfiguration erhalten.

## Übergabe und Kursimport

Für die Einrichtung bei einem weiteren Nutzer und den Ablauf vom Moodle-Link über den separaten Downloader bis zu Notizen, Lernkarten und Tests siehe [Übergabeanleitung](tools/lernpaket/UEBERGABE.md) und [Lernpaket-Verfahren](tools/lernpaket/README.md). API-Helfer und Konfigurationsvorlage liegen im Repo; die Anleitung erklärt die eigene Einrichtung und die Grenzen des Ablaufs. `test:lernpaket` benötigt zusätzlich Python ab 3.10.

## Gemeinsam Wissen pflegen

Neue Inhalte lassen sich über die Oberfläche erfassen. Für vorbereitete Inhalte oder größere Änderungen:

1. Aktuellen Bestand über „Import und Sicherung“ exportieren.
2. Notizen und Metadaten im JSON bearbeiten. Die IDs bestehender Notizen, Themen und Lernschritte beibehalten.
3. Die validierte Datei importieren und das Ersetzen bewusst bestätigen.

Das Format ist in lib/brain/model.ts beschrieben. Ein Import ersetzt den gesamten Bestand; vorher eine Sicherung aufbewahren. Änderungen an seed.ts beeinflussen ausschließlich neu angelegte Nutzer-Sammlungen.

Der Markdown-Renderer verwendet react-markdown und remark-gfm: Überschriften, Listen, Tabellen, Zitate, Code, Links und private Bilder. Tabellen werden als Tabellen angezeigt und können bei Bedarf horizontal gescrollt werden; die gespeicherten Inhalte bleiben erhalten. Bilder über „Bild einfügen“ hochladen; Bildunterschriften stehen im Markdown-Titel. Externe Bilder werden nicht automatisch abgerufen. HTML wird nicht ausgeführt.

„Diagramm einfügen“ legt eine editierbare Mermaid-Vorlage an. Unterstützt sind klassische flowchart/graph-Diagramme, sequenceDiagram und mindmap. HTML, Konfigurationsdirektiven, externe Ressourcen und Bildformen sind ausgeschlossen. Ablaufdiagramme und Mindmaps zeichnet die App selbst (`lib/brain/diagram-*.ts`, `components/brain/diagram.tsx`): schwarze Linien auf Weiß und eine Akzentfarbe. Der Akzent füllt die Stelle, an der das Lesen beginnt, und färbt Linien, die zurückführen. Die Form ergibt sich aus der Quelle: Schrittfolge, Kreislauf, Auswahl, Themenkacheln mit Zeichen oder Verzweigung. Jede Zeichnung wird für die vorhandene Breite berechnet, deshalb bleibt die Schrift auch auf dem Handy lesbar. Ein paar Sprachdiagramme erscheinen als Szene oder Satzbausteine (`diagram-scenes.ts`, erkannt an ihren Schritten). Sequenzdiagramme und Schreibweisen, die die App nicht liest, übernimmt weiterhin Mermaid; dieses Ergebnis wird mit DOMPurify bereinigt und als isoliertes SVG-Bild angezeigt. `tests/diagram-drawing.test.mjs` prüft Form, Ränder, Überlappungen und Vollständigkeit der Texte.

Ein `schaubild` stellt Wissen in derselben Bildsprache dar: ein Codeblock mit JSON nach `lib/brain/figure-schema.ts`, den die App selbst zeichnet (`lib/brain/figure-*.ts`). `form` wählt die Darstellung, etwa `vergleich`, `stufen`, `schichten`, `raster`, `zeitachse`, `diagramm` oder das frei gezeichnete `bild`; `titel` steht darüber, `text` erklärt darunter die Kernaussage. In allen Beschriftungen trennt `Begriff | Erklärung` zwei Textebenen, ein vorangestelltes `* ` setzt den Akzent. Alle Formen mit Beispielen beschreibt [agents/grafik-agent.md](agents/grafik-agent.md); `tests/figure-drawing.test.mjs` prüft sie bei fünf Breiten.

Zeichnungen bewegen sich: Jede Marke kennt ihren Platz in der Lesereihenfolge (`part` in `diagram-marks.ts`). Daraus entstehen der Aufbau beim ersten Ansehen (`buildPlan` in `drawing-motion.ts`) und der Gang „Schritt für Schritt“, bei dem der Akzent mitwandert und ein Punkt die Pfeile entlangläuft. Die Form `wandel` zeigt dasselbe Bild in mehreren Zuständen; Regler oder Knöpfe führen von einem zum nächsten, `tweenDrawing` rechnet die Zwischenbilder. Bei reduzierter Bewegung steht alles sofort. `npm run test:motion` prüft das im Browser.

Interaktive Lernformen stehen wie Diagramme als Codeblock im Markdown: `kette`, `entscheidung`, `zuordnen`, `satzbau`, `simulation`, `zeitstrahl` oder `lektion`, der Inhalt ist JSON nach `lib/brain/content-blocks.ts`. Eine `kette`, deren Stationen mit `thema` auf Unterthemen verweisen, macht das Gebiet ihrer Notiz zur Prozesskette. Ohne Kette zeigt ein Gebiet mit `zeitstrahl`-Blöcken alle Blöcke seiner Notizen als einen Zeitstrahl: Jede Notiz bringt ihre Regionen mit, `reihenfolge` und `verbindungen` stehen am besten in der Einstiegsnotiz. Fehlerhafte Blöcke zeigen den Fehler und den Quelltext.

Beginnt eine Notiz mit einem Bild, ist es ihr Titelbild: Ein Porträt steht im Eintrag neben dem Titel, ein Bild im Querformat läuft darüber über die ganze Breite; in Listen und Galerien dient es als Kachel. Ein Ereignis im Zeitstrahl verweist mit `notiz` auf seine Notiz; daraus ergibt sich die Lesereihenfolge eines Ordners (maßgeblich ist das wichtigste Ereignis einer Notiz, bei gleichem Rang das früheste). Ein Ordner direkt unter dem Gebiet, in dem mindestens drei Notizen so verknüpft sind, erscheint neben dem Zeitstrahl als Galerie.

Die Diagrammvorlage verläuft von oben nach unten, damit sie auch mobil lesbar bleibt. Drei Einstiegsnotizen neuer Sammlungen erklären Verstehen, Verbindungen und Lernplanung zusätzlich mit SVG-Diagrammen. `test:comparisons` prüft Tabellen auf Desktop und bei 320/390 Pixel Breite, lange Wörter, Links, Vorschau, Lernkarten und die Diagramme; lokale Ausgangsdaten werden anschließend wiederhergestellt.

Abbildungen und Diagramme öffnen in Originalgröße. Auf dem Handy nutzt die Ansicht im Hoch- und Querformat den ganzen Bildschirm. Zwei Finger oder die Zoomtasten vergrößern die Grafik; durch Ziehen lassen sich alle Bildränder erreichen. „Einpassen“ zeigt die Übersicht, „Originalgröße anzeigen“ stellt die ursprüngliche Größe wieder her. Beim Drehen bleibt der gewählte Maßstab erhalten; eine eingepasste Grafik wird erneut eingepasst. `test:zoom` prüft echte Touch-Gesten, Bildränder, Originalgröße, Drehung und die Rückkehr zur Vorschau. `test:mobile` prüft zusätzlich Abbildungen, Editor und Navigation von 320 bis 1440 Pixeln; mit `BRAIN_TEST_ENGINE=webkit` läuft diese Prüfung in WebKit.

## Denktraining und Fortschritt

Eine Denkrunde ist die letzte Station der Tagesrunde; in „Heute“ startet unter „Denktraining“ jederzeit eine weitere, gemischt oder nur Muster, Logik, Mathe oder Sozial, mit sechs Aufgaben (Schwerpunkt „Sozial“: vier). Die Aufgaben werden aus einem Startwert erzeugt (`lib/brain/thinking-*.ts`), eine neu geladene Runde zeigt also dieselbe Aufgabe. Ob ein Schluss zwingend folgt, prüft der Code über alle möglichen Welten beziehungsweise die Wahrheitstafel; bei Reihenfolgen, Ausreißern, „Wer lügt?“ und Zahlenschlössern ist die Lösung immer eindeutig (`thinking-riddles.ts` probiert alle Möglichkeiten durch). Eine neue Disziplin beginnt eine Stufe unter dem Schnitt ihres Bereichs. Nur die Situationsaufgaben sind von Hand geschrieben (`thinking-social.ts`).

Jede Disziplin hat eine Stufe von 1 bis 10. In den ersten fünf Aufgaben einer Disziplin hebt jede saubere Antwort die Stufe um eins (Einstufung), danach braucht es zwei saubere Antworten in Folge; eine falsche Antwort senkt sie um eins. Antworten mit Hinweis zählen als gelöst, heben die Stufe aber nicht. Mit Zeitlimit zählt eine abgelaufene Aufgabe als falsch.

Gespeichert wird nur `thinking` im Arbeitsraum: Stufen, Tageswerte, die letzten 300 Ergebnisse, entdeckte Werkzeuge und die offene Runde. Serie, Bereichsstufen und Meilensteine (`lib/brain/progress.ts`) werden daraus und aus Tagespaketen und Karten berechnet. Ein Lerntag ist ein abgeschlossenes Tagespaket, eine fertige Lektion, eine abgeschlossene Sprachrunde oder eine abgeschlossene Denkrunde; bis zu zwei einzelne Ruhetage pro Woche unterbrechen die Serie nicht, zwei Tage in Folge schon.

„Alphabet mit Stellen“ im Denktraining übt, zu jedem Buchstaben sofort seine Stelle zu wissen und umgekehrt (`lib/brain/alphabet.ts`). Eine Runde hat zehn Fragen je Richtung und dauert etwa eine Minute. Zuerst kommen die festen Punkte E 5, J 10, O 15, T 20 und Y 25, dann ihre Nachbarn, dann der Rest. Es zählt nur die erste Antwort einer Runde und nur bis drei Sekunden als gewusst; „sitzt“ verlangt beide Richtungen und einen zweiten Tag. Gespeichert wird einmal am Ende oder beim Verlassen unter `alphabet` im Arbeitsraum. `npm run test:alphabet` spielt Runden per Touch und Tastatur.

## Elektroniklabor

Die Adresse `#elektronik` führt zur Übersicht, `#elektronik=<id>` zu einer Mission, `labor` zum freien Labor, `labor-<id>` zu einer gespeicherten Schaltung, `teil-<art>` zu einem Bauteil und `rechnen` zu fünf Aufgaben.

- `circuit.ts` beschreibt Bauteile, Leitungen und Netze, `circuit-editing.ts` jede Änderung am Brett, `circuit-simulation.ts` rechnet Spannungen und Ströme (Knotenanalyse, Newton-Schritte für Dioden, LEDs und Transistoren, 4 ms je Zeitschritt für Kondensator und Spule). Was leuchtet, sich dreht oder durchbrennt, kommt aus dieser Rechnung. Wechselstrom läuft mit 0,5 Hz, damit man ihn sehen kann.
- Eine Mission (`electronics-missions.ts`) hat Startschaltung, Musterlösung, Ziele, Hinweise und eine Frage. Ziele prüfen das Verhalten der Schaltung, nicht ihren Aufbau: Jeder richtige Weg zählt. Die erste Antwort einer Frage ist die richtige, gemischt wird beim Anzeigen. Kommt eine Mission dazu, muss der letzte Meilenstein „Schaltungen“ in `progress.ts` mitwachsen; ein Test achtet darauf.
- In der Ansicht „Bauteile“ zeichnet `components/brain/circuit-solid` echte 3D-Modelle (three.js, wird erst im Labor geladen): `models.ts` formt jedes Bauteil in der Bildsprache des Zeichens (eine gleich starke schwarze Linie, die Kabel und Gehäuse verbindet, weißes Email darin, Orange nur dort, wo man anfasst oder Energie sitzt; Farbringe und LED-Farben bleiben echt), `studio.ts` hält Licht, Kamera und Materialien, `stage.ts` setzt eine Schaltung zusammen. Die Kamera ist leicht geneigt und das Bild um denselben Anteil gestreckt, deshalb liegt das Raster genau unter der SVG-Ebene, die Bedienung, Namen und Schaltplan trägt. Eine einzige Grafikfläche fotografiert alle Bilder. Ohne schnelle Grafik erscheinen die flachen Zeichnungen aus `circuit-part.tsx`.
- Der Stand liegt unter `electronics` im Arbeitsraum: Sterne je Mission, bis zu 24 eigene Schaltungen, Stärke je Rechenart und die gewählte Darstellung.

`tests/electronics.test.mjs` spielt alle Musterlösungen durch und prüft Rechengesetze, Bauteilschaltungen und Aufgaben. `npm run test:electronics` baut im Browser mit Maus, Finger und Tastatur.

## Lernen mit Karten

Unter „Karten verwalten“ eigene Fragen und Antworten erstellen, oder im Notizleser „Lernkarte erstellen“ wählen. Eine Lernrunde zeigt fällige Karten. Erst nach dem Aufdecken erscheinen die Bewertungen. „Noch üben“ plant zehn Minuten später; „Gewusst“ steigert den Abstand auf 1, 3, 7, 14 und höchstens 30 Tage. Eine neue Runde wird vor der Anzeige gespeichert. Jede Bewertung speichert Kartenfortschritt und nächste Position atomar. Die nächste Karte erscheint sofort; Bewertungen werden in Reihenfolge im Hintergrund gespeichert, höchstens fünf bleiben gleichzeitig unbestätigt. Ein Speicherfehler führt zur ersten nicht gespeicherten Karte zurück, mit aufgedeckter Antwort und eigenem Text, damit sie erneut bewertet werden kann. „Beenden“ pausiert die Runde für den späteren Wiedereinstieg. Ältere Sammlungen ohne Lernkarten bleiben kompatibel. Termine werden in UTC gespeichert und für Europe/Berlin angezeigt.

Eine Sprachkarte trägt die deutsche Bedeutung als Frage und in der Antwort einen Codeblock `vokabel` mit JSON nach `lib/brain/vocabulary.ts`: `sprache`, `satz`, `woerter` als Paare aus Wort und Bedeutung, optional `hinweis`. Der Editor füllt den Block über „Kartenart“. Die Übungsart richtet sich nach dem Wiederholungsabstand und lässt sich unter „Mehr zur Karte“ wechseln; fehlt eine passende Stimme, ersetzt „Verstehen“ das Hören.

Karten lassen sich nach Lernsammlung, Fachthema, Suche und Priorität filtern. Die drei Stufen heißen „Kernwissen“ (muss sicher sitzen), „Vertiefung“ (Zusammenhänge und Anwendung) und „Ergänzung“ (weitere Details). Nicht eingestufte Karten bleiben separat sichtbar. Jede Karte zeigt ihre Quellnotiz und die zugehörigen Sammlungen; die Quelle lässt sich auch während einer Lernrunde öffnen. Die Runde verwendet ausschließlich fällige Karten des gewählten Ausschnitts.

Fachbegriffe in Frage und Antwort sind gepunktet unterstrichen. Ein Klick öffnet eine Begriffskarte mit der passenden Abbildung der Notiz (hochgeladene Grafik, Diagramm oder Vergleichsgrafik; weitere Abbildungen lassen sich durchblättern), der Kurzbeschreibung, verwandten Einträgen und „Ganzen Lerninhalt öffnen“. Die Begriffe stammen aus den Notiztiteln: der Teil vor dem Doppelpunkt („Product Vision Board: …“), aufgezählte Begriffe („Velocity und Burndown“), Abkürzungen in Klammern sowie Kurzformen wie „Vision Board“ oder „Impact Map“. Allgemeine Wörter und Begriffe mehrerer Notizen bleiben unverlinkt; jeder Begriff wird pro Kartenseite einmal verlinkt. Vor dem Aufdecken bleibt der Begriff der eigenen Quellnotiz unverlinkt, damit die Vorschau die Antwort nicht vorwegnimmt.

Weitere Begriffe einer Notiz stehen im Notizeditor unter „Details & Verbindungen“ › „Begriffe für Verweise“ (Feld `terms`, höchstens 20): Abkürzungen, Synonyme oder Konzepte, die ein Abschnitt erklärt, etwa „OKR“ oder „Swarming“. Ein so gewählter Begriff hat Vorrang vor einem gleichlautenden Titelteil einer anderen Notiz; wählen zwei Notizen denselben Begriff, bleibt er unverlinkt. Nennt eine Abschnittsüberschrift den Begriff – auch ausgeschrieben, „Objectives and Key Results“ für „OKR“ –, zeigt die Begriffskarte diesen Abschnitt mit seiner Abbildung statt der Kurzbeschreibung der ganzen Notiz. Begriffe, die in einem anderen Fachgebiet etwas anderes bedeuten („Regression“, „Paradigma“), gehören nicht in die Liste.

Für unveränderte Karten des bestehenden Projektmanagement-Bestands sind fachlich geprüfte Stufen als Vorschlag hinterlegt. Sie lassen sich in der Sammlungsansicht gesammelt oder im Karteneditor einzeln übernehmen. Reine Textänderungen übernehmen einen Vorschlag nicht automatisch. Die Priorität beschreibt die Bedeutung des Inhalts unabhängig von Wiederholungsterminen und Lernfortschritt; diese bleiben beim Umgruppieren und Einstufen erhalten. Gespeicherte Sammlungen und Prioritäten werden serverseitig mit Revision geführt und in JSON-/ZIP-Sicherungen mitgenommen. Ältere Sicherungen erhalten beim Einlesen eine leere Sammlungsliste; fehlende Prioritäten bleiben unterstützt.

## Abbildungen sichern

ZIP-Sicherungen enthalten die Wissensdaten sowie hochgeladene Bilder. Beim Import werden die Bilder dem angemeldeten Nutzer neu zugeordnet und ihre Referenzen angepasst. JSON enthält nur Referenzen auf Bilder derselben Umgebung. Fehlende Abbildungen verhindern einen unvollständigen Import oder ZIP-Export. Die Bildsicherung unterstützt bis zu 200 Bilder und insgesamt 64 MB. Bilder bleiben beim Entfernen einer Notiz erhalten, damit andere Verknüpfungen und vorhandene JSON-Sicherungen funktionieren.

## Grenzen

- Die Textdaten der gesamten Sammlung dürfen in UTF-8 bis zu 12 MB belegen. Für Notizen, Testfragen, Skripte, Testläufe und die übrigen Daten einschließlich Karten und Fortschritt gelten jeweils bis zu 4 MB. Die Sammlung fasst bis zu 1.000 Notizen, 100 Themen, 100 Lernpfade und 3.000 Lernkarten mit maximal 80.000 Zeichen je Notiz. Bilder zählen separat.
- Bilder: höchstens 8 MB und 24 Megapixel. Der Server prüft Format und Abmessungen, der Browser decodiert Uploads und importierte Bilder vor dem Speichern.
- Kein Offline-Modus, keine allgemeinen Dateianhänge und keine automatische externe Recherche.
- Änderungen werden ausdrücklich gespeichert. Bei Verbindungsfehlern bleiben offene Formulare erhalten; beim Verlassen mit ungespeicherten Änderungen erfolgt eine Warnung.
- Die Sammlung bleibt privat; weitere Nutzer erhalten separate Sammlungen, falls der Zugang später erweitert wird.
- Die Verknüpfungskarte zeigt bis zu 40 Notizen; Themenfilter grenzen größere Bestände ein.
- Browser-WebMCP wird nur bei vorhandener Unterstützung registriert: Wissen suchen oder einen ungespeicherten Notizentwurf öffnen. Es ist keine eigene KI-Chatfunktion. Die native WebMCP-Integration benötigt einen unterstützten Browser und konnte in der lokalen Chrome-Umgebung nicht nativ geprüft werden.

## Veröffentlichung

Ein Push auf `main` baut die App mit GitHub Actions (`.github/workflows/main_second-brain.yml`) und deployt sie auf die Azure Web App `second-brain` (Linux, Node 22). Der Workflow prüft vorab, dass die benötigten App-Einstellungen vorhanden sind, und testet danach Anmeldeseite und API.

Die Azure-Anmeldung verwendet OIDC mit den GitHub-Secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` und `AZURE_SUBSCRIPTION_ID`. Die Deployment-Identität erhält die Rolle `Website Contributor` ausschließlich für die Web App in `rg-toolhub-dev-we`. Ihre föderierte Identität vertraut nur dem Branch `main` dieses Repositorys; beim Anlegen oder Umziehen eines Repositorys muss das tatsächliche OIDC-Subject aus den GitHub-Einstellungen übernommen werden, einschließlich unveränderlicher Besitzer- und Repository-IDs, falls aktiviert. Ein Client-Kennwort wird nicht benötigt.

Benötigte App-Einstellungen der Web App:

| Einstellung | Zweck |
| --- | --- |
| `AZURE_SQL_SERVER`, `AZURE_SQL_DATABASE`, `AZURE_SQL_USERNAME`, `AZURE_SQL_PASSWORD` | Datenbankzugang (optional `AZURE_SQL_PORT`, `AZURE_SQL_ENCRYPT`, `AZURE_SQL_TRUST_SERVER_CERTIFICATE`, `AZURE_SQL_CONNECTION_TIMEOUT`) |
| `SESSION_SECRET` | Mindestens 32 zufällige Zeichen zum Signieren der Sessions |
| `NEWHOPE_SETUP_TOKEN` | Einmaliger Einrichtungscode für das erste Konto; wird aus dem GitHub-Secret gleichen Namens gesetzt |

Beim ersten Aufruf zeigt `/login` die Kontoeinrichtung. Sie verlangt den Einrichtungscode und ist gesperrt, sobald ein Konto existiert. Danach die ZIP-Sicherung über „Import und Sicherung“ einspielen.
