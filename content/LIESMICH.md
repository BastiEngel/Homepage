# Inhalte ändern

Alle Texte, Bilder und Zeichnungen der Website liegen in diesem Ordner. Nach dem Speichern aktualisiert sich die Vorschau im Browser (`npm run dev`).

## Wo liegt was?

| Ich möchte … | Datei |
| --- | --- |
| Text auf dem Band, Farben, E-Mail, Links ändern | `site.yml` |
| ein Projekt ändern | `projects/<projekt>/text.md` |
| Bilder und Videos eines Projekts ändern | `projects/<projekt>/images/` |
| die Linie auf einer Projektseite ändern | `projects/<projekt>/path.svg` |
| das Symbol auf dem Schlüsselanhänger ändern | `projects/<projekt>/emoji.svg` |
| eine Kiste im Archiv ohne Projektseite ändern (`name`, `subtitle` mit Jahr, `short`, `description`, `place` (Globus) und `category` für das Etikett, `page` mit der Adresse einer Projektseite, `tile`, Piktogramm als `emoji.svg`) | `boxes/<projekt>/text.md` |
| die Kachel „Archive“ auf der Startseite ändern | `archive/` |
| die Kachel „About Me“ und die Seite dahinter ändern (`headline`, `fields`, `looking-for`, `lists` im Kopf, darunter der Text) | `about/text.md` |
| Logo oder Fotos der Schlüssel ändern | `../static/images/` |
| Impressum oder Datenschutz ändern | `../src/routes/imprint/+page.svelte`, `../src/routes/privacy/+page.svelte` |

Bilder kannst du in voller Größe ablegen. Die Website erstellt daraus automatisch kleine Versionen. Videos werden unverändert übernommen, sie sollten vorher komprimiert sein (möglichst unter 10 MB).

Das Bild `archive/images/tile.webp` wird bei jeder Veröffentlichung automatisch neu aus dem Archiv aufgenommen.

## Neues Projekt

1. Den Ordner `projects/_vorlage` kopieren und umbenennen, z. B. in `06-mein-projekt`. Die Zahl bestimmt die Reihenfolge auf der Startseite, der Rest wird zur Adresse: `/projects/mein-projekt`.
2. Bilder in den Ordner `images` legen.
3. `text.md` ausfüllen.

Startseite, Menü, Schlüsselbund und Archiv übernehmen das Projekt von selbst. Ordner, deren Name mit `_` beginnt, werden übersprungen. So lassen sich auch Entwürfe verstecken.

## Aufbau von text.md

Oben steht zwischen zwei Zeilen `---` der Kopf mit den Angaben, darunter der Inhalt der Seite.

### Angaben im Kopf

Pflicht sind `name` und `tile`. Alles andere kann fehlen.

| Angabe | Bedeutung |
| --- | --- |
| `name` | Projektname |
| `description` | Satz unter dem Projektnamen |
| `short` | kurzer Untertitel |
| `subtitle` | Art der Arbeit, Semester, Themen, Betreuung (mehrere Zeilen). Das Archiv liest daraus das Jahr |
| `credits` | Förderung und Partner am Ende der Seite (mehrere Zeilen) |
| `cover` | großes Bild oder Video am Anfang der Projektseite (sonst `tile`) |
| `tile` | Vorschaubild für Startseite und Archiv |
| `link` | Adresse einer externen Projektseite |
| `only-link: true` | die Seite zeigt nur `cover` und einen Knopf zu `link` |
| `emoji` | Emoji für den Schlüsselanhänger, falls es keine `emoji.svg` gibt |
| `path` | Einstellungen für die Linie, siehe unten |
| `keytag: false` | kein Schlüssel, keine Kachel und kein Menüpunkt, die Seite ist nur über das Archiv erreichbar |
| `grass: true` | lässt am Seitenende Gras wachsen |

Mehrzeilige Angaben beginnen mit `|`, die Zeilen darunter sind um zwei Leerzeichen eingerückt (siehe Vorlage). Enthält eine einzeilige Angabe einen Doppelpunkt, gehört sie in Anführungszeichen.

### Inhalt

Eine Zeile `---` mit je einer leeren Zeile davor und danach trennt zwei Abschnitte. In einem Abschnitt gilt:

- `## ÜBERSCHRIFT` in einer eigenen Zeile. Der Text darunter erscheint so, wie er in der Datei steht, auch mit seinen Zeilenumbrüchen.
- Bild oder Video: `![](images/bild.jpg)`. In die eckigen Klammern kann eine Bildbeschreibung für Screenreader.
- Ein Bild erscheint in voller Breite, mehrere Bilder werden zur Galerie.
- Text vor dem Bild steht darüber, Text danach darunter. Bei einer Galerie steht der Text immer darüber.

Diese Zeilen am Anfang eines Abschnitts ändern die Darstellung:

| Zeile | Wirkung |
| --- | --- |
| `layout: image-left` | ein Bild links, Text rechts |
| `layout: portrait-pair` | zwei Hochformate nebeneinander, ohne Text |
| `layout: landscape-pair` | zwei Querformate nebeneinander, ohne Text |
| `layout: gallery` | Galerie, auch bei nur einem Bild |
| `layout: end-gallery` | Galerie am Ende der Seite, ohne Text |
| `layout: floating` | große Animation oder Zeichnung hinter dem Inhalt, ohne Text |
| `size: large` | große Galerie |
| `aspect: 2/1` | anderes Bildformat, `aspect: original` zeigt das ganze Bild |
| `focus: bottom` | welcher Teil beim Beschneiden sichtbar bleibt (`top`, `left`, `30% 50%` …) |
| `fit: contain` | Bild ganz zeigen statt beschneiden |
| `zoom: yes` | Bild lässt sich per Klick vergrößern |
| `space: more` | mehr Abstand nach oben, `space: less` weniger |

## Linie auf der Projektseite

`path.svg` ist ein Export aus Illustrator. Ohne die Datei hat die Seite keine Linie. Ihre Farbe ist die des Schlüssels aus `../src/lib/keytags/colors.ts`, ohne Eintrag dort ist sie aus klarem Glas. Im Kopf von `text.md` lässt sie sich anpassen:

```yaml
path:
  top: -200        # nach oben (minus) oder unten verschieben
  scale: 1.1       # Größe
  scale-x: 1       # nur Breite
  scale-y: 1       # nur Höhe
  speed: 1.05      # wie schnell sie beim Scrollen gezeichnet wird
  follow: true     # Spitze bleibt beim Scrollen immer im Fenster
  wave: true       # leichtes Wackeln
  style: mycelium  # Darstellung mit Ästen wie bei Myzelfusion
```

## Wenn etwas nicht klappt

Fehlt ein Bild oder ist eine Angabe falsch geschrieben, zeigt der Browser eine Meldung mit der betroffenen Datei.
