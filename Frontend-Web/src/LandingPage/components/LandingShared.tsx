import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BASE_URL,
  getCachedData,
  getSports,
  getStoredToken,
  resolveBracketIsPublic,
  setCachedData,
} from '../../api/client';
import type { TournamentBracket } from '../../api/client2';
import type { SportConfiguration } from '../../api/types';
import {
  LANDING_ANIMATION_CSS,
  footerStyles,
  navStyles,
  sharedCardStyles as splitStyles,
} from '../styles/shared';

export type PublicMatchStatus = 'UPCOMING' | 'FINAL';
export type PublicMatchWinner = 'home' | 'away' | 'draw' | null;

export const getBracketSummaryMeta = (bracket: TournamentBracket) => {
  const firstRound = bracket.stages?.[0]?.matches || [];
  const totalTeams = firstRound.length * 2;
  const totalMatches = (bracket.stages || []).reduce((sum, st) => sum + (st.matches?.length || 0), 0);
  const formatLabel =
    bracket.format === 'round_robin' ? 'Round-Robin' : 'Single-Elimination';
  return {
    totalTeams,
    totalMatches,
    totalRounds: bracket.stages?.length || 0,
    formatLabel,
  };
};

export const normalizeSportKey = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\s+/g, ' ')
    .trim();

export const buildSportFilterOptions = (sports: SportConfiguration[]): string[] => {
  const seen = new Set<string>();
  const labels: string[] = [];
  sports.forEach((s) => {
    const name = String(s.sport_name || '').trim();
    const key = normalizeSportKey(name);
    if (name && !seen.has(key)) {
      seen.add(key);
      labels.push(name);
    }
  });
  return ['ALL', ...labels];
};

export interface PublicMatchSummary {
  matchId: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: string;
  awayScore: string;
  winnerSide: PublicMatchWinner;
  status: PublicMatchStatus;
  dateLabel: string;
  venue: string;
  timestampMs: number;
}

export interface PublicLandingData {
  sports: SportConfiguration[];
  matches: PublicMatchSummary[];
  brackets: TournamentBracket[];
  loading: boolean;
}

const parseScorePair = (rawMatch: any): {
  homeScore: string;
  awayScore: string;
  winnerSide: PublicMatchWinner;
} => {
  const m = rawMatch?.match_details || rawMatch || {};
  const teamScores: any[] =
    m.scoresheet_data?.team_scores ||
    m.parsed_tables?.team_scores ||
    rawMatch?.scoresheet_data?.team_scores ||
    [];

  const homeName = String(
    m.home_team_name ||
      m.scoresheet_data?.match_info?.home_team_name ||
      m.home_team ||
      'Team 1'
  ).trim();
  const awayName = String(
    m.opponent_team_name ||
      m.away_team_name ||
      m.scoresheet_data?.match_info?.opponent_team_name ||
      m.away_team ||
      'Team 2'
  ).trim();

  let hNum: number | null =
    m.home_score !== undefined && m.home_score !== null && !isNaN(Number(m.home_score))
      ? Number(m.home_score)
      : null;
  let aNum: number | null =
    m.away_score !== undefined && m.away_score !== null && !isNaN(Number(m.away_score))
      ? Number(m.away_score)
      : null;

  if ((hNum === null || aNum === null) && Array.isArray(teamScores) && teamScores.length >= 2) {
    const hFound = teamScores.find(
      (t) => String(t.team || t.team_name || '').trim().toUpperCase() === homeName.toUpperCase()
    );
    const aFound = teamScores.find(
      (t) => String(t.team || t.team_name || '').trim().toUpperCase() === awayName.toUpperCase()
    );
    const first = hFound || teamScores[0];
    const second = aFound || teamScores[1];
    if (first && first.score !== undefined && !isNaN(Number(first.score))) hNum = Number(first.score);
    if (second && second.score !== undefined && !isNaN(Number(second.score))) aNum = Number(second.score);
  }

  const finalScoreStr = String(
    m.final_score ||
      m.scoresheet_data?.match_info?.final_score ||
      rawMatch?.final_score ||
      ''
  ).trim();

  if ((hNum === null || aNum === null) && finalScoreStr) {
    const pairMatch = finalScoreStr.match(/(\d+)\s*[-–:]\s*(\d+)/);
    if (pairMatch) {
      hNum = parseInt(pairMatch[1], 10);
      aNum = parseInt(pairMatch[2], 10);
    }
  }

  const statsList: any[] = Array.isArray(m.player_stats)
    ? m.player_stats
    : Array.isArray(rawMatch?.player_metrics)
    ? rawMatch.player_metrics
    : [];

  if ((hNum === null || aNum === null) && statsList.length > 0) {
    let hSum = 0;
    let aSum = 0;
    let counted = false;
    statsList.forEach((p: any) => {
      const tName = String(p.team_name || p.team || '').trim().toUpperCase();
      const val = Number(p.pts ?? p.points ?? p.goals ?? p.stats?.points ?? p.stats?.pts ?? 0);
      if (!isNaN(val) && val > 0) counted = true;
      if (tName && tName === awayName.toUpperCase()) aSum += val;
      else hSum += val;
    });
    if (counted) {
      if (hNum === null) hNum = hSum;
      if (aNum === null) aNum = aSum;
    }
  }

  let winnerSide: PublicMatchWinner = null;
  if (hNum !== null && aNum !== null && (hNum > 0 || aNum > 0)) {
    if (hNum > aNum) winnerSide = 'home';
    else if (aNum > hNum) winnerSide = 'away';
    else winnerSide = 'draw';
  } else {
    const gr = String(m.game_result || rawMatch?.game_result || '').toUpperCase();
    if (gr.includes('WIN')) winnerSide = 'home';
    else if (gr.includes('LOSS') || gr.includes('LOSE')) winnerSide = 'away';
    else if (gr.includes('DRAW') || gr.includes('TIE')) winnerSide = 'draw';
  }

  return {
    homeScore: hNum !== null ? String(hNum) : '—',
    awayScore: aNum !== null ? String(aNum) : '—',
    winnerSide,
  };
};

const formatPublicMatch = (raw: any): PublicMatchSummary | null => {
  const m = raw?.match_details || raw || {};
  const id = String(m.match_id || raw?.match_id || raw?.id || '').trim();
  if (!id) return null;

  const sport = String(m.sport_type || m.sport || raw?.sport || 'Basketball').trim();
  const homeTeam = String(
    m.home_team_name ||
      m.scoresheet_data?.match_info?.home_team_name ||
      m.home_team ||
      m.team_id ||
      'Team 1'
  ).trim();
  const awayTeam = String(
    m.opponent_team_name ||
      m.away_team_name ||
      m.scoresheet_data?.match_info?.opponent_team_name ||
      m.away_team ||
      'Opponent'
  ).trim();

  const rawDate =
    m.scheduled_time ||
    m.match_date ||
    raw?.scheduled_time ||
    raw?.match_date ||
    raw?.created_at ||
    '';

  const parsedDate = rawDate ? new Date(rawDate) : null;
  const timestampMs = parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.getTime() : 0;
  const dateLabel =
    parsedDate && !isNaN(parsedDate.getTime())
      ? parsedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'Schedule TBD';

  const venue = String(
    m.location || m.venue || raw?.location || raw?.venue || 'Main Venue'
  ).trim();

  const { homeScore, awayScore, winnerSide } = parseScorePair(raw);

  const sRaw = String(
    raw?.status || raw?.verification_status || m.status || m.verification_status || ''
  )
    .toLowerCase()
    .trim();

  let status: PublicMatchStatus = 'UPCOMING';
  if (
    sRaw === 'completed' ||
    sRaw === 'approved' ||
    sRaw === 'audited' ||
    sRaw === 'certified' ||
    winnerSide !== null ||
    (homeScore !== '—' && awayScore !== '—')
  ) {
    status = 'FINAL';
  }

  return {
    matchId: id,
    sport,
    homeTeam,
    awayTeam,
    homeScore,
    awayScore,
    winnerSide,
    status,
    dateLabel,
    venue,
    timestampMs,
  };
};

const LANDING_MATCHES_CACHE_KEY = 'landing_public_matches';
const MATCHES_STALE_MS = 2 * 60 * 1000;
const SPORTS_STALE_MS = 5 * 60 * 1000;
const getBracketsCacheKey = (hasToken: boolean) =>
  hasToken ? 'landing_public_brackets_auth' : 'landing_public_brackets_anon';

let lastMatchesSyncAt = 0;
let lastSportsSyncAt = 0;
const checkedMissingSportKeys = new Set<string>();

let inFlightPublicLoad: Promise<{
  sports: SportConfiguration[];
  matches: PublicMatchSummary[];
  brackets: TournamentBracket[];
}> | null = null;

export const usePublicLandingData = (): PublicLandingData => {
  const hasToken = Boolean(getStoredToken());
  const bracketsKey = getBracketsCacheKey(hasToken);

  const [sports, setSports] = useState<SportConfiguration[]>(
    () => getCachedData<{ sports?: SportConfiguration[] }>('sports_catalog_true')?.sports || []
  );
  const [matches, setMatches] = useState<PublicMatchSummary[]>(
    () => getCachedData<PublicMatchSummary[]>(LANDING_MATCHES_CACHE_KEY) || []
  );
  const [brackets, setBrackets] = useState<TournamentBracket[]>(
    () => getCachedData<TournamentBracket[]>(bracketsKey) || []
  );
  const [loading, setLoading] = useState<boolean>(() => {
    const hasS = Boolean(getCachedData<{ sports?: SportConfiguration[] }>('sports_catalog_true'));
    const hasM = Boolean(getCachedData<PublicMatchSummary[]>(LANDING_MATCHES_CACHE_KEY));
    const hasB = Boolean(getCachedData<TournamentBracket[]>(bracketsKey));
    return !(hasS && hasM && hasB);
  });

  useEffect(() => {
    let active = true;

    const syncData = async () => {
      const now = Date.now();
      const cachedSports = getCachedData<{ sports?: SportConfiguration[] }>('sports_catalog_true');
      const cachedMatches = getCachedData<PublicMatchSummary[]>(LANDING_MATCHES_CACHE_KEY);
      const cachedBrackets = getCachedData<TournamentBracket[]>(bracketsKey);

      const isSportsStale = lastSportsSyncAt > 0 && now - lastSportsSyncAt >= SPORTS_STALE_MS;
      const isMatchesStale = lastMatchesSyncAt > 0 && now - lastMatchesSyncAt >= MATCHES_STALE_MS;

      const fetchSports = !cachedSports || isSportsStale;
      const fetchMatches = !cachedMatches || isMatchesStale;
      const fetchBrackets = !cachedBrackets || isMatchesStale;

      if (!fetchSports && !fetchMatches && !fetchBrackets) {
        if (lastMatchesSyncAt === 0) lastMatchesSyncAt = now;
        if (lastSportsSyncAt === 0) lastSportsSyncAt = now;
        if (active) setLoading(false);
        return;
      }

      if (!inFlightPublicLoad) {
        inFlightPublicLoad = (async () => {
          const token = getStoredToken();
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          };

          const [nextSports, nextMatches, nextBrackets] = await Promise.all([
            !fetchSports && cachedSports
              ? Promise.resolve(cachedSports.sports || [])
              : getSports(true, isSportsStale)
                  .then((res) => {
                    lastSportsSyncAt = Date.now();
                    return Array.isArray(res?.sports) ? res.sports : [];
                  })
                  .catch(() => cachedSports?.sports || []),

            !fetchMatches && cachedMatches
              ? Promise.resolve(cachedMatches)
              : fetch(`${BASE_URL}/matches?all=true`, { headers, cache: 'no-store' })
                  .then(async (r) => {
                    if (!r.ok) return cachedMatches || ([] as PublicMatchSummary[]);
                    const data = await r.json();
                    const rawList: any[] = Array.isArray(data?.matches)
                      ? data.matches
                      : Array.isArray(data)
                      ? data
                      : [];
                    const formatted = rawList
                      .map(formatPublicMatch)
                      .filter((x): x is PublicMatchSummary => x !== null)
                      .sort((a, b) => b.timestampMs - a.timestampMs);
                    setCachedData(LANDING_MATCHES_CACHE_KEY, formatted);
                    return formatted;
                  })
                  .catch(() => cachedMatches || ([] as PublicMatchSummary[])),

            !fetchBrackets && cachedBrackets
              ? Promise.resolve(cachedBrackets)
              : fetch(`${BASE_URL}/tournaments/brackets`, { headers, cache: 'no-store' })
                  .then(async (r) => {
                    if (!r.ok) {
                      setCachedData(bracketsKey, []);
                      return [] as TournamentBracket[];
                    }
                    const data = await r.json();
                    const rawList: TournamentBracket[] = Array.isArray(data?.brackets)
                      ? data.brackets
                      : Array.isArray(data)
                      ? data
                      : [];
                    const visible = rawList.filter((b: any) => resolveBracketIsPublic(b));
                    setCachedData(bracketsKey, visible);
                    return visible;
                  })
                  .catch(() => cachedBrackets || ([] as TournamentBracket[])),
          ]);

          if (fetchMatches || fetchBrackets) {
            lastMatchesSyncAt = Date.now();
          }

          let resolvedSports = nextSports;
          if (!fetchSports) {
            const knownKeys = new Set(
              resolvedSports.map((s) => normalizeSportKey(s.sport_name || ''))
            );
            const unseenKeys = [
              ...nextMatches.map((m) => normalizeSportKey(m.sport || '')),
              ...nextBrackets.map((b) => normalizeSportKey(b.sport_type || '')),
            ].filter((k) => k && !knownKeys.has(k) && !checkedMissingSportKeys.has(k));

            if (unseenKeys.length > 0) {
              unseenKeys.forEach((k) => checkedMissingSportKeys.add(k));
              const refreshed = await getSports(true, true)
                .then((res) => {
                  lastSportsSyncAt = Date.now();
                  return Array.isArray(res?.sports) ? res.sports : [];
                })
                .catch(() => resolvedSports);
              if (refreshed.length > 0) {
                resolvedSports = refreshed;
              }
            }
          }

          return {
            sports: resolvedSports,
            matches: nextMatches,
            brackets: nextBrackets,
          };
        })().finally(() => {
          inFlightPublicLoad = null;
        });
      }

      const result = await inFlightPublicLoad;
      if (!active) return;

      setSports(result.sports);
      setMatches(result.matches);
      setBrackets(result.brackets);
      setLoading(false);
    };

    syncData();

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncData();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      active = false;
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [bracketsKey]);

  return { sports, matches, brackets, loading };
};

export const LandingStyleInjector: React.FC = () => <style>{LANDING_ANIMATION_CSS}</style>;

export const RevealOnScroll: React.FC<{
  children: React.ReactNode;
  delayMs?: number;
  style?: React.CSSProperties;
  className?: string;
}> = ({ children, delayMs = 0, style, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`atleta-reveal ${visible ? 'is-visible' : ''} ${className}`.trim()}
      style={{ transitionDelay: `${delayMs}ms`, ...style }}
    >
      {children}
    </div>
  );
};

const NAV_ITEMS = [
  { label: 'Features', to: '/features' },
  { label: 'Tournaments', to: '/public-tournaments' },
  { label: 'Matches', to: '/public-matches' },
];

export const LandingNavbar: React.FC = () => {
  const { pathname } = useLocation();

  return (
    <header style={navStyles.header}>
      <div style={navStyles.inner}>
        <Link to="/" style={navStyles.logo}>
          ATLETA<sup style={navStyles.logoSup}>WEB</sup>
        </Link>

        <nav className="atleta-nav-center" style={navStyles.navCenter} aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="atleta-nav-link"
                style={{
                  ...navStyles.navLink,
                  ...(isActive ? navStyles.navLinkActive : {}),
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <Link to="/login" className="atleta-btn-navy" style={navStyles.loginBtn}>
          Login
        </Link>
      </div>

      <nav className="atleta-mobile-nav" style={navStyles.mobileSubNav} aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="atleta-nav-link"
              style={{
                ...navStyles.navLink,
                fontSize: '13px',
                ...(isActive ? navStyles.navLinkActive : {}),
              }}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
};

export const LandingFooter: React.FC = () => {
  return (
    <footer style={footerStyles.footer}>
      <div style={footerStyles.inner}>
        <div style={footerStyles.brandCluster}>
          <Link to="/" style={footerStyles.logo}>
            ATLETA<sup style={footerStyles.logoSup}>WEB</sup>
          </Link>
          <p style={footerStyles.copyText}>
            Sports officiating, tournament brackets, and public match updates.
          </p>
        </div>

        <nav style={footerStyles.linksRow} aria-label="Footer navigation">
          <Link to="/features" className="atleta-nav-link" style={footerStyles.link}>
            Features
          </Link>
          <Link to="/public-tournaments" className="atleta-nav-link" style={footerStyles.link}>
            Tournaments
          </Link>
          <Link to="/public-matches" className="atleta-nav-link" style={footerStyles.link}>
            Matches
          </Link>
          <Link to="/login" className="atleta-nav-link" style={footerStyles.link}>
            Login
          </Link>
        </nav>
      </div>
    </footer>
  );
};

export const PublicMatchCard: React.FC<{ match: PublicMatchSummary }> = ({ match }) => {
  return (
    <div className="atleta-match-card" style={splitStyles.matchCard}>
      <div style={splitStyles.matchCardTop}>
        <span style={splitStyles.sportTag}>{match.sport}</span>
        <span
          style={
            match.status === 'UPCOMING'
              ? splitStyles.statusBadgeUpcoming
              : splitStyles.statusBadgeFinal
          }
        >
          {match.status}
        </span>
      </div>

      <div style={splitStyles.teamRow}>
        <span style={splitStyles.teamName}>{match.homeTeam}</span>
        <span style={splitStyles.teamRightCluster}>
          {match.winnerSide === 'home' && <span style={splitStyles.winPill}>WIN</span>}
          {match.winnerSide === 'away' && <span style={splitStyles.lossPill}>LOSS</span>}
          {match.winnerSide === 'draw' && <span style={splitStyles.drawPill}>DRAW</span>}
          <span style={splitStyles.scoreNum}>{match.homeScore}</span>
        </span>
      </div>

      <div style={splitStyles.teamRow}>
        <span style={splitStyles.teamName}>{match.awayTeam}</span>
        <span style={splitStyles.teamRightCluster}>
          {match.winnerSide === 'away' && <span style={splitStyles.winPill}>WIN</span>}
          {match.winnerSide === 'home' && <span style={splitStyles.lossPill}>LOSS</span>}
          {match.winnerSide === 'draw' && <span style={splitStyles.drawPill}>DRAW</span>}
          <span style={splitStyles.scoreNum}>{match.awayScore}</span>
        </span>
      </div>

      <div style={splitStyles.matchCardMeta}>
        <span>{match.dateLabel}</span>
        <span>{match.venue}</span>
      </div>
    </div>
  );
};
