import { PNG } from 'pngjs'; import { readFileSync } from 'node:fs';
const [a,b]=process.argv.slice(2); const A=PNG.sync.read(readFileSync(a)),B=PNG.sync.read(readFileSync(b));
let x0=1e9,y0=1e9,x1=-1,y1=-1;
for(let y=0;y<A.height;y++)for(let x=0;x<A.width;x++){const i=(y*A.width+x)*4;if(A.data[i]!==B.data[i]||A.data[i+1]!==B.data[i+1]||A.data[i+2]!==B.data[i+2]){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}}
console.log({x0,y0,x1,y1,w:A.width,h:A.height});
