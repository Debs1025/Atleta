import React from 'react';

export const palette = {
  navy: '#0B132B',
  navyDeep: '#070D1F',
  royalBlue: '#1D4ED8',
  royalBlueLight: '#2563EB',
  cyan: '#00C8FF',
  gold: '#EAB308',
  teal: '#14B8A6',
  emerald: '#10B981',
  crimson: '#E11D48',
  slate900: '#0F172A',
  slate600: '#475569',
  slate500: '#64748B',
  slate400: '#94A3B8',
  border: '#E2E8F0',
  surfaceLight: '#F8FAFC',
  white: '#FFFFFF',
};

export const LANDING_ANIMATION_CSS = `
.atleta-reveal {
  opacity: 0;
  transform: translateY(14px);
  transition: opacity 0.55s cubic-bezier(0.16, 1, 0.3, 1),
              transform 0.55s cubic-bezier(0.16, 1, 0.3, 1);
  will-change: opacity, transform;
}
.atleta-reveal.is-visible {
  opacity: 1;
  transform: translateY(0);
}
.atleta-nav-link {
  transition: color 0.16s ease;
}
.atleta-nav-link:hover {
  color: #1D4ED8 !important;
}
.atleta-btn-navy {
  transition: background-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
}
.atleta-btn-navy:hover {
  background-color: #162447 !important;
  transform: translateY(-1px);
  box-shadow: 0 8px 20px rgba(11, 19, 43, 0.18) !important;
}
.atleta-btn-outline {
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.16s ease;
}
.atleta-btn-outline:hover {
  border-color: #0B132B !important;
  background-color: #F8FAFC !important;
  transform: translateY(-1px);
}
.atleta-pillar-btn {
  transition: background-color 0.28s ease, border-color 0.28s ease, transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}
.atleta-pillar-btn:hover {
  background-color: rgba(255, 255, 255, 0.12) !important;
}
.atleta-pillar-icon {
  transition: background-color 0.28s ease, color 0.28s ease, transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes atletaPanelSwap {
  0% {
    opacity: 0;
    transform: translateY(6px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}
.atleta-panel-swap {
  animation: atletaPanelSwap 0.28s cubic-bezier(0.16, 1, 0.3, 1);
}
.atleta-match-card {
  transition: border-color 0.16s ease, transform 0.16s ease;
}
.atleta-match-card:hover {
  border-color: #1D4ED8 !important;
  transform: translateY(-1px);
}
@media (max-width: 960px) {
  .atleta-split-grid,
  .atleta-showcase-grid {
    grid-template-columns: 1fr !important;
  }
  .atleta-nav-center {
    display: none !important;
  }
  .atleta-mobile-nav {
    display: flex !important;
  }
}
`;

export const BASE_FONT = "'Outfit', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
export const BODY_FONT = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
export const MONO_FONT = "'JetBrains Mono', monospace";

export const navStyles: Record<string, React.CSSProperties> = {
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 60,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    backdropFilter: 'blur(10px)',
    borderBottom: `1px solid ${palette.border}`,
    fontFamily: BASE_FONT,
  },
  inner: {
    maxWidth: '1200px',
    margin: '0 auto',
    height: '68px',
    padding: '0 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '20px',
  },
  logo: {
    fontSize: '21px',
    fontWeight: 900,
    letterSpacing: '0.24em',
    color: palette.navy,
    textDecoration: 'none',
    display: 'inline-flex',
    alignItems: 'flex-start',
    lineHeight: 1,
    flexShrink: 0,
  },
  logoSup: {
    fontSize: '10px',
    fontWeight: 800,
    verticalAlign: 'super',
    marginLeft: '3px',
    letterSpacing: '0.06em',
    color: palette.navy,
  },
  navCenter: {
    display: 'flex',
    alignItems: 'center',
    gap: '32px',
  },
  navLink: {
    fontSize: '14px',
    fontWeight: 600,
    color: palette.slate600,
    textDecoration: 'none',
    padding: '6px 2px',
    borderBottom: '2px solid transparent',
  },
  navLinkActive: {
    color: palette.navy,
    fontWeight: 700,
    borderBottom: `2px solid ${palette.royalBlue}`,
  },
  loginBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '9px 22px',
    borderRadius: '9999px',
    backgroundColor: palette.navy,
    color: palette.white,
    fontSize: '13px',
    fontWeight: 700,
    letterSpacing: '0.02em',
    textDecoration: 'none',
    border: `1px solid ${palette.navy}`,
    flexShrink: 0,
  },
  mobileSubNav: {
    display: 'none',
    borderTop: `1px solid ${palette.border}`,
    padding: '8px 16px',
    gap: '16px',
    justifyContent: 'center',
    backgroundColor: palette.white,
  },
};

export const footerStyles: Record<string, React.CSSProperties> = {
  footer: {
    width: '100%',
    backgroundColor: palette.white,
    borderTop: `1px solid ${palette.border}`,
    padding: '32px 24px',
    fontFamily: BODY_FONT,
  },
  inner: {
    maxWidth: '1200px',
    margin: '0 auto',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '16px',
  },
  brandCluster: {
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
  },
  logo: {
    fontSize: '17px',
    fontWeight: 900,
    letterSpacing: '0.22em',
    color: palette.navy,
    textDecoration: 'none',
  },
  logoSup: {
    fontSize: '9px',
    fontWeight: 800,
    verticalAlign: 'super',
    marginLeft: '2px',
  },
  copyText: {
    fontSize: '13px',
    color: palette.slate500,
    margin: 0,
  },
  linksRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '22px',
  },
  link: {
    fontSize: '13px',
    fontWeight: 600,
    color: palette.slate600,
    textDecoration: 'none',
  },
};

export const sharedCardStyles: Record<string, React.CSSProperties> = {
  matchesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
    gap: '12px',
  },
  matchCard: {
    backgroundColor: palette.white,
    border: `1px solid ${palette.border}`,
    borderRadius: '12px',
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  matchCardTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  sportTag: {
    fontSize: '11px',
    fontWeight: 700,
    color: palette.royalBlue,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  statusBadgeFinal: {
    fontSize: '10px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: 'rgba(11, 19, 43, 0.08)',
    color: palette.navy,
    fontFamily: MONO_FONT,
  },
  statusBadgeUpcoming: {
    fontSize: '10px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: 'rgba(234, 179, 8, 0.16)',
    color: '#A16207',
    fontFamily: MONO_FONT,
  },
  statusBadgeOngoing: {
    fontSize: '10px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: 'rgba(20, 184, 166, 0.14)',
    color: '#0F766E',
    fontFamily: MONO_FONT,
  },
  teamRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
  },
  teamName: {
    fontSize: '13.5px',
    fontWeight: 700,
    color: palette.navy,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flex: 1,
  },
  teamRightCluster: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    flexShrink: 0,
  },
  scoreNum: {
    fontSize: '15px',
    fontWeight: 800,
    color: palette.navy,
    fontFamily: MONO_FONT,
  },
  winPill: {
    fontSize: '9.5px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: palette.emerald,
    color: palette.white,
    fontFamily: MONO_FONT,
  },
  lossPill: {
    fontSize: '9.5px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: '#E2E8F0',
    color: palette.slate600,
    fontFamily: MONO_FONT,
  },
  drawPill: {
    fontSize: '9.5px',
    fontWeight: 800,
    padding: '2px 7px',
    borderRadius: '9999px',
    backgroundColor: palette.gold,
    color: palette.navy,
    fontFamily: MONO_FONT,
  },
  matchCardMeta: {
    borderTop: '1px solid #F1F5F9',
    paddingTop: '8px',
    fontSize: '11.5px',
    color: palette.slate500,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    fontFamily: BODY_FONT,
  },
  tabRow: {
    display: 'inline-flex',
    borderRadius: '10px',
    padding: '3px',
    backgroundColor: palette.white,
    border: `1px solid ${palette.border}`,
    gap: '4px',
  },
  tabBtn: {
    padding: '7px 14px',
    borderRadius: '7px',
    border: 'none',
    backgroundColor: 'transparent',
    color: palette.slate600,
    fontSize: '12.5px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  tabBtnActive: {
    backgroundColor: palette.navy,
    color: palette.white,
  },
  sportFilterRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  sportPill: {
    padding: '6px 13px',
    borderRadius: '9999px',
    border: `1px solid ${palette.border}`,
    backgroundColor: palette.white,
    color: palette.slate600,
    fontSize: '12px',
    fontWeight: 600,
    cursor: 'pointer',
  },
  sportPillActive: {
    backgroundColor: palette.royalBlue,
    borderColor: palette.royalBlue,
    color: palette.white,
    fontWeight: 700,
  },
  emptyStateBox: {
    backgroundColor: palette.white,
    border: '1px dashed #CBD5E1',
    borderRadius: '12px',
    padding: '28px 20px',
    textAlign: 'center',
    color: palette.slate600,
    fontSize: '13.5px',
    fontFamily: BODY_FONT,
  },
};

export const commonPageStyles: Record<string, React.CSSProperties> = {
  pageShell: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: palette.white,
    color: palette.navy,
    fontFamily: BASE_FONT,
  },
  mainGrow: {
    flex: 1,
  },
  subpageHeader: {
    backgroundColor: palette.white,
    borderBottom: `1px solid ${palette.border}`,
    padding: '48px 24px 36px',
  },
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
    padding: '0 24px',
  },
  eyebrow: {
    display: 'inline-block',
    fontSize: '11px',
    fontWeight: 800,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: palette.royalBlue,
    marginBottom: '8px',
    fontFamily: MONO_FONT,
  },
  pageTitle: {
    margin: '0 0 10px',
    fontSize: 'clamp(28px, 4vw, 38px)',
    fontWeight: 800,
    color: palette.navy,
    letterSpacing: '-0.025em',
  },
  pageSubtitle: {
    margin: 0,
    maxWidth: '640px',
    fontSize: '15.5px',
    lineHeight: 1.6,
    color: palette.slate600,
    fontFamily: BODY_FONT,
  },
  contentSection: {
    padding: '40px 24px 68px',
    backgroundColor: palette.surfaceLight,
    flex: 1,
  },
  filterBar: {
    maxWidth: '1200px',
    margin: '0 auto 24px',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  grid3: {
    maxWidth: '1200px',
    margin: '0 auto',
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
    gap: '16px',
  },
};

export const platformStyles: Record<string, React.CSSProperties> = {
  section: {
    width: '100%',
    background: `linear-gradient(135deg, ${palette.navy} 0%, ${palette.royalBlue} 100%)`,
    color: palette.white,
    padding: '72px 24px',
    borderBottom: `1px solid ${palette.navyDeep}`,
    fontFamily: BASE_FONT,
  },
  inner: {
    maxWidth: '1200px',
    margin: '0 auto',
  },
  headerBlock: {
    marginBottom: '36px',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: '16px',
  },
  eyebrow: {
    display: 'inline-block',
    fontSize: '11px',
    fontWeight: 800,
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    color: palette.gold,
    marginBottom: '8px',
    fontFamily: MONO_FONT,
  },
  heading: {
    margin: 0,
    fontSize: 'clamp(26px, 3.2vw, 34px)',
    fontWeight: 800,
    color: palette.white,
    letterSpacing: '-0.02em',
  },
  subHeading: {
    margin: '6px 0 0',
    fontSize: '15px',
    color: 'rgba(255, 255, 255, 0.82)',
    maxWidth: '520px',
    fontFamily: BODY_FONT,
  },
  showcaseGrid: {
    display: 'grid',
    gridTemplateColumns: 'minmax(280px, 0.95fr) minmax(320px, 1.15fr)',
    gap: '28px',
    alignItems: 'stretch',
  },
  pillarList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  pillarBtn: {
    textAlign: 'left',
    width: '100%',
    padding: '18px 20px',
    borderRadius: '12px',
    border: '1px solid rgba(255, 255, 255, 0.16)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    color: palette.white,
    display: 'flex',
    alignItems: 'flex-start',
    gap: '14px',
    cursor: 'pointer',
  },
  pillarBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    border: '1px solid rgba(255, 255, 255, 0.45)',
  },
  pillarIconBox: {
    width: '38px',
    height: '38px',
    borderRadius: '10px',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: '2px',
  },
  pillarIconBoxActive: {
    backgroundColor: palette.gold,
    color: palette.navy,
  },
  pillarTitle: {
    margin: '0 0 4px',
    fontSize: '16px',
    fontWeight: 700,
    color: palette.white,
  },
  pillarDesc: {
    margin: 0,
    fontSize: '13.5px',
    lineHeight: 1.5,
    color: 'rgba(255, 255, 255, 0.82)',
    fontFamily: BODY_FONT,
  },
  previewCard: {
    backgroundColor: palette.white,
    color: palette.navy,
    borderRadius: '14px',
    border: '1px solid rgba(255, 255, 255, 0.25)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    boxShadow: '0 18px 40px rgba(7, 13, 31, 0.28)',
  },
  previewTopBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottom: `1px solid ${palette.border}`,
    paddingBottom: '12px',
    marginBottom: '16px',
    gap: '12px',
  },
  previewTitle: {
    margin: 0,
    fontSize: '15px',
    fontWeight: 800,
    color: palette.navy,
  },
  previewBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '3px 9px',
    borderRadius: '9999px',
    backgroundColor: 'rgba(20, 184, 166, 0.12)',
    color: '#0F766E',
    fontSize: '11px',
    fontWeight: 800,
    fontFamily: MONO_FONT,
  },
  previewList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  previewRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 14px',
    borderRadius: '10px',
    border: `1px solid ${palette.border}`,
    backgroundColor: palette.surfaceLight,
    gap: '12px',
  },
  previewRowLabel: {
    fontSize: '13.5px',
    fontWeight: 700,
    color: palette.navy,
  },
  previewRowSub: {
    fontSize: '12px',
    color: palette.slate500,
    marginTop: '2px',
    fontFamily: BODY_FONT,
  },
  previewTag: {
    fontSize: '11px',
    fontWeight: 800,
    padding: '4px 9px',
    borderRadius: '6px',
    backgroundColor: palette.navy,
    color: palette.white,
    fontFamily: MONO_FONT,
    flexShrink: 0,
  },
  previewFooterNote: {
    marginTop: '16px',
    paddingTop: '12px',
    borderTop: `1px solid ${palette.border}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    fontSize: '12px',
    color: palette.slate500,
    fontFamily: BODY_FONT,
  },
};
