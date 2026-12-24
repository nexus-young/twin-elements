import { freshProgress, readProgress, type Progress } from '../adventure/upgrades';
import { copyBindings, DEFAULT_BINDINGS, readBindings, type Bindings } from '../controls/actions';
import { ALL_ELEMENTS, type ElementId } from '../core/types';
import { LEVELS } from '../levels';

/** Separate from the 2D game, which saves under "twin-elements-v1". This file is the only one that touches storage. */
export const SAVE_KEY = 'twin-elements-3d:save-v1';

export interface SaveData {
  bindings: Bindings;
  sound: boolean;
  shrines: ElementId[];
  gems: string[];
  /** Levels, gems to spend, upgrades and powers. */
  progress: Progress;
}

const fresh = (): SaveData => ({ bindings: copyBindings(DEFAULT_BINDINGS), sound: true, shrines: [], gems: [], progress: freshProgress() });

type Shelf = Pick<Storage, 'getItem' | 'setItem'>;

export class Store {
  readonly data: SaveData;

  constructor(private shelf: Shelf | null = browserShelf()) { this.data = this.load(); }

  private load(): SaveData {
    const data = fresh();
    try {
      const raw = JSON.parse(this.shelf?.getItem(SAVE_KEY) ?? 'null');
      if (!raw || typeof raw !== 'object') return data;
      data.bindings = readBindings(raw.bindings);
      data.sound = raw.sound !== false;
      if (Array.isArray(raw.shrines)) data.shrines = raw.shrines.filter((s: unknown) => ALL_ELEMENTS.includes(s as ElementId));
      if (Array.isArray(raw.gems)) data.gems = raw.gems.filter((g: unknown) => typeof g === 'string');
      data.progress = readProgress(raw.progress, LEVELS);
    } catch { /* an unreadable save starts afresh */ }
    return data;
  }

  save(): void {
    try { this.shelf?.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { /* private windows may refuse */ }
  }
}

function browserShelf(): Shelf | null {
  try { return window.localStorage; } catch { return null; }
}
