import { requireNativeView } from 'expo';
import * as React from 'react';
import type { NativeSyntheticEvent } from 'react-native';

import type { CameraProps, CameraStop, MapState, MapViewProps, MapViewRef, OnPressEvent, Position, PressFeature, UserLocationProps } from './types';

/** One layer, as the native view receives it. */
export type LayerSpec = {
  id: string;
  type: 'line' | 'circle' | 'fill' | 'symbol';
  sourceID: string;
  style: Record<string, unknown>;
  filter?: unknown[];
  minZoomLevel?: number;
  maxZoomLevel?: number;
  belowLayerID?: string;
  aboveLayerID?: string;
};

export type SourceSpec = {
  id: string;
  shape: unknown;
  pressable: boolean;
  hitbox: number;
  onPress?: (event: OnPressEvent) => void;
};

type CameraSpec = Omit<CameraProps, keyof CameraStop | 'defaultSettings'> & {
  defaultSettings?: CameraStop;
  stop?: CameraStop;
  revision: number;
};

type MapRegistry = {
  setSource(spec: SourceSpec): void;
  removeSource(id: string): void;
  setLayer(spec: LayerSpec): void;
  removeLayer(id: string): void;
  setCamera(spec: Omit<CameraSpec, 'revision'> | null, changed: boolean): void;
  setUserLocation(props: UserLocationProps | null): void;
  /** Imperative camera moves from a Camera ref. */
  runCamera(stop: CameraStop): void;
};

export const MapContext = React.createContext<MapRegistry | null>(null);

export function useMap(component: string): MapRegistry {
  const map = React.useContext(MapContext);
  if (!map) throw new Error(`${component} must be inside a <MapView>`);
  return map;
}

type NativeCameraState = {
  center: Position;
  zoom: number;
  heading: number;
  pitch: number;
  bounds: { ne: Position; sw: Position };
  isGestureActive?: boolean;
};

type NativeProps = Omit<MapViewProps, 'onPress' | 'onLongPress' | 'onCameraChanged' | 'onMapIdle' | 'onDidFinishLoadingMap' | 'onDidFailLoadingMap' | 'children'> & {
  sources: string;
  camera: string;
  userLocation: string;
  onPress?: (e: NativeSyntheticEvent<PressPayload>) => void;
  onLongPress?: (e: NativeSyntheticEvent<PressPayload>) => void;
  onCameraChanged?: (e: NativeSyntheticEvent<NativeCameraState>) => void;
  onMapIdle?: (e: NativeSyntheticEvent<NativeCameraState>) => void;
  onDidFinishLoadingMap?: (e: NativeSyntheticEvent<object>) => void;
  onDidFailLoadingMap?: (e: NativeSyntheticEvent<{ message: string }>) => void;
  onSourcePress?: (e: NativeSyntheticEvent<{ sourceId: string; features: string; longitude: number; latitude: number; x: number; y: number }>) => void;
};

type PressPayload = { longitude: number; latitude: number; x: number; y: number };

type NativeMapViewHandle = {
  setCamera(json: string): Promise<void>;
  getCameraState(): Promise<NativeCameraState>;
};

const NativeMapView = requireNativeView<NativeProps>('MapstrixMaps') as unknown as React.ComponentType<NativeProps & { ref?: React.Ref<NativeMapViewHandle> }>;

const toMapState = (s: NativeCameraState): MapState => ({
  properties: { center: s.center, bounds: s.bounds, zoom: s.zoom, heading: s.heading, pitch: s.pitch },
  gestures: { isGestureActive: !!s.isGestureActive },
});

const toPressFeature = (p: PressPayload): PressFeature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
  properties: { screenPointX: p.x, screenPointY: p.y },
});

/**
 * A Mapstrix map, like @rnmapbox/maps' `MapView`. Children (`Camera`, `UserLocation`, `ShapeSource` with layers)
 * describe what to show; the native Mapstrix map SDKs render it with MapLibre.
 */
export const MapView = React.forwardRef<MapViewRef, MapViewProps>(function MapView(props, ref) {
  const { children, onPress, onLongPress, onCameraChanged, onMapIdle, onDidFinishLoadingMap, onDidFailLoadingMap, styleURL, ...rest } = props;
  const nativeRef = React.useRef<NativeMapViewHandle>(null);
  const [sources, setSources] = React.useState<Record<string, SourceSpec>>({});
  const [layers, setLayers] = React.useState<LayerSpec[]>([]);
  const [camera, setCameraSpec] = React.useState<CameraSpec | null>(null);
  const [userLocation, setUserLocationProps] = React.useState<UserLocationProps | null>(null);
  const sourcesRef = React.useRef(sources);
  sourcesRef.current = sources;

  const registry = React.useMemo<MapRegistry>(
    () => ({
      setSource: (spec) => setSources((s) => ({ ...s, [spec.id]: spec })),
      removeSource: (id) =>
        setSources((s) => {
          const { [id]: _, ...others } = s;
          return others;
        }),
      setLayer: (spec) =>
        setLayers((ls) => {
          const i = ls.findIndex((l) => l.id === spec.id);
          if (i < 0) return [...ls, spec];
          const next = ls.slice();
          next[i] = spec;
          return next;
        }),
      removeLayer: (id) => setLayers((ls) => ls.filter((l) => l.id !== id)),
      setCamera: (spec, changed) =>
        setCameraSpec((prev) => (spec ? { ...spec, revision: (prev?.revision ?? 0) + (changed ? 1 : 0) } : null)),
      setUserLocation: setUserLocationProps,
      runCamera: (stop) => {
        nativeRef.current?.setCamera(JSON.stringify(stop)).catch(() => {});
      },
    }),
    [],
  );

  React.useImperativeHandle(
    ref,
    () => ({
      getCenter: async () => (await nativeRef.current!.getCameraState()).center,
      getZoom: async () => (await nativeRef.current!.getCameraState()).zoom,
      getVisibleBounds: async () => {
        const { bounds } = await nativeRef.current!.getCameraState();
        return [bounds.ne, bounds.sw];
      },
    }),
    [],
  );

  // Sources with their layers, in the order the layers were declared.
  const sourcesJSON = React.useMemo(
    () =>
      JSON.stringify(
        Object.values(sources).map((s) => ({
          id: s.id,
          shape: s.shape ?? { type: 'FeatureCollection', features: [] },
          pressable: s.pressable,
          hitbox: s.hitbox,
          layers: layers.filter((l) => l.sourceID === s.id),
        })),
      ),
    [sources, layers],
  );

  return (
    <MapContext.Provider value={registry}>
      <NativeMapView
        ref={nativeRef}
        {...rest}
        styleURL={styleURL ?? 'mapstrix://styles/mapstrix/mapstrix-light'}
        sources={sourcesJSON}
        camera={camera ? JSON.stringify(camera) : ''}
        userLocation={userLocation ? JSON.stringify(userLocation) : ''}
        onPress={onPress && ((e) => onPress(toPressFeature(e.nativeEvent)))}
        onLongPress={onLongPress && ((e) => onLongPress(toPressFeature(e.nativeEvent)))}
        onCameraChanged={onCameraChanged && ((e) => onCameraChanged(toMapState(e.nativeEvent)))}
        onMapIdle={onMapIdle && ((e) => onMapIdle(toMapState(e.nativeEvent)))}
        onDidFinishLoadingMap={onDidFinishLoadingMap && (() => onDidFinishLoadingMap())}
        onDidFailLoadingMap={onDidFailLoadingMap && ((e) => onDidFailLoadingMap(e.nativeEvent))}
        onSourcePress={(e) => {
          const { sourceId, features, longitude, latitude, x, y } = e.nativeEvent;
          sourcesRef.current[sourceId]?.onPress?.({
            features: JSON.parse(features),
            coordinates: { latitude, longitude },
            point: { x, y },
          });
        }}
      />
      {children}
    </MapContext.Provider>
  );
});
