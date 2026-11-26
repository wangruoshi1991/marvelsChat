import React from 'react';
import { Text } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ApplicantGroupJoinSheet } from '../src/features/messages/ApplicantGroupJoinSheet';
import {
  groupChatJoinApi,
  type GroupJoinRequestDTO,
} from '../src/services/api/groupChatJoinApi';
import { MiaoxunApiError } from '../src/services/api/http';
import { palettes } from '../src/shared/theme';

jest.mock('../src/services/api/groupChatJoinApi', () => ({
  groupChatJoinApi: {
    preview: jest.fn(),
    submit: jest.fn(),
    listMyRequests: jest.fn(),
    cancel: jest.fn(),
  },
}));

const api = jest.mocked(groupChatJoinApi);
const code = 'a'.repeat(43);
const token = 'test-account';
const pending: GroupJoinRequestDTO = {
  id: 'join-request',
  groupTitle: '周末小组',
  status: 'pending',
  createdAt: '2026-11-25T02:00:00.000Z',
  updatedAt: '2026-11-25T02:00:00.000Z',
  threadId: null,
};
const onClose = jest.fn();
const onOpenThread = jest.fn<Promise<void>, [string]>();
let cancelFromHardwareBack: (() => void) | undefined;
const onConfirmationBackChange = (cancel?: () => void) => {
  cancelFromHardwareBack = cancel;
};
let tree: Renderer.ReactTestRenderer;

async function mount(groupCode?: string) {
  await act(async () => {
    tree = Renderer.create(
      <ApplicantGroupJoinSheet
        token={token}
        code={groupCode}
        palette={palettes.light}
        language="zh"
        onClose={onClose}
        onOpenThread={onOpenThread}
        onConfirmationBackChange={onConfirmationBackChange}
      />,
    );
  });
}

const button = (label: string) =>
  tree.root
    .findAllByProps({ accessibilityLabel: label })
    .find(element => typeof element.props.onPress === 'function');
const texts = () =>
  tree.root
    .findAllByType(Text)
    .map(element => element.props.children)
    .filter((label): label is string => typeof label === 'string');

async function press(label: string) {
  const target = button(label);
  expect(target).toBeDefined();
  expect(target!.props.disabled).not.toBe(true);
  await act(async () => target!.props.onPress());
}

beforeEach(() => jest.resetAllMocks());
afterEach(async () => {
  await act(async () => tree?.unmount());
});

test('scanning reads a preview and submits only after an explicit button press', async () => {
  api.preview.mockResolvedValueOnce({ groupTitle: pending.groupTitle });
  api.submit.mockResolvedValueOnce({ request: pending });
  await mount(code);
  expect(api.preview).toHaveBeenCalledWith(code, token);
  expect(api.submit).not.toHaveBeenCalled();
  expect(texts()).toContain(pending.groupTitle);
  expect(button('打开群聊')).toBeUndefined();

  await press('提交申请');
  expect(api.submit).toHaveBeenCalledTimes(1);
  expect(api.submit).toHaveBeenCalledWith(code, token);
  expect(texts().some(label => label.startsWith('待审批'))).toBe(true);
  expect(button('打开群聊')).toBeUndefined();
});

test('a revoked code shows an explicit error and can be rechecked without submitting', async () => {
  api.preview
    .mockRejectedValueOnce(
      new MiaoxunApiError('invalid code', {
        status: 404,
        code: 'GROUP_JOIN_CODE_INVALID',
      }),
    )
    .mockResolvedValueOnce({ groupTitle: pending.groupTitle });
  await mount(code);
  expect(texts()).toContain('二维码已过期或失效，请索取新码。');
  expect(button('提交申请')).toBeUndefined();

  await press('重试读取二维码');
  expect(api.preview).toHaveBeenCalledTimes(2);
  expect(texts()).toContain(pending.groupTitle);
  expect(texts()).not.toContain('二维码已过期或失效，请索取新码。');
  expect(api.submit).not.toHaveBeenCalled();
});

test('withdrawal cancellation preserves pending status and confirmed withdrawal uses the receipt', async () => {
  api.listMyRequests.mockResolvedValueOnce({ requests: [pending] });
  api.cancel.mockResolvedValueOnce({
    request: { ...pending, status: 'cancelled' },
  });
  await mount();

  await press('撤回申请');
  expect(cancelFromHardwareBack).toBeDefined();
  await act(async () => cancelFromHardwareBack?.());
  expect(cancelFromHardwareBack).toBeUndefined();
  expect(onClose).not.toHaveBeenCalled();
  expect(api.cancel).not.toHaveBeenCalled();

  await press('撤回申请');
  await press('取消');
  expect(api.cancel).not.toHaveBeenCalled();
  expect(texts().some(label => label.startsWith('待审批'))).toBe(true);

  await press('撤回申请');
  await press('确认撤回');
  expect(api.cancel).toHaveBeenCalledWith(pending.id, token);
  expect(texts().some(label => label.startsWith('已撤回'))).toBe(true);
  expect(button('撤回申请')).toBeUndefined();
});

test('refresh reveals an approved active chat and omits entry after membership is inactive', async () => {
  const approved = { ...pending, status: 'approved' as const };
  api.listMyRequests
    .mockResolvedValueOnce({ requests: [pending] })
    .mockResolvedValueOnce({
      requests: [{ ...approved, threadId: 'personal-group-thread' }],
    })
    .mockResolvedValueOnce({ requests: [approved] });
  onOpenThread.mockResolvedValue(undefined);
  await mount();
  expect(button('打开群聊')).toBeUndefined();

  await press('刷新申请');
  expect(texts().some(label => label.startsWith('已通过'))).toBe(true);
  await press('打开群聊');
  expect(onOpenThread).toHaveBeenCalledWith('personal-group-thread');

  await press('刷新申请');
  expect(texts().some(label => label.startsWith('已通过'))).toBe(true);
  expect(button('打开群聊')).toBeUndefined();
});
