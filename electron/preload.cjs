'use strict';
/** Exposes a minimal, explicit API to the page (no Node.js access in the renderer). */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('endodjNative', {
  platform: process.platform,
  /** @returns {Promise<{root: string|null, files: {path,name,size,lastModified,relativePath}[]} | null>} */
  pickFolder: () => ipcRenderer.invoke('endodj:pick-folder'),
  pickFiles: () => ipcRenderer.invoke('endodj:pick-files'),
  rescan: () => ipcRenderer.invoke('endodj:rescan'),
  visuals: {
    /** @returns {Promise<{id, label, width, height, primary, current}[]>} */
    displays: () => ipcRenderer.invoke('endodj:displays'),
    open: (displayId) => ipcRenderer.invoke('endodj:visuals-open', displayId),
    close: () => ipcRenderer.invoke('endodj:visuals-close'),
    /** from the visuals window itself */
    setFullscreen: (on) => ipcRenderer.invoke('endodj:visuals-fullscreen', on),
    onClosed: (cb) => {
      const fn = () => cb();
      ipcRenderer.on('endodj:visuals-closed', fn);
      return () => ipcRenderer.removeListener('endodj:visuals-closed', fn);
    },
  },
  /** @returns {Promise<ArrayBuffer>} */
  readFile: (path) => ipcRenderer.invoke('endodj:read-file', path),
  exists: (path) => ipcRenderer.invoke('endodj:exists', path),
  midi: {
    /** @returns {Promise<{inputs: string[], outputs: string[], error: string|null, input: string|null, output: string|null}>} */
    state: () => ipcRenderer.invoke('endodj:midi-state'),
    /** name '' = disconnect, undefined = pick the controller automatically */
    open: (name) => ipcRenderer.invoke('endodj:midi-open', name),
    send: (bytes) => ipcRenderer.send('endodj:midi-send', bytes),
    onMessage: (cb) => {
      const fn = (_e, msg) => cb(msg);
      ipcRenderer.on('endodj:midi-message', fn);
      return () => ipcRenderer.removeListener('endodj:midi-message', fn);
    },
    onPorts: (cb) => {
      const fn = (_e, state) => cb(state);
      ipcRenderer.on('endodj:midi-ports', fn);
      return () => ipcRenderer.removeListener('endodj:midi-ports', fn);
    },
  },
  spotify: {
    /** opens Spotify's login in the browser; @returns {Promise<{query: string, redirectUri: string}>} */
    authorize: (url) => ipcRenderer.invoke('endodj:spotify-auth', url),
  },
  updates: {
    /** @returns {Promise<{status, version, percent, error, current}>} */
    state: () => ipcRenderer.invoke('endodj:update-state'),
    check: () => ipcRenderer.invoke('endodj:update-check'),
    install: () => ipcRenderer.invoke('endodj:update-install'),
    /** @returns {() => void} unsubscribe */
    onChange: (cb) => {
      const fn = (_e, state) => cb(state);
      ipcRenderer.on('endodj:update', fn);
      return () => ipcRenderer.removeListener('endodj:update', fn);
    },
  },
});
