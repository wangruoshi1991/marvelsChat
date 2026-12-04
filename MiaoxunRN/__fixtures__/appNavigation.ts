import {
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
  type ParamListBase,
} from '@react-navigation/native';
import type { ReactTestRenderer } from 'react-test-renderer';

export function appNavigation(renderer: ReactTestRenderer) {
  return renderer.root.findByType(NavigationContainer).props
    .ref as NavigationContainerRefWithCurrent<ParamListBase>;
}
