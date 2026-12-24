import { forest } from './forest';
import { temple } from './temple';
import type { LevelDef, LevelId } from './types';
import { volcano } from './volcano';

/** In the order they are unlocked. Add a level by adding its file here. */
export const LEVELS: readonly LevelDef[] = [forest, temple, volcano];
export const levelOf = (id: LevelId): LevelDef => LEVELS.find((l) => l.id === id)!;
