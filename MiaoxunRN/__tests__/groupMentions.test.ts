import {
  groupMentionQuery,
  groupMentionsForSend,
  rebaseGroupMentions,
} from '../src/features/messages/groupMentions';

test('the picker follows an edit near the caret and ignores the @ inside an address', () => {
  const opened = groupMentionQuery('要见  今晚', '要见 @ 今晚', undefined, {
    start: 3,
    end: 3,
  });
  expect(opened).toEqual({ start: 3, end: 4 });
  expect(groupMentionQuery('要见 @ 今晚', '要见 @陈 今晚', opened)).toEqual({
    start: 3,
    end: 5,
  });
  expect(groupMentionQuery('hello', 'hello@', undefined)).toBeUndefined();
  expect(groupMentionQuery('你好', '你好@', undefined)).toEqual({
    start: 2,
    end: 3,
  });
});

test('inserting text before an emoji nickname moves exact UTF-16 positions', () => {
  const draft = '  👋 @小🐱 请看  ';
  const mention = { userId: 'member-id', start: 5, end: 9 };
  const next = '  Hi 👋 @小🐱 请看  ';
  expect(rebaseGroupMentions(draft, next, [mention])).toEqual([
    { userId: 'member-id', start: 8, end: 12 },
  ]);
  expect(groupMentionsForSend(draft, next, [mention])).toEqual([
    { userId: 'member-id', start: 6, end: 10 },
  ]);
});

test('editing one of two same-label mentions clears only the chosen span', () => {
  const mentions = [
    { userId: 'first', start: 0, end: 2 },
    { userId: 'second', start: 3, end: 5 },
  ];
  expect(
    rebaseGroupMentions('@宁 @宁', '@林 @宁', mentions, { start: 1, end: 2 }),
  ).toEqual([mentions[1]]);
  expect(
    rebaseGroupMentions('@宁 @宁', '@宁', mentions, { start: 0, end: 3 }),
  ).toEqual([{ userId: 'second', start: 0, end: 2 }]);
  expect(groupMentionsForSend('plain @宁', 'plain @宁', [])).toBeUndefined();
});
