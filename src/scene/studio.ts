import * as T from 'three'

/** Approximate a white cyclorama, soft boxes and dark flags in Z-up space.
 * Build a PMREM once, so the curved covers reflect the rig as they turn. */
export function studio(scene:T.Scene, renderer:T.WebGLRenderer, mobile:boolean) {
  const width=512,height=256
  const pixels=new Uint16Array(width*height*4)
  const direction = new T.Vector3()
  const cards = [
    {aim:[-1,-1.2,1.3],size:[.72,.34],color:[5.5,5.4,5.1]},
    {aim:[.8,.8,.55],size:[.32,.77],color:[4.1,4.25,4.5]},
    {aim:[-.4,.9,.33],size:[.45,.14],color:[2.6,2.6,2.57]},
    {aim:[1.4,-1.1,.4],size:[.08,.35],color:[1.5,1.5,1.6]},
  ].map(card=>{
    const axis=new T.Vector3().fromArray(card.aim).normalize()
    const right=new T.Vector3(0,0,1).cross(axis).normalize()
    return {...card,axis,right,up:axis.clone().cross(right)}
  })
  for(let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const phi=((x+.5)/width-.5)*Math.PI*2
    const lat=((y+.5)/height-.5)*Math.PI
    direction.set(Math.cos(phi)*Math.cos(lat), Math.sin(lat), Math.sin(phi)*Math.cos(lat))
    const light=.075+.25*Math.max(0,direction.z)+.37*Math.max(0,-direction.z)
    let r=light*1.04,g=light*1.03,b=light
    for(const c of cards) {
      const d=direction.dot(c.axis)
      if (d>0 && Math.abs(direction.dot(c.right))<c.size[0]*d && Math.abs(direction.dot(c.up))<c.size[1]*d) {
        r+=c.color[0];g+=c.color[1];b+=c.color[2]
      }
    }
    const idx=(y*width+x)*4
    pixels[idx]=T.DataUtils.toHalfFloat(r)
    pixels[idx+1]=T.DataUtils.toHalfFloat(g)
    pixels[idx+2]=T.DataUtils.toHalfFloat(b)
    pixels[idx+3]=T.DataUtils.toHalfFloat(1)
  }
  const env=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.HalfFloatType)
  env.mapping=T.EquirectangularReflectionMapping
  env.needsUpdate=true
  const generator=new T.PMREMGenerator(renderer)
  const target=generator.fromEquirectangular(env)
  generator.dispose()
  env.dispose()
  scene.environment=target.texture
  scene.environmentIntensity=.94

  const lamp=new T.DirectionalLight(0xfffaf2,2.35)
  lamp.target.position.set(.3,0,.1)
  lamp.position.set(-1.18,-.49,2)
  lamp.castShadow=true
  lamp.shadow.mapSize.setScalar(mobile ? 512:1024)
  Object.assign(lamp.shadow.camera,{left:-.78,right:.78,bottom:-.75,top:.75,near:.1,far:4})
  lamp.shadow.normalBias=.002
  lamp.shadow.bias=-.00032
  lamp.shadow.radius=3.5
  lamp.shadow.intensity=.77
  lamp.shadow.camera.updateProjectionMatrix()
  const rim=new T.DirectionalLight(0xe5eeff,1.22)
  rim.position.set(1.25,1.55,1.2)
  scene.add(lamp,lamp.target,rim)
  return ()=>{target.dispose();lamp.shadow.dispose()}
}

/**
 * Rasterize the nearest shadow caster onto the table in three height bands.
 * Mip filtering yields progressively wider penumbrae for higher parts, with
 * sharp ground contact under the cup and almost no cost at display resolution.
 */
export class Ground {
  private map:T.WebGLRenderTarget
  private shadowCamera=new T.OrthographicCamera(-2,2,2,-2,.1,5)
  private mask = new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying float h;
      void main() {
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        h=p.z;
        vec2 xy=p.xy+p.z*vec2(.78,.255);
        gl_Position=vec4((xy-vec2(.4,.15))/.96,p.z-0.99,1.);
      }`,
    fragmentShader:`
      varying float h;
      void main() {
        if (h<-.0002) discard;
        float mid=smoothstep(.01,.13,h);
        float far=smoothstep(.145,.47,h);
        gl_FragColor=vec4(1.-mid,mid-far,far,1.);
      }`
  })
  private material:T.ShaderMaterial
  private color=new T.Color()
  constructor(scene:T.Scene,mobile:boolean) {
    const size=mobile ? 512:1024
    this.map=new T.WebGLRenderTarget(size,size,{generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter})
    this.shadowCamera.position.set(.3,0,2)
    this.shadowCamera.layers.set(1)
    this.material=new T.ShaderMaterial({
      uniforms:{
        shadow:{value:this.map.texture},
        lod:{value:mobile ? -1 : 0},
      },
      vertexShader:`
        varying vec2 xy;
        void main() {
          xy=position.xy;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 xy;
        uniform sampler2D shadow;
        uniform float lod;
        vec3 blur(vec2 uv, float level) {
          float radius=exp2(level)*.00058;
          vec2 o=vec2(radius, radius*.63);
          return .25*(
            textureLod(shadow,uv+o,level+lod).rgb+
            textureLod(shadow,uv-o,level+lod).rgb+
            textureLod(shadow,uv+vec2(o.y,-o.x),level+lod).rgb+
            textureLod(shadow,uv+vec2(-o.y,o.x),level+lod).rgb
          );
        }
        void main() {
          vec2 st=xy-vec2(.32,-.12);
          vec3 background=mix(vec3(.874,.871,.858), vec3(.957,.954,.938), exp(-dot(st,st)*.68));
          vec2 uv=(xy-vec2(.4,.15))/1.92+.5;
          if (all(lessThan(abs(uv-.5),vec2(.5)))) {
            float occlusion=blur(uv,1.75).r*.265 + blur(uv,3.8).g*.18 + blur(uv,5.4).b*.173;
            background*=1.-vec3(1.,.978,.915)*occlusion;
          }
          vec2 grid=abs(fract(xy*20.+.5)-.5)*.05;
          float fw=max(.0007,fwidth(length(grid)));
          float dotMask=1.-smoothstep(.0011-fw*.4,.0011+fw*.45,length(grid));
          float fade=1.-smoothstep(.38,.71,length(st*vec2(1.,.85)));
          background-=vec3(.12)*dotMask*fade*min(1.,.00125/fw);
          float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          gl_FragColor=vec4(background+(noise-.5)*.004,1.);
        }`,
    })
    const surface=new T.Mesh(new T.PlaneGeometry(64,64),this.material)
    surface.name='Workbench'
    scene.add(surface)
  }
  update(scene:T.Scene,renderer:T.WebGLRenderer) {
    const old=scene.overrideMaterial
    scene.overrideMaterial=this.mask
    renderer.setRenderTarget(this.map)
    renderer.getClearColor(this.color)
    renderer.setClearColor(0)
    renderer.shadowMap.enabled=false
    renderer.render(scene,this.shadowCamera)
    renderer.shadowMap.enabled=true
    renderer.setRenderTarget(null)
    renderer.setClearColor(this.color)
    scene.overrideMaterial=old
  }
  dispose() {
    this.mask.dispose()
    this.map.dispose()
  }
}
