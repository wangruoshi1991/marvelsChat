import type { GroupMentionInput } from '../../models/api';

export const maxGroupMentions = 20;
export type TextRange = { start: number; end: number };

export function changedTextRange(
  before: string,
  after: string,
  selection?: TextRange | null,
) {
  if (selection) {
    const { start, end } = selection;
    const delta = after.length - before.length;
    const candidates =
      start !== end || delta >= 0
        ? [{ start, oldEnd: end, newEnd: end + delta }]
        : [
            { start: start + delta, oldEnd: end, newEnd: start + delta },
            { start, oldEnd: end - delta, newEnd: start },
          ];
    const matches = candidates.filter(
      edit =>
        edit.start >= 0 &&
        edit.newEnd >= edit.start &&
        before.slice(0, edit.start) === after.slice(0, edit.start) &&
        before.slice(edit.oldEnd) === after.slice(edit.newEnd),
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1)
      return {
        start: matches[0].start,
        oldEnd: matches[1].oldEnd,
        newEnd: matches[1].newEnd,
      };
  }
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    before[oldEnd - 1] === after[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }
  return { start, oldEnd, newEnd };
}

export function rebaseGroupMentions(
  before: string,
  after: string,
  mentions: GroupMentionInput[],
  selection?: TextRange | null,
) {
  if (!mentions.length || before === after) return mentions;
  const { start, oldEnd, newEnd } = changedTextRange(before, after, selection);
  return mentions.flatMap(mention => {
    if (mention.end <= start) return [mention];
    if (mention.start >= oldEnd) {
      const delta = newEnd - oldEnd;
      return [
        { ...mention, start: mention.start + delta, end: mention.end + delta },
      ];
    }
    return [];
  });
}

export function groupMentionsForSend(
  draft: string,
  submittedText: string,
  mentions: GroupMentionInput[],
) {
  if (!mentions.length) return undefined;
  const trimOffset = submittedText.length - submittedText.trimStart().length;
  const end = submittedText.trimEnd().length;
  const result = rebaseGroupMentions(draft, submittedText, mentions)
    .filter(mention => mention.start >= trimOffset && mention.end <= end)
    .map(mention => ({
      ...mention,
      start: mention.start - trimOffset,
      end: mention.end - trimOffset,
    }));
  return result.length ? result : undefined;
}

export function groupMentionQuery(
  before: string,
  after: string,
  open: TextRange | undefined,
  selection?: TextRange | null,
) {
  if (before === after) return open;
  const edit = changedTextRange(before, after, selection);
  const marked = after[edit.newEnd - 1] === '@' && edit.newEnd > edit.start;
  if (marked) {
    const start = edit.newEnd - 1;
    const previous = after[start - 1];
    if (!previous || !/[A-Za-z0-9_.+@-]/.test(previous))
      return { start, end: edit.newEnd };
  }
  if (!open || edit.start < open.start + 1 || edit.oldEnd > open.end)
    return undefined;
  const end = open.end + edit.newEnd - edit.oldEnd;
  const query = after.slice(open.start + 1, end);
  return query.length <= 30 && !/[@\r\n]/u.test(query)
    ? { start: open.start, end }
    : undefined;
}
