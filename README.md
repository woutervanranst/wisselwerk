# Wisselwerk

Een logicapuzzel voor wiskunde (5e leerjaar tot de eerste graad secundair) voor [Schoolwijs](https://www.schoolwijs.be).
Leg sporen op een bord van 7 op 7 vakjes zodat elke gekleurde trein op het juiste moment in het juiste station aankomt:
wissels plannen, vakjes tellen zodat treinen tegelijk samenkomen, kleuren mengen, verfstations en splitsers gebruiken.

24 eigen puzzels in drie niveaus van 8 (start, gevorderd, expert). Elke nieuwe regel begint met een korte uitleg en een voorbeeld.
Lukt een puzzel niet, dan komt er na een mislukte rit een tip en na twee een oplossing; die puzzel komt later in de reeks terug.

## Spelen
Open `index.html` in een browser. Er is niets te installeren: het is gewone HTML, CSS en JavaScript.

Bediening: sleep over de vakjes om spoor te leggen, dubbeltik om een wissel om te zetten.
Met het toetsenbord: pijltjes = vakje kiezen, Shift + pijltjes = spoor leggen, spatie = wissel, Delete = wissen, Ctrl+Z = terug, Enter = starten.

## Naar Schoolwijs
Bij elke push maakt de GitHub Action `.github/workflows/schoolwijs.yml` de zip voor Schoolwijs (en rekent eerst alle puzzels na).
Open "Actions", kies de laatste run en download **wisselwerk** onder "Artifacts". Laad die zip op bij "Mijn apps" in Schoolwijs.

## Testen
```
node tests/levels.test.js
```
rekent elke puzzel en elk voorbeeld met de oplossing na, en controleert de spelregels (mengen, wissels, botsingen).

## Inspiratie
Wisselwerk is geïnspireerd op het spel **Trainyard** van Matt Rix. Het is geen kopie: de puzzels, tekeningen, geluiden en code zijn nieuw gemaakt.
Voor de precieze spelregels (volgorde van een tik, botsen, mengen, snelheid) is
[OpenTrainyard](https://github.com/micoloth/OpenTrainyard) gebruikt als naslag (CC0-1.0).

## Licentie
MIT, zie [LICENSE](LICENSE).
