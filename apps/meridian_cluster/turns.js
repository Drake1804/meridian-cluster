'use strict';
/* turns.js - one of the phone's turns (nav.js) as the turn card shows it: { icon, dist, unit, exit, road, m, long }. */
const { metres } = require('./nav');

/* which picture of the atlas. A direction the car does not name is the "follow the route" dot, never a guessed arrow */
const TURN = { STRAIGHT_ON: 'straight', LEFT: 'turnL', SLIGHT_LEFT: 'slightL', HARD_LEFT: 'sharpL', RIGHT: 'turnR', SLIGHT_RIGHT: 'slightR', HARD_RIGHT: 'sharpR', UTURN_RIGHT: 'uturnR', UTURN_LEFT: 'uturnL' };
const BRANCH = { BRANCH_LEFT: 'slightL', BRANCH_RIGHT: 'slightR', HIGHWAY_IN_LEFT: 'slightL', HIGHWAY_IN_RIGHT: 'slightR', HIGHWAY_IN_STRAIGHT: 'straight', HIGHWAY_OUT_LEFT: 'slightL', HIGHWAY_OUT_RIGHT: 'slightR', HIGHWAY_OUT_STRAIGHT: 'straight',
  FORK_LEFT: 'forkL', FORK_RIGHT: 'forkR', TRIPLE_FORK_LEFT: 'forkL', TRIPLE_FORK_RIGHT: 'forkR', TRIPLE_FORK_STRAIGHT: 'straight', OVERPASS: 'straight', UNDERPASS: 'straight' };
const SIDE = { keep: { LEFT: 'forkL', RIGHT: 'forkR' }, lanechange: { LEFT: 'slightL', RIGHT: 'slightR' }, destination: { LEFT: 'arriveL', RIGHT: 'arriveR', CENTER: 'arrive', NOT_DIGITIZED: 'arrive' } };

function iconOf(m) {
  if (m.kind === 'turn') return TURN[m.dir] || 'follow';
  if (m.kind === 'branch') return BRANCH[m.dir] || 'follow';
  if (m.kind === 'transport') return 'ferry';
  if (m.kind === 'roundabout') return typeof m.exitAngle === 'number' ? (m.side === 'left' ? 'roundL' : 'roundR') + Math.round(m.exitAngle / 45) % 8 : 'follow';
  return (SIDE[m.kind] || {})[m.dir] || 'follow';
}

const nth = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
/* "Exit 14B US-101 N": the number has its own place on the card */
const EXIT = /^\s*(?:exit|ausfahrt|sortie|salida|uscita)\s+(\d{1,4}\s?-?\s?[A-Z]{0,2})(?=$|[\s,:/-])[\s,:/-]*/i;

function turnOf(m) {
  if (!m) return null;
  let road = String(m.road || '').trim(), exit = m.badge || '';
  if (m.kind !== 'roundabout') { const x = EXIT.exec(road); if (x) { exit = exit || x[1].replace(/\s/g, '').toUpperCase(); road = road.slice(x[0].length).trim(); } }
  if (exit && road.toUpperCase().indexOf(exit + ' ') === 0) road = road.slice(exit.length + 1).trim();
  if (!road) road = m.kind === 'roundabout' && m.exit ? nth(m.exit) + ' exit' : m.kind === 'destination' ? (m.flag === false ? 'Stop' : 'Destination') : m.kind === 'transport' ? (m.dir === 'CAR_TRAIN' ? 'Car train' : 'Ferry') : '';
  const d = metres(m), highway = m.kind === 'branch' && /HIGHWAY|FORK/.test(String(m.dir));
  return { icon: iconOf(m), dist: m.dist ? String(m.dist).replace(',', '.') : '', unit: m.unit || '', exit: exit.slice(0, 6), road, m: d, long: highway || !!exit, dtd: m.dtd };
}

module.exports = { turnOf, iconOf };
