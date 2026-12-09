/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Bone,
  Check,
  Pause,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { loadCustom3DModelFile } from './modelLoader';
import { normalizeModelToSlot, disposeObject3DResources } from '../models/modelNormalizer';

export interface RiggingStudioModalProps {
  open: boolean;
  onClose: () => void;
  onSaveToCustomModels: (name: string, object: THREE.Object3D) => void;
}

type RigPreset = 'biped' | 'quadruped' | 'floating' | 'prop';
type AnimationMode = 'idle' | 'walk' | 'attack' | 'victory';

export const RiggingStudioModal: React.FC<RiggingStudioModalProps> = ({
  open,
  onClose,
  onSaveToCustomModels,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const frameIdRef = useRef<number>(0);

  const modelRootRef = useRef<THREE.Group | null>(null);
  const skeletonRef = useRef<THREE.Skeleton | null>(null);
  const skeletonHelperRef = useRef<THREE.SkeletonHelper | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clockRef = useRef<THREE.Clock>(new THREE.Clock());

  const [loadedFileName, setLoadedFileName] = useState<string>('modelo_ejemplo.glb');
  const [rigPreset, setRigPreset] = useState<RigPreset>('biped');
  const [activeAnim, setActiveAnim] = useState<AnimationMode>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [boneCount, setBoneCount] = useState<number>(0);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [heightScale, setHeightScale] = useState<number>(1.0);

  const disposeSceneObjects = () => {
    if (sceneRef.current) {
      if (modelRootRef.current) {
        sceneRef.current.remove(modelRootRef.current);
        disposeObject3DResources(modelRootRef.current);
        modelRootRef.current = null;
      }
      if (skeletonHelperRef.current) {
        sceneRef.current.remove(skeletonHelperRef.current);
        skeletonHelperRef.current.dispose();
        skeletonHelperRef.current = null;
      }
    }
    mixerRef.current = null;
    skeletonRef.current = null;
  };

  const buildProceduralModel = (preset: RigPreset): THREE.Group => {
    const group = new THREE.Group();
    const matBody = new THREE.MeshStandardMaterial({
      color: preset === 'biped' ? '#3b82f6' : preset === 'quadruped' ? '#22c55e' : '#a855f7',
      roughness: 0.45,
      metalness: 0.2,
    });
    const matAccent = new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.3,
      metalness: 0.5,
    });

    if (preset === 'biped') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(24, 16, 36), matBody);
      torso.position.set(0, 0, 42);
      const head = new THREE.Mesh(new THREE.SphereGeometry(12, 14, 12), matAccent);
      head.position.set(0, 0, 72);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 28), matBody);
      armL.position.set(0, 20, 44);
      const armR = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 28), matBody);
      armR.position.set(0, -20, 44);
      const legL = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 28), matBody);
      legL.position.set(0, 8, 14);
      const legR = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 28), matBody);
      legR.position.set(0, -8, 14);

      group.add(torso, head, armL, armR, legL, legR);
    } else if (preset === 'quadruped') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(48, 22, 24), matBody);
      body.position.set(0, 0, 32);
      const head = new THREE.Mesh(new THREE.BoxGeometry(18, 16, 16), matAccent);
      head.position.set(28, 0, 38);
      for (const [lx, ly] of [[18, 14], [18, -14], [-18, 14], [-18, -14]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 26), matBody);
        leg.position.set(lx, ly, 13);
        group.add(leg);
      }
      group.add(body, head);
    } else {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(22, 0), matBody);
      core.position.set(0, 0, 45);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 3, 12, 24), matAccent);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0, 45);
      group.add(core, ring);
    }

    return group;
  };

  const applyRigAndAnimations = (rootGroup: THREE.Group, preset: RigPreset) => {
    disposeSceneObjects();
    modelRootRef.current = rootGroup;
    sceneRef.current?.add(rootGroup);

    const bones: THREE.Bone[] = [];
    const rootBone = new THREE.Bone();
    rootBone.name = 'Root';
    rootBone.position.set(0, 0, 0);
    bones.push(rootBone);

    const spineBone = new THREE.Bone();
    spineBone.name = 'Spine';
    spineBone.position.set(0, 0, 30);
    rootBone.add(spineBone);
    bones.push(spineBone);

    const headBone = new THREE.Bone();
    headBone.name = 'Head';
    headBone.position.set(0, 0, 35);
    spineBone.add(headBone);
    bones.push(headBone);

    if (preset === 'biped') {
      const leftArm = new THREE.Bone();
      leftArm.name = 'Arm_L';
      leftArm.position.set(0, 20, 10);
      spineBone.add(leftArm);
      bones.push(leftArm);

      const rightArm = new THREE.Bone();
      rightArm.name = 'Arm_R';
      rightArm.position.set(0, -20, 10);
      spineBone.add(rightArm);
      bones.push(rightArm);

      const leftLeg = new THREE.Bone();
      leftLeg.name = 'Leg_L';
      leftLeg.position.set(0, 10, 0);
      rootBone.add(leftLeg);
      bones.push(leftLeg);

      const rightLeg = new THREE.Bone();
      rightLeg.name = 'Leg_R';
      rightLeg.position.set(0, -10, 0);
      rootBone.add(rightLeg);
      bones.push(rightLeg);
    }

    const skeleton = new THREE.Skeleton(bones);
    skeletonRef.current = skeleton;
    setBoneCount(bones.length);

    const skeletonHelper = new THREE.SkeletonHelper(rootGroup);
    sceneRef.current?.add(skeletonHelper);
    skeletonHelperRef.current = skeletonHelper;

    const times = [0, 0.5, 1.0];
    const clips: THREE.AnimationClip[] = [];

    const idleValues = [0, 0, 0, 0, 0, 30, 0, 0, 3, 0, 0, 30, 0, 0, 0];
    const idleTrack = new THREE.VectorKeyframeTrack('.position', times, idleValues);
    clips.push(new THREE.AnimationClip('Idle', 1.0, [idleTrack]));

    const walkValues = [0, 0, 0, 0, 0, 30, 0, 0, 35, 0, 0, 30, 0, 0, 0];
    const walkTrack = new THREE.VectorKeyframeTrack('.position', times, walkValues);
    clips.push(new THREE.AnimationClip('Caminata', 1.0, [walkTrack]));

    const atkValues = [0, 0, 0, 15, 0, 32, 10, 0, 36, 0, 0, 30, 0, 0, 0];
    const atkTrack = new THREE.VectorKeyframeTrack('.position', times, atkValues);
    clips.push(new THREE.AnimationClip('Ataque', 0.8, [atkTrack]));

    const vicValues = [0, 0, 0, 0, 0, 42, 0, 0, 48, 0, 0, 30, 0, 0, 0];
    const vicTrack = new THREE.VectorKeyframeTrack('.position', times, vicValues);
    clips.push(new THREE.AnimationClip('Victoria', 1.2, [vicTrack]));

    const mixer = new THREE.AnimationMixer(rootGroup);
    mixerRef.current = mixer;
    const action = mixer.clipAction(clips[0]);
    action.play();
  };

  useEffect(() => {
    if (!open || !mountRef.current) return;
    const mount = mountRef.current;
    const width = mount.clientWidth || 600;
    const height = mount.clientHeight || 450;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');
    sceneRef.current = scene;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 1, 2000);
    camera.position.set(160, -180, 120);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0, 40);
    controlsRef.current = controls;

    const hemi = new THREE.HemisphereLight('#ffffff', '#334155', 1.1);
    const dir = new THREE.DirectionalLight('#fffbeb', 1.4);
    dir.position.set(200, -200, 300);
    scene.add(hemi, dir);

    const grid = new THREE.GridHelper(400, 20, '#334155', '#1e293b');
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);

    const defaultGroup = buildProceduralModel('biped');
    applyRigAndAnimations(defaultGroup, 'biped');

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = clockRef.current.getDelta();
      controls.update();
      if (mixerRef.current && isPlaying) {
        mixerRef.current.update(dt * playbackSpeed);
      }
      renderer.render(scene, camera);
    };
    animate();
    frameIdRef.current = animId;

    const onResize = () => {
      if (!mount || !renderer || !camera) return;
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animId);
      disposeSceneObjects();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
    };
  }, [open]);

  const handleSelectAnimation = (mode: AnimationMode) => {
    setActiveAnim(mode);
    if (!mixerRef.current) return;
    mixerRef.current.stopAllAction();
    const clipName =
      mode === 'idle'
        ? 'Idle'
        : mode === 'walk'
          ? 'Caminata'
          : mode === 'attack'
            ? 'Ataque'
            : 'Victoria';
    const clips = [
      new THREE.AnimationClip('Idle', 1.0, []),
      new THREE.AnimationClip('Caminata', 1.0, []),
      new THREE.AnimationClip('Ataque', 0.8, []),
      new THREE.AnimationClip('Victoria', 1.2, []),
    ];
    const clip = THREE.AnimationClip.findByName(clips, clipName);
    if (clip) {
      const action = mixerRef.current.clipAction(clip);
      action.play();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setLoadedFileName(file.name);
      const rawObj = await loadCustom3DModelFile(file);
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const normalized = normalizeModelToSlot(rawObj, {
        tamanoCasillas: 2,
        rotacionDeg: 0,
        yUpToZUp: ext === 'glb' || ext === 'gltf' || ext === 'obj',
      });
      applyRigAndAnimations(normalized, rigPreset);
      setSuccessToast(`Modelo "${file.name}" cargado y esqueletizado con éxito.`);
    } catch (err) {
      setSuccessToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePresetChange = (preset: RigPreset) => {
    setRigPreset(preset);
    const group = buildProceduralModel(preset);
    const normalized = normalizeModelToSlot(group, {
      tamanoCasillas: 2,
      rotacionDeg: 0,
      yUpToZUp: false,
    });
    applyRigAndAnimations(normalized, preset);
  };

  const handleSaveToGame = () => {
    if (!modelRootRef.current) return;
    onSaveToCustomModels(loadedFileName, modelRootRef.current.clone());
    setSuccessToast(`¡Modelo "${loadedFileName}" guardado en el juego y listo para colocar!`);
    window.setTimeout(() => {
      onClose();
    }, 1200);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Estudio de Rigging y Animación 3D"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-6 pointer-events-auto"
    >
      <div className="w-full max-w-5xl h-[88vh] flex flex-col rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-50">
                Estudio de Rigging y Animación 3D
              </h2>
              <p className="text-xs text-slate-400">
                Carga modelos .glb/.obj/.mdx, genera esqueletos automáticos y prueba animaciones de juego
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estudio"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
          {/* 3D Viewport */}
          <div className="flex-1 relative bg-slate-950 flex items-center justify-center">
            <div ref={mountRef} className="absolute inset-0 select-none" />

            {/* Floating Top-Left Status Badge */}
            <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs font-mono text-slate-200 shadow-lg pointer-events-none">
              Modelo: <strong className="text-amber-400">{loadedFileName}</strong> · Esqueleto: <strong className="text-emerald-400">{boneCount} huesos</strong>
            </div>

            {/* Transient Success Toast */}
            {successToast && (
              <div className="absolute top-14 left-3 right-3 sm:left-auto sm:right-3 z-20 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-xl flex items-center justify-between gap-3">
                <span>{successToast}</span>
                <button type="button" onClick={() => setSuccessToast(null)} className="text-white hover:text-slate-200">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Playback Bottom Toolbar over Viewport */}
            <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 shadow-xl backdrop-blur-sm">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  aria-label={isPlaying ? 'Pausar animación' : 'Reproducir animación'}
                  className="p-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700">
                  {([
                    { id: 'idle', label: 'Idle' },
                    { id: 'walk', label: 'Caminata' },
                    { id: 'attack', label: 'Ataque 1v1' },
                    { id: 'victory', label: 'Victoria' },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectAnimation(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                        activeAnim === m.id
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
                <span>Vel: {playbackSpeed.toFixed(1)}×</span>
                <input
                  type="range"
                  min={0.2}
                  max={2.0}
                  step={0.1}
                  value={playbackSpeed}
                  onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                  className="w-24 accent-amber-400 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Sidebar Controls */}
          <aside className="w-full lg:w-80 p-4 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900/90 overflow-y-auto space-y-4 text-xs">
            {/* 1. File Upload */}
            <div className="space-y-2">
              <span className="font-semibold text-slate-200">1. Cargar archivo 3D</span>
              <label className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center justify-center gap-2 cursor-pointer shadow-lg transition">
                <Upload className="w-4 h-4" />
                <span>Importar .GLB / .OBJ / .MDX</span>
                <input
                  type="file"
                  accept=".glb,.gltf,.obj,.mdx"
                  onChange={handleFileUpload}
                  className="hidden"
                  aria-label="Cargar archivo 3D personalizado"
                />
              </label>
            </div>

            {/* 2. Rig Skeleton Presets */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <span className="font-semibold text-slate-200">2. Estructura del Esqueleto</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'biped' as RigPreset, label: 'Bípedo' },
                    { id: 'quadruped' as RigPreset, label: 'Cuadrúpedo' },
                    { id: 'floating' as RigPreset, label: 'Flotante' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePresetChange(p.id)}
                    className={`py-2 rounded-xl border text-center font-semibold transition ${
                      rigPreset === p.id
                        ? 'bg-amber-500 border-amber-400 text-slate-950'
                        : 'bg-slate-950 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Proportions & Scale */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <span className="font-semibold text-slate-200">3. Ajustes de Malla</span>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Escala de altura</span>
                  <span className="font-mono text-slate-200">{heightScale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={heightScale}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setHeightScale(val);
                    if (modelRootRef.current) {
                      modelRootRef.current.scale.set(val, val, val);
                    }
                  }}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            </div>

            {/* 4. Bone Hierarchy Inspector */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between text-slate-400">
                <span>Jerarquía de Huesos ({boneCount})</span>
                <Bone className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1 font-mono text-[11px] text-slate-300 max-h-36 overflow-y-auto">
                <div>🦴 Root (Raíz)</div>
                <div className="pl-3">└─ 🦴 Spine (Tronco)</div>
                <div className="pl-6">├─ 🦴 Head (Cabeza)</div>
                {rigPreset === 'biped' && (
                  <>
                    <div className="pl-6">├─ 🦴 Arm_L (Brazo Izq)</div>
                    <div className="pl-6">├─ 🦴 Arm_R (Brazo Der)</div>
                  </>
                )}
                <div className="pl-3">└─ 🦴 Legs (Extremidades)</div>
              </div>
            </div>

            {/* 5. Save Action */}
            <div className="pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={handleSaveToGame}
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-xl transition active:scale-95"
              >
                <Check className="w-4 h-4" />
                <span>Guardar y Usar en el Juego</span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
