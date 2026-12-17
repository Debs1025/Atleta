/**
 * Utilities for formatting coach labels, sanitizing stale 0-game fallback stats,
 * and computing sport-specific stat tiles for Past Team cards.
 */

export interface PastTeamStatTile {
  label: string;
  value: string | number;
  color: string;
}

export type PastTeamSportKind = "TIMED" | "VOLLEYBALL" | "BASKETBALL" | "GENERAL";

/** Format a coach name without duplicating "Coach" or printing "Coach Coach". */
export function formatPastCoachLabel(coachName?: string): string {
  const raw = String(coachName || "").trim();
  if (!raw || raw.toLowerCase() === "coach") return "Head Coach";
  return /^coach\b/i.test(raw) ? raw : `Coach ${raw}`;
}

/** Normalize any sport string into a canonical comparable key (e.g., "TRACK & FIELD" -> "TRACK_AND_FIELD"). */
export function normalizePastSportKey(sport?: string): string {
  const s = String(sport || "")
    .trim()
    .toUpperCase()
    .replace(/&/g, "AND")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!s) return "";
  if (s.includes("BASKET") || s.includes("HOOP")) return "BASKETBALL";
  if (s.includes("VOLLEY") || s.includes("VBALL")) return "VOLLEYBALL";
  if (s.includes("SWIM") || s.includes("AQUATIC")) return "SWIMMING";
  if (s.includes("TRACK") || s.includes("FIELD") || s.includes("ATHLETIC") || s.includes("RUN")) return "TRACK_AND_FIELD";
  if (s.includes("SOCCER") || s.includes("FOOTBALL")) return "FOOTBALL";
  if (s.includes("PICKLE")) return "PICKLEBALL";
  if (s.includes("BADMINTON")) return "BADMINTON";
  return s;
}

/** Return true only when a past team's sport matches the athlete's current sport. */
export function isPastTeamSameSport(pastTeam: any, athleteSport?: string): boolean {
  const athleteKey = normalizePastSportKey(athleteSport);
  if (!athleteKey) return true;
  const teamSport = pastTeam?.sport_type || pastTeam?.sport_category || pastTeam?.sport;
  const teamKey = normalizePastSportKey(teamSport);
  if (!teamKey) return false;
  return teamKey === athleteKey;
}

/** Determine the normalized sport kind for a past team card. */
export function resolvePastTeamSportKind(
  sportType?: string,
  position?: string,
  fallbackSport?: string
): PastTeamSportKind {
  const candidates = [sportType, position, fallbackSport]
    .map((s) => String(s || "").trim().toUpperCase())
    .filter(Boolean);

  for (const s of candidates) {
    if (s.includes("SWIM") || s.includes("TRACK") || s.includes("FIELD") || s.includes("RUN") || s.includes("ATHLETICS")) {
      return "TIMED";
    }
    if (s.includes("VOLLEY") || s.includes("VBALL")) {
      return "VOLLEYBALL";
    }
    if (s.includes("BASKET") || s.includes("HOOPS")) {
      return "BASKETBALL";
    }
  }
  return "GENERAL";
}

function parseNumericMark(raw: any): number {
  if (typeof raw === "number") return raw > 0 ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).trim().toLowerCase().replace(/[sm]$/, "");
  if (cleaned.includes(":")) {
    const [m, sec] = cleaned.split(":");
    const total = (parseFloat(m) || 0) * 60 + (parseFloat(sec) || 0);
    return Number.isFinite(total) && total > 0 ? total : 0;
  }
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Clean stale 0-game backend fallback defaults (45% FG, 33.3% 3PT, 75% FT, 15 PER). */
export function sanitizePastStatsSummary(rawSummary: any) {
  const ss = rawSummary || {};
  const gp = Number(ss.matches_played || 0);
  return {
    ...ss,
    matches_played: gp,
    total_points: Number(ss.total_points || 0),
    ppg: Number(ss.ppg || 0),
    rpg: Number(ss.rpg || 0),
    apg: Number(ss.apg || 0),
    spg: Number(ss.spg || 0),
    bpg: Number(ss.bpg || 0),
    fg_pct: gp === 0 && Number(ss.fg_pct) === 45 ? 0 : Number(ss.fg_pct || 0),
    three_pct: gp === 0 && Number(ss.three_pct) === 33.3 ? 0 : Number(ss.three_pct || 0),
    ft_pct: gp === 0 && Number(ss.ft_pct) === 75 ? 0 : Number(ss.ft_pct || 0),
    efficiency_rating: gp === 0 && Number(ss.efficiency_rating) === 15 ? 0 : Number(ss.efficiency_rating || 0),
    wins: Number(ss.wins || 0),
    losses: Number(ss.losses || 0),
    podiums: Number(ss.podiums ?? ss.wins ?? 0),
    events_participated: Number(ss.events_participated || gp),
    total_kills: Number(ss.total_kills || 0),
    total_digs: Number(ss.total_digs || 0),
    total_blocks_logged: Number(ss.total_blocks_logged ?? ss.total_blocks ?? 0),
    total_aces: Number(ss.total_aces || 0),
    best_time: ss.best_time,
    top_sprint_time: ss.top_sprint_time,
  };
}

/**
 * Build coach label, sanitized stats summary, and sport-specific stat tiles for a Past Team card.
 */
export function buildPastTeamCardModel(
  pastTeam: any,
  fallbackSport?: string,
  matchProgression: any[] = []
): {
  coachDisplay: string;
  sportKind: PastTeamSportKind;
  summary: ReturnType<typeof sanitizePastStatsSummary>;
  tiles: PastTeamStatTile[];
} {
  const coachDisplay = formatPastCoachLabel(pastTeam?.coach_name);
  const sportKind = resolvePastTeamSportKind(pastTeam?.sport_type, pastTeam?.position, fallbackSport);
  const summary = sanitizePastStatsSummary(pastTeam?.stats_summary);

  // If timed sport summary lacks live meet stats (e.g. archived before timed aggregation),
  // derive non-hardcoded values from matching progression entries when available.
  let bestMark: string | undefined = summary.best_time || summary.top_sprint_time;
  let meetsCount = summary.matches_played || summary.events_participated;
  let winsCount = summary.wins;
  let podiumsCount = summary.podiums;

  if (sportKind === "TIMED" && Array.isArray(matchProgression) && matchProgression.length > 0 && (!bestMark || meetsCount === 0)) {
    const tId = String(pastTeam?.team_id || "").trim();
    const tName = String(pastTeam?.team_name || "").trim().toLowerCase();
    const matching = matchProgression.filter((m: any) => {
      const mTeamId = String(m.team_id || m.home_team_id || "").trim();
      const mTeamName = String(m.team_name || m.team || "").trim().toLowerCase();
      return (tId && mTeamId === tId) || (tName && mTeamName && (mTeamName === tName || mTeamName.includes(tName)));
    });
    if (matching.length > 0) {
      if (meetsCount === 0) meetsCount = matching.length;
      let bestNum = Infinity;
      for (const m of matching) {
        const raw = m.raw_value || m.finish_time || m.time;
        const num = parseNumericMark(m.numeric_value || raw);
        if (num > 0 && num < bestNum) {
          bestNum = num;
          bestMark = raw ? String(raw) : `${num.toFixed(2)}s`;
        }
        const rk = Number(m.rank ?? m.place ?? 0);
        if (rk === 1 && summary.wins === 0) winsCount++;
        if (rk >= 1 && rk <= 3 && summary.podiums === 0) podiumsCount++;
      }
    }
  }

  let tiles: PastTeamStatTile[];
  if (sportKind === "TIMED") {
    tiles = [
      { label: "MEETS", value: meetsCount, color: "#FFFFFF" },
      { label: "BEST MARK", value: bestMark || "N/A", color: "#38BDF8" },
      { label: "WINS", value: winsCount, color: "#FFFFFF" },
      { label: "PODIUMS", value: podiumsCount, color: "#34D399" },
    ];
  } else if (sportKind === "VOLLEYBALL") {
    tiles = [
      { label: "MATCHES", value: summary.matches_played, color: "#FFFFFF" },
      { label: "KILLS", value: summary.total_kills, color: "#38BDF8" },
      { label: "DIGS", value: summary.total_digs, color: "#FFFFFF" },
      { label: "BLKS", value: summary.total_blocks_logged, color: "#FFFFFF" },
      { label: "ACES", value: summary.total_aces, color: "#34D399" },
    ];
  } else if (sportKind === "BASKETBALL") {
    tiles = [
      { label: "GAMES", value: summary.matches_played, color: "#FFFFFF" },
      { label: "PPG", value: summary.ppg, color: "#38BDF8" },
      { label: "RPG", value: summary.rpg, color: "#FFFFFF" },
      { label: "APG", value: summary.apg, color: "#FFFFFF" },
      { label: "FG%", value: `${summary.fg_pct}%`, color: "#34D399" },
      { label: "PER", value: summary.efficiency_rating, color: "#FBBF24" },
    ];
  } else {
    tiles = [
      { label: "MATCHES", value: summary.matches_played, color: "#FFFFFF" },
      { label: "WINS", value: summary.wins, color: "#38BDF8" },
      { label: "LOSSES", value: summary.losses, color: "#FFFFFF" },
      { label: "PTS", value: summary.total_points, color: "#34D399" },
    ];
  }

  return { coachDisplay, sportKind, summary, tiles };
}
