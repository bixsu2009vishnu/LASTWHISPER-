import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSurvivorModel } from '../game/models.ts';

interface AvatarPreview3DProps {
  skinId: string;
}

export const AvatarPreview3D: React.FC<AvatarPreview3DProps> = ({ skinId }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const w = container.clientWidth || 260;
    const h = container.clientHeight || 320;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 25);
    camera.position.set(0, 1.28, 3.1);
    camera.lookAt(0, 0.95, 0);

    const hemi = new THREE.HemisphereLight(0x5b6c68, 0x15181a, 0.8);
    const key = new THREE.DirectionalLight(0xd9e8df, 1.5);
    key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight(0x3fa36c, 0.9);
    rim.position.set(-2.5, 2.5, -2.5);
    scene.add(hemi, key, rim);

    // Ground pedestal disc
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.78, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x202429, roughness: 0.45, metalness: 0.65 })
    );
    pedestal.position.y = -0.04;
    scene.add(pedestal);

    const avatar = createSurvivorModel(skinId, true);
    scene.add(avatar.group);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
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
      const t = clock.getElapsedTime();
      avatar.group.rotation.y = Math.sin(t * 0.45) * 0.35;
      if (avatar.leftArm && avatar.rightArm) {
        avatar.leftArm.rotation.x = Math.sin(t * 1.4) * 0.05;
        avatar.rightArm.rotation.x = -0.25 + Math.cos(t * 1.4) * 0.05;
      }
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 260;
      const nh = container.clientHeight || 320;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [skinId]);

  return <div ref={mountRef} className="w-full h-full" />;
};
