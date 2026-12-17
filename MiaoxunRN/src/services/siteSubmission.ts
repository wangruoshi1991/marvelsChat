import * as Keychain from 'react-native-keychain';
import { keychainService } from './keychainService';
import { createIdempotencyKey } from '../shared/createIdempotencyKey';

export type SiteSubmission = { prompt: string; idempotencyKey: string };

// Serialize only Keychain operations. An old acknowledgement must never reset
// the next request between checking the stored key and deleting the record.
const pending = new Map<string, Promise<void>>();
async function withRecord<T>(
  owner: string,
  operation: (service: string) => Promise<T>,
): Promise<T> {
  if (!owner) throw new Error('缺少建站提交账号。');
  const service = keychainService(`com.gary.miaoxun.rn.site-task.${owner}`);
  const previous = pending.get(service) ?? Promise.resolve();
  const result = previous.then(() => operation(service));
  const done = result.then(
    () => undefined,
    () => undefined,
  );
  pending.set(service, done);
  try {
    return await result;
  } finally {
    if (pending.get(service) === done) pending.delete(service);
  }
}

async function readRecord(
  service: string,
  owner: string,
): Promise<SiteSubmission | null> {
  const credentials = await Keychain.getGenericPassword({ service });
  if (!credentials) return null;
  if (credentials.username !== owner)
    throw new Error('建站提交记录账号不匹配。');
  let value: SiteSubmission;
  try {
    value = JSON.parse(credentials.password);
  } catch {
    throw new Error('无法读取待确认的建站提交记录。');
  }
  if (
    !value ||
    typeof value.prompt !== 'string' ||
    !value.prompt.trim() ||
    value.prompt.trim().length > 1200 ||
    typeof value.idempotencyKey !== 'string' ||
    value.idempotencyKey.trim().length < 8 ||
    value.idempotencyKey.length > 160
  )
    throw new Error('建站提交记录格式不受支持。');
  return { prompt: value.prompt.trim(), idempotencyKey: value.idempotencyKey };
}

export function readSiteSubmission(owner: string) {
  return withRecord(owner, service => readRecord(service, owner));
}

export function prepareSiteSubmission(owner: string, prompt: string) {
  return withRecord(owner, async service => {
    const saved = await readRecord(service, owner);
    const submission =
      saved?.prompt === prompt
        ? saved
        : { prompt, idempotencyKey: createIdempotencyKey() };
    const written = await Keychain.setGenericPassword(
      owner,
      JSON.stringify(submission),
      { service },
    );
    if (!written) throw new Error('无法保存建站提交记录，请重试。');
    return submission;
  });
}

export function acknowledgeSiteSubmission(owner: string, key: string) {
  return withRecord(owner, async service => {
    const current = await readRecord(service, owner);
    if (current?.idempotencyKey !== key) return;
    if (!(await Keychain.resetGenericPassword({ service })))
      throw new Error('任务已接收，无法清除本机提交记录。');
  });
}
