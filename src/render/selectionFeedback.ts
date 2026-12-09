/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export class SelectionVisualOverlay {
  readonly group = new THREE.Group();
  private readonly boxHelper: THREE.BoxHelper;
  private readonly ringFillMesh: THREE.Mesh;
  private readonly ringOutline: THREE.LineLoop;
  private readonly ringInnerLine: THREE.LineLoop;
  private readonly ringFillGeo: THREE.RingGeometry;
  private readonly ringFillMat: THREE.MeshBasicMaterial;
  private readonly ringLineGeo: THREE.BufferGeometry;
  private readonly ringLineMat: THREE.LineBasicMaterial;
  private readonly ringInnerMat: THREE.LineBasicMaterial;

  private readonly _box = new THREE.Box3();
  private readonly _center = new THREE.Vector3();
  private readonly _size = new THREE.Vector3();

  constructor() {
    const dummy = new THREE.Object3D();
    this.boxHelper = new THREE.BoxHelper(dummy, '#fbbf24');
    const boxMat = this.boxHelper.material as THREE.LineBasicMaterial;
    boxMat.transparent = true;
    boxMat.opacity = 0.85;
    this.boxHelper.frustumCulled = false;

    this.ringFillGeo = new THREE.RingGeometry(0.84, 1.0, 48);
    this.ringFillMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ringFillMesh = new THREE.Mesh(this.ringFillGeo, this.ringFillMat);
    this.ringFillMesh.renderOrder = 6;
    this.ringFillMesh.frustumCulled = false;

    const pts: THREE.Vector3[] = [];
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
    }
    this.ringLineGeo = new THREE.BufferGeometry().setFromPoints(pts);

    this.ringLineMat = new THREE.LineBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.95,
    });
    this.ringOutline = new THREE.LineLoop(this.ringLineGeo, this.ringLineMat);
    this.ringOutline.renderOrder = 7;
    this.ringOutline.frustumCulled = false;

    this.ringInnerMat = new THREE.LineBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.75,
    });
    this.ringInnerLine = new THREE.LineLoop(this.ringLineGeo, this.ringInnerMat);
    this.ringInnerLine.scale.setScalar(0.84);
    this.ringInnerLine.renderOrder = 7;
    this.ringInnerLine.frustumCulled = false;

    this.group.add(
      this.boxHelper,
      this.ringFillMesh,
      this.ringOutline,
      this.ringInnerLine
    );
    this.group.visible = false;
  }

  public getRingRadius(): number {
    return this.ringOutline.scale.x;
  }

  public update(target: THREE.Object3D | null): void {
    if (!target) {
      this.group.visible = false;
      return;
    }

    target.updateMatrixWorld(true);
    this.boxHelper.setFromObject(target);
    this.boxHelper.update();

    this._box.setFromObject(target);
    if (this._box.isEmpty()) {
      this.group.visible = false;
      return;
    }

    this._box.getCenter(this._center);
    this._box.getSize(this._size);

    const radius = Math.max(24, Math.hypot(this._size.x, this._size.y) * 0.56);
    const ringZ = this._box.min.z + 4;

    this.ringFillMesh.position.set(this._center.x, this._center.y, ringZ);
    this.ringFillMesh.scale.set(radius, radius, 1);

    this.ringOutline.position.set(this._center.x, this._center.y, ringZ + 1);
    this.ringOutline.scale.set(radius, radius, 1);

    this.ringInnerLine.position.set(this._center.x, this._center.y, ringZ + 1);
    this.ringInnerLine.scale.set(radius * 0.84, radius * 0.84, 1);

    this.group.visible = true;
  }

  public dispose(): void {
    this.boxHelper.dispose();
    this.ringFillGeo.dispose();
    this.ringFillMat.dispose();
    this.ringLineGeo.dispose();
    this.ringLineMat.dispose();
    this.ringInnerMat.dispose();
  }
}
