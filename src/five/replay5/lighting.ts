import * as T from 'three'

// Soft boxes are part of the illumination only. No photographs or HDR files.
function reflections(renderer:T.WebGLRenderer){
  const studio=new T.Scene()
  studio.background=new T.Color().setRGB(.23,.235,.26)
  const panel=new T.PlaneGeometry(1,1)
  const mats:T.MeshBasicMaterial[]=[]
  const card=(x:number,y:number,z:number,w:number,h:number,k:number,c=0xfffaf6)=>{
    const mat=new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(k),side:T.DoubleSide})
    const mesh=new T.Mesh(panel,mat)
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,1)
    mesh.up.set(0,0,1)
    mesh.lookAt(0,0,0)
    studio.add(mesh)
    mats.push(mat)
  }
  card(-2,-1.3,2.8,4.2,2.5,4.9)
  card(2.4,1.1,1.4,.84,4.3,4.7,0xdce9ff)
  card(-.55,2.6,.65,4,.37,4.8)
  card(.72,-2.1,.28,.39,3,3.6)
  card(-1.8,.13,.32,.49,2.4,.02)
  card(.3,.01,-2,7,7,.58)
  const pmrem=new T.PMREMGenerator(renderer)
  const target=pmrem.fromScene(studio,.025,.1,15)
  pmrem.dispose();panel.dispose()
  for(const mat of mats)mat.dispose()
  return target
}

/** Shadow the table from the actual opaque geometry. The nearest surface
 * determines occlusion. Higher casters use a softer, wider mip footprint.
 * Direct light shadows between objects use a separate PCF depth map. */
function ground(scene:T.Scene,renderer:T.WebGLRenderer,mobile:boolean,transparent:boolean){
  const size=mobile?512:1024
  const map=new T.WebGLRenderTarget(size,size,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const camera=new T.OrthographicCamera(-1,1,1,-1,.01,3)
  camera.position.z=1
  camera.layers.set(1)
  const mask=new T.ShaderMaterial({
    side:T.DoubleSide,
    vertexShader:`
      varying float h;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        h=p.z;
        vec2 xy=p.xy+p.z*vec2(.54,.29);
        gl_Position=vec4(xy/.405,p.z-.96,1.);
      }`,
    fragmentShader:`
      varying float h;
      void main(){
        if(h<-.0005)discard;
        float mid=smoothstep(.0025,.026,h);
        float far=smoothstep(.03,.19,h);
        gl_FragColor=vec4(1.-mid,mid-far,far,1.);
      }`,
  })
  const shader=new T.ShaderMaterial({
    depthWrite:true,
    uniforms:{map:{value:map.texture},lod:{value:mobile?-1:0},dark:{value:false},
      surface:{value:new T.Vector3(1,1,1)}},
    vertexShader:`
      varying vec2 world;
      void main(){
        world=position.xy;
        gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 world;
      uniform sampler2D map;
      uniform float lod;
      uniform bool dark;
      uniform vec3 surface;
      vec3 soft(vec2 uv,float level){
        vec2 r=exp2(level)*vec2(.00036,.00064);
        return .25*(textureLod(map,uv+r,level+lod)+textureLod(map,uv-r,level+lod)
          +textureLod(map,uv+vec2(r.y,-r.x),level+lod)
          +textureLod(map,uv-vec2(r.y,-r.x),level+lod)).rgb;
      }
      void main(){
        vec2 uv=world/.81+.5;
        float shadow=soft(uv,.6).r*.29+soft(uv,2.1).r*.18+soft(uv,3.92).r*.26+
          soft(uv,2.56).g*.32+soft(uv,4.43).g*.21+soft(uv,5.1).b*.19;
        shadow*=1.-smoothstep(.348,.404,max(abs(world.x),abs(world.y)));
        float vignette=exp(-dot(world+vec2(.12,.15),world+vec2(.12,.15))*4.05);
        vec3 base=dark?mix(vec3(.073,.082,.109),vec3(.20,.228,.273),vignette):
          mix(vec3(.778,.78,.78),vec3(.98,.967,.945),vignette);
        float noise=fract(sin(dot(gl_FragCoord.xy,vec2(31.52,74.89)))*7217.23)-.5;
        gl_FragColor=vec4(surface*base*(1.-clamp(shadow*(dark?1.06:.91),0.,.84))+.012*noise,1.);
      }`,
  })
  // The physical MuJoCo table is an infinite plane at world Z = 0.
  const plane=new T.Mesh(new T.PlaneGeometry(16,16),shader)
  if(!transparent)scene.add(plane)
  const color=new T.Color()
  return {
    update(){
      if(transparent)return
      const alpha=renderer.getClearAlpha()
      renderer.getClearColor(color)
      renderer.setClearColor(0,0)
      renderer.setRenderTarget(map)
      scene.overrideMaterial=mask
      const shadow=renderer.shadowMap.enabled
      renderer.shadowMap.enabled=false
      renderer.render(scene,camera)
      renderer.shadowMap.enabled=shadow
      scene.overrideMaterial=null
      renderer.setRenderTarget(null)
      renderer.setClearColor(color,alpha)
    },
    table(rgba?:[number,number,number,number]){
      const [r,g,b]=rgba??[.68,.68,.68]
      shader.uniforms.surface.value.set(r/.68,g/.68,b/.68)
      plane.visible=!!rgba&&rgba[3]>0
    },
    dark(enabled:boolean){shader.uniforms.dark.value=enabled},
    dispose(){
      map.dispose();mask.dispose();plane.geometry.dispose();shader.dispose()
    },
  }
}

export function lighting(scene:T.Scene,renderer:T.WebGLRenderer,mobile:boolean,transparent:boolean){
  const env=reflections(renderer)
  scene.environment=env.texture
  const key=new T.DirectionalLight(0xfffbf3,2.3)
  key.position.set(-.54,-.29,1)
  key.castShadow=true
  key.shadow.mapSize.setScalar(mobile?1024:2048)
  Object.assign(key.shadow.camera,{left:-.47,right:.47,top:.47,bottom:-.47,near:.07,far:2.5})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.000075
  key.shadow.normalBias=.00014
  key.shadow.radius=4
  key.shadow.intensity=.72
  const rim=new T.DirectionalLight(0xc8ddff,1.09)
  rim.position.set(.6,.9,.6)
  const bounce=new T.PointLight(0xfff7de,.115,1.1)
  bounce.position.set(-.26,-.19,.3)
  const edge=new T.PointLight(0xc6e6ff,.052,.94)
  edge.position.set(.29,.09,.23)
  scene.add(key,rim,bounce,edge)
  const table=ground(scene,renderer,mobile,transparent)
  renderer.toneMapping=T.NeutralToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  return {
    update:table.update,table:table.table,
    dark(enabled:boolean){
      scene.environmentIntensity=enabled?.66:.87
      renderer.toneMappingExposure=enabled?.86:.92
      renderer.setClearColor(transparent?0:(enabled?0x171c24:0xe6e4de),transparent?0:1)
      key.intensity=enabled?1.84:1.97
      rim.intensity=enabled?1.42:.98
      rim.color.setHex(enabled?0xb9d5ff:0xe4edff)
      table.dark(enabled)
    },
    dispose(){
      env.dispose();key.shadow.dispose();table.dispose()
    },
  }
}
