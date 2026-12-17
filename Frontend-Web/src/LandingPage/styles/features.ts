import React from 'react';
import { BODY_FONT, commonPageStyles, palette } from './shared';

export const featuresStyles: Record<string, React.CSSProperties> = {
  ...commonPageStyles,
  featureCard: {
    backgroundColor: palette.white,
    border: `1px solid ${palette.border}`,
    borderRadius: '12px',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  featureIconWrap: {
    width: '40px',
    height: '40px',
    borderRadius: '10px',
    backgroundColor: 'rgba(29, 78, 216, 0.08)',
    color: palette.royalBlue,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: {
    margin: 0,
    fontSize: '17px',
    fontWeight: 700,
    color: palette.navy,
  },
  featureDesc: {
    margin: 0,
    fontSize: '14px',
    lineHeight: 1.55,
    color: palette.slate600,
    fontFamily: BODY_FONT,
  },
};
