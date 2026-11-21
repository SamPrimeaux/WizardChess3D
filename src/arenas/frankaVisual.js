import * as THREE from 'three';

export const FRANKA_VISUAL_URL = './assets/glb/franka-panda-visual-v2.glb';

/**
 * Normalize the source-preserving Franka Panda GLB into the Robo World.
 * This is a visual simulation only: no hardware transport or physical grasp.
 */
export function normalizeFrankaVisual(gltf) {
  const root = gltf?.scene;
  if (!root?.getObjectByName) throw new Error('franka_visual_missing_scene');

  const joints = Array.from({ length: 7 }, (_, i) => root.getObjectByName('link' + (i + 1)));
  if (joints.some((joint) => !joint) || !root.getObjectByName('hand')) {
    throw new Error('franka_visual_missing_joints');
  }

  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const dimensions = bounds.getSize(new THREE.Vector3());
  if (bounds.isEmpty() || !Number.isFinite(dimensions.y) || dimensions.y <= 0) {
    throw new Error('franka_visual_invalid_bounds');
  }

  // The normalized visual stays cleanly outside the playable board bounds.
  const scale = 1.65 / dimensions.y;
  const center = bounds.getCenter(new THREE.Vector3());
  root.scale.multiplyScalar(scale);
  root.position.set(
    1.9 - center.x * scale,
    -bounds.min.y * scale,
    -1.65 - center.z * scale,
  );
  root.name = 'MeauxGames Franka Panda visual opponent';
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = /^(link\d+(_link\d+)?_0|link2|hand(_hand)?_0)$/.test(child.name);
      child.receiveShadow = false;
    }
  });
  root.userData.iamVisualOnly = true;
  return root;
}

/**
 * Seat the loaded Franka Panda visual flush on top of the centered Robo World
 * cast-iron pedestal behind Black's back rank (z = -2.02), rotated so its
 * canonical +X forward reach aims directly toward +Z over the chessboard.
 */
export function mountFrankaOnWorkcellPedestal(root) {
  root.scale.setScalar(2.45);
  root.rotation.set(0, -Math.PI / 2, 0);
  root.position.set(0, 0.80, -2.02);
  root.updateMatrixWorld(true);
  return root;
}
