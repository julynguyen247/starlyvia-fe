import { LocationManager } from '@maplibre/maplibre-react-native';
import { PermissionsAndroid, Platform } from 'react-native';

import type { RouteCoordinate } from '../types/api';

export type DeviceLocationErrorCode = 'location-denied' | 'location-unavailable' | 'location-unsupported';

export class DeviceLocationError extends Error {
  constructor(public readonly code: DeviceLocationErrorCode) {
    super(code);
    this.name = 'DeviceLocationError';
  }
}

async function requestAndroidPermission(): Promise<boolean> {
  const finePermission = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const coarsePermission = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
  const [hasFine, hasCoarse] = await Promise.all([
    PermissionsAndroid.check(finePermission),
    PermissionsAndroid.check(coarsePermission),
  ]);
  if (hasFine || hasCoarse) return true;

  const result = await PermissionsAndroid.requestMultiple([finePermission, coarsePermission]);
  return result[finePermission] === PermissionsAndroid.RESULTS.GRANTED
    || result[coarsePermission] === PermissionsAndroid.RESULTS.GRANTED;
}

async function requestForegroundPermission(): Promise<boolean> {
  if (Platform.OS === 'android') return requestAndroidPermission();
  if (Platform.OS === 'ios') return LocationManager.requestPermissions();
  return false;
}

function validCoordinate(value: number, minimum: number, maximum: number): boolean {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

export const deviceLocationService = {
  async getCurrentRouteOrigin(): Promise<RouteCoordinate> {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      throw new DeviceLocationError('location-unsupported');
    }

    if (!await requestForegroundPermission()) {
      throw new DeviceLocationError('location-denied');
    }

    const position = await LocationManager.getCurrentPosition();
    const latitude = position?.coords.latitude;
    const longitude = position?.coords.longitude;
    if (
      typeof latitude !== 'number'
      || typeof longitude !== 'number'
      || !validCoordinate(latitude, -90, 90)
      || !validCoordinate(longitude, -180, 180)
    ) {
      throw new DeviceLocationError('location-unavailable');
    }

    return { latitude, longitude };
  },
};
