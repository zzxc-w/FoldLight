import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {lightDirection,lightAngles,pointerLightDirection,screenTranslation,dragModelRotation,dragUniformScale} from '../src/interaction.ts';
test('the light stays under the pointer on the light sphere, on its starting hemisphere',()=>{
  const center=new THREE.Vector3(.4,-.2,.1),radius=2;
  for(const origin of [new THREE.Vector3(0,1,9),new THREE.Vector3(-7,3,-5)]){
    for(const front of [true,false])for(const target of [new THREE.Vector3(1,.5,0),new THREE.Vector3(-.3,1.2,.4)]){
      const ray=new THREE.Ray(origin,target.clone().add(center).sub(origin).normalize());
      const d=pointerLightDirection(ray,center,radius,front);
      assert.ok(Math.abs(d.length()-1)<1e-9);
      const p=center.clone().addScaledVector(d,radius);
      // The sphere point lies on the pointer ray: no offset between finger and handle.
      assert.ok(ray.distanceToPoint(p)<1e-6,'handle stays under the pointer');
      const towardCamera=origin.clone().sub(center).dot(d)>0;assert.equal(towardCamera,front);
    }
  }
});
test('outside the light sphere the direction rests on the rim, toward the pointer',()=>{
  const center=new THREE.Vector3(),origin=new THREE.Vector3(0,0,10);
  const ray=new THREE.Ray(origin,new THREE.Vector3(5,0,0).sub(origin).normalize());
  const d=pointerLightDirection(ray,center,1,true);
  assert.ok(d.x>.99&&Math.abs(d.z)<1e-9,'rim point lies in the view plane, toward the pointer');
  const further=pointerLightDirection(new THREE.Ray(origin,new THREE.Vector3(50,1,0).sub(origin).normalize()),center,1,true);
  assert.ok(Math.abs(further.length()-1)<1e-9&&further.x>.9);
});
test('light angle conversion wraps safely and respects the allowed hemisphere',()=>{
  for(const az of [-180,-100,0,90,179])for(const el of [5,38,85]){
    const result=lightAngles(lightDirection(az,el));assert.ok(Math.abs(result.azimuth-az)<1e-8);assert.ok(Math.abs(result.elevation-el)<1e-8);
  }
  for(const delta of [-5000,-1,0,3000]){const angles=lightAngles(pointerLightDirection(new THREE.Ray(new THREE.Vector3(0,0,10),new THREE.Vector3(delta/1000,delta/2000,-10).normalize()),new THREE.Vector3(),2,true));assert.ok(angles.azimuth>=-180&&angles.azimuth<180);assert.ok(angles.elevation>=5&&angles.elevation<=85);}
});
test('model screen-plane movement and rotation preserve camera-independent 3D math',()=>{
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,1.2,0));
  const move=screenTranslation(q,60,-30,6,600).applyQuaternion(q.clone().invert());
  assert.ok(move.distanceTo(new THREE.Vector3(.6,.3,0))<1e-9);
  const start=new THREE.Quaternion().setFromEuler(new THREE.Euler(.5,.2,.3));
  assert.ok(dragModelRotation(start,q,0,0,600).angleTo(start)<1e-6);
  const rotation=dragModelRotation(start,q,80,60,600);assert.ok(Math.abs(rotation.length()-1)<1e-9);assert.ok(rotation.angleTo(start)>.1);
});
test('uniform scaling is proportional, reversible, and bounded',()=>{
  const bigger=dragUniformScale(1,50,-30);assert.ok(bigger>1);assert.ok(Math.abs(dragUniformScale(bigger,-50,30)-1)<1e-8);
  assert.equal(dragUniformScale(1,0,0),1);assert.equal(dragUniformScale(1,10000,0),5);assert.equal(dragUniformScale(1,-10000,0),.1);
});
