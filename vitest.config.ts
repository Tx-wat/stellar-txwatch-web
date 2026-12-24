import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    exclude: ['e2e/**', 'node_modules/**', 'dist/**', '.next/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['**/*.{test,spec}.{ts,tsx,js,jsx}'],
          exclude: [
            'e2e/**',
            'node_modules/**',
            'dist/**',
            '.next/**',
            'tests/integration/**',
            '**/*.integration.{test,spec}.{ts,tsx,js,jsx}',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: [
            'tests/integration/**/*.{test,spec}.{ts,tsx,js,jsx}',
            '**/*.integration.{test,spec}.{ts,tsx,js,jsx}',
          ],
          exclude: ['e2e/**', 'node_modules/**', 'dist/**', '.next/**'],
          testTimeout: 30000,
          hookTimeout: 30000,
        },
      },
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      '@sentry/nextjs': path.resolve(__dirname, '__mocks__/@sentry/nextjs.ts'),
    },
  },
})