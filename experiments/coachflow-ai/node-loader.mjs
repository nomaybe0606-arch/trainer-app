// The existing workout editor uses TypeScript parameter properties. Node's strip-only
// loader cannot run it; use the already installed esbuild for this one shared module.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
const shared=new URL('../../src/lib/workoutEditSession.ts',import.meta.url).href;
registerHooks({load(url,context,next){if(url!==shared)return next(url,context);return{format:'module',shortCircuit:true,source:transformSync(readFileSync(new URL(url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code};}});
