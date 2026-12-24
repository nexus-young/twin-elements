import type { HeroId } from '../core/types';

export const ACTIONS = ['forward', 'back', 'left', 'right', 'jump', 'element', 'lookLeft', 'lookRight'] as const;
export type Action = (typeof ACTIONS)[number];
export const ACTION_NAMES: Record<Action, string> = {
  forward: 'Forward: keep holding to sprint', back: 'Back', left: 'Left', right: 'Right', jump: 'Jump',
  element: 'Element: tap to switch, hold to burst', lookLeft: 'Turn camera left', lookRight: 'Turn camera right',
};

/** Key codes for each action. The first is the main key, the second a spare. */
export type HeroBindings = Record<Action, string[]>;
export type Bindings = [HeroBindings, HeroBindings];

export const DEFAULT_BINDINGS: Bindings = [
  { forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['KeyQ'], element: ['KeyE'], lookLeft: ['KeyZ'], lookRight: ['KeyX'] },
  { forward: ['ArrowUp'], back: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['PrintScreen', 'ShiftRight'], element: ['Slash'], lookLeft: ['Comma'], lookRight: ['Period'] },
];

/** These always do the same thing, so they can't be bound. */
export const RESERVED = new Set(['Escape', 'Tab', 'Enter', 'MetaLeft', 'MetaRight']);

export const copyBindings = (b: Bindings): Bindings => structuredClone(b);

/** Fills gaps in saved bindings and drops anything unreadable. */
export function readBindings(raw: unknown): Bindings {
  const out = copyBindings(DEFAULT_BINDINGS);
  if (!Array.isArray(raw)) return out;
  out.forEach((hero, i) => {
    for (const action of ACTIONS) {
      const codes: unknown = raw[i]?.[action];
      if (Array.isArray(codes) && codes.length && codes.every((c) => typeof c === 'string' && c && !RESERVED.has(c))) hero[action] = codes.slice(0, 2);
    }
  });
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
