import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery } from './DiscoveryContext';
import { styles } from './styles/viewMatch';
import { DiscoveryMatchItem } from './discoveryTypes';
import { requestAuthenticatedJson } from '../../Authentication/authShared';

interface ViewMatchProps {
  onBack: () => void;
  match?: DiscoveryMatchItem;
}

const getSportIcon = (sc: string): keyof typeof Ionicons.glyphMap => {
  if (sc.includes('BASKET')) return 'basketball';
  if (sc.includes('SWIM')) return 'water';
  if (sc.includes('VOLLEY')) return 'tennisball';
  if (sc.includes('TRACK') || sc.includes('FIELD')) return 'walk';
  return 'trophy';
};

// API READY: Dedicated View Match screen ready for live backend API payload
export const ViewMatch: React.FC<ViewMatchProps> = ({ onBack, match }) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const { selectedMatch: contextMatch, setSelectedAthlete, athletes } = useDiscovery();
  const currentMatch = match || contextMatch;

  const [liveRows, setLiveRows] = useState<any[] | null>(null);
  const [liveTitle, setLiveTitle] = useState<string>('');
  const [liveNotes, setLiveNotes] = useState<string>('');
  const [isHydrating, setIsHydrating] = useState(false);

  const sc = String(currentMatch?.sport_category || '').toUpperCase();
  const isBasket = sc.includes('BASKET');
  const isVolley = sc.includes('VOLLEY');
  const isSwim = sc.includes('SWIM');
  const isTrack = sc.includes('TRACK') || sc.includes('FIELD');
  const isTimedSport = isSwim || isTrack;

  useEffect(() => {
    setLiveRows(null);
    setLiveTitle('');
    setLiveNotes('');
    const mId = currentMatch?.match_id;
    if (!mId) return;
    let active = true;
    setIsHydrating(true);
    requestAuthenticatedJson(`/matches/${encodeURIComponent(String(mId))}`, 'GET')
      .then((res: any) => {
        if (!active || !res) return;
        const m = res.match || res;
        if (m.game_name || m.event_name) {
          setLiveTitle(String(m.game_name || m.event_name));
        }
        if (m.notes && typeof m.notes === 'string') {
          setLiveNotes(m.notes);
        }
        const rawMetrics: any[] = Array.isArray(m.player_metrics) && m.player_metrics.length > 0
          ? m.player_metrics
          : Array.isArray(m.player_stats)
            ? m.player_stats
            : [];
        if (rawMetrics.length > 0) {
          const teamFallback = currentMatch?.team1_name || m.home_team_name || 'Team';
          const mapped = rawMetrics.map((pm: any) => {
            const st = pm.stats || pm;
            const rawTime =
              st.final_time ||
              st.time ||
              st.swim_time ||
              st.sprint_time ||
              st.best_time ||
              st.result ||
              st.mark ||
              pm.final_time ||
              pm.time ||
              pm.score_display ||
              '';
            const evtLabel = String(st.event || pm.event || m.event_name || m.game_name || '').trim();
            const evtLow = evtLabel.toLowerCase();
            return {
              player: pm.player_name || pm.athlete_name || pm.name || pm.full_name || 'Athlete',
              role_team: evtLabel ? `${evtLabel} • ${pm.team_name || teamFallback}` : `${pm.position || 'Athlete'} • ${pm.team_name || teamFallback}`,
              event: evtLabel || undefined,
              rank: st.rank ?? pm.rank ?? st.placement ?? pm.placement ?? undefined,
              pts: Number(st.pts ?? st.points ?? pm.pts ?? 0),
              reb: Number(st.reb ?? st.rebounds ?? pm.reb ?? 0),
              ast: Number(st.ast ?? st.assists ?? pm.ast ?? 0),
              fg_pct: Number(st.fg_pct ?? pm.fg_pct ?? 0),
              kills: Number(st.kills ?? st.spike_kills ?? pm.kills ?? 0),
              blocks: Number(st.blocks ?? st.block_points ?? pm.blocks ?? 0),
              aces: Number(st.aces ?? st.service_aces ?? pm.aces ?? 0),
              digs: Number(st.digs ?? pm.digs ?? 0),
              time_50m: st.time_50m || pm.time_50m || (evtLow.includes('50m') && rawTime ? String(rawTime) : undefined),
              time_100m: st.time_100m || pm.time_100m || (evtLow.includes('100m') && rawTime ? String(rawTime) : undefined),
              time_200m: st.time_200m || pm.time_200m || (evtLow.includes('200m') && rawTime ? String(rawTime) : undefined),
              time_400m: st.time_400m || pm.time_400m || (evtLow.includes('400m') && rawTime ? String(rawTime) : undefined),
              final_time: rawTime ? String(rawTime) : undefined,
            };
          });
          setLiveRows(mapped);
        }
      })
      .catch(() => null)
      .finally(() => {
        if (active) setIsHydrating(false);
      });
    return () => {
      active = false;
    };
  }, [currentMatch?.match_id]);

  const handleSelectPlayer = (playerName: string) => {
    const found = athletes.find((a) => (a.full_name || '').toLowerCase() === (playerName || '').toLowerCase());
    if (found) {
      setSelectedAthlete(found);
    } else if (currentMatch) {
      setSelectedAthlete({
        athlete_id: `ath_${Date.now()}`,
        full_name: playerName,
        sport_category: currentMatch.sport_category,
        position_tag: isBasket ? 'FORWARD' : isSwim ? 'FREESTYLE' : isVolley ? 'HITTER' : 'SPRINT',
        province: '-',
        recruitment_status: 'Available',
        calculated_per: 0,
        efficiency_pct: 0,
        biometrics: { height_ft: '-', weight_lbs: '-', wingspan_ft: '-' },
        stats: { ppg: 0, rpg: 0, ast: 0, fg_pct: 0 },
        contact_info: {
          email: '',
          facebook: '',
          phone: '',
        },
      });
    }
  };

  if (!currentMatch) {
    return (
      <View style={styles.container}>
        <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
            <Text style={styles.headerTitle}>MATCH DISCOVERY</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const displayRows: any[] = liveRows && liveRows.length > 0
    ? liveRows
    : (currentMatch.player_stats || []);

  const cleanStatus = String(currentMatch.status || 'OFFICIAL')
    .replace(/^FINAL\s*\(([^)]+)\)$/i, '$1')
    .trim()
    .toUpperCase();

  const homeNum = Number(currentMatch.team1_score || 0);
  const awayNum = Number(currentMatch.team2_score || 0);
  const hasRealTeamScore = !isTimedSport && Boolean(currentMatch.team2_name) && (homeNum > 0 || awayNum > 0);
  const maxTeamScore = Math.max(homeNum, awayNum, 1);

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
        <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.backButton}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          <Text style={styles.headerTitle}>{isTimedSport ? 'MEET DISCOVERY' : 'MATCH DISCOVERY'}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Match / Meet Result Header Section */}
        <Text style={styles.sectionTitle}>
          {isTimedSport ? 'OFFICIAL MEET RESULT' : 'MATCH RESULT'}
        </Text>

        {isTimedSport || !currentMatch.team2_name ? (
          <View style={[styles.matchResultCard, { alignItems: 'flex-start', padding: 18 }]}>
            <Text style={{ color: '#38BDF8', fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginBottom: 6 }}>
              {`${sc || 'MEET'} • ${cleanStatus}`}
            </Text>

            <Text style={{ color: '#FFFFFF', fontSize: 19, fontWeight: '800', lineHeight: 24 }}>
              {liveTitle || currentMatch.headline || currentMatch.team1_name}
            </Text>

            <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 6 }}>
              {currentMatch.time_venue || 'Official Scoresheet'}
            </Text>

            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#1E293B' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#94A3B8', fontSize: 10, fontWeight: '700' }}>TEAM</Text>
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginTop: 2 }} numberOfLines={1}>
                  {currentMatch.team1_name}
                </Text>
              </View>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={{ color: '#94A3B8', fontSize: 10, fontWeight: '700' }}>ENTRIES</Text>
                <Text style={{ color: '#38BDF8', fontSize: 14, fontWeight: '800', marginTop: 2 }}>
                  {displayRows.length} {isSwim ? 'Swimmers' : 'Athletes'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.matchResultCard}>
            {/* Team 1 (Home) */}
            <View style={{ alignItems: 'center', marginBottom: 12 }}>
              <View style={styles.teamIconBox}>
                <Ionicons name={getSportIcon(sc)} size={24} color="#00C8FF" />
              </View>
              <Text style={styles.teamName}>{currentMatch.team1_name}</Text>
              <Text style={styles.teamRoleText}>Home Team</Text>
            </View>

            {/* Score Head to Head */}
            <View style={styles.scoreRow}>
              <Text style={styles.scoreHomeText}>{currentMatch.team1_score}</Text>
              <Text style={styles.vsText}>vs</Text>
              <Text style={styles.scoreAwayText}>{currentMatch.team2_score}</Text>
            </View>

            {/* Team 2 (Away) */}
            <View style={{ alignItems: 'center', marginTop: 12 }}>
              <View style={styles.teamIconBox}>
                <Ionicons name="shield-outline" size={24} color="#94A3B8" />
              </View>
              <Text style={styles.teamName}>{currentMatch.team2_name}</Text>
              <Text style={styles.teamRoleText}>Away Team</Text>
            </View>
          </View>
        )}

        {/* Player Performance Table Section */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: '#94A3B8', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>
              {isTimedSport ? 'OFFICIAL STANDINGS' : 'PLAYER PERFORMANCE'}
            </Text>
            <View style={{ backgroundColor: 'rgba(0,200,255,0.12)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: 'rgba(0,200,255,0.3)' }}>
              <Text style={{ color: '#00C8FF', fontSize: 9, fontWeight: '800' }}>TAP ROW TO SCOUT</Text>
            </View>
          </View>
          {!isTimedSport && (
            <Text style={{ color: '#00C8FF', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 }}>
              SWIPE FOR STATS →
            </Text>
          )}
        </View>

        {isTimedSport ? (
          <View style={styles.tableCard}>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.tableHeaderLabel, { width: 44 }]}>RANK</Text>
              <Text style={[styles.tableHeaderLabel, { flex: 1 }]}>ATHLETE</Text>
              <Text style={[styles.tableHeaderLabel, { width: 96, textAlign: 'right' }]}>TIME / MARK</Text>
            </View>

            {isHydrating && displayRows.every((r) => !r.final_time && !r.time_50m && !r.time_100m) ? (
              <View style={{ padding: 24, alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#38BDF8" />
                <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 8 }}>Loading official times...</Text>
              </View>
            ) : displayRows.length === 0 ? (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <Text style={{ color: '#94A3B8', fontSize: 12 }}>No athlete standings recorded for this meet.</Text>
              </View>
            ) : (
              displayRows.map((r, idx) => {
                const matchedAth = athletes.find(
                  (a) => (a.full_name || '').toLowerCase().trim() === String(r.player || '').toLowerCase().trim()
                );
                const fallbackTime = matchedAth
                  ? (isSwim
                      ? (String(liveTitle || currentMatch.headline || '').toLowerCase().includes('50m')
                          ? matchedAth.stats?.times_50m_free
                          : matchedAth.stats?.times_100m || matchedAth.stats?.times_50m_free)
                      : matchedAth.stats?.times_100m || matchedAth.stats?.times_200m)
                  : undefined;
                const displayTime = r.final_time || r.time_50m || r.time_100m || r.time_200m || r.time_400m || fallbackTime || '-';
                const displayRank = r.rank ?? idx + 1;

                return (
                  <TouchableOpacity
                    key={`${r.player}_${idx}`}
                    style={[
                      styles.tableRow,
                      { borderBottomWidth: idx === displayRows.length - 1 ? 0 : 1 },
                    ]}
                    onPress={() => handleSelectPlayer(r.player)}
                    activeOpacity={0.85}
                  >
                    <View style={{ width: 44 }}>
                      <View style={[styles.playerBadge, displayRank === 1 && { borderColor: '#38BDF8', backgroundColor: 'rgba(56,189,248,0.18)' }]}>
                        <Text style={{ color: '#00C8FF', fontSize: 11, fontWeight: '900' }}>{displayRank}</Text>
                      </View>
                    </View>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={styles.playerName} numberOfLines={1}>{r.player}</Text>
                        <Ionicons name="chevron-forward-circle-outline" size={13} color="#00C8FF" />
                      </View>
                      <Text style={{ color: '#64748B', fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                        {r.role_team || currentMatch.team1_name}
                      </Text>
                    </View>
                    <Text style={[styles.ptsValue, { width: 96, textAlign: 'right', fontSize: 14 }]}>
                      {displayTime}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
            <View style={[styles.tableCard, { minWidth: 460, marginBottom: 0 }]}>
              <View style={styles.tableHeaderRow}>
                <Text style={[styles.tableHeaderLabel, { width: 170 }]}>
                  {isBasket ? 'PLAYER' : 'ATHLETE'}
                </Text>
                {isBasket ? (
                  <>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>PTS</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>REB</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>AST</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>FG%</Text>
                  </>
                ) : isVolley ? (
                  <>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>KILLS</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>BLOCKS</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>ACES</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>DIGS</Text>
                  </>
                ) : (
                  <>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>PTS</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>REB</Text>
                    <Text style={[styles.tableHeaderLabel, { flex: 1, textAlign: 'center' }]}>AST</Text>
                  </>
                )}
              </View>

              {displayRows.map((r, idx) => (
                <TouchableOpacity
                  key={`${r.player}_${idx}`}
                  style={[
                    styles.tableRow,
                    { borderBottomWidth: idx === displayRows.length - 1 ? 0 : 1 },
                  ]}
                  onPress={() => handleSelectPlayer(r.player)}
                  activeOpacity={0.85}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 170 }}>
                    <View style={styles.playerBadge}>
                      <Text style={{ color: '#00C8FF', fontSize: 10, fontWeight: '900' }}>{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={styles.playerName} numberOfLines={1}>{r.player}</Text>
                        <Ionicons name="chevron-forward-circle-outline" size={13} color="#00C8FF" />
                      </View>
                      <Text style={{ color: '#64748B', fontSize: 10, marginTop: 1 }} numberOfLines={1}>
                        {r.role_team || 'Athlete'}
                      </Text>
                    </View>
                  </View>

                  {isBasket ? (
                    <>
                      <Text style={[styles.ptsValue, { flex: 1, textAlign: 'center' }]}>{r.pts ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.reb ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.ast ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.fg_pct ?? 0}%</Text>
                    </>
                  ) : isVolley ? (
                    <>
                      <Text style={[styles.ptsValue, { flex: 1, textAlign: 'center' }]}>{r.kills ?? r.spike_kills ?? r.pts ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.blocks ?? r.block_points ?? r.reb ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.aces ?? r.service_aces ?? r.ast ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.digs ?? 0}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={[styles.ptsValue, { flex: 1, textAlign: 'center' }]}>{r.pts ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.reb ?? 0}</Text>
                      <Text style={[styles.astValue, { flex: 1, textAlign: 'center' }]}>{r.ast ?? 0}</Text>
                    </>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        )}

        {/* Score Comparison (only for scored head-to-head team matches) */}
        {hasRealTeamScore && (
          <View style={styles.dynamicsCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="stats-chart-outline" size={17} color="#00C8FF" />
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '800' }}>Score Comparison</Text>
              </View>
              <Text style={{ color: '#94A3B8', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 }}>
                OFFICIAL FINAL
              </Text>
            </View>

            <View style={{ gap: 10 }}>
              <View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>{currentMatch.team1_name}</Text>
                  <Text style={{ color: '#38BDF8', fontSize: 12, fontWeight: '900' }}>{homeNum}</Text>
                </View>
                <View style={{ height: 7, borderRadius: 999, backgroundColor: '#1E293B', overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${Math.round((homeNum / maxTeamScore) * 100)}%`, backgroundColor: '#00C8FF', borderRadius: 999 }} />
                </View>
              </View>
              <View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ color: '#E2E8F0', fontSize: 12, fontWeight: '700' }}>{currentMatch.team2_name}</Text>
                  <Text style={{ color: '#94A3B8', fontSize: 12, fontWeight: '900' }}>{awayNum}</Text>
                </View>
                <View style={{ height: 7, borderRadius: 999, backgroundColor: '#1E293B', overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${Math.round((awayNum / maxTeamScore) * 100)}%`, backgroundColor: '#64748B', borderRadius: 999 }} />
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Official Match Notes (when present) */}
        {liveNotes ? (
          <View style={[styles.dynamicsCard, { marginTop: 4 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Ionicons name="document-text-outline" size={16} color="#38BDF8" />
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', letterSpacing: 0.6 }}>OFFICIAL NOTES</Text>
            </View>
            <Text style={{ color: '#CBD5E1', fontSize: 12.5, lineHeight: 18 }}>{liveNotes}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
};

export default ViewMatch;
