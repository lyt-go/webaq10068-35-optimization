import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'

// 生产构建的 gzip 预览：vite preview 不压缩，这里用 Node 原生模块起一个带 gzip 的静态服务。
// 用法：npm run build && npm run preview:gzip
const gzipAsync = promisify(gzip)
const root = new URL('../dist', import.meta.url).pathname
const port = Number(process.env.PORT ?? 4173)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

const COMPRESSIBLE = /^(text\/|application\/json|image\/svg)/

async function resolveFile(pathname) {
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let file = join(root, safe)
  if (!file.startsWith(root + sep) && file !== root) return null
  try {
    const info = await stat(file)
    if (info.isDirectory()) file = join(file, 'index.html')
    return { file, body: await readFile(file) }
  } catch {
    return null
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  let resolved = await resolveFile(url.pathname)
  if (!resolved) {
    // 单页回退：前端路由（如 /filtr）直接交给 index.html
    resolved = await resolveFile('/index.html')
    if (!resolved) {
      res.writeHead(404).end('not found')
      return
    }
  }
  const type = MIME[extname(resolved.file)] ?? 'application/octet-stream'
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache' }
  const acceptsGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip')
  let body = resolved.body
  if (acceptsGzip && COMPRESSIBLE.test(type)) {
    body = await gzipAsync(body)
    headers['Content-Encoding'] = 'gzip'
    headers['Vary'] = 'Accept-Encoding'
  }
  res.writeHead(200, headers)
  res.end(body)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`gzip 生产预览: http://127.0.0.1:${port}/`)
})
