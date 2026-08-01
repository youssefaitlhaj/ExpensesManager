import '@testing-library/jest-dom/vitest'

// jsdom paints nothing and advances no frames, so "reduce motion" is the
// honest description of it. Reporting that keeps JS-driven animation (the
// count-up hook) out of assertions, which would otherwise catch figures
// mid-tween and read a value that was never the real one.
window.matchMedia = (query: string) =>
  ({
    media: query,
    matches: query.includes('prefers-reduced-motion'),
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList
