/** Small visual effects. Like the sounds, they are only ever triggered by public information or your own action. */

import { sprite } from "../assets";

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * Coins arc from the hoard into your bag. Always the same number, whatever you grabbed: someone looking at your
 * screen must not be able to count your grab.
 */
export const FLYING_COINS = 3;

export function flyCoins(from: Element | null, to: Element | null) {
  const count = FLYING_COINS;
  if (!from || !to || prefersReducedMotion()) return;
  const a = center(from);
  const b = center(to);
  for (let i = 0; i < count; i++) {
    const coin = document.createElement("img");
    coin.src = sprite("coin");
    coin.alt = "";
    coin.className = "flying-coin";
    coin.style.left = `${a.x}px`;
    coin.style.top = `${a.y}px`;
    document.body.appendChild(coin);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lift = -130 - i * 20;
    const jitter = (i - 1) * 24;
    const anim = coin.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.6) rotate(0deg)", opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.4 + jitter}px), calc(-50% + ${lift}px)) scale(1.1) rotate(200deg)`, opacity: 1, offset: 0.45 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5) rotate(420deg)`, opacity: 0.9 },
      ],
      { duration: 750, delay: 80 + i * 110, easing: "cubic-bezier(.3,.7,.4,1)", fill: "backwards" },
    );
    anim.onfinish = () => {
      coin.remove();
      to.animate([{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 220 });
    };
  }
}

const CONFETTI = ["#f6b92e", "#ffd45c", "#2fa6a0", "#5fd0c6", "#e0582a", "#fbeccb", "#c9bde6"];

/** A burst of confetti for a win. */
export function confetti(pieces = 120) {
  if (prefersReducedMotion()) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < pieces; i++) {
    const p = document.createElement("span");
    p.className = "confetti";
    p.style.left = `${Math.random() * w}px`;
    p.style.background = CONFETTI[i % CONFETTI.length];
    p.style.width = `${6 + Math.random() * 6}px`;
    p.style.height = `${8 + Math.random() * 8}px`;
    document.body.appendChild(p);
    const drift = (Math.random() - 0.5) * 240;
    const spin = (Math.random() - 0.5) * 1440;
    const anim = p.animate(
      [
        { transform: `translate(0, -20px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${drift}px, ${h + 40}px) rotate(${spin}deg)`, opacity: 0.9 },
      ],
      { duration: 2200 + Math.random() * 1600, delay: Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "backwards" },
    );
    anim.onfinish = () => p.remove();
  }
}

/** The dragon woke: shake the given element and flash the screen red. */
export function wakeShake(el: Element | null) {
  const flash = document.createElement("div");
  flash.className = "wake-flash";
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 1400);
  if (!el || prefersReducedMotion()) return;
  el.classList.remove("lair-shake");
  void (el as HTMLElement).offsetWidth; // restart the animation
  el.classList.add("lair-shake");
  setTimeout(() => el.classList.remove("lair-shake"), 1300);
}
