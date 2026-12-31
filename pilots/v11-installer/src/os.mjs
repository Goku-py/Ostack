import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
export function environment(env=process.env, platform=process.platform, home=os.homedir()) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  if (!['win32','linux','darwin'].includes(platform)) throw Error('Unsupported OS');
  const absolute = (value, fallback) => value && p.isAbsolute(value) ? value : fallback;
  const config = platform === 'win32' ? p.join(home,'.config') : absolute(env.XDG_CONFIG_HOME,p.join(home,'.config'));
  const stateBase = platform === 'win32' ? absolute(env.LOCALAPPDATA,p.join(home,'AppData','Local')) : absolute(env.XDG_STATE_HOME,p.join(home,'.local','state'));
  const state = p.join(stateBase,platform === 'win32' ? 'Ostack' : 'ostack');
  const legacyState = p.join(stateBase,platform === 'win32' ? 'SoftwareFactory' : 'software-factory');
  return {platform, arch:process.arch, home, config, state, legacyState, shell: env.SHELL || env.ComSpec || env.COMSPEC || 'unknown',
    codex:absolute(env.CODEX_HOME,p.join(home,'.codex')), claude:absolute(env.CLAUDE_CONFIG_DIR,p.join(home,'.claude')), agents:p.join(home,'.agents'), opencode:p.join(config,'opencode')};
}
export function executable(name, env=process.env, platform=process.platform) {
  const extensions = platform === 'win32' ? (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const dir of (env.PATH || env.Path || '').split(platform==='win32'?';':':').filter(Boolean)) {
    for (const ext of extensions) {
      const file=path.join(dir,name + (platform==='win32' ? ext.toLowerCase() : ext));
      try { fs.accessSync(file,platform==='win32'?fs.constants.F_OK:fs.constants.X_OK); if(fs.statSync(file).isFile()) return file; } catch {}
    }
  }
  return null;
}

