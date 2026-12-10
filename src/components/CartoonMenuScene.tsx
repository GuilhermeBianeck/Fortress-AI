import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { getAudioEngine } from '@audio/index';
import { CHRISTMAS_KINGS_ART } from '@sprites/aaaArt';
import { cartoon } from '../sprites/cartoon';
import { resolveCourtyardTheme, type CourtyardThemeMeta } from '../sprites/courtyardThemes';
import { kingReactions, type KingSide } from '../sprites/kingReactions';
import { royalMenu } from '../sprites/royalMenu';

interface SkyParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'mote' | 'spark' | 'star' | 'snow';
}

interface ArcingShot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  fromLeft: boolean;
}

interface BurstRequest {
  xRatio: number;
  yRatio: number;
  color: string;
}

/**
 * Lightweight 60 FPS Canvas 2D Hero Atmosphere Engine for the Landing Page.
 * Renders rotating volumetric sunbeams, rising glowing torch embers, periodic arcing
 * cannonball volleys across the sky, and celebratory golden star bursts when Kings cheer!
 */
const MenuFxCanvas = ({
  theme,
  burstQueueRef,
}: {
  theme: CourtyardThemeMeta;
  burstQueueRef: React.MutableRefObject<BurstRequest[]>;
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 1;
    let height = 1;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const isChristmasSnow = Boolean(theme.isFestiveSnow);
    const particles: SkyParticle[] = [];
    const spawnAmbientMote = (scatterY: boolean) => {
      if (isChristmasSnow && Math.random() < 0.72) {
        // Gentle drifting winter snowflake falling from starry aurora sky
        particles.push({
          x: Math.random() * width,
          y: scatterY ? Math.random() * height : -10 - Math.random() * 24,
          vx: (Math.random() - 0.35) * 20,
          vy: 26 + Math.random() * 38,
          size: 2.0 + Math.random() * 3.4,
          alpha: 0.55 + Math.random() * 0.42,
          life: 0,
          maxLife: 5.5 + Math.random() * 5.0,
          color: Math.random() > 0.25 ? '#ffffff' : '#bae6fd',
          kind: 'snow',
        });
        return;
      }
      const roll = Math.random();
      const festiveColor =
        roll < 0.42 ? '#fde047' : roll < 0.7 ? '#ff6b6b' : roll < 0.9 ? '#4ade80' : '#ffffff';
      const isWarm = roll > 0.35;
      particles.push({
        x: Math.random() * width,
        y: scatterY ? Math.random() * height : height * (0.42 + Math.random() * 0.58),
        vx: (Math.random() - 0.5) * 18,
        vy: -(14 + Math.random() * 28),
        size: 1.8 + Math.random() * 3.1,
        alpha: 0.45 + Math.random() * 0.5,
        life: 0,
        maxLife: 3.2 + Math.random() * 4.2,
        color: isChristmasSnow ? festiveColor : isWarm ? theme.particlePrimary : theme.particleSecondary,
        kind: 'mote',
      });
    };

    const moteCount = isChristmasSnow
      ? Math.min(72, Math.max(42, Math.round(width / 17)))
      : Math.min(44, Math.max(24, Math.round(width / 26)));
    for (let i = 0; i < moteCount; i++) {
      spawnAmbientMote(true);
    }

    const spawnStarBurst = (bx: number, by: number, accent: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 55 + Math.random() * 145;
        const color = isChristmasSnow
          ? i % 4 === 0
            ? '#ffffff'
            : i % 4 === 1
              ? '#fde047'
              : i % 4 === 2
                ? '#ef4444'
                : '#34d399'
          : i % 3 === 0
            ? '#ffffff'
            : i % 2 === 0
              ? '#ffe57f'
              : accent;
        particles.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 45,
          size: 2.5 + Math.random() * 3.5,
          alpha: 1,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.45,
          color,
          kind: i % 2 === 0 ? 'star' : 'spark',
        });
      }
    };

    const shot: ArcingShot = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      maxAge: 2.2,
      fromLeft: true,
    };
    let nextShotCountdown = 1.3;
    let timeSec = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const launchSkyShot = () => {
      const fromLeft = Math.random() > 0.5;
      const startX = fromLeft ? width * 0.04 : width * 0.96;
      const startY = height * (0.28 + Math.random() * 0.14);
      const flightSec = 1.65 + Math.random() * 0.55;
      const targetX = fromLeft ? width * (0.76 + Math.random() * 0.16) : width * (0.08 + Math.random() * 0.16);
      const targetY = height * (0.14 + Math.random() * 0.14);
      const gravity = 210;
      shot.active = true;
      shot.fromLeft = fromLeft;
      shot.x = startX;
      shot.y = startY;
      shot.vx = (targetX - startX) / flightSec;
      shot.vy = (targetY - startY - 0.5 * gravity * flightSec * flightSec) / flightSec;
      shot.age = 0;
      shot.maxAge = flightSec;
    };

    const drawStar = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.42;
        const a = (i * Math.PI) / 4;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      timeSec += dt;

      ctx.clearRect(0, 0, width, height);

      // 1. Subtle rotating golden sunbeams / aurora rays originating from upper castle sky
      const rayOriginX = width * 0.5;
      const rayOriginY = height * 0.18;
      const rayLen = Math.max(width, height) * 0.95;
      ctx.save();
      ctx.translate(rayOriginX, rayOriginY);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const baseA = (i / 7) * Math.PI * 2 + timeSec * 0.06;
        const pulse = 0.55 + Math.sin(timeSec * 1.1 + i * 1.4) * 0.35;
        ctx.save();
        ctx.rotate(baseA);
        const grad = ctx.createLinearGradient(0, 0, rayLen, 0);
        grad.addColorStop(0, theme.rayTint);
        grad.addColorStop(0.55, 'rgba(255, 224, 140, 0.03)');
        grad.addColorStop(1, 'rgba(255, 224, 140, 0)');
        ctx.globalAlpha = pulse * 0.65;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(rayLen, -rayLen * 0.09);
        ctx.lineTo(rayLen, rayLen * 0.09);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // Drain queued celebratory star bursts (e.g., when player taps a Living King!)
      if (burstQueueRef.current.length > 0) {
        for (const req of burstQueueRef.current) {
          spawnStarBurst(req.xRatio * width, req.yRatio * height, req.color, 22);
        }
        burstQueueRef.current.length = 0;
      }

      // 2. Periodic animated fiery cannonball volley arcing across the upper sky
      if (!prefersReduced) {
        if (!shot.active) {
          nextShotCountdown -= dt;
          if (nextShotCountdown <= 0) {
            launchSkyShot();
            nextShotCountdown = 2.8 + Math.random() * 2.2;
          }
        } else {
          shot.age += dt;
          shot.vy += 210 * dt;
          shot.x += shot.vx * dt;
          shot.y += shot.vy * dt;

          // Emit sizzling golden trail embers behind flying sky cannonball
          for (let k = 0; k < 2; k++) {
            particles.push({
              x: shot.x + (Math.random() - 0.5) * 4,
              y: shot.y + (Math.random() - 0.5) * 4,
              vx: -shot.vx * 0.08 + (Math.random() - 0.5) * 24,
              vy: -shot.vy * 0.08 + (Math.random() - 0.5) * 24,
              size: 2.2 + Math.random() * 3.2,
              alpha: 0.92,
              life: 0,
              maxLife: 0.35 + Math.random() * 0.25,
              color: k === 0 ? '#fff4b8' : theme.particleSecondary,
              kind: 'spark',
            });
          }

          // Render glowing comet cannonball head
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const glow = ctx.createRadialGradient(shot.x, shot.y, 1, shot.x, shot.y, 18);
          glow.addColorStop(0, 'rgba(255, 252, 220, 0.98)');
          glow.addColorStop(0.45, 'rgba(255, 168, 56, 0.72)');
          glow.addColorStop(1, 'rgba(255, 100, 24, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(shot.x, shot.y, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          if (shot.age >= shot.maxAge) {
            shot.active = false;
            spawnStarBurst(shot.x, shot.y, theme.accentGlow, 14);
          }
        }
      }

      // 3. Update & render drifting embers, falling snowflakes, sparks, and celebration stars
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life += dt;
        if (p.life >= p.maxLife || (p.kind === 'snow' && p.y > height + 16)) {
          particles.splice(i, 1);
          if (p.kind === 'mote' || p.kind === 'snow') spawnAmbientMote(false);
          continue;
        }
        if (p.kind === 'snow') {
          p.x += (p.vx + Math.sin(timeSec * 1.45 + i * 0.9) * 18) * dt;
          p.y += p.vy * dt;
          if (p.x < -12) p.x = width + 10;
          if (p.x > width + 12) p.x = -10;
        } else if (p.kind === 'mote') {
          p.x += (p.vx + Math.sin(timeSec * 1.8 + i) * 14) * dt;
          p.y += p.vy * dt;
        } else {
          p.vy += 170 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.97;
        }

        const t = p.life / p.maxLife;
        const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * fade));
        ctx.fillStyle = p.color;

        if (p.kind === 'star') {
          drawStar(p.x, p.y, p.size * (1.15 - t * 0.4));
        } else if (p.kind === 'snow') {
          // Soft glowing winter snowflake crystal
          const r = Math.max(1.2, p.size);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          if (r >= 2.8) {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(p.x - r * 1.35, p.y);
            ctx.lineTo(p.x + r * 1.35, p.y);
            ctx.moveTo(p.x, p.y - r * 1.35);
            ctx.lineTo(p.x, p.y + r * 1.35);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, p.size * (1 - t * 0.35)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Keep mote/snowflake density steady
      let motes = 0;
      for (let i = 0; i < particles.length; i++) {
        if (particles[i]!.kind === 'mote' || particles[i]!.kind === 'snow') motes++;
      }
      if (motes < moteCount) spawnAmbientMote(false);

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme, burstQueueRef]);

  return <canvas ref={canvasRef} className="royal-menu-fx-canvas" aria-hidden="true" />;
};

export const RoyalMenuStage = ({
  children,
  courtyardThemeId,
  christmasThemeEnabled = false,
}: {
  children: ReactNode;
  variant?: 'home' | 'room' | 'queue';
  courtyardThemeId?: string;
  christmasThemeEnabled?: boolean;
}) => {
  const effectiveCourtyardId = christmasThemeEnabled
    ? 'scene_christmas_wonderland'
    : courtyardThemeId;
  const courtyardTheme = resolveCourtyardTheme(effectiveCourtyardId);
  const isChristmasMode =
    christmasThemeEnabled || courtyardTheme.id === 'scene_christmas_wonderland';
  const [cheerSide, setCheerSide] = useState<KingSide | null>(null);
  const cheerTimerRef = useRef<number | null>(null);
  const burstQueueRef = useRef<BurstRequest[]>([]);

  useEffect(() => {
    return () => {
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
    };
  }, []);

  const triggerKingCheer = useCallback(
    (side: KingSide, isPortraitStage: boolean) => {
      setCheerSide(side);
      burstQueueRef.current.push({
        xRatio: side === 'left' ? (isPortraitStage ? 0.25 : 0.14) : isPortraitStage ? 0.75 : 0.86,
        yRatio: isPortraitStage ? 0.31 : 0.72,
        color: isChristmasMode
          ? side === 'left'
            ? '#ef4444'
            : '#38bdf8'
          : side === 'left'
            ? '#ff6b4a'
            : '#5ed4ff',
      });
      try {
        const audio = getAudioEngine();
        void audio.unlock();
        if (isChristmasMode) {
          audio.soundBank.playChristmasJingle();
        } else {
          audio.soundBank.playVocalBark('emote');
        }
      } catch {
        // Headless safe
      }
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
      cheerTimerRef.current = window.setTimeout(() => {
        setCheerSide(null);
      }, 1250);
    },
    [isChristmasMode],
  );

  const base = cartoon.metadata('cannon_base');
  const barrel = cartoon.metadata('cannon_barrel');
  const baseFootPadding =
    base.outputInfo.height - base.outputInfo.bounds.y - base.outputInfo.bounds.height;
  const barrelWidth = 105 / 78;
  const originX = (barrel.pivot.x / barrel.outputInfo.width) * 100;
  const originY = (barrel.pivot.y / barrel.outputInfo.height) * 100;

  const barrelStyle: CSSProperties = {
    position: 'absolute',
    width: `${barrelWidth * 100}%`,
    height: 'auto',
    left: `${(base.pivot.x / base.outputInfo.width) * 100}%`,
    top: `${((base.pivot.y + baseFootPadding) / base.outputInfo.height) * 100}%`,
    transformOrigin: `${originX}% ${originY}%`,
    transform: `translate(${-originX}%, ${-originY}%) rotate(-28deg)`,
  };

  const renderCannon = () => (
    <div className="royal-hero-cannon" aria-hidden="true">
      <img src={cartoon.url('cannon_barrel')} alt="" draggable={false} style={barrelStyle} />
      <img
        src={cartoon.url('cannon_base')}
        alt=""
        draggable={false}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: 'auto',
          transform: `translateY(${(baseFootPadding / base.outputInfo.height) * 100}%)`,
        }}
      />
      <span className="royal-cannon-fuse-spark" />
    </div>
  );

  const leftPose = cheerSide === 'left' ? 'victory' : 'idle';
  const rightPose = cheerSide === 'right' ? 'victory' : 'idle';
  const leftKingSrc = isChristmasMode
    ? CHRISTMAS_KINGS_ART.left
    : kingReactions.url(leftPose, 'left');
  const rightKingSrc = isChristmasMode
    ? CHRISTMAS_KINGS_ART.right
    : kingReactions.url(rightPose, 'right');
  const leftKingAlt = isChristmasMode ? 'Santa Sovereign King' : 'Ember Sovereign King';
  const rightKingAlt = isChristmasMode ? 'Frost Sovereign King' : 'Ivory Citadel King';

  return (
    <>
      {/* Responsive Full-Bleed AAA Courtyard Backdrop (9:16 Portrait Hero on iPhone/iPad/Duo, 16:9 Panoramic on Desktop/Landscape!) */}
      <picture className="royal-menu-courtyard-pic" aria-hidden="true">
        <source
          media="(max-width: 1023px) and (orientation: portrait), (max-width: 760px)"
          srcSet={courtyardTheme.mobileImageUrl}
        />
        <img
          className="royal-menu-courtyard"
          src={courtyardTheme.imageUrl}
          alt=""
          draggable={false}
          fetchPriority="high"
        />
      </picture>

      {/* Atmospheric Depth + Live 60 FPS Animated Sky Rays, Arcing Cannonballs & Torch Embers */}
      <div className="royal-menu-atmosphere" aria-hidden="true" />
      <MenuFxCanvas theme={courtyardTheme} burstQueueRef={burstQueueRef} />

      {/* Center Stage: Dedicated Portrait Hero Showcase (Logo + Full Visible Kings!) + Sculpted Control Console */}
      <main className="royal-menu-center">
        <div className="royal-menu-hero-wrap">
          <h1 className="sr-only">FORTRESS BATTLE</h1>

          {/* Gleaming Animated Royal Logo Crest */}
          <div className="royal-menu-logo-stage">
            <img
              src={royalMenu.url('logo')}
              alt="FORTRESS BATTLE"
              draggable={false}
              className="royal-menu-logo"
            />
          </div>

          {/* Dedicated Unobstructed Portrait / Tablet / Duo Kings Showcase (100% Full-Body Crowns-to-Boots ABOVE the Console!) */}
          <div
            className="royal-portrait-kings-stage"
            data-testid="mobile-kings-stage"
            aria-label="Ember Sovereign King and Ivory Citadel King ready for battle"
          >
            <button
              type="button"
              onClick={() => triggerKingCheer('left', true)}
              className={`royal-portrait-king-btn is-left ${cheerSide === 'left' ? 'is-cheering' : ''}`}
              aria-label="Cheer Ember King"
              title="Tap to cheer Ember King!"
            >
              <span className="royal-king-ground-glow is-ember" aria-hidden="true" />
              <img
                className="royal-portrait-king-img"
                src={leftKingSrc}
                alt={leftKingAlt}
                draggable={false}
              />
              {renderCannon()}
            </button>

            <div className="royal-portrait-vs-crest" aria-hidden="true">
              <span className="royal-vs-spark-ring" />
              <span className="royal-vs-label">{isChristmasMode ? '❄️' : 'VS'}</span>
            </div>

            <button
              type="button"
              onClick={() => triggerKingCheer('right', true)}
              className={`royal-portrait-king-btn is-right ${cheerSide === 'right' ? 'is-cheering' : ''}`}
              aria-label={`Cheer ${rightKingAlt}`}
              title={`Tap to cheer ${rightKingAlt}!`}
            >
              <span className="royal-king-ground-glow is-ivory" aria-hidden="true" />
              <img
                className="royal-portrait-king-img"
                src={rightKingSrc}
                alt={rightKingAlt}
                draggable={false}
              />
              {renderCannon()}
            </button>
          </div>

          {/* Translucent Frosted Midnight Royal Navy & Forged Gold Console */}
          <div className={`royal-console-frame ${isChristmasMode ? 'is-christmas-console' : ''}`}>
            <div className="royal-console-inner">{children}</div>
          </div>
        </div>
      </main>

      {/* Wide Landscape / Desktop / iPad Landscape Flanking Royal Hero Kings & Siege Cannons */}
      <div className="royal-menu-kings-layer" data-testid="desktop-kings-layer">
        <button
          type="button"
          onClick={() => triggerKingCheer('left', false)}
          className={`royal-hero-king-group is-left ${cheerSide === 'left' ? 'is-cheering' : ''}`}
          aria-label={`Cheer ${leftKingAlt}`}
          title={`Click to cheer ${leftKingAlt}!`}
        >
          <span className="royal-king-ground-glow is-ember" aria-hidden="true" />
          <img
            className="royal-hero-king-img"
            src={leftKingSrc}
            alt={leftKingAlt}
            draggable={false}
          />
          {renderCannon()}
        </button>

        <button
          type="button"
          onClick={() => triggerKingCheer('right', false)}
          className={`royal-hero-king-group is-right ${cheerSide === 'right' ? 'is-cheering' : ''}`}
          aria-label={`Cheer ${rightKingAlt}`}
          title={`Click to cheer ${rightKingAlt}!`}
        >
          <span className="royal-king-ground-glow is-ivory" aria-hidden="true" />
          <img
            className="royal-hero-king-img"
            src={rightKingSrc}
            alt={rightKingAlt}
            draggable={false}
          />
          {renderCannon()}
        </button>
      </div>
    </>
  );
};
