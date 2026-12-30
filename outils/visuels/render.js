// Rend les visuels HTML en PNG, crée la vidéo verticale et l'image de partage du site.
// Usage : node outils/visuels/render.js <slug>
const path=require('path'),fs=require('fs'),{execSync}=require('child_process');
let pw; try{pw=require('playwright')}catch(e){pw=require('/tmp/shot/node_modules/playwright')}
(async()=>{
 const slug=process.argv[2]; const dir=path.join(__dirname,'sortie',slug);
 const opts=fs.existsSync('/usr/bin/google-chrome')?{executablePath:'/usr/bin/google-chrome'}:{};
 const b=await pw.chromium.launch(opts);
 for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.html'))){
   const html=fs.readFileSync(path.join(dir,f),'utf8'); const m=html.match(/width:(\d+)px;height:(\d+)px/);
   const p=await b.newPage({viewport:{width:+m[1],height:+m[2]}});
   await p.goto('file://'+path.join(dir,f)); await p.waitForTimeout(300);
   await p.screenshot({path:path.join(dir,f.replace('.html','.png'))}); await p.close();
 }
 await b.close();
 // vidéo 9:16 : 5 images, 4 s chacune, avec fondus
 const D=4, F=0.6, n=5; let inp='', fil='';
 for(let i=0;i<n;i++){ inp+=` -loop 1 -framerate 30 -t ${D} -i ${path.join(dir,'f'+i+'.png')}`;
   fil+=`[${i}:v]scale=1080:1920,setsar=1,fps=30,format=yuv420p[v${i}];`; }
 let last='v0', off=D-F;
 for(let i=1;i<n;i++){ fil+=`[${last}][v${i}]xfade=transition=fade:duration=${F}:offset=${off.toFixed(2)}[x${i}];`; last='x'+i; off+=D-F; }
 fil=fil.replace(/;$/,'');
 execSync(`ffmpeg -y -loglevel error${inp} -filter_complex "${fil}" -map "[${last}]" -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -movflags +faststart ${path.join(dir,'video.mp4')}`);
 // image de partage utilisée par le site
 const dest=path.join(__dirname,'..','..','images','articles'); fs.mkdirSync(dest,{recursive:true});
 execSync(`ffmpeg -y -loglevel error -i ${path.join(dir,'og.png')} -q:v 3 ${path.join(dest,slug+'.jpg')}`);
 console.log('ok',dir);
})();
