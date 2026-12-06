import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { column, projectLineArt, type Column } from '../src/line-art';

function cameraLookingAtColumn() {
  const camera = new PerspectiveCamera(90, 1, 0.1, 100);
  camera.position.set(0, 1, 5);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe('3D line art visibility', () => {
  it('keeps the front face strokes and removes its hidden back edges', () => {
    const strokes = projectLineArt([column(0, 0, 1, 2)], cameraLookingAtColumn(), 100, 100);
    expect(strokes).toHaveLength(7);
    expect(strokes.flat().every(Number.isFinite)).toBe(true);
  });

  it('splits a stroke at both sides of an occluder and leaves foreground strokes intact', () => {
    const blocker = { ...column(0, 0, 1, 2), lines: [] };
    const targets: Column = {
      corners: blocker.corners,
      lines: [
        [new Vector3(-3, 1, -2), new Vector3(3, 1, -2)],
        [new Vector3(-1, 1, 2), new Vector3(1, 1, 2)],
      ],
    };
    const strokes = projectLineArt([blocker, targets], cameraLookingAtColumn(), 100, 100);
    expect(strokes).toHaveLength(3);
    expect(strokes[0][2]).toBeCloseTo(37.5);
    expect(strokes[1][0]).toBeCloseTo(62.5);
    expect(strokes[2][0]).toBeLessThan(37.5);
    expect(strokes[2][2]).toBeGreaterThan(62.5);
  });
});
