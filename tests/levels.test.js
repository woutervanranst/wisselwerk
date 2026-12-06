// Controleert dat elke puzzel en elk voorbeeld met de bijgeleverde oplossing opgelost raakt,
// en dat een leeg bord NIET opgelost is.
const E = require('../engine.js');
const { LEVELS, CONCEPTS } = require('../levels.js');
let bad = 0;
function check(name, level, expectWin) {
  const b = new E.Board(level);
  if (level.solution && expectWin) b.applySolution(level.solution);
  const s = new E.Sim(b);
  const st = s.runToEnd();
  const ok = expectWin ? st === 'won' : st !== 'won';
  if (!ok) bad++;
  console.log((ok ? 'OK  ' : 'FOUT') + ' ' + name + ' -> ' + st + (s.reason ? ' (' + s.reason + ' ' + JSON.stringify(s.crashAt) + ')' : '') + ' ticks=' + s.tick);
}
LEVELS.forEach(l => { check(l.id, l, true); check(l.id + ' (leeg)', l, false); });
Object.keys(CONCEPTS).forEach(k => check('demo ' + k, CONCEPTS[k].demo, true));
// Regels apart
const m = E.mix2;
const rules = [[m('red','yellow'),'orange'],[m('blue','red'),'purple'],[m('yellow','blue'),'green'],[m('orange','blue'),'brown'],[m('red','red'),'red']];
rules.forEach(([a,b]) => { if (a!==b) { bad++; console.log('FOUT mengen', a, b); } });
// Zelfde stuk twee keer na een wissel -> één stuk
const b = new E.Board({pieces:[]}); b.addPiece(3,3,3,0); b.addPiece(3,3,3,2); b.addPiece(3,3,3,2);
if (b.track(3,3).list.length !== 1) { bad++; console.log('FOUT dubbel tekenen'); }
// Twee bochten in één vakje die elkaar niet raken: de treinen mengen NIET (OpenTrainyard will_collide).
{
  const lv = { pieces: [
    { t: 'O', x: 2, y: 3, dir: 1, trains: ['red'] }, { t: 'O', x: 4, y: 3, dir: 3, trains: ['blue'] },
    { t: 'G', x: 3, y: 2, sides: [2], trains: ['red'] }, { t: 'G', x: 3, y: 4, sides: [0], trains: ['blue'] }] };
  const bb = new E.Board(lv); bb.addPiece(3, 3, 3, 0); bb.addPiece(3, 3, 1, 2);
  const st = new E.Sim(bb).runToEnd();
  if (st !== 'won') { bad++; console.log('FOUT losse bochten mengen niet ->', st); } else console.log('OK   losse bochten mengen niet');
}
// Na een botsing rijden de andere treinen verder, maar de puzzel is niet opgelost.
{
  const lv = { pieces: [
    { t: 'O', x: 0, y: 0, dir: 1, trains: ['red'] }, { t: 'O', x: 2, y: 2, dir: 1, trains: ['blue'] },
    { t: 'G', x: 4, y: 2, sides: [3], trains: ['blue'] }] };
  const bb = new E.Board(lv); bb.addPiece(3, 2, 3, 1);
  const s = new E.Sim(bb); const st = s.runToEnd();
  if (st !== 'crashed' || s.delivered !== 1) { bad++; console.log('FOUT botsing stopt rit niet ->', st, s.delivered); } else console.log('OK   botsing stopt de rit niet');
}
console.log(bad ? bad + ' fout(en)' : 'Alles in orde');
process.exit(bad ? 1 : 0);
