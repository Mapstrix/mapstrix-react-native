import * as React from 'react';

import { useMap } from './MapView';
import type { CameraProps, CameraRef, CameraStop, Position } from './types';

const STOP_KEYS = ['centerCoordinate', 'zoomLevel', 'heading', 'pitch', 'bounds', 'padding', 'animationDuration', 'animationMode'] as const;

/**
 * The map camera, like @rnmapbox/maps' `Camera`. Props move the camera when they change; the ref has
 * `setCamera`, `fitBounds`, `flyTo`, `moveTo` and `zoomTo`.
 */
export const Camera = React.forwardRef<CameraRef, CameraProps>(function Camera(props, ref) {
  const map = useMap('Camera');
  const stop: CameraStop = {};
  for (const k of STOP_KEYS) if (props[k] !== undefined) (stop as Record<string, unknown>)[k] = props[k];
  const hasStop = stop.centerCoordinate !== undefined || stop.zoomLevel !== undefined || stop.bounds !== undefined || stop.heading !== undefined || stop.pitch !== undefined;
  const stopKey = JSON.stringify(stop);
  const { defaultSettings, followUserLocation, followZoomLevel, followHeading, followPitch, minZoomLevel, maxZoomLevel, maxBounds } = props;
  const restKey = JSON.stringify([defaultSettings, followUserLocation, followZoomLevel, followHeading, followPitch, minZoomLevel, maxZoomLevel, maxBounds]);
  const lastStop = React.useRef<string | null>(null);

  React.useEffect(() => {
    const changed = hasStop && stopKey !== lastStop.current;
    lastStop.current = stopKey;
    map.setCamera(
      { defaultSettings, stop: hasStop ? stop : undefined, followUserLocation, followZoomLevel, followHeading, followPitch, minZoomLevel, maxZoomLevel, maxBounds },
      changed,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopKey, restKey]);

  React.useEffect(() => () => map.setCamera(null, false), [map]);

  React.useImperativeHandle(
    ref,
    () => ({
      setCamera: (s) => map.runCamera(s),
      fitBounds: (ne: Position, sw: Position, padding = 0, animationDuration = 0) => {
        const p = typeof padding === 'number' ? [padding, padding, padding, padding] : padding.length === 2 ? [padding[0], padding[1], padding[0], padding[1]] : padding;
        map.runCamera({
          bounds: { ne, sw, paddingTop: p[0], paddingRight: p[1], paddingBottom: p[2], paddingLeft: p[3] },
          animationDuration,
          animationMode: animationDuration ? 'easeTo' : 'moveTo',
        });
      },
      flyTo: (centerCoordinate, animationDuration = 2000) => map.runCamera({ centerCoordinate, animationDuration, animationMode: 'flyTo' }),
      moveTo: (centerCoordinate, animationDuration = 0) =>
        map.runCamera({ centerCoordinate, animationDuration, animationMode: animationDuration ? 'easeTo' : 'moveTo' }),
      zoomTo: (zoomLevel, animationDuration = 2000) => map.runCamera({ zoomLevel, animationDuration, animationMode: 'flyTo' }),
    }),
    [map],
  );

  return null;
});
