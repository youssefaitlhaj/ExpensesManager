/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#12151c',
        surface: '#ffffff',
        muted: '#6b7280',
        accent: '#3b6ef6',
        good: '#12a150',
        warn: '#d98b0b',
        bad: '#d4344a',
      },
    },
  },
  plugins: [],
}
