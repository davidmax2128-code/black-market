import type { SceneFactory } from "../scene-types";

type LaptopStyle = "customer" | "login";

export function createLaptopScene(style: LaptopStyle): SceneFactory {
  return (THREE, scope) => {
    const login = style === "login";
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0.15, login ? 7.5 : 7);

    const root = new THREE.Group();
    scene.add(root);
    const laptop = new THREE.Group();
    laptop.rotation.set(login ? -0.08 : -0.06, -0.42, login ? -0.04 : -0.03);
    root.add(laptop);

    const chassisMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x151515,
      metalness: login ? 0.92 : 0.94,
      roughness: login ? 0.19 : 0.18,
      clearcoat: login ? 0.75 : 0.85,
      clearcoatRoughness: login ? 0.16 : 0.12,
    });
    const edgeMaterial = new THREE.MeshBasicMaterial({
      color: login ? 0x1677ff : 0xffffff,
      transparent: true,
      opacity: login ? 0.88 : 0.78,
    });
    const screenMaterial = new THREE.MeshPhysicalMaterial({
      color: login ? 0x090909 : 0x080808,
      emissive: login ? 0x102e6b : 0x202020,
      emissiveIntensity: login ? 0.7 : 0.75,
      metalness: 0.18,
      roughness: login ? 0.28 : 0.25,
    });
    const glowMaterial = new THREE.MeshBasicMaterial({
      color: login ? 0x8b5cf6 : 0xffffff,
      transparent: true,
      opacity: login ? 0.11 : 0.07,
      blending: THREE.AdditiveBlending,
    });
    const trackpadMaterial = new THREE.MeshBasicMaterial({
      color: 0x1a1a1a,
      transparent: true,
      opacity: 0.82,
    });
    const keyboardMaterial = new THREE.PointsMaterial({
      color: login ? 0x1677ff : 0xffffff,
      size: 0.045,
      transparent: true,
      opacity: login ? 0.58 : 0.5,
      sizeAttenuation: true,
    });

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(4.7, 2.85, 0.16),
      chassisMaterial
    );
    screenFrame.position.set(0, 0.72, 0);
    laptop.add(screenFrame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(4.34, 2.49),
      screenMaterial
    );
    screen.position.set(0, 0.72, 0.091);
    laptop.add(screen);

    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(login ? 3.85 : 3.9, login ? 1.92 : 2),
      glowMaterial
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
      trackpadMaterial
    );
    trackpad.rotation.x = -Math.PI / 2;
    trackpad.position.set(0, -1.045, 0.94);
    laptop.add(trackpad);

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
    const keyboardGeometry = new THREE.BufferGeometry();
    keyboardGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(keyboardPositions, 3)
    );
    laptop.add(new THREE.Points(keyboardGeometry, keyboardMaterial));

    if (login) {
      const logo = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.22, 32),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
        })
      );
      logo.position.set(0, -1.31, 1.08);
      logo.rotation.x = -Math.PI / 2;
      laptop.add(logo);
    }

    const orbitMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: login ? 0.32 : 0.13,
    });
    const orbitA = new THREE.Mesh(
      new THREE.TorusGeometry(login ? 2.75 : 2.25, login ? 0.018 : 0.012, 8, 96),
      orbitMaterial
    );
    orbitA.rotation.set(login ? 1.15 : 1.1, 0.2, -0.35);
    root.add(orbitA);

    const orbitBMaterial = login
      ? new THREE.MeshBasicMaterial({
          color: 0x8b5cf6,
          transparent: true,
          opacity: 0.25,
        })
      : orbitMaterial;
    const orbitB = new THREE.Mesh(
      new THREE.TorusGeometry(login ? 2.45 : 2.62, login ? 0.012 : 0.008, 6, 96),
      orbitBMaterial
    );
    orbitB.rotation.set(login ? 0.25 : 0.25, login ? 1.18 : 1.15, 0.45);
    root.add(orbitB);

    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const fullParticleCount =
      mobile ? (login ? 50 : 55) : login ? 120 : 110;
    const particleCount =
      scope.capability === "lite"
        ? Math.max(24, Math.round(fullParticleCount * 0.5))
        : fullParticleCount;
    const positions = new Float32Array(particleCount * 3);
    for (let index = 0; index < particleCount; index += 1) {
      const radius = (login ? 3 : 2.5) + Math.random() * (login ? 4 : 3.5);
      const angle = Math.random() * Math.PI * 2;
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = (Math.random() - 0.5) * (login ? 6 : 5);
      positions[index * 3 + 2] = Math.sin(angle) * radius - 1;
    }
    const particlesGeometry = new THREE.BufferGeometry();
    particlesGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3)
    );
    const particlesMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: login ? 0.028 : 0.022,
      transparent: true,
      opacity: login ? 0.55 : 0.32,
      sizeAttenuation: true,
    });
    const particles = new THREE.Points(particlesGeometry, particlesMaterial);
    scene.add(particles);

    scene.add(new THREE.AmbientLight(0xffffff, login ? 1.35 : 1.15));
    const keyLight = new THREE.PointLight(
      login ? 0x1677ff : 0xffffff,
      login ? 30 : 32,
      login ? 16 : 14
    );
    keyLight.position.set(-4, login ? 3 : 4, 5);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(
      login ? 0x8b5cf6 : 0xffffff,
      login ? 24 : 18,
      login ? 14 : 12
    );
    rimLight.position.set(4, -2, 4);
    scene.add(rimLight);

    const pointer = { x: 0, y: 0 };
    if (window.matchMedia("(pointer: fine)").matches) {
      const onPointerMove: EventListener = (event) => {
        const pointerEvent = event as PointerEvent;
        const bounds = scope.host.getBoundingClientRect();
        pointer.x =
          ((pointerEvent.clientX - bounds.left) / Math.max(bounds.width, 1) - 0.5) *
          2;
        pointer.y =
          ((pointerEvent.clientY - bounds.top) / Math.max(bounds.height, 1) - 0.5) *
          2;
        scope.invalidate();
      };
      const onPointerLeave = () => {
        pointer.x = 0;
        pointer.y = 0;
        scope.invalidate();
      };
      scope.listen(scope.host, "pointermove", onPointerMove, { passive: true });
      scope.listen(scope.host, "pointerleave", onPointerLeave);
    }

    return {
      scene,
      camera,
      animate: true,
      update(elapsed) {
        const pointerStrength = login ? 0.22 : 0.16;
        root.rotation.y += (pointer.x * pointerStrength - root.rotation.y) * 0.025;
        root.rotation.x += (-pointer.y * (login ? 0.15 : 0.12) - root.rotation.x) * 0.025;
        laptop.position.y = Math.sin(elapsed * 0.55) * 0.08;
        laptop.rotation.y = -0.42 + Math.sin(elapsed * 0.24) * 0.055;
        laptop.rotation.z =
          (login ? -0.04 : -0.03) + Math.sin(elapsed * 0.31) * 0.018;
        orbitA.rotation.z = elapsed * (login ? 0.06 : 0.045);
        orbitB.rotation.y = elapsed * (login ? 0.05 : 0.04);
        particles.rotation.y = elapsed * (login ? 0.018 : 0.012);
      },
      resize(width, height) {
        camera.aspect = width / Math.max(height, 1);
        camera.updateProjectionMatrix();
      },
    };
  };
}
