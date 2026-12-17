/** Konfigurasi Tailwind CSS v3 untuk build assets/css/app.css. Jalankan: npm run build:css */
module.exports = {
  content: ['./index.html', './assets/js/app.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      colors: {
        pegadaian: {
          50: '#eefbf3',
          100: '#d6f5e3',
          200: '#b0eacc',
          300: '#7cd9ad',
          400: '#46c08a',
          500: '#22a46d',
          600: '#158457',
          700: '#116947',
          800: '#1b4332',
          900: '#143326',
        },
        wa: {
          bg: '#efeae2',
          bubble: '#dcf8c6',
          header: '#008069',
        },
      },
    },
  },
  plugins: [],
};
