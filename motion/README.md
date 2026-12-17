# Kuble Motion Core

Mit Motion Core animierst du Titel, Formen und einfache 3D-Objekte. Der Editor läuft als einzelne HTML-Datei auf deinem Rechner. Du brauchst für die Vorschau und den Export im Browser weder ein Konto noch einen Server.

[Editor herunterladen](https://github.com/Kuble-Lab/kve/releases/download/motion-core-v0.1.0/Kuble-Motion-Core-0.1.0.html) · [Komplettes Paket mit Quellcode und Beispiel](https://github.com/Kuble-Lab/kve/releases/download/motion-core-v0.1.0/Kuble-Motion-Core-0.1.0.zip) · [Prüfsummen](https://github.com/Kuble-Lab/kve/releases/download/motion-core-v0.1.0/SHA256SUMS.txt)

## Dein erstes Intro

1. Öffne die heruntergeladene HTML-Datei in einer aktuellen Desktop-Version von Chrome. Im entpackten ZIP heisst sie **Kuble Motion.html**.
2. Wähle links die Ebene **Hallo Kuble**. Schreib rechts ins grosse Feld **Text** deinen Titel. Die Vorschau aktualisiert sich beim Tippen.
3. Wähle den **Knoten**. Ändere die Farbe unter **Material** oder wechsle unter **Geometrie** zum Ring. Ziehe das Objekt in der Vorschau an die gewünschte Stelle.
4. Spiele das Intro mit der Leertaste ab. Mit den Pfeiltasten links und rechts gehst du jeweils ein Bild weiter oder zurück.
5. Klicke auf **Speichern**. Die Datei mit der Endung `.kme.json` kannst du später über **Öffnen** weiterbearbeiten.
6. **MP4 exportieren** lädt einen stummen Film herunter. Ziehe ihn wie einen anderen Clip in den Kuble Video Editor. Das funktioniert auch mit der Vorschau 0.1.4 für Apple Silicon.

Für den direkten MP4-Export muss dein Browser H.264 über WebCodecs unterstützen. Wenn die Option auf deinem Gerät fehlt, kannst du das Projekt lokal mit der Kommandozeile rendern. Der Editor speichert keine automatische Kopie. Sichere deine Änderungen vor dem Schliessen.

## Bewegung mit Keyframes

Wähle eine Ebene und klicke auf die Zeitleiste, etwa bei 0,5 Sekunden. Klicke unter **Position und Grösse** auf **Keyframe**. Gehe zu 2,5 Sekunden und verschiebe die Ebene im Bild. Motion setzt für die veränderten Koordinaten einen weiteren Keyframe. Spiele das Video ab, um den Weg zwischen den beiden Punkten zu sehen. Mit **Rückgängig** kannst du einen Schritt zurückgehen.

## Projektdateien und Grenzen

Motion Core ist der offene Teil von Kuble Motion. Der Quellcode in diesem Ordner steht unter der [MIT-Lizenz](LICENSE). Das Paket funktioniert unabhängig von weiteren Kuble-Diensten.

| Bereich | In Core enthalten |
| --- | --- |
| Bühne | 1920 × 1080, 1080 × 1920 oder 1080 × 1080, 30 oder 60 Bilder pro Sekunde |
| Ebenen | Text, Rechteck, Ellipse, 3D-Knoten, Ring, Kugel und Würfel |
| Bewegung | Übergänge, Wort- und Buchstabenanimation, Welle, Rotation und Keyframes |
| Dateien | Bearbeitbare Szenen, lokales MP4 ohne Ton, PNG-Einzelbild per Kommandozeile |

Eine Szene hat das Format `kuble.motion/v1`. Die Datei [hello.kme.json](examples/hello.kme.json) zeigt den Aufbau. Die Bühne legt Seitenverhältnis, Hintergrund und Länge fest. Ebenen stehen von hinten nach vorne. Position und Grösse sind Prozentangaben der Bühne, Zeiten sind Sekunden. Keyframes beziehen sich auf den Anfang ihrer Ebene. Die Schrift richtet sich nach den verfügbaren Systemschriften. Andere Renderer können Schrift und Beleuchtung anders darstellen.

Öffne im Lernpaket die Datei `Szene/Hallo-Kuble.kme.json`. Ein kompletter Workflow mit der Endung `.ocd-workflow.json` oder `.ocd-workflow.zip` gehört in die Ansicht **Nodes** im [Kuble Creative Director](https://cd.kuble.ai/#w=). Dort kannst du eine Core-Szene im **Video-Composer** unter **Kuble Motion → Importieren** öffnen. Sichere vorher deine bisherige Szene, da der Import die Ebenen ersetzt.

Die erweiterte Version unterstützt zusätzlich 4K, externe Medien mit Ton, GLB-Modelle, Partikel, erweiterte Kamerafunktionen und verteiltes Rendering. Diese Funktionen und die Serverdienste sind separat. Core weist Projekte mit solchen Anforderungen zurück. Für einen Austausch erstelle eine Kopie mit unterstützten Ebenen und HD-Auflösung. Die Szene darf bis zu 1 MB, 60 Ebenen, 32 Keyframes pro Ebene und 180 Sekunden umfassen.

## Lokal bauen und testen

Für die Arbeit am Quellcode genügt Node.js ab 22.12. Es gibt keine npm-Abhängigkeiten. Führe die Befehle aus diesem Ordner aus.

```sh
node scripts/build.js
node --test test/project.test.js
node scripts/release.js
```

Der erste Aufruf erzeugt die eigenständige HTML-Datei. Der letzte baut die beiden Downloads samt SHA-256-Prüfsummen in `dist/` aus einer festgelegten Dateiliste. Das Paket wird über GitHub verteilt. Der npm-Eintrag `private` schützt vor einem versehentlichen zusätzlichen Upload in die npm-Registry.

## Kommandozeile

Der lokale Export nutzt Chrome oder Chromium und FFmpeg mit libx264. Die Programme werden separat installiert. Setze bei Bedarf `KME_BROWSER`, `FFMPEG_PATH` und `FFPROBE_PATH` auf die absoluten Programmpfade. Für den Integrationstest wird auch FFprobe benötigt.

```sh
node scripts/kuble-motion.js init intro.kme.json
node scripts/kuble-motion.js inspect intro.kme.json
node scripts/kuble-motion.js frame intro.kme.json --frame 45 -o vorschau.png
node scripts/kuble-motion.js render intro.kme.json -o intro.mp4
node test/render.js
```

Bildnummern beginnen bei null. Der Export überschreibt keine vorhandene Zieldatei. Der Browser läuft in einem temporären Profil. Die Kommunikation mit dem lokalen Prozess erfolgt über Pipes.

## Optionale Einbindung in KVE

Für **Media → Kuble Motion** brauchst du eine KVE-Version mit der [Motion-Anbindung](https://github.com/Kuble-Lab/kve/pull/8). Der öffentliche KVE-Installer 0.1.4 enthält diese Anbindung noch nicht.

Falls dein KVE diese Funktion bereits unterstützt, entpacke das Paket und lege den Inhalt des Ordners `Kuble-Motion-Core-0.1.0` unter `~/.kuble-motion/` ab. Unter Windows liegt der Ordner direkt im Benutzerverzeichnis. Dort müssen `Kuble Motion.html`, `scripts/`, `examples/` und `src/` nebeneinander liegen. Verwende dafür nur vertrauenswürdige Pakete. Falls der Ordner schon existiert, lass die bestehende Installation unberührt oder sichere sie zuerst separat.

Öffne ein lokales KVE-Projekt und wähle **Media → Kuble Motion**. Mit **Render and add to Media** übernimmst du den fertigen Clip in die Mediathek. Die bearbeitbare Szene sicherst du separat mit **Speichern**.
