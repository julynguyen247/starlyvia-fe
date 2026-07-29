import { Linking } from 'react-native';

import type { RouteCoordinate, TravelMode } from '../types/api';

const googleTravelModes: Record<TravelMode, string> = {
  BICYCLE: 'bicycling',
  DRIVE: 'driving',
  WALK: 'walking',
};

function coordinates({ latitude, longitude }: RouteCoordinate): string {
  return `${latitude},${longitude}`;
}

export const deviceNavigationService = {
  async openGoogleMaps(destination: RouteCoordinate, travelMode: TravelMode): Promise<void> {
    const queryParameters: Array<[string, string]> = [
      ['api', '1'],
      ['destination', coordinates(destination)],
      ['travelmode', googleTravelModes[travelMode]],
      ['dir_action', 'navigate'],
    ];
    const query = queryParameters
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join('&');

    await Linking.openURL(`https://www.google.com/maps/dir/?${query}`);
  },
};
