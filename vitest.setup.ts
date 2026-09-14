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

// This jsdom build ships no Storage, and the app legitimately uses one: the
// language choice, the persisted query cache, and who to open as when there
// is no network. An in-memory stand-in is closer to a browser than an
// exception is.
if (!('localStorage' in window) || window.localStorage === undefined) {
  const store = new Map<string, string>()
  const storage: Storage = {
    get length() {
      return store.size
    },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
    clear: () => store.clear(),
  }
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(window, 'sessionStorage', { value: storage, configurable: true })
}
