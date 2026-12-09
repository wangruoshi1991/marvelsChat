import { fontSizes } from '../theme/tokens';

export const stationContentStyles = {
  placeholderTitle: { fontSize: fontSizes.size17, fontWeight: '800' },
  placeholderBody: {
    fontSize: fontSizes.size12,
    lineHeight: 18,
    textAlign: 'center',
  },
} as const;
