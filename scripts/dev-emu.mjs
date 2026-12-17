// Sobe os emuladores do Firebase (Auth e Firestore) e o Vite apontando para eles.
//
// Por que não `firebase emulators:exec "vite ..."`: com o exec, o Ctrl+C derruba o
// Firestore antes de ele exportar os dados, e `.emulator-data/` fica vazio. Com
// `emulators:start` a exportação ao sair funciona, então os dois rodam lado a lado.
//
// No Linux e no macOS cada processo filho ganha seu próprio grupo e o sinal é
// repassado uma vez só: o segundo Ctrl+C do Firebase força a saída sem exportar,
// então ele não pode receber o mesmo sinal duas vezes (do terminal e daqui).
// No Windows o console já entrega o Ctrl+C a todos os processos.
import { spawn } from 'node:child_process'

const isWindows = process.platform === 'win32'
const DATA_DIR = '.emulator-data'

const commands = [
  [
    'firebase',
    [
      'emulators:start',
      '--only',
      'auth,firestore',
      '--project',
      'demo-findash',
      '--import',
      DATA_DIR,
      '--export-on-exit',
      DATA_DIR,
    ],
  ],
  ['vite', ['--mode', 'emulators', '--port', '5175']],
]

const children = commands.map(([command, args]) =>
  spawn(command, args, {
    // O Vite não lê o teclado fora do grupo do terminal; sem stdin ele só perde os atalhos.
    stdio: isWindows ? 'inherit' : ['ignore', 'inherit', 'inherit'],
    detached: !isWindows,
    shell: isWindows,
  }),
)

let stopping = false
let exitCode = 0

function signalAll(signal) {
  if (isWindows) return
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) continue
    try {
      process.kill(-child.pid, signal)
    } catch {
      // O processo terminou entre a verificação e o envio do sinal.
    }
  }
}

// O `npm run` repassa ao script o Ctrl+C que o terminal já entregou, então um único
// aperto chega duas vezes. Só um novo aperto, depois de 2 s, é repassado de novo
// (e aí o Firebase sai sem esperar a exportação, como ele mesmo avisa).
const REPEAT_WINDOW_MS = 2000
let lastForward = 0

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopping = true
    const now = Date.now()
    if (now - lastForward < REPEAT_WINDOW_MS) return
    lastForward = now
    signalAll(signal)
  })
}

let running = children.length
for (const child of children) {
  child.on('error', (error) => {
    console.error(`[dev:emu] não foi possível iniciar ${child.spawnfile}:`, error.message)
    exitCode = 1
  })
  child.on('close', (code) => {
    running -= 1
    if (!stopping) {
      // Um dos dois parou sozinho (porta ocupada, erro de configuração...): encerra o outro.
      if (code && !exitCode) exitCode = code
      stopping = true
      signalAll('SIGINT')
    }
    if (running === 0) process.exit(exitCode)
  })
}
