import React, { useMemo, useState } from 'react';
import {
  LandingFooter,
  LandingNavbar,
  LandingStyleInjector,
  PublicMatchCard,
  RevealOnScroll,
  buildSportFilterOptions,
  normalizeSportKey,
  usePublicLandingData,
  type PublicMatchStatus,
} from '../components/LandingShared';
import { matchesStyles as pageStyles } from '../styles/matches';

export const LandingMatchesPage: React.FC = () => {
  const { sports, matches, loading } = usePublicLandingData();
  const [selectedSport, setSelectedSport] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PublicMatchStatus>('ALL');

  const sportOptions = useMemo(() => buildSportFilterOptions(sports), [sports]);

  const filteredMatches = useMemo(() => {
    const targetKey = normalizeSportKey(selectedSport);
    return matches.filter((m) => {
      const sportOk =
        selectedSport === 'ALL' || normalizeSportKey(m.sport) === targetKey;
      const statusOk = statusFilter === 'ALL' || m.status === statusFilter;
      return sportOk && statusOk;
    });
  }, [matches, selectedSport, statusFilter]);

  return (
    <div style={pageStyles.pageShell}>
      <LandingStyleInjector />
      <LandingNavbar />
      <main style={pageStyles.mainGrow}>
        <section style={pageStyles.subpageHeader}>
          <RevealOnScroll style={pageStyles.container}>
            <span style={pageStyles.eyebrow}>INDIVIDUAL &amp; TEAM MATCHES</span>
            <h1 style={pageStyles.pageTitle}>Upcoming Matches &amp; Final Scores</h1>
            <p style={pageStyles.pageSubtitle}>
              Track upcoming schedules, final match scores, and official WIN / LOSS outcomes across
              every sport. Detailed player scoresheets remain private to Officials &amp; Coaches.
            </p>
          </RevealOnScroll>
        </section>

        <section style={pageStyles.contentSection}>
          <RevealOnScroll style={pageStyles.filterBar}>
            <div style={pageStyles.sportFilterRow}>
              {sportOptions.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSelectedSport(sp)}
                  style={{
                    ...pageStyles.sportPill,
                    ...(sp === selectedSport ? pageStyles.sportPillActive : {}),
                  }}
                >
                  {sp === 'ALL' ? 'All Sports' : sp}
                </button>
              ))}
            </div>

            <div style={pageStyles.tabRow}>
              {(['ALL', 'UPCOMING', 'FINAL'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  style={{
                    ...pageStyles.tabBtn,
                    ...(statusFilter === st ? pageStyles.tabBtnActive : {}),
                  }}
                >
                  {st === 'ALL' ? 'All' : st === 'UPCOMING' ? 'Upcoming' : 'Final'}
                </button>
              ))}
            </div>
          </RevealOnScroll>

          <div style={pageStyles.container}>
            {loading ? (
              <div style={pageStyles.emptyStateBox}>Loading matches across all sports...</div>
            ) : filteredMatches.length === 0 ? (
              <div style={pageStyles.emptyStateBox}>
                No matches found for the selected sport and status filter.
              </div>
            ) : (
              <div style={pageStyles.matchesGrid}>
                {filteredMatches.map((m) => (
                  <PublicMatchCard key={m.matchId} match={m} />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
};

export default LandingMatchesPage;
