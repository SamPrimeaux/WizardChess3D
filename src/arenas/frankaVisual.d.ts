import type { Group } from 'three';

export const FRANKA_VISUAL_URL: string;
export function normalizeFrankaVisual(gltf: { scene?: Group | null } | null | undefined): Group;
export function mountFrankaOnWorkcellPedestal(root: Group): Group;
