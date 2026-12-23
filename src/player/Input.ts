const movement = new Set(['KeyW','KeyS','KeyA','KeyD','Space','ShiftLeft','ShiftRight'])
export function isMovement(code: string) { return movement.has(code) }

export class Input {
  private keys = new Set<string>()
  private jump = false

  setKey(code: string, down: boolean) {
    if (down) {
      if (code === 'Space' && !this.keys.has(code)) this.jump = true
      this.keys.add(code)
    } else this.keys.delete(code)
  }

  clear() {
    this.keys.clear()
    this.jump = false
  }

  get forward() { return Number(this.keys.has('KeyW'))-Number(this.keys.has('KeyS')) }
  get right() { return Number(this.keys.has('KeyD'))-Number(this.keys.has('KeyA')) }
  get sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') }
  takeJump() {
    const jump = this.jump
    this.jump = false
    return jump
  }
}
