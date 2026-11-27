export type MoveDirection = 'up' | 'down' | 'left' | 'right';
type GroundVector = { x: number; z: number };
export const MOVE_SPEED = 10;
export const CITY_CAMERA_OFFSET = [12, 18, 16] as const;
export const CITY_CAMERA_START_HALF_HEIGHT = 10.6;
export const CITY_DESIGN_SIZE = [390, 844] as const;
export const GROUND_UP_SCALE = Math.hypot(...CITY_CAMERA_OFFSET) / CITY_CAMERA_OFFSET[1];

// Unit vectors on the ground, aligned to the fixed camera's screen axes.
export const MOVE_VECTORS = {
  up: { x: -.6, z: -.8 },
  down: { x: .6, z: .8 },
  left: { x: -.8, z: .6 },
  right: { x: .8, z: -.6 },
};

export class DirectionControl {
  private originX = 0;
  private originY = 0;
  readonly direction: GroundVector = { x: 0, z: 0 };

  begin(x: number, y: number) {
    this.originX = x;
    this.originY = y;
    this.stop();
  }

  point(x: number, y: number) {
    const dx = x - this.originX;
    const dy = y - this.originY;
    const deadZone = this.direction.x || this.direction.z ? 8 : 12;
    if (dx * dx + dy * dy <= deadZone * deadZone) {
      this.stop();
      return;
    }
    // Undo the camera's vertical foreshortening before normalizing on the ground.
    const forward = dy * GROUND_UP_SCALE;
    const length = Math.hypot(dx, forward);
    this.direction.x = (MOVE_VECTORS.right.x * dx + MOVE_VECTORS.up.x * forward) / length;
    this.direction.z = (MOVE_VECTORS.right.z * dx + MOVE_VECTORS.up.z * forward) / length;
  }

  stop() { this.direction.x = this.direction.z = 0; }
}

export function movementStep(direction: Readonly<GroundVector> | null, dt: number, out: GroundVector) {
  const distance = MOVE_SPEED * Math.min(Math.max(dt, 0), .05);
  out.x = (direction?.x ?? 0) * distance;
  out.z = (direction?.z ?? 0) * distance;
}
