import { contextBridge, ipcRenderer } from 'electron'
const inv = (c: string) => (...a: unknown[]) => ipcRenderer.invoke(c, ...a)
const on = (c: string) => (cb: (...a: any[]) => void) => { ipcRenderer.on(c, (_e, ...a) => cb(...a)) }
contextBridge.exposeInMainWorld('api', {
  getSettings: inv('settings:get'), setSettings: inv('settings:set'), verifyKey: inv('key:verify'), models: inv('models:free'),
  pickAudio: inv('audio:pick'), transcribe: inv('transcribe'), prepareAudio: inv('audio:prepare'),
  saveProject: inv('project:save'), openProject: inv('project:open'), exportDoc: inv('export'), chat: inv('ai:chat'), version: inv('app:version'), web: inv('app:web'), retenir: inv('ai:retenir'), oublier: inv('ai:oublier'), dicter: inv('ai:dicter'),
  onProgress: on('progress'),
})
