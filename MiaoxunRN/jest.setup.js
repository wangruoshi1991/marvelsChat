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
ReactNative.NativeModules.MiaoxunOverlayKeys = {
  setEscapeOwner: jest.fn(),
};
ReactNative.NativeModules.MiaoxunThreadListBridge = {
  enabled: false,
};

require('react-native-gesture-handler/jestSetup');
require('@shopify/flash-list/jestSetup');

jest.mock(
  'react-native-reanimated/lib/module/hook/useScrollOffset.native.js',
  () => {
    const { useScrollOffset } = jest.requireActual(
      'react-native-reanimated/lib/module/hook/useScrollOffset.native.js',
    );
    // The test renderer has no native scroll tag to subscribe to.
    return { useScrollOffset: (_ref, offset) => useScrollOffset(null, offset) };
  },
);

jest.mock('react-native-screens', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    enableScreens: jest.fn(),
    FullWindowOverlay: props => React.createElement(View, props),
    Screen: props => React.createElement(View, props),
    ScreenContainer: props => React.createElement(View, props),
    ScreenStack: props => React.createElement(View, props),
  };
});

jest.mock('@react-navigation/native-stack', () => {
  const React = require('react');
  const { View } = require('react-native');
  const {
    createNavigatorFactory,
    StackRouter,
    useNavigationBuilder,
  } = require('@react-navigation/native');

  // The container and router are real. Replace only the native view so the
  // mounted stack still exercises focus, route keys, and prevent-remove.
  function TestStackNavigator(props) {
    const { state, descriptors, navigation, NavigationContent } =
      useNavigationBuilder(StackRouter, props);
    return (
      <NavigationContent>
        {state.routes.map(route => (
          <View
            key={route.key}
            testID={`stack-screen-${route.name}`}
            screenOptions={descriptors[route.key].options}
            onTransitionEnd={closing =>
              navigation.emit({
                type: 'transitionEnd',
                target: route.key,
                data: { closing },
              })
            }
          >
            {descriptors[route.key].render()}
          </View>
        ))}
      </NavigationContent>
    );
  }

  return {
    createNativeStackNavigator: createNavigatorFactory(TestStackNavigator),
  };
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
      const video = React.useRef({
        seek: jest.fn(),
        pause: jest.fn(),
        dismissFullscreenPlayer: jest.fn(),
      }).current;
      React.useImperativeHandle(ref, () => video);
      return React.createElement(View, {
        ...props,
        ...video,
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
