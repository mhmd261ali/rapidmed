/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{js,jsx,ts,tsx}', './components/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        paper: '#F3F8FB',
        ink: '#06243F',
        mute: '#5A7184',
        pine: '#02376A',
        moss: '#026484',
        clay: '#03B6D4',
        sand: '#D7F3FA',
        card: '#ffffff',
        line: '#C5D7E4',
      },
    },
  },
  plugins: [],
};
