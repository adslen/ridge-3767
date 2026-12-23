import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { surfaces } from './src/config.ts'

const id = 'virtual:surface-files'
const names = surfaces.maps.map(m => m.name)
const path = (name: string) => resolve('public/textures',name)

export default defineConfig({
  plugins: [{
    name: 'surface-files',
    resolveId(source) {
      if (source===id) return '\0'+id
    },
    load(source) {
      if (source!=='\0'+id) return
      const files = names.filter(name => statSync(path(name),{throwIfNoEntry:false})?.isFile())
      return 'export default '+JSON.stringify(files)
    },
    configureServer(server) {
      server.watcher.on('all',(_event,file) => {
        if (!names.some(name => path(name)===file)) return
        const mod = server.moduleGraph.getModuleById('\0'+id)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({type:'full-reload'})
      })
    },
  }],
})
