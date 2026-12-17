import React from 'react';
import {
  LandingFooter,
  LandingNavbar,
  LandingStyleInjector,
  usePublicLandingData,
} from '../components/LandingShared';
import {
  HeroSection,
  MobileMatchesSplitSection,
  WebPlatformSection,
} from '../components/HomeSections';
import { homeStyles } from '../styles/home';

export const LandingHomePage: React.FC = () => {
  const { sports, matches, brackets, loading } = usePublicLandingData();

  return (
    <div style={homeStyles.pageShell}>
      <LandingStyleInjector />
      <LandingNavbar />
      <main style={homeStyles.mainGrow}>
        <HeroSection sports={sports} />
        <WebPlatformSection
          sports={sports}
          matches={matches}
          bracketCount={brackets.length}
        />
        <MobileMatchesSplitSection
          sports={sports}
          matches={matches}
          brackets={brackets}
          loading={loading}
        />
      </main>
      <LandingFooter />
    </div>
  );
};

export default LandingHomePage;
