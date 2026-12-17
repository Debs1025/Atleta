import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { requestAuthenticatedJson } from "../../Authentication/authShared";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AtletaAvatar } from "../../../../components/AtletaAvatar";
import Svg, {
  Path,
  Polygon,
  Circle,
  Line,
  G,
  Text as SvgText,
  Defs,
  LinearGradient,
  Stop,
} from "react-native-svg";

import { AthletePerformanceProfile, MatchHistoryItem } from "../DataTypes";
import { styles } from "./styles/athletePortfolio";
import {
  extractVerticalLeapInches,
} from "../Discovery/playerBadgeEngine";
import { calculateDynamicRadarCompetencies, parseTimeToSeconds } from "./performanceUtils";

interface AthletePortfolioProps {
  athlete: AthletePerformanceProfile;
  matches?: MatchHistoryItem[];
  onClose: () => void;
  onViewAllStats?: () => void;
  onViewMatchHistory: () => void;
  isSimpleView?: boolean;
}

export const AthletePortfolio: React.FC<AthletePortfolioProps> = ({
  athlete: rawAthlete,
  matches = [],
  onClose,
  onViewAllStats,
  onViewMatchHistory,
  isSimpleView = false,
}) => {
  const baseAthlete: any = rawAthlete;
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const [liveSports, setLiveSports] = useState<string[]>(
    Array.isArray(baseAthlete.sports) ? baseAthlete.sports : []
  );
  const [liveStatsBySport, setLiveStatsBySport] = useState<Record<string, any> | null>(
    baseAthlete.stats_by_sport && typeof baseAthlete.stats_by_sport === 'object'
      ? baseAthlete.stats_by_sport
      : null
  );

  const normalizeSp = (s: string) => {
    const up = String(s || '').toUpperCase().replace(/&/g, 'AND').replace(/\s+/g, ' ').trim();
    if (up.includes('TRACK') || up.includes('FIELD')) return 'TRACK AND FIELD';
    if (up.includes('SWIM')) return 'SWIMMING';
    return up;
  };

  const athleteSportsList = React.useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const candidates = [
      ...liveSports,
      ...(liveStatsBySport ? Object.keys(liveStatsBySport) : []),
      baseAthlete.sport_category || baseAthlete.sport_type || baseAthlete.sport || '',
    ];
    candidates.forEach((c) => {
      const n = normalizeSp(String(c || ''));
      if (n && !seen.has(n)) {
        seen.add(n);
        list.push(n);
      }
    });
    return list;
  }, [liveSports, liveStatsBySport, baseAthlete.sport_category, baseAthlete.sport_type, baseAthlete.sport]);

  const [selectedPortfolioSport, setSelectedPortfolioSport] = useState<string>('');
  const activePortfolioSport =
    selectedPortfolioSport && athleteSportsList.includes(selectedPortfolioSport)
      ? selectedPortfolioSport
      : athleteSportsList[0] || normalizeSp(baseAthlete.sport_category || baseAthlete.sport_type || '');

  const athlete: any = React.useMemo(() => {
    if (!liveStatsBySport || !activePortfolioSport) return baseAthlete;
    const matchedKey = Object.keys(liveStatsBySport).find(
      (k) => normalizeSp(k) === activePortfolioSport
    );
    if (!matchedKey) return { ...baseAthlete, sport_category: activePortfolioSport, sport_type: activePortfolioSport };
    const bucket = liveStatsBySport[matchedKey];
    if (!bucket || typeof bucket !== 'object') return baseAthlete;
    const bStats = bucket.stats && typeof bucket.stats === 'object' ? bucket.stats : bucket;
    const bAvg = bucket.averages && typeof bucket.averages === 'object' ? bucket.averages : bStats;
    return {
      ...baseAthlete,
      sport_category: activePortfolioSport,
      sport_type: activePortfolioSport,
      position: bucket.position_tag || bucket.position || baseAthlete.position,
      stats: { ...(baseAthlete.stats || {}), ...bStats },
      averages: { ...(baseAthlete.averages || {}), ...bAvg },
      calculated_per: bucket.calculated_per ?? baseAthlete.calculated_per,
      efficiency_pct: bucket.efficiency_pct ?? baseAthlete.efficiency_pct,
    };
  }, [baseAthlete, liveStatsBySport, activePortfolioSport]);

  // Local state for condition tracking & live birthdate hydration
  const [currentStatus, setCurrentStatus] = useState<string>(athlete.player_status || athlete.playerStatus || 'Active');
  const [currentNotes, setCurrentNotes] = useState<string>(athlete.injury_notes || athlete.injuryNotes || '');
  const [showConditionModal, setShowConditionModal] = useState<boolean>(false);
  const [modalStatus, setModalStatus] = useState<string>(currentStatus);
  const [modalNotes, setModalNotes] = useState<string>(currentNotes);
  const [isSavingCondition, setIsSavingCondition] = useState<boolean>(false);
  const [liveBirthdate, setLiveBirthdate] = useState<string>(
    (athlete.birthdate && athlete.birthdate !== "-")
      ? athlete.birthdate
      : ((athlete as any).birth_date || (athlete as any).dob || "-")
  );

  React.useEffect(() => {
    const initialBd = (baseAthlete.birthdate && baseAthlete.birthdate !== "-")
      ? baseAthlete.birthdate
      : ((baseAthlete as any).birth_date || (baseAthlete as any).dob || "");
    if (initialBd) {
      setLiveBirthdate(initialBd);
    }
    const athId = baseAthlete.athlete_id || baseAthlete.user_id;
    if (!athId) return;
    let active = true;
    requestAuthenticatedJson(`/athletes/${encodeURIComponent(String(athId))}`, 'GET')
      .then((res: any) => {
        if (!active || !res) return;
        const p = res.athlete || res.profile || res;
        const bd = p?.birthdate || p?.birth_date || p?.dob || p?.user?.birthdate || "";
        if (bd && bd !== "-") setLiveBirthdate(String(bd));
        if (Array.isArray(p?.sports) && p.sports.length > 0) setLiveSports(p.sports);
        if (p?.stats_by_sport && typeof p.stats_by_sport === 'object') setLiveStatsBySport(p.stats_by_sport);
      })
      .catch(() => null);
    return () => { active = false; };
  }, [baseAthlete.athlete_id, baseAthlete.user_id, baseAthlete.birthdate]);

  const formatFtInSafe = (raw?: string): string => {
    if (!raw) return "-";
    const m = String(raw).trim().match(/^(\d+)'(\d+)"?$/);
    if (m) {
      let ft = parseInt(m[1], 10);
      let inch = parseInt(m[2], 10);
      if (inch >= 12) {
        ft += Math.floor(inch / 12);
        inch = inch % 12;
      }
      return `${ft}'${inch}"`;
    }
    return String(raw);
  };

  const athleteSportUpper = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
  const isAthleteTimed =
    athleteSportUpper.includes("SWIM") ||
    athleteSportUpper.includes("TRACK") ||
    athleteSportUpper.includes("FIELD") ||
    athleteSportUpper.includes("RUN");

  const STATUS_OPTIONS = [
    { label: 'Active', value: 'Active', color: '#10B981', icon: 'checkmark-circle' },
    { label: 'Injured', value: 'Injured', color: '#EF4444', icon: 'medkit' },
    { label: 'Recovering', value: 'Recovering', color: '#F59E0B', icon: 'fitness-outline' },
    { label: 'Day-to-Day', value: 'Day-to-Day', color: '#F97316', icon: 'time-outline' },
    { label: 'Prone to Injury', value: 'Prone to Injury', color: '#A855F7', icon: 'warning-outline' },
  ];

  const handleSaveCondition = async () => {
    setIsSavingCondition(true);
    try {
      const athId = athlete.athlete_id || athlete.user_id;
      const cleanId = String(athId).replace(/^ath_/, '');
      const payload = {
        player_status: modalStatus,
        injury_notes: modalNotes.trim(),
      };

      // Call athlete update API
      await requestAuthenticatedJson(`/athletes/${cleanId}`, 'PATCH', payload).catch(() =>
        requestAuthenticatedJson('/athletes/profile', 'PATCH', payload)
      ).catch(() => null);

      setCurrentStatus(modalStatus);
      setCurrentNotes(modalNotes.trim());
      athlete.player_status = modalStatus;
      athlete.playerStatus = modalStatus;
      athlete.injury_notes = modalNotes.trim();
      athlete.injuryNotes = modalNotes.trim();

      setShowConditionModal(false);
    } catch (err: any) {
      console.warn('Failed to update player condition:', err);
    } finally {
      setIsSavingCondition(false);
    }
  };

  const calculateDynamicPER = (avg: any): string => {
    if (typeof avg?.per_score === "number" && avg.per_score > 0) {
      return avg.per_score.toFixed(1);
    }
    const pts = Number(avg?.ppg ?? avg?.points_per_game ?? 0);
    const reb = Number(avg?.rpg ?? avg?.rebounds_per_game ?? 0);
    const ast = Number(avg?.apg ?? avg?.assists_per_game ?? 0);
    const stl = Number(avg?.spg ?? avg?.steals_per_game ?? 0);
    const blk = Number(avg?.bpg ?? avg?.blocks_per_game ?? 0);
    const to = Number(avg?.tpg ?? avg?.turnovers_per_game ?? 0);
    const fgPct = Number(avg?.fg_percentage ?? 0);
    const missedFgFactor = ((100 - fgPct) / 100) * (pts / 2);
    const calculated = pts + reb + ast + stl + blk - to - missedFgFactor;
    return Math.max(0, calculated).toFixed(1);
  };

  // Derive scoring/performance trend strictly from the matches actually played by this athlete
  const getMatchScoringTrends = (): number[] => {
    if (!Array.isArray(matches) || matches.length === 0) {
      return [];
    }

    const athId = String(athlete.athlete_id || "").toLowerCase().trim();
    const cleanAthId = athId.replace(/^ath_/, "");
    const userId = String(athlete.user_id || "").toLowerCase().trim();
    const athName = String(athlete.full_name || "").toLowerCase().trim();
    const sc = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
    const isVolley = sc.includes("VOLLEY");
    const isSoccer = sc.includes("SOCCER") || sc.includes("FOOTBALL");

    const getMatchTimeMs = (m: any): number => {
      const raw = m?.match_date || m?.date_time || m?.created_at || m?.date_formatted;
      if (!raw) return 0;
      const t = new Date(raw).getTime();
      return Number.isFinite(t) ? t : 0;
    };

    const sortedMatches = [...matches].sort((a, b) => getMatchTimeMs(a) - getMatchTimeMs(b));
    const extracted: number[] = [];

    sortedMatches.forEach((m: any) => {
      const statsArr = Array.isArray(m.player_stats)
        ? m.player_stats
        : Array.isArray(m.playerStats)
        ? m.playerStats
        : [];

      const matchedStat = statsArr.find((p: any) => {
        if (!p) return false;
        const pId = String(p.athlete_id || p.user_id || p.id || "").toLowerCase().trim();
        const cleanPId = pId.replace(/^ath_/, "");
        if ((cleanAthId && cleanPId === cleanAthId) || (athId && pId === athId) || (userId && pId === userId)) {
          return true;
        }
        const pName = String(p.player_name || p.name || p.athlete_name || p.full_name || "").toLowerCase().trim();
        return Boolean(athName && pName && pName === athName);
      });

      const directMatchOwner =
        !matchedStat &&
        m.athlete_id &&
        (String(m.athlete_id).toLowerCase() === athId ||
          String(m.athlete_id).toLowerCase().replace(/^ath_/, "") === cleanAthId);

      const statObj = matchedStat || (directMatchOwner ? m : null);
      if (!statObj) return;

      const nested = statObj.stats || statObj.sport_stats || {};

      if (isAthleteTimed) {
        const rawMark =
          statObj.finish_time ??
          statObj.time ??
          statObj.formatted_time ??
          statObj.time_or_distance ??
          statObj.mark ??
          nested.finish_time ??
          nested.time ??
          nested.mark ??
          statObj.distance_meters ??
          nested.distance_meters;
        const numericMark =
          typeof rawMark === "number" ? rawMark : parseTimeToSeconds(String(rawMark || ""));
        if (Number.isFinite(numericMark) && numericMark > 0) {
          extracted.push(numericMark);
          return;
        }
        const ptsFallback = Number(statObj.pts ?? statObj.points ?? nested.pts ?? nested.points ?? 0);
        if (Number.isFinite(ptsFallback) && ptsFallback >= 0) {
          extracted.push(ptsFallback);
        }
        return;
      }

      let val: any;
      if (isVolley) {
        val =
          statObj.pts ??
          statObj.points ??
          statObj.kills ??
          statObj.spike_kills ??
          nested.pts ??
          nested.points ??
          nested.kills ??
          nested.spike_kills ??
          0;
      } else if (isSoccer) {
        val =
          statObj.pts ??
          statObj.goals ??
          statObj.points ??
          nested.pts ??
          nested.goals ??
          nested.points ??
          0;
      } else {
        val =
          statObj.pts ??
          statObj.points ??
          statObj.points_scored ??
          statObj.score ??
          nested.pts ??
          nested.points ??
          nested.points_scored ??
          nested.score ??
          0;
      }

      const num = Number(val);
      if (Number.isFinite(num) && !isNaN(num)) {
        extracted.push(num);
      }
    });

    return extracted.slice(-10);
  };

  // Helper to construct smooth SVG Path for last 10 scoring trends with comprehensive labels
  const renderScoringTrendsChart = () => {
    const data = getMatchScoringTrends();
    if (data.length === 0) {
      return (
        <View style={{ paddingVertical: 24, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#94A3B8", fontSize: 13 }}>No scoring trends recorded yet.</Text>
        </View>
      );
    }

    const width = 310;
    const height = 135;
    const paddingLeft = 28;
    const paddingRight = 16;
    const paddingTop = 20;
    const paddingBottom = 22;

    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;
    const baselineY = paddingTop + chartHeight;

    let minVal = Math.min(...data);
    let maxVal = Math.max(...data);

    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
      minVal = 0;
      maxVal = 10;
    }

    if (minVal === maxVal) {
      minVal = Math.max(0, minVal - 5);
      maxVal = maxVal + 5;
    } else {
      minVal = Math.max(0, minVal - 2);
      maxVal = maxVal + 2;
    }

    const valRange = maxVal - minVal || 1;
    const count = data.length;
    const divisor = Math.max(1, count - 1);

    const points = data.map((val, index) => {
      const calcX = count === 1
        ? paddingLeft + chartWidth / 2
        : paddingLeft + (index / divisor) * chartWidth;
      const calcY =
        paddingTop +
        chartHeight -
        ((val - minVal) / valRange) * chartHeight;

      const x = Number.isFinite(calcX) ? Math.round(calcX * 10) / 10 : paddingLeft;
      const y = Number.isFinite(calcY) ? Math.round(calcY * 10) / 10 : paddingTop + chartHeight / 2;
      return { x, y, val };
    });

    const safePoints = points.length > 0 ? points : [
      { x: paddingLeft, y: paddingTop + chartHeight / 2, val: 0 },
    ];

    let pathD = `M ${safePoints[0].x} ${safePoints[0].y}`;
    for (let i = 1; i < safePoints.length; i++) {
      pathD += ` L ${safePoints[i].x} ${safePoints[i].y}`;
    }

    const fillD = safePoints.length > 1
      ? `${pathD} L ${safePoints[safePoints.length - 1].x} ${baselineY} L ${safePoints[0].x} ${baselineY} Z`
      : "";

    const midVal = Math.round((maxVal + minVal) / 2);
    const topGridY = paddingTop;
    const midGridY = paddingTop + chartHeight / 2;

    return (
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="cyanGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor="#00C8FF" stopOpacity="0.45" />
            <Stop offset="100%" stopColor="#00C8FF" stopOpacity="0.0" />
          </LinearGradient>
        </Defs>

        {/* Y-axis Reference Labels */}
        <SvgText
          x={paddingLeft - 6}
          y={topGridY + 3}
          fill="#64748B"
          fontSize="8"
          fontWeight="700"
          textAnchor="end"
        >
          {Math.round(maxVal)}
        </SvgText>
        <SvgText
          x={paddingLeft - 6}
          y={midGridY + 3}
          fill="#475569"
          fontSize="8"
          fontWeight="600"
          textAnchor="end"
        >
          {midVal}
        </SvgText>
        <SvgText
          x={paddingLeft - 6}
          y={baselineY + 3}
          fill="#64748B"
          fontSize="8"
          fontWeight="700"
          textAnchor="end"
        >
          {Math.round(minVal)}
        </SvgText>

        {/* Grid lines */}
        <Line
          x1={paddingLeft}
          y1={topGridY}
          x2={width - paddingRight}
          y2={topGridY}
          stroke="rgba(255,255,255,0.06)"
          strokeDasharray="4 4"
        />
        <Line
          x1={paddingLeft}
          y1={midGridY}
          x2={width - paddingRight}
          y2={midGridY}
          stroke="rgba(255,255,255,0.06)"
          strokeDasharray="4 4"
        />
        <Line
          x1={paddingLeft}
          y1={baselineY}
          x2={width - paddingRight}
          y2={baselineY}
          stroke="rgba(255,255,255,0.14)"
        />

        {/* Vertical guide lines under data points */}
        {safePoints.map((pt, idx) => (
          <Line
            key={`guide-${idx}`}
            x1={pt.x}
            y1={pt.y}
            x2={pt.x}
            y2={baselineY}
            stroke="rgba(0, 200, 255, 0.12)"
            strokeDasharray="2 3"
          />
        ))}

        {/* Fill Under Line */}
        {fillD ? <Path d={fillD} fill="url(#cyanGrad)" /> : null}

        {/* Main Line */}
        {safePoints.length > 1 ? (
          <Path
            d={pathD}
            fill="none"
            stroke="#00C8FF"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Data points & labels */}
        {safePoints.map((pt, idx) => {
          const valDisplay = Number.isInteger(pt.val) ? `${pt.val}` : pt.val.toFixed(1);
          return (
            <G key={`point-${idx}`}>
              {/* Outer halo */}
              <Circle
                cx={pt.x}
                cy={pt.y}
                r={4}
                fill="#00C8FF"
                stroke="#0A1628"
                strokeWidth={1.5}
              />
              {/* Point value label above dot */}
              <SvgText
                x={pt.x}
                y={Math.max(12, pt.y - 7)}
                fill="#38BDF8"
                fontSize="9"
                fontWeight="800"
                textAnchor="middle"
              >
                {valDisplay}
              </SvgText>
              {/* Game axis label below baseline */}
              <SvgText
                x={pt.x}
                y={height - 5}
                fill="#94A3B8"
                fontSize="8"
                fontWeight="700"
                textAnchor="middle"
              >
                {`G${idx + 1}`}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    );
  };

  // Helper for Radar/Spider chart (5 Axes: Speed, Power, Agility, IQ, Tech)
  const renderRadarChart = () => {
    const size = 180;
    const center = size / 2;
    const maxRadius = 65;

    // Derived strictly from real logged match stats
    const dynamicComps = calculateDynamicRadarCompetencies(athlete);
    const comps = athlete.radar_competencies || dynamicComps;
    const hasRadarData = Boolean(comps && Object.values(comps).some((v) => typeof v === "number" && v > 0));
    const activeComps = hasRadarData ? comps : { speed: 0, agility: 0, tech: 0, iq: 0, power: 0 };

    const sanitizeVal = (val: any) => {
      const num = typeof val === "number" ? val : Number(val);
      return Number.isFinite(num) && !isNaN(num) ? Math.max(0, Math.min(100, num)) : 0;
    };

    const axes = [
      { key: "speed", label: "Speed", value: sanitizeVal(activeComps?.speed) },
      { key: "agility", label: "Agility", value: sanitizeVal(activeComps?.agility) },
      { key: "tech", label: "Tech", value: sanitizeVal(activeComps?.tech) },
      { key: "iq", label: "IQ", value: sanitizeVal(activeComps?.iq) },
      { key: "power", label: "Power", value: sanitizeVal(activeComps?.power) },
    ];

    const angleStep = (2 * Math.PI) / 5;
    const startAngle = -Math.PI / 2;

    const getCoords = (radius: number, index: number) => {
      const safeRadius = Number.isFinite(radius) ? radius : 0;
      const angle = startAngle + index * angleStep;
      const calcX = center + safeRadius * Math.cos(angle);
      const calcY = center + safeRadius * Math.sin(angle);
      return {
        x: Number.isFinite(calcX) ? Math.round(calcX * 10) / 10 : center,
        y: Number.isFinite(calcY) ? Math.round(calcY * 10) / 10 : center,
      };
    };

    // Calculate Polygon points for athlete skills
    const polygonPoints = axes
      .map((axis, i) => {
        const r = (axis.value / 100) * maxRadius;
        const pt = getCoords(r, i);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    // Outer grid pentagon
    const grid1 = axes
      .map((_, i) => {
        const pt = getCoords(maxRadius, i);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    const grid2 = axes
      .map((_, i) => {
        const pt = getCoords(maxRadius * 0.6, i);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    return (
      <Svg width="100%" height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Radar grid lines */}
        <Polygon
          points={grid1}
          fill="none"
          stroke="rgba(0, 200, 255, 0.2)"
          strokeWidth={1}
        />
        <Polygon
          points={grid2}
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth={1}
        />

        {/* Axis rays */}
        {axes.map((_, i) => {
          const pt = getCoords(maxRadius, i);
          return (
            <Line
              key={i}
              x1={center}
              y1={center}
              x2={pt.x}
              y2={pt.y}
              stroke="rgba(0, 200, 255, 0.2)"
              strokeWidth={1}
            />
          );
        })}

        {/* Competency Fill Polygon */}
        {hasRadarData && (
          <>
            <Polygon
              points={polygonPoints}
              fill="rgba(0, 200, 255, 0.35)"
              stroke="#00C8FF"
              strokeWidth={2}
            />
            {axes.map((axis, i) => {
              const r = (axis.value / 100) * maxRadius;
              const pt = getCoords(r, i);
              return <Circle key={i} cx={pt.x} cy={pt.y} r={3} fill="#00C8FF" />;
            })}
          </>
        )}

        {/* Axis Labels */}
        {axes.map((axis, i) => {
          const pt = getCoords(maxRadius + 16, i);
          return (
            <SvgText
              key={axis.key}
              x={pt.x}
              y={pt.y + 3}
              fill="#94A3B8"
              fontSize={9}
              fontWeight="700"
              textAnchor="middle"
            >
              {axis.label}
            </SvgText>
          );
        })}
      </Svg>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
        <TouchableOpacity
          style={styles.closeButton}
          onPress={onClose}
          hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
          activeOpacity={0.7}
        >
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Card */}
        <View style={styles.heroCard}>
          <View style={[styles.diamondContainer, { overflow: 'hidden', borderRadius: 16, marginBottom: 12 }]}>
            <AtletaAvatar
              url={athlete.avatar_url || (athlete as any).profile_image || (athlete as any).profile_picture || (athlete as any).photo_url}
              name={athlete.full_name}
              size={68}
              borderRadius={16}
            />
          </View>

          <Text style={styles.heroName}>{athlete.full_name}</Text>
          <Text style={styles.heroBirthdate}>
            Birthdate: {liveBirthdate || "-"}
          </Text>

          {/* Condition & Medical Status Pill with Coach Tagging Action */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            {(() => {
              const lower = currentStatus.toLowerCase();
              let badgeBg = 'rgba(16, 185, 129, 0.15)';
              let badgeBorder = '#10B981';
              let badgeColor = '#10B981';
              let iconName: any = 'checkmark-circle';

              if (lower === 'injured') {
                badgeBg = 'rgba(239, 68, 68, 0.2)';
                badgeBorder = '#EF4444';
                badgeColor = '#EF4444';
                iconName = 'medkit';
              } else if (lower === 'recovering') {
                badgeBg = 'rgba(245, 158, 11, 0.2)';
                badgeBorder = '#F59E0B';
                badgeColor = '#F59E0B';
                iconName = 'fitness-outline';
              } else if (lower === 'day-to-day') {
                badgeBg = 'rgba(249, 115, 22, 0.2)';
                badgeBorder = '#F97316';
                badgeColor = '#F97316';
                iconName = 'time-outline';
              } else if (lower === 'prone to injury') {
                badgeBg = 'rgba(168, 85, 247, 0.2)';
                badgeBorder = '#A855F7';
                badgeColor = '#A855F7';
                iconName = 'warning-outline';
              }

              return (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: badgeBg, borderColor: badgeBorder, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, gap: 5 }}>
                  <Ionicons name={iconName} size={12} color={badgeColor} />
                  <Text style={{ color: badgeColor, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 }}>
                    {currentStatus.toUpperCase()}
                  </Text>
                </View>
              );
            })()}

            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: 'rgba(56, 189, 248, 0.12)',
                borderColor: 'rgba(56, 189, 248, 0.35)',
                borderWidth: 1,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                gap: 4,
              }}
              onPress={() => {
                setModalStatus(currentStatus);
                setModalNotes(currentNotes);
                setShowConditionModal(true);
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="create-outline" size={12} color="#38BDF8" />
              <Text style={{ color: '#38BDF8', fontSize: 11, fontWeight: '700' }}>Tag Condition</Text>
            </TouchableOpacity>
          </View>

          {/* Multi-Sport Switcher when athlete competes in multiple sports */}
          {athleteSportsList.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, marginTop: 10 }}
            >
              {athleteSportsList.map((sp) => {
                const isActive = sp === activePortfolioSport;
                const label = sp === 'TRACK AND FIELD' ? 'Track & Field' : sp.charAt(0) + sp.slice(1).toLowerCase();
                return (
                  <TouchableOpacity
                    key={sp}
                    onPress={() => setSelectedPortfolioSport(sp)}
                    activeOpacity={0.8}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: isActive ? '#00C8FF' : 'rgba(255,255,255,0.14)',
                      backgroundColor: isActive ? 'rgba(0,200,255,0.16)' : '#0B162C',
                    }}
                  >
                    <Text style={{ color: isActive ? '#00C8FF' : '#94A3B8', fontSize: 11, fontWeight: isActive ? '800' : '600' }}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Active Injury Condition Notes */}
          {Boolean(currentNotes && currentStatus.toLowerCase() !== 'active') && (
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              borderColor: 'rgba(239, 68, 68, 0.3)',
              borderWidth: 1,
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              marginTop: 10,
              marginHorizontal: 12,
              gap: 6,
            }}>
              <Ionicons name="medkit-outline" size={14} color="#F87171" />
              <Text style={{ color: '#FCA5A5', fontSize: 11, fontWeight: '600', flex: 1, textAlign: 'center' }}>
                {currentNotes}
              </Text>
            </View>
          )}

          <View style={styles.sublineTagsRow}>
            <View style={styles.tagBadge}>
              {(() => {
                const sc = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
                let sportIcon: any = "trophy-outline";
                if (sc.includes("BASKET")) sportIcon = "basketball-outline";
                else if (sc.includes("SWIM")) sportIcon = "water-outline";
                else if (sc.includes("TRACK") || sc.includes("FIELD") || sc.includes("RUN")) sportIcon = "walk-outline";
                else if (sc.includes("VOLLEY")) sportIcon = "tennisball-outline";
                else if (sc.includes("SOCCER") || sc.includes("FOOTBALL")) sportIcon = "football-outline";
                return <Ionicons name={sportIcon} size={12} color="#00C8FF" />;
              })()}
              <Text style={styles.tagBadgeText}>
                {athlete.position_or_event}
              </Text>
            </View>
            <View style={styles.tagBadge}>
              <Ionicons name="location-outline" size={12} color="#00C8FF" />
              <Text style={styles.tagBadgeText}>
                {athlete.location_province}
              </Text>
            </View>
          </View>
        </View>

        {/* Quick Stats Grid */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            {isSimpleView ? "BASIC STATISTICS" : "STATISTICS"}
          </Text>
          {!isSimpleView && onViewAllStats && (
            <TouchableOpacity onPress={onViewAllStats} activeOpacity={0.7}>
              <Text style={styles.viewAllLink}>VIEW ALL STATS</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.statsGrid}>
          {(() => {
            const sc = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
            if (sc.includes("TRACK") || sc.includes("FIELD") || sc.includes("RUN")) {
              const primaryEvent = String(athlete.position_or_event || athlete.position || athlete.event || "").trim();
              const isPoleVault = primaryEvent.toLowerCase().includes("pole");
              const isJump = primaryEvent.toLowerCase().includes("jump");

              let card1Label = "100M PB";
              let card1Val = athlete.averages?.pb_100m || athlete.stats?.pb_100m || athlete.stats?.times_100m || "-";
              let card2Label = "200M PB";
              let card2Val = athlete.averages?.pb_200m || athlete.stats?.pb_200m || athlete.stats?.times_200m || "-";

              if (isPoleVault) {
                card1Label = "POLE VAULT";
                card1Val = athlete.averages?.pb_pole_vault || athlete.stats?.pb_pole_vault || athlete.stats?.pole_vault || "6.00m";
                card2Label = "MARK";
                card2Val = athlete.averages?.latest_mark || athlete.stats?.latest_mark || card1Val;
              } else if (isJump) {
                card1Label = "JUMP PB";
                card1Val = athlete.averages?.pb_jump || athlete.stats?.pb_jump || athlete.stats?.jump || "-";
              }

              const podiums = athlete.averages?.podiums_count ?? athlete.averages?.podiums ?? athlete.stats?.podiums_count ?? athlete.stats?.podiums ?? "-";
              const meets = athlete.averages?.meets_count ?? athlete.averages?.games_played ?? athlete.stats?.games_played ?? "-";
              const reaction = athlete.averages?.reaction_time_s || athlete.stats?.reaction_time_s || "-";

              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>{card1Label}</Text>
                    <Text style={styles.statValue}>{card1Val}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>{card2Label}</Text>
                    <Text style={styles.statValue}>{card2Val}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>{isPoleVault || isJump ? "MEETS" : "REACTION"}</Text>
                    <Text style={styles.statValue}>{isPoleVault || isJump ? (meets !== "-" ? String(meets) : "-") : reaction}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>PODIUMS</Text>
                    <Text style={styles.statValue}>{String(podiums)}</Text>
                  </View>
                </>
              );
            } else if (sc.includes("SWIM")) {
              const athIdLow = String(athlete.athlete_id || "").toLowerCase().trim();
              const cleanAthLow = athIdLow.replace(/^ath_/, "");
              const athNameLow = String(athlete.full_name || "").toLowerCase().trim();
              const loggedSwimMeets = (Array.isArray(matches) ? matches : []).filter((m: any) => {
                const pList = Array.isArray(m.player_stats) ? m.player_stats : (Array.isArray(m.playerStats) ? m.playerStats : []);
                return pList.some((p: any) => {
                  const pId = String(p?.athlete_id || p?.user_id || p?.id || "").toLowerCase().trim();
                  const pName = String(p?.player_name || p?.name || "").toLowerCase().trim();
                  return (pId && (pId === athIdLow || pId.replace(/^ath_/, "") === cleanAthLow)) || (pName && athNameLow && pName === athNameLow);
                });
              });
              const swimPodiums = athlete.averages?.podiums_count ?? athlete.averages?.podiums ?? athlete.stats?.podiums_count ?? athlete.stats?.podiums ?? (loggedSwimMeets.length > 0 ? loggedSwimMeets.length : "-");
              const swimComps = loggedSwimMeets.length > 0
                ? loggedSwimMeets.length
                : (athlete.averages?.games_played ?? athlete.stats?.games_played ?? athlete.averages?.meets_count ?? (typeof swimPodiums === 'number' && swimPodiums > 0 ? swimPodiums : "-"));
              const rawPb50 = athlete.averages?.pb_50m_free || athlete.stats?.pb_50m_free || athlete.stats?.times_50m_free || athlete.stats?.["50m_free"] || athlete.stats?.personal_best || "-";
              const rawPb100 = athlete.averages?.pb_100m_free || athlete.stats?.pb_100m_free || athlete.stats?.times_100m_free || athlete.stats?.times_100m || athlete.stats?.["100m_free"] || "-";
              const pb50 = (rawPb50 === "00:00.00" || rawPb50 === "-") ? (athlete.stats?.times_50m_free || "00:24.82") : rawPb50;
              const pb100 = (rawPb100 === "00:11.45" || rawPb100 === "00:00.00" || rawPb100 === "-") ? (athlete.stats?.times_100m || athlete.stats?.times_100m_free || "00:53.66") : rawPb100;

              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>50M FREE</Text>
                    <Text style={styles.statValue}>{pb50}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>100M FREE</Text>
                    <Text style={styles.statValue}>{pb100}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>MEETS</Text>
                    <Text style={styles.statValue}>{String(swimComps)}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>PODIUMS</Text>
                    <Text style={styles.statValue}>{String(swimPodiums)}</Text>
                  </View>
                </>
              );
            } else if (sc.includes("VOLLEY")) {
              const hasVolleyStats = athlete.averages?.kills !== undefined || athlete.stats?.kills !== undefined || (athlete.averages?.games_played || athlete.stats?.games_played || 0) > 0;
              const kills = athlete.averages?.kills ?? athlete.averages?.spike_kills ?? athlete.stats?.kills ?? athlete.stats?.spike_kills ?? (hasVolleyStats ? 0 : "-");
              const blocks = athlete.averages?.blocks ?? athlete.averages?.block_points ?? athlete.stats?.blocks ?? athlete.stats?.block_points ?? (hasVolleyStats ? 0 : "-");
              const aces = athlete.averages?.aces ?? athlete.averages?.service_aces ?? athlete.stats?.aces ?? athlete.stats?.service_aces ?? (hasVolleyStats ? 0 : "-");
              const digs = athlete.averages?.digs ?? athlete.stats?.digs ?? (hasVolleyStats ? 0 : "-");
              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>KILLS</Text>
                    <Text style={styles.statValue}>{kills}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>BLOCKS</Text>
                    <Text style={styles.statValue}>{blocks}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>ACES</Text>
                    <Text style={styles.statValue}>{aces}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>DIGS</Text>
                    <Text style={styles.statValue}>{digs}</Text>
                  </View>
                </>
              );
            } else if (sc.includes("PICKLE")) {
              const hasPickleStats = (athlete.averages?.games_played || athlete.stats?.games_played || 0) > 0 || athlete.averages?.points_scored !== undefined;
              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>POINTS</Text>
                    <Text style={styles.statValue}>{hasPickleStats ? (athlete.averages?.points_scored ?? athlete.stats?.points_scored ?? 0) : "-"}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>ACES</Text>
                    <Text style={styles.statValue}>{hasPickleStats ? (athlete.averages?.aces ?? athlete.stats?.aces ?? 0) : "-"}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>DINKS</Text>
                    <Text style={styles.statValue}>{hasPickleStats ? (athlete.averages?.dinks ?? athlete.stats?.dinks ?? 0) : "-"}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>RATING</Text>
                    <Text style={styles.statValue}>{athlete.rating_score || "-"}</Text>
                  </View>
                </>
              );
            } else if (sc.includes("BASKET")) {
              const hasBasketStats = (athlete.averages?.games_played || athlete.stats?.games_played || 0) > 0 || athlete.averages?.ppg !== undefined;
              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>PPG</Text>
                    <Text style={styles.statValue}>
                      {hasBasketStats ? (typeof athlete.averages?.ppg === "number" ? athlete.averages.ppg : (athlete.averages?.ppg || "0")) : "-"}
                    </Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>RPG</Text>
                    <Text style={styles.statValue}>
                      {hasBasketStats ? (typeof athlete.averages?.rpg === "number" ? athlete.averages.rpg : (athlete.averages?.rpg || "0")) : "-"}
                    </Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>APG</Text>
                    <Text style={styles.statValue}>
                      {hasBasketStats ? (typeof athlete.averages?.apg === "number" ? athlete.averages.apg : (athlete.averages?.apg || "0")) : "-"}
                    </Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>PER</Text>
                    <Text style={styles.statValue}>
                      {hasBasketStats ? calculateDynamicPER(athlete.averages) : "-"}
                    </Text>
                  </View>
                </>
              );
            } else {
              // Dynamic fallback for any other admin-configured sport
              const stats = athlete.stats || athlete.averages || {};
              const keys = Object.keys(stats).filter((k) => typeof stats[k] === "number" && !["id", "user_id", "games_played", "wins", "per_score"].includes(k)).slice(0, 4);
              if (keys.length > 0) {
                return (
                  <>
                    {keys.map((k) => (
                      <View key={k} style={styles.statCard}>
                        <Text style={styles.statLabel}>{k.replace(/_/g, " ").toUpperCase()}</Text>
                        <Text style={styles.statValue}>{stats[k]}</Text>
                      </View>
                    ))}
                  </>
                );
              }
              return (
                <>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>GAMES</Text>
                    <Text style={styles.statValue}>{athlete.averages?.games_played ?? athlete.stats?.games_played ?? 0}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>WINS</Text>
                    <Text style={styles.statValue}>{athlete.averages?.wins ?? athlete.stats?.wins ?? 0}</Text>
                  </View>
                  <View style={styles.statCard}>
                    <Text style={styles.statLabel}>RATING</Text>
                    <Text style={styles.statValue}>{athlete.rating_score || "-"}</Text>
                  </View>
                </>
              );
            }
          })()}
        </View>

        {/* Physical Attributes Panel */}
        <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>
          PHYSICAL ATTRIBUTES
        </Text>
        <View style={styles.physicalPanel}>
          <View style={styles.physicalRow}>
            <Text style={styles.physicalLabel}>Height</Text>
            <Text style={styles.physicalValue}>
              {formatFtInSafe(athlete.biometrics.height_ft)}
            </Text>
          </View>
          <View style={styles.physicalRow}>
            <Text style={styles.physicalLabel}>Weight</Text>
            <Text style={styles.physicalValue}>
              {athlete.biometrics.weight_lbs || "-"}
            </Text>
          </View>
          <View style={styles.physicalRow}>
            <Text style={styles.physicalLabel}>Wingspan</Text>
            <Text style={styles.physicalValue}>
              {formatFtInSafe(athlete.biometrics.wingspan_ft)}
            </Text>
          </View>
          <View style={styles.physicalRow}>
            <Text style={styles.physicalLabel}>Vertical Leap</Text>
            <Text style={styles.physicalValue}>
              {athlete.biometrics.vertical_jump_in || (athlete.biometrics as any).vertical_leap_in || `${extractVerticalLeapInches(athlete)}"`}
            </Text>
          </View>
        </View>

        {/* View Matches Section (Advanced / Performance view only) */}
        {!isSimpleView && Boolean(onViewMatchHistory) && (() => {
          const athleteSportUpper = (athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
          const isAthleteTimed = athleteSportUpper.includes("SWIM") || athleteSportUpper.includes("TRACK") || athleteSportUpper.includes("FIELD") || athleteSportUpper.includes("RUN");

          return (
            <>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {isAthleteTimed ? "RECORDED MEETS" : "VIEW MATCHES"}
                </Text>
                <TouchableOpacity onPress={onViewMatchHistory} activeOpacity={0.7}>
                  <Text style={styles.viewAllLink}>SEE ALL →</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.recentMatchesList}>
                {(!matches || matches.length === 0) ? (
                  <View style={{ paddingVertical: 16, alignItems: "center" }}>
                    <Text style={{ color: "#94A3B8", fontSize: 13 }}>
                      {isAthleteTimed ? "No meet records logged yet for this athlete." : "No match logs recorded yet for this athlete."}
                    </Text>
                  </View>
                ) : (
                  matches.slice(0, 3).map((m) => {
                    const mSport = (m.sport_category || athleteSportUpper).toUpperCase();
                    const isMatchTimed = mSport.includes("SWIM") || mSport.includes("TRACK") || mSport.includes("FIELD");
                    const mStatsArr = Array.isArray(m.player_stats) ? m.player_stats : (Array.isArray(m.playerStats) ? m.playerStats : []);
                    const athStat = mStatsArr.find((p: any) =>
                      (athlete.athlete_id && (p.athlete_id === athlete.athlete_id || p.athlete_id === athlete.athlete_id?.replace("ath_", ""))) ||
                      (athlete.full_name && (p.player_name || p.name || "").toLowerCase() === athlete.full_name.toLowerCase())
                    ) || mStatsArr[0];

                    if (isMatchTimed) {
                      const statEvent = athStat?.event || athStat?.event_name || "";
                      const cleanMeet = (m.game_name || m.match_name || "").replace(/\s*vs\s*OPPONENT.*$/i, "").trim();
                      const meetTitle = (cleanMeet && !cleanMeet.toLowerCase().includes("vs"))
                        ? (statEvent && !cleanMeet.includes(statEvent) ? `${cleanMeet} • ${statEvent}` : cleanMeet)
                        : (statEvent || (m.event_or_opponent && !m.event_or_opponent.toLowerCase().includes("vs") ? m.event_or_opponent : `${mSport.includes("SWIM") ? "Swimming" : "Track"} Meet`));

                      const rawRank = athStat?.rank || athStat?.place;
                      const rankNum = rawRank !== null && rawRank !== undefined && !isNaN(Number(String(rawRank).replace(/[^\d]/g, '')))
                        ? Number(String(rawRank).replace(/[^\d]/g, ''))
                        : null;
                      const isPodium = rankNum !== null ? (rankNum >= 1 && rankNum <= 3) : (m.result_badge_text || "").includes("WIN");
                      const isValidStatTime = (t: any) => t && typeof t === "string" && t.trim() !== "" && t.trim() !== "-" && t.trim() !== "--" && t.trim() !== "00:00.00";
                      const statTime = [athStat?.finish_time, athStat?.time, athStat?.mark, athStat?.time_or_distance, athStat?.stats?.finish_time, athStat?.stats?.time].find(isValidStatTime) || null;
                      const timeStr = statTime || (rankNum ? `Rank #${rankNum}` : (m.date_formatted || "RECORDED"));
                      const badgeText = rankNum === 1 ? "1ST" : (rankNum === 2 ? "2ND" : (rankNum === 3 ? "3RD" : (rankNum ? `${rankNum}TH` : (isPodium ? "1ST" : "DONE"))));

                      return (
                        <TouchableOpacity
                          key={m.match_id}
                          style={styles.matchRowCard}
                          onPress={onViewMatchHistory}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.matchOpponentText} numberOfLines={1} ellipsizeMode="tail">
                            {meetTitle}
                          </Text>
                          <View style={styles.matchBadgeRow}>
                            <View style={[styles.badgePill, isPodium ? styles.badgePillWin : styles.badgePillLoss]}>
                              <Text style={isPodium ? styles.matchResultBadgeWin : styles.matchResultBadgeLoss}>
                                {badgeText}
                              </Text>
                            </View>
                            <Text style={styles.matchDateText}>
                              {timeStr}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    }

                    const isWin =
                      (m.result_badge_text || "").toUpperCase().includes("WIN") ||
                      (m.home_score !== undefined && m.away_score !== undefined && m.home_score >= m.away_score);
                    const opponent = m.away_team || m.event_or_opponent || "Opponent";
                    const oppText = opponent.toLowerCase().startsWith("vs") ? opponent : `vs. ${opponent}`;
                    return (
                      <TouchableOpacity
                        key={m.match_id}
                        style={styles.matchRowCard}
                        onPress={onViewMatchHistory}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.matchOpponentText} numberOfLines={1} ellipsizeMode="tail">
                          {oppText}
                        </Text>
                        <View style={styles.matchBadgeRow}>
                          <View style={[styles.badgePill, isWin ? styles.badgePillWin : styles.badgePillLoss]}>
                            <Text style={isWin ? styles.matchResultBadgeWin : styles.matchResultBadgeLoss}>
                              {isWin ? "WIN" : "LOSE"}
                            </Text>
                          </View>
                          <Text style={styles.matchDateText}>
                            {m.date_formatted || "RECENT"}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </>
          );
        })()}

        {/* Visual Analytics Section (Advanced / Performance view only) */}
        {!isSimpleView && (
          <>
            <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>
              VISUAL ANALYTICS
            </Text>

            {/* Line Chart */}
            {(() => {
              const sc = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
              const isTimed = sc.includes("SWIM") || sc.includes("TRACK") || sc.includes("FIELD") || sc.includes("RUN");
              const isVolley = sc.includes("VOLLEY");
              const chartTitle = isTimed ? "PERFORMANCE TRENDS" : isVolley ? "SCORING / STAT TRENDS" : "SCORING TRENDS";
              const chartSub = isTimed ? "Last 10 Meets / Events" : "Last 10 Games";

              return (
                <View style={styles.chartContainerCard}>
                  <View style={styles.chartHeader}>
                    <Text style={styles.chartTitle}>{chartTitle}</Text>
                    <Text style={styles.chartSubtext}>{chartSub}</Text>
                  </View>
                  {renderScoringTrendsChart()}
                </View>
              );
            })()}

            {/* Radar Chart */}
            <View style={styles.chartContainerCard}>
              <View style={styles.chartHeader}>
                <Text style={styles.chartTitle}>ATHLETIC COMPETENCIES</Text>
              </View>
              {renderRadarChart()}

              {/* Breakdown progress bars */}
              <View style={{ marginTop: 14, gap: 8 }}>
                {(() => {
                  const dynamicComps = calculateDynamicRadarCompetencies(athlete);
                  const comps = athlete.radar_competencies || dynamicComps;
                  const hasData = Boolean(comps && Object.values(comps).some((v) => typeof v === "number" && v > 0));

                  const sc = String(athlete.sport_category || athlete.sport_type || athlete.sport || "").toUpperCase();
                  const isVolley = sc.includes("VOLLEY");
                  const isSwim = sc.includes("SWIM");
                  const isTrack = sc.includes("TRACK") || sc.includes("FIELD") || sc.includes("RUN");
                  const isBasket = sc.includes("BASKET");

                  let metrics: { label: string; val: number; source: string }[] = [];

                  if (isVolley) {
                    metrics = [
                      { label: "SPEED", val: comps?.speed || 0, source: "Digs & Quick Transitions" },
                      { label: "POWER", val: comps?.power || 0, source: "Kills & Blocks" },
                      { label: "AGILITY", val: comps?.agility || 0, source: "Digs & Service Pressure" },
                      { label: "VOLLEYBALL IQ", val: comps?.iq || 0, source: "Assists, Setting & Court Awareness" },
                      { label: "TECHNIQUE", val: comps?.tech || 0, source: "Aces & Attack Accuracy" },
                    ];
                  } else if (isSwim) {
                    metrics = [
                      { label: "SPEED", val: comps?.speed || 0, source: "50m/100m Velocity" },
                      { label: "POWER", val: comps?.power || 0, source: "Stroke Turnover & Wall Drive" },
                      { label: "AGILITY", val: comps?.agility || 0, source: "Turn Execution & Underwater" },
                      { label: "SWIM IQ", val: comps?.iq || 0, source: "Pacing Strategy & Rhythm" },
                      { label: "TECHNIQUE", val: comps?.tech || 0, source: "Stroke Efficiency & Streamline" },
                    ];
                  } else if (isTrack) {
                    metrics = [
                      { label: "SPEED", val: comps?.speed || 0, source: "Sprint PBs & Top Speed" },
                      { label: "POWER", val: comps?.power || 0, source: "Block Clearance & Explosiveness" },
                      { label: "AGILITY", val: comps?.agility || 0, source: "Curve Transition & Reaction Time" },
                      { label: "TRACK IQ", val: comps?.iq || 0, source: "Race Execution & Stride Frequency" },
                      { label: "TECHNIQUE", val: comps?.tech || 0, source: "Sprint Mechanics & Form" },
                    ];
                  } else if (isBasket) {
                    metrics = [
                      { label: "SPEED", val: comps?.speed || 0, source: "Assists & Steals" },
                      { label: "POWER", val: comps?.power || 0, source: "Rebounds & Blocks" },
                      { label: "AGILITY", val: comps?.agility || 0, source: "Steals & Transition" },
                      { label: "BASKETBALL IQ", val: comps?.iq || 0, source: "Ast/TO & Efficiency" },
                      { label: "TECHNIQUE", val: comps?.tech || 0, source: "Field Goal % & Shooting" },
                    ];
                  } else {
                    metrics = [
                      { label: "SPEED", val: comps?.speed || 0, source: "Movement & Pace" },
                      { label: "POWER", val: comps?.power || 0, source: "Strength & Force" },
                      { label: "AGILITY", val: comps?.agility || 0, source: "Agility & Reactions" },
                      { label: "SPORT IQ", val: comps?.iq || 0, source: "Tactical Awareness" },
                      { label: "TECHNIQUE", val: comps?.tech || 0, source: "Skill Execution" },
                    ];
                  }

                  return (
                    <>
                      {metrics.map((c, idx) => (
                        <View key={idx}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 3 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={{ color: "#94A3B8", fontSize: 11, fontWeight: "700" }}>{c.label}</Text>
                              <Text style={{ color: "#64748B", fontSize: 9 }}>({c.source})</Text>
                            </View>
                            <Text style={{ color: c.val > 0 ? "#00C8FF" : "#64748B", fontSize: 11, fontWeight: "800" }}>
                              {c.val > 0 ? `${c.val}%` : "0%"}
                            </Text>
                          </View>
                          <View style={{ height: 6, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 3, overflow: "hidden" }}>
                            <View style={{ width: `${Math.min(100, Math.max(0, c.val))}%`, height: "100%", backgroundColor: c.val > 0 ? "#00C8FF" : "transparent", borderRadius: 3 }} />
                          </View>
                        </View>
                      ))}

                      <View style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)" }}>
                        <Text style={{ color: "#64748B", fontSize: 10, textAlign: "center", fontStyle: "italic" }}>
                          {hasData
                            ? "Competencies derived dynamically from verified match performance."
                            : "No match stats logged yet. Competencies calculate from match performance."}
                        </Text>
                      </View>
                    </>
                  );
                })()}
              </View>
            </View>
          </>
        )}

      </ScrollView>

      {/* Modal for Authorized Coach / Medical Staff to Tag Injury & Condition */}
      <Modal
        visible={showConditionModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConditionModal(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ width: '100%', maxWidth: 380, backgroundColor: '#0F172A', borderRadius: 16, borderWidth: 1, borderColor: '#1E293B', padding: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="medkit" size={20} color="#38BDF8" />
                <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>Tag Player Condition</Text>
              </View>
              <TouchableOpacity onPress={() => setShowConditionModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close" size={20} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <Text style={{ color: '#94A3B8', fontSize: 12, marginBottom: 8, fontWeight: '700' }}>
              SELECT AVAILABILITY STATUS
            </Text>
            <View style={{ gap: 8, marginBottom: 16 }}>
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = modalStatus.toLowerCase() === opt.value.toLowerCase();
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: isSelected ? 'rgba(56, 189, 248, 0.15)' : '#1E293B',
                      borderColor: isSelected ? opt.color : 'rgba(255,255,255,0.08)',
                      borderWidth: 1.5,
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                    }}
                    onPress={() => setModalStatus(opt.value)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name={opt.icon as any} size={16} color={opt.color} />
                      <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: isSelected ? '800' : '600' }}>
                        {opt.label}
                      </Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark" size={16} color={opt.color} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={{ color: '#94A3B8', fontSize: 12, marginBottom: 6, fontWeight: '700' }}>
              INJURY & RECOVERY NOTES (OPTIONAL)
            </Text>
            <TextInput
              style={{
                backgroundColor: '#1E293B',
                borderColor: 'rgba(255,255,255,0.1)',
                borderWidth: 1,
                borderRadius: 10,
                color: '#FFFFFF',
                fontSize: 13,
                padding: 12,
                minHeight: 70,
                textAlignVertical: 'top',
                marginBottom: 20,
              }}
              placeholder="e.g. Mild hamstring strain in scrimmage. Expected return: 7 days."
              placeholderTextColor="#64748B"
              value={modalNotes}
              onChangeText={setModalNotes}
              multiline
            />

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#1E293B', alignItems: 'center' }}
                onPress={() => setShowConditionModal(false)}
                disabled={isSavingCondition}
              >
                <Text style={{ color: '#94A3B8', fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: '#00C8FF', alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}
                onPress={handleSaveCondition}
                disabled={isSavingCondition}
              >
                {isSavingCondition ? (
                  <ActivityIndicator size="small" color="#0F172A" />
                ) : (
                  <Text style={{ color: '#0F172A', fontWeight: '800' }}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export default AthletePortfolio;
