import {
  defaultUIPreferences as serverDefaults,
  UI_COMPONENT_IDS,
  UI_PROTECTED_MODULES,
} from '../../shared/ui-preferences';
import {
  componentUIPreference,
  defaultUIPreferences,
  gestureUIPreference,
  isUIModuleVisible,
  mergeUIPreferences,
  preferenceSurfaces,
  orderedUIModules,
  orderedUIComponents,
  uiButtonSlot,
  uiDensityFactor,
  uiFontSize,
  uiRowGap,
} from '../src/features/ui/uiPreferences';

describe('UI preference session contract', () => {
  it('matches the shared contract apart from local empty components and the exit gesture', () => {
    const server = serverDefaults();
    const local = defaultUIPreferences();
    const exit = 'secondFloor.swipeToExit';
    expect(local).toStrictEqual({
      ...server,
      components: {},
      gestures: {
        ...server.gestures,
        [exit]: {
          ...server.gestures[exit],
          distance: 88,
          velocityThreshold: 0.55,
          animationMs: 220,
        },
      },
    });
    const saved = {
      ...local,
      gestures: {
        [exit]: {
          ...local.gestures[exit]!,
          distance: 55,
          velocityThreshold: 0.35,
          animationMs: 160,
        },
      },
    };
    expect(gestureUIPreference(saved, exit)).toStrictEqual(
      server.gestures[exit],
    );
  });

  it('isolates mutable gesture settings across sessions and component reads', () => {
    const id = 'messages.pullToSecondFloor';
    const first = defaultUIPreferences();
    first.gestures[id]!.enabled = false;
    gestureUIPreference(undefined, id).direction = 'right';
    expect(gestureUIPreference(first, id).enabled).toBe(false);
    expect(defaultUIPreferences().gestures[id]).toStrictEqual(
      serverDefaults().gestures[id],
    );
  });

  it('renders the shared control catalog and protects navigation in stale snapshots', () => {
    const saved = defaultUIPreferences();
    for (const surface of preferenceSurfaces) {
      saved.hiddenModules[surface] = [...UI_PROTECTED_MODULES[surface]];
      for (const moduleId of UI_PROTECTED_MODULES[surface]) {
        expect(isUIModuleVisible(saved, surface, moduleId)).toBe(true);
      }
      for (const id of UI_COMPONENT_IDS[surface]) {
        saved.components[surface] = { [id]: { visible: false } };
        expect(componentUIPreference(saved, surface, id)).toEqual({
          visible: false,
        });
      }
    }
  });

  it('merges confirmed semantic tokens, components and gestures by revision', () => {
    const current = defaultUIPreferences();
    const next = {
      ...current,
      revision: 3,
      surfaces: {
        ...current.surfaces,
        miao: { ...current.surfaces.miao, cardRadius: 24 },
      },
      components: {
        ...current.components,
        miao: {
          'miao.taskCard.details': { slot: 'topRight' as const, visible: true },
        },
      },
      gestures: {
        ...current.gestures,
        'secondFloor.swipeToExit': {
          ...current.gestures['secondFloor.swipeToExit']!,
          distance: 72,
        },
      },
    };
    const merged = mergeUIPreferences(current, next);
    expect(merged.revision).toBe(3);
    expect(merged.surfaces.miao.cardRadius).toBe(24);
    expect(merged.components.miao?.['miao.taskCard.details']?.slot).toBe(
      'topRight',
    );
    expect(merged.gestures['secondFloor.swipeToExit']?.distance).toBe(72);
  });

  it('reads only registered component ids', () => {
    const preferences = defaultUIPreferences();
    preferences.components = {
      messages: {
        'xun.threadList.newThread': {
          visible: false,
          label: '新建',
        },
        'messages.unknown': { visible: false, label: '不应读取' },
      },
    };

    expect(
      componentUIPreference(
        preferences,
        'messages',
        'xun.threadList.newThread',
      ),
    ).toEqual({ visible: false, label: '新建' });
    expect(
      componentUIPreference(preferences, 'messages', 'messages.unknown'),
    ).toEqual({});
    expect(
      componentUIPreference(preferences, 'miao', 'messages.unknown'),
    ).toEqual({});
    expect(
      componentUIPreference(undefined, 'messages', 'xun.threadList.newThread'),
    ).toEqual({});
  });

  it('treats hidden modules as explicit visibility while preserving defaults', () => {
    const preferences = defaultUIPreferences();
    preferences.hiddenModules.messages = ['taskInbox'];

    expect(isUIModuleVisible(preferences, 'messages', 'tabs')).toBe(true);
    expect(isUIModuleVisible(preferences, 'messages', 'taskInbox')).toBe(false);
    expect(isUIModuleVisible(undefined, 'messages', 'taskInbox')).toBe(true);
    expect(isUIModuleVisible(preferences, 'messages', 'unregistered')).toBe(
      true,
    );
  });

  it('keeps second-floor navigation and permissions visible', () => {
    const preferences = defaultUIPreferences();
    preferences.hiddenModules.secondFloor = ['toolTray', 'permissions'];

    expect(isUIModuleVisible(preferences, 'secondFloor', 'toolTray')).toBe(
      true,
    );
    expect(isUIModuleVisible(preferences, 'secondFloor', 'permissions')).toBe(
      true,
    );
  });

  it('orders only registered modules and appends missing modules safely', () => {
    const preferences = defaultUIPreferences();
    preferences.layout.messages.moduleOrder = ['composer', 'unknown', 'tabs'];

    expect(
      orderedUIModules(preferences, 'messages', [
        'tabs',
        'threadList',
        'composer',
        'taskInbox',
      ]),
    ).toEqual(['composer', 'tabs', 'threadList', 'taskInbox']);
    expect(
      orderedUIModules(undefined, 'messages', ['tabs', 'threadList']),
    ).toEqual(['tabs', 'threadList']);
  });

  it('uses gesture defaults and applies only supplied fields', () => {
    const preferences = defaultUIPreferences();
    preferences.gestures['secondFloor.swipeToExit'] = {
      ...preferences.gestures['secondFloor.swipeToExit']!,
      enabled: false,
      direction: 'left',
      distance: 120,
    };

    expect(
      gestureUIPreference(preferences, 'secondFloor.swipeToExit'),
    ).toMatchObject({
      enabled: false,
      direction: 'left',
      distance: 120,
      velocityThreshold: 0.55,
      animationMs: 220,
      action: 'goBack',
    });
    expect(
      gestureUIPreference(undefined, 'messages.pullToSecondFloor'),
    ).toMatchObject({
      enabled: true,
      direction: 'down',
      distance: 96,
      velocityThreshold: 0.35,
      animationMs: 180,
      action: 'openSecondFloor',
    });
  });

  it('keeps button scale in the semantic surface token', () => {
    const preferences = defaultUIPreferences();
    expect(preferences.surfaces.messages.buttonScale).toBe(1);
    expect(preferences.surfaces.miao.buttonScale).toBe(1);
    expect(preferences.surfaces.secondFloor.buttonScale).toBe(1);
  });

  it('consumes bounded density, font and row-gap values', () => {
    const preferences = defaultUIPreferences();
    preferences.density = 'spacious';
    preferences.fontScale = 1.2;
    preferences.surfaces.miao.rowGap = 12;

    expect(uiDensityFactor(preferences.density)).toBe(1.14);
    expect(uiRowGap(preferences, 'miao')).toBe(14);
    expect(uiFontSize(preferences, 15)).toBe(18);
    expect(uiFontSize(undefined, 15)).toBe(15);
  });

  it('resolves fixed slots and component order without arbitrary coordinates', () => {
    const preferences = defaultUIPreferences();
    preferences.layout.messages.buttonSlots.newAction = 'headerRight';
    preferences.components = {
      miao: {
        'miao.taskCard.details': { order: 0 },
        'miao.taskCard.participants': { order: 1 },
      },
    };

    expect(uiButtonSlot(preferences, 'messages', 'newAction')).toBe(
      'headerRight',
    );
    expect(
      orderedUIComponents(preferences, 'miao', [
        'miao.taskCard.participants',
        'miao.taskCard.details',
      ]),
    ).toEqual(['miao.taskCard.details', 'miao.taskCard.participants']);
  });
});
