import * as React from 'react';

import { useMap, type LayerSpec } from './MapView';
import { SourceContext } from './ShapeSource';
import type { CircleLayerProps, FillLayerProps, LineLayerProps, SymbolLayerProps } from './types';

type AnyLayerProps = LineLayerProps | CircleLayerProps | FillLayerProps | SymbolLayerProps;

/** `{name}` text templates become `['get', 'name']`, as Mapbox renderers read them. */
function normaliseStyle(type: LayerSpec['type'], style: Record<string, unknown> = {}): Record<string, unknown> {
  const out = { ...style };
  if (type === 'symbol') {
    const tf = out.textField;
    if (typeof tf === 'string') {
      const m = /^\{([^}]+)\}$/.exec(tf);
      if (m) out.textField = ['get', m[1]];
    }
    if (out.textField !== undefined && out.textFont === undefined) out.textFont = ['Noto Sans Regular'];
  }
  return out;
}

function useLayer(type: LayerSpec['type'], props: AnyLayerProps, component: string) {
  const map = useMap(component);
  const parentSource = React.useContext(SourceContext);
  const sourceID = props.sourceID ?? parentSource;
  if (!sourceID) throw new Error(`${component} "${props.id}" needs a sourceID or an enclosing ShapeSource`);
  const spec: LayerSpec = {
    id: props.id,
    type,
    sourceID,
    style: normaliseStyle(type, props.style as Record<string, unknown>),
    filter: props.filter,
    minZoomLevel: props.minZoomLevel,
    maxZoomLevel: props.maxZoomLevel,
    belowLayerID: props.belowLayerID,
    aboveLayerID: props.aboveLayerID,
  };
  const key = JSON.stringify(spec);
  React.useEffect(() => {
    map.setLayer(JSON.parse(key));
  }, [map, key]);
  React.useEffect(() => () => map.removeLayer(props.id), [map, props.id]);
}

/** Lines, for example a route. Like @rnmapbox/maps' `LineLayer`. */
export function LineLayer(props: LineLayerProps) {
  useLayer('line', props, 'LineLayer');
  return null;
}

/** Circles at points, for example search results. Like @rnmapbox/maps' `CircleLayer`. */
export function CircleLayer(props: CircleLayerProps) {
  useLayer('circle', props, 'CircleLayer');
  return null;
}

/** Filled polygons. Like @rnmapbox/maps' `FillLayer`. */
export function FillLayer(props: FillLayerProps) {
  useLayer('fill', props, 'FillLayer');
  return null;
}

/** Text labels. Like @rnmapbox/maps' `SymbolLayer`. Icons are not supported yet. */
export function SymbolLayer(props: SymbolLayerProps) {
  useLayer('symbol', props, 'SymbolLayer');
  return null;
}
