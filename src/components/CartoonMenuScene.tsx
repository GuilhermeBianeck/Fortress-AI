import type { CSSProperties, ReactNode } from 'react';
import { cartoon } from '../sprites/cartoon';
import { resolveCourtyardTheme } from '../sprites/courtyardThemes';
import { kingReactions } from '../sprites/kingReactions';
import { royalMenu } from '../sprites/royalMenu';

export const RoyalMenuStage = ({
  children,
  courtyardThemeId,
}: {
  children: ReactNode;
  variant?: 'home' | 'room' | 'queue';
  courtyardThemeId?: string;
}) => {
  const courtyardTheme = resolveCourtyardTheme(courtyardThemeId);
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

  return (
    <>
      {/* Full-bleed AAA Equippable Medieval Castle Courtyard Backdrop */}
      <img
        className="royal-menu-courtyard"
        src={courtyardTheme.imageUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        fetchPriority="high"
      />
      <div className="royal-menu-atmosphere" aria-hidden="true" />

      {/* Center Hero Logo + Sculpted Midnight Royal Navy & Forged Gold Console */}
      <main className="royal-menu-center">
        <div className="royal-menu-hero-wrap">
          <h1 className="sr-only">FORTRESS BATTLE</h1>
          <img
            src={royalMenu.url('logo')}
            alt="FORTRESS BATTLE"
            draggable={false}
            className="royal-menu-logo"
          />
          <div className="royal-console-frame">
            <div className="royal-console-inner">{children}</div>
          </div>
        </div>
      </main>

      {/* Flanking Painted Royal Kings (Ember Left & Ivory Right) + Siege Cannons on Desktop */}
      <div className="royal-menu-kings-layer" aria-hidden="true">
        <div className="royal-hero-king-group is-left">
          <img
            className="royal-hero-king-img"
            src={kingReactions.url('idle', 'left')}
            alt=""
            draggable={false}
          />
          <div className="royal-hero-cannon">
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
          </div>
        </div>

        <div className="royal-hero-king-group is-right">
          <img
            className="royal-hero-king-img"
            src={kingReactions.url('idle', 'right')}
            alt=""
            draggable={false}
          />
          <div className="royal-hero-cannon">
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
          </div>
        </div>
      </div>
    </>
  );
};
