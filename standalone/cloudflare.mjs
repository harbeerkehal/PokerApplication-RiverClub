import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const mode = process.argv[2] || 'preview'
if (!['preview', 'deploy', 'check', 'build'].includes(mode)) {
  throw Error('Choose preview, build, check or deploy.')
}

const deploy = mode === 'deploy'
const configFile = deploy ? 'release.json' : 'local.json'
const databaseId = deploy
  ? process.env.RIVER_CLUB_DATABASE_ID
  : '00000000-0000-0000-0000-000000000000'
const name = deploy ? process.env.RIVER_CLUB_WORKER || 'river-club-poker' : 'river-club-local'
const origin = process.env.RIVER_CLUB_ORIGIN

if (deploy && (!databaseId || !origin)) {
  throw Error('Set RIVER_CLUB_DATABASE_ID and RIVER_CLUB_ORIGIN before deploying.')
}

// Browsers differ in whether connect-src 'self' covers WebSockets.
function voiceOrigin() {
  if (mode === 'preview') return ' ws://127.0.0.1:8792'
  if (!origin) return ''
  const url = new URL(origin)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw Error('RIVER_CLUB_ORIGIN must be an HTTPS origin without a path.')
  }
  return ' wss://' + url.host
}

function wrangler(...args) {
  const result = spawnSync(
    process.execPath,
    ['../node_modules/wrangler/bin/wrangler.js', ...args, '--config', configFile],
    { stdio: 'inherit' },
  )
  if (result.status !== 0) throw Error('Wrangler failed')
}

await build({
  configFile: false,
  publicDir: '../public',
  plugins: [react()],
  build: { outDir: 'assets', emptyOutDir: true },
})
const headers = readFileSync('assets/_headers', 'utf8')
writeFileSync('assets/_headers', headers.replace(' ws://127.0.0.1:8792', voiceOrigin()))
if (mode === 'build') process.exit(0)

const config = {
  name,
  main: 'worker.ts',
  compatibility_date: '2026-05-15',
  workers_dev: true,
  assets: { directory: 'assets' },
  d1_databases: [
    {
      binding: 'DB',
      database_name: deploy
        ? process.env.RIVER_CLUB_DATABASE || 'river-club-poker-rooms'
        : 'test-rooms',
      database_id: databaseId,
      migrations_dir: '../drizzle',
    },
  ],
  durable_objects: {
    bindings: [
      { name: 'VOICE', class_name: 'TableVoice' },
      { name: 'PASSWORDS', class_name: 'PasswordHasher' },
    ],
  },
  migrations: [{ tag: 'v1', new_sqlite_classes: ['TableVoice', 'PasswordHasher'] }],
}
writeFileSync(configFile, JSON.stringify(config, null, 2))
try {
  wrangler('d1', 'migrations', 'apply', 'DB', deploy ? '--remote' : '--local')
  if (deploy) wrangler('deploy')
  else if (mode === 'check') wrangler('deploy', '--dry-run')
  else wrangler('dev', '--local', '--ip', '127.0.0.1', '--port', '8792', '--inspector-port', '0')
} finally {
  if (deploy) unlinkSync(configFile)
}
