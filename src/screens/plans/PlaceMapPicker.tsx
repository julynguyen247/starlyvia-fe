import { Ionicons } from '@expo/vector-icons';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type MapProps,
  UserLocation,
} from '@maplibre/maplibre-react-native';
import type { FilterSpecification } from '@maplibre/maplibre-gl-style-spec';
import { type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../../context/LanguageContext';
import { useAppTheme } from '../../context/ThemeContext';
import {
  radius,
  spacing,
  stickerPalette,
  typography,
  type ThemeColors,
} from '../../theme/tokens';
import type { PlaceDetails, RouteCoordinate } from '../../types/api';

export type MapViewport = {
  bounds: {
    west: number;
    south: number;
    east: number;
    north: number;
  };
  latitude: number;
  longitude: number;
  zoom: number;
};

type Props = {
  focusCoordinate: RouteCoordinate | null;
  locating: boolean;
  nearbyPlaces: PlaceDetails[];
  onInteractionChange?: (interacting: boolean) => void;
  onLocate: () => void;
  onSelectCoordinate: (coordinate: RouteCoordinate) => void;
  onSelectPlace: (place: PlaceDetails) => void;
  onViewportChange: (viewport: MapViewport, userInitiated: boolean) => void;
  selectedCoordinate: RouteCoordinate | null;
  showUserLocation: boolean;
};

const worldViewport: MapViewport = {
  bounds: { east: 180, north: 85, south: -85, west: -180 },
  latitude: 20,
  longitude: 0,
  zoom: 1.4,
};

const mapStyles = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
} as const;

function isCoordinate(value: PlaceDetails): value is PlaceDetails & RouteCoordinate {
  return value.latitude !== null && value.longitude !== null;
}

function placeCategory(place: PlaceDetails): string {
  const categories = place.categories ?? [];
  const category = categories.find((value) => (
    value.startsWith('catering')
    || value.startsWith('commercial')
    || value.startsWith('accommodation')
    || value.startsWith('education')
    || value.startsWith('healthcare')
    || value.startsWith('entertainment')
    || value.startsWith('leisure')
    || value.startsWith('tourism')
    || value.startsWith('service')
    || value.startsWith('religion')
    || value.startsWith('sport')
    || value.startsWith('public_transport')
    || value.startsWith('parking')
    || value.startsWith('rental')
    || value.startsWith('childcare')
  ));
  return category?.split('.')[0] ?? 'place';
}

const clusterFilter: FilterSpecification = ['has', 'point_count'];
const placeFilter: FilterSpecification = ['!', ['has', 'point_count']];

export function PlaceMapPicker({
  focusCoordinate,
  locating,
  nearbyPlaces,
  onInteractionChange,
  onLocate,
  onSelectCoordinate,
  onSelectPlace,
  onViewportChange,
  selectedCoordinate,
  showUserLocation,
}: Props) {
  const cameraRef = useRef<CameraRef>(null);
  const { colors, resolvedScheme } = useAppTheme();
  const { t } = useLanguage();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [mapFailed, setMapFailed] = useState(false);
  const currentZoomRef = useRef(selectedCoordinate ? 14 : worldViewport.zoom);
  const userTouchedMapRef = useRef(false);
  const placesWithCoordinates = useMemo(() => nearbyPlaces.filter(isCoordinate), [nearbyPlaces]);
  const placeById = useMemo(() => new globalThis.Map(
    placesWithCoordinates.map((place) => [
      place.providerPlaceId ?? `${place.latitude},${place.longitude}`,
      place,
    ]),
  ), [placesWithCoordinates]);
  const placeCollection = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: placesWithCoordinates.map((place) => {
      const id = place.providerPlaceId ?? `${place.latitude},${place.longitude}`;
      return {
        type: 'Feature',
        id,
        geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
        properties: { category: placeCategory(place), id, name: place.name ?? t('map.nearbyPlace') },
      };
    }),
  }), [placesWithCoordinates, t]);

  useEffect(() => {
    if (!selectedCoordinate) return;
    userTouchedMapRef.current = false;
    cameraRef.current?.easeTo({
      center: [selectedCoordinate.longitude, selectedCoordinate.latitude],
      duration: 420,
      zoom: 14,
    });
    currentZoomRef.current = 14;
  }, [selectedCoordinate]);

  useEffect(() => {
    if (!focusCoordinate) return;
    userTouchedMapRef.current = false;
    cameraRef.current?.easeTo({
      center: [focusCoordinate.longitude, focusCoordinate.latitude],
      duration: 520,
      zoom: 15,
    });
    currentZoomRef.current = 15;
  }, [focusCoordinate]);

  const selectMapPoint: NonNullable<MapProps['onPress']> = (event) => {
    const [longitude, latitude] = event.nativeEvent.lngLat;
    onSelectCoordinate({ latitude, longitude });
  };

  const emitViewport: NonNullable<MapProps['onRegionDidChange']> = (event) => {
    const [longitude, latitude] = event.nativeEvent.center;
    const [west, south, east, north] = event.nativeEvent.bounds;
    currentZoomRef.current = event.nativeEvent.zoom;
    const userInitiated = event.nativeEvent.userInteraction || userTouchedMapRef.current;
    userTouchedMapRef.current = false;
    onViewportChange({
      bounds: { east, north, south, west },
      latitude,
      longitude,
      zoom: event.nativeEvent.zoom,
    }, userInitiated);
  };

  const selectPlaceFeature: NonNullable<ComponentProps<typeof GeoJSONSource>['onPress']> = (event) => {
    event.stopPropagation();
    const feature = event.nativeEvent.features[0];
    if (!feature) return;

    if (feature.properties?.cluster) {
      if (feature.geometry.type !== 'Point') return;
      const [longitude, latitude] = feature.geometry.coordinates;
      if (typeof longitude !== 'number' || typeof latitude !== 'number') return;
      userTouchedMapRef.current = true;
      cameraRef.current?.easeTo({
        center: [longitude, latitude],
        duration: 320,
        zoom: Math.min(19, currentZoomRef.current + 2),
      });
      return;
    }

    const id = feature.properties?.id;
    if (typeof id !== 'string') return;
    const place = placeById.get(id);
    if (place) onSelectPlace(place);
  };

  function zoomBy(change: number) {
    const nextZoom = Math.min(19, Math.max(1, currentZoomRef.current + change));
    currentZoomRef.current = nextZoom;
    userTouchedMapRef.current = true;
    cameraRef.current?.zoomTo(nextZoom, { duration: 260 });
  }

  function showWorld() {
    userTouchedMapRef.current = false;
    cameraRef.current?.easeTo({
      center: [worldViewport.longitude, worldViewport.latitude],
      duration: 520,
      zoom: worldViewport.zoom,
    });
    currentZoomRef.current = worldViewport.zoom;
  }

  return (
    <View style={styles.shell}>
      <Map
        accessibilityLabel={t('map.label')}
        attribution
        attributionPosition={{ bottom: 8, left: 8 }}
        compass
        compassPosition={{ top: 64, right: 12 }}
        doubleTapHoldZoom
        doubleTapZoom
        dragPan
        key={resolvedScheme}
        mapStyle={mapStyles[resolvedScheme]}
        onDidFailLoadingMap={() => setMapFailed(true)}
        onDidFinishLoadingMap={() => setMapFailed(false)}
        onPress={selectMapPoint}
        onRegionDidChange={emitViewport}
        onTouchCancel={() => onInteractionChange?.(false)}
        onTouchEnd={() => onInteractionChange?.(false)}
        onTouchStart={() => {
          userTouchedMapRef.current = true;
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
          initialViewState={{
            center: selectedCoordinate
              ? [selectedCoordinate.longitude, selectedCoordinate.latitude]
              : [worldViewport.longitude, worldViewport.latitude],
            zoom: selectedCoordinate ? 14 : worldViewport.zoom,
          }}
          maxZoom={19}
          minZoom={1}
          ref={cameraRef}
        />

        {showUserLocation ? <UserLocation accuracy heading minDisplacement={5} /> : null}

        <GeoJSONSource
          cluster
          clusterMaxZoom={14}
          clusterRadius={42}
          data={placeCollection}
          id="visible-places"
          onPress={selectPlaceFeature}
        >
          <Layer
            filter={clusterFilter}
            id="place-cluster-boundaries"
            paint={{
              'circle-color': colors.black,
              'circle-radius': 23,
            }}
            type="circle"
          />
          <Layer
            filter={clusterFilter}
            id="place-clusters"
            paint={{
              'circle-color': stickerPalette.violet,
              'circle-radius': 19,
              'circle-stroke-color': colors.white,
              'circle-stroke-width': 2,
            }}
            type="circle"
          />
          <Layer
            filter={clusterFilter}
            id="place-cluster-count"
            layout={{
              'text-font': ['Noto Sans Regular'],
              'text-field': ['get', 'point_count_abbreviated'],
              'text-size': 12,
            }}
            paint={{ 'text-color': colors.onSticker }}
            type="symbol"
          />
          <Layer
            filter={placeFilter}
            id="place-point-boundaries"
            paint={{
              'circle-color': colors.black,
              'circle-radius': 13,
            }}
            type="circle"
          />
          <Layer
            filter={placeFilter}
            id="place-points"
            paint={{
              'circle-color': [
                'match',
                ['get', 'category'],
                'catering', stickerPalette.coral,
                'commercial', stickerPalette.green,
                'accommodation', stickerPalette.blue,
                'education', stickerPalette.yellow,
                'healthcare', stickerPalette.coral,
                'entertainment', stickerPalette.yellow,
                'leisure', stickerPalette.orange,
                'tourism', stickerPalette.violet,
                'service', stickerPalette.blue,
                'religion', stickerPalette.violet,
                'sport', stickerPalette.orange,
                'public_transport', stickerPalette.blue,
                'parking', stickerPalette.blue,
                'rental', stickerPalette.green,
                'childcare', stickerPalette.yellow,
                stickerPalette.green,
              ],
              'circle-radius': 9,
              'circle-stroke-color': colors.white,
              'circle-stroke-width': 2,
            }}
            type="circle"
          />
          <Layer
            filter={placeFilter}
            id="place-labels"
            layout={{
              'text-anchor': 'top',
              'text-font': ['Noto Sans Regular'],
              'text-field': ['get', 'name'],
              'text-max-width': 12,
              'text-offset': [0, 1.2],
              'text-size': 11,
            }}
            minzoom={15}
            paint={{
              'text-color': colors.text,
              'text-halo-color': colors.surface,
              'text-halo-width': 1.5,
            }}
            type="symbol"
          />
        </GeoJSONSource>

        {selectedCoordinate ? (
          <Marker
            accessibilityLabel={t('map.selectedPin')}
            anchor="bottom"
            id="selected-stop"
            lngLat={[selectedCoordinate.longitude, selectedCoordinate.latitude]}
          >
            <View style={styles.selectedMarkerWrap}>
              <View style={styles.selectedMarkerLabel}>
                <Text numberOfLines={1} style={styles.selectedMarkerText}>{t('map.yourStop')}</Text>
              </View>
              <View style={styles.selectedMarkerBoundary}>
                <View style={styles.selectedMarker}>
                  <Ionicons color={colors.onSticker} name="location" size={24} />
                </View>
              </View>
            </View>
          </Marker>
        ) : null}
      </Map>

      <View pointerEvents="none" style={styles.mapBadge}>
        <View style={styles.mapBadgeIcon}>
          <Ionicons color={colors.onSticker} name="finger-print-outline" size={16} />
        </View>
        <View>
          <Text style={styles.mapBadgeTitle}>{t('map.tapToPin')}</Text>
          <Text style={styles.mapBadgeText}>{t('map.dragToRoam')}</Text>
        </View>
      </View>

      {mapFailed ? (
        <View accessibilityLiveRegion="polite" style={styles.failureCard}>
          <Ionicons color={colors.danger} name="cloud-offline-outline" size={24} />
          <View style={styles.failureCopy}>
            <Text style={styles.failureTitle}>{t('map.failureTitle')}</Text>
            <Text style={styles.failureText}>{t('map.failureText')}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.mapControls}>
        <Pressable
          accessibilityLabel={t(locating ? 'map.locating' : 'map.currentLocation')}
          accessibilityRole="button"
          accessibilityState={{ busy: locating, disabled: locating }}
          disabled={locating}
          onPress={onLocate}
          style={({ pressed }) => [
            styles.controlButton,
            styles.locationButton,
            locating && styles.controlButtonDisabled,
            pressed && styles.pressed,
          ]}
        >
          {locating ? (
            <ActivityIndicator color={colors.onPrimary} size="small" />
          ) : (
            <Ionicons color={colors.onPrimary} name="locate" size={21} />
          )}
        </Pressable>
        <Pressable
          accessibilityLabel={t('map.zoomIn')}
          accessibilityRole="button"
          onPress={() => zoomBy(1)}
          style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}
        >
          <Ionicons color={colors.text} name="add" size={22} />
        </Pressable>
        <Pressable
          accessibilityLabel={t('map.zoomOut')}
          accessibilityRole="button"
          onPress={() => zoomBy(-1)}
          style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}
        >
          <Ionicons color={colors.text} name="remove" size={22} />
        </Pressable>
        <Pressable
          accessibilityLabel={t('map.showWorld')}
          accessibilityRole="button"
          onPress={showWorld}
          style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}
        >
          <Ionicons color={colors.text} name="earth-outline" size={20} />
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    failureCard: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: colors.surface,
      borderColor: colors.danger,
      borderRadius: radius.md,
      borderWidth: 1,
      bottom: spacing.md,
      flexDirection: 'row',
      gap: spacing.sm,
      left: spacing.md,
      padding: spacing.md,
      position: 'absolute',
      right: 72,
    },
    failureCopy: { flex: 1, gap: 2 },
    failureText: { color: colors.textMuted, fontSize: typography.caption, lineHeight: 17 },
    failureTitle: { color: colors.text, fontSize: typography.small, fontWeight: '900' },
    mapBadge: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: colors.primaryDark,
      borderColor: stickerPalette.violet,
      borderRadius: radius.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: spacing.sm,
      left: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 7,
      position: 'absolute',
      top: spacing.md,
    },
    mapBadgeIcon: {
      alignItems: 'center',
      backgroundColor: stickerPalette.green,
      borderRadius: radius.pill,
      height: 28,
      justifyContent: 'center',
      width: 28,
    },
    mapBadgeText: { color: colors.heroTextMuted, fontSize: 10, fontWeight: '700' },
    mapBadgeTitle: { color: colors.heroText, fontSize: typography.caption, fontWeight: '900', letterSpacing: 0.7 },
    pressed: { opacity: 0.72, transform: [{ scale: 0.95 }] },
    selectedMarker: {
      alignItems: 'center',
      backgroundColor: stickerPalette.coral,
      borderColor: colors.white,
      borderRadius: radius.pill,
      borderWidth: 2,
      height: 48,
      justifyContent: 'center',
      width: 48,
    },
    selectedMarkerBoundary: {
      alignItems: 'center',
      borderColor: colors.black,
      borderRadius: radius.pill,
      borderWidth: 2,
      justifyContent: 'center',
      padding: 1,
    },
    selectedMarkerLabel: {
      backgroundColor: colors.primaryDark,
      borderColor: stickerPalette.violet,
      borderRadius: radius.pill,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: 4,
    },
    selectedMarkerText: { color: colors.heroText, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
    selectedMarkerWrap: { alignItems: 'center', gap: 3 },
    shell: {
      backgroundColor: colors.primaryDark,
      borderColor: stickerPalette.violet,
      borderRadius: radius.xl,
      borderWidth: 1,
      height: 420,
      overflow: 'hidden',
      position: 'relative',
    },
    controlButton: {
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderColor: stickerPalette.violet,
      borderRadius: radius.pill,
      borderWidth: 1,
      height: 46,
      justifyContent: 'center',
      width: 46,
    },
    controlButtonDisabled: { opacity: 0.72 },
    locationButton: { backgroundColor: colors.primary, borderColor: colors.white },
    mapControls: { bottom: spacing.md, gap: spacing.sm, position: 'absolute', right: spacing.md },
  });
}
