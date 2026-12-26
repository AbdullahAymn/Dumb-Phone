import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'react-native': path.resolve(__dirname, 'tests/__mocks__/react-native.ts'),
      'expo-modules-core': path.resolve(__dirname, 'tests/__mocks__/expo-modules-core.ts'),
      '@react-native-async-storage/async-storage': path.resolve(
        __dirname,
        'tests/__mocks__/async-storage.ts'
      ),
    },
  },
});
