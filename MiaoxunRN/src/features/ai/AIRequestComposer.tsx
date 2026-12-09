import { isV6Scheme } from '../../shared/theme/schemes';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardMetrics,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowUpRight, X } from 'lucide-react-native';
import { ThemeColors } from '../../shared/theme';
import { textFor } from '../../shared/i18n';
import {
  WorkspaceButton,
  WorkspacePanel,
  WorkspaceState,
  workspaceTokens,
} from '../../shared/workspaceUi';
import { Language } from '../session/sessionTypes';
import { workspacePalette } from '../../shared/workspacePalette';
import { xunPalette } from '../../shared/xunPalette';
import {
  AIAssistObjectReference,
  AIAssistScene,
} from '../assist/aiAssistTypes';
import {
  assistContextSummary,
  assistMessageLimit,
  buildAssistMessage,
} from '../assist/assistRequest';
import { persistentAssistReference } from './assistContext';
import { ContextReference } from './AIInteraction';
import { AIContextReference } from '../../models/aiTask';
import { MiaoShortcutCard } from '../miao/MiaoShortcutCard';
import { androidKeyboardOverlap } from '../messages/keyboardGeometry';

export function requestComposerPalette(
  palette: ThemeColors,
  miaoCard: boolean,
) {
  return miaoCard && isV6Scheme(palette.scheme)
    ? xunPalette(palette)
    : workspacePalette(palette);
}

export type AIRequestComposerHandle = {
  dismissAndroidKeyboard: () => boolean;
};

type AIRequestComposerProps = {
  palette: ThemeColors;
  language: Language;
  token?: string;
  draft: string;
  scene?: AIAssistScene;
  context?: AIAssistObjectReference;
  references?: AIContextReference[];
  onRemoveReference?: (index: number) => void;
  onRemoveContext?: () => void;
  onChangeDraft: (draft: string) => void;
  onClose: () => void;
  onContinue: (draft: string) => boolean | Promise<boolean>;
  recovery?: React.ReactNode;
  presentation?: 'miaoCard';
};

export const AIRequestComposer = forwardRef<
  AIRequestComposerHandle,
  AIRequestComposerProps
>(function AIRequestComposerView(
  {
    palette,
    language,
    token,
    draft,
    scene,
    context,
    references = [],
    onRemoveReference,
    onRemoveContext,
    onChangeDraft,
    onClose,
    onContinue,
    recovery,
    presentation,
  },
  ref,
) {
  const miaoCard = presentation === 'miaoCard';
  const colors = requestComposerPalette(palette, miaoCard);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestFrame = useRef<View>(null);
  const androidKeyboardFrame = useRef<KeyboardMetrics | undefined>(undefined);
  const [androidInset, setAndroidInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || miaoCard) return;
    let measurement = 0;
    const measure = (metrics: KeyboardMetrics | undefined) => {
      androidKeyboardFrame.current = metrics;
      const frame = requestFrame.current;
      const request = ++measurement;
      if (!metrics || !frame) {
        setAndroidInset(0);
        return;
      }
      frame.measureInWindow((_x, y, _width, height) => {
        if (request === measurement)
          setAndroidInset(androidKeyboardOverlap(metrics, y + height));
      });
    };
    const show = Keyboard.addListener('keyboardDidShow', event =>
      measure(event.endCoordinates),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () =>
      measure(undefined),
    );
    measure(Keyboard.metrics());
    return () => {
      measurement += 1;
      androidKeyboardFrame.current = undefined;
      show.remove();
      hide.remove();
    };
  }, [miaoCard]);
  useImperativeHandle(
    ref,
    () => ({
      dismissAndroidKeyboard: () => {
        if (Platform.OS !== 'android' || !androidKeyboardFrame.current)
          return false;
        Keyboard.dismiss();
        return true;
      },
    }),
    [],
  );
  const alive = useRef(true);
  const submitting = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const summary = assistContextSummary(scene, context, language);
  const reference = context ? persistentAssistReference(context) : null;
  const message = buildAssistMessage(draft, scene, context, language);
  const tooLong = message.length > assistMessageLimit;
  const closeButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        miaoCard
          ? textFor(language, '关闭需求面板', 'Close request panel')
          : textFor(language, '收起需求草稿', 'Close request draft')
      }
      onPress={onClose}
      style={miaoCard ? s.cardClose : s.back}
    >
      {miaoCard ? (
        <View style={[s.closeCircle, { backgroundColor: colors.soft }]}>
          <X size={17} color={colors.text} />
        </View>
      ) : (
        <ArrowLeft size={22} color={colors.text} />
      )}
    </Pressable>
  );
  const form = (
    <>
      <View
        style={
          miaoCard
            ? s.cardHeader
            : [s.header, { borderBottomColor: colors.border }]
        }
      >
        {miaoCard ? null : closeButton}
        <Text
          accessibilityRole="header"
          style={[
            workspaceTokens.typography.heading,
            s.title,
            miaoCard && s.cardTitle,
            { color: colors.text },
          ]}
        >
          {textFor(
            language,
            miaoCard ? '告诉我，你想做什么' : '说说你想做的事',
            'What would you like to do?',
          )}
        </Text>
        {miaoCard ? closeButton : null}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={miaoCard ? s.cardScroll : undefined}
        contentContainerStyle={miaoCard ? s.cardContent : s.content}
      >
        {miaoCard ? (
          <Text
            style={[
              workspaceTokens.typography.body,
              { color: colors.secondaryText },
            ]}
          >
            {textFor(
              language,
              '写下你的想法，再交给 Agent 帮你安排。',
              'Write down your idea and let the agent help you plan it.',
            )}
          </Text>
        ) : null}
        {recovery}
        {summary ? (
          <WorkspacePanel palette={colors}>
            {reference ? (
              <ContextReference
                palette={colors}
                language={language}
                references={[reference]}
                token={token}
              />
            ) : (
              <Text
                selectable
                testID="assist-context-summary"
                style={[
                  workspaceTokens.typography.body,
                  { color: colors.secondaryText },
                ]}
              >
                {summary}
              </Text>
            )}
            {context && onRemoveContext ? (
              <WorkspaceButton
                palette={colors}
                variant="ghost"
                label={textFor(
                  language,
                  '移除选中内容',
                  'Remove selected item',
                )}
                onPress={onRemoveContext}
              />
            ) : null}
          </WorkspacePanel>
        ) : null}
        {references.length ? (
          <WorkspacePanel palette={colors}>
            <Text
              style={[workspaceTokens.typography.title, { color: colors.text }]}
            >
              {textFor(language, '本次引用的内容', 'Content for this request')}
            </Text>
            <ContextReference
              references={references}
              onRemove={onRemoveReference}
              palette={colors}
              language={language}
              token={token}
            />
          </WorkspacePanel>
        ) : null}
        <TextInput
          testID="miao-request-input"
          accessibilityLabel={textFor(language, '需求草稿', 'Request draft')}
          placeholder={
            miaoCard
              ? textFor(
                  language,
                  '例如：帮我约小满周六吃饭',
                  'For example, help me arrange dinner with Xiaoman on Saturday',
                )
              : textFor(
                  language,
                  '输入需求，或修改刚才说的话…',
                  'Describe your request, or edit your transcript…',
                )
          }
          placeholderTextColor={colors.secondaryText}
          value={draft}
          onChangeText={text => {
            setError('');
            onChangeDraft(text);
          }}
          multiline
          editable={!busy}
          autoFocus={miaoCard || !context}
          maxLength={
            draft.length > assistMessageLimit ? undefined : assistMessageLimit
          }
          style={[
            s.input,
            { color: colors.text },
            miaoCard && s.cardInput,
            miaoCard && {
              backgroundColor: colors.input,
              borderColor: colors.mint,
            },
          ]}
        />
        {tooLong ? (
          <WorkspaceState
            palette={colors}
            tone="error"
            title={textFor(
              language,
              `需求和上下文共 ${message.length} 字，最多 ${assistMessageLimit} 字，请精简或移除选中内容。`,
              `Request and context total ${message.length} characters; maximum ${assistMessageLimit}. Shorten the request or remove the selected item.`,
            )}
          />
        ) : null}
      </ScrollView>
      <View style={miaoCard ? s.cardFooter : s.footer}>
        {error ? (
          <WorkspaceState palette={colors} tone="error" title={error} />
        ) : null}
        {miaoCard ? null : (
          <Text
            style={[
              workspaceTokens.typography.caption,
              { color: colors.secondaryText },
            ]}
          >
            {reference?.kind === 'chat-image'
              ? textFor(
                  language,
                  '发送后，妙管家会读取这张图片来回答。',
                  'After you send, Butler will use this image to answer.',
                )
              : textFor(
                  language,
                  '妙管家会按需邀请你的 AI 伙伴协作。',
                  'Butler will involve your AI partners as needed.',
                )}
          </Text>
        )}
        <WorkspaceButton
          palette={colors}
          label={
            miaoCard
              ? textFor(language, '理解并安排', 'Understand and plan')
              : textFor(language, '交给妙管家', 'Review with Butler')
          }
          icon={
            miaoCard ? undefined : (
              <ArrowUpRight color={colors.surface} size={19} />
            )
          }
          style={miaoCard ? s.cardButton : undefined}
          disabled={!draft.trim() || tooLong || busy}
          busy={busy}
          onPress={async () => {
            if (submitting.current || !draft.trim() || tooLong) return;
            submitting.current = true;
            setBusy(true);
            setError('');
            try {
              const accepted = await onContinue(message);
              if (alive.current && !accepted)
                setError(
                  textFor(
                    language,
                    '妙管家会话不可用，请到我页添加后重试。草稿已保留。',
                    'The assistant chat is unavailable. Add it in Me and retry. Your draft is retained.',
                  ),
                );
            } catch (issue) {
              if (alive.current)
                setError(
                  issue instanceof Error
                    ? issue.message
                    : textFor(
                        language,
                        '无法打开任务讨论，请重试。',
                        'Unable to open task discussion. Try again.',
                      ),
                );
            } finally {
              submitting.current = false;
              if (alive.current) setBusy(false);
            }
          }}
        />
      </View>
    </>
  );
  if (miaoCard) {
    return (
      <MiaoKeyboardCard palette={palette} onClose={onClose}>
        {form}
      </MiaoKeyboardCard>
    );
  }
  return (
    <KeyboardAvoidingView
      style={[s.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        ref={requestFrame}
        collapsable={false}
        testID="ai-request-keyboard-frame"
        style={[
          s.screen,
          androidInset ? { paddingBottom: androidInset } : undefined,
        ]}
      >
        {form}
      </View>
    </KeyboardAvoidingView>
  );
});

function MiaoKeyboardCard({
  children,
  onClose,
  palette,
}: {
  children: React.ReactNode;
  onClose: () => void;
  palette: ThemeColors;
}) {
  const { top } = useSafeAreaInsets();
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  return (
    <View style={s.cardLayer} accessibilityViewIsModal>
      <Pressable
        accessible={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={s.scrim}
      />
      <KeyboardAvoidingView
        style={s.screen}
        pointerEvents="box-none"
        behavior={Platform.OS === 'ios' ? 'height' : undefined}
        keyboardVerticalOffset={top}
      >
        <View pointerEvents="box-none" style={s.cardBounds}>
          <MiaoShortcutCard
            palette={palette}
            onAccessibilityEscape={onClose}
            testID="miao-keyboard-card"
            style={s.card}
          >
            {children}
          </MiaoShortcutCard>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingRight: workspaceTokens.space.xl,
    minHeight: 56,
  },
  back: {
    minHeight: 52,
    minWidth: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1 },
  content: {
    flexGrow: 1,
    padding: workspaceTokens.space.lg,
    gap: workspaceTokens.space.md,
  },
  input: {
    flexGrow: 1,
    minHeight: 120,
    fontSize: 18,
    lineHeight: 28,
    textAlignVertical: 'top',
  },
  footer: { padding: workspaceTokens.space.lg, gap: workspaceTokens.space.md },
  cardLayer: { ...StyleSheet.absoluteFill, zIndex: 3 },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,8,16,0.28)' },
  cardBounds: { flex: 1, marginBottom: workspaceTokens.space.sm },
  card: {
    maxHeight: '100%',
    paddingVertical: workspaceTokens.space.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: workspaceTokens.space.xl,
    paddingRight: workspaceTokens.space.md,
  },
  cardTitle: { fontSize: 22, lineHeight: 30, fontWeight: '700' },
  cardClose: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardScroll: { flexGrow: 0, flexShrink: 1 },
  cardContent: {
    paddingHorizontal: workspaceTokens.space.xl,
    paddingTop: workspaceTokens.space.sm,
    paddingBottom: workspaceTokens.space.sm,
    gap: workspaceTokens.space.md,
  },
  cardInput: {
    flexGrow: 0,
    minHeight: 96,
    fontSize: 15,
    lineHeight: 22,
    padding: workspaceTokens.space.md,
    borderRadius: 16,
    borderWidth: 2,
  },
  cardFooter: {
    paddingHorizontal: workspaceTokens.space.xl,
    paddingTop: workspaceTokens.space.sm,
    gap: workspaceTokens.space.sm,
  },
  cardButton: { minHeight: 44, borderRadius: 12 },
});
