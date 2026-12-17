import React from 'react';
import { commonPageStyles, sharedCardStyles } from './shared';

export const matchesStyles: Record<string, React.CSSProperties> = {
  ...commonPageStyles,
  ...sharedCardStyles,
};
