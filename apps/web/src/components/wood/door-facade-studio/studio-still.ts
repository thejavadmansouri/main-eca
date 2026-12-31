import * as THREE from 'three';

export type Lighting = 'day' | 'warm' | 'night';
export type Finish = 'original' | 'oak' | 'walnut' | 'white';

export function stillCamera(bounds: THREE.Box3, from: THREE.PerspectiveCamera, aspect: number) {
  const center = bounds.getCenter(new THREE.Vector3());
  const radius = Math.max(1, bounds.getSize(new THREE.Vector3()).length() / 2);
  const camera = new THREE.PerspectiveCamera(32, aspect, radius / 100, radius * 25);
  const direction = from.getWorldDirection(new THREE.Vector3()).negate();
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, aspect));
  camera.position.copy(center).addScaledVector(direction, (1.04 * radius) / Math.sin(half));
  camera.up.set(0, 1, 0).applyQuaternion(from.quaternion);
  camera.lookAt(center);
  return camera;
}

// Share the viewer's geometry and GPU context. Only preview-owned materials and lights are disposed.
export function renderStill(
  renderer: THREE.WebGLRenderer,
  root: THREE.Group,
  camera: THREE.PerspectiveCamera,
  lighting: Lighting,
  finish: Finish,
  hd: boolean,
) {
  const scene = new THREE.Scene();
  const owned: THREE.Material[] = [];
  const originalSize = renderer.getSize(new THREE.Vector2());
  const pixelRatio = renderer.getPixelRatio();
  const shadows = renderer.shadowMap.enabled;
  const bounds = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj.userData.isSelectionOutline) return;
    const clone = (mat: THREE.Material) => {
      const m = mat.clone();
      owned.push(m);
      if (m instanceof THREE.MeshStandardMaterial && obj.userData.isPrimaryMesh) {
        m.wireframe = false;
        m.emissive.set(0);
        m.transparent = false;
        m.opacity = 1;
        if (finish !== 'original') {
          m.color.set({ oak: 0xd5ad7f, walnut: 0x80523c, white: 0xece7de }[finish]);
          m.map = null;
          if (finish === 'oak' || finish === 'walnut') {
            // Part-local millimetres keep the grain scale independent of geometry UVs.
            m.onBeforeCompile = (shader) => {
              shader.vertexShader =
                'varying vec3 boardPosition;\n' +
                shader.vertexShader.replace(
                  '#include <begin_vertex>',
                  '#include <begin_vertex>\n boardPosition = position;',
                );
              shader.fragmentShader =
                'varying vec3 boardPosition;\n' +
                shader.fragmentShader.replace(
                  '#include <color_fragment>',
                  `#include <color_fragment>
                vec3 p = boardPosition;
                float band = p.x + p.z * 0.91 + 5.0*sin(p.y*0.006+p.x*0.014) + 2.0*sin(p.y*0.009+p.z*0.019);
                float grain = sin(band*0.31+sin(band*0.053)*3.0);
                float pore = pow(0.5+0.5*sin(1.67*band+grain),8.0);
                diffuseColor.rgb *= 0.98 + 0.08*grain + 0.09*sin(band*0.044) - 0.14*pore;
                `,
                );
            };
          }
          m.roughness = finish === 'white' ? 0.34 : 0.65;
        }
      }
      return m;
    };
    const mesh = new THREE.Mesh(
      obj.geometry,
      Array.isArray(obj.material) ? obj.material.map(clone) : clone(obj.material),
    );
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(obj.matrixWorld);
    mesh.updateMatrixWorld(true);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    bounds.expandByObject(mesh);
  });
  if (bounds.isEmpty()) throw Error('اول یک قطعه را نمایش بده.');
  const center = bounds.getCenter(new THREE.Vector3());
  const size = Math.max(bounds.getSize(new THREE.Vector3()).length(), 1);
  const dark = lighting === 'night';
  const warm = lighting === 'warm';
  scene.background = new THREE.Color(dark ? 0x182232 : warm ? 0xf1dfc9 : 0xe7edf4);
  const plane = new THREE.PlaneGeometry(size * 20, size * 20);
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.18 });
  const floor = new THREE.Mesh(plane, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(center.x, bounds.min.y - 0.1, center.z);
  floor.receiveShadow = true;
  scene.add(floor);
  const key = new THREE.DirectionalLight(warm ? 0xffd19e : 0xfff8ec, dark ? 2 : 2.4);
  key.position.copy(center).addScaledVector(new THREE.Vector3(-1, 2, 1.5), size);
  key.target.position.copy(center);
  key.castShadow = true;
  key.shadow.mapSize.set(hd ? 1024 : 512, hd ? 1024 : 512);
  Object.assign(key.shadow.camera, {
    left: -size,
    right: size,
    top: size,
    bottom: -size,
    near: size * 0.01,
    far: size * 6,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = size * 0.00045;
  scene.add(
    key,
    key.target,
    new THREE.HemisphereLight(dark ? 0xadcaff : 0xffffff, 0xc7ae98, dark ? 0.85 : 1.45),
  );
  const rim = new THREE.DirectionalLight(0xbad8ff, dark ? 2.4 : 1);
  rim.position.set(2, 1, -1);
  scene.add(rim);
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(hd ? 1280 : 800, hd ? 720 : 450, false);
    renderer.shadowMap.enabled = true;
    renderer.render(scene, stillCamera(bounds, camera, 16 / 9));
    const data = renderer.domElement.toDataURL('image/png');
    if (!data.startsWith('data:image/png')) throw Error('تصویر ذخیره نشد.');
    return data;
  } finally {
    renderer.shadowMap.enabled = shadows;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(originalSize.x, originalSize.y, false);
    key.shadow.dispose();
    plane.dispose();
    floorMat.dispose();
    owned.forEach((m) => m.dispose());
  }
}
