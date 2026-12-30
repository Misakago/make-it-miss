import {defineConfig} from 'vite'
import {report} from './tools/summary.ts'
export default defineConfig({
  define:{__TRIAL_SUMMARY__:JSON.stringify(report)},
  server:{
    fs:{deny:['.env', '.env.*', '**/env.txt', '**/*.env', '**/*.{crt,pem,key}', '**/.git/**', '**/.tmp/**', '**/.local/**']},
    watch:{ignored:['**/.tmp/**','**/env.txt','**/experiments/paired/**','**/.render/**','**/five/runs/**']},
  },
  optimizeDeps:{ include:['three'],exclude:['@mujoco/mujoco'] },
  worker:{format:'es'},
  build:{target:'es2022',assetsInlineLimit:1024,chunkSizeWarningLimit:720,
    rolldownOptions:{input:{main:'index.html',five:'five/index.html',dots:'five/dots/index.html',miss:'five/miss/index.html'},output:{codeSplitting:{
      groups:[
        {name:'engine',test:/node_modules[\\/]three[\\/]/},
        {name:'material',test:/node_modules[\\/](@material|lit|lit-html|lit-element|@lit)[\\/]/},
      ],
    }}},
  },
})
