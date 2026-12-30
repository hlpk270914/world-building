// Shared starter copy for new projects. Merge project-specific controls
// before bundling. Use the result as textContent, title or aria-label.
// Never interpolate the result as HTML.
export const languages = Object.freeze(['zh-CN','en'])
export const languageNames = Object.freeze({'zh-CN':'简体中文',en:'English'})

export const strings = Object.freeze(Object.fromEntries(Object.entries({
  language: ['语言','Language'],
  changeLanguage: ['切换界面语言','Change interface language'],
  enter: ['进入场景','Enter scene'],
  playing: ['播放中','Playing'],
  loading: ['正在载入场景…','Loading scene…'],
  preparing: ['正在准备材质与光照…','Preparing materials and lighting…'],
  loadFailed: ['场景未能载入。请检查文件是否完整，然后重试。','The scene could not load. Check that all files are present, then try again.'],
  offline: ['离线模式','Offline mode'],
  noGraphics: ['无法启动 3D 画面。请确认浏览器支持硬件加速。','3D graphics are unavailable. Check that hardware acceleration is available in your browser.'],
  deviceLost: ['图形设备已断开，正在恢复画面。','The graphics connection was lost. Restoring the scene…'],
  retry: ['重试','Retry'],
  settings: ['设置','Settings'],
  controls: ['操作说明','Controls'],
  shortcuts: ['快捷键','Keyboard shortcuts'],
  tour: ['导览','Guided tour'],
  free: ['自由漫游','Free exploration'],
  backToTour: ['返回导览','Return to tour'],
  walk: ['移动','Move'],
  look: ['拖动环顾','Drag to look around'],
  zoom: ['滚轮缩放','Scroll to zoom'],
  rise: ['上升','Move up'],
  descend: ['下降','Move down'],
  interact: ['互动','Interact'],
  pause: ['暂停','Pause'],
  resume: ['继续','Resume'],
  restart: ['从头播放','Restart tour'],
  reset: ['回到起点','Reset view'],
  quality: ['画质','Graphics quality'],
  low: ['低','Low'],
  medium: ['中','Medium'],
  high: ['最高','Ultra'],
  qualityHint: ['切换画质','Change graphics quality'],
  reloadQuality: ['切换画质会重新载入场景。','Changing quality will reload the scene.'],
  graphics: ['当前显卡　{device}','Current GPU · {device}'],
  requestingGPU: ['正在请求高性能显卡…','Requesting a high-performance GPU…'],
  integrated: ['当前使用核显。如有独显，建议用它重新启动。','Using integrated graphics. If a dedicated GPU is available, try restarting with it.'],
  deviceUnknown: ['无法识别当前显卡','Current GPU unknown'],
  software: ['当前使用软件渲染，帧率可能较低。','Software rendering is active. Frame rates may be low.'],
  metrics: ['查看性能','Performance details'],
  fps: ['每秒 {value} 帧','{value} fps'],
  resolution: ['画布尺寸','Canvas size'],
  volume: ['音量','Volume'],
  enableSound: ['点击开启声音','Click to enable audio'],
  mute: ['静音','Mute'],
  unmute: ['取消静音','Unmute'],
  time: ['时间','Time of day'],
  lockTime: ['锁定天色','Lock time of day'],
  releaseTime: ['恢复昼夜变化','Resume day and night cycle'],
  photo: ['拍照','Take photo'],
  photoSaved: ['照片已保存','Photo saved'],
  photoFailed: ['未能保存照片，请重试。','Could not save the photo. Please try again.'],
  hide: ['隐藏界面','Hide interface'],
  show: ['显示界面','Show interface'],
  full: ['全屏','Full screen'],
  exitFull: ['退出全屏','Exit full screen'],
  shortcut: ['{action}（{key}）','{action} ({key})'],
  close: ['关闭','Close'],
  back: ['返回','Back'],
  confirm: ['确认','Confirm'],
  cancel: ['取消','Cancel']
}).map(([key,[zh,en]])=>[key,Object.freeze({'zh-CN':zh,en})])))

// Provide the user choice first. Projects may set the initial locale.
// When storage is unavailable, keep the choice in memory for the session.
export function chooseLocale(choice, browserLanguage='en'){
  if(languages.includes(choice))return choice
  return /^zh(?:-|$)/i.test(browserLanguage)?'zh-CN':'en'
}

const tokens=s=>[...s.matchAll(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g)].map(m=>m[1]).sort().join(',')
export function checkCopy(catalog, required=Object.keys(catalog)){
  for(const key of new Set([...Object.keys(catalog),...required])){
    const pair=Object.hasOwn(catalog,key)&&catalog[key]
    for(const language of languages){
      const text=pair?.[language]
      if(typeof text!=='string'||!text.trim())throw Error('Missing '+language+' text for '+key)
    }
    if(tokens(pair['zh-CN'])!==tokens(pair.en))throw Error('Placeholders differ for '+key)
  }
  return true
}

export function translate(locale,key,values={},catalog=strings){
  if(!languages.includes(locale)||!Object.hasOwn(catalog,key))throw Error('Unknown locale or key')
  const s=catalog[key][locale]
  if(typeof s!=='string'||!s.trim())throw Error('Missing label for '+key)
  return s.replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,(_,id)=>{
    if(!Object.hasOwn(values,id)||values[id]==null)throw Error('Missing '+key+' variable '+id)
    return String(values[id])
  })
}

// Pass to both the WebGL capability probe and the actual renderer.
// This is a request. Check the device that rendered the first frame.
export const graphicsOptions=(options={})=>({...options,powerPreference:'high-performance'})
