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
  return {
    NavigationContainer: ({ children }) =>
      React.createElement(React.Fragment, null, children),
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      reset: jest.fn(),
      setOptions: jest.fn(),
    }),
  };
});

jest.mock('@react-navigation/native-stack', () => {
  const React = require('react');
  const { View } = require('react-native');
  const createNativeStackNavigator = () => ({
    Navigator: ({ children }) =>
      React.createElement(View, { testID: 'stack-navigator' }, children),
    Screen: ({ children, component: Component }) =>
      children !== undefined
        ? React.createElement(View, null, children)
        : React.createElement(Component ?? View, null),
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
