import * as THREE from 'three';

const SKIN_ACCENTS: Record<string, number> = {
  skin_scout: 0x4f5d54,
  skin_forest_ranger: 0x3fa36c,
  skin_ward_medic: 0x6c8b85,
  skin_foundry_rig: 0x8a6c4c,
  skin_night_stalker: 0x596370,
};

export interface ArticulatedModel {
  group: THREE.Group;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  head?: THREE.Object3D;
  flashlightCone?: THREE.SpotLight;
  wings?: [THREE.Object3D, THREE.Object3D];
}

// Composite 8-part Survivor avatar (standing grounded at y=0)
export function createSurvivorModel(skinId: string, includeFlashlight = false): ArticulatedModel {
  const group = new THREE.Group();
  const coatColor = SKIN_ACCENTS[skinId] ?? 0x4f5d54;

  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.85, metalness: 0.05 });
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.65, metalness: 0.1 });
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.35, metalness: 0.55 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d7564, roughness: 0.72, metalness: 0.0 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.2, metalness: 0.8 });

  const makeLeg = (x: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(x, 0.78, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.74, 10), trouserMat);
    leg.position.y = -0.37;
    leg.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.28), gearMat);
    boot.position.set(0, -0.71, 0.04);
    legPivot.add(leg, boot);
    return legPivot;
  };

  const leftLeg = makeLeg(-0.15);
  const rightLeg = makeLeg(0.15);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), coatMat);
  torso.position.y = 1.1;
  torso.castShadow = true;

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), gearMat);
  pack.position.set(0, 1.12, -0.19);
  pack.castShadow = true;

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, 0);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), skinMat);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.28, 12), coatMat);
  hood.position.set(0, 0.08, -0.02);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.09), visorMat);
  goggles.position.set(0, 0.02, 0.13);
  headGroup.add(headMesh, hood, goggles);

  const makeArm = (x: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(x, 1.36, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.56, 10), coatMat);
    arm.position.y = -0.25;
    armPivot.add(arm);
    return armPivot;
  };
  const leftArm = makeArm(-0.31);
  const rightArm = makeArm(0.31);

  if (includeFlashlight) {
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.22, 10), gearMat);
    torch.rotation.x = Math.PI / 2;
    torch.position.set(0, -0.48, 0.12);
    rightArm.add(torch);
  }

  group.add(leftLeg, rightLeg, torso, pack, headGroup, leftArm, rightArm);
  return { group, leftLeg, rightLeg, leftArm, rightArm, head: headGroup };
}

// Composite 10-part AI Hunter model with glowing green eyes
export function createHunterModel(): ArticulatedModel {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.78, metalness: 0.18 });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0x6b6f6a, roughness: 0.45, metalness: 0.22 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x62ff9d,
    emissive: 0x3fa36c,
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });

  const makeLimb = (x: number, y: number, len: number, r: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.72, len, 10), bodyMat);
    mesh.position.y = -len / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  };

  const leftLeg = makeLimb(-0.2, 1.05, 1.05, 0.1);
  const rightLeg = makeLimb(0.2, 1.05, 1.05, 0.1);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.95, 10), bodyMat);
  spine.position.y = 1.52;
  spine.castShadow = true;

  const ribCage = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.45, 0.3), boneMat);
  ribCage.position.y = 1.68;
  ribCage.castShadow = true;

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.15, 0.06);
  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), boneMat);
  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.44, 6), boneMat);
  hornL.position.set(-0.16, 0.24, -0.04);
  hornL.rotation.z = 0.42;
  const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.44, 6), boneMat);
  hornR.position.set(0.16, 0.24, -0.04);
  hornR.rotation.z = -0.42;

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), eyeMat);
  eyeL.position.set(-0.075, 0.03, 0.18);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), eyeMat);
  eyeR.position.set(0.075, 0.03, 0.18);
  const eyeGlow = new THREE.PointLight(0x3fa36c, 1.4, 7, 2);
  eyeGlow.position.set(0, 0.05, 0.35);

  headGroup.add(skull, hornL, hornR, eyeL, eyeR, eyeGlow);

  const leftArm = makeLimb(-0.38, 1.88, 0.92, 0.075);
  const rightArm = makeLimb(0.38, 1.88, 0.92, 0.075);
  const clawL = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.28, 6), boneMat);
  clawL.position.set(0, -0.98, 0.06);
  clawL.rotation.x = Math.PI;
  const clawR = clawL.clone();
  leftArm.add(clawL);
  rightArm.add(clawR);

  group.add(leftLeg, rightLeg, spine, ribCage, headGroup, leftArm, rightArm);
  return { group, leftLeg, rightLeg, leftArm, rightArm, head: headGroup };
}

export function createCreatureModel(
  species: 'mutant_wolf' | 'factory_rat' | 'bat' | 'ward_crawler'
): ArticulatedModel {
  const group = new THREE.Group();
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x58ff95,
    emissive: 0x3fa36c,
    emissiveIntensity: 3.0,
  });

  if (species === 'bat') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x1b191d, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), fur);
    body.scale.set(0.8, 0.8, 1.3);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.24), fur);
    wingL.position.set(-0.24, 0, 0);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.24), fur);
    wingR.position.set(0.24, 0, 0);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), eyeMat);
    eyeL.position.set(-0.04, 0.03, 0.14);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.04;
    group.add(body, wingL, wingR, eyeL, eyeR);
    return { group, wings: [wingL, wingR] };
  }

  if (species === 'factory_rat') {
    const fur = new THREE.MeshStandardMaterial({ color: 0x2d2825, roughness: 0.78 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x55423d, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.44), fur);
    body.position.y = 0.14;
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 8), fur);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.14, 0.29);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.01, 0.38, 6), tailMat);
    tail.rotation.x = Math.PI / 2.3;
    tail.position.set(0, 0.12, -0.34);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), eyeMat);
    eyeL.position.set(-0.05, 0.18, 0.23);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.05;
    group.add(body, snout, tail, eyeL, eyeR);
    return { group };
  }

  // mutant_wolf or ward_crawler
  const coatColor = species === 'mutant_wolf' ? 0x1a1d1b : 0x2c302e;
  const fur = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.95), fur);
  body.position.y = 0.48;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.36), fur);
  head.position.set(0, 0.62, 0.55);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), fur);
  earL.position.set(-0.09, 0.8, 0.48);
  const earR = earL.clone();
  earR.position.x = 0.09;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
  eyeL.position.set(-0.07, 0.66, 0.72);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.07;
  const legs = [
    [-0.14, 0.34],
    [0.14, 0.34],
    [-0.14, -0.34],
    [0.14, -0.34],
  ].map(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.36, 8), fur);
    leg.position.set(lx, 0.18, lz);
    return leg;
  });
  group.add(body, head, earL, earR, eyeL, eyeR, ...legs);
  return { group };
}

export function createObjectiveProp(kind: string): THREE.Group {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x353b40, roughness: 0.4, metalness: 0.7 });
  const chassis = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.65, metalness: 0.35 });
  const indicator = new THREE.MeshStandardMaterial({
    color: 0x3fa36c,
    emissive: 0x3fa36c,
    emissiveIntensity: 1.8,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.75), metal);
  base.position.y = 0.09;
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.15, 0.52), chassis);
  cabinet.position.y = 0.74;
  cabinet.castShadow = true;

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), indicator);
  beacon.position.set(0, 1.42, 0);
  beacon.name = 'beacon';

  const light = new THREE.PointLight(0x3fa36c, 1.2, 6.5, 2);
  light.position.set(0, 1.5, 0);
  light.name = 'beaconLight';

  if (kind === 'restore_power') {
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.12), metal);
    lever.position.set(0.42, 0.9, 0);
    group.add(lever);
  } else if (kind === 'activate_equipment') {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.95, 8), metal);
    antenna.position.set(-0.22, 1.75, 0);
    group.add(antenna);
  }

  group.add(base, cabinet, beacon, light);
  return group;
}
