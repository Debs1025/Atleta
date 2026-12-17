import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDiscovery } from './DiscoveryContext';
import {
  AdvancedAthleteFilters,
  DEFAULT_ADVANCED_FILTERS,
  SportCategoryFilter,
  matchesAthleteFilters,
  SPORT_METRICS,
  RankingSortMetric,
  getDefaultMetricForSport,
  getStatFiltersForSport,
  athleteHasSport,
  resolveAthleteForSport,
} from './discoveryTypes';

interface AdvancedFilterModalProps {
  visible: boolean;
  onClose: () => void;
}

const POSITION_OPTIONS: Record<SportCategoryFilter, { label: string; value: string }[]> = {
  BASKETBALL: [
    { label: 'All', value: 'ALL' },
    { label: 'Point Guard (PG)', value: 'Point Guard' },
    { label: 'Shooting Guard (SG)', value: 'Shooting Guard' },
    { label: 'Small Forward (SF)', value: 'Small Forward' },
    { label: 'Power Forward (PF)', value: 'Power Forward' },
    { label: 'Center (C)', value: 'Center' },
    { label: 'Guard', value: 'Guard' },
    { label: 'Forward', value: 'Forward' },
  ],
  SWIMMING: [
    { label: 'All', value: 'ALL' },
    { label: 'Freestyle', value: 'Freestyle' },
    { label: 'Backstroke', value: 'Backstroke' },
    { label: 'Breaststroke', value: 'Breaststroke' },
    { label: 'Butterfly', value: 'Butterfly' },
    { label: 'Individual Medley', value: 'Medley' },
  ],
  'TRACK AND FIELD': [
    { label: 'All', value: 'ALL' },
    { label: 'Sprinter', value: 'Sprinter' },
    { label: '100m Sprint', value: '100m' },
    { label: '200m Sprint', value: '200m' },
    { label: '400m Sprint', value: '400m' },
    { label: 'Hurdles', value: 'Hurdles' },
    { label: 'Long Jump', value: 'Jump' },
  ],
  VOLLEYBALL: [
    { label: 'All', value: 'ALL' },
    { label: 'Setter (S)', value: 'Setter' },
    { label: 'Outside Hitter (OH)', value: 'Outside Hitter' },
    { label: 'Opposite Hitter (OPP)', value: 'Opposite Hitter' },
    { label: 'Middle Blocker (MB)', value: 'Middle Blocker' },
    { label: 'Libero (L)', value: 'Libero' },
    { label: 'Defensive Specialist (DS)', value: 'Defensive Specialist' },
  ],
  PICKLEBALL: [
    { label: 'All', value: 'ALL' },
    { label: 'Singles Player', value: 'Singles' },
    { label: 'Doubles Partner', value: 'Doubles' },
    { label: 'Mixed Doubles', value: 'Mixed' },
  ],
  BADMINTON: [
    { label: 'All', value: 'ALL' },
    { label: 'Singles', value: 'Singles' },
    { label: 'Doubles', value: 'Doubles' },
    { label: 'Mixed Doubles', value: 'Mixed' },
  ],
  FOOTBALL: [
    { label: 'All', value: 'ALL' },
    { label: 'Goalkeeper (GK)', value: 'Goalkeeper' },
    { label: 'Defender (DF)', value: 'Defender' },
    { label: 'Midfielder (MF)', value: 'Midfielder' },
    { label: 'Forward (FW)', value: 'Forward' },
    { label: 'Striker (ST)', value: 'Striker' },
  ],
  SOCCER: [
    { label: 'All', value: 'ALL' },
    { label: 'Goalkeeper (GK)', value: 'Goalkeeper' },
    { label: 'Defender (DF)', value: 'Defender' },
    { label: 'Midfielder (MF)', value: 'Midfielder' },
    { label: 'Forward (FW)', value: 'Forward' },
    { label: 'Striker (ST)', value: 'Striker' },
  ],
};

const sanitizeDecimalInput = (text: string) => {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

export const AdvancedFilterModal: React.FC<AdvancedFilterModalProps> = ({
  visible,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const {
    activeSportFilter,
    advancedFilters,
    setAdvancedFilters,
    athletes,
    searchQuery,
  } = useDiscovery();

  const [draftFilters, setDraftFilters] = useState<AdvancedAthleteFilters>(advancedFilters);

  // Sync draft with current when opened
  React.useEffect(() => {
    if (visible) {
      setDraftFilters(advancedFilters);
    }
  }, [visible, advancedFilters]);

  const matchingCount = useMemo(() => {
    return athletes
      .filter((athlete) => athleteHasSport(athlete, activeSportFilter))
      .map((athlete) => resolveAthleteForSport(athlete, activeSportFilter))
      .filter((athlete) => matchesAthleteFilters(athlete, draftFilters, searchQuery)).length;
  }, [athletes, activeSportFilter, draftFilters, searchQuery]);

  const handleApply = () => {
    setAdvancedFilters(draftFilters);
    onClose();
  };

  const handleReset = () => {
    const resetFilters: AdvancedAthleteFilters = {
      ...DEFAULT_ADVANCED_FILTERS,
      jerseyNumber: '',
      statThresholds: {},
      minHeightCm: '',
      maxHeightCm: '',
      minWeightKg: '',
      maxWeightKg: '',
      minVerticalCm: '',
      sortBy: getDefaultMetricForSport(activeSportFilter),
    };
    setDraftFilters(resetFilters);
    setAdvancedFilters(resetFilters);
  };

  const sportStatFilters = useMemo(
    () => getStatFiltersForSport(activeSportFilter),
    [activeSportFilter]
  );

  const updateStatThreshold = (key: string, value: string) => {
    const cleaned = sanitizeDecimalInput(value);
    setDraftFilters((prev) => ({
      ...prev,
      statThresholds: {
        ...(prev.statThresholds || {}),
        [key]: cleaned,
      },
    }));
  };

  const positions = useMemo(() => {
    const normSport = (activeSportFilter || '').toUpperCase().trim();
    const configured = (POSITION_OPTIONS as Record<string, { label: string; value: string }[]>)[normSport];
    if (configured) return configured;

    const detected = new Set<string>();
    athletes
      .filter((a) => (a.sport_category || '').toUpperCase().trim() === normSport)
      .forEach((a) => {
        const p = (a.position_tag || '').trim();
        if (p && p.toUpperCase() !== normSport) {
          detected.add(p);
        }
      });

    if (detected.size > 0) {
      return [
        { label: 'All', value: 'ALL' },
        ...Array.from(detected).map((pos) => ({ label: pos, value: pos })),
      ];
    }

    return [
      { label: 'All', value: 'ALL' },
      { label: 'Starters', value: 'Starter' },
      { label: 'Reserves', value: 'Reserve' },
    ];
  }, [activeSportFilter, athletes]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={modalStyles.overlay}>
        <Pressable style={modalStyles.backdrop} onPress={onClose} />
        <View style={[modalStyles.sheetContainer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          {/* Modal Header */}
          <View style={modalStyles.headerRow}>
            <View>
              <Text style={modalStyles.headerTitle}>ADVANCED FILTERS</Text>
              <Text style={modalStyles.headerSubtitle}>
                Filter {activeSportFilter.toLowerCase().replace(/_/g, ' ')} athletes
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <TouchableOpacity onPress={handleReset} activeOpacity={0.7}>
                <Text style={modalStyles.resetText}>Reset All</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose} style={modalStyles.closeButton} activeOpacity={0.7}>
                <Ionicons name="close" size={20} color="#94A3B8" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={modalStyles.scrollContent}>
            {/* 1. Sort & Rank Metric Section */}
            <View style={modalStyles.filterSection}>
              <Text style={modalStyles.sectionLabel}>SORT & RANK ATHLETES BY</Text>
              <View style={modalStyles.chipsWrap}>
                {(SPORT_METRICS[activeSportFilter] || SPORT_METRICS.BASKETBALL).map((m) => {
                  const defaultSort = getDefaultMetricForSport(activeSportFilter);
                  const isSelected = (draftFilters.sortBy || defaultSort) === m.key;
                  return (
                    <TouchableOpacity
                      key={m.key}
                      style={[modalStyles.chip, isSelected && modalStyles.chipActive]}
                      onPress={() => setDraftFilters((prev) => ({
                        ...prev,
                        sortBy: m.key,
                      }))}
                      activeOpacity={0.75}
                    >
                      <Text style={[modalStyles.chipText, isSelected && modalStyles.chipTextActive]}>
                        {m.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 2. Position Section */}
            <View style={modalStyles.filterSection}>
              <Text style={modalStyles.sectionLabel}>PLAYER POSITION</Text>
              <View style={modalStyles.chipsWrap}>
                {positions.map((pos) => {
                  const isSelected = draftFilters.position === pos.value;
                  return (
                    <TouchableOpacity
                      key={pos.value}
                      style={[modalStyles.chip, isSelected && modalStyles.chipActive]}
                      onPress={() => setDraftFilters((prev) => ({
                        ...prev,
                        position: prev.position === pos.value ? 'ALL' : pos.value,
                      }))}
                      activeOpacity={0.75}
                    >
                      <Text style={[modalStyles.chipText, isSelected && modalStyles.chipTextActive]}>
                        {pos.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Jersey Number Section */}
            <View style={modalStyles.filterSection}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={modalStyles.sectionLabel}>JERSEY NUMBER</Text>
                {draftFilters.jerseyNumber ? (
                  <TouchableOpacity
                    onPress={() => setDraftFilters((prev) => ({ ...prev, jerseyNumber: '' }))}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={{ color: '#38BDF8', fontSize: 12, fontWeight: '700' }}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={modalStyles.jerseyInputContainer}>
                <View style={modalStyles.jerseyHashBadge}>
                  <Text style={modalStyles.jerseyHashText}>#</Text>
                </View>
                <TextInput
                  style={modalStyles.jerseyInput}
                  placeholder="Enter jersey number (e.g. 23, 7)"
                  placeholderTextColor="#64748B"
                  value={draftFilters.jerseyNumber || ''}
                  onChangeText={(text) =>
                    setDraftFilters((prev) => ({ ...prev, jerseyNumber: text.replace(/^#/, '').trim() }))
                  }
                  keyboardType="numeric"
                  returnKeyType="done"
                  maxLength={4}
                />
                {draftFilters.jerseyNumber ? (
                  <TouchableOpacity
                    style={modalStyles.jerseyInputClear}
                    onPress={() => setDraftFilters((prev) => ({ ...prev, jerseyNumber: '' }))}
                  >
                    <Ionicons name="close-circle" size={18} color="#94A3B8" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* 3. Sport-Specific Stat Thresholds (Numeric Inputs) */}
            <View style={modalStyles.filterSection}>
              <Text style={modalStyles.sectionLabel}>
                {activeSportFilter.toUpperCase()} STAT THRESHOLDS
              </Text>
              <View style={modalStyles.statGrid}>
                {sportStatFilters.map((statDef) => {
                  const val = draftFilters.statThresholds?.[statDef.key] || '';
                  return (
                    <View key={statDef.key} style={modalStyles.statInputCard}>
                      <Text style={modalStyles.subSectionLabel} numberOfLines={1}>
                        {statDef.label}
                      </Text>
                      <View style={modalStyles.numericInputRow}>
                        <TextInput
                          style={modalStyles.numericInput}
                          placeholder={statDef.placeholder}
                          placeholderTextColor="#64748B"
                          value={val}
                          onChangeText={(text) => updateStatThreshold(statDef.key, text)}
                          keyboardType="decimal-pad"
                          returnKeyType="done"
                          maxLength={6}
                        />
                        {val ? (
                          <TouchableOpacity
                            onPress={() => updateStatThreshold(statDef.key, '')}
                            style={{ padding: 2, marginRight: 4 }}
                          >
                            <Ionicons name="close-circle" size={16} color="#94A3B8" />
                          </TouchableOpacity>
                        ) : null}
                        <Text style={modalStyles.unitBadge}>{statDef.unit}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* 4. Physical Traits (Numeric Inputs) */}
            <View style={modalStyles.filterSection}>
              <Text style={modalStyles.sectionLabel}>PHYSICAL TRAITS</Text>

              <View style={modalStyles.subSection}>
                <Text style={modalStyles.subSectionLabel}>Height (cm)</Text>
                <View style={modalStyles.rangeRow}>
                  <View style={modalStyles.numericInputRowFlex}>
                    <TextInput
                      style={modalStyles.numericInput}
                      placeholder="Min (e.g. 175)"
                      placeholderTextColor="#64748B"
                      value={draftFilters.minHeightCm || ''}
                      onChangeText={(t) =>
                        setDraftFilters((prev) => ({ ...prev, minHeightCm: sanitizeDecimalInput(t), heightRange: 'ALL' }))
                      }
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      maxLength={5}
                    />
                    <Text style={modalStyles.unitBadge}>cm</Text>
                  </View>
                  <Text style={modalStyles.rangeSeparator}>to</Text>
                  <View style={modalStyles.numericInputRowFlex}>
                    <TextInput
                      style={modalStyles.numericInput}
                      placeholder="Max (e.g. 205)"
                      placeholderTextColor="#64748B"
                      value={draftFilters.maxHeightCm || ''}
                      onChangeText={(t) =>
                        setDraftFilters((prev) => ({ ...prev, maxHeightCm: sanitizeDecimalInput(t), heightRange: 'ALL' }))
                      }
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      maxLength={5}
                    />
                    <Text style={modalStyles.unitBadge}>cm</Text>
                  </View>
                </View>
              </View>

              <View style={modalStyles.subSection}>
                <Text style={modalStyles.subSectionLabel}>Weight (kg)</Text>
                <View style={modalStyles.rangeRow}>
                  <View style={modalStyles.numericInputRowFlex}>
                    <TextInput
                      style={modalStyles.numericInput}
                      placeholder="Min (e.g. 65)"
                      placeholderTextColor="#64748B"
                      value={draftFilters.minWeightKg || ''}
                      onChangeText={(t) =>
                        setDraftFilters((prev) => ({ ...prev, minWeightKg: sanitizeDecimalInput(t), weightRange: 'ALL' }))
                      }
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      maxLength={5}
                    />
                    <Text style={modalStyles.unitBadge}>kg</Text>
                  </View>
                  <Text style={modalStyles.rangeSeparator}>to</Text>
                  <View style={modalStyles.numericInputRowFlex}>
                    <TextInput
                      style={modalStyles.numericInput}
                      placeholder="Max (e.g. 100)"
                      placeholderTextColor="#64748B"
                      value={draftFilters.maxWeightKg || ''}
                      onChangeText={(t) =>
                        setDraftFilters((prev) => ({ ...prev, maxWeightKg: sanitizeDecimalInput(t), weightRange: 'ALL' }))
                      }
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      maxLength={5}
                    />
                    <Text style={modalStyles.unitBadge}>kg</Text>
                  </View>
                </View>
              </View>

              <View style={modalStyles.subSection}>
                <Text style={modalStyles.subSectionLabel}>Min Vertical Leap (cm)</Text>
                <View style={modalStyles.numericInputRow}>
                  <TextInput
                    style={modalStyles.numericInput}
                    placeholder="e.g. 65"
                    placeholderTextColor="#64748B"
                    value={draftFilters.minVerticalCm || ''}
                    onChangeText={(t) =>
                      setDraftFilters((prev) => ({ ...prev, minVerticalCm: sanitizeDecimalInput(t) }))
                    }
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    maxLength={5}
                  />
                  {draftFilters.minVerticalCm ? (
                    <TouchableOpacity
                      onPress={() => setDraftFilters((prev) => ({ ...prev, minVerticalCm: '' }))}
                      style={{ padding: 2, marginRight: 4 }}
                    >
                      <Ionicons name="close-circle" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : null}
                  <Text style={modalStyles.unitBadge}>cm</Text>
                </View>
              </View>
            </View>
          </ScrollView>

          {/* Action Footer */}
          <View style={modalStyles.footerRow}>
            <TouchableOpacity style={modalStyles.clearButton} onPress={handleReset} activeOpacity={0.8}>
              <Text style={modalStyles.clearButtonText}>CLEAR</Text>
            </TouchableOpacity>

            <TouchableOpacity style={modalStyles.applyButton} onPress={handleApply} activeOpacity={0.85}>
              <Text style={modalStyles.applyButtonText}>
                SHOW RESULTS ({matchingCount})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const modalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: '#0F172A',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    maxHeight: '82%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  headerSubtitle: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
    textTransform: 'capitalize',
  },
  resetText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 20,
  },
  filterSection: {
    gap: 10,
  },
  sectionLabel: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  subSection: {
    gap: 8,
    marginTop: 4,
  },
  subSectionLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  chipActive: {
    backgroundColor: 'rgba(0, 200, 255, 0.15)',
    borderColor: '#00C8FF',
  },
  chipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#00C8FF',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  clearButton: {
    flex: 1,
    height: 46,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearButtonText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1,
  },
  applyButton: {
    flex: 2,
    height: 46,
    borderRadius: 8,
    backgroundColor: '#00C8FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyButtonText: {
    color: '#080F21',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
  jerseyInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 12,
    height: 44,
  },
  jerseyHashBadge: {
    marginRight: 8,
  },
  jerseyHashText: {
    color: '#00C8FF',
    fontSize: 16,
    fontWeight: '800',
  },
  jerseyInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 0,
  },
  jerseyInputClear: {
    padding: 4,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statInputCard: {
    width: '48%',
    gap: 6,
  },
  numericInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    height: 42,
  },
  numericInputRowFlex: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    height: 42,
  },
  numericInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 0,
  },
  unitBadge: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 6,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rangeSeparator: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
  },
});

export default AdvancedFilterModal;
