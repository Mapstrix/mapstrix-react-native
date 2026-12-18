// Map component types. Names and shapes follow @rnmapbox/maps (Mapbox's React Native API), so code that uses
// MapView, Camera, ShapeSource and the layer components moves over with an import change.
import type { StyleProp, ViewStyle } from 'react-native';

/** [longitude, latitude] */
export type Position = [number, number];

/** GeoJSON (RFC 7946), the subset the map components use. */
export type Geometry =
  | { type: 'Point'; coordinates: number[] }
  | { type: 'MultiPoint' | 'LineString'; coordinates: number[][] }
  | { type: 'MultiLineString' | 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }
  | { type: 'GeometryCollection'; geometries: Geometry[] };
export type Feature<G extends Geometry = Geometry, P = Record<string, unknown>> = {
  type: 'Feature';
  id?: string | number;
  geometry: G;
  properties: P;
};
export type FeatureCollection<G extends Geometry = Geometry, P = Record<string, unknown>> = {
  type: 'FeatureCollection';
  features: Feature<G, P>[];
};
export type GeoJSONShape = Geometry | Feature | FeatureCollection;

/** A MapLibre / Mapbox style expression, for example `['get', 'name']`. */
export type Expression = [string, ...unknown[]];
export type Value<T> = T | Expression;

export const StyleURL = {
  /** Mapstrix light (the default). */
  Light: 'mapstrix://styles/mapstrix/mapstrix-light',
  Dark: 'mapstrix://styles/mapstrix/mapstrix-dark',
  /** Mapbox names, for easy migration. Mapstrix has one road style per theme. */
  Street: 'mapstrix://styles/mapstrix/mapstrix-light',
  Outdoors: 'mapstrix://styles/mapstrix/mapstrix-light',
} as const;

export type CameraPadding = {
  paddingTop?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  paddingRight?: number;
};

export type CameraBounds = CameraPadding & {
  ne: Position;
  sw: Position;
};

export type CameraAnimationMode = 'flyTo' | 'easeTo' | 'linearTo' | 'moveTo' | 'none';

/** What `Camera.setCamera` takes, like @rnmapbox/maps' `CameraStop`. */
export type CameraStop = {
  centerCoordinate?: Position;
  zoomLevel?: number;
  heading?: number;
  pitch?: number;
  bounds?: CameraBounds;
  padding?: CameraPadding;
  /** Milliseconds. @default 2000 for flyTo, 1000 otherwise; 0 jumps. */
  animationDuration?: number;
  animationMode?: CameraAnimationMode;
};

export type CameraProps = CameraStop & {
  /** Where the map starts, applied once. */
  defaultSettings?: CameraStop;
  /** Keep the camera on the user's location. */
  followUserLocation?: boolean;
  followZoomLevel?: number;
  followHeading?: number;
  followPitch?: number;
  minZoomLevel?: number;
  maxZoomLevel?: number;
  /** Keep the camera's centre inside these bounds. */
  maxBounds?: { ne: Position; sw: Position };
};

export type CameraRef = {
  setCamera(stop: CameraStop): void;
  fitBounds(ne: Position, sw: Position, padding?: number | [number, number] | [number, number, number, number], animationDuration?: number): void;
  flyTo(centerCoordinate: Position, animationDuration?: number): void;
  moveTo(centerCoordinate: Position, animationDuration?: number): void;
  zoomTo(zoomLevel: number, animationDuration?: number): void;
};

/** The camera as reported by map events, like @rnmapbox/maps' `MapState`. */
export type MapState = {
  properties: {
    center: Position;
    bounds: { ne: Position; sw: Position };
    zoom: number;
    heading: number;
    pitch: number;
  };
  gestures: { isGestureActive: boolean };
};

export type PressFeature = Feature<{ type: 'Point'; coordinates: number[] }, { screenPointX: number; screenPointY: number }>;

export type OnPressEvent = {
  features: Feature[];
  coordinates: { latitude: number; longitude: number };
  point: { x: number; y: number };
};

export type MapViewProps = {
  style?: StyleProp<ViewStyle>;
  /** A style URL: `StyleURL.Light`, `mapstrix://styles/...`, `mapbox://styles/...` (mapped to Mapstrix) or https. */
  styleURL?: string;
  compassEnabled?: boolean;
  /** Show OpenStreetMap attribution (the ODbL requires it on any map). @default true */
  attributionEnabled?: boolean;
  scrollEnabled?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  pitchEnabled?: boolean;
  onPress?: (feature: PressFeature) => void;
  onLongPress?: (feature: PressFeature) => void;
  /** While the camera moves. */
  onCameraChanged?: (state: MapState) => void;
  /** When the camera stops moving. */
  onMapIdle?: (state: MapState) => void;
  onDidFinishLoadingMap?: () => void;
  onDidFailLoadingMap?: (error: { message: string }) => void;
  children?: React.ReactNode;
};

export type MapViewRef = {
  getCenter(): Promise<Position>;
  getZoom(): Promise<number>;
  getVisibleBounds(): Promise<[Position, Position]>;
};

export type UserLocationProps = {
  /** @default true */
  visible?: boolean;
  /** Show an arrow pointing along the direction of travel. */
  showsUserHeadingIndicator?: boolean;
};

export type ShapeSourceProps = {
  id: string;
  /** GeoJSON: a Feature, FeatureCollection or Geometry. */
  shape?: GeoJSONShape;
  /** Called with the features of this source's layers under a tap. */
  onPress?: (event: OnPressEvent) => void;
  /** Extra tap area around the touch, in points. @default 12 */
  hitbox?: number;
  children?: React.ReactNode;
};

type LayerBase = {
  id: string;
  /** Defaults to the enclosing ShapeSource. */
  sourceID?: string;
  filter?: Expression;
  minZoomLevel?: number;
  maxZoomLevel?: number;
  /** Insert below this style layer, for example a label layer, so labels stay on top. */
  belowLayerID?: string;
  aboveLayerID?: string;
};

export type LineLayerStyle = {
  lineColor?: Value<string>;
  lineWidth?: Value<number>;
  lineOpacity?: Value<number>;
  lineCap?: Value<'butt' | 'round' | 'square'>;
  lineJoin?: Value<'bevel' | 'round' | 'miter'>;
  lineDasharray?: number[];
  lineBlur?: Value<number>;
  lineOffset?: Value<number>;
  lineGapWidth?: Value<number>;
  lineSortKey?: Value<number>;
  visibility?: 'visible' | 'none';
};

export type CircleLayerStyle = {
  circleColor?: Value<string>;
  circleRadius?: Value<number>;
  circleOpacity?: Value<number>;
  circleBlur?: Value<number>;
  circleStrokeColor?: Value<string>;
  circleStrokeWidth?: Value<number>;
  circleStrokeOpacity?: Value<number>;
  circleSortKey?: Value<number>;
  circlePitchAlignment?: 'map' | 'viewport';
  visibility?: 'visible' | 'none';
};

export type FillLayerStyle = {
  fillColor?: Value<string>;
  fillOpacity?: Value<number>;
  fillOutlineColor?: Value<string>;
  fillSortKey?: Value<number>;
  visibility?: 'visible' | 'none';
};

export type SymbolLayerStyle = {
  /** A property expression such as `['get', 'name']`, or `{name}`. */
  textField?: Value<string>;
  /** Font names from the Mapstrix fonts API. @default ['Noto Sans Regular'] */
  textFont?: string[];
  textSize?: Value<number>;
  textColor?: Value<string>;
  textHaloColor?: Value<string>;
  textHaloWidth?: Value<number>;
  textOpacity?: Value<number>;
  textAnchor?: Value<'center' | 'left' | 'right' | 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'>;
  textOffset?: [number, number];
  textMaxWidth?: Value<number>;
  textAllowOverlap?: boolean;
  textIgnorePlacement?: boolean;
  textOptional?: boolean;
  textTransform?: Value<'none' | 'uppercase' | 'lowercase'>;
  textLetterSpacing?: Value<number>;
  textJustify?: Value<'auto' | 'left' | 'center' | 'right'>;
  symbolPlacement?: 'point' | 'line' | 'line-center';
  symbolSortKey?: Value<number>;
  visibility?: 'visible' | 'none';
};

export type LineLayerProps = LayerBase & { style?: LineLayerStyle };
export type CircleLayerProps = LayerBase & { style?: CircleLayerStyle };
export type FillLayerProps = LayerBase & { style?: FillLayerStyle };
export type SymbolLayerProps = LayerBase & { style?: SymbolLayerStyle };
