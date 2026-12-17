export interface AthleteDiscoveryItem {
  athlete_id: string;
  full_name: string;
  province: string; // e.g. "Albay"
  recruitment_status: 'Available' | 'Recruited' | string;
  position_tag: string; // e.g. "PG", "SWIMMING", "TRACK AND FIELD"
  sport_category: 'BASKETBALL' | 'SWIMMING' | 'TRACK AND FIELD' | string;
  sports?: string[];
  stats_by_sport?: Record<string, any>;
  rating_score?: number;
  biometrics: {
    height_ft: string; // "6'2""
    weight_lbs: string; // "185 lbs"
    wingspan_ft: string; // "6'5""
    height_cm?: number;
    weight_kg?: number;
    wingspan_cm?: number;
    vertical_leap_in?: string; // e.g. "34\""
    vertical_leap_cm?: number;
    [key: string]: any;
  };
  vertical_leap?: number;
  vertical_leap_in?: number;
  vertical_leap_cm?: number;
  stats: {
    ppg?: number;
    rpg?: number;
    ast?: number;
    fg_pct?: number;
    games_played?: number;
    times_100m?: string;
    times_200m?: string;
    times_400m?: string;
    times_50m_free?: string;
    pb_50m_free?: string;
    pb_100m_free?: string;
    pb_100m?: string;
    pb_200m?: string;
    pb_400m?: string;
    kills?: number;
    spike_kills?: number;
    blocks?: number;
    block_points?: number;
    service_aces?: number;
    digs?: number;
    assists?: number;
    aces?: number;
    dinks?: number;
    points_scored?: number;
    [key: string]: any;
  };
  averages?: Record<string, any>;
  calculated_per: number; // e.g. 32.4
  efficiency_pct: number; // e.g. 88
  contact_info: {
    email: string;
    facebook: string;
    phone: string;
  };
  avatar_url?: string;
  jersey_number?: string;
  team_id?: string;
  team_name?: string;
  coach_name?: string;
  has_coach?: boolean;
  is_scouted?: boolean;
  scout_status?: 'PENDING' | 'ACCEPTED' | 'DECLINED' | string;
  player_status?: 'Active' | 'Injured' | 'Prone to Injury' | 'Recovering' | 'Day-to-Day' | string;
  playerStatus?: 'Active' | 'Injured' | 'Prone to Injury' | 'Recovering' | 'Day-to-Day' | string;
  injury_notes?: string;
  injuryNotes?: string;
  excel_tags?: string[];
  excelTags?: string[];
  specialties?: string[];
}

export interface ScoutingProposalItem {
  scout_id: string;
  athlete_id: string;
  athlete_name: string;
  sport_category: string;
  offer_status: 'ACCEPTED' | 'PENDING' | 'DECLINED';
  date_added_relative: string; // e.g. "Added 2 days ago"
  created_at: string;
  avatar_url?: string;
}

export interface DiscoveryTeamItem {
  team_id: string;
  team_name: string;
  sport_category: 'BASKETBALL' | 'SWIMMING' | 'TRACK AND FIELD' | string;
  division_tag: string;
  description: string;
  head_coach: string;
  season_record: string;
  logo_url?: string;
  banner_url?: string;
  roster: AthleteDiscoveryItem[];
}

export interface DiscoveryMatchPlayerStat {
  player: string;
  role_team?: string;
  pts?: number;
  reb?: number;
  ast?: number;
  fg_pct?: number;
  time_50m?: string;
  time_100m?: string;
  time_200m?: string;
  time_400m?: string;
  final_time?: string;
}

export interface DiscoveryMatchItem {
  match_id: string;
  sport_category: 'BASKETBALL' | 'SWIMMING' | 'TRACK AND FIELD' | string;
  headline: string;
  time_venue: string;
  team1_name: string;
  team2_name: string;
  team1_score: number | string;
  team2_score: number | string;
  status: string;
  player_stats?: DiscoveryMatchPlayerStat[];
  dynamics_data?: number[];
}

export interface DiscoveryEventItem {
  event_id: string;
  event_name: string;
  date_range: string;
  matches: DiscoveryMatchItem[];
}

export type DiscoveryTab = 'PLAYERS' | 'TEAMS' | 'EVENTS';
export type SportCategoryFilter = 'BASKETBALL' | 'SWIMMING' | 'TRACK AND FIELD' | string;

export type RankingSortMetric = 'PER' | 'PPG' | 'RPG' | 'AST' | 'FG_PCT' | 'EFF' | 'TIME_50M' | 'TIME_100M' | 'TIME_200M' | 'TIME_400M' | 'SPIKE_KILLS' | 'BLOCK_POINTS' | 'SERVICE_ACES' | 'POINTS_SCORED' | 'ACES' | 'DINKS';

export interface MetricOption {
  key: RankingSortMetric;
  label: string;
}

export const DEFAULT_SPORT_METRICS: MetricOption[] = [
  { key: 'PER', label: 'PER Score' },
  { key: 'EFF', label: 'Efficiency %' },
];

export const SPORT_METRICS: Record<string, MetricOption[]> = {
  BASKETBALL: [
    { key: 'PPG', label: 'Points (PPG)' },
    { key: 'RPG', label: 'Rebounds (RPG)' },
    { key: 'AST', label: 'Assists (AST)' },
    { key: 'FG_PCT', label: 'Field Goal %' },
    { key: 'EFF', label: 'Efficiency %' },
    { key: 'PER', label: 'PER Score' },
  ],
  SWIMMING: [
    { key: 'TIME_50M', label: '50m Free' },
    { key: 'TIME_100M', label: '100m Free' },
    { key: 'TIME_200M', label: '200m Free' },
    { key: 'EFF', label: 'Efficiency %' },
    { key: 'PER', label: 'PER Score' },
  ],
  'TRACK AND FIELD': [
    { key: 'TIME_100M', label: '100m Sprint' },
    { key: 'TIME_200M', label: '200m Sprint' },
    { key: 'TIME_400M', label: '400m Sprint' },
    { key: 'EFF', label: 'Efficiency %' },
    { key: 'PER', label: 'PER Score' },
  ],
  VOLLEYBALL: [
    { key: 'SPIKE_KILLS', label: 'Spike Kills' },
    { key: 'BLOCK_POINTS', label: 'Block Points' },
    { key: 'SERVICE_ACES', label: 'Service Aces' },
    { key: 'EFF', label: 'Efficiency %' },
    { key: 'PER', label: 'PER Score' },
  ],
  PICKLEBALL: [
    { key: 'POINTS_SCORED', label: 'Points Scored' },
    { key: 'ACES', label: 'Service Aces' },
    { key: 'DINKS', label: 'Successful Dinks' },
    { key: 'EFF', label: 'Efficiency %' },
    { key: 'PER', label: 'PER Score' },
  ],
};

export function getDefaultMetricForSport(sport?: string): RankingSortMetric {
  const s = (sport || '').toUpperCase().replace(/&/g, 'AND').replace(/\s+/g, '').trim();
  if (s.includes('SWIM')) {
    return 'TIME_50M';
  }
  if (s.includes('TRACK') || s.includes('FIELD')) {
    return 'TIME_100M';
  }
  if (s.includes('VOLLEY')) {
    return 'SPIKE_KILLS';
  }
  if (s.includes('PICKLE')) {
    return 'POINTS_SCORED';
  }
  if (s.includes('BASKET')) {
    return 'PPG';
  }
  return 'PER';
}

export interface SportStatFilterDef {
  key: string;
  label: string;
  unit: string;
  placeholder: string;
  mode: 'min' | 'max';
  getValue: (athlete: AthleteDiscoveryItem) => number | null;
}

export function parseTimeToSeconds(raw: any): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'number' && !isNaN(raw) && raw > 0) return raw;
  const s = String(raw).trim().replace(/s$/i, '');
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a') return null;
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => parseFloat(p));
    if (parts.some((n) => isNaN(n))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  return !isNaN(num) && num > 0 ? num : null;
}

function getNumericStat(athlete: AthleteDiscoveryItem, keys: string[]): number | null {
  const s = athlete.stats || {};
  const avg = athlete.averages || {};
  for (const k of keys) {
    const v = s[k] ?? avg[k];
    if (v !== undefined && v !== null && v !== '') {
      const n = Number(String(v).replace(/[^0-9.-]/g, ''));
      if (!isNaN(n)) return n;
    }
  }
  return null;
}

export const SPORT_STAT_FILTERS: Record<string, SportStatFilterDef[]> = {
  BASKETBALL: [
    {
      key: 'ppg',
      label: 'Min Points (PPG)',
      unit: 'PPG',
      placeholder: 'e.g. 15',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['ppg', 'points']),
    },
    {
      key: 'rpg',
      label: 'Min Rebounds (RPG)',
      unit: 'RPG',
      placeholder: 'e.g. 6',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['rpg', 'rebounds']),
    },
    {
      key: 'ast',
      label: 'Min Assists (APG)',
      unit: 'APG',
      placeholder: 'e.g. 4',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['ast', 'apg', 'assists']),
    },
    {
      key: 'fg_pct',
      label: 'Min Field Goal %',
      unit: '%',
      placeholder: 'e.g. 45',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['fg_pct', 'fgPct']),
    },
    {
      key: 'per',
      label: 'Min PER Score',
      unit: 'PER',
      placeholder: 'e.g. 20',
      mode: 'min',
      getValue: (a) => (a.calculated_per !== undefined ? Number(a.calculated_per) : null),
    },
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
  ],
  VOLLEYBALL: [
    {
      key: 'kills',
      label: 'Min Spike Kills',
      unit: 'KPG',
      placeholder: 'e.g. 10',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['spike_kills', 'kills', 'kpg']),
    },
    {
      key: 'blocks',
      label: 'Min Block Points',
      unit: 'BPG',
      placeholder: 'e.g. 2',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['block_points', 'blocks', 'bpg']),
    },
    {
      key: 'service_aces',
      label: 'Min Service Aces',
      unit: 'APG',
      placeholder: 'e.g. 2',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['service_aces', 'aces']),
    },
    {
      key: 'digs',
      label: 'Min Digs',
      unit: 'DPG',
      placeholder: 'e.g. 8',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['digs', 'dpg']),
    },
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
  ],
  SWIMMING: [
    {
      key: 'time_50m',
      label: 'Max 50m Free Time',
      unit: 'sec',
      placeholder: 'e.g. 25.0',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_50m_free ?? a.stats?.pb_50m_free ?? a.averages?.pb_50m_free),
    },
    {
      key: 'time_100m',
      label: 'Max 100m Free Time',
      unit: 'sec',
      placeholder: 'e.g. 55.0',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_100m ?? a.stats?.pb_100m_free ?? a.averages?.pb_100m_free),
    },
    {
      key: 'time_200m',
      label: 'Max 200m Free Time',
      unit: 'sec',
      placeholder: 'e.g. 120.0',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_200m ?? a.stats?.pb_200m ?? a.averages?.pb_200m),
    },
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
  ],
  'TRACK AND FIELD': [
    {
      key: 'time_100m',
      label: 'Max 100m Sprint',
      unit: 'sec',
      placeholder: 'e.g. 11.5',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_100m ?? a.stats?.pb_100m ?? a.averages?.pb_100m),
    },
    {
      key: 'time_200m',
      label: 'Max 200m Sprint',
      unit: 'sec',
      placeholder: 'e.g. 23.5',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_200m ?? a.stats?.pb_200m ?? a.averages?.pb_200m),
    },
    {
      key: 'time_400m',
      label: 'Max 400m Sprint',
      unit: 'sec',
      placeholder: 'e.g. 52.0',
      mode: 'max',
      getValue: (a) => parseTimeToSeconds(a.stats?.times_400m ?? a.stats?.pb_400m ?? a.averages?.pb_400m),
    },
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
  ],
  PICKLEBALL: [
    {
      key: 'points_scored',
      label: 'Min Points Scored',
      unit: 'pts',
      placeholder: 'e.g. 11',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['points_scored', 'ppg', 'points']),
    },
    {
      key: 'aces',
      label: 'Min Service Aces',
      unit: 'aces',
      placeholder: 'e.g. 2',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['aces', 'service_aces']),
    },
    {
      key: 'dinks',
      label: 'Min Successful Dinks',
      unit: 'dinks',
      placeholder: 'e.g. 5',
      mode: 'min',
      getValue: (a) => getNumericStat(a, ['dinks']),
    },
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
  ],
};

export function normalizeSportKey(sport?: string): string {
  const s = (sport || '').toUpperCase().replace(/&/g, 'AND').replace(/\s+/g, ' ').trim();
  if (s.includes('SWIM')) return 'SWIMMING';
  if (s.includes('TRACK') || s.includes('FIELD')) return 'TRACK AND FIELD';
  if (s.includes('BASKET')) return 'BASKETBALL';
  if (s.includes('VOLLEY')) return 'VOLLEYBALL';
  if (s.includes('PICKLE')) return 'PICKLEBALL';
  return s;
}

export function athleteHasSport(athlete: AthleteDiscoveryItem, sportFilter: string): boolean {
  const target = normalizeSportKey(sportFilter);
  if (!target || target === 'ALL') return true;
  if (normalizeSportKey(athlete.sport_category) === target) return true;
  if (Array.isArray(athlete.sports) && athlete.sports.some((s) => normalizeSportKey(s) === target)) {
    return true;
  }
  if (athlete.stats_by_sport && typeof athlete.stats_by_sport === 'object') {
    if (Object.keys(athlete.stats_by_sport).some((k) => normalizeSportKey(k) === target)) {
      return true;
    }
  }
  return false;
}

export function resolveAthleteForSport(
  athlete: AthleteDiscoveryItem,
  sportFilter: string
): AthleteDiscoveryItem {
  const target = normalizeSportKey(sportFilter);
  if (!target || target === 'ALL' || !athlete.stats_by_sport || typeof athlete.stats_by_sport !== 'object') {
    return athlete;
  }
  const matchedKey = Object.keys(athlete.stats_by_sport).find(
    (k) => normalizeSportKey(k) === target
  );
  if (!matchedKey) return athlete;
  const bucket = athlete.stats_by_sport[matchedKey];
  if (!bucket || typeof bucket !== 'object') return athlete;

  const bucketStats = bucket.stats && typeof bucket.stats === 'object' ? bucket.stats : bucket;
  const bucketAvg = bucket.averages && typeof bucket.averages === 'object' ? bucket.averages : bucketStats;

  return {
    ...athlete,
    sport_category: sportFilter,
    position_tag: bucket.position_tag || bucket.position || athlete.position_tag,
    stats: {
      ...athlete.stats,
      ...bucketStats,
    },
    averages: {
      ...(athlete.averages || {}),
      ...bucketAvg,
    },
    calculated_per:
      bucket.calculated_per !== undefined ? Number(bucket.calculated_per) : athlete.calculated_per,
    efficiency_pct:
      bucket.efficiency_pct !== undefined ? Number(bucket.efficiency_pct) : athlete.efficiency_pct,
  };
}

export function getStatFiltersForSport(sport?: string): SportStatFilterDef[] {
  const norm = (sport || '').toUpperCase().replace(/&/g, 'AND').trim();
  if (SPORT_STAT_FILTERS[norm]) return SPORT_STAT_FILTERS[norm];
  if (norm.includes('BASKET')) return SPORT_STAT_FILTERS.BASKETBALL;
  if (norm.includes('VOLLEY')) return SPORT_STAT_FILTERS.VOLLEYBALL;
  if (norm.includes('SWIM')) return SPORT_STAT_FILTERS.SWIMMING;
  if (norm.includes('TRACK') || norm.includes('FIELD')) return SPORT_STAT_FILTERS['TRACK AND FIELD'];
  if (norm.includes('PICKLE')) return SPORT_STAT_FILTERS.PICKLEBALL;
  return [
    {
      key: 'eff',
      label: 'Min Efficiency %',
      unit: '%',
      placeholder: 'e.g. 75',
      mode: 'min',
      getValue: (a) => (a.efficiency_pct !== undefined ? Number(a.efficiency_pct) : null),
    },
    {
      key: 'per',
      label: 'Min PER Score',
      unit: 'PER',
      placeholder: 'e.g. 20',
      mode: 'min',
      getValue: (a) => (a.calculated_per !== undefined ? Number(a.calculated_per) : null),
    },
  ];
}

export interface AdvancedAthleteFilters {
  position: string;
  jerseyNumber?: string;
  minPpg: number;
  minPer: number;
  minEff: number;
  heightRange: string; // legacy preset
  weightRange: string; // legacy preset
  statThresholds?: Record<string, string>;
  minHeightCm?: string;
  maxHeightCm?: string;
  minWeightKg?: string;
  maxWeightKg?: string;
  minVerticalCm?: string;
  sortBy?: RankingSortMetric;
}

export const DEFAULT_ADVANCED_FILTERS: AdvancedAthleteFilters = {
  position: 'ALL',
  jerseyNumber: '',
  minPpg: 0,
  minPer: 0,
  minEff: 0,
  heightRange: 'ALL',
  weightRange: 'ALL',
  statThresholds: {},
  minHeightCm: '',
  maxHeightCm: '',
  minWeightKg: '',
  maxWeightKg: '',
  minVerticalCm: '',
  sortBy: 'PPG',
};

export function matchesPosition(athletePos: string, filterPos: string): boolean {
  if (!filterPos || filterPos === 'ALL') return true;
  const a = (athletePos || '').toLowerCase().trim();
  const f = filterPos.toLowerCase().trim();

  if (a === f || a.includes(f) || f.includes(a)) return true;

  // Basketball aliases
  if (f.includes('point') || f === 'pg') {
    return a.includes('point') || a === 'pg' || a.includes('guard') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('shooting') || f === 'sg') {
    return a.includes('shooting') || a === 'sg' || a.includes('guard') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('small') || f === 'sf') {
    return a.includes('small') || a === 'sf' || a.includes('forward') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('power') || f === 'pf') {
    return a.includes('power') || a === 'pf' || a.includes('forward') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('center') || f === 'c') {
    return a.includes('center') || a === 'c' || a === 'player' || a === 'unassigned';
  }
  if (f === 'guard') {
    return a.includes('guard') || a === 'pg' || a === 'sg' || a === 'player' || a === 'unassigned';
  }
  if (f === 'forward') {
    return a.includes('forward') || a === 'sf' || a === 'pf' || a === 'player' || a === 'unassigned';
  }

  // Swimming aliases
  if (f.includes('free') || f === 'freestyle') {
    return a.includes('free') || a.includes('swim') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('back')) {
    return a.includes('back') || a.includes('swim') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('breast')) {
    return a.includes('breast') || a.includes('swim') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('fly') || f.includes('butter')) {
    return a.includes('fly') || a.includes('butter') || a.includes('swim') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('medley')) {
    return a.includes('medley') || a.includes('im') || a.includes('swim') || a === 'player' || a === 'unassigned';
  }

  // Track & Field aliases
  if (f.includes('sprint') || f === '100m' || f === '200m' || f === '400m') {
    return a.includes('sprint') || a.includes('100m') || a.includes('200m') || a.includes('400m') || a.includes('track') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('hurdle')) {
    return a.includes('hurdle') || a.includes('track') || a === 'player' || a === 'unassigned';
  }
  if (f.includes('jump')) {
    return a.includes('jump') || a.includes('track') || a === 'player' || a === 'unassigned';
  }

  return false;
}

export function matchesAthleteFilters(
  athlete: AthleteDiscoveryItem,
  filters: AdvancedAthleteFilters,
  searchQuery?: string
): boolean {
  // 1. Position Filter
  if (!matchesPosition(athlete.position_tag, filters.position)) {
    return false;
  }

  // 1.5 Jersey Number Filter
  if (filters.jerseyNumber && filters.jerseyNumber.trim()) {
    const targetJersey = filters.jerseyNumber.trim().replace(/^#/, '').toLowerCase();
    const athleteJersey = String(athlete.jersey_number ?? '').trim().replace(/^#/, '').toLowerCase();
    if (targetJersey && athleteJersey !== targetJersey) {
      return false;
    }
  }

  // 2. Key Stat Thresholds (legacy presets + dynamic sport-specific numeric thresholds)
  if (filters.minPpg > 0 && Number(athlete.stats?.ppg || 0) < filters.minPpg) {
    return false;
  }
  if (filters.minPer > 0 && Number(athlete.calculated_per || 0) < filters.minPer) {
    return false;
  }
  if (filters.minEff > 0 && Number(athlete.efficiency_pct || 0) < filters.minEff) {
    return false;
  }

  if (filters.statThresholds && Object.keys(filters.statThresholds).length > 0) {
    const defs = getStatFiltersForSport(athlete.sport_category);
    for (const def of defs) {
      const rawThreshold = (filters.statThresholds[def.key] || '').trim();
      if (!rawThreshold) continue;
      const thresholdNum = parseFloat(rawThreshold);
      if (isNaN(thresholdNum)) continue;
      const val = def.getValue(athlete);
      if (val === null || isNaN(val)) return false;
      if (def.mode === 'min' && val < thresholdNum) return false;
      if (def.mode === 'max' && val > thresholdNum) return false;
    }
  }

  // 3. Physical Traits (Height in cm + legacy range)
  const getHeightCm = (): number => {
    if (athlete.biometrics?.height_cm && Number(athlete.biometrics.height_cm) > 0) {
      return Number(athlete.biometrics.height_cm);
    }
    const heightMatch = (athlete.biometrics?.height_ft || '').match(/(\d+)'\s*(\d+)?/);
    if (heightMatch) {
      const totalInches = parseInt(heightMatch[1], 10) * 12 + parseInt(heightMatch[2] || '0', 10);
      return totalInches > 0 ? Math.round(totalInches * 2.54) : 0;
    }
    return 0;
  };

  const minH = parseFloat((filters.minHeightCm || '').trim());
  const maxH = parseFloat((filters.maxHeightCm || '').trim());
  if (!isNaN(minH) || !isNaN(maxH)) {
    const hCm = getHeightCm();
    if (hCm <= 0) return false;
    if (!isNaN(minH) && hCm < minH) return false;
    if (!isNaN(maxH) && hCm > maxH) return false;
  }

  if (filters.heightRange && filters.heightRange !== 'ALL') {
    const heightMatch = (athlete.biometrics?.height_ft || '').match(/(\d+)'\s*(\d+)?/);
    const totalInches = heightMatch
      ? parseInt(heightMatch[1], 10) * 12 + parseInt(heightMatch[2] || '0', 10)
      : 0;

    if (totalInches > 0) {
      if (filters.heightRange === '<5\'9' && !(totalInches < 69)) return false;
      if (filters.heightRange === '5\'9-6\'1' && !(totalInches >= 69 && totalInches <= 73)) return false;
      if (filters.heightRange === '6\'2-6\'5' && !(totalInches >= 74 && totalInches <= 77)) return false;
      if (filters.heightRange === '6\'6+' && !(totalInches >= 78)) return false;
    }
  }

  // 4. Physical Traits (Weight in kg + legacy range)
  const getWeightKg = (): number => {
    if (athlete.biometrics?.weight_kg && Number(athlete.biometrics.weight_kg) > 0) {
      return Number(athlete.biometrics.weight_kg);
    }
    const weightMatch = (athlete.biometrics?.weight_lbs || '').match(/(\d+(\.\d+)?)/);
    if (weightMatch) {
      const lbs = parseFloat(weightMatch[1]);
      return lbs > 0 ? Math.round(lbs * 0.453592) : 0;
    }
    return 0;
  };

  const minW = parseFloat((filters.minWeightKg || '').trim());
  const maxW = parseFloat((filters.maxWeightKg || '').trim());
  if (!isNaN(minW) || !isNaN(maxW)) {
    const wKg = getWeightKg();
    if (wKg <= 0) return false;
    if (!isNaN(minW) && wKg < minW) return false;
    if (!isNaN(maxW) && wKg > maxW) return false;
  }

  if (filters.weightRange && filters.weightRange !== 'ALL') {
    const weightMatch = (athlete.biometrics?.weight_lbs || '').match(/(\d+)/);
    const totalLbs = weightMatch ? parseInt(weightMatch[1], 10) : 0;

    if (totalLbs > 0) {
      if (filters.weightRange === '<150' && !(totalLbs < 150)) return false;
      if (filters.weightRange === '150-180' && !(totalLbs >= 150 && totalLbs <= 180)) return false;
      if (filters.weightRange === '180-210' && !(totalLbs >= 180 && totalLbs <= 210)) return false;
      if (filters.weightRange === '210+' && !(totalLbs >= 210)) return false;
    }
  }

  // 4.5 Physical Traits (Min Vertical Leap in cm)
  const minVert = parseFloat((filters.minVerticalCm || '').trim());
  if (!isNaN(minVert)) {
    const vertCm =
      Number(athlete.biometrics?.vertical_leap_cm || athlete.vertical_leap_cm || 0) ||
      (Number(athlete.vertical_leap || athlete.vertical_leap_in || 0) > 0
        ? Math.round(Number(athlete.vertical_leap || athlete.vertical_leap_in || 0) * 2.54)
        : 0);
    if (vertCm <= 0 || vertCm < minVert) return false;
  }

  // 5. Search Query
  if (searchQuery) {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const completeStatMatch = q.match(/^(ppg|ast|fg|per|eff)\s*(>|>=|<|<=|=)\s*(\d+(\.\d+)?)$/i);
      if (completeStatMatch) {
        const statName = completeStatMatch[1].toLowerCase();
        const op = completeStatMatch[2];
        const val = parseFloat(completeStatMatch[3]);

        let targetVal: number | undefined;
        if (statName === 'ppg') targetVal = athlete.stats?.ppg;
        else if (statName === 'ast') targetVal = athlete.stats?.ast;
        else if (statName === 'fg') targetVal = athlete.stats?.fg_pct;
        else if (statName === 'per') targetVal = athlete.calculated_per;
        else if (statName === 'eff') targetVal = athlete.efficiency_pct;

        if (targetVal === undefined) return false;

        if (op === '>' && !(targetVal > val)) return false;
        if (op === '>=' && !(targetVal >= val)) return false;
        if (op === '<' && !(targetVal < val)) return false;
        if (op === '<=' && !(targetVal <= val)) return false;
        if (op === '=' && !(targetVal === val)) return false;
        return true;
      }

      const partialStatMatch = q.match(/^(ppg|ast|fg|per|eff|p|pp|a|as|f|e|ef)(\s*(>|>=|<|<=|=)?)?\s*$/i);
      if (partialStatMatch) {
        return true;
      }

      const cleanQ = q.replace(/^#/, '').trim();
      const cleanJersey = String(athlete.jersey_number ?? '').trim().replace(/^#/, '').toLowerCase();

      return (
        athlete.full_name.toLowerCase().includes(q) ||
        athlete.province.toLowerCase().includes(q) ||
        athlete.position_tag.toLowerCase().includes(q) ||
        athlete.recruitment_status.toLowerCase().includes(q) ||
        (cleanJersey.length > 0 && (
          cleanJersey === cleanQ ||
          cleanJersey === q ||
          `#${cleanJersey}` === q ||
          `jersey ${cleanJersey}`.includes(q) ||
          cleanJersey.includes(cleanQ)
        ))
      );
    }
  }

  return true;
}
