#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
const [archive,expected,prefix,approval]=process.argv.slice(2);
if(!archive||!/^[a-f0-9]{64}$/i.test(expected||'')||!prefix||!path.isAbsolute(prefix)||approval!==expected) {
 console.error('Usage: node bootstrap.mjs PACKAGE.tgz SHA256 ABSOLUTE_PREFIX SHA256');process.exit(1);
}
const actual=crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
if(actual!==expected.toLowerCase()) {console.error('Package digest mismatch');process.exit(1);}
const candidates=[
 path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js'),
 path.resolve(path.dirname(process.execPath),'../lib/node_modules/npm/bin/npm-cli.js'),
 path.resolve(path.dirname(process.execPath),'../share/nodejs/npm/bin/npm-cli.js')
];
const npm=candidates.find(p=>fs.existsSync(p));
if(!npm) {console.error('Cannot locate npm CLI alongside Node; install Node with npm or use a trusted manual npm invocation.');process.exit(1);}
const r=spawnSync(process.execPath,[npm,'install','--global','--offline','--ignore-scripts','--no-audit','--no-fund','--prefix',prefix,path.resolve(archive)],{stdio:'inherit'});
process.exit(r.status??1);

