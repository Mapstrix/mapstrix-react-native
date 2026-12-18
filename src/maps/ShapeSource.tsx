import * as React from 'react';

import { useMap } from './MapView';
import type { ShapeSourceProps } from './types';

export const SourceContext = React.createContext<string | undefined>(undefined);

/** A GeoJSON source, like @rnmapbox/maps' `ShapeSource`. Put layers inside it to draw its features. */
export function ShapeSource({ id, shape, onPress, hitbox = 12, children }: ShapeSourceProps) {
  const map = useMap('ShapeSource');
  const onPressRef = React.useRef(onPress);
  onPressRef.current = onPress;
  const shapeKey = React.useMemo(() => JSON.stringify(shape ?? null), [shape]);

  React.useEffect(() => {
    map.setSource({ id, shape: JSON.parse(shapeKey), pressable: !!onPress, hitbox, onPress: (e) => onPressRef.current?.(e) });
  }, [map, id, shapeKey, !!onPress, hitbox]);
  React.useEffect(() => () => map.removeSource(id), [map, id]);

  return <SourceContext.Provider value={id}>{children}</SourceContext.Provider>;
}
