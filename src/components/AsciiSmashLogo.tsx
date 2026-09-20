"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { cn } from "@/lib/utils";

/**
 * Hit-a-Smash logo: a 3D badminton player — mid-air smash pose — rendered as
 * a point cloud of ASCII glyph planes, with the camera orbiting the figure.
 *
 * A static <pre> drawing is mounted underneath the canvas as the fallback for
 * SSR, no-JS, and machines without WebGL; the effect hides it once the scene
 * renders (and restores it if WebGL setup fails). With
 * `prefers-reduced-motion`, the scene renders a single still frame.
 */

type P3 = { x: number; y: number; z: number };

const ACCENT = "#5b7fff";
const FOREGROUND = "#f2f4f8";
const MUTED = "#8a93a3";
const RED = "#ff4d4d";
const GOLD = "#f2b705";

/** Deterministic RNG so the glyph cloud is identical on every mount. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleCapsule(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
  density: number,
  rng: () => number,
): P3[] {
  const axis = { x: bx - ax, y: by - ay, z: 0 };
  const length = Math.hypot(axis.x, axis.y, axis.z);
  const points: P3[] = [];

  if (length < 0.05) {
    // Sphere (head, hips): sample the full surface.
    const count = Math.max(14, Math.round(4 * Math.PI * r * r * density));
    for (let i = 0; i < count; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const rr = r * (0.82 + 0.18 * rng());
      points.push({
        x: ax + rr * Math.sin(phi) * Math.cos(theta),
        y: ay + rr * Math.sin(phi) * Math.sin(theta),
        z: rr * Math.cos(phi) * 0.85,
      });
    }
    return points;
  }

  // Orthonormal basis perpendicular to the axis.
  const dir = { x: axis.x / length, y: axis.y / length, z: 0 };
  const u = { x: -dir.y, y: dir.x, z: 0 };
  const v = { x: 0, y: 0, z: 1 };
  const count = Math.max(8, Math.round(2 * Math.PI * r * length * density));
  for (let i = 0; i < count; i++) {
    const t = rng();
    const theta = rng() * Math.PI * 2;
    const rr = r * (0.82 + 0.18 * rng());
    const cu = Math.cos(theta) * rr;
    const cv = Math.sin(theta) * rr;
    points.push({
      x: ax + axis.x * t + u.x * cu + v.x * cv,
      y: ay + axis.y * t + u.y * cu + v.y * cv,
      z: cv,
    });
  }
  return points;
}

type GlyphPoint = { p: P3; glyph: string; color: string };

function buildFigure(): { points: GlyphPoint[]; shuttle: GlyphPoint[] } {
  const rng = mulberry32(1337);
  const points: GlyphPoint[] = [];
  const shuttle: GlyphPoint[] = [];

  const push = (pts: P3[], glyphs: string, color: string) => {
    for (const p of pts) {
      points.push({
        p,
        glyph: glyphs[Math.floor(rng() * glyphs.length)] ?? "#",
        color,
      });
    }
  };

  // Head + hair spikes.
  push(sampleCapsule(-0.35, 3.35, -0.35, 3.35, 0.5, 6, rng), "@#%", FOREGROUND);
  for (let i = 0; i < 7; i++) {
    points.push({
      p: { x: -0.75 + i * 0.14, y: 3.78 + rng() * 0.12, z: (rng() - 0.5) * 0.3 },
      glyph: "^",
      color: FOREGROUND,
    });
  }

  // Torso (jersey) leaning back into the smash.
  push(sampleCapsule(0.55, 1.15, -0.2, 2.6, 0.68, 5.5, rng), "%#*", ACCENT);

  // Shorts / hips.
  push(sampleCapsule(0.62, 0.95, 0.62, 0.95, 0.6, 5, rng), "#%=", MUTED);

  // Racket arm (up and across to the left).
  push(sampleCapsule(-0.55, 2.5, -1.5, 3.1, 0.24, 14, rng), "#=+", ACCENT);
  push(sampleCapsule(-1.5, 3.1, -2.25, 3.75, 0.22, 14, rng), "#=+", ACCENT);
  // Racket: handle + oval frame + a few string points (white).
  push(sampleCapsule(-2.25, 3.75, -2.9, 4.35, 0.1, 16, rng), "|/-", FOREGROUND);
  const rc = { x: -3.45, y: 4.95 };
  const rx = 0.62; // along handle direction
  const ry = 0.82; // across
  const dx = -Math.SQRT1_2;
  const dy = Math.SQRT1_2;
  for (let i = 0; i < 30; i++) {
    const phi = (i / 30) * Math.PI * 2;
    points.push({
      p: {
        x: rc.x + dx * rx * Math.cos(phi) - dy * ry * Math.sin(phi),
        y: rc.y + dy * rx * Math.cos(phi) + dx * ry * Math.sin(phi),
        z: (rng() - 0.5) * 0.2,
      },
      glyph: "0",
      color: FOREGROUND,
    });
  }
  for (const k of [-0.3, 0, 0.3]) {
    points.push({
      p: { x: rc.x + dx * rx * k, y: rc.y + dy * rx * k, z: 0 },
      glyph: "+",
      color: MUTED,
    });
  }

  // Off arm reaching down-left for balance.
  push(sampleCapsule(-0.05, 2.4, -0.85, 1.7, 0.22, 14, rng), "#=+", ACCENT);
  push(sampleCapsule(-0.85, 1.7, -1.55, 1.0, 0.2, 14, rng), "#=+", ACCENT);
  points.push({ p: { x: -1.75, y: 0.82, z: 0.1 }, glyph: "*", color: ACCENT });

  // Extended right leg down-left + red shoe.
  push(sampleCapsule(0.45, 0.75, -0.15, -0.5, 0.3, 12, rng), "#=+", ACCENT);
  push(sampleCapsule(-0.15, -0.5, -0.65, -1.55, 0.24, 12, rng), "#=+", ACCENT);
  push(sampleCapsule(-0.72, -1.68, -1.15, -1.9, 0.22, 18, rng), "O@o", RED);

  // Bent left leg kicking back + red shoe.
  push(sampleCapsule(0.85, 0.7, 1.6, -0.1, 0.3, 12, rng), "#=+", ACCENT);
  push(sampleCapsule(1.6, -0.1, 1.2, -1.0, 0.24, 12, rng), "#=+", ACCENT);
  push(sampleCapsule(1.15, -1.12, 0.8, -1.38, 0.22, 18, rng), "O@o", RED);

  // Shuttlecock, top right, with a small motion trail (own group: floats).
  const sc = { x: 3.0, y: 4.6 };
  shuttle.push({ p: { x: sc.x, y: sc.y, z: 0 }, glyph: "0", color: GOLD });
  for (let i = 1; i <= 4; i++) {
    shuttle.push({
      p: { x: sc.x + i * 0.16, y: sc.y - i * 0.13, z: (rng() - 0.5) * 0.1 },
      glyph: "*",
      color: i <= 2 ? GOLD : FOREGROUND,
    });
  }
  shuttle.push({
    p: { x: sc.x - 0.55, y: sc.y + 0.5, z: 0 },
    glyph: "'",
    color: MUTED,
  });
  shuttle.push({
    p: { x: sc.x - 1.0, y: sc.y + 0.95, z: 0 },
    glyph: "'",
    color: MUTED,
  });

  return { points, shuttle };
}

export default function AsciiSmashLogo({
  className,
  label = "Hit-a-Smash ASCII player logo",
}: {
  className?: string;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const pre = preRef.current;
    if (!canvas || !pre) return;

    // Optimistically take over from the static drawing.
    pre.style.display = "none";

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      // No WebGL (SSR hydration in jsdom, old browsers): keep the <pre>.
      pre.style.display = "";
      canvas.style.display = "none";
      return;
    }
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const group = new THREE.Group();
    const shuttleGroup = new THREE.Group();
    scene.add(group, shuttleGroup);

    // Shared glyph textures/materials, keyed by glyph+color.
    const textures = new Map<string, THREE.CanvasTexture>();
    const materials = new Map<string, THREE.MeshBasicMaterial>();
    const geometry = new THREE.PlaneGeometry(0.34, 0.34);

    const glyphTexture = (glyph: string) => {
      const cached = textures.get(glyph);
      if (cached) return cached;
      const size = 64;
      const cnv = document.createElement("canvas");
      cnv.width = size;
      cnv.height = size;
      const ctx = cnv.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = "#ffffff";
        ctx.font = 'bold 44px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(glyph, size / 2, size / 2 + 2);
      }
      const texture = new THREE.CanvasTexture(cnv);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      textures.set(glyph, texture);
      return texture;
    };

    const material = (glyph: string, color: string) => {
      const key = `${glyph}|${color}`;
      const cached = materials.get(key);
      if (cached) return cached;
      const mat = new THREE.MeshBasicMaterial({
        map: glyphTexture(glyph),
        color: new THREE.Color(color),
        transparent: true,
        depthWrite: false,
      });
      materials.set(key, mat);
      return mat;
    };

    const place = (parent: THREE.Group, pts: GlyphPoint[]) => {
      for (const { p, glyph, color } of pts) {
        const mesh = new THREE.Mesh(geometry, material(glyph, color));
        mesh.position.set(p.x, p.y, p.z);
        parent.add(mesh);
      }
    };

    const { points, shuttle } = buildFigure();

    // Recenter the figure on its bounding box so orbiting stays balanced.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const { p } of [...points, ...shuttle]) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (const { p } of points) {
      p.x -= cx;
      p.y -= cy;
    }
    for (const { p } of shuttle) {
      p.x -= cx;
      p.y -= cy;
    }

    place(group, points);
    place(shuttleGroup, shuttle);

    const width = maxX - minX + 1.2;
    const height = maxY - minY + 1.2;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const RADIUS = 16;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = parent.clientWidth || 256;
      const h = parent.clientHeight || 320;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      const aspect = w / h;
      let frustumH = height;
      let frustumW = height * aspect;
      if (frustumW < width) {
        frustumW = width;
        frustumH = width / aspect;
      }
      camera.left = -frustumW / 2;
      camera.right = frustumW / 2;
      camera.top = frustumH / 2;
      camera.bottom = -frustumH / 2;
      camera.updateProjectionMatrix();
    };
    resize();

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const renderFrame = (t: number) => {
      const angle = 0.5 * Math.sin(t * 0.45);
      camera.position.set(
        Math.sin(angle) * RADIUS,
        RADIUS * 0.08 * Math.sin(t * 0.3),
        Math.cos(angle) * RADIUS,
      );
      camera.lookAt(0, 0, 0);
      group.position.y = Math.sin(t * 0.9) * 0.07;
      shuttleGroup.position.y = 0.12 + Math.sin(t * 1.4) * 0.12;
      shuttleGroup.rotation.z = Math.sin(t * 0.7) * 0.08;
      renderer.render(scene, camera);
    };

    let frameId = 0;
    if (reducedMotion) {
      renderFrame(0);
    } else {
      const start = performance.now();
      const loop = (now: number) => {
        renderFrame((now - start) / 1000);
        frameId = window.requestAnimationFrame(loop);
      };
      frameId = window.requestAnimationFrame(loop);
    }

    const observer = new ResizeObserver(() => {
      resize();
      if (reducedMotion) renderFrame(0);
    });
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
      for (const t of textures.values()) t.dispose();
      for (const m of materials.values()) m.dispose();
      geometry.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      className={cn("relative aspect-[4/5] w-52 select-none sm:w-60", className)}
      role="img"
      aria-label={label}
    >
      <pre
        ref={preRef}
        aria-hidden="true"
        className="flex h-full w-full items-center justify-center overflow-hidden font-mono text-[0.5rem] leading-[1.05] text-primary"
      >
        {ASCII_FALLBACK}
      </pre>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
      />
    </div>
  );
}

const ASCII_FALLBACK = String.raw`
       0
     0   0        '
   0       0    '
     0   0    * 0 *
   %%%%  ^^^
  %%%%%%@   %
  %%%%%%%%%%%
   %%#%%%#%%
    #%%#%%#    *
  =#%====%#= O
  =#=      #=O
  #=        O
 =+          O
 + =
`;
