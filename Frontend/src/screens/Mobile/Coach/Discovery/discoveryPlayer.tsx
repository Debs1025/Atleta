import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery } from './DiscoveryContext';
import { styles } from './styles/discoveryMain';
import { AthleteDiscoveryItem } from './discoveryTypes';
import { RankingPage } from './ranking';
import { RecruitsPage } from './recruits';
import { SkeletonDiscoveryCards } from '../Components/AtletaLoadingIndicator';
import { AtletaAvatar } from '../../../../components/AtletaAvatar';

import { extractVerticalLeapInches } from './playerBadgeEngine';
import { getCleanBiometrics } from './biometricsFormatter';
import { calculatePlayerRating } from '../Performance/performanceUtils';

export const DiscoveryPlayer: React.FC<{
  mode: 'feed' | 'rankings' | 'recruits';
  onCloseSubView: () => void;
}> = ({ mode, onCloseSubView }) => {
  const insets = useSafeAreaInsets();
  const {
    filteredAthletes,
    setSelectedAthlete,
    isLoading,
    scoutingProposals,
  } = useDiscovery();

  const scoutList = React.useMemo(() => {
    const list = new Set<string>();
    (scoutingProposals || []).forEach((p) => {
      const raw = String(p.athlete_id || (p as any).id || '').trim();
      if (raw) {
        list.add(raw);
        list.add(raw.replace(/^ath_/, ''));
        list.add(`ath_${raw.replace(/^ath_/, '')}`);
      }
    });
    return list;
  }, [scoutingProposals]);

  const handleOpenAthlete = (athlete: AthleteDiscoveryItem) => {
    setSelectedAthlete(athlete);
  };

  if (mode === 'rankings') {
    return (
      <RankingPage
        onBack={onCloseSubView}
        onSelectAthlete={(athlete) => {
          setSelectedAthlete(athlete);
        }}
      />
    );
  }

  if (mode === 'recruits') {
    return <RecruitsPage onBack={onCloseSubView} />;
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ gap: 12 }}>
        {isLoading && (!filteredAthletes || filteredAthletes.length === 0) ? (
          <SkeletonDiscoveryCards count={3} />
        ) : filteredAthletes && filteredAthletes.length > 0 ? (
          filteredAthletes.map((athlete) => {
            const athleteName = athlete.full_name || 'Athlete';
            const hasValidTeam = Boolean(
              (athlete.team_name &&
                athlete.team_name.trim() !== '' &&
                athlete.team_name.trim().toLowerCase() !== 'unassigned' &&
                athlete.team_name.trim().toLowerCase() !== 'none') ||
              (athlete.team_id &&
                String(athlete.team_id).trim() !== '' &&
                String(athlete.team_id).trim().toLowerCase() !== 'none') ||
              (athlete.has_coach && athlete.coach_name)
            );
            const currentTeam = athlete.team_name &&
              athlete.team_name.trim().toLowerCase() !== 'unassigned' &&
              athlete.team_name.trim().toLowerCase() !== 'none'
                ? athlete.team_name
                : (athlete.has_coach && athlete.coach_name ? `Coach ${athlete.coach_name}'s Team` : null);

            const athleteRawId = athlete.athlete_id || (athlete as any).user_id || '';
            const athleteNormId = athleteRawId.replace(/^ath_/, '');
            const isScouted = Boolean(
              scoutList.has(athleteRawId) ||
              scoutList.has(athleteNormId) ||
              athlete.is_scouted
            );
            const isAccepted = athlete.scout_status === 'ACCEPTED';
            const statusLabel = isAccepted
              ? 'Accepted'
              : isScouted
                ? 'Scouted'
                : (athlete.recruitment_status && athlete.recruitment_status.toLowerCase() !== 'unassigned'
                    ? athlete.recruitment_status
                    : 'Available');

            const verticalIn = extractVerticalLeapInches(athlete);
            const avatarUri = athlete.avatar_url || (athlete as any).profile_image || (athlete as any).profile_picture || (athlete as any).photo_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(athleteName || 'Athlete')}&background=0284C7&color=FFFFFF&size=160&bold=true`;

            return (
              <TouchableOpacity
                key={athlete.athlete_id}
                style={styles.athleteCard}
                onPress={() => handleOpenAthlete(athlete)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`View ${athleteName}'s profile`}
              >
                <View pointerEvents="none" style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10 }}>
                  <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, paddingRight: 8 }}>
                    <AtletaAvatar
                      url={avatarUri}
                      name={athleteName}
                      size={38}
                    />
                    <View pointerEvents="box-none" style={{ flex: 1 }}>
                      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>{athleteName}</Text>
                      </View>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        {currentTeam ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                            <Ionicons name="shield-checkmark" size={12} color="#38BDF8" />
                            <Text style={{ color: '#38BDF8', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                              {currentTeam}
                            </Text>
                          </View>
                        ) : (
                          <Text style={{ color: '#94A3B8', fontSize: 12 }} numberOfLines={1}>
                            {athlete.province || 'Camarines Sur'}, Bicol
                          </Text>
                        )}
                      </View>
                    </View>
                  </View>

                  <View pointerEvents="none" style={{ alignItems: 'flex-end', gap: 6 }}>
                    {(() => {
                      const cardRating = athlete.rating_score && athlete.rating_score > 0
                        ? athlete.rating_score
                        : calculatePlayerRating(athlete);
                      if (cardRating > 0) {
                        return (
                          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
                            <Text style={{ color: '#00D2FF', fontSize: 16, fontWeight: '900', letterSpacing: 0.5 }}>
                              {cardRating}
                            </Text>
                            <Text style={{ color: '#38BDF8', fontSize: 10, fontWeight: '800' }}>
                              OVR
                            </Text>
                          </View>
                        );
                      }
                      return (
                        <Text style={{ color: '#64748B', fontSize: 11, fontWeight: '700' }}>
                          UNRATED
                        </Text>
                      );
                    })()}
                    <View
                      style={[
                        styles.tagChip,
                        isAccepted
                          ? { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: '#10B981' }
                          : isScouted
                            ? { backgroundColor: 'rgba(0, 200, 255, 0.15)', borderColor: '#00C8FF' }
                            : { backgroundColor: 'rgba(148, 163, 184, 0.12)', borderColor: 'rgba(148, 163, 184, 0.3)' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.tagChipText,
                          isAccepted
                            ? { color: '#10B981' }
                            : isScouted
                              ? { color: '#00C8FF' }
                              : { color: '#94A3B8' },
                        ]}
                      >
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                </View>

                <View pointerEvents="none" style={styles.statsTrioRow}>
                  {(() => {
                    const ath = athlete as any;
                    const sc = String(ath.sport_category || ath.sport_type || ath.sport || '').toUpperCase().trim();
                    if (sc.includes('BASKETBALL')) {
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>PPG</Text><Text style={styles.statValue}>{ath.stats?.ppg ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>RPG</Text><Text style={styles.statValue}>{ath.stats?.rpg ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>AST</Text><Text style={styles.statValue}>{ath.stats?.ast ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>FG%</Text><Text style={styles.statValue}>{ath.stats?.fg_pct ?? 0}%</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>PER</Text><Text style={styles.statValue}>{ath.calculated_per ?? 0}</Text></View>
                        </>
                      );
                    } else if (sc.includes('SWIM')) {
                      const swim50 = ath.stats?.times_50m_free || ath.stats?.pb_50m_free || ath.averages?.pb_50m_free || 'N/A';
                      const swim100 = ath.stats?.times_100m || ath.stats?.pb_100m_free || ath.averages?.pb_100m_free || 'N/A';
                      const swim200 = ath.stats?.times_200m || ath.stats?.pb_200m_free || ath.averages?.pb_200m_free || 'N/A';
                      const swimMeets = ath.stats?.games_played ?? ath.averages?.games_played ?? 0;
                      const swimIndexVal = ath.averages?.swim_index_score
                        ? String(ath.averages.swim_index_score)
                        : (ath.efficiency_pct > 0 ? `${ath.efficiency_pct}%` : (swimMeets > 0 ? String(swimMeets) : 'N/A'));
                      const swimIndexLabel = (ath.averages?.swim_index_score || ath.efficiency_pct > 0) ? 'INDEX' : 'MEETS';
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>50M FREE</Text><Text style={styles.statValue}>{swim50}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>100M</Text><Text style={styles.statValue}>{swim100}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>200M</Text><Text style={styles.statValue}>{swim200}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>{swimIndexLabel}</Text><Text style={styles.statValue}>{swimIndexVal}</Text></View>
                        </>
                      );
                    } else if (sc.includes('TRACK') || sc.includes('FIELD')) {
                      const tr100 = ath.stats?.times_100m || ath.stats?.pb_100m || ath.averages?.pb_100m || 'N/A';
                      const tr200 = ath.stats?.times_200m || ath.stats?.pb_200m || ath.averages?.pb_200m || 'N/A';
                      const tr400 = ath.stats?.times_400m || ath.stats?.pb_400m || ath.averages?.pb_400m || 'N/A';
                      const trMeets = ath.stats?.games_played ?? ath.averages?.games_played ?? 0;
                      const hasWinPct = ath.averages?.win_rate_pct !== undefined || ath.stats?.win_rate_pct !== undefined || ath.efficiency_pct > 0;
                      const trRightLabel = hasWinPct ? 'WIN %' : 'MEETS';
                      const trRightVal = ath.averages?.win_rate_pct !== undefined
                        ? `${ath.averages.win_rate_pct}%`
                        : (ath.stats?.win_rate_pct !== undefined
                            ? `${ath.stats.win_rate_pct}%`
                            : (ath.efficiency_pct > 0 ? `${ath.efficiency_pct}%` : String(trMeets)));
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>100M</Text><Text style={styles.statValue}>{tr100}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>200M</Text><Text style={styles.statValue}>{tr200}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>400M</Text><Text style={styles.statValue}>{tr400}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>{trRightLabel}</Text><Text style={styles.statValue}>{trRightVal}</Text></View>
                        </>
                      );
                    } else if (sc.includes('VOLLEY')) {
                      const vKills = ath.stats?.kills ?? ath.stats?.spike_kills ?? ath.averages?.kills ?? ath.averages?.spike_kills ?? ath.stats?.ppg ?? 0;
                      const vBlocks = ath.stats?.blocks ?? ath.stats?.block_points ?? ath.averages?.blocks ?? ath.averages?.block_points ?? ath.averages?.bpg ?? 0;
                      const vAces = ath.stats?.aces ?? ath.stats?.service_aces ?? ath.averages?.aces ?? ath.averages?.service_aces ?? ath.stats?.ast ?? 0;
                      const vDigs = ath.stats?.digs ?? ath.averages?.digs ?? ath.stats?.rpg ?? 0;
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>KILLS</Text><Text style={styles.statValue}>{vKills}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>BLOCKS</Text><Text style={styles.statValue}>{vBlocks}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>ACES</Text><Text style={styles.statValue}>{vAces}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>DIGS</Text><Text style={styles.statValue}>{vDigs}</Text></View>
                        </>
                      );
                    } else if (sc.includes('PICKLE')) {
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>POINTS</Text><Text style={styles.statValue}>{ath.stats?.points_scored ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>ACES</Text><Text style={styles.statValue}>{ath.stats?.aces ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>DINKS</Text><Text style={styles.statValue}>{ath.stats?.dinks ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>EFF</Text><Text style={styles.statValue}>{ath.efficiency_pct ?? 0}%</Text></View>
                        </>
                      );
                    } else {
                      return (
                        <>
                          <View style={styles.statCol}><Text style={styles.statLabel}>GP</Text><Text style={styles.statValue}>{ath.stats?.games_played ?? ath.averages?.games_played ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>WINS</Text><Text style={styles.statValue}>{ath.stats?.wins ?? ath.averages?.wins ?? 0}</Text></View>
                          <View style={styles.statCol}><Text style={styles.statLabel}>EFF</Text><Text style={styles.statValue}>{ath.efficiency_pct ?? 0}%</Text></View>
                        </>
                      );
                    }
                  })()}
                </View>
              </TouchableOpacity>
            );
          })
        ) : (
          <View style={styles.emptyStateContainer}>
            <Ionicons name="search-outline" size={32} color="#64748B" />
            <Text style={styles.emptyStateText}>No players found matching query</Text>
          </View>
        )}
      </View>
    </View>
  );
};

export default DiscoveryPlayer;
