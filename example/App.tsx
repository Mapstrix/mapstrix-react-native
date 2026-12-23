import MapstrixNavigation, { Camera, CircleLayer, LineLayer, MapView, ShapeSource, StyleURL, SymbolLayer, UserLocation, type CameraRef } from '@mapstrix/react-native-navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';

const TOKEN = process.env.EXPO_PUBLIC_MAPSTRIX_ACCESS_TOKEN ?? '';
const BASE = process.env.EXPO_PUBLIC_MAPSTRIX_BASE_URL ?? 'https://api.mapstrix.com';

// Trafalgar Square -> Westminster Bridge (pass through) -> Waterloo.
const STOPS: [number, number, string][] = [
  [-0.128, 51.5079, 'Trafalgar Square'],
  [-0.1218, 51.5007, 'Westminster Bridge'],
  [-0.1132, 51.5031, 'Waterloo'],
];

const stopsShape = {
  type: 'FeatureCollection' as const,
  features: STOPS.map(([lng, lat, name]) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [lng, lat] }, properties: { name } })),
};

export default function App() {
  const [mode, setMode] = useState<'map' | 'navigation'>('map');
  const [status, setStatus] = useState('');
  const [dark, setDark] = useState(false);
  const [route, setRoute] = useState<number[][] | null>(null);
  const [selected, setSelected] = useState<string>();
  const camera = useRef<CameraRef>(null);

  useEffect(() => {
    const coords = STOPS.map(([lng, lat]) => `${lng},${lat}`).join(';');
    fetch(`${BASE}/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=full&access_token=${TOKEN}`)
      .then((r) => r.json())
      .then((b) => setRoute(b.routes?.[0]?.geometry?.coordinates ?? null))
      .catch((e) => console.log('[example] directions failed', e));
  }, []);

  if (mode === 'navigation') {
    return (
      <MapstrixNavigation
        style={styles.fill}
        startOrigin={{ latitude: 51.5079, longitude: -0.128 }}
        destination={{ latitude: 51.5031, longitude: -0.1132, title: 'Waterloo' }}
        waypoints={[{ latitude: 51.5007, longitude: -0.1218, name: 'Westminster Bridge', separatesLegs: false }]}
        language="en"
        distanceUnit="imperial"
        showCancelButton
        shouldSimulateRoute
        showDetourButton
        showSpeedLimit
        onSpeedLimitChange={(l) => console.log('[example] speed limit', l.speed, l.unit)}
        onRoadClosure={(c) => console.log('[example] road closure', c.roads.join(', '), Math.round(c.distance))}
        onRouteProgressChange={(p) => console.log('[example] progress', Math.round(p.distanceRemaining), Math.round(p.durationRemaining))}
        onError={(e) => console.log('[example] error', e.message)}
        onCancelNavigation={() => {
          setStatus('Navigation cancelled');
          setMode('map');
        }}
        onArrive={(p) => {
          setStatus(`Arrived at ${p.name}`);
          setMode('map');
        }}
      />
    );
  }

  return (
    <View style={styles.fill}>
      <MapView
        style={styles.fill}
        styleURL={dark ? StyleURL.Dark : StyleURL.Light}
        compassEnabled
        onPress={(f) => {
          console.log('[example] map press', f.geometry.coordinates.map((c) => c.toFixed(5)).join(','));
          setSelected(undefined);
        }}
        onLongPress={(f) => console.log('[example] long press', f.geometry.coordinates.join(','))}
        onMapIdle={(s) => console.log('[example] idle zoom', s.properties.zoom.toFixed(2))}
        onDidFinishLoadingMap={() => console.log('[example] map loaded')}
        onDidFailLoadingMap={(e) => console.log('[example] map failed', e.message)}
      >
        <Camera ref={camera} defaultSettings={{ centerCoordinate: [-0.121, 51.505], zoomLevel: 13.5 }} />
        <UserLocation />
        {route && (
          <ShapeSource id="route" shape={{ type: 'Feature', geometry: { type: 'LineString', coordinates: route }, properties: {} }}>
            <LineLayer id="route-casing" style={{ lineColor: '#0b4f8a', lineWidth: 9, lineCap: 'round', lineJoin: 'round' }} />
            <LineLayer id="route-line" style={{ lineColor: '#2a7de1', lineWidth: 6, lineCap: 'round', lineJoin: 'round' }} />
          </ShapeSource>
        )}
        <ShapeSource
          id="stops"
          shape={stopsShape}
          onPress={(e) => {
            const name = String(e.features[0]?.properties?.name);
            console.log('[example] stop press', name);
            setSelected(name);
          }}
        >
          <CircleLayer
            id="stop-circles"
            style={{ circleRadius: 8, circleColor: ['case', ['==', ['get', 'name'], selected ?? ''], '#e8590c', '#0b6b54'], circleStrokeColor: '#ffffff', circleStrokeWidth: 2 }}
          />
          <SymbolLayer id="stop-labels" style={{ textField: '{name}', textSize: 13, textOffset: [0, 1.4], textAnchor: 'top', textColor: dark ? '#ffffff' : '#1a1a1a', textHaloColor: dark ? '#000000' : '#ffffff', textHaloWidth: 1.5 }} />
        </ShapeSource>
      </MapView>
      <View style={styles.bar}>
        <Text style={styles.text}>{selected ?? (status || 'Tap a stop')}</Text>
        <View style={styles.row}>
          <Button title="Fit" onPress={() => camera.current?.fitBounds([-0.11, 51.509], [-0.13, 51.499], 60, 800)} />
          <Button title={dark ? 'Light' : 'Dark'} onPress={() => setDark((d) => !d)} />
          <Button title="Navigate" onPress={() => setMode('navigation')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { position: 'absolute', left: 12, right: 12, bottom: 32, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.95)', gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  text: { fontSize: 16, fontWeight: '600', color: '#1a1a1a' },
});
