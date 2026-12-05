import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Biblioteci mari într-un fișier separat: se țin în cache și nu se redescarcă la fiecare versiune nouă
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore/lite', 'firebase/storage'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  server: { port: 3000 }
})
