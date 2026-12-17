import React from 'react';
import { ScanLine, Trophy, ShieldCheck, Smartphone, Calendar, Activity } from 'lucide-react';
import {
  LandingFooter,
  LandingNavbar,
  LandingStyleInjector,
  RevealOnScroll,
  usePublicLandingData,
} from '../components/LandingShared';
import { WebPlatformSection } from '../components/HomeSections';
import { featuresStyles } from '../styles/features';

const PLATFORM_FEATURES = [
  {
    title: 'OCR Scoresheet Digitization',
    desc: 'Scan printed or handwritten official scoresheets and cross-check every entry against manual match logs.',
    icon: <ScanLine size={20} />,
  },
  {
    title: 'Multi-Sport Scoring Rules',
    desc: 'Supports basketball, volleyball, swimming, track & field, badminton, soccer, and pickleball metrics.',
    icon: <Activity size={20} />,
  },
  {
    title: 'Public & Private Bracket Control',
    desc: 'Officials decide when tournament brackets become visible publicly while keeping internal audit sheets restricted.',
    icon: <Trophy size={20} />,
  },
  {
    title: 'Verified Match Outcomes',
    desc: 'Automatically updates scores and WIN / LOSS labels as official results are certified.',
    icon: <ShieldCheck size={20} />,
  },
  {
    title: 'Upcoming Match Schedules',
    desc: 'Keep teams, coaches, and spectators informed on upcoming fixtures, dates, and venues.',
    icon: <Calendar size={20} />,
  },
  {
    title: 'Coach & Athlete Android App',
    desc: 'Direct Android APK download connects coaches and athletes to schedules and verified team standings.',
    icon: <Smartphone size={20} />,
  },
];

export const LandingFeaturesPage: React.FC = () => {
  const { sports, matches, brackets } = usePublicLandingData();

  return (
    <div style={featuresStyles.pageShell}>
      <LandingStyleInjector />
      <LandingNavbar />
      <main style={featuresStyles.mainGrow}>
        <section style={featuresStyles.subpageHeader}>
          <RevealOnScroll style={featuresStyles.container}>
            <span style={featuresStyles.eyebrow}>PLATFORM CAPABILITIES</span>
            <h1 style={featuresStyles.pageTitle}>Everything Needed to Run Sports Events</h1>
            <p style={featuresStyles.pageSubtitle}>
              ATLETA connects tournament officials, coaches, athletes, and spectators in a single
              workflow—from scoresheet capture to public scores and tournament brackets.
            </p>
          </RevealOnScroll>
        </section>

        <WebPlatformSection
          sports={sports}
          matches={matches}
          bracketCount={brackets.length}
        />

        <section style={featuresStyles.contentSection}>
          <RevealOnScroll style={featuresStyles.grid3}>
            {PLATFORM_FEATURES.map((feat) => (
              <div key={feat.title} className="atleta-match-card" style={featuresStyles.featureCard}>
                <div style={featuresStyles.featureIconWrap}>{feat.icon}</div>
                <h2 style={featuresStyles.featureTitle}>{feat.title}</h2>
                <p style={featuresStyles.featureDesc}>{feat.desc}</p>
              </div>
            ))}
          </RevealOnScroll>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
};

export default LandingFeaturesPage;
