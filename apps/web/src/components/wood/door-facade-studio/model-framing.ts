import * as THREE from 'three';

// Project each corner onto the camera axes. Fit the depth of that corner as
// well as its horizontal and vertical extent, even in a narrow viewport.
export function fitModel(camera:THREE.PerspectiveCamera,target:THREE.Vector3,box:THREE.Box3) {
  if (box.isEmpty() || !(camera.aspect>0)) return;
  const center=box.getCenter(new THREE.Vector3());
  const direction=camera.position.clone().sub(target);
  if (!direction.lengthSq()) direction.set(1,0.55,1);
  direction.normalize();
  const right=new THREE.Vector3().crossVectors(camera.up,direction);
  if (!right.lengthSq()) right.set(1,0,0);
  right.normalize();
  const up=new THREE.Vector3().crossVectors(direction,right);
  const tan=Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()/2));
  let distance=1;
  for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
    const p=new THREE.Vector3(x,y,z).sub(center);
    const reach=Math.max(Math.abs(p.dot(right))/camera.aspect,Math.abs(p.dot(up)));
    distance=Math.max(distance,p.dot(direction)+reach*1.13/tan+camera.near);
  }
  if (!Number.isFinite(distance)) return;
  target.copy(center);
  camera.position.copy(center).addScaledVector(direction,distance);
  camera.far=Math.max(50000,distance*4);
  camera.updateProjectionMatrix();
  camera.lookAt(center);
  camera.updateMatrixWorld();
}

export function solidBounds(root:THREE.Object3D) {
  const box=new THREE.Box3();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(o=>{
    if (!o.userData.isOffsetGuide && (!(o instanceof THREE.Mesh) || !o.userData.isPrimaryMesh)) return;
    box.expandByObject(o);
  });
  return box.isEmpty()?box.setFromObject(root):box;
}
