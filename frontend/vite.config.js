import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const nm = (pkg) => path.resolve(import.meta.dirname, 'node_modules', pkg)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      allow: [path.resolve(import.meta.dirname, '..')],
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/testSetup.js',
    include: ['../tests/frontend/**/*.test.{js,jsx}'],
    alias: {
      'react/jsx-dev-runtime': nm('react/jsx-dev-runtime.js'),
      'react/jsx-runtime': nm('react/jsx-runtime.js'),
      'react-dom': nm('react-dom'),
      react: nm('react'),
      'react-router-dom': nm('react-router-dom'),
      '@testing-library/react': nm('@testing-library/react'),
      vitest: nm('vitest'),
      'lucide-react': nm('lucide-react'),
    },
  },
})
