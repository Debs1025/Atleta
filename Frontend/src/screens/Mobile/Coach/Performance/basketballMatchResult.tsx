import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MatchHistoryItem } from "../DataTypes";
import { styles } from "./styles/basketballMatchResult";
import { API_BASE, getStoredAuthToken } from "../../Authentication/authShared";

interface BasketballMatchResultProps {
  matchItem?: MatchHistoryItem | null;
  onBack: () => void;
  onEditResults?: () => void;
  coachTeams?: any[];
  coachAthletes?: any[];
  activeTeam?: any;
}

export const BasketballMatchResult: React.FC<BasketballMatchResultProps> = ({
  matchItem,
  onBack,
  onEditResults,
  coachTeams,
  coachAthletes,
  activeTeam,
}) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const isPlayerInCoachScope = (p: any): boolean => {
    const teamNames = new Set<string>();
    (coachTeams || []).forEach((t: any) => {
      const n = String(t?.team_name || t?.name || '').toLowerCase().trim();
      if (n) teamNames.add(n);
    });
    if (activeTeam?.team_name) teamNames.add(String(activeTeam.team_name).toLowerCase().trim());

    const athIds = new Set<string>();
    const athNames = new Set<string>();
    (coachAthletes || []).forEach((a: any) => {
      if (a.athlete_id) {
        athIds.add(String(a.athlete_id).toLowerCase());
        athIds.add(String(a.athlete_id).replace(/^ath_/, '').toLowerCase());
      }
      if (a.user_id) athIds.add(String(a.user_id).toLowerCase());
      const fn = (a.full_name || `${a.first_name || ''} ${a.last_name || ''}`).trim().toLowerCase();
      if (fn) athNames.add(fn);
    });

    if (athIds.size === 0 && athNames.size === 0 && teamNames.size === 0) return true;

    const pId = String(p?.athlete_id || p?.user_id || '').toLowerCase();
    if (pId && (athIds.has(pId) || athIds.has(pId.replace(/^ath_/, '')))) return true;

    const pTeam = String(p?.team_name || p?.team || '').toLowerCase().trim();
    if (pTeam && !['home team', 'away team', 'opponent', 'opponent team', ''].includes(pTeam)) {
      for (const tn of teamNames) {
        if (pTeam === tn || pTeam.includes(tn) || tn.includes(pTeam)) return true;
      }
      const pName = String(p?.player_name || p?.name || '').toLowerCase().trim();
      return Boolean(pName && athNames.has(pName));
    }

    const pName = String(p?.player_name || p?.name || '').toLowerCase().trim();
    if (pName && athNames.has(pName)) return true;
    return athIds.size === 0 && athNames.size === 0;
  };

  const [playerStats, setPlayerStats] = useState<any[]>(() => {
    const raw = matchItem?.player_stats || [];
    const scoped = raw.filter(isPlayerInCoachScope);
    return scoped.length > 0 ? scoped : raw;
  });
  const [loading, setLoading] = useState(false);

  // Dynamically resolve team names
  let homeTeam = matchItem?.home_team || "";
  let awayTeam = matchItem?.away_team || "";

  if (!homeTeam || !awayTeam) {
    const rawTitle = matchItem?.event_or_opponent || "";
    const cleanTitle = rawTitle.replace(/^vs\.?\s*/i, "");
    const parts = cleanTitle.split(/\s+vs\.?\s+/i);
    if (parts.length === 2) {
      homeTeam = parts[0].trim().toUpperCase();
      awayTeam = parts[1].trim().toUpperCase();
    } else {
      homeTeam = homeTeam || "HOME TEAM";
      awayTeam = awayTeam || cleanTitle || "AWAY TEAM";
    }
  }

  // Dynamically resolve scores
  let homeScore: string | number = matchItem?.home_score ?? "-";
  let awayScore: string | number = matchItem?.away_score ?? "-";

  if (homeScore === "-" && matchItem?.score_or_time_summary) {
    const scoreMatches = matchItem.score_or_time_summary.match(/(\d+)\s*[-:]\s*(\d+)/);
    if (scoreMatches) {
      homeScore = parseInt(scoreMatches[1], 10);
      awayScore = parseInt(scoreMatches[2], 10);
    }
  }

  const [fetchedNotes, setFetchedNotes] = useState<string[] | null>(null);

  // Fetch boxscore from Firestore backend if player_stats wasn't populated in memory
  useEffect(() => {
    if (!matchItem?.match_id) return;

    let isMounted = true;
    async function fetchBoxscore() {
      try {
        setLoading(true);
        const token = await getStoredAuthToken();
        const res = await fetch(`${API_BASE}/matches/${matchItem!.match_id}/details`, {
          headers: {
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            const rawPStats =
              Array.isArray(data.player_stats) && data.player_stats.length > 0
                ? data.player_stats
                : Array.isArray(data.match?.player_stats) && data.match.player_stats.length > 0
                  ? data.match.player_stats
                  : [];
            const pStatMap = new Map<string, any>();
            rawPStats.forEach((ps: any) => {
              if (ps.athlete_id) pStatMap.set(String(ps.athlete_id).toLowerCase(), ps);
              const nm = String(ps.player_name || ps.name || "").trim().toLowerCase();
              if (nm) pStatMap.set(nm, ps);
            });
            const rawMetrics =
              Array.isArray(data.player_metrics) && data.player_metrics.length > 0
                ? data.player_metrics.map((pm: any) => {
                    const matched =
                      pStatMap.get(String(pm.athlete_id || "").toLowerCase()) ||
                      pStatMap.get(String(pm.player_name || pm.name || "").trim().toLowerCase());
                    return matched ? { ...matched, ...pm, sport_stats: { ...(matched.sport_stats || {}), ...(matched.stats || {}), ...(pm.sport_stats || {}) } } : pm;
                  })
                : rawPStats;
            if (rawMetrics.length > 0) {
              const listToRender = rawMetrics.filter(isPlayerInCoachScope);
              const mapped = listToRender.map((p: any) => ({
                name: p.player_name || p.name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || "Athlete",
                team: p.team_name || p.team || p.position || "",
                pts: Number(p.sport_stats?.points ?? p.sport_stats?.pts ?? p.stats?.points ?? p.stats?.pts ?? p.pts ?? p.points ?? 0),
                ast: Number(p.sport_stats?.assists ?? p.sport_stats?.ast ?? p.stats?.assists ?? p.stats?.ast ?? p.ast ?? p.assists ?? 0),
                reb: Number(p.sport_stats?.rebounds ?? p.sport_stats?.reb ?? p.stats?.rebounds ?? p.stats?.reb ?? p.reb ?? p.rebounds ?? 0),
                kills: Number(p.sport_stats?.kills ?? p.sport_stats?.spike_kills ?? p.stats?.kills ?? p.kills ?? 0),
                blocks: Number(p.sport_stats?.blocks ?? p.sport_stats?.block_points ?? p.sport_stats?.blk ?? p.stats?.blocks ?? p.blocks ?? p.blk ?? 0),
                aces: Number(p.sport_stats?.service_aces ?? p.sport_stats?.aces ?? p.stats?.service_aces ?? p.aces ?? 0),
                digs: Number(p.sport_stats?.digs ?? p.stats?.digs ?? p.digs ?? 0),
              }));
              setPlayerStats(mapped);
            }
            if (data.notes && Array.isArray(data.notes) && data.notes.length > 0) {
              setFetchedNotes(data.notes);
            } else if (typeof data.context_notes === 'string' && data.context_notes.trim().length > 0) {
              setFetchedNotes([data.context_notes]);
            }
          }
        }
      } catch (err) {
        console.warn("Could not fetch boxscore details:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchBoxscore();
    return () => {
      isMounted = false;
    };
  }, [matchItem]);

  const coachNotes =
    (fetchedNotes && fetchedNotes.length > 0)
      ? fetchedNotes
      : (matchItem?.coach_notes && matchItem.coach_notes.length > 0
          ? matchItem.coach_notes
          : [`OCR Scanned Match: ${homeTeam} vs ${awayTeam}`]);

  const handleEditPress = () => {
    if (onEditResults) onEditResults();
  };

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.logoText}>ATLETA</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.pageTitle}>MATCH RESULT</Text>

        {/* Head-to-Head Score Card */}
        <View style={styles.scoreBoardCard}>
          <View style={styles.teamBlock}>
            <View style={styles.teamIconBox}>
              <Ionicons name="shield-outline" size={24} color="#00C8FF" />
            </View>
            <Text style={styles.teamName}>{homeTeam}</Text>
            <Text style={styles.teamSubtext}>HOME TEAM</Text>
          </View>

          <View style={styles.vsScoreRow}>
            <Text style={styles.scoreTextLarge}>{homeScore}</Text>
            <Text style={styles.vsText}>VS</Text>
            <Text style={styles.scoreTextLarge}>{awayScore}</Text>
          </View>

          <View style={styles.teamBlock}>
            <View style={styles.teamIconBox}>
              <Ionicons name="people-outline" size={24} color="#00C8FF" />
            </View>
            <Text style={styles.teamName}>{awayTeam}</Text>
            <Text style={styles.teamSubtext}>AWAY TEAM</Text>
          </View>

          <View style={styles.statusSubline}>
            <Text style={styles.statusLabel}>STATUS</Text>
            <Text style={styles.statusValue}>
              {matchItem?.is_official ? "OFFICIAL" : "VERIFIED OCR LOG"}
            </Text>
          </View>
        </View>

        {/* Player Stats Table */}
        <Text style={styles.sectionTitle}>Player Stats</Text>
        <View style={styles.tableCard}>
          {(() => {
            const sc = String(matchItem?.sport_category || "").toUpperCase();
            const isVolley = sc.includes("VOLLEY");

            return (
              <View style={styles.tableHeaderRow}>
                <Text style={styles.colNameHeader}>NAME</Text>
                <Text style={styles.colStatHeader} numberOfLines={1}>{isVolley ? "KILLS" : "PTS"}</Text>
                <Text style={styles.colStatHeader} numberOfLines={1}>{isVolley ? "BLOCKS" : "AST"}</Text>
                <Text style={styles.colStatHeader} numberOfLines={1}>{isVolley ? "ACES" : "REB"}</Text>
              </View>
            );
          })()}

          {loading ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}>
              <ActivityIndicator color="#00C8FF" size="small" />
              <Text style={{ color: "#64748B", fontSize: 12, marginTop: 8 }}>
                Loading player boxscore...
              </Text>
            </View>
          ) : playerStats.length === 0 ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}>
              <Text style={{ color: "#64748B", fontSize: 13, fontWeight: "600" }}>
                No individual player stats recorded.
              </Text>
            </View>
          ) : (
            playerStats.map((player, idx) => {
              const playerName = player.name || player.player_name || `Athlete #${idx + 1}`;
              const playerTeam = player.team || player.team_name || "";
              const sc = String(matchItem?.sport_category || "").toUpperCase();
              const isVolley = sc.includes("VOLLEY");

              const stat1 = isVolley
                ? (player.kills ?? player.spike_kills ?? player.pts ?? 0)
                : (player.pts ?? player.points ?? 0);
              const stat2 = isVolley
                ? (player.blocks ?? player.block_points ?? player.ast ?? 0)
                : (player.ast ?? player.assists ?? 0);
              const stat3 = isVolley
                ? (player.aces ?? player.service_aces ?? player.reb ?? 0)
                : (player.reb ?? player.rebounds ?? 0);

              return (
                <View key={`${playerName}_${idx}`} style={styles.tableRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nameText}>{playerName}</Text>
                    {playerTeam ? (
                      <Text style={{ fontSize: 10, color: "#64748B", fontWeight: "700" }}>
                        {playerTeam}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.statValueText}>{stat1}</Text>
                  <Text style={styles.statValueText}>{stat2}</Text>
                  <Text style={styles.statValueText}>{stat3}</Text>
                </View>
              );
            })
          )}
        </View>

        {/* Coach Notes Box */}
        <View style={styles.coachNotesCard}>
          <Text style={styles.coachNotesTitle}>COACH NOTES</Text>

          {coachNotes.map((note, index) => (
            <View key={index} style={styles.noteRow}>
              <Text style={styles.noteIndex}>{String(index + 1).padStart(2, "0")}</Text>
              <Text style={styles.noteContentText}>{note}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

export default BasketballMatchResult;

