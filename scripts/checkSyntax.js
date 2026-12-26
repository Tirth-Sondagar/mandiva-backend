const fs=require('fs');const path=require('path');const{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..');let failed=0,checked=0;
function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);if(entry.isDirectory()){if(entry.name!=='node_modules')walk(full);}else if(entry.isFile()&&entry.name.endsWith('.js')){checked++;const r=spawnSync(process.execPath,['--check',full],{encoding:'utf8'});if(r.status!==0){failed++;console.error(`\nSyntax error: ${path.relative(root,full)}\n${r.stderr}`);}}}}
walk(path.join(root,'src'));walk(path.join(root,'scripts'));walk(path.join(root,'tests'));console.log(`Checked ${checked} JavaScript files. Errors: ${failed}.`);if(failed)process.exit(1);
