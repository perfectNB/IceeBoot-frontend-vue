import type * as Three from 'three'

type ThreeModule = typeof import('three')
type Disposable = { dispose: () => void }
export type SceneKind = 'hero' | 'foundation' | 'agent' | 'models' | 'sandbox'
export interface EngineScene {
  resize: (width: number, height: number) => void
  render: (progress: number, time: number, pointerX: number, pointerY: number, selection?: number) => void
  dispose: () => void
}

/** 每个章节使用独立几何叙事；共享材质语言，不加载外部模型或纹理。 */
export function createEngineScene(THREE: ThreeModule, canvas: HTMLCanvasElement, kind: SceneKind = 'hero'): EngineScene {
  const resources = new Set<Disposable>()
  const keep = <T extends Disposable>(value: T): T => { resources.add(value); return value }
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60)
  const rig = new THREE.Group()
  scene.add(rig)
  let renderWidth = 0
  let renderHeight = 0
  let aspect = 1
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    scene.environment = null
    scene.clear()
    resources.forEach(resource => resource.dispose())
    resources.clear()
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  try {
    const studio = document.createElement('canvas')
    studio.width = 512; studio.height = 256
    const context = studio.getContext('2d')
    if (context) {
      // The broad studio highlights need only a 128px reflection cubemap.
      context.scale(.5, .5)
      context.fillStyle = '#101322'; context.fillRect(0, 0, 1024, 512)
      const glow = context.createLinearGradient(0, 0, 0, 512)
      glow.addColorStop(0, '#b8d5ff'); glow.addColorStop(.44, '#253b60')
      glow.addColorStop(.64, '#091326'); glow.addColorStop(1, '#476694')
      context.fillStyle = glow; context.fillRect(0, 0, 1024, 512)
      context.fillStyle = '#ffffff'; context.fillRect(50, 40, 120, 290); context.fillRect(440, 70, 350, 65)
      context.fillStyle = '#b4edff'; context.fillRect(845, 160, 36, 270)
      context.fillStyle = '#538fff'; context.fillRect(890, 160, 12, 270); context.fillRect(210, 305, 340, 24)
      const texture = new THREE.CanvasTexture(studio)
      texture.mapping = THREE.EquirectangularReflectionMapping
      texture.colorSpace = THREE.SRGBColorSpace
      const generator = new THREE.PMREMGenerator(renderer)
      try { scene.environment = keep(generator.fromEquirectangular(texture)).texture }
      finally { texture.dispose(); generator.dispose() }
    }
    const ambient = new THREE.HemisphereLight(0xdde4ff, 0x11161f, 2)
    scene.add(ambient)
    const key = new THREE.DirectionalLight(0xffffff, 3.4); key.position.set(-3, 6, 7)
    const rim = new THREE.DirectionalLight(0x71ccff, 3.2); rim.position.set(6, 2, -4)
    scene.add(key, rim)
    const chrome = keep(new THREE.MeshStandardMaterial({ color: 0xcfe3ff, metalness: .93, roughness: .19, envMapIntensity: 1.5 }))
    const graphite = keep(new THREE.MeshStandardMaterial({ color: 0x19365b, metalness: .72, roughness: .28 }))
    const porcelain = keep(new THREE.MeshStandardMaterial({ color: 0xe6eaff, metalness: .62, roughness: .23 }))
    const accentMaterial = keep(new THREE.MeshPhysicalMaterial({
      color: 0x0753ce, emissive: 0x0539ad, emissiveIntensity: .35,
      metalness: .56, roughness: .2, clearcoat: 1, clearcoatRoughness: .12,
    }))
    const glass = keep(new THREE.MeshPhysicalMaterial({ color: 0x69beff, metalness: .08, roughness: .12, transparent: true, opacity: .15, depthWrite: false, side: THREE.DoubleSide }))
    const glow = keep(new THREE.MeshBasicMaterial({ color: 0x90f4ff, toneMapped: false }))
    const lineMaterial = keep(new THREE.LineBasicMaterial({ color: 0x81d8ff, transparent: true, opacity: .58, depthWrite: false }))
    const nodes: Three.Group[] = []
    const rings: Three.Mesh[] = []
    const finishes: Three.MeshStandardMaterial[] = []
    const indicators: Three.Mesh[] = []
    const sparks: Three.Mesh[] = []
    const activations: number[] = []
    let previousTime: number | undefined
    // 每块面板共用同一种着色程序，单独调节它的漆面与发光强度。
    function panelFinish() {
      const finish = keep(graphite.clone())
      finish.emissive.copy(accentMaterial.emissive)
      finishes.push(finish)
      return finish
    }
    function mesh(parent: Three.Object3D, geometry: Three.BufferGeometry, material: Three.Material) {
      const object = new THREE.Mesh(keep(geometry), material); parent.add(object); return object
    }
    function slab(parent: Three.Object3D, width: number, height: number, depth: number, material: Three.Material) {
      const r = Math.min(.16, height / 4), x = -width / 2, y = -height / 2
      const shape = new THREE.Shape()
      shape.moveTo(x + r, y); shape.lineTo(x + width - r, y)
      shape.quadraticCurveTo(x + width, y, x + width, y + r); shape.lineTo(x + width, y + height - r)
      shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height); shape.lineTo(x + r, y + height)
      shape.quadraticCurveTo(x, y + height, x, y + height - r); shape.lineTo(x, y + r)
      shape.quadraticCurveTo(x, y, x + r, y)
      const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 3, bevelSize: .035, bevelThickness: .035, curveSegments: 6, steps: 1 })
      geometry.center()
      return mesh(parent, geometry, material)
    }
    // 把玻璃面板的高光和刻字烘焙在同一张贴图上。
    function label(parent: Three.Object3D, text: string, width: number, height: number, size: number, finish?: 'disc' | 'panel') {
      const surface = document.createElement('canvas')
      surface.width = 256; surface.height = Math.round(256 * height / width)
      const ctx = surface.getContext('2d')
      if (ctx) {
        const w = surface.width, h = surface.height
        if (finish) {
          const sheen = ctx.createLinearGradient(w * .28, 0, w * .28 + h * .33, h)
          sheen.addColorStop(0, '#c9f5ff50'); sheen.addColorStop(.42, '#76caff13')
          sheen.addColorStop(.76, '#010e3b35'); sheen.addColorStop(1, '#48bcff34')
          ctx.beginPath()
          if (finish === 'disc') ctx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2)
          else if (ctx.roundRect) ctx.roundRect(2, 2, w - 4, h - 4, h * .21)
          else ctx.rect(2, 2, w - 4, h - 4)
          ctx.fillStyle = sheen; ctx.fill()
          ctx.lineWidth = 2; ctx.strokeStyle = '#b1e6ff99'; ctx.stroke()
        }
        ctx.font = `600 ${size * w / width}px -apple-system, Arial, sans-serif`
        ctx.fillStyle = '#f6fbff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.shadowColor = '#00132b'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2
        ctx.fillText(text, w / 2, h / 2, w * (finish ? .88 : .98))
      }
      const map = keep(new THREE.CanvasTexture(surface)); map.colorSpace = THREE.SRGBColorSpace
      const material = keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }))
      const face = mesh(parent, new THREE.PlaneGeometry(width, height), material)
      face.renderOrder = 1
      return face
    }
    function ring(parent: Three.Object3D, radius: number, thickness: number, material: Three.Material) {
      return mesh(parent, new THREE.TorusGeometry(radius, thickness, 8, radius < 1 ? 48 : 96), material)
    }
    function outline(parent: Three.Object3D, geometry: Three.BufferGeometry) {
      const edges = keep(new THREE.EdgesGeometry(geometry)); parent.add(new THREE.LineSegments(edges, lineMaterial))
    }
    function dial(parent: Three.Object3D, radius: number, z: number) {
      const points: number[] = []
      for (let i = 0; i < 120; i++) {
        const a = i * Math.PI / 60
        for (const r of [radius, radius - (i % 5 ? .042 : .112)]) points.push(r * Math.cos(a), r * Math.sin(a), z)
      }
      const ticks = keep(new THREE.BufferGeometry())
      ticks.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      parent.add(new THREE.LineSegments(ticks, lineMaterial))
    }
    const orb = new THREE.Group(); rig.add(orb)
    if (kind === 'hero') {
      mesh(orb, new THREE.IcosahedronGeometry(1.03, 5), chrome)
      for (let i = 0; i < 3; i++) {
        const hoop = ring(rig, 1.65 + i * .38, i === 0 ? .12 : .065, i === 1 ? accentMaterial : chrome)
        hoop.rotation.set(.7 + i * .5, -.6 + i * .55, i * .8)
        rings.push(hoop)
      }
      const core = ring(orb, 1.05, .035, glow); core.rotation.x = Math.PI / 2
      for (let i = 0; i < 5; i++) sparks.push(mesh(rig, new THREE.SphereGeometry(i === 0 ? .18 : .07, 20, 16), i === 0 ? porcelain : glow))
    } else if (kind === 'foundation') {
      for (let i = 0; i < 3; i++) {
        const group = new THREE.Group(); rig.add(group); nodes.push(group)
        const body = slab(group, 3.6, 2.65, .16, i === 1 ? accentMaterial : graphite); body.rotation.x = -Math.PI / 2
        const edge = slab(group, 3.57, 2.62, .025, chrome); edge.rotation.x = -Math.PI / 2; edge.position.y = -.125
        const title = label(group, ['IDENTITY / RBAC', 'SERVICES', 'APPLICATION'][i]!, 2.55, .45, .29); title.rotation.x = -Math.PI / 2; title.position.set(0, .14, .87)
        for (let j = 0; j < 3; j++) {
          const block = slab(group, .72, .7, .16, j === i ? accentMaterial : chrome); block.rotation.x = -Math.PI / 2; block.position.set((j - 1) * .95, .19, -.35)
          if (j === i) {
            const strip = mesh(group, new THREE.BoxGeometry(.4, .024, .012), glow)
            strip.position.set(block.position.x, .19, .04)
            indicators.push(strip)
          }
        }
      }
    } else if (kind === 'agent') {
      const crystal = new THREE.IcosahedronGeometry(.87, 0)
      mesh(orb, crystal, accentMaterial); outline(orb, crystal)
      const inner = ring(orb, 1.13, .045, chrome); inner.rotation.x = .5
      const pulseRing = ring(orb, 1.04, .012, glow); pulseRing.rotation.x = .5
      const outer = ring(rig, 2.48, .021, chrome); outer.position.z = -.77
      dial(rig, 2.38, -.77)
      ;['SKILL', 'TOOL', 'MCP', 'AGENT'].forEach(name => {
        const node = new THREE.Group(); rig.add(node); nodes.push(node)
        slab(node, 1.24, .76, .16, panelFinish())
        const text = label(node, name, 1.24, .76, .22, 'panel'); text.position.z = .12
        const led = mesh(node, new THREE.BoxGeometry(.36, .025, .01), glow); led.position.set(0, -.235, .13)
        indicators.push(led)
      })
    } else if (kind === 'models') {
      const disk = mesh(orb, new THREE.CylinderGeometry(1, 1, .24, 64), chrome); disk.rotation.x = Math.PI / 2
      const face = mesh(orb, new THREE.CircleGeometry(.91, 64), accentMaterial); face.position.z = .14
      const text = label(orb, 'LLM', 1.82, 1.82, .42, 'disc'); text.position.z = .16
      dial(orb, 1.23, .06)
      const modelOrbit = ring(rig, 2.45, .025, chrome)
      modelOrbit.position.z = -.65
      rings.push(modelOrbit)
      ;['GPT', 'Claude', 'Gemini', 'Qwen', 'DeepSeek', 'GLM', 'Kimi', 'MiniMax'].forEach(name => {
        const node = new THREE.Group(); rig.add(node); nodes.push(node)
        const disc = mesh(node, new THREE.CylinderGeometry(.6, .6, .22, 40), chrome); disc.rotation.x = Math.PI / 2
        const face = mesh(node, new THREE.CircleGeometry(.56, 40), panelFinish()); face.position.z = .125
        const text = label(node, name, 1.12, 1.12, .195, 'disc'); text.position.z = .145
        const trim = ring(node, .58, .022, chrome); trim.position.z = .125
      })
    } else {
      const box = new THREE.BoxGeometry(3.15, 3.2, 2.65)
      mesh(rig, box, glass); outline(rig, box)
      for (const y of [-1.64, 1.64]) {
        const frame = slab(rig, 3.3, 2.8, .15, graphite); frame.rotation.x = -Math.PI / 2; frame.position.y = y
        const rim = slab(rig, 3.32, 2.82, .025, chrome); rim.rotation.x = -Math.PI / 2; rim.position.y = y - .1
      }
      ;['> python', '$ curl', '{ ENV }'].forEach((name, i) => {
        const node = new THREE.Group(); rig.add(node); nodes.push(node)
        slab(node, 2.1, .56, .09, i === 1 ? accentMaterial : graphite)
        const text = label(node, name, 2.1, .56, .235, 'panel'); text.position.z = .085
      })
      const title = label(rig, 'E2B', 1.1, .2, .175); title.position.set(0, 1.64, 1.445)
    }
    // 连线与光点分别合批，逐帧只更新坐标和顶点透明度。
    function dynamicGeometry(count: number) {
      const geometry = keep(new THREE.BufferGeometry())
      const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage)
      const color = new THREE.BufferAttribute(new Float32Array(count * 4).fill(1), 4).setUsage(THREE.DynamicDrawUsage)
      geometry.setAttribute('position', position)
      geometry.setAttribute('color', color)
      return { geometry, position, color }
    }
    function createSignals() {
      const sandbox = kind === 'sandbox'
      const count = sandbox ? 12 : nodes.length
      const points = dynamicGeometry(count)
      const links = sandbox ? undefined : dynamicGeometry(count * 2)
      if (links) {
        const material = keep(lineMaterial.clone())
        material.vertexColors = true
        const wires = new THREE.LineSegments(links.geometry, material)
        wires.frustumCulled = false
        rig.add(wires)
      }
      const sprite = document.createElement('canvas')
      sprite.width = sprite.height = 64
      const ctx = sprite.getContext('2d')
      if (ctx) {
        const halo = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        halo.addColorStop(0, '#ffffff'); halo.addColorStop(.15, '#cfffff')
        halo.addColorStop(.25, '#50dfffaa'); halo.addColorStop(1, '#007aff00')
        ctx.fillStyle = halo
        ctx.fillRect(0, 0, 64, 64)
      }
      const map = keep(new THREE.CanvasTexture(sprite))
      map.colorSpace = THREE.SRGBColorSpace
      const material = keep(new THREE.PointsMaterial({
        size: sandbox ? .78 : 1.3, map, vertexColors: true, transparent: true,
        depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      }))
      const lights = new THREE.Points(points.geometry, material)
      lights.frustumCulled = false
      rig.add(lights)
      return (time: number, p: number) => {
        for (let i = 0; i < count; i++) {
          if (links) {
            const { x, y, z } = nodes[i]!.position
            const strength = activations[i]!
            const start = (kind === 'models' ? 1.04 : .76) / Math.hypot(x, y)
            links.position.setXYZ(i * 2, x * start, y * start, 0)
            links.position.setXYZ(i * 2 + 1, x, y, z)
            links.color.setW(i * 2, strength)
            links.color.setW(i * 2 + 1, strength * .6)
            const phase = (time * .46 + i * .23 + p * .3) % 1
            const t = phase * .75
            const distance = start + (1 - start) * t
            points.position.setXYZ(i, x * distance, y * distance, z * t)
            points.color.setW(i, strength * Math.sin(phase * Math.PI))
          } else {
            const angle = i * 2.4 + time * .3
            const phase = (i / count + time * .1 + p) % 1
            points.position.setXYZ(i, Math.cos(angle) * 1.32, phase * 2.8 - 1.4, Math.sin(angle) * 1.1)
            points.color.setW(i, Math.sin(phase * Math.PI))
          }
        }
        if (links) links.position.needsUpdate = links.color.needsUpdate = true
        points.position.needsUpdate = points.color.needsUpdate = true
      }
    }
    const updateSignals = kind === 'agent' || kind === 'models' || kind === 'sandbox' ? createSignals() : undefined
    return {
      resize(width, height) {
        if (disposed || width <= 0 || height <= 0 || (width === renderWidth && height === renderHeight)) return
        renderWidth = width
        renderHeight = height
        aspect = width / height; camera.aspect = aspect; camera.updateProjectionMatrix(); renderer.setSize(width, height, false)
      },
      render(progress, time, pointerX, pointerY, selection = 0) {
        if (disposed) return
        const p = THREE.MathUtils.smoothstep(progress, 0, 1)
        // 时间来自可见场景的 RAF；暂停/减少动态效果时固定，不累加离屏时间。
        const delta = previousTime === undefined ? 0 : Math.max(0, Math.min(time - previousTime, .05))
        previousTime = time
        const response = delta > 0 ? 1 - Math.exp(-delta * 10) : 1
        const activation = (index: number, active: boolean) => {
          const target = active ? 1 : 0
          const value = THREE.MathUtils.lerp(activations[index] ?? target, target, response)
          activations[index] = value
          const finish = finishes[index]!
          finish.color.lerpColors(graphite.color, accentMaterial.color, value)
          finish.roughness = THREE.MathUtils.lerp(graphite.roughness, accentMaterial.roughness, value)
          finish.metalness = THREE.MathUtils.lerp(graphite.metalness, accentMaterial.metalness, value)
          finish.emissiveIntensity = value * .6
          return value
        }
        // 轻移棚灯反射，沿金属倒角掠过，保持面板字面明暗稳定。
        scene.environmentRotation.y = .32 * Math.sin(time * .27) + pointerX * .18 + p * .35
        rim.position.set(6, 2 + Math.sin(time * .52) * 2 + pointerY, -4 + p * 2)
        rig.position.y = Math.sin(time * .65) * .07
        rig.rotation.set(.04 + pointerY * .09, pointerX * .16, Math.sin(time * .25) * .015)
        orb.rotation.y = p * .9 + time * .16
        if (kind === 'hero') {
          rig.rotation.y += -.28 + p * .75
          rings.forEach((hoop, i) => {
            hoop.rotation.x = .65 + i * .5 + p * .8 + Math.sin(time * .28 + i) * .13
            hoop.rotation.y = -.65 + i * .55 + time * .065 * (i % 2 ? 1 : -1)
            hoop.rotation.z = i * .8 + p * .55 + Math.sin(time * .35 + i) * .1
          })
          sparks.forEach((spark, i) => {
            const a = i * 1.25 + time * .16 + p
            spark.position.set(Math.cos(a) * 2.5, Math.sin(a) * 1.8, Math.sin(a + 1) * 1.4)
          })
        } else if (kind === 'foundation') {
          rig.rotation.y += -.5 + p * .55 + Math.sin(time * .4) * .07
          rig.rotation.x = .32 + pointerY * .09
          nodes.forEach((node, i) => {
            node.position.y = (i - 1) * (.48 + p * 1.02) + Math.sin(time * .85 + i * .8) * .045
            node.rotation.y = (i - 1) * p * .1 + Math.sin(time * .45 + i) * .035
            indicators[i]!.scale.x = .76 + .24 * Math.sin(time * 2 - i * 1.2 + p * Math.PI)
          })
        } else if (kind === 'agent') {
          rig.rotation.y += -.15 + p * .3
          nodes.forEach((node, i) => {
            const active = i === 3 || Boolean(selection & (1 << i))
            const emphasis = activation(i, active)
            const a = i * Math.PI / 2 + .3 + Math.sin(time * .35) * .13
            const radius = 1.9 + p * .65 + Math.sin(time * .7 + i) * .05
            node.position.set(Math.cos(a) * radius, Math.sin(a) * radius * .82, Math.sin(p * Math.PI + i + time * .5) * .15 + emphasis * .12)
            node.rotation.y = pointerX * -.1 + Math.sin(time * .45 + i) * .055
            node.scale.setScalar(1 + emphasis * .035)
            indicators[i]!.visible = emphasis > .01
            indicators[i]!.scale.x = emphasis
          })
        } else if (kind === 'models') {
          rig.rotation.y += -.6 + p * .4 + Math.sin(time * .3) * .07
          rig.rotation.x = .35 + pointerY * .07
          // 轨道缓慢公转，标签保持正向；选中节点平滑前浮，不挤动页面布局。
          nodes.forEach((node, i) => {
            const a = i / 8 * Math.PI * 2 + p * .45 + time * .055
            const emphasis = activation(i, selection === i)
            node.position.set(Math.cos(a) * 2.45, Math.sin(a) * 2.45, Math.sin(a) * .32 + emphasis * .48)
            node.scale.setScalar(1 + emphasis * .12)
            node.rotation.y = -.65 * rig.rotation.y + Math.sin(time * .5 + i) * .06
            node.rotation.x = -.65 * rig.rotation.x
          })
          orb.rotation.set(0, 0, 0)
          orb.scale.setScalar(1 + Math.sin(time * .8) * .015)
        } else {
          rig.rotation.y += -.55 + p * .85 + Math.sin(time * .4) * .12
          rig.rotation.x = .16 + pointerY * .07
          nodes.forEach((node, i) => {
            node.position.set(Math.sin(p * Math.PI + i + time * .5) * .13, (i - 1) * .85 + Math.sin(time * .8 + i) * .055, .1 + Math.sin(p * Math.PI) * .25)
            node.rotation.y = (i - 1) * .06 + Math.sin(time * .45 + i) * .04
          })
        }
        updateSignals?.(time, p)
        const distance = (kind === 'hero' ? 10.6 : kind === 'foundation' ? 10 : 11.7) * Math.max(1, .9 / Math.max(aspect, .3))
        camera.position.set(0, kind === 'foundation' ? 4.8 : .55, distance)
        camera.lookAt(0, 0, 0)
        renderer.render(scene, camera)
      },
      dispose,
    }
  } catch (error) { dispose(); throw error }
}
