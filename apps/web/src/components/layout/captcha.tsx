'use client';
import { useEffect, useRef } from 'react';

declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void }) => void } } }
const KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** Cloudflare Turnstile widget; renders nothing when no site key is configured. */
export function Captcha({ onToken }: { onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!KEY) return;
    const render = () => ref.current && window.turnstile?.render(ref.current, { sitekey: KEY, callback: onToken });
    if (window.turnstile) { render(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = render;
    document.head.appendChild(s);
  }, [onToken]);
  return KEY ? <div ref={ref} /> : null;
}
