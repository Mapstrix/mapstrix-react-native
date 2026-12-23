import type { StyleProp, ViewStyle } from 'react-native';

// Same shapes as @pawan-pk/react-native-mapbox-navigation, so switching is an import change.

export type Coordinate = {
  latitude: number;
  longitude: number;
};

export type Waypoint = Coordinate & {
  name?: string;
  /** Stop here (fires `onArrive`) when true; pass through when false. @default true */
  separatesLegs?: boolean;
};

/** A trip offered on the car screen (CarPlay and Android Auto). It starts from wherever the driver is. */
export type CarRoute = {
  id: string;
  title: string;
  /** A second line, such as the distance. */
  subtitle?: string;
  destination: Coordinate & { name?: string };
  waypoints?: Waypoint[];
};

export type RoadClosure = {
  description: string;
  /** The closed roads, as the highway authority names them. */
  roads: string[];
  /** Metres to where the closed stretch starts. */
  distance: number;
};

export type SpeedLimit = {
  /** As on the signs, or null where the limit is not known. */
  speed: number | null;
  unit: 'mph' | 'km/h';
};

export type WaypointEvent = Coordinate & {
  /** Waypoint name if given, otherwise its index. */
  name?: string;
  /** Index of the stop: 1 for the first stop after the origin. */
  index?: number;
};

export type Location = {
  latitude: number;
  longitude: number;
  heading: number;
  accuracy: number;
};

export type RouteProgress = {
  distanceTraveled: number;
  durationRemaining: number;
  fractionTraveled: number;
  distanceRemaining: number;
};

export type MapstrixEvent = {
  message?: string;
};

/** Instruction language: a BCP 47 tag such as `en`, `en-GB`, `fr`, `de`. */
export type Language = string;

export interface MapstrixNavigationProps {
  style?: StyleProp<ViewStyle>;
  mute?: boolean;
  showCancelButton?: boolean;
  startOrigin: Coordinate;
  waypoints?: Waypoint[];
  /** Overrides `separatesLegs` on every waypoint. */
  separateLegs?: boolean;
  destination: Coordinate & { title?: string };
  language?: Language;
  distanceUnit?: 'metric' | 'imperial';
  /** Drive the route with simulated locations. @default false */
  shouldSimulateRoute?: boolean;
  /** Routing profile. `driving-traffic` is the same as `driving` (no live traffic). @default 'driving-traffic' */
  travelMode?: 'driving' | 'driving-traffic' | 'walking' | 'cycling';
  /** Accepted for compatibility; no effect yet. */
  showsEndOfRouteFeedback?: boolean;
  /** Accepted for compatibility; no effect yet. */
  hideStatusView?: boolean;
  /** Overrides the token from the config plugin. */
  accessToken?: string;
  /** Overrides the API base URL from the config plugin. */
  baseUrl?: string;

  /** Offer a way round in the road closure warning. Leave it off when the route must be driven as planned. @default false */
  showDetourButton?: boolean;

  /** Show the speed limit, where it is known. Limits come from map data, which can be out of date: signs always come first. @default false */
  showSpeedLimit?: boolean;

  onLocationChange?: (location: Location) => void;
  /** The speed limit changed, or stopped being known. Fires with `showSpeedLimit` on or off. */
  onSpeedLimitChange?: (limit: SpeedLimit) => void;
  /** A known road closure is close ahead on the route. Fires once for each. */
  onRoadClosure?: (closure: RoadClosure) => void;
  onRouteProgressChange?: (progress: RouteProgress) => void;
  onError?: (error: MapstrixEvent) => void;
  onCancelNavigation?: (event: MapstrixEvent) => void;
  onArrive?: (point: WaypointEvent) => void;
}
