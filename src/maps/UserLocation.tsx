import * as React from 'react';

import { useMap } from './MapView';
import type { UserLocationProps } from './types';

/**
 * Shows the device's location on the map, like @rnmapbox/maps' `UserLocation`. The app must already hold the
 * location permission (for example from expo-location); without it nothing is shown.
 */
export function UserLocation({ visible = true, showsUserHeadingIndicator = false }: UserLocationProps) {
  const map = useMap('UserLocation');
  React.useEffect(() => {
    map.setUserLocation({ visible, showsUserHeadingIndicator });
  }, [map, visible, showsUserHeadingIndicator]);
  React.useEffect(() => () => map.setUserLocation(null), [map]);
  return null;
}
