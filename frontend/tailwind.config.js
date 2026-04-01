/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "on-surface": "#191c1d",
        "tertiary-container": "#4c455a",
        "on-tertiary-container": "#bdb3cd",
        "primary-fixed": "#d6e3ff",
        "tertiary-fixed": "#e8def9",
        "on-error": "#ffffff",
        "surface-tint": "#295ea4",
        "secondary-container": "#cbe2fc",
        "surface-container-high": "#e7e8e9",
        "secondary": "#4a6077",
        "surface": "#f8f9fa",
        "inverse-primary": "#a8c8ff",
        "on-tertiary": "#ffffff",
        "on-background": "#191c1d",
        "surface-container-lowest": "#ffffff",
        "error": "#ba1a1a",
        "surface-container-low": "#f3f4f5",
        "surface-container": "#edeeef",
        "on-error-container": "#93000a",
        "on-tertiary-fixed": "#1e192b",
        "secondary-fixed-dim": "#b2c9e2",
        "surface-bright": "#f8f9fa",
        "surface-container-highest": "#e1e3e4",
        "on-primary": "#ffffff",
        "outline": "#737782",
        "error-container": "#ffdad6",
        "tertiary-fixed-dim": "#ccc2dc",
        "surface-variant": "#e1e3e4",
        "on-secondary-fixed-variant": "#33495e",
        "inverse-on-surface": "#f0f1f2",
        "inverse-surface": "#2e3132",
        "on-primary-fixed-variant": "#00468a",
        "secondary-fixed": "#cee5ff",
        "primary-fixed-dim": "#a8c8ff",
        "on-secondary-fixed": "#041d30",
        "tertiary": "#352f43",
        "on-secondary": "#ffffff",
        "on-secondary-container": "#4f657b",
        "on-surface-variant": "#424751",
        "on-primary-container": "#8eb9ff",
        "primary": "#003265",
        "surface-dim": "#d9dadb",
        "on-tertiary-fixed-variant": "#4a4358",
        "on-primary-fixed": "#001b3c",
        "background": "#f8f9fa",
        "primary-container": "#00488d",
        "outline-variant": "#c2c6d2"
      },
      fontFamily: {
        "headline": ["Plus Jakarta Sans"],
        "body": ["Manrope"],
        "label": ["Manrope"],
        "signature": ["Playfair Display"]
      },
      borderRadius: {
          "DEFAULT": "0.5rem", 
          "lg": "1rem", 
          "xl": "1.75rem", 
          "2xl": "2.5rem",
          "full": "9999px"
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
    require('@tailwindcss/container-queries')
  ],
}

