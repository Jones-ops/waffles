// Design tokens. One warm light source sits at the top-left, so every shadow
// falls toward the bottom-right (positive x and y offsets).

export const colors = {
  walnut: '#5C3B23',
  walnutDark: '#3A2414',
  walnutLight: '#7A5233',
  paper: '#F7F0E1',
  paperAged: '#EFE3C8',
  kraft: '#C9A57A',
  kraftDark: '#A9845A',
  inkNavy: '#1F2A44',
  sepia: '#704214',
  waxRed: '#9E1B1B',
  waxBurgundy: '#6B1626',
  waxBlack: '#1C1C1C',
  brass: '#B08D57',
  brassHighlight: '#E3C88D',
  brassShadow: '#7D6236',
  textOnWood: '#F5E9D3',
  textOnWoodMuted: 'rgba(245, 233, 211, 0.72)',
  textOnPaper: '#2B2118',
  textOnPaperMuted: '#6B5B4A',
  ember: '#E0782F',
  leather: '#6E3B26',
  leatherDark: '#4C2718',
};

export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 };

export const radius = { paper: 4, button: 12, round: 999 };

export const fonts = {
  heading: 'PlayfairDisplay-Bold',
  headingRegular: 'PlayfairDisplay-Regular',
  headingItalic: 'PlayfairDisplay-Italic',
  body: 'Lora-Regular',
  bodyItalic: 'Lora-Italic',
  bodyBold: 'Lora-SemiBold',
};

// Spring settings from the spec (damping 14–18, stiffness 120–180).
export const springs = {
  gentle: { damping: 18, stiffness: 120, mass: 1 },
  snappy: { damping: 15, stiffness: 180, mass: 0.8 },
  bouncy: { damping: 14, stiffness: 160, mass: 1 },
};

// Shadows cast by the top-left lamp.
export const shadows = {
  paper: {
    shadowColor: '#1A0E05',
    shadowOffset: { width: 3, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  lifted: {
    shadowColor: '#1A0E05',
    shadowOffset: { width: 6, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 12,
  },
  small: {
    shadowColor: '#1A0E05',
    shadowOffset: { width: 1, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 3,
  },
};
