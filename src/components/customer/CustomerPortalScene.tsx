"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";

export function CustomerPortalScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0.15, 7);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: window.devicePixelRatio <= 1.5,
      powerPreference: "high-performance",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const root = new THREE.Group();
    scene.add(root);

    const laptop = new THREE.Group();
    laptop.rotation.set(-0.06, -0.42, -0.03);
    root.add(laptop);

    const chassisMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x151515,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const edgeMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
    });

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(4.7, 2.85, 0.16),
      chassisMaterial
    );
    screenFrame.position.set(0, 0.72, 0);
    laptop.add(screenFrame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(4.34, 2.49),
      new THREE.MeshPhysicalMaterial({
        color: 0x080808,
        emissive: 0x202020,
        emissiveIntensity: 0.75,
        metalness: 0.18,
        roughness: 0.25,
      })
    );
    screen.position.set(0, 0.72, 0.091);
    laptop.add(screen);

    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.9, 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
      })
    );
    screenGlow.position.set(0, 0.72, 0.096);
    laptop.add(screenGlow);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(5.25, 0.18, 2.45),
      chassisMaterial
    );
    base.position.set(0, -1.15, 0.72);
    base.rotation.x = -0.08;
    laptop.add(base);

    const baseEdge = new THREE.Mesh(
      new THREE.BoxGeometry(5.15, 0.025, 0.035),
      edgeMaterial
    );
    baseEdge.position.set(0, -1.29, 1.93);
    laptop.add(baseEdge);

    const trackpad = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.78),
      new THREE.MeshBasicMaterial({
        color: 0x1a1a1a,
        transparent: true,
        opacity: 0.82,
      })
    );
    trackpad.rotation.x = -Math.PI / 2;
    trackpad.position.set(0, -1.045, 0.94);
    laptop.add(trackpad);

    const keyboardGeometry = new THREE.BufferGeometry();
    const keyboardPositions: number[] = [];
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 14; column += 1) {
        keyboardPositions.push(
          -1.85 + column * 0.285,
          -1.045,
          0.05 + row * 0.24
        );
      }
    }
    keyboardGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(keyboardPositions, 3)
    );
    const keyboard = new THREE.Points(
      keyboardGeometry,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.045,
        transparent: true,
        opacity: 0.5,
      })
    );
    laptop.add(keyboard);

    const orbitMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.13,
    });
    const orbitA = new THREE.Mesh(
      new THREE.TorusGeometry(2.25, 0.012, 6, 96),
      orbitMaterial
    );
    orbitA.rotation.set(1.1, 0.2, -0.35);
    root.add(orbitA);

    const orbitB = new THREE.Mesh(
      new THREE.TorusGeometry(2.62, 0.008, 6, 96),
      orbitMaterial
    );
    orbitB.rotation.set(0.25, 1.15, 0.45);
    root.add(orbitB);

    const count = window.innerWidth < 768 ? 55 : 110;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const radius = 2.5 + Math.random() * 3.5;
      const angle = Math.random() * Math.PI * 2;
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = (Math.random() - 0.5) * 5;
      positions[index * 3 + 2] = Math.sin(angle) * radius - 1;
    }
    const particlesGeometry = new THREE.BufferGeometry();
    particlesGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3)
    );
    const particles = new THREE.Points(
      particlesGeometry,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.022,
        transparent: true,
        opacity: 0.32,
        sizeAttenuation: true,
      })
    );
    scene.add(particles);

    scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    const keyLight = new THREE.PointLight(0xffffff, 32, 14);
    keyLight.position.set(-4, 4, 5);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xffffff, 18, 12);
    rimLight.position.set(4, -2, 4);
    scene.add(rimLight);

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    const startedAt = performance.now();
    let animationFrame = 0;
    const render = () => {
      const elapsed = (performance.now() - startedAt) / 1000;
      const scale = reducedMotion ? 0.08 : 1;
      root.rotation.y += (pointer.x * 0.16 - root.rotation.y) * 0.025;
      root.rotation.x += (-pointer.y * 0.12 - root.rotation.x) * 0.025;
      laptop.position.y = Math.sin(elapsed * 0.55) * 0.08 * scale;
      laptop.rotation.y = -0.42 + Math.sin(elapsed * 0.24) * 0.055 * scale;
      laptop.rotation.z = -0.03 + Math.sin(elapsed * 0.31) * 0.018 * scale;
      orbitA.rotation.z = elapsed * 0.045 * scale;
      orbitB.rotation.y = elapsed * 0.04 * scale;
      particles.rotation.y = elapsed * 0.012 * scale;
      renderer.render(scene, camera);
      animationFrame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
      screenFrame.geometry.dispose();
      screen.geometry.dispose();
      screenGlow.geometry.dispose();
      base.geometry.dispose();
      baseEdge.geometry.dispose();
      trackpad.geometry.dispose();
      keyboardGeometry.dispose();
      orbitA.geometry.dispose();
      orbitB.geometry.dispose();
      particlesGeometry.dispose();
      chassisMaterial.dispose();
      edgeMaterial.dispose();
      (screen.material as THREE.Material).dispose();
      (screenGlow.material as THREE.Material).dispose();
      (trackpad.material as THREE.Material).dispose();
      (keyboard.material as THREE.Material).dispose();
      orbitMaterial.dispose();
      (particles.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    />
  );
}
