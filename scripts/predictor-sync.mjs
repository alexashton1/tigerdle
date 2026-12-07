// Tigerdle predictor autopilot.
//
//   node scripts/predictor-sync.mjs fixtures   adds new Hull fixtures, reschedules moved ones, flags postponements
//   node scripts/predictor-sync.mjs score      scores any finished match whose result is fully entered
//   node scripts/predictor-sync.mjs all        both
//
// It talks to the same `admin-action` function the admin page uses, so nothing
// on Supabase has to change. Secrets (set in GitHub, never in code):
//   ADMIN_PASSPHRASE     your admin passphrase
//   FOOTBALL_DATA_TOKEN  free key from football-data.org (only needed for fixtures, and for result cross-checks)
// Optional: DRY_RUN=1 (report only, change nothing), UPDATE_COMPLETED=1 (also mark finished fixtures Completed).

import { appendFileSync } from 'node:fs';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://yiiijduxagjkmbzrhoaj.supabase.co';
// Public anon key, the same one the website ships with. Only used for read-only table reads.
const ANON_KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlpaWlqZHV4YWdqa21ienJob2FqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM4Nzk2NzAsImV4cCI6MjA5OTQ1NTY3MH0.XIyRRrc-lh6mJqjGWZkflTYUFTZQwopPKeAm88Aze88';
const FD_BASE = process.env.FOOTBALL_DATA_BASE || 'https://api.football-data.org/v4';
const COMPETITIONS = (process.env.COMPETITIONS || 'PL').split(',');
const SEASON = process.env.SEASON || String(seasonStartYear(new Date()));
const DRY = process.env.DRY_RUN === '1';
const lines = [];
const log = (m) => { console.log(m); lines.push(m); };
let problems = 0;
const problem = (m) => { problems++; log('PROBLEM: ' + m); };

export function seasonStartYear(d) { return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; }

// Hull-style opponent names: "Brighton & Hove Albion FC" -> "Brighton & Hove Albion"
export function cleanName(n) { return String(n || '').replace(/^AFC\s+/i, '').replace(/\s+(AFC|FC)$/i, '').trim(); }
// Loose key so "Man United", "Manchester United FC" and "manchester united" can be told apart from "Man City".
export function nameKey(n) {
  return cleanName(n).toLowerCase().replace(/&/g, 'and').replace(/\bmanchester\b/g, 'man').replace(/\bunited\b/g, 'utd')
    .replace(/\bwolverhampton wanderers\b/g, 'wolves').replace(/\btottenham hotspur\b/g, 'spurs').replace(/[^a-z0-9]/g, '');
}
export function ukParts(iso) {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` };
}
const COMP_LABEL = { PL: 'Premier League', ELC: 'Championship', FAC: 'FA Cup', EFL: 'EFL Cup', CL: 'Champions League' };

async function adminCall(action, payload) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-action`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase: process.env.ADMIN_PASSPHRASE, action, payload }),
  });
  const json = await res.json().catch(() => ({ ok: false, error: 'Bad response from server' }));
  if (res.status === 401) throw new Error('Admin passphrase rejected (check the ADMIN_PASSPHRASE secret)');
  if (!json.ok) throw new Error(`${action}: ${json.error || 'failed'}`);
  return json.data;
}
async function rest(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` } });
  if (!res.ok) throw new Error(`Reading ${path.split('?')[0]} failed (${res.status})`);
  return res.json();
}
async function fd(path) {
  const res = await fetch(`${FD_BASE}${path}`, { headers: { 'X-Auth-Token': process.env.FOOTBALL_DATA_TOKEN || '' } });
  if (!res.ok) throw new Error(`football-data.org ${path.split('?')[0]} returned ${res.status}`);
  return res.json();
}

// Every Hull match the API knows about this season, in our shape.
export async function loadApiMatches() {
  if (!process.env.FOOTBALL_DATA_TOKEN) return null;
  const out = [];
  for (const code of COMPETITIONS) {
    const teams = await fd(`/competitions/${code}/teams?season=${SEASON}`);
    const hull = (teams.teams || []).find(t => /hull/i.test(t.name));
    if (!hull) { problem(`Hull City not found in ${code} for season ${SEASON}. Set COMPETITIONS or SEASON.`); continue; }
    const m = await fd(`/teams/${hull.id}/matches?season=${SEASON}&competitions=${code}`);
    for (const x of m.matches || []) {
      const home = x.homeTeam.id === hull.id;
      const opp = home ? x.awayTeam : x.homeTeam;
      const uk = ukParts(x.utcDate);
      const ft = x.score?.fullTime || {};
      out.push({
        apiId: x.id, opponent: cleanName(opp.name), date: uk.date, time: uk.time, home_away: home ? 'Home' : 'Away',
        competition: COMP_LABEL[code] || code, apiStatus: x.status,
        hull: home ? ft.home : ft.away, opp: home ? ft.away : ft.home,
      });
    }
  }
  return out;
}

export async function syncFixtures(api, fixtures) {
  const adds = [];
  for (const a of api) {
    const sameDay = fixtures.find(f => f.match_date === a.date);
    if (sameDay) {
      if (nameKey(sameDay.opponent) !== nameKey(a.opponent)) { problem(`${a.date}: we have "${sameDay.opponent}" but the feed says "${a.opponent}". Left alone.`); continue; }
      const patch = {};
      const t = a.time === '00:00' ? null : a.time;  // 00:00 means the feed has no kick-off time yet
      if (t && sameDay.kickoff_time !== t && sameDay.status !== 'Completed') patch.kickoff_time = t;
      if (/POSTPONED|CANCELLED|SUSPENDED/.test(a.apiStatus) && sameDay.status === 'Scheduled') patch.status = 'Postponed';
      if (process.env.UPDATE_COMPLETED === '1' && a.apiStatus === 'FINISHED' && sameDay.status === 'Scheduled') patch.status = 'Completed';
      if (Object.keys(patch).length) {
        log(`Update vs ${sameDay.opponent} (${a.date}): ${JSON.stringify(patch)}`);
        if (!DRY) await adminCall('save_fixture', { id: sameDay.id, opponent: sameDay.opponent, match_date: sameDay.match_date, kickoff_time: sameDay.kickoff_time, home_away: sameDay.home_away, competition: sameDay.competition, status: sameDay.status, ...patch });
      }
      continue;
    }
    // Same opponent and competition, different date: a rescheduled game, not a new one.
    const moved = fixtures.find(f => nameKey(f.opponent) === nameKey(a.opponent) && f.status !== 'Completed' && (f.competition || '') === a.competition && !api.some(x => x.date === f.match_date));
    if (moved) {
      log(`Rescheduled vs ${moved.opponent}: ${moved.match_date} -> ${a.date} ${a.time}`);
      if (!DRY) await adminCall('save_fixture', { id: moved.id, opponent: moved.opponent, match_date: a.date, kickoff_time: a.time === '00:00' ? null : a.time, home_away: moved.home_away, competition: moved.competition, status: 'Scheduled' });
      continue;
    }
    adds.push({ opponent: a.opponent, match_date: a.date, kickoff_time: a.time === '00:00' ? undefined : a.time, home_away: a.home_away, competition: a.competition, status: /POSTPONED/.test(a.apiStatus) ? 'Postponed' : (a.apiStatus === 'FINISHED' && process.env.UPDATE_COMPLETED === '1' ? 'Completed' : 'Scheduled') });
  }
  if (adds.length) {
    // Use our existing spelling where we already know the club, so team news and lineups stay consistent.
    const known = new Map(fixtures.map(f => [nameKey(f.opponent), f.opponent]));
    adds.forEach(x => { x.opponent = known.get(nameKey(x.opponent)) || x.opponent; });
    log(`Adding ${adds.length} new fixture(s): ${adds.map(x => `${x.opponent} ${x.match_date}`).join(', ')}`);
    if (!DRY) { const r = await adminCall('bulk_add_fixtures', { fixtures: adds }); log(`Added ${r.inserted}, skipped ${r.duplicatesSkipped || 0} duplicates.`); }
  } else log('Fixtures already up to date.');
}

// A result is safe to score when it is final, fully entered, and agrees with the feed.
export function readiness(md, fixture, api, now = new Date()) {
  if (md.hull_score == null || md.opponent_score == null) return { ok: false, why: 'score not entered' };
  const starters = (md.lineup || []).filter(p => !p.is_sub);
  if (starters.length < 11) return { ok: false, why: `only ${starters.length} starters entered` };
  if ((md.goalscorers || []).length < md.hull_score) return { ok: false, why: `${md.goalscorers?.length || 0} scorer(s) entered for ${md.hull_score} goal(s)` };
  const a = api?.find(x => x.date === md.match_date);
  if (a) {
    if (a.apiStatus !== 'FINISHED') return { ok: false, why: `match not finished yet (${a.apiStatus})` };
    if (a.hull != null && (a.hull !== md.hull_score || a.opp !== md.opponent_score)) return { ok: false, why: `entered ${md.hull_score}-${md.opponent_score} but feed says ${a.hull}-${a.opp}, check for a typo` };
  } else {
    const ko = new Date(`${md.match_date}T${(fixture?.kickoff_time || '12:00')}:00Z`);
    if (now < new Date(ko.getTime() + 3 * 3600 * 1000)) return { ok: false, why: 'match probably still in progress' };
  }
  return { ok: true };
}

export async function scoreFinished(api) {
  const [fixtures, matchdays] = await Promise.all([
    rest('fixtures?select=*'),
    rest('matchdays?select=id,fixture_id,opponent,match_date,hull_score,opponent_score,lineup,goalscorers&fixture_id=not.is.null&order=match_date.desc&limit=30'),
  ]);
  let scored = 0, waiting = 0;
  for (const md of matchdays) {
    const fx = fixtures.find(f => f.id === md.fixture_id);
    const r = readiness(md, fx, api);
    if (!r.ok) { if (r.why.startsWith('entered')) problem(`Not scoring vs ${md.opponent} (${md.match_date}): ${r.why}.`); else if (r.why !== 'score not entered') log(`Not scoring vs ${md.opponent} (${md.match_date}): ${r.why}.`); waiting++; continue; }
    const existing = await adminCall('list_fixture_scores', { fixture_id: md.fixture_id });
    if ((existing.scores || []).length) continue;
    log(`Scoring vs ${md.opponent} (${md.match_date}) ${md.hull_score}-${md.opponent_score}`);
    if (!DRY) { const res = await adminCall('calculate_fixture_scores', { fixture_id: md.fixture_id }); log(`Scored ${res.scoredCount} prediction(s).`); scored++; }
  }
  if (!scored) log('Nothing new to score.');
}

async function main() {
  const mode = process.argv[2] || 'all';
  log(`Predictor autopilot (${mode}${DRY ? ', dry run' : ''}), season ${SEASON}`);
  let api = null;
  try { api = await loadApiMatches(); } catch (e) { problem(e.message); }
  if (api === null && !problems) log('No FOOTBALL_DATA_TOKEN set: skipping the feed, using what is already in the database.');
  if (mode === 'fixtures' || mode === 'all') {
    if (api) { try { await syncFixtures(api, await rest('fixtures?select=*')); } catch (e) { problem(e.message); } }
    else log('Fixture sync needs FOOTBALL_DATA_TOKEN.');
  }
  if (mode === 'score' || mode === 'all') { try { await scoreFinished(api); } catch (e) { problem(e.message); } }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Predictor autopilot\n\n' + lines.map(l => '- ' + l).join('\n') + '\n');
  if (problems) process.exitCode = 1;
}
if (import.meta.url === `file://${process.argv[1]}` || process.env.PREDICTOR_SYNC_RUN === "1") main();
