import { VideoGenerator } from '@/components/VideoGenerator';

export default function Page() {
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-6 py-10 sm:py-16 lg:py-20">
      <header className="glass gradient-border rounded-3xl border border-white/10 bg-white/5 p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.4em] text-white/60">SORA-2 research</p>
            <h1 className="mt-3 text-4xl font-semibold text-white sm:text-5xl">
              Agentic Text-to-Video Latent Simulator
            </h1>
            <p className="mt-4 max-w-2xl text-base text-white/70">
              Explore a frontier-scale video diffusion prototype running entirely in your browser. Describe a world,
              synthesize cinematic motion, and export a shimmering sequence — no cloud inference required.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-xs uppercase tracking-[0.38em] text-white/60">
            v0.2 · 24fps · procedural latent field
          </div>
        </div>
      </header>

      <VideoGenerator />
    </main>
  );
}
