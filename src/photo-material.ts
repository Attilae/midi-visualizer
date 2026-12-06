import { defaultMode, modeFor, zoneOrder } from './zone-modes';
import * as THREE from 'three';
import type { SceneManifest } from '../shared/schema';
import { canvas, polygonPath } from './images';
export function regionTextures(manifest: SceneManifest) {
  const scale = 768 / Math.max(manifest.width, manifest.height),
    width = Math.max(1, Math.round(manifest.width * scale)),
    height = Math.max(1, Math.round(manifest.height * scale));
  const buffers = [
    new Uint8ClampedArray(width * height * 4),
    new Uint8ClampedArray(width * height * 4),
  ];
  manifest.regions.forEach((r, i) => {
    const mask = canvas(width, height),
      ctx = mask.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = 'white';
    ctx.filter = 'blur(2px)';
    polygonPath(ctx, r.polygon, width, height);
    ctx.fill();
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let p = 0; p < width * height; p++)
      buffers[Math.floor(i / 4)][p * 4 + (i % 4)] = data[p * 4 + 3];
  });
  return buffers.map((buffer) => {
    // Raw RGBA channels are independent masks, not premultiplied color/alpha.
    const t = new THREE.DataTexture(new Uint8Array(buffer.buffer), width, height);
    t.flipY = true;
    t.needsUpdate = true;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return t;
  });
}
export function modeTexture(manifest: SceneManifest) {
  const scale = 768 / Math.max(manifest.width, manifest.height);
  const mask = canvas(
    Math.max(1, Math.round(manifest.width * scale)),
    Math.max(1, Math.round(manifest.height * scale)),
  );
  const ctx = mask.getContext('2d')!;
  const colors = {
    living: '#000000',
    matter: '#808080',
    particles: '#ffffff',
    isometric: '#ffffff',
    mesh: '#ffffff',
    pattern: '#ffffff',
    geometric: '#ffffff',
    plotter: '#ffffff',
    'fracture-grid': '#ffffff',
    'line-art': '#ffffff',
  };
  ctx.fillStyle = colors[defaultMode(manifest)];
  ctx.fillRect(0, 0, mask.width, mask.height);
  for (const { r } of zoneOrder(manifest)) {
    ctx.fillStyle = colors[modeFor(manifest, r)];
    polygonPath(ctx, r.polygon, mask.width, mask.height);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(mask);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
const vertex = `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const fragment = `
precision highp float;
uniform sampler2D uModes; uniform sampler2D uImage; uniform sampler2D uMaskA; uniform sampler2D uMaskB;
uniform float uKind[6]; uniform float uStrength[6]; uniform float uDrive[6]; uniform float uPhase[6];
uniform vec2 uPivot[6]; uniform vec2 uSpring[6]; uniform vec2 uFlow[6]; uniform vec2 uExtent[6];
uniform vec4 uImpulse[12]; uniform float uAge[12];
uniform float uTime; uniform float uWind; uniform bool uOriginal;
varying vec2 vUv;
float regionMask(int i,vec4 a,vec4 b){if(i==0)return a.r;if(i==1)return a.g;if(i==2)return a.b;if(i==3)return a.a;if(i==4)return b.r;return b.g;}
void main(){
 if(!uOriginal && texture2D(uModes,vUv).r>.25)discard;
 vec2 p=vec2(vUv.x,1.-vUv.y);vec2 displacement=vec2(0.);float shine=0.;
 vec4 ma=texture2D(uMaskA,vUv),mb=texture2D(uMaskB,vUv);float protectedArea=0.;
 for(int i=0;i<6;i++){if(uKind[i]<.5)protectedArea=max(protectedArea,regionMask(i,ma,mb));}
 for(int i=0;i<6;i++){
   float mask=regionMask(i,ma,mb);float edge=mask*smoothstep(0.,.85,mask);
   float strength=uStrength[i]*edge*(1.-protectedArea);float kind=uKind[i];
   vec2 flow=uFlow[i],crossFlow=vec2(-flow.y,flow.x);vec2 d=vec2(0.);
   float phase=uPhase[i],drive=uDrive[i];float base=.35+uWind*.8+drive;
   if(kind>.5&&kind<1.5){
     float along=dot(p,flow),across=dot(p,crossFlow);
     float wave=sin(along*55.-phase*7.+sin(across*20.)*.7)+.45*sin(along*97.-phase*11.+across*13.);
     d=flow*wave*.0038*base+crossFlow*cos(along*32.-phase*4.)*.0018*base;
     shine+=strength*wave*.018*base;
   } else if(kind>1.5&&kind<2.5){
     d=flow*(sin(phase*.4+iFloat(i))* .009+drive*.004)+crossFlow*sin(phase*.27+p.x*7.)*.002;
   } else if(kind>2.5&&kind<4.5){
     float anchor=clamp(length((p-uPivot[i])/max(uExtent[i],vec2(.04))),0.,1.);
     float flex=anchor*anchor;
     float flutter=sin(p.y*24.+phase*5.)*sin(p.x*19.-phase*3.);
     d=flex*(uSpring[i]*2.2+flow*flutter*.0025*base);
   } else if(kind>4.5){
     vec2 delta=p-uPivot[i];float radius=length(delta/max(uExtent[i],vec2(.04)));
     d=uSpring[i]*1.4+delta*sin(radius*6.-phase*6.)*drive*.022;
   }
   if(kind>.5){
     for(int j=0;j<12;j++){
       float age=uAge[j];vec2 dist=p-uImpulse[j].xy;float radius=length(dist);
       float ring=sin(radius*85.-age*12.)*exp(-radius*8.)*exp(-age*2.7)*uImpulse[j].z;
       if(age>=0.&&age<3.5)d+=normalize(dist+vec2(.0001))*ring*.008;
     }
   }
   displacement+=d*strength;
 }
 if(uOriginal){displacement=vec2(0.);shine=0.;}
 displacement=clamp(displacement,vec2(-.022),vec2(.022));
 vec2 samplePoint=clamp(p+displacement,vec2(.001),vec2(.999));
 vec4 color=texture2D(uImage,vec2(samplePoint.x,1.-samplePoint.y));
 gl_FragColor=vec4(max(vec3(0.),color.rgb+shine),color.a);
 #include <colorspace_fragment>
}`.replace('iFloat(i)', 'float(i)');
export function photoMaterial(image: THREE.Texture, masks: THREE.Texture[], modes: THREE.Texture) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uModes: { value: modes },
      uImage: { value: image },
      uMaskA: { value: masks[0] },
      uMaskB: { value: masks[1] },
      uKind: { value: new Float32Array(6).fill(-1) },
      uStrength: { value: new Float32Array(6) },
      uDrive: { value: new Float32Array(6) },
      uPhase: { value: new Float32Array(6) },
      uPivot: { value: Array.from({ length: 6 }, () => new THREE.Vector2()) },
      uSpring: { value: Array.from({ length: 6 }, () => new THREE.Vector2()) },
      uFlow: { value: Array.from({ length: 6 }, () => new THREE.Vector2(1, 0)) },
      uExtent: { value: Array.from({ length: 6 }, () => new THREE.Vector2(1, 1)) },
      uImpulse: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
      uAge: { value: new Float32Array(12).fill(-1) },
      uTime: { value: 0 },
      uWind: { value: 0 },
      uOriginal: { value: false },
    },
  });
}
export function grainMaterial(image: THREE.Texture, aspect: number, streak = false) {
  const fragment = streak
    ? `varying vec2 vSource; varying float vAlpha; uniform sampler2D uImage;void main(){vec4 c=texture2D(uImage,vSource);gl_FragColor=vec4(c.rgb,c.a*vAlpha*.42);#include <colorspace_fragment>}`
    : `varying vec2 vSource; varying float vAlpha;uniform sampler2D uImage;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;vec4 c=texture2D(uImage,vSource);gl_FragColor=vec4(c.rgb,c.a*(1.-smoothstep(.28,.5,r))*vAlpha);#include <colorspace_fragment>}`;
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uImage: { value: image }, uAspect: { value: aspect }, uSize: { value: 4 } },
    vertexShader: `
 attribute vec2 sourceUv; attribute float alpha;
 uniform float uAspect;uniform float uSize;varying vec2 vSource;varying float vAlpha;
 void main(){vSource=sourceUv;vAlpha=alpha;vec3 world=vec3((position.x-.5)*2.*uAspect,(.5-position.y)*2.,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);gl_PointSize=uSize*clamp(1.+position.z*.6,.65,1.8);}`,
    fragmentShader: fragment
      .replaceAll('#include', '\n#include')
      .replaceAll('fragment>}', 'fragment>\n}'),
  });
}
