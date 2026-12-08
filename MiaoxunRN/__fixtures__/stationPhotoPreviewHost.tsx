import React, { useState } from 'react';
import {
  StationPhotoPreviewContext,
  type StationPhotoPreviewRequest,
} from '../src/features/station/StationPhotoPreview';
import { StationPhotoViewer } from '../src/features/station/StationPhotoViewer';

export function StationPhotoPreviewHost({ children }: React.PropsWithChildren) {
  const [request, setRequest] = useState<StationPhotoPreviewRequest>();
  return (
    <StationPhotoPreviewContext.Provider
      value={next => {
        setRequest(next);
        return () =>
          setRequest(current => (current === next ? undefined : current));
      }}
    >
      {children}
      {request ? (
        <StationPhotoViewer
          {...request}
          onClose={() => {
            setRequest(undefined);
            request.onRemoved?.();
          }}
        />
      ) : null}
    </StationPhotoPreviewContext.Provider>
  );
}
