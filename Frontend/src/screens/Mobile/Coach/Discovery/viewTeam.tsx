import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery } from './DiscoveryContext';
import { styles } from './styles/viewTeam';
import { DiscoveryTeamItem, AthleteDiscoveryItem, DiscoveryMatchItem } from './discoveryTypes';
import { formatCleanHeight, formatCleanWeight } from './biometricsFormatter';
import { requestAuthenticatedJson } from '../../Authentication/authShared';

interface ViewTeamProps {
  onBack: () => void;
  team?: DiscoveryTeamItem;
  onSelectMatch?: (match: DiscoveryMatchItem) => void;
}

interface HydratedTeamExtra {
  description?: string;
  region?: string;
  institution?: string;
  coachAvatar?: string;
  coachYears?: string;
  coachQuote?: string;
  coachRole?: string;
}

const getSportIcon = (sportUpper: string): keyof typeof Ionicons.glyphMap => {
  if (sportUpper.includes('BASKET')) return 'basketball-outline';
  if (sportUpper.includes('SWIM')) return 'water-outline';
  if (sportUpper.includes('VOLLEY')) return 'tennisball-outline';
  if (sportUpper.includes('TRACK') || sportUpper.includes('FIELD')) return 'walk-outline';
  return 'shield-outline';
};

const getInitials = (name?: string): string => {
  const parts = String(name || 'AT')
    .split(' ')
    .filter(Boolean);
  if (parts.length === 0) return 'AT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export const ViewTeam: React.FC<ViewTeamProps> = ({ onBack, team, onSelectMatch }) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const {
    selectedTeam: contextTeam,
    setSelectedAthlete,
    setSelectedMatch,
    athletes,
    events,
  } = useDiscovery();
  const currentTeam = team || contextTeam;

  const [extra, setExtra] = useState<HydratedTeamExtra>({});

  useEffect(() => {
    setExtra({});
    const tId = currentTeam?.team_id;
    if (!tId) return;
    let active = true;
    requestAuthenticatedJson(`/teams/${encodeURIComponent(String(tId))}`, 'GET')
      .then((res: any) => {
        if (!active || !res) return;
        const t = res.team || res;
        const rawCoach = t.coach || t.head_coach || {};
        setExtra({
          description: t.description || t.mission_statement || undefined,
          region: t.region || t.province || undefined,
          institution: rawCoach.current_institution || t.institution || undefined,
          coachAvatar: rawCoach.avatar_url || rawCoach.profile_image || undefined,
          coachYears: rawCoach.years_of_experience ? `${rawCoach.years_of_experience} Years Experience` : undefined,
          coachQuote: rawCoach.quote || undefined,
          coachRole: rawCoach.role_title || undefined,
        });
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [currentTeam?.team_id]);

  const sportUpper = String(currentTeam?.sport_category || '').toUpperCase();
  const isSwim = sportUpper.includes('SWIM');
  const isTrack = sportUpper.includes('TRACK') || sportUpper.includes('FIELD');
  const isVolley = sportUpper.includes('VOLLEY');
  const isBasket = sportUpper.includes('BASKET');
  const isTimedTeam = isSwim || isTrack;

  const enrichedRoster: AthleteDiscoveryItem[] = useMemo(() => {
    if (!currentTeam?.roster) return [];
    return currentTeam.roster.map((player) => {
      const match = athletes.find(
        (a) =>
          a.athlete_id === player.athlete_id ||
          a.athlete_id.replace(/^ath_/, '') === player.athlete_id.replace(/^ath_/, '') ||
          (a.full_name || '').toLowerCase().trim() === (player.full_name || '').toLowerCase().trim()
      );
      if (!match) return player;
      return {
        ...player,
        ...match,
        position_tag: player.position_tag || match.position_tag,
        jersey_number: match.jersey_number || player.jersey_number,
      };
    });
  }, [currentTeam?.roster, athletes]);

  const teamMatches: Array<{ eventName: string; dateRange: string; match: DiscoveryMatchItem }> = useMemo(() => {
    const tNameLow = String(currentTeam?.team_name || '').toLowerCase().trim();
    if (!tNameLow || !Array.isArray(events)) return [];
    const seen = new Set<string>();
    const list: Array<{ eventName: string; dateRange: string; match: DiscoveryMatchItem }> = [];
    events.forEach((evt) => {
      (evt.matches || []).forEach((m) => {
        const isHit =
          String(m.team1_name || '').toLowerCase().trim() === tNameLow ||
          String(m.team2_name || '').toLowerCase().trim() === tNameLow ||
          String(m.headline || '').toLowerCase().includes(tNameLow);
        if (isHit && !seen.has(m.match_id)) {
          seen.add(m.match_id);
          list.push({
            eventName: evt.event_name || m.headline,
            dateRange: evt.date_range || '',
            match: m,
          });
        }
      });
    });
    return list;
  }, [currentTeam?.team_name, events]);

  const avgOvr = useMemo(() => {
    const ratings = enrichedRoster
      .map((p) => Number(p.rating_score || 0))
      .filter((n) => n > 0);
    if (ratings.length === 0) return 0;
    return Math.round(ratings.reduce((s, n) => s + n, 0) / ratings.length);
  }, [enrichedRoster]);

  const handleSelectPlayer = (player: AthleteDiscoveryItem) => {
    setSelectedAthlete(player);
  };

  const handleOpenMatch = (match: DiscoveryMatchItem) => {
    setSelectedMatch(match);
    if (onSelectMatch) {
      onSelectMatch(match);
    }
  };

  const getPlayerStatCells = (p: AthleteDiscoveryItem): Array<{ label: string; value: string }> => {
    if (isSwim) {
      return [
        { label: '50M FREE', value: p.stats?.times_50m_free || p.averages?.pb_50m_free || 'N/A' },
        { label: '100M FREE', value: p.stats?.times_100m || p.averages?.pb_100m_free || 'N/A' },
        { label: 'EFF', value: `${p.efficiency_pct || p.rating_score || 0}%` },
      ];
    }
    if (isTrack) {
      return [
        { label: '100M', value: p.stats?.times_100m || p.averages?.pb_100m || 'N/A' },
        { label: '200M', value: p.stats?.times_200m || p.averages?.pb_200m || 'N/A' },
        { label: 'EFF', value: `${p.efficiency_pct || p.rating_score || 0}%` },
      ];
    }
    if (isVolley) {
      return [
        { label: 'KILLS', value: String(p.stats?.kills ?? p.stats?.spike_kills ?? p.averages?.kills ?? 0) },
        { label: 'BLOCKS', value: String(p.stats?.blocks ?? p.stats?.block_points ?? p.averages?.blocks ?? 0) },
        { label: 'DIGS', value: String(p.stats?.digs ?? p.averages?.digs ?? 0) },
        { label: 'EFF', value: `${p.efficiency_pct || p.rating_score || 0}%` },
      ];
    }
    if (isBasket) {
      return [
        { label: 'PPG', value: String(p.stats?.ppg ?? 0) },
        { label: 'RPG', value: String(p.stats?.rpg ?? 0) },
        { label: 'AST', value: String(p.stats?.ast ?? 0) },
        { label: 'PER', value: String(p.calculated_per ?? 0) },
      ];
    }
    return [
      { label: 'HEIGHT', value: formatCleanHeight(p) },
      { label: 'WEIGHT', value: formatCleanWeight(p) },
      { label: 'EFF', value: `${p.efficiency_pct || p.rating_score || 0}%` },
    ];
  };

  const computedRecord = useMemo(() => {
    if (isTimedTeam) return null;
    if (currentTeam?.season_record && currentTeam.season_record !== '0 - 0') {
      return currentTeam.season_record;
    }
    const tNameLow = String(currentTeam?.team_name || '').toLowerCase().trim();
    if (!tNameLow || teamMatches.length === 0) return currentTeam?.season_record || '0 - 0';
    let wins = 0;
    let losses = 0;
    teamMatches.forEach(({ match }) => {
      const h = Number(match.team1_score || 0);
      const a = Number(match.team2_score || 0);
      if (h === 0 && a === 0) return;
      const isHome = String(match.team1_name || '').toLowerCase().trim() === tNameLow;
      const isAway = String(match.team2_name || '').toLowerCase().trim() === tNameLow;
      if (isHome) {
        if (h > a) wins += 1;
        else if (a > h) losses += 1;
      } else if (isAway) {
        if (a > h) wins += 1;
        else if (h > a) losses += 1;
      } else if (/WIN/i.test(String(match.status || ''))) {
        wins += 1;
      } else if (/LOSS|LOSE/i.test(String(match.status || ''))) {
        losses += 1;
      }
    });
    return `${wins} - ${losses}`;
  }, [isTimedTeam, currentTeam?.season_record, currentTeam?.team_name, teamMatches]);

  if (!currentTeam) {
    return (
      <View style={styles.container}>
        <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
          <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
            <Text style={styles.headerTitle}>TEAM DISCOVERY</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const recordLabel = isTimedTeam && (!currentTeam.season_record || currentTeam.season_record === '0 - 0')
    ? 'MEETS'
    : 'RECORD';
  const recordValue = isTimedTeam && (!currentTeam.season_record || currentTeam.season_record === '0 - 0')
    ? String(teamMatches.length)
    : (computedRecord || '0 - 0');

  const programDescription = extra.description || currentTeam.description;

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={[styles.headerBar, { paddingTop: headerTopPadding }]}>
        <TouchableOpacity onPress={onBack} activeOpacity={0.8} style={styles.backButton}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
          <Text style={styles.headerTitle}>TEAM DISCOVERY</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Simple Team Header Block */}
        <View style={styles.teamHeaderBlock}>
          <View style={styles.iconBadgeBox}>
            {currentTeam.logo_url ? (
              <Image
                source={{ uri: currentTeam.logo_url }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              <Ionicons name={getSportIcon(sportUpper)} size={34} color="#38BDF8" />
            )}
          </View>

          <Text style={styles.teamTitle}>{currentTeam.team_name}</Text>
          <Text style={styles.divisionTag}>
            {`${currentTeam.sport_category} • ${(currentTeam.division_tag || 'VARSITY').toUpperCase()}`}
          </Text>
          {programDescription ? (
            <Text style={styles.teamDescription}>{programDescription}</Text>
          ) : null}
        </View>

        {/* Simple 3-Column Summary Strip */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>ATHLETES</Text>
            <Text style={styles.statValue}>{enrichedRoster.length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>{recordLabel}</Text>
            <Text style={styles.statValueAccent}>{recordValue}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>AVG OVR</Text>
            <Text style={styles.statValue}>{avgOvr > 0 ? avgOvr : '-'}</Text>
          </View>
        </View>

        {/* Coaching Staff */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Coaching Staff</Text>
          <Text style={styles.sectionMeta}>Head Coach</Text>
        </View>

        <View style={styles.coachCard}>
          <View style={styles.coachRow}>
            <View style={styles.coachAvatar}>
              {extra.coachAvatar ? (
                <Image
                  source={{ uri: extra.coachAvatar }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              ) : (
                <Text style={styles.coachInitials}>{getInitials(currentTeam.head_coach)}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.coachName}>{currentTeam.head_coach}</Text>
              <Text style={styles.coachSubtitle}>
                {extra.institution || extra.coachRole || 'Head Coach'}
              </Text>
              {extra.coachYears ? (
                <Text style={styles.coachExp}>{extra.coachYears}</Text>
              ) : null}
            </View>
          </View>
          {extra.coachQuote ? (
            <Text style={styles.coachQuote}>"{extra.coachQuote}"</Text>
          ) : null}
        </View>

        {/* Team Roster */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Team Roster</Text>
          <Text style={styles.sectionMeta}>
            {enrichedRoster.length} {enrichedRoster.length === 1 ? 'Player' : 'Players'}
          </Text>
        </View>

        {enrichedRoster.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No athletes currently assigned to this roster.</Text>
          </View>
        ) : (
          <View style={{ marginBottom: 16 }}>
            {enrichedRoster.map((player) => {
              const hasJersey = Boolean(
                player.jersey_number &&
                player.jersey_number !== '0' &&
                player.jersey_number !== '00'
              );
              const statCells = getPlayerStatCells(player);

              return (
                <TouchableOpacity
                  key={player.athlete_id}
                  style={styles.rosterCard}
                  onPress={() => handleSelectPlayer(player)}
                  activeOpacity={0.85}
                >
                  <View style={styles.rosterTopRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                      <View style={styles.playerAvatar}>
                        {player.avatar_url ? (
                          <Image
                            source={{ uri: player.avatar_url }}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode="cover"
                          />
                        ) : (
                          <Text style={styles.playerAvatarText}>
                            {hasJersey ? `#${player.jersey_number}` : getInitials(player.full_name)}
                          </Text>
                        )}
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.playerName} numberOfLines={1}>
                          {player.full_name}
                        </Text>
                        <Text style={styles.playerPosition} numberOfLines={1}>
                          {player.avatar_url && hasJersey ? `#${player.jersey_number} • ` : ''}{player.position_tag}
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {Number(player.rating_score || 0) > 0 && (
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.ovrText}>{player.rating_score}</Text>
                          <Text style={styles.ovrSub}>OVR</Text>
                        </View>
                      )}
                      <Ionicons name="chevron-forward" size={16} color="#64748B" />
                    </View>
                  </View>

                  <View style={styles.rosterStatRow}>
                    {statCells.map((cell) => (
                      <View key={cell.label} style={styles.rosterStatCell}>
                        <Text style={styles.rosterStatLabel}>{cell.label}</Text>
                        <Text style={styles.rosterStatValue} numberOfLines={1}>
                          {cell.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Recent Meets / Matches */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            {isTimedTeam ? 'Recent Meets' : 'Recent Matches'}
          </Text>
          <Text style={styles.sectionMeta}>{teamMatches.length} Logged</Text>
        </View>

        {teamMatches.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No official {isTimedTeam ? 'meets' : 'matches'} logged yet.
            </Text>
          </View>
        ) : (
          <View>
            {teamMatches.slice(0, 6).map(({ eventName, dateRange, match }) => {
              const rawStatus = String(match.status || 'Official')
                .replace(/^FINAL\s*\(([^)]+)\)$/i, '$1')
                .trim();
              const scoreOrStatus =
                !isTimedTeam &&
                match.team1_score !== undefined &&
                match.team2_score !== undefined &&
                match.team1_score !== '' &&
                match.team2_score !== '' &&
                (Number(match.team1_score) > 0 || Number(match.team2_score) > 0)
                  ? `${match.team1_score} - ${match.team2_score}`
                  : rawStatus;

              return (
                <TouchableOpacity
                  key={match.match_id}
                  style={styles.matchCard}
                  onPress={() => handleOpenMatch(match)}
                  activeOpacity={0.85}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.matchTitle} numberOfLines={1}>
                      {eventName}
                    </Text>
                    <Text style={styles.matchSub} numberOfLines={1}>
                      {match.time_venue || dateRange || 'Official Result'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.matchResultText}>{scoreOrStatus}</Text>
                    <Ionicons name="chevron-forward" size={15} color="#64748B" />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

export default ViewTeam;
