module.exports = {
  presets: ['module:@react-native/babel-preset'],
  // Must stay last: compiles worklets used by react-native-keyboard-controller
  // and react-native-reanimated.
  plugins: ['react-native-worklets/plugin'],
};
