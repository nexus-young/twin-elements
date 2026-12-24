import type { ElementId } from '../core/types';
import type { BlockKind } from '../combat/reactions';
import type { MonsterKind } from '../monsters/kinds';

export type LevelId = 'forest' | 'temple' | 'volcano';
export type Theme = LevelId;

/** A round clearing. Everything outside clearings and paths is steep hillside. */
export interface Area { x: number; z: number; r: number; h: number }
export interface Path { from: string; to: string; w: number }
/** A straight stretch of water or lava across the way. */
export interface River { kind: 'water' | 'lava'; x1: number; z1: number; x2: number; z2: number; w: number }

interface At { x: number; z: number }
/** Everything that can be worked. Parts with an `id` give a signal; doors, bridges, lifts and chests wait for signals in `needs`. */
export type PartDef =
  /** On while a hero stands on it. A heavy one needs Earth. */
  | (At & { kind: 'plate'; id: string; heavy?: boolean })
  /** Lit by fire. Everything with the same id must be lit. */
  | (At & { kind: 'torch'; id: string })
  /** Wakes for an attack or burst of its own element. With `hold` it falls asleep again after that many seconds. */
  | (At & { kind: 'crystal'; id: string; element: ElementId; hold?: number })
  /** Powered by Electro, or from afar by Electro-Charged. */
  | (At & { kind: 'coil'; id: string; hold?: number })
  /** Turned by Air. */
  | (At & { kind: 'mill'; id: string; hold: number })
  | (At & { kind: 'block'; what: BlockKind; w: number; turn?: number })
  /** Water or Dendro makes it grow; its bridge follows. */
  | (At & { kind: 'sprout'; id: string; element: 'water' | 'dendro' })
  | (At & { kind: 'door'; needs: readonly string[]; w: number; turn?: number; stay?: boolean })
  | (At & { kind: 'bridge'; needs: readonly string[]; w: number; long: number; turn?: number; style?: 'leaf' | 'stone' })
  /** Goes up by `rise` while its signals are on. */
  | (At & { kind: 'lift'; needs: readonly string[]; w: number; rise: number })
  /** Goes to and fro all the time. */
  | (At & { kind: 'mover'; to: At; w: number; seconds: number })
  | (At & { kind: 'ledge'; w: number; up: number })
  | (At & { kind: 'chest'; coins: number; needs?: readonly string[]; up?: number })
  | (At & { kind: 'sign'; text: string; r?: number })
  | (At & { kind: 'camp' });

export interface Encounter {
  id: string; x: number; z: number; r: number;
  waves: readonly (readonly (readonly [MonsterKind, number, number])[])[];
  boss?: boolean;
}
export interface LevelGem extends At { id: string; element?: ElementId; up?: number }
/** What to do next. It is done once all its signals are on. */
export interface Objective { text: string; needs: readonly string[]; at: At }

/** A level is only data: new ones are new files of this shape. */
export interface LevelDef {
  id: LevelId;
  name: string;
  about: string;
  theme: Theme;
  seed: number;
  start: At & { yaw: number };
  areas: Readonly<Record<string, Area>>;
  paths: readonly Path[];
  rivers: readonly River[];
  parts: readonly PartDef[];
  encounters: readonly Encounter[];
  gems: readonly LevelGem[];
  objectives: readonly Objective[];
  /** The way out, which opens when the boss is beaten. */
  exit: At;
  /** The power that beating the boss unlocks. */
  reward: { id: 'finisher' | 'wind' | 'crown'; name: string; about: string };
}
/** Anywhere the heroes can be: a level, or the island of the pillar challenge. */
export type Arena = Omit<LevelDef, 'id'> & { id: LevelId | 'island' };
