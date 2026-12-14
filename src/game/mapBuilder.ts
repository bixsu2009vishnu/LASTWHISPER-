import * as THREE from 'three';
import { MAPS } from '../../shared/maps.ts';
import type { MapId } from '../../shared/types.ts';
import { createObjectiveProp } from './models.ts';
import type { ProceduralTextureSet } from './textures.ts';

export interface BuiltMapScene {
  root: THREE.Group;
  doorMeshes: Map<string, THREE.Mesh>;
  objectiveNodes: Map<string, THREE.Group>;
  extractionBeacon: THREE.PointLight;
  extractionRing: THREE.Mesh;
  flickerLights: THREE.PointLight[];
  rainPoints: THREE.Points | null;
  instancedTrees: THREE.InstancedMesh | null;
  instancedGrass: THREE.InstancedMesh | null;
  treeBaseMatrices: THREE.Matrix4[];
  grassBaseMatrices: THREE.Matrix4[];
}

export function buildMapScene(
  mapId: MapId,
  textures: ProceduralTextureSet,
  enableShadows: boolean
): BuiltMapScene {
  const map = MAPS[mapId];
  const root = new THREE.Group();
  const doorMeshes = new Map<string, THREE.Mesh>();
  const objectiveNodes = new Map<string, THREE.Group>();
  const flickerLights: THREE.PointLight[] = [];
  let rainPoints: THREE.Points | null = null;
  let instancedTrees: THREE.InstancedMesh | null = null;
  let instancedGrass: THREE.InstancedMesh | null = null;
  const treeBaseMatrices: THREE.Matrix4[] = [];
  const grassBaseMatrices: THREE.Matrix4[] = [];

  // Hemisphere + Moonlight / Directional key light
  const hemi = new THREE.HemisphereLight(map.ambientSky, map.ambientGround, 0.7);
  root.add(hemi);

  const keyLight = new THREE.DirectionalLight(
    mapId === 'factory' ? 0xd9a86c : 0x9bb8c4,
    mapId === 'forest_night' ? 0.95 : 0.48
  );
  keyLight.position.set(22, 34, 18);
  if (enableShadows) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.camera.left = -48;
    keyLight.shadow.camera.right = 48;
    keyLight.shadow.camera.top = 48;
    keyLight.shadow.camera.bottom = -48;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  // Ground
  const groundTex =
    mapId === 'forest_night'
      ? textures.forestGround
      : mapId === 'hospital'
        ? textures.hospitalTile
        : mapId === 'school'
          ? textures.schoolFloor
          : mapId === 'factory'
            ? textures.factoryGrate
            : textures.mansionParquet;

  const groundSize = mapId === 'forest_night' ? 240 : 88;
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: mapId === 'hospital' || mapId === 'mansion' ? 0.52 : 0.92,
    metalness: mapId === 'factory' ? 0.45 : 0.04,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  // Map-specific ceiling for indoor maps
  if (mapId !== 'forest_night') {
    const ceilGeo = new THREE.PlaneGeometry(80, 80);
    const ceilMat = new THREE.MeshStandardMaterial({
      color: mapId === 'hospital' ? 0x1e2224 : mapId === 'mansion' ? 0x1b1715 : 0x1a1c1f,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const ceiling = new THREE.Mesh(ceilGeo, ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = mapId === 'factory' || mapId === 'mansion' ? 5.0 : 4.4;
    root.add(ceiling);
  }

  // Colliders (Walls, Buildings, Props, Doors, Pillars)
  const wallTex =
    mapId === 'forest_night'
      ? textures.bark
      : mapId === 'hospital'
        ? textures.peelingPlaster
        : mapId === 'school'
          ? textures.brickWall
          : mapId === 'factory'
            ? textures.rustedMetal
            : textures.victorianWall;

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    roughness: 0.82,
    metalness: mapId === 'factory' ? 0.35 : 0.05,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: mapId === 'factory' ? 0x3b3630 : mapId === 'mansion' ? 0x3a2a20 : 0x2d3338,
    roughness: 0.55,
    metalness: mapId === 'factory' ? 0.6 : 0.15,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x2a4536,
    roughness: 0.42,
    metalness: 0.65,
  });

  for (const c of map.colliders) {
    const geo = new THREE.BoxGeometry(c.w, c.h, c.d);
    const mat = c.kind === 'door' ? doorMat : c.kind === 'prop' ? propMat : wallMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(c.x, c.y, c.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    if (c.kind === 'door' && c.lockedByObjectiveId) {
      doorMeshes.set(c.lockedByObjectiveId, mesh);
    }
  }

  // Map-specific environmental storytelling & lighting
  if (mapId === 'forest_night') {
    // Cabin roof & porch light
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(7.6, 2.6, 4),
      new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 0.9 })
    );
    roof.position.set(-13, 5.2, -13);
    roof.rotation.y = Math.PI / 4;
    root.add(roof);

    // Moon orb in night sky
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(3.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xd8e8e2 })
    );
    moon.position.set(45, 58, -68);
    root.add(moon);

    // Instanced pine trees (dense forest inside & natural outer perimeter)
    const treeCount = 190;
    const treeGeo = new THREE.ConeGeometry(1.7, 7.2, 7);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x16241b, roughness: 0.92 });
    instancedTrees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
    instancedTrees.castShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;

    // Outer perimeter ring (natural boundary, never boxed wall)
    for (let i = 0; i < 110; i++) {
      const ang = (i / 110) * Math.PI * 2;
      const rad = 50 + (i % 5) * 4.5;
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;
      const sc = 0.85 + (i % 7) * 0.12;
      dummy.position.set(tx, 3.6 * sc, tz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.y = i * 1.1;
      dummy.updateMatrix();
      treeBaseMatrices.push(dummy.matrix.clone());
      instancedTrees.setMatrixAt(idx, dummy.matrix);
      color.setHSL(0.38, 0.25, 0.12 + (i % 4) * 0.03);
      instancedTrees.setColorAt(idx, color);
      idx++;
    }
    // Interior forest clusters avoiding spawn & cabin
    for (let i = 0; idx < treeCount; i++) {
      const tx = Math.sin(i * 19.3) * 40;
      const tz = Math.cos(i * 27.1) * 40;
      if (Math.hypot(tx + 13, tz + 13) < 9 || Math.hypot(tx, tz - 28) < 8 || Math.hypot(tx, tz + 38) < 8) {
        continue;
      }
      const sc = 0.8 + (i % 5) * 0.14;
      dummy.position.set(tx, 3.6 * sc, tz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.y = i * 0.7;
      dummy.updateMatrix();
      treeBaseMatrices.push(dummy.matrix.clone());
      instancedTrees.setMatrixAt(idx, dummy.matrix);
      color.setHSL(0.39, 0.28, 0.11 + (i % 3) * 0.03);
      instancedTrees.setColorAt(idx, color);
      idx++;
    }
    instancedTrees.count = idx;
    instancedTrees.instanceMatrix.needsUpdate = true;
    if (instancedTrees.instanceColor) instancedTrees.instanceColor.needsUpdate = true;
    instancedTrees.computeBoundingSphere();
    root.add(instancedTrees);

    // Instanced grass & bushes
    const grassCount = 260;
    const grassGeo = new THREE.ConeGeometry(0.24, 0.65, 5);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x223626, roughness: 0.95 });
    instancedGrass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    for (let i = 0; i < grassCount; i++) {
      const gx = Math.sin(i * 43.7) * 42;
      const gz = Math.cos(i * 31.3) * 42;
      dummy.position.set(gx, 0.3, gz);
      dummy.scale.set(1, 0.8 + (i % 4) * 0.25, 1);
      dummy.rotation.set(0, i, 0);
      dummy.updateMatrix();
      grassBaseMatrices.push(dummy.matrix.clone());
      instancedGrass.setMatrixAt(i, dummy.matrix);
    }
    instancedGrass.instanceMatrix.needsUpdate = true;
    instancedGrass.computeBoundingSphere();
    root.add(instancedGrass);

    // Eerie green eyes watching from deep fog
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x57ff9a });
    const eyePairs = [
      [-32, 1.5, -24],
      [30, 1.4, -18],
      [-28, 1.6, 26],
      [31, 1.5, 22],
    ];
    for (const [ex, ey, ez] of eyePairs) {
      const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), eyeMat);
      e1.position.set(ex - 0.12, ey, ez);
      const e2 = e1.clone();
      e2.position.x = ex + 0.12;
      root.add(e1, e2);
    }

    // Rain particle system
    const rainCount = 900;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPositions[i * 3] = (Math.random() - 0.5) * 85;
      rainPositions[i * 3 + 1] = Math.random() * 22;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 85;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    rainPoints = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0x7b9892, size: 0.11, transparent: true, opacity: 0.45 })
    );
    root.add(rainPoints);
  } else if (mapId === 'hospital') {
    const bulbPositions = [
      [0, 4.0, 16],
      [0, 4.0, 0],
      [-22, 4.0, 4],
      [22, 4.0, 4],
      [0, 4.0, -20],
    ];
    for (const [lx, ly, lz] of bulbPositions) {
      const fixture = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.12, 0.3),
        new THREE.MeshBasicMaterial({ color: 0xc2ded8 })
      );
      fixture.position.set(lx, 4.28, lz);
      const pLight = new THREE.PointLight(0xa3cec4, 1.6, 17, 2);
      pLight.position.set(lx, ly, lz);
      root.add(fixture, pLight);
      flickerLights.push(pLight);
    }
  } else if (mapId === 'factory') {
    // Overhead steel pipes & industrial amber/green warning lights
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.35, metalness: 0.8 });
    for (let z = -26; z <= 26; z += 13) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 70, 10), pipeMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, 4.2, z);
      root.add(pipe);
    }
    const lamps = [
      [-14, 4.1, 10, 0xd48b43],
      [14, 4.1, -10, 0x3fa36c],
      [0, 4.1, -22, 0xd48b43],
    ];
    for (const [lx, ly, lz, col] of lamps) {
      const pl = new THREE.PointLight(col, 2.0, 20, 2);
      pl.position.set(lx, ly, lz);
      root.add(pl);
      flickerLights.push(pl);
    }
  } else if (mapId === 'school') {
    // Locker rows & classroom lights
    const lockerMat = new THREE.MeshStandardMaterial({ color: 0x323b37, roughness: 0.5, metalness: 0.45 });
    for (let z = -6; z <= 12; z += 3) {
      const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.1, 2.2), lockerMat);
      l1.position.set(-9.2, 1.05, z);
      const l2 = l1.clone();
      l2.position.x = 9.2;
      root.add(l1, l2);
    }
    for (const [lx, lz] of [
      [0, 12],
      [-22, -6],
      [22, -6],
    ]) {
      const pl = new THREE.PointLight(0x98b5b0, 1.4, 18, 2);
      pl.position.set(lx, 4.0, lz);
      root.add(pl);
      flickerLights.push(pl);
    }
  } else if (mapId === 'mansion') {
    // Chandelier & warm candle sconces
    const chand = new THREE.Mesh(
      new THREE.TorusGeometry(1.4, 0.08, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x6b5c3e, roughness: 0.35, metalness: 0.75 })
    );
    chand.rotation.x = Math.PI / 2;
    chand.position.set(0, 4.2, 4);
    root.add(chand);

    for (const [lx, lz] of [
      [0, 4],
      [-24, -14],
      [24, -14],
      [0, -22],
    ]) {
      const pl = new THREE.PointLight(0xc99c63, 1.5, 19, 2);
      pl.position.set(lx, 3.9, lz);
      root.add(pl);
      flickerLights.push(pl);
    }
  }

  // Interactive Objective Props
  for (const obj of map.objectives) {
    const prop = createObjectiveProp(obj.kind);
    prop.position.set(obj.x, 0, obj.z);
    root.add(prop);
    objectiveNodes.set(obj.id, prop);
  }

  // Extraction Zone Ring & Beacon
  const ext = map.extractionPoint;
  const extractionRing = new THREE.Mesh(
    new THREE.RingGeometry(ext.radius - 0.35, ext.radius, 32),
    new THREE.MeshBasicMaterial({ color: 0x3fa36c, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
  );
  extractionRing.rotation.x = -Math.PI / 2;
  extractionRing.position.set(ext.x, 0.04, ext.z);
  const extractionBeacon = new THREE.PointLight(0x3fa36c, 0.4, 14, 2);
  extractionBeacon.position.set(ext.x, 2.4, ext.z);
  root.add(extractionRing, extractionBeacon);

  return {
    root,
    doorMeshes,
    objectiveNodes,
    extractionBeacon,
    extractionRing,
    flickerLights,
    rainPoints,
    instancedTrees,
    instancedGrass,
    treeBaseMatrices,
    grassBaseMatrices,
  };
}
