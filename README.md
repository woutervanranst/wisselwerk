# Wisselwerk

Een logicapuzzel voor wiskunde (5e leerjaar tot de eerste graad secundair) voor [Schoolwijs](https://www.schoolwijs.be).
Leg sporen op een bord van 7 op 7 vakjes zodat elke gekleurde trein op het juiste moment in het juiste station aankomt:
wissels plannen, vakjes tellen zodat treinen tegelijk samenkomen, kleuren mengen, verfstations en splitsers gebruiken.

99 eigen puzzels in 14 reeksen, van "Eerste sporen" tot "Meesterproef" (`levels.js`). In Schoolwijs kiest de leerkracht de reeks
waarmee de leerling begint. Elke nieuwe regel begint met een korte uitleg en een voorbeeld. Lukt een puzzel niet, dan komt er na
een mislukte rit een tip en na twee een oplossing; die puzzel komt later in de reeks terug.

## Spelen
Open `index.html` in een browser (of `python3 main.py`). Er is niets te installeren: het is gewone HTML, CSS en JavaScript.

Bediening: sleep over de vakjes om spoor te leggen, dubbeltik om een wissel om te zetten.
Met het toetsenbord: pijltjes = vakje kiezen, Shift + pijltjes = spoor leggen, spatie = wissel, Delete = wissen, Ctrl+Z = terug, Enter = starten.

## Naar Schoolwijs
Bij elke push maakt de GitHub Action `.github/workflows/schoolwijs.yml` de zip voor Schoolwijs, nadat `build.py` alle puzzels en
het manifest heeft nagekeken. Open "Actions", kies de laatste run en download **wisselwerk** onder "Artifacts".
Laad die zip op bij "Mijn apps" → "Nieuwe app" (niet uitpakken) en klik op "Upload en controleer".

Zelf bouwen kan ook: `python3 build.py` maakt dezelfde zip in `dist/wisselwerk.zip`.

## Wat de app beloont (mijlpalen)
- Eerste puzzel zelf opgelost
- Een wisselpuzzel zelf opgelost
- Een puzzel met samenvoegen of kleuren mengen zelf opgelost
- Een puzzel met een verfstation of splitser zelf opgelost
- Een hele reeks opgelost zonder de oplossing te bekijken

## Testen
- `node tests/levels.test.js` rekent elke puzzel en elk voorbeeld met de oplossing na, en controleert de spelregels (mengen, wissels, botsingen).
- `python3 main.py --self-test-all shots/alles.json` speelt ELKE puzzel zoals een leerling in een onzichtbare Chrome: spoor slepen,
  wissels dubbeltikken, starten.
- `python3 main.py --screenshot shots/nu.png --level <id> --at <tik>` maakt een schermafdruk van één puzzel tijdens de rit.

## Inspiratie
Wisselwerk is geïnspireerd op het spel **Trainyard** van Matt Rix. Het is geen kopie: de puzzels, tekeningen, geluiden en code zijn nieuw gemaakt.
De reeks volgt wel de opbouw van het origineel: voor elke gewone puzzel daarvan is een eigen bord ontworpen dat hetzelfde idee oefent,
ongeveer even moeilijk (moeilijkheid volgens de openbare lijst op [trainyard.ca](https://trainyard.ca/solutions)). Elk bord is vergeleken
met alle puzzels van het origineel, ook gespiegeld, gedraaid en verschoven, zodat geen enkel bord erop lijkt.
Voor de precieze spelregels (volgorde van een tik, botsen, mengen, snelheid) is
[OpenTrainyard](https://github.com/micoloth/OpenTrainyard) gebruikt als naslag (CC0-1.0).

## Licentie
MIT, zie [LICENSE](LICENSE).
