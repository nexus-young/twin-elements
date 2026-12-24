import type { HeroId } from '../core/types';

export const ACTIONS = ['forward', 'back', 'left', 'right', 'jump', 'attack', 'element', 'lookLeft', 'lookRight'] as const;
export type Action = (typeof ACTIONS)[number];
export const ACTION_NAMES: Record<Action, string> = {
  forward: 'Forward: keep holding to sprint', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump', attack: 'Attack: hold to keep attacking',
  element: 'Element: tap to switch, hold to burst', lookLeft: 'Turn camera left', lookRight: 'Turn camera right',
};

/** Key codes for each action. The first is the main key, the second a spare. */
export type HeroBindings = Record<Action, string[]>;
export type Bindings = [HeroBindings, HeroBindings];

export const DEFAULT_BINDINGS: Bindings = [
  { forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['KeyQ'], attack: ['KeyF'], element: ['KeyE'], lookLeft: ['KeyZ'], lookRight: ['KeyX'] },
  { forward: ['ArrowUp'], back: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['PrintScreen', 'ShiftRight'], attack: ['Semicolon', 'Quote'], element: ['Slash'], lookLeft: ['Comma'], lookRight: ['Period'] },
];

/** These always do the same thing, so they can't be bound. */
export const RESERVED = new Set(['Escape', 'Tab', 'Enter', 'MetaLeft', 'MetaRight']);

export const copyBindings = (b: Bindings): Bindings => structuredClone(b);

const SPARE = ['KeyF', 'KeyR', 'KeyC', 'KeyV', 'Semicolon', 'Quote', 'KeyL', 'KeyK', 'KeyJ', 'KeyG', 'KeyH', 'KeyT', 'KeyB', 'KeyN', 'KeyM', 'KeyP', 'KeyO', 'KeyI', 'KeyU', 'KeyY', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyX', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];

/** Fills gaps in saved bindings and drops anything unreadable. */
export function readBindings(raw: unknown): Bindings {
  const out = copyBindings(DEFAULT_BINDINGS);
  if (!Array.isArray(raw)) return out;
  const missing: [HeroId, Action][] = [];
  out.forEach((hero, i) => {
    for (const action of ACTIONS) {
      const codes: unknown = raw[i]?.[action];
      if (Array.isArray(codes) && codes.length && codes.every((c) => typeof c === 'string' && c && !RESERVED.has(c))) hero[action] = codes.slice(0, 2);
      else missing.push([i as HeroId, action]);
    }
  });
  // An action from after this save was made gets its usual key, or the first free one if that is taken.
  for (const [i, action] of missing) {
    const used = new Set(out.flatMap((h, j) => ACTIONS.flatMap((a) => (j === i && a === action ? [] : h[a])))), free = out[i][action].filter((c) => !used.has(c));
    out[i][action] = free.length ? free : [SPARE.find((c) => !used.has(c))!];
  }
  return out;
}

/** Binds a key. If another action already had it, that action gets the old key in exchange. */
export function rebind(bindings: Bindings, hero: HeroId, action: Action, slot: number, code: string): Bindings {
  if (RESERVED.has(code)) return bindings;
  const next = copyBindings(bindings);
  const old = next[hero][action][slot];
  for (const other of next) for (const a of ACTIONS) {
    const at = other[a].indexOf(code);
    if (at < 0) continue;
    if (old) other[a][at] = old;
    else return bindings; // nothing to give back, so the other action would be left without a key
  }
  next[hero][action][slot] = code;
  return next;
}

const NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PrintScreen: 'PrtSc', ShiftRight: 'Right Shift', ShiftLeft: 'Left Shift',
  ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', Slash: '/', Comma: ',', Period: '.', Semicolon: ';',
  Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Space: 'Space',
};
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
