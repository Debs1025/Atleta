import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ScanLine, Trophy, Users } from 'lucide-react';
import type { SportConfiguration } from '../../api/types';
import type { TournamentBracket } from '../../api/client2';
import {
  PublicMatchCard,
  RevealOnScroll,
  buildSportFilterOptions,
  getBracketSummaryMeta,
  normalizeSportKey,
  type PublicMatchSummary,
} from './LandingShared';
import { palette, platformStyles } from '../styles/shared';
import { heroStyles, splitStyles } from '../styles/home';

const AndroidIcon: React.FC = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    style={{ flexShrink: 0 }}
  >
    <path d="M17.523 15.3414C16.9531 15.3414 16.4911 14.8794 16.4911 14.3095C16.4911 13.7396 16.9531 13.2776 17.523 13.2776C18.0929 13.2776 18.5549 13.7396 18.5549 14.3095C18.5549 14.8794 18.0929 15.3414 17.523 15.3414ZM6.477 15.3414C5.9071 15.3414 5.4451 14.8794 5.4451 14.3095C5.4451 13.7396 5.9071 13.2776 6.477 13.2776C7.0469 13.2776 7.5089 13.7396 7.5089 14.3095C7.5089 14.8794 7.0469 15.3414 6.477 15.3414ZM17.8825 9.1704L19.9547 5.5812C20.0748 5.3731 20.0035 5.1072 19.7955 4.9871C19.5875 4.867 19.3215 4.9383 19.2014 5.1463L17.103 8.7809C15.5459 8.0706 13.8117 7.6742 12 7.6742C10.1883 7.6742 8.4541 8.0706 6.897 8.7809L4.7986 5.1463C4.6785 4.9383 4.4125 4.867 4.2045 4.9871C3.9965 5.1072 3.9252 5.3731 4.0453 5.5812L6.1175 9.1704C2.9999 10.8696 0.8712 14.0121 0.5625 17.705H23.4375C23.1288 14.0121 21.0001 10.8696 17.8825 9.1704Z" />
  </svg>
);

export const HeroSection: React.FC<{ sports: SportConfiguration[] }> = ({ sports }) => {
  const [apkNotice, setApkNotice] = useState<string | null>(null);

  const handleApkDownload = () => {
    setApkNotice(null);
    const apkUrl = (import.meta.env.VITE_ATLETA_APK_URL as string | undefined)?.trim();
    if (!apkUrl) {
      setApkNotice('Coach & Athlete APK download is currently unavailable.');
      return;
    }

    const link = document.createElement('a');
    link.href = apkUrl;
    link.setAttribute('download', '');
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <section style={heroStyles.section}>
      <RevealOnScroll style={heroStyles.inner}>
        <h1 style={heroStyles.headline}>
          Every Sport.{' '}
          <span style={heroStyles.accentWordWrap}>
            One Platform.
            <svg
              viewBox="0 0 280 14"
              fill="none"
              preserveAspectRatio="none"
              style={heroStyles.underlineSvg}
              aria-hidden="true"
            >
              <path
                d="M2 7.5C68 3 185 2 278 6.5"
                stroke={palette.gold}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M52 11.5C118 8.5 190 8.5 244 10.8"
                stroke={palette.royalBlue}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </h1>

        <p style={heroStyles.subtitle}>
          Digitize paper scoresheets, publish multi-sport tournament brackets, and follow verified
          match scores and mobile updates from one unified workspace.
        </p>

        <div style={heroStyles.ctaRow}>
          <button
            type="button"
            onClick={handleApkDownload}
            className="atleta-btn-navy"
            style={heroStyles.apkBtn}
          >
            <AndroidIcon />
            <span>Download Coach &amp; Athlete APK</span>
          </button>
        </div>

        {apkNotice && <p style={heroStyles.apkFeedback}>{apkNotice}</p>}

        {sports.length > 0 && (
          <div style={heroStyles.sportsStrip} aria-label="Supported sports">
            {sports.map((sport, index) => (
              <React.Fragment key={sport.sport_id || sport.sport_name}>
                {index > 0 && <span style={heroStyles.sportSeparator}>•</span>}
                <span>{sport.sport_name}</span>
              </React.Fragment>
            ))}
          </div>
        )}
      </RevealOnScroll>
    </section>
  );
};

type PillarKey = 'ocr' | 'brackets' | 'sports';

const PILLARS: Array<{
  key: PillarKey;
  title: string;
  desc: string;
  badge: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'ocr',
    title: 'OCR Scoresheet Digitization',
    desc: 'Capture printed or handwritten scoresheets and verify rosters against manual entry before publishing.',
    badge: 'OFFICIAL WEB',
    icon: <ScanLine size={18} />,
  },
  {
    key: 'brackets',
    title: 'Public Tournament Brackets',
    desc: 'Officials control when tournament brackets go public so fans see winners and round progress.',
    badge: 'BRACKET ENGINE',
    icon: <Trophy size={18} />,
  },
  {
    key: 'sports',
    title: 'Multi-Sport Roster & Score Tracking',
    desc: 'Supports team box scores and timed individual disciplines synced with Coach & Athlete mobile.',
    badge: 'ALL SPORTS',
    icon: <Users size={18} />,
  },
];

export const WebPlatformSection: React.FC<{
  sports: SportConfiguration[];
  matches: PublicMatchSummary[];
  bracketCount: number;
}> = ({ sports, matches, bracketCount }) => {
  const [activeKey, setActiveKey] = useState<PillarKey>('ocr');
  const activePillar = PILLARS.find((p) => p.key === activeKey) || PILLARS[0];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const idx = PILLARS.findIndex((p) => p.key === activeKey);
      const next = PILLARS[(idx + 1) % PILLARS.length];
      setActiveKey(next.key);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeKey]);

  const completedCount = matches.filter((m) => m.status === 'FINAL').length;
  const upcomingCount = matches.filter((m) => m.status === 'UPCOMING').length;

  return (
    <section id="features" style={platformStyles.section}>
      <RevealOnScroll style={platformStyles.inner}>
        <div style={platformStyles.headerBlock}>
          <div>
            <h2 style={platformStyles.heading}>Built for officials. Clear for everyone.</h2>
            <p style={platformStyles.subHeading}>
              One workflow from match officiating to public scores—keeping detailed player
              scoresheets private while sharing official outcomes.
            </p>
          </div>
        </div>

        <div className="atleta-showcase-grid" style={platformStyles.showcaseGrid}>
          <div style={platformStyles.pillarList}>
            {PILLARS.map((pillar) => {
              const isActive = pillar.key === activeKey;
              return (
                <button
                  key={pillar.key}
                  type="button"
                  onClick={() => setActiveKey(pillar.key)}
                  className="atleta-pillar-btn"
                  style={{
                    ...platformStyles.pillarBtn,
                    ...(isActive ? platformStyles.pillarBtnActive : {}),
                  }}
                >
                  <div
                    className="atleta-pillar-icon"
                    style={{
                      ...platformStyles.pillarIconBox,
                      ...(isActive ? platformStyles.pillarIconBoxActive : {}),
                    }}
                  >
                    {pillar.icon}
                  </div>
                  <div>
                    <h3 style={platformStyles.pillarTitle}>{pillar.title}</h3>
                    <p style={platformStyles.pillarDesc}>{pillar.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div style={platformStyles.previewCard}>
            <div key={activeKey} className="atleta-panel-swap">
              <div style={platformStyles.previewTopBar}>
                <h3 style={platformStyles.previewTitle}>{activePillar.title}</h3>
                <span style={platformStyles.previewBadge}>{activePillar.badge}</span>
              </div>

              {activeKey === 'ocr' && (
                <div style={platformStyles.previewList}>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Manual &amp; OCR Verification</div>
                      <div style={platformStyles.previewRowSub}>
                        Compare manual rosters with scanned scoresheets before certification
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>VERIFIED</span>
                  </div>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Privacy-First Public Display</div>
                      <div style={platformStyles.previewRowSub}>
                        Full scoresheets remain in Official &amp; Admin portals only
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>SCORE ONLY</span>
                  </div>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Logged Official Matches</div>
                      <div style={platformStyles.previewRowSub}>
                        Synced directly from verified tournament schedules and entries
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>{matches.length} TOTAL</span>
                  </div>
                </div>
              )}

              {activeKey === 'brackets' && (
                <div style={platformStyles.previewList}>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Published Brackets</div>
                      <div style={platformStyles.previewRowSub}>
                        Automatic winner advancement across Quarterfinals, Semifinals, and Finals
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>{bracketCount} ACTIVE</span>
                  </div>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Completed Results</div>
                      <div style={platformStyles.previewRowSub}>
                        Displays team score totals and official WIN / LOSS outcomes
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>{completedCount} FINAL</span>
                  </div>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Upcoming Fixtures</div>
                      <div style={platformStyles.previewRowSub}>
                        Publicly listed match schedules across active sport divisions
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>{upcomingCount} UPCOMING</span>
                  </div>
                </div>
              )}

              {activeKey === 'sports' && (
                <div style={platformStyles.previewList}>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Configured Disciplines</div>
                      <div style={platformStyles.previewRowSub}>
                        {sports.length > 0
                          ? sports.map((s) => s.sport_name).join(', ')
                          : 'Sport catalog loaded from ATLETA directory'}
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>{sports.length} SPORTS</span>
                  </div>
                  <div style={platformStyles.previewRow}>
                    <div>
                      <div style={platformStyles.previewRowLabel}>Coach &amp; Athlete Sync</div>
                      <div style={platformStyles.previewRowSub}>
                        Mobile APK receives upcoming schedules, rosters, and final score updates
                      </div>
                    </div>
                    <span style={platformStyles.previewTag}>ANDROID APK</span>
                  </div>
                </div>
              )}
            </div>

            <div style={platformStyles.previewFooterNote}>
              <span>Real-time ATLETA Web workspace</span>
              <span>Only final scores &amp; win/loss shown publicly</span>
            </div>
          </div>
        </div>
      </RevealOnScroll>
    </section>
  );
};

export const MobileMatchesSplitSection: React.FC<{
  sports: SportConfiguration[];
  matches: PublicMatchSummary[];
  brackets: TournamentBracket[];
  loading: boolean;
}> = ({ sports, matches, brackets, loading }) => {
  const [activeTab, setActiveTab] = useState<'matches' | 'brackets'>('matches');
  const [selectedSport, setSelectedSport] = useState<string>('ALL');

  const sportOptions = useMemo(() => buildSportFilterOptions(sports), [sports]);

  const filteredMatches = useMemo(() => {
    const targetKey = normalizeSportKey(selectedSport);
    const list =
      selectedSport === 'ALL'
        ? matches
        : matches.filter((m) => normalizeSportKey(m.sport) === targetKey);
    return list.slice(0, 4);
  }, [matches, selectedSport]);

  const filteredBrackets = useMemo(() => {
    const targetKey = normalizeSportKey(selectedSport);
    const list =
      selectedSport === 'ALL'
        ? brackets
        : brackets.filter((b) => normalizeSportKey(b.sport_type || '') === targetKey);
    return list.slice(0, 3);
  }, [brackets, selectedSport]);

  const phonePreviewMatches = matches.slice(0, 2);

  return (
    <section style={splitStyles.section}>
      <RevealOnScroll style={splitStyles.inner}>
        <div className="atleta-split-grid" style={splitStyles.splitGrid}>
          {/* LEFT: Phone Mockup over Concentric Rings */}
          <div style={splitStyles.phoneColumn}>
            <div style={splitStyles.ringsBackdrop}>
              <div style={splitStyles.ringOuter} />
              <div style={splitStyles.ringMiddle} />
              <div style={splitStyles.ringInner} />

              <div style={splitStyles.phoneFrame}>
                <div style={splitStyles.phoneTopBar}>
                  <span style={splitStyles.phoneBrand}>ATLETA</span>
                  <span style={splitStyles.phoneRolePill}>COACH &amp; ATHLETE</span>
                </div>

                <div style={splitStyles.phoneBody}>
                  <div style={splitStyles.phoneFeedLabel}>Match Feed</div>

                  {phonePreviewMatches.length > 0 ? (
                    phonePreviewMatches.map((m) => (
                      <div key={`phone_${m.matchId}`} style={splitStyles.phoneMatchCard}>
                        <div style={splitStyles.phoneCardHead}>
                          <span style={splitStyles.phoneCardSport}>{m.sport}</span>
                          <span style={splitStyles.phoneStatusBadge}>{m.status}</span>
                        </div>
                        <div style={splitStyles.phoneScoreRow}>
                          <span style={splitStyles.phoneTeamName}>{m.homeTeam}</span>
                          <span style={splitStyles.phoneScoreVal}>
                            {m.homeScore} - {m.awayScore}
                          </span>
                          <span style={splitStyles.phoneTeamNameRight}>{m.awayTeam}</span>
                        </div>
                        <div style={splitStyles.phoneResultRow}>
                          {m.winnerSide === 'home' ? (
                            <>
                              <span style={splitStyles.winPill}>WIN</span>
                              <span style={splitStyles.lossPill}>LOSS</span>
                            </>
                          ) : m.winnerSide === 'away' ? (
                            <>
                              <span style={splitStyles.lossPill}>LOSS</span>
                              <span style={splitStyles.winPill}>WIN</span>
                            </>
                          ) : (
                            <span style={splitStyles.phoneDateText}>{m.dateLabel}</span>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={splitStyles.phoneMatchCard}>
                      <div style={splitStyles.phoneCardHead}>
                        <span style={splitStyles.phoneCardSport}>MOBILE COMPANION</span>
                        <span style={splitStyles.phoneStatusBadge}>READY</span>
                      </div>
                      <div style={splitStyles.phoneEmptyText}>
                        {loading
                          ? 'Syncing latest match updates...'
                          : 'Upcoming schedules and verified results appear here automatically.'}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <p style={splitStyles.phoneCaption}>
              Android companion view — Coaches &amp; Athletes receive verified match scores and schedules
            </p>
          </div>

          {/* RIGHT: Upcoming Matches & Public Brackets */}
          <div style={splitStyles.rightColumn}>
            <div style={splitStyles.rightHeader}>
              <div>
                <h2 style={splitStyles.rightTitle}>Upcoming Matches &amp; Brackets</h2>
                <p style={splitStyles.rightSubtitle}>
                  Public schedule, final scores, and win/loss outcomes across all available sports.
                </p>
              </div>

              <div style={splitStyles.tabRow}>
                <button
                  type="button"
                  onClick={() => setActiveTab('matches')}
                  style={{
                    ...splitStyles.tabBtn,
                    ...(activeTab === 'matches' ? splitStyles.tabBtnActive : {}),
                  }}
                >
                  Matches
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('brackets')}
                  style={{
                    ...splitStyles.tabBtn,
                    ...(activeTab === 'brackets' ? splitStyles.tabBtnActive : {}),
                  }}
                >
                  Brackets
                </button>
              </div>
            </div>

            <div style={splitStyles.sportFilterRow}>
              {sportOptions.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSelectedSport(sp)}
                  style={{
                    ...splitStyles.sportPill,
                    ...(sp === selectedSport ? splitStyles.sportPillActive : {}),
                  }}
                >
                  {sp === 'ALL' ? 'All Sports' : sp}
                </button>
              ))}
            </div>

            {loading ? (
              <div style={splitStyles.emptyStateBox}>Loading match and bracket records...</div>
            ) : activeTab === 'matches' ? (
              filteredMatches.length > 0 ? (
                <div style={splitStyles.matchesGrid}>
                  {filteredMatches.map((m) => (
                    <PublicMatchCard key={m.matchId} match={m} />
                  ))}
                </div>
              ) : (
                <div style={splitStyles.emptyStateBox}>
                  No matches found for {selectedSport === 'ALL' ? 'any sport' : selectedSport} yet.
                </div>
              )
            ) : filteredBrackets.length > 0 ? (
              <div style={splitStyles.matchesGrid}>
                {filteredBrackets.map((b) => {
                  const meta = getBracketSummaryMeta(b);
                  return (
                    <Link
                      key={b.bracket_id}
                      to={`/public-tournaments?bracket=${encodeURIComponent(b.bracket_id)}`}
                      className="atleta-match-card"
                      style={{ ...splitStyles.matchCard, ...splitStyles.bracketCardLink }}
                    >
                      <div style={splitStyles.matchCardTop}>
                        <span style={splitStyles.sportTag}>{b.sport_type}</span>
                        <span
                          style={
                            b.status === 'Completed'
                              ? splitStyles.statusBadgeFinal
                              : splitStyles.statusBadgeOngoing
                          }
                        >
                          {b.status === 'Completed' ? 'COMPLETED' : 'ONGOING'}
                        </span>
                      </div>
                      <div style={splitStyles.bracketCardTitle}>{b.tournament_name}</div>
                      <div style={splitStyles.bracketCardMeta}>
                        {meta.formatLabel} • {meta.totalRounds} Rounds • {meta.totalMatches} Matches
                      </div>
                      {b.champion_team && (
                        <div>
                          <span style={splitStyles.winPill}>CHAMPION: {b.champion_team}</span>
                        </div>
                      )}
                      <div style={splitStyles.bracketViewPrompt}>
                        <span>View Bracket</span>
                        <ArrowRight size={13} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div style={splitStyles.emptyStateBox}>
                No public tournament brackets are currently shared.
              </div>
            )}

            <div style={splitStyles.viewMoreRow}>
              <Link to="/public-matches" style={splitStyles.viewMoreLink}>
                <span>All Matches</span>
                <ArrowRight size={14} />
              </Link>
              <Link to="/public-tournaments" style={splitStyles.viewMoreLink}>
                <span>All Tournaments</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </RevealOnScroll>
    </section>
  );
};
