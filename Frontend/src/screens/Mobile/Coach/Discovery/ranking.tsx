import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery } from './DiscoveryContext';
import { styles } from './styles/ranking';
import { AtletaAvatar } from '../../../../components/AtletaAvatar';
import {
  AthleteDiscoveryItem,
  SportCategoryFilter,
  matchesAthleteFilters,
  SPORT_METRICS,
  RankingSortMetric,
  getDefaultMetricForSport,
  athleteHasSport,
  resolveAthleteForSport,
} from './discoveryTypes';
import { AdvancedFilterModal } from './AdvancedFilterModal';
import { getSportsOfflineFirst } from '../../../../services/firebaseClient';

interface RankingProps {
  onBack: () => void;
  onSelectAthlete?: (athlete: AthleteDiscoveryItem) => void;
  meta?: {
    headline?: string;
    season_info?: string;
    column_label?: string;
  };
}

const DEFAULT_SPORT_TABS: { label: string; value: SportCategoryFilter }[] = [
  { label: 'Basketball', value: 'BASKETBALL' },
  { label: 'Swimming', value: 'SWIMMING' },
  { label: 'Track & Field', value: 'TRACK AND FIELD' },
];

export const RankingPage: React.FC<RankingProps> = ({
  onBack,
  onSelectAthlete,
  meta,
}) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const headlineText = meta?.headline || 'Player Rankings';
  const seasonInfoText = meta?.season_info || 'SEASON 2026 • REGION V';

  const {
    athletes,
    rankingAthletes,
    setSelectedAthlete,
    activeSportFilter,
    setActiveSportFilter,
    advancedFilters,
    setAdvancedFilters,
    resetAdvancedFilters,
    activeFilterCount,
    scoutingProposals,
  } = useDiscovery();

  const scoutList = useMemo(() => {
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

  const sourceAthletes = (rankingAthletes && rankingAthletes.length > 0) ? rankingAthletes : athletes;

  const [selectedSport, setSelectedSport] = useState<SportCategoryFilter>(activeSportFilter || 'BASKETBALL');
  const [sportTabs, setSportTabs] = useState<{ label: string; value: SportCategoryFilter }[]>(DEFAULT_SPORT_TABS);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [showFilterModal, setShowFilterModal] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    let isMounted = true;
    getSportsOfflineFirst()
      .then((sports: any) => {
        if (!isMounted || !Array.isArray(sports) || sports.length === 0) return;
        const seen = new Set<string>();
        const mapped: { label: string; value: SportCategoryFilter }[] = [];
        sports.forEach((s: any) => {
          const raw = String(s.sport_name || s.name || s.id || '').trim();
          if (!raw) return;
          const upper = raw.toUpperCase();
          if (seen.has(upper)) return;
          seen.add(upper);
          const label = upper === 'TRACK AND FIELD' ? 'Track & Field' : (raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
          mapped.push({ label, value: upper as SportCategoryFilter });
        });
        if (mapped.length > 0) {
          setSportTabs(mapped);
        }
      })
      .catch((err: any) => console.warn('Could not fetch dynamic sports for rankings:', err));
    return () => {
      isMounted = false;
    };
  }, []);

  const ITEMS_PER_PAGE = 10;

  const handleSportChange = (sport: SportCategoryFilter) => {
    setSelectedSport(sport);
    setActiveSportFilter(sport);
    setCurrentPage(1);
    const sportDefaultMetric = getDefaultMetricForSport(sport);
    setAdvancedFilters((prev) => ({
      ...prev,
      sortBy: sportDefaultMetric,
    }));
  };

  // Determine active sort/ranking metric directly from user's filter selection (defaulting to PPG or sport default, never PER)
  const effectiveMetric: RankingSortMetric = useMemo(() => {
    const sportDefaultMetric = getDefaultMetricForSport(selectedSport);
    const chosen = advancedFilters.sortBy;

    if (chosen) {
      const sportMetrics = (SPORT_METRICS[selectedSport] || SPORT_METRICS.BASKETBALL).map((m) => m.key);
      if (sportMetrics.includes(chosen)) {
        return chosen;
      }
      return sportDefaultMetric;
    }

    if (advancedFilters.minPpg > 0) return 'PPG';
    if (advancedFilters.minEff > 0) return 'EFF';
    return sportDefaultMetric;
  }, [advancedFilters.sortBy, advancedFilters.minPpg, advancedFilters.minEff, selectedSport]);

  // Helper to parse time string into seconds for sorting (lower time is better for races)
  const parseTimeToSeconds = (timeStr?: string): number => {
    if (!timeStr) return 999999;
    const clean = timeStr.replace(/[^\d:.]/g, '');
    if (clean.includes(':')) {
      const parts = clean.split(':');
      return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
    }
    const val = parseFloat(clean);
    return isNaN(val) ? 999999 : val;
  };

  const normSport = (s: string) => (s || '').toUpperCase().replace(/&/g, 'AND').replace(/\s+/g, '').trim();

  // Dynamic ranking and filtering logic across ALL athletes (supports multi-sport athletes)
  const allRankedAthletes = useMemo(() => {
    return sourceAthletes
      .filter((a) => athleteHasSport(a, selectedSport))
      .map((a) => resolveAthleteForSport(a, selectedSport))
      .filter((a) => matchesAthleteFilters(a, advancedFilters, localSearch))
      .sort((a, b) => {
        if (effectiveMetric === 'PPG') {
          const diff = Number(b.stats?.ppg || 0) - Number(a.stats?.ppg || 0);
          if (diff !== 0) return diff;
          return Number(b.efficiency_pct || 0) - Number(a.efficiency_pct || 0);
        }
        if (effectiveMetric === 'RPG') {
          const diff = Number(b.stats?.rpg || 0) - Number(a.stats?.rpg || 0);
          if (diff !== 0) return diff;
          return Number(b.stats?.ppg || 0) - Number(a.stats?.ppg || 0);
        }
        if (effectiveMetric === 'AST') {
          const diff = Number(b.stats?.ast || 0) - Number(a.stats?.ast || 0);
          if (diff !== 0) return diff;
          return Number(b.stats?.ppg || 0) - Number(a.stats?.ppg || 0);
        }
        if (effectiveMetric === 'EFF') {
          const diff = Number(b.efficiency_pct || 0) - Number(a.efficiency_pct || 0);
          if (diff !== 0) return diff;
          return Number(b.stats?.ppg || 0) - Number(a.stats?.ppg || 0);
        }
        if (effectiveMetric === 'FG_PCT') {
          const diff = Number(b.stats?.fg_pct || 0) - Number(a.stats?.fg_pct || 0);
          if (diff !== 0) return diff;
          return Number(b.stats?.ppg || 0) - Number(a.stats?.ppg || 0);
        }
        if (effectiveMetric === 'TIME_50M') {
          return parseTimeToSeconds(a.stats?.times_50m_free || a.stats?.pb_50m_free || a.averages?.pb_50m_free) - parseTimeToSeconds(b.stats?.times_50m_free || b.stats?.pb_50m_free || b.averages?.pb_50m_free);
        }
        if (effectiveMetric === 'TIME_100M') {
          return parseTimeToSeconds(a.stats?.times_100m || a.stats?.pb_100m || a.stats?.pb_100m_free || a.averages?.pb_100m || a.averages?.pb_100m_free) - parseTimeToSeconds(b.stats?.times_100m || b.stats?.pb_100m || b.stats?.pb_100m_free || b.averages?.pb_100m || b.averages?.pb_100m_free);
        }
        if (effectiveMetric === 'TIME_200M') {
          return parseTimeToSeconds(a.stats?.times_200m || a.stats?.pb_200m || a.averages?.pb_200m) - parseTimeToSeconds(b.stats?.times_200m || b.stats?.pb_200m || b.averages?.pb_200m);
        }
        if (effectiveMetric === 'TIME_400M') {
          return parseTimeToSeconds(a.stats?.times_400m || a.stats?.pb_400m || a.averages?.pb_400m) - parseTimeToSeconds(b.stats?.times_400m || b.stats?.pb_400m || b.averages?.pb_400m);
        }
        if (effectiveMetric === 'SPIKE_KILLS') {
          return Number(b.stats?.kills ?? b.stats?.spike_kills ?? b.stats?.ppg ?? 0) - Number(a.stats?.kills ?? a.stats?.spike_kills ?? a.stats?.ppg ?? 0);
        }
        if (effectiveMetric === 'BLOCK_POINTS') {
          return Number(b.stats?.blocks ?? b.stats?.block_points ?? b.averages?.bpg ?? 0) - Number(a.stats?.blocks ?? a.stats?.block_points ?? a.averages?.bpg ?? 0);
        }
        if (effectiveMetric === 'SERVICE_ACES') {
          return Number(b.stats?.aces ?? b.stats?.service_aces ?? b.stats?.ast ?? 0) - Number(a.stats?.aces ?? a.stats?.service_aces ?? a.stats?.ast ?? 0);
        }
        if (effectiveMetric === 'POINTS_SCORED') {
          return Number(b.stats?.points_scored || 0) - Number(a.stats?.points_scored || 0);
        }
        if (effectiveMetric === 'ACES') {
          return Number(b.stats?.aces || 0) - Number(a.stats?.aces || 0);
        }
        if (effectiveMetric === 'DINKS') {
          return Number(b.stats?.dinks || 0) - Number(a.stats?.dinks || 0);
        }
        if (effectiveMetric === 'PER') {
          return Number(b.calculated_per || 0) - Number(a.calculated_per || 0);
        }
        return Number(b.calculated_per || 0) - Number(a.calculated_per || 0);
      });
  }, [sourceAthletes, selectedSport, advancedFilters, localSearch, effectiveMetric]);

  const totalPages = Math.max(1, Math.ceil(allRankedAthletes.length / ITEMS_PER_PAGE));
  const currentPageSafe = Math.min(currentPage, totalPages);

  const displayedAthletes = useMemo(() => {
    const startIdx = (currentPageSafe - 1) * ITEMS_PER_PAGE;
    return allRankedAthletes.slice(startIdx, startIdx + ITEMS_PER_PAGE);
  }, [allRankedAthletes, currentPageSafe]);

  const handleAthletePress = (athlete: AthleteDiscoveryItem) => {
    setSelectedAthlete(athlete);
    if (onSelectAthlete) {
      onSelectAthlete(athlete);
    }
  };

  const getMetricDisplayValue = (athlete: AthleteDiscoveryItem): { main: string; sub: string } => {
    const ath = athlete as any;
    switch (effectiveMetric) {
      case 'PPG':
        return {
          main: `${athlete.stats?.ppg ?? 0} PPG`,
          sub: `${athlete.stats?.rpg ?? 0} RPG • ${athlete.stats?.ast ?? 0} AST`,
        };
      case 'RPG':
        return {
          main: `${athlete.stats?.rpg ?? 0} RPG`,
          sub: `${athlete.stats?.ppg ?? 0} PPG • ${athlete.stats?.ast ?? 0} AST`,
        };
      case 'AST':
        return {
          main: `${athlete.stats?.ast ?? 0} AST`,
          sub: `${athlete.stats?.ppg ?? 0} PPG • ${athlete.stats?.rpg ?? 0} RPG`,
        };
      case 'FG_PCT':
        return {
          main: `${athlete.stats?.fg_pct ?? 0}% FG`,
          sub: `${athlete.stats?.ppg ?? 0} PPG • ${athlete.efficiency_pct ?? 0}% EFF`,
        };
      case 'EFF': {
        const sc = String(athlete.sport_category || '').toUpperCase();
        let subText = `${athlete.calculated_per ?? 0} PER`;
        if (sc.includes('VOLLEY')) {
          const vDigs = athlete.stats?.digs ?? athlete.stats?.rpg ?? 0;
          const vKills = athlete.stats?.kills ?? athlete.stats?.spike_kills ?? athlete.stats?.ppg ?? 0;
          subText = `${vDigs} DIGS • ${vKills} KILLS`;
        } else if (sc.includes('SWIM')) {
          const t50 = athlete.stats?.times_50m_free || athlete.stats?.pb_50m_free || athlete.averages?.pb_50m_free;
          subText = t50 ? `${t50} 50M` : 'SWIMMING';
        } else if (sc.includes('TRACK') || sc.includes('FIELD')) {
          const t100 = athlete.stats?.times_100m || athlete.stats?.pb_100m || athlete.averages?.pb_100m;
          subText = t100 ? `${t100} 100M` : 'TRACK';
        }
        return {
          main: `${athlete.efficiency_pct ?? 0}% EFF`,
          sub: subText,
        };
      }
      case 'SPIKE_KILLS':
        return {
          main: `${athlete.stats?.kills ?? athlete.stats?.spike_kills ?? athlete.stats?.ppg ?? 0} KILLS`,
          sub: `${athlete.stats?.blocks ?? athlete.stats?.block_points ?? athlete.averages?.bpg ?? 0} BLOCKS • ${athlete.stats?.aces ?? athlete.stats?.service_aces ?? athlete.stats?.ast ?? 0} ACES`,
        };
      case 'BLOCK_POINTS':
        return {
          main: `${athlete.stats?.blocks ?? athlete.stats?.block_points ?? athlete.averages?.bpg ?? 0} BLOCKS`,
          sub: `${athlete.stats?.kills ?? athlete.stats?.spike_kills ?? athlete.stats?.ppg ?? 0} KILLS • ${athlete.stats?.aces ?? athlete.stats?.service_aces ?? athlete.stats?.ast ?? 0} ACES`,
        };
      case 'SERVICE_ACES':
        return {
          main: `${athlete.stats?.aces ?? athlete.stats?.service_aces ?? athlete.stats?.ast ?? 0} ACES`,
          sub: `${athlete.stats?.kills ?? athlete.stats?.spike_kills ?? athlete.stats?.ppg ?? 0} KILLS • ${athlete.stats?.blocks ?? athlete.stats?.block_points ?? athlete.averages?.bpg ?? 0} BLOCKS`,
        };
      case 'POINTS_SCORED':
        return {
          main: `${athlete.stats?.points_scored ?? 0} PTS`,
          sub: `${athlete.stats?.aces ?? 0} ACES • ${athlete.stats?.dinks ?? 0} DINKS`,
        };
      case 'ACES':
        return {
          main: `${athlete.stats?.aces ?? 0} ACES`,
          sub: `${athlete.stats?.points_scored ?? 0} PTS • ${athlete.stats?.dinks ?? 0} DINKS`,
        };
      case 'DINKS':
        return {
          main: `${athlete.stats?.dinks ?? 0} DINKS`,
          sub: `${athlete.stats?.points_scored ?? 0} PTS • ${athlete.stats?.aces ?? 0} ACES`,
        };
      case 'TIME_50M':
        return {
          main: athlete.stats?.times_50m_free || (athlete as any).averages?.pb_50m_free || '-',
          sub: athlete.efficiency_pct !== undefined && athlete.efficiency_pct !== null ? `${athlete.efficiency_pct}% EFF` : '-',
        };
      case 'TIME_100M':
        return {
          main: athlete.stats?.times_100m || (athlete as any).averages?.pb_100m || (athlete as any).averages?.pb_100m_free || '-',
          sub: athlete.efficiency_pct !== undefined && athlete.efficiency_pct !== null ? `${athlete.efficiency_pct}% EFF` : '-',
        };
      case 'TIME_200M':
        return {
          main: athlete.stats?.times_200m || (athlete as any).averages?.pb_200m || '-',
          sub: athlete.efficiency_pct !== undefined && athlete.efficiency_pct !== null ? `${athlete.efficiency_pct}% EFF` : '-',
        };
      case 'TIME_400M':
        return {
          main: athlete.stats?.times_400m || (athlete as any).averages?.pb_400m || '-',
          sub: athlete.efficiency_pct !== undefined && athlete.efficiency_pct !== null ? `${athlete.efficiency_pct}% EFF` : '-',
        };
      case 'PER':
      default:
        return {
          main: athlete.calculated_per !== undefined && athlete.calculated_per !== null ? `${athlete.calculated_per} PER` : '-',
          sub: athlete.efficiency_pct !== undefined && athlete.efficiency_pct !== null ? `${athlete.efficiency_pct}% EFF` : '-',
        };
    }
  };

  const metrics = SPORT_METRICS[selectedSport] || SPORT_METRICS.BASKETBALL;

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      {/* Sleek, Compact Structured Header Bar */}
      <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.backButton}>
            <Ionicons name="arrow-back" size={18} color="#FFFFFF" />
          </TouchableOpacity>
          <View style={styles.headerTitleBox}>
            <Text style={styles.headerTitle}>PLAYER RANKINGS</Text>
            <Text style={styles.headerSubtitle}>{seasonInfoText}</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.headerBadgePill}>
            <Ionicons name="podium-outline" size={12} color="#00C8FF" />
            <Text style={styles.headerBadgePillText}>{allRankedAthletes.length} RANKED</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Sport Category Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {sportTabs.map((tab) => {
            const isActive = selectedSport === tab.value;
            return (
              <TouchableOpacity
                key={tab.value}
                style={[styles.tabButton, isActive ? styles.tabButtonActive : null]}
                onPress={() => handleSportChange(tab.value)}
                activeOpacity={0.8}
              >
                <Text style={[styles.tabText, isActive ? styles.tabTextActive : null]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Search & Advanced Filters Bar */}
        <View style={styles.searchFilterRow}>
          <View style={styles.searchInputContainer}>
            <Ionicons name="search" size={16} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search athlete, province, or pos..."
              placeholderTextColor="#64748B"
              value={localSearch}
              onChangeText={(t) => {
                setLocalSearch(t);
                setCurrentPage(1);
              }}
              autoCapitalize="none"
            />
            {localSearch.length > 0 && (
              <TouchableOpacity onPress={() => setLocalSearch('')}>
                <Ionicons name="close-circle" size={16} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[styles.filterButton, activeFilterCount > 0 ? styles.filterButtonActive : null]}
            onPress={() => setShowFilterModal(true)}
            activeOpacity={0.8}
          >
            <Ionicons name="options-outline" size={16} color={activeFilterCount > 0 ? '#00C8FF' : '#94A3B8'} />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>



        {/* Leaderboard Header Block */}
        <View style={styles.leaderboardHeaderBox}>
          <View>
            <Text style={styles.headlineText}>{headlineText}</Text>
            <Text style={styles.subtext}>{seasonInfoText} • {allRankedAthletes.length} Athletes</Text>
          </View>
          <Text style={styles.columnLabel}>
            {metrics.find((m) => m.key === effectiveMetric)?.label.toUpperCase() || 'SCORE'}
          </Text>
        </View>

        {/* Dynamic Ranked Athletes List */}
        <View style={{ gap: 8 }}>
          {displayedAthletes.length > 0 ? (
            displayedAthletes.map((athlete, index) => {
              const overallRank = (currentPageSafe - 1) * ITEMS_PER_PAGE + index + 1;
              const rankFormatted = overallRank.toString().padStart(2, '0');
              const isTop1 = overallRank === 1;
              const isTop2 = overallRank === 2;
              const isTop3 = overallRank === 3;

              const metricInfo = getMetricDisplayValue(athlete);

              return (
                <TouchableOpacity
                  key={athlete.athlete_id}
                  style={[
                    styles.leaderboardRow,
                    isTop1 ? styles.leaderboardRowTop1 : isTop2 ? styles.leaderboardRowTop2 : isTop3 ? styles.leaderboardRowTop3 : null,
                  ]}
                  onPress={() => handleAthletePress(athlete)}
                  activeOpacity={0.85}
                >
                  <View style={styles.rankBadgeBox}>
                    <Text
                      style={[
                        styles.rankBadge,
                        isTop1 ? styles.rankTopBadge1 : isTop2 ? styles.rankTopBadge2 : isTop3 ? styles.rankTopBadge3 : null,
                      ]}
                    >
                      #{rankFormatted}
                    </Text>
                  </View>

                  <View style={styles.athleteInfo}>
                    <AtletaAvatar
                      url={athlete.avatar_url || (athlete as any).profile_image || (athlete as any).profile_picture || (athlete as any).photo_url}
                      name={athlete.full_name || 'Athlete'}
                      size={38}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={styles.athleteName} numberOfLines={1}>
                          {athlete.full_name || 'Athlete'}
                        </Text>
                        {(() => {
                          const athleteRawId = athlete.athlete_id || (athlete as any).user_id || '';
                          const athleteNormId = athleteRawId.replace(/^ath_/, '');
                          const isAthleteScouted = Boolean(
                            scoutList.has(athleteRawId) ||
                            scoutList.has(athleteNormId) ||
                            athlete.is_scouted
                          );
                          const isAccepted = athlete.scout_status === 'ACCEPTED';
                          const statusLabel = isAccepted
                            ? 'ACCEPTED'
                            : isAthleteScouted
                              ? 'SCOUTED'
                              : (athlete.recruitment_status && athlete.recruitment_status.toLowerCase() !== 'unassigned'
                                  ? athlete.recruitment_status.toUpperCase()
                                  : 'AVAILABLE');

                          return isAccepted ? (
                            <View style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', borderColor: '#10B981', borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                              <Text style={{ color: '#10B981', fontSize: 9, fontWeight: '800' }}>{statusLabel}</Text>
                            </View>
                          ) : isAthleteScouted ? (
                            <View style={{ backgroundColor: 'rgba(0, 200, 255, 0.15)', borderColor: '#00C8FF', borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                              <Text style={{ color: '#00C8FF', fontSize: 9, fontWeight: '800' }}>{statusLabel}</Text>
                            </View>
                          ) : (
                            <View style={{ backgroundColor: 'rgba(148, 163, 184, 0.12)', borderColor: 'rgba(148, 163, 184, 0.3)', borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 }}>
                              <Text style={{ color: '#94A3B8', fontSize: 9, fontWeight: '800' }}>{statusLabel}</Text>
                            </View>
                          );
                        })()}
                        {athlete.has_coach && (
                          <View style={styles.coachBadge}>
                            <Ionicons name="shield-checkmark" size={10} color="#10B981" />
                            <Text style={styles.coachBadgeText}>COACHED</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.athleteLocation} numberOfLines={1}>
                        {athlete.team_name ? `Team: ${athlete.team_name}` : athlete.coach_name ? `Coach ${athlete.coach_name}` : (athlete.province || 'Camarines Sur')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.statValueCol}>
                    <Text style={styles.mainScoreText}>{metricInfo.main}</Text>
                    <Text style={styles.secondaryScoreText}>{metricInfo.sub}</Text>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={styles.emptyStateBox}>
              <Ionicons name="filter-outline" size={32} color="#64748B" />
              <Text style={styles.emptyStateText}>No athletes match the current ranking filters</Text>
              {(activeFilterCount > 0 || localSearch.length > 0) && (
                <TouchableOpacity
                  style={styles.resetButton}
                  onPress={() => {
                    resetAdvancedFilters();
                    setLocalSearch('');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.resetButtonText}>RESET FILTERS</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* Functional Pagination Footer Bar */}
        {totalPages > 1 && (
          <View style={styles.paginationRow}>
            <TouchableOpacity
              style={styles.pagePill}
              onPress={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPageSafe === 1}
            >
              <Ionicons name="chevron-back" size={16} color={currentPageSafe === 1 ? '#475569' : '#94A3B8'} />
            </TouchableOpacity>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <TouchableOpacity
                key={p}
                style={[styles.pagePill, currentPageSafe === p ? styles.pagePillActive : null]}
                onPress={() => setCurrentPage(p)}
              >
                <Text style={[styles.pagePillText, currentPageSafe === p ? styles.pagePillTextActive : null]}>
                  {p}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              style={styles.pagePill}
              onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPageSafe === totalPages}
            >
              <Ionicons name="chevron-forward" size={16} color={currentPageSafe === totalPages ? '#475569' : '#94A3B8'} />
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Advanced Filter Modal */}
      <AdvancedFilterModal
        visible={showFilterModal}
        onClose={() => setShowFilterModal(false)}
      />
    </View>
  );
};

export default RankingPage;
