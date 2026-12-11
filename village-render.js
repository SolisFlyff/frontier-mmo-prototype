import * as THREE from 'three';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';

export function makePipeline(renderer,scene,camera){
  const composer=new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(renderer.getPixelRatio(),1.25));
  const bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.36,.36,.79);
  composer.addPass(new RenderPass(scene,camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return composer;
}

export function actorMaterial(source,tint,flash){
  const material=source.clone();
  if(tint&&material.color)material.color.lerp(new THREE.Color(tint),.19);
  if(material.isMeshStandardMaterial){
    material.roughness=THREE.MathUtils.clamp(material.roughness*.91,.38,.9);
    material.metalness=THREE.MathUtils.clamp(material.metalness+.055,0,.38);
    material.onBeforeCompile=shader=>{
      shader.uniforms.frontierFlash=flash;
      shader.fragmentShader='uniform float frontierFlash;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',[
        'float edge = pow(1.0 - max(dot(normalize(normal),normalize(vViewPosition)),0.0), 2.8);',
        'outgoingLight += vec3(0.095,0.19,0.24) * edge;',
        'outgoingLight += mix(vec3(0.55,0.02,0.012),vec3(1.5,0.68,0.46),frontierFlash) * frontierFlash * (0.22 + edge);',
        '#include <opaque_fragment>',
      ].join('\n'));
    };
    material.customProgramCacheKey=()=> 'frontier-rim-v1';
  }
  material.userData.profileTint=true;
  return material;
}

let terrainTexture;
export function terrainNormal(){
  if(terrainTexture)return terrainTexture;
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4;
    data[i]=128+18*Math.sin(x*Math.PI/8)*Math.cos(y*Math.PI/16)+8*Math.cos((x+y)*Math.PI/4);
    data[i+1]=128+17*Math.cos(x*Math.PI/16)*Math.sin(y*Math.PI/8)+8*Math.sin((x-y)*Math.PI/4);
    data[i+2]=250;
    data[i+3]=255;
  }
  terrainTexture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  terrainTexture.wrapS=terrainTexture.wrapT=THREE.RepeatWrapping;
  terrainTexture.repeat.set(96,96);
  terrainTexture.minFilter=THREE.LinearMipmapLinearFilter;
  terrainTexture.magFilter=THREE.LinearFilter;
  terrainTexture.generateMipmaps=true;
  terrainTexture.needsUpdate=true;
  return terrainTexture;
}
