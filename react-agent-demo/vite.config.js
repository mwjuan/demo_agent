import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  cacheDir: '.vite',
  plugins: [
    react({
      babel: {
        plugins: [['babel-plugin-react-compiler']],
      },
    }),
  ],
  resolve: {
    // 某些情况下需要别名映射，但通常不需要
    // alias: {
    //   'ai': 'ai/react' // 不推荐全局别名，可能导致服务端代码出错
    // },
    
    // 确保 mainFields 包含 module 和 browser
    mainFields: ['browser', 'module', 'main'],
    
    // 如果是 ESM 问题，尝试添加以下条件
    conditions: ['development', 'browser', 'module', 'import']
  },
  optimizeDeps: {
    include: ['zod'],
  },
  server: {
    proxy: {
      // 字符串简写方式：http://localhost:5173/api -> http://localhost:5000/api
      // '/api': 'http://localhost:5000'// 详细配置方式
      '/api': {
        target: 'http://localhost:3001'// 实际请求地址
      }}
  }
})
