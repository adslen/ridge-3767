import { TerrainField } from './TerrainField'
import { generateMesh, type Chunk } from './terrainMesh'

const field = new TerrainField()
self.onmessage = ({ data }: MessageEvent<Chunk & { id: number }>) => {
  const mesh = generateMesh(field,data)
  self.postMessage({ id: data.id, mesh }, {transfer: Object.values(mesh).map(a => a.buffer)})
}
