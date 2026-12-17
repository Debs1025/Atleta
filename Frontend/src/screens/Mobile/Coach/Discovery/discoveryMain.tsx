import React, { useState, useEffect, useContext } from 'react';
import { View, TextInput, TouchableOpacity, ScrollView, Text, Image, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AtletaHeader } from '../Components/AtletaHeader';
import { DiscoveryProvider, DiscoveryContext, useDiscovery } from './DiscoveryContext';
import { DiscoveryPlayer } from './discoveryPlayer';
import { DiscoveryTeams } from './discoveryTeams';
import { DiscoveryEvent } from './discoveryEvent';
import { ViewTeam } from './viewTeam';
import { ViewMatch } from './viewMatch';
import { ScoutAthlete } from './scoutAthlete';
import { AdvancedFilterModal } from './AdvancedFilterModal';
import { styles } from './styles/discoveryMain';
import { DiscoveryTab, SportCategoryFilter } from './discoveryTypes';
import { getSportsOfflineFirst } from '../../../../services/firebaseClient';

const rankingIconAsset = require('../../../../assets/ranking.png');
const recruitsIconAsset = require('../../../../assets/recruits.png');

export interface DiscoveryMainProps {
  onSettingsPress?: () => void;
  onProfilePress?: () => void;
  onNotificationPress?: () => void;
  unreadNotificationCount?: number;
  onToggleBottomNav?: (hide: boolean) => void;
  avatarUrl?: string | null;
  coachName?: string | null;
}

const DEFAULT_SPORT_CHIPS: { label: string; value: SportCategoryFilter }[] = [
  { label: 'Basketball', value: 'BASKETBALL' },
  { label: 'Swimming', value: 'SWIMMING' },
  { label: 'Track and Field', value: 'TRACK AND FIELD' },
];

const DiscoveryContent: React.FC<DiscoveryMainProps> = ({
  onSettingsPress,
  onProfilePress,
  onNotificationPress,
  unreadNotificationCount = 0,
  onToggleBottomNav,
  avatarUrl,
  coachName,
}) => {
  const insets = useSafeAreaInsets();
  const headerTopPadding = Math.max(insets.top, 16) + 10;

  const {
    activeTab,
    setActiveTab,
    activeSportFilter,
    setActiveSportFilter,
    searchQuery,
    setSearchQuery,
    selectedAthlete,
    setSelectedAthlete,
    isLoading,
    refreshDiscovery,
    activeFilterCount,
  } = useDiscovery();

  const [showFilterModal, setShowFilterModal] = useState(false);
  const [subView, setSubView] = useState<'none' | 'rankings' | 'recruits' | 'viewTeam' | 'viewMatch'>('none');
  const [returnSubView, setReturnSubView] = useState<'none' | 'viewTeam'>('none');
  const [sportChips, setSportChips] = useState<{ label: string; value: SportCategoryFilter }[]>([
    { label: 'All Sports', value: 'ALL' },
    ...DEFAULT_SPORT_CHIPS,
  ]);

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
          let upper = raw.toUpperCase();
          if (upper.includes('TRACK') && upper.includes('FIELD')) {
            upper = 'TRACK AND FIELD';
          }
          if (seen.has(upper)) return;
          seen.add(upper);
          const label = upper === 'TRACK AND FIELD' ? 'Track and Field' : (raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());
          mapped.push({ label, value: upper as SportCategoryFilter });
        });
        if (mapped.length > 0) {
          setSportChips([{ label: 'All Sports', value: 'ALL' }, ...mapped]);
        }
      })
      .catch((err: any) => console.warn('Could not fetch dynamic sports for discovery:', err));
    return () => {
      isMounted = false;
    };
  }, []);

  const isFullSubPage = subView !== 'none' || !!selectedAthlete;

  useEffect(() => {
    onToggleBottomNav?.(isFullSubPage);
    return () => onToggleBottomNav?.(false);
  }, [isFullSubPage, onToggleBottomNav]);

  if (selectedAthlete) {
    return <ScoutAthlete athlete={selectedAthlete} onBack={() => setSelectedAthlete(null)} />;
  }

  return (
    <View style={styles.container}>
      {subView === 'none' && (
        <AtletaHeader
          avatarUrl={avatarUrl}
          coachName={coachName}
          onSettingsPress={onSettingsPress}
          onProfilePress={onProfilePress}
          onNotificationPress={onNotificationPress}
          unreadNotificationCount={unreadNotificationCount}
        />
      )}

      <View style={{ flex: 1, paddingTop: subView === 'none' ? headerTopPadding + 74 : 0 }}>
        {subView === 'rankings' || subView === 'recruits' ? (
          <DiscoveryPlayer mode={subView} onCloseSubView={() => setSubView('none')} />
        ) : subView === 'viewTeam' ? (
          <ViewTeam
            onBack={() => {
              setReturnSubView('none');
              setSubView('none');
            }}
            onSelectMatch={() => {
              setReturnSubView('viewTeam');
              setSubView('viewMatch');
            }}
          />
        ) : subView === 'viewMatch' ? (
          <ViewMatch
            onBack={() => {
              const target = returnSubView;
              setReturnSubView('none');
              setSubView(target);
            }}
          />
        ) : (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            overScrollMode="never"
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={isLoading}
                onRefresh={refreshDiscovery}
                tintColor="#00C8FF"
                colors={["#00C8FF"]}
              />
            }
          >
            {/* Search & Quick Navigation Bar */}
            <View style={styles.searchNavRow}>
              <View style={styles.searchInputContainer}>
                <Ionicons name="search" size={18} color="#64748B" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search athletes, teams, metrics..."
                  placeholderTextColor="#64748B"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  onPress={() => setShowFilterModal(true)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 6,
                    backgroundColor: activeFilterCount > 0 ? 'rgba(0, 200, 255, 0.15)' : '#1E293B',
                    borderWidth: 1,
                    borderColor: activeFilterCount > 0 ? '#00C8FF' : 'rgba(255, 255, 255, 0.08)',
                    marginLeft: 4,
                    gap: 4,
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="options-outline" size={16} color={activeFilterCount > 0 ? '#00C8FF' : '#94A3B8'} />
                  {activeFilterCount > 0 && (
                    <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: '#00C8FF', justifyContent: 'center', alignItems: 'center' }}>
                      <Text style={{ color: '#080F21', fontSize: 10, fontWeight: '900' }}>{activeFilterCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.topActionButtonsGroup}>
                <TouchableOpacity style={styles.topActionButton} onPress={() => setSubView('rankings')} activeOpacity={0.8}>
                  <View style={styles.actionIconBox}>
                    <Image source={rankingIconAsset} style={{ width: 28, height: 28, resizeMode: 'contain' }} />
                  </View>
                  <Text style={styles.topActionLabel}>Top Players</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.topActionButton} onPress={() => setSubView('recruits')} activeOpacity={0.8}>
                  <View style={styles.actionIconBox}>
                    <Image source={recruitsIconAsset} style={{ width: 28, height: 28, resizeMode: 'contain' }} />
                  </View>
                  <Text style={styles.topActionLabel}>Recruits</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Segmented Top Tabs */}
            <View style={styles.segmentedControlContainer}>
              {(['PLAYERS', 'TEAMS', 'EVENTS'] as DiscoveryTab[]).map((tab) => {
                const isActive = activeTab === tab;
                return (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.segmentPillButton, isActive ? styles.segmentPillActive : styles.segmentPillInactive]}
                    onPress={() => setActiveTab(tab)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.segmentPillText, isActive ? styles.segmentPillTextActive : styles.segmentPillTextInactive]}>
                      {tab}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Sport Category Filter Chips */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sportChipsScroll} contentContainerStyle={styles.sportChipsContent}>
              {sportChips.map((chip) => {
                const isActive = activeSportFilter === chip.value;
                return (
                  <TouchableOpacity
                    key={chip.value}
                    style={[styles.sportChip, isActive ? styles.sportChipActive : styles.sportChipInactive]}
                    onPress={() => setActiveSportFilter(chip.value)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.sportChipText, isActive ? styles.sportChipTextActive : styles.sportChipTextInactive]}>
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Active Tab Views */}
            {activeTab === 'PLAYERS' && <DiscoveryPlayer mode="feed" onCloseSubView={() => setSubView('none')} />}
            {activeTab === 'TEAMS' && <DiscoveryTeams onViewTeam={() => setSubView('viewTeam')} />}
            {activeTab === 'EVENTS' && <DiscoveryEvent onViewMatch={() => setSubView('viewMatch')} />}
          </ScrollView>
        )}
      </View>

      {/* Advanced Filter Modal */}
      <AdvancedFilterModal visible={showFilterModal} onClose={() => setShowFilterModal(false)} />
    </View>
  );
};

export function DiscoveryMain(props: DiscoveryMainProps) {
  const existingContext = useContext(DiscoveryContext);
  if (existingContext) {
    return <DiscoveryContent {...props} />;
  }
  return (
    <DiscoveryProvider>
      <DiscoveryContent {...props} />
    </DiscoveryProvider>
  );
}

export default DiscoveryMain;
