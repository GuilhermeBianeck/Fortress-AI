import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@core': path.resolve(__dirname, 'src/core'),
      '@gameplay': path.resolve(__dirname, 'src/gameplay'),
      '@ai': path.resolve(__dirname, 'src/ai'),
      '@render': path.resolve(__dirname, 'src/render'),
      '@animation': path.resolve(__dirname, 'src/animation'),
      '@vfx': path.resolve(__dirname, 'src/vfx'),
      '@audio': path.resolve(__dirname, 'src/audio'),
      '@economy': path.resolve(__dirname, 'src/economy'),
      '@ui': path.resolve(__dirname, 'src/ui'),
      '@sprites': path.resolve(__dirname, 'src/sprites'),
      '@config': path.resolve(__dirname, 'config'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
