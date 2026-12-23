import { requireNativeModule } from 'expo';

import type { CarRoute } from './types';

const native = requireNativeModule<{ setCarRoutes(routes: CarRoute[]): Promise<void> }>('MapstrixNavigation');

/**
 * Replace the list of trips the driver can start from the car screen, best first: cars show only the first few.
 * The list is kept on the device, so the car can show it before the app has been opened again.
 */
export function setCarRoutes(routes: CarRoute[]): Promise<void> {
  return native.setCarRoutes(routes);
}
