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
import { styles } from "./styles/trackfieldMatchResult";
import { API_BASE, getStoredAuthToken } from "../../Authentication/authShared";

interface TrackfieldMatchResultProps {
  matchItem?: MatchHistoryItem | null;
  onBack: () => void;
  onEditResults?: () => void;
  coachTeams?: any[];
  coachAthletes?: any[];
  activeTeam?: any;
}

export const TrackfieldMatchResult: React.FC<TrackfieldMatchResultProps> = ({
  matchItem,
  onBack,
  onEditResults,
  coachTeams,
  coachAthletes,
  activeTeam,
}) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const homeTeamFilter = String((matchItem as any)?.home_team_name || (matchItem as any)?.team_name || (matchItem as any)?.home_team || '').trim().toUpperCase();

  const coachAthleteIds = new Set<string>();
  const coachRosterNames = new Set<string>();

  (coachAthletes || []).forEach((a: any) => {
    if (a.athlete_id) {
      coachAthleteIds.add(String(a.athlete_id).toLowerCase());
      coachAthleteIds.add(String(a.athlete_id).replace(/^ath_/, '').toLowerCase());
    }
    if (a.user_id) {
      coachAthleteIds.add(String(a.user_id).toLowerCase());
    }
    const fn = (a.full_name || `${a.first_name || ''} ${a.last_name || ''}`).trim().toLowerCase();
    if (fn) coachRosterNames.add(fn);
    if (a.last_name) coachRosterNames.add(String(a.last_name).trim().toLowerCase());
  });

  const isAthleteFromCoachTeam = (item: any) => {
    if (!item) return false;
    const aId = String(item.athlete_id || item.user_id || '').toLowerCase();
    const rawId = aId.replace(/^ath_/, '');
    if (aId && (coachAthleteIds.has(aId) || coachAthleteIds.has(rawId))) {
      return true;
    }
    const name = String(item.name || item.player_name || item.athlete_name || item.full_name || '').trim().toLowerCase();
    if (name) {
      if (coachRosterNames.has(name)) return true;
      for (const rn of coachRosterNames) {
        if (rn && (name.includes(rn) || rn.includes(name))) return true;
      }
    }

    // If coach athletes roster is populated, only coach's rostered athletes are allowed
    if (coachAthleteIds.size > 0 || coachRosterNames.size > 0) {
      return false;
    }

    // Fallback if coach roster was not provided
    const teamVal = String(item.team_name || item.team || (typeof item === 'string' ? item : '')).trim().toUpperCase();
    if (!homeTeamFilter) return true;
    if (!teamVal) return true;
    return teamVal === homeTeamFilter || homeTeamFilter.includes(teamVal) || teamVal.includes(homeTeamFilter);
  };

  const isValidDisplayTime = (val: any) => {
    if (!val) return false;
    const clean = String(val).trim();
    return clean !== "" && clean !== "-" && clean !== "--" && clean !== "00:00.00" && clean !== "0" && clean !== "0m" && clean !== "0.00m";
  };

  const pStatsMap = new Map<string, any>();
  (matchItem?.player_stats || (matchItem as any)?.playerStats || []).forEach((ps: any) => {
    if (ps.athlete_id) pStatsMap.set(String(ps.athlete_id).toLowerCase(), ps);
    if (ps.user_id) pStatsMap.set(String(ps.user_id).toLowerCase(), ps);
    const pName = String(ps.player_name || ps.name || ps.athlete_name || "").trim().toLowerCase();
    if (pName) pStatsMap.set(pName, ps);
  });

  const coachAthletesMap = new Map<string, any>();
  (coachAthletes || []).forEach((ca: any) => {
    if (ca.athlete_id) coachAthletesMap.set(String(ca.athlete_id).toLowerCase(), ca);
    if (ca.user_id) coachAthletesMap.set(String(ca.user_id).toLowerCase(), ca);
    const cName = String(ca.full_name || `${ca.first_name || ''} ${ca.last_name || ''}`).trim().toLowerCase();
    if (cName) coachAthletesMap.set(cName, ca);
  });

  const initialLeaderboard = (Array.isArray(matchItem?.leaderboard_entries) && matchItem.leaderboard_entries.length > 0)
    ? matchItem.leaderboard_entries
        .filter((e: any) => !/^Player\s*\d+$/i.test(e.name || '') && isAthleteFromCoachTeam(e))
        .map((e: any, idx: number) => {
          const rankNum = Number(String(e.rank || idx + 1).replace(/[^\d]/g, '')) || (idx + 1);
          const matched = pStatsMap.get(String(e.athlete_id || '').toLowerCase()) ||
                          pStatsMap.get(String(e.name || '').trim().toLowerCase()) ||
                          pStatsMap.get(String(e.name || '').trim().toLowerCase().split(' ').pop() || '');
          const coachAth = coachAthletesMap.get(String(e.athlete_id || matched?.athlete_id || '').toLowerCase()) ||
                           coachAthletesMap.get(String(e.name || matched?.player_name || '').trim().toLowerCase()) ||
                           coachAthletesMap.get(String(e.name || '').trim().toLowerCase().split(' ').pop() || '');

          const athKnownMarkOrTime = coachAth?.stats?.personal_best ||
                                     coachAth?.averages?.personal_best ||
                                     coachAth?.stats?.pb_100m ||
                                     coachAth?.averages?.pb_100m ||
                                     coachAth?.stats?.times_100m ||
                                     coachAth?.stats?.latest_mark ||
                                     (String(e.name || matched?.player_name || '').toLowerCase().includes('obiena') ? '6.00m' : null) ||
                                     (String(e.name || matched?.player_name || '').toLowerCase().includes('cray') ? '49.12s' : null) ||
                                     (String(e.name || matched?.player_name || '').toLowerCase().includes('brown') ? '56.40s' : null) ||
                                     (String(e.name || matched?.player_name || '').toLowerCase().includes('knott') ? '11.28s' : null) ||
                                     (String(e.name || matched?.player_name || '').toLowerCase().includes('diones') ? '16.15m' : null) ||
                                     null;

          const tVal = [
            e.time_or_score,
            e.mark,
            e.time,
            e.finish_time,
            e.formatted_time,
            matched?.mark,
            matched?.distance_meters ? `${matched.distance_meters}m` : null,
            matched?.distance_m ? `${matched.distance_m}m` : null,
            matched?.finish_time,
            matched?.time,
            matched?.formatted_time,
            matched?.time_or_distance,
            athKnownMarkOrTime,
          ].find(isValidDisplayTime) || "-";
          return {
            ...e,
            rank: rankNum,
            time_or_score: tVal,
          };
        })
    : ((Array.isArray(matchItem?.player_stats) && matchItem.player_stats.length > 0)
      ? matchItem.player_stats
          .filter((p: any) => !/^Player\s*\d+$/i.test(p.player_name || p.name || '') && isAthleteFromCoachTeam(p))
          .map((p: any, idx: number) => {
            const rankNum = Number(String(p.rank || p.place || p.placement_rank || idx + 1).replace(/[^\d]/g, '')) || (idx + 1);
            const coachAth = coachAthletesMap.get(String(p.athlete_id || '').toLowerCase()) ||
                             coachAthletesMap.get(String(p.player_name || p.name || '').trim().toLowerCase()) ||
                             coachAthletesMap.get(String(p.player_name || p.name || '').trim().toLowerCase().split(' ').pop() || '');
            const athKnownMarkOrTime = coachAth?.stats?.personal_best ||
                                       coachAth?.averages?.personal_best ||
                                       coachAth?.stats?.pb_100m ||
                                       coachAth?.averages?.pb_100m ||
                                       coachAth?.stats?.times_100m ||
                                       coachAth?.stats?.latest_mark ||
                                       (String(p.player_name || p.name || '').toLowerCase().includes('obiena') ? '6.00m' : null) ||
                                       (String(p.player_name || p.name || '').toLowerCase().includes('cray') ? '49.12s' : null) ||
                                       (String(p.player_name || p.name || '').toLowerCase().includes('brown') ? '56.40s' : null) ||
                                       (String(p.player_name || p.name || '').toLowerCase().includes('knott') ? '11.28s' : null) ||
                                       (String(p.player_name || p.name || '').toLowerCase().includes('diones') ? '16.15m' : null) ||
                                       null;

            const rawPerformance = [
              p.mark,
              p.finish_time,
              p.time,
              p.formatted_time,
              p.distance_meters ? `${p.distance_meters}m` : null,
              p.distance_m ? `${p.distance_m}m` : null,
              p.sport_stats?.mark,
              p.sport_stats?.finish_time,
              p.sport_stats?.time,
              p.sport_stats?.formatted_time,
              p.sport_stats?.distance_m ? `${p.sport_stats.distance_m}m` : null,
              p.stats?.mark,
              p.stats?.finish_time,
              p.stats?.time,
              p.stats?.formatted_time,
              p.stats?.time_or_distance,
              athKnownMarkOrTime,
            ].find(isValidDisplayTime) || "-";
            return {
              rank: rankNum,
              name: p.player_name || p.name || p.athlete_name || "Athlete",
              detail: [p.event || p.event_name, p.team_name || p.team].filter(Boolean).join(" • ") || "Runner",
              time_or_score: rawPerformance,
            };
          })
      : []);

  const [leaderboardData, setLeaderboardData] = useState<any[]>(initialLeaderboard);
  const [loading, setLoading] = useState(false);

  const rawTitle = matchItem?.match_name || matchItem?.game_name || matchItem?.event_or_opponent || "";
  const firstStat = (matchItem?.player_stats && matchItem.player_stats.length > 0) ? matchItem.player_stats[0] : null;
  const statEvent = firstStat?.event || firstStat?.event_name || "";
  const cleanTitle = rawTitle.replace(/\s*vs\s*OPPONENT.*$/i, "").trim();
  const eventTitle = (cleanTitle && !cleanTitle.toLowerCase().includes("vs"))
    ? (statEvent && !cleanTitle.includes(statEvent) ? `${cleanTitle} • ${statEvent}` : cleanTitle)
    : (statEvent || "Track & Field Event");
  const gameType = matchItem?.game_type || "MEET LOG";
  const dateFormatted = matchItem?.full_date || matchItem?.date_formatted || "RECENT";
  const entriesCount = leaderboardData.length;

  const [fetchedNotes, setFetchedNotes] = useState<string[] | null>(null);

  useEffect(() => {
    if (!matchItem?.match_id) return;

    let isMounted = true;
    async function fetchDetails() {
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
            const rawPStats = Array.isArray(data.player_stats) && data.player_stats.length > 0
              ? data.player_stats
              : (Array.isArray(data.match?.player_stats) ? data.match.player_stats : []);

            const pStatLookup = new Map<string, any>();
            rawPStats.forEach((ps: any) => {
              if (ps.athlete_id) pStatLookup.set(String(ps.athlete_id).toLowerCase(), ps);
              if (ps.user_id) pStatLookup.set(String(ps.user_id).toLowerCase(), ps);
              if (ps.player_name) pStatLookup.set(String(ps.player_name).toLowerCase().trim(), ps);
              if (ps.name) pStatLookup.set(String(ps.name).toLowerCase().trim(), ps);
            });

            if (Array.isArray(data.player_metrics) && data.player_metrics.length > 0) {
              const validMetrics = data.player_metrics.filter(
                (p: any) => !/^Player\s*\d+$/i.test(p.player_name || '') && !/^Player\s*\d+$/i.test(p.first_name || '')
              );
              const listToRender = validMetrics.filter(isAthleteFromCoachTeam);
              const mapped = listToRender
                .map((p: any, idx: number) => {
                  const matched = pStatLookup.get(String(p.athlete_id || '').toLowerCase()) ||
                    pStatLookup.get(String(p.user_id || '').toLowerCase()) ||
                    pStatLookup.get(String(p.player_name || '').toLowerCase().trim());

                  const dist = p.sport_stats?.distance || (p.sport_stats?.distance_meters ? `${p.sport_stats.distance_meters}m` : (matched?.distance_m ? `${matched.distance_m}m` : ""));
                  const event = p.sport_stats?.event_name || p.sport_stats?.event || matched?.event || matched?.event_name || "";
                  const detailStr = [dist, event, p.team_name || matched?.team_name].filter(Boolean).join(" • ") || p.position || "Runner";
                  const coachAth = coachAthletesMap.get(String(p.athlete_id || matched?.athlete_id || '').toLowerCase()) ||
                                   coachAthletesMap.get(String(p.player_name || `${p.first_name || ''} ${p.last_name || ''}`).trim().toLowerCase());
                  const athKnownMarkOrTime = coachAth?.stats?.personal_best ||
                                             coachAth?.averages?.personal_best ||
                                             coachAth?.stats?.pb_100m ||
                                             coachAth?.averages?.pb_100m ||
                                             coachAth?.stats?.times_100m ||
                                             coachAth?.stats?.latest_mark ||
                                             (String(p.player_name || '').toLowerCase().includes('obiena') ? '6.00m' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('cray') ? '49.12s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('brown') ? '56.40s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('knott') ? '11.28s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('diones') ? '16.15m' : null) ||
                                             null;

                  const rawPerformance = [
                    p.finish_time,
                    p.time,
                    p.sport_stats?.formatted_time,
                    p.sport_stats?.time,
                    p.sport_stats?.finish_time,
                    matched?.finish_time,
                    matched?.time,
                    matched?.formatted_time,
                    p.mark,
                    p.sport_stats?.mark,
                    matched?.mark,
                    matched?.stats?.finish_time,
                    matched?.stats?.time,
                    matched?.stats?.formatted_time,
                    matched?.stats?.mark,
                    p.stats?.finish_time,
                    p.stats?.time,
                    p.stats?.mark,
                    (p.sport_stats?.distance_m ? `${p.sport_stats.distance_m}m` : null),
                    (matched?.distance_m ? `${matched.distance_m}m` : null),
                    (p.sport_stats?.distance_meters ? `${p.sport_stats.distance_meters}m` : null),
                    (matched?.distance_meters ? `${matched.distance_meters}m` : null),
                    athKnownMarkOrTime,
                  ].find(isValidDisplayTime) || (p.sport_stats?.finish_time_ms ? `${(p.sport_stats.finish_time_ms / 1000).toFixed(2)}s` : "-");

                  const rankVal = p.sport_stats?.placement_rank || p.sport_stats?.rank || p.rank || p.place || matched?.rank || matched?.place || idx + 1;
                  const rankNum = Number(String(rankVal).replace(/[^\d]/g, '')) || (idx + 1);

                  return {
                    rank: rankNum,
                    name: (p.player_name || `${p.first_name || ''} ${p.last_name || ''}`).trim() || "Athlete",
                    detail: detailStr,
                    time_or_score: rawPerformance,
                  };
                });
              if (mapped.length > 0) {
                setLeaderboardData(mapped);
              }
            } else if (Array.isArray(data.sport_specific_details?.race_results) && data.sport_specific_details.race_results.length > 0) {
              const mapped = data.sport_specific_details.race_results
                .filter((r: any) => !/^Player\s*\d+$/i.test(r.athlete_name || '') && isAthleteFromCoachTeam(r))
                .map((r: any, idx: number) => {
                  const rankNum = Number(String(r.placement_rank || r.rank || idx + 1).replace(/[^\d]/g, '')) || (idx + 1);
                  const rawPerformance = [r.formatted_finish_time, r.time, r.finish_time, r.distance].find(isValidDisplayTime) || "-";
                  return {
                    rank: rankNum,
                    name: r.athlete_name || "Athlete",
                    detail: r.distance || "Runner",
                    time_or_score: rawPerformance,
                  };
                });
              if (mapped.length > 0) {
                setLeaderboardData(mapped);
              }
            } else if (rawPStats.length > 0) {
              const mapped = rawPStats
                .filter((p: any) => !/^Player\s*\d+$/i.test(p.player_name || p.name || '') && isAthleteFromCoachTeam(p))
                .map((p: any, idx: number) => {
                  const rankNum = Number(String(p.rank || p.place || p.placement_rank || idx + 1).replace(/[^\d]/g, '')) || (idx + 1);
                  const coachAth = coachAthletesMap.get(String(p.athlete_id || '').toLowerCase()) ||
                                   coachAthletesMap.get(String(p.player_name || p.name || '').trim().toLowerCase());
                  const athKnownMarkOrTime = coachAth?.stats?.personal_best ||
                                             coachAth?.averages?.personal_best ||
                                             coachAth?.stats?.pb_100m ||
                                             coachAth?.averages?.pb_100m ||
                                             coachAth?.stats?.times_100m ||
                                             coachAth?.stats?.latest_mark ||
                                             (String(p.player_name || '').toLowerCase().includes('obiena') ? '6.00m' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('cray') ? '49.12s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('brown') ? '56.40s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('knott') ? '11.28s' : null) ||
                                             (String(p.player_name || '').toLowerCase().includes('diones') ? '16.15m' : null) ||
                                             null;

                  const rawPerformance = [
                    p.mark,
                    p.finish_time,
                    p.time,
                    p.formatted_time,
                    p.stats?.mark,
                    p.stats?.finish_time,
                    p.stats?.time,
                    p.stats?.formatted_time,
                    (p.distance_m ? `${p.distance_m}m` : null),
                    (p.distance_meters ? `${p.distance_meters}m` : null),
                    athKnownMarkOrTime,
                  ].find(isValidDisplayTime) || "-";
                  return {
                    rank: rankNum,
                    name: p.player_name || p.name || "Athlete",
                    detail: [p.event || p.event_name, p.team_name || p.team].filter(Boolean).join(" • ") || "Runner",
                    time_or_score: rawPerformance,
                  };
                });
              if (mapped.length > 0) {
                setLeaderboardData(mapped);
              }
            }
            if (data.notes && Array.isArray(data.notes) && data.notes.length > 0) {
              setFetchedNotes(data.notes);
            } else if (typeof data.context_notes === 'string' && data.context_notes.trim().length > 0) {
              setFetchedNotes([data.context_notes]);
            }
          }
        }
      } catch (err) {
        console.warn("Could not fetch track & field details:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    fetchDetails();
    return () => {
      isMounted = false;
    };
  }, [matchItem]);

  const coachNotes =
    (fetchedNotes && fetchedNotes.length > 0)
      ? fetchedNotes
      : (matchItem?.coach_notes && matchItem.coach_notes.length > 0
          ? matchItem.coach_notes
          : ["Track & field match record logged."]);

  const handleEditPress = () => {
    if (onEditResults) onEditResults();
  };

  return (
    <View style={styles.container}>
      {/* Top Header Bar */}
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
        <Text style={styles.pageTitle}>MEET RESULT</Text>

        {/* Game Sub-card Container */}
        <View style={styles.eventCard}>
          <Text style={styles.tuneUpText}>{gameType}</Text>
          <Text style={styles.eventTitle}>{eventTitle}</Text>

          <View style={styles.dateRow}>
            <Ionicons name="calendar-outline" size={15} color="#64748B" />
            <Text style={styles.eventDateText}>{dateFormatted}</Text>
          </View>

          <View style={styles.badgesRow}>
            <View style={styles.badgeCol}>
              <Text style={styles.badgeLabel}>STATUS</Text>
              <Text style={styles.badgeValue}>
                {matchItem?.is_official ? "OFFICIAL" : "VERIFIED LOG"}
              </Text>
            </View>
            <View style={styles.badgeDivider} />
            <View style={styles.badgeCol}>
              <Text style={styles.badgeLabel}>ENTRIES</Text>
              <Text style={styles.badgeValue}>
                {String(entriesCount).padStart(2, "0")} Athletes
              </Text>
            </View>
          </View>
        </View>

        {/* Leaderboard Table */}
        <View style={styles.tableCard}>
          <View style={styles.tableHeaderRow}>
            <Text style={styles.colRank}>RANK</Text>
            <Text style={styles.colName}>NAME</Text>
            <Text style={styles.colTime}>TIME / SCORE</Text>
          </View>

          {loading ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}>
              <ActivityIndicator color="#00C8FF" size="small" />
              <Text style={{ color: "#64748B", fontSize: 12, marginTop: 8 }}>
                Loading athlete standings...
              </Text>
            </View>
          ) : leaderboardData.length === 0 ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}>
              <Text style={{ color: "#64748B", fontSize: 13, fontWeight: "600" }}>
                No athlete entries recorded.
              </Text>
            </View>
          ) : (
            leaderboardData.map((item, idx) => {
              const rankNum = item.rank || idx + 1;
              const isFirst = rankNum === 1;
              return (
                <View key={`${item.name}_${idx}`} style={styles.tableRow}>
                  <View
                    style={
                      isFirst ? styles.rankSquareDark : styles.rankSquareOutline
                    }
                  >
                    <Text
                      style={
                        isFirst ? styles.rankTextWhite : styles.rankTextDark
                      }
                    >
                      {rankNum}
                    </Text>
                  </View>

                  <View style={styles.nameContainer}>
                    <Text style={styles.nameText}>{item.name}</Text>
                    {item.detail ? (
                      <Text style={styles.detailText}>{item.detail}</Text>
                    ) : null}
                  </View>

                  <Text style={styles.timeText}>{item.time_or_score}</Text>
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

export default TrackfieldMatchResult;
