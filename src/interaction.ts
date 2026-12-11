import * as THREE from 'three';

export type ModelTool = 'view' | 'translate' | 'rotate' | 'scale';
export const wrapDegrees = (degrees:number) => ((degrees+180)%360+360)%360-180;
export function lightDirection(azimuth:number,elevation:number) {
  const az=THREE.MathUtils.degToRad(azimuth),el=THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
}
export function lightAngles(direction:THREE.Vector3) {
  const n=direction.clone().normalize();
  const elevation=THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(n.y,-1,1)));
  return {azimuth:wrapDegrees(THREE.MathUtils.radToDeg(Math.atan2(n.x,n.z))),elevation:THREE.MathUtils.clamp(elevation,5,85)};
}
/**
 * Light direction under a pointer ray, on a sphere of `radius` around `center`.
 * `front` keeps the hemisphere that faces the camera (or the far one for back light).
 * Outside the sphere's outline the light stays on the rim, nearest to the pointer.
 */
export function pointerLightDirection(ray:THREE.Ray,center:THREE.Vector3,radius:number,front=true) {
  const toCenter=center.clone().sub(ray.origin),along=toCenter.dot(ray.direction);
  const closest=ray.origin.clone().addScaledVector(ray.direction,along),miss=closest.distanceTo(center);
  if(miss>=radius){
    // On the rim: where the ray crosses the plane through the centre facing the camera.
    const axis=ray.origin.clone().sub(center).normalize(),facing=ray.direction.dot(axis);
    const out=Math.abs(facing)>1e-6?ray.origin.clone().addScaledVector(ray.direction,-ray.origin.clone().sub(center).dot(axis)/facing).sub(center):closest.sub(center);
    out.addScaledVector(axis,-out.dot(axis));if(out.lengthSq()<1e-12)out.set(0,1,0);
    return out.normalize();
  }
  const half=Math.sqrt(radius*radius-miss*miss);
  const hit=ray.origin.clone().addScaledVector(ray.direction,front?along-half:along+half);
  return hit.sub(center).normalize();
}
export function screenTranslation(cameraRotation:THREE.Quaternion,dx:number,dy:number,visibleHeight:number,viewportHeight:number) {
  return new THREE.Vector3(dx,-dy,0).multiplyScalar(visibleHeight/Math.max(1,viewportHeight)).applyQuaternion(cameraRotation);
}
export function dragModelRotation(start:THREE.Quaternion,cameraRotation:THREE.Quaternion,dx:number,dy:number,viewportHeight:number) {
  const angle=Math.hypot(dx,dy)*Math.PI/Math.max(160,viewportHeight);
  if(!angle)return start.clone();
  const axis=new THREE.Vector3(dy,dx,0).normalize().applyQuaternion(cameraRotation);
  return new THREE.Quaternion().setFromAxisAngle(axis,angle).multiply(start).normalize();
}
export const dragUniformScale=(start:number,dx:number,dy:number)=>THREE.MathUtils.clamp(start*Math.exp((dx-dy)*0.006),0.1,5);
