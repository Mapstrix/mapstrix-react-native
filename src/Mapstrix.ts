import { requireNativeModule } from 'expo';

type NativeModule = {
  setAccessToken(token: string, baseUrl: string | null): void;
  getAccessToken(): string | null;
};

const native = requireNativeModule<NativeModule>('MapstrixMaps');

/**
 * Process-wide settings, like `Mapbox.setAccessToken` in @rnmapbox/maps. Only needed when the token is not set
 * by the config plugin; call it before the first map or navigation view is shown.
 */
export const Mapstrix = {
  setAccessToken(token: string, baseUrl?: string): void {
    native.setAccessToken(token, baseUrl ?? null);
  },
  getAccessToken(): string | null {
    return native.getAccessToken();
  },
};
