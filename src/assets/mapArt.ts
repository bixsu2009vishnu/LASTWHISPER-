import forestImg from './images/map_forest_night_1797235259135.jpg';
import hospitalImg from './images/map_abandoned_hospital_1797235259976.jpg';
import schoolImg from './images/map_abandoned_school_1797235259089.jpg';
import factoryImg from './images/map_factory_1797235259732.jpg';
import mansionImg from './images/map_mansion_1797235260653.jpg';
import type { MapId } from '../../shared/types.ts';

export const MAP_LOADING_IMAGES: Record<MapId, string> = {
  forest_night: forestImg,
  hospital: hospitalImg,
  school: schoolImg,
  factory: factoryImg,
  mansion: mansionImg,
};
