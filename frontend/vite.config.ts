import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

function patchSockjsUnloadPlugin(): Plugin {
  return {
    name: 'patch-sockjs-unload-to-pagehide',
    transform(code, id) {
      if (id.includes('sockjs-client') && code.includes("attachEvent('unload'")) {
        return {
          code: code.replace("attachEvent('unload'", "attachEvent('pagehide'"),
          map: null,
        }
      }
      return null
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // sockjs-client expects the CommonJS `global` object. Substituting it at build
  // time removes the inline shim from index.html, which in turn lets the CSP drop
  // 'unsafe-inline' for scripts.
  define: {
    global: 'globalThis',
  },
  plugins: [patchSockjsUnloadPlugin(), basicSsl(), react()],
  server: {
    watch: {
      ignored: ['**/*.test.ts', '**/*.test.tsx'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        timeout: 600_000,
        proxyTimeout: 600_000,
      },
      '/ws-karaoke': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
