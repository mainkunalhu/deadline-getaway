/** A grounded screen-direction joystick with one captured pointer per gesture. */
export class TouchDrive {
  readonly direction = { x: 0, y: 0 };
  private pointerId: number | null = null;

  constructor(private root: HTMLElement) {
    root.addEventListener('pointerdown', event => {
      if (this.pointerId !== null || event.button !== 0) return;
      event.preventDefault();
      this.pointerId = event.pointerId;
      root.setPointerCapture(event.pointerId);
      root.dataset.held = 'true';
      this.move(event);
    });
    root.addEventListener('pointermove', event => {
      if (event.pointerId !== this.pointerId) return;
      event.preventDefault();
      this.move(event);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      root.addEventListener(name, event => {
        if (event.pointerId === this.pointerId) this.reset();
      });
    }
    window.addEventListener('resize', () => this.reset());
  }

  reset() {
    const pointerId = this.pointerId;
    this.pointerId = null;
    this.direction.x = 0;
    this.direction.y = 0;
    delete this.root.dataset.held;
    this.root.style.setProperty('--stick-x', '0px');
    this.root.style.setProperty('--stick-y', '0px');
    if (pointerId !== null && this.root.hasPointerCapture(pointerId)) {
      this.root.releasePointerCapture(pointerId);
    }
  }

  private move(event: PointerEvent) {
    const bounds = this.root.getBoundingClientRect();
    const radius = Math.max(1, this.root.clientWidth * 0.32);
    const dx = event.clientX - bounds.left - bounds.width / 2;
    const dy = event.clientY - bounds.top - bounds.height / 2;
    const distance = Math.hypot(dx, dy);
    const length = Math.min(1, distance / radius);
    const strength = Math.max(0, (length - 0.12) / 0.88);
    const ux = distance ? dx / distance : 0;
    const uy = distance ? dy / distance : 0;
    this.direction.x = ux * strength;
    this.direction.y = uy * strength;
    this.root.style.setProperty('--stick-x', `${ux * length * radius}px`);
    this.root.style.setProperty('--stick-y', `${uy * length * radius}px`);
  }
}
