import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { textFor } from '../../shared/i18n';
import type { ThemeColors } from '../../shared/theme';
import { ChatHeader } from '../../shared/ui';
import type { Language } from '../session/sessionTypes';

export type HistoryDateRange = { first: Date; last: Date };

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function nextDay(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export function historyDateBounds(range?: HistoryDateRange) {
  return range
    ? {
        startAt: range.first.toISOString(),
        endBefore: nextDay(range.last, 1).toISOString(),
      }
    : {};
}

export function historyDateLabel(range: HistoryDateRange, language: Language) {
  const format = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return language === 'zh'
      ? `${year}年${month}月${day}日`
      : date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
  };
  return +range.first === +range.last
    ? format(range.first)
    : `${format(range.first)} – ${format(range.last)}`;
}

export function ChatHistoryDateFilter({
  value,
  palette,
  language,
  onApply,
  onClose,
}: {
  value?: HistoryDateRange;
  palette: ThemeColors;
  language: Language;
  onApply: (value?: HistoryDateRange) => void;
  onClose: () => void;
}) {
  const t = (zh: string, en: string) => textFor(language, zh, en);
  const [today] = useState(() => startOfDay(new Date()));
  const [range, setRange] = useState(value);
  const [awaitingEnd, setAwaitingEnd] = useState(false);
  const [month, setMonth] = useState(() => {
    const initial = value?.first ?? today;
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });
  const shiftMonth = (offset: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  const choosePreset = (offset: number) => {
    const day = nextDay(today, offset);
    setRange({ first: day, last: day });
    setAwaitingEnd(false);
    setMonth(new Date(day.getFullYear(), day.getMonth(), 1));
  };
  const choose = (day: Date) => {
    if (!range || !awaitingEnd) {
      setRange({ first: day, last: day });
      setAwaitingEnd(true);
    } else {
      setRange(
        day < range.first
          ? { first: day, last: range.first }
          : { first: range.first, last: day },
      );
      setAwaitingEnd(false);
    }
  };
  const locale = language === 'zh' ? 'zh-CN' : 'en-US';
  const mondayIndex = (month.getDay() + 6) % 7;
  const lastDate = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const monthIsCurrent =
    month.getFullYear() === today.getFullYear() &&
    month.getMonth() === today.getMonth();
  const weekdays =
    language === 'zh'
      ? ['一', '二', '三', '四', '五', '六', '日']
      : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const weekCount = Math.ceil((mondayIndex + lastDate) / 7);
  const weekdayName = ['日', '一', '二', '三', '四', '五', '六'];
  const spokenDate = (day: Date) =>
    language === 'zh'
      ? `${historyDateLabel({ first: day, last: day }, language)}星期${
          weekdayName[day.getDay()]
        }`
      : day.toLocaleDateString(locale, { dateStyle: 'full' });
  return (
    <View style={styles.screen}>
      <ChatHeader
        language={language}
        title={t('按日期查找', 'Search by date')}
        palette={palette}
        onBack={onClose}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.presets}>
          {([0, -1] as const).map(offset => (
            <Pressable
              key={offset}
              testID={
                offset === 0
                  ? 'chat-search-date-today'
                  : 'chat-search-date-yesterday'
              }
              accessibilityRole="button"
              onPress={() => choosePreset(offset)}
              style={[styles.preset, { backgroundColor: palette.soft }]}
            >
              <Text style={{ color: palette.text }}>
                {offset === 0 ? t('今天', 'Today') : t('昨天', 'Yesterday')}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.monthHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('上个月', 'Previous month')}
            style={styles.monthButton}
            onPress={() => shiftMonth(-1)}
          >
            <ChevronLeft size={20} color={palette.text} />
          </Pressable>
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[styles.strong, { color: palette.text }]}
          >
            {language === 'zh'
              ? `${month.getFullYear()}年${month.getMonth() + 1}月`
              : month.toLocaleDateString(locale, {
                  year: 'numeric',
                  month: 'long',
                })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('下个月', 'Next month')}
            accessibilityState={{ disabled: monthIsCurrent }}
            disabled={monthIsCurrent}
            style={styles.monthButton}
            onPress={() => shiftMonth(1)}
          >
            <ChevronRight
              size={20}
              color={monthIsCurrent ? palette.border : palette.text}
            />
          </Pressable>
        </View>
        <View style={styles.week}>
          {weekdays.map(label => (
            <View key={label} style={styles.cell}>
              <Text style={{ color: palette.secondaryText }}>{label}</Text>
            </View>
          ))}
        </View>
        {Array.from({ length: weekCount }, (_week, week) => (
          <View key={week} style={styles.week}>
            {Array.from({ length: 7 }, (_day, weekday) => {
              const dayNumber = week * 7 + weekday - mondayIndex + 1;
              if (dayNumber < 1 || dayNumber > lastDate)
                return <View key={weekday} style={styles.cell} />;
              const day = new Date(
                month.getFullYear(),
                month.getMonth(),
                dayNumber,
              );
              const disabled = day > today;
              const selected = Boolean(
                range && day >= range.first && day <= range.last,
              );
              return (
                <Pressable
                  key={weekday}
                  accessibilityRole="button"
                  accessibilityLabel={spokenDate(day)}
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => choose(day)}
                  style={[
                    styles.cell,
                    selected && { backgroundColor: palette.soft },
                  ]}
                >
                  <Text
                    style={[
                      selected && styles.strong,
                      { color: disabled ? palette.border : palette.text },
                    ]}
                  >
                    {dayNumber}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
        <Text
          style={{ color: palette.secondaryText }}
          accessibilityLiveRegion="polite"
        >
          {range
            ? historyDateLabel(range, language)
            : t('选择日期或起止日期', 'Choose a date or date range')}
        </Text>
        {range ? (
          <Pressable
            accessibilityRole="button"
            style={styles.preset}
            onPress={() => onApply(undefined)}
          >
            <Text style={{ color: palette.secondaryText }}>
              {t('清除日期', 'Clear dates')}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="chat-search-date-apply"
          accessibilityRole="button"
          accessibilityState={{ disabled: !range }}
          disabled={!range}
          onPress={() => onApply(range)}
          style={[
            styles.preset,
            { backgroundColor: palette.soft },
            !range && styles.disabled,
          ]}
        >
          <Text style={[styles.strong, { color: palette.text }]}>
            {t('应用日期', 'Apply dates')}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  content: { gap: 12, paddingVertical: 12 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 10,
    alignItems: 'center',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  monthButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strong: { fontWeight: '700' },
  disabled: { opacity: 0.55 },
  week: { flexDirection: 'row' },
  cell: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
});
