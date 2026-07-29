import type { GroupType } from '../types/api';

export type TravelPartyType = 'INDIVIDUAL' | 'GROUP';

export function toGroupType(travelParty: TravelPartyType): GroupType {
  return travelParty === 'INDIVIDUAL' ? 'SOLO' : 'FRIENDS';
}

export function toTravelPartyType(groupType: GroupType): TravelPartyType {
  return groupType === 'SOLO' ? 'INDIVIDUAL' : 'GROUP';
}
