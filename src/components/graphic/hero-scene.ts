import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Spring, buildShadow, disposeAll } from './scene'

// 홈 첫 화면의 장면
//   - 높이가 다른 건물 여럿과 그 사이를 오르내리는 예산선 하나
//   - 예산선보다 낮은 건물만 터쿼이즈로 바뀜
//   - 건물 높이는 그림을 위한 값. 실제 단지나 가격과 무관

const COLOR = {
  turquoise: new THREE.Color(0x00acac),
  wall: new THREE.Color(0xeef2f4),
  base: new THREE.Color(0x0b2a47),
  glass: new THREE.Color(0xa9b8c4),
  glassLit: new THREE.Color(0xe8fbfa),
  podium: new THREE.Color(0xf7f9fa),
}

// [x, z, 가로, 세로, 높이]
//   - 뒤쪽이 높고 앞쪽이 낮아야 어느 각도에서도 가려지는 건물이 없음
const BLOCKS: [number, number, number, number, number][] = [
  [-1.5, -1.5, 0.78, 0.78, 3.2],
  [0, -1.5, 0.92, 0.7, 2.35],
  [1.5, -1.5, 0.74, 0.74, 2.8],
  [-1.5, 0, 0.7, 0.92, 1.95],
  [0, 0, 0.8, 0.8, 1.35],
  [1.5, 0, 0.76, 0.76, 2.25],
  [-1.5, 1.5, 0.78, 0.78, 1.05],
  [0, 1.5, 0.92, 0.7, 0.7],
  [1.5, 1.5, 0.72, 0.72, 1.45],
]

const BASE_TOP = 0
const FLOOR = 0.26
const LEVELS = [0.92, 1.55, 2.4]
const REST_LEVEL = 1.55
const REST_YAW = 0
const IDLE_SECONDS = 5

// 무광 재질 하나로 통일
//   - 광택이 있으면 플라스틱 장난감처럼 보임
function matte(color: THREE.Color, roughness = 0.72) {
  return new THREE.MeshStandardMaterial({
    color: color.clone(),
    roughness,
    metalness: 0,
  })
}

export function mountHeroScene(
  canvas: HTMLCanvasElement,
  options: { still: boolean; preserve?: boolean },
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: options.preserve ?? false,
  })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  const environment = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(environment, 0.04).texture
  scene.environmentIntensity = 0.62
  environment.dispose()
  pmrem.dispose()

  // 해 하나와 반대쪽의 옅은 보조광
  //   - 건물 두 면의 밝기가 달라야 덩어리가 읽힘
  const sun = new THREE.DirectionalLight(0xffffff, 1.75)
  sun.position.set(-4.5, 8, 3.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -4.5
  sun.shadow.camera.right = sun.shadow.camera.top = 4.5
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 20
  sun.shadow.radius = 5
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  const fill = new THREE.DirectionalLight(0xcfeeee, 0.5)
  fill.position.set(5, 3, -2)
  scene.add(sun, fill)

  // 원근이 없는 카메라
  //   - 원근이 있으면 높은 건물이 바깥으로 벌어져 장난감처럼 보임
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60)
  camera.position.set(7.4, 6.4, 7.4)
  camera.lookAt(0, 0.95, 0)

  const pivot = new THREE.Group()
  scene.add(pivot)

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(4.9, 0.18, 4.9, 4, 0.08),
    matte(COLOR.base, 0.7),
  )
  base.position.y = BASE_TOP - 0.09
  base.receiveShadow = true
  pivot.add(base)

  // 건물. 몸통, 옥상 턱, 아래 기단을 한 덩어리로 묶음
  const blocks = BLOCKS.map(([x, z, w, d, h]) => {
    const material = matte(COLOR.wall)
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, d, 3, 0.035),
      material,
    )
    body.position.y = h / 2
    const cap = new THREE.Mesh(
      new RoundedBoxGeometry(w * 0.56, 0.1, d * 0.56, 2, 0.02),
      material,
    )
    cap.position.y = h + 0.04
    const podium = new THREE.Mesh(
      new RoundedBoxGeometry(w + 0.12, 0.05, d + 0.12, 2, 0.02),
      matte(COLOR.podium, 0.8),
    )
    const mesh = new THREE.Group()
    mesh.add(body, cap)
    mesh.position.set(x, BASE_TOP, z)
    podium.position.set(x, BASE_TOP + 0.025, z)
    for (const part of [body, cap, podium]) {
      part.castShadow = true
      part.receiveShadow = true
    }
    pivot.add(mesh, podium)
    return { mesh, material, x, z, w, d, h, mix: new Spring(0, 70, 13) }
  })

  // 창문. 카메라를 향한 두 면에만 둠
  const panes: { block: number; matrix: THREE.Matrix4 }[] = []
  const dummy = new THREE.Object3D()
  blocks.forEach((block, index) => {
    const floors = Math.max(1, Math.floor((block.h - 0.3) / FLOOR))
    for (let floor = 0; floor < floors; floor++) {
      const y = BASE_TOP + 0.26 + floor * FLOOR
      for (const side of [-1, 1]) {
        dummy.position.set(
          block.x + block.w / 2 + 0.002,
          y,
          block.z + side * block.d * 0.2,
        )
        dummy.rotation.set(0, Math.PI / 2, 0)
        dummy.updateMatrix()
        panes.push({ block: index, matrix: dummy.matrix.clone() })
        dummy.position.set(
          block.x + side * block.w * 0.2,
          y,
          block.z + block.d / 2 + 0.002,
        )
        dummy.rotation.set(0, 0, 0)
        dummy.updateMatrix()
        panes.push({ block: index, matrix: dummy.matrix.clone() })
      }
    }
  })
  const windows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.2, 0.11),
    new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0 }),
    panes.length,
  )
  panes.forEach((pane, index) => {
    windows.setMatrixAt(index, pane.matrix)
    windows.setColorAt(index, COLOR.glass)
  })
  pivot.add(windows)

  // 예산선. 단지 전체를 가로지르는 얇은 판과 테두리
  const level = new THREE.Group()
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 4.6),
    new THREE.MeshBasicMaterial({
      color: COLOR.turquoise,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  sheet.rotation.x = -Math.PI / 2
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(4.6 / Math.SQRT2, 0.012, 8, 4),
    new THREE.MeshBasicMaterial({ color: COLOR.turquoise }),
  )
  rim.rotation.x = Math.PI / 2
  rim.rotation.z = Math.PI / 4
  level.add(sheet, rim)
  level.renderOrder = 2
  pivot.add(level)

  const shadow = buildShadow(9)
  shadow.position.y = BASE_TOP - 0.2
  scene.add(shadow)

  const height = new Spring(REST_LEVEL, 60, 12)
  const yaw = new Spring(REST_YAW, 80, 14)
  const tilt = new Spring(0, 80, 14)
  const rise = new Spring(1, 50, 9)

  function resize() {
    const width = canvas.clientWidth
    const heightPx = canvas.clientHeight
    if (width === 0 || heightPx === 0) return
    renderer.setSize(width, heightPx, false)
    const half = 3.7
    const aspect = width / heightPx
    camera.left = -half * aspect
    camera.right = half * aspect
    camera.top = half
    camera.bottom = -half
    camera.updateProjectionMatrix()
  }

  const tint = new THREE.Color()
  let lastMixSum = -1
  function draw() {
    pivot.rotation.y = yaw.value
    pivot.rotation.x = tilt.value
    level.position.y = BASE_TOP + height.value
    blocks.forEach((block, index) => {
      // 들어올 때 뒤쪽부터 차례로 솟음
      const grow = THREE.MathUtils.clamp(rise.value * 1.6 - index * 0.05, 0, 1)
      const eased = 1 - (1 - grow) ** 3
      block.mesh.scale.y = Math.max(eased, 0.001)
      block.material.color.lerpColors(
        COLOR.wall,
        COLOR.turquoise,
        THREE.MathUtils.clamp(block.mix.value, 0, 1),
      )
    })
    // 창문 색은 건물 색이 바뀌는 동안에만 다시 올림
    const mixSum = blocks.reduce((sum, block) => sum + block.mix.value, 0)
    if (mixSum !== lastMixSum) {
      lastMixSum = mixSum
      panes.forEach((pane, index) => {
        const block = blocks[pane.block]
        tint.lerpColors(
          COLOR.glass,
          COLOR.glassLit,
          THREE.MathUtils.clamp(block.mix.value, 0, 1),
        )
        windows.setColorAt(index, tint)
      })
      if (windows.instanceColor) windows.instanceColor.needsUpdate = true
    }
    windows.visible = rise.value > 0.98
    renderer.render(scene, camera)
  }

  function settle() {
    for (const block of blocks) {
      block.mix.target =
        rise.value > 0.97 && block.h <= height.value + 0.02 ? 1 : 0
    }
  }

  resize()
  settle()
  for (const block of blocks) block.mix.value = block.mix.target
  draw()

  if (options.still) {
    const observer = new ResizeObserver(() => {
      resize()
      draw()
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      windows.dispose()
      disposeAll(scene, renderer)
    }
  }

  // 들어올 때: 예산선이 먼저 자리를 잡고, 건물이 솟고, 예산 안의 건물만 색이 바뀜
  //   - 화면의 문장(예산 먼저, 그다음 집)과 같은 순서
  rise.value = 0
  rise.target = 0
  height.value = 0.1
  for (const block of blocks) block.mix.value = 0

  // 실제로 흐른 시간
  //   - 용수철 계산용으로 줄인 간격(dt)을 더하면 느린 기기에서 5초 제한이 두 배까지 늘어남
  let clock = 0
  let idleUntil = IDLE_SECONDS
  let pointerLevel: number | null = null
  let frame = 0
  let running = false
  let last = 0
  const springs = [height, yaw, tilt, rise]
  function settled() {
    const still = (spring: Spring) =>
      Math.abs(spring.velocity) < 0.002 &&
      Math.abs(spring.value - spring.target) < 0.002
    return (
      clock > 3 &&
      clock > idleUntil &&
      springs.every(still) &&
      blocks.every((block) => still(block.mix))
    )
  }
  function tick(now: number) {
    const elapsed = (now - last) / 1000
    // 탭을 떠났다 돌아왔을 때 한 번에 크게 뛰지 않게 간격 제한
    const dt = Math.min(elapsed, 1 / 30)
    last = now
    clock += Math.min(elapsed, 0.25)
    // 혼자 움직이는 시간은 5초까지. 건드리면 다시 5초
    //   - 계속 움직이는 장식은 글 읽기를 방해 (WCAG 2.2.2)
    const idle = THREE.MathUtils.clamp(idleUntil - 1 - clock, 0, 1)
    if (pointerLevel === null) {
      height.target =
        levelTarget + (clock > 2.4 ? Math.sin(clock * 0.9) * 0.14 * idle : 0)
    } else {
      height.target = pointerLevel
    }
    if (clock > 0.6) rise.target = 1
    for (const spring of springs) spring.step(dt)
    settle()
    for (const block of blocks) block.mix.step(dt)
    draw()
    // 다 멈췄으면 그리기를 끝냄. 건드리면 wake가 다시 시작
    if (settled()) {
      running = false
      return
    }
    frame = requestAnimationFrame(tick)
  }
  let levelTarget = REST_LEVEL
  function start() {
    if (running) return
    running = true
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
  function stop() {
    running = false
    cancelAnimationFrame(frame)
  }

  // 화면 밖이거나 탭이 가려지면 그리지 않음
  let visible = false
  const viewObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible && !document.hidden) start()
    else stop()
  })
  viewObserver.observe(canvas)
  function onVisibility() {
    if (visible && !document.hidden) start()
    else stop()
  }
  function wake() {
    idleUntil = clock + IDLE_SECONDS
    if (visible && !document.hidden) start()
  }
  document.addEventListener('visibilitychange', onVisibility)

  const resizeObserver = new ResizeObserver(() => {
    resize()
    draw()
  })
  resizeObserver.observe(canvas)

  // 마우스: 세로 위치가 예산선 높이, 가로 위치가 살짝 도는 각도
  function onMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - 0.5
    const y = (event.clientY - rect.top) / rect.height
    if (Math.abs(x) > 0.75 || y < -0.25 || y > 1.25) {
      onLeave()
      return
    }
    pointerLevel = THREE.MathUtils.clamp(3.3 - y * 3.1, 0.45, 3.2)
    yaw.target = REST_YAW + x * 0.22
    tilt.target = (y - 0.5) * 0.06
    wake()
  }
  function onLeave() {
    if (pointerLevel !== null) {
      // 떠난 자리에서 가장 가까운 단계에 멈춤
      levelTarget = LEVELS.reduce((near, value) =>
        Math.abs(value - height.value) < Math.abs(near - height.value)
          ? value
          : near,
      )
    }
    pointerLevel = null
    yaw.target = REST_YAW
    tilt.target = 0
    wake()
  }
  // 손가락: 누를 때마다 다음 단계로
  function onTap(event: PointerEvent) {
    if (event.pointerType === 'mouse') return
    // 마우스와 손가락을 같이 쓰는 기기에서 마우스 위치가 남아 있으면 지움
    pointerLevel = null
    const next = (LEVELS.indexOf(levelTarget) + 1) % LEVELS.length
    levelTarget = LEVELS[next]
    wake()
  }
  window.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onTap)
  window.addEventListener('blur', onLeave)

  return () => {
    stop()
    viewObserver.disconnect()
    resizeObserver.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pointermove', onMove)
    canvas.removeEventListener('pointerup', onTap)
    window.removeEventListener('blur', onLeave)
    windows.dispose()
    disposeAll(scene, renderer)
  }
}
