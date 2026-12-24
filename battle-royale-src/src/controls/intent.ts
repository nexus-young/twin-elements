/** What one hero is asked to do in one physics step, whichever device it came from. */
export interface Intent {
  /** Right is positive x, forward is positive y. Never longer than 1. */
  x: number;
  y: number;
  /** Camera turn from held keys, -1 to 1. */
  look: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  switchElement: boolean;
  burst: boolean;
  sprint: boolean;
  /** True for as long as the attack is held. */
  attack: boolean;
}

export const idle = (): Intent => ({ x: 0, y: 0, look: 0, jumpPressed: false, jumpHeld: false, switchElement: false, burst: false, sprint: false, attack: false });

/** Joins two sets of controls that move the same hero. The first one's stick wins while it is used. */
export const either = (a: Intent, b: Intent): Intent => {
  const move = a.x || a.y ? a : b;
  return { x: move.x, y: move.y, look: a.look || b.look, jumpPressed: a.jumpPressed || b.jumpPressed, jumpHeld: a.jumpHeld || b.jumpHeld, switchElement: a.switchElement || b.switchElement, burst: a.burst || b.burst, sprint: a.sprint || b.sprint, attack: a.attack || b.attack };
};
