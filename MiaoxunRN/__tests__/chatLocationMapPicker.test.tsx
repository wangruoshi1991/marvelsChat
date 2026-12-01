import React from 'react';
import {
  GestureResponderEvent,
  PanResponder,
  PanResponderGestureState,
} from 'react-native';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { ChatLocationMapPicker } from '../src/features/messages/ChatLocationMapPicker';
import { chatLocationApi } from '../src/services/api/chatLocationApi';
import { palettes } from '../src/shared/theme';

afterEach(() => jest.restoreAllMocks());

it('uses the actual map tiles before applying a settled pin movement', async () => {
  jest.spyOn(chatLocationApi, 'availability').mockResolvedValue({
    map: true,
    search: false,
    attribution: 'Map fixture',
  });
  const createPan = jest.spyOn(PanResponder, 'create');
  const select = jest.fn();
  const moving = jest.fn();
  const location = { latitude: 31.2304, longitude: 121.4737 };
  const props = {
    token: 'fixture',
    location,
    palette: palettes.light,
    language: 'en' as const,
    locked: false,
    onSelect: select,
    onMoving: moving,
  };
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(<ChatLocationMapPicker {...props} />);
  });
  const canvas = tree.root
    .findAllByProps({ testID: 'chat-location-map' })
    .find(node => typeof node.props.onLayout === 'function')!;
  await act(async () =>
    canvas.props.onLayout({
      nativeEvent: { layout: { width: 340, height: 244 } },
    }),
  );
  const pan = createPan.mock.lastCall![0];
  const touch = {} as GestureResponderEvent;
  const gesture = (dx: number, dy: number) =>
    ({ dx, dy, numberActiveTouches: 1 } as PanResponderGestureState);
  expect(pan.onMoveShouldSetPanResponderCapture?.(touch, gesture(80, 0))).toBe(
    false,
  );
  const tiles = tree.root.findAll(
    node =>
      typeof node.props.onLoad === 'function' &&
      node.props.source?.uri?.includes('/api/location/chat-map/tiles/'),
  );
  expect(tiles.length).toBeGreaterThan(0);
  expect(tiles[0].props.source.headers.Authorization).toBe('Bearer fixture');
  await act(async () => tiles.forEach(tile => tile.props.onLoad()));
  expect(pan.onMoveShouldSetPanResponderCapture?.(touch, gesture(80, 0))).toBe(
    true,
  );
  act(() => pan.onPanResponderGrant?.(touch, gesture(0, 0)));
  act(() => pan.onPanResponderMove?.(touch, gesture(80, 0)));
  expect(select).not.toHaveBeenCalled();
  act(() => pan.onPanResponderRelease?.(touch, gesture(80, 0)));
  expect(moving.mock.calls).toEqual([[true], [false]]);
  expect(select).toHaveBeenCalledTimes(1);
  expect(select.mock.calls[0][0].longitude).toBeLessThan(location.longitude);
  expect(select.mock.calls[0][0].latitude).toBeCloseTo(location.latitude, 10);
  await act(async () => tree.unmount());
});
