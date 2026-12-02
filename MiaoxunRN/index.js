/**
 * @format
 */

import { AppRegistry } from 'react-native';
import { enableScreens } from 'react-native-screens';
import App from './App';
import { name as appName } from './app.json';

// Enable native screen containers for react-navigation/native-stack.
// Must be called before any navigation component is rendered.
enableScreens();

AppRegistry.registerComponent(appName, () => App);
