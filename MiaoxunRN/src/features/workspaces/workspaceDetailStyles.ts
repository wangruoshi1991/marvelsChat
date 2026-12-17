import { StyleSheet } from 'react-native';
import { workspaceStyles, workspaceTokens } from '../../shared/workspaceUi';

export const workspaceDetailStyles = StyleSheet.create({
  origin: { gap: 8 },
  screen: { flex: 1 },
  content: {
    ...workspaceStyles.content,
    paddingBottom: 32,
    gap: workspaceTokens.space.lg,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  result: { gap: 12 },
  participants: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  input: {
    borderWidth: 1,
    borderRadius: workspaceTokens.radius.control,
    padding: 12,
    minHeight: 90,
    textAlignVertical: 'top',
    ...workspaceTokens.typography.body,
  },
});
