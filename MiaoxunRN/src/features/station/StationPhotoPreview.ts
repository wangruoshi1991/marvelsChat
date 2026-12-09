import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';
import type { StationPhotoViewerProps } from './StationPhotoViewer';

export type StationPhotoPreviewRequest = Omit<
  StationPhotoViewerProps,
  'onClose'
> & {
  origin: { threadId: string } | { workspaceId: string };
  onRemoved?: () => void;
  restoreFocus?: () => void;
};

export const StationPhotoPreviewContext = createContext<
  | ((request: StationPhotoPreviewRequest) => (() => void) | undefined)
  | undefined
>(undefined);

export function useStationPhotoPreview(scope?: object) {
  const open = useContext(StationPhotoPreviewContext);
  const currentOpen = useRef(open);
  useLayoutEffect(() => {
    currentOpen.current = open;
  }, [open]);
  const release = useRef<(() => void) | undefined>(undefined);
  const dismiss = useCallback(() => {
    const invalidate = release.current;
    release.current = undefined;
    invalidate?.();
  }, []);
  useLayoutEffect(() => dismiss, [dismiss, scope]);

  return {
    dismiss,
    open: (request: StationPhotoPreviewRequest) => {
      if (release.current) return false;
      const invalidate = currentOpen.current?.({
        ...request,
        onRemoved: () => {
          if (!invalidate || release.current !== invalidate) return;
          release.current = undefined;
          request.onRemoved?.();
        },
      });
      release.current = invalidate;
      return Boolean(invalidate);
    },
  };
}
