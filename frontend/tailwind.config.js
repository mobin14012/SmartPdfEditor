/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Bodoni Moda'", "serif"],
        body: ["'IBM Plex Sans'", "sans-serif"],
      },
      boxShadow: {
        panel: "0 20px 45px -28px rgba(26, 52, 74, 0.42)",
      },
    },
  },
  plugins: [],
};
