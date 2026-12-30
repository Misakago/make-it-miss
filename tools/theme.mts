/** Rebuild the local Material 3 color roles with node --import tsx tools/theme.mts */
import {Hct,TonalPalette,argbFromHex,hexFromArgb,SchemeVibrant} from '@material/material-color-utilities'
import {writeFileSync} from 'node:fs'
const seed=Hct.fromInt(argbFromHex('#1547ef'))
const neutral=TonalPalette.fromHueAndChroma(seed.hue,3)
const accent=TonalPalette.fromHueAndChroma(seed.hue,18)
const roles=(dark:boolean,high=false)=>{
  const scheme=new SchemeVibrant(seed,dark,high?1:0)
  const colors:Record<string,number>={}
  for(const name of [
    'primary','onPrimary','primaryContainer','onPrimaryContainer','secondary','onSecondary','secondaryContainer','onSecondaryContainer',
    'tertiary','onTertiary','tertiaryContainer','onTertiaryContainer','surface','surfaceTint','surfaceBright','surfaceDim','onSurface','onSurfaceVariant','surfaceVariant',
    'surfaceContainerLowest','surfaceContainerLow','surfaceContainer','surfaceContainerHigh','surfaceContainerHighest',
    'inverseSurface','inverseOnSurface','inversePrimary','background','onBackground','outline','outlineVariant',
    'error','errorContainer','onError','onErrorContainer','scrim','shadow'
  ] as const)colors[name]=scheme[name]
  if(!high)Object.assign(colors,{
    primary:dark?scheme.primary:seed.toInt(),secondaryContainer:accent.tone(dark?30:90),onSecondaryContainer:accent.tone(dark?92:20),
    surface:neutral.tone(dark?6:99),surfaceContainerLowest:neutral.tone(dark?4:100),surfaceContainerLow:neutral.tone(dark?10:97),
    surfaceContainer:neutral.tone(dark?12:94),surfaceContainerHigh:neutral.tone(dark?17:92),surfaceContainerHighest:neutral.tone(dark?22:90),
  })
  return ':root {\n'+Object.entries(colors).map(([name,value])=>'  --md-sys-color-'+name.replace(/[A-Z]/g,s=>'-'+s.toLowerCase())+': '+hexFromArgb(value)+';').join('\n')+'\n}\n'
}
const theme='/* Generated from tools/theme.mts */\n'+roles(false)+
 '@media(prefers-color-scheme:dark){\n'+roles(true)+'}\n'+
 '@media(prefers-contrast:more){\n'+roles(false,true)+'}\n'+
 '@media(prefers-contrast:more) and (prefers-color-scheme:dark){\n'+roles(true,true)+'}\n'
writeFileSync('src/theme.css',theme)
