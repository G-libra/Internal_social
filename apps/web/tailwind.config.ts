import type { Config } from 'tailwindcss';

const c = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { bg: c('bg'), card: c('card'), fg: c('fg'), muted: c('muted'), line: c('line'), primary: c('primary'), 'primary-fg': c('primary-fg'), danger: c('danger'), ok: c('ok'), warn: c('warn'), subtle: c('subtle') },
      borderRadius: { xl: '0.9rem' },
    },
  },
  plugins: [],
} satisfies Config;
