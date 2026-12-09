/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { normalizeModelToSlot } from '../src/models/modelNormalizer';
import { SelectionVisualOverlay } from '../src/render/selectionFeedback';

describe('Feedback visual de selección y escala individual', () => {
  it('muestra el anillo y la caja delimitadora y escala dinámicamente según el objeto', () => {
    const overlay = new SelectionVisualOverlay();
    expect(overlay.group.visible).toBe(false);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(100, 100, 120),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    const group = normalizeModelToSlot(mesh, {
      tamanoCasillas: 1,
      rotacionDeg: 0,
      yUpToZUp: true,
    });
    group.position.set(256, 512, 40);

    overlay.update(group);
    expect(overlay.group.visible).toBe(true);
    const radius1x = overlay.getRingRadius();
    expect(radius1x).toBeGreaterThan(50);

    group.scale.set(2.5, 2.5, 2.5);
    overlay.update(group);
    const radius25x = overlay.getRingRadius();
    expect(radius25x).toBeGreaterThan(radius1x * 2);

    group.scale.set(0.3, 0.3, 0.3);
    overlay.update(group);
    const radiusSmall = overlay.getRingRadius();
    expect(radiusSmall).toBeLessThan(radius1x);
    expect(radiusSmall).toBeGreaterThanOrEqual(24);

    overlay.update(null);
    expect(overlay.group.visible).toBe(false);

    overlay.dispose();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });

  it('mantiene la base apoyada en Z=0 al aplicar escala no uniforme sobre un modelo normalizado', () => {
    const raw = new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 2),
      new THREE.MeshBasicMaterial({ color: '#aaaaaa' })
    );
    raw.position.set(12, -5, 8);
    const normalized = normalizeModelToSlot(raw, {
      tamanoCasillas: 2,
      rotacionDeg: 0,
      yUpToZUp: true,
    });
    normalized.position.set(100, 200, 50);
    normalized.scale.set(1.8, 0.7, 2.4);
    normalized.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(normalized);
    expect(box.min.z).toBeCloseTo(50, 3);
    expect(box.max.z).toBeGreaterThan(50);

    raw.geometry.dispose();
    (raw.material as THREE.Material).dispose();
  });
});
