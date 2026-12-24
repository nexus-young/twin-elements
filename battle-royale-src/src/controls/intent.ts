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
}

export const idle = (): Intent => ({ x: 0, y: 0, look: 0, jumpPressed: false, jumpHeld: false, switchElement: false, burst: false });
