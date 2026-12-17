import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthRequest } from '../middlewares/authMiddleware';
import { db } from '../utils/firebaseAdmin';
import { serverCache } from '../utils/cache';
import {
  submitMatchSession,
  processScoresheetOCR,
  scanScoresheetStandalone,
  scanMultipleScoresheetsStandalone,
  getMatchBoxscore,
  getMatchResultDetails,
} from '../services/matchService';
import { validateSubmitMatch, ServiceError } from '../validators/matchValidator';
import { MatchSubmissionPayload } from '../models/matchModel';
import { deleteMatchService } from '../services/validationService';
import {
  getCoachOwnershipScope,
  isMatchVisibleToCoach,
  filterMatchForCoach,
  filterPlayerListForCoach,
  getCoachTeamsInMatch,
  doesTeamNameMatch,
} from '../services/coachFilterHelper';

async function resolveCoachCaller(req: AuthRequest): Promise<{ coachId?: string; isCoach: boolean }> {
  let uid = req.user?.uid || (typeof req.query.coach_id === 'string' ? req.query.coach_id : undefined);
  let role = (req.user as any)?.role;

  if (!uid || !role) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const tokenStr = authHeader.split(' ')[1];
        const decoded: any = jwt.decode(tokenStr);
        if (decoded) {
          uid = uid || decoded.uid || decoded.user_id || decoded.coach_id || decoded.sub;
          role = role || decoded.role;
        }
      } catch (_) {}
    }
  }

  if (!uid) return { coachId: undefined, isCoach: false };

  const roleLower = String(role || '').toLowerCase();
  if (roleLower.includes('official') || roleLower.includes('admin') || roleLower === 'athlete') {
    return { coachId: uid, isCoach: false };
  }
  if (roleLower === 'coach') {
    return { coachId: uid, isCoach: true };
  }

  // Fallback: check if a Coach_Profiles document exists for this uid
  const cleanUid = String(uid).replace(/^coach_/, '');
  const [p1, p2] = await Promise.all([
    db.collection('Coach_Profiles').doc(cleanUid).get().catch(() => null),
    db.collection('Coach_Profiles').doc(`coach_${cleanUid}`).get().catch(() => null),
  ]);
  const isCoachProfile = Boolean((p1 && p1.exists) || (p2 && p2.exists));
  return { coachId: uid, isCoach: isCoachProfile || Boolean(req.query.coach_id) };
}

async function scopeMatchDetailForCoach(detail: any, coachId: string): Promise<any> {
  if (!detail || !coachId) return detail;
  const scope = await getCoachOwnershipScope(coachId);
  const matchContext = detail.match || detail;
  const scoped = { ...detail };

  if (Array.isArray(scoped.player_metrics)) {
    scoped.player_metrics = filterPlayerListForCoach(scoped.player_metrics, scope, matchContext);
  }
  if (Array.isArray(scoped.player_stats)) {
    scoped.player_stats = filterPlayerListForCoach(scoped.player_stats, scope, matchContext);
  }
  if (scoped.match) {
    scoped.match = filterMatchForCoach(scoped.match, scope);
  }
  if (scoped.sport_specific_details && typeof scoped.sport_specific_details === 'object') {
    const ssd = { ...scoped.sport_specific_details };
    if (Array.isArray(ssd.box_score)) {
      ssd.box_score = filterPlayerListForCoach(ssd.box_score, scope, matchContext);
    }
    if (Array.isArray(ssd.leaderboard)) {
      ssd.leaderboard = filterPlayerListForCoach(ssd.leaderboard, scope, matchContext);
    }
    if (Array.isArray(ssd.race_results)) {
      ssd.race_results = filterPlayerListForCoach(ssd.race_results, scope, matchContext);
    }
    scoped.sport_specific_details = ssd;
  }
  if (Array.isArray(scoped.participating_teams)) {
    const ownTeams = scoped.participating_teams.filter((t: any) => doesTeamNameMatch(String(t), scope.teamNames));
    scoped.participating_teams = ownTeams.length > 0 ? ownTeams : getCoachTeamsInMatch(matchContext, scope);
  }
  scoped.coach_scoped_teams = getCoachTeamsInMatch(matchContext, scope);
  return scoped;
}

export async function getAllMatchesHandler(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { coachId, isCoach } = await resolveCoachCaller(req);
    const showAll = req.query.all === 'true';
    const forceCoachScope = req.query.scope === 'coach';

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    // Check fast server cache for all matches (only bypass when explicitly requested via ?fresh=true)
    const cacheKey = `all_matches_raw`;
    const noCacheRequested = req.query.fresh === 'true';
    let allMatches = !noCacheRequested ? serverCache.get<any[]>(cacheKey) : null;

    if (!allMatches) {
      const snap = await db.collection('Match_Logs').get();
      allMatches = snap.docs.map((doc) => {
        const d = doc.data();
        const canonicalScoresheetUrl = d.scoresheet_url || d.scoresheetUrl || '';
        const hasCanonicalPlayerStats = Array.isArray(d.player_stats) && d.player_stats.length > 0;
        return {
          id: doc.id,
          match_id: doc.id,
          ...d,
          // Omit giant raw OCR blobs and duplicate legacy camelCase copies of arrays/data-URLs
          scoresheet_url: canonicalScoresheetUrl || undefined,
          scoresheetUrl: undefined,
          playerStats: hasCanonicalPlayerStats ? undefined : d.playerStats,
          scoresheet_data: undefined,
          parsed_tables: undefined,
          ocr_extracted_data_url: typeof d.ocr_extracted_data_url === 'string' && d.ocr_extracted_data_url.startsWith('data:') ? undefined : d.ocr_extracted_data_url,
        };
      });
      serverCache.set(cacheKey, allMatches, 60, ['matches']);
    }

    let matches = allMatches;
    if (coachId && (!showAll || forceCoachScope) && (isCoach || forceCoachScope || typeof req.query.coach_id === 'string')) {
      const scope = await getCoachOwnershipScope(coachId);

      // Fetch per-coach scoresheetRequests in cache (or live if expired) so each coach gets their own status & scoresheet URL
      const coachReqCacheKey = `coach_scoresheet_reqs_${coachId}`;
      const coachReqsRaw = !noCacheRequested
        ? await serverCache.getOrSet(
            coachReqCacheKey,
            async () => {
              const reqSnap = await db.collection('scoresheetRequests')
                .where('coachId', 'in', scope.possibleCoachIds)
                .get()
                .catch(() => null);
              if (!reqSnap || reqSnap.empty) return [];
              return reqSnap.docs.map((d) => d.data());
            },
            30,
            ['matches', `coach_${coachId}`]
          )
        : (await db.collection('scoresheetRequests').where('coachId', 'in', scope.possibleCoachIds).get().catch(() => null))?.docs.map((d) => d.data()) || [];

      const coachReqByMatchId = new Map<string, any>();
      for (const r of coachReqsRaw) {
        if (r?.matchId) coachReqByMatchId.set(String(r.matchId), r);
      }

      matches = allMatches
        .filter((m: any) => isMatchVisibleToCoach(m, scope))
        .map((m: any) => filterMatchForCoach(m, scope, coachReqByMatchId.get(m.match_id || m.id)));
    }

    res.status(200).json({ matches: matches || [] });
  } catch (error: any) {
    console.error('getAllMatchesHandler error:', error);
    res.status(200).json({ matches: [] });
  }
}

export async function submitMatch(req: AuthRequest, res: Response): Promise<void> {
  try {
    const raw = req.body || {};
    let coachId = req.user?.uid || (typeof req.query.coach_id === 'string' ? req.query.coach_id : undefined) || raw.coach_id || raw.logged_by_coach_id;
    if (!coachId || coachId === 'coach_default') {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const tokenStr = authHeader.split(' ')[1];
          const decoded: any = jwt.decode(tokenStr);
          if (decoded && (decoded.uid || decoded.user_id || decoded.coach_id || decoded.sub)) {
            coachId = decoded.uid || decoded.user_id || decoded.coach_id || decoded.sub;
          }
        } catch (_) {}
      }
    }
    if (!coachId) {
      coachId = 'coach_default';
    }
    const cleanCoachRawId = String(coachId).replace(/^coach_/, '');
    const canonicalCoachId = `coach_${cleanCoachRawId}`;
    let idempotencyKey = (req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || raw.idempotency_key) as string | undefined;
    if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
      idempotencyKey = `idemp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }
    const normalizedSport = String(raw.sport_type || 'Basketball').trim();
    const isTimedSport = /SWIM|TRACK|FIELD|RUN|RACE|ATHLETIC/i.test(normalizedSport);
    const playerStats = Array.isArray(raw.player_stats)
      ? raw.player_stats
      : Array.isArray(raw.player_metrics)
      ? raw.player_metrics.map((p: any) => ({
          athlete_id: p.athlete_id,
          player_name: p.athlete_name || p.full_name || p.player_name || 'Athlete',
          jersey_number: p.jersey_number ?? null,
          team_name: p.team_name || raw.home_team_name || raw.team_name || 'Home Team',
          pts: p.stats?.points ?? p.stats?.pts ?? p.pts ?? 0,
          ast: p.stats?.assists ?? p.stats?.ast ?? p.ast ?? 0,
          reb: p.stats?.rebounds ?? p.stats?.reb ?? p.reb ?? 0,
          stats: p.stats || {},
        }))
      : [];

    const playerStatsList = Array.isArray(raw.playerStats) && raw.playerStats.length > 0
      ? raw.playerStats
      : (Array.isArray(raw.player_stats) ? raw.player_stats : playerStats);

    let bestRank: number | null = null;
    if (raw.rank !== undefined && raw.rank !== null && !isNaN(Number(raw.rank))) {
      bestRank = Number(raw.rank);
    } else if (raw.place !== undefined && raw.place !== null && !isNaN(Number(raw.place))) {
      bestRank = Number(raw.place);
    } else if (raw.placement_rank !== undefined && raw.placement_rank !== null && !isNaN(Number(raw.placement_rank))) {
      bestRank = Number(raw.placement_rank);
    }

    if (bestRank === null && Array.isArray(playerStatsList) && playerStatsList.length > 0) {
      const validRanks = playerStatsList
        .map((p: any) => {
          const r = p.rank ?? p.place ?? p.placement_rank ?? p.stats?.rank ?? p.stats?.place ?? p.sport_stats?.rank ?? p.sport_stats?.place;
          const num = Number(r);
          return !isNaN(num) && num > 0 ? num : null;
        })
        .filter((r): r is number => r !== null);
      if (validRanks.length > 0) {
        bestRank = Math.min(...validRanks);
      }
    }

    let normalizedGameResult: string;
    let resultBadgeText: string = raw.result_badge_text || raw.resultBadgeText || '';

    if (isTimedSport) {
      if (bestRank !== null) {
        if (bestRank === 1) {
          normalizedGameResult = '1st Place';
          resultBadgeText = resultBadgeText || '1ST PLACE';
        } else if (bestRank === 2) {
          normalizedGameResult = '2nd Place';
          resultBadgeText = resultBadgeText || '2ND PLACE';
        } else if (bestRank === 3) {
          normalizedGameResult = '3rd Place';
          resultBadgeText = resultBadgeText || '3RD PLACE';
        } else {
          normalizedGameResult = `${bestRank}th Place`;
          resultBadgeText = resultBadgeText || `${bestRank}TH PLACE`;
        }
      } else if (raw.game_result) {
        normalizedGameResult = String(raw.game_result).trim();
        resultBadgeText = resultBadgeText || normalizedGameResult.toUpperCase();
      } else {
        normalizedGameResult = 'COMPLETED';
        resultBadgeText = resultBadgeText || 'COMPLETED';
      }
    } else {
      const rawResUpper = String(raw.game_result || '').toUpperCase();
      if (rawResUpper.includes('LO')) {
        normalizedGameResult = 'LOSS';
        resultBadgeText = resultBadgeText || 'RESULT LOSS';
      } else if (rawResUpper.includes('TIE') || rawResUpper.includes('DRAW')) {
        normalizedGameResult = 'TIE';
        resultBadgeText = resultBadgeText || 'RESULT TIE';
      } else if (raw.home_score !== undefined && raw.away_score !== undefined && !isNaN(Number(raw.home_score)) && !isNaN(Number(raw.away_score))) {
        normalizedGameResult = Number(raw.home_score) >= Number(raw.away_score) ? 'WIN' : 'LOSS';
        resultBadgeText = resultBadgeText || (Number(raw.home_score) >= Number(raw.away_score) ? 'RESULT WIN' : 'RESULT LOSS');
      } else {
        normalizedGameResult = 'WIN';
        resultBadgeText = resultBadgeText || 'RESULT WIN';
      }
    }

    const rosterAthletesList = Array.isArray(raw.rosterAthletes)
      ? raw.rosterAthletes
      : (Array.isArray(raw.roster_athletes) ? raw.roster_athletes : []);

    const awayRosterAthletesList = Array.isArray(raw.awayRosterAthletes)
      ? raw.awayRosterAthletes
      : (Array.isArray(raw.away_roster_athletes) ? raw.away_roster_athletes : []);

    const scoresheetUrlVal = raw.scoresheetUrl || raw.scoresheet_url || '';

    const resolvedMatchName = String(raw.matchName || raw.match_name || raw.game_name || raw.gameName || '').trim() || 'Match Game';

    const { isCoach } = await resolveCoachCaller(req);
    let scopedPlayerStatsList = playerStatsList;
    let scopedRosterAthletesList = rosterAthletesList;
    let scopedAwayRosterAthletesList = awayRosterAthletesList;
    let scopedRawPlayerMetrics = Array.isArray(raw.player_metrics) ? raw.player_metrics : undefined;
    let scopedRawRaceResults = Array.isArray(raw.race_results) ? raw.race_results : undefined;
    let scopedRawLeaderboard = Array.isArray(raw.leaderboard_entries) ? raw.leaderboard_entries : undefined;

    if (isCoach) {
      const coachScope = await getCoachOwnershipScope(canonicalCoachId);
      const strictFilter = (list: any[]) =>
        coachScope.coachAthletes.length > 0
          ? filterPlayerListForCoach(list, coachScope, raw)
          : [];
      const filterIds = (ids: any[]) =>
        ids.filter((rawId: any) => {
          const id = typeof rawId === 'object' ? (rawId?.athlete_id || rawId?.user_id || rawId?.id) : rawId;
          if (!id) return false;
          const s = String(id).trim().toLowerCase();
          const clean = s.replace(/^ath_/, '');
          return coachScope.athleteIds.has(s) || (clean && (coachScope.athleteIds.has(clean) || coachScope.athleteIds.has(`ath_${clean}`)));
        });

      scopedPlayerStatsList = strictFilter(playerStatsList);
      scopedRosterAthletesList = filterIds(rosterAthletesList);
      scopedAwayRosterAthletesList = filterIds(awayRosterAthletesList);
      if (scopedRawPlayerMetrics) scopedRawPlayerMetrics = strictFilter(scopedRawPlayerMetrics);
      if (scopedRawRaceResults) scopedRawRaceResults = strictFilter(scopedRawRaceResults);
      if (scopedRawLeaderboard) scopedRawLeaderboard = strictFilter(scopedRawLeaderboard);
    }

    const payload: MatchSubmissionPayload = {
      ...raw,
      coach_id: canonicalCoachId,
      logged_by_coach_id: cleanCoachRawId,
      coaching_staff: [cleanCoachRawId, canonicalCoachId],
      assigned_coaches: [cleanCoachRawId, canonicalCoachId],
      team_id: raw.team_id || raw.team_name || raw.home_team_name || 'team_home',
      sport_type: normalizedSport as any,
      matchName: resolvedMatchName,
      match_name: resolvedMatchName,
      gameName: resolvedMatchName,
      game_name: resolvedMatchName,
      match_type: raw.match_type || raw.game_type || 'Practice',
      match_date: raw.match_date || raw.date_time || new Date().toISOString(),
      location: raw.location || 'Stadium',
      opponent_team_name: raw.opponent_team_name || raw.away_team_name || (isTimedSport ? '' : 'OPPONENT'),
      game_result: normalizedGameResult as any,
      rank: bestRank !== null ? bestRank : (raw.rank !== undefined ? raw.rank : undefined),
      place: bestRank !== null ? bestRank : (raw.place !== undefined ? raw.place : undefined),
      placement_rank: bestRank !== null ? bestRank : (raw.placement_rank !== undefined ? raw.placement_rank : undefined),
      result_badge_text: resultBadgeText,
      resultBadgeText: resultBadgeText,
      home_score: raw.home_score !== undefined ? Number(raw.home_score) : undefined,
      away_score: raw.away_score !== undefined ? Number(raw.away_score) : undefined,
      notes: raw.notes || '',
      player_stats: scopedPlayerStatsList,
      playerStats: scopedPlayerStatsList,
      ...(scopedRawPlayerMetrics ? { player_metrics: scopedRawPlayerMetrics } : {}),
      ...(scopedRawRaceResults ? { race_results: scopedRawRaceResults } : {}),
      ...(scopedRawLeaderboard ? { leaderboard_entries: scopedRawLeaderboard } : {}),
      roster_athletes: scopedRosterAthletesList,
      rosterAthletes: scopedRosterAthletesList,
      away_roster_athletes: scopedAwayRosterAthletesList,
      awayRosterAthletes: scopedAwayRosterAthletesList,
      scoresheet_url: scoresheetUrlVal,
      scoresheetUrl: scoresheetUrlVal,
    };

    const errors = validateSubmitMatch(payload, idempotencyKey);
    if (errors.length > 0) {
      res.status(400).json({ errors });
      return;
    }

    const result = await submitMatchSession(coachId, payload, idempotencyKey);
    serverCache.delete('all_matches_raw');
    serverCache.invalidateTags(['matches', 'dashboard', 'validations']);
    res.status(201).json(result);
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('submitMatch error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error), stack: error?.stack });
  }
}

function extractFile(req: any): Express.Multer.File | undefined {
  if (req.file) return req.file;
  if (Array.isArray(req.files) && req.files.length > 0) return req.files[0];
  if (req.files && typeof req.files === 'object') {
    const keys = Object.keys(req.files);
    for (const key of keys) {
      if (Array.isArray(req.files[key]) && req.files[key].length > 0) {
        return req.files[key][0];
      }
    }
  }

  // Support JSON payload with base64 string or csv text
  const base64Str = req.body?.base64 || req.body?.image || req.body?.file || req.body?.data || req.body?.scoresheet;
  if (typeof base64Str === 'string' && base64Str.trim().length > 0) {
    let cleanBase64 = base64Str.trim();
    let mimeType = req.body?.mimetype || req.body?.mime_type || 'image/jpeg';
    if (cleanBase64.startsWith('data:')) {
      const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1];
        cleanBase64 = match[2];
      }
    }
    try {
      const buffer = Buffer.from(cleanBase64, 'base64');
      return {
        fieldname: 'file',
        originalname: req.body?.filename || req.body?.file_name || 'scoresheet.jpg',
        encoding: '7bit',
        mimetype: mimeType,
        buffer,
        size: buffer.length,
      } as Express.Multer.File;
    } catch {}
  }

  // Support JSON payload with files array
  if (Array.isArray(req.body?.files) && req.body.files.length > 0) {
    const item = req.body.files[0];
    const b64 = item?.base64 || item?.image || item?.file || item?.data;
    if (typeof b64 === 'string' && b64.trim().length > 0) {
      let cleanBase64 = b64.trim();
      let mimeType = item?.mimetype || item?.mime_type || 'image/jpeg';
      if (cleanBase64.startsWith('data:')) {
        const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          mimeType = match[1];
          cleanBase64 = match[2];
        }
      }
      try {
        const buffer = Buffer.from(cleanBase64, 'base64');
        return {
          fieldname: 'file',
          originalname: item?.filename || item?.file_name || 'scoresheet.jpg',
          encoding: '7bit',
          mimetype: mimeType,
          buffer,
          size: buffer.length,
        } as Express.Multer.File;
      } catch {}
    }
  }

  // Support CSV string in body
  if (typeof req.body?.csv === 'string' && req.body.csv.trim().length > 0) {
    const buffer = Buffer.from(req.body.csv, 'utf-8');
    return {
      fieldname: 'file',
      originalname: req.body?.filename || 'scoresheet.csv',
      encoding: '7bit',
      mimetype: 'text/csv',
      buffer,
      size: buffer.length,
    } as Express.Multer.File;
  }

  return undefined;
}

export async function uploadScoresheet(req: AuthRequest, res: Response): Promise<void> {
  try {
    const matchId = Array.isArray(req.params.matchId) ? req.params.matchId[0] : req.params.matchId;
    const file = extractFile(req);
    const customKey = (req.headers['x-gemini-key'] as string) || (req.headers['x-api-key'] as string) || (req.query.gemini_key as string) || (req.query.apiKey as string) || (req.body?.gemini_key as string) || (req.body?.apiKey as string);

    if (!matchId) {
      res.status(400).json({ error: 'Match ID is required.' });
      return;
    }

    const parsedResult = await processScoresheetOCR(matchId, file, customKey);
    serverCache.invalidateTags(['matches', 'dashboard', 'validations', `match_${matchId}`]);
    res.status(200).json({
      message: 'Scoresheet uploaded and OCR table parsing completed successfully.',
      ...parsedResult,
    });
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('uploadScoresheet error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}

async function validateCoachScoresheetPermissions(
  reqUser: any,
  authHeader: string | undefined,
  result: any
): Promise<{ valid: boolean; error?: string; message?: string }> {
  let uid = reqUser?.uid || reqUser?.user_id;
  let role = reqUser?.role;

  if (!uid && authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded: any = jwt.decode(token);
      if (decoded) {
        uid = decoded.uid || decoded.user_id || decoded.coach_id || decoded.sub;
        role = decoded.role;
      }
    } catch (_) {}
  }

  if (!uid) {
    return { valid: true };
  }

  const cleanUid = String(uid).replace(/^coach_/, '');
  const possibleCoachIds = Array.from(new Set([uid, `coach_${cleanUid}`, cleanUid].filter(Boolean)));

  // If role isn't explicitly Coach, check if a Coach_Profiles doc exists for this user
  let coachProfile: any = null;
  for (const cid of possibleCoachIds) {
    const snap = await db.collection('Coach_Profiles').doc(cid).get().catch(() => null);
    if (snap && snap.exists) {
      coachProfile = snap.data();
      break;
    }
  }

  // If not a coach, skip validation (e.g. system admin or tournament official)
  if (!coachProfile && String(role || '').toLowerCase() !== 'coach') {
    return { valid: true };
  }

  // 1. Fetch coach teams
  const [teamsSnap1, teamsSnap2] = await Promise.all([
    db.collection('Teams').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
    db.collection('Teams').where('coachId', 'in', possibleCoachIds).get().catch(() => null),
  ]);
  const teamDocs = new Map<string, any>();
  [teamsSnap1, teamsSnap2].forEach(snap => {
    if (snap && !snap.empty) {
      snap.forEach(d => teamDocs.set(d.id, d.data()));
    }
  });
  const coachTeams = Array.from(teamDocs.values());

  // 2. Compile coach sports
  const coachSports = new Set<string>();
  if (coachProfile?.sport_type) coachSports.add(String(coachProfile.sport_type).toUpperCase().trim());
  if (coachProfile?.sports_focus) coachSports.add(String(coachProfile.sports_focus).toUpperCase().trim());
  coachTeams.forEach((t: any) => {
    if (t.sport_type) coachSports.add(String(t.sport_type).toUpperCase().trim());
  });

  const normalizeSport = (s: string) => {
    const up = String(s || '').toUpperCase().trim();
    if (up.includes('BASKET')) return 'BASKETBALL';
    if (up.includes('VOLLEY')) return 'VOLLEYBALL';
    if (up.includes('SWIM') || up.includes('AQUATIC')) return 'SWIMMING';
    if (up.includes('TRACK') || up.includes('FIELD') || up.includes('ATHLETIC')) return 'TRACK AND FIELD';
    if (up.includes('SOCCER') || up.includes('FOOTBALL')) return 'SOCCER';
    if (up.includes('BADMINTON')) return 'BADMINTON';
    if (up.includes('PICKLE')) return 'PICKLEBALL';
    if (up.includes('BASE') || up.includes('SOFT')) return 'BASEBALL';
    return up;
  };

  const scannedSport = String(result?.sport_type || result?.sport || result?.match_info?.sport_type || '').toUpperCase().trim();
  const normScanned = normalizeSport(scannedSport);
  const normCoachSports = Array.from(coachSports).map(normalizeSport);

  // Check 1: Sport Alignment Check
  if (normCoachSports.length > 0 && normScanned && !normCoachSports.includes(normScanned)) {
    return {
      valid: false,
      error: 'SPORT_MISMATCH',
      message: `Sport Mismatch: The uploaded scoresheet is for ${normScanned}, which is not aligned with your coached sport (${normCoachSports.join(' / ')}). Please upload a valid scoresheet for your sport.`,
    };
  }

  // Check 2: Scouted Players Check
  const [scoutSnap1, scoutSnap2] = await Promise.all([
    db.collection('Scouting_Registry').where('coach_scout_id', 'in', possibleCoachIds).get().catch(() => null),
    db.collection('Scouting_Registry').where('coach_id', 'in', possibleCoachIds).get().catch(() => null),
  ]);

  const knownPlayerNames: string[] = [];
  const knownPlayerIds: string[] = [];

  [scoutSnap1, scoutSnap2].forEach(snap => {
    if (snap && !snap.empty) {
      snap.forEach(d => {
        const sData = d.data();
        if (sData.athlete_id) knownPlayerIds.push(String(sData.athlete_id).toLowerCase().trim());
        if (sData.athlete_name) knownPlayerNames.push(String(sData.athlete_name).toLowerCase().trim());
        const dAth = sData.athlete_details || {};
        const detName = (dAth.first_name || dAth.last_name ? `${dAth.first_name || ''} ${dAth.last_name || ''}`.trim() : '');
        if (detName) knownPlayerNames.push(detName.toLowerCase().trim());
      });
    }
  });

  coachTeams.forEach((t: any) => {
    const roster = Array.isArray(t.roster_list) ? t.roster_list : Array.isArray(t.athletes) ? t.athletes : [];
    roster.forEach((r: any) => {
      if (r.athlete_id) knownPlayerIds.push(String(r.athlete_id).toLowerCase().trim());
      if (r.user_id) knownPlayerIds.push(String(r.user_id).toLowerCase().trim());
      const rName = r.full_name || `${r.first_name || ''} ${r.last_name || ''}`.trim() || r.name;
      if (rName) knownPlayerNames.push(String(rName).toLowerCase().trim());
    });
  });

  if (Array.isArray(coachProfile?.athletes_managed)) {
    coachProfile.athletes_managed.forEach((am: any) => {
      if (am.athlete_id || am.id) knownPlayerIds.push(String(am.athlete_id || am.id).toLowerCase().trim());
      const amName = am.name || am.full_name;
      if (amName) knownPlayerNames.push(String(amName).toLowerCase().trim());
    });
  }

  const normalizePlayerName = (name: string): string => {
    return String(name || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  };

  const doesPlayerMatch = (detectedName: string, knownName: string): boolean => {
    const normDet = normalizePlayerName(detectedName);
    const normKnown = normalizePlayerName(knownName);
    if (!normDet || !normKnown) return false;
    if (normDet === normKnown) return true;
    if (normDet.includes(normKnown) || normKnown.includes(normDet)) return true;

    const detTokens = normDet.split(' ').filter(t => t.length > 1);
    const knownTokens = normKnown.split(' ').filter(t => t.length > 1);
    if (detTokens.length === 0 || knownTokens.length === 0) return false;

    const detLast = detTokens[detTokens.length - 1];
    const knownLast = knownTokens[knownTokens.length - 1];
    if (detLast.length >= 3 && detLast === knownLast) {
      const detFirst = detTokens[0];
      const knownFirst = knownTokens[0];
      if (detFirst === knownFirst || detFirst[0] === knownFirst[0]) return true;
      if (detTokens.some(dt => knownTokens.includes(dt))) return true;
    }

    const shared = detTokens.filter(dt => knownTokens.includes(dt));
    if (shared.length >= 2) return true;

    return false;
  };

  const allResultPlayers: any[] = [];
  if (Array.isArray(result?.player_summary)) allResultPlayers.push(...result.player_summary);
  if (Array.isArray(result?.matches)) {
    result.matches.forEach((m: any) => {
      if (Array.isArray(m.player_summary)) allResultPlayers.push(...m.player_summary);
    });
  }

  const isKnownCoachPlayer = (p: any): boolean => {
    const pId = String(p?.athlete_id || p?.user_id || '').toLowerCase().trim();
    const pName = String(p?.player_name || p?.name || '').trim();
    if (pId && knownPlayerIds.some(kId => pId === kId || pId.includes(kId) || kId.includes(pId))) return true;
    if (pName && knownPlayerNames.some(kName => doesPlayerMatch(pName, kName))) return true;
    return false;
  };

  const hasScouted = allResultPlayers.some(isKnownCoachPlayer);

  if ((knownPlayerNames.length > 0 || knownPlayerIds.length > 0) && !hasScouted) {
    return {
      valid: false,
      error: 'NO_SCOUTED_PLAYERS',
      message: 'No Scouted Players Found: None of the athletes on this scoresheet are scouted or coached by you. Please upload a scoresheet that includes your scouted or team players.',
    };
  }

  // Strictly record only the coach's own rostered/managed players across all sports
  if (knownPlayerNames.length > 0 || knownPlayerIds.length > 0) {
    if (Array.isArray(result?.player_summary)) {
      const filtered = result.player_summary.filter(isKnownCoachPlayer);
      if (filtered.length > 0) result.player_summary = filtered;
    }
    if (Array.isArray(result?.matches)) {
      result.matches.forEach((m: any) => {
        if (Array.isArray(m?.player_summary)) {
          const filtered = m.player_summary.filter(isKnownCoachPlayer);
          if (filtered.length > 0) m.player_summary = filtered;
        }
      });
    }
  }

  return { valid: true };
}

export async function scanStandaloneScoresheet(req: AuthRequest, res: Response): Promise<void> {
  try {
    const file = extractFile(req);
    const customKey = (req.headers['x-gemini-key'] as string) || (req.headers['x-api-key'] as string) || (req.query.gemini_key as string) || (req.query.apiKey as string) || (req.body?.gemini_key as string) || (req.body?.apiKey as string);

    const result = await scanScoresheetStandalone(file, customKey);

    const validation = await validateCoachScoresheetPermissions(req.user, req.headers.authorization, result);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error, message: validation.message });
      return;
    }

    res.status(200).json({
      message: 'Scoresheet scanned and parsed successfully.',
      ...result,
    });
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('scanStandaloneScoresheet error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}

export async function scanMultiScoresheetsHandler(req: AuthRequest, res: Response): Promise<void> {
  try {
    let files: Express.Multer.File[] = [];
    if (Array.isArray(req.files)) {
      files = req.files as Express.Multer.File[];
    } else if (req.files && typeof req.files === 'object') {
      for (const key of Object.keys(req.files)) {
        const item = (req.files as any)[key];
        if (Array.isArray(item)) files.push(...item);
        else if (item) files.push(item);
      }
    } else if (req.file) {
      files = [req.file];
    }

    // Support JSON body with files array containing base64 strings
    if (files.length === 0 && Array.isArray(req.body?.files) && req.body.files.length > 0) {
      for (let i = 0; i < req.body.files.length; i++) {
        const item = req.body.files[i];
        const base64Str = item?.base64 || item?.image || item?.file || item?.data;
        if (typeof base64Str === 'string' && base64Str.trim().length > 0) {
          let cleanBase64 = base64Str.trim();
          let mimeType = item?.mimetype || item?.mime_type || 'image/jpeg';
          if (cleanBase64.startsWith('data:')) {
            const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              mimeType = match[1];
              cleanBase64 = match[2];
            }
          }
          try {
            const buffer = Buffer.from(cleanBase64, 'base64');
            files.push({
              fieldname: `file_${i}`,
              originalname: item?.filename || item?.file_name || `scoresheet_${i + 1}.jpg`,
              encoding: '7bit',
              mimetype: mimeType,
              buffer,
              size: buffer.length,
            } as Express.Multer.File);
          } catch {}
        }
      }
    }

    if (files.length === 0) {
      res.status(400).json({ error: 'No scoresheet files uploaded.' });
      return;
    }

    const customKey = (req.headers['x-gemini-key'] as string) || (req.headers['x-api-key'] as string) || (req.query.gemini_key as string) || (req.query.apiKey as string) || (req.body?.gemini_key as string) || (req.body?.apiKey as string);

    const result = await scanMultipleScoresheetsStandalone(files, customKey);

    const validation = await validateCoachScoresheetPermissions(req.user, req.headers.authorization, result);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error, message: validation.message });
      return;
    }

    res.status(200).json({
      message: `Successfully processed and parsed ${files.length} scoresheet files.`,
      ...result,
    });
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('scanMultiScoresheetsHandler error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}

export async function getBoxscore(req: AuthRequest, res: Response): Promise<void> {
  try {
    const matchId = Array.isArray(req.params.matchId) ? req.params.matchId[0] : req.params.matchId;

    if (!matchId) {
      res.status(400).json({ error: 'Match ID is required.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    const cacheKey = `boxscore_${matchId}`;
    let boxscore = serverCache.get<any>(cacheKey);
    if (!boxscore) {
      boxscore = await getMatchBoxscore(matchId);
      serverCache.set(cacheKey, boxscore, 60, ['matches', `match_${matchId}`]);
    }

    const { coachId, isCoach } = await resolveCoachCaller(req);
    const payload = (isCoach && coachId)
      ? await scopeMatchDetailForCoach(boxscore, coachId)
      : boxscore;

    res.status(200).json(payload);
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('getBoxscore error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}

export async function getMatchDetailsHandler(req: AuthRequest, res: Response): Promise<void> {
  try {
    const matchId = Array.isArray(req.params.matchId) ? req.params.matchId[0] : req.params.matchId;

    if (!matchId) {
      res.status(400).json({ error: 'Match ID is required.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    const cacheKey = `details_${matchId}`;
    let details = serverCache.get<any>(cacheKey);
    if (!details) {
      details = await getMatchResultDetails(matchId);
      serverCache.set(cacheKey, details, 60, ['matches', `match_${matchId}`]);
    }

    const { coachId, isCoach } = await resolveCoachCaller(req);
    const payload = (isCoach && coachId)
      ? await scopeMatchDetailForCoach(details, coachId)
      : details;

    res.status(200).json(payload);
  } catch (error: any) {
    if (error instanceof ServiceError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    console.error('getMatchDetailsHandler error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}

export async function clearMatchesHandler(req: AuthRequest, res: Response): Promise<void> {
  try {
    let coachId = req.user?.uid || (typeof req.query.coach_id === 'string' ? req.query.coach_id : undefined) || (typeof req.body?.coach_id === 'string' ? req.body.coach_id : undefined);
    if (!coachId) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
          const tokenStr = authHeader.split(' ')[1];
          const decoded: any = jwt.decode(tokenStr);
          coachId = decoded?.uid || decoded?.user_id || decoded?.coach_id || decoded?.sub;
        } catch (_) {}
      }
    }

    const matchIds: string[] = Array.isArray(req.body?.match_ids) ? req.body.match_ids : [];
    let deletedCount = 0;

    if (matchIds.length > 0) {
      await Promise.all(matchIds.map(async (mId) => {
        try {
          await deleteMatchService(mId, true);
          const cleanId = String(mId).replace(/^#/, '').trim();
          const idVariants = Array.from(new Set([mId, cleanId, `match_${cleanId}`, `MATCH_${cleanId}`])).filter(Boolean);
          for (const variant of idVariants) {
            await db.collection('Match_Logs').doc(variant).delete().catch(() => null);
            await db.collection('Matches').doc(variant).delete().catch(() => null);
          }
        } catch (_) {}
      }));
      deletedCount += matchIds.length;
    }

    if (coachId) {
      const cleanCoachId = String(coachId).replace(/^coach_/, '');
      const possibleIds = Array.from(new Set([coachId, cleanCoachId, `coach_${cleanCoachId}`])).filter(Boolean);

      const [qStaff, qCoach, qLogged, qAssigned, qCreated] = await Promise.all([
        db.collection('Match_Logs').where('coaching_staff', 'array-contains-any', possibleIds).get().catch(() => null),
        db.collection('Match_Logs').where('coach_id', 'in', possibleIds).get().catch(() => null),
        db.collection('Match_Logs').where('logged_by_coach_id', 'in', possibleIds).get().catch(() => null),
        db.collection('Match_Logs').where('assigned_coaches', 'array-contains-any', possibleIds).get().catch(() => null),
        db.collection('Match_Logs').where('created_by', 'in', possibleIds).get().catch(() => null),
      ]);
      const coachDocs = new Set<string>();
      [qStaff, qCoach, qLogged, qAssigned, qCreated].forEach((snap) => {
        if (snap && !snap.empty) snap.docs.forEach((d) => coachDocs.add(d.id));
      });
      if (coachDocs.size > 0) {
        await Promise.all(Array.from(coachDocs).map((id) => deleteMatchService(id, true).catch(() => null)));
        deletedCount += coachDocs.size;
      }
    }

    serverCache.invalidateTags(['matches', 'dashboard', 'validations', 'schedules', 'audits']);
    serverCache.delete('all_matches_raw');
    if (coachId) {
      serverCache.delete(`coach_teams_${coachId}`);
      serverCache.delete(`coach_athletes_${coachId}`);
    }
    res.status(200).json({ success: true, message: `Cleared ${deletedCount} match(es).`, count: deletedCount });
  } catch (error: any) {
    console.error('clearMatchesHandler error:', error);
    res.status(500).json({ error: 'Internal server error.', details: error?.message || String(error) });
  }
}
