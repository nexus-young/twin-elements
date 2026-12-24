import { NeutralToneMapping, PCFShadowMap, WebGLRenderer } from 'three';

/** The one canvas, kept from level to level, with how sharply it is drawn. */
export class Stage {
  readonly renderer: WebGLRenderer;
  private detail: number;
  private slow = 0;
  size = { w: 0, h: 0 };

  constructor(private canvas: HTMLCanvasElement, readonly phone: boolean) {
    this.detail = Math.min(devicePixelRatio || 1, phone ? 1.75 : 2);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // both halves share one shadow pass
    this.renderer.setScissorTest(true);
  }

  fit(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if ((w === this.size.w && h === this.size.h) || !w || !h) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(this.detail);
    this.renderer.setSize(w, h, false);
  }

  /** Set when lower sharpness was not enough: shadows go too. */
  plain = false;
  /** Lowers the sharpness a little when frames keep coming late. */
  adapt(passed: number): void {
    this.slow = this.slow * 0.97 + (passed > 1 / 42 ? 0.03 : 0);
    if (this.slow < 0.6) return;
    this.slow = 0;
    if (this.detail <= 0.8) { this.plain = true; return; }
    this.detail = Math.max(0.8, this.detail * 0.82);
    this.size = { w: 0, h: 0 };
  }
}
