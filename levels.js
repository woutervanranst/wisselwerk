/* Eigen puzzels (geen puzzels van het origineel). Vakjes: x = kolom 0..6 van links, y = rij 0..6 van boven.
   Zijden: 0 boven, 1 rechts, 2 onder, 3 links.
   O = vertrekstation (dir = kant waarlangs de treinen vertrekken), G = aankomststation (sides = witte inrijkanten),
   R = rots, P = verfstation (twee actieve kanten), S = splitser (één actieve kant).
   solution: lijnen als hoekpunten, zoals een vinger ze zou trekken; { toggle: [x,y] } zet een wissel om. */
(function (root) {
  'use strict';
  var U = 0, R = 1, D = 2, L = 3;

  function O(x, y, dir, trains) { return { t: 'O', x: x, y: y, dir: dir, trains: trains }; }
  function G(x, y, sides, trains) { return { t: 'G', x: x, y: y, sides: sides, trains: trains }; }
  function K(x, y) { return { t: 'R', x: x, y: y }; }
  function P(x, y, sides, color) { return { t: 'P', x: x, y: y, sides: sides, color: color }; }
  function S(x, y, side) { return { t: 'S', x: x, y: y, side: side }; }

  var CONCEPTS = {
    spoor: {
      label: 'Sporen leggen',
      title: 'Nieuw: sporen leggen',
      text: 'Breng elke trein van het VERTREKSTATION (met het plusteken) naar het AANKOMSTSTATION (met de cirkel). Sleep met je vinger of muis over de vakjes om spoor te leggen. Een bocht maak je door een vakje langs de ene kant binnen te gaan en langs een andere kant buiten.',
      demo: {
        pieces: [O(1, 2, R, ['green']), G(4, 4, [U], ['green'])],
        solution: [[[1, 2], [4, 2], [4, 4]]]
      }
    },
    rotsen: {
      label: 'Rond rotsen',
      title: 'Nieuw: rotsen',
      text: 'Een rots doet niets, behalve in de weg liggen. Rijdt een trein ertegen, dan botst hij. Leg je spoor er dus rond.',
      demo: {
        pieces: [O(0, 4, R, ['blue']), K(2, 4), G(4, 4, [L], ['blue'])],
        solution: [[[0, 4], [1, 4], [1, 3], [3, 3], [3, 4], [4, 4]]]
      }
    },
    wissels: {
      label: 'Wissels',
      title: 'Nieuw: wissels',
      text: 'Een vakje kan TWEE stukken spoor hebben. Het laatst getekende is ACTIEF (helder). Een trein neemt altijd het actieve spoor als hij kan. Rijdt er een trein over, dan springt de wissel om. Dubbeltik op een vakje om de wissel zelf om te zetten.',
      demo: {
        pieces: [O(3, 6, U, ['green', 'green']), G(0, 2, [R], ['green']), G(6, 2, [L], ['green'])],
        solution: [[[3, 6], [3, 2], [0, 2]], [[3, 3], [3, 2], [6, 2]]]
      }
    },
    samenvoegen: {
      label: 'Samenvoegen',
      title: 'Nieuw: treinen samenvoegen',
      text: 'Komen twee treinen OP HETZELFDE MOMENT in een vakje en rijden ze er langs dezelfde kant uit, dan worden ze één trein. Tel de vakjes: beide treinen moeten even lang onderweg zijn.',
      demo: {
        pieces: [O(1, 0, D, ['red']), O(5, 0, D, ['red']), G(3, 6, [U], ['red'])],
        solution: [[[1, 0], [1, 3], [3, 3], [3, 6]], [[5, 0], [5, 3], [3, 3], [3, 4]]]
      }
    },
    mengen: {
      label: 'Kleuren mengen',
      title: 'Nieuw: kleuren mengen',
      text: 'Voeg je twee treinen samen, dan mengen hun kleuren. Rood + geel = oranje. Rood + blauw = paars. Geel + blauw = groen. Alle andere mengsels geven een bruine trein, en die wil niemand.',
      demo: {
        pieces: [O(1, 0, D, ['red']), O(5, 0, D, ['blue']), G(3, 6, [U], ['purple'])],
        solution: [[[1, 0], [1, 3], [3, 3], [3, 6]], [[5, 0], [5, 3], [3, 3], [3, 4]]]
      }
    },
    kruisen: {
      label: 'Kruisingen',
      title: 'Nieuw: kruisingen',
      text: 'Een recht spoor dwars over een ander recht spoor is een KRUISING. Rijden twee treinen er tegelijk over, dan mengen ze allebei van kleur, maar het blijven twee treinen. Kom je er op een ander moment, dan blijven de kleuren gewoon.',
      demo: {
        pieces: [O(2, 0, D, ['blue']), O(0, 2, R, ['yellow']), G(2, 6, [U], ['green']), G(6, 2, [L], ['green'])],
        solution: [[[2, 0], [2, 6]], [[0, 2], [6, 2]]]
      }
    },
    verf: {
      label: 'Verfstations',
      title: 'Nieuw: verfstations',
      text: 'Een VERFSTATION geeft elke trein die erdoor rijdt zijn eigen kleur. Treinen kunnen enkel binnen langs de twee witte kanten.',
      demo: {
        pieces: [O(0, 2, R, ['red']), P(3, 2, [L, R], 'blue'), G(6, 2, [L], ['blue'])],
        solution: [[[0, 2], [6, 2]]]
      }
    },
    splitser: {
      label: 'Splitsers',
      title: 'Nieuw: splitsers',
      text: 'Een SPLITSER heeft één witte kant. Een trein die daar binnenrijdt, wordt twee treinen: één naar links en één naar rechts (gezien vanuit de trein). Oranje geeft geel links en rood rechts, groen geeft blauw links en geel rechts, paars geeft blauw links en rood rechts. Een rode, gele of blauwe trein geeft twee treinen van dezelfde kleur.',
      demo: {
        pieces: [O(0, 3, R, ['orange']), S(3, 3, L), G(3, 0, [D], ['yellow']), G(3, 6, [U], ['red'])],
        solution: [[[0, 3], [3, 3]], [[3, 3], [3, 0]], [[3, 3], [3, 6]]]
      }
    }
  };

  var LEVELS = [
    { id: 'rechtdoor', name: 'Rechtdoor', concept: 'spoor',
      hint: 'Begin op het vertrekstation en sleep in één rechte lijn naar het aankomststation.',
      pieces: [O(1, 3, R, ['red']), G(5, 3, [L], ['red'])],
      solution: [[[1, 3], [5, 3]]] },
    { id: 'de-bocht', name: 'De bocht', concept: 'spoor',
      hint: 'Het aankomststation heeft maar één witte kant. Daar moet de trein binnenrijden. Vertrek naar beneden en maak dan een bocht.',
      pieces: [O(5, 1, D, ['blue']), G(1, 5, [R], ['blue'])],
      solution: [[[5, 1], [5, 3], [4, 3], [4, 4], [2, 4], [2, 5], [1, 5]]] },
    { id: 'boven-en-onder', name: 'Boven en onder', concept: 'spoor',
      hint: 'Dit station heeft twee witte kanten: boven en onder. Laat de rode trein langs boven binnenrijden en de blauwe langs onder.',
      pieces: [O(0, 0, D, ['red']), O(6, 6, U, ['blue']), G(3, 3, [U, D], ['red', 'blue']), K(2, 3), K(4, 3)],
      solution: [[[0, 0], [0, 1], [3, 1], [3, 3]], [[6, 6], [6, 5], [3, 5], [3, 3]]] },
    { id: 'rond-de-rots', name: 'Rond de rots', concept: 'rotsen',
      hint: 'Ga één vakje voor de rots omhoog, rij erboven langs en kom er voorbij terug naar beneden.',
      pieces: [O(0, 3, R, ['yellow']), K(3, 3), G(6, 3, [L], ['yellow'])],
      solution: [[[0, 3], [2, 3], [2, 2], [4, 2], [4, 3], [6, 3]]] },
    { id: 'twee-kleuren', name: 'Twee kleuren', concept: 'spoor',
      hint: 'Elke kleur heeft zijn eigen station. Zorg dat de twee sporen elkaar niet raken.',
      pieces: [O(0, 1, R, ['red']), G(6, 2, [L], ['red']), O(1, 6, U, ['blue']), G(5, 6, [U], ['blue']), K(3, 4), K(3, 5)],
      solution: [[[0, 1], [4, 1], [4, 2], [6, 2]], [[1, 6], [1, 3], [5, 3], [5, 6]]] },
    { id: 'rotsenveld', name: 'Rotsenveld', concept: 'rotsen',
      hint: 'Zoek eerst met je ogen de weg door het doolhof van rotsen. Leg daarna pas het spoor.',
      pieces: [O(0, 5, R, ['green']), G(6, 1, [L], ['green']), K(2, 3), K(2, 4), K(2, 5), K(2, 6), K(4, 0), K(4, 1), K(4, 2), K(4, 3)],
      solution: [[[0, 5], [1, 5], [1, 2], [3, 2], [3, 4], [5, 4], [5, 1], [6, 1]]] },
    { id: 'slalom', name: 'Slalom', concept: 'rotsen',
      hint: 'Elke muur van rotsen heeft één opening, beurtelings onderaan en bovenaan. Zigzag van opening naar opening.',
      pieces: [O(0, 0, R, ['red']), G(6, 6, [U], ['red']), K(2, 0), K(2, 1), K(2, 2), K(2, 3), K(2, 4), K(2, 5), K(4, 1), K(4, 2), K(4, 3), K(4, 4), K(4, 5), K(4, 6)],
      solution: [[[0, 0], [1, 0], [1, 6], [3, 6], [3, 0], [6, 0], [6, 6]]] },
    { id: 'de-omweg', name: 'De omweg', concept: 'rotsen',
      hint: 'De muur van rotsen heeft een opening aan de rechterkant. Ga daarlangs en kom van onder in het station.',
      pieces: [O(3, 6, U, ['purple']), G(3, 0, [D], ['purple']), K(0, 3), K(1, 3), K(2, 3), K(3, 3), K(4, 3), K(5, 3), K(2, 1), K(4, 1)],
      solution: [[[3, 6], [3, 4], [6, 4], [6, 2], [3, 2], [3, 0]]] },

    { id: 'de-wissel', name: 'De wissel', concept: 'wissels',
      hint: 'Teken eerst het spoor naar boven. Teken daarna vanaf het vakje ervoor een tweede spoor naar beneden. Zo krijg je een wissel.',
      pieces: [O(0, 3, R, ['red', 'red']), G(6, 1, [L], ['red']), G(6, 5, [L], ['red'])],
      solution: [[[0, 3], [3, 3], [3, 1], [6, 1]], [[2, 3], [3, 3], [3, 5], [6, 5]]] },
    { id: 'sorteren', name: 'Sorteren', concept: 'wissels',
      hint: 'De eerste trein is rood en moet naar boven. Welk spoor moet dan ACTIEF zijn? Het laatst getekende spoor is actief. Je kan ook dubbeltikken op de wissel.',
      pieces: [O(0, 3, R, ['red', 'blue']), G(6, 1, [L], ['red']), G(6, 5, [L], ['blue'])],
      solution: [[[0, 3], [3, 3], [3, 5], [6, 5]], [[2, 3], [3, 3], [3, 1], [6, 1]]] },
    { id: 'om-de-beurt', name: 'Om de beurt', concept: 'wissels',
      hint: 'De wissel springt om na ELKE trein: links, rechts, links. Waar moeten de twee rode treinen dus heen?',
      pieces: [O(3, 0, D, ['red', 'blue', 'red']), G(1, 5, [U], ['red', 'red']), G(5, 5, [U], ['blue'])],
      solution: [[[3, 1], [3, 2], [5, 2], [5, 5]], [[3, 0], [3, 2], [1, 2], [1, 5]]] },
    { id: 'samen-sterk', name: 'Samen sterk', concept: 'samenvoegen',
      hint: 'Er zijn twee gele treinen, maar het station wil er maar één. Laat ze in het midden tegelijk samenkomen.',
      pieces: [O(0, 3, R, ['yellow']), O(6, 3, L, ['yellow']), G(3, 6, [U], ['yellow'])],
      solution: [[[0, 3], [3, 3], [3, 6]], [[6, 3], [3, 3], [3, 4]]] },
    { id: 'voorrang', name: 'Voorrang', concept: 'samenvoegen',
      hint: 'Het station wil TWEE rode treinen. Komen ze tegelijk aan waar hun sporen samenkomen, dan smelten ze samen tot één. Maak één spoor twee vakjes langer.',
      pieces: [O(0, 1, R, ['red']), O(0, 5, R, ['red']), G(6, 3, [L], ['red', 'red'])],
      solution: [[[0, 1], [3, 1], [3, 3], [6, 3]], [[0, 5], [1, 5], [1, 6], [2, 6], [2, 5], [3, 5], [3, 3], [4, 3]]] },
    { id: 'op-tijd', name: 'Op tijd', concept: 'samenvoegen',
      hint: 'Tel de vakjes. Hoeveel vakjes rijdt de bovenste trein tot vlak voor het station? Laat de onderste trein een lus maken zodat hij er op hetzelfde moment is.',
      pieces: [O(0, 1, R, ['red']), O(5, 6, U, ['red']), G(6, 3, [L], ['red'])],
      solution: [[[0, 1], [5, 1], [5, 3], [6, 3]], [[5, 6], [5, 5], [3, 5], [3, 4], [5, 4], [5, 3], [6, 3]]] },
    { id: 'paars-maken', name: 'Paars maken', concept: 'mengen',
      hint: 'Rood + blauw = paars. Laat de twee treinen tegelijk in hetzelfde vakje komen.',
      pieces: [O(0, 3, R, ['red']), O(6, 3, L, ['blue']), G(3, 6, [U], ['purple'])],
      solution: [[[0, 3], [3, 3], [3, 6]], [[6, 3], [3, 3], [3, 4]]] },
    { id: 'twee-mengsels', name: 'Twee mengsels', concept: 'mengen',
      hint: 'Geel + blauw = groen en geel + rood = oranje. Tel de vakjes van elke gele trein tot op de plek waar hij de andere kleur ontmoet: beide treinen moeten er op hetzelfde moment zijn.',
      pieces: [O(2, 0, D, ['yellow']), O(4, 0, D, ['yellow']), O(0, 4, R, ['blue']), O(6, 4, L, ['red']), G(2, 6, [U], ['green']), G(4, 6, [U], ['orange']), K(3, 3)],
      solution: [[[2, 0], [2, 6]], [[0, 4], [1, 4], [1, 3], [2, 3], [2, 4]], [[4, 0], [4, 6]], [[6, 4], [5, 4], [5, 3], [4, 3], [4, 4]]] },

    { id: 'groen-met-omweg', name: 'Groen met een omweg', concept: 'mengen',
      hint: 'Geel + blauw = groen. De blauwe trein is te vroeg: geef hem een omweg zodat hij even lang onderweg is als de gele.',
      pieces: [O(0, 1, R, ['yellow']), O(5, 6, U, ['blue']), G(6, 3, [L], ['green'])],
      solution: [[[0, 1], [5, 1], [5, 3], [6, 3]], [[5, 6], [5, 5], [3, 5], [3, 4], [5, 4], [5, 3], [6, 3]]] },
    { id: 'het-kruispunt', name: 'Het kruispunt', concept: 'kruisen',
      hint: 'Twee oranje stations, maar een rode en een gele trein. Laat ze tegelijk over een kruising rijden.',
      pieces: [O(3, 0, D, ['red']), O(0, 3, R, ['yellow']), G(3, 6, [U], ['orange']), G(6, 3, [L], ['orange'])],
      solution: [[[3, 0], [3, 6]], [[0, 3], [6, 3]]] },
    { id: 'niet-tegelijk', name: 'Niet tegelijk!', concept: 'kruisen',
      hint: 'Nu moeten de kleuren blijven. Zorg dat de treinen op een ANDER moment over de kruising rijden: maak één spoor wat langer.',
      pieces: [O(3, 0, D, ['red']), O(0, 3, R, ['yellow']), G(3, 6, [U], ['red']), G(6, 3, [L], ['yellow'])],
      solution: [[[3, 0], [3, 6]], [[0, 3], [1, 3], [1, 2], [2, 2], [2, 3], [6, 3]]] },
    { id: 'verf-erop', name: 'Verf erop', concept: 'verf',
      hint: 'Rij gewoon door het verfstation. Het kleurt de trein rood.',
      pieces: [O(0, 3, R, ['green']), P(3, 3, [L, R], 'red'), G(6, 3, [L], ['red'])],
      solution: [[[0, 3], [6, 3]]] },
    { id: 'kleurwissel', name: 'Kleurwissel', concept: 'verf',
      hint: 'Twee rode treinen, maar één station wil blauw. Stuur met een wissel de eerste trein naar boven en de tweede onderlangs door het verfstation.',
      pieces: [O(0, 3, R, ['red', 'red']), G(6, 1, [L], ['red']), G(6, 5, [L], ['blue']), P(4, 5, [L, R], 'blue')],
      solution: [[[0, 3], [2, 3], [2, 5], [6, 5]], [[1, 3], [2, 3], [2, 1], [6, 1]]] },
    { id: 'oranje-maken', name: 'Oranje maken', concept: 'verf',
      hint: 'Laat één rode trein geel verven en voeg hem daarna tegelijk samen met de andere rode trein: rood + geel = oranje.',
      pieces: [O(0, 1, R, ['red']), O(0, 5, R, ['red']), P(2, 5, [L, R], 'yellow'), G(6, 3, [L], ['orange'])],
      solution: [[[0, 1], [4, 1], [4, 3], [6, 3]], [[0, 5], [4, 5], [4, 3], [5, 3]]] },
    { id: 'uit-elkaar', name: 'Uit elkaar', concept: 'splitser',
      hint: 'Paars geeft blauw naar links en rood naar rechts, gezien vanuit de trein. Rijdt de trein naar beneden, dan is zijn links jouw rechts!',
      pieces: [O(3, 0, D, ['purple']), S(3, 3, U), G(0, 3, [R], ['red']), G(6, 3, [L], ['blue'])],
      solution: [[[3, 0], [3, 3]], [[3, 3], [6, 3]], [[3, 3], [0, 3]]] },
    { id: 'splits-en-meng', name: 'Splits en meng', concept: 'splitser',
      hint: 'De paarse trein rijdt naar beneden: blauw gaat naar zijn links (jouw rechts), rood naar zijn rechts (jouw links). Laat de rode helft tegelijk met de gele trein in hetzelfde vakje komen: rood + geel = oranje.',
      pieces: [O(3, 0, D, ['purple']), S(3, 2, U), O(0, 1, R, ['yellow']), G(6, 2, [L], ['blue']), G(2, 6, [U], ['orange'])],
      solution: [[[3, 0], [3, 2]], [[3, 2], [6, 2]], [[3, 2], [2, 2], [2, 6]], [[0, 1], [2, 1], [2, 3]]] }
  ];

  var NIVEAUS = {
    start: { label: 'Start', from: 0, count: 8 },
    gevorderd: { label: 'Gevorderd', from: 8, count: 8 },
    expert: { label: 'Expert', from: 16, count: 8 }
  };

  var api = { LEVELS: LEVELS, CONCEPTS: CONCEPTS, NIVEAUS: NIVEAUS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Levels = api;
})(this);
