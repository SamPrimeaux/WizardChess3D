import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FRANKA_MOVE_MS } from './frankaMotionTimeline';
import {
  FRANKA_VISUAL_URL,
  mountFrankaOnWorkcellPedestal,
  normalizeFrankaVisual,
} from './frankaVisual';

const UP = new THREE.Vector3(0, 1, 0);
const HOME = [0, -0.52, 0, -2.05, 0, 1.54, 0.785];
const LIMITS: readonly [number, number][] = [
  [-2.8973, 2.8973],
  [-1.7628, 1.7628],
  [-2.8973, 2.8973],
  [-3.0718, -0.0698],
  [-2.8973, 2.8973],
  [-0.0175, 3.7525],
  [-2.8973, 2.8973],
];

const JAW_OPEN = 0.028;
const JAW_STANDBY = 0.020;
const JAW_CLOSED = 0.003;

type Stage = { pose: number[]; duration: number; jaw: number };
type ActiveMove = {
  segments: Stage[];
  elapsedMs: number;
  initial: number[];
  initialJaw: number;
  resolve: (completed: boolean) => void;
};

export interface FrankaUpdateHint {
  turn: 'w' | 'b';
  isAIThinking: boolean;
  isAnimatingMove: boolean;
  isGameOver: boolean;
  reducedMotion: boolean;
  targetCoord?: { r: number; c: number } | null;
}

function disposeFrankaRoot(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) {
          textures.add(value as THREE.Texture);
        }
      }
    }
  });

  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

/**
 * Seven-axis Franka Panda visual opponent for Robo World.
 * Chess rules remain authoritative; this class animates the source-preserving
 * GLB rig across continuous idle patrol, thinking aim, and pick-and-place moves.
 */
export class FrankaOpponent {
  private root: THREE.Group | null = null;
  private joints: THREE.Object3D[] = [];
  private baselines: THREE.Quaternion[] = [];
  private hand: THREE.Object3D | null = null;
  private leftFinger: THREE.Object3D | null = null;
  private rightFinger: THREE.Object3D | null = null;
  private angles = [...HOME];
  private jawOffset = JAW_STANDBY;
  private simTime = 0;
  private active: ActiveMove | null = null;
  private pendingMove: { from: string; to: string } | null = null;
  private disposed = false;

  constructor(
    private readonly parent: THREE.Group,
    private readonly getSquarePosition: (square: string) => THREE.Vector3,
  ) {}

  async load(): Promise<void> {
    if (this.disposed) return;
    const loader = new GLTFLoader();
    await MeshoptDecoder.ready;
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(FRANKA_VISUAL_URL);

    if (this.disposed) {
      disposeFrankaRoot(gltf.scene);
      return;
    }

    const root = mountFrankaOnWorkcellPedestal(normalizeFrankaVisual(gltf));
    const joints = Array.from({ length: 7 }, (_, index) =>
      root.getObjectByName('link' + (index + 1)),
    );
    const hand = root.getObjectByName('hand');
    if (joints.some((joint) => !joint) || !hand) {
      disposeFrankaRoot(root);
      throw new Error('Franka visual asset is missing articulated joint nodes');
    }

    this.root = root;
    this.joints = joints as THREE.Object3D[];
    this.baselines = this.joints.map((joint) => joint.quaternion.clone());
    this.hand = hand;
    this.leftFinger = root.getObjectByName('left_finger') ?? null;
    this.rightFinger = root.getObjectByName('right_finger') ?? null;

    this.setAngles(HOME, JAW_STANDBY);
    this.parent.add(root);

    if (this.pendingMove) {
      const queued = this.pendingMove;
      this.pendingMove = null;
      void this.playMove(queued.from, queued.to);
    }
  }

  get ready(): boolean {
    return Boolean(this.root && !this.disposed);
  }

  getCurrentAngles(): readonly number[] {
    return this.angles;
  }

  private setAngles(angles: readonly number[], jawOffset = this.jawOffset): void {
    this.angles = [...angles];
    this.jawOffset = THREE.MathUtils.clamp(jawOffset, 0, 0.036);
    const tempQuat = new THREE.Quaternion();
    for (let index = 0; index < this.joints.length; index += 1) {
      this.joints[index].quaternion
        .copy(this.baselines[index])
        .multiply(tempQuat.setFromAxisAngle(UP, angles[index]));
    }
    if (this.leftFinger) this.leftFinger.position.z = -this.jawOffset;
    if (this.rightFinger) this.rightFinger.position.z = -this.jawOffset;
    this.root?.updateMatrixWorld(true);
  }

  private effector(): THREE.Vector3 {
    return this.hand!.localToWorld(new THREE.Vector3(0, 0.145, 0));
  }

  /** Bounded CCD pose fit. This is not a physics or contact solver. */
  private reach(target: THREE.Vector3, start: readonly number[]): number[] {
    const saved = [...this.angles];
    const savedJaw = this.jawOffset;
    const angles = [...start];
    const started = performance.now();
    this.setAngles(angles, savedJaw);

    const tmpJointPos = new THREE.Vector3();
    const tmpJointQuat = new THREE.Quaternion();
    const tmpAxis = new THREE.Vector3();
    const tmpDesired = new THREE.Vector3();
    const tmpCross = new THREE.Vector3();

    for (let iteration = 0; iteration < 22 && performance.now() - started < 16; iteration += 1) {
      if (this.effector().distanceTo(target) < 0.045) break;
      for (let index = 6; index >= 0; index -= 1) {
        const joint = this.joints[index];
        joint.getWorldPosition(tmpJointPos);
        joint.getWorldQuaternion(tmpJointQuat);
        tmpAxis.copy(UP).applyQuaternion(tmpJointQuat).normalize();
        const current = this.effector().sub(tmpJointPos);
        tmpDesired.copy(target).sub(tmpJointPos);
        current.addScaledVector(tmpAxis, -current.dot(tmpAxis));
        tmpDesired.addScaledVector(tmpAxis, -tmpDesired.dot(tmpAxis));
        if (current.lengthSq() < 1e-8 || tmpDesired.lengthSq() < 1e-8) continue;

        current.normalize();
        tmpDesired.normalize();
        tmpCross.copy(current).cross(tmpDesired);
        const radians = Math.atan2(tmpAxis.dot(tmpCross), current.dot(tmpDesired));
        angles[index] = THREE.MathUtils.clamp(
          angles[index] + radians * 0.72,
          LIMITS[index][0],
          LIMITS[index][1],
        );
        this.setAngles(angles, savedJaw);
      }
    }

    this.setAngles(saved, savedJaw);
    return angles;
  }

  /** Animate the visual arm along a chess move; chess state is already authoritative. */
  playMove(from: string, to: string): Promise<boolean> {
    if (!this.ready) {
      this.pendingMove = { from, to };
      return Promise.resolve(false);
    }
    this.cancelMotion(false);

    const source = this.getSquarePosition(from);
    const target = this.getSquarePosition(to);
    const rise = 0.62;
    const touch = 0.14;
    let pose = [...this.angles];
    const segments: Stage[] = [];

    const targets: Array<[THREE.Vector3, number, number, number]> = [
      [source, rise, FRANKA_MOVE_MS.approach, JAW_OPEN],
      [source, touch, FRANKA_MOVE_MS.touch, JAW_CLOSED],
      [source, rise, FRANKA_MOVE_MS.lift, JAW_CLOSED],
      [target, rise, FRANKA_MOVE_MS.transport, JAW_CLOSED],
      [target, touch, FRANKA_MOVE_MS.lower, JAW_CLOSED],
      [target, rise, FRANKA_MOVE_MS.retreat, JAW_OPEN],
    ];

    for (const [square, height, duration, jaw] of targets) {
      const nextPose = this.reach(
        square.clone().add(new THREE.Vector3(0, height, 0)),
        pose,
      );
      segments.push({ pose: nextPose, duration, jaw });
      pose = nextPose;
    }
    segments.push({ pose: [...HOME], duration: FRANKA_MOVE_MS.home, jaw: JAW_STANDBY });

    return new Promise<boolean>((resolve) => {
      this.active = {
        segments,
        elapsedMs: 0,
        initial: [...this.angles],
        initialJaw: this.jawOffset,
        resolve,
      };
    });
  }

  update(dtSeconds: number, hint?: FrankaUpdateHint): void {
    if (!this.ready) return;
    const clampedDt = THREE.MathUtils.clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0.016, 0, 0.12);
    this.simTime += clampedDt;

    if (this.active) {
      const run = this.active;
      run.elapsedMs += clampedDt * 1000;
      let elapsed = run.elapsedMs;
      let from = run.initial;
      let fromJaw = run.initialJaw;

      for (const stage of run.segments) {
        if (elapsed <= stage.duration) {
          const progress = THREE.MathUtils.clamp(elapsed / stage.duration, 0, 1);
          const smooth = progress * progress * (3 - 2 * progress);
          this.setAngles(
            from.map((angle, index) => angle + (stage.pose[index] - angle) * smooth),
            fromJaw + (stage.jaw - fromJaw) * smooth,
          );
          return;
        }
        elapsed -= stage.duration;
        from = stage.pose;
        fromJaw = stage.jaw;
      }

      const finalStage = run.segments[run.segments.length - 1];
      this.setAngles(finalStage.pose, finalStage.jaw);
      this.active = null;
      run.resolve(true);
      return;
    }

    // Continuous smooth servo life when awaiting or thinking in Robo World
    const targetPose = [...HOME];
    let targetJaw = JAW_STANDBY;

    if (hint?.targetCoord && (hint.turn === 'b' || hint.isAIThinking || hint.isAnimatingMove)) {
      const worldX = (hint.targetCoord.c - 3.5) * 0.34;
      const worldZ = (hint.targetCoord.r - 3.5) * 0.34;
      const dz = Math.max(0.55, worldZ + 2.02);
      const yaw = THREE.MathUtils.clamp(Math.atan2(worldX, dz), -0.82, 0.82);
      const reachNorm = THREE.MathUtils.clamp((dz - 0.85) / 2.2, 0, 1);
      targetPose[0] = yaw;
      targetPose[1] = -0.58 + reachNorm * 0.34;
      targetPose[3] = -2.18 + reachNorm * 0.42;
      targetPose[5] = 1.62 - reachNorm * 0.14;
      targetPose[6] = 0.785 - yaw * 0.35;
      targetJaw = hint.isAnimatingMove ? JAW_CLOSED : JAW_OPEN;
    } else if (!hint?.reducedMotion && !hint?.isGameOver) {
      targetPose[0] = Math.sin(this.simTime * 0.65) * 0.24;
      targetPose[1] = HOME[1] + Math.sin(this.simTime * 1.05) * 0.09;
      targetPose[2] = Math.cos(this.simTime * 0.52) * 0.08;
      targetPose[3] = HOME[3] + Math.cos(this.simTime * 1.05) * 0.10;
      targetPose[4] = Math.sin(this.simTime * 0.85) * 0.12;
      targetPose[5] = HOME[5] + Math.sin(this.simTime * 1.05) * 0.06;
      targetPose[6] = HOME[6] + Math.sin(this.simTime * 0.65) * 0.16;
      targetJaw = 0.017 + Math.sin(this.simTime * 1.5) * 0.008;
    }

    const dampK = hint?.reducedMotion ? 14 : 4.2;
    const nextAngles = this.angles.map((angle, idx) =>
      THREE.MathUtils.damp(angle, targetPose[idx], dampK, clampedDt),
    );
    const nextJaw = THREE.MathUtils.damp(this.jawOffset, targetJaw, dampK * 1.4, clampedDt);
    this.setAngles(nextAngles, nextJaw);
  }

  cancelMotion(resetPose = true): void {
    if (!this.active) return;
    this.active.resolve(false);
    this.active = null;
    if (resetPose) {
      this.setAngles(HOME, JAW_STANDBY);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.pendingMove = null;
    this.active?.resolve(false);
    this.active = null;
    if (this.root) {
      this.root.removeFromParent();
      disposeFrankaRoot(this.root);
    }
    this.root = null;
    this.joints = [];
    this.baselines = [];
    this.hand = null;
    this.leftFinger = null;
    this.rightFinger = null;
  }
}
