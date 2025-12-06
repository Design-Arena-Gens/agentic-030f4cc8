'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import seedrandom from 'seedrandom';

type GenerationPhase = 'idle' | 'simulating' | 'recording' | 'completed' | 'error';

type Palette = {
  base: string;
  accent: string;
  highlight: string;
  shadow: string;
};

type SceneDescriptor = {
  label: string;
  gradient: [string, string];
  effects: ('sparks' | 'waves' | 'rays' | 'orbs')[];
  cameraScale: number;
  distortion: number;
};

type Particle = {
  x: number;
  y: number;
  z: number;
  size: number;
  velocity: { x: number; y: number };
  hueShift: number;
  wobble: number;
  trail: number;
};

type PromptInsights = {
  temperature: number;
  turbulence: number;
  density: number;
  palette: Palette;
  scenes: SceneDescriptor[];
  particleProfile: {
    count: number;
    stride: number;
    hasTrails: boolean;
  };
  caption: string;
};

const VIDEO_DURATION = 8_000;
const FPS = 24;
const CANVAS_WIDTH = 960;
const CANVAS_HEIGHT = 540;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function tokenizePrompt(prompt: string) {
  return prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function buildInsights(prompt: string): PromptInsights {
  const tokens = tokenizePrompt(prompt);
  const energyWords = ['fast', 'speed', 'rush', 'storm', 'cyclone', 'dance', 'warp', 'hyper', 'future'];
  const sereneWords = ['calm', 'serene', 'peace', 'ocean', 'dream', 'meditative', 'gentle', 'float', 'zen'];
  const futuristicWords = ['cyber', 'neon', 'future', 'quantum', 'hologram', 'synthwave', 'ai', 'robotic'];
  const organicWords = ['forest', 'nature', 'ocean', 'meadow', 'flowers', 'animals', 'volcano', 'desert'];
  const dramaticWords = ['storm', 'volcano', 'fire', 'impact', 'attack', 'battle', 'epic', 'cosmic'];

  const moodScore = tokens.reduce(
    (score, token) => {
      if (energyWords.includes(token)) return score + 0.2;
      if (sereneWords.includes(token)) return score - 0.2;
      if (dramaticWords.includes(token)) return score + 0.15;
      return score;
    },
    0
  );

  const baseTemperature = clamp(0.5 + moodScore, 0.2, 0.95);
  const turbulence = clamp(tokens.filter((token) => dramaticWords.includes(token)).length / 6, 0.1, 0.9);
  const density = clamp(tokens.filter((token) => organicWords.includes(token)).length / 8 + 0.3, 0.25, 0.85);

  const palette = (() => {
    if (tokens.some((token) => token === 'ocean' || token === 'sea' || token === 'water')) {
      return {
        base: '#051726',
        accent: '#1c9cb8',
        highlight: '#7ef2ff',
        shadow: '#021018'
      };
    }
    if (tokens.some((token) => token === 'forest' || token === 'jungle')) {
      return {
        base: '#07170b',
        accent: '#1f8a5c',
        highlight: '#7bf5b3',
        shadow: '#030e06'
      };
    }
    if (tokens.some((token) => futuristicWords.includes(token))) {
      return {
        base: '#070610',
        accent: '#6b3bff',
        highlight: '#08fdd8',
        shadow: '#020109'
      };
    }
    if (tokens.some((token) => token === 'desert' || token === 'sunset')) {
      return {
        base: '#1d0b05',
        accent: '#f97316',
        highlight: '#fee2b3',
        shadow: '#110602'
      };
    }
    return {
      base: '#05070f',
      accent: '#2563eb',
      highlight: '#e0f2fe',
      shadow: '#020510'
    };
  })();

  const defaultScenes: SceneDescriptor[] = [
    {
      label: 'Establishing',
      gradient: [palette.shadow, palette.base],
      effects: ['waves', 'rays'],
      cameraScale: 1,
      distortion: 0.2
    },
    {
      label: 'Momentum',
      gradient: [palette.base, palette.accent],
      effects: ['sparks', 'orbs'],
      cameraScale: 0.95,
      distortion: 0.35
    },
    {
      label: 'Climax',
      gradient: [palette.accent, palette.highlight],
      effects: ['sparks', 'rays'],
      cameraScale: 0.9,
      distortion: 0.55
    }
  ];

  const particleProfile = {
    count: Math.round(lerp(900, 2400, density)),
    stride: Math.max(3, Math.round(8 - baseTemperature * 5)),
    hasTrails: turbulence > 0.38
  };

  const title = prompt.trim().length > 0 ? prompt.trim() : 'Dreamlike frontier city with luminous nebula sky';

  return {
    temperature: baseTemperature,
    turbulence,
    density,
    palette,
    scenes: defaultScenes,
    particleProfile,
    caption: title
  };
}

function mutatePalette(palette: Palette, rng: seedrandom.PRNG, amount: number): Palette {
  const wobble = (hex: string, amplitude: number) => {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = clamp(((num >> 16) & 0xff) + amplitude * (rng() - 0.5) * 255, 0, 255);
    const g = clamp(((num >> 8) & 0xff) + amplitude * (rng() - 0.5) * 255, 0, 255);
    const b = clamp((num & 0xff) + amplitude * (rng() - 0.5) * 255, 0, 255);
    return `rgb(${r.toFixed(0)}, ${g.toFixed(0)}, ${b.toFixed(0)})`;
  };

  return {
    base: wobble(palette.base, amount),
    accent: wobble(palette.accent, amount * 1.4),
    highlight: wobble(palette.highlight, amount * 1.6),
    shadow: wobble(palette.shadow, amount * 0.8)
  };
}

function buildParticles(rng: seedrandom.PRNG, insights: PromptInsights): Particle[] {
  const particles: Particle[] = [];
  for (let i = 0; i < insights.particleProfile.count; i += 1) {
    particles.push({
      x: rng() * CANVAS_WIDTH,
      y: rng() * CANVAS_HEIGHT,
      z: Math.pow(rng(), 2),
      size: lerp(1.2, 4.8, Math.pow(rng(), 1.6)),
      velocity: {
        x: lerp(-0.6, 0.85, rng()),
        y: lerp(-0.35, 0.65, rng())
      },
      hueShift: rng(),
      wobble: lerp(0.5, 2.4, rng()),
      trail: insights.particleProfile.hasTrails ? rng() : 0
    });
  }
  return particles;
}

const asciiGradient = [' ', '.', ':', '-', '=', '+', '*', '#', '%', '@'];

function paintAsciiGlimmer(ctx: CanvasRenderingContext2D, progress: number, palette: Palette) {
  const overlay = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  overlay.addColorStop(0, `${palette.highlight}05`);
  overlay.addColorStop(1, `${palette.accent}05`);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.restore();

  const charCountX = 80;
  const charCountY = 45;
  const cellWidth = CANVAS_WIDTH / charCountX;
  const cellHeight = CANVAS_HEIGHT / charCountY;

  ctx.save();
  ctx.font = `${cellHeight * 0.8}px var(--font-geist-mono), monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.globalAlpha = 0.28;

  for (let y = 0; y < charCountY; y += 1) {
    for (let x = 0; x < charCountX; x += 1) {
      const strength = (Math.sin((x + progress * 40) * 0.2) + Math.cos((y - progress * 30) * 0.15)) * 0.25 + 0.5;
      const index = clamp(Math.round(strength * (asciiGradient.length - 1)), 0, asciiGradient.length - 1);
      const char = asciiGradient[index];
      const hue = 200 + Math.sin(progress * 2 + x * 0.1) * 40;
      ctx.fillStyle = `hsla(${hue}, 80%, ${50 + Math.sin(progress * 4 + y * 0.15) * 10}%, ${0.25 + strength * 0.45})`;
      ctx.fillText(char, x * cellWidth + cellWidth / 2, y * cellHeight + cellHeight / 2);
    }
  }

  ctx.restore();
}

function renderFrame(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  insights: PromptInsights,
  rng: seedrandom.PRNG,
  elapsed: number
) {
  const progress = clamp(elapsed / VIDEO_DURATION, 0, 1);
  const sceneIndex = clamp(Math.floor(progress * insights.scenes.length), 0, insights.scenes.length - 1);
  const scene = insights.scenes[sceneIndex];

  const mutated = mutatePalette(insights.palette, rng, 0.11);
  const gradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  gradient.addColorStop(0, scene.gradient[0]);
  gradient.addColorStop(1, scene.gradient[1]);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const driftX = Math.sin(progress * Math.PI * 2) * 120 * scene.distortion;
  const driftY = Math.cos(progress * Math.PI * 1.6) * 80 * scene.distortion;

  ctx.save();
  ctx.translate(driftX, driftY);
  ctx.scale(scene.cameraScale, scene.cameraScale);

  particles.forEach((particle, index) => {
    const depth = 1 - particle.z * 0.7;
    const x = (particle.x + elapsed * particle.velocity.x * 0.12) % CANVAS_WIDTH;
    const y =
      (particle.y +
        elapsed * particle.velocity.y * 0.12 +
        Math.sin(elapsed * 0.002 + particle.wobble * 2 + index * 0.01) * 12) %
      CANVAS_HEIGHT;
    const trailLength = insights.particleProfile.hasTrails ? lerp(0, 60, particle.trail) : 0;

    const hue = (230 + particle.hueShift * 120 + progress * 60) % 360;
    const saturation = lerp(45, 90, insights.temperature);
    const lightness = lerp(35, 70, 1 - particle.z);

    ctx.beginPath();
    const gradientGlow = ctx.createRadialGradient(
      x,
      y,
      particle.size * depth * 0.1,
      x,
      y,
      particle.size * depth * 2.5
    );
    gradientGlow.addColorStop(0, `hsla(${hue}, ${saturation}%, ${lightness + 20}%, 0.85)`);
    gradientGlow.addColorStop(1, `hsla(${hue}, ${saturation}%, ${lightness - 15}%, 0)`);
    ctx.fillStyle = gradientGlow;
    ctx.fillRect(x - 40, y - 40, 80, 80);

    if (trailLength > 0.01) {
      ctx.beginPath();
      ctx.strokeStyle = `hsla(${(hue + 30) % 360}, ${saturation + 10}%, ${lightness + 5}%, 0.35)`;
      ctx.lineWidth = particle.size * 0.35;
      ctx.moveTo(x, y);
      ctx.lineTo(x - particle.velocity.x * trailLength, y - particle.velocity.y * trailLength);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.fillStyle = `hsla(${hue}, ${saturation + 5}%, ${lightness + 10}%, 0.8)`;
    ctx.arc(x, y, particle.size * depth, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();

  if (scene.effects.includes('waves')) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = `${mutated.accent}55`;
    ctx.lineWidth = 2.2;

    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath();
      const phase = progress * Math.PI * 2 + i * 0.6;
      for (let x = 0; x <= CANVAS_WIDTH; x += 12) {
        const y =
          CANVAS_HEIGHT * 0.65 +
          Math.sin((x / CANVAS_WIDTH) * Math.PI * 4 + phase) * 18 * (1 + i * 0.2) -
          i * 14;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  if (scene.effects.includes('rays')) {
    ctx.save();
    ctx.globalCompositeOperation = 'color-dodge';
    const rayCount = 14;
    for (let i = 0; i < rayCount; i += 1) {
      const angle = ((i / rayCount) * Math.PI * 2 + progress * 2) % (Math.PI * 2);
      const rayGradient = ctx.createLinearGradient(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, CANVAS_WIDTH, CANVAS_HEIGHT);
      rayGradient.addColorStop(0, `hsla(${210 + i * 8}, 80%, 70%, 0.08)`);
      rayGradient.addColorStop(1, `hsla(${210 + i * 8}, 75%, 55%, 0)`);
      ctx.strokeStyle = rayGradient;
      ctx.beginPath();
      ctx.moveTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
      ctx.lineTo(
        CANVAS_WIDTH / 2 + Math.cos(angle) * CANVAS_WIDTH,
        CANVAS_HEIGHT / 2 + Math.sin(angle) * CANVAS_HEIGHT
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  paintAsciiGlimmer(ctx, progress, insights.palette);

  ctx.save();
  ctx.font = '16px var(--font-geist-mono), monospace';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillText(`SORA-2 Prototype • ${insights.caption}`, 22, CANVAS_HEIGHT - 26);
  ctx.fillText(`temperature ${insights.temperature.toFixed(2)}`, CANVAS_WIDTH - 210, CANVAS_HEIGHT - 26);
  ctx.restore();
}

export function VideoGenerator() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [prompt, setPrompt] = useState('futuristic neon city skyline under aurora with flying vehicles');
  const [phase, setPhase] = useState<GenerationPhase>('idle');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<SceneDescriptor[]>([]);

  const insights = useMemo(() => buildInsights(prompt), [prompt]);

  useEffect(() => {
    setTimeline(insights.scenes);
  }, [insights]);

  const handleGenerate = useCallback(() => {
    if (phase === 'recording' || phase === 'simulating') {
      return;
    }

    setError(null);
    setPhase('simulating');
    setVideoUrl(null);
    setElapsedMs(0);

    const canvas = canvasRef.current;
    if (!canvas) {
      setError('Canvas unavailable.');
      setPhase('error');
      return;
    }

    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      setError('Unable to acquire rendering context.');
      setPhase('error');
      return;
    }

    const rng = seedrandom(prompt || 'sora2-prototype');
    const particles = buildParticles(rng, insights);
    const stream = canvas.captureStream(FPS);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm;codecs=vp8';
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
    recorderRef.current = recorder;

    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
      setPhase('completed');
      setElapsedMs(VIDEO_DURATION);
    };

    recorder.onerror = (event) => {
      setError(event.error?.message ?? 'MediaRecorder error');
      setPhase('error');
    };

    let animationFrame = 0;
    const start = performance.now();

    const render = (time: number) => {
      const elapsed = time - start;
      setElapsedMs(elapsed);
      renderFrame(context, particles, insights, rng, elapsed);
      if (elapsed < VIDEO_DURATION) {
        animationFrame = requestAnimationFrame(render);
      } else {
        recorder.stop();
        cancelAnimationFrame(animationFrame);
        setPhase('recording');
      }
    };

    recorder.start();
    setPhase('recording');
    animationFrame = requestAnimationFrame(render);
  }, [insights, phase, prompt]);

  const formattedProgress = useMemo(() => clamp(elapsedMs / VIDEO_DURATION, 0, 1), [elapsedMs]);

  return (
    <div className="space-y-6">
      <div className="glass gradient-border rounded-3xl p-8">
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="flex-1 space-y-4">
            <div>
              <label htmlFor="prompt" className="block text-sm uppercase tracking-[0.2em] text-white/60">
                Narrative prompt
              </label>
              <textarea
                id="prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                className="mt-2 w-full resize-none rounded-2xl border border-white/10 bg-white/5 p-4 text-base text-white shadow-inner outline-none transition focus:border-neon-cyan/60 focus:bg-white/10"
                rows={3}
                spellCheck={false}
              />
            </div>
            <div className="flex flex-wrap gap-3">
              {[
                'luminous coral reef teeming with bioluminescent life and flowing currents',
                'post-apocalyptic desert with singing dunes and levitating monoliths',
                'forest spirits weaving aurora ribbons between ancient trees at twilight'
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setPrompt(suggestion)}
                  className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 transition hover:border-neon-pink/70 hover:text-white"
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={phase === 'recording'}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-neon-cyan to-neon-pink px-6 py-3 text-sm font-semibold uppercase tracking-[0.32em] text-midnight transition disabled:cursor-not-allowed disabled:opacity-60"
            >
              {phase === 'recording' ? 'Synthesizing...' : 'Generate Sequence'}
              <span className="inline-flex h-2 w-2 animate-ping rounded-full bg-midnight/60" />
            </button>
          </div>
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-xs uppercase tracking-[0.4em] text-white/60">Latent control</h2>
            <div className="space-y-3 text-sm text-white/70">
              <div className="flex items-center justify-between">
                <span>Temperature</span>
                <span className="font-mono text-white">{insights.temperature.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Turbulence</span>
                <span className="font-mono text-white">{insights.turbulence.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Particle density</span>
                <span className="font-mono text-white">{insights.density.toFixed(2)}</span>
              </div>
            </div>
            <div>
              <h3 className="text-xs uppercase tracking-[0.3em] text-white/50">Scene stack</h3>
              <ul className="mt-2 space-y-2 text-sm text-white/70">
                {timeline.map((scene, index) => (
                  <li key={scene.label} className="flex items-center justify-between">
                    <span>
                      {index + 1}. {scene.label}
                    </span>
                    <span className="text-xs uppercase tracking-[0.2em] text-white/40">
                      {scene.effects.join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative mt-4 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-neon-cyan to-neon-pink"
                style={{ width: `${formattedProgress * 100}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="glass gradient-border flex flex-col gap-4 rounded-3xl p-8 lg:flex-row">
        <div className="relative aspect-video w-full rounded-3xl border border-white/10 bg-black/70">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="h-full w-full rounded-3xl"
          />
          {phase === 'recording' && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold uppercase tracking-[0.5em] text-white">
              Synthesizing
            </div>
          )}
        </div>
        <div className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h3 className="text-xs uppercase tracking-[0.3em] text-white/60">Output channel</h3>
          {videoUrl ? (
            <>
              <video controls src={videoUrl} className="w-full rounded-2xl border border-white/10" />
              <a
                href={videoUrl}
                download="sora2-prototype.webm"
                className="inline-flex items-center justify-center rounded-full border border-neon-cyan/40 px-4 py-2 text-sm uppercase tracking-[0.28em] text-neon-cyan transition hover:border-neon-cyan/80 hover:text-neon-pink"
              >
                Download clip
              </a>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-white/10 text-center text-sm text-white/40">
              {phase === 'error' ? error : 'Generated video will appear here'}
            </div>
          )}
          <div className="space-y-2 text-xs text-white/50">
            <p>Prototype SORA-2 pipeline running procedural latent simulations in-browser.</p>
            <p>Recorded sequence length: {(elapsedMs / 1000).toFixed(1)}s @ {FPS}fps.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
