import type { SecondFloorExitOptions } from './useSecondFloorExitGesture';

/** The active floor page can host a bottom-edge exit alongside native scrolling. */
export type SecondFloorPageScrollProps = {
  floorExit?: SecondFloorExitOptions;
};
