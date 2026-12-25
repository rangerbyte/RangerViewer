/* Service worker de RangerViewer: permite abrir la app sin cobertura.
   - Al instalarse guarda todos los archivos de la app.
   - Al abrirla responde con la copia guardada y, si hay red, la renueva por
     detrás: los cambios que subas a GitHub se ven en la SEGUNDA apertura.
   - Los mapas no pasan por aquí: la app los guarda ella misma en IndexedDB.
   Si añades un archivo nuevo a la app, inclúyelo en ARCHIVOS. */
const PREFIJO='rangerviewer-ipad-';
const CACHE=PREFIJO+'v1';
const ARCHIVOS=[
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "css/fuentes.css",
  "css/images/layers-2x.png",
  "css/images/layers.png",
  "css/images/marker-icon-2x.png",
  "css/images/marker-icon.png",
  "css/images/marker-shadow.png",
  "css/ipad.css",
  "css/leaflet.routing.icons.png",
  "css/routing-icon.png",
  "css/vendor-leaflet.css",
  "css/vendor-routing-machine.css",
  "fonts/baloo-2-latin-700-normal.woff2",
  "fonts/baloo-2-latin-800-normal.woff2",
  "fonts/montserrat-latin-500-normal.woff2",
  "fonts/montserrat-latin-600-normal.woff2",
  "fonts/montserrat-latin-700-normal.woff2",
  "fonts/montserrat-latin-800-normal.woff2",
  "fonts/montserrat-latin-900-normal.woff2",
  "icons/apple-touch-120.png",
  "icons/apple-touch-152.png",
  "icons/apple-touch-167.png",
  "icons/apple-touch-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
  "js/app.js",
  "js/perfil-cabecera.js",
  "js/pwa.js",
  "js/vendor/jszip.js",
  "js/vendor/leaflet-polylinedecorator.js",
  "js/vendor/leaflet-rotate.js",
  "js/vendor/leaflet-routing-machine.js",
  "js/vendor/leaflet.js",
  "js/vendor/three.min.js",
  "js/vendor/togeojson.js"
];
const RAIZ=new URL('./',self.location).href;
const PROPIOS=new Set(ARCHIVOS.map(a=>new URL(a,RAIZ).href));

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE)
    .then(c=>c.addAll(ARCHIVOS.map(a=>new Request(a,{cache:'reload'}))))
    .then(()=>self.skipWaiting()));
});

// Solo se borran cachés de esta app: en usuario.github.io el almacenamiento es
// común a todos los repositorios y puede haber otras aplicaciones.
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIJO)&&k!==CACHE).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()));
});

self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);u.search='';u.hash='';
  const clave=u.href===RAIZ?RAIZ+'index.html':u.href;
  if(!PROPIOS.has(clave))return;               // mapas, rutas, viento… van directos
  const renovar=caches.open(CACHE).then(c=>fetch(clave,{cache:'no-cache'}).then(r=>{
    if(!r.ok)return r;
    return c.put(clave,r.clone()).then(()=>r);
  }));
  e.waitUntil(renovar.catch(()=>{}));
  e.respondWith(caches.open(CACHE).then(c=>c.match(clave)).then(r=>r||renovar));
});
