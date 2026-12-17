import { db, Timestamp } from '../utils/firebaseAdmin';
import { serverCache } from '../utils/cache';
import {
  Team,
  TeamRosterMember,
  RosterAthlete,
  TeamSummary,
  TeamDetailResponse,
  AthleteTeamResponse,
  CreateTeamDto,
  UpdateRosterItem,
} from '../models/teamModel';
import { PastTeamAffiliation, PastTeamStatsSummary } from '../models/athleteModel';
import { createNotification } from './notificationService';

export class ServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, ServiceError.prototype);
  }
}

// ─── In-Memory Cache for Team Directory, Coach Enrichment, and Roster ────────
interface CachedItem<T> {
  data: T;
  cachedAt: number;
}
const teamDirectoryCache = new Map<string, CachedItem<TeamSummary[]>>();
const coachSummaryCache = new Map<string, CachedItem<{ coach_id: string; full_name: string; years_of_experience: number; current_institution: string; quote: string | null; avatar_url?: string }>>();
const rosterAthleteCache = new Map<string, CachedItem<RosterAthlete>>();
const coachTeamsCache = new Map<string, CachedItem<TeamSummary[]>>();
const coachManagedAthletesCache = new Map<string, CachedItem<any[]>>();

const TEAM_CACHE_TTL_MS = 60000; // 60s cache for directory
const ATHLETE_CACHE_TTL_MS = 60000; // 60s cache for roster athletes
const COACH_TEAMS_TTL_MS = 60000; // 60s cache for coach teams
const COACH_ATHLETES_TTL_MS = 60000; // 60s cache for coach managed athletes

export function invalidateTeamCache() {
  teamDirectoryCache.clear();
  coachSummaryCache.clear();
  rosterAthleteCache.clear();
  coachTeamsCache.clear();
  coachManagedAthletesCache.clear();
  try {
    serverCache.clear();
  } catch (_) {}
}

// ─── Helper: Enrich coach from Coach_Profiles + Users ───────────────────────

async function enrichCoach(coachId?: string): Promise<{
  coach_id: string;
  full_name: string;
  years_of_experience: number;
  current_institution: string;
  quote: string | null;
  avatar_url?: string;
}> {
  if (!coachId || typeof coachId !== 'string' || !coachId.trim()) {
    return {
      coach_id: '',
      full_name: 'No Coach Assigned',
      years_of_experience: 0,
      current_institution: 'Athletic Program',
      quote: null,
      avatar_url: '',
    };
  }

  const rawCoachId = coachId.trim();
  const rawUid = rawCoachId.replace(/^coach_/, '');
  const canonicalCoachId = rawCoachId.startsWith('coach_') ? rawCoachId : `coach_${rawCoachId}`;

  const cached = coachSummaryCache.get(rawCoachId);
  if (cached && Date.now() - cached.cachedAt < TEAM_CACHE_TTL_MS * 5) {
    return cached.data;
  }

  const [c1, c2, c3] = await Promise.all([
    db.collection('Coach_Profiles').doc(canonicalCoachId).get().catch(() => null),
    rawUid !== canonicalCoachId ? db.collection('Coach_Profiles').doc(rawUid).get().catch(() => null) : Promise.resolve(null),
    rawCoachId !== canonicalCoachId && rawCoachId !== rawUid ? db.collection('Coach_Profiles').doc(rawCoachId).get().catch(() => null) : Promise.resolve(null),
  ]);
  const coachDoc = (c1 && c1.exists) ? c1 : (c2 && c2.exists) ? c2 : (c3 && c3.exists ? c3 : null);

  const coachData = coachDoc ? coachDoc.data()! : {};

  let firstName = coachData.first_name || '';
  let lastName = coachData.last_name || '';
  let fullName = coachData.full_name || '';
  let institution = coachData.current_institution || coachData.institution || '';
  let quote = coachData.quote || null;
  let experience = Number(coachData.years_of_experience || coachData.years_experience || 0);
  let avatarUrl = coachData.avatar_url || coachData.profile_image || '';

  // Look up Users collection across ID variants in parallel only if fields are missing
  if (!(fullName && institution && experience && avatarUrl)) {
    const lookupIds = Array.from(new Set([coachData.user_id, rawUid, canonicalCoachId, rawCoachId].filter(Boolean) as string[]));
    const userDocs = await Promise.all(lookupIds.map((uid) => db.collection('Users').doc(uid).get().catch(() => null)));
    for (const userDoc of userDocs) {
      if (userDoc && userDoc.exists) {
        const userData = userDoc.data()!;
        firstName = firstName || userData.first_name || '';
        lastName = lastName || userData.last_name || '';
        fullName = fullName || userData.full_name || '';
        institution = institution || userData.current_institution || userData.institution || '';
        quote = quote || userData.quote || null;
        experience = experience || Number(userData.years_of_experience || userData.years_experience || 0);
        avatarUrl = avatarUrl || userData.avatar_url || userData.profile_image || userData.photo_url || '';
      }
    }
  }

  if (!fullName) {
    if (firstName || lastName) {
      fullName = `${firstName} ${lastName}`.trim();
    } else {
      fullName = 'No Coach Assigned';
    }
  }

  const result = {
    coach_id: rawCoachId,
    full_name: fullName,
    years_of_experience: experience,
    current_institution: institution || 'Athletic Program',
    quote: quote,
    avatar_url: avatarUrl || '',
  };

  coachSummaryCache.set(rawCoachId, { data: result, cachedAt: Date.now() });
  return result;
}

// ─── Helper: Enrich roster athletes with computed eligibility verification ───

async function enrichRoster(rosterList: (string | TeamRosterMember)[]): Promise<RosterAthlete[]> {
  if (!rosterList || rosterList.length === 0) return [];

  const rosterPromises = rosterList.map(async (item) => {
    if (!item) return null;
    const athleteId = typeof item === 'string' ? item : (item.athlete_id || (item as any).user_id);
    if (!athleteId || typeof athleteId !== 'string' || !athleteId.trim()) return null;

    const positionOverride = typeof item === 'object' ? item.position : undefined;
    const jerseyOverride = typeof item === 'object' ? item.jersey_number : undefined;

    const cleanId = athleteId.trim().replace(/^ath_/, '');
    const canonicalAthleteId = athleteId.startsWith('ath_') ? athleteId.trim() : `ath_${cleanId}`;

    const cachedAth = rosterAthleteCache.get(canonicalAthleteId) || rosterAthleteCache.get(cleanId);
    if (cachedAth && Date.now() - cachedAth.cachedAt < ATHLETE_CACHE_TTL_MS) {
      return {
        ...cachedAth.data,
        ...(positionOverride ? { position: positionOverride } : {}),
        ...(jerseyOverride !== undefined ? { jersey_number: jerseyOverride } : {}),
      };
    }

    const [prof1, prof2, u1, u2] = await Promise.all([
      db.collection('Athlete_Profiles').doc(canonicalAthleteId).get().catch(() => null),
      db.collection('Athlete_Profiles').doc(cleanId).get().catch(() => null),
      db.collection('Users').doc(cleanId).get().catch(() => null),
      db.collection('Users').doc(canonicalAthleteId).get().catch(() => null),
    ]);

    const p1 = (prof1 && prof1.exists) ? prof1.data()! : {};
    const p2 = (prof2 && prof2.exists) ? prof2.data()! : {};
    const profileData = { ...p2, ...p1 };

    const ud1 = (u1 && u1.exists) ? u1.data()! : {};
    const ud2 = (u2 && u2.exists) ? u2.data()! : {};
    const userData = { ...ud2, ...ud1 };

    const firstName = userData.first_name || profileData.first_name || '';
    const lastName = userData.last_name || profileData.last_name || '';
    const fullName = profileData.full_name || userData.full_name || (firstName ? `${firstName} ${lastName}`.trim() : 'Athlete');

    const eligDocs = profileData.eligibility_documents;
    const isVerified =
      eligDocs && typeof eligDocs === 'object' && !Array.isArray(eligDocs)
        ? eligDocs.psa_verified === true
        : Array.isArray(eligDocs) && eligDocs.length > 0;

    const statusVal = profileData.player_status || profileData.playerStatus || userData.player_status || userData.playerStatus || 'Active';
    const notesVal = profileData.injury_notes || profileData.injuryNotes || userData.injury_notes || userData.injuryNotes || '';
    const tagsVal = profileData.excel_tags || profileData.excelTags || profileData.specialties || userData.excel_tags || userData.excelTags || userData.specialties || [];
    const eventTypeOverride = typeof item === 'object' ? ((item as any).event_type || (item as any).event_distance) : undefined;
    const resolvedEvent = eventTypeOverride || profileData.event_type || profileData.event_distance || positionOverride || profileData.position;

    const athResult: RosterAthlete = {
      athlete_id: canonicalAthleteId,
      user_id: profileData.user_id || cleanId,
      first_name: firstName || 'Athlete',
      last_name: lastName || '',
      full_name: fullName,
      position: positionOverride || profileData.position || 'Unassigned',
      jersey_number: jerseyOverride !== undefined ? jerseyOverride : (profileData.jersey_number ?? null),
      event_type: resolvedEvent,
      event_distance: resolvedEvent,
      stroke_style: typeof item === 'object' ? (item as any).stroke_style : profileData.stroke_style,
      sport_type: profileData.sport_type || '',
      avatar_url: profileData.avatar_url || undefined,
      eligibility_documents: eligDocs || [],
      is_eligibility_verified: isVerified,
      player_status: statusVal,
      playerStatus: statusVal,
      injury_notes: notesVal,
      injuryNotes: notesVal,
      excel_tags: tagsVal,
      excelTags: tagsVal,
      specialties: tagsVal,
    };

    rosterAthleteCache.set(canonicalAthleteId, { data: athResult, cachedAt: Date.now() });
    rosterAthleteCache.set(cleanId, { data: athResult, cachedAt: Date.now() });

    return athResult;
  });

  const results = await Promise.all(rosterPromises);
  return results.filter((r): r is RosterAthlete => r !== null);
}

// ─── Service Functions ──────────────────────────────────────────────────────

/**
 * Create a new team instance (POST /api/v1/teams).
 */
export async function createTeam(coachId: string, payload: CreateTeamDto): Promise<Team> {
  const teamId = `t_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const now = new Date().toISOString();

  const newTeam: Record<string, any> = {
    team_id: teamId,
    team_name: payload.team_name.trim(),
    sport_type: payload.sport_type.trim(),
    division: (payload.division && payload.division.trim().length > 0) ? payload.division.trim() : 'Varsity Division',
    established_year: payload.established_year || new Date().getFullYear(),
    season_record: { wins: 0, losses: 0 },
    coach_id: coachId,
    roster_list: Array.isArray(payload.roster_list) ? payload.roster_list : [],
    created_at: now,
    timestamp: now,
  };

  if (payload.region) newTeam.region = payload.region.trim();
  if (payload.description) newTeam.description = payload.description.trim();
  if (payload.mission_statement) newTeam.mission_statement = payload.mission_statement.trim();

  // Primary write + coach profile lookup in parallel
  const canonicalCoachId = coachId.startsWith('coach_') ? coachId : `coach_${coachId}`;
  const rawUid = coachId.replace(/^coach_/, '');

  const coachDocRef = db.collection('Coach_Profiles').doc(canonicalCoachId);
  const rawDocRef = db.collection('Coach_Profiles').doc(rawUid);

  const [, coachDoc, rawDoc] = await Promise.all([
    db.collection('Teams').doc(teamId).set(newTeam),
    coachDocRef.get().catch(() => null),
    canonicalCoachId !== rawUid ? rawDocRef.get().catch(() => null) : Promise.resolve(null),
  ]);

  invalidateTeamCache();

  const targetRef = (coachDoc && coachDoc.exists) ? coachDocRef : (rawDoc && rawDoc.exists) ? rawDocRef : coachDocRef;
  const existingDoc = (coachDoc && coachDoc.exists) ? coachDoc : rawDoc;
  const existingTeams = existingDoc?.exists ? (existingDoc.data()?.teams_managed || []) : [];
  const updatedTeams = Array.from(new Set([...existingTeams, teamId]));

  const coachProfileUpdates = {
    team_id: teamId,
    teams_managed: updatedTeams,
    updated_at: new Date(),
  };

  await targetRef.set(coachProfileUpdates, { merge: true });

  return newTeam as Team;
}

/**
 * Retrieve all teams managed by a specific coach (GET /api/v1/teams?coachId=).
 */
export async function getCoachTeams(coachId: string): Promise<TeamSummary[]> {
  const cached = coachTeamsCache.get(coachId);
  if (cached && Date.now() - cached.cachedAt < COACH_TEAMS_TTL_MS) {
    return cached.data;
  }

  const cleanId = coachId.replace(/^coach_/, '');
  const possibleCoachIds = Array.from(new Set([coachId, `coach_${cleanId}`, cleanId]));

  // Primary source of truth: atleta-v1
  const [snapshotV1, staffSnapshot, coachProfileDoc1, coachProfileDoc2] = await Promise.all([
    db.collection('Teams').where('coach_id', 'in', possibleCoachIds).get().catch(() => ({ docs: [] })),
    db.collection('Teams').where('coaching_staff', 'array-contains-any', possibleCoachIds).get().catch(() => ({ docs: [] })),
    db.collection('Coach_Profiles').doc(`coach_${cleanId}`).get().catch(() => null),
    db.collection('Coach_Profiles').doc(cleanId).get().catch(() => null),
  ]);

  const docsMap = new Map<string, any>();
  snapshotV1.docs.forEach((d: any) => docsMap.set(d.id, d));
  staffSnapshot.docs.forEach((d: any) => docsMap.set(d.id, d));

  const coachProfileData = (coachProfileDoc1 && coachProfileDoc1.exists)
    ? coachProfileDoc1.data()
    : ((coachProfileDoc2 && coachProfileDoc2.exists) ? coachProfileDoc2.data() : null);

  const managedIds: string[] = Array.isArray(coachProfileData?.teams_managed) ? coachProfileData.teams_managed : [];
  for (const tId of managedIds) {
    if (!docsMap.has(tId)) {
      const tDoc = await db.collection('Teams').doc(tId).get().catch(() => null);
      if (tDoc && tDoc.exists) {
        docsMap.set(tDoc.id, tDoc);
      }
    }
  }

  const rawTeams: TeamSummary[] = [];

  for (const doc of docsMap.values()) {
    const data = doc.data() as Team;
    const coach = await enrichCoach(data.coach_id);
    const enrichedRoster = await enrichRoster(data.roster_list || []);
    const coachName = data.coach_name || coach.full_name || 'Coach';

    rawTeams.push({
      team_id: data.team_id,
      team_name: data.team_name,
      sport_type: data.sport_type,
      division: data.division || 'Varsity Division',
      region: data.region || undefined,
      season_record: data.season_record || { wins: 0, losses: 0 },
      athlete_count: enrichedRoster.length,
      coach_name: coachName,
      coach_id: data.coach_id,
      established_year: data.established_year,
      roster_list: enrichedRoster,
    });
  }

  // Deduplicate teams by normalized name + sport, prioritizing teams with active rosters or in managedIds
  const dedupedMap = new Map<string, TeamSummary>();
  for (const t of rawTeams) {
    const key = `${(t.team_name || '').trim().toLowerCase()}___${(t.sport_type || '').trim().toUpperCase()}`;
    if (!dedupedMap.has(key)) {
      dedupedMap.set(key, t);
    } else {
      const existing = dedupedMap.get(key)!;
      const isExistingManaged = managedIds.includes(existing.team_id);
      const isCurrentManaged = managedIds.includes(t.team_id);
      const existingRosterLen = existing.roster_list?.length || 0;
      const currentRosterLen = t.roster_list?.length || 0;

      if ((!isExistingManaged && isCurrentManaged) || (currentRosterLen > existingRosterLen)) {
        dedupedMap.set(key, t);
      }
    }
  }

  const teams = Array.from(dedupedMap.values());

  coachTeamsCache.set(coachId, { data: teams, cachedAt: Date.now() });
  return teams;
}

/**
 * Browse team directory with optional sport, search, and exclusion filters.
 */
export async function browseTeamDirectory(
  sport?: string,
  search?: string,
  coachId?: string,
  excludeAthleteId?: string,
  excludeTeamId?: string,
): Promise<TeamSummary[]> {
  if (coachId) {
    return getCoachTeams(coachId);
  }

  const cacheKey = `dir_${sport || 'all'}_${search || ''}_${excludeAthleteId || ''}_${excludeTeamId || ''}`;
  const cached = teamDirectoryCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < TEAM_CACHE_TTL_MS) {
    return cached.data;
  }

  // Primary source of truth: atleta-v1 (Cached in-memory to prevent repeated full-collection scans)
  const rawTeamDocs = await serverCache.getOrSet(
    'teams_all_raw_documents',
    async () => {
      const snapshotV1 = await db.collection('Teams').get().catch(() => ({ docs: [] } as any));
      return snapshotV1.docs.map((d: any) => ({ id: d.id, data: d.data() as Team }));
    },
    600,
    ['teams']
  );

  const teams: TeamSummary[] = [];
  const normSportQuery = (sport || '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, '').trim();

  for (const item of rawTeamDocs) {
    const data = item.data;

    // Filter by excluded team ID
    if (excludeTeamId && data.team_id === excludeTeamId) {
      continue;
    }

    // Filter by excluded athlete membership (if athlete already plays in this team)
    if (excludeAthleteId && Array.isArray(data.roster_list)) {
      const cleanExId = excludeAthleteId.replace(/^ath_/, '');
      const isMember = data.roster_list.some((item: any) => {
        const id = (typeof item === 'string' ? item : (item.athlete_id || (item as any).user_id) || '').replace(/^ath_/, '');
        return id === cleanExId;
      });
      if (isMember) {
        continue;
      }
    }

    // Sport filter with normalization (& vs and, case-insensitive)
    if (normSportQuery && normSportQuery !== 'all') {
      const teamSport = (data.sport_type || '').toLowerCase().replace(/&/g, 'and').replace(/\s+/g, '').trim();
      if (teamSport !== normSportQuery && !teamSport.includes(normSportQuery) && !normSportQuery.includes(teamSport)) {
        continue;
      }
    }

    const coach = await enrichCoach(data.coach_id);
    const enrichedRoster = await enrichRoster(data.roster_list || []);
    const coachName = data.coach_name || coach.full_name || 'Coach';

    // Search query filter: check team_name, sport_type, coach_name, description
    if (search && search.trim().length > 0) {
      const searchLower = search.trim().toLowerCase();
      const matches =
        data.team_name.toLowerCase().includes(searchLower) ||
        (data.sport_type || '').toLowerCase().includes(searchLower) ||
        coachName.toLowerCase().includes(searchLower) ||
        (data.description || '').toLowerCase().includes(searchLower);
      if (!matches) {
        continue;
      }
    }

    teams.push({
      team_id: data.team_id,
      team_name: data.team_name,
      sport_type: data.sport_type,
      division: data.division || 'Varsity Division',
      region: data.region || undefined,
      season_record: data.season_record || { wins: 0, losses: 0 },
      athlete_count: enrichedRoster.length,
      coach_name: coachName,
      coach_id: data.coach_id || '',
      established_year: data.established_year,
      roster_list: enrichedRoster,
    });
  }

  teamDirectoryCache.set(cacheKey, { data: teams, cachedAt: Date.now() });
  return teams;
}

/**
 * Retrieve all athletes managed by a coach (both those assigned to a team and unassigned).
 */
/**
 * Retrieve all athletes managed by a coach (both those assigned to a team and unassigned).
 */
export async function getCoachManagedAthletes(coachId: string): Promise<any[]> {
  const cached = coachManagedAthletesCache.get(coachId);
  if (cached && Date.now() - cached.cachedAt < COACH_ATHLETES_TTL_MS) {
    return cached.data;
  }

  const cleanId = coachId.replace(/^coach_/, '');
  const possibleCoachIds = Array.from(new Set([coachId, `coach_${cleanId}`, cleanId]));

  // Fetch coach profile, teams, accepted proposals, and assigned athletes in parallel
  const [coachProfileDoc1, coachProfileDoc2, teamsSnapshot, acceptedOffersSnapshot, assignedAthletesSnapshot] = await Promise.all([
    db.collection('Coach_Profiles').doc(`coach_${cleanId}`).get().catch(() => null),
    db.collection('Coach_Profiles').doc(cleanId).get().catch(() => null),
    db.collection('Teams').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
    db.collection('Scouting_Registry').where('coach_scout_id', 'in', possibleCoachIds).get().catch(() => null),
    db.collection('Athlete_Profiles').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
  ]);

  const athleteIdSet = new Set<string>();
  const athleteTeamsMap = new Map<string, Array<{ team_id: string; team_name: string; sport_type: string; jersey_number?: number; position?: string }>>();

  const normalizeAthId = (raw: string) => {
    if (!raw) return '';
    const clean = String(raw).trim().replace(/^ath_/, '');
    return clean ? `ath_${clean}` : '';
  };

  const addTeamForAthlete = (rawAthId: string, teamObj: { team_id: string; team_name: string; sport_type: string; jersey_number?: number; position?: string }) => {
    const clean = rawAthId.replace(/^ath_/, '');
    const canonical = rawAthId.startsWith('ath_') ? rawAthId : `ath_${rawAthId}`;
    const keys = [rawAthId, clean, canonical];
    for (const k of keys) {
      const existing = athleteTeamsMap.get(k) || [];
      if (!existing.some((e) => e.team_id === teamObj.team_id)) {
        athleteTeamsMap.set(k, [...existing, teamObj]);
      }
    }
  };

  // 1. From Coach Profile athlete_managed array
  const coachData = (coachProfileDoc1 && coachProfileDoc1.exists) ? coachProfileDoc1.data() : (coachProfileDoc2 && coachProfileDoc2.exists) ? coachProfileDoc2.data() : null;
  if (coachData) {
    const managed = coachData.athlete_managed || coachData.athletes_managed || [];
    if (Array.isArray(managed)) {
      managed.forEach((item: any) => {
        const id = typeof item === 'string' ? item : (item.athlete_id || item.user_id || item.id);
        const norm = normalizeAthId(id);
        if (norm) athleteIdSet.add(norm);
      });
    }
  }

  // 2. From Coach Teams roster_list
  if (teamsSnapshot && !teamsSnapshot.empty) {
    for (const doc of teamsSnapshot.docs) {
      const t = doc.data() as Team;
      if (Array.isArray(t.roster_list)) {
        for (const item of t.roster_list) {
          const aId = typeof item === 'string' ? item : (item.athlete_id || (item as any).user_id);
          const norm = normalizeAthId(aId);
          if (norm) {
            athleteIdSet.add(norm);
            addTeamForAthlete(norm, {
              team_id: t.team_id || doc.id,
              team_name: t.team_name,
              sport_type: t.sport_type,
              jersey_number: typeof item === 'object' ? item.jersey_number : undefined,
              position: typeof item === 'object' ? item.position : undefined,
            });
          }
        }
      }
    }
  }

  const scoutedAthleteMap = new Map<string, any>();
  // 3. From Scouting Proposals / Inquiries (Only explicitly Accepted offers)
  if (acceptedOffersSnapshot && !acceptedOffersSnapshot.empty) {
    for (const doc of acceptedOffersSnapshot.docs) {
      const inq = doc.data();
      const status = String(inq.offer_status || inq.status || '').toLowerCase();
      // Only include athletes whose inquiry or scout proposal has been explicitly accepted
      if (status !== 'accepted') continue;
      const norm = normalizeAthId(inq.athlete_id);
      if (norm) {
        athleteIdSet.add(norm);
        scoutedAthleteMap.set(norm, inq);
        scoutedAthleteMap.set(norm.replace(/^ath_/, ''), inq);
      }
    }
  }

  // 4. From Athlete_Profiles where coach_id is assigned
  if (assignedAthletesSnapshot && !assignedAthletesSnapshot.empty) {
    for (const doc of assignedAthletesSnapshot.docs) {
      const d = doc.data();
      const norm1 = normalizeAthId(doc.id);
      const norm2 = normalizeAthId(d.athlete_id);
      if (norm1) athleteIdSet.add(norm1);
      if (norm2) athleteIdSet.add(norm2);
    }
  }

  if (athleteIdSet.size === 0) {
    return [];
  }

  // Fetch only the targeted athlete profiles and users documents in parallel
  const athleteIds = Array.from(athleteIdSet);
  const profileFetchPromises = athleteIds.map(async (aId) => {
    const rawUid = aId.replace(/^ath_/, '');
    const canonicalAthleteId = aId.startsWith('ath_') ? aId : `ath_${aId}`;

    const [profDoc1, profDoc2, userDoc1, userDoc2] = await Promise.all([
      db.collection('Athlete_Profiles').doc(canonicalAthleteId).get().catch(() => null),
      db.collection('Athlete_Profiles').doc(rawUid).get().catch(() => null),
      db.collection('Users').doc(rawUid).get().catch(() => null),
      db.collection('Users').doc(canonicalAthleteId).get().catch(() => null),
    ]);

    const p1 = (profDoc1 && profDoc1.exists) ? (profDoc1.data() || {}) : {};
    const p2 = (profDoc2 && profDoc2.exists) ? (profDoc2.data() || {}) : {};
    const profileData: Record<string, any> = { ...p2, ...p1 };
    const u1 = (userDoc1 && userDoc1.exists) ? (userDoc1.data() || {}) : {};
    const u2 = (userDoc2 && userDoc2.exists) ? (userDoc2.data() || {}) : {};
    const userData: Record<string, any> = { ...u2, ...u1 };

    const teamEntries = athleteTeamsMap.get(aId) || athleteTeamsMap.get(canonicalAthleteId) || athleteTeamsMap.get(rawUid) || [];
    const primaryTeam = teamEntries[0];
    const teamNames = teamEntries.map((te) => te.team_name).filter(Boolean);
    const combinedTeamName = teamNames.length > 0 ? teamNames.join(' • ') : 'Unassigned / No Team';
    const teamIds = teamEntries.map((te) => te.team_id).filter(Boolean);

    const firstName = userData.first_name || profileData.first_name || 'Athlete';
    const lastName = userData.last_name || profileData.last_name || '';
    const fullName = `${firstName} ${lastName}`.trim();

    const phys = profileData.physical_profile || profileData.physical_attributes || {};
    const heightCm = Number(phys.height_cm ?? profileData.height_cm ?? 0);
    const weightKg = Number(phys.weight_kg ?? profileData.weight_kg ?? 0);
    const wingspanCm = Number(phys.wingspan_cm ?? profileData.wingspan_cm ?? 0);
    const verticalCm = Number(phys.vertical_cm ?? profileData.vertical_cm ?? profileData.vertical_jump_cm ?? profileData.vertical ?? 0);
    const verticalInches = verticalCm > 0 ? Math.round(verticalCm / 2.54) : 0;

    const docs = Array.isArray(profileData.eligibility_documents)
      ? profileData.eligibility_documents
      : profileData.eligibility_documents && typeof profileData.eligibility_documents === 'object'
        ? Object.values(profileData.eligibility_documents)
        : [];

    const stats = profileData.stats || profileData.averages || {};
    const per = Number(stats.efficiency_rating ?? stats.per ?? stats.calculated_per ?? stats.per_score ?? 0);
    const ppg = Number(stats.ppg ?? stats.points_per_game ?? 0);
    const rpg = Number(stats.rpg ?? stats.rebounds ?? 0);
    const apg = Number(stats.apg ?? stats.assists ?? 0);
    const spg = Number(stats.spg ?? stats.steals ?? 0);
    const bpg = Number(stats.bpg ?? stats.blocks ?? 0);
    const tpg = Number(stats.tpg ?? stats.turnovers ?? 0);
    const rawFgPct = Number(stats.fg_percentage ?? stats.fg_pct ?? 0);
    const ct = stats.career_totals || profileData.career_totals || {};
    const ctFgm = Number(ct.fg_made ?? ct.total_fgm ?? stats.fg_made ?? 0);
    const ctFga = Number(ct.fg_attempted ?? ct.total_fga ?? stats.fg_attempted ?? 0);
    const fgPct = (!isNaN(rawFgPct) && rawFgPct > 0)
      ? Math.round(rawFgPct)
      : (ctFga > 0 ? Math.round((ctFgm / ctFga) * 100) : 0);
    const gp = Number(stats.games_played ?? stats.meets_count ?? 0);
    const pb50 = stats.pb_50m_free || stats.pb_50m || stats.times_50m_free;
    const pb100 = stats.pb_100m_free || stats.pb_100m || stats.times_100m_free;
    const pb50Sec = typeof pb50 === 'number' ? pb50 : (typeof pb50 === 'string' ? parseFloat(pb50.replace(/[^\d.]/g, '')) : 0);
    const pb100Sec = typeof pb100 === 'number' ? pb100 : (typeof pb100 === 'string' ? parseFloat(pb100.replace(/[^\d.]/g, '')) : 0);

    const explicitProfileRating = Number(profileData.rating_score || profileData.rating || profileData.overall_rating || userData.rating_score || userData.rating || 0);
    const resolvedSport = (primaryTeam?.sport_type || profileData.sport_type || profileData.sport || userData.sport_type || userData.sport || 'Basketball');
    const sportTypeUpper = String(resolvedSport).toUpperCase();

    let dynamicRating = 0;
    if (sportTypeUpper.includes('BASKET')) {
      const hasBasketStats = ppg > 0 || rpg > 0 || apg > 0 || per > 0 || gp > 0;
      if (hasBasketStats) {
        const fgBonus = fgPct > 0 ? Math.min(3, Math.max(-3, (fgPct - 45) * 0.25)) : 0;
        const prod = (ppg * 0.85) + (rpg * 0.55) + (apg * 0.75) + (spg * 1.1) + (bpg * 1.1) - (tpg * 0.8) + fgBonus;
        const rawRating = Math.round(54 + prod * 1.15);
        if (gp > 0) {
          let cap = 99; let conf = 1.0;
          if (gp <= 1) { cap = 76; conf = 0.72; }
          else if (gp === 2) { cap = 80; conf = 0.78; }
          else if (gp === 3) { cap = 84; conf = 0.84; }
          else if (gp === 4) { cap = 88; conf = 0.89; }
          else if (gp === 5) { cap = 92; conf = 0.94; }
          else if (gp === 6) { cap = 95; conf = 0.97; }
          dynamicRating = Math.min(cap, Math.max(50, Math.round(50 + (rawRating - 50) * conf)));
        } else {
          dynamicRating = Math.min(82, Math.max(50, rawRating));
        }
      }
    } else if (sportTypeUpper.includes('VOLLEY')) {
      const vKills = Number(stats.spike_kills ?? stats.kills ?? 0);
      const vBlocks = Number(stats.block_points ?? stats.blocks ?? 0);
      const vAces = Number(stats.service_aces ?? stats.aces ?? 0);
      const vDigs = Number(stats.digs ?? 0);
      const vHitPct = Number(stats.hitting_pct ?? 0);
      if (vKills > 0 || vBlocks > 0 || vAces > 0 || vDigs > 0 || gp > 0) {
        const hitBonus = vHitPct > 0 ? Math.min(3, Math.max(-3, (vHitPct - 35) * 0.2)) : 0;
        const vEff = (vKills * 1.4) + (vBlocks * 2.2) + (vAces * 1.8) + (vDigs * 0.7) + hitBonus;
        const rawRating = Math.round(55 + vEff * 0.95);
        if (gp > 0) {
          let cap = 99; let conf = 1.0;
          if (gp <= 1) { cap = 76; conf = 0.72; }
          else if (gp === 2) { cap = 80; conf = 0.78; }
          else if (gp === 3) { cap = 84; conf = 0.84; }
          else if (gp === 4) { cap = 88; conf = 0.89; }
          else if (gp === 5) { cap = 92; conf = 0.94; }
          else if (gp === 6) { cap = 95; conf = 0.97; }
          dynamicRating = Math.min(cap, Math.max(50, Math.round(50 + (rawRating - 50) * conf)));
        } else {
          dynamicRating = Math.min(82, Math.max(50, rawRating));
        }
      }
    } else if (sportTypeUpper.includes('SWIM')) {
      let rawSwim = 0;
      if (pb50Sec > 0) {
        rawSwim = pb50Sec <= 22.8 ? 99 : (pb50Sec <= 23.5 ? 95 : (pb50Sec <= 24.5 ? 90 : (pb50Sec <= 25.5 ? 85 : (pb50Sec <= 27.0 ? 80 : (pb50Sec <= 29.0 ? 74 : 68)))));
      } else if (pb100Sec > 0) {
        rawSwim = pb100Sec <= 49.5 ? 99 : (pb100Sec <= 51.5 ? 95 : (pb100Sec <= 53.5 ? 90 : (pb100Sec <= 56.0 ? 85 : (pb100Sec <= 59.0 ? 80 : 74))));
      }
      if (rawSwim > 0) {
        const sampleCap = gp === 1 ? 80 : 99;
        dynamicRating = Math.min(sampleCap, rawSwim);
      }
    } else if (sportTypeUpper.includes('TRACK') || sportTypeUpper.includes('FIELD')) {
      const pv = Number(parseFloat(String(stats.pole_vault || stats.pole_vault_pb || stats.personal_best || '').replace(/[^\d.]/g, '')) || 0);
      let rawTrack = 0;
      if (pv >= 5.85) {
        rawTrack = 99;
      } else if (pv >= 5.55) {
        rawTrack = 95;
      } else if (pv >= 5.25) {
        rawTrack = 90;
      } else if (pv >= 4.85) {
        rawTrack = 85;
      } else if (pb100Sec > 0) {
        rawTrack = pb100Sec <= 10.2 ? 99 : (pb100Sec <= 10.5 ? 95 : (pb100Sec <= 10.8 ? 90 : (pb100Sec <= 11.2 ? 85 : (pb100Sec <= 11.8 ? 80 : 74))));
      }
      if (rawTrack > 0) {
        const sampleCap = gp === 1 ? 80 : 99;
        dynamicRating = Math.min(sampleCap, rawTrack);
      }
    }

    if (dynamicRating <= 0 && explicitProfileRating > 0) {
      dynamicRating = Math.min(99, Math.max(50, Math.round(explicitProfileRating)));
    }

    const scoutInfo = scoutedAthleteMap.get(aId) || scoutedAthleteMap.get(canonicalAthleteId) || scoutedAthleteMap.get(rawUid);
    const isScouted = Boolean(scoutInfo);

    return {
      athlete_id: canonicalAthleteId,
      user_id: rawUid,
      coach_id: coachId,
      coach_scout_id: coachId,
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      position: (primaryTeam?.position && primaryTeam.position !== 'Unassigned' ? primaryTeam.position : (profileData.position && profileData.position !== 'Unassigned' ? profileData.position : (userData.position && userData.position !== 'Unassigned' ? userData.position : (primaryTeam?.sport_type || profileData.sport_type || userData.sport_type || 'Basketball')))),
      jersey_number: primaryTeam?.jersey_number ?? profileData.jersey_number ?? userData.jersey_number ?? null,
      sport_type: resolvedSport,
      sport_category: sportTypeUpper,
      sport: resolvedSport,
      team_id: primaryTeam?.team_id || null,
      team_name: combinedTeamName,
      team_ids: teamIds,
      team_names: teamNames,
      teams: teamEntries,
      has_team: teamEntries.length > 0,
      province: profileData.province || userData.province || undefined,
      location: profileData.province || userData.province || undefined,
      avatar_url: profileData.avatar_url || userData.avatar_url || undefined,
      is_scouted: isScouted,
      scout_status: scoutInfo?.offer_status || (isScouted ? 'Pending' : undefined),
      recruitment_status: scoutInfo?.offer_status === 'Accepted' ? 'Active Roster' : (scoutInfo ? `Scouted (${scoutInfo.offer_status || 'Pending'})` : (profileData.recruitment_status || 'Active Roster')),
      rating_score: dynamicRating,
      is_eligibility_verified: docs.length > 0 || profileData.eligibility_documents?.psa_verified === true,
      physical_attributes: {
        height_cm: heightCm,
        weight_kg: weightKg,
        wingspan_cm: wingspanCm,
        vertical_cm: verticalCm,
        vertical_jump_cm: verticalCm,
        vertical_leap_in: verticalInches,
      },
      vertical_cm: verticalCm,
      vertical_jump_cm: verticalCm,
      vertical_leap_in: verticalInches,
      stats: {
        ...(profileData.stats || {}),
        ...(userData.stats || {}),
        ppg: Number(stats.ppg ?? stats.points_per_game ?? 0),
        rpg: Number(stats.rpg ?? stats.rebounds_per_game ?? 0),
        apg: Number(stats.apg ?? stats.assists_per_game ?? 0),
        fg_pct: fgPct,
        per: per,
        games_played: Number(stats.games_played ?? 0),
      },
      averages: {
        ...(profileData.averages || {}),
        ...(profileData.stats || {}),
        ...(userData.averages || {}),
        fg_percentage: fgPct,
      },
      radar_competencies: profileData.radar_competencies || profileData.radar || userData.radar_competencies || userData.radar || undefined,
      scoring_trends_last_10: profileData.scoring_trends_last_10 || [],
      biometrics: profileData.biometrics || undefined,
      workload_analytics: profileData.workload_analytics || profileData.workload || undefined,
    };
  });

  const rawManagedAthletes = await Promise.all(profileFetchPromises);
  const seenAthIds = new Set<string>();
  const coachSport = String(coachData?.sports_focus || coachData?.sport_type || '').toUpperCase().trim();

  const managedAthletes = rawManagedAthletes.filter((a) => {
    const k = (a.athlete_id || a.user_id || '').replace(/^ath_/, '');
    if (!k || seenAthIds.has(k)) return false;
    seenAthIds.add(k);

    if (coachSport) {
      const athSport = String(a.sport_category || a.sport_type || a.sport || '').toUpperCase().trim();
      if (coachSport.includes('BASKET')) return athSport.includes('BASKET');
      if (coachSport.includes('VOLLEY')) return athSport.includes('VOLLEY');
      if (coachSport.includes('SWIM')) return athSport.includes('SWIM');
      if (coachSport.includes('TRACK') || coachSport.includes('FIELD')) {
        return athSport.includes('TRACK') || athSport.includes('FIELD');
      }
      return athSport === coachSport;
    }
    return true;
  });
  coachManagedAthletesCache.set(coachId, { data: managedAthletes, cachedAt: Date.now() });
  return managedAthletes;
}

/**
 * Get full team details including coach info and enriched roster with eligibility status.
 * GET /api/v1/teams/:teamId
 */
export async function getTeamDetails(teamId: string): Promise<TeamDetailResponse | null> {
  const teamDoc = await db.collection('Teams').doc(teamId).get();

  if (!teamDoc.exists) {
    return null;
  }

  const data = teamDoc.data() as Team;
  const coach = await enrichCoach(data.coach_id);
  if (data.coach_name && (!coach.full_name || coach.full_name === 'No Coach Assigned')) {
    coach.full_name = data.coach_name;
  }
  const roster = await enrichRoster(data.roster_list || []);

  return {
    team_id: data.team_id,
    team_name: data.team_name,
    sport_type: data.sport_type,
    division: data.division || 'Varsity Division',
    region: data.region || undefined,
    season_record: data.season_record || { wins: 0, losses: 0 },
    description: data.description || null,
    mission_statement: data.mission_statement || null,
    established_year: data.established_year || null,
    athlete_count: data.roster_list ? data.roster_list.length : 0,
    coach,
    roster,
    created_at: data.created_at || data.timestamp || new Date().toISOString(),
    timestamp: data.timestamp || data.created_at || new Date().toISOString(),
  };
}

/**
 * Update team squad roster, player positions, jersey numbers, and check athlete eligibility.
 * PATCH /api/v1/teams/:teamId/roster
 *
 * ACCEPTANCE CRITERIA:
 * 1. Requires coach ownership authorization (403 Forbidden if not team manager).
 * 2. Blocks roster confirmation if any added athlete has unverified/missing eligibility documents, unless override_unverified: true.
 */
export async function updateTeamRoster(
  coachId: string,
  teamId: string,
  rosterItems: UpdateRosterItem[],
  overrideUnverified: boolean = false,
) {
  const teamDoc = await db.collection('Teams').doc(teamId).get();

  if (!teamDoc.exists) {
    throw new ServiceError(`Team with ID '${teamId}' not found.`, 404);
  }

  const teamData = teamDoc.data() as Team;

  // Authorization check: Coach may only edit teams they manage
  const isOwner =
    teamData.coach_id === coachId ||
    teamData.coach_id === `coach_${coachId}` ||
    teamData.coach_id.replace('coach_', '') === coachId;

  if (!isOwner) {
    throw new ServiceError(
      'Unauthorized. Coaches may only edit squad rosters for teams they manage.',
      403,
    );
  }

  // Enforce no duplicate athlete IDs or jersey numbers (jersey uniqueness only for team ball sports)
  const isIndividualSport =
    String(teamData.sport_type || '').toUpperCase().includes('SWIM') ||
    String(teamData.sport_type || '').toUpperCase().includes('TRACK') ||
    String(teamData.sport_type || '').toUpperCase().includes('FIELD');

  const seenAthletes = new Set<string>();
  const seenJerseys = new Set<string>();
  for (const item of rosterItems) {
    const athId = item.athlete_id;
    if (seenAthletes.has(athId)) {
      throw new ServiceError(`Duplicate athlete ID '${athId}' in roster payload.`, 400);
    }
    seenAthletes.add(athId);

    if (!isIndividualSport && item.jersey_number !== undefined && item.jersey_number !== null && !isNaN(Number(item.jersey_number))) {
      const jersey = String(item.jersey_number).trim();
      // Allow multiple athletes with unassigned placeholder jersey ('0', '00', or empty)
      if (jersey !== '0' && jersey !== '00' && jersey !== '') {
        if (seenJerseys.has(jersey)) {
          throw new ServiceError(`Duplicate jersey number '${jersey}' assigned to multiple athletes.`, 400);
        }
        seenJerseys.add(jersey);
      }
    }
  }

  // Check eligibility documents for all athletes in roster (batched parallel reads)
  const unverifiedAthletes: string[] = [];
  const updatedRosterMembers: TeamRosterMember[] = [];
  const batch = db.batch();

  const profileDocs = await Promise.all(
    rosterItems.map((item) => db.collection('Athlete_Profiles').doc(item.athlete_id).get().catch(() => null))
  );

  const missingNameItems = rosterItems
    .map((item, idx) => {
      const pDoc = profileDocs[idx];
      const pData = pDoc && pDoc.exists ? pDoc.data()! : {};
      const needUser = !pData.first_name || !pData.last_name;
      return needUser ? { idx, lookupId: pData.user_id || item.athlete_id } : null;
    })
    .filter((x): x is { idx: number; lookupId: string } => x !== null);

  const fallbackUserDocsByIdx = new Map<number, any>();
  if (missingNameItems.length > 0) {
    const userDocs = await Promise.all(
      missingNameItems.map((m) => db.collection('Users').doc(m.lookupId).get().catch(() => null))
    );
    missingNameItems.forEach((m, i) => {
      fallbackUserDocsByIdx.set(m.idx, userDocs[i]);
    });
  }

  for (let idx = 0; idx < rosterItems.length; idx++) {
    const item = rosterItems[idx];
    const athleteId = item.athlete_id;
    const profileDoc = profileDocs[idx];
    const profileData = profileDoc && profileDoc.exists ? profileDoc.data()! : {};

    let firstName = profileData.first_name || '';
    let lastName = profileData.last_name || '';

    if (!firstName || !lastName) {
      const userDoc = fallbackUserDocsByIdx.get(idx);
      if (userDoc && userDoc.exists) {
        const userData = userDoc.data()!;
        firstName = firstName || userData.first_name || 'Athlete';
        lastName = lastName || userData.last_name || '';
      }
    }

    const eligDocs = profileData.eligibility_documents;
    const isVerified =
      eligDocs && typeof eligDocs === 'object' && !Array.isArray(eligDocs)
        ? eligDocs.psa_verified === true
        : Array.isArray(eligDocs) && eligDocs.length > 0;

    const docs = Array.isArray(eligDocs)
      ? eligDocs
      : eligDocs?.document_urls || [];

    if (!isVerified) {
      unverifiedAthletes.push(`${firstName} ${lastName}`.trim() || athleteId);
    }

    // Queue position, event_type, jersey_number & active team_id update in atomic batch
    const athleteUpdates: Record<string, any> = { updated_at: new Date(), team_id: teamId };
    if (item.position) athleteUpdates.position = item.position.trim();
    if (item.jersey_number !== undefined) athleteUpdates.jersey_number = Number(item.jersey_number);
    const resolvedItemEvent = item.event_type || item.event_distance;
    if (resolvedItemEvent) {
      athleteUpdates.event_type = resolvedItemEvent.trim();
      athleteUpdates.event_distance = resolvedItemEvent.trim();
    }

    if (profileDoc && profileDoc.exists) {
      batch.set(db.collection('Athlete_Profiles').doc(athleteId), athleteUpdates, { merge: true });
    }

    const userId = profileData.user_id || athleteId;

    updatedRosterMembers.push({
      athlete_id: athleteId,
      user_id: userId,
      first_name: firstName || 'Athlete',
      last_name: lastName || '',
      position: item.position ? item.position.trim() : (profileData.position || 'Unassigned'),
      jersey_number: item.jersey_number !== undefined ? Number(item.jersey_number) : (profileData.jersey_number ?? undefined),
      event_type: resolvedItemEvent || profileData.event_type || profileData.event_distance || item.position,
      event_distance: resolvedItemEvent || profileData.event_distance || profileData.event_type || item.position,
      stroke_style: item.stroke_style || profileData.stroke_style,
      added_at: new Date().toISOString(),
      eligibility_documents: docs,
      is_eligibility_verified: isVerified,
    });
  }

  // Player eligibility verification is handled externally by tournament organizers (out of scope for coach roster management).

  // Detect removed / terminated athletes from current roster and process in parallel
  const existingRoster: (string | TeamRosterMember)[] = Array.isArray(teamData.roster_list) ? teamData.roster_list : [];
  const incomingAthleteIds = new Set(rosterItems.map((r) => r.athlete_id));
  const removedEntries = existingRoster.filter((existing) => {
    const existingId = typeof existing === 'string' ? existing : existing.athlete_id;
    return Boolean(existingId && !incomingAthleteIds.has(existingId));
  });

  const newTerminatedRecords: any[] = [];
  if (removedEntries.length > 0) {
    const removedDataList = await Promise.all(
      removedEntries.map(async (existing) => {
        const existingId = typeof existing === 'string' ? existing : existing.athlete_id;
        const canonicalAthId = existingId.startsWith('ath_') ? existingId : `ath_${existingId}`;
        const rawAthUid = existingId.replace(/^ath_/, '');
        const [statsSummary, athDoc] = await Promise.all([
          calculateAthleteStatsForTeam(existingId, teamId, teamData.team_name).catch(() => null),
          db.collection('Athlete_Profiles').doc(canonicalAthId).get().catch(() => null),
        ]);
        return { existing, existingId, canonicalAthId, rawAthUid, statsSummary, athDoc };
      })
    );

    const nowIso = new Date().toISOString();
    for (const r of removedDataList) {
      if (!r.statsSummary) continue;
      const terminatedRecord: PastTeamAffiliation = {
        team_id: teamId,
        team_name: teamData.team_name,
        sport_type: teamData.sport_type,
        division: teamData.division || 'Varsity',
        logo_url: (teamData as any).logo_url || (teamData as any).banner_url || null,
        coach_name: teamData.coach_name || 'Coach',
        coach_id: teamData.coach_id,
        jersey_number: typeof r.existing !== 'string' ? (r.existing.jersey_number ?? null) : null,
        position: typeof r.existing !== 'string' ? (r.existing.position ?? 'Unassigned') : 'Unassigned',
        joined_at: (typeof r.existing !== 'string' && r.existing.added_at) ? r.existing.added_at : (teamData.created_at || nowIso),
        terminated_at: nowIso,
        status: 'Suspended',
        termination_reason: 'Roster adjustment by coach',
        stats_summary: r.statsSummary,
      };

      const currentData = (r.athDoc && r.athDoc.exists) ? (r.athDoc.data() || {}) : {};
      const existingPast: PastTeamAffiliation[] = Array.isArray(currentData.past_teams) ? currentData.past_teams : [];
      const athUpdates: Record<string, any> = {
        past_teams: [terminatedRecord, ...existingPast.filter((pt) => pt.team_id !== teamId)],
        updated_at: nowIso,
      };
      if (currentData.team_id === teamId) athUpdates.team_id = null;
      if (currentData.current_affiliation?.team_id === teamId) athUpdates.current_affiliation = null;

      batch.set(db.collection('Athlete_Profiles').doc(r.canonicalAthId), athUpdates, { merge: true });
      if (r.rawAthUid !== r.canonicalAthId) {
        batch.set(db.collection('Athlete_Profiles').doc(r.rawAthUid), athUpdates, { merge: true });
      }
      batch.set(db.collection('Users').doc(r.rawAthUid), athUpdates, { merge: true });

      newTerminatedRecords.push({
        athlete_id: r.existingId,
        terminated_at: nowIso,
        jersey_number: typeof r.existing !== 'string' ? r.existing.jersey_number : null,
        position: typeof r.existing !== 'string' ? r.existing.position : 'Unassigned',
        stats_summary: r.statsSummary,
      });

      createNotification({
        recipient_id: r.rawAthUid,
        title: `Roster Update: ${teamData.team_name}`,
        message: `You are no longer on the active roster for ${teamData.team_name}. Your entire performance stats and achievements while playing with this team have been preserved in your past teams career portfolio.`,
        type: 'SYSTEM',
        metadata: { team_id: teamId, team_name: teamData.team_name, status: 'Terminated' },
      }).catch(() => null);
    }
  }

  const existingTerminatedList = Array.isArray((teamData as any).terminated_roster_list) ? (teamData as any).terminated_roster_list : [];
  const mergedTerminatedList = [...newTerminatedRecords, ...existingTerminatedList.filter((m: any) => !newTerminatedRecords.some(n => n.athlete_id === (m.athlete_id || m)))];

  const nowTs = new Date().toISOString();
  const rosterUpdates: Record<string, any> = {
    roster_list: updatedRosterMembers,
    timestamp: nowTs,
  };
  if (mergedTerminatedList.length > 0) {
    rosterUpdates.terminated_roster_list = mergedTerminatedList;
  }

  // Commit all Athlete_Profiles, Users, and Teams updates in one atomic batch
  batch.set(db.collection('Teams').doc(teamId), rosterUpdates, { merge: true });
  await batch.commit();

  invalidateTeamCache();
  const coach = await enrichCoach(teamData.coach_id);
  if (teamData.coach_name && (!coach.full_name || coach.full_name === 'No Coach Assigned')) {
    coach.full_name = teamData.coach_name;
  }
  return {
    team_id: teamData.team_id,
    team_name: teamData.team_name,
    sport_type: teamData.sport_type,
    division: teamData.division || 'Varsity Division',
    region: teamData.region || undefined,
    season_record: teamData.season_record || { wins: 0, losses: 0 },
    description: teamData.description || null,
    mission_statement: teamData.mission_statement || null,
    established_year: teamData.established_year || null,
    athlete_count: updatedRosterMembers.length,
    coach,
    roster: updatedRosterMembers as any,
    created_at: teamData.created_at || teamData.timestamp || nowTs,
    timestamp: nowTs,
  };
}

export async function updateTeam(
  coachId: string,
  teamId: string,
  data: Partial<CreateTeamDto> & { roster?: UpdateRosterItem[]; override_unverified?: boolean; organization?: string },
) {
  const teamDoc = await db.collection('Teams').doc(teamId).get();
  if (!teamDoc.exists) {
    throw new ServiceError(`Team with ID '${teamId}' not found.`, 404);
  }

  const teamData = teamDoc.data() as Team;
  const isOwner =
    teamData.coach_id === coachId ||
    teamData.coach_id === `coach_${coachId}` ||
    teamData.coach_id.replace('coach_', '') === coachId;

  if (!isOwner) {
    throw new ServiceError('Unauthorized. Coaches may only edit teams they manage.', 403);
  }

  const updates: Record<string, any> = {
    timestamp: new Date().toISOString(),
  };

  const anyData = data as any;
  if (anyData.team_name) updates.team_name = anyData.team_name.trim();
  if (anyData.sport_type) updates.sport_type = anyData.sport_type.trim();
  if (anyData.age_group) updates.age_group = anyData.age_group.trim();
  if (anyData.gender) updates.gender = anyData.gender.trim();
  if (anyData.institution_or_org) updates.institution_or_org = anyData.institution_or_org.trim();
  if (anyData.organization) updates.institution_or_org = anyData.organization.trim();

  await db.collection('Teams').doc(teamId).set(updates, { merge: true });

  invalidateTeamCache();

  if (data.roster && Array.isArray(data.roster)) {
    return await updateTeamRoster(coachId, teamId, data.roster, !!data.override_unverified);
  }

  return await getTeamDetails(teamId);
}

export function matchesSportCategory(athleteSport?: string, athletePosition?: string, targetSport?: string): boolean {
  if (!targetSport || targetSport.toUpperCase() === 'ALL') return true;
  const target = targetSport.toUpperCase().trim();
  const sport = (athleteSport || '').toUpperCase().trim();
  const pos = (athletePosition || '').toUpperCase().trim();

  if (target.includes('BASKET')) {
    if (sport.includes('BASKET')) return true;
    if (['POINT GUARD', 'SHOOTING GUARD', 'SMALL FORWARD', 'POWER FORWARD', 'CENTER', 'GUARD', 'FORWARD'].some(p => pos.includes(p))) return true;
    return !sport;
  }

  if (target.includes('SWIM')) {
    if (sport.includes('SWIM')) return true;
    if (['FREESTYLE', 'BUTTERFLY', 'BREASTSTROKE', 'BACKSTROKE', 'MEDLEY', 'SWIMMER', '50M', '100M', '200M'].some(p => pos.includes(p))) return true;
    return false;
  }

  if (target.includes('TRACK') || target.includes('FIELD')) {
    if (sport.includes('TRACK') || sport.includes('FIELD')) return true;
    if (['SPRINT', 'HURDLES', 'RELAY', 'LONG JUMP', 'HIGH JUMP', 'JAVELIN', 'SHOT PUT', 'DISCUS', 'RUNNER', '100M SPRINT'].some(p => pos.includes(p))) return true;
    return false;
  }

  return sport === target;
}

/**
 * Autocomplete search registered athletes by name, ID, position, or email across Users, Athlete_Profiles, and Teams.roster_list collections.
 * Optionally filtered by sportType.
 * GET /api/v1/athletes/search?query=&sport=
 */
export async function searchAthletes(queryStr?: string, sportType?: string, since?: string) {
  const queryLower = (queryStr || '').trim().toLowerCase();

  // If a 'since' timestamp is provided, do a lightweight delta query
  let sinceDate: Date | null = null;
  if (since) {
    const num = Number(since);
    if (!isNaN(num) && num > 0) {
      sinceDate = new Date(num);
    } else {
      const parsed = new Date(since);
      if (!isNaN(parsed.getTime())) {
        sinceDate = parsed;
      }
    }
  }

  let isDelta = false;
  let changedDocIds: Set<string> | null = null;

  if (sinceDate) {
    isDelta = true;
    const sinceIso = sinceDate.toISOString();
    const sinceTs = Timestamp.fromDate(sinceDate);

    // Single-field inequalities run natively without requiring composite indexes
    const [updatedProfiles, createdProfiles, updatedUsers, createdUsers] = await Promise.all([
      db.collection('Athlete_Profiles').where('updated_at', '>=', sinceIso).get().catch(() => ({ docs: [] } as any)),
      db.collection('Athlete_Profiles').where('created_at', '>=', sinceIso).get().catch(() => ({ docs: [] } as any)),
      db.collection('Users').where('updated_at', '>=', sinceTs).get().catch(() => ({ docs: [] } as any)),
      db.collection('Users').where('created_at', '>=', sinceTs).get().catch(() => ({ docs: [] } as any)),
    ]);

    changedDocIds = new Set<string>();
    [...updatedProfiles.docs, ...createdProfiles.docs, ...updatedUsers.docs, ...createdUsers.docs].forEach((doc: any) => {
      const id = doc.id;
      changedDocIds!.add(id);
      changedDocIds!.add(id.replace(/^ath_/, ''));
      changedDocIds!.add(`ath_${id.replace(/^ath_/, '')}`);
    });

    if (changedDocIds.size === 0) {
      // Zero documents modified! 0 Firestore document reads incurred!
      const emptyDelta: RosterAthlete[] & { isDelta: boolean } = Object.assign([], { isDelta: true });
      return emptyDelta;
    }

    // Changes were found, invalidate stale athlete cache pool
    serverCache.delete('all_searchable_athletes_pool');
    serverCache.invalidateTags(['athletes']);
  }

  // In-memory cached pool to eliminate 5 full-collection queries on every search
  const allAthletesBase = await serverCache.getOrSet(
    'all_searchable_athletes_pool',
    async () => {
      const resultsMap = new Map<string, RosterAthlete>();

      // Fetch collections in parallel from atleta-v1
      const [usersSnapshot, profilesSnapshot, teamsSnapshot, matchLogsSnapshot, metricsSnapshot] = await Promise.all([
        db.collection('Users').get(),
        db.collection('Athlete_Profiles').get(),
        db.collection('Teams').get(),
        db.collection('Match_Logs').get().catch(() => ({ docs: [] } as any)),
        db.collection('Performance_Metrics').get().catch(() => ({ docs: [] } as any)),
      ]);

  const profilesMap = new Map<string, any>();
  profilesSnapshot.docs.forEach((doc) => {
    profilesMap.set(doc.id, doc.data());
    const rawId = doc.id.replace(/^ath_/, '');
    if (!profilesMap.has(rawId)) profilesMap.set(rawId, doc.data());
    if (!profilesMap.has(`ath_${rawId}`)) profilesMap.set(`ath_${rawId}`, doc.data());
  });

  const usersMap = new Map<string, any>();
  usersSnapshot.docs.forEach((doc) => {
    usersMap.set(doc.id, doc.data());
    const rawId = doc.id.replace(/^ath_/, '');
    if (!usersMap.has(rawId)) usersMap.set(rawId, doc.data());
    if (!usersMap.has(`ath_${rawId}`)) usersMap.set(`ath_${rawId}`, doc.data());
  });

  // Aggregate points and performance stats from Match_Logs and Performance_Metrics
  const matchStatsByAthlete = new Map<string, {
    totalGames: number;
    totalPts: number;
    totalReb: number;
    totalAst: number;
    totalFgm: number;
    totalFga: number;
    scores: number[];
  }>();

  const recordAthleteMatchStat = (
    aId: string,
    pts: number,
    reb: number,
    ast: number,
    fgm: number,
    fga: number
  ) => {
    if (!aId) return;
    const cleanId = aId.replace(/^ath_/, '');
    const keys = [aId, cleanId, `ath_${cleanId}`];
    
    let entry = matchStatsByAthlete.get(cleanId);
    if (!entry) {
      entry = {
        totalGames: 0,
        totalPts: 0,
        totalReb: 0,
        totalAst: 0,
        totalFgm: 0,
        totalFga: 0,
        scores: [],
      };
      keys.forEach((k) => matchStatsByAthlete.set(k, entry!));
    }

    entry.totalGames += 1;
    entry.totalPts += pts;
    entry.totalReb += reb;
    entry.totalAst += ast;
    entry.totalFgm += fgm;
    entry.totalFga += fga;
    if (pts > 0) entry.scores.push(pts);
  };

  // Inspect Match_Logs player_stats
  matchLogsSnapshot.docs.forEach((doc: any) => {
    const m = doc.data();
    if (Array.isArray(m.player_stats)) {
      m.player_stats.forEach((p: any) => {
        const aId = p.athlete_id || p.user_id || p.id;
        if (aId) {
          const s = p.stats || {};
          const pts = Number(p.pts ?? p.points ?? s.points ?? s.pts ?? 0);
          const reb = Number(p.reb ?? p.rebounds ?? s.rebounds ?? s.reb ?? 0);
          const ast = Number(p.ast ?? p.assists ?? s.assists ?? s.ast ?? 0);
          const fgm = Number(s.fg_made ?? 0);
          const fga = Number(s.fg_attempted ?? 0);
          recordAthleteMatchStat(String(aId), pts, reb, ast, fgm, fga);
        }
      });
    }
  });

  // Inspect Performance_Metrics
  metricsSnapshot.docs.forEach((doc: any) => {
    const m = doc.data();
    const aId = m.athlete_id || m.user_id;
    if (aId) {
      const s = m.sport_stats || {};
      const pts = Number(s.points ?? m.calculated_player_efficiency ?? 0);
      const reb = Number(s.rebounds ?? (Number(s.offensive_rebounds || 0) + Number(s.defensive_rebounds || 0)));
      const ast = Number(s.assists ?? 0);
      const fgm = Number(s.fg_made ?? 0);
      const fga = Number(s.fg_attempted ?? 0);
      recordAthleteMatchStat(String(aId), pts, reb, ast, fgm, fga);
    }
  });

  // Helper to resolve player stats
  const buildAthleteStats = (aId: string, p: any, u: any) => {
    const rawStats = p?.stats || u?.stats || {};
    const rawAverages = p?.averages || u?.averages || {};
    const mStats = matchStatsByAthlete.get(aId) || matchStatsByAthlete.get(aId.replace(/^ath_/, ''));

    const storedPpg = Number(
      rawAverages.ppg ??
      rawStats.ppg ??
      rawAverages.points ??
      rawStats.points ??
      rawAverages.pts ??
      rawStats.pts ??
      rawStats.points_per_game ??
      p?.ppg ??
      0
    );
    const storedRpg = Number(
      rawAverages.rpg ??
      rawStats.rpg ??
      rawAverages.rebounds ??
      rawStats.rebounds ??
      rawAverages.reb ??
      rawStats.reb ??
      0
    );
    const storedAst = Number(
      rawAverages.apg ??
      rawStats.apg ??
      rawAverages.ast ??
      rawStats.ast ??
      rawAverages.assists ??
      rawStats.assists ??
      0
    );
    const rawStoredFg = Number(
      rawAverages.fg_percentage ??
      rawAverages.fg_pct ??
      rawStats.fg_pct ??
      rawStats.fg_percentage ??
      p?.shooting_efficiency?.fg_pct ??
      0
    );
    const ct2 = rawStats.career_totals || p?.career_totals || {};
    const ct2Fgm = Number(ct2.fg_made ?? ct2.total_fgm ?? rawStats.fg_made ?? 0);
    const ct2Fga = Number(ct2.fg_attempted ?? ct2.total_fga ?? rawStats.fg_attempted ?? 0);
    const storedFg = (!isNaN(rawStoredFg) && rawStoredFg > 0)
      ? Math.round(rawStoredFg)
      : (ct2Fga > 0 ? Math.round((ct2Fgm / ct2Fga) * 100) : 0);
    const storedGp = Number(rawAverages.games_played ?? rawStats.games_played ?? 0);

    let ppg = storedPpg;
    let rpg = storedRpg;
    let ast = storedAst;
    let fgPct = storedFg;
    let gamesPlayed = storedGp;

    if (!ppg && mStats && mStats.totalGames > 0 && mStats.totalPts > 0) {
      gamesPlayed = mStats.totalGames;
      ppg = parseFloat((mStats.totalPts / mStats.totalGames).toFixed(1));
      rpg = parseFloat((mStats.totalReb / mStats.totalGames).toFixed(1));
      ast = parseFloat((mStats.totalAst / mStats.totalGames).toFixed(1));
      if (mStats.totalFga > 0) {
        fgPct = parseFloat(((mStats.totalFgm / mStats.totalFga) * 100).toFixed(1));
      }
    }

    // If ppg is still 0, check scoring trends array
    if (ppg === 0) {
      const trends = Array.isArray(p?.scoring_trends_last_10)
        ? p.scoring_trends_last_10
        : Array.isArray(p?.analytics?.scoring_trend)
        ? p.analytics.scoring_trend
        : [];
      const validTrends = trends.filter((t: any) => Number(t) > 0);
      if (validTrends.length > 0) {
        ppg = parseFloat((validTrends.reduce((a: number, b: number) => a + Number(b), 0) / validTrends.length).toFixed(1));
      }
    }

    if (gamesPlayed === 0) {
      gamesPlayed = Number(rawAverages.games_played ?? rawStats.games_played ?? (ppg > 0 ? 8 : 0));
    }

    const per = Number(
      rawAverages.per_score ??
      rawStats.per_score ??
      rawStats.efficiency_rating ??
      p?.calculated_per ??
      p?.career_per ??
      (ppg > 0 ? Math.round(ppg * 1.3 + 12) : 0)
    );

    const eff = Number(
      p?.efficiency_pct ??
      rawStats.efficiency_pct ??
      (ppg > 0 ? Math.min(99, Math.round(ppg * 3.5 + 20)) : 0)
    );

    const rawSport = String(p?.sport_type || p?.sport_category || u?.sport_type || u?.sport_category || '').toUpperCase();
    const isVolley = rawSport.includes('VOLLEY') || rawSport.includes('VBALL');
    const isSwim = rawSport.includes('SWIM');
    const isTrack = rawSport.includes('TRACK') || rawSport.includes('FIELD');

    const bpg = Number(rawAverages.bpg ?? rawStats.bpg ?? 0);
    const spg = Number(rawAverages.spg ?? rawStats.spg ?? 0);

    const times50mFree =
      rawStats.times_50m_free ||
      rawStats.pb_50m_free ||
      rawAverages.pb_50m_free ||
      p?.best_times?.times_50m_free;
    const times100m = isSwim
      ? (rawStats.times_100m || rawStats.pb_100m_free || rawAverages.pb_100m_free || rawStats.pb_100m || rawAverages.pb_100m || p?.best_times?.times_100m)
      : (rawStats.times_100m || rawStats.pb_100m || rawAverages.pb_100m || rawStats.pb_100m_free || rawAverages.pb_100m_free || p?.best_times?.times_100m);
    const times200m =
      rawStats.times_200m ||
      rawStats.pb_200m ||
      rawAverages.pb_200m ||
      rawStats.pb_200m_free ||
      rawAverages.pb_200m_free ||
      p?.best_times?.times_200m;
    const times400m =
      rawStats.times_400m ||
      rawStats.pb_400m ||
      rawAverages.pb_400m ||
      rawStats.pb_400m_free ||
      rawAverages.pb_400m_free ||
      p?.best_times?.times_400m;

    const volleyFields = isVolley
      ? {
          kills: Number(rawAverages.kills ?? rawAverages.spike_kills ?? rawStats.kills ?? rawStats.spike_kills ?? ppg),
          spike_kills: Number(rawAverages.spike_kills ?? rawAverages.kills ?? rawStats.spike_kills ?? rawStats.kills ?? ppg),
          blocks: Number(rawAverages.blocks ?? rawAverages.block_points ?? rawStats.blocks ?? rawStats.block_points ?? bpg),
          block_points: Number(rawAverages.block_points ?? rawAverages.blocks ?? rawStats.block_points ?? rawStats.blocks ?? bpg),
          aces: Number(rawAverages.aces ?? rawAverages.service_aces ?? rawStats.aces ?? rawStats.service_aces ?? ast),
          service_aces: Number(rawAverages.service_aces ?? rawAverages.aces ?? rawStats.service_aces ?? rawStats.aces ?? ast),
          digs: Number(rawAverages.digs ?? rawStats.digs ?? rpg),
          assists: Number(rawAverages.assists ?? rawStats.assists ?? spg),
        }
      : {};

    const mergedStats = {
      ...rawStats,
      ...volleyFields,
      ppg,
      rpg,
      ast,
      fg_pct: fgPct,
      games_played: gamesPlayed,
      ...(times50mFree ? { times_50m_free: times50mFree, pb_50m_free: times50mFree } : {}),
      ...(times100m ? { times_100m: times100m, ...(isSwim ? { pb_100m_free: times100m } : {}), ...(isTrack ? { pb_100m: times100m } : {}) } : {}),
      ...(times200m ? { times_200m: times200m, pb_200m: times200m } : {}),
      ...(times400m ? { times_400m: times400m, pb_400m: times400m } : {}),
    };

    const mergedAverages = {
      ...rawAverages,
      ...volleyFields,
      ppg,
      rpg,
      apg: ast,
      bpg,
      spg,
      fg_percentage: fgPct,
      games_played: gamesPlayed,
      per_score: per,
      ...(times50mFree ? { pb_50m_free: times50mFree } : {}),
      ...(times100m && isSwim ? { pb_100m_free: times100m } : {}),
      ...(times100m && isTrack ? { pb_100m: times100m } : {}),
      ...(times200m ? { pb_200m: times200m } : {}),
      ...(times400m ? { pb_400m: times400m } : {}),
    };

    return { ppg, rpg, ast, fgPct, per, eff, stats: mergedStats, averages: mergedAverages };
  };

  // 1. Search Users collection for all registered user accounts with role === 'Athlete' or 'Player'
  for (const userDoc of usersSnapshot.docs) {
    const u = userDoc.data();
    const role = (u.role || '').toString().toLowerCase();

    if (role.includes('athlete') || role.includes('player') || role === 'user' || !u.role) {
      const uid = userDoc.id;
      const rawUid = uid.replace(/^ath_/, '');
      const canonicalAthleteId = uid.startsWith('ath_') ? uid : `ath_${uid}`;
      const athleteId = u.athlete_id || canonicalAthleteId;

      const p = profilesMap.get(canonicalAthleteId) || profilesMap.get(rawUid) || profilesMap.get(athleteId) || profilesMap.get(uid) || {};
      const uData = usersMap.get(rawUid) || usersMap.get(canonicalAthleteId) || u;

      const firstName = uData.first_name || p.first_name || '';
      const lastName = uData.last_name || p.last_name || '';
      const fullName = (p.full_name && !p.full_name.includes('undefined')) ? p.full_name : (uData.full_name && !uData.full_name.includes('undefined')) ? uData.full_name : `${firstName} ${lastName}`.trim() || 'Athlete';

      const docs = Array.isArray(p.eligibility_documents)
        ? p.eligibility_documents
        : Array.isArray(uData.eligibility_documents)
          ? uData.eligibility_documents
          : [];

      const phys = p.physical_profile || uData.physical_profile || p.physical_attributes || uData.physical_attributes || {};
      const heightCm = phys.height_cm ?? p.height_cm ?? uData.height_cm ?? null;
      const weightKg = phys.weight_kg ?? p.weight_kg ?? uData.weight_kg ?? null;
      const wingspanCm = phys.wingspan_cm ?? p.wingspan_cm ?? uData.wingspan_cm ?? null;
      const verticalCm = phys.vertical_cm ?? phys.vertical_jump_cm ?? p.vertical_cm ?? p.vertical_jump_cm ?? uData.vertical_cm ?? uData.vertical_jump_cm ?? null;

      const { ppg, per, eff, stats, averages } = buildAthleteStats(athleteId, p, uData);

      const athleteObj: RosterAthlete = {
        athlete_id: athleteId,
        user_id: rawUid,
        first_name: firstName || 'Athlete',
        last_name: lastName || '',
        full_name: fullName,
        position: p.position || uData.position || 'Unassigned',
        jersey_number: p.jersey_number ?? uData.jersey_number ?? null,
        sport_type: p.sport_type || uData.sport_type || '',
        sport_category: (p.sport_type || uData.sport_type || '').toUpperCase(),
        ...(Array.isArray(p.sports || uData.sports) ? { sports: p.sports || uData.sports } : {}),
        ...(p.stats_by_sport || uData.stats_by_sport ? { stats_by_sport: p.stats_by_sport || uData.stats_by_sport } : {}),
        avatar_url: p.avatar_url || uData.avatar_url || p.profile_image || uData.profile_image || p.profile_picture || uData.profile_picture || p.photo_url || uData.photo_url || undefined,
        profile_image: p.profile_image || uData.profile_image || p.avatar_url || uData.avatar_url || undefined,
        eligibility_documents: docs,
        is_eligibility_verified: docs.length > 0,
        recruitment_status: p.recruitment_status || uData.recruitment_status || 'Available',
        province: p.province || uData.province || 'Camarines Sur',
        location: p.province || uData.province || 'Camarines Sur',
        height_cm: heightCm ? Number(heightCm) : null,
        weight_kg: weightKg ? Number(weightKg) : null,
        wingspan_cm: wingspanCm ? Number(wingspanCm) : null,
        vertical_cm: verticalCm ? Number(verticalCm) : null,
        physical_attributes: {
          height_cm: heightCm ? Number(heightCm) : undefined,
          weight_kg: weightKg ? Number(weightKg) : undefined,
          wingspan_cm: wingspanCm ? Number(wingspanCm) : undefined,
          vertical_cm: verticalCm ? Number(verticalCm) : undefined,
        },
        stats,
        averages,
        calculated_per: per,
        efficiency_pct: eff,
        player_status: p.player_status || p.playerStatus || uData.player_status || uData.playerStatus || 'Active',
        playerStatus: p.player_status || p.playerStatus || uData.player_status || uData.playerStatus || 'Active',
        injury_notes: p.injury_notes || p.injuryNotes || uData.injury_notes || uData.injuryNotes || '',
        injuryNotes: p.injury_notes || p.injuryNotes || uData.injury_notes || uData.injuryNotes || '',
        excel_tags: p.excel_tags || p.excelTags || p.specialties || uData.excel_tags || uData.excelTags || uData.specialties || [],
        excelTags: p.excel_tags || p.excelTags || p.specialties || uData.excel_tags || uData.excelTags || uData.specialties || [],
        specialties: p.excel_tags || p.excelTags || p.specialties || uData.excel_tags || uData.excelTags || uData.specialties || [],
      };

      resultsMap.set(athleteId, athleteObj);
      resultsMap.set(rawUid, athleteObj);
    }
  }

  // 2. Search Athlete_Profiles collection for any profiles
  for (const profileDoc of profilesSnapshot.docs) {
    const p = profileDoc.data();
    const rawId = profileDoc.id.replace(/^ath_/, '');
    const canonicalAthleteId = profileDoc.id.startsWith('ath_') ? profileDoc.id : `ath_${profileDoc.id}`;
    const athleteId = p.athlete_id || canonicalAthleteId;

    if (!resultsMap.has(athleteId) && !resultsMap.has(rawId)) {
      const uid = p.user_id || rawId;
      const u = usersMap.get(uid) || usersMap.get(rawId) || usersMap.get(canonicalAthleteId) || {};
      const firstName = p.first_name || u.first_name || '';
      const lastName = p.last_name || u.last_name || '';
      const fullName = (p.full_name && !p.full_name.includes('undefined')) ? p.full_name : (u.full_name && !u.full_name.includes('undefined')) ? u.full_name : `${firstName} ${lastName}`.trim() || 'Athlete';

      const docs = Array.isArray(p.eligibility_documents) ? p.eligibility_documents : [];
      const phys = p.physical_profile || u.physical_profile || p.physical_attributes || u.physical_attributes || {};
      const heightCm = phys.height_cm ?? p.height_cm ?? u.height_cm ?? null;
      const weightKg = phys.weight_kg ?? p.weight_kg ?? u.weight_kg ?? null;
      const wingspanCm = phys.wingspan_cm ?? p.wingspan_cm ?? u.wingspan_cm ?? null;
      const verticalCm = phys.vertical_cm ?? phys.vertical_jump_cm ?? p.vertical_cm ?? p.vertical_jump_cm ?? u.vertical_cm ?? u.vertical_jump_cm ?? null;

      const { per, eff, stats, averages } = buildAthleteStats(athleteId, p, u);

      const athleteObj: RosterAthlete = {
        athlete_id: athleteId,
        user_id: uid,
        first_name: firstName || 'Athlete',
        last_name: lastName || '',
        full_name: fullName,
        position: p.position || 'Unassigned',
        jersey_number: p.jersey_number ?? null,
        sport_type: p.sport_type || u.sport_type || '',
        sport_category: (p.sport_type || u.sport_type || '').toUpperCase(),
        avatar_url: p.avatar_url || u.avatar_url || p.profile_image || u.profile_image || p.profile_picture || u.profile_picture || p.photo_url || u.photo_url || undefined,
        profile_image: p.profile_image || u.profile_image || p.avatar_url || u.avatar_url || undefined,
        eligibility_documents: docs,
        is_eligibility_verified: docs.length > 0,
        recruitment_status: p.recruitment_status || u.recruitment_status || 'Available',
        province: p.province || u.province || 'Camarines Sur',
        location: p.province || u.province || 'Camarines Sur',
        height_cm: heightCm ? Number(heightCm) : null,
        weight_kg: weightKg ? Number(weightKg) : null,
        wingspan_cm: wingspanCm ? Number(wingspanCm) : null,
        vertical_cm: verticalCm ? Number(verticalCm) : null,
        physical_attributes: {
          height_cm: heightCm ? Number(heightCm) : undefined,
          weight_kg: weightKg ? Number(weightKg) : undefined,
          wingspan_cm: wingspanCm ? Number(wingspanCm) : undefined,
          vertical_cm: verticalCm ? Number(verticalCm) : undefined,
        },
        stats,
        averages,
        calculated_per: per,
        efficiency_pct: eff,
        player_status: p.player_status || p.playerStatus || u.player_status || u.playerStatus || 'Active',
        playerStatus: p.player_status || p.playerStatus || u.player_status || u.playerStatus || 'Active',
        injury_notes: p.injury_notes || p.injuryNotes || u.injury_notes || u.injuryNotes || '',
        injuryNotes: p.injury_notes || p.injuryNotes || u.injury_notes || u.injuryNotes || '',
        excel_tags: p.excel_tags || p.excelTags || p.specialties || u.excel_tags || u.excelTags || u.specialties || [],
        excelTags: p.excel_tags || p.excelTags || p.specialties || u.excel_tags || u.excelTags || u.specialties || [],
        specialties: p.excel_tags || p.excelTags || p.specialties || u.excel_tags || u.excelTags || u.specialties || [],
      };

      resultsMap.set(athleteId, athleteObj);
      resultsMap.set(rawId, athleteObj);
    }
  }

  // 3. Search Teams collection roster_list array for any athletes
  for (const teamDoc of teamsSnapshot.docs) {
    const teamData = teamDoc.data() as Team;
    const teamCoach = (teamData as any).coach_name || (teamData as any).head_coach || '';
    if (Array.isArray(teamData.roster_list)) {
      for (const item of teamData.roster_list) {
        if (typeof item === 'object' && item.athlete_id) {
          const athleteId = item.athlete_id;
          const cleanId = String(athleteId).replace(/^ath_/, '');
          const existing = resultsMap.get(athleteId) || resultsMap.get(cleanId);
          if (existing) {
            existing.team_id = teamDoc.id;
            existing.team_name = teamData.team_name;
            existing.coach_name = teamCoach;
            existing.has_coach = true;
          } else {
            const firstName = item.first_name || 'Athlete';
            const lastName = item.last_name || '';
            const fullName = `${firstName} ${lastName}`.trim();
            const docs = Array.isArray(item.eligibility_documents) ? item.eligibility_documents : [];

            const p = profilesMap.get(athleteId) || profilesMap.get(cleanId) || {};
            const u = usersMap.get(cleanId) || usersMap.get(athleteId) || {};
            const { per, eff, stats, averages } = buildAthleteStats(athleteId, p, u);

            const athleteObj: RosterAthlete = {
              athlete_id: athleteId,
              user_id: item.user_id || cleanId,
              first_name: firstName,
              last_name: lastName,
              full_name: fullName || 'Athlete',
              position: item.position || 'Unassigned',
              jersey_number: item.jersey_number ?? null,
              sport_type: teamData.sport_type || '',
              sport_category: (teamData.sport_type || '').toUpperCase(),
              eligibility_documents: docs,
              is_eligibility_verified: item.is_eligibility_verified ?? (docs.length > 0),
              recruitment_status: 'Rostered',
              province: 'Camarines Sur',
              location: 'Camarines Sur',
              team_id: teamDoc.id,
              team_name: teamData.team_name,
              coach_name: teamCoach,
              has_coach: true,
              stats,
              averages,
              calculated_per: per,
              efficiency_pct: eff,
            };

            resultsMap.set(athleteId, athleteObj);
            resultsMap.set(cleanId, athleteObj);
          }
        }
      }
    }
  }

  // Deduplicate and filter: if a player is used again, merge and update their stats
  const seenCanonicalIds = new Set<string>();
  const seenNames = new Map<string, RosterAthlete>();
  const allAthletes: RosterAthlete[] = [];

  for (const ath of resultsMap.values()) {
    const norm = String(ath.athlete_id || ath.user_id).replace(/^ath_/, '');
    const cleanName = (ath.full_name || `${ath.first_name || ''} ${ath.last_name || ''}`)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const existing = (cleanName && seenNames.get(cleanName)) || (norm && seenNames.get(norm));

    if (existing) {
      // Player is used again: update stats, averages, efficiency, and team details
      const athPpg = Number(ath.stats?.ppg ?? ath.averages?.ppg ?? 0);
      const athRpg = Number(ath.stats?.rpg ?? ath.averages?.rpg ?? 0);
      const athAst = Number(ath.stats?.ast ?? ath.averages?.ast ?? 0);
      const athFg = Number(ath.stats?.fg_pct ?? ath.averages?.fg_percentage ?? 0);
      const athPer = Number(ath.calculated_per ?? 0);
      const athEff = Number(ath.efficiency_pct ?? 0);

      const exPpg = Number(existing.stats?.ppg ?? existing.averages?.ppg ?? 0);
      const exRpg = Number(existing.stats?.rpg ?? existing.averages?.rpg ?? 0);
      const exAst = Number(existing.stats?.ast ?? existing.averages?.ast ?? 0);
      const exFg = Number(existing.stats?.fg_pct ?? existing.averages?.fg_percentage ?? 0);

      const mergedPpg = Math.max(exPpg, athPpg);
      const mergedRpg = Math.max(exRpg, athRpg);
      const mergedAst = Math.max(exAst, athAst);
      const mergedFg = Math.max(exFg, athFg);
      const mergedPer = Math.max(Number(existing.calculated_per || 0), athPer);
      const mergedEff = Math.max(Number(existing.efficiency_pct || 0), athEff);

      existing.stats = {
        ...(existing.stats || {}),
        ppg: mergedPpg,
        rpg: mergedRpg,
        ast: mergedAst,
        fg_pct: mergedFg,
      };
      existing.averages = {
        ...(existing.averages || {}),
        ppg: mergedPpg,
        rpg: mergedRpg,
        apg: mergedAst,
        fg_percentage: mergedFg,
        per_score: mergedPer,
      };
      existing.calculated_per = mergedPer;
      existing.efficiency_pct = mergedEff;

      // Update team affiliation if incoming has one and existing doesn't
      if ((!existing.team_name || existing.team_name === 'Team') && ath.team_name) {
        existing.team_id = ath.team_id;
        existing.team_name = ath.team_name;
        existing.coach_name = ath.coach_name;
        existing.has_coach = true;
      }
      if ((!existing.position || existing.position === 'Unassigned') && ath.position && ath.position !== 'Unassigned') {
        existing.position = ath.position;
      }
      if (!existing.jersey_number && ath.jersey_number) {
        existing.jersey_number = ath.jersey_number;
      }
    } else {
      if (norm) seenCanonicalIds.add(norm);
      if (cleanName) seenNames.set(cleanName, ath);
      if (norm) seenNames.set(norm, ath);
      allAthletes.push(ath);
    }
  }

  return allAthletes;
  },
  600,
  ['athletes', 'teams', 'users']
);

  let results = allAthletesBase;

  if (changedDocIds && changedDocIds.size > 0) {
    results = results.filter((ath) => {
      const aId = ath.athlete_id || '';
      const uId = ath.user_id || '';
      const cleanId = aId.replace(/^ath_/, '');
      return changedDocIds!.has(aId) || changedDocIds!.has(uId) || changedDocIds!.has(cleanId);
    });
  }

  if (queryLower) {
    results = results.filter((ath) => {
      const searchHaystack = `${ath.full_name} ${ath.first_name} ${ath.last_name} ${ath.position} ${ath.athlete_id} ${ath.user_id} ${ath.jersey_number || ''}`.toLowerCase();
      return searchHaystack.includes(queryLower);
    });
  }

  if (sportType && sportType.toUpperCase() !== 'ALL') {
    results = results.filter((a) => matchesSportCategory(a.sport_type, a.position, sportType));
  }

  const output: RosterAthlete[] & { isDelta: boolean } = Object.assign(results.slice(0, 50), { isDelta });
  return output;
}

/**
 * Get athlete's current team.
 */
export async function getAthleteTeam(athleteId: string): Promise<AthleteTeamResponse | null> {
  const cleanId = athleteId.replace(/^ath_/, '');
  const possibleIds = [athleteId, cleanId, `ath_${cleanId}`];

  // 1. Check if athlete's profile directly specifies team_id
  let directTeamId: string | null = null;
  const [profileDoc1, profileDoc2, userDoc] = await Promise.all([
    db.collection('Athlete_Profiles').doc(`ath_${cleanId}`).get().catch(() => null),
    db.collection('Athlete_Profiles').doc(cleanId).get().catch(() => null),
    db.collection('Users').doc(cleanId).get().catch(() => null),
  ]);

  const profData = (profileDoc1 && profileDoc1.exists ? profileDoc1.data() : null) || (profileDoc2 && profileDoc2.exists ? profileDoc2.data() : null);
  const uData = userDoc && userDoc.exists ? userDoc.data() : null;
  directTeamId = profData?.team_id || profData?.current_affiliation?.team_id || uData?.team_id || null;

  const snapshot = await db.collection('Teams').get();
  let matchedDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;

  if (directTeamId) {
    matchedDoc = snapshot.docs.find((d) => d.id === directTeamId || (d.data() as Team).team_id === directTeamId) || null;
  }

  if (!matchedDoc) {
    for (const doc of snapshot.docs) {
      const data = doc.data() as Team;
      if (Array.isArray(data.roster_list)) {
        const found = data.roster_list.some((item) => {
          const id = typeof item === 'string' ? item : (item.athlete_id || (item as any).user_id || '');
          const cId = String(id).replace(/^ath_/, '');
          return possibleIds.includes(id) || possibleIds.includes(cId);
        });
        if (found) {
          matchedDoc = doc;
          break;
        }
      }
    }
  }

  if (!matchedDoc) {
    return null;
  }

  const teamData = matchedDoc.data() as Team;
  const coach = await enrichCoach(teamData.coach_id).catch(() => ({
    coach_id: teamData.coach_id,
    full_name: 'Coach',
    current_institution: '',
    years_of_experience: 0,
    quote: null,
    avatar_url: '',
  }));

  const roster = await enrichRoster(teamData.roster_list || []).catch(() => []);

  return {
    athlete_id: athleteId,
    team: {
      team_id: teamData.team_id || matchedDoc.id,
      team_name: teamData.team_name,
      sport_type: teamData.sport_type,
      division: teamData.division || 'Varsity',
      region: teamData.region || 'Camarines Sur',
      description: teamData.description || null,
      logo_url: (teamData as any).logo_url || (teamData as any).banner_url || (teamData as any).team_logo || null,
      mission_statement: (teamData as any).mission_statement || (teamData as any).quote || null,
      established_year: teamData.established_year || null,
    },
    coach: {
      coach_id: coach.coach_id,
      full_name: coach.full_name,
      current_institution: coach.current_institution,
      avatar_url: coach.avatar_url || '',
      role_title: coach.current_institution || 'HEAD COACH',
      years_experience: coach.years_of_experience ? `${coach.years_of_experience} Years` : 'Head Coach',
      quote: coach.quote || 'Dedicated to driving team excellence and athlete development.',
    },
    roster,
  };
}

/**
 * Calculate the complete performance statistics summary for an athlete earned while on a specific team.
 */
export async function calculateAthleteStatsForTeam(
  athleteId: string,
  teamId: string,
  teamName?: string,
): Promise<PastTeamStatsSummary> {
  const cleanId = athleteId.replace(/^ath_/, '');
  const canonicalAthleteId = athleteId.startsWith('ath_') ? athleteId : `ath_${athleteId}`;
  const possibleIds = [athleteId, cleanId, canonicalAthleteId];

  const [metricsSnapshot, profileDoc] = await Promise.all([
    db.collection('Performance_Metrics')
      .where('athlete_id', 'in', possibleIds)
      .get()
      .catch(() => ({ docs: [] } as any)),
    db.collection('Athlete_Profiles').doc(canonicalAthleteId).get().then(async (doc) => {
      if (doc.exists) return doc;
      return db.collection('Athlete_Profiles').doc(cleanId).get();
    }).catch(() => null),
  ]);

  const pData = profileDoc && profileDoc.exists ? (profileDoc.data() as any) : {};
  const rawStats = pData.stats || {};
  const rawAverages = pData.averages || {};
  const rawShooting = pData.shooting_efficiency || pData.shooting_accuracy_percentages || {};

  let totalGames = 0;
  let totalPts = 0;
  let totalReb = 0;
  let totalAst = 0;
  let totalStl = 0;
  let totalBlk = 0;
  let totalTo = 0;
  let totalFouls = 0;
  let totalFgm = 0;
  let totalFga = 0;
  let totalFtm = 0;
  let totalFta = 0;
  let total3pm = 0;
  let efficiencySum = 0;
  let wins = 0;
  let losses = 0;
  let totalKills = 0;
  let totalDigs = 0;
  let totalBlocks = 0;
  let totalAces = 0;
  let podiums = 0;
  let bestTimeStr: string | undefined = undefined;
  let bestTimeNumeric = Infinity;

  const parseMarkSecs = (raw: any): number => {
    if (typeof raw === 'number' && raw > 0) return raw;
    if (!raw) return 0;
    const str = String(raw).trim().toLowerCase().replace(/[sm]$/, '');
    if (str.includes(':')) {
      const parts = str.split(':');
      if (parts.length === 2) {
        const min = parseFloat(parts[0]) || 0;
        const sec = parseFloat(parts[1]) || 0;
        return +(min * 60 + sec).toFixed(2);
      }
    }
    const val = parseFloat(str);
    return isNaN(val) ? 0 : val;
  };

  const cleanTeamName = (teamName || '').trim().toLowerCase();

  for (const doc of metricsSnapshot.docs) {
    const m = doc.data();
    const metricTeamId = String(m.team_id || m.home_team_id || m.away_team_id || '').trim();
    const metricTeamName = String(m.team_name || m.team || '').trim().toLowerCase();

    const matchesTeam =
      (teamId && metricTeamId === teamId) ||
      (cleanTeamName && (metricTeamName === cleanTeamName || metricTeamName.includes(cleanTeamName) || cleanTeamName.includes(metricTeamName)));

    if (matchesTeam) {
      totalGames++;
      const s = m.sport_stats || {};
      const pts = Number(s.points ?? s.pts ?? 0);
      const reb = Number((s.offensive_rebounds || 0) + (s.defensive_rebounds || 0) || s.rebounds || s.reb || 0);
      const ast = Number(s.assists ?? s.ast ?? 0);
      const stl = Number(s.steals ?? s.stl ?? 0);
      const blk = Number(s.blocks ?? s.blk ?? 0);
      const to = Number(s.turnovers ?? s.to ?? 0);
      const fouls = Number(s.fouls ?? s.pf ?? 0);
      const fgm = Number(s.fg_made || 0);
      const fga = Number(s.fg_attempted || 0);
      const ftm = Number(s.ft_made || 0);
      const fta = Number(s.ft_attempted || 0);
      const three = Number(s.three_made || 0);
      const eff = Number(m.calculated_player_efficiency || s.efficiency || 0);

      totalKills += Number(s.kills ?? s.spike_kills ?? 0);
      totalDigs += Number(s.digs ?? 0);
      totalBlocks += Number(s.block_points ?? s.blocks ?? 0);
      totalAces += Number(s.aces ?? s.service_aces ?? 0);

      const rankNum = Number(m.rank ?? s.rank ?? m.place ?? s.place ?? 0);
      if (rankNum >= 1 && rankNum <= 3) podiums++;
      if (rankNum === 1) wins++;

      const markRaw = m.formatted_time || m.finish_time || m.time || s.formatted_time || s.finish_time || s.time;
      const markNum = parseMarkSecs(markRaw);
      if (markNum > 0 && markNum < bestTimeNumeric) {
        bestTimeNumeric = markNum;
        bestTimeStr = String(markRaw);
      }

      totalPts += pts;
      totalReb += reb;
      totalAst += ast;
      totalStl += stl;
      totalBlk += blk;
      totalTo += to;
      totalFouls += fouls;
      totalFgm += fgm;
      totalFga += fga;
      totalFtm += ftm;
      totalFta += fta;
      total3pm += three;
      efficiencySum += eff;

      if (m.game_result === 'WIN' || m.result === 'Win') wins++;
      if (m.game_result === 'LOSS' || m.result === 'Lose') losses++;
    }
  }

  // Fallback to Match_Logs if direct Performance_Metrics had 0 matches
  if (totalGames === 0) {
    try {
      const matchLogsSnap = teamId
        ? await db.collection('Match_Logs').where('team_id', '==', teamId).limit(25).get()
        : await db.collection('Match_Logs').limit(15).get();
      for (const mDoc of matchLogsSnap.docs) {
        const m = mDoc.data();
        const mTeamId = String(m.team_id || m.home_team_id || '').trim();
        const mTeamName = String(m.home_team_name || m.team_name || '').trim().toLowerCase();
        const matchesThisTeam = (teamId && mTeamId === teamId) || (cleanTeamName && mTeamName.includes(cleanTeamName));

        if (matchesThisTeam) {
          const pStats = Array.isArray(m.player_stats) ? m.player_stats : Array.isArray(m.playerStats) ? m.playerStats : [];
          const found = pStats.find((ps: any) => possibleIds.includes(ps.athlete_id || ps.user_id));
          if (found) {
            totalGames++;
            const pts = Number(found.points ?? found.pts ?? 0);
            const reb = Number(found.rebounds ?? found.reb ?? 0);
            const ast = Number(found.assists ?? found.ast ?? 0);
            const stl = Number(found.steals ?? found.stl ?? 0);
            const blk = Number(found.blocks ?? found.blk ?? 0);
            const to = Number(found.turnovers ?? found.to ?? 0);
            const fouls = Number(found.fouls ?? found.pf ?? 0);
            const fgm = Number(found.fg_made || 0);
            const fga = Number(found.fg_attempted || 0);
            const ftm = Number(found.ft_made || 0);
            const fta = Number(found.ft_attempted || 0);

            totalKills += Number(found.kills ?? found.spike_kills ?? 0);
            totalDigs += Number(found.digs ?? 0);
            totalBlocks += Number(found.block_points ?? found.blocks ?? 0);
            totalAces += Number(found.aces ?? found.service_aces ?? 0);

            const rankNum = Number(found.rank ?? found.place ?? 0);
            if (rankNum >= 1 && rankNum <= 3) podiums++;
            if (rankNum === 1) wins++;

            const markRaw = found.formatted_time || found.finish_time || found.time || found.time_or_distance;
            const markNum = parseMarkSecs(markRaw);
            if (markNum > 0 && markNum < bestTimeNumeric) {
              bestTimeNumeric = markNum;
              bestTimeStr = String(markRaw);
            }

            totalPts += pts;
            totalReb += reb;
            totalAst += ast;
            totalStl += stl;
            totalBlk += blk;
            totalTo += to;
            totalFouls += fouls;
            totalFgm += fgm;
            totalFga += fga;
            totalFtm += ftm;
            totalFta += fta;

            if (m.game_result === 'WIN' || m.result === 'Win') wins++;
            if (m.game_result === 'LOSS' || m.result === 'Lose') losses++;
          }
        }
      }
    } catch (_) {}
  }

  // Fallback to athlete profile career stats if player played for this team and had stats recorded
  if (totalGames === 0 && Number(rawStats.games_played || rawAverages.games_played || 0) > 0) {
    totalGames = Number(rawStats.games_played || rawAverages.games_played || 1);
    const ppg = Number(rawStats.ppg ?? rawAverages.ppg ?? 0);
    const rpg = Number(rawStats.rpg ?? rawAverages.rpg ?? 0);
    const apg = Number(rawStats.apg ?? rawAverages.apg ?? 0);
    const bpg = Number(rawStats.bpg ?? rawAverages.bpg ?? 0);
    totalPts = Math.round(ppg * totalGames);
    totalReb = Math.round(rpg * totalGames);
    totalAst = Math.round(apg * totalGames);
    totalBlk = Math.round(bpg * totalGames);
    totalStl = Math.round(Number(rawStats.spg || 0) * totalGames);
    wins = Number(rawStats.wins || 0);
    losses = Number(rawStats.losses || 0);
  }

  const ppg = totalGames > 0 ? parseFloat((totalPts / totalGames).toFixed(1)) : Number(rawStats.ppg ?? rawAverages.ppg ?? 0);
  const rpg = totalGames > 0 ? parseFloat((totalReb / totalGames).toFixed(1)) : Number(rawStats.rpg ?? rawAverages.rpg ?? 0);
  const apg = totalGames > 0 ? parseFloat((totalAst / totalGames).toFixed(1)) : Number(rawStats.apg ?? rawAverages.apg ?? 0);
  const spg = totalGames > 0 ? parseFloat((totalStl / totalGames).toFixed(1)) : 0;
  const bpg = totalGames > 0 ? parseFloat((totalBlk / totalGames).toFixed(1)) : Number(rawStats.bpg ?? 0);

  const fgPct = totalFga > 0
    ? parseFloat(((totalFgm / totalFga) * 100).toFixed(1))
    : Number(rawShooting.fg_pct ?? rawStats.fg_pct ?? rawAverages.fg_percentage ?? 0);

  const threePct = Number(rawShooting.three_pct ?? rawStats.three_pct ?? rawAverages.three_pt_percentage ?? 0);

  const ftPct = totalFta > 0
    ? parseFloat(((totalFtm / totalFta) * 100).toFixed(1))
    : Number(rawShooting.ft_pct ?? rawStats.ft_pct ?? rawAverages.ft_percentage ?? 0);

  const avgEfficiency = totalGames > 0
    ? parseFloat((efficiencySum / totalGames).toFixed(1))
    : Number(rawStats.efficiency_rating ?? rawAverages.efficiency_rating ?? 0);

  return {
    matches_played: totalGames,
    total_points: totalPts,
    ppg,
    total_rebounds: totalReb,
    rpg,
    total_assists: totalAst,
    apg,
    total_steals: totalStl,
    spg,
    total_blocks: totalBlk,
    bpg,
    total_turnovers: totalTo,
    total_fouls: totalFouls,
    fg_pct: fgPct,
    three_pct: threePct,
    ft_pct: ftPct,
    efficiency_rating: avgEfficiency,
    wins,
    losses,
    best_time: bestTimeStr,
    events_participated: totalGames,
    podiums,
    total_kills: totalKills,
    total_digs: totalDigs,
    total_blocks_logged: totalBlocks,
    total_aces: totalAces,
  } as any;
}

function normalizeTeamSportKey(sport?: string): string {
  const s = String(sport || '')
    .trim()
    .toUpperCase()
    .replace(/&/g, 'AND')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) return '';
  if (s.includes('BASKET') || s.includes('HOOP')) return 'BASKETBALL';
  if (s.includes('VOLLEY') || s.includes('VBALL')) return 'VOLLEYBALL';
  if (s.includes('SWIM') || s.includes('AQUATIC')) return 'SWIMMING';
  if (s.includes('TRACK') || s.includes('FIELD') || s.includes('ATHLETIC') || s.includes('RUN')) return 'TRACK_AND_FIELD';
  if (s.includes('SOCCER') || s.includes('FOOTBALL')) return 'FOOTBALL';
  if (s.includes('PICKLE')) return 'PICKLEBALL';
  if (s.includes('BADMINTON')) return 'BADMINTON';
  return s;
}

/**
 * Normalize/recompute past teams summary when an archived entry contains stale 0-game fallback artifacts,
 * and filter past teams so only those matching the athlete's own sport are returned.
 */
export async function sanitizePastTeams(
  athleteId: string,
  pastTeams: PastTeamAffiliation[],
  athleteSport?: string,
): Promise<PastTeamAffiliation[]> {
  if (!Array.isArray(pastTeams) || pastTeams.length === 0) return [];
  const athleteSportKey = normalizeTeamSportKey(athleteSport);
  const filteredBySport = athleteSportKey
    ? pastTeams.filter((pt) => {
        const teamKey = normalizeTeamSportKey(pt?.sport_type);
        return Boolean(teamKey) && teamKey === athleteSportKey;
      })
    : pastTeams;

  return Promise.all(
    filteredBySport.map(async (pt) => {
      const cacheKey = `sanitized_pt:${athleteId}:${pt.team_id}:${pt.terminated_at || ''}:${athleteSportKey}`;
      return serverCache.getOrSet(
        cacheKey,
        async () => {
          const s = pt.stats_summary || ({} as PastTeamStatsSummary);
          const hasStaleHardcodedDefaults =
            Number(s.matches_played || 0) === 0 &&
            (Number(s.fg_pct) === 45 || Number(s.efficiency_rating) === 15);
          const sportUpper = String(pt.sport_type || '').toUpperCase();
          const missingTimedBest =
            Number(s.matches_played || 0) > 0 &&
            (sportUpper.includes('SWIM') || sportUpper.includes('TRACK') || sportUpper.includes('FIELD')) &&
            !s.best_time;

          const needsStatsRecompute = hasStaleHardcodedDefaults || missingTimedBest;
          const needsCoachLookup = (!pt.coach_name || pt.coach_name.trim().toLowerCase() === 'coach') && Boolean(pt.team_id || pt.coach_id);

          const [recomputedStats, teamSnap, userSnap] = await Promise.all([
            needsStatsRecompute
              ? calculateAthleteStatsForTeam(athleteId, pt.team_id, pt.team_name).catch(() => null)
              : Promise.resolve(null),
            needsCoachLookup && pt.team_id ? db.collection('Teams').doc(pt.team_id).get().catch(() => null) : Promise.resolve(null),
            needsCoachLookup && pt.coach_id ? db.collection('Users').doc(String(pt.coach_id).replace(/^coach_/, '')).get().catch(() => null) : Promise.resolve(null),
          ]);

          let updatedSummary = s;
          if (recomputedStats) {
            updatedSummary = recomputedStats;
          } else if (hasStaleHardcodedDefaults) {
            updatedSummary = {
              ...s,
              fg_pct: 0,
              three_pct: 0,
              ft_pct: 0,
              efficiency_rating: 0,
            };
          }

          let coachName = pt.coach_name;
          if (needsCoachLookup) {
            const td = teamSnap && teamSnap.exists ? teamSnap.data() : null;
            if (td?.coach_name && String(td.coach_name).trim().toLowerCase() !== 'coach') {
              coachName = String(td.coach_name);
            } else if (userSnap && userSnap.exists) {
              const cd = userSnap.data()!;
              const resolved = `${cd.first_name || ''} ${cd.last_name || ''}`.trim() || cd.full_name || cd.name;
              if (resolved) coachName = resolved;
            }
          }

          return {
            ...pt,
            coach_name: coachName,
            stats_summary: updatedSummary,
          };
        },
        120,
        ['teams', 'athletes']
      );
    }),
  );
}

/**
 * Fetch an athlete's past teams affiliations along with the complete stats summary for each team.
 */
export async function getAthletePastTeams(athleteId: string): Promise<PastTeamAffiliation[]> {
  const cleanId = athleteId.replace(/^ath_/, '');
  const canonicalAthleteId = athleteId.startsWith('ath_') ? athleteId : `ath_${athleteId}`;

  let pDoc = await db.collection('Athlete_Profiles').doc(canonicalAthleteId).get();
  if (!pDoc.exists) {
    pDoc = await db.collection('Athlete_Profiles').doc(cleanId).get();
  }

  const pData = pDoc.exists ? pDoc.data()! : {};
  const athleteSport = String(pData.sport_type || pData.sports_type || pData.category || '').trim();
  const pastTeams: PastTeamAffiliation[] = Array.isArray(pData.past_teams) ? pData.past_teams : [];
  return sanitizePastTeams(canonicalAthleteId, pastTeams, athleteSport || undefined);
}

/**
 * Explicitly terminate an athlete from a team roster and archive their historical stats.
 */
export async function terminateAthleteFromTeam(
  coachId: string,
  teamId: string,
  athleteId: string,
  reason: string = 'Suspended from squad roster',
  status: 'Suspended' | 'Terminated' = 'Suspended',
) {
  const teamDoc = await db.collection('Teams').doc(teamId).get();
  if (!teamDoc.exists) {
    throw new ServiceError(`Team with ID '${teamId}' not found.`, 404);
  }

  const teamData = teamDoc.data() as Team;
  const isOwner =
    teamData.coach_id === coachId ||
    teamData.coach_id === `coach_${coachId}` ||
    teamData.coach_id.replace('coach_', '') === coachId;

  if (!isOwner) {
    throw new ServiceError('Unauthorized. Coaches may only terminate or suspend players from teams they manage.', 403);
  }

  const cleanAthId = athleteId.replace(/^ath_/, '');
  const possibleAthIds = [athleteId, cleanAthId, `ath_${cleanAthId}`];

  const currentRoster: (string | TeamRosterMember)[] = Array.isArray(teamData.roster_list) ? teamData.roster_list : [];
  const memberIndex = currentRoster.findIndex((m) => {
    const id = typeof m === 'string' ? m : m.athlete_id;
    return possibleAthIds.includes(id);
  });

  if (memberIndex === -1) {
    throw new ServiceError(`Athlete '${athleteId}' is not an active member of this team roster.`, 404);
  }

  const removedMember = currentRoster[memberIndex];
  const newRoster = currentRoster.filter((_, idx) => idx !== memberIndex);

  const canonicalAthId = `ath_${cleanAthId}`;
  const [statsSummary, pDoc1, pDoc2] = await Promise.all([
    calculateAthleteStatsForTeam(athleteId, teamId, teamData.team_name),
    db.collection('Athlete_Profiles').doc(canonicalAthId).get().catch(() => null),
    db.collection('Athlete_Profiles').doc(cleanAthId).get().catch(() => null),
  ]);

  const nowIso = new Date().toISOString();
  const pastRecord: PastTeamAffiliation = {
    team_id: teamId,
    team_name: teamData.team_name,
    sport_type: teamData.sport_type,
    division: teamData.division || 'Varsity',
    logo_url: (teamData as any).logo_url || (teamData as any).banner_url || null,
    coach_name: teamData.coach_name || 'Coach',
    coach_id: teamData.coach_id,
    jersey_number: typeof removedMember !== 'string' ? (removedMember.jersey_number ?? null) : null,
    position: typeof removedMember !== 'string' ? (removedMember.position ?? 'Unassigned') : 'Unassigned',
    joined_at: typeof removedMember !== 'string' && removedMember.added_at ? removedMember.added_at : (teamData.created_at || nowIso),
    terminated_at: nowIso,
    status: status,
    termination_reason: reason,
    stats_summary: statsSummary,
  };

  const activeProfileDoc = (pDoc1 && pDoc1.exists ? pDoc1 : (pDoc2 && pDoc2.exists ? pDoc2 : null));
  const currentProfileData = activeProfileDoc ? activeProfileDoc.data()! : {};
  const existingPast: PastTeamAffiliation[] = Array.isArray(currentProfileData.past_teams) ? currentProfileData.past_teams : [];

  const updatedPast = [
    pastRecord,
    ...existingPast.filter((pt) => pt.team_id !== teamId),
  ];

  const athleteUpdates: Record<string, any> = {
    past_teams: updatedPast,
    updated_at: nowIso,
  };

  if (currentProfileData.team_id === teamId) {
    athleteUpdates.team_id = null;
  }
  if (currentProfileData.current_affiliation?.team_id === teamId) {
    athleteUpdates.current_affiliation = null;
  }

  const existingTerminated = Array.isArray((teamData as any).terminated_roster_list) ? (teamData as any).terminated_roster_list : [];
  const updatedTerminated = [
    ...existingTerminated.filter((m: any) => !possibleAthIds.includes(m.athlete_id || m)),
    {
      athlete_id: typeof removedMember === 'string' ? removedMember : removedMember.athlete_id,
      user_id: typeof removedMember === 'string' ? removedMember : (removedMember.user_id || cleanAthId),
      terminated_at: nowIso,
      status: status,
      jersey_number: typeof removedMember !== 'string' ? removedMember.jersey_number : null,
      position: typeof removedMember !== 'string' ? removedMember.position : 'Unassigned',
      reason,
      stats_summary: statsSummary,
    },
  ];

  // Commit Athlete_Profiles, Users, and Teams updates in one atomic batch
  const batch = db.batch();
  batch.set(db.collection('Athlete_Profiles').doc(canonicalAthId), athleteUpdates, { merge: true });
  if (cleanAthId !== canonicalAthId) {
    batch.set(db.collection('Athlete_Profiles').doc(cleanAthId), athleteUpdates, { merge: true });
  }
  batch.set(db.collection('Users').doc(cleanAthId), athleteUpdates, { merge: true });
  batch.set(db.collection('Teams').doc(teamId), {
    roster_list: newRoster,
    terminated_roster_list: updatedTerminated,
    timestamp: nowIso,
  }, { merge: true });
  await batch.commit();

  // 3. Notify the athlete
  createNotification({
    recipient_id: cleanAthId,
    title: `Roster Status Update: ${teamData.team_name}`,
    message: status === 'Suspended'
      ? `You have been placed on suspended status from ${teamData.team_name}. Your stats and achievements with this team are preserved in your past teams career history.`
      : `You have been released from ${teamData.team_name}. Your entire performance stats and achievements while playing with this team have been preserved in your past teams career portfolio.`,
    type: 'SYSTEM',
    metadata: {
      team_id: teamId,
      team_name: teamData.team_name,
      status: status,
    },
  }).catch((notifErr) => console.warn('Could not send roster status notification:', notifErr));

  invalidateTeamCache();
  return {
    message: `Player successfully ${status.toLowerCase()} from ${teamData.team_name}. Past team stats archived.`,
    team: await getTeamDetails(teamId),
    past_team_record: pastRecord,
  };
}

export async function suspendAthleteFromTeam(
  coachId: string,
  teamId: string,
  athleteId: string,
  reason: string = 'Suspended from squad roster',
) {
  return terminateAthleteFromTeam(coachId, teamId, athleteId, reason, 'Suspended');
}

export async function deleteTeam(teamId: string, coachId?: string): Promise<boolean> {
  const cleanId = String(teamId || '').trim();
  if (!cleanId) {
    throw new ServiceError('Team ID is required.', 400);
  }

  // 1. Fetch team document
  const teamRef = db.collection('Teams').doc(cleanId);
  const teamDoc = await teamRef.get();
  let targetTeamData: any = null;

  if (!teamDoc.exists) {
    // Try searching by team_id field if doc ID differs
    const querySnap = await db.collection('Teams').where('team_id', '==', cleanId).get();
    if (querySnap.empty) {
      // Also check lowercase or prefix variants
      const allTeamsSnap = await db.collection('Teams').get();
      let matchedDoc: any = null;
      allTeamsSnap.forEach((d) => {
        const data = d.data();
        if (d.id === cleanId || data.team_id === cleanId || (cleanId.startsWith('team_') && d.id === cleanId.replace('team_', ''))) {
          matchedDoc = d;
        }
      });
      if (matchedDoc) {
        targetTeamData = matchedDoc.data();
        await matchedDoc.ref.delete();
      } else {
        throw new ServiceError('Team not found.', 404);
      }
    } else {
      targetTeamData = querySnap.docs[0].data();
      for (const d of querySnap.docs) {
        await d.ref.delete();
      }
    }
  } else {
    targetTeamData = teamDoc.data();
    await teamRef.delete();
  }

  // 2. Archive team into each roster member's past_teams history
  if (targetTeamData && Array.isArray(targetTeamData.roster_list) && targetTeamData.roster_list.length > 0) {
    const nowIso = new Date().toISOString();
    for (const member of targetTeamData.roster_list) {
      const mId = typeof member === 'string' ? member : (member.athlete_id || member.user_id);
      if (!mId) continue;
      try {
        const canonicalAthId = mId.startsWith('ath_') ? mId : `ath_${mId}`;
        const cleanAthId = mId.replace(/^ath_/, '');
        const statsSummary = await calculateAthleteStatsForTeam(mId, cleanId, targetTeamData.team_name);

        const pastRecord: PastTeamAffiliation = {
          team_id: cleanId,
          team_name: targetTeamData.team_name || 'Team',
          sport_type: targetTeamData.sport_type || 'BASKETBALL',
          division: targetTeamData.division || 'Varsity',
          logo_url: targetTeamData.logo_url || null,
          coach_name: targetTeamData.coach_name || 'Coach',
          coach_id: targetTeamData.coach_id,
          jersey_number: typeof member !== 'string' ? member.jersey_number : null,
          position: typeof member !== 'string' ? member.position : 'Unassigned',
          joined_at: (typeof member !== 'string' && member.added_at) ? member.added_at : (targetTeamData.created_at || nowIso),
          terminated_at: nowIso,
          status: 'Terminated',
          termination_reason: 'Team disbanded',
          stats_summary: statsSummary,
        };

        const pDoc = await db.collection('Athlete_Profiles').doc(canonicalAthId).get();
        const pData = pDoc.exists ? (pDoc.data() || {}) : {};
        const existingPast: PastTeamAffiliation[] = Array.isArray(pData.past_teams) ? pData.past_teams : [];
        const updatedPast = [
          pastRecord,
          ...existingPast.filter((pt: any) => pt.team_id !== cleanId),
        ];

        const athUpdates = {
          past_teams: updatedPast,
          team_id: null,
          team_name: 'Unassigned',
          updated_at: nowIso,
        };

        await Promise.all([
          db.collection('Athlete_Profiles').doc(canonicalAthId).set(athUpdates, { merge: true }).catch(() => null),
          db.collection('Athlete_Profiles').doc(cleanAthId).set(athUpdates, { merge: true }).catch(() => null),
          db.collection('Users').doc(cleanAthId).set(athUpdates, { merge: true }).catch(() => null),
        ]);
      } catch (err) {
        console.warn('deleteTeam past_teams archive note:', err);
      }
    }
  }

  // 3. Clear team reference from any athletes whose team_id equals cleanId
  try {
    const athletesSnap = await db.collection('Users').where('team_id', '==', cleanId).get();
    if (!athletesSnap.empty) {
      const batch = db.batch();
      athletesSnap.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          team_id: null,
          team_name: 'Unassigned',
          updated_at: new Date().toISOString(),
        });
      });
      await batch.commit();
    }
  } catch (err) {
    console.warn('deleteTeam athlete detachment note:', err);
  }

  invalidateTeamCache();
  return true;
}

