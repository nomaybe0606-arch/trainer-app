/** @type {import('tailwindcss').Config} */
export default {
  future: {
    // Mobile Safari can keep a synthetic :hover after a cancelled touch until
    // the next tap. Generate hover utilities only for real hover pointers.
    hoverOnlyWhenSupported: true,
  },
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: 'rgb(var(--cf-primary-50) / <alpha-value>)',
          100: 'rgb(var(--cf-primary-100) / <alpha-value>)',
          200: 'rgb(var(--cf-primary-200) / <alpha-value>)',
          300: 'rgb(var(--cf-primary-300) / <alpha-value>)',
          400: 'rgb(var(--cf-primary-400) / <alpha-value>)',
          500: 'rgb(var(--cf-primary-500) / <alpha-value>)',
          600: 'rgb(var(--cf-primary-600) / <alpha-value>)',
          700: 'rgb(var(--cf-primary-700) / <alpha-value>)',
          800: 'rgb(var(--cf-primary-800) / <alpha-value>)',
          900: 'rgb(var(--cf-primary-900) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
