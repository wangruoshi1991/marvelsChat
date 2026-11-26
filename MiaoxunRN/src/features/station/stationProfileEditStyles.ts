import { StyleSheet } from 'react-native';

export const profileEditStyles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: 12,
  },
  headerAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 48,
  },
  title: { flex: 1, fontSize: 18, fontWeight: '600', textAlign: 'center' },
  saveText: { fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.45 },
  content: { gap: 10, paddingBottom: 24 },
  intro: { alignItems: 'center', paddingVertical: 10 },
  fields: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
  },
  divider: { height: StyleSheet.hairlineWidth, marginBottom: 8 },
  counter: { fontSize: 11, textAlign: 'right', paddingBottom: 8 },
  privacy: { fontSize: 12, lineHeight: 19, paddingHorizontal: 16 },
  error: {
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
});
