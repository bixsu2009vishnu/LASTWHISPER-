import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAPS, resolveCircleCollisions2D } from '../../shared/maps.ts';
import type { MatchStateSnapshot, PlayerSettings } from '../../shared/types.ts';
import { audioEngine } from './audio.ts';
import { buildMapScene, type BuiltMapScene } from './mapBuilder.ts';
import { createCreatureModel, createHunterModel, createSurvivorModel, type ArticulatedModel } from './models.ts';
import { createProceduralTextureSet } from './textures.ts';

export interface MobileInputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  lookDeltaX: number;
  lookDeltaY: number;
  sprinting: boolean;
  crouching: boolean;
  jumpRequested: boolean;
  interacting: boolean;
}

interface GameCanvasProps {
  snapshot: MatchStateSnapshot;
  myUserId: string;
  settings: PlayerSettings;
  inputRef: React.MutableRefObject<MobileInputState>;
  onSendMove: (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    sprinting: boolean;
    crouching: boolean;
  }) => void;
  onInteractObjective: (objectiveId: string) => void;
  onNearbyObjectiveChange: (obj: { id: string; title: string; progress: number; blockedReason?: string } | null) => void;
  onHunterDistanceChange: (dist: number) => void;
}

const _vec3 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _rotMat = new THREE.Matrix4();

export const GameCanvas: React.FC<GameCanvasProps> = ({
  snapshot,
  myUserId,
  settings,
  inputRef,
  onSendMove,
  onInteractObjective,
  onNearbyObjectiveChange,
  onHunterDistanceChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const callbacksRef = useRef({
    onSendMove,
    onInteractObjective,
    onNearbyObjectiveChange,
    onHunterDistanceChange,
  });
  callbacksRef.current = {
    onSendMove,
    onInteractObjective,
    onNearbyObjectiveChange,
    onHunterDistanceChange,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const mapId = snapshotRef.current.mapId;
    const mapDef = MAPS[mapId];

    // Software WebGL guard
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && settingsRef.current.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.graphicsQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const applyRendererResolution = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      const scale = settingsRef.current.resolutionScale;
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio * scale, 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
    };
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(mapDef.fogColor);
    scene.fog = new THREE.FogExp2(mapDef.fogColor, mapDef.fogDensity);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      72,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      140
    );
    applyRendererResolution();

    // Flashlight Spotlight attached to camera
    const flashlight = new THREE.SpotLight(0xebfff6, 5.2, 34, Math.PI / 5.2, 0.52, 1.5);
    const flashTarget = new THREE.Object3D();
    scene.add(flashlight);
    scene.add(flashTarget);
    flashlight.target = flashTarget;

    // Subtle personal lantern fill so dark areas remain navigable
    const personalGlow = new THREE.PointLight(0x52635b, 0.45, 5.5, 2);
    scene.add(personalGlow);

    const textures = createProceduralTextureSet(renderer.capabilities.getMaxAnisotropy());
    const builtMap: BuiltMapScene = buildMapScene(
      mapId,
      textures,
      !isSoftwareGl && settingsRef.current.graphicsQuality === 'high'
    );
    scene.add(builtMap.root);

    // Local player physical state
    const initialMe = snapshotRef.current.players.find((p) => p.userId === myUserId);
    const localPos = new THREE.Vector3(initialMe?.x ?? 0, 0, initialMe?.z ?? 24);
    let localVelY = 0;
    let localYaw = initialMe?.yaw ?? 0;
    let localPitch = 0;
    let eyeHeight = 1.62;

    // Local TPP self-avatar
    const selfAvatar = createSurvivorModel(initialMe?.skinId || 'skin_scout', true);
    selfAvatar.group.visible = false;
    scene.add(selfAvatar.group);

    // Remote players map
    const remoteAvatars = new Map<string, ArticulatedModel>();
    const hunterModel = createHunterModel();
    scene.add(hunterModel.group);

    const creatureModels = new Map<string, ArticulatedModel>();
    for (const c of snapshotRef.current.creatures) {
      const m = createCreatureModel(c.species);
      scene.add(m.group);
      creatureModels.set(c.id, m);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Desktop keyboard & pointer drag fallback (coexists with touch joysticks)
    const keys = new Set<string>();
    let pointerDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      keys.add(e.code);
      if (e.code === 'Space') inputRef.current.jumpRequested = true;
      if (e.code === 'KeyC') inputRef.current.crouching = !inputRef.current.crouching;
      if (e.code === 'KeyE') inputRef.current.interacting = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      if (e.code === 'KeyE') inputRef.current.interacting = false;
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.target !== renderer.domElement) return;
      pointerDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!pointerDragging) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      const sens = 0.0032 * settingsRef.current.lookSensitivity;
      localYaw -= dx * sens;
      localPitch = THREE.MathUtils.clamp(localPitch - dy * sens, -1.35, 1.35);
    };
    const onMouseUp = () => {
      pointerDragging = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      applyRendererResolution();
    };
    window.addEventListener('resize', onResize);

    audioEngine.startMapAmbience(mapId);

    const clock = new THREE.Clock();
    let frameId = 0;
    let lastNetworkSentAt = 0;
    let lastInteractSentAt = 0;
    let lastNearbyKey = '';
    let lastUnlockedCount = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(0.08, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const snap = snapshotRef.current;
      const curSettings = settingsRef.current;
      const me = snap.players.find((p) => p.userId === myUserId);

      // Reconcile server position if drifted strongly (anti-cheat rubberband)
      if (me) {
        const serverDrift = Math.hypot(me.x - localPos.x, me.z - localPos.z);
        if (serverDrift > 3.2) {
          localPos.x = me.x;
          localPos.z = me.z;
        }
      }

      // Apply touch look joystick
      if (Math.abs(inputRef.current.lookDeltaX) > 0.001 || Math.abs(inputRef.current.lookDeltaY) > 0.001) {
        const sens = 2.2 * dt * curSettings.lookSensitivity;
        localYaw -= inputRef.current.lookDeltaX * sens;
        localPitch = THREE.MathUtils.clamp(localPitch - inputRef.current.lookDeltaY * sens, -1.35, 1.35);
      }

      // Movement & physics when alive
      const unlockedDoors = new Set(snap.objectives.filter((o) => o.completed).map((o) => o.id));
      if (unlockedDoors.size > lastUnlockedCount) {
        lastUnlockedCount = unlockedDoors.size;
        audioEngine.playDoorUnlock();
      }

      if (me && !me.eliminated) {
        const kbX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        const kbY = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const moveX = THREE.MathUtils.clamp(inputRef.current.moveX + kbX, -1, 1);
        const moveY = THREE.MathUtils.clamp(inputRef.current.moveY + kbY, -1, 1);

        const sprinting = (inputRef.current.sprinting || keys.has('ShiftLeft') || keys.has('ShiftRight')) && me.stamina > 3 && !inputRef.current.crouching;
        const crouching = inputRef.current.crouching;

        const speed = crouching ? 2.4 : sprinting ? 6.8 : 4.2;
        _forward.set(-Math.sin(localYaw), 0, -Math.cos(localYaw));
        _right.set(Math.cos(localYaw), 0, -Math.sin(localYaw));

        const mag = Math.hypot(moveX, moveY);
        if (mag > 0.06) {
          const normScale = mag > 1 ? 1 / mag : 1;
          const vx = (_right.x * moveX + _forward.x * moveY) * normScale * speed * dt;
          const vz = (_right.z * moveX + _forward.z * moveY) * normScale * speed * dt;
          const resolved = resolveCircleCollisions2D(
            localPos.x + vx,
            localPos.z + vz,
            0.45,
            mapDef.colliders,
            mapDef.bounds,
            unlockedDoors
          );
          localPos.x = resolved.x;
          localPos.z = resolved.z;
          if (localPos.y <= 0.05) {
            audioEngine.playFootstep(sprinting, mapId);
          }
        }

        // Jump & Gravity
        if (inputRef.current.jumpRequested) {
          inputRef.current.jumpRequested = false;
          if (localPos.y <= 0.02 && !crouching) {
            localVelY = 5.4;
          }
        }
        localVelY -= 15.0 * dt;
        localPos.y = Math.max(0, localPos.y + localVelY * dt);
        if (localPos.y === 0) localVelY = 0;

        eyeHeight = THREE.MathUtils.damp(eyeHeight, crouching ? 1.05 : 1.62, 10, dt);

        // Camera placement (FPP vs TPP)
        const isTpp = curSettings.cameraMode === 'tpp';
        selfAvatar.group.visible = isTpp;
        if (isTpp) {
          selfAvatar.group.position.set(localPos.x, localPos.y, localPos.z);
          selfAvatar.group.rotation.y = localYaw + Math.PI;
          const walkSwing = mag > 0.1 ? Math.sin(elapsed * (sprinting ? 11 : 7)) * 0.45 : 0;
          if (selfAvatar.leftLeg && selfAvatar.rightLeg) {
            selfAvatar.leftLeg.rotation.x = walkSwing;
            selfAvatar.rightLeg.rotation.x = -walkSwing;
          }
          const camDist = 3.2;
          camera.position.set(
            localPos.x + Math.sin(localYaw) * camDist,
            localPos.y + eyeHeight + 0.55 - Math.sin(localPitch) * 1.2,
            localPos.z + Math.cos(localYaw) * camDist
          );
          camera.lookAt(localPos.x, localPos.y + eyeHeight, localPos.z);
        } else {
          camera.position.set(localPos.x, localPos.y + eyeHeight, localPos.z);
          camera.rotation.order = 'YXZ';
          camera.rotation.y = localYaw;
          camera.rotation.x = localPitch;
        }

        // Flashlight aiming
        flashlight.visible = me.flashlightOn;
        flashlight.position.set(localPos.x, localPos.y + eyeHeight - 0.1, localPos.z);
        _vec3.set(
          -Math.sin(localYaw) * Math.cos(localPitch),
          Math.sin(localPitch),
          -Math.cos(localYaw) * Math.cos(localPitch)
        );
        flashTarget.position.copy(flashlight.position).addScaledVector(_vec3, 12);
        personalGlow.position.set(localPos.x, localPos.y + eyeHeight, localPos.z);

        // Nearby objective check & hold-to-interact
        let nearestObj: { id: string; title: string; progress: number; blockedReason?: string } | null = null;
        let bestDist = 3.5;
        for (const obj of snap.objectives) {
          if (obj.completed) continue;
          const d = Math.hypot(localPos.x - obj.x, localPos.z - obj.z);
          if (d < bestDist) {
            bestDist = d;
            const reqDone = !obj.requiresObjectiveId || snap.objectives.find((o) => o.id === obj.requiresObjectiveId)?.completed;
            nearestObj = {
              id: obj.id,
              title: obj.title,
              progress: obj.progress,
              blockedReason: reqDone ? undefined : 'Requires earlier task',
            };
          }
        }
        const nearbyKey = nearestObj ? `${nearestObj.id}:${nearestObj.progress.toFixed(2)}:${nearestObj.blockedReason || ''}` : '';
        if (nearbyKey !== lastNearbyKey) {
          lastNearbyKey = nearbyKey;
          callbacksRef.current.onNearbyObjectiveChange(nearestObj);
        }

        const nowMs = performance.now();
        if (inputRef.current.interacting && nearestObj && !nearestObj.blockedReason && nowMs - lastInteractSentAt > 240) {
          lastInteractSentAt = nowMs;
          callbacksRef.current.onInteractObjective(nearestObj.id);
        }

        if (nowMs - lastNetworkSentAt > 60) {
          lastNetworkSentAt = nowMs;
          callbacksRef.current.onSendMove({
            x: localPos.x,
            y: localPos.y,
            z: localPos.z,
            yaw: localYaw,
            pitch: localPitch,
            sprinting,
            crouching,
          });
        }
      } else if (me && me.eliminated) {
        // Spectator camera following chosen alive survivor
        selfAvatar.group.visible = false;
        flashlight.visible = false;
        const target =
          snap.players.find((p) => p.userId === me.spectatingTargetId && !p.eliminated) ||
          snap.players.find((p) => !p.eliminated);
        if (target) {
          const camX = target.x + Math.sin(elapsed * 0.35) * 4.2;
          const camZ = target.z + Math.cos(elapsed * 0.35) * 4.2;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, camX, 5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, target.y + 2.8, 5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, camZ, 5, dt);
          camera.lookAt(target.x, target.y + 1.3, target.z);
          personalGlow.position.set(target.x, target.y + 2.0, target.z);
        }
      }

      // Sync remote players
      const activeIds = new Set<string>();
      for (const p of snap.players) {
        if (p.userId === myUserId || p.eliminated) continue;
        activeIds.add(p.userId);
        let av = remoteAvatars.get(p.userId);
        if (!av) {
          av = createSurvivorModel(p.skinId, true);
          scene.add(av.group);
          remoteAvatars.set(p.userId, av);
        }
        av.group.position.x = THREE.MathUtils.damp(av.group.position.x, p.x, 12, dt);
        av.group.position.y = THREE.MathUtils.damp(av.group.position.y, p.y, 12, dt);
        av.group.position.z = THREE.MathUtils.damp(av.group.position.z, p.z, 12, dt);
        av.group.rotation.y = p.yaw + Math.PI;
        av.group.scale.y = p.crouching ? 0.72 : 1;
      }
      for (const [id, av] of remoteAvatars.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(av.group);
          remoteAvatars.delete(id);
        }
      }

      // Sync AI Hunter
      const h = snap.hunter;
      hunterModel.group.position.x = THREE.MathUtils.damp(hunterModel.group.position.x, h.x, 10, dt);
      hunterModel.group.position.z = THREE.MathUtils.damp(hunterModel.group.position.z, h.z, 10, dt);
      hunterModel.group.rotation.y = h.yaw;
      const isStunned = h.state === 'STUNNED' || h.state === 'RECOVERING';
      const hunterSwing = isStunned ? 0.15 : Math.sin(elapsed * (h.state === 'CHASE' ? 11 : 5)) * 0.55;
      if (hunterModel.leftLeg && hunterModel.rightLeg && hunterModel.leftArm && hunterModel.rightArm) {
        hunterModel.leftLeg.rotation.x = hunterSwing;
        hunterModel.rightLeg.rotation.x = -hunterSwing;
        hunterModel.leftArm.rotation.x = h.state === 'CHASE' ? -0.9 + hunterSwing * 0.4 : -hunterSwing * 0.5;
        hunterModel.rightArm.rotation.x = h.state === 'CHASE' ? -0.9 - hunterSwing * 0.4 : hunterSwing * 0.5;
      }
      if (hunterModel.head) {
        hunterModel.head.rotation.x = h.state === 'STUNNED' ? 0.45 : Math.sin(elapsed * 2) * 0.08;
      }

      const hunterDist = Math.hypot(h.x - localPos.x, h.z - localPos.z);
      callbacksRef.current.onHunterDistanceChange(hunterDist);
      if (me && !me.eliminated) {
        audioEngine.playHeartbeatIfClose(hunterDist);
      }

      // Sync environmental creatures
      for (const c of snap.creatures) {
        const cm = creatureModels.get(c.id);
        if (!cm) continue;
        cm.group.position.x = THREE.MathUtils.damp(cm.group.position.x, c.x, 8, dt);
        cm.group.position.y = c.species === 'bat' ? c.y + Math.sin(elapsed * 5 + c.x) * 0.35 : c.y;
        cm.group.position.z = THREE.MathUtils.damp(cm.group.position.z, c.z, 8, dt);
        cm.group.rotation.y = c.yaw;
        if (cm.wings) {
          const flap = Math.sin(elapsed * 18) * 0.55;
          cm.wings[0].rotation.z = flap;
          cm.wings[1].rotation.z = -flap;
        }
      }

      // Sync doors & objective beacon colors
      for (const [objId, doorMesh] of builtMap.doorMeshes.entries()) {
        const isOpen = unlockedDoors.has(objId);
        doorMesh.position.y = THREE.MathUtils.damp(doorMesh.position.y, isOpen ? 6.2 : 2.0, 5, dt);
      }
      for (const obj of snap.objectives) {
        const node = builtMap.objectiveNodes.get(obj.id);
        if (!node) continue;
        const beacon = node.getObjectByName('beacon') as THREE.Mesh | undefined;
        const bLight = node.getObjectByName('beaconLight') as THREE.PointLight | undefined;
        if (beacon && beacon.material instanceof THREE.MeshStandardMaterial) {
          beacon.material.color.setHex(obj.completed ? 0x6bffaa : obj.progress > 0 ? 0xe0b653 : 0x3fa36c);
          beacon.material.emissive.setHex(obj.completed ? 0x3fa36c : obj.progress > 0 ? 0xd99b26 : 0x266341);
        }
        if (bLight) {
          bLight.intensity = obj.completed ? 2.4 : 1.1;
        }
      }
      builtMap.extractionBeacon.intensity = snap.extractionUnlocked ? 3.2 + Math.sin(elapsed * 4) * 0.8 : 0.35;

      // Flicker hospital/industrial lights
      for (let i = 0; i < builtMap.flickerLights.length; i++) {
        const fl = builtMap.flickerLights[i];
        const flicker = Math.sin(elapsed * 17 + i * 7.3) * Math.cos(elapsed * 29 + i) > 0.72 ? 0.25 : 1.4;
        fl.intensity = snap.powerRestored ? 1.85 : flicker;
      }

      // Wind-driven trees, grass & rain in Forest Night
      if (builtMap.instancedTrees && builtMap.treeBaseMatrices.length > 0) {
        const sway = Math.sin(elapsed * 1.4) * 0.032;
        _rotMat.makeRotationZ(sway);
        for (let i = 0; i < builtMap.instancedTrees.count; i++) {
          _mat4.copy(builtMap.treeBaseMatrices[i]).multiply(_rotMat);
          builtMap.instancedTrees.setMatrixAt(i, _mat4);
        }
        builtMap.instancedTrees.instanceMatrix.needsUpdate = true;
      }
      if (builtMap.instancedGrass && builtMap.grassBaseMatrices.length > 0) {
        const gSway = Math.sin(elapsed * 2.6) * 0.14;
        _rotMat.makeRotationZ(gSway);
        for (let i = 0; i < builtMap.instancedGrass.count; i++) {
          _mat4.copy(builtMap.grassBaseMatrices[i]).multiply(_rotMat);
          builtMap.instancedGrass.setMatrixAt(i, _mat4);
        }
        builtMap.instancedGrass.instanceMatrix.needsUpdate = true;
      }
      if (builtMap.rainPoints) {
        const posAttr = builtMap.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          let ry = posAttr.getY(i) - 18 * dt;
          if (ry < 0) ry = 22;
          posAttr.setY(i, ry);
        }
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      audioEngine.stopAmbience();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      textures.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [snapshot.mapId, myUserId]);

  return (
    <div className="relative w-full h-full bg-[#0d0f11]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#111315]/95 text-[#E6E9EC]">
          <div className="text-center p-6 border border-[#2C3138] bg-[#181B1F] rounded-lg">
            <h2 className="font-display text-2xl font-semibold">Graphics Context Interrupted</h2>
            <p className="text-sm text-[#9AA1A9] mt-2">Waiting for WebGL graphics context recovery...</p>
          </div>
        </div>
      )}
    </div>
  );
};
