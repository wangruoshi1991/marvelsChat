import { StyleSheet } from 'react-native';

const messageBubbleRadius = 10;

export const chatLayoutStyles = StyleSheet.create({
  message: { width: '100%', gap: 8, paddingVertical: 5 },
  sender: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 36 },
  senderMine: { justifyContent: 'flex-end' },
  senderName: { flexShrink: 1, fontSize: 12, lineHeight: 17 },
  content: { width: '100%', minWidth: 0, gap: 5 },
  card: {
    width: '100%',
    minWidth: 0,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  messageBubble: {
    borderRadius: messageBubbleRadius,
    borderTopLeftRadius: messageBubbleRadius,
    borderTopRightRadius: messageBubbleRadius,
    borderWidth: 1,
  },
  body: { flexShrink: 1, fontSize: 15, lineHeight: 23 },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  composerRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 3 },
  composerButton: {
    alignItems: 'center',
    borderRadius: 22,
    width: 44,
    minHeight: 44,
    justifyContent: 'center',
    flexShrink: 0,
  },
  input: {
    alignSelf: 'stretch',
    minWidth: 0,
    minHeight: 24,
    maxHeight: 112,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'top',
    padding: 0,
  },
  send: {
    alignItems: 'center',
    borderRadius: 12,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
    flexShrink: 0,
  },
  sendText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  assistIcon: { width: 28, height: 28 },
});
