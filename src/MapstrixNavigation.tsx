import { requireNativeView } from 'expo';
import * as React from 'react';
import { PermissionsAndroid, Platform, StyleSheet, Text, View } from 'react-native';
import type { NativeSyntheticEvent, Permission } from 'react-native';

import type { Location, MapstrixEvent, MapstrixNavigationProps, RoadClosure, RouteProgress, SpeedLimit, WaypointEvent } from './types';

type NativeProps = Omit<
  MapstrixNavigationProps,
  'startOrigin' | 'destination' | 'onLocationChange' | 'onRouteProgressChange' | 'onRoadClosure' | 'onSpeedLimitChange' | 'onError' | 'onCancelNavigation' | 'onArrive'
> & {
  startOrigin: [number, number];
  destination: [number, number];
  destinationTitle?: string;
  onLocationChange?: (event: NativeSyntheticEvent<Location>) => void;
  onRouteProgressChange?: (event: NativeSyntheticEvent<RouteProgress>) => void;
  onRoadClosure?: (event: NativeSyntheticEvent<RoadClosure>) => void;
  onSpeedLimitChange?: (event: NativeSyntheticEvent<SpeedLimit>) => void;
  onError?: (event: NativeSyntheticEvent<MapstrixEvent>) => void;
  onCancelNavigation?: (event: NativeSyntheticEvent<MapstrixEvent>) => void;
  onArrive?: (event: NativeSyntheticEvent<WaypointEvent>) => void;
};

const NativeView: React.ComponentType<NativeProps> = requireNativeView('MapstrixNavigation');

// Location only. The trip notification of background guidance also needs POST_NOTIFICATIONS on Android 13+;
// the app asks for it (guidance runs without it, the notification is just hidden).
const permissions: Permission[] = ['android.permission.ACCESS_FINE_LOCATION'];

/**
 * Full-screen turn-by-turn navigation: banner, voice, route line, follow camera, ETA.
 * Props and events match `@pawan-pk/react-native-mapbox-navigation`.
 */
export default function MapstrixNavigation(props: MapstrixNavigationProps) {
  const [prepared, setPrepared] = React.useState(Platform.OS !== 'android');
  const [error, setError] = React.useState<string>();
  const onError = props.onError;

  React.useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelled = false;
    (async () => {
      try {
        const result = await PermissionsAndroid.requestMultiple(permissions);
        if (cancelled) return;
        if (result[permissions[0]] === PermissionsAndroid.RESULTS.GRANTED) {
          setPrepared(true);
        } else {
          setError('Permission is not granted.');
          onError?.({ message: 'Permission is not granted.' });
        }
      } catch (e) {
        const message = (e as Error).message;
        setError(message);
        onError?.({ message });
      }
    })();
    return () => {
      cancelled = true;
    };
    // Ask once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!prepared) {
    return (
      <View style={[props.style, styles.centered]}>
        <Text style={[styles.message, error ? styles.error : null]}>{error ?? 'Loading...'}</Text>
      </View>
    );
  }

  const {
    startOrigin,
    destination,
    style,
    distanceUnit = 'imperial',
    onArrive,
    onLocationChange,
    onRouteProgressChange,
    onRoadClosure,
    onSpeedLimitChange,
    onCancelNavigation,
    ...rest
  } = props;

  return (
    <View style={style}>
      <NativeView
        {...rest}
        style={styles.fill}
        distanceUnit={distanceUnit}
        startOrigin={[startOrigin.longitude, startOrigin.latitude]}
        destination={[destination.longitude, destination.latitude]}
        destinationTitle={destination.title}
        onLocationChange={(e) => onLocationChange?.(e.nativeEvent)}
        onRouteProgressChange={(e) => onRouteProgressChange?.(e.nativeEvent)}
        onRoadClosure={(e) => onRoadClosure?.(e.nativeEvent)}
        onSpeedLimitChange={(e) => onSpeedLimitChange?.(e.nativeEvent)}
        onError={(e) => onError?.(e.nativeEvent)}
        onArrive={(e) => onArrive?.(e.nativeEvent)}
        onCancelNavigation={(e) => onCancelNavigation?.(e.nativeEvent)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { justifyContent: 'center', alignItems: 'center' },
  message: { textAlign: 'center', fontSize: 16 },
  error: { color: 'red' },
});
