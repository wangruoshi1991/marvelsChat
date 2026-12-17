import { NativeModules } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { tokenStore } from '../src/services/tokenStore';
import {
  readSiteSubmission,
  prepareSiteSubmission,
  acknowledgeSiteSubmission,
} from '../src/services/siteSubmission';
import * as idempotency from '../src/shared/createIdempotencyKey';
import { avatar3dAttemptStore } from '../src/services/avatar3dAttemptStore';

const productionIdentifier = 'com.wangruoshi.miaoxun';
const developmentIdentifier = `${productionIdentifier}.development`;
const credentials = new Map<string, { username: string; password: string }>();
const storage = 'KeystoreAESGCM_NoAuth' as Keychain.STORAGE_TYPE;

beforeEach(() => {
  credentials.clear();
  NativeModules.MiaoxunConfigModule.bundleIdentifier = productionIdentifier;
  jest
    .mocked(Keychain.setGenericPassword)
    .mockImplementation(async (username, password, options) => {
      credentials.set(options!.service!, { username, password });
      return { service: options!.service!, storage };
    });
  jest.mocked(Keychain.getGenericPassword).mockImplementation(async options => {
    const stored = credentials.get(options!.service!);
    return stored ? { ...stored, service: options!.service!, storage } : false;
  });
  jest
    .mocked(Keychain.resetGenericPassword)
    .mockImplementation(async options => {
      credentials.delete(options!.service!);
      return true;
    });
});

afterEach(() => {
  NativeModules.MiaoxunConfigModule.bundleIdentifier = productionIdentifier;
  jest.restoreAllMocks();
  jest.resetAllMocks();
});

test('development login never reads or clears the released login service', async () => {
  await tokenStore.save('released-test-token');
  expect(credentials.has('com.gary.miaoxun.rn.auth')).toBe(true);
  NativeModules.MiaoxunConfigModule.bundleIdentifier = developmentIdentifier;
  expect(await tokenStore.read()).toBe('');
  await tokenStore.save('development-test-token');
  expect(await tokenStore.read()).toBe('development-test-token');
  await tokenStore.clear();
  NativeModules.MiaoxunConfigModule.bundleIdentifier = productionIdentifier;
  expect(await tokenStore.read()).toBe('released-test-token');
});

test('pending site and avatar submissions use separate variant services', async () => {
  const site = { prompt: 'Unit test input', idempotencyKey: 'test-attempt' };
  jest
    .spyOn(idempotency, 'createIdempotencyKey')
    .mockReturnValue(site.idempotencyKey);
  expect(await prepareSiteSubmission('test-owner', site.prompt)).toEqual(site);
  expect(credentials.has('com.gary.miaoxun.rn.site-task.test-owner')).toBe(
    true,
  );
  credentials.set('com.gary.miaoxun.rn.avatar3d.pending-submission', {
    username: 'test-owner',
    password: '{}',
  });
  NativeModules.MiaoxunConfigModule.bundleIdentifier = developmentIdentifier;
  expect(await readSiteSubmission('test-owner')).toBeNull();
  expect(await avatar3dAttemptStore.read('test-owner')).toBeNull();
  await prepareSiteSubmission('test-owner', 'Development input');
  await acknowledgeSiteSubmission('test-owner', site.idempotencyKey);
  await avatar3dAttemptStore.clear();
  expect(
    credentials.has('com.gary.miaoxun.rn.avatar3d.pending-submission'),
  ).toBe(true);
  NativeModules.MiaoxunConfigModule.bundleIdentifier = productionIdentifier;
  expect(await readSiteSubmission('test-owner')).toEqual(site);
});

test('missing native application identity fails before any secure-store access', async () => {
  delete NativeModules.MiaoxunConfigModule.bundleIdentifier;
  jest.mocked(Keychain.getGenericPassword).mockClear();
  await expect(tokenStore.read()).rejects.toThrow('缺少有效的 App 标识');
  await expect(readSiteSubmission('test-owner')).rejects.toThrow(
    '缺少有效的 App 标识',
  );
  expect(Keychain.getGenericPassword).not.toHaveBeenCalled();
});

test('an acknowledgement cannot erase a newer request or a different account', async () => {
  const original = await prepareSiteSubmission('first', '旧请求');
  const other = await prepareSiteSubmission('second', '另一账号');
  const next = await prepareSiteSubmission('first', '新请求');
  await acknowledgeSiteSubmission('first', original.idempotencyKey);
  expect(await readSiteSubmission('first')).toEqual(next);
  expect(await readSiteSubmission('second')).toEqual(other);
  const clearing = acknowledgeSiteSubmission('first', next.idempotencyKey);
  const writing = prepareSiteSubmission('first', '并发提交');
  const [, latest] = await Promise.all([clearing, writing]);
  expect(await readSiteSubmission('first')).toEqual(latest);
  expect(await readSiteSubmission('second')).toEqual(other);
});

test('invalid legacy submissions cannot be read or overwritten on retry', async () => {
  const service = 'com.gary.miaoxun.rn.site-task.test-owner';
  credentials.set(service, { username: 'other-owner', password: '{}' });
  await expect(readSiteSubmission('test-owner')).rejects.toThrow('账号不匹配');
  credentials.set(service, { username: 'test-owner', password: 'null' });
  await expect(prepareSiteSubmission('test-owner', '新请求')).rejects.toThrow(
    '格式不受支持',
  );
  expect(credentials.get(service)?.password).toBe('null');
});
