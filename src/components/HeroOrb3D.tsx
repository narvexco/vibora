import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface HeroOrb3DProps {
  score: number;
  theme: 'dark' | 'light';
}

export function CssHeroOrb() {
  return (
    <div className="orb" aria-hidden="true">
      <span />
    </div>
  );
}

export default function HeroOrb3D({ score, theme }: HeroOrb3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [useFallback, setUseFallback] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const isNarrow = window.innerWidth < 640;
    const lowCores = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 4) <= 2;
    return isNarrow || lowCores;
  });
  const scoreRef = useRef(score);
  scoreRef.current = score;

  useEffect(() => {
    if (useFallback) return;
    const container = hostRef.current;
    if (!container) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;

    let renderer: {
      domElement: HTMLCanvasElement;
      setPixelRatio: (value: number) => void;
      setSize: (width: number, height: number) => void;
      render: (scene: unknown, camera: unknown) => void;
      dispose: () => void;
    } | null = null;
    let rafId = 0;
    let isVisible = true;

    try {
      const width = container.clientWidth || 380;
      const height = container.clientHeight || 380;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.z = 4.6;

      const glRenderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer = glRenderer;
      glRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      glRenderer.setSize(width, height);
      container.innerHTML = '';
      container.appendChild(glRenderer.domElement);

      const group = new THREE.Group();
      scene.add(group);

      // Single-pass physical crystal core (avoids costly transmission FBO pass)
      const coreGeo = new THREE.IcosahedronGeometry(1.02, 2);
      const coreMat = new THREE.MeshPhysicalMaterial({
        color: theme === 'dark' ? 0x62a8ff : 0x377dff,
        emissive: theme === 'dark' ? 0x164e63 : 0x0e7490,
        emissiveIntensity: 0.55,
        roughness: 0.16,
        metalness: 0.18,
        transparent: true,
        opacity: 0.9,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      group.add(core);

      const cageGeo = new THREE.IcosahedronGeometry(1.38, 1);
      const cageMat = new THREE.MeshBasicMaterial({
        color: theme === 'dark' ? 0x76f0e6 : 0x087f91,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      });
      const cage = new THREE.Mesh(cageGeo, cageMat);
      group.add(cage);

      const ringGeo = new THREE.TorusGeometry(1.66, 0.014, 12, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: theme === 'dark' ? 0x9ab8ff : 0x4f46e5,
        transparent: true,
        opacity: 0.35,
      });
      const ring1 = new THREE.Mesh(ringGeo, ringMat);
      ring1.rotation.x = Math.PI / 2.6;
      ring1.rotation.y = 0.4;
      group.add(ring1);

      const ring2 = new THREE.Mesh(ringGeo, ringMat.clone());
      ring2.rotation.x = -Math.PI / 3;
      ring2.rotation.y = -0.6;
      ring2.scale.setScalar(0.88);
      group.add(ring2);

      const starCount = 32;
      const positions = new Float32Array(starCount * 3);
      for (let i = 0; i < starCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 1.65 + Math.random() * 0.75;
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
        positions[i * 3 + 2] = r * Math.cos(phi);
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        color: theme === 'dark' ? 0x8ef9ec : 0x2563eb,
        size: 0.045,
        transparent: true,
        opacity: 0.7,
      });
      const points = new THREE.Points(pGeo, pMat);
      group.add(points);

      const keyLight = new THREE.DirectionalLight(0x9ffdf5, 2.2);
      keyLight.position.set(3, 3, 4);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xa78bfa, 1.8);
      rimLight.position.set(-4, -2, 2);
      scene.add(rimLight);

      scene.add(new THREE.AmbientLight(0xffffff, 0.7));

      let pointerX = 0;
      let pointerY = 0;
      const onPointerMove = (e: PointerEvent) => {
        pointerX = (e.clientX / window.innerWidth - 0.5) * 0.6;
        pointerY = (e.clientY / window.innerHeight - 0.5) * 0.6;
      };
      if (isFinePointer) {
        window.addEventListener('pointermove', onPointerMove, { passive: true });
      }

      const onResize = () => {
        if (!container || !renderer) return;
        const w = container.clientWidth || 380;
        const h = container.clientHeight || 380;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const ro = new ResizeObserver(onResize);
      ro.observe(container);

      const clock = new THREE.Clock();
      const renderLoop = () => {
        if (!isVisible || document.visibilityState === 'hidden') {
          rafId = 0;
          return;
        }
        const t = clock.getElapsedTime();
        const clarity = scoreRef.current / 100;

        if (!prefersReduced) {
          core.rotation.y = t * 0.24 + pointerX * 0.5;
          core.rotation.x = Math.sin(t * 0.35) * 0.16 + pointerY * 0.4;
          cage.rotation.y = -t * 0.15 + pointerX * 0.3;
          cage.rotation.z = t * 0.09;
          ring1.rotation.z = t * 0.25;
          ring2.rotation.z = -t * 0.18;
          points.rotation.y = t * 0.08;
        }

        const pulse = 1 + Math.sin(t * 2) * (0.018 * (1.2 - clarity * 0.6));
        core.scale.setScalar(pulse);
        coreMat.emissiveIntensity = 0.4 + clarity * 0.45;

        group.rotation.y += (pointerX * 0.5 - group.rotation.y) * 0.06;
        group.rotation.x += (pointerY * 0.4 - group.rotation.x) * 0.06;

        renderer?.render(scene, camera);
        rafId = requestAnimationFrame(renderLoop);
      };

      const startLoop = () => {
        if (!rafId && isVisible && document.visibilityState === 'visible') {
          clock.getDelta();
          rafId = requestAnimationFrame(renderLoop);
        }
      };

      const io = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) startLoop();
        },
        { threshold: 0.05 }
      );
      io.observe(container);

      const onVisibility = () => {
        if (document.visibilityState === 'visible') startLoop();
      };
      document.addEventListener('visibilitychange', onVisibility);

      startLoop();

      return () => {
        cancelAnimationFrame(rafId);
        io.disconnect();
        ro.disconnect();
        document.removeEventListener('visibilitychange', onVisibility);
        if (isFinePointer) {
          window.removeEventListener('pointermove', onPointerMove);
        }
        coreGeo.dispose();
        coreMat.dispose();
        cageGeo.dispose();
        cageMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        pGeo.dispose();
        pMat.dispose();
        renderer?.dispose();
      };
    } catch {
      setUseFallback(true);
      return;
    }
  }, [theme, useFallback]);

  if (useFallback) {
    return <CssHeroOrb />;
  }

  return <div ref={hostRef} className="hero-orb-3d" aria-hidden="true" />;
}
