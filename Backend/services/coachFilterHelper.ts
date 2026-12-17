import { db } from '../utils/firebaseAdmin';
import { serverCache } from '../utils/cache';

const GENERIC_TEAM_NAMES = new Set([
  '',
  'home',
  'home team',
  'away',
  'away team',
  'opponent',
  'opponent team',
  'team_default',
  'unassigned',
  'none',
  'tbd',
  'n/a',
  'event participants',
  'heat / field',
]);

export interface CoachManagedAthleteRef {
  athlete_id: string;
  user_id?: string;
  full_name: string;
  first_name: string;
  last_name: string;
  team_id?: string;
  team_name?: string;
}

export interface CoachManagedTeamRef {
  team_id: string;
  team_name: string;
  sport_type?: string;
}

export interface CoachScope {
  coachId: string;
  cleanCoachId: string;
  possibleCoachIds: string[];
  teamIds: Set<string>;
  teamNames: Set<string>;
  athleteIds: Set<string>;
  coachAthletes: CoachManagedAthleteRef[];
  coachTeams: CoachManagedTeamRef[];
}

export function normalizeText(val: any): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGenericTeamName(name?: string): boolean {
  const norm = normalizeText(name);
  return !norm || GENERIC_TEAM_NAMES.has(norm);
}

export function addAthleteIdVariants(target: Set<string>, rawId: any): void {
  if (!rawId) return;
  const s = String(rawId).trim().toLowerCase();
  if (!s) return;
  const clean = s.replace(/^ath_/, '');
  target.add(s);
  if (clean) {
    target.add(clean);
    target.add(`ath_${clean}`);
  }
}

export function doesPlayerNameMatch(candidateName: string, knownAthlete: CoachManagedAthleteRef): boolean {
  const cand = normalizeText(candidateName);
  const full = normalizeText(knownAthlete.full_name || `${knownAthlete.first_name} ${knownAthlete.last_name}`);
  if (!cand || !full) return false;
  if (cand === full) return true;
  if (cand.length >= 4 && full.length >= 4 && (cand.includes(full) || full.includes(cand))) {
    return true;
  }

  const candTokens = cand.split(' ').filter((t) => t.length > 1);
  const knownTokens = full.split(' ').filter((t) => t.length > 1);
  if (candTokens.length === 0 || knownTokens.length === 0) return false;

  const candLast = candTokens[candTokens.length - 1];
  const knownLast = knownTokens[knownTokens.length - 1];
  if (candLast.length >= 3 && candLast === knownLast) {
    const candFirst = candTokens[0];
    const knownFirst = knownTokens[0];
    if (candFirst === knownFirst || (candFirst.length === 1 && candFirst[0] === knownFirst[0])) return true;
  }

  const shared = candTokens.filter((ct) => knownTokens.includes(ct));
  return shared.length >= 2;
}

export function doesTeamNameMatch(candidateTeam: string, teamNames: Set<string>): boolean {
  if (isGenericTeamName(candidateTeam) || teamNames.size === 0) return false;
  const normCand = normalizeText(candidateTeam);
  if (teamNames.has(normCand)) return true;
  for (const t of teamNames) {
    if (t.length >= 4 && normCand.length >= 4 && (normCand === t || normCand.includes(t) || t.includes(normCand))) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves all teams and athletes owned/managed by a given Coach ID.
 * Uses serverCache (30s TTL) to avoid repeated Firestore reads per request.
 */
export async function getCoachOwnershipScope(coachId: string): Promise<CoachScope> {
  const cleanCoachId = String(coachId || '').replace(/^coach_/, '').trim();
  const possibleCoachIds = Array.from(
    new Set([coachId, cleanCoachId, `coach_${cleanCoachId}`].filter(Boolean))
  );

  const cacheKey = `coach_ownership_scope_${cleanCoachId || coachId}`;
  const cached = serverCache.get<CoachScope>(cacheKey);
  if (cached) return cached;

  const teamIds = new Set<string>();
  const teamNames = new Set<string>();
  const athleteIds = new Set<string>();
  const coachTeams: CoachManagedTeamRef[] = [];
  const athleteByKey = new Map<string, CoachManagedAthleteRef>();

  const registerAthlete = (raw: any, fallbackTeam?: { team_id?: string; team_name?: string }) => {
    if (!raw) return;
    if (typeof raw === 'string') {
      addAthleteIdVariants(athleteIds, raw);
      return;
    }
    const rawId = raw.athlete_id || raw.user_id || raw.id || '';
    addAthleteIdVariants(athleteIds, rawId);

    const first = String(raw.first_name || '').trim();
    const last = String(raw.last_name || '').trim();
    const full = String(raw.full_name || raw.name || raw.player_name || `${first} ${last}`).trim();
    const normKey = (rawId ? String(rawId).replace(/^ath_/, '').toLowerCase() : '') || normalizeText(full);
    if (!normKey) return;

    const existing = athleteByKey.get(normKey);
    athleteByKey.set(normKey, {
      athlete_id: rawId || existing?.athlete_id || normKey,
      user_id: raw.user_id || existing?.user_id,
      full_name: full || existing?.full_name || '',
      first_name: first || full.split(/\s+/)[0] || existing?.first_name || '',
      last_name: last || full.split(/\s+/).slice(1).join(' ') || existing?.last_name || '',
      team_id: raw.team_id || fallbackTeam?.team_id || existing?.team_id,
      team_name: raw.team_name || fallbackTeam?.team_name || existing?.team_name,
    });
  };

  if (possibleCoachIds.length > 0 && cleanCoachId !== 'coach_default' && cleanCoachId !== 'default') {
    const [
      coachProf1,
      coachProf2,
      teamsSnap1,
      teamsSnap2,
      teamsSnapStaff,
      athSnap,
      scoutSnap1,
      scoutSnap2,
    ] = await Promise.all([
      db.collection('Coach_Profiles').doc(`coach_${cleanCoachId}`).get().catch(() => null),
      db.collection('Coach_Profiles').doc(cleanCoachId).get().catch(() => null),
      db.collection('Teams').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
      db.collection('Teams').where('coachId', 'in', possibleCoachIds).get().catch(() => null),
      db.collection('Teams').where('coaching_staff', 'array-contains-any', possibleCoachIds).get().catch(() => null),
      db.collection('Athlete_Profiles').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
      db.collection('Scouting_Registry').where('coach_scout_id', 'in', possibleCoachIds).get().catch(() => null),
      db.collection('Scouting_Registry').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
    ]);

    const seenTeamDocs = new Map<string, any>();
    [teamsSnap1, teamsSnap2, teamsSnapStaff].forEach((snap) => {
      if (snap && !snap.empty) {
        snap.docs.forEach((d) => seenTeamDocs.set(d.id, d.data()));
      }
    });

    const profData =
      (coachProf1 && coachProf1.exists ? coachProf1.data() : null) ||
      (coachProf2 && coachProf2.exists ? coachProf2.data() : null) ||
      null;

    // Include teams_managed referenced on Coach_Profiles
    if (profData && Array.isArray(profData.teams_managed)) {
      const missingTeamIds = profData.teams_managed.filter((tId: string) => tId && !seenTeamDocs.has(tId));
      if (missingTeamIds.length > 0) {
        const extraDocs = await Promise.all(
          missingTeamIds.map((tId: string) => db.collection('Teams').doc(tId).get().catch(() => null))
        );
        extraDocs.forEach((td) => {
          if (td && td.exists) seenTeamDocs.set(td.id, td.data());
        });
      }
    }

    seenTeamDocs.forEach((t, docId) => {
      const tId = String(t.team_id || docId || '').trim();
      const tName = String(t.team_name || t.name || '').trim();
      if (tId) teamIds.add(tId.toLowerCase());
      if (docId) teamIds.add(docId.toLowerCase());
      if (!isGenericTeamName(tName)) {
        teamNames.add(normalizeText(tName));
      }
      coachTeams.push({
        team_id: tId || docId,
        team_name: tName,
        sport_type: t.sport_type,
      });

      const roster = Array.isArray(t.roster_list)
        ? t.roster_list
        : Array.isArray(t.roster_athletes)
          ? t.roster_athletes
          : Array.isArray(t.athletes)
            ? t.athletes
            : [];
      roster.forEach((r: any) => registerAthlete(r, { team_id: tId || docId, team_name: tName }));
    });

    if (profData) {
      const managedAthletes = profData.athletes_managed || profData.athlete_managed || [];
      if (Array.isArray(managedAthletes)) {
        managedAthletes.forEach((am: any) => registerAthlete(am));
      }
    }

    if (athSnap && !athSnap.empty) {
      athSnap.docs.forEach((d) => {
        const aData = d.data();
        registerAthlete({ ...aData, athlete_id: aData.athlete_id || d.id });
      });
    }

    // Fetch Athlete_Profiles for team members that only had IDs in roster_list
    const extraIdLookups: string[] = [];
    athleteIds.forEach((id) => {
      const clean = id.replace(/^ath_/, '');
      if (clean && !athleteByKey.has(clean)) {
        extraIdLookups.push(`ath_${clean}`);
        extraIdLookups.push(clean);
      }
    });
    if (extraIdLookups.length > 0) {
      const docs = await Promise.all(
        extraIdLookups.slice(0, 40).map((id) => db.collection('Athlete_Profiles').doc(id).get().catch(() => null))
      );
      docs.forEach((d) => {
        if (d && d.exists) {
          const data = d.data()!;
          registerAthlete({ ...data, athlete_id: data.athlete_id || d.id });
        }
      });
    }

    // Include explicitly accepted scouting proposals
    [scoutSnap1, scoutSnap2].forEach((snap) => {
      if (snap && !snap.empty) {
        snap.docs.forEach((d) => {
          const s = d.data();
          const st = String(s.offer_status || s.status || '').toLowerCase();
          if (['accepted', 'active', 'signed', 'committed', 'rostered'].includes(st)) {
            registerAthlete({
              athlete_id: s.athlete_id,
              full_name: s.athlete_name || s.full_name,
              ...(s.athlete_details || {}),
            });
          }
        });
      }
    });
  }

  const scope: CoachScope = {
    coachId,
    cleanCoachId,
    possibleCoachIds,
    teamIds,
    teamNames,
    athleteIds,
    coachAthletes: Array.from(athleteByKey.values()),
    coachTeams,
  };

  serverCache.set(cacheKey, scope, 30, ['teams', 'athletes', 'coaches']);
  return scope;
}

/**
 * Checks whether a single player/metric entry belongs to the coach's managed teams or athletes.
 */
export function isPlayerInCoachScope(player: any, scope: CoachScope, matchData?: any): boolean {
  if (!player || typeof player !== 'object') return false;

  const pName = String(
    player.player_name ||
    player.full_name ||
    player.name ||
    player.athlete_name ||
    `${player.first_name || ''} ${player.last_name || ''}`
  ).trim();
  const hasExplicitName = Boolean(pName && !/^(athlete|player|unknown)$/i.test(pName));

  // 1. Direct athlete ID match (when an explicit name is present, ensure it also matches
  // a coach-managed athlete so legacy mismatched athlete_id tags don't leak non-roster names)
  const pIds = [player.athlete_id, player.user_id, player.id].filter(Boolean);
  for (const rawId of pIds) {
    const s = String(rawId).trim().toLowerCase();
    const clean = s.replace(/^ath_/, '');
    if (scope.athleteIds.has(s) || (clean && (scope.athleteIds.has(clean) || scope.athleteIds.has(`ath_${clean}`)))) {
      if (!hasExplicitName || scope.coachAthletes.length === 0) return true;
      if (scope.coachAthletes.some((ca) => doesPlayerNameMatch(pName, ca))) return true;
    }
  }

  // 2. If the coach has managed athletes in their roster, strictly require the player
  // to match one of those managed athletes (by ID or name). This guarantees opponent
  // players and non-DB placeholder names are never leaked into coach views/logs.
  if (scope.coachAthletes.length > 0) {
    if (hasExplicitName && scope.coachAthletes.some((ca) => doesPlayerNameMatch(pName, ca))) {
      return true;
    }
    return false;
  }

  // Fallback ONLY when the coach has 0 athletes in their roster yet:
  // Direct team ID / team name match on player entry
  const pTeamId = String(player.team_id || '').trim().toLowerCase();
  if (pTeamId && scope.teamIds.has(pTeamId)) {
    return true;
  }

  const pTeamName = String(player.team_name || player.team || '').trim();
  if (!isGenericTeamName(pTeamName)) {
    return doesTeamNameMatch(pTeamName, scope.teamNames);
  }

  return false;
}

/**
 * Filters a list of players / box score rows / performance metrics to ONLY those owned by the coach.
 */
export function filterPlayerListForCoach<T = any>(players: T[], scope: CoachScope, matchData?: any): T[] {
  if (!Array.isArray(players)) return [];
  return players.filter((p) => isPlayerInCoachScope(p, scope, matchData));
}

/**
 * Determines whether a match involves the coach's teams, coach's athletes, or was created/requested by the coach.
 */
export function isMatchVisibleToCoach(match: any, scope: CoachScope): boolean {
  if (!match) return false;

  // 1. Direct coach ownership / assignment
  const directCoachFields = [
    match.logged_by_coach_id,
    match.coach_id,
    match.created_by,
    match.requested_by_coach_id,
  ].filter(Boolean);
  if (directCoachFields.some((c) => scope.possibleCoachIds.includes(String(c)))) {
    return true;
  }
  if (Array.isArray(match.assigned_coaches) && match.assigned_coaches.some((c: any) => scope.possibleCoachIds.includes(String(c)))) {
    return true;
  }
  if (Array.isArray(match.coaching_staff) && match.coaching_staff.some((c: any) => scope.possibleCoachIds.includes(String(c)))) {
    return true;
  }

  // 2. Team ID ownership
  const matchTeamIds = [match.team_id, match.home_team_id, match.away_team_id].filter(Boolean);
  if (matchTeamIds.some((id) => scope.teamIds.has(String(id).trim().toLowerCase()))) {
    return true;
  }

  // 3. Team name ownership
  const matchTeamNames = [
    match.home_team_name,
    match.home_team,
    match.away_team_name,
    match.away_team,
    match.opponent_team_name,
    ...(Array.isArray(match.participating_teams) ? match.participating_teams : []),
  ].filter(Boolean);
  if (matchTeamNames.some((name) => doesTeamNameMatch(String(name), scope.teamNames))) {
    return true;
  }

  // 4. Athlete participation ownership
  const rosterIds = [
    ...(Array.isArray(match.roster_athletes) ? match.roster_athletes : []),
    ...(Array.isArray(match.rosterAthletes) ? match.rosterAthletes : []),
    ...(Array.isArray(match.home_roster_athletes) ? match.home_roster_athletes : []),
    ...(Array.isArray(match.away_roster_athletes) ? match.away_roster_athletes : []),
    ...(Array.isArray(match.athlete_ids) ? match.athlete_ids : []),
  ];
  for (const rawId of rosterIds) {
    const id = typeof rawId === 'object' ? (rawId?.athlete_id || rawId?.user_id || rawId?.id) : rawId;
    if (!id) continue;
    const s = String(id).trim().toLowerCase();
    const clean = s.replace(/^ath_/, '');
    if (scope.athleteIds.has(s) || (clean && (scope.athleteIds.has(clean) || scope.athleteIds.has(`ath_${clean}`)))) {
      return true;
    }
  }

  const playerLists = [
    match.player_stats,
    match.playerStats,
    match.box_score_summary,
    match.race_results,
    match.leaderboard_entries,
  ];
  for (const list of playerLists) {
    if (Array.isArray(list) && list.some((p: any) => isPlayerInCoachScope(p, scope, match))) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the list of team names the coach actually owns within a specific match.
 */
export function getCoachTeamsInMatch(match: any, scope: CoachScope): string[] {
  const result = new Set<string>();
  const candidates = [
    match?.home_team_name,
    match?.home_team,
    match?.away_team_name,
    match?.away_team,
    match?.opponent_team_name,
    ...(Array.isArray(match?.participating_teams) ? match.participating_teams : []),
  ];

  candidates.forEach((name) => {
    if (name && doesTeamNameMatch(String(name), scope.teamNames)) {
      result.add(String(name).trim());
    }
  });

  // Also inspect team_name fields inside player_stats for athletes belonging to this coach
  const pList = Array.isArray(match?.player_stats)
    ? match.player_stats
    : Array.isArray(match?.playerStats)
      ? match.playerStats
      : [];
  pList.forEach((p: any) => {
    if (isPlayerInCoachScope(p, scope, match)) {
      const pt = String(p.team_name || p.team || '').trim();
      if (!isGenericTeamName(pt)) result.add(pt);
    }
  });

  if (result.size === 0) {
    scope.coachTeams.forEach((t) => {
      if (t.team_name && !isGenericTeamName(t.team_name)) {
        result.add(t.team_name);
      }
    });
  }

  return Array.from(result);
}

/**
 * Returns a copy of a Match_Logs object strictly scoped to ONLY the coach's players & teams,
 * plus per-coach scoresheet request state if available.
 */
export function filterMatchForCoach(match: any, scope: CoachScope, coachRequest?: any): any {
  if (!match) return match;

  const filtered = { ...match };

  if (Array.isArray(match.player_stats)) {
    filtered.player_stats = filterPlayerListForCoach(match.player_stats, scope, match);
  }
  if (Array.isArray(match.playerStats)) {
    filtered.playerStats = filterPlayerListForCoach(match.playerStats, scope, match);
  }
  if (Array.isArray(match.box_score_summary)) {
    filtered.box_score_summary = filterPlayerListForCoach(match.box_score_summary, scope, match);
  }
  if (Array.isArray(match.race_results)) {
    filtered.race_results = filterPlayerListForCoach(match.race_results, scope, match);
  }
  if (Array.isArray(match.leaderboard_entries)) {
    filtered.leaderboard_entries = filterPlayerListForCoach(match.leaderboard_entries, scope, match);
  }
  if (Array.isArray(match.participating_teams)) {
    const ownTeams = match.participating_teams.filter((t: any) => doesTeamNameMatch(String(t), scope.teamNames));
    filtered.participating_teams = ownTeams.length > 0 ? ownTeams : getCoachTeamsInMatch(match, scope);
  }
  if (match.scoresheet_data && typeof match.scoresheet_data === 'object') {
    filtered.scoresheet_data = {
      ...match.scoresheet_data,
      ...(Array.isArray(match.scoresheet_data.player_summary)
        ? { player_summary: filterPlayerListForCoach(match.scoresheet_data.player_summary, scope, match) }
        : {}),
      ...(Array.isArray(match.scoresheet_data.team_scores)
        ? {
          team_scores: match.scoresheet_data.team_scores.filter((ts: any) =>
            doesTeamNameMatch(String(ts?.team || ts?.team_name || ''), scope.teamNames)
          ),
        }
        : {}),
    };
  }
  if (match.parsed_tables && typeof match.parsed_tables === 'object') {
    filtered.parsed_tables = {
      ...match.parsed_tables,
      ...(Array.isArray(match.parsed_tables.player_summary)
        ? { player_summary: filterPlayerListForCoach(match.parsed_tables.player_summary, scope, match) }
        : {}),
    };
  }

  const filterRosterIds = (arr: any[]) =>
    arr.filter((rawId: any) => {
      const id = typeof rawId === 'object' ? (rawId?.athlete_id || rawId?.user_id || rawId?.id) : rawId;
      if (!id) return false;
      const s = String(id).trim().toLowerCase();
      const clean = s.replace(/^ath_/, '');
      return scope.athleteIds.has(s) || (clean && (scope.athleteIds.has(clean) || scope.athleteIds.has(`ath_${clean}`)));
    });

  if (Array.isArray(match.roster_athletes)) {
    filtered.roster_athletes = filterRosterIds(match.roster_athletes);
  }
  if (Array.isArray(match.rosterAthletes)) {
    filtered.rosterAthletes = filterRosterIds(match.rosterAthletes);
  }
  if (Array.isArray(match.home_roster_athletes)) {
    filtered.home_roster_athletes = filterRosterIds(match.home_roster_athletes);
  }
  if (Array.isArray(match.away_roster_athletes)) {
    filtered.away_roster_athletes = filterRosterIds(match.away_roster_athletes);
  }

  // Expose coach's scoped teams/players metadata for UI headers
  filtered.coach_scoped_teams = getCoachTeamsInMatch(match, scope);

  // Per-coach request isolation:
  // If a coachRequest doc exists for this coach & match, prioritize its status & scoresheetUrl.
  // If this is an official match created by an Official and this coach has NOT had a request fulfilled,
  // do not leak another coach's fulfilled status or global official scoresheet_url before request approval.
  if (coachRequest) {
    const reqStatus = String(coachRequest.status || '').toLowerCase();
    if (reqStatus === 'fulfilled' || reqStatus === 'accepted') {
      filtered.audit_status = 'REQUEST GRANTED';
      filtered.verification_status = 'Certify';
      filtered.is_certified = true;
      filtered.scoresheet_url = coachRequest.scoresheetUrl || coachRequest.scoresheet_url || filtered.scoresheet_url;
      filtered.scoresheetUrl = filtered.scoresheet_url;
    } else if (reqStatus === 'pending') {
      filtered.audit_status = 'PENDING REQUEST';
      filtered.verification_status = 'Pending';
      filtered.is_certified = false;
      delete filtered.scoresheet_url;
      delete filtered.scoresheetUrl;
    } else if (reqStatus === 'rejected') {
      filtered.audit_status = 'NOT REQUESTED';
      filtered.verification_status = 'Rejected';
      filtered.is_certified = false;
      delete filtered.scoresheet_url;
      delete filtered.scoresheetUrl;
    }
  } else if (match.is_official === true && !scope.possibleCoachIds.includes(String(match.logged_by_coach_id || ''))) {
    // Coach hasn't requested or been granted this official match's scoresheet yet
    filtered.audit_status = 'NOT REQUESTED';
    filtered.verification_status = 'Unrequested';
    filtered.is_certified = false;
    delete filtered.scoresheet_url;
    delete filtered.scoresheetUrl;
  }

  return filtered;
}
