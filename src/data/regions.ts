import type { Region } from './types';

export const regions: Region[] = [
  {
    id: 'emilia-romagna',
    name: 'Emilia-Romagna',
    blurb: 'Rich, hearty sauces',
    image: require('../../assets/images/regions/emilia-romagna.jpg'),
  },
  {
    id: 'tuscany',
    name: 'Tuscany',
    blurb: 'Simple, timeless flavors',
    image: require('../../assets/images/regions/tuscany.jpg'),
  },
];

export function getRegion(id: string): Region | undefined {
  return regions.find((region) => region.id === id);
}
