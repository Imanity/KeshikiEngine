import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { DEPENDENCIES } from './src/vite-plugin.ts';

/** 固定使用软件渲染，使本机与没有显卡的 CI 结果一致。 */
const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/** 供演示页与测试使用；发布的内容由 tools/build.ts 生成 */
export default defineConfig({
  optimizeDeps: { include: [...DEPENDENCIES, 'zustand/vanilla'] },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'core', include: ['src/**/*.test.ts'], exclude: ['**/*.gl.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'gl',
          include: ['src/**/*.gl.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright({ launchOptions: { channel: 'chrome', args: SOFTWARE_GL } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
