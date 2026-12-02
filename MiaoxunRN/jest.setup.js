/* eslint-env jest */

const ReactNative = require('react-native');

ReactNative.NativeModules.MiaoxunConfigModule = {
  apiBaseURL: 'http://127.0.0.1:4390',
  bundleIdentifier: 'com.wangruoshi.miaoxun',
  buildNumber: '45',
};
ReactNative.NativeModules.QRCodeScannerModule = {
  scan: jest.fn(async () => 'miaoxun://ai/900202606160001'),
};
ReactNative.NativeModules.MiaoxunHapticsModule = {
  trigger: jest.fn(),
};

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    GestureHandlerRootView: props =>
      React.createElement(View, { ...props, testID: 'gesture-handler-root' }),
  };
});

jest.mock('react-native-screens', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    enableScreens: jest.fn(),
    Screen: props => React.createElement(View, props),
    ScreenContainer: props => React.createElement(View, props),
    ScreenStack: props => React.createElement(View, props),
  };
});

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  // Shared mutable nav state. A real native-stack keeps covered screens
  // mounted, so the mock renders the initial screen always and overlays the
  // pushed screen's component on top.
  let _currentScreen = 'Root';
  const _listeners = new Set();
  const notify = () => _listeners.forEach(fn => fn());

  const navRef = {
    navigate: jest.fn(name => {
      _currentScreen = name;
      notify();
    }),
    goBack: jest.fn(() => {
      _currentScreen = 'Root';
      notify();
    }),
    reset: jest.fn(),
    dispatch: jest.fn(action => {
      if (action.type === 'POP_TO_TOP') {
        _currentScreen = 'Root';
        notify();
      }
    }),
    getCurrentRoute: () => ({ name: _currentScreen }),
    setOptions: jest.fn(),
    isReady: jest.fn(() => true),
    canGoBack: jest.fn(() => _currentScreen !== 'Root'),
    addListener: (_, fn) => {
      _listeners.add(fn);
      return () => _listeners.delete(fn);
    },
  };

  function NavigationContainer({ children }) {
    const [, forceUpdate] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => {
      _listeners.add(forceUpdate);
      return () => _listeners.delete(forceUpdate);
    }, []);

    // Collect Screen registrations one level down (Navigator > Screen).
    const screens = {};
    React.Children.forEach(children, navigatorChild => {
      React.Children.forEach(navigatorChild?.props?.children, screenChild => {
        if (screenChild?.props?.name && screenChild?.props?.component) {
          screens[screenChild.props.name] = screenChild.props.component;
        }
      });
    });

    const root = screens.Root;
    const pushed =
      _currentScreen !== 'Root' ? screens[_currentScreen] : undefined;
    return (
      <>
        {root ? React.createElement(root) : null}
        {pushed ? React.createElement(pushed) : null}
      </>
    );
  }

  return {
    NavigationContainer,
    StackActions: { popToTop: () => ({ type: 'POP_TO_TOP' }) },
    createNavigationContainerRef: () => navRef,
    useNavigation: () => navRef,
  };
});

jest.mock('@react-navigation/native-stack', () => {
  const React = require('react');
  const createNativeStackNavigator = () => ({
    Navigator: ({ children }) =>
      React.createElement(React.Fragment, null, children),
    Screen: () => null,
  });
  return { createNativeStackNavigator };
});

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly',
  },
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
  setGenericPassword: jest.fn(async () => true),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  getString: jest.fn(async () => ''),
  setString: jest.fn(),
}));

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    WebView: React.forwardRef((props, ref) => {
      const injectJavaScript = React.useRef(jest.fn()).current;
      React.useImperativeHandle(ref, () => ({ injectJavaScript }));
      return React.createElement(View, {
        ...props,
        injectJavaScript,
        testID: 'avatar-webview',
      });
    }),
  };
});

jest.mock('react-native-video', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: React.forwardRef((props, ref) => {
      const seek = React.useRef(jest.fn()).current;
      React.useImperativeHandle(ref, () => ({ seek }));
      return React.createElement(View, {
        ...props,
        seek,
        testID: 'native-video',
      });
    }),
  };
});

jest.mock('react-native-qrcode-svg', () => {
  const React = require('react');
  const { View } = require('react-native');
  return function QRCodeMock() {
    return React.createElement(View, { testID: 'qr-code' });
  };
});

jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);

require('react-native-reanimated').setUpTests();
