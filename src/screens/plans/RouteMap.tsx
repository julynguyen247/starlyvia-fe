import { Ionicons } from '@expo/vector-icons';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  LocationManager,
  Map,
  Marker,
  type MapProps,
  UserLocation,
} from '@maplibre/maplibre-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../../context/LanguageContext';
import { useAppTheme } from '../../context/ThemeContext';
import { radius, shadows, spacing, stickerPalette, typography, type ThemeColors } from '../../theme/tokens';
import type { PlanStop, RouteCoordinate } from '../../types/api';

type Props = {
  geometry: RouteCoordinate[];
  onInteractionChange?: (interacting: boolean) => void;
  showUserLocation?: boolean;
  stops: PlanStop[];
};

const mapStyles = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
} as const;

function hasCoordinate(stop: PlanStop): stop is PlanStop & RouteCoordinate {
  return typeof stop.latitude === 'number' && typeof stop.longitude === 'number';
}

export function RouteMap({ geometry, onInteractionChange, showUserLocation = false, stops }: Props) {
  const cameraRef = useRef<CameraRef>(null);
  const currentZoomRef = useRef(5);
  const [followingUser, setFollowingUser] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const { colors, resolvedScheme } = useAppTheme();
  const { t } = useLanguage();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const locatedStops = stops.filter(hasCoordinate);
  const routeFeature = useMemo<GeoJSON.Feature<GeoJSON.LineString>>(() => ({
    geometry: {
      coordinates: geometry.map((coordinate) => [coordinate.longitude, coordinate.latitude]),
      type: 'LineString',
    },
    properties: {},
    type: 'Feature',
  }), [geometry]);

  const fitRoute = useCallback(() => {
    if (!geometry.length) return;
    const longitudes = geometry.map((coordinate) => coordinate.longitude);
    const latitudes = geometry.map((coordinate) => coordinate.latitude);
    const bounds: [number, number, number, number] = [
      Math.min(...longitudes),
      Math.min(...latitudes),
      Math.max(...longitudes),
      Math.max(...latitudes),
    ];

    if (bounds[0] === bounds[2] && bounds[1] === bounds[3]) {
      cameraRef.current?.easeTo({ center: [bounds[0], bounds[1]], duration: 420, zoom: 14 });
      currentZoomRef.current = 14;
      return;
    }
    cameraRef.current?.fitBounds(bounds, {
      duration: 620,
      padding: { bottom: 54, left: 42, right: 42, top: 42 },
    });
  }, [geometry]);

  useEffect(() => {
    const frame = requestAnimationFrame(fitRoute);
    return () => cancelAnimationFrame(frame);
  }, [fitRoute]);

  const rememberZoom: NonNullable<MapProps['onRegionDidChange']> = (event) => {
    currentZoomRef.current = event.nativeEvent.zoom;
  };

  function zoomBy(change: number) {
    const nextZoom = Math.min(19, Math.max(1, currentZoomRef.current + change));
    currentZoomRef.current = nextZoom;
    cameraRef.current?.zoomTo(nextZoom, { duration: 260 });
  }

  async function focusUser() {
    const position = await LocationManager.getCurrentPosition();
    if (!position) return;
    const { latitude, longitude } = position.coords;
    currentZoomRef.current = 16;
    setFollowingUser(true);
    cameraRef.current?.easeTo({ center: [longitude, latitude], duration: 420, zoom: 16 });
  }

  return (
    <View style={styles.shell}>
      <Map
        accessibilityLabel={t('plan.routeMapLabel')}
        attribution
        attributionPosition={{ bottom: 8, left: 8 }}
        compass
        compassPosition={{ top: 12, right: 12 }}
        doubleTapHoldZoom
        doubleTapZoom
        dragPan
        key={resolvedScheme}
        mapStyle={mapStyles[resolvedScheme]}
        onDidFailLoadingMap={() => setMapFailed(true)}
        onDidFinishLoadingMap={() => {
          setMapFailed(false);
          requestAnimationFrame(fitRoute);
        }}
        onRegionDidChange={rememberZoom}
        onTouchCancel={() => onInteractionChange?.(false)}
        onTouchEnd={() => onInteractionChange?.(false)}
        onTouchStart={() => {
          setFollowingUser(false);
          onInteractionChange?.(true);
        }}
        preferredFramesPerSecond={45}
        scaleBar={false}
        style={StyleSheet.absoluteFill}
        touchPitch={false}
        touchRotate={false}
        touchZoom
      >
        <Camera
          maxZoom={19}
          minZoom={1}
          ref={cameraRef}
          trackUserLocation={followingUser ? 'course' : undefined}
        />
        <GeoJSONSource data={routeFeature} id="plan-route" tolerance={0.45}>
          <Layer
            id="plan-route-outline"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': colors.primaryDark, 'line-opacity': 0.74, 'line-width': 9 }}
            type="line"
          />
          <Layer
            id="plan-route-line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': stickerPalette.violet, 'line-width': 5 }}
            type="line"
          />
        </GeoJSONSource>

        {showUserLocation ? <UserLocation accuracy heading minDisplacement={5} /> : null}

        {locatedStops.map((stop, index) => {
          const isEndpoint = index === 0 || index === locatedStops.length - 1;

          return (
            <Marker
              accessibilityLabel={t('plan.routeStopLabel', { index: index + 1, name: stop.name })}
              anchor="center"
              id={`route-stop-${stop.id}`}
              key={stop.id}
              lngLat={[stop.longitude, stop.latitude]}
            >
              <View style={styles.markerBoundary}>
                <View style={[styles.marker, index === 0 && styles.startMarker, index === locatedStops.length - 1 && styles.endMarker]}>
                  <Text style={[styles.markerText, isEndpoint && styles.markerTextEndpoint]}>{index + 1}</Text>
                </View>
              </View>
            </Marker>
          );
        })}
      </Map>

      {mapFailed ? (
        <View accessibilityLiveRegion="polite" style={styles.failureCard}>
          <Ionicons color={colors.danger} name="cloud-offline-outline" size={21} />
          <Text style={styles.failureText}>{t('map.failureText')}</Text>
        </View>
      ) : null}

      <View style={styles.controls}>
        {showUserLocation ? (
          <Pressable
            accessibilityLabel={t('plan.followMyLocation')}
            accessibilityRole="button"
            accessibilityState={{ selected: followingUser }}
            onPress={() => void focusUser()}
            style={({ pressed }) => [styles.control, followingUser && styles.controlSelected, pressed && styles.pressed]}
          >
            <Ionicons color={followingUser ? colors.onPrimary : colors.text} name="locate" size={20} />
          </Pressable>
        ) : null}
        <Pressable accessibilityLabel={t('map.zoomIn')} accessibilityRole="button" onPress={() => zoomBy(1)} style={({ pressed }) => [styles.control, pressed && styles.pressed]}>
          <Ionicons color={colors.text} name="add" size={22} />
        </Pressable>
        <Pressable accessibilityLabel={t('map.zoomOut')} accessibilityRole="button" onPress={() => zoomBy(-1)} style={({ pressed }) => [styles.control, pressed && styles.pressed]}>
          <Ionicons color={colors.text} name="remove" size={22} />
        </Pressable>
        <Pressable accessibilityLabel={t('plan.fitRoute')} accessibilityRole="button" onPress={fitRoute} style={({ pressed }) => [styles.control, pressed && styles.pressed]}>
          <Ionicons color={colors.text} name="scan-outline" size={20} />
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    control: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.pill, borderWidth: 1, height: 44, justifyContent: 'center', width: 44, ...shadows },
    controlSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    controls: { bottom: spacing.md, gap: spacing.sm, position: 'absolute', right: spacing.md },
    endMarker: { backgroundColor: stickerPalette.coral },
    failureCard: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.danger, borderRadius: radius.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, left: spacing.md, padding: spacing.sm, position: 'absolute', right: 68, top: spacing.md },
    failureText: { color: colors.textMuted, flex: 1, fontSize: typography.caption, lineHeight: 17 },
    marker: { alignItems: 'center', backgroundColor: colors.primary, borderColor: colors.white, borderRadius: radius.pill, borderWidth: 2, height: 34, justifyContent: 'center', width: 34 },
    markerBoundary: { alignItems: 'center', borderColor: colors.black, borderRadius: radius.pill, borderWidth: 2, justifyContent: 'center', padding: 1, ...shadows },
    markerText: { color: colors.onPrimary, fontSize: typography.caption, fontWeight: '900' },
    markerTextEndpoint: { color: colors.onSticker },
    pressed: { opacity: 0.72, transform: [{ scale: 0.95 }] },
    shell: { backgroundColor: colors.primaryDark, borderColor: colors.border, borderRadius: radius.lg, borderWidth: 1, height: 330, overflow: 'hidden', position: 'relative' },
    startMarker: { backgroundColor: stickerPalette.green },
  });
}
