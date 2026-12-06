import * as THREE from 'three';
import type { Engine } from './engine';

// Walk the same partition in image space and display space. Moving only the
// display cuts stretches the photograph continuously across adjoining cells.
export class FractureGrid {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(image: THREE.Texture, aspect: number, seed: number) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        photo: { value: image },
        clock: { value: 0 },
        drive: { value: 0 },
        motion: { value: 1 },
        seed: { value: (seed % 8191) / 8191 },
      },
      vertexShader: `
        varying vec2 p;
        void main() {
          p = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D photo;
        uniform float clock, drive, motion, seed;
        varying vec2 p;
        float hash(float n) { return fract(sin(n * 31.73 + seed * 12.) * 4375.17); }
        void main() {
          vec2 lo = vec2(0.), hi = vec2(1.), srcLo = lo, srcHi = hi;
          float id = 1.;
          float beat = clock * .47;
          float epoch = floor(beat);
          float strength = clamp(motion * (.18 + .82 * smoothstep(.12,.72,
            .5 + .5 * sin(clock * 1.08))) + drive * .55, 0., 1.);
          for (int level = 0; level < 6; level++) {
            bool horizontal = level == 0 ? true : hash(id + 8.) > .5;
            float cut = .24 + .52 * hash(id);
            float destination = mix(hash(id + epoch * 13.), hash(id + (epoch + 1.) * 13.),
              smoothstep(.12,.92,fract(beat)));
            float moved = mix(cut, .04 + .92 * destination, strength);
            vec2 edge = mix(lo, hi, moved), source = mix(srcLo, srcHi, cut);
            bool upper = horizontal ? p.y > edge.y : p.x > edge.x;
            if (horizontal) {
              if (upper) { lo.y = edge.y; srcLo.y = source.y; }
              else { hi.y = edge.y; srcHi.y = source.y; }
            } else {
              if (upper) { lo.x = edge.x; srcLo.x = source.x; }
              else { hi.x = edge.x; srcHi.x = source.x; }
            }
            id = id * 2. + float(upper);
            if (level >= 2 && hash(id + 90.) < .27) break;
          }
          vec2 local = (p-lo)/(hi-lo);
          float zoom = strength * smoothstep(.48,.98,hash(id+25.));
          vec2 sampleUV = mix(srcLo,srcHi,mix(local,vec2(.5),zoom*.74));
          sampleUV += zoom * .14 * (vec2(hash(id+3.),hash(id+5.))-.5);
          vec3 color = texture2D(photo,clamp(sampleUV,0.,1.)).rgb;
          vec2 px = max(fwidth(p),vec2(.00001));
          vec2 border = min(p-lo,hi-p)/px;
          color = mix(color,vec3(.92,.95,.90),.45*(1.-smoothstep(.12,.95,min(border.x,border.y))));
          vec2 mark = (hi-p)/px - vec2(4.);
          if (hash(id+41.) > .8 && mark.x > 0. && mark.x < 18. && mark.y > 0. && mark.y < 9.)
            color = mix(color,vec3(.48,.10,.09),.48*(1.-smoothstep(.3,1.2,mod(mark.y,3.))));
          gl_FragColor = vec4(color,1.);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(aspect * 2, 2), material);
  }

  draw(engine: Engine, reduced: boolean) {
    const u = this.mesh.material.uniforms;
    u.clock.value = reduced ? 0 : engine.time;
    u.motion.value = engine.macros.motion * (reduced ? 0.2 : 1);
    u.drive.value = Math.max(0, ...engine.states.map((s) => s.value)) * engine.macros.energy;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
