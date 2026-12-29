import * as THREE from 'three'

// 바닥에 깔리는 부드러운 그림자
//   - 실시간 그림자 계산 대신 번진 원 하나
export function buildShadow(size = 3.4) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, 'rgba(25,31,40,0.28)')
    gradient.addColorStop(1, 'rgba(25,31,40,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 128, 128)
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

// 용수철 한 축. 목표값으로 당겨지고 속도는 서서히 줄어듦
export class Spring {
  value: number
  velocity = 0
  constructor(
    public target: number,
    private stiffness = 120,
    private damping = 14,
  ) {
    this.value = target
  }
  step(dt: number) {
    this.velocity +=
      (-this.stiffness * (this.value - this.target) -
        this.damping * this.velocity) *
      dt
    this.value += this.velocity * dt
  }
}

export function disposeAll(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material]
      for (const material of materials) {
        if (material instanceof THREE.MeshBasicMaterial) material.map?.dispose()
        material.dispose()
      }
    }
  })
  scene.environment?.dispose()
  renderer.dispose()
}
