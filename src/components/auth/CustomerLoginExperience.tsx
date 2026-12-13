"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import * as THREE from "three";

const REASON_MESSAGES: Record<string, string> = {
  auth_required: "Secure authentication is required to access your workspace.",
  account_suspended: "This account is suspended. Contact NEXORA support.",
  forbidden_portal: "Your account is not authorized for the Customer Portal.",
  invalid_oauth_callback: "Google authentication could not be verified. Please try again.",
  oauth_denied: "Google sign-in was cancelled. Choose your account to continue.",
  oauth_provider_error: "Google sign-in could not be completed. Please try again.",
  verify_email: "Verification email sent. Confirm your email address, then sign in.",
  password_updated: "Your password has been updated. Sign in with your new credentials.",
};

const SUCCESS_REASONS = new Set(["verify_email", "password_updated"]);

function CinematicScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0.15, 7.5);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: window.devicePixelRatio <= 1,
      powerPreference: "low-power",
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const world = new THREE.Group();
    scene.add(world);

    const laptop = new THREE.Group();
    laptop.rotation.set(-0.08, -0.42, -0.04);
    world.add(laptop);

    const chassisMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x151515,
      metalness: 0.92,
      roughness: 0.19,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
    });
    const accentEdgeMaterial = new THREE.MeshBasicMaterial({
      color: 0x1677ff,
      transparent: true,
      opacity: 0.88,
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
        color: 0x090909,
        emissive: 0x102e6b,
        emissiveIntensity: 0.7,
        metalness: 0.18,
        roughness: 0.28,
      })
    );
    screen.position.set(0, 0.72, 0.091);
    laptop.add(screen);

    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.85, 1.92),
      new THREE.MeshBasicMaterial({
        color: 0x8b5cf6,
        transparent: true,
        opacity: 0.11,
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
      accentEdgeMaterial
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
        color: 0x1677ff,
        size: 0.045,
        transparent: true,
        opacity: 0.58,
        sizeAttenuation: true,
      })
    );
    laptop.add(keyboard);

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

    const orbitMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.32,
    });
    const orbitA = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.018, 8, 96), orbitMaterial);
    orbitA.rotation.set(1.15, 0.2, -0.35);
    world.add(orbitA);

    const orbitB = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.012, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.25 })
    );
    orbitB.rotation.set(0.25, 1.18, 0.45);
    world.add(orbitB);

    const particleCount = window.innerWidth < 768 ? 50 : 120;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      const radius = 3 + Math.random() * 4;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
      positions[i * 3 + 2] = Math.sin(angle) * radius - 1;
    }
    const particlesGeometry = new THREE.BufferGeometry();
    particlesGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      particlesGeometry,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.028,
        transparent: true,
        opacity: 0.55,
        sizeAttenuation: true,
      })
    );
    scene.add(particles);

    scene.add(new THREE.AmbientLight(0xffffff, 1.35));
    const keyLight = new THREE.PointLight(0x1677ff, 30, 16);
    keyLight.position.set(-4, 3, 5);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x8b5cf6, 24, 14);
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
    const animateScene = !reduceMotion && window.innerWidth >= 768;
    let frame = 0;
    const render = () => {
      const elapsed = (performance.now() - startedAt) / 1000;
      const motionScale = animateScene ? 1 : 0;
      world.rotation.y += (pointer.x * 0.22 - world.rotation.y) * 0.025;
      world.rotation.x += (-pointer.y * 0.15 - world.rotation.x) * 0.025;
      laptop.position.y = Math.sin(elapsed * 0.55) * 0.08 * motionScale;
      laptop.rotation.y = -0.42 + Math.sin(elapsed * 0.24) * 0.055 * motionScale;
      laptop.rotation.z = -0.04 + Math.sin(elapsed * 0.31) * 0.018 * motionScale;
      orbitA.rotation.z = elapsed * 0.06 * motionScale;
      orbitB.rotation.y = elapsed * 0.05 * motionScale;
      particles.rotation.y = elapsed * 0.018 * motionScale;
      renderer.render(scene, camera);
      if (animateScene) {
        frame = window.requestAnimationFrame(render);
      }
    };
    render();

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", resize);
      particlesGeometry.dispose();
      screenFrame.geometry.dispose();
      screen.geometry.dispose();
      screenGlow.geometry.dispose();
      base.geometry.dispose();
      baseEdge.geometry.dispose();
      trackpad.geometry.dispose();
      keyboardGeometry.dispose();
      logo.geometry.dispose();
      orbitA.geometry.dispose();
      orbitB.geometry.dispose();
      chassisMaterial.dispose();
      accentEdgeMaterial.dispose();
      (screen.material as THREE.Material).dispose();
      (screenGlow.material as THREE.Material).dispose();
      (trackpad.material as THREE.Material).dispose();
      (keyboard.material as THREE.Material).dispose();
      (logo.material as THREE.Material).dispose();
      orbitMaterial.dispose();
      (particles.material as THREE.Material).dispose();
      renderer.dispose();
    };
  }, [reduceMotion]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

export function CustomerLoginExperience() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reduceMotion = useReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reason = searchParams.get("reason");

  useEffect(() => {
    if (!rootRef.current || reduceMotion) return;
    const context = gsap.context(() => {
      gsap.from(".customer-login-reveal", {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: "power3.out",
      });
    }, rootRef);
    return () => context.revert();
  }, [reduceMotion]);

  async function handleGoogle() {
    setError(null);
    setLoading("google");
    try {
      const response = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal: "CUSTOMER",
          next: "/customer/dashboard",
          rememberMe,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.url) {
        throw new Error(data.error ?? "Unable to start Google sign-in.");
      }
      window.location.href = data.url;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to connect to Google.");
      setLoading(null);
    }
  }

  async function handleEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading("email");
    try {
      const formData = new FormData(event.currentTarget);
      const email = String(formData.get("email") ?? "").trim();
      const password = String(formData.get("password") ?? "");
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          portal: "CUSTOMER",
          next: "/customer/dashboard",
          rememberMe,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Authentication failed.");
      }
      router.push(data.redirectTo ?? "/customer/dashboard");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in.");
      setLoading(null);
    }
  }

  const reasonMessage = reason ? REASON_MESSAGES[reason] : null;
  const isSuccessMessage = Boolean(reason && SUCCESS_REASONS.has(reason));

  return (
    <main
      ref={rootRef}
      className="customer-login-shell relative min-h-screen overflow-hidden bg-[#070B14] text-[#F8FAFC]"
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty("--pointer-x", `${event.clientX - rect.left}px`);
        event.currentTarget.style.setProperty("--pointer-y", `${event.clientY - rect.top}px`);
      }}
    >
      <div className="customer-login-aurora" />
      <div className="customer-login-grid" />
      <div className="customer-login-glow" />

      <header className="relative z-20 mx-auto flex max-w-[1480px] items-center justify-between px-5 py-5 sm:px-8 lg:px-12 lg:py-7">
        <Link href="/" className="customer-login-reveal flex items-center gap-3">
          <span className="customer-login-brand-mark flex h-11 w-11 items-center justify-center rounded-2xl shadow-[0_0_35px_rgba(22,119,255,0.2)]">
            <Sparkles className="customer-login-accent-violet h-5 w-5" />
          </span>
          <span>
            <span className="block text-sm font-black tracking-[0.22em]">NEXORA</span>
            <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">
              Digital Studio
            </span>
          </span>
        </Link>

        <div className="customer-login-reveal hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-4 py-2 text-xs text-slate-300 backdrop-blur-xl sm:flex">
          <ShieldCheck className="customer-login-accent-blue h-4 w-4" />
          Encrypted customer workspace
        </div>
      </header>

      <section className="relative z-10 mx-auto grid min-h-[calc(100vh-92px)] max-w-[1480px] items-center gap-8 px-5 pb-10 sm:px-8 lg:grid-cols-[1.12fr_0.88fr] lg:px-12 lg:pb-14">
        <div className="customer-login-visual-panel customer-login-reveal order-2 relative min-h-[390px] overflow-hidden rounded-[2rem] border shadow-[0_40px_120px_rgba(0,0,0,0.32)] sm:min-h-[500px] lg:order-1 lg:min-h-[680px]">
          <CinematicScene />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_25%,rgba(7,11,20,0.2)_62%,rgba(7,11,20,0.92)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9 lg:p-12">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35, duration: 0.7 }}
            >
              <p className="customer-login-kicker mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em]">
                <span className="customer-login-kicker-dot h-1.5 w-1.5 animate-pulse rounded-full" />
                Your digital workspace
              </p>
              <h1 className="max-w-3xl text-4xl font-bold leading-[1.05] tracking-[-0.045em] text-white sm:text-6xl lg:text-[4.6rem]">
                Everything you need.
                <span className="customer-login-hero-gradient block">
                  One secure place.
                </span>
              </h1>
              <p className="mt-5 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
                Manage orders, wallet payments, invoices, project updates, and support from a workspace built around you.
              </p>
              <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-xs text-slate-400">
                {["Private account isolation", "Verified payments", "Real-time project access"].map((item) => (
                  <span key={item} className="flex items-center gap-2">
                    <Check className="customer-login-accent-blue h-3.5 w-3.5" />
                    {item}
                  </span>
                ))}
              </div>
            </motion.div>
          </div>
        </div>

        <section className="customer-login-card order-1 relative mx-auto w-full max-w-xl rounded-[2rem] border p-6 shadow-[0_35px_100px_rgba(0,0,0,0.55),0_0_70px_rgba(22,119,255,0.07)] backdrop-blur-2xl lg:order-2 sm:p-9">
          <div className="customer-login-card-highlight absolute inset-x-10 top-0 h-px" />
          <div className="mb-8">
            <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white">
              <Fingerprint className="customer-login-accent-violet h-4 w-4" />
              Customer access
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Welcome Back.
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              Your digital journey starts here. Sign in to explore software, manage your orders and track your projects.
            </p>
          </div>

          {(error || reasonMessage) && (
            <div
              role={error || !isSuccessMessage ? "alert" : "status"}
              className={`customer-login-feedback mb-5 rounded-xl border px-4 py-3 text-sm leading-6 ${
                error || !isSuccessMessage
                  ? "customer-login-feedback-error"
                  : "customer-login-feedback-success"
              }`}
            >
              {error ?? reasonMessage}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            disabled={loading !== null}
            className="customer-login-button customer-login-google group flex w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3.5 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading === "google" ? (
              <Loader2 className="customer-login-accent-blue h-4 w-4 animate-spin" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
            )}
            Continue with Google
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </button>

          <div className="my-7 flex items-center gap-4">
            <span className="h-px flex-1 bg-white/[0.09]" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">or use email</span>
            <span className="h-px flex-1 bg-white/[0.09]" />
          </div>

          <form onSubmit={handleEmail} className="space-y-5">
            <label className="block">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                Email address
              </span>
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="customer-login-input"
              />
            </label>

            <label className="block">
              <span className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                Password
                <Link href="/customer/forgot-password" className="customer-login-link normal-case tracking-normal">
                  Forgot password?
                </Link>
              </span>
              <span className="relative block">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  required
                  autoComplete="current-password"
                  className="customer-login-input pr-12"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            <div className="flex items-center justify-between gap-4 text-sm">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#070B14] accent-[#1677FF] focus:ring-[#1677FF]"
                />
                Remember me
              </label>
              <span className="text-xs text-slate-500">30-day session</span>
            </div>

            <button
              type="submit"
              disabled={loading !== null}
              className="customer-login-primary group flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading === "email" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LockKeyhole className="h-4 w-4" />
              )}
              Sign In
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-slate-500">
            New to NEXORA?{" "}
            <Link href="/customer/register" className="customer-login-link font-semibold">
              Create Account
            </Link>
          </p>

          <div className="mt-7 flex items-center justify-center gap-2 border-t border-white/[0.07] pt-6 text-[11px] text-slate-600">
            <ShieldCheck className="customer-login-accent-blue h-3.5 w-3.5" />
            Protected by server-verified access controls
          </div>
        </section>
      </section>
    </main>
  );
}
