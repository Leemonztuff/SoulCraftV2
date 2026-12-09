/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { ModelCategory } from './types';

function makeMat(
  color: string,
  opts: { roughness?: number; metalness?: number; name?: string; flatShading?: boolean } = {}
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.78,
    metalness: opts.metalness ?? 0.05,
    flatShading: opts.flatShading ?? true,
  });
  if (opts.name) {
    mat.name = opts.name;
  }
  return mat;
}

function makeTeamColorMat(defaultColor = '#ef4444'): THREE.MeshStandardMaterial {
  return makeMat(defaultColor, {
    name: 'TeamColor',
    roughness: 0.45,
    metalness: 0.15,
    flatShading: true,
  });
}

function addPart(
  parent: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  return mesh;
}

/**
 * Generates a composite Y-up CC0 low-poly model for provisional .glb export.
 * Buildings always include meshes using a material named "TeamColor".
 */
export function buildProvisionalPrototypeYUp(
  slotName: string,
  categoria: ModelCategory
): THREE.Group {
  const g = new THREE.Group();
  g.name = slotName;

  if (slotName === 'arbol_01' || slotName === 'arbol_02' || slotName === 'arbol_otono') {
    const isTall = slotName === 'arbol_02';
    const isAutumn = slotName === 'arbol_otono';
    const trunkH = isTall ? 1.55 : 1.15;
    const barkMat = makeMat('#6b4423', { roughness: 0.92 });
    const leafMainMat = makeMat(
      isAutumn ? '#d97706' : isTall ? '#1f6f3d' : '#2b8244',
      { roughness: 0.65 }
    );
    const leafAccentMat = makeMat(
      isAutumn ? '#b45309' : isTall ? '#2d8a4e' : '#3a9b54',
      { roughness: 0.58 }
    );

    // Root flare + main trunk + side branch
    addPart(g, new THREE.CylinderGeometry(0.16, 0.28, 0.35, 6), barkMat, [0, 0.175, 0]);
    addPart(g, new THREE.CylinderGeometry(0.1, 0.17, trunkH, 6), barkMat, [0, trunkH * 0.5 + 0.1, 0]);
    addPart(g, new THREE.CylinderGeometry(0.05, 0.09, 0.55, 5), barkMat, [0.18, trunkH * 0.72, 0.08], [0.25, 0, -0.55]);

    // Multi-cluster foliage crown
    const topY = trunkH + 0.2;
    addPart(g, new THREE.DodecahedronGeometry(0.58, 0), leafMainMat, [0, topY, 0], [0.1, 0.2, 0], [1, 0.92, 1]);
    addPart(g, new THREE.DodecahedronGeometry(0.42, 0), leafAccentMat, [0.34, topY - 0.18, 0.15]);
    addPart(g, new THREE.DodecahedronGeometry(0.4, 0), leafAccentMat, [-0.3, topY - 0.15, -0.18]);
    addPart(g, new THREE.DodecahedronGeometry(0.36, 0), leafMainMat, [0.05, topY + 0.38, -0.05]);
    return g;
  }

  if (slotName === 'arbol_03') {
    // Twisted / dark swamp tree
    const barkMat = makeMat('#443632', { roughness: 0.94 });
    const mossMat = makeMat('#4d6b3c', { roughness: 0.68 });
    const fungusMat = makeMat('#7c5295', { roughness: 0.48 });

    addPart(g, new THREE.CylinderGeometry(0.13, 0.26, 0.85, 6), barkMat, [0, 0.425, 0], [0, 0, 0.12]);
    addPart(g, new THREE.CylinderGeometry(0.08, 0.13, 0.85, 6), barkMat, [-0.14, 1.05, 0.04], [0.1, 0, -0.28]);
    addPart(g, new THREE.CylinderGeometry(0.05, 0.08, 0.65, 5), barkMat, [0.2, 0.98, -0.06], [-0.15, 0, -0.6]);
    addPart(g, new THREE.DodecahedronGeometry(0.45, 0), mossMat, [-0.15, 1.48, 0.05], [0, 0.3, 0], [1.2, 0.72, 1]);
    addPart(g, new THREE.DodecahedronGeometry(0.34, 0), mossMat, [0.32, 1.24, -0.1], [0, 0, 0], [1, 0.75, 1]);
    addPart(g, new THREE.ConeGeometry(0.16, 0.12, 6), fungusMat, [0.16, 0.55, 0.14], [0.4, 0, -0.3]);
    return g;
  }

  if (slotName === 'arbol_04') {
    // Savanna / acacia flat-top tree
    const barkMat = makeMat('#7c5a3a', { roughness: 0.9 });
    const canopyMat = makeMat('#658c38', { roughness: 0.62 });
    const canopyTopMat = makeMat('#7fa346', { roughness: 0.56 });

    addPart(g, new THREE.CylinderGeometry(0.12, 0.22, 0.95, 6), barkMat, [0, 0.475, 0]);
    addPart(g, new THREE.CylinderGeometry(0.06, 0.1, 0.65, 5), barkMat, [-0.22, 1.05, 0], [0, 0, 0.52]);
    addPart(g, new THREE.CylinderGeometry(0.06, 0.1, 0.65, 5), barkMat, [0.22, 1.05, 0.05], [0.15, 0, -0.52]);
    addPart(g, new THREE.CylinderGeometry(0.76, 0.52, 0.24, 7), canopyMat, [0, 1.38, 0]);
    addPart(g, new THREE.CylinderGeometry(0.48, 0.34, 0.2, 7), canopyTopMat, [-0.28, 1.5, 0.08]);
    addPart(g, new THREE.CylinderGeometry(0.42, 0.3, 0.18, 7), canopyTopMat, [0.32, 1.48, -0.08]);
    return g;
  }

  if (slotName === 'pino_nevado') {
    const barkMat = makeMat('#543824', { roughness: 0.92 });
    const pineMat = makeMat('#1f4e37', { roughness: 0.66 });
    const snowMat = makeMat('#e6eff7', { roughness: 0.4 });

    addPart(g, new THREE.CylinderGeometry(0.1, 0.17, 0.65, 6), barkMat, [0, 0.325, 0]);
    addPart(g, new THREE.ConeGeometry(0.62, 0.72, 7), pineMat, [0, 0.78, 0]);
    addPart(g, new THREE.ConeGeometry(0.5, 0.64, 7), pineMat, [0, 1.2, 0]);
    addPart(g, new THREE.ConeGeometry(0.36, 0.56, 7), pineMat, [0, 1.56, 0]);
    addPart(g, new THREE.ConeGeometry(0.24, 0.34, 7), snowMat, [0, 1.72, 0]);
    return g;
  }

  if (slotName === 'palmera_01') {
    const barkMat = makeMat('#8d6844', { roughness: 0.9 });
    const frondMat = makeMat('#3b9c4a', { roughness: 0.58 });
    const nutMat = makeMat('#4d3319', { roughness: 0.65 });

    addPart(g, new THREE.CylinderGeometry(0.11, 0.17, 0.65, 6), barkMat, [0, 0.325, 0], [0.06, 0, 0.08]);
    addPart(g, new THREE.CylinderGeometry(0.09, 0.11, 0.65, 6), barkMat, [0.08, 0.92, 0.04], [0.08, 0, -0.1]);
    addPart(g, new THREE.CylinderGeometry(0.07, 0.09, 0.55, 6), barkMat, [0.04, 1.45, 0.06], [-0.04, 0, 0.14]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addPart(
        g,
        new THREE.BoxGeometry(0.18, 0.04, 0.78),
        frondMat,
        [0.02 + Math.sin(a) * 0.36, 1.66, 0.06 + Math.cos(a) * 0.36],
        [0.32, a, 0]
      );
    }
    addPart(g, new THREE.DodecahedronGeometry(0.08, 0), nutMat, [0.08, 1.58, 0.1]);
    return g;
  }

  if (slotName === 'arbusto_01') {
    const stemMat = makeMat('#5c4028', { roughness: 0.92 });
    const bushMain = makeMat('#2e7d3c', { roughness: 0.65 });
    const bushLight = makeMat('#459c4f', { roughness: 0.55 });
    const berryMat = makeMat('#dc2626', { roughness: 0.35 });

    addPart(g, new THREE.CylinderGeometry(0.08, 0.12, 0.2, 5), stemMat, [0, 0.1, 0]);
    addPart(g, new THREE.DodecahedronGeometry(0.42, 0), bushMain, [0, 0.36, 0], [0, 0.2, 0], [1.1, 0.85, 1]);
    addPart(g, new THREE.DodecahedronGeometry(0.32, 0), bushLight, [0.28, 0.28, 0.14]);
    addPart(g, new THREE.DodecahedronGeometry(0.3, 0), bushMain, [-0.26, 0.28, -0.12]);
    addPart(g, new THREE.DodecahedronGeometry(0.06, 0), berryMat, [0.22, 0.48, 0.22]);
    return g;
  }

  if (slotName === 'roca_01') {
    const stoneDark = makeMat('#646a73', { roughness: 0.92 });
    const stoneMid = makeMat('#7d8590', { roughness: 0.84 });
    const mossMat = makeMat('#4f7344', { roughness: 0.65 });

    addPart(g, new THREE.DodecahedronGeometry(0.55, 0), stoneDark, [0, 0.34, 0], [0.2, 0.4, 0.1], [1.15, 0.78, 0.95]);
    addPart(g, new THREE.DodecahedronGeometry(0.38, 0), stoneMid, [0.35, 0.22, 0.2], [0.5, 0.1, 0.3], [1, 0.72, 1]);
    addPart(g, new THREE.DodecahedronGeometry(0.32, 0), stoneMid, [-0.32, 0.2, -0.22], [0.1, 0.8, 0]);
    addPart(g, new THREE.DodecahedronGeometry(0.24, 0), mossMat, [-0.1, 0.56, 0.08], [0, 0, 0], [1.1, 0.45, 0.9]);
    return g;
  }

  if (slotName === 'caja_01') {
    const woodMat = makeMat('#9a6a3a', { roughness: 0.86 });
    const trimMat = makeMat('#6b4423', { roughness: 0.9 });
    const ironMat = makeMat('#475569', { roughness: 0.4, metalness: 0.55 });

    addPart(g, new THREE.BoxGeometry(0.86, 0.82, 0.86), woodMat, [0, 0.41, 0]);
    addPart(g, new THREE.BoxGeometry(0.92, 0.12, 0.92), trimMat, [0, 0.76, 0]);
    addPart(g, new THREE.BoxGeometry(0.92, 0.12, 0.92), trimMat, [0, 0.08, 0]);
    addPart(g, new THREE.BoxGeometry(0.9, 0.1, 0.12), ironMat, [0, 0.44, 0.4]);
    addPart(g, new THREE.BoxGeometry(0.5, 0.48, 0.5), woodMat, [0.16, 1.06, -0.1], [0, 0.35, 0]);
    return g;
  }

  if (slotName === 'barril_01') {
    const woodMat = makeMat('#8b5a2b', { roughness: 0.85 });
    const hoopMat = makeMat('#334155', { roughness: 0.38, metalness: 0.65 });
    const lidMat = makeMat('#a47142', { roughness: 0.88 });

    addPart(g, new THREE.CylinderGeometry(0.36, 0.34, 0.78, 8), woodMat, [0, 0.39, 0]);
    addPart(g, new THREE.CylinderGeometry(0.38, 0.38, 0.08, 8), hoopMat, [0, 0.18, 0]);
    addPart(g, new THREE.CylinderGeometry(0.38, 0.38, 0.08, 8), hoopMat, [0, 0.6, 0]);
    addPart(g, new THREE.CylinderGeometry(0.33, 0.33, 0.05, 8), lidMat, [0, 0.79, 0]);
    return g;
  }

  if (slotName === 'ruina_01') {
    const stoneMat = makeMat('#9499a1', { roughness: 0.88 });
    const stoneDark = makeMat('#6f747d', { roughness: 0.92 });
    const vineMat = makeMat('#3f6b3e', { roughness: 0.6 });

    addPart(g, new THREE.BoxGeometry(1.1, 0.22, 1.1), stoneDark, [0, 0.11, 0]);
    addPart(g, new THREE.CylinderGeometry(0.22, 0.25, 1.25, 8), stoneMat, [-0.26, 0.82, -0.18]);
    addPart(g, new THREE.CylinderGeometry(0.22, 0.25, 0.68, 8), stoneMat, [0.28, 0.54, 0.2], [0, 0, -0.1]);
    addPart(g, new THREE.BoxGeometry(0.68, 0.18, 0.42), stoneDark, [-0.04, 1.48, -0.1], [0.08, 0.2, -0.12]);
    addPart(g, new THREE.DodecahedronGeometry(0.2, 0), vineMat, [-0.26, 1.25, 0.05]);
    return g;
  }

  if (slotName === 'antorcha_01') {
    const ironMat = makeMat('#3f4652', { roughness: 0.42, metalness: 0.65 });
    const stoneMat = makeMat('#6b7280', { roughness: 0.88 });
    const fireMat = makeMat('#f97316', { roughness: 0.35 });
    const emberMat = makeMat('#facc15', { roughness: 0.3 });

    addPart(g, new THREE.CylinderGeometry(0.28, 0.36, 0.22, 6), stoneMat, [0, 0.11, 0]);
    addPart(g, new THREE.CylinderGeometry(0.1, 0.14, 0.78, 6), ironMat, [0, 0.6, 0]);
    addPart(g, new THREE.CylinderGeometry(0.32, 0.18, 0.22, 6), ironMat, [0, 1.04, 0]);
    addPart(g, new THREE.ConeGeometry(0.2, 0.38, 6), fireMat, [0, 1.28, 0]);
    addPart(g, new THREE.ConeGeometry(0.11, 0.24, 5), emberMat, [0, 1.26, 0]);
    return g;
  }

  // BUILDINGS (all include TeamColor material!)
  if (slotName === 'ayuntamiento') {
    const stoneMat = makeMat('#9ca3af', { roughness: 0.86 });
    const woodMat = makeMat('#7c4d2b', { roughness: 0.84 });
    const roofMat = makeMat('#334155', { roughness: 0.62 });
    const teamMat = makeTeamColorMat();
    const goldMat = makeMat('#eab308', { roughness: 0.32, metalness: 0.65 });

    // Stone plinth + main keep
    addPart(g, new THREE.BoxGeometry(2.6, 0.24, 2.3), stoneMat, [0, 0.12, 0]);
    addPart(g, new THREE.BoxGeometry(2.2, 1.15, 1.75), stoneMat, [0, 0.8, 0]);
    // Main pitched roof + TeamColor accent ridge
    addPart(g, new THREE.ConeGeometry(1.75, 0.95, 4), roofMat, [0, 1.82, 0], [0, Math.PI / 4, 0], [1.15, 1, 0.95]);
    addPart(g, new THREE.BoxGeometry(2.35, 0.18, 1.88), teamMat, [0, 1.38, 0]);
    // Central bell tower
    addPart(g, new THREE.BoxGeometry(0.75, 1.25, 0.75), stoneMat, [0, 1.85, -0.1]);
    addPart(g, new THREE.ConeGeometry(0.62, 0.7, 4), teamMat, [0, 2.8, -0.1], [0, Math.PI / 4, 0]);
    // Front porch + banners
    addPart(g, new THREE.BoxGeometry(0.9, 0.85, 0.55), woodMat, [0, 0.64, 1.05]);
    addPart(g, new THREE.BoxGeometry(0.22, 0.68, 0.08), teamMat, [-0.68, 0.86, 0.92]);
    addPart(g, new THREE.BoxGeometry(0.22, 0.68, 0.08), teamMat, [0.68, 0.86, 0.92]);
    addPart(g, new THREE.OctahedronGeometry(0.14, 0), goldMat, [0, 3.22, -0.1]);
    return g;
  }

  if (slotName === 'cuartel') {
    const stoneMat = makeMat('#78716c', { roughness: 0.88 });
    const woodMat = makeMat('#78472a', { roughness: 0.84 });
    const roofMat = makeMat('#475569', { roughness: 0.6 });
    const teamMat = makeTeamColorMat();

    addPart(g, new THREE.BoxGeometry(2.4, 0.2, 2.2), stoneMat, [0, 0.1, 0]);
    addPart(g, new THREE.BoxGeometry(2.1, 1.05, 1.75), stoneMat, [0, 0.72, -0.08]);
    // Battlement towers on front corners
    addPart(g, new THREE.BoxGeometry(0.52, 1.45, 0.52), stoneMat, [-0.92, 0.82, 0.68]);
    addPart(g, new THREE.BoxGeometry(0.52, 1.45, 0.52), stoneMat, [0.92, 0.82, 0.68]);
    // Roof & TeamColor roof/flags
    addPart(g, new THREE.ConeGeometry(1.5, 0.72, 4), roofMat, [0, 1.6, -0.1], [0, Math.PI / 4, 0], [1.2, 1, 1]);
    addPart(g, new THREE.BoxGeometry(0.58, 0.2, 0.58), teamMat, [-0.92, 1.62, 0.68]);
    addPart(g, new THREE.BoxGeometry(0.58, 0.2, 0.58), teamMat, [0.92, 1.62, 0.68]);
    // Gate & banners
    addPart(g, new THREE.BoxGeometry(0.75, 0.82, 0.24), woodMat, [0, 0.52, 0.82]);
    addPart(g, new THREE.BoxGeometry(0.95, 0.22, 0.14), teamMat, [0, 1.1, 0.86]);
    return g;
  }

  if (slotName === 'casa_01') {
    const wallMat = makeMat('#d6c7b2', { roughness: 0.85 });
    const woodMat = makeMat('#6b4423', { roughness: 0.9 });
    const teamMat = makeTeamColorMat();

    addPart(g, new THREE.BoxGeometry(1.65, 0.16, 1.45), makeMat('#78716c', { roughness: 0.9 }), [0, 0.08, 0]);
    addPart(g, new THREE.BoxGeometry(1.42, 0.88, 1.22), wallMat, [0, 0.58, 0]);
    addPart(g, new THREE.ConeGeometry(1.16, 0.72, 4), teamMat, [0, 1.38, 0], [0, Math.PI / 4, 0], [1.1, 1, 0.95]);
    addPart(g, new THREE.BoxGeometry(0.34, 0.54, 0.12), woodMat, [0, 0.42, 0.62]);
    addPart(g, new THREE.BoxGeometry(0.24, 0.45, 0.24), makeMat('#64748b', { roughness: 0.88 }), [0.42, 1.48, -0.24]);
    return g;
  }

  if (slotName === 'torre_01') {
    const stoneMat = makeMat('#6b7280', { roughness: 0.88 });
    const woodMat = makeMat('#78472a', { roughness: 0.84 });
    const teamMat = makeTeamColorMat();

    addPart(g, new THREE.CylinderGeometry(0.56, 0.68, 0.24, 6), stoneMat, [0, 0.12, 0]);
    addPart(g, new THREE.CylinderGeometry(0.42, 0.54, 1.65, 6), stoneMat, [0, 1.05, 0]);
    addPart(g, new THREE.CylinderGeometry(0.58, 0.46, 0.3, 6), woodMat, [0, 1.98, 0]);
    addPart(g, new THREE.ConeGeometry(0.64, 0.68, 6), teamMat, [0, 2.46, 0]);
    addPart(g, new THREE.BoxGeometry(0.18, 0.5, 0.06), teamMat, [0, 1.5, 0.46]);
    return g;
  }

  if (slotName === 'altar_01') {
    const marbleMat = makeMat('#cbd5e1', { roughness: 0.62 });
    const slateMat = makeMat('#64748b', { roughness: 0.85 });
    const teamMat = makeTeamColorMat();
    const crystalMat = makeMat('#38bdf8', { roughness: 0.22, metalness: 0.25 });

    addPart(g, new THREE.CylinderGeometry(1.1, 1.25, 0.24, 8), slateMat, [0, 0.12, 0]);
    addPart(g, new THREE.CylinderGeometry(0.82, 0.92, 0.24, 8), marbleMat, [0, 0.36, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addPart(g, new THREE.CylinderGeometry(0.11, 0.13, 1.15, 6), marbleMat, [Math.cos(a) * 0.72, 1.0, Math.sin(a) * 0.72]);
      addPart(g, new THREE.BoxGeometry(0.22, 0.14, 0.22), teamMat, [Math.cos(a) * 0.72, 1.62, Math.sin(a) * 0.72]);
    }
    addPart(g, new THREE.CylinderGeometry(0.32, 0.38, 0.42, 6), teamMat, [0, 0.68, 0]);
    addPart(g, new THREE.OctahedronGeometry(0.34, 0), crystalMat, [0, 1.32, 0]);
    return g;
  }

  if (slotName === 'herreria_01') {
    const stoneMat = makeMat('#57534e', { roughness: 0.9 });
    const roofMat = makeMat('#44403c', { roughness: 0.7 });
    const metalMat = makeMat('#334155', { roughness: 0.35, metalness: 0.7 });
    const fireMat = makeMat('#f97316', { roughness: 0.3 });
    const teamMat = makeTeamColorMat();

    addPart(g, new THREE.BoxGeometry(2.1, 0.18, 1.85), stoneMat, [0, 0.09, 0]);
    addPart(g, new THREE.BoxGeometry(1.55, 0.95, 1.4), stoneMat, [-0.15, 0.65, -0.1]);
    addPart(g, new THREE.ConeGeometry(1.2, 0.65, 4), roofMat, [-0.15, 1.45, -0.1], [0, Math.PI / 4, 0]);
    addPart(g, new THREE.BoxGeometry(0.45, 1.4, 0.45), stoneMat, [-0.65, 1.2, -0.48]);
    addPart(g, new THREE.BoxGeometry(0.5, 0.32, 0.32), metalMat, [0.72, 0.32, 0.4]);
    addPart(g, new THREE.BoxGeometry(0.34, 0.3, 0.34), fireMat, [0.68, 0.35, -0.28]);
    addPart(g, new THREE.BoxGeometry(1.62, 0.18, 0.2), teamMat, [-0.15, 1.12, 0.65]);
    return g;
  }

  if (slotName === 'aserradero_01') {
    const woodMat = makeMat('#854d27', { roughness: 0.85 });
    const plankMat = makeMat('#b07d4f', { roughness: 0.8 });
    const teamMat = makeTeamColorMat();
    const steelMat = makeMat('#94a3b8', { roughness: 0.3, metalness: 0.75 });

    addPart(g, new THREE.BoxGeometry(2.0, 0.16, 1.75), woodMat, [0, 0.08, 0]);
    addPart(g, new THREE.BoxGeometry(1.35, 0.88, 1.25), plankMat, [-0.2, 0.6, -0.1]);
    addPart(g, new THREE.ConeGeometry(1.08, 0.6, 4), teamMat, [-0.2, 1.34, -0.1], [0, Math.PI / 4, 0]);
    // Stacked logs + saw blade
    addPart(g, new THREE.CylinderGeometry(0.14, 0.14, 0.9, 6), woodMat, [0.72, 0.3, 0.25], [Math.PI / 2, 0, 0]);
    addPart(g, new THREE.CylinderGeometry(0.14, 0.14, 0.9, 6), woodMat, [0.72, 0.3, -0.1], [Math.PI / 2, 0, 0]);
    addPart(g, new THREE.CylinderGeometry(0.36, 0.36, 0.05, 10), steelMat, [0.45, 0.56, 0.55], [0, 0, Math.PI / 2]);
    return g;
  }

  if (slotName === 'tienda_01') {
    const woodMat = makeMat('#78472a', { roughness: 0.86 });
    const clothMat = makeMat('#f8fafc', { roughness: 0.72 });
    const teamMat = makeTeamColorMat();
    const crateMat = makeMat('#a16207', { roughness: 0.85 });

    addPart(g, new THREE.BoxGeometry(2.0, 0.16, 1.75), woodMat, [0, 0.08, 0]);
    addPart(g, new THREE.BoxGeometry(1.65, 0.75, 1.2), woodMat, [0, 0.52, -0.15]);
    addPart(g, new THREE.BoxGeometry(1.85, 0.18, 1.45), clothMat, [0, 1.05, -0.05], [0.18, 0, 0]);
    addPart(g, new THREE.BoxGeometry(1.86, 0.22, 0.45), teamMat, [0, 1.08, 0.48], [0.18, 0, 0]);
    addPart(g, new THREE.BoxGeometry(0.45, 0.4, 0.45), crateMat, [-0.55, 0.36, 0.65]);
    addPart(g, new THREE.BoxGeometry(0.38, 0.36, 0.38), crateMat, [0.58, 0.34, 0.62]);
    return g;
  }

  if (slotName === 'mina_oro') {
    const rockMat = makeMat('#646a73', { roughness: 0.92 });
    const woodMat = makeMat('#6b4423', { roughness: 0.88 });
    const goldMat = makeMat('#facc15', { roughness: 0.28, metalness: 0.72 });
    const darkMat = makeMat('#1e293b', { roughness: 0.95 });
    const teamMat = makeTeamColorMat('#f59e0b');

    addPart(g, new THREE.DodecahedronGeometry(1.1, 0), rockMat, [0, 0.68, -0.18], [0, 0.2, 0], [1.15, 0.88, 1]);
    addPart(g, new THREE.DodecahedronGeometry(0.75, 0), rockMat, [-0.65, 0.48, 0.1]);
    addPart(g, new THREE.DodecahedronGeometry(0.72, 0), rockMat, [0.68, 0.45, 0.12]);
    // Mine entrance arch + dark tunnel
    addPart(g, new THREE.BoxGeometry(0.75, 0.78, 0.36), darkMat, [0, 0.4, 0.72]);
    addPart(g, new THREE.BoxGeometry(0.95, 0.18, 0.22), woodMat, [0, 0.86, 0.86]);
    addPart(g, new THREE.BoxGeometry(0.28, 0.22, 0.22), teamMat, [0, 1.05, 0.84]);
    // Gold veins
    addPart(g, new THREE.OctahedronGeometry(0.26, 0), goldMat, [-0.55, 0.92, 0.42]);
    addPart(g, new THREE.OctahedronGeometry(0.28, 0), goldMat, [0.52, 0.88, 0.46]);
    addPart(g, new THREE.OctahedronGeometry(0.22, 0), goldMat, [0.1, 1.38, -0.05]);
    return g;
  }

  if (slotName === 'fuente_01') {
    const marbleMat = makeMat('#cbd5e1', { roughness: 0.65 });
    const waterMat = makeMat('#0ea5e9', { roughness: 0.18, metalness: 0.15 });
    const teamMat = makeTeamColorMat('#38bdf8');

    addPart(g, new THREE.CylinderGeometry(1.05, 1.18, 0.28, 8), marbleMat, [0, 0.14, 0]);
    addPart(g, new THREE.CylinderGeometry(0.88, 0.88, 0.1, 8), waterMat, [0, 0.26, 0]);
    addPart(g, new THREE.CylinderGeometry(0.24, 0.32, 0.95, 8), marbleMat, [0, 0.72, 0]);
    addPart(g, new THREE.CylinderGeometry(0.5, 0.22, 0.2, 8), teamMat, [0, 1.18, 0]);
    addPart(g, new THREE.OctahedronGeometry(0.2, 0), waterMat, [0, 1.48, 0]);
    return g;
  }

  return createGeneratedCategoryModelYUp(categoria, slotName);
}

/**
 * Level 3 fallback: low-poly composite shape generated purely by category.
 */
export function createGeneratedCategoryModelYUp(
  categoria: ModelCategory,
  _slotName?: string
): THREE.Group {
  const g = new THREE.Group();

  if (categoria === 'vegetacion') {
    const trunkMat = makeMat('#6b4423', { roughness: 0.92 });
    const foliageMat = makeMat('#2d8a4e', { roughness: 0.62 });
    const crownMat = makeMat('#3ea860', { roughness: 0.56 });

    addPart(g, new THREE.CylinderGeometry(0.11, 0.18, 0.9, 6), trunkMat, [0, 0.45, 0]);
    addPart(g, new THREE.ConeGeometry(0.55, 0.85, 6), foliageMat, [0, 1.15, 0]);
    addPart(g, new THREE.ConeGeometry(0.4, 0.65, 6), crownMat, [0, 1.55, 0]);
    return g;
  }

  if (categoria === 'edificio') {
    const wallMat = makeMat('#94a3b8', { roughness: 0.85 });
    const baseMat = makeMat('#64748b', { roughness: 0.92 });
    const teamMat = makeTeamColorMat();

    addPart(g, new THREE.BoxGeometry(1.75, 0.18, 1.75), baseMat, [0, 0.09, 0]);
    addPart(g, new THREE.BoxGeometry(1.45, 0.95, 1.45), wallMat, [0, 0.65, 0]);
    addPart(g, new THREE.ConeGeometry(1.12, 0.68, 4), teamMat, [0, 1.46, 0], [0, Math.PI / 4, 0]);
    addPart(g, new THREE.BoxGeometry(0.32, 0.52, 0.12), baseMat, [0, 0.42, 0.74]);
    return g;
  }

  // 'prop'
  const stoneMat = makeMat('#8b7e74', { roughness: 0.88 });
  const accentMat = makeMat('#b48a5a', { roughness: 0.72 });
  addPart(g, new THREE.DodecahedronGeometry(0.48, 0), stoneMat, [0, 0.34, 0], [0.1, 0.3, 0], [1.1, 0.8, 1]);
  addPart(g, new THREE.BoxGeometry(0.42, 0.42, 0.42), accentMat, [0.34, 0.21, 0.2], [0, 0.4, 0]);
  addPart(g, new THREE.DodecahedronGeometry(0.26, 0), stoneMat, [-0.32, 0.18, -0.18]);
  return g;
}
