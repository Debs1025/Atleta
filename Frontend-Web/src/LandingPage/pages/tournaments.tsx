import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Award, ChevronRight, Trophy } from 'lucide-react';
import {
  LandingFooter,
  LandingNavbar,
  LandingStyleInjector,
  RevealOnScroll,
  buildSportFilterOptions,
  getBracketSummaryMeta,
  normalizeSportKey,
  usePublicLandingData,
} from '../components/LandingShared';
import { tournamentsStyles as pageStyles } from '../styles/tournaments';

export const LandingTournamentsPage: React.FC = () => {
  const { sports, brackets, loading } = usePublicLandingData();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedSport, setSelectedSport] = useState<string>('ALL');

  const selectedBracketId = searchParams.get('bracket');

  const sportOptions = useMemo(() => buildSportFilterOptions(sports), [sports]);

  const filteredBrackets = useMemo(() => {
    if (selectedSport === 'ALL') return brackets;
    const targetKey = normalizeSportKey(selectedSport);
    return brackets.filter((b) => normalizeSportKey(b.sport_type || '') === targetKey);
  }, [brackets, selectedSport]);

  const selectedBracket = useMemo(() => {
    if (!selectedBracketId) return null;
    return brackets.find((b) => b.bracket_id === selectedBracketId) || null;
  }, [brackets, selectedBracketId]);

  const openBracket = (bracketId: string) => {
    setSearchParams({ bracket: bracketId });
  };

  const closeBracket = () => {
    setSearchParams({});
  };

  return (
    <div style={pageStyles.pageShell}>
      <LandingStyleInjector />
      <LandingNavbar />
      <main style={pageStyles.mainGrow}>
        <section style={pageStyles.subpageHeader}>
          <RevealOnScroll style={pageStyles.container}>
            <span style={pageStyles.eyebrow}>PUBLIC BRACKETS</span>
            <h1 style={pageStyles.pageTitle}>Tournament Brackets &amp; Standings</h1>
            <p style={pageStyles.pageSubtitle}>
              Tournament brackets shared by event officials—select any tournament to inspect
              round matchups, scores, and WIN / LOSS outcomes without private scoresheets.
            </p>
          </RevealOnScroll>
        </section>

        <section style={pageStyles.contentSection}>
          {selectedBracket ? (
            <>
              <div style={pageStyles.detailToolbar}>
                <button type="button" onClick={closeBracket} style={pageStyles.backBtn}>
                  <ArrowLeft size={15} />
                  <span>All Public Tournaments</span>
                </button>
              </div>

              {(() => {
                const meta = getBracketSummaryMeta(selectedBracket);
                return (
                  <div style={pageStyles.detailWrap}>
                    <div style={pageStyles.summaryBar}>
                      <div style={pageStyles.summaryLeft}>
                        <span style={pageStyles.formatBadge}>{meta.formatLabel}</span>
                        <span style={pageStyles.sportTag}>{selectedBracket.sport_type}</span>
                        <span style={pageStyles.summaryTitle}>{selectedBracket.tournament_name}</span>
                        <span style={pageStyles.summarySub}>
                          {meta.totalTeams} Teams • {meta.totalRounds} Rounds
                        </span>
                        <span
                          style={
                            selectedBracket.status === 'Completed'
                              ? pageStyles.statusBadgeFinal
                              : pageStyles.statusBadgeOngoing
                          }
                        >
                          {selectedBracket.status === 'Completed' ? 'COMPLETED' : 'ONGOING'}
                        </span>
                      </div>
                      {selectedBracket.champion_team && (
                        <div style={pageStyles.championBadge}>
                          <Award size={15} />
                          <span>CHAMPION: {selectedBracket.champion_team}</span>
                        </div>
                      )}
                    </div>

                    <div style={pageStyles.stagesGrid}>
                      {selectedBracket.stages.map((stage, stageIdx) => (
                        <div key={stage.round_number ?? stageIdx} style={pageStyles.stageCol}>
                          <div style={pageStyles.stageHeader}>
                            <div style={pageStyles.stageHeaderLeft}>
                              <span style={pageStyles.stageNum}>{stageIdx + 1}</span>
                              <span style={pageStyles.stageName}>
                                {stage.stage_name.toUpperCase()}
                              </span>
                            </div>
                            <span style={pageStyles.stageMatchCount}>
                              {stage.matches.length}{' '}
                              {stage.matches.length === 1 ? 'Match' : 'Matches'}
                            </span>
                          </div>

                          <div style={pageStyles.matchesCol}>
                            {stage.matches.map((slot, idx) => {
                              const hName = slot.home_team?.team_name || 'TBD';
                              const aName = slot.away_team?.team_name || 'TBD';
                              const done =
                                slot.status === 'COMPLETED' && Boolean(slot.winner_team_name);
                              const hWin = done && slot.winner_team_name === hName;
                              const aWin = done && slot.winner_team_name === aName;

                              const renderSlotRow = (
                                name: string,
                                seed: number | undefined,
                                score: number | undefined,
                                isWinner: boolean
                              ) => {
                                const display =
                                  name === 'BYE' || name === 'No Opponent' ? 'No Opponent' : name;
                                const isTbd = display.includes('TBD');
                                return (
                                  <div
                                    style={{
                                      ...pageStyles.bracketTeamRow,
                                      ...(isWinner ? pageStyles.bracketTeamRowWinner : {}),
                                    }}
                                  >
                                    <div style={pageStyles.bracketTeamLeft}>
                                      <span style={pageStyles.bracketTeamSeed}>
                                        #{seed ?? '-'}
                                      </span>
                                      <span
                                        style={{
                                          ...pageStyles.bracketTeamName,
                                          ...(isWinner ? pageStyles.bracketTeamNameWinner : {}),
                                          ...(isTbd ? pageStyles.bracketTeamNameTbd : {}),
                                        }}
                                      >
                                        {display}
                                      </span>
                                    </div>
                                    <div style={pageStyles.bracketScoreArea}>
                                      {score !== undefined && (
                                        <span
                                          style={{
                                            ...pageStyles.bracketScoreBadge,
                                            ...(isWinner
                                              ? pageStyles.bracketScoreBadgeWinner
                                              : {}),
                                          }}
                                        >
                                          {score}
                                        </span>
                                      )}
                                      {done && (
                                        <span
                                          style={{
                                            ...pageStyles.bracketWlBadge,
                                            ...(isWinner ? pageStyles.bracketWlBadgeWinner : {}),
                                          }}
                                        >
                                          {isWinner ? 'W' : 'L'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              };

                              return (
                                <div
                                  key={slot.match_id}
                                  style={{
                                    ...pageStyles.bracketMatchCard,
                                    ...(done ? pageStyles.bracketMatchCardDone : {}),
                                  }}
                                >
                                  <div style={pageStyles.bracketMatchMeta}>
                                    <span style={pageStyles.bracketMatchIndex}>
                                      MATCH #{idx + 1}
                                    </span>
                                    {done && <span style={pageStyles.statusPillDone}>COMPLETED</span>}
                                  </div>
                                  {renderSlotRow(hName, slot.home_team?.seed, slot.home_team?.score, hWin)}
                                  {renderSlotRow(aName, slot.away_team?.seed, slot.away_team?.score, aWin)}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      <div style={pageStyles.championCol}>
                        <div style={pageStyles.championHeaderBadge}>
                          <Trophy size={14} color="#854D0E" />
                          <span>CHAMPION</span>
                        </div>
                        <div style={pageStyles.trophyCircle}>
                          <Trophy size={38} color="#D4AF37" />
                        </div>
                        <div>
                          <span style={pageStyles.trophyLabel}>TOURNAMENT CHAMPION</span>
                          <h3
                            style={{
                              ...pageStyles.championTeamName,
                              ...(selectedBracket.champion_team
                                ? pageStyles.championTeamNameWon
                                : {}),
                            }}
                          >
                            {selectedBracket.champion_team || 'UNDECIDED'}
                          </h3>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          ) : (
            <>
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
              </RevealOnScroll>

              <div style={pageStyles.container}>
                {loading ? (
                  <div style={pageStyles.emptyStateBox}>Loading tournament brackets...</div>
                ) : filteredBrackets.length === 0 ? (
                  <div style={pageStyles.emptyStateBox}>
                    No public tournament brackets are available right now. Tournaments appear here
                    once an official turns Public sharing ON.
                  </div>
                ) : (
                  <div style={pageStyles.grid3}>
                    {filteredBrackets.map((b) => {
                      const meta = getBracketSummaryMeta(b);
                      return (
                        <button
                          key={b.bracket_id}
                          type="button"
                          onClick={() => openBracket(b.bracket_id)}
                          className="atleta-match-card"
                          style={pageStyles.bracketCard}
                        >
                          <div style={pageStyles.matchCardTop}>
                            <span style={pageStyles.sportTag}>{b.sport_type}</span>
                            <span
                              style={
                                b.status === 'Completed'
                                  ? pageStyles.statusBadgeFinal
                                  : pageStyles.statusBadgeOngoing
                              }
                            >
                              {b.status === 'Completed' ? 'COMPLETED' : 'ONGOING'}
                            </span>
                          </div>

                          <h2 style={pageStyles.bracketTitle}>{b.tournament_name}</h2>

                          <div style={pageStyles.bracketMetaRow}>
                            <span style={pageStyles.bracketMetaItem}>
                              <Trophy size={13} />
                              {meta.totalTeams} Teams • {meta.totalMatches}{' '}
                              {meta.totalMatches === 1 ? 'Match' : 'Matches'}
                            </span>
                            <span style={pageStyles.bracketMetaItem}>{meta.formatLabel}</span>
                          </div>

                          {b.division && (
                            <div style={pageStyles.bracketMetaRow}>
                              <span>Division: {b.division}</span>
                            </div>
                          )}

                          {b.champion_team && (
                            <div>
                              <span style={pageStyles.winPill}>
                                CHAMPION: {b.champion_team}
                              </span>
                            </div>
                          )}

                          <div style={pageStyles.bracketCardFooter}>
                            <span style={pageStyles.viewBracketAction}>
                              <span>VIEW BRACKET</span>
                              <ChevronRight size={14} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      <LandingFooter />
    </div>
  );
};

export default LandingTournamentsPage;
