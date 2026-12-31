import fs from 'node:fs';
import {pack} from '../src/archive.mjs';
const destination=process.argv[2];
if(!destination) {console.error('Usage: node bin/pack-release.mjs NEW_FILE');process.exit(1);}
fs.writeFileSync(destination,pack(),{flag:'wx',mode:0o600});

