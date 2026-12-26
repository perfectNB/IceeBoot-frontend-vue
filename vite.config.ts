import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import legacy from '@vitejs/plugin-legacy'

import { DEFAULT_SEO_CONFIG, SITE_CONFIG, generateRobotsTxt, generateSitemapXml, generateStructuredData } from './src/config/seo.config'
const mockDirectory = fileURLToPath(new URL('./src/mock/', import.meta.url)).replaceAll('\\', '/')

const siteFiles = [
  { fileName: 'robots.txt', mime: 'text/plain', content: generateRobotsTxt },
  { fileName: 'sitemap.xml', mime: 'application/xml', content: generateSitemapXml },
]

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'site-metadata',
      transformIndexHtml(html) {
        const values: Record<string, string> = {
          TITLE: DEFAULT_SEO_CONFIG.title, DESCRIPTION: SITE_CONFIG.description,
          DOMAIN: SITE_CONFIG.domain, NAME: SITE_CONFIG.siteName, KEYWORDS: SITE_CONFIG.keywords,
          AUTHOR: SITE_CONFIG.author,
        }
        return html.replace(/__SITE_(\w+)__/g, (_, key: string) =>
          (values[key] || '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
        ).replace('__STRUCTURED_DATA__', JSON.stringify(generateStructuredData()).replaceAll('<', '\\u003c'))
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const file = siteFiles.find(item => '/' + item.fileName === req.url?.split('?')[0])
          if (!file || !['GET', 'HEAD'].includes(req.method || '')) return next()
          res.setHeader('Content-Type', file.mime + '; charset=utf-8')
          res.end(req.method === 'HEAD' ? undefined : file.content())
        })
      },
      generateBundle() {
        for (const file of siteFiles) this.emitFile({ type: 'asset', fileName: file.fileName, source: file.content() })
      }
    },
    // PWA配置
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      workbox: {
        globPatterns: ['*.{html,ico,png}', 'static/js/{index,vendor,elementPlus}-*.js', 'static/css/index-*.css'],
        globIgnores: ['**/*-legacy-*.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: false,
        skipWaiting: false,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/static\/(js|css)\/[^/]+-[\w-]+\.(js|css)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'iceeboot-assets', expiration: { maxEntries: 180, maxAgeSeconds: 30 * 86400 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1年
              }
            }
          }
        ]
      },
      manifest: {
        name: 'IceeBoot 管理系统',
        short_name: 'IceeBoot',
        description: '现代化企业级后台管理平台',
        theme_color: '#409EFF',
        background_color: '#ffffff',
        display: 'standalone',
        scope: './',
        start_url: './',
        icons: [
          { src: './iceeboot-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: './iceeboot-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
        ]
      }
    }),
    // 兼容性支持
    legacy({
      targets: ['defaults', 'not IE 11']
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  // 静态资源服务配置
  publicDir: 'public',
  // 开发服务器配置
  server: {
    host: true,
    port: 4396,
    strictPort: true,
    fs: {
      // 允许访问document目录
      allow: ['..', 'document']
    }
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: (content, filename) => {
          // 避免在variables.scss文件中重复引入自己
          if (filename.includes('variables.scss')) {
            return content
          }
          return `@use "@/styles/variables.scss" as *;\n${content}`
        }
      }
    }
  },
  // 构建优化
  build: {
    rollupOptions: {
      // 演示模块的顶层初始化只为它们自己的服务准备数据。
      treeshake: { moduleSideEffects: id => !id.startsWith(mockDirectory) },
      output: {
        manualChunks: {
          // 核心框架
          vendor: ['vue', 'vue-router', 'pinia', 'vue-i18n'],
          // UI组件库
          elementPlus: ['element-plus', '@element-plus/icons-vue'],
          // 工具库
          utils: ['axios', '@vueuse/core'],
          // 图表库
          charts: ['vue-echarts', 'echarts/core', 'echarts/charts', 'echarts/components', 'echarts/renderers'],
          // Markdown相关
          markdown: ['markdown-it']
        },
        // 资源文件命名
        assetFileNames: (assetInfo) => {
          const info = assetInfo.name?.split('.') || []
          let extType = info[info.length - 1]
          if (/\.(mp4|webm|ogg|mp3|wav|flac|aac)(\?.*)?$/i.test(assetInfo.name || '')) {
            extType = 'media'
          } else if (/\.(png|jpe?g|gif|svg)(\?.*)?$/i.test(assetInfo.name || '')) {
            extType = 'img'
          } else if (/\.(woff2?|eot|ttf|otf)(\?.*)?$/i.test(assetInfo.name || '')) {
            extType = 'fonts'
          }
          return `static/${extType}/[name]-[hash][extname]`
        },
        chunkFileNames: 'static/js/[name]-[hash].js',
        entryFileNames: 'static/js/[name]-[hash].js'
      }
    },
    // 提高chunk大小警告阈值
    chunkSizeWarningLimit: 1500,
    // CSS代码分割
    cssCodeSplit: true,
    // 资源内联阈值 - 小于8KB的资源内联
    assetsInlineLimit: 8192,
    // 压缩配置
    minify: 'terser',
    terserOptions: {
      compress: {
        // 移除console - 暂时禁用以便调试
        drop_console: false,
        // 移除debugger
        drop_debugger: true,
        // 移除无用代码
        pure_funcs: []
      },
      format: {
        // 移除注释
        comments: false
      }
    },
    // 启用gzip压缩
    reportCompressedSize: true,
    // 源码映射
    sourcemap: false
  }
})
