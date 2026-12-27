/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        forest: "#173E32",
        limefresh: "#C5E86C",
        cream: "#F8F5ED",
        tangerine: "#F28C45",
        charcoal: "#202B25",
      },
    },
  },
  plugins: [],
};
