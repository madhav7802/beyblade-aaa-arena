import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { BladeBuild } from "@/types/game";
import { createBlade3DRig } from "@/engine/BladeModel3D";
import { getCyberEnvironment } from "@/engine/ArenaEnvironment";

interface BladePreview3DProps {
  build: BladeBuild;
  heightClass?: string;
}

export const BladePreview3D: React.FC<BladePreview3DProps> = ({
  build,
  heightClass = "h-64",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const w = el.clientWidth || 320;
    const h = el.clientHeight || 256;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 40);
    camera.position.set(0, 1.58, 2.58);
    camera.lookAt(0, 0.30, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    // HDR Studio Cyber Reflections
    scene.environment = getCyberEnvironment(renderer);

    scene.add(new THREE.HemisphereLight(0xbef8ff, 0x0f172a, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 2.8);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    scene.add(key);

    const rim = new THREE.PointLight(0x38bdf8, 3.0, 10);
    rim.position.set(-2.5, 2, -2);
    scene.add(rim);

    const violetRim = new THREE.PointLight(0xa855f7, 2.6, 9);
    violetRim.position.set(2.4, 1.4, -2.2);
    scene.add(violetRim);

    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.18, 0.09, 40),
      new THREE.MeshPhysicalMaterial({
        color: 0x0b1222,
        metalness: 0.9,
        roughness: 0.18,
        clearcoat: 0.85,
        envMapIntensity: 1.6,
      })
    );
    ped.position.y = -0.14;
    ped.receiveShadow = true;
    scene.add(ped);

    const pedNeon = new THREE.Mesh(
      new THREE.TorusGeometry(1.07, 0.014, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x0891b2 })
    );
    pedNeon.rotation.x = Math.PI / 2;
    pedNeon.position.y = -0.095;
    scene.add(pedNeon);

    const rig = createBlade3DRig(build);
    scene.add(rig.root);

    let yaw = 0;
    let tilt = 0.22;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      yaw += (e.clientX - lastX) * 0.014;
      tilt = Math.max(-0.2, Math.min(0.85, tilt + (e.clientY - lastY) * 0.01));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    let animId = 0;
    let last = performance.now();
    const spinSign = build.spinDirection === "cw" ? -1 : 1;

    const loop = (now: number) => {
      animId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      rig.spinner.rotation.y += spinSign * dt * 2.8;
      rig.root.rotation.set(tilt, yaw, 0);
      rig.windRibbons.forEach((r, idx) => {
        r.rotation.z += dt * (3.5 + idx);
      });
      rig.turbineBlades.forEach((tb) => {
        (tb.material as THREE.MeshBasicMaterial).opacity = 0.16;
      });
      rig.electricArcs.forEach((arc, idx) => {
        arc.rotation.y += dt * (idx === rig.electricArcs.length - 1 ? 4.2 : 6.5 * (idx % 2 === 0 ? 1 : -1));
        const mat = arc.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.45 + 0.45 * Math.abs(Math.sin(now * 0.014 + idx * 1.9));
      });
      if (rig.sparkEmbers) {
        rig.sparkEmbers.rotation.y -= dt * 3.8;
      }
      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      rig.dispose();
      renderer.dispose();
    };
  }, [build]);

  return (
    <div className={`relative w-full ${heightClass} rounded-xl bg-gradient-to-b from-slate-900/95 to-slate-950/95 border border-cyan-500/30 overflow-hidden shadow-inner`}>
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div className="pointer-events-none absolute bottom-2 right-3 text-[10px] text-cyan-300/75 uppercase tracking-wider font-semibold">
        Drag to inspect HDR 3D assembly
      </div>
    </div>
  );
};
