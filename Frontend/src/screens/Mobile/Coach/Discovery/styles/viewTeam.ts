import { StyleSheet, Platform } from 'react-native';

const fontPlatform = Platform.select({
  ios: 'System',
  android: 'sans-serif-medium',
  default: 'sans-serif',
});

export const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#080F21',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#080F21',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
    fontFamily: fontPlatform,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 90,
  },

  // Simple centered Team Header Block (matches TeamDetails.tsx)
  teamHeaderBlock: {
    alignItems: 'center',
    marginBottom: 22,
  },
  iconBadgeBox: {
    width: 78,
    height: 78,
    borderRadius: 18,
    backgroundColor: '#111C35',
    borderWidth: 1,
    borderColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    overflow: 'hidden',
  },
  teamTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 4,
    fontFamily: fontPlatform,
  },
  divisionTag: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
    marginBottom: 10,
  },
  teamDescription: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 10,
  },

  // Clean Flat Stats Row
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#111C35',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  statLabel: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 5,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  statValueAccent: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '800',
  },

  // Section Headers (matches TeamDetails.tsx)
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  sectionMeta: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },

  // Simple Coach Card
  coachCard: {
    backgroundColor: '#111C35',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 15,
    marginBottom: 24,
  },
  coachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  coachAvatar: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  coachInitials: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '800',
  },
  coachName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  coachSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  coachExp: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  coachQuote: {
    color: '#94A3B8',
    fontSize: 12.5,
    fontStyle: 'italic',
    lineHeight: 18,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },

  // Clean Roster Cards (matches Discovery Players cards)
  rosterCard: {
    backgroundColor: '#111C35',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
    marginBottom: 10,
  },
  rosterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  playerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  playerAvatarText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '800',
  },
  playerName: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    fontFamily: fontPlatform,
  },
  playerPosition: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  ovrText: {
    color: '#38BDF8',
    fontSize: 14,
    fontWeight: '800',
  },
  ovrSub: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
  },
  rosterStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  rosterStatCell: {
    flex: 1,
  },
  rosterStatLabel: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
  },
  rosterStatValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },

  // Clean Recent Matches / Meets List
  matchCard: {
    backgroundColor: '#111C35',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  matchTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  matchSub: {
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 3,
  },
  matchResultText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '800',
  },

  emptyBox: {
    padding: 20,
    alignItems: 'center',
    backgroundColor: '#111C35',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 18,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 13,
  },
});

export default styles;
