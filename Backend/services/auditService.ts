import { db } from '../utils/firebaseAdmin';
import { ServiceError } from '../validators/matchValidator';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import {
  CoachScope,
  getCoachOwnershipScope,
  isMatchVisibleToCoach,
  filterPlayerListForCoach,
  getCoachTeamsInMatch,
} from './coachFilterHelper';

export interface OfficialAudit {
  validation_id: string;
  audit_id: string;
  match_id: string;
  requested_by_coach_id: string;
  requested_by: string;
  official_id: string | null;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Certify';
  verification_status?: 'Pending' | 'Certify' | 'Reject';
  requested_at: string;
  certified_at?: string;
}

/**
 * Submit a formal audit request to the appointed Tournament Official.
 */
export async function submitAuditRequest(
  coachId: string,
  matchId: string,
  fallbackMatchData?: any
): Promise<OfficialAudit> {
  const matchRef = db.collection('Match_Logs').doc(matchId);
  const matchDoc = await matchRef.get();

  let matchData = matchDoc.exists ? matchDoc.data()! : null;

  if (!matchData) {
    // If the match does not exist in Firestore yet, automatically seed it into Match_Logs
    matchData = {
      match_id: matchId,
      team_id: fallbackMatchData?.team_id || 'team_default',
      home_team_name: fallbackMatchData?.home_team_name || fallbackMatchData?.home_team || 'Home Team',
      away_team_name: fallbackMatchData?.away_team_name || fallbackMatchData?.away_team || 'Away Team',
      league_name: fallbackMatchData?.league_name || 'BATANG PINOY',
      sport_type: fallbackMatchData?.sport_type || 'BASKETBALL',
      match_date: fallbackMatchData?.match_date || new Date().toISOString(),
      location: fallbackMatchData?.location || 'Metro Sports Arena',
      notes: Array.isArray(fallbackMatchData?.coach_notes)
        ? fallbackMatchData.coach_notes.join(' ')
        : fallbackMatchData?.notes || '',
      audit_status: 'Pending',
      verification_status: 'Pending',
      is_certified: false,
      logged_by_coach_id: coachId,
      created_at: new Date().toISOString(),
    };
    await matchRef.set(matchData);
  }

  const auditId = crypto.randomUUID();
  const now = new Date().toISOString();

  const auditData: OfficialAudit = {
    validation_id: auditId,
    audit_id: auditId,
    match_id: matchId,
    requested_by_coach_id: coachId,
    requested_by: coachId,
    official_id: null,
    status: 'Pending',
    verification_status: 'Pending',
    requested_at: now,
  };

  const batch = db.batch();
  const auditRef = db.collection('Official_Audits').doc(auditId);
  const validationRef = db.collection('Official_Validations').doc(auditId);

  batch.set(auditRef, auditData);
  batch.set(validationRef, auditData);
  batch.update(matchRef, {
    audit_status: 'Pending',
    verification_status: 'Pending',
  });

  const officialTitle =
    (matchData.customGameTitle && String(matchData.customGameTitle).trim()) ||
    (matchData.custom_game_title && String(matchData.custom_game_title).trim()) ||
    (matchData.matchName && String(matchData.matchName).trim()) ||
    (matchData.match_name && String(matchData.match_name).trim()) ||
    (matchData.gameName && String(matchData.gameName).trim()) ||
    (matchData.game_name && String(matchData.game_name).trim()) ||
    (fallbackMatchData?.customGameTitle && String(fallbackMatchData.customGameTitle).trim()) ||
    (fallbackMatchData?.matchName && String(fallbackMatchData.matchName).trim()) ||
    `${matchData.home_team_name || 'Home'} vs ${matchData.away_team_name || 'Away'}`;

  const reqDocId = `req_${matchId}_${coachId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const coachName = fallbackMatchData?.coach_name || fallbackMatchData?.coachName || 'Coach';
  const sportType = matchData.sport_type || 'BASKETBALL';

  // Dispatch real-time notification to tournament officials
  const notifId = `notif_${crypto.randomUUID()}`;
  batch.set(db.collection('Official_Notifications').doc(notifId), {
    notification_id: notifId,
    title: `Scoresheet Request: ${officialTitle}`,
    message: `${coachName} submitted a scoresheet verification request for ${officialTitle}.`,
    type: 'AUDIT_REQUEST',
    match_id: matchId,
    audit_id: auditId,
    request_id: reqDocId,
    requested_by_coach: coachName,
    match_context: officialTitle,
    matchName: officialTitle,
    customGameTitle: officialTitle,
    custom_game_title: officialTitle,
    match_name: officialTitle,
    sport_discipline: sportType,
    is_read: false,
    created_at: now,
    timestamp: now,
  });

  // Synchronize scoresheetRequests collection
  batch.set(db.collection('scoresheetRequests').doc(reqDocId), {
    id: reqDocId,
    requestId: reqDocId,
    coachId,
    coachName: fallbackMatchData?.coach_name || fallbackMatchData?.coachName || 'Coach',
    teamId: matchData.team_id || 'team_default',
    matchId,
    matchName: officialTitle,
    customGameTitle: officialTitle,
    custom_game_title: officialTitle,
    match_name: officialTitle,
    gameName: officialTitle,
    game_name: officialTitle,
    sportType: matchData.sport_type || 'BASKETBALL',
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    is_read_by_official: false,
    is_read_by_coach: true,
  }, { merge: true });

  await batch.commit();

  return auditData;
}

/**
 * Compiles a certified PDF match report scoped strictly to ONLY the requesting coach's teams and players.
 */
export async function compileScopedMatchPdfBuffer(
  matchId: string,
  matchData: any,
  scope: CoachScope,
  officialNameOverride?: string,
  certificationDateOverride?: string
): Promise<Buffer> {
  // Fetch audit and metrics in parallel to minimize latency
  const [auditsSnapshot, metricsSnapshot] = await Promise.all([
    db.collection('Official_Audits')
      .where('match_id', '==', matchId)
      .limit(1)
      .get()
      .catch(() => null),
    db.collection('Performance_Metrics').where('match_id', '==', matchId).get().catch(() => null),
  ]);

  let officialName = officialNameOverride || 'Official Tournament Referee';
  let certificationDate = certificationDateOverride || matchData.updated_at || new Date().toISOString();

  if (!officialNameOverride && auditsSnapshot && !auditsSnapshot.empty) {
    const auditData = auditsSnapshot.docs[0].data();
    certificationDate = auditData.certified_at || certificationDate;
    if (auditData.official_id) {
      const officialUserDoc = await db.collection('Users').doc(auditData.official_id).get().catch(() => null);
      if (officialUserDoc && officialUserDoc.exists) {
        const oData = officialUserDoc.data()!;
        officialName = `${oData.first_name || ''} ${oData.last_name || ''}`.trim() || officialName;
      }
    }
  }

  // Collect raw metrics from Performance_Metrics or fallback to Match_Logs.player_stats
  const rawMetrics: any[] = [];
  if (metricsSnapshot && !metricsSnapshot.empty) {
    const athleteIds = Array.from(new Set(metricsSnapshot.docs.map((doc) => doc.data().athlete_id).filter(Boolean)));
    const athleteDocs = await Promise.all(
      athleteIds.map(async (athId) => {
        const uid = String(athId).replace(/^ath_/, '');
        const [uDoc, pDoc] = await Promise.all([
          db.collection('Users').doc(uid).get().catch(() => null),
          db.collection('Athlete_Profiles').doc(athId).get().catch(() => null),
        ]);
        return { athId, user: uDoc?.exists ? uDoc.data() : null, profile: pDoc?.exists ? pDoc.data() : null };
      }),
    );

    const athleteInfoMap = new Map<string, { name: string; team_name: string }>();
    athleteDocs.forEach((item) => {
      const fullName =
        item.profile?.full_name ||
        (item.user ? `${item.user.first_name || ''} ${item.user.last_name || ''}`.trim() : '') ||
        'Athlete';
      athleteInfoMap.set(item.athId, {
        name: fullName,
        team_name: item.profile?.team_name || '',
      });
    });

    metricsSnapshot.docs.forEach((doc) => {
      const data = doc.data();
      const info = athleteInfoMap.get(data.athlete_id);
      rawMetrics.push({
        athlete_id: data.athlete_id,
        player_name: data.player_name || info?.name || 'Athlete',
        team_name: data.team_name || info?.team_name || '',
        sport_category: data.sport_category || matchData.sport_type || 'N/A',
        efficiency: data.calculated_player_efficiency || 0,
        stats: data.sport_stats || {},
      });
    });
  } else {
    const fallbackStats = Array.isArray(matchData.player_stats)
      ? matchData.player_stats
      : Array.isArray(matchData.playerStats)
      ? matchData.playerStats
      : Array.isArray(matchData.scoresheet_data?.player_summary)
      ? matchData.scoresheet_data.player_summary
      : [];
    fallbackStats.forEach((p: any, idx: number) => {
      rawMetrics.push({
        athlete_id: p.athlete_id || p.user_id || p.id || `ath_${idx}`,
        player_name: p.player_name || p.full_name || p.name || 'Athlete',
        team_name: p.team_name || p.team || '',
        sport_category: matchData.sport_type || 'N/A',
        efficiency: p.calculated_efficiency || p.calculated_player_efficiency || p.per || 0,
        stats: p.sport_stats || p.stats || p,
      });
    });
  }

  // Strictly scope player metrics to ONLY the requesting coach's teams & athletes
  const scopedMetrics = filterPlayerListForCoach(rawMetrics, scope, matchData);
  const scopedTeams = getCoachTeamsInMatch(matchData, scope);
  const coachTeamHeader = scopedTeams.length > 0 ? scopedTeams.join(', ') : (matchData.home_team_name || 'Your Team');

  return new Promise<Buffer>((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      // Header Banner
      doc.rect(0, 0, doc.page.width, 15).fill('#1E3A8A');
      doc.moveDown(2);

      // Document Title
      doc.fillColor('#1E3A8A').fontSize(22).text('CERTIFIED COACH SCORESHEET', { align: 'center', underline: true });
      doc.moveDown(0.5);
      doc.fillColor('#0F766E').fontSize(10).text(`TEAM-SCOPED OFFICIAL EXTRACT: ${coachTeamHeader.toUpperCase()}`, { align: 'center' });
      doc.moveDown(1.5);

      // Match Summary Section
      doc.fillColor('#374151').fontSize(14).text('Match Information', { underline: true });
      doc.moveDown(0.5);

      const matchTitle =
        matchData.customGameTitle ||
        matchData.matchName ||
        matchData.match_name ||
        matchData.game_name ||
        `${matchData.home_team_name || 'Home'} vs ${matchData.away_team_name || 'Away'}`;

      doc.fontSize(10).fillColor('#4B5563');
      doc.text(`Match: ${matchTitle} (${matchId})`);
      doc.text(`Your Team(s): ${coachTeamHeader}`);
      doc.text(`Sport: ${matchData.sport_type || 'N/A'}`);
      doc.text(`Type / Season: ${matchData.match_type || 'N/A'}`);
      doc.text(`Date: ${matchData.match_date ? new Date(matchData.match_date).toLocaleDateString() : 'N/A'}`);
      doc.text(`Location: ${matchData.location || 'N/A'}`);
      doc.moveDown(1.5);

      // Coach Notes Section
      doc.fontSize(14).fillColor('#1E3A8A').text('Official Notes', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(10).fillColor('#4B5563').text(matchData.notes || 'Official scoresheet extract verified for your roster.');
      doc.moveDown(1.5);

      // Box Scores Table (Coach's Players Only)
      doc.fontSize(14).fillColor('#1E3A8A').text('Roster Box Scores & Performance', { underline: true });
      doc.moveDown(0.5);

      if (scopedMetrics.length === 0) {
        doc.fontSize(10).fillColor('#4B5563').text('No statistics recorded for your rostered players in this match.');
        doc.moveDown(1.5);
      } else {
        const sportUpper = String(matchData.sport_type || '').toUpperCase();
        const isTimed = sportUpper.includes('SWIM') || sportUpper.includes('TRACK') || sportUpper.includes('FIELD') || sportUpper.includes('RUN');

        doc.fontSize(9.5).fillColor('#1E3A8A');
        doc.text('Player Name', 50, doc.y, { width: 170, continued: true });
        doc.text('Team', 225, doc.y, { width: 115, continued: true });
        doc.text(isTimed ? 'Event / Mark' : 'PTS / REB / AST', 345, doc.y, { width: 120, continued: true });
        doc.text(isTimed ? 'Rank' : 'EFF', 475, doc.y, { width: 70 });
        doc.moveDown(0.3);
        doc.strokeColor('#D1D5DB').lineWidth(1).moveTo(50, doc.y).lineTo(550, doc.y).stroke();
        doc.moveDown(0.5);

        doc.fillColor('#4B5563');
        scopedMetrics.forEach((pm) => {
          const s = pm.stats || {};
          const statSummary = isTimed
            ? `${s.event_name || s.event || ''} ${s.formatted_time || s.finish_time || s.time || s.mark_result || '-'}`.trim()
            : `${s.points ?? s.pts ?? 0} / ${s.rebounds ?? s.reb ?? 0} / ${s.assists ?? s.ast ?? 0}`;
          const col4 = isTimed ? String(s.rank ?? s.placement_rank ?? s.place ?? '-') : String(pm.efficiency ?? 0);

          doc.text(pm.player_name, 50, doc.y, { width: 170, continued: true });
          doc.text(pm.team_name || coachTeamHeader, 225, doc.y, { width: 115, continued: true });
          doc.text(statSummary, 345, doc.y, { width: 120, continued: true });
          doc.text(col4, 475, doc.y, { width: 70 });
          doc.moveDown(0.5);
        });
        doc.moveDown(1.5);
      }

      // Certified Verification Stamp Box
      const boxTop = doc.page.height - 180;
      doc.rect(50, boxTop, 495, 100).lineWidth(2).strokeColor('#059669').stroke();

      doc.fillColor('#059669').fontSize(12).text('OFFICIAL VERIFICATION STAMP', 70, boxTop + 15, { align: 'center' });
      doc.moveDown(0.5);
      doc.fillColor('#0F766E').fontSize(10).text(
        `This scoped report contains only the teams and athletes managed by your coaching staff.`,
        70,
        boxTop + 40,
        { align: 'center', width: 450 }
      );
      doc.fontSize(9).fillColor('#047857').text(
        `Appointed Official: ${officialName}  |  Certification Date: ${new Date(certificationDate).toLocaleString()}`,
        70,
        boxTop + 70,
        { align: 'center', width: 450 }
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Compile and stream a certified PDF match report containing box scores, coach notes, and official verification stamps.
 */
export async function generateMatchPdfBuffer(
  coachId: string,
  matchId: string,
): Promise<Buffer> {
  const matchDoc = await db.collection('Match_Logs').doc(matchId).get();

  if (!matchDoc.exists) {
    throw new ServiceError(`Match with ID '${matchId}' not found.`, 404);
  }

  const matchData = matchDoc.data()!;
  const scope = await getCoachOwnershipScope(coachId);

  if (!isMatchVisibleToCoach(matchData, scope)) {
    throw new ServiceError('Unauthorized. You do not manage any team or athletes in this match.', 403);
  }

  // Certification check: allow either match-level certification OR coach-specific fulfilled scoresheetRequest
  let isCoachRequestFulfilled = false;
  if (!matchData.is_certified) {
    const reqSnap = await db.collection('scoresheetRequests')
      .where('matchId', '==', matchId)
      .where('coachId', 'in', scope.possibleCoachIds)
      .limit(1)
      .get()
      .catch(() => null);
    if (reqSnap && !reqSnap.empty) {
      const reqStatus = String(reqSnap.docs[0].data()?.status || '').toLowerCase();
      isCoachRequestFulfilled = reqStatus === 'fulfilled' || reqStatus === 'accepted';
    }
  }

  if (!matchData.is_certified && !isCoachRequestFulfilled) {
    throw new ServiceError('Official certified validation does not exist for this match yet', 404);
  }

  return compileScopedMatchPdfBuffer(matchId, matchData, scope);
}

export async function generateMatchPdf(
  coachId: string,
  matchId: string,
  writeStream: NodeJS.WritableStream,
): Promise<void> {
  const buffer = await generateMatchPdfBuffer(coachId, matchId);
  writeStream.write(buffer);
  writeStream.end();
}
